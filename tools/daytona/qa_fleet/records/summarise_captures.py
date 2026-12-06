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

It never invents a number: a metric the capture did not produce prints `unmeasured`.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

# leg dir -> (sha, what that leg is in the pair)
LEGS = {
    "before-cam": ("f181f65", "BEFORE §2 sign, §2 parapet, §6 notice (pre fix-camera-collision-ui)"),
    "main-cam": ("f658ba7", "AFTER §2 sign/parapet + §6 notice (merge with the fix); BEFORE §2 mine, §1 loot"),
    "main-visual": ("f658ba7", "BEFORE §3 quest flow, §4 silhouettes, §5 water, §5 interior"),
    "main-defias": ("0bb2929", "BEFORE record of the main-side double-headwear P1 (fix pending at the time of filming)"),
    "mainfix-defias": ("fe021b4", "AFTER record of the P1 at fe021b4 (closed at the builder in abd1a97) — minimal delta pair"),
    "maintip-defias": ("16bbb15", "AFTER record at the tip 16bbb15 (>= fe021b4), the tree that also carries the audio lane"),
    "mine-after": ("746313f", "AFTER §2 Echo Ridge (mine-walk-r3 tip)"),
    "atmo-after": ("fc1326a", "AFTER §5 water/lighting (world-atmosphere-water tip)"),
    "chars-after": ("3cdbeec", "AFTER §4 silhouettes (art-forma-characters tip, merged at d0adb46)"),
    "interior-after": ("29a638a", "AFTER §5 interior (abbey-interior-kit tip)"),
}


