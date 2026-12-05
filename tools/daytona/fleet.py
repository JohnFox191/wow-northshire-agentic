#!/usr/bin/env python3
"""DAYTONA FLEET runner (Implementer 3G2).

Runs a whole **scenario matrix** at once: N sandboxes provisioned CONCURRENTLY,
each running the exact `run_playtest.py` pipeline logic (IMPORTED, not shelled
out to), one aggregated `results.json`, per-scenario artifact dirs on the host,
and a guaranteed teardown of EVERY sandbox (success, failure, or crash).

It reuses `run_playtest.Pipeline` verbatim so behaviour, phases, budgets and the
single-JSON-line contract stay identical to a single run — this file only adds
*fan-out + aggregation + warm-boot*.

Matrix spec (a JSON or YAML file, or `--matrix -` for stdin):
    a list of scenarios, e.g.
    [
      {"name": "r-boot",   "src": "/repo", "scenario": "boot",      "out": "/tmp/f/boot"},
      {"name": "r-fps",    "src": "/repo", "scenario": "fps_bench", "out": "/tmp/f/fps",
       "env": {"FPS_SECONDS": "20"}},
      {"name": "r-custom", "src": "/repo", "script": "harness.cjs","out": "/tmp/f/c"}
    ]
  Keys per scenario:
    name        unique sandbox name                       (required)
    src         host dir to archive                       (required)
    scenario    boot | <scenarios/*.cjs stem>             (default boot)
    script      explicit host .cjs (overrides `scenario`)
    out         host artifact dir                         (default <fleet-root>/<name>)
    artifacts   list of extra globs (relative to /app)     (optional)
    budget      per-scenario wall cap, e.g. "12m"          (optional)
    env         env vars injected into the scenario run    (optional)
    warm_snapshot  boot from this baked snapshot, apt skipped (optional)
    image/cpu/mem/disk/port                                (optional overrides)

Usage:
    source /root/.daytona_env
    python3 fleet.py --matrix matrix/round1.yaml --out /tmp/opencode/fleet \
        [--warm-snapshot NAME|auto] [--parallel 3] [--budget 25m] [--keep] [--dry-run]

stdout = exactly ONE JSON summary line; progress -> stderr.  Exit 0 iff all
scenarios pass (partial failures still emit the full summary + teardown-all).
"""
from __future__ import annotations

import argparse
import concurrent.futures as cf
import json
import os
import shlex
import sys
import threading
import time
from pathlib import Path
from types import SimpleNamespace

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import run_playtest as rp  # single-sandbox pipeline (imported, not shelled)
from run_playtest import Pipeline, build_tarball, parse_budget, WARM_PROBE_CMD  # reuse primitives

_REG_LOCK = threading.Lock()


def log(msg: str) -> None:
    print(f"[fleet] {msg}", file=sys.stderr, flush=True)


# ---------------------------------------------------------------------------
# Matrix loading: JSON first-class, YAML via PyYAML or a dependency-free fallback
# that handles the simple `- key: value` list-of-mappings shape we use.
# ---------------------------------------------------------------------------
def _coerce(v: str):
    v = v.strip()
    if v and v[0] in "\"'" and v[-1] == v[0] and len(v) >= 2:
        return v[1:-1]
    low = v.lower()
    if low in ("true", "yes", "on"):
        return True
    if low in ("false", "no", "off"):
        return False
    try:
        return int(v)
    except ValueError:
        pass
    try:
        return float(v)
    except ValueError:
        pass
    return v


def _mini_yaml(text: str):
    """Parse a top-level list of flat `key: value` mappings (our matrix shape).
    Handles nested one-level `env:`/`artifacts:` inline lists like [a, b].
    For arbitrary YAML, install PyYAML — this fallback only covers this schema."""
    items: list[dict] = []
    cur: dict | None = None
    for raw in text.splitlines():
        stripped = raw.strip()
        if not stripped or stripped == "---" or stripped.startswith("#"):
            continue  # blank / doc marker / full-line comment
        line = raw.split(" #")[0].rstrip()  # drop inline " # ..." comments
        if not line.strip():
            continue
        indent = len(line) - len(line.lstrip())
        s = line.strip()
        if s.startswith("- "):
            cur = {}
            items.append(cur)
            s = s[2:].strip()
            indent = indent + 2
        if cur is None:
            raise ValueError("mini-yaml: expected a list of mappings starting with '- '")
        if ":" in s:
            k, _, v = s.partition(":")
            k = k.strip()
            v = v.strip()
            if not v:
                log(f"mini-yaml: nested block '{k}:' ignored — install PyYAML for nested env/artifact blocks")
                continue  # nested block (env:, artifacts: mapping) — unsupported without PyYAML
            if v.startswith("[") and v.endswith("]"):
                parts = [p.strip() for p in v[1:-1].split(",") if p.strip()]
                cur[k] = [_coerce(p) for p in parts]
            else:
                cur[k] = _coerce(v)
    return items


