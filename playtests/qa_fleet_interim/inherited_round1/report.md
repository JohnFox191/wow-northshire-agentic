# Round 1 acceptance playtest — http://127.0.0.1:4173/

- Run **2026-12-05T18:10:12.533Z** → 2026-12-05T18:27:20.245Z (1027.7s wall, time-scale 1)
- Build `unknown` on `unknown` (root `/tmp/opencode`)
- Server `null` · Chromium headless SwiftShader · WebGL2 `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)`
- Harness `tools/round1_playtest.cjs` · artifacts `/workspace/wow-northshire-agentic/playtests/round1` · exit intent `FOLLOW-UP(P1 x0, skip 1)` · teleports used: 2
- Video `9.72 MB @ 4fps, 1610 frames, crf 28, 402.5s playback` · contact sheet `1.42 MB`
- Screenshots 19 · console errors 0 · page errors 0 · failed requests 1

## 1. Acceptance catalog (one line per test id — TEST_PLAN_ROUND1.md)

| test | sev | result | title | evidence |
|---|---|---|---|---|
| T-A1 | P0 | ✅ PASS | WebGL2 renderer probe | telemetry.json#webglRenderer |
| T-A2 | P0 | ❌ FAIL | Zero console/page/network errors (running counter) | telemetry.json#errors, http://127.0.0.1:4173/ :: net::ERR_CONNECTION_REFUSED |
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
| T-C7 | P0 | ❌ FAIL | Turn in to McBride → kobold branch unlocks | 03b_mcbride_turnin.jpg |
| T-C8 | P0 | ❌ FAIL | Kill loop: target → swing → mob.died → loot | 05_combat_kobold.jpg |
| T-D1 | P0 | ❌ FAIL | Swing cadence ≈2.0 s, no double-fire, rage ≤ max | telemetry.json#swing |
| T-D2 | P0 | ✅ PASS | Kobold aggro line "You no take candle!" | telemetry.json#recEvents, 05_combat_kobold.jpg |
| T-D3 | P1 | ❌ FAIL | Floating combat text appears on hits | 05_combat_kobold.jpg |
| T-D6 | P2 | ❌ FAIL | Ability hotkeys 1–6 always react | — |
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
| T-A3 | P0 | ❌ FAIL | FPS ≥10 sustained (60-frame rolling windows) | telemetry.json#fpsWindows |
| T-A6 | P2 | ❌ FAIL | Draw/material budget (warn, never fail) | telemetry.json#renderer |
| T-D5 | P1 | ❌ FAIL | Flee line + aggro-0 defensive law | telemetry.json#recEvents |
| T-F8 | P2 | ❌ FAIL | Chat channel colours (quest yellow, system red) | 01_spawn.jpg |
| T-F9 | P2 | ❌ FAIL | Tooltip palette (MANUAL-FALLBACK half) | harness.log |
| T-G2 | P2 | ✅ PASS | JS heap drift logged | telemetry.json#memoryDrift |
| T-C10 | P1 | ✅ PASS | Continuous video of C1–C9 (<10 MB) + contact sheet | playtest.mp4, contact_sheet.jpg |
| T-G4 | P2 | 🚧 BLOCKED | Reload boots clean again | — |

## 2. Rollup

