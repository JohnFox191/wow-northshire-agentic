#!/usr/bin/env python3
"""DAYTONA offload playtest pipeline (Implementer 3G).

Runs a headless-Chromium playtest of a game build INSIDE an ephemeral Daytona
sandbox, then carries the produced pixels/telemetry back to the host. Zero
broken asset links, fully procedural, and machine-readable for an orchestrator.

The host is the only place that ever sees the API key (from $DAYTONA_KEY); it is
never written to disk, logged, or forwarded into the sandbox.

Pipeline phases
  1. create      provision node:22-bookworm sandbox (polled, budget-bounded)
  2. upload      git-archive the src worktree (no node_modules/.git/dist) + script
  3. apt         chromium + ffmpeg + imagemagick
  4. install     npm ci-style install + playwright-core (no-save)
  5. build       vite build (tsc --noEmit + vite build)
  6. preview     vite preview --host 127.0.0.1 (background, polled to HTTP 200)
  7. scenario    run boot_check.cjs (boot) or an arbitrary .cjs (script)
  8. download    pull artifacts (screenshot + telemetry) to --out
  9. teardown    ALWAYS delete the sandbox (try/finally) unless --keep

Emits exactly ONE JSON line on stdout when done, e.g.
  {"ok":true,"sandbox":"wow-pt-r1",...,"artifacts":[...],"boot_json":{...}}
Everything else (progress) goes to stderr.
"""
from __future__ import annotations

import argparse
import fnmatch
import json
import os
import shlex
import subprocess
import sys
import tempfile
import time
from pathlib import Path

# ---------------------------------------------------------------------------
def log(msg: str) -> None:
    print(msg, file=sys.stderr, flush=True)


def parse_budget(s: str | None) -> float | None:
    """'15m' / '900s' / '900' -> seconds (float). None/''/0 -> no cap."""
    if not s:
        return None
    s = str(s).strip().lower()
    mult = 1.0
    if s.endswith('ms'):
        s, mult = s[:-2], 0.001
    elif s.endswith('h'):
        s, mult = s[:-1], 3600.0
    elif s.endswith('m'):
        s, mult = s[:-1], 60.0
    elif s.endswith('s'):
        s, mult = s[:-1], 1.0
    val = float(s) * mult
    return val if val > 0 else None


class Budget:
    def __init__(self, seconds: float | None):
        self.total = seconds
        self.deadline = (time.time() + seconds) if seconds else None

    def remaining(self) -> float | None:
        return (self.deadline - time.time()) if self.deadline else None

    def check(self, label: str) -> None:
        r = self.remaining()
        if r is not None and r <= 0:
            raise TimeoutError(f"budget exhausted before '{label}' (budget {self.total:.0f}s)")

    def cap(self, step_default: float | None) -> float | None:
        """Per-call exec timeout, clamped so it can't outlive the overall budget."""
        r = self.remaining()
        if r is None:
            return step_default
        return max(5, min(step_default if step_default else r, r - 5))


# ---------------------------------------------------------------------------
# Single source of truth for "the warm snapshot is genuinely complete".
# A warm boot SKIPS apt, so if the snapshot is missing anything the SCENARIOS
# measure with, the pixel/ffprobe oracles run blind. Check every binary a
# scenario touches: chromium (render), ffmpeg+ffprobe (video encode + verify),
# and ImageMagick — `magick` (IM7) provides convert+montage as subcommands, so
# accept magick alone, else require both convert and montage.
WARM_PROBE_CMD = (
    "command -v chromium >/dev/null && test -x /usr/bin/chromium "
    "&& command -v ffmpeg >/dev/null && command -v ffprobe >/dev/null "
    "&& ( command -v magick >/dev/null || "
    "( command -v convert >/dev/null && command -v montage >/dev/null ) ) "
    "&& echo WARM_OK"
)