def load_matrix(path: str):
    if path == "-":
        text = sys.stdin.read()
        is_yaml = False
    else:
        p = Path(path)
        text = p.read_text()
        is_yaml = p.suffix.lower() in (".yaml", ".yml")
    if not is_yaml and not text.lstrip().startswith("-") and not text.lstrip().startswith("["):
        # unknown suffix but looks like JSON
        pass
    stripped = text.lstrip()
    if not is_yaml and (stripped.startswith("[") or stripped.startswith("{")):
        data = json.loads(text)
    else:
        try:
            import yaml  # type: ignore
            data = yaml.safe_load(text)
        except ModuleNotFoundError:
            log("PyYAML not installed — using the built-in mini-YAML parser "
                "(handles the simple list-of-mappings matrix shape)")
            data = _mini_yaml(text)
    if isinstance(data, dict):  # allow {scenarios: [...]} or a single scenario
        data = data.get("scenarios", [data])
    if not isinstance(data, list) or not data:
        raise ValueError("matrix must be a non-empty list of scenarios")
    return data


def normalize(entry: dict, fleet_root: Path, default_src: str | None,
              warm_default: str | None, budget_default: float | None) -> dict:
    if not isinstance(entry, dict):
        raise ValueError(f"scenario entry must be a mapping, got {entry!r}")
    name = entry.get("name") or entry.get("sandbox")
    if not name:
        raise ValueError("scenario entry needs a 'name'")
    src = Path(entry.get("src") or default_src or "").resolve() if (entry.get("src") or default_src) else None
    out = entry.get("out")
    out_dir = Path(out) if out else (fleet_root / str(name))
    if not out_dir.is_absolute():
        out_dir = fleet_root / out_dir
    scenario = entry.get("scenario", "boot")
    script = entry.get("script")
    # Resolve scenario -> a .cjs, mirroring run_playtest but also mapping a named
    # scenario to scenarios/<stem>.cjs (e.g. "fps_bench").
    if script:
        script_path = Path(script)
        if not script_path.is_absolute():
            script_path = (HERE / script) if (HERE / script).exists() else (Path.cwd() / script)
    elif scenario and scenario != "boot" and (HERE / "scenarios" / f"{scenario}.cjs").is_file():
        script_path = HERE / "scenarios" / f"{scenario}.cjs"
    else:
        script_path = HERE / "scenarios" / "boot_check.cjs"
    return {
        "name": str(name),
        "src": src,
        "out": out_dir,
        "scenario": scenario,
        "script": str(script_path),
        "artifacts": entry.get("artifacts") or [],
        # FLEET-7 / Director rule: every artifact names its SHA and build class.
        "sha": entry.get("sha") or "",
        "budget": entry.get("budget"),
        "env": entry.get("env") or {},
        # Per-scenario scenario-phase cap. fps_bench with idle+walk x default+perf
        # needs ~4 x (load + 20 s sample) ≈ 200-260 s, well past the single-run
        # pipeline's 240 s default, so this is tunable per matrix entry.
        "scenario_timeout": float(entry.get("scenario_timeout") or 300),
        "warm_snapshot": entry.get("warm_snapshot") or warm_default,
        "image": entry.get("image", "node:22-bookworm"),
        "cpu": int(entry.get("cpu", 4)),
        "mem": int(entry.get("mem", 8)),
        "disk": int(entry.get("disk", 10)),
        "port": int(entry.get("port", 4173)),
        "autostop": int(entry.get("autostop", 60)),
        "playwright": entry.get("playwright", "1.65.2"),
    }


