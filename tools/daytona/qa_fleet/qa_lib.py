#!/usr/bin/env python3
"""QA FLEET shared library — lane `qa-review-daytona-fleet` (L2 owner).

EXTENDS `tools/daytona/fleet.py`; it does not rewrite it. Everything that made the
Round-1/2 fleet trustworthy is inherited verbatim (phases, budgets, detached
scenario launch + short polling, name-conflict resolution, teardown sweep,
`_teardown_verified` proof). This file adds exactly what this lane needs:

  * **npm-free serving** — the game is built on the host, `dist/` is tarred into the
    sandbox and served by `python3 -m http.server`. The sandbox never runs npm install
    of the project's dependencies nor `vite build`; only `playwright-core` is fetched,
    because the driver needs it. (Reason: `npm install`/`vite build` in-sandbox is the
    flake that ate two Round-2 waves, and it also means the row measures a build the
    reviewer never saw. Serving our own dist removes both.)
  * **build identity is a builder obligation** (Director defect-A, 2026-12-06):
    `vite.config.ts:10` stamps the page from `process.env.BUILD_SHA`, so EVERY host
    build feeding this pipeline must run `BUILD_SHA=$(git -C <src> rev-parse --short
    HEAD) npm run build` — a bundle built without it stamps 'unknown' and makes the
    page-reported identity inert (byte-hash joins were the workaround; they do not
    scale). `run_playtest.py`'s in-sandbox path exports the host sha itself now.
  * **scenarios are SINGLE files** (Director constraint-C): `--script` uploads one
    file to `/app/scenario.cjs`; a sibling `require()` CANNOT resolve in the sandbox.
    Be self-contained, or stage helpers under `/app/tools/` yourself and require
    those absolute paths. Copy helpers from `qa_fleet/probes.cjs` into your file.
  * **lane-copy HARDENING: extract-to-scratch-then-copy, never tar into a
    worktree root** (Director hardening order, 2026-12-06, from the silent-
    restore investigation): the confirmed restore fits `git archive <ref> --
    tools/daytona/qa_fleet | tar -x` landing in a FOREIGN worktree root via
    one mistargeted -C or cwd drift — every seat lawfully runs this idiom
    (the contract's own copy law), so the fix is mechanical, not accusatory:
    `git archive ... | tar -x -C /tmp/opencode/pull-<lane>-$$` then `cp` the
    files you need; if a script pipes with -C, it must FIRST assert
    `[[ "$DEST" == /tmp/* ]] || exit` (one echo + one test). This lib's own
    tar verbs are create-only host-side (run_playtest.py:110-132) and its
    extracts run IN-SANDBOX (/app) — worktree roots are not in the lineage;
    keep it that way. A worktree root is somebody's LIVE EDITING TREE: untar
    over it and attribute-preserving entries silently revert in-flight edits
    — the commit is the witness, but the scratch is the safe landing zone.
  * **the close-out gate list runs as its own steps, in-order, per command**
    (Director routings, 2026-12-06): (1) marker scan; (2) py_compile sweep of
    every .py touched; (3) the Director's content-aware merge_gate on any
    merge; (4) `node tools/qa/argslot_gate.cjs` — the fixture-aware wrapper of
    the combat lane's SELF-PROVING arg-slot sweeper (self-test: refuses to
    print a count without flagging the known-bad 143b18a shape, so its zero is
    earned; wrapper adds the committed fixture allow-list
    tools/qa/argslot_fixtures.json so deliberate demo arms print as FIXTURE
    not offender). Dated (pre-calibration): the raw tool first exited 1 on
    healthy trees (prose counted); the comment-blanking calibration made
    clean trees exit 0 (127 calls / 2 executable demo arms / self-test still
    flagging) — the wrapper's parse-don't-trust design predates and survives
    the change. Acceptance bar for ANY future sweeper the fleet writes
    (rule 26): self-red-proving on every run, committed fixture vocabulary,
    drift of a listed fixture is itself a RED, and RUN THE GATE ON THE TREE
    IT GATES before distributing it.
  * **kill only the PID you started** (host port incident, 2026-12-06,
    Director rule): a lane's `pgrep -f 'http.server'` cleanup killed SIBLING
    servers — two hosts' serves dead UNRESTORABLE (cwd lost with the process),
    two restored only because dists were on disk. `pkill -f <pattern>` on
    command lines and `pgrep -f <generic name>` for cleanup are ONE family:
    pattern-matching kills what MATCHES, not what you own. Contract: capture
    `$!` of every serve you start, kill exactly those PIDs; port-scoped patterns
    are a fallback, never primary. (Reading a PID by port pattern is a
    different verb — this lib's `pgrep -f 'http.server <port>'` is identity
    READ-ONLY for served_assert; servers here die with their sandbox.) Any
    queued host-local run pointed at a dead port re-serves from its OWN dist
    on a fresh port and re-asserts served-bundle identity before measuring —
    an identity fence catches a wrong bundle, but a dead port just fails the
    arm, so check before launch, not mid-row.
  * **drivers must guarantee the browser dies with the driver** (UI lane's
    cleanup audit, Director routing 2026-12-06: 5,918 orphaned headless
    chromians found on the host, ppid=1, median 4.7 h — my later census 9,800,
    the leak is live): graceful `browser.close()` is PROVEN INSUFFICIENT —
    every timeout, pkill, or OOM mid-run leaks one. Contract: launch with a
    per-run `--user-data-dir` and reap on that path, or run the driver in its
    own process group and kill the GROUP on exit. Say it plain so nobody
    expects fps: their MEASURED NEGATIVE is 0.0 GiB RSS / 0 CPU — a real
    PID-slot leak and NOT a load fix; this is hygiene, never an attribution
    for any performance change.
  * **click-timing rows wait on CONDITIONS, not delays** (UI lane's ablation,
    Director order 2026-12-06): the loot clicker polling the world while frames
    run 100-283 ms under load flakes STRUCTURALLY — the same byte-identical
    bundle scored 85/91 vs 90/91 split purely by 5-min loadavg. Kill rows
    already return corpse.x/z: read them and wait on world state (corpse
    present, window open, chat line counted), never a sleep. Standing
    interpretation rule while conversions land: **loot-family reds at
    frameMedian >= ~200 ms are LOAD, not lane signal — quote the rule when
    adjudicating.**
    THE GENERAL LAW (dt-clamp, combat lane measured twice, Game.ts:198
    `dt = Math.min(0.1, raw)` per frame): on this instrument 2.3 s of GAME
    time measured 5274 ms of WALL time — ANY wall-clock settle or timeout
    budget is a wrong-UNIT guess, and both naive 'fixes' (instant read, fixed
    2.8 s wait) landed inside a still-peaking pulse and printed a plausible
    regression. Unit-level rule: EVERY timed-effect row (cooldowns, buffs,
    hitstop, animation-completion — not just clicks and camera) settles on a
    waitForFunction of the object's OWN state, generous ceiling, and carries a
    `settledByPredicate` + `settleWallMs` pair so a non-settling scene reports
    FOURTH COSTUME, and the broadening sentence that unifies all four
    (loot lane's easing-camera finding, Director routing 2026-12-06): a
    follow-camera STILL EASING after a teleport makes a far pick-sphere a few
    pixels, and a projection aimed off the unsettled camera silently misses —
    their B38 far-silent P0's FINAL WORD was 'the harness, not the game, was
    wrong'; the router answered every press; the one silent branch
    (empty-ground -> clear-target) is CLASSIC. Law: re-project until the
    target's PIXEL stops moving, re-project AT THE PRESS INSTANT, REFUSE the
    row on >3 px drift under the button (their instrument refused 4/12 rows
    the old one would have scored silent). The one sentence: ANY QUANTITY THE
    READ CONSUMES MUST BE PROVEN SETTLED — INCLUDING THE SCREEN COORDINATE
    ITSELF. Two row-shapes ride with it (their self-caughts): a RATE row
    carries samples+interval+window in the row itself (an 8 s window passed as
    an interval printed 0.12/s from TWO samples — a rate that can't be one
    must not be quotable); and a probe that calls game methods records the
    REAL predicate (typeof === 'function') into its own output — a number
    printed by a mechanism nobody verified exists is the silent-mislabel
    family at its purest. Helpers: probes.cjs rateRow() / methodProbe().
    ITSELF — 'the scene never settled' is an ANSWER; helper: probes.cjs
    settledWait().
  * **git stash is REPOSITORY-GLOBAL, not per-worktree** (UI lane's A/B
    disaster, same silent-mislabel class as scenario-env): another lane's WIP
    sat one slot below theirs in the same repo; a pop-refusal carried THEIR
    script onto a pre-fix build measured under an after-fix label. This fleet
    runs many workers on ONE repo — the safe idiom is mandatory: copy-aside +
    BASE_REV source selection + cmp-verified restore + bundle-identity label
    pinning that REFUSES to measure otherwise. No stash in this lineage today
    (audited 2026-12-06); this bullet is what keeps it that way.
  * **cited_evidence_sweep runs as PART OF WRITING evidence, before commit**
    (UI lane's 7-unfalsifiable-citations hour, adopted wording): every path a
    doc row cites gets git ls-files --error-unmatch AT WRITE TIME, not at
    close-out — a citation verified after the doc has sat an hour is a
    citation that could have rotted (and theirs: 2 wrong paths in READMEs
    they themselves had written that same hour).
  * **quest turn-in flows must click the QUEST ROW first** (Director driver-trap,
    2026-12-06, from vendor/trainer re-land): `Dialogue.ts:102` sets
    `mode=turnin` ONLY inside the quest-row click handler — a gossip-mode window
    has NO `.stone-btn.complete` button at all. Click NPC → look for Complete
    reports a FALSE game defect (missing button = your premise, not the game's;
    rule 15 shape: the row is INCONCLUSIVE-harness when the row-click never
    happened). Every complete-button assertion names the quest row it clicked.
  * **visibility probes must be ancestor-effective** (Director trap-D): three.js
    `obj.visible`/`isVisible()` per-mesh checks OVER-REPORT — PropTable-style
    landmark groups hide via a ROOT `.visible=false`, which leaves every child
    reporting itself visible. Walk the ancestor chain (`probes.cjs:
    visibleAncestors`), or measure nothing.

  * **served-artifact assertion** — before any scenario runs, the served `index.html`
    is fetched and compared, byte-for-byte and by bundle filename, to the host dist that
    was uploaded. `200` proves a port answers; this proves the page runs MY artifact.
    A mismatch raises, so no row can be published against a stranger's build.
  * **sandbox attribution + a fleet-wide cap gate** — every sandbox this lane creates is
    appended to a ledger (`QA_LEDGER`, default `/tmp/opencode/qa_fleet/ledger.jsonl`),
    and `preflight` refuses to start a wave that would put more than `QA_FLEET_CAP`
    sandboxes on the account. Sandboxes not in the ledger are never touched.

Import form used by the lane:

    from qa_lib import QaFleetPipeline          # and patch fleet.FleetPipeline
    from qa_lib import client, preflight, dist_tarball, bundle_name_of
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import shlex
import sys
import tarfile
import tempfile
import threading
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
DAYTONA_DIR = HERE.parent
sys.path.insert(0, str(DAYTONA_DIR))

import fleet  # noqa: E402  (merged runner: FleetPipeline, sweep_teardown, _teardown_verified)
import run_playtest as rp  # noqa: E402

LEDGER = Path(os.environ.get("QA_LEDGER", "/tmp/opencode/qa_fleet/ledger.jsonl"))
CAP = int(os.environ.get("QA_FLEET_CAP", "18"))
NAME_PREFIX = os.environ.get("QA_FLEET_PREFIX", "qa3-")
_LEDGER_LOCK = threading.Lock()

# `<script type="module" crossorigin src="/assets/index-<hash>.js">`
_BUNDLE_RE = re.compile(r"""(?:src|href)\s*=\s*["']/?([\w./@-]+\.js)""")