# ---------------------------------------------------------------------------
def build_tarball(src: Path, tmp: Path, name: str = "") -> Path:
    """Archive the src checkout as .tar.gz EXCLUDING node_modules/.git/dist.

    FLEET-7 (found verifying the gm setTimeOfDay fix, 2026-12-05). This function used to
    write a FIXED name, `tmp/"src.tar.gz"`, and fleet.py called it once per unique src into
    ONE shared temp dir while caching the results in a dict. Every entry of that dict was
    therefore the same path, holding whichever tree was built LAST, so a wave mixing two
    SHAs uploaded the SAME code to every sandbox and still labelled each row with its own
    SHA. Both halves of a before/after pair measured one build, and no phase failed, because
    nothing ever asked the sandbox which bytes it had actually received. Two changes here:

      1. the output name is UNIQUE per src (caller passes `name`), so distinct trees cannot
         overwrite each other;
      2. `git archive HEAD` is only used when `src` IS the repository root. Used to be gated
         on "is anywhere inside a git repo", which would have uploaded some unrelated repo's
         HEAD instead of the tree we were asked to measure.
    """
    safe = "".join(c if c.isalnum() or c in "-._" else "_" for c in (name or str(src)))[:80]
    out = tmp / f"src__{safe}.tar.gz"
    top = subprocess.run(["git", "-C", str(src), "rev-parse", "--show-toplevel"],
                         capture_output=True, text=True)
    if top.returncode == 0 and Path(top.stdout.strip()).resolve() == Path(src).resolve():
        arc = subprocess.run(f"git -C {shlex.quote(str(src))} archive HEAD | gzip > {shlex.quote(str(out))}",
                             shell=True, capture_output=True, text=True)
        if arc.returncode == 0 and out.exists() and out.stat().st_size > 0:
            log(f"[tar] git archive (repo root) -> {out.name} ({out.stat().st_size/1e6:.1f} MB)")
            return out
        log(f"[tar] git archive failed ({arc.stderr.strip()}); falling back to tar")
    tar = subprocess.run(
        ["tar", "--exclude=node_modules", "--exclude=.git", "--exclude=dist",
         "--exclude=playtests", "-czf", str(out), "-C", str(src), "."],
        capture_output=True, text=True)
    if tar.returncode != 0:
        raise RuntimeError(f"tar failed: {tar.stderr.strip()}")
    log(f"[tar] tar fallback -> {out.name} ({out.stat().st_size/1e6:.1f} MB)")
    return out


def tarball_sha256(path: Path) -> str:
    """Hash of the exact bytes we intend to upload — the anchor of the provenance chain."""
    import hashlib
    h = hashlib.sha256()
    with open(path, 'rb') as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()


