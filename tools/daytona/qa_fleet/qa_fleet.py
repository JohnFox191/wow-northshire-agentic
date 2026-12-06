#!/usr/bin/env python3
"""QA FLEET entrypoint — `fleet.py` with the QA lane's pipeline swapped in.

Exactly one thing happens here: `fleet.FleetPipeline` is replaced by
`qa_lib.QaFleetPipeline` (npm-free serve + served-bundle assertion + ledger
attribution) and then `fleet.main()` runs UNCHANGED, so the matrix schema,
warm-snapshot handling, concurrency, budgets, teardown sweep, `_teardown_verified`
proof and the single-JSON-line contract all stay the merged ones.

    source /root/.daytona_env
    python3 tools/daytona/qa_fleet/qa_fleet.py --matrix wave.json --out /tmp/opencode/wave \
        --budget 25m [--parallel 4] [--warm-snapshot auto] [--dry-run]
"""
from __future__ import annotations

import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE.parent))

import fleet  # noqa: E402
from qa_lib import QaFleetPipeline, inventory, PROTOCOL_VERSION  # noqa: E402

# run_one() looks the class up on the module at call time, so this patch is the
# whole extension point (that is why this file exists instead of a fork).
fleet.FleetPipeline = QaFleetPipeline

# Every scenario run learns its protocol version through the environment, so a
# scenario that launches its OWN browser (an instrument audit relaunching with
# rAF-unthrottle flags) can stamp the version it actually ran under into its
# own per-arm telemetry, not just the row-level summary.
_load_matrix = fleet.load_matrix


def load_matrix(*a, **k):
    m = _load_matrix(*a, **k)
    for s in m:
        s["env"] = {**(s.get("env") or {}), "QA_PROTOCOL_VERSION": PROTOCOL_VERSION}
    return m


fleet.load_matrix = load_matrix

if "--dry-run" not in sys.argv and "--keep" not in sys.argv:
    try:
        inv = inventory()
        print(f"[qa-fleet] pre-flight inventory: total_alive={inv['total_alive']} "
              f"ours_alive={inv['ours_alive']} cap={inv['cap']}", file=sys.stderr, flush=True)
    except Exception as e:
        print(f"[qa-fleet] pre-flight inventory failed (continuing): {e}", file=sys.stderr, flush=True)

sys.exit(fleet.main())