def motion_line(beat: str, b: dict) -> str:
    """One line per capture, built ONLY from the fields this beat actually wrote."""
    n = b.get("notes") or {}

    def g(k, d="unmeasured"):
        v = n.get(k, d)
        return d if v is None else v

    if beat == "sign":
        return ("held-W approach z44 -> through the arch -> HOLD the slam pose (0,21) aiming (0,16) -> back out: "
                f"sight line {g('blocked_pct_at_slam_pose')}% blocked by geometry at that pose "
                f"(range {g('blocked_pct_min')}-{g('blocked_pct_max')}% across the take, 5x5 ray grid through the "
                f"game's own raycaster). OLD board (f181f65 Abbey.ts:303, 3.6x1.5 at gy+3.2) projects to "
                f"{g('old_board_coverage_pct_at_slam_pose')}% of the 1280x720 frame there "
                f"(max {g('old_board_coverage_pct_max_on_take')}% on the take); NEW board (f658ba7 Abbey.ts:314, "
                f"3.4x1.1 at gy+4.7) to {g('new_board_coverage_pct_at_slam_pose')}% (max "
                f"{g('new_board_coverage_pct_max_on_take')}%). Deputy Willem on screen in "
                f"{g('willem_on_screen_samples')}/{g('willem_total_samples')} samples, ray to him blocked in "
                f"{g('willem_occluded_samples')}")
    if beat == "parapet":
        return ("live `world.isWalkable()` census at points INSIDE the solid bands the fix declares "
                f"(World.buildSolids): {g('census_walkable_inside_bands')}/{g('census_points_inside_bands')} in-band "
                f"points walkable, {g('census_control_walkable')}/2 control points walkable; then three real held-W "
                f"walks - {g('walks_into_a_band')}/2 band walks crossed the band edge, control corridor reached="
                f"{g('control_reached')}; player y min {g('player_y_min')} m against the 1.45 m terrace deck, "
                f"{g('sank_below_deck_samples')} samples below 1.0 m")
    if beat == "mine":
        return ("closed-loop real-keyboard walk entrance->drift->chamber: "
                f"{g('waypoints_reached')}/{g('waypoints_total')} waypoints reached, chamber_reached="
                f"{g('chamber_reached')}, {g('metres_walked')} m, max step y-jump {g('max_step_y_jump_m')} m")
    if beat == "quest":
        return ("accept A Threat Within -> complete -> turn in to McBride -> re-open his offer list: "
                f"kobold_offer_present={g('kobold_offer_present')} at level {g('level_after')} (started level "
                f"{g('start_level')}, xp {json.dumps(n.get('xp_after'))}); offer rows seen: "
                f"{str(g('offer_rows'))[:90]!r}")
    if beat == "silhouette":
        r = n.get("roster") or {}
        if r.get("err"):
            rc = f"roster census FAILED ({r.get('err')}) — no §4 distinguishability number from this take"
        else:
            nsub = len(r.get("subjects") or [])
            rc = ("roster census (what §4 is actually about — distinguishability, not animation): "
                  f"{nsub} rigs censused, {r.get('pairs_distinguishable')}/{r.get('pairs_checked')} "
                  f"pairs distinguishable ({r.get('distinguishable_pct')}%), mounted gear children "
                  f"total {r.get('gear_children_total')}; per-rig bbox-height spread "
                  f"{r.get('bbox_height_spread_m') if r.get('bbox_height_spread_m') is not None else 'unmeasured'} m")
        return ("rear-view idle -> held-W walk -> Tab-target auto-attack: swing_happened="
                f"{g('swing_happened')}, fighting samples {g('fighting_samples')}, damageDealt "
                f"{g('damage_dealt_start')}->{g('damage_dealt_end')}, anim labels "
                f"{json.dumps(n.get('anim_label_histogram'))}; " + rc)
    if beat == "water":
        meshes = n.get("water_mesh_found") or []
        return (f"locked-pose pans at the bridge and the falls ({'; '.join(p['label'] for p in n.get('pans', []))}); "
                f"live water meshes {meshes}, palette "
                f"{json.dumps((n.get('palette_at_falls') or {}).get('meshes'))[:140]}")
    if beat == "interior":
        cen = n.get("interior_census") or {}
        return (f"nave walk {g('nave_metres_walked')} m then pans "
                f"{'/'.join(p['label'] for p in n.get('pans', []))}: interior named-mesh census "
                f"{json.dumps(cen.get('named'))}, lights {cen.get('lights')} (point/spot "
                f"{cen.get('sconce_lights')}), nave floor height {cen.get('height_at_nave_centre')}")
    if beat == "notice":
        return ("watched for the governor's OWN downgrade, then forced setTier(minimal/full) through the live "
                f"API, then clicked the Info tab: tabs present {n.get('tabs_present')}, Auto-quality text visible "
                f"while the ALL tab is up={g('auto_quality_visible_on_all')}, info_tab_present="
                f"{g('info_tab_present')}, visible-on-info={g('auto_quality_visible_on_info')}, lines matching "
                f"Auto-quality in the ALL view: {json.dumps(n.get('notice_lines_in_all'))[:120]}")
    if beat == "loot3":
        s = n.get("summary") or {}
        att = n.get("attempts") or []
        tell = n.get("loot_tell") or {}
        opened = ",".join(
            "open" if a.get("window_opened") else ("oob" if not a.get("in_bounds")
                                                   else ("SILENT-DROP" if a.get("silent_drop")
                                                         else ("said-Empty" if a.get("said_empty") else "no-response")))
            for a in att)
        return (f"real kill ({json.dumps((n.get('kill') or {}).get('real_damage_applied'))} dmg applied) then 3 "
                f"consecutive corpse clicks [{opened}]: {s.get('windows_opened', 'unmeasured')}/"
                f"{s.get('in_bounds_attempts', 'unmeasured')} in-bounds attempts opened the window, silent drops "
                f"{s.get('silent_dropped_clicks', s.get('dropped_clicks', 'unmeasured'))}, said-empty "
                f"{s.get('said_empty_count', 'unmeasured')}, first_attempt_opened={s.get('first_attempt_opened')}, "
                f"E-key control visible={((n.get('control_e_key') or {}).get('visible'))}; "
                f"loot tell (§1's actual complaint is visual): seam_present="
                f"{json.dumps(tell.get('seam_present'))}, glimmers on a fresh corpse "
                f"{tell.get('glimmer_count_fresh_corpse')}, after emptying it "
                f"{tell.get('glimmer_count_after_emptying')}, removed_when_looted="
                f"{json.dumps(tell.get('tell_removed_when_looted'))}")
    if beat == "defias":
        rule = n.get("discrimination_rule") or {}
        return ("head-on close-up of a live Defias thug, 5 orbit stops and a strafe past, the head census re-run at "
                f"every stop: double_headwear in any sample={g('double_headwear_in_any_sample')} (every sample="
                f"{g('double_headwear_in_every_sample')}). Bandana counted by COLOUR on the rig's OWN merged BODY "
                f"geometry — authored hex {json.dumps(rule.get('authored_bandana_hex_for_this_mob'))} at the three "
                f"shades Human.ts:145-147 applies, tolerance {rule.get('match_tolerance_per_channel')}/channel in "
                f"linear-sRGB, head window {rule.get('head_window_y')} x mob scale, crown band "
                f"{rule.get('crown_band_y')}. Matched body vertexes: on body {n.get('bandana_vertexes_on_body')}, in "
                f"the head window {n.get('bandana_vertexes_head_window')}, in the crown band "
                f"{n.get('bandana_vertexes_crown_band')}; per-triple {json.dumps(n.get('matched_vertexes_per_expected_triple'))}. "
                f"Positive control (every body vertex in that window, any colour) "
                f"{n.get('positive_control_body_vertexes_in_window')} — that is what makes a zero mean 'fixed' rather "
                f"than 'probe found nothing'. The mounted Forma hood is EXCLUDED from the verdict because it is "
                f"authored from the same red (defias_bandana_hood.forma RED = 0.659,0.196,0.196 = 0xa83232): its own "
                f"red {n.get('hood_red_vertexes_context')} is quoted as context. Hood read as the NAMED child "
                f"CharacterGear.ts:73 mounts: present {n.get('hood_child_present')} "
                f"(names {json.dumps(n.get('hood_child_names'))}, meshes {json.dumps(n.get('gear_mesh_names'))}). "
                f"Closest camera-to-mob {g('closest_camera_to_mob_m')} m, subject "
                f"{json.dumps((n.get('subject') or {}).get('kind'))}")
    return f"beat {beat}: {len(json.dumps(n))} bytes of telemetry"


