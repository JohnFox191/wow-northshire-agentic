#!/usr/bin/env python3
"""Read fleet results.json files and reconcile against live Daytona sandboxes.

Usage:
  source /root/.daytona_env && export DAYTONA_API_KEY=$DAYTONA_KEY
  python3 tools/qa/sandbox_ledger.py /tmp/opencode/qa-daytona/fleet-*/results.json
"""
from __future__ import annotations
import json, os, sys, glob
from pathlib import Path

def load_results(paths):
    rows = []
    for p in paths:
        for fp in glob.glob(p):
            try:
                d = json.loads(Path(fp).read_text())
            except Exception as e:
                rows.append({"file": fp, "error": str(e)})
                continue
            for r in d.get("results", []):
                rows.append({
                    "file": fp,
                    "name": r.get("sandbox"),
                    "id": r.get("sandbox_id"),
                    "ok": r.get("ok"),
                    "scenario": r.get("scenario"),
                    "duration_s": r.get("duration_s"),
                })
            rows.append({
                "file": fp,
                "fleet_ok": d.get("ok"),
                "teardown_verified": (d.get("teardown") or {}).get("verified"),
                "ours_alive": (d.get("teardown") or {}).get("ours_alive"),
                "other_alive": (d.get("teardown") or {}).get("other_alive"),
                "swept_deleted": d.get("swept_deleted"),
                "wall_s": d.get("wall_s"),
            })
    return rows

def list_live():
    try:
        from daytona import Daytona
        c = Daytona()
        res = c.v0.list()
        items = res.items if hasattr(res, 'items') else list(res)
        return [{"name": getattr(s,'name',None), "id": getattr(s,'id',None), "state": str(getattr(s,'state',None))} for s in items]
    except Exception as e:
        return [{"error": str(e)}]

def main():
    paths = sys.argv[1:] or ["/tmp/opencode/qa-daytona/fleet-*/results.json"]
    rows = load_results(paths)
    live = list_live()
    ours = [s for s in live if str(s.get('name','')).startswith('qa-day-')]
    others = [s for s in live if not str(s.get('name','')).startswith('qa-day-')]
    report = {
        "results_rows": rows,
        "live_count": len(live),
        "live_qa_day": ours,
        "live_other": others,
        "leak_qa_day": [s for s in ours if 'DESTROY' not in str(s.get('state','')).upper() and 'STOP' not in str(s.get('state','')).upper()],
    }
    print(json.dumps(report, indent=2))

if __name__ == '__main__':
    main()