# ---------------------------------------------------------------------------
# Pipeline subclass: add a warm-boot path (create from snapshot + skip apt),
# while leaving run_playtest.py byte-for-byte untouched.
# ---------------------------------------------------------------------------
class FleetPipeline(Pipeline):
    def connect(self):
        warm = getattr(self.a, "warm_snapshot", None)
        try:
            if warm:
                self._connect_warm()
            else:
                super().connect()
        finally:
            # Register EVERY sandbox we create (cold or warm) in the module-level
            # registry, so sweep_teardown() can delete it even if this thread's
            # `finally` never runs (hard crash / killed worker).
            if self.sandbox_id:
                with _REG_LOCK:
                    _CREATED.append((self.client, self.sandbox_id, self.a.name))

    def _connect_warm(self):
        warm = getattr(self.a, "warm_snapshot", None)
        from daytona import Daytona, DaytonaConfig
        from daytona.v0 import CreateSandboxFromSnapshotParams, Resources
        key = (os.environ.get("DAYTONA_KEY") or os.environ.get("DAYTONA_API_KEY")) or os.environ.get("DAYTONA_API_KEY")
        if not key:
            raise RuntimeError("DAYTONA_KEY not set (source /root/.daytona_env)")
        client = Daytona(DaytonaConfig(api_key=key))
        self.client = client
        with self.phase("create"):
            params = CreateSandboxFromSnapshotParams(
                name=self.a.name, snapshot=warm,
                resources=Resources(cpu=self.a.cpu, memory=self.a.mem, disk=self.a.disk),
                auto_stop_interval=self.a.autostop,
            )
            self.sb = client.v0.create(params, timeout=min(300, self.budget.remaining() or 300))
            self.sandbox_id = self.sb.id
            log(f"{self.a.name}: WARM-booted from snapshot '{warm}' id={self.sandbox_id}")

    def apt(self):
        if not getattr(self.a, "warm_snapshot", None):
            return super().apt()
        # Verify the warm snapshot has EVERYTHING a scenario measures with, not
        # just chromium — see WARM_PROBE_CMD. A partial warm image would make the
        # pixel/ffprobe oracles silently meaningless, so fall back to real apt.
        with self.phase("apt"):
            r = self.sb.process.exec(WARM_PROBE_CMD, timeout=60)
            if "WARM_OK" in (r.result or ""):
                log(f"{self.a.name}: apt SKIPPED (warm image)")
                return
            log(f"{self.a.name}: warm image missing chromium — falling back to full apt")
        return super().apt()

    def teardown(self):
        """Delete AND record that we deleted it, so the fleet-wide sweep does not
        re-delete the same sandbox. Daytona rejects a second delete of a
        mid-destruction sandbox ('Sandbox state change in progress'), which the
        first fleet run printed as an alarming 'delete failed' line on a run that
        had in fact cleaned up perfectly."""
        if getattr(self.a, "keep", False) or self.sb is None:
            return super().teardown()
        try:
            self.sb.delete()
            log(f"[teardown] deleted {self.sandbox_id}")
            with _REG_LOCK:
                _DELETED_OK.add(self.sandbox_id)
        except Exception as e:
            log(f"[teardown] delete failed: {e} — leaving it to the fleet sweep")

    # --- scenario phase: DETACHED launch + short-poll -----------------------
    # Why not one `process.exec("node scenario.cjs …", timeout=540)` like the
    # single pipeline: that keeps ONE HTTPS request open for the whole scenario.
    # A 4x20 s FPS bench needs ~200-260 s and any transport/proxy request cap
    # shorter than that aborts the call — the exception then skips `download`,
    # so the run reports a failure AND loses the artifacts it already produced.
    # Launching under `nohup` (same trick the preview phase already uses) and
    # polling with 5 s execs makes the scenario length orthogonal to the
    # transport, and the budget/teardown path stays identical.
    def scenario(self):
        with self.phase("scenario"):
            url = f"http://127.0.0.1:{self.a.port}/"
            # Fleet-wide boot rule (Director): every NON-save scenario navigates
            # ?nosave=1 so a leftover localStorage save can never become the next
            # scenario's initial state. fleet.py has its OWN detached scenario path
            # (it does not call run_playtest.scenario()), so the injection has to be
            # duplicated here — the first version of this change only patched
            # run_playtest and the live wave-2 launch proved it: the URL that actually
            # reached node had no nosave=1. Save/self-test scenarios opt out QASAVE=1.
            if os.environ.get("QASAVE") != "1":
                url += ("&" if "?" in url else "?") + "nosave=1"
            self.boot_url = url
            env = getattr(self.a, "scenario_env", None) or {}
            to = float(getattr(self.a, "scenario_timeout", None) or 300)
            exports = "".join(f"export {k}={shlex.quote(str(v))}; " for k, v in env.items())
            inner = f"{exports}node /app/scenario.cjs {url} /app/artifacts; echo $? > /app/scenario.exit"
            launch = (
                "rm -f /app/scenario.log /app/scenario.exit; "
                f"nohup bash -c {shlex.quote(inner)} >/app/scenario.log 2>&1 </dev/null & "
                "echo LAUNCHED $!"
            )
            out = self.run(launch, cwd="/app", step_timeout=30, check=False)
            log(f"[scenario] detached launch: {out.strip()[-120:]} (cap {int(to)}s)")

            deadline = time.time() + to
            t_launch = time.time()
            exit_code, tick = None, 0
            while time.time() < deadline:
                self.budget.check("scenario")
                r = self.sb.process.exec(
                    "test -f /app/scenario.exit && cat /app/scenario.exit || echo RUNNING", timeout=20)
                res = (r.result or "").strip()
                if res and res != "RUNNING":
                    try:
                        exit_code = int(res.splitlines()[-1].strip())
                    except ValueError:
                        exit_code = -1
                    break
                tick += 1
                if tick % 6 == 5:  # ~30 s heartbeat
                    log(f"[scenario] still running… {int(time.time() - t_launch)}s elapsed "
                        f"(cap {int(to)}s)")
                time.sleep(5)
            if exit_code is None:
                self.run("pkill -f 'node /app/scenario.cjs' || true", step_timeout=20, check=False)
                raise RuntimeError(f"scenario exceeded its {int(to)}s cap (SCENARIO_TIMEOUT)")

            log_out = self.run("tail -c 6000 /app/scenario.log", step_timeout=30, check=False)
            log(f"[scenario] exit={exit_code} stdout tail:\n" + log_out[-1200:])
            # The script prints one JSON summary line last; telemetry.json is the fallback.
            line = ""
            for ln in log_out.strip().splitlines()[::-1]:
                ln = ln.strip()
                if ln.startswith("{") and ln.endswith("}"):
                    line = ln
                    break
            try:
                self.boot_json = json.loads(line) if line else None
            except Exception:
                self.boot_json = {"raw": log_out[-500:]}
            if self.boot_json is None and self._remote_exists("/app/artifacts/telemetry.json"):
                # Partial/incremental telemetry beats nothing (fps_bench rewrites it
                # after EVERY sample, so a timed-out bench still yields real numbers).
                try:
                    tele = self.sb.fs.download_file("/app/artifacts/telemetry.json")
                    self.boot_json = json.loads(tele) if tele else {"raw": log_out[-500:]}
                except Exception:
                    self.boot_json = {"raw": log_out[-500:]}
            if self.boot_json is None:
                self.boot_json = {"raw": log_out[-500:]}
            self.boot_json.setdefault("exit_code", exit_code)
            # Boot-isolation audit trail must be PRESENT and honest on every row
            # (Director's "silence must not read as a pass"). Scenarios that call
            # assertFreshBoot already carry a three-valued save_isolation; these
            # defaults make the absence explicit instead of invisible.
            self.boot_json.setdefault("boot_url", getattr(self, "boot_url", None))
            self.boot_json.setdefault(
                "save_isolation", "not-recorded (scenario did not call assertFreshBoot)")
            # Same rule for the gm-seam sentinel ring: the field is not optional, and
            # 'no ring at this SHA' must be distinguishable from 'ring present and
            # empty'. A missing seam is a CONTRACT GAP, never a scenario failure, so
            # this never touches `ok`.
            self.boot_json.setdefault(
                "sentinels", "not-harvested (scenario did not drain __WOW_DEBUG__.sentinels)")
            if exit_code != 0:
                log(f"[scenario] scenario exited {exit_code} — keeping its telemetry, marking not-ok")
                self.boot_json["ok"] = False


