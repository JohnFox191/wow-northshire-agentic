#!/usr/bin/env python3
"""Fleet-wide sandbox hygiene gate. Run BEFORE creating any sandbox.

    python3 tools/daytona/qa_fleet/preflight.py --owner fps --want 4

exit 0 = safe to create `want` sandboxes (prints JSON inventory);
exit 2 = would exceed QA_FLEET_CAP, wait for a sibling wave to tear down.
Exit 3 = could not reach the Daytona API.

Attribution is the ledger (`QA_LEDGER`) plus this lane's `qa3-` name prefix. This
script never deletes anything — deletion belongs to the pipeline's `finally`.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from qa_lib import CAP, LEDGER, inventory, preflight  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("--owner", required=True, help="sub-lane label (fps|zones|records|review)")
ap.add_argument("--want", type=int, default=0, help="sandboxes this wave intends to create")
ap.add_argument("--list", action="store_true", help="just print the inventory")
<<<<<<< HEAD
ap.add_argument("--reap", action="store_true",
                help="close ledger creates older than 10 min that are absent from the live list "
                     "(records an out-of-band delete; never deletes a sandbox)")
a = ap.parse_args()

try:
    from qa_lib import reap_stale
    if a.reap:
        print(json.dumps({"reap": reap_stale(), "inventory": inventory()}, indent=2))
        sys.exit(0)
=======
a = ap.parse_args()

try:
>>>>>>> qa3-fleet-fps
    if a.list:
        print(json.dumps(inventory(), indent=2))
        sys.exit(0)
    rep = preflight(a.want, a.owner)
    print(json.dumps(rep, indent=2))
    sys.exit(0 if rep["ok"] else 2)
except RuntimeError as e:
    print(json.dumps({"ok": False, "cap": CAP, "ledger": str(LEDGER), "error": str(e)}, indent=2))
    sys.exit(2)
except Exception as e:
    print(json.dumps({"ok": False, "error": f"{type(e).__name__}: {e}"}, indent=2))
    sys.exit(3)
