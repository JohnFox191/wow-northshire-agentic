#!/usr/bin/env python3
"""summarise_captures.py — turn capture telemetry into INDEX rows + verdict inputs.

Reads playtests/round3/qa-fleet/records/**/{telemetry.json,beat_*.json} plus the fleet
`results.json` files (which carry the `served_assert` that makes a row admissible) and
prints:

  1. a markdown table row per capture (feature | build sha | video + size | sheet | the
     one line about what the motion proves, generated from THAT BEAT'S OWN NUMBERS);
  2. a `verdicts:` JSON block with the metric each feature is judged on, so REPORT.md
     says what is visible in the after-leg frames rather than what a commit claims.

    python3 tools/daytona/qa_fleet/records/summarise_captures.py \
        [--root playtests/round3/qa-fleet/records] [--results /tmp/opencode/qa3rec]

It never invents a number: a metric that the capture did not produce prints `unmeasured`.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

# leg dir -> (feature key, sha, leg kind)  — the pairing the INDEX row quotes
LEGS = {
    "before-cam": ("f181f65", "before: camera/collision/Info-channel fixes NOT yet merged"),
    "main-cam": ("f658ba7", "origin/main with fix-camera-collision-ui merged (AFTER for §2 sign/parapet, §6 notice)"),
    "main-visual": ("f658ba7", "origin/main f658ba7 (BEFORE for §3, §4, §5 water, §5 interior)"),
    "mine-after": ("746313f", "mine-walk-r3 tip (AFTER §2 Echo Ridge)"),
    "atmo-after": ("fc1326a", "world-atmosphere-water tip (AFTER §5 water/lighting)"),
    "chars-after": ("3cdbeec", "art-forma-characters tip (AFTER §4 silhouettes)"),
    "interior-after": ("29a638a", "abbey-interior-kit tip (AFTER §5 interior)"),
}

# per-beat "what the motion proves" line, built only from fields the capture wrote
def motion_line(beat: str, b: dict) -> str:
    n = b.get("notes") or {}
    def g(k, d="unmeasured"):
        v = n.get(k, d)
        return d if v is None else v
    if beat == "sign":
        cov = n.get("coverage_pct_at_slam_pose", "unmeasured")
        return (f"held-W approach z44->arch and a hold at the slam pose (0,21): gate board covers "
                f"{cov}% of the 1280x720 viewport there (range {g('coverage_pct_min')}–{g('coverage_pct_max')}% over "
                f"{g('board_samples', 'n')} samples), camera-to-board min {g('cam_to_board_min_m')} m, "
                f"Deputy Willem on screen in {g('willem_on_screen_samples')}/{g('willem_total_samples')} samples")
    if beat == "parapet":
        return (f"three held-W legs on the terrace/wall band traversed {g('metres_traversed')} m with "
                f"{g('stuck_window_count')} stuck windows (>2 s under 0.25 m); player y {g('player_y_min')}–{g('player_y_max')} m, "
                f"gap to heightAt {g('gap_to_floor_min')}–{g('gap_to_floor_max')} m")
    if beat == "mine":
        return (f"continuous walk entrance->drift->chamber: {g('waypoints_reached')}/{g('waypoints_total')} waypoints reached, "
                f"chamber_reached={g('chamber_reached')}, {g('metres_walked')} m, max y-jump {g('max_step_y_jump_m')} m")
    if beat == "quest":
        return (f"accept A Threat Within -> turn in to McBride -> Kobold Camp Cleanup in his offer list: "
                f"kobold_offer_present={g('kobold_offer_present')} at level {g('level_after')} (start level {g('start_level')}, "
                f"xp {json.dumps(n.get('xp_after'))}); offers seen: {str(g('offer_rows'))[:90]!r}")
    if beat == "silhouette":
        return (f"rear-view idle -> held-W walk -> Tab-target auto-attack: swing_happened={g('swing_happened')}, "
                f"fighting samples {g('fighting_samples')}, damageDealt {g('damage_dealt_start')}->{g('damage_dealt_end')}, "
                f"anim labels {json.dumps(n.get('anim_label_histogram'))}")
    if beat == "water":
        meshes = n.get("water_mesh_found") or []
        return (f"locked-pose pans at the bridge and the falls ({'; '.join(p['label'] for p in n.get('pans', []))}); "
                f"live water meshes {meshes}, palette {json.dumps((n.get('palette_at_falls') or {}).get('meshes'))[:120]}")
    if beat == "interior":
        cen = n.get("interior_census") or {}
        return (f"nave walk {g('nave_metres_walked')} m then pans {'/'.join(p['label'] for p in n.get('pans', []))}: "
                f"interior named-mesh census {json.dumps(cen.get('named'))}, lights {cen.get('lights')} "
                f"(point/spot {cen.get('sconce_lights')}), nave height {cen.get('height_at_nave_centre')}")
    if beat == "notice":
        return (f"governor notice then forced setTier(minimal/full) then Info-tab click: tabs present "
                f"{n.get('tabs_present')}, Auto-quality visible on the ALL tab={g('auto_quality_visible_on_all')}, "
                f"info_tab_present={g('info_tab_present')}, lines matching Auto-quality while on ALL: "
                f"{json.dumps(n.get('notice_lines_in_all'))[:110]}")
    if beat == "loot3":
        s = n.get("summary") or {}
        att = n.get("attempts") or []
        opened = ",".join("open" if a.get("window_opened") else ("oob" if not a.get("in_bounds") else ("SILENT-DROP" if a.get("silent_drop") else ("said-Empty" if a.get("said_empty") else "no-response"))) for a in att)
        silent = s.get("silent_dropped_clicks", s.get("dropped_clicks", "unmeasured"))
        return (f"real kill ({json.dumps((n.get('kill') or {}).get('real_damage_applied'))} dmg applied) then 3 consecutive corpse clicks "
                f"[{opened}]: {s.get('windows_opened', 'unmeasured')}/{s.get('in_bounds_attempts', 'unmeasured')} in-bounds attempts opened the "
                f"window, silent drops {silent}, said-empty {s.get('said_empty_count', 'unmeasured')}, "
                f"first_attempt_opened={s.get('first_attempt_opened')}, E-key control visible="
                f"{((n.get('control_e_key') or {}).get('visible'))}")
    return f"beat {beat}: {len(json.dumps(n))} bytes of telemetry"


def verdict_inputs(beat: str, b: dict) -> dict:
    n = b.get("notes") or {}
    if beat == "sign":
        cov = n.get("coverage_pct_at_slam_pose")
        willem_ok = (n.get("willem_on_screen_samples") or 0) > 0
        return {"coverage_pct_at_slam_pose": cov, "willem_on_screen": willem_ok,
                "board_found": n.get("board_found"),
                "rule": "FIXED if the board covers < ~8 % of the frame at the slam pose AND Willem is on screen"}
    if beat == "parapet":
        return {"metres_traversed": n.get("metres_traversed"), "stuck_windows": n.get("stuck_window_count"),
                "gap_to_floor_min": n.get("gap_to_floor_min"),
                "rule": "FIXED if the route traverses without a >2 s stuck window and y stays on the deck datum"}
    if beat == "mine":
        return {"waypoints_reached": n.get("waypoints_reached"), "waypoints_total": n.get("waypoints_total"),
                "chamber_reached": n.get("chamber_reached"), "max_step_y_jump_m": n.get("max_step_y_jump_m"),
                "rule": "FIXED if the chamber is reached in one continuous walk with no >1.5 m y-jump"}
    if beat == "quest":
        return {"kobold_offer_present": n.get("kobold_offer_present"), "level_after": n.get("level_after"),
                "q1_done": n.get("q1_done"),
                "rule": "FIXED if the offer is present while the recorded level is still 1"}
    if beat == "silhouette":
        return {"swing_happened": n.get("swing_happened"), "fighting_samples": n.get("fighting_samples"),
                "anim_histogram": n.get("anim_label_histogram"),
                "rule": "read the SILHOUETTE off the frames (pauldrons/sword/shield); motion only proves idle/walk/swing states exist"}
    if beat == "water":
        return {"palette_meshes": sorted(((n.get("palette_at_falls") or {}).get("meshes") or {}).keys()),
                "water_mesh_found": n.get("water_mesh_found"),
                "rule": "FIXED if the water palette reads azure/blue (not grey-green) and the falls read as layered water + foam"}
    if beat == "interior":
        cen = n.get("interior_census") or {}
        return {"named_census": cen.get("named"), "sconce_lights": cen.get("sconce_lights"),
                "rule": "FIXED if floor reads as flagstone, pews/altar visible, and sconces are lit"}
    if beat == "notice":
        return {"auto_quality_visible_on_all": n.get("auto_quality_visible_on_all"),
                "info_tab_present": n.get("info_tab_present"),
                "auto_quality_visible_on_info": n.get("auto_quality_visible_on_info"),
                "rule": "FIXED if info_tab_present and the notice is NOT visible while the All tab is up"}
    if beat == "loot3":
        s = n.get("summary") or {}
        return {"in_bounds_attempts": s.get("in_bounds_attempts"), "windows_opened": s.get("windows_opened"),
                "silent_dropped_clicks": s.get("silent_dropped_clicks", s.get("dropped_clicks")),
                "said_empty_count": s.get("said_empty_count"),
                "first_attempt_opened": s.get("first_attempt_opened"),
                "rule": "FIXED if every in-bounds attempt opened a window or SAID something (silent drop = NOT FIXED); "
                        "a looted corpse answering 'Empty.' is shipped behaviour, not a defect"}
    return {}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--root", default="playtests/round3/qa-fleet/records")
    ap.add_argument("--results", default="/tmp/opencode/qa3rec", help="where wave*/results.json live")
    a = ap.parse_args()
    root = Path(a.root)

    admissible: dict[str, bool] = {}
    for rf in sorted(Path(a.results).glob("**/results.json")):
        try:
            data = json.loads(rf.read_text())
        except Exception:
            continue
        for row in data.get("rows", []) or data.get("results", []) or []:
            nm = row.get("sandbox") or row.get("name")
            sa = row.get("served_assert") or {}
            if nm:
                admissible[nm] = bool(sa.get("match")) and not row.get("error")

    rows, verdicts = [], {}
    for leg in sorted(p for p in root.iterdir() if p.is_dir()):
        if leg.name in ("pairs",) or leg.name.startswith("_"):
            continue
        tfile = leg / "telemetry.json"
        if not tfile.is_file():
            continue
        t = json.loads(tfile.read_text())
        sha, kind = LEGS.get(leg.name, (t.get("page_build") or "?", "unmapped leg"))
        for beat, b in (t.get("beats") or {}).items():
            bf = leg / f"beat_{beat}.json"
            if bf.is_file():
                try:
                    b = {**b, **json.loads(bf.read_text()).get("out", {})}
                except Exception:
                    pass
            v = b.get("verify") or {}
            mp4 = f"{leg.name}/{beat}.mp4"
            rows.append({
                "feature": b.get("feature", beat), "beat": beat, "leg": leg.name, "sha": sha, "leg_kind": kind,
                "page_build": t.get("page_build"), "served_assert_admissible": admissible.get(t.get("sandbox") or leg.name, "unmatched-row"),
                "mp4": mp4 if (root / mp4).is_file() else None,
                "bytes": v.get("size_bytes"), "duration_s": v.get("duration_s"),
                "codec": v.get("codec"), "pix_fmt": v.get("pix_fmt"), "audio": b.get("audio"),
                "fps_capture": (b.get("capture") or {}).get("fps_capture"),
                "sheet": f"{leg.name}/{beat}_sheet.jpg" if (root / f"{leg.name}/{beat}_sheet.jpg").is_file() else None,
                "still": f"{leg.name}/{beat}_still.jpg" if (root / f"{leg.name}/{beat}_still.jpg").is_file() else None,
                "ok": bool(b.get("ok")), "error": b.get("error") or (b.get("encode") or {}).get("encode_error"),
                "motion": motion_line(beat, b),
            })
            verdicts.setdefault(beat, {})[leg.name] = {"sha": sha, **verdict_inputs(beat, b)}

    print("| Feature | Build (sha) | Leg | Video | Size | Dur | Capture fps | Sheet | Still | What the motion proves |")
    print("|---|---|---|---|---|---|---|---|---|---|")
    for r in rows:
        size_mb = f"{r['bytes'] / 1048576:.2f} MB" if r.get("bytes") else "—"
        print(f"| {r['feature']} | `{r['sha']}` | {r['leg']} | `{r['mp4'] or 'MISSING'}` | {size_mb} | "
              f"{r['duration_s'] or '—'} s | {r['fps_capture'] or '—'} | `{r['sheet'] or '—'}` | `{r['still'] or '—'}` | {r['motion']} |")
    print()
    print("```json")
    print(json.dumps({"captures": len(rows),
                      "captures_ok": sum(1 for r in rows if r["ok"] and r["mp4"]),
                      "verdict_inputs": verdicts}, indent=2))
    print("```")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