- Total catalog rows executed: **46** — PASS 23 · FAIL 21 · SKIP 1 · BLOCKED 1
- **P0 gate:** 9 PASS / 7 FAIL / 0 SKIP → MET
- P1: 11/3 · P2: 3 pass (P2 never blocks the round)
- Round verdict: **ROUND FAILED (see findings)**
- Harness-side notes:
  - [P2] walk-incomplete-plaza: Walk 'plaza' timed out before arriving
  - [P2] walk-incomplete-mcbride: Walk 'mcbride' timed out before arriving
  - [P1] interact-failed-mcbride: Interacting with mcbride did nothing
  - [P1] interact-failed-mcbride:open: Interacting with mcbride did nothing
  - [P1] phase-timeout-C7-mcbride: Phase 'C7-mcbride' exceeded its time budget
  - [P2] walk-incomplete-kobold-camp: Walk 'kobold-camp' timed out before arriving
  - [P2] walk-incomplete-to-mob: Walk 'to-mob' timed out before arriving
  - [P2] harness-teleport-used: Harness teleported the player (flagged, not gameplay physics)
  - [P2] walk-incomplete-camp-crawl: Walk 'camp-crawl' timed out before arriving
  - [P1] phase-timeout-C8-combat: Phase 'C8-combat' exceeded its time budget
  - [P2] oracle-threw-T-D6: Oracle T-D6 threw and was recorded as FAIL
  - [P2] walk-incomplete-mcbride-return: Walk 'mcbride-return' timed out before arriving
  - [P1] interact-failed-mcbride-turnin2: Interacting with mcbride did nothing
  - [P1] interact-failed-mcbride-turnin2:open: Interacting with mcbride did nothing
  - [P1] phase-timeout-C9-levelup: Phase 'C9-levelup' exceeded its time budget
  - [P2] walk-incomplete-mine: Walk 'mine' timed out before arriving
  - [P2] walk-incomplete-south-gate: Walk 'south-gate' timed out before arriving
  - [P1] phase-crashed-G4-reload: Phase 'G4-reload' crashed and was skipped
  - [P2] probe-failed-audio-state: Probe audio-state threw
  - [P1] failed-requests: 1 failed network request(s)

## 3. Findings (Appendix 1 schema — machine-readable)