# ---------------------------------------------------------------------------
# Protocol version — the Director's ruling (3) after the fps instrument flag
# ---------------------------------------------------------------------------
# A fleet row is only comparable to another row if the whole measurement
# contract was identical. That contract is NOT just the build: it is also the
# browser flags, because the Abbey adaptive rows turned out to report p50
# pinned at exactly 183/200 ms across 2x triangle movement — 200 ms is a 5 Hz
# rAF supply period, so if `--disable-frame-rate-limit`-class flags change the
# answer, every pre-flag adaptive number becomes a different measurement, not
# a better one. So each row carries `protocol` and rows are only ever compared
# within one version. Pre-version rows are published but marked incomparable —
# never quietly re-scored — and control arms (quarter-res, ?nodress) are
# separate ARMS in the same version, never blended into a build's score.
PROTOCOL_VERSION = os.environ.get("QA_PROTOCOL_VERSION", "qa-fleet/1")

# The exact chromium launch args every qa_fleet scenario uses (see e.g.
# abbey_fps.cjs). v1 = no rAF-unthrottle flags.
PROTOCOL_BROWSER_ARGS = [
    "--no-sandbox", "--disable-dev-shm-usage", "--use-gl=angle",
    "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
    "--enable-webgl", "--ignore-gpu-blocklist",
]