class Pipeline:
    def __init__(self, a):
        self.a = a
        self.budget = Budget(parse_budget(a.budget))
        self.phases: dict[str, float] = {}
        self.t_start = time.time()
        self.sb = None
        self.sandbox_id = None
        self.artifacts: list[str] = []
        self.boot_json = None
        self.priv = ""  # privilege prefix for privileged commands

    def elapsed(self) -> float:
        return round(time.time() - self.t_start, 1)

    def phase(self, name):
        outer = self

        class _P:
            def __enter__(self_inner):
                outer.budget.check(name)
                outer._t = time.time()
                return self_inner

            def __exit__(self_inner, *exc):
                outer.phases[name] = round(time.time() - outer._t, 1)
                log(f"[phase] {name}: {outer.phases[name]}s")
                return False
        return _P()

    # --- exec wrapper -------------------------------------------------------
    def run(self, cmd: str, cwd: str | None = None, step_timeout: float | None = 120,
            env: dict | None = None, check: bool = True, label: str = "") -> str:
        self.budget.check(label or "exec")
        to = self.budget.cap(step_timeout)
        log(f"[exec] $ {cmd[:300]}{'...' if len(cmd) > 300 else ''} (cwd={cwd or '.'} to={to})")
        r = self.sb.process.exec(cmd, cwd=cwd, env=env, timeout=int(to) if to else None)
        code = r.exit_code
        out = (r.result or "")
        if code not in (0, None) and check:
            raise RuntimeError(f"command failed (exit {code}): {cmd[:120]}\n---stdout---\n{out[-4000:]}")
        return out

    # --- pipeline steps -----------------------------------------------------
    def _create_resolving_name_conflict(self, client, params):
        """FLEET-3 (measured 2026-12-05): Daytona sandbox names are unique AND
        delete() is ASYNC, so re-running the same matrix — which is exactly what a
        retry after the npm flake is — dies with
            DaytonaConflictError: Sandbox with name qa-day-i-defias already exists
        while its own predecessor is still being reaped. Group A's otherwise-clean
        re-run lost defias_vineyard to exactly that (boot + kobold both passed, so
        this was the only failure). Fix: on a name conflict, delete the stale
        sandbox by name, poll until the reap actually lands, then retry. Bounded,
        and loud rather than silent if a sandbox refuses to die."""
        last = None
        for attempt in range(1, 4):
            try:
                return client.v0.create(params, timeout=min(300, self.budget.remaining() or 300))
            except Exception as e:  # noqa: BLE001 - classified below
                msg = str(e)
                last = e
                if "already exist" not in msg and "conflict" not in msg.lower():
                    raise
                log(f"[create] name conflict on '{self.a.name}' (attempt {attempt}/3) — reaping stale sandbox")
                stale = []
                try:
                    stale = [s for s in list(client.v0.list())
                             if str(getattr(s, "name", "")) == self.a.name]
                except Exception as e2:  # noqa: BLE001
                    log(f"[create] could not list sandboxes: {e2}")
                for s in stale:
                    try:
                        client.v0.delete(s)
                        log(f"[create] deleted stale {getattr(s, 'id', '?')} ({self.a.name})")
                    except Exception as e2:  # noqa: BLE001
                        log(f"[create] stale delete failed: {e2}")
                # the name is only reusable once the async reap lands, so poll it
                for _ in range(20):
                    time.sleep(3)
                    try:
                        still = [s for s in list(client.v0.list())
                                 if str(getattr(s, "name", "")) == self.a.name]
                    except Exception:  # noqa: BLE001
                        still = []
                    if not still:
                        break
                else:
                    raise RuntimeError(
                        f"sandbox name '{self.a.name}' still held after 60s of reaping "
                        f"— reporting explicitly instead of proceeding silently") from last
        raise last  # retries exhausted

    def connect(self):
        from daytona import Daytona, DaytonaConfig
        from daytona.v0 import CreateSandboxFromImageParams, CreateSandboxFromSnapshotParams, Resources
        key = (os.environ.get("DAYTONA_KEY") or os.environ.get("DAYTONA_API_KEY")) or os.environ.get("DAYTONA_API_KEY")
        if not key:
            raise RuntimeError("DAYTONA_KEY not set in environment (source /root/.daytona_env)")
        client = Daytona(DaytonaConfig(api_key=key))
        self.client = client
        with self.phase("create"):
            warm = getattr(self.a, 'warm_snapshot', None)
            if warm:
                params = CreateSandboxFromSnapshotParams(
                    name=self.a.name,
                    snapshot=warm,
                    resources=Resources(cpu=self.a.cpu, memory=self.a.mem, disk=self.a.disk),
                    auto_stop_interval=self.a.autostop,
                )
                self.sb = self._create_resolving_name_conflict(client, params)
                self.sandbox_id = self.sb.id
                log(f"[create] WARM sandbox {self.a.name} id={self.sandbox_id} snapshot={warm}")
            else:
                params = CreateSandboxFromImageParams(
                    name=self.a.name,
                    image=self.a.image,
                    resources=Resources(cpu=self.a.cpu, memory=self.a.mem, disk=self.a.disk),
                    auto_stop_interval=self.a.autostop,
                )
                self.sb = self._create_resolving_name_conflict(client, params)
                self.sandbox_id = self.sb.id
                log(f"[create] sandbox {self.a.name} id={self.sandbox_id} state={self.sb.state}")

    def detect_priv(self):
        with self.phase("priv"):
            uid = self.run("id -u", step_timeout=30).strip()
            if uid == "0":
                self.priv = ""
                log("[priv] running as root")
                return
            r = self.sb.process.exec("sudo -n true", timeout=30)
            if r.exit_code == 0:
                self.priv = "sudo -n "
                log(f"[priv] uid={uid}, using passwordless sudo")
                return
            raise RuntimeError(f"cannot gain root (uid={uid}, no passwordless sudo) — cannot apt-install")

    def upload(self, tarball: Path, script: Path):
        with self.phase("upload"):
            self.run("mkdir -p /app /app/artifacts && chmod 777 /app/artifacts", step_timeout=30)
            self.sb.fs.upload_file(str(tarball), "/app/src.tar.gz")
            self.run("cd /app && tar xzf src.tar.gz && rm -f src.tar.gz", step_timeout=120)
            self.sb.fs.upload_file(str(script), "/app/scenario.cjs")
            files = self.run("cd /app && ls -1 | head -40", step_timeout=30)
            log(f"[upload] extracted to /app:\n{files}")

    def apt(self):
        if getattr(self.a, 'warm_snapshot', None):
            with self.phase("apt"):
                # B23/fleet-ops: a warm snapshot that has chromium but is MISSING
                # ffmpeg/ffprobe/imagemagick would silently make every pixel oracle
                # meaningless — boot_check's `rendered` gate measures std through
                # `convert`, and the video scenarios encode through ffmpeg+montage.
                # So WARM_OK must mean ALL of them, or we fall back to the real apt.
                r = self.sb.process.exec(WARM_PROBE_CMD, timeout=60)
                if "WARM_OK" in (r.result or ""):
                    log(f"[apt] skipped (warm snapshot has chromium+ffmpeg+imagemagick)")
                    return
                log(f"[apt] warm snapshot incomplete (chromium/ffmpeg/imagemagick not all present) — falling back to apt")
        with self.phase("apt"):
            p = self.priv
            self.run(f"{p}env DEBIAN_FRONTEND=noninteractive apt-get update -qq", step_timeout=300)
            self.run(f"{p}env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq "
                     f"ffmpeg imagemagick curl ca-certificates", step_timeout=420)
            # Debian bookworm: package is 'chromium'; 'chromium-browser' as a fallback.
            out = self.run(
                f"{p}env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq chromium "
                f"|| {p}env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq chromium-browser",
                step_timeout=600)
            # Normalise the binary to the path the boot script expects.
            path = self.run(
                "command -v chromium || command -v chromium-browser; "
                f"{p}bash -c 'ln -sf $(command -v chromium || command -v chromium-browser) /usr/bin/chromium 2>/dev/null; true'; "
                "test -x /usr/bin/chromium && echo CHROMIUM_OK", step_timeout=60, check=False)
            log(f"[apt] chromium -> {path.strip()[-200:]}")

    def install(self):
        with self.phase("install"):
            # 8-wide fleet bug (measured 2026-12-05): `npm install` intermittently
            # dies with "Exit handler never called!" (npm/cli#4064) and under a
            # concurrent fleet it now hit 8/10 sandboxes. npm's EXIT CODE is a
            # terrible oracle here — the crash can leave a COMPLETE tree (exit is a
            # cosmetic post-install handler miss) OR a partial one. So gate ONLY on
            # the binary we actually need (node_modules/.bin/vite), retry up to 4x,
            # and `npm cache clean` between attempts (the crash can poison the
            # cache, which is why a plain rm-rf-node_modules retry kept re-crashing).
            # --prefer-offline dropped: the warm snapshot caches APT, not this
            # project's npm deps, so it never hits and only added a failure mode.
            #
            # CORRECTION (same day, own control run): I used to call this crash
            # "partly contention-driven". A sequential `--parallel 1` re-run on the
            # PRE-FIX tooling still failed 4/4 attempts at 380.6 s, so contention is
            # NOT the cause — the 8-wide burst EXPOSED a property of the warm
            # snapshot's npm state. Consequence: the staggered sleep below is a
            # registry courtesy, not a fix, and the thing that actually works is
            # accept-on-vite-presence + cache clean between attempts.
            #
            # FLEET-2 is only PARTIALLY fixed and the failure mode is still expensive:
            # two sandboxes logged attempts 1/4..4/4 with exit=1 vite=no and burned
            # 791.0 s and 726.0 s of install wall before raising. Accept-on-vite cannot
            # synthesise a tree npm never wrote. So: a hard INSTALL_DEADLINE_S budget
            # (default 420 s) makes a poisoned replica fail EARLY, which is what the
            # fleet wants anyway — the correct response to a poisoned sandbox is to
            # re-queue that scenario under a FRESH NAME (per-name/replica state, proven
            # in wave 3), not to keep grinding the same one.
            install_cap = float(os.environ.get("INSTALL_DEADLINE_S", "420"))
            install_t0 = time.time()

            def _present(check: str, flag: str) -> bool:
                return flag in (self.sb.process.exec(check, cwd="/app", timeout=30).result or "")

            def _npm(cmd: str, cap: float) -> int:
                to = int(self.budget.cap(cap) or cap)
                r = self.sb.process.exec(cmd, cwd="/app", timeout=to)
                return r.exit_code

            vite_present = ("test -f /app/node_modules/.bin/vite && echo VITE_OK", "VITE_OK")
            have = _present(*vite_present)
            last_exit = None
            attempts_used = 0
            for attempt in range(1, 5):
                if have:
                    break
                spent = time.time() - install_t0
                if attempt > 1 and spent > install_cap:
                    raise RuntimeError(
                        f"npm install abandoned after {attempt - 1} attempt(s) at {spent:.1f} s wall "
                        f"(INSTALL_DEADLINE_S={install_cap:.0f}): last npm exit {last_exit}, vite absent. "
                        f"FLEET-2: treat as a poisoned sandbox replica — re-queue this scenario under a "
                        f"FRESH SANDBOX NAME rather than retrying this one.")
                if attempt > 1:  # clean the poisoned cache + partial tree, then desync
                    self.run("npm cache clean --force >/dev/null 2>&1 || true; "
                             "rm -rf /app/node_modules", step_timeout=120, check=False)
                    # courtesy backoff so a fleet doesn't hammer the registry on the
                    # same retry tick — NOT the fix (see the correction above)
                    self.run(f"sleep {attempt * 2}", step_timeout=30, check=False)
                attempts_used = attempt
                last_exit = _npm("npm install --no-audit --no-fund --no-progress --no-optional", 300)
                have = _present(*vite_present)
                log(f"[install] npm attempt {attempt}/4: exit={last_exit} vite={'yes' if have else 'no'} "
                    f"elapsed={time.time() - install_t0:.1f}s")
            if not have:
                raise RuntimeError(f"npm install never produced node_modules/.bin/vite after {attempts_used} "
                                   f"attempts ({time.time() - install_t0:.1f} s wall, last npm exit {last_exit})")

            # playwright-core (no-save) — same accept-on-presence + retry pattern.
            pw_present = ("test -d /app/node_modules/playwright-core && echo PW_OK", "PW_OK")
            have_pw = _present(*pw_present)
            for attempt in range(1, 4):
                if have_pw:
                    break
                _npm(f"npm install --no-save --no-audit --no-fund --no-progress "
                     f"playwright-core@{self.a.playwright}", 240)
                have_pw = _present(*pw_present)
                log(f"[install] playwright attempt {attempt}/3: present={'yes' if have_pw else 'no'}")
            if not have_pw:
                raise RuntimeError("playwright-core never installed after 3 attempts")
            log("[install] node " + self.run("node -v", cwd="/app", step_timeout=30).strip())
            # Cloud-smoke unlock (audio lane's close-out, Director bake-order
            # 2026-12-06): gameplay_smoke.cjs is host-coupled ONLY by its
            # require('/usr/local/lib/node_modules/playwright-core') and its
            # playtests/dev writes. Two idempotent lines and the repo's own smoke
            # runs UNMODIFIED in the cloud — audio lane got 91/91 with-lane vs
            # 90/91 lane-off quiet-box controls this way. The accused can run
            # their own clean-box control the same hour: ablation-before-blame,
            # self-serve.
            self.run("mkdir -p /usr/local/lib/node_modules /app/playtests/dev && "
                     "ln -sfn /app/node_modules/playwright-core "
                     "/usr/local/lib/node_modules/playwright-core && echo SMOKE_UNLOCK_OK",
                     step_timeout=30)

    def build(self):
        with self.phase("build"):