# A sandbox that is DESTROYING/DESTROYED/STOPPED is already paid for and cannot
# execute anything — only these two states mean "still holding a VM".
_ALIVE_STATES = ("STARTED", "STARTING")


def _state_of(s) -> str:
    return str(getattr(s, "state", "") or "").upper()


def _teardown_verified(keep: bool, wait_s: float = 150.0) -> dict:
    """Post-run PROOF of cleanup, by polling `list()` until our sandboxes are
    actually gone — measured, not assumed.

    Why poll instead of one list(): Daytona's delete is asynchronous, so a
    single immediate list() sees a sandbox we DID delete still sitting in the
    list in a transitional state. The first fleet run proved this — it reported
    `verified:false` for a run whose sandboxes were all genuinely gone seconds
    later (a false alarm that would have wasted an operator's investigation).
    So: poll up to `wait_s`, treat DESTROYING/STOPPED as settling (reported but
    not a failure), and only STARTED/STARTING counts as a real leak.
    Margin, measured 2026-12-05 (single warm-snapshot create -> delete -> poll
    every 4 s): the sandbox was absent from list() within ONE poll of delete()
    returning (< 4 s). The Director independently observed a deleted sandbox
    STILL LISTED AS STARTED right after delete() returned — which is why the
    leak verdict belongs only at the deadline: ours_alive recomputes per poll
    and keeps retrying, so a post-delete STARTED costs one extra retry, never
    a false alarm. wait_s=150 is a ~37x margin on the measured lag; an entry
    still STARTED at 150 s is a real leak, and this function is allowed to
    scream about it and be believed."""
    info = {"verified": False, "polled_s": 0.0, "attempts": 0, "total_alive": None,
            "ours_alive": [], "ours_settling": [], "other_alive": []}
    if keep:  # --keep means "leave them on purpose" — nothing to verify
        info["skipped"] = "--keep"
        return info
    t0 = time.time()
    try:
        from daytona import Daytona, DaytonaConfig
        client = Daytona(DaytonaConfig(api_key=(os.environ.get("DAYTONA_KEY") or os.environ.get("DAYTONA_API_KEY"))))
        with _REG_LOCK:
            ours = {sid for _, sid, _ in _CREATED if sid}
        while True:
            info["attempts"] += 1
            listed = list(client.v0.list())
            info["total_alive"] = len(listed)
            alive, settling, other = [], [], []
            for s in listed:
                sid, nm = getattr(s, "id", None), getattr(s, "name", "?")
                st = _state_of(s)
                if sid in ours:
                    (alive if any(k in st for k in _ALIVE_STATES) else settling).append(
                        f"{nm}({sid}) {st}")
                else:
                    other.append(f"{nm} {st}")
            info["ours_alive"], info["ours_settling"] = alive, settling
            info["other_alive"] = sorted(other)
            info["polled_s"] = round(time.time() - t0, 1)
            if not alive and not settling:
                info["verified"] = True
                break
            if time.time() - t0 > wait_s:
                break
            time.sleep(5)
    except Exception as e:
        info["error"] = f"{type(e).__name__}: {e}"
    return info


