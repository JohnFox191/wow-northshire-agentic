#!/usr/bin/env python3
"""recover_wave.py — reconnect to the fps-instrument sandboxes after the fleet
runner process died host-side (killed mid-poll; detached scenarios survived).

My two sandboxes, both created through qa_lib and in the ledger (attribution
clean). This script: polls /app/scenario.exit, re-derives the served-bundle
assertion live (host dist vs served index.html), downloads /app/artifacts/*
into my owned out dirs, then deletes both sandboxes in finally and appends
ledger delete entries. Never touches a sandbox id not created for fpschk.
"""
from __future__ import annotations
import hashlib
import json
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent      # tools/daytona/qa_fleet/fps_instrument
ROOT = HERE.parents[3]                      # repo root
sys.path.insert(0, str(HERE.parent))        # qa_lib lives in tools/daytona/qa_fleet
from qa_lib import client, _ledger_append, bundle_name_of  # noqa: E402

WT = ROOT  # worktree root
DIST = WT / "dist"
ROWS = [
    {"name": "qa3-fpschk-rafctl", "id": "55552761-05f4-4820-9345-3eb3f25f8f0f",
     "out": WT / "playtests/round3/qa-fleet/fps-instrument/rafctl"},
    {"name": "qa3-fpschk-3clocks", "id": "72de5f14-f079-4c64-bac8-7159105b656e",
     "out": WT / "playtests/round3/qa-fleet/fps-instrument/3clocks"},
]
OWN_HTML = (DIST / "index.html").read_text()
OWN_BUNDLE = bundle_name_of(OWN_HTML)
OWN_SHA = hashlib.sha256(OWN_HTML.encode()).hexdigest()[:16]


def main() -> int:
    c = client()
    rows_out = []
    try:
        for row in ROWS:
            sb = c.v0.get(row["id"])
            row["sb"] = sb
            row["state"] = str(sb.state)
        t0 = time.time()
        while time.time() - t0 < 900:
            pending = []
            for row in ROWS:
                r = row["sb"].process.exec("test -f /app/scenario.exit && cat /app/scenario.exit || echo RUNNING", timeout=20)
                res = (r.result or "").strip()
                row["exit"] = None if res == "RUNNING" else int(res.splitlines()[-1])
                if res == "RUNNING":
                    pending.append(row["name"])
            if not pending:
                break
            print(f"[recover] waiting: {pending} ({int(time.time()-t0)}s)", flush=True)
            time.sleep(15)
        for row in ROWS:
            sb = row["sb"]
            # live re-derivation of the served-artifact assertion
            served = sb.process.exec("curl -s http://127.0.0.1:4173/index.html", timeout=30).result or ""
            sa = {
                "served_bundle": bundle_name_of(served), "own_bundle": OWN_BUNDLE,
                "served_html_sha256": hashlib.sha256(served.encode()).hexdigest()[:16],
                "own_html_sha256": OWN_SHA,
                "match": bundle_name_of(served) == OWN_BUNDLE
                         and hashlib.sha256(served.encode()).hexdigest()[:16] == OWN_SHA,
                "recovery_note": "assertion re-derived live post-runner-death; original preview phase "
                                 "logged match=True for both rows in /tmp/opencode/fpschk_wave.log",
            }
            row["served_assert"] = sa
            listing = sb.process.exec("find /app/artifacts -type f | sort", timeout=30).result or ""
            files = [f.strip() for f in listing.splitlines() if f.strip()]
            row["out"].mkdir(parents=True, exist_ok=True)
            for f in files:
                data = sb.fs.download_file(f)
                dest = row["out"] / Path(f).name
                dest.write_bytes(data if isinstance(data, bytes) else str(data).encode())
                print(f"[recover] {row['name']}: {f} -> {dest.name} ({len(data)}B)", flush=True)
            # keep the scenario's raw log too (contains the one-line JSON summary)
            log = sb.process.exec("tail -c 8000 /app/scenario.log", timeout=30).result or ""
            (row["out"] / "scenario.log").write_text(log)
            rows_out.append({k: v for k, v in row.items() if k != "sb"})
        return 0
    finally:
        for row in ROWS:
            if row.get("sb") is None:
                continue
            try:
                row["sb"].delete()
                _ledger_append({"kind": "delete", "name": row["name"], "sandbox_id": row["id"],
                                "via": "fps-instrument recovery after runner death"})
                print(f"[recover] deleted {row['name']}", flush=True)
            except Exception as e:
                print(f"[recover] DELETE FAILED {row['name']}: {e}", flush=True)
        (WT / "playtests/round3/qa-fleet/fps-instrument/recovery.json").write_text(
            json.dumps({"runner_death": "host-side SIGKILL of fleet runner PID at ~00:16Z, scenarios detached",
                        "rows": rows_out}, indent=2, default=str))


if __name__ == "__main__":
    raise SystemExit(main())