<<<<<<< HEAD
            # Director-verified defect A (2026-12-06): plain `npx vite build` in the
            # git-less tarball stamped every cloud bundle __BUILD_SHA__='unknown',
            # so the page-reported build identity (c317f0a) was INERT in all
            # Daytona playtests and byte-hash joins were the workaround. The
            # sha is computed HOST-side from the --src checkout (the sandbox has
            # no .git by design) and exported into the build; vite.config.ts:10
            # already consumes process.env.BUILD_SHA. A failed rev-parse is NOT
            # silently downgraded — it builds 'unknown' and the row's build_sha
            # field says so, because an inert stamp you can SEE beats byte-hash
            # archaeology you have to trust.
            try:
                sha = subprocess.run(["git", "-C", str(self.a.src), "rev-parse", "--short", "HEAD"],
                                     capture_output=True, text=True, timeout=15).stdout.strip()
            except Exception:
                sha = ""
            sha = sha or "unknown"
            self.build_sha = sha
            log(f"[build] BUILD_SHA={sha} (host git -C {self.a.src})")
            out = self.run(f"BUILD_SHA={shlex.quote(sha)} npx vite build",
                           cwd="/app", step_timeout=420, check=False)
=======
            # BUILD_SHA has to reach the BUILD, not just the scenario: the artifact bakes its own
            # commit identity at build time, and the sandbox has no .git to derive it from. Without
            # this the page self-reports build="unknown" and every before/after pair from a sandbox
            # is unattributable — which is exactly what a driver that refuses 'unknown' caught.
            env = {kv.split("=", 1)[0]: kv.split("=", 1)[1]
                   for kv in self.a.scenario_env if "=" in kv} or None
            out = self.run("npx vite build", cwd="/app", step_timeout=420, check=False, env=env)