_CREATED: list = []  # (client, sandbox_id, name) for the teardown-all sweep
_DELETED_OK: set = set()  # sandbox ids whose own teardown already deleted them


def run_one(sc: dict, tarball: Path, keep: bool, fleet_deadline: float | None) -> dict:
    name = sc["name"]
    # Per-scenario budget: min(entry, remaining-fleet - grace) so a runaway can't
    # outlive the overall fleet wall-clock cap.
    entry_b = parse_budget(sc["budget"]) if sc["budget"] else None
    budget = None
    if fleet_deadline:
        rem = fleet_deadline - time.time() - 45  # leave grace for download+teardown
        budget = min(entry_b or 1e9, max(180, rem))
    elif entry_b:
        budget = entry_b
    args = SimpleNamespace(
        name=name, src=str(sc["src"]), scenario=sc["scenario"], script=sc["script"],
        artifacts=sc["artifacts"], out=str(sc["out"]), keep=keep,
        budget=(f"{int(budget)}s" if budget else None), image=sc["image"],
        cpu=sc["cpu"], mem=sc["mem"], disk=sc["disk"], autostop=sc["autostop"],
        port=sc["port"], playwright=sc["playwright"],
        warm_snapshot=sc["warm_snapshot"], scenario_env=sc["env"],
        scenario_timeout=sc["scenario_timeout"],
    )
    Path(args.out).mkdir(parents=True, exist_ok=True)
    pl = FleetPipeline(args)
    log(f"{name}: start (src={sc['src']} scenario={sc['scenario']} warm={sc['warm_snapshot'] or 'cold'})")
    try:
        summary = pl.execute(tarball, Path(sc["script"]))
    except Exception as e:  # execute() already tries/finally-teardowns; be belt+braces
        log(f"{name}: thread-level error: {e}")
        summary = {"ok": False, "sandbox": name, "error": f"{type(e).__name__}: {e}"}
    summary.setdefault("scenario", sc["scenario"])
    summary.setdefault("script", sc["script"])
    summary["warm_snapshot"] = sc["warm_snapshot"]
    # FLEET-7. The row used to carry only a label typed into a matrix. It now carries the
    # hash of the exact tarball we uploaded, so "this row measured SHA X" is checkable
    # against bytes instead of against my own bookkeeping.
    try:
        from run_playtest import tarball_sha256
        summary["build_class"] = {
            "sha_label": sc.get("sha") or None, "src": str(sc["src"]),
            "tarball": str(tarball), "tarball_sha256": tarball_sha256(Path(tarball)),
            "build_class_kind": "merged SHA" if (sc.get("sha")) else "tree (unlabelled)",
        }
    except Exception as e:
        summary["build_class"] = {"sha_label": sc.get("sha") or None, "src": str(sc["src"]),
                                  "tarball": str(tarball), "tarball_sha256": None,
                                  "attestation_error": str(e)}
    # Round-2 rule: a row must be readable without asking the author. verdict / sha / build
    # class / clock / attribution, derived from telemetry (see verdict_for).
    vd, at = verdict_for(summary)
    summary["verdict"] = vd
    summary["attribution"] = at
    summary["build_sha"] = sc.get("sha") or "UNLABELLED (matrix row carried no sha)"
    summary["clock"] = clock_of(summary)
    bc = summary.get("build_class") or {}
    summary["build_class_kind"] = bc.get("build_class_kind") or "unknown"
    summary["tarball_sha256"] = bc.get("tarball_sha256")
    log(f"{name}: done ok={summary.get('ok')} verdict={vd} dur={summary.get('duration_s')}s")
    return summary



