# Round 1 acceptance playtest — http://127.0.0.1:4400/

- Run **2026-12-05T18:33:48.660Z** → 2026-12-05T18:52:41.244Z (1132.6s wall, time-scale 1)
- Build `2c5dd5c` on `harness-hardening` (root `/root/orca/workspaces/wow-northshire-agentic/harness-hardening`, 1 dirty)
- Server `npm run preview -- --host 127.0.0.1 --port 4400 --strictPort` · Chromium headless SwiftShader · WebGL2 `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)`
- Harness `tools/round1_playtest.cjs` · artifacts `/root/orca/workspaces/wow-northshire-agentic/harness-hardening/playtests/harness_dry` · exit intent `FAIL(P0 x5)` · teleports used: 7
- Video `8.30 MB @ 4fps, 1600 frames, crf 34, 400s playback` · contact sheet `1.63 MB`
- Screenshots 21 · console errors 0 · page errors 0 · failed requests 0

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
| T-C2 | P1 | ❌ FAIL | Walk & turn feel (W/A displacement, moving events) | telemetry.json#posTrail |
| T-C3 | P1 | ✅ PASS | Camera orbit (RMB) + wheel zoom clamp | harness.log |
| T-B3 | P1 | ✅ PASS | Minimap content (terrain, arrow, ring, N) | 07_minimap_hud.jpg |
| T-F4 | P1 | ✅ PASS | Minimap content + zoom buttons change the map | 07_minimap_hud.jpg |
| T-B2 | P1 | ✅ PASS | River + bridge visible east of the gate | 08_valley_river_east.jpg |
| T-B4 | P1 | ❌ FAIL | Abbey facade reads tall with rose window + roofs | 02_abbey_facade.jpg |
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
| T-C10 | P1 | ✅ PASS | Continuous video of C1–C9 (<10 MB) + contact sheet | playtest.mp4, contact_sheet.jpg |

## 2. Rollup

- Total catalog rows executed: **48** — PASS 29 · FAIL 18 · SKIP 1 · BLOCKED 0
- **P0 gate:** 11 PASS / 5 FAIL / 0 SKIP → NOT MET (5 P0 row(s) not PASS)
- P1: 12/3 · P2: 6 pass (P2 never blocks the round)
- Round verdict: **ROUND FAILED (see findings)**
- Harness-side notes:
  - [P2] walk-incomplete-plaza: Walk 'plaza' timed out before arriving
  - [P2] walk-incomplete-kobold-camp: Walk 'kobold-camp' timed out before arriving
  - [P2] walk-incomplete-to-mob: Walk 'to-mob' timed out before arriving
  - [P2] harness-teleport-used: Harness teleported the player (flagged, not gameplay physics)
  - [P2] walk-incomplete-camp-crawl: Walk 'camp-crawl' timed out before arriving
  - [P1] phase-timeout-C8-combat: Phase 'C8-combat' exceeded its time budget
  - [P2] walk-incomplete-mcbride-return: Walk 'mcbride-return' timed out before arriving
  - [P1] interact-failed-mcbride-turnin2: Interacting with mcbride did nothing
  - [P1] interact-failed-mcbride-turnin2:open: Interacting with mcbride did nothing
  - [P1] phase-timeout-C9-levelup: Phase 'C9-levelup' exceeded its time budget
  - [P2] walk-incomplete-mine: Walk 'mine' timed out before arriving
  - [P2] walk-incomplete-south-gate: Walk 'south-gate' timed out before arriving

## 3. Findings (Appendix 1 schema — machine-readable)

