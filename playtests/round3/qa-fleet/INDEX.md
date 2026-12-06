# Round 3 — QA Fleet evidence index (lane `qa-review-daytona-fleet`)

Everything here is measured in **Daytona sandboxes** (WebGL2 / SwiftShader), never in a
local browser on the B300 host, and every row states the artifact it measured plus the
`served_assert` that proves the page ran that artifact.

| Sub-dir | Owner | Contents |
|---|---|---|
| `fps/` | `fleet-abbey-fps` | Abbey-viewpoint FPS tables per build (locked tier, adaptive gate, native renderScale=1.0 unsoftened) |
| `zones/` | `fleet-zones` | Abbey yard → Kobold camp → Vineyards → Echo Ridge mine playthrough stills, quest turn-in checks, corpse-loot 15-click sweep |
| `records/` | `fleet-records` | before/after gameplay videos (<15 MB, libx264 crf 28 yuv420p) + ffmpeg contact sheets |

## Admissibility rule

A row is quotable only if its `results.json` has `served_assert.match == true`
(bundle filename **and** `index.html` sha256 of the served page equal to the host dist
that was uploaded). Rows without it are reported as `UNMEASURABLE (artifact)`, never as a
game-side result.

## Wave log

| Wave | Date | Builds measured (sha) | Sandboxes | Result | Artifacts |
|---|---|---|---|---|---|
| _pending_ (other lanes — this table is append-only; the records lane row is below)_ | | | | | |
| records (before/after video) | 2026-12-06 | `f181f65`, `f658ba7`, `746313f`, `fc1326a`, `29a638a`, `3cdbeec`, `0bb2929`→`fe021b4`→`16bbb15`, `322ca15`, `82dc498`, `5cb19fa` | 26 legs, waves 1–4, parallel ≤4, preflight-gated | 22 legs served-asserted with surviving artifacts (4 wave-2 defias legs predate the encode fix — superseded, recorded in `records/_instrument_history/`); every shipped row `served_assert.match=true`, protocol `qa-fleet/1`, boot class taken from measured phases; 28 mp4s all h264/yuv420p/crf28/<15 MB, all measured moov-before-mdat, all carrying an aac 48 kHz master-bus track (volumedetect −32.1…−22.1 dB — no silent carriers) | `records/` + `records/REPORT.md` + `records/pairs/` |


## Videos