def verdict_for(row: dict) -> tuple[str, str]:
    """Derive (verdict, attribution) from what the scenario actually reported.

    The Director's rule: an absent field is loud and a verdict is not optional. So this is
    derived from telemetry, never typed by hand, and the four verdicts mean distinct things:
      PASS          every gate in the row is true and the build it measured is its own build
      FAIL          a gate is false on evidence the harness itself is clean about (game-side)
      UNMEASURABLE  the harness could not produce a valid measurement (attribution=harness)
      INCONCLUSIVE  measured fine, but the judgement needs a human eye (or a P0 row is UNMEASURED)
    """
    if row.get("error"):
        return "UNMEASURABLE", "harness: scenario crashed: " + str(row.get("error"))[:120]
    tele = row.get("scenario_summary") or row
    prov = tele.get("provenance") or {}
    if isinstance(prov, dict) and prov.get("served_matches_own_dist") == "MISMATCH":
        # FLEET-7: measuring another SHA's bundle invalidates every claim in the row.
        return "UNMEASURABLE", "harness: bundle provenance MISMATCH (row label != bytes executed)"
    if tele.get("save_isolation") == "NOT-ENFORCEABLE":
        return "UNMEASURABLE", "harness: save isolation not enforceable at this SHA"
    if tele.get("unmeasurable"):
        return "UNMEASURABLE", "harness: " + str(tele.get("unmeasurable"))[:160]
    if str(tele.get("verdict", "")).upper() in ("UNMEASURED", "UNMEASURABLE"):
        return "UNMEASURABLE", "harness: scenario reported " + str(tele.get("verdict")) + ": " + str(tele.get("reason", ""))[:120]
    if tele.get("verdict_class") == "visual_review_required":
        return "INCONCLUSIVE", "awaiting human visual review (no oracle is trusted for this defect)"
    gates = tele.get("gates") or {}
    gate_fails = {k: v for k, v in gates.items() if v is False}
    g = (tele.get("gate") or {}) if isinstance(tele.get("gate"), dict) else {}
    # A published threshold comparison that came back false is a FAIL even when `ok` is true:
    # reporting fps below threshold as below threshold is a standing rule.
    below = {k: v for k, v in g.items() if (k.endswith("meets_threshold") and v is False)
             or (k.startswith("fps_") and isinstance(v, str) and "BELOW THRESHOLD" in v)}
    if tele.get("ok") is True and not gate_fails and not below:
        return "PASS", None
    if below:
        return "FAIL", "game: published threshold not met: " + ", ".join(sorted(below))[:160]
    if gate_fails and tele.get("ok") is not True:
        return "FAIL", "game: gate(s) false: " + ", ".join(sorted(gate_fails))[:160]
    if tele.get("ok") is False:
        return "FAIL", "game: scenario ok=false (see defects/failure fields)"
    # ok true but some gate reported false: say INCONCLUSIVE rather than pretend either way
    return "INCONCLUSIVE", "gates reported false while ok=true: " + ", ".join(sorted(gate_fails))[:160]