```yaml
run:
  round: 1
  date: 2026-12-05
  buildCommit: 2c5dd5c
  url: http://127.0.0.1:4400/
  webglRenderer: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)
  fps: { idleMean: 0, playMean: 0, p10: 0, sampleMs: 60 }
  errors: { console: [], page: [], network: [] }
  counters: { kills: 0, questsTurnedIn: [], levelReached: 0, swingMedianMs: 0 }
  durationSec: 1132.6
  timeScale: 1
  exitIntent: FAIL(P0 x5)
  notes: [webgl renderer ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)]
findings:
  - id: R1-001
    test: T-C2
    severity: P1
    result: FAIL
    skipReason: ""
    title: Walk & turn feel (W/A displacement, moving events)
    repro: |
        1. run tools/round1_playtest.cjs (boot + scripted walkthrough)
        2. reach the state 'Walk & turn feel (W/A displacement, moving events)'
        3. evaluate the T-C2 oracle
    expected: z decreases ≥20 m, ≥5 moving events, A changes x
    actual: north displacement 17.8 m < 20 m
    evidence: [telemetry.json#posTrail]
    visualNote: ""
  - id: R1-002
    test: T-B4
    severity: P1
    result: FAIL
    skipReason: ""
    title: Abbey facade reads tall with rose window + roofs
    repro: |
        1. run tools/round1_playtest.cjs (boot + scripted walkthrough)
        2. reach the state 'Abbey facade reads tall with rose window + roofs'
        3. evaluate the T-B4 oracle
    expected: roof px ≥4000 and stone px ≥800
    actual: stone-ish px 281 < 800 (abbey reads as a flat box?)
    evidence: [02_abbey_facade.jpg]
    visualNote: ""
  - id: R1-003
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
  - id: R1-004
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
    actual: "player swings 23 < 24; kobold_vermin deaths 2 < 8; no loot.acquired / money.gained from corpses [MANUAL-FALLBACK: click 2 corpses by hand and log the copper]"
    evidence: [05_combat_kobold.jpg]
    visualNote: ""
  - id: R1-005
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
    actual: median swing 3624 ms outside 1500–2500
    evidence: [telemetry.json#swing]
    visualNote: ""
  - id: R1-006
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
    actual: "\"3Kobold Worker\" in rgb(240, 230, 200)"
    evidence: [05_combat_kobold.jpg]
    visualNote: ""
  - id: R1-007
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
  - id: R1-008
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
  - id: R1-009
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
  - id: R1-010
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
  - id: R1-011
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
    actual: mine entrance not reached (closest 29.7 m); south gate not reached (closest 71.4 m)
    evidence: [telemetry.json#posTrail]
    visualNote: ""
  - id: R1-012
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
  - id: R1-013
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
  - id: R1-014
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
  - id: R1-015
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
    actual: "396 draw calls, 146630 tris, 385 geometries, 49 textures, 153 materials — over: draw calls 396>140, textures 49>40, materials 153>24 (warn, never blocks)"
    evidence: [telemetry.json#renderer]
    visualNote: ""
  - id: R1-016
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
  - id: R1-017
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
    actual: quest line colour rgb(255, 77, 74) not rgb(255,240,0)±15
    evidence: [telemetry.json#chatLines]
    visualNote: ""
  - id: R1-018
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
    actual: "NEAR-BLACK Echo Ridge mine entrance (11_mine_entrance.jpg): σ=12.2 mean=6%; NEAR-BLACK kobold combat (05_combat_kobold.jpg): σ=16.1 mean=9%"
    evidence: [report.md §4, (11_mine_entrance.jpg, (05_combat_kobold.jpg]
    visualNote: machine oracle flagged a near-black/blown viewpoint; confirm on the named shot
  - id: R1-019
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
    actual: "text below 11px: player-frame 9.5px \"1Northshire Volunteer100 / 100Warrior\", target-frame 10px \"2Kobold Vermin65 / 65\", chat-log 10.5px \"AllGeneralCombatLootNorthshire Valley — Elwynn Forest. Type \", action-bars 9.5px \"12203104305862\", xp-bar 10.5px \"XP: 40/400\", nameplate 10px (e.g. \"2Kobold Vermin\"); contrast below 45: target-frame contrast 0.5 \"2Kobold Vermin65 / 65\", nameplate contrast 0.5 (measured player-frame:9.5px c=153.3, target-frame:10px c=0.5, chat-log:10.5px c=182.7, action-bars:9.5px c=234, xp-bar:10.5px c=234, zone-label:12.5px c=182.7, quest-tracker:12px c=209, nameplate:10px)"
    evidence: [telemetry.json#dom, 05_combat_kobold.jpg, 07_minimap_hud.jpg]
    visualNote: "Director B9: confirm nameplates/HUD readability against the 1280×720 shots"
  - id: R1-020
    test: HARNESS
    severity: P2
    result: SKIP
    skipReason: ""
    title: "Walk 'plaza' timed out before arriving"
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: stopped 10.7 m from target after 24 s (best 10.1 m)
    evidence: ["{\"label\":\"plaza\",\"dist\":10.7}"]
    visualNote: ""
  - id: R1-021
    test: HARNESS
    severity: P2
    result: SKIP
    skipReason: ""
    title: "Walk 'kobold-camp' timed out before arriving"
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: stopped 25.3 m from target after 45 s (best 25.7 m)
    evidence: ["{\"label\":\"kobold-camp\",\"dist\":25.3}"]
    visualNote: ""
  - id: R1-022
    test: HARNESS
    severity: P2
    result: SKIP
    skipReason: ""
    title: "Walk 'to-mob' timed out before arriving"
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: stopped 29.7 m from target after 12 s (best 29.7 m)
    evidence: ["{\"label\":\"to-mob\",\"dist\":29.7}"]
    visualNote: ""
  - id: R1-023
    test: HARNESS
    severity: P2
    result: SKIP
    skipReason: ""
    title: Harness teleported the player (flagged, not gameplay physics)
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: via debug.teleport to (9.799999999999999,-37.9) — close to melee range of kobold (river-blocked walk)
    evidence: [harness.log]
    visualNote: ""
  - id: R1-024
    test: HARNESS
    severity: P2
    result: SKIP
    skipReason: ""
    title: "Walk 'camp-crawl' timed out before arriving"
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: stopped 41.4 m from target after 8 s (best 41.4 m)
    evidence: ["{\"label\":\"camp-crawl\",\"dist\":41.4}"]
    visualNote: ""
  - id: R1-025
    test: HARNESS
    severity: P1
    result: FAIL
    skipReason: ""
    title: "Phase 'C8-combat' exceeded its time budget"
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: 170s budget exceeded — the run moved on so the remaining evidence could still be captured.
    evidence: [harness.log]
    visualNote: ""
  - id: R1-026
    test: HARNESS
    severity: P2
    result: SKIP
    skipReason: ""
    title: "Walk 'mcbride-return' timed out before arriving"
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: stopped 61.2 m from target after 40 s (best 61.2 m)
    evidence: ["{\"label\":\"mcbride-return\",\"dist\":61.2}"]
    visualNote: ""
  - id: R1-027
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
  - id: R1-028
    test: HARNESS
    severity: P2
    result: SKIP
    skipReason: ""
    title: "Walk 'mine' timed out before arriving"
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: stopped 29.7 m from target after 90 s (best 29.7 m)
    evidence: ["{\"label\":\"mine\",\"dist\":29.7}"]
    visualNote: ""
  - id: R1-029
    test: HARNESS
    severity: P2
    result: SKIP
    skipReason: ""
    title: "Walk 'south-gate' timed out before arriving"
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: stopped 176.1 m from target after 120 s (best 176.1 m)
    evidence: ["{\"label\":\"south-gate\",\"dist\":176.1}"]
    visualNote: ""
  - id: R1-030
    test: HARNESS
    severity: P2
    result: SKIP
    skipReason: ""
    title: Harness used --teleport (not gameplay travel)
    repro: run without --teleport
    expected: ""
    actual: "[{\"x\":9.799999999999999,\"z\":-37.9,\"how\":\"debug.teleport\",\"reason\":\"close to melee range of kobold (river-blocked walk)\"},{\"x\":10.9,\"z\":-49.6,\"how\":\"debug.teleport\",\"reason\":\"re-close melee on kobold\"},{\"x\":2.2,\"z\":-48.8,\"how\":\"debug.teleport\",\"reason\":\"re-close melee on kobold\"},{\"x\":15.200000000000001,\"z\":-48.6,\"how\":\"debug.teleport\",\"reason\":\"re-close melee on kobold\"},{\"x\":-9.3,\"z\":-69.8,\"how\":\"debug.teleport\",\"reason\":\"close to melee range of kobold (river-blocked walk)\"},{\"x\":8,\"z\":-95,\"how\":\"debug.teleport\",\"reason\":\"reach Echo Ridge mine portal for the exposure shot (walker cannot cross the river)\"},{\"x\":0,\"z\":22,\"how\":\"debug.teleport\",\"reason\":\"hero-vista photo op at the Abbey plaza (Director B2 viewpoint)\"}]"
    evidence: [telemetry.json#teleportUsed]
    visualNote: ""
```