def verdict_inputs(beat: str, b: dict) -> dict:
    n = b.get("notes") or {}
    if beat == "sign":
        return {"blocked_pct_at_slam_pose": n.get("blocked_pct_at_slam_pose"),
                "old_board_coverage_pct_at_slam_pose": n.get("old_board_coverage_pct_at_slam_pose"),
                "new_board_coverage_pct_at_slam_pose": n.get("new_board_coverage_pct_at_slam_pose"),
                "willem_on_screen_samples": n.get("willem_on_screen_samples"),
                "willem_occluded_samples": n.get("willem_occluded_samples"),
                "rule": "FIXED if the sight line at the slam pose is (near-)unblocked and the board the build "
                        "actually wears projects to a small fraction of the frame with Willem on screen"}
    if beat == "parapet":
        return {"census_walkable_inside_bands": n.get("census_walkable_inside_bands"),
                "census_points_inside_bands": n.get("census_points_inside_bands"),
                "census_control_walkable": n.get("census_control_walkable"),
                "walks_into_a_band": n.get("walks_into_a_band"), "control_reached": n.get("control_reached"),
                "player_y_min": n.get("player_y_min"), "sank_below_deck_samples": n.get("sank_below_deck_samples"),
                "rule": "FIXED if no in-band point is walkable, the two control points stay walkable, and neither "
                        "held-W walk crosses a band edge; the defect shows as in-band points walkable AND a walk "
                        "that crosses the edge"}
    if beat == "mine":
        return {"waypoints_reached": n.get("waypoints_reached"), "waypoints_total": n.get("waypoints_total"),
                "chamber_reached": n.get("chamber_reached"), "max_step_y_jump_m": n.get("max_step_y_jump_m"),
                "rule": "FIXED if the chamber is reached in one continuous walk with no >1.5 m y-jump"}
    if beat == "quest":
        return {"kobold_offer_present": n.get("kobold_offer_present"), "level_after": n.get("level_after"),
                "q1_done": n.get("q1_done"),
                "rule": "FIXED if the kobold offer is present while the recorded level is still 1"}
    if beat == "silhouette":
        return {"swing_happened": n.get("swing_happened"), "fighting_samples": n.get("fighting_samples"),
                "anim_histogram": n.get("anim_label_histogram"),
                "rule": "read the SILHOUETTE off the frames (pauldrons/sword/shield); the motion only proves the "
                        "idle/walk/swing states exist",
                "roster_subjects": len(((n.get("roster") or {}).get("subjects")) or []),
                "roster_pairs_checked": (n.get("roster") or {}).get("pairs_checked"),
                "roster_pairs_distinguishable": (n.get("roster") or {}).get("pairs_distinguishable"),
                "roster_distinguishable_pct": (n.get("roster") or {}).get("distinguishable_pct"),
                "roster_gear_children_total": (n.get("roster") or {}).get("gear_children_total"),
                "rule": "§4 is FIXED when a clear majority of rig pairs are distinguishable (bbox height "
                        ">5% apart, or different mounted gear-name sets, or disjoint top-3 palettes) AND the "
                        "gear layer that provides the distinction is actually mounted (gear_children_total > 0). "
                        "swing_happened is not the claim: it could be true on a build where every humanoid is the "
                        "same grey sack, which is the complaint."}
    if beat == "water":
        return {"palette_meshes": sorted(((n.get("palette_at_falls") or {}).get("meshes") or {}).keys()),
                "water_mesh_found": n.get("water_mesh_found"),
                "rule": "FIXED if the water palette reads azure/blue (not grey-green) and the falls read as "
                        "layered water + foam"}
    if beat == "interior":
        cen = n.get("interior_census") or {}
        return {"named_census": cen.get("named"), "sconce_lights": cen.get("sconce_lights"),
                "rule": "FIXED if the floor reads as flagstone, pews/altar are visible and sconces are lit"}
    if beat == "notice":
        return {"auto_quality_visible_on_all": n.get("auto_quality_visible_on_all"),
                "info_tab_present": n.get("info_tab_present"),
                "auto_quality_visible_on_info": n.get("auto_quality_visible_on_info"),
                "rule": "FIXED if info_tab_present is true and the notice is NOT visible while the All tab is up"}
    if beat == "loot3":
        s = n.get("summary") or {}
        tell = n.get("loot_tell") or {}
        return {"in_bounds_attempts": s.get("in_bounds_attempts"),
                "windows_opened": s.get("windows_opened"),
                "silent_dropped_clicks": s.get("silent_dropped_clicks", s.get("dropped_clicks")),
                "said_empty_count": s.get("said_empty_count"),
                "first_attempt_opened": s.get("first_attempt_opened"),
                "loot_tell_seam_present": tell.get("seam_present"),
                "glimmers_fresh_corpse": tell.get("glimmer_count_fresh_corpse"),
                "glimmers_after_emptying": tell.get("glimmer_count_after_emptying"),
                "tell_removed_when_looted": tell.get("tell_removed_when_looted"),
                "rule": "FIXED for §1 when a fresh corpse carries a #ffe08a additive glimmer the camera can "
                        "project (glimmer_count > 0), emptying it removes that tell, and every in-bounds click is "
                        "answered. No seam and zero glimmers is the BEFORE state: the player cannot tell a "
                        "loitable corpse from an unloitable one without clicking, which is the backlog's actual "
                        "complaint. A silent drop (no window AND nothing said) is still NOT FIXED either side."}

    if beat == "defias":
        rule = n.get("discrimination_rule") or {}
        return {"double_headwear_in_any_sample": n.get("double_headwear_in_any_sample"),
                "double_headwear_in_every_sample": n.get("double_headwear_in_every_sample"),
                "bandana_vertexes_on_body": n.get("bandana_vertexes_on_body"),
                "bandana_vertexes_head_window": n.get("bandana_vertexes_head_window"),
                "bandana_vertexes_crown_band": n.get("bandana_vertexes_crown_band"),
                "positive_control_body_vertexes_in_window": n.get("positive_control_body_vertexes_in_window"),
                "hood_red_vertexes_context": n.get("hood_red_vertexes_context"),
                "hood_child_present": n.get("hood_child_present"),
                "authored_bandana_hex": rule.get("authored_bandana_hex_for_this_mob"),
                "closest_camera_to_mob_m": n.get("closest_camera_to_mob_m"),
                "rule": "NOT FIXED while the rig's OWN merged body geometry carries bandana-coloured vertexes in the "
                        "head window WITH the named gear_bandana child mounted; FIXED when those vertexes fall to 0 "
                        "while the positive control (all body vertexes in the window) stays large and the hood stays "
                        "mounted. The hood's own red is never counted: it is authored from the same hex as the "
                        "bandana, so counting it would call a fixed build broken. Orbit stops exist so the crown wrap "
                        "cannot be dismissed as a one-angle artifact."}
    return {}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--root", default="playtests/round3/qa-fleet/records")
    ap.add_argument("--results", default="/tmp/opencode/qa3rec", help="where wave*/results.json live")
    a = ap.parse_args()
    root = Path(a.root)

    # leg -> admissible, straight from the fleet result rows (the lane's only gate)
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
    legs = [p for p in sorted(root.iterdir()) if p.is_dir() and p.name not in ("pairs",) and not p.name.startswith("_")]
    for leg in legs:
        # a leg may still be sitting in the fleet's <out>/artifacts/ drop (collect_legs.sh flattens it)
        cand = [leg / "telemetry.json", leg / "artifacts" / "telemetry.json"]
        tfile = next((c for c in cand if c.is_file()), None)
        if not tfile:
            continue
        base = tfile.parent
        t = json.loads(tfile.read_text())
        sha, kind = LEGS.get(leg.name, (t.get("page_build") or "?", "unmapped leg"))
        for beat, b in (t.get("beats") or {}).items():
            bf = base / f"beat_{beat}.json"
            if bf.is_file():
                try:
                    b = {**b, **json.loads(bf.read_text()).get("out", {})}
                except Exception:
                    pass
            v = b.get("verify") or {}
            mp4 = base / f"{beat}.mp4"
            rows.append({
                "feature": b.get("feature", beat), "beat": beat, "leg": leg.name, "sha": sha, "leg_kind": kind,
                "page_build": t.get("page_build"),
                "served_assert_admissible": admissible.get(leg.name, "unmatched-row"),
                "mp4": str(mp4.relative_to(root)) if mp4.is_file() else None,
                "bytes": v.get("size_bytes"), "duration_s": v.get("duration_s"),
                "codec": v.get("codec"), "pix_fmt": v.get("pix_fmt"), "audio": b.get("audio"),
                "fps_capture": (b.get("capture") or {}).get("fps_capture"),
                "sheet": f"{leg.name}/{beat}_sheet.jpg" if (base / f"{beat}_sheet.jpg").is_file() else None,
                "still": f"{leg.name}/{beat}_still.jpg" if (base / f"{beat}_still.jpg").is_file() else None,
                "ok": bool(b.get("ok")), "error": b.get("error") or (b.get("encode") or {}).get("encode_error"),
                "motion": motion_line(beat, b),
            })
            verdicts.setdefault(beat, {})[leg.name] = {"sha": sha, **verdict_inputs(beat, b)}

    print("| Feature | Build (sha) | Leg | Video | Size | Dur | Capture fps | Sheet | Still | What the motion proves |")
    print("|---|---|---|---|---|---|---|---|---|---|")
    for r in rows:
        size_mb = f"{r['bytes'] / 1048576:.2f} MB" if r.get("bytes") else "—"
        print(f"| {r['feature']} | `{r['sha']}` | {r['leg']} | `{r['mp4'] or 'MISSING'}` | {size_mb} | "
              f"{r['duration_s'] or '—'} s | {r['fps_capture'] or '—'} | `{r['sheet'] or '—'}` | "
              f"`{r['still'] or '—'}` | {r['motion']} |")
    print()
    print("```json")
    print(json.dumps({"captures": len(rows),
                      "captures_ok": sum(1 for r in rows if r["ok"] and r["mp4"]),
                      "inadmissible_rows": [r["leg"] for r in rows if r["served_assert_admissible"] is not True],
                      "verdict_inputs": verdicts}, indent=2))
    print("```")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