>>>>>>> origin/combat-feel-abilities
            log("[build] tail:\n" + out[-800:])
            if "dist/" not in out and "dist\\" not in out:
                # tsc+vite build prints dist paths; sanity-check the dir exists.
                self.run("test -d /app/dist && test -f /app/dist/index.html && echo BUILD_OK",
                         step_timeout=30)

    def preview(self):
        with self.phase("preview"):
            self.run("nohup npx vite preview --host 127.0.0.1 --port "
                     f"{self.a.port} --strictPort >/app/preview.log 2>&1 </dev/null &",
                     cwd="/app", step_timeout=30, check=False)
            poll = (
                "cd /app; ok=0; "
                f"for i in $(seq 1 40); do code=$(curl -s -o /dev/null -w '%{{http_code}}' "
                f"http://127.0.0.1:{self.a.port}/ || echo 000); "
                "if [ \"$code\" = \"200\" ]; then echo PREVIEW_OK $i; ok=1; break; fi; sleep 2; done; "
                "if [ \"$ok\" != \"1\" ]; then echo PREVIEW_FAIL code=$code; tail -40 /app/preview.log; exit 7; fi"
            )
            out = self.run(poll, step_timeout=120)
            log("[preview] " + out.strip()[:200])

    def scenario(self):
        with self.phase("scenario"):
            url = f"http://127.0.0.1:{self.a.port}/"
            # Fleet-wide boot rule (Director, effective when B13 save lands): every
            # NON-save scenario navigates with ?nosave=1 so a leftover localStorage
            # save from one scenario can never become the next one's initial state —
            # that contamination is what makes "fresh boot: spawn, lvl 1, 0 copper"
            # unreproducible. Injected HERE (not per .cjs) so it is uniform for every
            # scenario. The save/self-test scenario opts out with QASAVE=1 and asserts
            # the positive case itself. On a pre-B13 build (ffd78fc) the game ignores
            # the unknown param and every sandbox uses a fresh browser context, so it
            # is a harmless no-op there while still recording the boot intent.
            if os.environ.get("QASAVE") != "1":
                url += ("&" if "?" in url else "?") + "nosave=1"