RIG_UNMEASURABLE_WORDING = (
    "UNMEASURABLE (rig): the adaptive metric could not resolve the game's cost on this "
    "environment; the bar is unrebutted, not missed."
)


def protocol_stamp(browser_args: list[str] | None = None) -> dict:
    """Machine-readable measurement contract, stamped into every row.

    Arm-aware by design (fps-instrument-check, 2026-12-06): an instrument audit
    relaunches the browser inside one row with extra flags
    (`--disable-frame-rate-limit` …). If the stamp were a constant, that arm
    would file itself under qa-fleet/1 and blend with the very numbers it is
    testing. So: pass the arm's ACTUAL launch args and a differing set derives
    its own version tag (`qa-fleet/1+args-<hash>`). The fleet default stays 1
    until the Director adopts unthrottled as the new normal — at which point
    PROTOCOL_BROWSER_ARGS gains the flags and rows re-stamp to qa-fleet/2.
    """
    args = list(browser_args) if browser_args is not None else list(PROTOCOL_BROWSER_ARGS)
    canonical = args == list(PROTOCOL_BROWSER_ARGS)
    version = PROTOCOL_VERSION if canonical else (
        PROTOCOL_VERSION + "+args-"
        + hashlib.sha256("\n".join(args).encode()).hexdigest()[:8])
    return {
        "version": version,
        "browser_args": args,
        "raf_unthrottle_flags": any(
            f in args for f in ("--disable-frame-rate-limit", "--disable-gpu-vsync",
                                "--bursting-rate-limit")) or
            any(a.startswith("--bursting-rate-limit") for a in args),
        "served_assert_required": True,
        "boot_classes": ["cold", "warm"],   # lifetimes comparable only within a class
        "wording": {"unmeasurable_rig": RIG_UNMEASURABLE_WORDING},
    }



def log(msg: str) -> None:
    print(f"[qa-fleet] {msg}", file=sys.stderr, flush=True)


# ---------------------------------------------------------------------------
# Daytona client + ledger (attribution) + cap gate
# ---------------------------------------------------------------------------
def api_key() -> str:
    key = os.environ.get("DAYTONA_API_KEY") or os.environ.get("DAYTONA_KEY")
    if not key:
        raise RuntimeError("DAYTONA_API_KEY/DAYTONA_KEY unset — source /root/.daytona_env")
    return key


def client():
    from daytona import Daytona, DaytonaConfig
    return Daytona(DaytonaConfig(api_key=api_key()))


def _ledger_append(entry: dict) -> None:
    LEDGER.parent.mkdir(parents=True, exist_ok=True)
    entry = dict(entry, ts=round(time.time(), 1), clock=time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()))
    with _LEDGER_LOCK:
        with LEDGER.open("a") as fh:
            fh.write(json.dumps(entry) + "\n")


def owned_ids() -> dict:
    """sandbox_id -> owner, from OUR ledger only. Sandboxes we never created are
    not in here, and nothing in this lane deletes one that is not in here."""
    out: dict[str, str] = {}
    if not LEDGER.exists():
        return out
    for ln in LEDGER.read_text().splitlines():
        ln = ln.strip()
        if not ln:
            continue
        try:
            e = json.loads(ln)
        except Exception:
            continue
        sid = e.get("sandbox_id")
        if not sid:
            continue
        if e.get("kind") == "delete":
            out.pop(sid, None)
        elif e.get("kind") == "create":
            out[sid] = e.get("owner", "?")
    return out


