#!/usr/bin/env python3
"""Generate fleet matrices for the fleet-zones lane (QA Round 3).

Rows are stamped with the EXACT sha packaged (fleet.py carries `sha` into the row
and tars by it; in-pagem provenance re-verifies the executed bundle). Usage:

    python3 tools/daytona/qa_fleet/zones/gen_matrix.py \
        --build main=/tmp/opencode/zb/main \
        --build mine=/tmp/opencode/zb/mine \
        [--build land=/tmp/opencode/zb/land --noland] \
        --out /tmp/opencode/qa3-matrix-waveN.json

--build <short>=<src-dir>; the sha is `git -C <src> rev-parse HEAD` AT GENERATION
TIME, so regenerate right before each wave and never after re-pointing a build.
`--noland` adds an Abbey-yard-only row on the LAST build with ?noland=1.
"""
from __future__ import annotations
import argparse, json, subprocess, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent            # tools/daytona/qa_fleet/zones
DAYTONA = HERE.parent.parent                      # tools/daytona
SCEN = DAYTONA / "scenarios"

def sha_of(src: str) -> str:
    return subprocess.run(["git", "-C", src, "rev-parse", "HEAD"],
                          capture_output=True, text=True).stdout.strip()

def rows_for(short: str, src: str, quest_extra: bool = True) -> list[dict]:
    sha = sha_of(src)
    base = dict(src=src, sha=sha)
    rows = [
        {**base, "name": f"qa3-zones-{short}-walk", "scenario": "zone_sweep",
         "script": str(HERE / "zone_walk_sweep.cjs"),
         "env": {"BR": short}, "scenario_timeout": 600, "artifacts": ["artifacts/*"]},
        {**base, "name": f"qa3-zones-{short}-mine", "scenario": "mine_interior",
         "script": str(SCEN / "mine_interior.cjs"),
         "env": {}, "scenario_timeout": 420, "artifacts": ["artifacts/*"]},
        {**base, "name": f"qa3-zones-{short}-quest", "scenario": "quest_chain",
         "script": str(SCEN / "quest_turnin_chain.cjs"),
         "env": {}, "scenario_timeout": 480, "artifacts": ["artifacts/*"]},
        {**base, "name": f"qa3-zones-{short}-loot", "scenario": "loot_sweep",
         "script": str(HERE / "loot_sweep.cjs"),
         "env": {"BR": short, "SHA": sha}, "scenario_timeout": 760, "artifacts": ["artifacts/*"]},
    ]
    return rows

def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--build", action="append", default=[], help="short=src-dir")
    ap.add_argument("--noland", action="store_true",
                    help="add an Abbey-yard ?noland=1 row on the LAST build listed")
    ap.add_argument("--textloot", action="store_true",
                    help="add a ?text=off loot row on the LAST build listed (floaters on/off pair)")
    ap.add_argument("--centre", action="append", default=[],
                    help="short=src: add a deterministic screen-centre router row (Director msg_c68)")
    ap.add_argument("--lootpair", action="append", default=[],
                    help="short=src: add loot + loot-textoff floaters pair only")
    ap.add_argument("--glimmer", default=None,
                    help="short: set GLIMMER=1 on that build's loot row (gold-glimmer still)")
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    out = []
    for spec in a.build:
        short, _, src = spec.partition("=")
        if not src:
            print(f"bad --build {spec}", file=sys.stderr); return 2
        out.extend(rows_for(short, src))
    if a.glimmer:
        for r in out:
            if r["name"] == f"qa3-zones-{a.glimmer}-loot":
                r["env"]["GLIMMER"] = "1"
    for spec in a.centre:
        short, _, src = spec.partition("=")
        sha = sha_of(src)
        out.append({"src": src, "sha": sha,
                    "name": f"qa3-zones-{short}-centre", "scenario": "loot_centre",
                    "script": str(HERE / "loot_sweep.cjs"),
                    "env": {"BR": f"{short}ctr", "SHA": sha, "CENTRE": "1"},
                    "scenario_timeout": 420, "artifacts": ["artifacts/*"]})
    for spec in a.lootpair:
        short, _, src = spec.partition("=")
        sha = sha_of(src)
        out.append({"src": src, "sha": sha, "name": f"qa3-zones-{short}-loot",
                    "scenario": "loot_sweep", "script": str(HERE / "loot_sweep.cjs"),
                    "env": {"BR": short, "SHA": sha, "TARGET_N": "8", "SWEEP_WALL_BUDGET_S": "420"},
                    "scenario_timeout": 560, "artifacts": ["artifacts/*"]})
        out.append({"src": src, "sha": sha, "name": f"qa3-zones-{short}-loot-textoff",
                    "scenario": "loot_sweep", "script": str(HERE / "loot_sweep.cjs"),
                    "env": {"BR": f"{short}xoff", "SHA": sha, "TEXTOFF": "1",
                            "TARGET_N": "6", "SWEEP_WALL_BUDGET_S": "380"},
                    "scenario_timeout": 560, "artifacts": ["artifacts/*"]})
    if a.noland and a.build:
        short, _, src = a.build[-1].partition("=")
        out.append({"src": src, "sha": sha_of(src),
                    "name": f"qa3-zones-{short}-abbey-noland", "scenario": "zone_sweep",
                    "script": str(HERE / "zone_walk_sweep.cjs"),
                    "env": {"BR": f"{short}noland", "NOLAND": "1", "ZONES": "abbey"},
                    "scenario_timeout": 420, "artifacts": ["artifacts/*"]})
    if getattr(a, "textloot", False) and a.build:
        # Director gate (msg_69ba): floaters on/off pair on the SAME bytes — a second
        # loot row on the LAST build with ?text=off (a no-op param pre-seam, honest pair
        # once ccaf-numbers lands).
        short, _, src = a.build[-1].partition("=")
        sha = sha_of(src)
        out.append({"src": src, "sha": sha,
                    "name": f"qa3-zones-{short}-loot-textoff", "scenario": "loot_sweep",
                    "script": str(HERE / "loot_sweep.cjs"),
                    "env": {"BR": f"{short}xoff", "SHA": sha, "TEXTOFF": "1",
                            "TARGET_N": "6", "SWEEP_WALL_BUDGET_S": "380"},
                    "scenario_timeout": 560, "artifacts": ["artifacts/*"]})
    Path(a.out).write_text(json.dumps(out, indent=2))
    for r in out:
        print(f"{r['name']:38s} sha={r['sha'][:9]} script={Path(r['script']).name}")
    print(f"# {len(out)} rows -> {a.out}", file=sys.stderr)
    return 0

if __name__ == "__main__":
    sys.exit(main())