<<<<<<< HEAD
            # (a) --scenario-env was parsed since Round 1 and NEVER passed through:
            # `node /app/scenario.cjs <url>` ran with a bare environment, so every
            # scenario relying on env silently defaulted (lore lane, measured,
            # Director-forwarded 2026-12-06). Inject the same way fleet.py's verified
            # path does — exported, shell-quoted.
            env_list = getattr(self.a, "scenario_env", None) or []
            exports = ""
            for kv in env_list:
                if "=" in kv:
                    k, v = kv.split("=", 1)
                    exports += f"export {k}={shlex.quote(v)}; "
            # (b) step_timeout=240 was hardcoded, and a scenario that needed longer
            # raised through run() — the pipeline's except then skipped download(),
            # so teardown destroyed every artifact a long run HAD produced: silent
            # destruction, zero failed-artifact records. Timeout is now configurable
            # AND non-fatal: the failure is recorded visibly, and download() still
            # runs, because a partial artifact set with a visible failure beats a
            # clean nothing.
            to_s = float(getattr(self.a, "scenario_timeout", None) or 240)
            scenario_error = None
            try:
                out = self.run(exports + f"node /app/scenario.cjs {url} /app/artifacts",
                               cwd="/app", step_timeout=to_s, check=False)
            except Exception as e:
                scenario_error = f"{type(e).__name__}: {e}"
                out = ""
                log(f"[scenario] FAILED visibly: {scenario_error}")
=======
            out = self.run(f"node /app/scenario.cjs {url} /app/artifacts",
                           cwd="/app", step_timeout=240, check=False,
                           # --scenario-env KEY=VAL was parsed but never reached the process, so a
                           # scenario could never be told which SHA it is supposed to be measuring.
                           env={kv.split("=", 1)[0]: kv.split("=", 1)[1]
                                for kv in self.a.scenario_env if "=" in kv} or None)