def _open_rows() -> list:
    """Ledger creates with no delete: [(sandbox_id, name, owner, ts)]."""
    created: dict[str, tuple] = {}
    if not LEDGER.exists():
        return []
    for ln in LEDGER.read_text().splitlines():
        ln = ln.strip()
        if not ln:
            continue
        try:
            e = json.loads(ln)
        except Exception:
            continue
        sid = e.get("sandbox_id")
        if not sid:
            continue
        if e.get("kind") == "delete":
            created.pop(sid, None)
        elif e.get("kind") == "create":
            created[sid] = (e.get("name"), e.get("owner", "?"), float(e.get("ts") or 0))
    return [(sid, *v) for sid, v in created.items()]


def find_open_by_name(name: str) -> list:
    """The zero-risk half of the conflict fix (records worker, 2026-12-06): a
    DaytonaConflictError says a NAME exists but points at no id. The ledger's
    unclosed create for that name IS the pointer. Read-only; call it from any
    conflict handler so the owner sees an id to act on, never a bare name."""
    return [r for r in _open_rows() if r[1] == name]


def reap_on_conflict(name: str, requester_owner: str,
                     grace_s: float = 600.0) -> dict:
    """Delete the sandbox LEAKED BY THE REQUESTING OWNER that squats on `name`.

    Proposed by the records worker after its SIGTERMed wave left four started
    sandboxes whose names then killed four later rows (UNMEASURABLE, 0.2 s) —
    its own leak, its own rows, and `reap_stale` cannot see it by design
    (those ids are PRESENT in the live list). Deleting a leaked sandbox is
    inside the fleet contract only when attribution says it is yours, so three
    gates run before anything is deleted, and every outcome is returned, never
    silently swallowed:

      1. the open ledger row for `name` must exist            (attribution)
      2. its owner must equal `requester_owner`               (never foreign)
      3. it must be older than `grace_s`                      (never a live
         in-flight sandbox of a parallel same-owner wave)
    """
    hits = find_open_by_name(name)
    if not hits:
        return {"action": "none", "why": f"no unclosed ledger create named {name}; "
                "the squatting sandbox predates this ledger or was created outside qa_lib"}
    sid, nm, owner, ts = hits[0]
    if owner != requester_owner:
        return {"action": "refused", "sandbox_id": sid, "found_owner": owner,
                "why": f"row belongs to owner={owner}, not {requester_owner}; this "
                       "function never deletes a sandbox another lane created"}
    age = time.time() - ts
    if age < grace_s:
        return {"action": "refused", "sandbox_id": sid, "age_s": round(age, 1),
                "why": f"created {age:.0f}s ago (< {grace_s:.0f}s grace): may be a live "
                       "sandbox of the same owner's in-flight wave, not a leak"}
    try:
        client().v0.get(sid).delete()
        action = "deleted"
    except Exception as e:
        # The race the first live test surfaced: a ledger row open, the sandbox
        # already gone by other means, and a create still somehow conflicting
        # on the name (Daytona reaping is asynchronous). Raising would strand
        # the owner mid-wave with a tool that crashes on its own edge case;
        # this is exactly reap_stale's condition, so close the row and say so.
        if "not found" not in str(e).lower() and "NotFound" not in type(e).__name__:
            raise
        action = "absent-ledger-closed"
    _ledger_append({"kind": "delete", "name": nm, "sandbox_id": sid, "owner": owner,
                    "via": "reap-on-conflict",
                    "reason": f"name {name} blocked a create by owner={requester_owner}; "
                              f"unclosed row {age:.0f}s old ({action})"})
    return {"action": action, "sandbox_id": sid, "name": nm, "age_s": round(age, 1)}


def reap_stale(grace_s: float = 600.0) -> dict:
    """Close ledger entries that no live sandbox can answer to.

    Discovered by the records worker, not by me: it SIGTERMed a wave runner mid-flight,
    deleted the orphan out-of-band through `qa_lib.client()`, and the ledger never saw the
    delete because it did not come from the pipeline's own `finally`. Reporting such an id
    as alive is CORRECT behaviour (it is what surfaced the orphan in the first place), but a
    create with no delete is a permanent lie once the sandbox is gone: `owned_ids()` keeps
    claiming it, and a fleet-wide cap counter built on it drifts upward forever.

    So: any create older than `grace_s` whose id is absent from the live list gets an explicit
    `delete` entry with `via: "reap"`. It records the absence, it never deletes a sandbox, and
    the history line stays auditable. Foreign sandboxes are untouched by definition — reap
    writes a ledger line, it does not call the API's delete at all.
    """
    live = {getattr(s, "id", None) for s in client().v0.list()}
    now = time.time()
    reaped, kept, live_orphans = [], [], []

    def _pid_alive(pid) -> bool:
        if not pid:
            return True   # legacy row without the field: assume alive (grace rules)
        try:
            import os as _os
            _os.kill(int(pid), 0)
            return True
        except (ProcessLookupError, ValueError):
            return False
        except PermissionError:
            return True

    for sid, owner in owned_ids().items():
        created, rpid = _create_ts.get(sid, (None, None))
        if sid in live:
            # records worker's signal: runner gone + sandbox alive = orphan by
            # definition. REPORTED here (nameable per lane: "orphans whose runner
            # pid N no longer exists"), never deleted by us -- deletion stays the
            # owner's call via reap_on_conflict or their own teardown.
            if (created and now - created > 600 and not _pid_alive(rpid)
                    and owner != "l2"):
                live_orphans.append({"sandbox_id": sid, "owner": owner,
                                      "runner_pid": rpid,
                                      "age_s": round(now - created)})
            continue
        if created is None:
            kept.append(sid)
            continue
        age = now - created
        # Dead runner waives the grace window: nobody slow is holding this row,
        # nobody will write its delete, and a recycled pid can only make closure
        # early-but-still-correct (the sandbox is absent either way).
        if age < grace_s and _pid_alive(rpid):
            kept.append(sid)          # too young to trust a transient list() miss
            continue
        _ledger_append({"kind": "delete", "sandbox_id": sid, "via": "reap",
                        "reason": (f"absent from live list >{age:.0f}s after create "
                                   f"(runner pid {rpid} dead)"
                                   if not _pid_alive(rpid) else
                                   f"absent from live list >{grace_s:.0f}s after create")})
        reaped.append(sid)
    return {"reaped": reaped, "pending_grace": kept,
            "live_orphans_dead_runner": live_orphans}


