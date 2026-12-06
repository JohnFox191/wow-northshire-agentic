#!/usr/bin/env python3
"""read_instrument.py — deterministic reader for the fps-instrument audit telemetry.

  python3 tools/daytona/qa_fleet/fps_instrument/read_instrument.py            # full report
  python3 tools/daytona/qa_fleet/fps_instrument/read_instrument.py --control-only
      -> prints exactly: control_p50_ms=<X> control_p95_ms=<Y> (empty page, DEFAULT fleet args)

Control telemetry: playtests/round3/qa-fleet/fps-instrument/rafctl/telemetry.json
Game telemetry:    playtests/round3/qa-fleet/fps-instrument/3clocks/telemetry.json
"""
from __future__ import annotations
import argparse
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4] / "playtests/round3/qa-fleet/fps-instrument"


def load(p: Path):
    return json.loads(p.read_text()) if p.is_file() else None


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--root", default=str(ROOT))
    ap.add_argument("--control-only", action="store_true")
    a = ap.parse_args()
    root = Path(a.root)
    ctl = load(root / "rafctl" / "telemetry.json")
    if ctl is None:
        print("CONTROL telemetry.json MISSING — wave not run?")
        raise SystemExit(2)
    launches = {l.get("label"): l for l in ctl.get("launches", [])}
    d = launches.get("default_fleet_args", {})
    ds = (d.get("raf_deltas") or {}).get("stats") or {}
    if a.control_only:
        print(f"control_p50_ms={ds.get('p50_ms')} control_p95_ms={ds.get('p95_ms')}")
        return
    print("== CONTROL (empty page, rAF only) ==")
    for lbl in ("default_fleet_args", "unthrottle_flags"):
        l = launches.get(lbl) or {}
        s = (l.get("raf_deltas") or {}).get("stats") or {}
        print(f"{lbl:20s} p50={s.get('p50_ms')} p95={s.get('p95_ms')} max={s.get('max_ms')} "
              f"fps={l.get('fps')} n={s.get('n')} pct_195_205={s.get('pct_195_to_205')}")
    tele = load(root / "3clocks" / "telemetry.json")
    if tele is None:
        print("3CLOCKS telemetry.json MISSING — wave not run?")
        return
    print("== THREE CLOCKS (one window per arm) ==")
    for name in ("adaptive_default", "nodress_formaProps", "minimal_quarter"):
        arm = (tele.get("arms") or {}).get(name) or {}
        ca = (arm.get("clock_a_raf") or {}).get("stats") or {}
        cb = arm.get("clock_b_callback_work") or {}
        cc = arm.get("clock_c_render_wall") or {}
        q = arm.get("q") or {}
        cen = arm.get("census") or {}
        print(f"{name:20s} raf p50={ca.get('p50_ms')} p95={ca.get('p95_ms')} | "
              f"work p50={cb.get('p50_ms')} p95={cb.get('p95_ms')} | "
              f"render p50={cc.get('p50_ms')} p95={cc.get('p95_ms')} | "
              f"gov_fps={arm.get('clock_b_governor_fps')} fps={arm.get('fps_wall')} | "
              f"tier={q.get('tier')} scale={q.get('render_scale')} mpix={q.get('effective_mpix')} | "
              f"tris_k={cen.get('last_frame_tris_k')} draws={cen.get('last_frame_calls')}")
    print("== SENSITIVITY ==")
    print(json.dumps(tele.get("sensitivity"), indent=1))
    gl = ((tele.get("arms") or {}).get("adaptive_default") or {}).get("gl")
    print(f"gl: {json.dumps(gl)}")


if __name__ == "__main__":
    main()
