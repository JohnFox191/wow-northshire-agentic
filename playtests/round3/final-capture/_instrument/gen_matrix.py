#!/usr/bin/env python3
"""gen_matrix.py — render the wave matrix from the template at LAUNCH time so no stamp
can drift: FC_DRIVER_REV = sha256[:12] of the driver file as it exists right now (the
bytes both arms will run), FC_TIP_AT_CAPTURE = origin/main rev after a fresh fetch.
The arms themselves are PINNED (before f181f65 / after 6c66f45): a moved tip dates the
row (rule 14), it never silently re-scores it — the report prints tip_distance."""
import hashlib, json, subprocess, sys

TPL = "/tmp/opencode/finalcap/matrix_final.json"
OUT = "/tmp/opencode/finalcap/matrix_wave.json"
DRIVER = "/tmp/opencode/finalcap/final_capture.cjs"

rev = hashlib.sha256(open(DRIVER, "rb").read()).hexdigest()[:12]
tip = subprocess.run(["git", "-C", "/root/orca/workspaces/wow-northshire-agentic/final-capture",
                      "rev-parse", "--short", "origin/main"], capture_output=True, text=True).stdout.strip()
if not tip:
    print(json.dumps({"ok": False, "error": "origin/main unreadable — fetch first"})); sys.exit(2)

m = json.load(open(TPL))
for leg in m:
    leg["env"]["FC_DRIVER_REV"] = rev
    leg["env"]["FC_TIP_AT_CAPTURE"] = tip
json.dump(m, open(OUT, "w"), indent=1)
print(json.dumps({"ok": True, "driver_rev": rev, "tip_at_render": tip,
                  "legs": [l["name"] for l in m], "out": OUT}))