def clock_of(row: dict) -> str:
    """Name the clock of every timing field in the row, or say that the scenario didn't."""
    tele = row.get("scenario_summary") or row
    for k in ("clock_legend", "clock_note", "clock"):
        v = tele.get(k)
        if v:
            return v if isinstance(v, str) else json.dumps(v)
    return "ABSENT from telemetry — timings in this row are wall-clock unless the artifact says otherwise"



def sweep_teardown(keep: bool) -> int:
    """Backstop: delete any fleet sandbox still alive (threads whose finally
    somehow didn't run, or partial creates). Returns count deleted.

    Sandboxes whose OWN teardown already deleted them are skipped: re-deleting
    one that is mid-destruction is not an error but Daytona answers
    'Sandbox state change in progress', and printing that as a failure makes a
    clean run look broken (it did, on the first fleet run)."""
    if keep:
        return 0
    with _REG_LOCK:
        our_ids = {sid for _, sid, _ in _CREATED if sid}
        done = set(_DELETED_OK)
    our_ids -= done
    if not our_ids:
        return 0
    try:
        from daytona import Daytona, DaytonaConfig
        client = Daytona(DaytonaConfig(api_key=(os.environ.get("DAYTONA_KEY") or os.environ.get("DAYTONA_API_KEY"))))
        deleted = 0
        for sb in client.v0.list():
            if getattr(sb, "id", None) in our_ids:
                try:
                    sb.delete()
                    deleted += 1
                    log(f"sweep: deleted leftover {getattr(sb,'name','?')} ({sb.id})")
                except Exception as e:
                    if "state change in progress" in str(e).lower():
                        log(f"sweep: {sb.id} already being destroyed — fine")
                    else:
                        log(f"sweep: {sb.id} delete failed: {e}")
        return deleted
    except Exception as e:
        log(f"sweep: list() failed ({e}) — {len(our_ids)} sandbox(es) may need manual cleanup")
        return 0