_create_ts: dict[str, float] = {}


def _load_create_times() -> None:
    if not LEDGER.exists():
        return
    for ln in LEDGER.read_text().splitlines():
        ln = ln.strip()
        if not ln:
            continue
        try:
            e = json.loads(ln)
        except Exception:
            continue
        if e.get("kind") == "create" and e.get("sandbox_id"):
            _create_ts[e["sandbox_id"]] = (float(e.get("ts") or 0), e.get("runner_pid"))


_load_create_times()


def inventory() -> dict:
    """Live-sandbox inventory split by attribution. Read-only.

    Naming honesty matters here, because other lanes (lore-quests-npcs and others) import
    this library, so the ledger is fleet-wide, not lane-local. `ours_alive` therefore counts
    EVERY sandbox created through qa_lib by ANY lane — which is the correct denominator for a
    fleet-wide cap gate (the cap protects the Daytona account, not my lane) — and `by_owner`
    says who actually created what. A sandbox created outside qa_lib and not named `qa3-`
    shows up in `foreign` and nothing in this lane will ever delete it.
    """
    c = client()
    ours = owned_ids()
    rows, n_ours = [], 0
    by_owner: dict[str, int] = {}
    for s in c.v0.list():
        sid = getattr(s, "id", None)
        nm = getattr(s, "name", "?")
        st = str(getattr(s, "state", "") or "").upper()
        attributed = sid in ours or str(nm).startswith(NAME_PREFIX)
        if attributed:
            n_ours += 1
            if sid in ours:
                owner = ours[sid]
            else:
                parts = str(nm).split("-")
                owner = parts[1] if len(parts) > 1 else "?"
            by_owner[owner] = by_owner.get(owner, 0) + 1
        rows.append({"id": sid, "name": nm, "state": st, "ours": attributed})
    return {"total_alive": len(rows), "ours_alive": n_ours,
            "ours_alive_meaning": "any sandbox created through qa_lib by ANY lane (fleet-wide cap denominator)",
            "by_owner": by_owner, "cap": CAP, "ledger": str(LEDGER), "sandboxes": rows}


def preflight(want: int, owner: str) -> dict:
    """Gate BEFORE creating. Over cap => raises, so a wave cannot be the reason a
    sibling lane's sandbox fails to schedule."""
    inv = inventory()
    proj = inv["ours_alive"] + want
    report = {"owner": owner, "want": want, **inv, "projected": proj, "ok": proj <= CAP}
    if not report["ok"]:
        raise RuntimeError(
            f"cap: {owner} wants {want} more -> projected {proj} > QA_FLEET_CAP={CAP}. "
            f"Live ours: {[r['name'] for r in inv['sandboxes'] if r['ours']]}")
    return report


# ---------------------------------------------------------------------------
# dist packaging + the served-artifact assertion primitives
# ---------------------------------------------------------------------------
def dist_dir_of(src: Path, scenario_env: dict | None = None) -> Path:
    env = scenario_env or {}
    if env.get("QA_DIST_DIR"):
        return Path(env["QA_DIST_DIR"]).resolve()
    return (Path(src).resolve() / "dist")


def assert_dist(dist: Path) -> dict:
    idx = dist / "index.html"
    if not dist.is_dir() or not idx.is_file():
        raise RuntimeError(f"dist missing/unbuilt at {dist} — run `npm run build` in that "
                           f"checkout first. This lane never falls back to an in-sandbox build.")
    html = idx.read_text()
    bundle = bundle_name_of(html)
    if not bundle:
        raise RuntimeError(f"no <script src=...js> found in {idx} — not a built bundle")
    if not (dist / bundle).is_file():
        raise RuntimeError(f"index.html names {bundle} but {dist / bundle} does not exist")
    return {"dist": str(dist), "bundle": bundle,
            "html_sha256": hashlib.sha256(html.encode()).hexdigest()[:16],
            "bundle_sha256": hashlib.sha256((dist / bundle).read_bytes()).hexdigest()[:16],
            "n_assets": len(list((dist / "assets").glob("*")))}


