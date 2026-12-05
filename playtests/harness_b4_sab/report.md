# Round 1 acceptance playtest — http://127.0.0.1:4400/

- Run **2026-12-05T20:46:43.201Z** → 2026-12-05T21:04:17.784Z (1054.6s wall, time-scale 1)
- Build `e9ee491` on `harness-hardening-v2` (root `/root/orca/workspaces/wow-northshire-agentic/harness-hardening`, 8 dirty)
- Server `npm run preview -- --host 127.0.0.1 --port 4400 --strictPort` · Chromium headless SwiftShader · WebGL2 `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)`
- Harness `tools/round1_playtest.cjs` · artifacts `/root/orca/workspaces/wow-northshire-agentic/harness-hardening/playtests/harness_b4_sab` · exit intent `FAIL(P0 x10)` · teleports used: 7
- Video `4.02 MB @ 5.9fps, 1600 frames, crf 28, 271.187s playback` · contact sheet `768.5 KB`
- Screenshots 23 · console errors 0 · page errors 0 · failed requests 2

## 1. Acceptance catalog (one line per test id — TEST_PLAN_ROUND1.md)

| test | sev | result | title | evidence |
|---|---|---|---|---|
| T-A1 | P0 | ✅ PASS | WebGL2 renderer probe | telemetry.json#webglRenderer |
| T-A2 | P0 | ❌ FAIL | Zero console/page/network errors (running counter) | telemetry.json#errors, http://127.0.0.1:4400/?nosave=1 :: net::ERR_CONNECTION_REFUSED |
| T-A5 | P0 | ✅ PASS | Game boots to play phase | telemetry.json#bootMs |
| T-A4 | P0 | ✅ PASS | Pixel content proof on spawn frame | 01_spawn.jpg |
| T-B1 | P0 | ✅ PASS | Spawn hero shot: abbey, roofs, cobble, sky | 01_spawn.jpg |
| T-C1 | P0 | ✅ PASS | Spawn camera correct (pos, distance, yaw) | 01_spawn.jpg |
| T-A7 | P1 | ❌ FAIL | Death → Release Spirit → alive at spawn (the recovery path the HARNESS-15 capture gate drives) | t_a7_death_state.jpg |
| T-F1 | P1 | ✅ PASS | HUD elements exist with sane geometry | 07_minimap_hud.jpg |
| T-F2 | P2 | ✅ PASS | HUD elements do not overlap | 07_minimap_hud.jpg |
| T-F5 | P2 | ✅ PASS | Zone label exactly "Elwynn forest" | 07_minimap_hud.jpg |
| T-G1 | P1 | ❌ FAIL | AFK soak: no new errors, game alive, no death | harness.log |
| T-C2 | P1 | ❌ FAIL | Walk & turn feel (W/A displacement, moving events) | telemetry.json#posTrail |
| T-C3 | P1 | ✅ PASS | Camera orbit (RMB) + wheel zoom clamp | harness.log |
| T-B3 | P1 | ✅ PASS | Minimap content (terrain, arrow, ring, N) | 07_minimap_hud.jpg |
| T-F4 | P1 | ✅ PASS | Minimap content + zoom buttons change the map | 07_minimap_hud.jpg |
| T-B2 | P1 | ✅ PASS | River + bridge visible east of the gate | 08_valley_river_east.jpg |
| T-B4 | P1 | ❌ FAIL | Abbey facade reads tall with rose window + roofs | 02_abbey_facade.jpg |
| T-C4 | P0 | ❌ FAIL | Reach Willem, marker visible, interact works | 03_dialogue_willem.jpg, telemetry.json#recEvents |
| T-B5 | P1 | ❌ FAIL | Dialogue panel legible with ! marker | 03_dialogue_willem.jpg |
| T-C5 | P0 | ❌ FAIL | Accept A Threat Within (tracker + chat) | telemetry.json#recEvents |
| T-C6 | P0 | ✅ PASS | Quest log opens and closes with L | 04_quest_log.jpg, telemetry.json#recEvents |
| T-B6 | P1 | ❌ FAIL | Quest log parchment with objectives + buttons | 04_quest_log.jpg |
| T-C7 | P0 | ❌ FAIL | Turn in to McBride → kobold branch unlocks | 03b_mcbride_turnin.jpg |
| T-C8 | P0 | ❌ FAIL | Kill loop: target → swing → mob.died → loot | 05_combat_kobold.jpg |
| T-D1 | P0 | ❌ FAIL | Swing cadence ≈2.0 s, no double-fire, rage ≤ max | telemetry.json#swing |
| T-D2 | P0 | ❌ FAIL | Kobold aggro line "You no take candle!" | telemetry.json#recEvents |
| T-D3 | P1 | ❌ FAIL | Floating combat text appears on hits | 05_combat_kobold.jpg |
| T-D6 | P2 | ✅ PASS | Ability hotkeys 1–6 always react | harness.log |
| T-F6 | P1 | ❌ FAIL | Hostile nameplate colour rgb(255,46,46) ±12 | 05_combat_kobold.jpg |
| T-B7 | P1 | ✅ PASS | Kobold readable with candle cue + nameplate + dmg | 05_combat_kobold.jpg |
| T-C9 | P0 | ❌ FAIL | Progress → completable → Level 2 | 06_levelup.jpg |
| T-D4 | P1 | ❌ FAIL | Level-up FX element stays up ≥1 s | 06_levelup.jpg |
| T-B8 | P1 | ❌ FAIL | Level-up golden FX + toast | 06_levelup.jpg |
| T-F3 | P1 | ✅ PASS | XP text format XP: n/m | telemetry.json#gameSnapshotFinal |
| T-F7 | P1 | ❌ FAIL | ! marker before accept, ? marker after 8 kills | 03_dialogue_willem.jpg |
| T-E1 | P0 | ❌ FAIL | Quest chain rows 1–2 accept/turn-in + gates | telemetry.json#recEvents |
| T-B9 | P2 | ⏭ SKIP | Vineyards rows + barn + Defias (L4 gate) | — |
| T-A3 | P0 | ❌ FAIL | FPS ≥10 sustained (60-frame rolling windows) | telemetry.json#fpsWindows |
| T-A6 | P2 | ❌ FAIL | Draw/material budget (warn, never fail) | telemetry.json#renderer |
| T-D5 | P1 | ❌ FAIL | Flee line + aggro-0 defensive law | telemetry.json#recEvents |
| T-F8 | P2 | ❌ FAIL | Chat channel colours (quest yellow, system red) | 01_spawn.jpg |
| T-F9 | P2 | ❌ FAIL | Tooltip palette (MANUAL-FALLBACK half) | harness.log |
| T-G2 | P2 | ✅ PASS | JS heap drift logged | telemetry.json#memoryDrift |
| T-G3 | P1 | ❌ FAIL | Long path walk to mine + south gate, no softlock | telemetry.json#posTrail |
| T-B10 | P2 | ❌ FAIL | South gate end-card with guards + banners (L5 gate) | 10_endcard_gate.jpg |
| T-V1 | P1 | ❌ FAIL | Viewport exposure: no viewpoint near-black or blown-out (σ/mean floor) | report.md §4, (00_hero_vista_abbey_plaza.jpg |
| T-V2 | P1 | ❌ FAIL | HUD/nameplate text legible at 1280×720 (font px + contrast + target name/level) | telemetry.json#dom, 05_combat_kobold.jpg, 07_minimap_hud.jpg |
| T-V3 | P1 | ⚠️ UNMEASURED | B2 hero view: NORTHSHIRE sign plane must not dominate the abbey vista (geometry, not std) | 12_b2_sign_pose.jpg, 00_hero_vista_abbey_plaza.jpg |
| T-C10 | P1 | ✅ PASS | Continuous video of C1–C9 (<10 MB) + contact sheet | playtest.mp4, contact_sheet.jpg |
| T-G4 | P2 | 🚧 BLOCKED | Reload boots clean again | — |

## 2. Rollup

- Total catalog rows executed: **50** — PASS 18 · FAIL 29 · SKIP 1 · BLOCKED 1
- **P0 gate:** 6 PASS / 10 FAIL / 0 SKIP → NOT MET (10 P0 row(s) not PASS)
- P1: 8/3 · P2: 4 pass (P2 never blocks the round)
- Round verdict: **ROUND FAILED (see findings)**
- Harness-side notes:
  - [P1] death-state-capture-shot-safety-2-t22s-jpg: Death-state gate could not revive the player before "shot safety_2_t22s.jpg"
  - [P1] death-state-capture-shot-safety-3-t40s-jpg: Death-state gate could not revive the player before "shot safety_3_t40s.jpg"
  - [P1] death-state-capture-shot-safety-4-t62s-jpg: Death-state gate could not revive the player before "shot safety_4_t62s.jpg"
  - [P1] death-state-capture-shot-safety-5-t88s-jpg: Death-state gate could not revive the player before "shot safety_5_t88s.jpg"
  - [P1] movement-not-observed: Holding W did not move the player
  - [P2] strafe-not-observed: Holding D barely moved the player
  - [P1] death-state-capture-shot-07-minimap-hud-jpg: Death-state gate could not revive the player before "shot 07_minimap_hud.jpg"
  - [P1] death-state-capture-shot-safety-7-t150s-jpg: Death-state gate could not revive the player before "shot safety_7_t150s.jpg"
  - [P2] walk-incomplete-river-east: Walk 'river-east' timed out before arriving
  - [P1] death-state-capture-shot-08-valley-river-east-jpg: Death-state gate could not revive the player before "shot 08_valley_river_east.jpg"
  - [P1] death-state-capture-shot-safety-8-t190s-jpg: Death-state gate could not revive the player before "shot safety_8_t190s.jpg"
  - [P2] walk-incomplete-plaza: Walk 'plaza' timed out before arriving
  - [P1] death-state-capture-shot-02-abbey-facade-jpg: Death-state gate could not revive the player before "shot 02_abbey_facade.jpg"
  - [P2] walk-incomplete-willem: Walk 'willem' timed out before arriving
  - [P1] interact-failed-willem: Interacting with willem did nothing
  - [P1] interact-failed-willem:open: Interacting with willem did nothing
  - [P1] death-state-capture-shot-03-dialogue-willem-jpg: Death-state gate could not revive the player before "shot 03_dialogue_willem.jpg"
  - [P1] death-state-capture-shot-04-quest-log-jpg: Death-state gate could not revive the player before "shot 04_quest_log.jpg"
  - [P2] walk-incomplete-mcbride: Walk 'mcbride' timed out before arriving
  - [P1] interact-failed-mcbride: Interacting with mcbride did nothing
  - [P1] interact-failed-mcbride:open: Interacting with mcbride did nothing
  - [P1] interact-failed-mcbride-reopen: Interacting with mcbride did nothing
  - [P1] death-state-capture-shot-03b-mcbride-turnin-jpg: Death-state gate could not revive the player before "shot 03b_mcbride_turnin.jpg"
  - [P2] walk-incomplete-kobold-camp: Walk 'kobold-camp' timed out before arriving
  - [P2] walk-incomplete-camp-crawl: Walk 'camp-crawl' timed out before arriving
  - [P2] harness-teleport-used: Harness teleported the player (flagged, not gameplay physics)
  - [P1] phase-timeout-C8-combat: Phase 'C8-combat' exceeded its time budget
  - [P1] death-state-capture-shot-05-combat-kobold-jpg: Death-state gate could not revive the player before "shot 05_combat_kobold.jpg"
  - [P2] walk-incomplete-mcbride-return: Walk 'mcbride-return' timed out before arriving
  - [P1] interact-failed-mcbride-turnin2: Interacting with mcbride did nothing
  - [P1] interact-failed-mcbride-turnin2:open: Interacting with mcbride did nothing
  - [P1] interact-failed-mcbride-reopen2: Interacting with mcbride did nothing
  - [P2] walk-incomplete-mine: Walk 'mine' timed out before arriving
  - [P1] death-state-capture-shot-11-mine-entrance-jpg: Death-state gate could not revive the player before "shot 11_mine_entrance.jpg"
  - [P2] walk-incomplete-south-gate: Walk 'south-gate' timed out before arriving
  - [P1] phase-timeout-G3-longpath: Phase 'G3-longpath' exceeded its time budget
  - [P1] phase-crashed-G4-reload: Phase 'G4-reload' crashed and was skipped
  - [P2] teleport-unavailable: --teleport was requested but the game exposes no teleport
  - [P1] failed-requests: 2 failed network request(s)

## 3. Findings (Appendix 1 schema — machine-readable)

```yaml
run:
  round: 1
  date: 2026-12-05
  buildCommit: e9ee491
  url: http://127.0.0.1:4400/
  webglRenderer: ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)
  fps: { idleMean: 59.9, playMean: 0, p10: 60, sampleMs: 60 }
  errors: { console: [], page: [], network: ["http://127.0.0.1:4400/?nosave=1 :: net::ERR_CONNECTION_REFUSED", "http://127.0.0.1:4400/?nosave=1 :: net::ERR_CONNECTION_REFUSED"] }
  counters: { kills: 0, questsTurnedIn: [], levelReached: 0, swingMedianMs: 0 }
  durationSec: 1054.6
  timeScale: 1
  exitIntent: FAIL(P0 x10)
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
    evidence: [telemetry.json#errors, "http://127.0.0.1:4400/?nosave=1 :: net::ERR_CONNECTION_REFUSED"]
    visualNote: ""
  - id: R1-002
    test: T-A7
    severity: P1
    result: FAIL
    skipReason: ""
    title: Death → Release Spirit → alive at spawn (the recovery path the HARNESS-15 capture gate drives)
    repro: |
        1. run tools/round1_playtest.cjs (boot + scripted walkthrough)
        2. reach the state 'Death → Release Spirit → alive at spawn (the recovery path the HARNESS-15 capture gate drives)'
        3. evaluate the T-A7 oracle
    expected: Release Spirit → hp=hpMax, dead=false, within ~12 m of spawn
    actual: "overlay shown at hp=null; after Release: hp=null/null dead=null pos=(-12,52) 0.0 m off spawn"
    evidence: [t_a7_death_state.jpg]
    visualNote: ""
  - id: R1-003
    test: T-G1
    severity: P1
    result: FAIL
    skipReason: ""
    title: "AFK soak: no new errors, game alive, no death"
    repro: |
        1. run tools/round1_playtest.cjs (boot + scripted walkthrough)
        2. reach the state 'AFK soak: no new errors, game alive, no death'
        3. evaluate the T-G1 oracle
    expected: zero new errors, __game alive, no death.released
    actual: a death.released event fired while AFK
    evidence: [harness.log]
    visualNote: ""
  - id: R1-004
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
    actual: north displacement 3.3 m < 20 m; only 2 player.moved events with moving:true; A-strafe moved 0.0 m
    evidence: [telemetry.json#posTrail]
    visualNote: ""
  - id: R1-005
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
    actual: roof pixels 752 < 4000 (roof not terracotta or abbey off-frame)
    evidence: [02_abbey_facade.jpg]
    visualNote: ""
  - id: R1-006
    test: T-C4
    severity: P0
    result: FAIL
    skipReason: ""
    title: Reach Willem, marker visible, interact works
    repro: |
        1. run tools/round1_playtest.cjs (boot + scripted walkthrough)
        2. reach the state 'Reach Willem, marker visible, interact works'
        3. evaluate the T-C4 oracle
    expected: "interact.npc{npcId:'willem'} + visible #dialogue containing 'Deputy Willem' and 'strapped your belt on tight' + ! marker"
    actual: "no interact.npc event recorded; #dialogue not visible (inputs tried: E, F, aim+click(willem), RMB@949,208, LMB@949,208)"
    evidence: [03_dialogue_willem.jpg, telemetry.json#recEvents]
    visualNote: ""
  - id: R1-007
    test: T-B5
    severity: P1
    result: FAIL
    skipReason: ""
    title: Dialogue panel legible with ! marker
    repro: |
        1. run tools/round1_playtest.cjs (boot + scripted walkthrough)
        2. reach the state 'Dialogue panel legible with ! marker'
        3. evaluate the T-B5 oracle
    expected: ""
    actual: "feature-missing: dialogue panel never opened — panel={\"exists\":true,\"visible\":false,\"sel\":\"#dialogue\",\"cls\":\"panel hidden\",\"text\":\"✕\",\"textLen\":1,\"children\":2,\"rect\":{\"x\":0,\"y\":0,\"w\":0,\"h\":0},\"pointerEvents\":\"auto\"}"
    evidence: [03_dialogue_willem.jpg]
    visualNote: ""
  - id: R1-008
    test: T-C5
    severity: P0
    result: FAIL
    skipReason: ""
    title: Accept A Threat Within (tracker + chat)
    repro: |
        1. run tools/round1_playtest.cjs (boot + scripted walkthrough)
        2. reach the state 'Accept A Threat Within (tracker + chat)'
        3. evaluate the T-C5 oracle
    expected: quest.accepted (Classic 783 A Threat Within) + tracker mentioning McBride + chat quest line
    actual: "no quest.accepted event; #quest-tracker does not mention McBride (\"Quests No quests.\"); no quest-channel chat line after accepting"
    evidence: [telemetry.json#recEvents]
    visualNote: ""
  - id: R1-009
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
  - id: R1-010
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
    actual: "no quest.turnedIn event; kobold branch did not unlock (no second quest.accepted); dialogue lacks 'Another volunteer' (\"✕\")"
    evidence: [03b_mcbride_turnin.jpg]
    visualNote: ""
  - id: R1-011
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
    actual: "no target.changed with a non-null mob; player swings 0 < 24; no combat.hit with amount > 0; kobold_vermin deaths 0 < 8; no loot.acquired / money.gained from corpses [MANUAL-FALLBACK: click 2 corpses by hand and log the copper]"
    evidence: [05_combat_kobold.jpg]
    visualNote: ""
  - id: R1-012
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
    actual: only 0 swing intervals sampled (need ≥6); median swing 0 ms outside 1500–2500
    evidence: [telemetry.json#swing]
    visualNote: ""
  - id: R1-013
    test: T-D2
    severity: P0
    result: FAIL
    skipReason: ""
    title: "Kobold aggro line \"You no take candle!\""
    repro: |
        1. run tools/round1_playtest.cjs (boot + scripted walkthrough)
        2. reach the state 'Kobold aggro line "You no take candle!"'
        3. evaluate the T-D2 oracle
    expected: ""
    actual: "feature-missing: kobold aggro line never fired — no mob.aggro{line:/no take candle/} and no chat line"
    evidence: [telemetry.json#recEvents]
    visualNote: ""
  - id: R1-014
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
    actual: "#floaters never had children while swinging"
    evidence: [05_combat_kobold.jpg]
    visualNote: ""
  - id: R1-015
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
    actual: "\"\" in rgb(240, 230, 200)"
    evidence: [05_combat_kobold.jpg]
    visualNote: ""
  - id: R1-016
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
  - id: R1-017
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
  - id: R1-018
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
  - id: R1-019
    test: T-F7
    severity: P1
    result: FAIL
    skipReason: ""
    title: "! marker before accept, ? marker after 8 kills"
    repro: |
        1. run tools/round1_playtest.cjs (boot + scripted walkthrough)
        2. reach the state '! marker before accept, ? marker after 8 kills'
        3. evaluate the T-F7 oracle
    expected: "gold '!' over quest-givers before accept, '?' over turn-ins once complete"
    actual: "no '?' marker over a completable turn-in (saw: \"!\",\"\",\"\",\"\",\"\",\"\",\"\",\"\",\"\",\"\",\"\",\"\")"
    evidence: [03_dialogue_willem.jpg]
    visualNote: ""
  - id: R1-020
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
    actual: "#1 A Threat Within: NO-accept→0 progress→no-completable→NO-turnIn | #2 Kobold Camp Cleanup: NO-accept→0 progress→no-completable→NO-turnIn Level gate check: OK (dialogue never opened, so nothing leaked)"
    evidence: [telemetry.json#recEvents]
    visualNote: ""
  - id: R1-021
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
  - id: R1-022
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
  - id: R1-023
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
  - id: R1-024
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
  - id: R1-025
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
  - id: R1-026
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
  - id: R1-027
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
    actual: mine entrance not reached (closest 145.1 m); south gate not reached (closest 53.9 m); 1 error(s) during the trek
    evidence: [telemetry.json#posTrail]
    visualNote: ""
  - id: R1-028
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
  - id: R1-029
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
    actual: "BLOWN-OUT abbey plaza hero vista (00_hero_vista_abbey_plaza.jpg): σ=13.8 mean=99% (HARNESS-15 death-state frames excluded as NO MEASUREMENT: abbey facade (02_abbey_facade.jpg), river / east bridge (08_valley_river_east.jpg), Echo Ridge mine entrance (11_mine_entrance.jpg), kobold combat (05_combat_kobold.jpg))"
    evidence: [report.md §4, (00_hero_vista_abbey_plaza.jpg]
    visualNote: machine oracle flagged a near-black/blown viewpoint; confirm on the named shot
  - id: R1-030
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
    actual: "text below 11px: player-frame 9.5px \"1Northshire Volunteer0 / 100Warrior\", action-bars 9.5px \"12021033048526\", xp-bar 10.5px \"XP: 0/400\" (measured player-frame:9.5px c=153.3, chat-log:12px c=182.7, action-bars:9.5px c=234, xp-bar:10.5px c=234, zone-label:12.5px c=182.7, quest-tracker:12px c=209, nameplate:16px)"
    evidence: [telemetry.json#dom, 05_combat_kobold.jpg, 07_minimap_hud.jpg]
    visualNote: "Director B9: confirm nameplates/HUD readability against the 1280×720 shots"
  - id: R1-031
    test: T-V3
    severity: P1
    result: UNMEASURED
    skipReason: ""
    title: "B2 hero view: NORTHSHIRE sign plane must not dominate the abbey vista (geometry, not std)"
    repro: |
        1. run tools/round1_playtest.cjs (boot + scripted walkthrough)
        2. reach the state 'B2 hero view: NORTHSHIRE sign plane must not dominate the abbey vista (geometry, not std)'
        3. evaluate the T-V3 oracle
    expected: lettered sign slab identifiable at >=1 of 4 hero viewpoints
    actual: geometry probe failed at every pose
    evidence: [12_b2_sign_pose.jpg, 00_hero_vista_abbey_plaza.jpg]
    visualNote: ""
  - id: R1-032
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
  - id: R1-033
    test: T-C10
    severity: P1
    result: FAIL
    skipReason: ""
    title: "Death-state gate could not revive the player before \"shot safety_2_t22s.jpg\""
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: "#death-overlay still visible after 2 Release Spirit attempt(s) (sabotage-death enabled: the re-kill loop keeps the player dead — this is the negative test succeeding). Any frame captured now is deadState:true — NO MEASUREMENT, not a renderer verdict."
    evidence: [harness.log]
    visualNote: ""
  - id: R1-034
    test: T-C10
    severity: P1
    result: FAIL
    skipReason: ""
    title: "Death-state gate could not revive the player before \"shot safety_3_t40s.jpg\""
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: "#death-overlay still visible after 2 Release Spirit attempt(s) (sabotage-death enabled: the re-kill loop keeps the player dead — this is the negative test succeeding). Any frame captured now is deadState:true — NO MEASUREMENT, not a renderer verdict."
    evidence: [harness.log]
    visualNote: ""
  - id: R1-035
    test: T-C10
    severity: P1
    result: FAIL
    skipReason: ""
    title: "Death-state gate could not revive the player before \"shot safety_4_t62s.jpg\""
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: "#death-overlay still visible after 2 Release Spirit attempt(s) (sabotage-death enabled: the re-kill loop keeps the player dead — this is the negative test succeeding). Any frame captured now is deadState:true — NO MEASUREMENT, not a renderer verdict."
    evidence: [harness.log]
    visualNote: ""
  - id: R1-036
    test: T-C10
    severity: P1
    result: FAIL
    skipReason: ""
    title: "Death-state gate could not revive the player before \"shot safety_5_t88s.jpg\""
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: "#death-overlay still visible after 2 Release Spirit attempt(s) (sabotage-death enabled: the re-kill loop keeps the player dead — this is the negative test succeeding). Any frame captured now is deadState:true — NO MEASUREMENT, not a renderer verdict."
    evidence: [harness.log]
    visualNote: ""
  - id: R1-037
    test: HARNESS
    severity: P2
    result: SKIP
    skipReason: ""
    title: Holding D barely moved the player
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: 0.00 m delta while strafing — steering may be coarse.
    evidence: [harness.log]
    visualNote: ""
  - id: R1-038
    test: T-C10
    severity: P1
    result: FAIL
    skipReason: ""
    title: "Death-state gate could not revive the player before \"shot 07_minimap_hud.jpg\""
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: "#death-overlay still visible after 2 Release Spirit attempt(s) (sabotage-death enabled: the re-kill loop keeps the player dead — this is the negative test succeeding). Any frame captured now is deadState:true — NO MEASUREMENT, not a renderer verdict."
    evidence: [harness.log]
    visualNote: ""
  - id: R1-039
    test: T-C10
    severity: P1
    result: FAIL
    skipReason: ""
    title: "Death-state gate could not revive the player before \"shot safety_7_t150s.jpg\""
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: "#death-overlay still visible after 2 Release Spirit attempt(s) (sabotage-death enabled: the re-kill loop keeps the player dead — this is the negative test succeeding). Any frame captured now is deadState:true — NO MEASUREMENT, not a renderer verdict."
    evidence: [harness.log]
    visualNote: ""
  - id: R1-040
    test: HARNESS
    severity: P2
    result: SKIP
    skipReason: ""
    title: "Walk 'river-east' timed out before arriving"
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: stopped 77.7 m from target after 30 s (best 77.0 m)
    evidence: ["{\"label\":\"river-east\",\"dist\":77.7}"]
    visualNote: ""
  - id: R1-041
    test: T-C10
    severity: P1
    result: FAIL
    skipReason: ""
    title: "Death-state gate could not revive the player before \"shot 08_valley_river_east.jpg\""
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: "#death-overlay still visible after 2 Release Spirit attempt(s) (sabotage-death enabled: the re-kill loop keeps the player dead — this is the negative test succeeding). Any frame captured now is deadState:true — NO MEASUREMENT, not a renderer verdict."
    evidence: [harness.log]
    visualNote: ""
  - id: R1-042
    test: T-C10
    severity: P1
    result: FAIL
    skipReason: ""
    title: "Death-state gate could not revive the player before \"shot safety_8_t190s.jpg\""
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: "#death-overlay still visible after 2 Release Spirit attempt(s) (sabotage-death enabled: the re-kill loop keeps the player dead — this is the negative test succeeding). Any frame captured now is deadState:true — NO MEASUREMENT, not a renderer verdict."
    evidence: [harness.log]
    visualNote: ""
  - id: R1-043
    test: HARNESS
    severity: P2
    result: SKIP
    skipReason: ""
    title: "Walk 'plaza' timed out before arriving"
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: stopped 34.2 m from target after 24 s (best 34.2 m)
    evidence: ["{\"label\":\"plaza\",\"dist\":34.2}"]
    visualNote: ""
  - id: R1-044
    test: T-C10
    severity: P1
    result: FAIL
    skipReason: ""
    title: "Death-state gate could not revive the player before \"shot 02_abbey_facade.jpg\""
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: "#death-overlay still visible after 2 Release Spirit attempt(s) (sabotage-death enabled: the re-kill loop keeps the player dead — this is the negative test succeeding). Any frame captured now is deadState:true — NO MEASUREMENT, not a renderer verdict."
    evidence: [harness.log]
    visualNote: ""
  - id: R1-045
    test: HARNESS
    severity: P2
    result: SKIP
    skipReason: ""
    title: "Walk 'willem' timed out before arriving"
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: stopped 30.6 m from target after 30 s (best 30.6 m)
    evidence: ["{\"label\":\"willem\",\"dist\":30.6}"]
    visualNote: ""
  - id: R1-046
    test: T-C10
    severity: P1
    result: FAIL
    skipReason: ""
    title: "Death-state gate could not revive the player before \"shot 03_dialogue_willem.jpg\""
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: "#death-overlay still visible after 2 Release Spirit attempt(s) (sabotage-death enabled: the re-kill loop keeps the player dead — this is the negative test succeeding). Any frame captured now is deadState:true — NO MEASUREMENT, not a renderer verdict."
    evidence: [harness.log]
    visualNote: ""
  - id: R1-047
    test: T-C10
    severity: P1
    result: FAIL
    skipReason: ""
    title: "Death-state gate could not revive the player before \"shot 04_quest_log.jpg\""
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: "#death-overlay still visible after 2 Release Spirit attempt(s) (sabotage-death enabled: the re-kill loop keeps the player dead — this is the negative test succeeding). Any frame captured now is deadState:true — NO MEASUREMENT, not a renderer verdict."
    evidence: [harness.log]
    visualNote: ""
  - id: R1-048
    test: HARNESS
    severity: P2
    result: SKIP
    skipReason: ""
    title: "Walk 'mcbride' timed out before arriving"
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: stopped 65.7 m from target after 30 s (best 65.7 m)
    evidence: ["{\"label\":\"mcbride\",\"dist\":65.7}"]
    visualNote: ""
  - id: R1-049
    test: T-C10
    severity: P1
    result: FAIL
    skipReason: ""
    title: "Death-state gate could not revive the player before \"shot 03b_mcbride_turnin.jpg\""
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: "#death-overlay still visible after 2 Release Spirit attempt(s) (sabotage-death enabled: the re-kill loop keeps the player dead — this is the negative test succeeding). Any frame captured now is deadState:true — NO MEASUREMENT, not a renderer verdict."
    evidence: [harness.log]
    visualNote: ""
  - id: R1-050
    test: HARNESS
    severity: P2
    result: SKIP
    skipReason: ""
    title: "Walk 'kobold-camp' timed out before arriving"
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: stopped 95.4 m from target after 45 s (best 95.4 m)
    evidence: ["{\"label\":\"kobold-camp\",\"dist\":95.4}"]
    visualNote: ""
  - id: R1-051
    test: HARNESS
    severity: P2
    result: SKIP
    skipReason: ""
    title: "Walk 'camp-crawl' timed out before arriving"
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: stopped 95.4 m from target after 6 s (best 95.4 m)
    evidence: ["{\"label\":\"camp-crawl\",\"dist\":95.4}"]
    visualNote: ""
  - id: R1-052
    test: HARNESS
    severity: P2
    result: SKIP
    skipReason: ""
    title: Harness teleported the player (flagged, not gameplay physics)
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: via debug.teleport to (4.2,-42) — cross river to kobold camp (walker cannot swim)
    evidence: [harness.log]
    visualNote: ""
  - id: R1-053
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
  - id: R1-054
    test: T-C10
    severity: P1
    result: FAIL
    skipReason: ""
    title: "Death-state gate could not revive the player before \"shot 05_combat_kobold.jpg\""
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: "#death-overlay still visible after 2 Release Spirit attempt(s) (sabotage-death enabled: the re-kill loop keeps the player dead — this is the negative test succeeding). Any frame captured now is deadState:true — NO MEASUREMENT, not a renderer verdict."
    evidence: [harness.log]
    visualNote: ""
  - id: R1-055
    test: HARNESS
    severity: P2
    result: SKIP
    skipReason: ""
    title: "Walk 'mcbride-return' timed out before arriving"
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: stopped 65.7 m from target after 40 s (best 65.7 m)
    evidence: ["{\"label\":\"mcbride-return\",\"dist\":65.7}"]
    visualNote: ""
  - id: R1-056
    test: HARNESS
    severity: P2
    result: SKIP
    skipReason: ""
    title: "Walk 'mine' timed out before arriving"
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: stopped 148.4 m from target after 90 s (best 148.4 m)
    evidence: ["{\"label\":\"mine\",\"dist\":148.4}"]
    visualNote: ""
  - id: R1-057
    test: T-C10
    severity: P1
    result: FAIL
    skipReason: ""
    title: "Death-state gate could not revive the player before \"shot 11_mine_entrance.jpg\""
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: "#death-overlay still visible after 2 Release Spirit attempt(s) (sabotage-death enabled: the re-kill loop keeps the player dead — this is the negative test succeeding). Any frame captured now is deadState:true — NO MEASUREMENT, not a renderer verdict."
    evidence: [harness.log]
    visualNote: ""
  - id: R1-058
    test: HARNESS
    severity: P2
    result: SKIP
    skipReason: ""
    title: "Walk 'south-gate' timed out before arriving"
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: stopped 53.9 m from target after 120 s (best 53.9 m)
    evidence: ["{\"label\":\"south-gate\",\"dist\":53.9}"]
    visualNote: ""
  - id: R1-059
    test: HARNESS
    severity: P1
    result: FAIL
    skipReason: ""
    title: "Phase 'G3-longpath' exceeded its time budget"
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: 240s budget exceeded — the run moved on so the remaining evidence could still be captured.
    evidence: [harness.log]
    visualNote: ""
  - id: R1-060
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
  - id: R1-061
    test: HARNESS
    severity: P2
    result: SKIP
    skipReason: ""
    title: "--teleport was requested but the game exposes no teleport"
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: no teleport/setPosition/warp on __game.player or __WOW_DEBUG__
    evidence: [harness.log]
    visualNote: ""
  - id: R1-062
    test: T-A2
    severity: P1
    result: FAIL
    skipReason: ""
    title: 2 failed network request(s)
    repro: re-run the same command; harness.log has the timestamped trace
    expected: ""
    actual: "http://127.0.0.1:4400/?nosave=1 :: net::ERR_CONNECTION_REFUSED http://127.0.0.1:4400/?nosave=1 :: net::ERR_CONNECTION_REFUSED"
    evidence: [harness.log]
    visualNote: ""
  - id: R1-063
    test: HARNESS
    severity: P2
    result: SKIP
    skipReason: ""
    title: Harness used --teleport (not gameplay travel)
    repro: run without --teleport
    expected: ""
    actual: "[{\"x\":4.2,\"z\":-42,\"how\":\"debug.teleport\",\"reason\":\"cross river to kobold camp (walker cannot swim)\"},{\"x\":4.2,\"z\":-42,\"how\":\"debug.teleport\",\"reason\":\"cross river to kobold camp (walker cannot swim)\"},{\"x\":8,\"z\":-95,\"how\":\"debug.teleport\",\"reason\":\"reach Echo Ridge mine portal for the exposure shot (walker cannot cross the river)\"},{\"x\":0,\"z\":34,\"how\":\"unavailable\",\"reason\":\"hero-vista capture rig at the 14 m approach (B40: old pose (0,22) put the follow-camera inside the gate sign)\"},{\"x\":0,\"z\":22,\"how\":\"unavailable\",\"reason\":\"T-V3 pose B2-band (Director-specified viewpoint)\"},{\"x\":0,\"z\":34,\"how\":\"unavailable\",\"reason\":\"T-V3 pose approach-14m (Director-specified viewpoint)\"},{\"x\":-12,\"z\":52,\"how\":\"unavailable\",\"reason\":\"T-V3 pose spawn (Director-specified viewpoint)\"}]"
    evidence: [telemetry.json#teleportUsed]
    visualNote: ""
```

## 4. Evidence shots (pixel numbers are real ImageMagick measurements of these files)

| shot | size | gray σ (full) | σ (upper band) | σ (sky 1280×140) | colour oracles | phase |
|---|---|---|---|---|---|---|
| safety_1_t8s.jpg | 62.0 KB | 75.4 | 74.3 | 5.4 | terracotta=8099px | safety-net |
| 01_spawn.jpg | 166.1 KB | 35.5 | 23.3 | 49.1 | terracotta=31680px cobble=1716px stone=325px | spawn |
| t_a7_death_state.jpg | 54.2 KB | 14.5 | 22.2 | 13.9 | terracotta=751px | a7-death |
| safety_2_t22s.jpg | 53.6 KB | 14.5 | 22.2 | 13.9 | terracotta=752px | safety-net |
| safety_3_t40s.jpg | 53.6 KB | 14.5 | 22.2 | 13.9 | terracotta=752px | safety-net |
| safety_4_t62s.jpg | 53.6 KB | 14.5 | 22.2 | 13.9 | terracotta=752px | safety-net |
| safety_5_t88s.jpg | 53.6 KB | 14.5 | 22.2 | 13.9 | terracotta=752px | safety-net |
| safety_6_t118s.jpg | 53.6 KB | 14.3 | 22.0 | 13.5 | terracotta=751px | safety-net |
| 07_minimap_hud.jpg | 53.0 KB | 14.3 | 22.0 | 13.6 | green=32px | hud |
| safety_7_t150s.jpg | 49.3 KB | 12.9 | 21.3 | 8.6 | terracotta=752px | safety-net |
| 08_valley_river_east.jpg | 53.1 KB | 14.3 | 22.0 | 13.6 | water=1752px | river |
| safety_8_t190s.jpg | 49.3 KB | 13.0 | 21.2 | 8.5 | terracotta=752px | safety-net |
| 02_abbey_facade.jpg | 53.0 KB | 14.3 | 22.0 | 13.6 | terracotta=752px stone=1847px | abbey |
| 03_dialogue_willem.jpg | 53.0 KB | 14.3 | 22.0 | 13.6 | terracotta=752px | willem-dialogue |
| 04_quest_log.jpg | 57.3 KB | 24.7 | 34.3 | 13.3 | terracotta=750px | quest-log |
| 03b_mcbride_turnin.jpg | 54.1 KB | 14.3 | 22.2 | 13.6 | terracotta=752px | mcbride-turnin |
| 05_combat_kobold.jpg | 50.2 KB | 13.0 | 21.1 | 8.3 | candle=2273px | combat |
| 06_levelup.jpg | 53.4 KB | 14.3 | 22.0 | 13.6 | gold=0px | levelup |
| 11_mine_entrance.jpg | 53.0 KB | 14.3 | 22.0 | 13.6 | stone=1847px | mine-entrance |
| 10_endcard_gate.jpg | 26.3 KB | 13.8 | 25.7 | 4.7 | terracotta=0px | south-gate |
| 00_hero_vista_abbey_plaza.jpg | 26.3 KB | 13.8 | 25.7 | 4.7 | terracotta=0px stone=1565px | hero-vista |
| 12_b2_sign_pose.jpg | 26.3 KB | 13.8 | 25.7 | 4.7 | terracotta=0px | b2-sign-pose |
| 09_end_state.jpg | 26.3 KB | 13.8 | 25.7 | 4.7 | terracotta=0px | final-state |

## 5. Phase log

| phase | status | t+start | dur | note |
|---|---|---|---|---|
| A-boot | ok | 11.3s | 41s |  |
| G1-soak | ok | 52.3s | 60s |  |
| C2-camera | ok | 112.3s | 10.1s |  |
| B-hud-world | ok | 122.5s | 127.1s |  |
| C4-willem | ok | 249.6s | 66.3s |  |
| C5-accept | ok | 315.9s | 30.8s |  |
| C7-mcbride | ok | 346.7s | 89s |  |
| C8-combat | timeout | 435.7s | 170s | phase exceeded 170s and was abandoned (its work may still finish in the background) |
| C9-levelup | ok | 605.7s | 83s |  |
| G3-longpath | timeout | 688.8s | 240s | phase exceeded 240s and was abandoned (its work may still finish in the background) |
| B9-vineyards | ok | 928.8s | 0s |  |
| G4-reload | crashed | 928.8s | 0s | page.reload: net::ERR_CONNECTION_REFUSED
Call log:
[2m  - waiting for navigation until "domcontentloaded"[22m
 |
| Z-wrapup | ok | 928.8s | 5.2s |  |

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

## safety_1_t8s.jpg  `62.0 KB` @ phase `safety-net`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## 01_spawn.jpg  `166.1 KB` @ phase `spawn`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## t_a7_death_state.jpg  `54.2 KB` @ phase `a7-death`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## safety_2_t22s.jpg  `53.6 KB` @ phase `safety-net`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## safety_3_t40s.jpg  `53.6 KB` @ phase `safety-net`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## safety_4_t62s.jpg  `53.6 KB` @ phase `safety-net`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## safety_5_t88s.jpg  `53.6 KB` @ phase `safety-net`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## safety_6_t118s.jpg  `53.6 KB` @ phase `safety-net`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## 07_minimap_hud.jpg  `53.0 KB` @ phase `hud`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## safety_7_t150s.jpg  `49.3 KB` @ phase `safety-net`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## 08_valley_river_east.jpg  `53.1 KB` @ phase `river`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## safety_8_t190s.jpg  `49.3 KB` @ phase `safety-net`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## 02_abbey_facade.jpg  `53.0 KB` @ phase `abbey`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## 03_dialogue_willem.jpg  `53.0 KB` @ phase `willem-dialogue`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## 04_quest_log.jpg  `57.3 KB` @ phase `quest-log`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## 03b_mcbride_turnin.jpg  `54.1 KB` @ phase `mcbride-turnin`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## 05_combat_kobold.jpg  `50.2 KB` @ phase `combat`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## 06_levelup.jpg  `53.4 KB` @ phase `levelup`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## 11_mine_entrance.jpg  `53.0 KB` @ phase `mine-entrance`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## 10_endcard_gate.jpg  `26.3 KB` @ phase `south-gate`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## 00_hero_vista_abbey_plaza.jpg  `26.3 KB` @ phase `hero-vista`

- **What is visible:** 
- **Art direction vs reference:** 
- **HUD / legibility:** 
- **Severity + fix idea:** 

## 12_b2_sign_pose.jpg  `26.3 KB` @ phase `b2-sign-pose`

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
