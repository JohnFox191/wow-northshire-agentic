# Round 3 — lane `world-atmosphere-water` (QA_ROUND3_FEEDBACK.md §5 items A/B/C/D)

Before/after pairs are same-camera: `before/` was captured on the pre-lane base, `after_light/` on the
lane build, both at 1280×720 with `tools/atmo_shots.cjs`, which locks the camera from
`tools/atmo_views.json` and refuses to run unless the served bundle equals `dist/index.html`.
`telemetry.json` in each folder carries the bundle, page build sha and the camera actually used.

| Item | What changed (player-visible) | How to falsify it |
| --- | --- | --- |
| **A warm sunlit Elwynn + readable dirt roads + campfire light pools** | sun swung SW/higher and lifted (hemi/amb rebalanced), ground bake's paving mask was parked in the colour canvas's ALPHA and discarded by `drawImage` — the whole valley was rendering its own base fill; roads/plots now paint into colour, the paving (stone) mask is stone-only, and detail layers modulate **brightness** instead of normalising every pixel. New `src/world/CampGlow.ts` grounds 6 additive ember pools at the campfires/lanterns. | `before/00_valley_boot_pose.jpg` vs `after_light/00_valley_boot_pose.jpg`; whole-frame mean 50.9 (R55 G65 B33) → 70.0 (R82 G86 B41) at the shipped boot pose. Camp pool flicker series: `atmo_motion/video_meta.json` → `campPoolFlicker.settledWindow` (pool 3.99 % swing vs 1.85 % sky control). |
| **B azure animated river with sheen (B8)** | merged water lane, then tuned: tint `0xd8ecf4 → 0x9dc6dd`, opacity 0.88 → 0.9, sun-glint additive ceiling `0.25+0.75·fres² → 0.10+0.52·fres²` (from a bank the river is at a grazing angle, so the raw fresnel saturated to a white coat). | `after_water/water_motion.mp4` (scroll, 2.4 MB) and `before/10_water_close.jpg` vs `after_light/10_water_close.jpg`; water patch RGB R90/G112/B120 → R129/G165/B167. |
| **C layered waterfall + foam splash** | merged water lane: streak sheets on independent parallax scrolls, spray layer, aerated crest, churn ring, crossed splash puffs; plunge pool kept dead calm. | `before/12_falls_close.jpg` + `13_falls_wide.jpg` vs the `after_light/` pair. |
| **D valley-wide prop grounding** | merged grounding lane (positions only), plus the 8 residual floaters that turned out to live in `River.ts` and are therefore mine: gorge boulders seated so their underside is 0.25 m into the surface they stand on, bank reeds/rocks planted from `ctx.hf.at` instead of the analytic `groundHeight`, blockade brush sampling the ground under each card. | `node tools/grounding_sweep.cjs <served url>` → `OFF_TERRAIN_COUNT: 0`, no out-of-lane suspects. Recorded for the merged tip in `after_ground/grounding_sweep_final_lane_merge.txt` (build `6adbf79`); the 1277 → 0 baseline history is in `after_ground/`. |

## Gameplay smoke on this lane's served build

`node tools/gameplay_smoke.cjs http://127.0.0.1:4179/` (load-stamped per the round-3 OPS broadcast):

| run | build | result | host loadavg(1) |
| --- | --- | --- | --- |
| pre-merge | `index-OrVwqo-u.js` / `3ea2b7a` | 85/87, red = the two `Digit6` auto-attack rows | 94 |
| post-merge `1` | `index-DHzFA73Q.js` / `6adbf79` | 79/87, reds = 6 loot/E rows + the same 2 | 121 |
| post-merge `2` | same bundle, no code change | **87/87 ADMISSIBLE, 0 console errors** | 95 |

Full transcripts: `smoke_after_merge_1.txt`, `smoke_after_merge_2_clean.txt`. The red sets are
wait-shaped: every one of them is a press-then-immediately-read assertion, and the `Digit6` pair is
timing-sensitive because the toggle now defers while a GCD is live (`gcdWasLive: true`, first press
reported `afterFirstPress: true`). Worth a look by the combat lane, but it is not caused by anything
in this lane, and it clears at the same tier when the host is not saturated.

## Motion

`atmo_motion/atmo_motion.mp4` — 1.40 MB, 1280×720, 25 s, encoded `libx264 -crf 28 -pix_fmt yuv420p`
at the real screencast rate (`video_meta.json.fpsEncode`, host loadavg 126 at capture time, so the
3 fps is the host, not the game). Phases: dusk campfire with the camera locked (the pool flickers on
its own), real `W` walking into the pool, then a midday run down the mine road.
`pool_flicker_strip.jpg` is the contact sheet for phase 1.

## Not mine, do not read as mine

`after_perf/` in this directory belongs to the perf lane (untracked here). `after_water/` and
`after_ground/` are the two level-3 lanes' own captures, kept as the intermediate evidence for B/C and D.
