# Director Baseline Check — merged `main` (`98158bb`), before Phase 4

Genuine CDP run by the Level-1 Director (playwright-core + `/usr/bin/chromium`, WebGL2
`ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)) …)` verified, 1280×720,
`vite preview` of `npm run build` output). Artifacts: `playtests/director_baseline/`
(7 named shots, `sheet.jpg`, `telemetry.json`).

**Runtime facts:** `phase=play`, `version=0.1.0-gameplay-3b`, 25 NPCs, 26 mobs, 1 quest in log,
**0 console errors / 0 page errors / 0 failed requests**.
**FPS at 1280×720 SwiftShader, no `?perf`:** `8.0, 6.2, 4.8, 4.4, 4.0, 3.7, 3.4, 3.6, 3.8, 3.9, 4.0, 4.2, 4.3, 4.4, 4.6, 4.6, 4.5`
→ p50 ≈ **4.2 fps**, worst 3.4. The ≥10 fps gate is still failing on the host too, independent of Daytona.

## Findings (severity, owner lane, and the shot to look at)

| # | Sev | Finding | Evidence | Owner |
|---|---|---|---|---|
| B1 | **P0** | FPS 3.4–8.0 p50 ≈4.2 at 1280×720 SwiftShader, default tier. Gate needs ≥10. | `telemetry.json` | `perf-render` |
| B2 | **P0** | At the Abbey plaza (`teleport(0,22)`) the frame is dominated by a giant near-camera lettered plane — enormous `NORTHSHI…` text on a beige wall filling the lower ⅔ of the screen, blurry beige wall above. Reads as a broken/scaled-to-huge text plane or the camera clipped inside a banner/wall. A vista shot of the Abbey is the demo's hero image and it is unusable here. | `02_abbey_plaza.jpg` | `perf-render` (owns `src/world/**`) + Director |
| B3 | **P0/P1** | Echo Ridge mine entrance is almost black: a dark striped ground plane + a dark slab with one pale rectangle, std-dev 0.075 (lowest of all shots). Scene is unreadable; the timbered portal, headframe and lighting do not read. | `05_mine_entrance.jpg` | `perf-render` (lighting/fog) + `forma-forge` (headframe/portal props) |
| B4 | **P1** | Atmosphere is a flat grey-green haze everywhere; there is no golden-hour warmth, no directional key light, weak value separation between near/far. The whole valley looks overcast rather than Elwynn's warm afternoon. | all shots | `perf-render` (`src/world/Sky.ts`, fog) |
| B5 | **P1** | Ground is a flat saturated green with hard polygon edges and visible tiling; grass/cloth variation is not reading at gameplay distance; path/dirt blending is weak outside the plaza. | `06_kobold_campA.jpg`, `03_vineyard_barn.jpg` | `perf-render` (`Terrain.ts` / `ProceduralTextures.ts`) |
| B6 | **P1** | Kobold camp A is nearly empty dressing: two grey rock blobs, one candle kobold, one dark blob. No tents, fire, cages, candle racks — the "kobold camp cleanup" fantasy is missing. | `06_kobold_campA.jpg` | `forma-forge` |
| B7 | **P1** | Abbey façade proportions: the rose window is an enormous flat disc on a small gable — the Abbey reads as a cottage with a giant eye rather than a Romanesque rotunda + 5-tier tower. | `01_spawn_vista.jpg` | `forma-forge` (props/architecture) + Director |
| B8 | **P1** | East bridge shows a big plank deck but **no visible water** under or beside it at `(40,-6)` — the crossing reads as a wooden platform on land. | `04_east_bridge.jpg` | `perf-render` (`River.ts`) + `forma-forge` (bridge prop) |
| B9 | **P1** | Nameplates/HUD text is illegible at 1280×720 (NPC/mob names render as unreadable smudges; the target frame carries no readable name/level). Chat and action-bar text are tiny. | all shots | `ui-vfx-contract` |
| B10 | **P2** | Player avatar is a crude flat-red blocky figure (no tabard detail, hard cube limbs) and looks lower fidelity than the world around it. | all shots | `gameplay-data` (`src/entities/**`) |
| B11 | **P2** | Build version string still reports `0.1.0-gameplay-3b` although CI1 landed — cosmetic, but it makes fleet reports ambiguous. | `telemetry.json` | Director |
| B12 | **P1** | Combat pacing: a level-1 warrior lands only **6–9 swings in 25 s and cannot down a 65 hp kobold**, so a scripted fight cannot end inside a scenario window. Every kill-gated combat scenario (`combat_wolves`, `kobold_candle_flee`, `video_combat_kobold`) is at risk of failing for game reasons. Fix DPS/cadence, never the mob HP or the gate. | QA L3 combat-video run (first run failed its own three-stills gate) | `gameplay-data` |
| B13 | **P1** | No persistence ships at all: no Save system among the 18 registered systems, no save-shaped debug hook, `localStorage`/`sessionStorage`/cookies/IndexedDB empty before **and** after reload; quests revert active→available, XP 245→0, position snaps back to spawn. Reload itself is clean (0 console errors). `save_load_roundtrip.cjs` exits 1 honestly and turns green without edits once a Save system registers. | `tools/daytona/scenarios/save_load_roundtrip.cjs` | `ui-vfx-contract` |

Positive: zero runtime errors, boot→play works, the vineyard barn now sits off the water with a
readable maroon/cream façade and trellis rows (`03`, `07`), the minimap/frame/quest tracker/chat
shell are present and Classic-shaped, and the farm rows read as cultivated land.

## How this feeds Phase 4/5

These are **pre-Round-1** findings: the lanes get them now instead of waiting for the fleet, and
Round 1 must then prove each one fixed with a named screenshot. Round 1's `REVIEW_ROUND_1.md`
inherits this table, and Round 2 must show before/after against `playtests/director_baseline/`.