```yaml
run:
  round: 1
  date: 2026-12-05
  buildCommit: unknown
  url: http://127.0.0.1:4173/
  webglRenderer: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)
  fps: { idleMean: 0, playMean: 0, p10: 0, sampleMs: 60 }
  errors: { console: [], page: [], network: ["http://127.0.0.1:4173/ :: net::ERR_CONNECTION_REFUSED"] }
  counters: { kills: 0, questsTurnedIn: [], levelReached: 0, swingMedianMs: 0 }
  durationSec: 1027.7
  timeScale: 1
  exitIntent: FOLLOW-UP(P1 x0, skip 1)
  notes: [webgl renderer ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)]
findings:
  - id: R1-001
    test: T-A2
    severity: P0
    result: FAIL
    skipReason: ""
    title: Zero console/page/network errors (running counter)
    repro: |
        1. run tools/round1_playtest.cjs (boot + scripted walkthrough)
        2. reach the state 'Zero console/page/network errors (running counter)'
        3. evaluate the T-A2 oracle
    expected: consoleErrors=0, pageErrors=0, failedRequests=0 at every checkpoint
    actual: "0 console, 0 page, 1 network (checkpoint: end of run)"
    evidence: [telemetry.json#errors, "http://127.0.0.1:4173/ :: net::ERR_CONNECTION_REFUSED"]
    visualNote: ""
  - id: R1-002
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
    actual: north displacement 15.0 m < 20 m
    evidence: [telemetry.json#posTrail]
    visualNote: ""
  - id: R1-003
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
    actual: stone-ish px 294 < 800 (abbey reads as a flat box?)
    evidence: [02_abbey_facade.jpg]
    visualNote: ""
  - id: R1-004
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
  - id: R1-005
    test: T-C7
    severity: P0
    result: FAIL
    skipReason: ""
    title: Turn in to McBride → kobold branch unlocks
    repro: |
        1. run tools/round1_playtest.cjs (boot + scripted walkthrough)
        2. reach the state 'Turn in to McBride → kobold branch unlocks'
        3. evaluate the T-C7 oracle
    expected: "quest.turnedIn {xp:40} → dialogue offers Kobold Camp Cleanup → quest.accepted #2 + turn-in chime"
    actual: "no quest.turnedIn event; dialogue lacks 'Another volunteer' (\"Deputy WillemDeputy of the Northshire Watch✕!A Thr\")"
    evidence: [03b_mcbride_turnin.jpg]
    visualNote: ""
  - id: R1-006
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
    actual: player swings 9 < 24; kobold_vermin deaths 1 < 8
    evidence: [05_combat_kobold.jpg]
    visualNote: ""
  - id: R1-007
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
    actual: median swing 3522 ms outside 1500–2500
    evidence: [telemetry.json#swing]
    visualNote: ""
  - id: R1-008
    test: T-D3
    severity: P1
    result: FAIL
    skipReason: ""
    title: Floating combat text appears on hits
    repro: |
        1. run tools/round1_playtest.cjs (boot + scripted walkthrough)
        2. reach the state 'Floating combat text appears on hits'
        3. evaluate the T-D3 oracle
    expected: floater within 500 ms of combat.hit, own damage white-ish
    actual: own-damage colour rgb(255, 209, 0) is not white-ish (r,g,b ≥230)
    evidence: [05_combat_kobold.jpg]
    visualNote: ""
  - id: R1-009
    test: T-D6
    severity: P2
    result: FAIL
    skipReason: ""
    title: Ability hotkeys 1–6 always react
    repro: |
        1. run the same command
        2. oracle T-D6 crashed while reading page state
    expected: ""
    actual: "oracle threw: (c.results || []).filter is not a function"
    evidence: []
    visualNote: ""
  - id: R1-010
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
  - id: R1-011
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
    actual: "no quest.progress with have==need (last: none); no quest.completable event; no second quest.turnedIn (Kobold Camp Cleanup, xp 170); levelReached 0 < 2; #levelup-fx never lost .hidden within 500 ms of the levelup event"
    evidence: [06_levelup.jpg]
    visualNote: ""
  - id: R1-012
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
  - id: R1-013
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
  - id: R1-014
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
    actual: "#1 A Threat Within: accept→0 progress→no-completable→NO-turnIn | #2 Kobold Camp Cleanup: NO-accept→0 progress→no-completable→NO-turnIn Level gate check: OK (no L4/L5 offers at low level)"
    evidence: [telemetry.json#recEvents]
    visualNote: ""
  - id: R1-015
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
    actual: mine entrance not reached (closest 58.8 m); south gate not reached (closest 68.5 m)
    evidence: [telemetry.json#posTrail]
    visualNote: ""
  - id: R1-016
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
  - id: R1-017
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
  - id: R1-018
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
  - id: R1-019
    test: T-A6
    severity: P2
    result: FAIL
    skipReason: ""
    title: Draw/material budget (warn, never fail)
    repro: |
        1. run tools/round1_playtest.cjs (boot + scripted walkthrough)
        2. reach the state 'Draw/material budget (warn, never fail)'
        3. evaluate the T-A6 oracle
    expected: ""
    actual: "feature-missing: renderer.info not readable"
    evidence: [telemetry.json#renderer]
    visualNote: ""
  - id: R1-020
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
  - id: R1-021
    test: T-F8
    severity: P2
    result: FAIL
    skipReason: ""
    title: Chat channel colours (quest yellow, system red)
    repro: |
        1. run tools/round1_playtest.cjs (boot + scripted walkthrough)
        2. reach the state 'Chat channel colours (quest yellow, system red)'
        3. evaluate the T-F8 oracle
    expected: ""
    actual: "feature-missing: #chat-log missing"
    evidence: [01_spawn.jpg]
    visualNote: ""
  - id: R1-022
    test: T-F9
    severity: P2
    result: FAIL
    skipReason: ""
    title: Tooltip palette (MANUAL-FALLBACK half)
    repro: |
        1. run tools/round1_playtest.cjs (boot + scripted walkthrough)
        2. reach the state 'Tooltip palette (MANUAL-FALLBACK half)'
        3. evaluate the T-F9 oracle
    expected: ""
    actual: "feature-missing: #tooltip element missing"
    evidence: [harness.log]
    visualNote: ""
  - id: R1-023
    test: T-G4
    severity: P2
    result: BLOCKED
    skipReason: phase never executed (harness abort or earlier failure)
    title: Reload boots clean again
    repro: |
        1. run tools/round1_playtest.cjs (boot + scripted walkthrough)
        2. reach the state 'Reload boots clean again'
        3. evaluate the T-G4 oracle
    expected: ""
    actual: no result recorded
    evidence: []
    visualNote: ""
  - id: R1-024
    test: HARNESS
    severity: P2
    result: SKIP
    skipReason: ""
    title: "Walk 'plaza' timed out before arriving"
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: stopped 10.6 m from target after 24 s (best 10.6 m)
    evidence: ["{\"label\":\"plaza\",\"dist\":10.6}"]
    visualNote: ""
  - id: R1-025
    test: HARNESS
    severity: P2
    result: SKIP
    skipReason: ""
    title: "Walk 'mcbride' timed out before arriving"
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: stopped 32.1 m from target after 30 s (best 32.1 m)
    evidence: ["{\"label\":\"mcbride\",\"dist\":32.1}"]
    visualNote: ""
  - id: R1-026
    test: HARNESS
    severity: P1
    result: FAIL
    skipReason: ""
    title: "Phase 'C7-mcbride' exceeded its time budget"
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: 110s budget exceeded — the run moved on so the remaining evidence could still be captured.
    evidence: [harness.log]
    visualNote: ""
  - id: R1-027
    test: HARNESS
    severity: P2
    result: SKIP
    skipReason: ""
    title: "Walk 'kobold-camp' timed out before arriving"
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: stopped 26.6 m from target after 45 s (best 26.6 m)
    evidence: ["{\"label\":\"kobold-camp\",\"dist\":26.6}"]
    visualNote: ""
  - id: R1-028
    test: HARNESS
    severity: P2
    result: SKIP
    skipReason: ""
    title: "Walk 'to-mob' timed out before arriving"
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: stopped 24.3 m from target after 8 s (best 24.7 m)
    evidence: ["{\"label\":\"to-mob\",\"dist\":24.3}"]
    visualNote: ""
  - id: R1-029
    test: HARNESS
    severity: P2
    result: SKIP
    skipReason: ""
    title: Harness teleported the player (flagged, not gameplay physics)
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: via debug.teleport to (20.5,-34.2) — close to melee range of kobold (river-blocked walk)
    evidence: [harness.log]
    visualNote: ""
  - id: R1-030
    test: HARNESS
    severity: P2
    result: SKIP
    skipReason: ""
    title: "Walk 'camp-crawl' timed out before arriving"
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: stopped 28.3 m from target after 6 s (best 28.3 m)
    evidence: ["{\"label\":\"camp-crawl\",\"dist\":28.3}"]
    visualNote: ""
  - id: R1-031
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
  - id: R1-032
    test: HARNESS
    severity: P2
    result: SKIP
    skipReason: ""
    title: Oracle T-D6 threw and was recorded as FAIL
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: "TypeError: (c.results || []).filter is not a function | at T-D6 (/tmp/opencode/r1-tools/lib/tests_round1.cjs:606:36) | at runTest (/tmp/opencode/r1-tools/lib/tests_round1.cjs:942:33)"
    evidence: [harness.log]
    visualNote: ""
  - id: R1-033
    test: HARNESS
    severity: P2
    result: SKIP
    skipReason: ""
    title: "Walk 'mcbride-return' timed out before arriving"
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: stopped 40.7 m from target after 40 s (best 40.7 m)
    evidence: ["{\"label\":\"mcbride-return\",\"dist\":40.7}"]
    visualNote: ""
  - id: R1-034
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
  - id: R1-035
    test: HARNESS
    severity: P2
    result: SKIP
    skipReason: ""
    title: "Walk 'mine' timed out before arriving"
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: stopped 58.8 m from target after 90 s (best 58.8 m)
    evidence: ["{\"label\":\"mine\",\"dist\":58.8}"]
    visualNote: ""
  - id: R1-036
    test: HARNESS
    severity: P2
    result: SKIP
    skipReason: ""
    title: "Walk 'south-gate' timed out before arriving"
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: stopped 148.0 m from target after 120 s (best 148.0 m)
    evidence: ["{\"label\":\"south-gate\",\"dist\":148}"]
    visualNote: ""
  - id: R1-037
    test: HARNESS
    severity: P1
    result: FAIL
    skipReason: ""
    title: "Phase 'G4-reload' crashed and was skipped"
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: "page.reload: net::ERR_CONNECTION_REFUSED Call log: \u001b[2m - waiting for navigation until \"domcontentloaded\"\u001b[22m"
    evidence: ["{\"stack\":\"page.reload: net::ERR_CONNECTION_REFUSED | Call log: | \\u001b[2m - waiting for navigation until \\\"domcontentloaded\\\"\\u001b[22m | \"}"]
    visualNote: ""
  - id: R1-038
    test: HARNESS
    severity: P2
    result: SKIP
    skipReason: ""
    title: Probe audio-state threw
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: "page.evaluate: Execution context was destroyed, most likely because of a navigation"
    evidence: ["{\"label\":\"audio-state\"}"]
    visualNote: ""
  - id: R1-039
    test: T-A2
    severity: P1
    result: FAIL
    skipReason: ""
    title: 1 failed network request(s)
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: "http://127.0.0.1:4173/ :: net::ERR_CONNECTION_REFUSED"
    evidence: [harness.log]
    visualNote: ""
  - id: R1-040
    test: HARNESS
    severity: P2
    result: SKIP
    skipReason: ""
    title: Harness used --teleport (not gameplay travel)
    repro: run without --teleport
    expected: ""
    actual: "[{\"x\":20.5,\"z\":-34.2,\"how\":\"debug.teleport\",\"reason\":\"close to melee range of kobold (river-blocked walk)\"},{\"x\":31.4,\"z\":-41.1,\"how\":\"debug.teleport\",\"reason\":\"re-close melee on kobold\"}]"
    evidence: [telemetry.json#teleportUsed]
    visualNote: ""
```

