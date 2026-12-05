#!/usr/bin/env python3
"""reconcile_daytona_2c.py — cloud hygiene check for perf-2c.

Prints the one line the Director requires: how many of OUR sandboxes are still
alive, and the org total. Names "ours" by (a) every sandbox id recorded in a
fleet results.json, and (b) any sandbox whose name starts with the p2c- prefix
(this worker's namespace), so a crash before registration still surfaces.

  source /root/.daytona_env && python3 tools/daytona/reconcile_daytona_2c.py [results.json ...]
"""
from __future__ import annotations
import json
import os
import sys
from pathlib import Path

PREFIXES = ("p2c-", "perf2c")
ALIVE = ("started", "starting", "built", "build", "stopped", "stopping", "error")


def main() -> int:
    ours_ids: set[str] = set()
    for f in sys.argv[1:]:
        p = Path(f)
        if not p.exists():
            continue
        try:
            d = json.loads(p.read_text())
        except Exception:
            continue
        for r in (d.get("results") or []):
            if r.get("sandbox_id"):
                ours_ids.add(r["sandbox_id"])
        for sid in (d.get("boot_json") or {}).get("sandbox_ids") or []:
            ours_ids.add(sid)
    from daytona import Daytona, DaytonaConfig
    key = os.environ.get("DAYTONA_KEY") or os.environ.get("DAYTONA_API_KEY")
    if not key:
        print("DAYTONA_KEY not set (source /root/.daytona_env)"); return 2
    client = Daytona(DaytonaConfig(api_key=key))
    listed = list(client.v0.list())
    total = len(listed)
    mine = []
    for sb in listed:
        sid = getattr(sb, "id", None)
        name = getattr(sb, "name", "?")
        st = getattr(getattr(sb, "state", None), "value", None) or str(getattr(sb, "state", getattr(sb, "status", "?")))
        if sid in ours_ids or any(str(name).startswith(p) for p in PREFIXES):
            if any(k in str(st).lower() for k in ALIVE):
                mine.append(f"{name}({str(sid)[:8]}) {st}")
    print(f"TEARDOWN CHECK — {len(mine)} of ours alive (org total alive: {total})"
          + (f" — STILL ALIVE: {mine}" if mine else " — clean"))
    if mine and "--delete" not in sys.argv:
        print("REPORT ONLY — pass --delete to remove them. NEVER run this while a fleet is in "
              "flight: an in-flight sandbox looks exactly like a straggler (perf-2c learned this "
              "the hard way by killing two live measurement sandboxes at t+66 s).")
    if mine and "--delete" in sys.argv:
        print("deleting stragglers...")
        for sb in listed:
            if sb.id in ours_ids or any(str(getattr(sb, "name", "")).startswith(p) for p in PREFIXES):
                try:
                    client.v0.delete(sb)
                    print(" deleted", getattr(sb, "name", "?"))
                except Exception as e:
                    print(" delete failed", getattr(sb, "name", "?"), e)
        listed2 = list(client.v0.list())
        print(f"AFTER SWEEP — 0 of ours expected; org total alive: {len(listed2)}")
    return 0 if not mine else 1


if __name__ == "__main__":
    raise SystemExit(main())