>>>>>>> origin/combat-feel-abilities
            log("[scenario] stdout tail:\n" + out[-1200:])
            # The script prints one JSON summary line last; also persisted to telemetry.json.
            line = ""
            for ln in out.strip().splitlines()[::-1]:
                ln = ln.strip()
                if ln.startswith("{") and ln.endswith("}"):
                    line = ln
                    break
            try:
                self.boot_json = json.loads(line) if line else None
            except Exception:
                self.boot_json = {"raw": out[-500:]}
            if self.boot_json is None:
                try:
                    tele = self.sb.fs.download_file("/app/artifacts/telemetry.json") \
                        if self._remote_exists("/app/artifacts/telemetry.json") else b""
                    self.boot_json = json.loads(tele) if tele else {"raw": out[-500:]}
                except Exception as e:
                    # sandbox exec/transport itself failing (dead connection,
                    # mid-destroy race): still a visible record, not a crash
                    self.boot_json = {"ok": False, "telemetry-unreachable": str(e)[:300],
                                      "raw": out[-500:]}
            self.scenario_error = scenario_error
            if scenario_error and isinstance(self.boot_json, dict):
                self.boot_json["scenario_error"] = scenario_error
                self.boot_json.setdefault("ok", False)
            elif scenario_error:
                self.boot_json = {"ok": False, "scenario_error": scenario_error,
                                  "note": "scenario raised before printing a summary; "
                                          "download() still ran, partial artifacts may exist"}
            # Boot-isolation audit trail (Director): the field must be PRESENT and
            # honest on every row. A scenario that calls assertFreshBoot reports
            # 'enforced' | 'NOT-ENFORCEABLE' | 'violated'; one that does not must say
            # so explicitly instead of leaving the reader to assume isolation passed.
            if isinstance(self.boot_json, dict):
                self.boot_json.setdefault("boot_url", url)
                self.boot_json.setdefault(
                    "save_isolation",
                    "not-recorded (scenario did not call assertFreshBoot)")

    def _remote_exists(self, path: str) -> bool:
        r = self.sb.process.exec(f"test -f {path} && echo Y", timeout=30)
        return (r.result or "").strip() == "Y"

    def download(self):
        with self.phase("download"):
            out_dir = Path(self.a.out)
            out_dir.mkdir(parents=True, exist_ok=True)
            pats = list(self.a.artifacts or [])
            # Always collect everything under /app/artifacts (boot writes there).
            remote_paths = self._find(artifacts_base="/app/artifacts")
            # Plus anything matching the user's globs (relative to /app).
            if pats:
                expr = " -o ".join(f"-path '/app/{p.replace('**', '*')}'" for p in pats)
                remote_paths += self._find(expr=expr)
            seen = set()
            for rp in remote_paths:
                rp = rp.strip()
                if not rp or rp in seen:
                    continue
                seen.add(rp)
                rel = rp[len("/app/"):] if rp.startswith("/app/") else rp.rsplit("/", 1)[-1]
                local = out_dir / rel
                local.parent.mkdir(parents=True, exist_ok=True)
                try:
                    self.sb.fs.download_file(rp, str(local))
                    self.artifacts.append(str(local))
                    log(f"[download] {rp} -> {local} ({local.stat().st_size} bytes)")
                except Exception as e:
                    log(f"[download] SKIP {rp}: {e}")

    def _find(self, artifacts_base: str | None = None, expr: str | None = None) -> list[str]:
        if expr:
            cmd = f"find /app -type f \\( {expr} \\) -print0"
        else:
            cmd = f"find {artifacts_base} -type f -print0"
        r = self.sb.process.exec(cmd, timeout=60)
        raw = r.result or ""
        return [p for p in raw.split("\0") if p.strip()]

    # --- teardown -----------------------------------------------------------
    def teardown(self):
        if self.a.keep:
            log(f"[teardown] --keep: leaving {self.sandbox_id} alive")
            return
        if self.sb is not None:
            try:
                self.sb.delete()
                log(f"[teardown] deleted {self.sandbox_id}")
            except Exception as e:
                log(f"[teardown] delete failed: {e}")

    # --- orchestration ------------------------------------------------------
    def execute(self, tarball: Path, script: Path) -> dict:
        err = None
        try:
            self.connect()
            self.detect_priv()
            self.upload(tarball, script)
            self.apt()
            self.install()
            self.build()
            self.preview()
            self.scenario()
            self.download()
        except Exception as e:  # any failure: still teardown in finally
            err = e
            log(f"[ERROR] {type(e).__name__}: {e}")
        finally:
            self.teardown()
        ok = err is None and bool(self.artifacts) and (
            self.boot_json is None or self.boot_json.get("ok", True))
        return {
            "ok": ok,
            "sandbox": self.a.name,
            "sandbox_id": self.sandbox_id,
            # defect-A visibility: the sha the build was stamped with ('unset' if
            # the build phase never ran, 'unknown' if host rev-parse failed).
            # Compare against the scenario-echoed window.__northshire.build to
            # falsify page identity in ONE row instead of by byte-hash joins.
            "build_sha": getattr(self, "build_sha", "unset"),
            "duration_s": self.elapsed(),
            "phases": self.phases,
            "artifacts": self.artifacts,
            "boot_json": self.boot_json,
            "scenario_error": getattr(self, "scenario_error", None),
            "error": None if err is None else f"{type(err).__name__}: {err}",
        }