def main() -> int:
    ap = argparse.ArgumentParser(description="DAYTONA FLEET: concurrent scenario matrix runner")
    ap.add_argument("--matrix", required=True, help="JSON/YAML matrix file, or '-' for stdin")
    ap.add_argument("--out", required=True, help="fleet root; per-scenario dirs default under it")
    ap.add_argument("--src", help="default src for scenarios that omit it")
    ap.add_argument("--warm-snapshot", help="boot all from this baked snapshot, or 'auto' to ensure-build one")
    ap.add_argument("--parallel", type=int, help="max concurrent sandboxes (default: #scenarios)")
    ap.add_argument("--budget", default="25m", help="overall fleet wall cap, e.g. 25m")
    ap.add_argument("--keep", action="store_true", help="debug: skip teardown of all sandboxes")
    ap.add_argument("--dry-run", action="store_true", help="validate+print the matrix, provision nothing")
    a = ap.parse_args()

    fleet_root = Path(a.out).resolve()
    fleet_root.mkdir(parents=True, exist_ok=True)
    try:
        raw = load_matrix(a.matrix)
    except Exception as e:
        log(f"FATAL matrix: {e}")
        print(json.dumps({"ok": False, "error": f"matrix: {e}"}))
        return 2

    # Fleet-level warm resolution (once, before any sandbox).
    warm_default = a.warm_snapshot
    if warm_default == "auto":
        import warm_image as wi
        nm = wi.warm_snapshot_name(wi.DEFAULT_BASE_IMAGE)
        log(f"resolving warm snapshot via auto-ensure: {nm}")
        rc = wi.cmd_ensure(SimpleNamespace(name=nm, base=wi.DEFAULT_BASE_IMAGE,
                                          cpu=4, mem=8, disk=10, budget=900.0))
        warm_default = nm if rc == 0 else None
        if warm_default is None:
            log("auto warm build failed -> running all scenarios COLD")

    scenarios = []
    try:
        for e in raw:
            scenarios.append(normalize(e, fleet_root, a.src, warm_default, parse_budget(a.budget)))
    except Exception as e:
        log(f"FATAL scenario: {e}")
        print(json.dumps({"ok": False, "error": f"scenario: {e}"}))
        return 2

    if a.dry_run:
        dry = [{"name": s["name"], "src": str(s["src"]), "scenario": s["scenario"],
                "script": s["script"], "out": str(s["out"]),
                "warm": s["warm_snapshot"]} for s in scenarios]
        print(json.dumps({"ok": all(Path(s["script"]).is_file() and Path(s["src"]).is_dir() for s in scenarios),
                          "dry_run": True, "n": len(scenarios), "scenarios": dry}, indent=2))
        return 0

    fleet_budget = parse_budget(a.budget)
    fleet_deadline = time.time() + fleet_budget if fleet_budget else None
    max_workers = a.parallel or len(scenarios)

    # Build one tarball per UNIQUE src up front (cheap, avoids duplicate work / races).
    tars: dict[str, Path] = {}
    tar_meta: dict[str, dict] = {}
    import tempfile
    tmp_root = Path(tempfile.mkdtemp(prefix="daytona_fleet_"))
    for s in scenarios:
        key = str(s["src"])
        if key not in tars:
            src = s["src"]
            if not src or not src.is_dir():
                log(f"FATAL: src not a dir for {s['name']}: {src}")
                print(json.dumps({"ok": False, "error": f"src not a dir: {src}"}))
                return 2
            # FLEET-7: a UNIQUE output name per src. build_tarball used to write a fixed
            # 'src.tar.gz' into this one shared dir, so every key in `tars` pointed at the same
            # file (the last tree built) and mixed-SHA waves measured one build everywhere.
            tars[key] = build_tarball(src, tmp_root, name=str(s.get('sha') or src.name))
            # Build class recorded up front so every harvested artifact can name the exact
            # bytes it measured, not just a label someone typed into a matrix.
            try:
                from run_playtest import tarball_sha256
                tar_meta[key] = {'src': str(src), 'tarball': str(tars[key]),
                                 'tarball_sha256': tarball_sha256(tars[key])}
            except Exception as e:  # never fail a wave over bookkeeping
                tar_meta[key] = {'src': str(src), 'tarball': str(tars[key]), 'tarball_sha256': None,
                                 'error': str(e)}

    log(f"launching {len(scenarios)} scenario(s), max {max_workers} concurrent, budget {a.budget}")
    t0 = time.time()
    results: list[dict] = []
    interrupted = None
    try:
        with cf.ThreadPoolExecutor(max_workers=max_workers) as ex:
            futs = {ex.submit(run_one, s, tars[str(s['src'])], a.keep, fleet_deadline): s for s in scenarios}
            for fut in cf.as_completed(futs):
                s = futs[fut]
                try:
                    results.append(fut.result())
                except Exception as e:
                    results.append({"ok": False, "sandbox": s["name"], "scenario": s["scenario"],
                                    "error": f"{type(e).__name__}: {e}"})
    except KeyboardInterrupt as e:
        interrupted = e
        log("INTERRUPTED — forcing teardown-all")
    finally:
        deleted = sweep_teardown(a.keep)
        # Hard proof, not intent: ask the API what is actually still alive.
        teardown = _teardown_verified(a.keep)
        if teardown.get("verified"):
            log(f"TEARDOWN VERIFIED: 0 of our sandboxes alive "
                f"(org total alive: {teardown.get('total_alive')})")
        elif a.keep:
            log(f"--keep: leaving sandboxes alive -> {teardown.get('ours_alive')}")
        else:
            log(f"TEARDOWN INCOMPLETE — still alive: {teardown.get('ours_alive')} "
                f"(error: {teardown.get('error')})")

    results.sort(key=lambda r: r.get("sandbox", ""))
    n_ok = sum(1 for r in results if r.get("ok"))
    summary = {
        "ok": n_ok == len(scenarios) and interrupted is None,
        "wall_s": round(time.time() - t0, 1),
        "fleet_budget": a.budget,
        "warm_snapshot": warm_default,
        "n_scenarios": len(scenarios),
        "n_ok": n_ok,
        "n_failed": len(scenarios) - n_ok,
        "swept_deleted": deleted,
        "teardown": teardown,
        "interrupted": interrupted is not None,
        "root": str(fleet_root),
        "results": results,
    }
    (fleet_root / "results.json").write_text(json.dumps(summary, indent=2))
    print(json.dumps(summary))
    if interrupted is not None:
        return 130
    return 0 if summary["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