## 4. Evidence shots (pixel numbers are real ImageMagick measurements of these files)

| shot | size | gray σ (full) | σ (upper band) | σ (sky 1280×140) | colour oracles | phase |
|---|---|---|---|---|---|---|
| 01_spawn.jpg | 181.0 KB | 50.5 | 35.8 | 62.8 | terracotta=12419px cobble=1037px stone=22758px | spawn |
| safety_1_t8s.jpg | 155.4 KB | 36.5 | 27.2 | 49.4 | terracotta=11373px | safety-net |
| safety_2_t22s.jpg | 155.3 KB | 36.5 | 27.2 | 49.3 | terracotta=11470px | safety-net |
| safety_3_t40s.jpg | 155.6 KB | 36.5 | 27.2 | 49.4 | terracotta=11431px | safety-net |
| safety_4_t62s.jpg | 155.3 KB | 36.5 | 27.2 | 49.4 | terracotta=11474px | safety-net |
| safety_5_t88s.jpg | 155.2 KB | 36.5 | 27.2 | 49.4 | terracotta=11664px | safety-net |
| 07_minimap_hud.jpg | 153.5 KB | 37.9 | 28.7 | 50.3 | green=20998px | hud |
| safety_6_t118s.jpg | 164.3 KB | 35.0 | 25.0 | 45.4 | terracotta=209327px | safety-net |
| 08_valley_river_east.jpg | 164.4 KB | 34.9 | 26.1 | 45.0 | water=33004px | river |
| safety_7_t150s.jpg | 172.2 KB | 26.5 | 21.4 | 33.1 | terracotta=62127px | safety-net |
| 02_abbey_facade.jpg | 164.1 KB | 26.0 | 15.7 | 31.4 | terracotta=95249px stone=294px | abbey |
| safety_8_t190s.jpg | 170.0 KB | 29.9 | 24.9 | 41.1 | terracotta=64482px | safety-net |
| 03_dialogue_willem.jpg | 173.0 KB | 36.3 | 34.5 | 47.6 | terracotta=46631px | willem-dialogue |
| 04_quest_log.jpg | 158.9 KB | 59.2 | 83.0 | 37.4 | terracotta=42002px | quest-log |
| 03b_mcbride_turnin.jpg | 149.1 KB | 30.3 | 19.1 | 27.3 | terracotta=45446px | mcbride-turnin |
| 05_combat_kobold.jpg | 53.3 KB | 14.0 | 22.1 | 12.2 | candle=2285px | combat |
| 06_levelup.jpg | 54.1 KB | 13.3 | 22.1 | 9.6 | gold=0px | levelup |
| 10_endcard_gate.jpg | 52.8 KB | 13.8 | 21.8 | 11.9 | terracotta=754px | south-gate |
| 09_end_state.jpg | 26.3 KB | 13.8 | 25.7 | 4.7 | terracotta=0px | final-state |