# ---------------------------------------------------------------------------
def main() -> int:
    ap = argparse.ArgumentParser(description="DAYTONA offload playtest pipeline")
    ap.add_argument("--name", required=True, help="sandbox name (wow-pt-XX)")
    ap.add_argument("--src", required=True, help="host dir to archive (git worktree/checkout)")
    ap.add_argument("--scenario", choices=["boot", "script"], default="boot")
    ap.add_argument("--script", help="sandbox-run .cjs (required for --scenario script)")
    ap.add_argument("--artifacts", action="append", default=[],
                    help="glob relative to /app to download (repeatable; boot writes /app/artifacts)")
    ap.add_argument("--out", required=True, help="host output dir for downloaded artifacts")
    ap.add_argument("--keep", action="store_true", help="skip teardown (debug only)")
    ap.add_argument("--budget", default="15m", help="hard overall budget e.g. 15m / 900s")
    ap.add_argument("--image", default="node:22-bookworm")
    ap.add_argument("--cpu", type=int, default=4)
    ap.add_argument("--mem", type=int, default=8)
    ap.add_argument("--disk", type=int, default=10)
    ap.add_argument("--autostop", type=int, default=60, help="sandbox auto-stop interval (min)")
    ap.add_argument("--port", type=int, default=4173)
    ap.add_argument("--playwright", default="1.65.2", help="playwright-core version to pin")
    ap.add_argument("--warm-snapshot", help="boot from this Daytona snapshot (skip apt)")
    ap.add_argument("--scenario-env", action="append", default=[], help="KEY=VAL env for scenario (repeatable)")
    ap.add_argument("--scenario-timeout", type=float, default=240.0,
                    help="seconds the scenario exec may run (default 240); on exceed the run"
                         " is recorded visibly (scenario_error) and download() still collects "
                         "whatever artifacts exist")
    a = ap.parse_args()

    src = Path(a.src).resolve()
    if not src.is_dir():
        log(f"[FATAL] --src not a dir: {src}")
        print(json.dumps({"ok": False, "sandbox": a.name, "error": f"src not a dir: {src}"}))
        return 2

    # Resolve the scenario script.
    here = Path(__file__).resolve().parent
    if a.scenario == "boot":
        script = Path(a.script) if a.script else (here / "scenarios" / "boot_check.cjs")
    else:
        if not a.script:
            log("[FATAL] --scenario script requires --script <file.cjs>")
            print(json.dumps({"ok": False, "sandbox": a.name, "error": "missing --script"}))
            return 2
        script = Path(a.script).resolve()
    if not script.is_file():
        log(f"[FATAL] scenario script not found: {script}")
        print(json.dumps({"ok": False, "sandbox": a.name, "error": f"script not found: {script}"}))
        return 2

    tmp = Path(tempfile.mkdtemp(prefix="daytona_pt_"))
    try:
        tarball = build_tarball(src, tmp)
    except Exception as e:
        print(json.dumps({"ok": False, "sandbox": a.name, "error": f"tar: {e}"}))
        return 2

    pl = Pipeline(a)
    summary = pl.execute(tarball, script)
    print(json.dumps(summary))
    return 0 if summary["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