| Feature / lane | Build sha | Before | After | Video (size) | Contact sheet |
|---|---|---|---|---|---|
| _pending_ (other lanes — records-lane rows below)_ | | | | | |
| **FIXED** — §2 Abbey notice-board slams camera (`fix-camera-collision-ui`) | `f181f65` → `f658ba7` (driver `3f9dca1`) | `records/before-cam/sign_still.jpg` | `records/main-cam/sign_still.jpg` | `records/before-cam/sign.mp4` 1.33 MB · `records/main-cam/sign.mp4` 1.58 MB | `records/before-cam/sign_sheet.jpg` · `records/main-cam/sign_sheet.jpg` |
| **FIXED** — §2 Abbey parapet/wall walkway (`fix-camera-collision-ui`) | `f181f65` → `f658ba7` (driver `3f9dca1`) | `records/before-cam/parapet_still.jpg` | `records/main-cam/parapet_still.jpg` | `records/before-cam/parapet.mp4` 1.53 MB · `records/main-cam/parapet.mp4` 1.22 MB | `records/before-cam/parapet_sheet.jpg` · `records/main-cam/parapet_sheet.jpg` |
| **FIXED** — §6 Notice-board text routing, chat vs tracker (`fix-camera-collision-ui`) | `f181f65` → `f658ba7` (driver `3f9dca1`) | `records/before-cam/notice_still.jpg` | `records/main-cam/notice_still.jpg` | `records/before-cam/notice.mp4` 0.35 MB · `records/main-cam/notice.mp4` 0.49 MB | `records/before-cam/notice_sheet.jpg` · `records/main-cam/notice_sheet.jpg` |
| **FIXED** — §2 Echo Ridge mine walkability (`mine-walk-r3`) | `f658ba7` → `746313f` (driver `3f9dca1`) | `records/main-cam/mine_still.jpg` | `records/mine-after/mine_still.jpg` | `records/main-cam/mine.mp4` 1.39 MB · `records/mine-after/mine.mp4` 1.68 MB | `records/main-cam/mine_sheet.jpg` · `records/mine-after/mine_sheet.jpg` |
| **HOLDS at lane tip** — §2 Echo Ridge mine, shipping state incl. drift-bay sky-slit fix (`fix-loot-quests-mine`) | `f658ba7` → `322ca15` (driver `28ed5ab`) | `records/main-cam/mine_still.jpg` | `records/lootlane-after/mine_still.jpg` | `records/main-cam/mine.mp4` 1.39 MB · `records/lootlane-after/mine.mp4` 1.64 MB | `records/main-cam/mine_sheet.jpg` · `records/lootlane-after/mine_sheet.jpg` |
| **FIXED at lane tip `322ca15`** — §1 B38 corpse-loot + missing visual tell; both legs clicked a `corpse_confirmed` corpse (`fix-loot-quests-mine`) | `f658ba7` → `322ca15` (driver `28ed5ab` both sides) | `records/lootlane-before/loot3_still.jpg` | `records/lootlane-after/loot3_still.jpg` | `records/lootlane-before/loot3.mp4` 0.64 MB · `records/lootlane-after/loot3.mp4` 0.63 MB | `records/lootlane-before/loot3_sheet.jpg` · `records/lootlane-after/loot3_sheet.jpg` |
| **UNCHANGED by the lane (measured, not assumed)** — §3 L1 quest flow gating (`fix-loot-quests-mine` ships no quest change) | `f658ba7` → `322ca15` (driver `28ed5ab`) | `records/main-visual/quest_still.jpg` | `records/lootlane-after/quest_still.jpg` | `records/main-visual/quest.mp4` 0.75 MB · `records/lootlane-after/quest.mp4` 0.83 MB | `records/main-visual/quest_sheet.jpg` · `records/lootlane-after/quest_sheet.jpg` |
| **FIXED at lane tip `82dc498`** — §4 Mob/NPC silhouette distinctness; discriminator = 33-rig census: gear children 0→66, distinguishable pairs 83.9%→92.2% (`art-forma-characters`) | `f658ba7` → `82dc498` (driver `28ed5ab` both sides) | `records/main-visual/silhouette_still.jpg` | `records/chars-tip/silhouette_still.jpg` | `records/main-visual/silhouette.mp4` 1.51 MB · `records/chars-tip/silhouette.mp4` 1.63 MB | `records/main-visual/silhouette_sheet.jpg` · `records/chars-tip/silhouette_sheet.jpg` · `records/chars-before/` (same-rev before leg) |
| **NO measured difference at `fc1326a`** (dated intermediate row, census-identical to main) — §5 River/waterfall (`world-atmosphere-water`) | `f658ba7` → `fc1326a` (driver `3f9dca1`) | `records/main-visual/water_still.jpg` | `records/atmo-after/water_still.jpg` | `records/main-visual/water.mp4` 1.14 MB · `records/atmo-after/water.mp4` 1.27 MB | `records/main-visual/water_sheet.jpg` · `records/atmo-after/water_sheet.jpg` |
| **SHIPS at lane tip `5cb19fa`** — §5 River/waterfall; water material census actually moves (`#cfe4ee`@0.90→`#d8ecf4`@0.88, 24→27 sparkle meshes) (`world-atmosphere-water`) | `f658ba7` → `5cb19fa` (driver `28ed5ab`) | `records/main-visual/water_still.jpg` | `records/atmo-tip/water_still.jpg` | `records/main-visual/water.mp4` 1.14 MB · `records/atmo-tip/water.mp4` 1.49 MB | `records/main-visual/water_sheet.jpg` · `records/atmo-tip/water_sheet.jpg` |
| **INCONCLUSIVE (instrument)** — §5 Abbey interior kit: named census {} and scene mesh count 593==593 on both builds; geometry-hash census missing; no verdict claimed (`abbey-interior-kit`) | `f658ba7` → `29a638a` (driver `3f9dca1`) | `records/main-visual/interior_still.jpg` | `records/interior-after/interior_still.jpg` | `records/main-visual/interior.mp4` 0.83 MB · `records/interior-after/interior.mp4` 0.94 MB | `records/main-visual/interior_sheet.jpg` · `records/interior-after/interior_sheet.jpg` |
| **AUDIO content pair (pose-matched, no combat)** — §5 ambient beds, main tip `16bbb15` vs `f658ba7`, same water+interior beats | `f658ba7` → `16bbb15` (driver `3f9dca1`) | `records/main-visual/interior_still.jpg` | `records/maintip-atmo/interior_still.jpg` | `records/maintip-atmo/water.mp4` · `records/maintip-atmo/interior.mp4` (mean −32.1 dB / −27.7 dB, GainNode present) | `records/maintip-atmo/interior_sheet.jpg` · `records/maintip-atmo/water_sheet.jpg` |
| **FIXED at `fe021b4`, holds at tip `16bbb15`** — P1 Defias double headwear (main-side regression). ONE row per fleet rule. Vertex census: `double_headwear` true 14/14 at `0bb2929` (bandana 108 vtx head-window) → false everywhere after, hood's 288 red vtx present as positive control. **Visual verdict credited to artemis** (`../artemis/hero/defias_after_sheet.jpg`) — this lane ships numbers + angle-matched cards (`records/pairs/defias_head-on close-up_pair_0bb2929_vs_16bbb15.jpg`, `_croppair`, manifest shas) (`art-forma-characters`) | `0bb2929` → `fe021b4` → tip `16bbb15` (driver `3f9dca1`) | `records/pairs/defias_still_before_0bb2929.jpg` | `records/pairs/defias_still_after_16bbb15.jpg` | `records/main-defias/defias.mp4` 1.39 MB · `records/mainfix-defias/defias.mp4` 1.35 MB · `records/maintip-defias/defias.mp4` 1.35 MB | `records/main-defias/defias_sheet.jpg` · `records/maintip-defias/defias_sheet.jpg` · `records/pairs/defias_manifest.json` |