## 5. Phase log

| phase | status | t+start | dur | note |
|---|---|---|---|---|
| A-boot | ok | 5.8s | 25.1s |  |
| G1-soak | ok | 31s | 60s |  |
| C2-camera | ok | 91s | 10.1s |  |
| B-hud-world | ok | 101.1s | 80.8s |  |
| C4-willem | ok | 181.9s | 26.1s |  |
| C5-accept | ok | 208s | 15.2s |  |
| C7-mcbride | timeout | 223.3s | 110s | phase exceeded 110s and was abandoned (its work may still finish in the background) |
| C8-combat | timeout | 333.3s | 170s | phase exceeded 170s and was abandoned (its work may still finish in the background) |
| C9-levelup | timeout | 503.3s | 154.1s | phase exceeded 150s and was abandoned (its work may still finish in the background) |
| G3-longpath | ok | 657.4s | 217.6s |  |
| B9-vineyards | ok | 875s | 0s |  |
| G4-reload | crashed | 875s | 0s | page.reload: net::ERR_CONNECTION_REFUSED
Call log:
[2m  - waiting for navigation until "domcontentloaded"[22m
 |
| Z-wrapup | ok | 875s | 0.2s |  |

## 6. Gameplay telemetry (game EventBus + state probes)

```json
{
  "counts": {},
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
```

---

# Human review — visual critique (fill in, then write docs/REVIEW_ROUND_1.md)

Read `contact_sheet.jpg` and every shot below WITH YOUR EYES. Describe what is ACTUALLY
visible before judging. Compare against `docs/references/` and lore §7 (palette) / §8 (HUD).

## 01_spawn.jpg  `181.0 KB` @ phase `spawn`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## safety_1_t8s.jpg  `155.4 KB` @ phase `safety-net`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## safety_2_t22s.jpg  `155.3 KB` @ phase `safety-net`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## safety_3_t40s.jpg  `155.6 KB` @ phase `safety-net`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## safety_4_t62s.jpg  `155.3 KB` @ phase `safety-net`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## safety_5_t88s.jpg  `155.2 KB` @ phase `safety-net`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## 07_minimap_hud.jpg  `153.5 KB` @ phase `hud`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## safety_6_t118s.jpg  `164.3 KB` @ phase `safety-net`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## 08_valley_river_east.jpg  `164.4 KB` @ phase `river`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## safety_7_t150s.jpg  `172.2 KB` @ phase `safety-net`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## 02_abbey_facade.jpg  `164.1 KB` @ phase `abbey`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## safety_8_t190s.jpg  `170.0 KB` @ phase `safety-net`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## 03_dialogue_willem.jpg  `173.0 KB` @ phase `willem-dialogue`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## 04_quest_log.jpg  `158.9 KB` @ phase `quest-log`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## 03b_mcbride_turnin.jpg  `149.1 KB` @ phase `mcbride-turnin`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## 05_combat_kobold.jpg  `53.3 KB` @ phase `combat`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## 06_levelup.jpg  `54.1 KB` @ phase `levelup`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## 10_endcard_gate.jpg  `52.8 KB` @ phase `south-gate`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## 09_end_state.jpg  `26.3 KB` @ phase `final-state`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## Overall verdict

- M0/M1 bar met (≥10 FPS SwiftShader, ≤140 draw calls, quest chain to L2, verbatim lore)? 
- Top 3 things to fix next round: 