def bundle_name_of(html: str) -> str | None:
    """Bundle filename as it will compare on BOTH sides. Vite writes
    `src="./assets/index-<hash>.js"` into dist/index.html but the served page
    (and any relative-URL normalization in the browser) says `/assets/...`, so the
    comparison key drops every leading './' and '/'. Without this the very first
    row would have aborted on a self-inflicted './' mismatch."""
    for m in _BUNDLE_RE.finditer(html):
        p = m.group(1)
        if "assets/" in p or p.endswith(".js"):
            while p.startswith("./"):
                p = p[2:]
            return p.lstrip("/")
    return None


def dist_tarball(dist: Path, tmp: Path, name: str = "") -> Path:
    assert_dist(dist)
    tmp.mkdir(parents=True, exist_ok=True)
    out = tmp / f"dist_{name or dist.parent.name}.tar.gz"
    with tarfile.open(out, "w:gz") as tf:
        for p in sorted(dist.rglob("*")):
            if p.is_file():
                tf.add(p, arcname=str(p.relative_to(dist)))
    return out


# ---------------------------------------------------------------------------
# The pipeline
# ---------------------------------------------------------------------------
class QaFleetPipeline(fleet.FleetPipeline):
    """fleet.FleetPipeline with npm-free serving + the served-bundle assertion.

    Phase contract changes (everything else inherited):
      upload    + tarballs <src>/dist (or env QA_DIST_DIR) into /app/dist
      apt       inherited (chromium + ffmpeg + imagemagick, warm-snapshot aware)
      install   playwright-core ONLY (project npm install removed: nothing serves from it)
      build     no-op — asserts the uploaded dist is intact instead of rebuilding
      preview   python3 -m http.server + assert served index.html == our dist's
      scenario  inherited (detached nohup + 5 s poll)
      teardown  inherited + ledger 'delete' entry
    """

    def connect(self):
        super().connect()  # registers in fleet._CREATED for the crash sweep
        if self.sandbox_id:
            owner = str(getattr(self.a, "name", "?")).split("-")[1:2]
            _ledger_append({"kind": "create", "owner": (owner[0] if owner else "?"),
                            "name": self.a.name, "sandbox_id": self.sandbox_id,
                            # runner_pid (records worker's proposal, 2026-12-06):
                            # who is RESPONSIBLE for this sandbox, not just when it
                            # was born. A dead runner_pid means every live sandbox
                            # under it is an orphan by definition — a signal that
                            # needs neither a name collision nor a grace-period
                            # guess. Pid reuse is the known hazard: the liveness
                            # check in reap_stale therefore only ACCELERATES
                            # reaping (dead pid => grace waived); it never blocks
                            # it, so a recycled pid can only make convergence
                            # early-but-still-real, never wrong about ownership.
                            "runner_pid": os.getpid()})

    # -- upload: source tar (inherited) + our own prebuilt dist --------------
    def upload(self, tarball: Path, script: Path):
        self.dist_host = dist_dir_of(Path(self.a.src), getattr(self.a, "scenario_env", None))
        self.own_dist = assert_dist(self.dist_host)
        super().upload(tarball, script)
        with self.phase("upload-dist"):
            tmp = Path(tempfile.mkdtemp(prefix="qa_dist_"))
            tar = dist_tarball(self.dist_host, tmp, name=str(self.a.name))
            self.sb.fs.upload_file(str(tar), "/app/dist.tar.gz")
            self.run("mkdir -p /app/dist && cd /app && tar xzf dist.tar.gz -C dist "
                     "&& rm -f dist.tar.gz "
                     "&& test -f /app/dist/index.html && echo DIST_UPLOADED", step_timeout=180)
            # Same-content proof on the remote side, before serving: the remote bundle
            # must hash to the host bundle, else the tar/extract lied.
            r = self.run(f"cd /app/dist && sha256sum index.html {shlex.quote(self.own_dist['bundle'])} "
                         f"| awk '{{print $1}}' | tr '\\n' ' '", step_timeout=60)
            self.remote_hashes = [h[:16] for h in r.split()]
            log(f"[upload-dist] {self.a.name}: {self.own_dist['bundle']} "
                f"({self.own_dist['n_assets']} assets) remote sha[:16]={self.remote_hashes}")

    # -- install: driver only -------------------------------------------------
    def install(self):
        with self.phase("install"):
            self.run("command -v python3 && python3 -c 'import http.server' && echo PY_OK",
                     step_timeout=60)
            pw_present = ("test -d /app/node_modules/playwright-core && echo PW_OK", "PW_OK")
            for attempt in range(1, 4):
                out = self.run(pw_present[0], step_timeout=30, check=False)
                if pw_present[1] in out:
                    break
                self.run(f"npm install --no-save --no-audit --no-fund --no-progress "
                         f"playwright-core@{self.a.playwright}", cwd="/app", step_timeout=240,
                         check=False)
            else:
                raise RuntimeError("playwright-core never installed after 3 attempts")
            # The global-path trick the merged runner already relies on: the driver
            # resolves playwright-core from /app/node_modules because scenarios run cwd=/app.
            self.run("node -e \"require.resolve('playwright-core')\" && echo PW_RESOLVED",
                     cwd="/app", step_timeout=60)
            # Cloud-smoke unlock (audio lane's close-out, Director bake-order
            # 2026-12-06): gameplay_smoke.cjs is host-coupled ONLY by its
            # require('/usr/local/lib/node_modules/playwright-core') and its
            # playtests/dev writes — two idempotent lines and the repo's own
            # smoke runs UNMODIFIED in the cloud (that's how the audio lane got
            # 91/91 with-lane vs 90/91 lane-off quiet-box controls). The accused
            # can now run their own clean-box control the same hour —
            # ablation-before-blame, self-serve.
            self.run("mkdir -p /usr/local/lib/node_modules /app/playtests/dev && "
                     "ln -sfn /app/node_modules/playwright-core "
                     "/usr/local/lib/node_modules/playwright-core && echo SMOKE_UNLOCK_OK",
                     step_timeout=30)

    # -- build: nothing builds in here -----------------------------------------
    def build(self):
        with self.phase("build"):
            out = self.run("test -f /app/dist/index.html && test -d /app/dist/assets "
                           "&& ls /app/dist/assets | wc -l", step_timeout=60)
            log(f"[build] SKIPPED (npm-free serve) — uploaded dist assets: {out.strip()}")
            n = int(out.strip().splitlines()[-1])
            if n < 1:
                raise RuntimeError("uploaded dist has no assets/ — refusing to measure")

    # -- preview: serve our own dist and PROVE it is the one the page runs ----
    def preview(self):
        port = self.a.port
        with self.phase("preview"):
            self.run(f"nohup python3 -m http.server {port} --bind 127.0.0.1 "
                     "--directory /app/dist >/app/http.log 2>&1 </dev/null &",
                     step_timeout=30, check=False)
            poll = (
                "ok=0; for i in $(seq 1 40); do "
                f"code=$(curl -s -o /dev/null -w '%{{http_code}}' http://127.0.0.1:{port}/ || echo 000); "
                "if [ \"$code\" = \"200\" ]; then echo SERVE_OK $i; ok=1; break; fi; sleep 2; done; "
                "if [ \"$ok\" != \"1\" ]; then echo SERVE_FAIL code=$code; tail -30 /app/http.log; exit 7; fi"
            )
            log("[preview] " + self.run(poll, step_timeout=120).strip()[:120])
            served_bytes = int(self.run(f"curl -s http://127.0.0.1:{port}/index.html "
                                        "| wc -c", step_timeout=60).strip())
            served_html = self.run(f"curl -s http://127.0.0.1:{port}/index.html", step_timeout=60)
            served_bundle = bundle_name_of(served_html)
            own = self.own_dist
            html_sha = hashlib.sha256(served_html.encode()).hexdigest()[:16]
            r = self.run(f"sha256sum /app/dist/index.html | awk '{{print $1}}'", step_timeout=30)
            idx_sha = r.strip()[:16]
            # Server-instance identity (adopted from the loot lane's
            # r3served_assert.cjs, 2026-12-06): bundle+sha prove WHICH bytes were
            # served, but on a multi-arm host they do not prove the same SERVER
            # answered every row — a silently restarted or second server is exactly
            # how one arm measures another arm's dist. pid + elapsed-process-time
            # let two rows prove they talked to the same instance.
            srv = self.run(
                f"pid=$(pgrep -f 'http.server {port}' | head -1); "
                "et=$(ps -o etimes= -p ${pid:-0} 2>/dev/null | tr -d ' '); "
                "echo ${pid:-none} ${et:-0}", step_timeout=30)
            spid, setime = (srv.split() + ["none", "0"])[:2]
            # Sanity guard (loot3arm worker flagged, 2026-12-06): some Daytona
            # images' ps computes etimes from a garbage start_time and prints
            # values like 4105998144 (a 130-year-old process). An absurd number
            # is WORSE than a null — it looks like data — so the field fails
            # visible: plausible windows (0..1 day, the cap of any honest wave)
            # pass through, anything else becomes None with an explicit
            # untrusted flag. pid identity is unaffected; served_assert.match
            # never depended on this field, and never will.
            try:
                setime_i = int(setime)
                if not (0 <= setime_i < 86400):
                    raise ValueError(setime)
            except ValueError:
                setime_i, srv_etimes_trusted = None, False
            else:
                srv_etimes_trusted = True
            self.served_assert = {
                "served_bundle": served_bundle,
                "own_bundle": own["bundle"],
                "served_html_sha256": html_sha,
                "own_html_sha256": own["html_sha256"],
                "remote_idx_sha256": idx_sha,
                "served_bytes": served_bytes,
                "own_bytes": (self.dist_host / "index.html").stat().st_size,
                "bundle_match": served_bundle == own["bundle"],
                "html_match": html_sha == idx_sha == own["html_sha256"],
                "match": bool(served_bundle == own["bundle"] and html_sha == own["html_sha256"]),
                "url": f"http://127.0.0.1:{port}/",
                "server_pid": spid, "server_etimes_s": setime_i,
                "server_etimes_trusted": srv_etimes_trusted,
            }
            log(f"[preview] served={served_bundle} own={own['bundle']} match={self.served_assert['match']}")
            if not self.served_assert["match"]:
                sa = self.served_assert
                raise RuntimeError(
                    f"SERVED-ARTIFACT MISMATCH: page serves {sa['served_bundle']} "
                    f"(html {sa['served_html_sha256']}, {sa['served_bytes']}B) but this row's own dist is "
                    f"{sa['own_bundle']} (html {sa['own_html_sha256']}, {sa['own_bytes']}B); "
                    f"the file in /app/dist hashes to {sa['remote_idx_sha256']}. Refusing to "
                    f"measure a build the reviewer did not package.")

    def teardown(self):
        super().teardown()
        if self.sandbox_id and not getattr(self.a, "keep", False):
            _ledger_append({"kind": "delete", "name": self.a.name, "sandbox_id": self.sandbox_id})

    def scenario(self):
        """Runner-boundary self-documentation (Director request, lore-lane lesson):
        every row records WHICH env arrived at the scenario boundary, so silent
        defaulting is catchable by the row itself — rule 13 (assert effects, not
        authorship) at the runner. Values are redacted except the protocol stamp;
        secrets never appear. Scenarios that want to prove what THEY saw should
        print their own env in their own telemetry — this only proves what the
        runner handed over."""
        super().scenario()
        env = getattr(self.a, "scenario_env", None) or {}
        inv = {}
        for k, v in env.items():
            inv[k] = str(v) if k == "QA_PROTOCOL_VERSION" else "***"
        self.env_inventory = inv

    def execute(self, tarball: Path, script: Path) -> dict:
        summary = super().execute(tarball, script)
        summary["served_assert"] = getattr(self, "served_assert", None) or {
            "match": False, "why": "preview never reached the assertion"}
        summary["own_dist"] = getattr(self, "own_dist", None)
        summary["protocol"] = protocol_stamp()
        summary["env_inventory"] = getattr(self, "env_inventory", {})
        # Boot class, read OUT of the phases map rather than assumed — a row whose apt
        # phase is ~0 came from a warm snapshot and its lifetime is not comparable to a
        # cold-boot row (this exact mistake made me accuse the records worker of dead
        # rows that were real warm-boot captures, 2026-12-05). fleet.py keeps pipeline
        # phases as plain float-seconds and already reports `warm_snapshot`, so prefer
        # that and fall back to apt ≈ 0 only when the flag is missing.
        phases = summary.get("phases") or {}
        if "warm_snapshot" in summary:
            summary["boot_class"] = "warm" if summary["warm_snapshot"] else "cold"
        else:
            apt = phases.get("apt")
            try:
                summary["boot_class"] = "warm" if apt is not None and float(apt) < 5.0 else "cold"
            except (TypeError, ValueError):
                summary["boot_class"] = "unknown"
        return summary