## 4. Evidence shots (pixel numbers are real ImageMagick measurements of these files)

| shot | size | gray σ (full) | σ (upper band) | σ (sky 1280×140) | colour oracles | phase |
|---|---|---|---|---|---|---|
| safety_1_t8s.jpg | 176.5 KB | 37.1 | 25.1 | 51.5 | terracotta=10736px | safety-net |
| 01_spawn.jpg | 176.8 KB | 37.1 | 25.1 | 51.5 | terracotta=10810px cobble=1082px stone=737px | spawn |
| safety_2_t22s.jpg | 153.0 KB | 36.1 | 24.4 | 49.0 | terracotta=9031px | safety-net |
| safety_3_t40s.jpg | 152.8 KB | 36.1 | 24.4 | 49.0 | terracotta=9071px | safety-net |
| safety_4_t62s.jpg | 152.9 KB | 36.1 | 24.4 | 48.9 | terracotta=9048px | safety-net |
| safety_5_t88s.jpg | 152.7 KB | 36.1 | 24.4 | 49.0 | terracotta=9111px | safety-net |
| 07_minimap_hud.jpg | 148.9 KB | 36.9 | 27.2 | 49.2 | green=20852px | hud |
| safety_6_t118s.jpg | 152.2 KB | 33.1 | 24.2 | 46.5 | terracotta=22471px | safety-net |
| 08_valley_river_east.jpg | 165.8 KB | 35.2 | 26.1 | 42.8 | water=41006px | river |
| safety_7_t150s.jpg | 171.8 KB | 27.7 | 21.8 | 36.4 | terracotta=162599px | safety-net |
| 02_abbey_facade.jpg | 164.3 KB | 23.9 | 15.8 | 26.3 | terracotta=60659px stone=281px | abbey |
| safety_8_t190s.jpg | 167.5 KB | 24.0 | 15.0 | 26.8 | terracotta=43879px | safety-net |
| 03_dialogue_willem.jpg | 171.6 KB | 48.1 | 39.7 | 71.5 | terracotta=91342px | willem-dialogue |
| 04_quest_log.jpg | 164.6 KB | 65.7 | 83.0 | 67.7 | terracotta=66952px | quest-log |
| 03b_mcbride_turnin.jpg | 154.7 KB | 29.8 | 23.4 | 29.1 | terracotta=141682px | mcbride-turnin |
| 05_combat_kobold.jpg | 50.5 KB | 16.1 | 22.2 | 17.0 | candle=2284px | combat |
| 06_levelup.jpg | 51.1 KB | 16.1 | 22.2 | 16.8 | gold=0px | levelup |
| 11_mine_entrance.jpg | 46.0 KB | 12.2 | 21.7 | 4.2 | stone=1837px | mine-entrance |
| 10_endcard_gate.jpg | 52.4 KB | 15.2 | 21.5 | 13.2 | terracotta=752px | south-gate |
| 00_hero_vista_abbey_plaza.jpg | 103.9 KB | 58.8 | 53.3 | 33.4 | terracotta=73396px stone=9381px | hero-vista |
| 09_end_state.jpg | 88.4 KB | 53.1 | 51.8 | 33.2 | terracotta=94422px | final-state |

