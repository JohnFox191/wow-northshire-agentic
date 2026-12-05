# fix-camera-collision-ui — Round 3 lane evidence (2026-12-05)

Built artifact served locally and asserted from the returned HTML before any measurement:
`/tmp/opencode/restart_preview.sh` → `curl -s http://127.0.0.1:4331/ | grep -o 'assets/index-[^"]*\.js'`
→ `assets/index-BzR2xzt3.js` (identical to `dist/assets/index-BzR2xzt3.js` on disk).

## A — Abbey gate sign slam (FIXED)
Before: `before_B_stair_lip.jpg` / `before_A_plaza_z21.jpg` — approaching the arch the NORTHSHIRE
board filled the middle of the frame (blurry letters, Willem hidden) / the camera sat buried in
the board plane at plaza z 21.
After: `after_B_stair_lip.jpg` — same teleport+aim — sign re-seated on the top lintel (3.4×1.1,
base gy+4.15), player + Willem + arch fully visible. `after_A_plaza_z21.jpg` — the spring arm
stops at the board volume and lifts over it (camera y 6.4, was 4.8 inside the board).
`after_A3_board_between.jpg` — the readable-approach state: the board is NOT faded when it is
beyond the player along the sight axis (waymarks stay readable).
Fade mechanism proof (`/tmp/opencode/probe_op.cjs`): board material opacity = **0.23 → fading**
at the bury pose, **1.0** at the far pose. Motion: `camera_collision_motion.mp4` (26.7 s, 3.1 MB,
real W-key walk road → gate → plaza and back).
Pair sheets: `pair_A_sign_slam.jpg`, `pair_A2_plaza_z21.jpg`.

## B — parapet / wall clipping (FIXED)
Before: `before_B_wall_band_e.jpg`, `before_B_wall_band_w.jpg`, `before_B_north_band.jpg`,
`before_B_parapet_s.jpg` — player walks INSIDE the 0.7 m terrace wall bands (stone at waist),
and the full-width south parapet blocked the stair corridor.
After: wall bands + gate posts + stair cheeks are solid at exact thickness (`World.buildSolids`
band test inside `isWalkable`); the parapet is cut at the stair mouth (|x| ≤ 4.6, matching the
garden wall's own gate gap). `after_B2_wall_e_side.jpg` / `after_B2_wall_w_side.jpg` /
`after_B2_parapet_side.jpg` / `after_B2_stair_walk.jpg` — deck route beside standing-height walls,
no clipping; the whole gate/stair route stays walkable (probe: isWalkable OK at (0,28.2)…(0,30))
and the video walks it. Pair: `pair_B_wall_route.jpg`.
Side effect fixed: Khelden Bremen's spawn sat inside the north wall band — relocated 4 m onto
the deck (`src/data/npcs.ts`), probe-verified walkable.
Residual noted, NOT this lane: NPC trainee1's spawn sits inside the NAVE wall nav-cell (was
already isWalkable-false on baseline — pre-existing gameplay-data issue).

## C — chat notice spam (FIXED, closes the ui-vfx pending info-channel item)
Same forced tier change (`window.__game.setTier('low')` on the live governor):
Before `before_C_chat_all.jpg`: "Auto-quality: minimal (render 40%…)" printed in the All-tab RP log.
After `after_C_chat_all.jpg`: All tab clean (`autoQualityInAll: false` in telemetry) ·
`after_C_chat_info.jpg`: quiet **Info** tab holds the notice (`afterInfo_visibleTab` =
"Auto-quality: minimal (render 40%, far 160, dressing thinned)"). Tab dots itself (`Info ·1`)
when a notice lands off-tab. Routing predicate: `/^(Auto-quality|Auto-attack|\[)/` on the system
channel; RP/gameplay lines (deaths, too-far, quest) stay in the log.
Pair: `pair_C_chat.jpg`.

## D — nameplate de-overlap + target emphasis (FIXED)
Before `before_D_camp_plates.jpg` — converged camp pack, flat plates.
After `after_D_camp_plates.jpg` / `after_D_camp_targeted.jpg` — 4+ mob camp reads as a ladder
(9 × 27 px lifts, 50 px same-head cull, 10 Hz easing), the targeted plate is scaled ×1.13 with a
gold glow bracket and claims a padded rect (hostile name stays Classic red).
Pair: `pair_D_nameplates.jpg`.

## Gates
- `npx tsc --noEmit` → green; `npm run build` → green (bundle `index-BzR2xzt3.js`).
- `node tools/gameplay_smoke.cjs http://127.0.0.1:4331/` on THIS build →
  **87/87 ADMISSIBLE checks passed · 1 UNMEASURABLE (fps row, host-bound) · 0 console errors**.
- Both evidence drivers (`drive_shots.cjs`, `drive_motion.cjs`) exited 0, consoleErrors 0.