# ---------------------------------------------------------------------------
# Row-level admissibility helper the sub-lanes use when they tabulate
# ---------------------------------------------------------------------------
def tip_distance(film_sha: str, lane_tip: str, repo: str = ".") -> dict:
    """Rule 14 (records worker, 2026-12-06): an AFTER row filmed at a stale lane
    tip certifies work that no longer exists. Every after-row carries the sha it
    filmed, the lane tip AT FILMING TIME, and the src-commit distance between
    them — a row three src-commits behind is not WRONG, it is DATED, and a dated
    row without a date reads as current. The `-- src/` filter is load-bearing:
    raw topology counts merge commits main already has; row claims are about
    pixels, so distance is counted over src/ only. Read-only git."""
    import subprocess
    def n(rng: str) -> int:
        r = subprocess.run(["git", "-C", repo, "rev-list", "--count", rng, "--", "src/"],
                           capture_output=True, text=True)
        return int(r.stdout.strip()) if r.returncode == 0 and r.stdout.strip().isdigit() else -1
    behind = n(f"{film_sha}..{lane_tip}")
    return {"filmed": film_sha, "lane_tip": lane_tip, "src_commits_behind_tip": behind,
            "freshness": "current" if behind == 0 else f"dated ({behind} src commits behind tip)"}