## 5. Phase log

| phase | status | t+start | dur | note |
|---|---|---|---|---|
| A-boot | ok | 9.1s | 29s |  |
| G1-soak | ok | 38.1s | 60s |  |
| C2-camera | ok | 98.1s | 12.3s |  |
| B-hud-world | ok | 110.4s | 82.7s |  |
| C4-willem | ok | 193.1s | 20s |  |
| C5-accept | ok | 213.1s | 11.8s |  |
| C7-mcbride | ok | 224.9s | 45.6s |  |
| C8-combat | timeout | 270.5s | 174.5s | phase exceeded 170s and was abandoned (its work may still finish in the background) |
| C9-levelup | timeout | 445s | 150s | phase exceeded 150s and was abandoned (its work may still finish in the background) |
| G3-longpath | ok | 595s | 234.5s |  |
| B9-vineyards | ok | 829.5s | 0s |  |
| G4-reload | ok | 829.5s | 8.1s |  |
| Z-wrapup | ok | 837.7s | 24.6s |  |

## 6. Gameplay telemetry (game EventBus + state probes)

```json
{
  "counts": {
    "player.moved": 61,
    "health.changed": 62,
    "rage.changed": 62,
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
player.moved: 61
health.changed: 62
rage.changed: 62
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
Auto-quality: minimal (render scale 65%, far plane 260)
Say:
```

