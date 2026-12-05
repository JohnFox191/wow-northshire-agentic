# Round 1 acceptance playtest — http://127.0.0.1:4400/

- Run **2026-12-05T20:01:54.515Z** → 2026-12-05T20:17:32.185Z (937.7s wall, time-scale 1)
- Build `4a199b9` on `harness-hardening-v2` (root `/root/orca/workspaces/wow-northshire-agentic/harness-hardening`, 10 dirty)
- Server `npm run preview -- --host 127.0.0.1 --port 4400 --strictPort` · Chromium headless SwiftShader · WebGL2 `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)`
- Harness `tools/round1_playtest.cjs` · artifacts `/root/orca/workspaces/wow-northshire-agentic/harness-hardening/playtests/harness_b2` · exit intent `FAIL(P0 x5)` · teleports used: 5
- Video `7.58 MB @ 6.3fps, 1600 frames, crf 34, 253.969s playback` · contact sheet `1.61 MB`
- Screenshots 22 · console errors 0 · page errors 0 · failed requests 0

## 1. Acceptance catalog (one line per test id — TEST_PLAN_ROUND1.md)

| test | sev | result | title | evidence |
|---|---|---|---|---|
| T-A1 | P0 | ✅ PASS | WebGL2 renderer probe | telemetry.json#webglRenderer |
| T-A2 | P0 | ✅ PASS | Zero console/page/network errors (running counter) | telemetry.json#errors |
| T-A5 | P0 | ✅ PASS | Game boots to play phase | telemetry.json#bootMs |
| T-A4 | P0 | ✅ PASS | Pixel content proof on spawn frame | 01_spawn.jpg |
| T-B1 | P0 | ✅ PASS | Spawn hero shot: abbey, roofs, cobble, sky | 01_spawn.jpg |
| T-C1 | P0 | ✅ PASS | Spawn camera correct (pos, distance, yaw) | 01_spawn.jpg |
| T-F1 | P1 | ✅ PASS | HUD elements exist with sane geometry | 07_minimap_hud.jpg |
| T-F2 | P2 | ✅ PASS | HUD elements do not overlap | 07_minimap_hud.jpg |
| T-F5 | P2 | ✅ PASS | Zone label exactly "Elwynn forest" | 07_minimap_hud.jpg |
| T-G1 | P1 | ✅ PASS | AFK soak: no new errors, game alive, no death | harness.log, telemetry.json#fps |
| T-C2 | P1 | ✅ PASS | Walk & turn feel (W/A displacement, moving events) | telemetry.json#posTrail |
| T-C3 | P1 | ✅ PASS | Camera orbit (RMB) + wheel zoom clamp | harness.log |
| T-B3 | P1 | ✅ PASS | Minimap content (terrain, arrow, ring, N) | 07_minimap_hud.jpg |
| T-F4 | P1 | ✅ PASS | Minimap content + zoom buttons change the map | 07_minimap_hud.jpg |
| T-B2 | P1 | ✅ PASS | River + bridge visible east of the gate | 08_valley_river_east.jpg |
| T-B4 | P1 | ✅ PASS | Abbey facade reads tall with rose window + roofs | 02_abbey_facade.jpg |
| T-C4 | P0 | ✅ PASS | Reach Willem, marker visible, interact works | 03_dialogue_willem.jpg, telemetry.json#recEvents |
| T-B5 | P1 | ✅ PASS | Dialogue panel legible with ! marker | 03_dialogue_willem.jpg |
| T-C5 | P0 | ✅ PASS | Accept A Threat Within (tracker + chat) | 04_quest_log.jpg, telemetry.json#recEvents |
| T-C6 | P0 | ✅ PASS | Quest log opens and closes with L | 04_quest_log.jpg, telemetry.json#recEvents |
| T-B6 | P1 | ❌ FAIL | Quest log parchment with objectives + buttons | 04_quest_log.jpg |
| T-C7 | P0 | ✅ PASS | Turn in to McBride → kobold branch unlocks | 03b_mcbride_turnin.jpg, telemetry.json#recEvents |
| T-C8 | P0 | ❌ FAIL | Kill loop: target → swing → mob.died → loot | 05_combat_kobold.jpg |
| T-D1 | P0 | ❌ FAIL | Swing cadence ≈2.0 s, no double-fire, rage ≤ max | telemetry.json#swing |
| T-D2 | P0 | ✅ PASS | Kobold aggro line "You no take candle!" | telemetry.json#recEvents, 05_combat_kobold.jpg |
| T-D3 | P1 | ✅ PASS | Floating combat text appears on hits | 05_combat_kobold.jpg |
| T-D6 | P2 | ✅ PASS | Ability hotkeys 1–6 always react | harness.log |
| T-F6 | P1 | ❌ FAIL | Hostile nameplate colour rgb(255,46,46) ±12 | 05_combat_kobold.jpg |
| T-B7 | P1 | ✅ PASS | Kobold readable with candle cue + nameplate + dmg | 05_combat_kobold.jpg |
| T-C9 | P0 | ❌ FAIL | Progress → completable → Level 2 | 06_levelup.jpg |
| T-D4 | P1 | ❌ FAIL | Level-up FX element stays up ≥1 s | 06_levelup.jpg |
| T-B8 | P1 | ❌ FAIL | Level-up golden FX + toast | 06_levelup.jpg |
| T-F3 | P1 | ✅ PASS | XP text format XP: n/m | telemetry.json#gameSnapshotFinal |
| T-F7 | P1 | ✅ PASS | ! marker before accept, ? marker after 8 kills | 03_dialogue_willem.jpg, 03b_mcbride_turnin.jpg |
| T-E1 | P0 | ❌ FAIL | Quest chain rows 1–2 accept/turn-in + gates | telemetry.json#recEvents |
| T-G3 | P1 | ❌ FAIL | Long path walk to mine + south gate, no softlock | telemetry.json#posTrail |
| T-B10 | P2 | ❌ FAIL | South gate end-card with guards + banners (L5 gate) | 10_endcard_gate.jpg |
| T-B9 | P2 | ⏭ SKIP | Vineyards rows + barn + Defias (L4 gate) | — |
| T-G4 | P2 | ✅ PASS | Reload boots clean again | harness.log |
| T-A3 | P0 | ❌ FAIL | FPS ≥10 sustained (60-frame rolling windows) | telemetry.json#fpsWindows |
| T-A6 | P2 | ❌ FAIL | Draw/material budget (warn, never fail) | telemetry.json#renderer |
| T-D5 | P1 | ❌ FAIL | Flee line + aggro-0 defensive law | telemetry.json#recEvents |
| T-F8 | P2 | ❌ FAIL | Chat channel colours (quest yellow, system red) | telemetry.json#chatLines |
| T-F9 | P2 | ✅ PASS | Tooltip palette (MANUAL-FALLBACK half) | harness.log |
| T-G2 | P2 | ✅ PASS | JS heap drift logged | telemetry.json#memoryDrift |
| T-V1 | P1 | ❌ FAIL | Viewport exposure: no viewpoint near-black or blown-out (σ/mean floor) | report.md §4, (11_mine_entrance.jpg, (05_combat_kobold.jpg |
| T-V2 | P1 | ❌ FAIL | HUD/nameplate text legible at 1280×720 (font px + contrast + target name/level) | telemetry.json#dom, 05_combat_kobold.jpg, 07_minimap_hud.jpg |
| T-V3 | P1 | ❌ FAIL | B2 hero view: NORTHSHIRE sign plane must not dominate the abbey vista (geometry, not std) | 12_b2_sign_pose.jpg, 00_hero_vista_abbey_plaza.jpg |
| T-C10 | P1 | ✅ PASS | Continuous video of C1–C9 (<10 MB) + contact sheet | playtest.mp4, contact_sheet.jpg |

## 2. Rollup

- Total catalog rows executed: **49** — PASS 31 · FAIL 17 · SKIP 1 · BLOCKED 0
- **P0 gate:** 11 PASS / 5 FAIL / 0 SKIP → NOT MET (5 P0 row(s) not PASS)
- P1: 14/3 · P2: 6 pass (P2 never blocks the round)
- Round verdict: **ROUND FAILED (see findings)**
- Harness-side notes:
  - [P2] walk-incomplete-to-mob: Walk 'to-mob' timed out before arriving
  - [P2] harness-teleport-used: Harness teleported the player (flagged, not gameplay physics)
  - [P2] walk-incomplete-camp-crawl: Walk 'camp-crawl' timed out before arriving
  - [P2] walk-incomplete-mcbride-return: Walk 'mcbride-return' timed out before arriving
  - [P1] interact-failed-mcbride-turnin2: Interacting with mcbride did nothing
  - [P1] interact-failed-mcbride-turnin2:open: Interacting with mcbride did nothing
  - [P1] phase-timeout-C9-levelup: Phase 'C9-levelup' exceeded its time budget
  - [P2] walk-incomplete-mine: Walk 'mine' timed out before arriving
  - [P2] walk-incomplete-south-gate: Walk 'south-gate' timed out before arriving
  - [P1] b2-northshire-sign-plane: Giant lettered NORTHSHIRE sign plane still dominates the abbey hero view (B2 geometry)

## 3. Findings (Appendix 1 schema — machine-readable)

```yaml
run:
  round: 1
  date: 2026-12-05
  buildCommit: 4a199b9
  url: http://127.0.0.1:4400/
  webglRenderer: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)
  fps: { idleMean: 8, playMean: 0, p10: 6.9, sampleMs: 60 }
  errors: { console: [], page: [], network: [] }
  counters: { kills: 0, questsTurnedIn: [], levelReached: 0, swingMedianMs: 0 }
  durationSec: 937.7
  timeScale: 1
  exitIntent: FAIL(P0 x5)
  notes: [webgl renderer ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)]
findings:
  - id: R1-001
    test: T-B6
    severity: P1
    result: FAIL
    skipReason: ""
    title: Quest log parchment with objectives + buttons
    repro: |
        1. run tools/round1_playtest.cjs (boot + scripted walkthrough)
        2. reach the state 'Quest log parchment with objectives + buttons'
        3. evaluate the T-B6 oracle
    expected: non-empty quest log with buttons
    actual: no Accept/Complete/Abandon control found
    evidence: [04_quest_log.jpg]
    visualNote: ""
  - id: R1-002
    test: T-C8
    severity: P0
    result: FAIL
    skipReason: ""
    title: "Kill loop: target → swing → mob.died → loot"
    repro: |
        1. run tools/round1_playtest.cjs (boot + scripted walkthrough)
        2. reach the state 'Kill loop: target → swing → mob.died → loot'
        3. evaluate the T-C8 oracle
    expected: target set, ≥24 swings, hits >0, ≥8 kobold_vermin mob.died, ≥1 loot/money event
    actual: "player swings 15 < 24; kobold_vermin deaths 2 < 8; no loot.acquired / money.gained from corpses [MANUAL-FALLBACK: click 2 corpses by hand and log the copper]"
    evidence: [05_combat_kobold.jpg]
    visualNote: ""
  - id: R1-003
    test: T-D1
    severity: P0
    result: FAIL
    skipReason: ""
    title: Swing cadence ≈2.0 s, no double-fire, rage ≤ max
    repro: |
        1. run tools/round1_playtest.cjs (boot + scripted walkthrough)
        2. reach the state 'Swing cadence ≈2.0 s, no double-fire, rage ≤ max'
        3. evaluate the T-D1 oracle
    expected: median ∈[1500,2500] ms, ≥6 samples, no <300 ms pairs, rage never > max
    actual: median swing 2750 ms outside 1500–2500
    evidence: [telemetry.json#swing]
    visualNote: ""
  - id: R1-004
    test: T-F6
    severity: P1
    result: FAIL
    skipReason: ""
    title: Hostile nameplate colour rgb(255,46,46) ±12
    repro: |
        1. run tools/round1_playtest.cjs (boot + scripted walkthrough)
        2. reach the state 'Hostile nameplate colour rgb(255,46,46) ±12'
        3. evaluate the T-F6 oracle
    expected: colour rgb(255,46,46) ±12 and a level prefix in the text
    actual: "\"2Timber Wolf\" in rgb(240, 230, 200)"
    evidence: [05_combat_kobold.jpg]
    visualNote: ""
  - id: R1-005
    test: T-C9
    severity: P0
    result: FAIL
    skipReason: ""
    title: Progress → completable → Level 2
    repro: |
        1. run tools/round1_playtest.cjs (boot + scripted walkthrough)
        2. reach the state 'Progress → completable → Level 2'
        3. evaluate the T-C9 oracle
    expected: "quest.progress 8/8 → quest.completable → turnedIn {xp:170} → levelup ≥2 + #levelup-fx visible"
    actual: "no second quest.turnedIn (Kobold Camp Cleanup, xp 170); levelReached 0 < 2; #levelup-fx never lost .hidden within 500 ms of the levelup event"
    evidence: [06_levelup.jpg]
    visualNote: ""
  - id: R1-006
    test: T-D4
    severity: P1
    result: FAIL
    skipReason: ""
    title: Level-up FX element stays up ≥1 s
    repro: |
        1. run tools/round1_playtest.cjs (boot + scripted walkthrough)
        2. reach the state 'Level-up FX element stays up ≥1 s'
        3. evaluate the T-D4 oracle
    expected: ""
    actual: "feature-missing: no levelup event to hook"
    evidence: [06_levelup.jpg]
    visualNote: ""
  - id: R1-007
    test: T-B8
    severity: P1
    result: FAIL
    skipReason: ""
    title: Level-up golden FX + toast
    repro: |
        1. run tools/round1_playtest.cjs (boot + scripted walkthrough)
        2. reach the state 'Level-up golden FX + toast'
        3. evaluate the T-B8 oracle
    expected: ≥200 gold FX px in the player region + readable toast
    actual: gold FX pixels in player region 0 < 200; no Level-n toast text found in DOM/chat
    evidence: [06_levelup.jpg]
    visualNote: ""
  - id: R1-008
    test: T-E1
    severity: P0
    result: FAIL
    skipReason: ""
    title: Quest chain rows 1–2 accept/turn-in + gates
    repro: |
        1. run tools/round1_playtest.cjs (boot + scripted walkthrough)
        2. reach the state 'Quest chain rows 1–2 accept/turn-in + gates'
        3. evaluate the T-E1 oracle
    expected: rows 1–2 of §E complete accept→(progress→completable)→turn-in; level gates respected
    actual: "#1 A Threat Within: accept→1 progress→completable→turnIn xp40 | #2 Kobold Camp Cleanup: accept→2 progress→no-completable→NO-turnIn Level gate check: OK (no L4/L5 offers at low level)"
    evidence: [telemetry.json#recEvents]
    visualNote: ""
  - id: R1-009
    test: T-G3
    severity: P1
    result: FAIL
    skipReason: ""
    title: Long path walk to mine + south gate, no softlock
    repro: |
        1. run tools/round1_playtest.cjs (boot + scripted walkthrough)
        2. reach the state 'Long path walk to mine + south gate, no softlock'
        3. evaluate the T-G3 oracle
    expected: mine entrance then south gate reached, no errors, guards present
    actual: mine entrance not reached (closest 60.4 m); south gate not reached (closest 81.8 m)
    evidence: [telemetry.json#posTrail]
    visualNote: ""
  - id: R1-010
    test: T-B10
    severity: P2
    result: FAIL
    skipReason: ""
    title: South gate end-card with guards + banners (L5 gate)
    repro: |
        1. run tools/round1_playtest.cjs (boot + scripted walkthrough)
        2. reach the state 'South gate end-card with guards + banners (L5 gate)'
        3. evaluate the T-B10 oracle
    expected: "game.phase endcard or 'Goldshire awaits' overlay"
    actual: "phase=play text=\"\""
    evidence: [10_endcard_gate.jpg]
    visualNote: ""
  - id: R1-011
    test: T-B9
    severity: P2
    result: SKIP
    skipReason: "feature-missing/gated: L4 not reached this run (level 0) — plan allows SKIP for §B9"
    title: Vineyards rows + barn + Defias (L4 gate)
    repro: |
        1. run tools/round1_playtest.cjs (boot + scripted walkthrough)
        2. reach the state 'Vineyards rows + barn + Defias (L4 gate)'
        3. evaluate the T-B9 oracle
    expected: ""
    actual: "feature-missing/gated: L4 not reached this run (level 0) — plan allows SKIP for §B9"
    evidence: []
    visualNote: ""
  - id: R1-012
    test: T-A3
    severity: P0
    result: FAIL
    skipReason: ""
    title: FPS ≥10 sustained (60-frame rolling windows)
    repro: |
        1. run tools/round1_playtest.cjs (boot + scripted walkthrough)
        2. reach the state 'FPS ≥10 sustained (60-frame rolling windows)'
        3. evaluate the T-A3 oracle
    expected: ""
    actual: "feature-missing: no rAF frame stream to sample — not enough rAF frames for a 60-frame window"
    evidence: [telemetry.json#fpsWindows]
    visualNote: ""
  - id: R1-013
    test: T-A6
    severity: P2
    result: FAIL
    skipReason: ""
    title: Draw/material budget (warn, never fail)
    repro: |
        1. run tools/round1_playtest.cjs (boot + scripted walkthrough)
        2. reach the state 'Draw/material budget (warn, never fail)'
        3. evaluate the T-A6 oracle
    expected: calls ≤140, textures ≤40, materials ≤24 (design §1)
    actual: "473 draw calls, 166408 tris, 445 geometries, 49 textures, 188 materials — over: draw calls 473>140, textures 49>40, materials 188>24 (warn, never blocks)"
    evidence: [telemetry.json#renderer]
    visualNote: ""
  - id: R1-014
    test: T-D5
    severity: P1
    result: FAIL
    skipReason: ""
    title: Flee line + aggro-0 defensive law
    repro: |
        1. run tools/round1_playtest.cjs (boot + scripted walkthrough)
        2. reach the state 'Flee line + aggro-0 defensive law'
        3. evaluate the T-D5 oracle
    expected: "mob.flee {line: /Yiieeeee|me run/} and no kobold aggro before the first player swing"
    actual: no mob.flee with the Classic flee line
    evidence: [telemetry.json#recEvents]
    visualNote: ""
  - id: R1-015
    test: T-F8
    severity: P2
    result: FAIL
    skipReason: ""
    title: Chat channel colours (quest yellow, system red)
    repro: |
        1. run tools/round1_playtest.cjs (boot + scripted walkthrough)
        2. reach the state 'Chat channel colours (quest yellow, system red)'
        3. evaluate the T-F8 oracle
    expected: quest channel yellow rgb(255,240,0)±15 and red-ish system lines
    actual: quest line colour rgb(255, 91, 74) not rgb(255,240,0)±15
    evidence: [telemetry.json#chatLines]
    visualNote: ""
  - id: R1-016
    test: T-V1
    severity: P1
    result: FAIL
    skipReason: ""
    title: "Viewport exposure: no viewpoint near-black or blown-out (σ/mean floor)"
    repro: |
        1. run tools/round1_playtest.cjs (boot + scripted walkthrough)
        2. reach the state 'Viewport exposure: no viewpoint near-black or blown-out (σ/mean floor)'
        3. evaluate the T-V1 oracle
    expected: "every viewpoint: mean ≥ 15% and gray σ ≥ 12 (0..255); no single over-bright surface"
    actual: "NEAR-BLACK Echo Ridge mine entrance (11_mine_entrance.jpg): σ=13.2 mean=7%; NEAR-BLACK kobold combat (05_combat_kobold.jpg): σ=13.7 mean=8%"
    evidence: [report.md §4, (11_mine_entrance.jpg, (05_combat_kobold.jpg]
    visualNote: machine oracle flagged a near-black/blown viewpoint; confirm on the named shot
  - id: R1-017
    test: T-V2
    severity: P1
    result: FAIL
    skipReason: ""
    title: HUD/nameplate text legible at 1280×720 (font px + contrast + target name/level)
    repro: |
        1. run tools/round1_playtest.cjs (boot + scripted walkthrough)
        2. reach the state 'HUD/nameplate text legible at 1280×720 (font px + contrast + target name/level)'
        3. evaluate the T-V2 oracle
    expected: HUD/nameplate text ≥ 11px, text/bg luminance delta ≥ 45, target frame shows name+level
    actual: "text below 11px: player-frame 9.5px \"1Northshire Volunteer100 / 100Warrior\", target-frame 10px \"2Kobold Vermin65 / 65\", action-bars 9.5px \"12021033048526\", xp-bar 10.5px \"XP: 40/400\", nameplate 10px (e.g. \"2Kobold Vermin\"); contrast below 45: target-frame contrast 0.5 \"2Kobold Vermin65 / 65\", nameplate contrast 0.5 (measured player-frame:9.5px c=153.3, target-frame:10px c=0.5, chat-log:12px c=182.7, action-bars:9.5px c=234, xp-bar:10.5px c=234, zone-label:12.5px c=182.7, quest-tracker:12px c=209, nameplate:10px)"
    evidence: [telemetry.json#dom, 05_combat_kobold.jpg, 07_minimap_hud.jpg]
    visualNote: "Director B9: confirm nameplates/HUD readability against the 1280×720 shots"
  - id: R1-018
    test: T-V3
    severity: P1
    result: FAIL
    skipReason: ""
    title: "B2 hero view: NORTHSHIRE sign plane must not dominate the abbey vista (geometry, not std)"
    repro: |
        1. run tools/round1_playtest.cjs (boot + scripted walkthrough)
        2. reach the state 'B2 hero view: NORTHSHIRE sign plane must not dominate the abbey vista (geometry, not std)'
        3. evaluate the T-V3 oracle
    expected: no lettered sign slab covering ≥ 8% of the hero frame or ≥ 25% of the lower third at either hero pose
    actual: "hero: 3.6×1.5m dist=1.19m screen=63% lowerThird=100% depth=1.015 inFrontOfTower=true; re-teleport: 3.6×1.5m dist=1.19m screen=63% lowerThird=100% depth=1.015 inFrontOfTower=true — std not used (lettering defeats it)"
    evidence: [12_b2_sign_pose.jpg, 00_hero_vista_abbey_plaza.jpg]
    visualNote: "Director B2: the loom should be obvious in the still; the tower must carry the view, not the sign"
  - id: R1-019
    test: HARNESS
    severity: P2
    result: SKIP
    skipReason: ""
    title: "Walk 'to-mob' timed out before arriving"
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: stopped 13.3 m from target after 8 s (best 13.5 m)
    evidence: ["{\"label\":\"to-mob\",\"dist\":13.3}"]
    visualNote: ""
  - id: R1-020
    test: HARNESS
    severity: P2
    result: SKIP
    skipReason: ""
    title: Harness teleported the player (flagged, not gameplay physics)
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: via debug.teleport to (5.1,-33.1) — close to melee range of kobold (river-blocked walk)
    evidence: [harness.log]
    visualNote: ""
  - id: R1-021
    test: HARNESS
    severity: P2
    result: SKIP
    skipReason: ""
    title: "Walk 'camp-crawl' timed out before arriving"
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: stopped 36.2 m from target after 6 s (best 36.2 m)
    evidence: ["{\"label\":\"camp-crawl\",\"dist\":36.2}"]
    visualNote: ""
  - id: R1-022
    test: HARNESS
    severity: P2
    result: SKIP
    skipReason: ""
    title: "Walk 'mcbride-return' timed out before arriving"
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: stopped 51.5 m from target after 40 s (best 51.5 m)
    evidence: ["{\"label\":\"mcbride-return\",\"dist\":51.5}"]
    visualNote: ""
  - id: R1-023
    test: HARNESS
    severity: P1
    result: FAIL
    skipReason: ""
    title: "Phase 'C9-levelup' exceeded its time budget"
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: 150s budget exceeded — the run moved on so the remaining evidence could still be captured.
    evidence: [harness.log]
    visualNote: ""
  - id: R1-024
    test: HARNESS
    severity: P2
    result: SKIP
    skipReason: ""
    title: "Walk 'mine' timed out before arriving"
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: stopped 60.4 m from target after 90 s (best 60.4 m)
    evidence: ["{\"label\":\"mine\",\"dist\":60.4}"]
    visualNote: ""
  - id: R1-025
    test: HARNESS
    severity: P2
    result: SKIP
    skipReason: ""
    title: "Walk 'south-gate' timed out before arriving"
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: stopped 154.6 m from target after 120 s (best 154.6 m)
    evidence: ["{\"label\":\"south-gate\",\"dist\":154.6}"]
    visualNote: ""
  - id: R1-026
    test: HARNESS
    severity: P1
    result: FAIL
    skipReason: ""
    title: Giant lettered NORTHSHIRE sign plane still dominates the abbey hero view (B2 geometry)
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: "hero: 3.6×1.5m dist=1.19m screen=63% lowerThird=100% depth=1.015 inFrontOfTower=true; re-teleport: 3.6×1.5m dist=1.19m screen=63% lowerThird=100% depth=1.015 inFrontOfTower=true"
    evidence: [harness.log]
    visualNote: ""
  - id: R1-027
    test: HARNESS
    severity: P2
    result: SKIP
    skipReason: ""
    title: Harness used --teleport (not gameplay travel)
    repro: run without --teleport
    expected: ""
    actual: "[{\"x\":5.1,\"z\":-33.1,\"how\":\"debug.teleport\",\"reason\":\"close to melee range of kobold (river-blocked walk)\"},{\"x\":39.6,\"z\":-41.8,\"how\":\"debug.teleport\",\"reason\":\"close to melee range of kobold (river-blocked walk)\"},{\"x\":8,\"z\":-95,\"how\":\"debug.teleport\",\"reason\":\"reach Echo Ridge mine portal for the exposure shot (walker cannot cross the river)\"},{\"x\":0,\"z\":22,\"how\":\"debug.teleport\",\"reason\":\"hero-vista photo op at the Abbey plaza (Director B2 viewpoint)\"},{\"x\":0,\"z\":22,\"how\":\"debug.teleport\",\"reason\":\"B2 geometry pose — verified reviewer viewpoint (teleport(0,22), tower inFront)\"}]"
    evidence: [telemetry.json#teleportUsed]
    visualNote: ""
```

## 4. Evidence shots (pixel numbers are real ImageMagick measurements of these files)

| shot | size | gray σ (full) | σ (upper band) | σ (sky 1280×140) | colour oracles | phase |
|---|---|---|---|---|---|---|
| safety_1_t8s.jpg | 62.0 KB | 75.4 | 74.3 | 5.4 | terracotta=8099px | safety-net |
| 01_spawn.jpg | 184.4 KB | 36.1 | 23.8 | 50.7 | terracotta=30436px cobble=1381px stone=333px | spawn |
| safety_2_t22s.jpg | 154.1 KB | 39.3 | 27.2 | 53.5 | terracotta=31146px | safety-net |
| safety_3_t40s.jpg | 154.2 KB | 39.3 | 27.1 | 53.5 | terracotta=31195px | safety-net |
| safety_4_t62s.jpg | 154.0 KB | 39.3 | 27.2 | 53.5 | terracotta=31282px | safety-net |
| safety_5_t88s.jpg | 154.0 KB | 39.3 | 27.2 | 53.5 | terracotta=31278px | safety-net |
| 07_minimap_hud.jpg | 183.4 KB | 29.2 | 17.5 | 31.0 | green=19950px | hud |
| safety_6_t118s.jpg | 151.0 KB | 43.8 | 43.6 | 51.1 | terracotta=188251px | safety-net |
| 08_valley_river_east.jpg | 185.8 KB | 35.9 | 26.1 | 39.7 | water=31508px | river |
| 02_abbey_facade.jpg | 115.8 KB | 37.9 | 38.4 | 42.4 | terracotta=98470px stone=1024px | abbey |
| safety_7_t150s.jpg | 112.7 KB | 38.5 | 39.3 | 42.9 | terracotta=98937px | safety-net |
| 03_dialogue_willem.jpg | 119.1 KB | 46.8 | 38.0 | 41.0 | terracotta=157972px | willem-dialogue |
| 04_quest_log.jpg | 174.2 KB | 61.2 | 82.2 | 51.5 | terracotta=113492px | quest-log |
| safety_8_t190s.jpg | 144.3 KB | 26.3 | 15.7 | 24.7 | terracotta=117486px | safety-net |
| 03b_mcbride_turnin.jpg | 145.4 KB | 27.8 | 18.5 | 24.7 | terracotta=146276px | mcbride-turnin |
| 05_combat_kobold.jpg | 57.0 KB | 13.7 | 21.5 | 11.8 | candle=2280px | combat |
| 06_levelup.jpg | 51.9 KB | 14.3 | 21.4 | 13.8 | gold=0px | levelup |
| 11_mine_entrance.jpg | 49.0 KB | 13.2 | 21.2 | 6.5 | stone=1843px | mine-entrance |
| 10_endcard_gate.jpg | 53.3 KB | 15.1 | 21.4 | 16.2 | terracotta=753px | south-gate |
| 00_hero_vista_abbey_plaza.jpg | 91.2 KB | 35.6 | 33.6 | 30.4 | terracotta=206851px stone=701px | hero-vista |
| 12_b2_sign_pose.jpg | 93.5 KB | 35.6 | 33.2 | 30.4 | terracotta=204470px | b2-sign-pose |
| 09_end_state.jpg | 93.5 KB | 35.6 | 33.2 | 30.4 | terracotta=204640px | final-state |

## 5. Phase log

| phase | status | t+start | dur | note |
|---|---|---|---|---|
| A-boot | ok | 10.9s | 26.5s |  |
| G1-soak | ok | 37.3s | 60s |  |
| C2-camera | ok | 97.3s | 10.1s |  |
| B-hud-world | ok | 107.4s | 56.9s |  |
| C4-willem | ok | 164.4s | 11.1s |  |
| C5-accept | ok | 175.4s | 9.2s |  |
| C7-mcbride | ok | 184.6s | 39s |  |
| C8-combat | ok | 223.6s | 129.8s |  |
| C9-levelup | timeout | 353.5s | 150s | phase exceeded 150s and was abandoned (its work may still finish in the background) |
| G3-longpath | ok | 503.5s | 231.8s |  |
| B9-vineyards | ok | 735.3s | 0s |  |
| G4-reload | ok | 735.3s | 3.1s |  |
| Z-wrapup | ok | 738.4s | 15.5s |  |

## 6. Gameplay telemetry (game EventBus + state probes)

```json
{
  "counts": {
    "player.moved": 80,
    "health.changed": 120,
    "rage.changed": 120,
    "game.phase": 1,
    "sfx": 1,
    "chat": 2
  },
  "kills": 0,
  "hitsDealt": 0,
  "hitsTaken": 0,
  "questsAccepted": [],
  "questsTurnedIn": [],
  "levelReached": 0,
  "questEvents": [],
  "combatExcerpt": []
}
```

### Counters read from the bus (`__rec`)

```
player.moved: 80
health.changed: 120
rage.changed: 120
game.phase: 1
sfx: 1
chat: 2
```

### Chat / combat log tail

```
All
General
Combat
Loot
Northshire Valley — Elwynn Forest. Type /help for commands, or just walk west into adventure.
L: quest log · M: map · B: bags · Tab: target · 1-6: abilities · E: interact · Esc: menu
A Threat Within — speak with Deputy Willem at the gate.
Auto-quality: reduced (render 85%, far 260, dressing reduced)
Say:
```

---

# Human review — visual critique (fill in, then write docs/REVIEW_ROUND_1.md)

Read `contact_sheet.jpg` and every shot below WITH YOUR EYES. Describe what is ACTUALLY
visible before judging. Compare against `docs/references/` and lore §7 (palette) / §8 (HUD).

## safety_1_t8s.jpg  `62.0 KB` @ phase `safety-net`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## 01_spawn.jpg  `184.4 KB` @ phase `spawn`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## safety_2_t22s.jpg  `154.1 KB` @ phase `safety-net`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## safety_3_t40s.jpg  `154.2 KB` @ phase `safety-net`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## safety_4_t62s.jpg  `154.0 KB` @ phase `safety-net`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## safety_5_t88s.jpg  `154.0 KB` @ phase `safety-net`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## 07_minimap_hud.jpg  `183.4 KB` @ phase `hud`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## safety_6_t118s.jpg  `151.0 KB` @ phase `safety-net`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## 08_valley_river_east.jpg  `185.8 KB` @ phase `river`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## 02_abbey_facade.jpg  `115.8 KB` @ phase `abbey`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## safety_7_t150s.jpg  `112.7 KB` @ phase `safety-net`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## 03_dialogue_willem.jpg  `119.1 KB` @ phase `willem-dialogue`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## 04_quest_log.jpg  `174.2 KB` @ phase `quest-log`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## safety_8_t190s.jpg  `144.3 KB` @ phase `safety-net`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## 03b_mcbride_turnin.jpg  `145.4 KB` @ phase `mcbride-turnin`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## 05_combat_kobold.jpg  `57.0 KB` @ phase `combat`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## 06_levelup.jpg  `51.9 KB` @ phase `levelup`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## 11_mine_entrance.jpg  `49.0 KB` @ phase `mine-entrance`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## 10_endcard_gate.jpg  `53.3 KB` @ phase `south-gate`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## 00_hero_vista_abbey_plaza.jpg  `91.2 KB` @ phase `hero-vista`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## 12_b2_sign_pose.jpg  `93.5 KB` @ phase `b2-sign-pose`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## 09_end_state.jpg  `93.5 KB` @ phase `final-state`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## Overall verdict

- M0/M1 bar met (≥10 FPS SwiftShader, ≤140 draw calls, quest chain to L2, verbatim lore)? 
- Top 3 things to fix next round: 