def admissible(row: dict, require_artifacts: int = 0) -> bool:
    """A fleet row is only quotable if it served its own artifact.

    `require_artifacts` (added after the records worker's wave-2 post-mortem:
    every leg passed served_assert and the artifact stage was broken anyway —
    six legs, zero mp4s, identical encoder error): a row that must produce N
    artifacts is not admissible with fewer, however clean its other fields.
    The measurement gate passing on a row that produced nothing is rule 13's
    failure aimed at the pipeline itself.
    """
    sa = row.get("served_assert") or {}
    arts = row.get("artifacts") or []
    return bool(sa.get("match")) and not row.get("error") and len(arts) >= require_artifacts


def fmt_row(row: dict) -> str:
    tele = (row.get("boot_json") or {})
    return " | ".join([
        str(row.get("sandbox")), str(row.get("verdict", "?")),
        "served=" + ("OK" if admissible(row) else "MISMATCH"),
        str(row.get("build_sha", "?")),
        f"fps={tele.get('fps', tele.get('avg_fps', '?'))}",
        f"dur={row.get('duration_s')}s",
    ])


if __name__ == "__main__":  # tiny CLI for `preflight`-style checks
    print(json.dumps(inventory(), indent=2))


def reap_orphan_chromium(max_age_min: int = 15) -> int:
    """ROUND-BOUNDARY ONLY (Director armed it 2026-12-06; UI lane's timing
    advice: nil benefit, non-nil uncertainty while lanes run). Reaps headless
    chromium that are ORPHANS (ppid == 1) AND older than max_age_min AND carry
    --headless in their cmdline. Safe by construction: live MCP sessions and
    running drivers have live parents; the age floor spares fresh launches.
    Call site: the round-end teardown sweep — never mid-wave."""
    import subprocess as sp
    killed = 0
    out = sp.run(["ps", "-eo", "pid,ppid,etimes,comm"],
                 capture_output=True, text=True).stdout
    for line in out.splitlines()[1:]:
        parts = line.split(None, 3)
        if len(parts) != 4:
            continue
        pid, ppid, etimes, comm = parts
        if not (comm.startswith("chrom") and ppid == "1"
                and int(etimes) > max_age_min * 60):
            continue
        try:
            cmd = pathlib.Path(f"/proc/{pid}/cmdline").read_bytes().decode(
                "utf-8", "replace")
        except OSError:
            continue
        if "headless" not in cmd:
            continue
        sp.run(["kill", pid], check=False)
        killed += 1
    return killed