---

# Human review — visual critique (fill in, then write docs/REVIEW_ROUND_1.md)

Read `contact_sheet.jpg` and every shot below WITH YOUR EYES. Describe what is ACTUALLY
visible before judging. Compare against `docs/references/` and lore §7 (palette) / §8 (HUD).

## safety_1_t8s.jpg  `176.5 KB` @ phase `safety-net`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## 01_spawn.jpg  `176.8 KB` @ phase `spawn`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## safety_2_t22s.jpg  `153.0 KB` @ phase `safety-net`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## safety_3_t40s.jpg  `152.8 KB` @ phase `safety-net`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## safety_4_t62s.jpg  `152.9 KB` @ phase `safety-net`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## safety_5_t88s.jpg  `152.7 KB` @ phase `safety-net`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## 07_minimap_hud.jpg  `148.9 KB` @ phase `hud`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## safety_6_t118s.jpg  `152.2 KB` @ phase `safety-net`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## 08_valley_river_east.jpg  `165.8 KB` @ phase `river`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## safety_7_t150s.jpg  `171.8 KB` @ phase `safety-net`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## 02_abbey_facade.jpg  `164.3 KB` @ phase `abbey`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## safety_8_t190s.jpg  `167.5 KB` @ phase `safety-net`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## 03_dialogue_willem.jpg  `171.6 KB` @ phase `willem-dialogue`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## 04_quest_log.jpg  `164.6 KB` @ phase `quest-log`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## 03b_mcbride_turnin.jpg  `154.7 KB` @ phase `mcbride-turnin`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## 05_combat_kobold.jpg  `50.5 KB` @ phase `combat`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## 06_levelup.jpg  `51.1 KB` @ phase `levelup`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## 11_mine_entrance.jpg  `46.0 KB` @ phase `mine-entrance`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## 10_endcard_gate.jpg  `52.4 KB` @ phase `south-gate`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## 00_hero_vista_abbey_plaza.jpg  `103.9 KB` @ phase `hero-vista`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## 09_end_state.jpg  `88.4 KB` @ phase `final-state`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## Overall verdict

- M0/M1 bar met (≥10 FPS SwiftShader, ≤140 draw calls, quest chain to L2, verbatim lore)? 
- Top 3 things to fix next round: 
