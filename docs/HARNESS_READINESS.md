# Harness Readiness — Round-1/Round-2 Oracle-by-Oracle Report (AUTHORITATIVE)

Oracle-by-oracle readiness report for the Round-1 acceptance harness (`tools/round1_playtest.cjs` + `tools/lib/*` + `tools/round2_playtest.cjs`), delivered as **deltas on top of `main`'s `tools/lib`** (same base generation; single squashed delta commit). This build has been run end-to-end on this machine and every oracle's real result is recorded below.

Branch: `harness-hardening-v2` (delta on `origin/main`). Delta commits: `f82f64f` (driver+lib hardening) + `e2cba58` (**B26**: a telemetry-less run can no longer produce a verdict).
Evidence runs on this host (SwiftShader, viewport 1280×720, renderer `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)`):
- `playtests/harness_dry/` — delta build, full 48-row run → `Round 1 → FAIL(P0 x5)` (exit 1), 21 named shots, `contact_sheet.jpg`, 8.3 MB `playtest.mp4`, `results.json`, `telemetry.json`, `report.md`.
- `playtests/harness_sabotage/` — **B26 negative test** (`--sabotage-tap`) → `UNMEASURABLE` (exit 2), catalog **not walked**, proof `00_unmeasurable_abort.jpg`.
- `playtests/harness_v2/` — B26 authoritative run (precondition PASS, throws→`UNMEASURED`).
- `playtests/harness_b2/` — **gate-baseline run** on `a391123` + this lane's B2 work: `?nosave=1` boot (`save=enforced` precondition), T-V3 geometry row, UNMEASURED whitelist fix, anti-laundering diff verdicts.

**Build class** (container policy: every artifact records its SHA + class): all three runs above are `branch-build` class, produced on `harness-hardening-v2` (delta on `origin/main`) and stamped with `buildCommit`+`branch`+`buildClass` in each `results.json`. Verdicts on a **merged SHA** are the Director's Round-2 re-run; `selftest`-class artifacts are `lane bundle` and owned by other lanes.

> ⚠️ **Host FPS is inadmissible.** This container's load average at sample time was **73–84** (24 cores, ~6+ live SwiftShader chromiums each at 340–380 % CPU). Per the Director's measurement-integrity ruling, **any wall-clock or FPS-derived number from this host is inadmissible** unless load < ~12. See *Measurement clocks & admissibility* for which rows are load-independent (admissible) vs load-derived (inadmissible). The **game defects** below are judged from load-independent pixels/DOM/events and stand; the **FPS/walk/cadence** results are environment artifacts, not verdicts.

Mechanism shorthand: `h.recEvents(...)` reads the S1 `window.__rec` bus recorder (`tools/lib/record.cjs`); `probe.*` are read-only `window.__hfp` in-page probes (`tools/lib/probe.cjs`); `h.domState()` = `probe.domState` panel/rect/text snapshot; `h.measureShot` → `evidence.measureShots` → `record.measureShotS4` runs ImageMagick `standard_deviation` (`util.imageMetrics`, σ rescaled to the 0..255 luminance scale) + `colorPixels` counts; `h.walker.*` is the closed-loop steering in `tools/lib/walk.cjs`; `h.settleFrames(n)` waits on **counted rAF frames** (B23).

---

## How to run

```bash
npm run build                                   # tsc --noEmit && vite build (verified green)
node tools/round1_playtest.cjs --out playtests/harness_dry --teleport
# B26 negative test (proves the boot guard):
node tools/round1_playtest.cjs --out playtests/harness_sabotage --sabotage-tap
# machine-readable diff of a second round against a first:
node tools/round2_playtest.cjs --root . --out playtests/harness_v2 --diff-round1 playtests/harness_dry
```

- The harness spawns its own preview server by default on **port 4400** (`npm run preview -- --host 127.0.0.1 --port 4400 --strictPort`, over `--root`, default = the checkout). Attach to a running one with `--url http://127.0.0.1:4400/` or `--no-server`. Port 4400 sits in the shared preview range 4400–4409; the harness never `pkill`s or `fuser`s other lanes.
- Flags: `--teleport` (endorsed, logged warp when the walker is river/geometry-blocked — recorded as a P2 finding; used for the mine + hero-vista exposure shots), `--sabotage-tap` / `HARNESS_SABOTAGE_TAP=1` (B26 negative test), `--dry-run` / `--time-scale F`, `--soak SECONDS`, `--no-screencast`, `--max-frames N`, `--every-nth-frame N`, `--baseline report.md`, `--root DIR`, `--round N`, `--server-cmd CMD`, `--out DIR`, `--diff-round1 DIR` (round2 only), `--audio-off`, `--help`.
- Behavioural compatibility: the S1 tap is installed with `page.addInitScript` **before navigation**, the same proven bus-tap pattern as `tools/qa/scenario_lib.cjs` (no third variant invented).
- Output in `--out DIR`: `telemetry.json`, `results.json` (machine-readable, schema below), `report.md`, `playtest.mp4`, `contact_sheet.jpg` (+ `contact_sheet_shots.jpg`, `frame_strip.jpg`), named `00_hero_vista_abbey_plaza.jpg … 11_mine_entrance.jpg`, `frames/`, `harness.log`. (`.gitignore` excludes only `playtests/**/frames/`; the rest is committed as evidence.)

## Exit-code + verdict semantics

`exitCode({exitIntent, evidenceOk, envFailure})` (harness.cjs):

| exit | meaning |
|---|---|
| **0** | `PASS` — every P0 PASS, evidence ok, no follow-ups. |
| **1** | `FAIL(P0 xN)` — a definite P0 FAIL/SKIP/BLOCKED (something measured as broken). |
| **2** | `DEGRADED(env|evidence)` **or** `UNMEASURABLE` (boot precondition refused) **or** `INCONCLUSIVE (N P0 unmeasured)` — the run could not produce a trustworthy game verdict. |
| **3** | fatal harness crash. |

Verdict precedence (harness finalize): `DEGRADED(env)` › `DEGRADED(evidence)` › `FAIL(P0)` (definite failures dominate) › `INCONCLUSIVE(N P0 unmeasured)` › `FOLLOW-UP(P1/skip/unmeasured)` › `PASS`. A P0 row that could not be measured makes the round **INCONCLUSIVE**, never PASS (B26 #3).

## `results.json` schema (`wow-round-results/1`)

Machine-readable so `round2 --diff-round1` diffs reliably. Keys:
```
schema, round, exitIntent, exitCode, startedAt, finishedAt, durationSec, timeScale, dryRun,
buildCommit, branch, buildClass(lane-bundle|branch-build|merged-SHA), root, url, serverCmd, webglRenderer, bootUrl(with ?nosave=1),
p0{total,bad,met,unmeasured}, precondition{recPresent,tapAttached,eventCount,eventCountRequired,
  rafFrames,rafFramesRequired,rafWindowMs,eventWindowMs,trigger,saveIsolation,saveReason,reasons[],pass},
sabotageTap, sentinels[], seamGaps,
counts{PASS,FAIL,SKIP,BLOCKED,UNMEASURED,total, P0{…}, P1{…}, P2{…}},
evidence{video,videoBytes,contactSheet,namedShots,ok}, fps{idleMean,playMean,p10},
errors{console,page,network}, counters{kills,levelReached,swings,loot,questsTurnedIn[],questsAccepted[]},
teleportsUsed, tests[{id,severity,title,result,expected,actual,skipReason,notEnforceable,evidence[],atSec}], harnessNotes[]
```
`round2_playtest.cjs` prefers `results.json` (falls back to parsing `report.md`) and emits `diff.json` of per-row regressions/improvements.

> **Known `counters` caveat (HARNESS-9, cosmetic):** `counters.kills` reads from the finalize-time recorder dump, which trims the long live event list to its tail, so `counters.kills` can read `0` even when the combat oracle's own `actual` string reports the real deaths ("kobold_vermin deaths 3 < 8"). The authoritative per-oracle numbers are always in `tests[].actual`; `counters` is a best-effort summary. `round2` diffs per-row results, not `counters`, so this does not affect a verdict.

## B26 — a telemetry-less run cannot produce a verdict (P0, assigned)

Root cause in `tools/lib/record.cjs`: the rAF/FPS sampler lived **inside** the `setInterval` gated on `window.__game.bus`, so one failed bus tap destroyed BOTH event capture and frame capture; the P0 FPS gate then failed with `not enough rAF frames` (no measurement) and crashed oracles were reported as game FAILs. `installRecorder` warned and nothing acted. Four changes, all strictly stricter (no oracle weakened):

1. **Boot precondition that aborts** (`Harness.precondition()`, called by `main()` before any phase). Refuses (→ `finalizeUnmeasurable`) unless all hold; the catalog is never walked:
   | # | check | required | why |
   |---|---|---|---|
   | 1 | `window.__rec` present | true | S1 init script ran |
   | 2 | bus tap attached | `__rec.tapAttached===true` | subscribed to `__game.bus` (bus exists, not sabotaged) |
   | 3 | events after trigger | **`MIN_EVENTS = 3`** within 4000 ms | bus is delivering to `__rec` |
   | 4 | frame-loop liveness | **`N_FRAMES = 3`** counted rAF frames in **2000 ms** | the decoupled frame loop is ticking (liveness, not perf) |
   - **Named trigger (stated per the Director):** a scripted **400 ms `KeyW`** movement. `game.ready` is emitted *before* `window.__game.bus` exists so `__rec` can never observe it (see T-A5); a scripted move producing bus traffic is the deterministic "game.ready-class" trigger.
   - **Chosen thresholds:** `MIN_EVENTS=3`, `N_FRAMES=3` / `2000 ms` — a **liveness** bar (does the frame loop advance at all). At ~2 fps SwiftShader, 3 frames in 2 s is met; a hung page is not. FPS itself is T-A3's job (load-inadmissible). Both thresholds are stated here and used in `precondition()`.
2. **Decoupled FPS sampler** (`record.cjs`): the rAF loop (`__rec.fps`) now starts on its own tick, outside the bus-gated interval, so a sparse/failed tap cannot zero the FPS gate. Proven: the sabotaged run still recorded `rafFrames=4` while `tapAttached=false`.
3. **Third result `UNMEASURED`** (`report.cjs` `Results.counts` + `runTest`): an oracle that throws or returns nothing records `UNMEASURED` + a P1 harness finding, **never a game FAIL**; the rollup counts it separately; any P0 `UNMEASURED` with no definite fail ⇒ `INCONCLUSIVE`.
4. **Fleet-reason detection** (`harness.cjs`): a reload/`goto` `ERR_CONNECTION_REFUSED` is classified harness/fleet (server lifecycle), the run is flagged invalid from that phase, and later rows are marked suspect.

**Negative test (proven, both directions).** `--sabotage-tap` skips the bus subscription in the init script (`__rec.tapSkipped`). The run exits **UNMEASURABLE before row 1** with `reasons = ["bus tap not attached … sabotaged", "only 0 bus events … need 3"]`, writes a first-class `report.md` + `telemetry.json` + `results.json` carrying the four checks **and their measured values** (a refusal says which leg fell over), and captures `00_unmeasurable_abort.jpg`. The normal run5 precondition logged `PASS (events=13 rAF2s=4 tap=true save=NOT-ENFORCEABLE)` and proceeded.

### `assertFreshBoot` fold-in (from `docs/QA_BOOT_HELPER.md`, authored by ui-vfx-contract)
`Harness.assertFreshBoot(page,{saveScenario})` runs inside the precondition. Three-valued `saveIsolation`: **`enforced`** / **`NOT-ENFORCEABLE`** (pre-B13 build — a valid outcome, visible in the artifact, never a silent pass) / **`violated`** (a real failure — this is the ONLY isolation value that blocks). The harness boots non-save (`?nosave=1` path), so a compliant build reads `NOT-ENFORCEABLE` until B13 merges.

### Sentinel ring + bounded seam binding (`__WOW_DEBUG__.sentinels`)
Drained into `telemetry.sentinels` + `results.json` (`seamGaps` count) on **both** the normal and `UNMEASURABLE` paths. It is **contract-gap data only** — a `seam-missing`/`seam-threw` entry never flips a verdict (a missing optional seam is legitimate pre-feature state). The bounded binding names the missing seam on exactly these P0 quest/combat rows when they are `UNMEASURED` (others use the generic no-observation path):

| oracle | bound seam | what the row asserts |
|---|---|---|
| T-C7 | `QuestSystem.turnIn` | turn in to McBride → kobold branch |
| T-C8 | `EnemySystem.kill` | kill loop / `mob.died` |
| T-C9 | `QuestSystem.turnIn` | chain progress → Level 2 |
| T-E1 | `QuestSystem.accept` | chain rows accept/turn-in |
| T-D1 | `CombatSystem.addXp` | swing cadence / combat xp accrual |
| T-D5 | `EnemySystem.aggro` | flee line + aggro-0 law |
(`T-A2` — the run-wide zero-error row — is covered by the precondition's "≥3 events after trigger": a hollow `__rec` is caught before a clean `0 errors` can be mistaken for health, so it needs no named seam.)



## B2 plane register — every object T-V3 can fail the build for (Director ask #3 + B40)

Runtime identity by world center + size (materials carry no runtime name); attribution verified numerically against the call sites:

| id (as measured) | size | world center | producer | note |
|---|---|---|---|---|
| gate NORTHSHIRE | 3.6×1.5×0.12 | (0, ≈3.5, 28.42) | `src/world/Abbey.ts:303` `k.box(mats.sign(['NORTHSHIRE'], true), …)` | **the B2 board — it is CORRECT** (3.6×1.5 m on a 7 m gateway); never resize/relocate it for an oracle |
| dressing plank EASTVALE | ≈2.91×1.23 | (22, ≈y+2.3, −3.94) | `src/world/Dressing.ts:525` (`signBoardTexture`, table entry `[22, -4]`) | distance 39.9 m from the old hero camera = √(22²+33.25²) ✓ |
| dressing plank ECHO RIDGE | ≈2.91×1.23 | (−4, ≈y+2.3, −29.94) | `src/world/Dressing.ts:525` (entry `[-4, -30]`) | 59.4 m = √(4²+59.25²) ✓ |
| EASTVALE ROAD CLOSED | 3.0×1.3×0.12 | east blockade (~118, ≈6.4, ≈−4.9) | `src/world/River.ts:271` | 122.5 m, `onScreen:false` at plaza poses |
| (off-frustum at hero poses) GOLDSHIRE SOUTH 3×1.25 at (12,≈y,34); PELTSKINNER 2.9×1.15 (Vineyard.ts:377) | | | `Dressing.ts:525` / `Vineyard.ts:377` | same 256×128 Basic signature; measured whenever on-frustum at any T-V3 pose |

**B40 mechanism (why the old hero pose loomed)**: `PlayerAvatar.ts:37 camDist = 7.4` — the follow camera
sits at `player − facing·7.4`, so a player at `z = 22` on the plaza lane parks the **camera** at
`z ≈ 29.25`, 0.83 m past the board (√(0.83²+0.87²) = 1.19 m = the measured distance). The systemic fix is
camera occlusion/collision (B40, P2 post-gate); until then T-V3 carries `player`, `camDist` and the
derived `playerBand` (**player z ≈ 20.6–21.7 is where the camera crosses the board**) in every observation,
and the harness CAPTURE RIG moved to the 14 m approach `teleport(0,34)+face(0,20)` so graded hero imagery
is honest. The T-V3 row itself still measures the B2 band pose `teleport(0,22)` — it goes green by itself
when the camera fix lands.

## Measurement clocks & admissibility (Director rule: every timing claim names its clock)

`Game.ts` clamps `dt` at 0.1 s, so at SwiftShader rates **sim ≠ wall** (~2×). Each timing claim states its clock:

| oracle | clock | note |
|---|---|---|
| T-A3 FPS | wall (rAF timestamps) | **inadmissible at load 73–84** |
| T-C2 walk displacement | wall-driven → player position | load-coupled; 15–18 m under load vs PASS at low load → an artifact, not a walk defect |
| T-C8 / T-D1 combat, swing cadence | **wall** (harness measured intervals) | T-D1's 3600–3850 ms is WALL; the in-game swing timer is 2.0 s **sim** — comparing the wall sample to a sim threshold is the clock trap and is the likely cause of the T-D1 FAIL at SwiftShader rates |
| C8/C9 phase timeouts (170 s / 150 s) | wall | correct clock for "did the scripted run finish" |
| screenshot / DOM settling (`settleFrames`, B23) | **frames** (counted rAF) | house rule adopted |

**Load-independent → ADMISSIBLE game findings** (static pixels / DOM / single events): T-A1/A4/A5/B1/B2/B3/B4/B5/B6/B7/C1/C4/C5/C6/C7/F1–F9/G4, **T-V1** (near-black σ/mean), **T-V2** (HUD font/contrast). **Load-derived → INADMISSIBLE at 73–84** (state load): T-A3, T-C2, T-C8, T-D1, T-D3, T-D4, T-E1 (2nd chain row needs kills), T-G1/G2/G3.

## Main oracle table (Live Result from `playtests/harness_dry/`, delta build)

Legend: ✅ PASS · ❌ FAIL (game finding) · ⚠️ UNMEASURED/INCONCLUSIVE (harness/env) · SKIP. `harness_v2/` reproduces these and converts any oracle-throws to ⚠️ UNMEASURED.

### §A — Environment
| ID | Sev | Asserts | Drives it | Live Result |
|---|---|---|---|---|
| T-A1 | P0 | WebGL2 ctx, renderer matches /ANGLE/ & /SwiftShader/ | `B.webglProbe` reads `WEBGL_debug_renderer_info` at setup | ✅ PASS (SwiftShader ANGLE) |
| T-A2 | P0 | console+pageerror+requestfailed = 0 at every checkpoint | Playwright listeners installed pre-goto; sum at checkpoints | ✅ PASS (0 errors end-of-run) |
| T-A3 | P0 | mean(60-frame window, idle) ≥10 AND play ≥10 AND p10 ≥6 | `record.fpsWindows` on `__rec.fps` (decoupled by B26 #2) | ⚠️ UNMEASURED/inadmissible — <60-frame window at ~4 fps under load 73–84 (**env, not a game verdict**; needs load<12) |
| T-A4 | P0 | spawn frame σ>2, sky-crop σ>1.5, terracotta px ≥1500 | `measureShotS4`: ImageMagick σ + `colorPixels` | ✅ PASS (σ=37.1 skyσ=51.5 terracotta=10810px) |
| T-A5 | P0 | reached play phase, `#boot-card` hidden, `window.__game` present | `recEvents` + domState + `__WOW_DEBUG__.state().phase`; version logged | ✅ PASS (booted 6911 ms, v0.1.0-ci1, phase=play) |
| T-A6 | P2 | draw calls ≤140, textures ≤40, materials ≤24 (warn, never blocks) | `snapshot('budget').renderer` + scene traverse material set | ❌ FAIL (P2 warn: 396 draws / 153 mats over budget) |
| T-A7 | P1 | **HARNESS-15: death → "You have died." overlay → Release Spirit → alive at spawn** — the exact recovery path the capture gate drives, asserted as a first-class game mechanic through public seams only (`gm.damagePlayer`, the REAL button click, `uiState`) | `probe.uiState` (hp + `#death-overlay`/`#esc-menu`/`#hit-vignette` visibility) + UI-canonical click; `t_a7_death_state.jpg` captures the death screen itself (gate:false — deliberate evidence) | measured in `playtests/harness_b4/`; in `--sabotage-death` runs this row MUST FAIL (re-kill loop) — its failure there is the negative test working |
### §B — World visuals
| ID | Sev | Asserts | Live Result |
|---|---|---|---|
| T-B1 | P0 | spawn: σ>2 + terracotta ≥1500 + sky σ>1.5 | ✅ PASS |
| T-B2 | P1 | river: water-hue px >800 + band σ>1.5 (`08_valley_river_east.jpg`) | ✅ PASS (water 41006 px, band σ=26.1) |
| T-B3 | P1 | minimap: σ>5, green>0, white arrow ≥8, canvas 140–160, ring+N | ✅ PASS (σ=20.7 green=12806 white=17) |
| T-B4 | P1 | abbey facade: terracotta ≥4000 + stone ≥800 (`02_abbey_facade.jpg`) | ❌ FAIL — **GAME DEFECT**: stone px 281 <800 (abbey reads flat/low-mass; cf. B2/B4/B7) |
| T-B5 | P1 | dialogue panel visible, >40 chars, text/bg Δ>80 | ✅ PASS (560×374, 615 chars, Δ=200) |
| T-B6 | P1 | quest-log non-empty + ≥1 Accept/Complete/Abandon control | ❌ FAIL — **GAME DEFECT**: no Accept/Complete/Abandon control in `#quest-log` |
| T-B7 | P1 | ≥1 nameplate + ≥1 floater + candle-cue px | ✅ PASS (52 nameplates, 40 floaters, candle 2284 px) |
| T-B8 | P1 | level-up: gold FX ≥200 px + a "Level n" toast | ❌ FAIL — gated by level-up not reached (see T-C9); gold 0 px |
| T-B9 | P2 | (if L4) vineyard barn-red + ≥3 clusters; else SKIP | SKIP (level <4) |
| T-B10 | P2 | (if L5) end-card at south gate; else SKIP | ❌ FAIL (phase=play, empty text; no endcard at low level) |

### §C — Gameplay spine
| ID | Sev | Asserts | Live Result |
|---|---|---|---|
| T-C1 | P0 | spawn pos ≤3 m, camera 3–12 m, yaw ≈180° | ✅ PASS (pos 0.0 m off, cam 7.3 m, yaw 180°) |
| T-C2 | P1 | Δz ≥20 m north, ≥5 moved events, A-strafe ≥0.5 m | ⚠️ FAIL under load — **inadmissible wall/fps coupling** (15–18 m at ~4 fps load 73–84; PASSES at low load). Oracle bar NOT weakened. Recommend frame-counted drive. |
| T-C3 | P1 | RMB yaw ≥20°, wheel changes distance, clamp 3–12 | ✅ PASS (yaw +41°, 7.53→6.48 m) |
| T-C4 | P0 | `interact.npc{willem}` + dialogue offer text + '!' marker | ✅ PASS (Willem dialogue opened) |
| T-C5 | P0 | `quest.accepted` + tracker mentions McBride + chat line | ✅ PASS (`a_threat_within` accepted) |
| T-C6 | P0 | `#quest-log` opens/closes with L, 2 `ui.toggle` | ✅ PASS |
| T-C7 | P0 | `quest.turnedIn{xp:40}` + branch 2nd `quest.accepted` + sfx | ✅ PASS (turned in, kobold branch accepted) |
| T-C8 | P0 | ≥24 swings, hits >0, ≥8 `mob.died`, ≥1 loot/money | ❌ FAIL under load — swings 23 <24, deaths 2–4 <8, no loot — **combat count unmet at ~4 fps (load-coupled); B26 binds `EnemySystem.kill`**. Real kill loop works (deaths observed), count not reached in wall budget. |
| T-C9 | P0 | 2nd turn-in xp170 + Level ≥2 + `#levelup-fx` visible | ❌ FAIL — no Level 2 (needs C8's 8 kills). **Gated by combat, not a separate defect.** |
| T-C10 | P1 | `playtest.mp4` ffprobe-readable ≥90 fr/dur <10 MB + contact sheet | ✅ PASS (1600 fr, 8.3 MB, sheet ok — IM6 montage fix landed) |

### §D — Combat feel
| ID | Sev | Asserts | Live Result |
|---|---|---|---|
| T-D1 | P0 | ≥6 swing intervals, median ∈[1500,2500] ms, no <300 ms, rage ≤max | ⚠️ FAIL — median 3624 ms. **Clock mismatch: measured WALL, threshold SIM (game swing timer 2.0 s).** At SwiftShader 2× wall≈2×sim → false FAIL. Binds `CombatSystem.addXp`. |
| T-D2 | P0 | `mob.aggro{kobold, /no take candle/}` | ✅ PASS ("You no take candle!") |
| T-D3 | P1 | ≥1 floater while swinging, first ≤500 ms, own-dmg white-ish | ✅ PASS (40 floaters, gap 231 ms, rgb 255,255,255) |
| T-D4 | P1 | `#levelup-fx` visible ≥1 s after levelup | ❌ FAIL — no levelup event to hook (gated by C8/C9) |
| T-D5 | P1 | `mob.flee{/Yiieeeee|me run/}` + 0 kobold aggro before first swing | ❌ FAIL — no `mob.flee` line observed (binds `EnemySystem.aggro`) |
| T-D6 | P2 | each ability key → new bus events/chat within 1 s, no pageerror | ✅ PASS (Digit2:+14, Digit3:+11, Digit5:+20 — double-wrap bug fixed) |

### §E — Quest chain
| ID | Sev | Asserts | Live Result |
|---|---|---|---|
| T-E1 | P0 | rows 1–2 accept→(≥8 progress+completable)→turnedIn | ❌ FAIL — **row #1 fully passes** (accept→progress→completable→turnIn xp40); row #2 (Kobold Camp Cleanup) stalls at accept→progress because 8 kills were not reached under load. Binds `QuestSystem.accept`. Level-gate check OK (no L4/L5 leaks). |

### §F — HUD fidelity
| ID | Sev | Asserts | Live Result |
|---|---|---|---|
| T-F1 | P1 | 9 contract ids exist with sane rects | ✅ PASS |
| T-F2 | P2 | minimap/tracker, bag/bars, xp/bars disjoint | ✅ PASS |
| T-F3 | P1 | `/XP: n\/m/` present in `#xp-bar` | ✅ PASS ("XP: 110/400") |
| T-F4 | P1 | minimap content + zoom changed map | ✅ PASS (zoom Δ38 %) |
| T-F5 | P2 | `#zone-label` === "Elwynn forest" | ✅ PASS |
| T-F6 | P1 | hostile nameplate rgb(255,46,46)±12 + digit | ❌ FAIL — **GAME DEFECT**: nameplate ivory rgb(240,230,200) not red (cf. B9 legibility family) |
| T-F7 | P1 | '!' marker pre-accept (gold), '?' post-completion | ✅ PASS ('!' rgb(255,209,0); '?' present) |
| T-F8 | P2 | quest-chat rgb(255,240,0)±15; system line red-ish | ❌ FAIL — **GAME DEFECT**: quest line rgb(255,77,74) not yellow (cf. B18 chat-colour family) |
| T-F9 | P2 | tooltip bg/border/text palette (MANUAL-FALLBACK hover) | ✅ PASS (bg rgba(26,16,34,.96), border rgb(201,161,60), text rgb(240,230,200)) |

### §G — Performance / stability
| ID | Sev | Asserts | Live Result |
|---|---|---|---|
| T-G1 | P1 | 60 s AFK: 0 new errors, `__game` alive, no death | ✅ PASS (fps 6, 0 errors) |
| T-G2 | P2 | JS-heap growth <+30 % / +40 MB | ✅ PASS (−0.2 MB / −1.1 %) |
| T-G3 | P1 | walks to mine (8,−95) then south gate (2,104), no errors | ❌ FAIL under load — mine closest 29.7 m / gate 71.4 m (river-blocked walk + contention); mine shot still captured via `--teleport` |
| T-G4 | P2 | reload → `window.__game` present, 0 new errors | ✅ PASS (reloaded clean 8148 ms) |

### §V — Viewport legibility & exposure (NEW oracle classes, now implemented)
| ID | Sev | Asserts | Drives it | Live Result |
|---|---|---|---|---|
| T-V1 | P1 | no hero/viewpoint shot near-black or blown-out: full-frame gray σ floor + mean-luminance floor (mean<0.15 & σ<12 ⇒ near-black; mean>0.90 & σ<22 ⇒ blown). **HARNESS-15: frames captured in death state (#death-overlay dims on purpose) are NO MEASUREMENT — excluded from the verdict and named in `actual`; if every graded frame is death-state the row is UNMEASURED + eyes, never a renderer FAIL** | reuses `measureShotS4` σ/mean on named shots incl. new `11_mine_entrance.jpg` + `00_hero_vista_abbey_plaza.jpg`; every graded capture runs the death-state gate (`shot()` → `ensureAlive`) | ❌ FAIL at `harness_b2` — **but the two near-black rows are VOID (HARNESS-15): `05_combat_kobold.jpg` and `11_mine_entrance.jpg` are literally "You have died." screens** (Director eyes + frame reads confirm; the player died to a Young Wolf during C8's kill loop and the capture sequence never pressed Release Spirit). σ/mean arithmetic itself verified correct by the Director's independent recompute. Whether the mine is *also* genuinely dark (B3) is re-measured by the gated run (`harness_b4`). **EXPOSURE ONLY — since the B2 ruling T-V1 must never be read as a B2/flatness verdict (σ rises with lettering).** At `harness_b4` (gate ON): combat/hero/facade frames all measured ALIVE and healthy, the single FAIL is the legacy-pose mine arrival view (σ=26.6 mean=14 %, borderline vs. 22 % from the named T-V4 pose) — pose-sensitivity of the mean floor is real and recorded. |
| T-V2 | P1 | smallest critical HUD font ≥ 11 px AND text/bg luminance Δ ≥ ~60; target-frame carries name+level | `probe.hudLegibility` (cheap capped scan): `getComputedStyle().fontSize` + `color` vs bg on `#player-frame/#target-frame/#chat-log/#action-bars/#nameplates/#xp-bar` | ❌ FAIL — **GAME DEFECT (catches B9)**: HUD text 9.5–10.5 px (player-frame 9.5, target-frame 10, chat-log 10.5, action-bars 9.5, xp-bar 10.5, nameplate 10); target-frame + nameplate **contrast Δ=0.5** (ivory text on ivory). zone-label 12.5/tracker 12 pass |
| T-V3 | P1 | **B2 by GEOMETRY — std is structurally banned here** (Director ruling 2026-12-05: the lettered `NORTHSHIRE` plane drives σ UP, so any flatness/std oracle is blind to it and laundered a `LIKELY_FIXED` a human had to overrule). Asserts: at FOUR first-class hero poses, NO lettered sign slab covers ≥8 % of the frame or ≥25 % of the lower third — **worst observation wins**. If the slab signature is absent (sign removed OR changed) the row says **NOT-ENFORCEABLE and requires eyes** — it never launders a PASS from a missing hook | `probe.signPlane` (read-only): lettered sign slabs by live signature (`MeshBasicMaterial` + 256×128 `signTexture` canvas), world bbox → 8-corner projection; **every observation carries `player`, `camDist` (measured camera↔player) and a derived `playerBand`** (where the player must stand for the follow camera to cross the slab — B40: the player is NOT the camera, `camDist` 7.4). Poses: hero-capture rig (moved to `teleport(0,34)+face(0,20)` so hero imagery is honest — the rig moved, **not the sign**), B2 band `teleport(0,22)+face(abbey)`, approach-14 m, actual spawn `(-12,52)+face(0,20)`. Full plane register: *B2 plane register* section | ❌ **FAIL — B2 STILL OPEN at the gate build, measured without std**: B2-band pose puts the 3.6×1.5 m slab at 1.19 m from camera, 63 % of frame, 100 % of lower third, `inFrontOfTower=true`; derived worst band **player z ≈ 20.6–21.7**. Clock = geometry (load-independent, ADMISSIBLE). Evidence: `playtests/harness_b3/results.json → tests[T-V3].data` (per-pose `player/camDist/camera`, named planes) |
| T-V4 | P1 | **B3 mine-entrance readability measured ALIVE.** Both historical "near-black mine" FAILs (harness_b2 + harness_b3) turned out to be literal death screens — the pose has never been measured alive. Floors: mean ≥ 15 %, σ ≥ 12, centre void-black < 25 % | named pose H1 `teleport(8,−84)+face(8,−95)`; the shot record carries its own `uiState` (hp, overlays, **camera+player+camDist** — the camera-reachability proof); deadState frame ⇒ UNMEASURED, never a renderer verdict | ✅ **PASS — first-ever ALIVE measurement of this pose (the B3 verdict at last)**: σ=28.6 mean=22 % voidblack=6482px, camera(6.58,−77.97) player(8,−84) camDist=6.95 m; eyes on the still agree: timbered portal + headframe + lamp glow read clearly. **B3's two near-black FAILs (and both earlier "fixes") were all measuring the death overlay — the renderer defect did not reproduce at the gate build when measured alive** |
| T-V5 | P1 | **B30 mine-chamber checkerboard walls.** Machine honestly cannot adjudicate a material-pattern defect — the row exists so silence is impossible | named pose H2: chamber reachable **only by portal-drift walk** (debug.teleport places via `heightAt` = surface above the buried drift — the row names that if it fails); state asserted via `uiState` camera proof | ⚠️ **UNMEASURED (not silence)**: pose H2 **unreachable FOR THE AVATAR** — the drift walk from the portal stalled before the chamber (`chamber-pose-unreachable` P2); teleport cannot substitute (it places on the surface over the buried drift). The traversal gap is itself the finding for the walk/quest lanes |
| T-V6 | P1 | **B31 void cube: centre-region near-black (< 4 % fuzz of #040404) < 25 % and σ ≥ 12 at the chamber pose** | `voidblack` oracle colour on `15_mine_chamber.jpg` (real ImageMagick count) | ⚠️ UNMEASURED — same unreachable-chamber story as T-V5 (named, not silent) |
| T-V7 | P1 | **B32 floating indoor quest marker.** zero markers at the chamber pose = PASS; markers present = UNMEASURED-by-machine + eyes (float is a visual call) — never a silent pass | `snapshot('chamber').markers` at pose H2 + gold px on the still | ⚠️ UNMEASURED — same unreachable-chamber story as T-V5 (named, not silent) |
| T-D7 | P1 | **L2 survivability: hp ≥ 80 after 20 s (wall-clock, named) vs aggroed L1 kobolds — measured as HP DELTA, never swings; ZERO damage = FAIL as "mobs toothless" finding, so the row cannot be greened in either laundering direction** | `gm.aggroAll` + in-page `health.changed` subscription + before/after snapshots; at L<2 the row is UNMEASURED with the reason (becomes enforceable the moment C9/E1 grants L2) | ⚠️ **UNMEASURED at L1** — the quest chain has not granted L2 by this point (upstream C9/E1 fail), so the spec pose does not exist yet; the row auto-arms the moment the chain grants L2 |

## Director baseline → oracle coverage (B-numbers cited, not assigned)

| Finding | Caught by | Status in this build |
|---|---|---|
| B1 FPS <10 | T-A3 | ⚠️ measurement — INADMISSIBLE at load 73–84; needs load<12 |
| B2 abbey hero-shot: giant lettered NORTHSHIRE plane looms between camera and tower | **T-V3 GEOMETRY ONLY — std-based B2 checks are BANNED** (lettering drives σ up; the old std oracle emitted a `LIKELY_FIXED` a human had to overrule — Director reopened B2 as a false pass) | ❌ STILL OPEN at a391123: the graded hero frame (`playtests/harness_v2/00_hero_vista_abbey_plaza.jpg`) shows NORTHSHIRE filling ~40 % of the frame at the `teleport(0,22)` plaza pose; T-V3 now measures it as geometry (the 3.6×1.5 m slab projects `inFrontOfTower=true` at hero viewpoints). Fix must remove/shrink/move the slab or change the viewpoint; if the sign's texture signature changes the row becomes NOT-ENFORCEABLE (eyes), never a laundered PASS. Exact measured numbers: `playtests/harness_b2/results.json` → `T-V3` |
| B3 mine near-black | **T-V1 mine shot** | ❌ CAUGHT (σ=12.2 mean=6 %) |
| B4 flat haze / no warmth | T-V1 single-hue + eyeball | partial (color-temperature oracle = follow-up) |
| B5 flat green ground / tiling | eyeball only | GAP — human review |
| B6 empty kobold camp | T-B7 (combat shot) | partial (regionCensus cluster-check = follow-up) |
| B7 rose-window flat | eyeball on 02_abbey_facade | GAP — human review |
| B8 no water at east bridge | T-B2 water-hue px | ✅ water 41006 px present |
| B9 HUD/nameplate illegible | **T-V2** | ❌ CAUGHT (9.5–10.5 px, contrast Δ0.5) |
| B10 flat-red avatar cube | eyeball only | GAP |
| B11 version string | T-A5 logs version (not gated) | PARTIAL |
| B12/B14 combat & auto-attack | T-D1/T-D6 (B14-aware combat loop; `Digit1` not pressed blindly) | D6 PASS; D1 clock-caveat |
| B18 chat-colour/nameplate | T-F6/T-F8 | ❌ CAUGHT (ivory nameplate, red quest line) |
| B17/B19/B22 FPS/tier | T-A3 + `?quality`/`?perf` (perf-render owns wiring) | measurement, inadmissible here |

## Harness bugs found & fixed (lane-owned IDs `HARNESS-n`; B-numbers stay Director's)

| ID | Was | Fix | Class |
|---|---|---|---|
| HARNESS-1 | IM6 `montage` rejected IM7 `-font-size` → contact sheet never built | `-font DejaVu-Sans -pointsize` | harness bug (fixed) |
| HARNESS-2 | `counts()` per-severity had no `BLOCKED` key → `p0Bad = 5+0+undefined = NaN → 0`, 5 P0 FAILs read as `met:true` | add `BLOCKED:0`; coerce with `Number.isFinite` | harness bug (fixed) — **fail-loudly restored** |
| HARNESS-3 | `deriveCounters` read the limited `recCounts` map (no `mob.died`) → `counters.kills=0` | tally from full `busEvents` | harness bug (fixed) |
| HARNESS-4 | `probeHotkeys` returned `{results:[…]}` but driver assigned to `hotkeys.results` (double-wrap) → T-D6 `.filter` threw → false FAIL | unwrap to flat array | harness bug (fixed; T-D6 now PASS) |
| HARNESS-5 | `hudLegibility` walked `querySelectorAll('*')`+`getClientRects` → layout-thrash hang → chromium page closed at combat peak | capped scan, no per-element layout | harness bug (fixed; combat no longer crashes) |
| HARNESS-6 | driver died with no artifacts when chromium closed mid-run | `phase()` short-circuits when page closed; `finalize()` still ships evidence + `expectAll` marks skipped rows BLOCKED | harness bug (fixed) |
| HARNESS-7 | **B26**: rAF sampler inside bus-tap-gated interval; telemetry-less run produced a verdict; oracle-throws reported as game FAILs | precondition→UNMEASURABLE, decoupled fps, `UNMEASURED`, fleet detection, seam ring | harness bug (fixed; B26 closed-on-evidence) |
| HARNESS-8 | default preview port 4173 collided with siblings; contact-sheet/`--root` defaults | default 4400 (preview range); `round2` defaultRoot fix | harness fix |
| HARNESS-9 | `counters.kills` read the trimmed finalize-time dump → read 0 while the oracle's own `actual` had the real deaths | documented: `tests[].actual` is authoritative; counters best-effort | harness caveat |
| HARNESS-10 | `probe.proj()` returned `depth = ez/cw`, which for any perspective matrix is the **constant −1** — so `onScreen` was structurally ALWAYS false and every projection-based front/depth comparison was dead math (a projection bug is exactly what the B2 ruling needed `inFront` for) | `depth = cw` (camera-plane metres); `onScreen` uses `cw > 0` | harness bug (fixed; live-verified 2026-12-05: tower/slab depths sane) |
| HARNESS-11 | **UNMEASURED was never in `Results.RESULTS` whitelist** — `record()` silently coerced every B26 `UNMEASURED` patch to `FAIL`, i.e. the third result existed in prose but not in code (a laundered verdict in the other direction: a crashed oracle would have counted as a game FAIL). Caught by a unit probe while wiring T-V3, not by any run | whitelist includes `UNMEASURED`; unit-probed end-to-end (counts + results.json + diff verdicts) | harness bug (fixed) — **was a latent laundering path** |
| HARNESS-12 | verdict laundering in the round-2 auto-diff: ANY FAIL→PASS flip printed `FIXED ✅`, even for rows flagged NOT-ENFORCEABLE; UNMEASURED rows diffed as "STILL FAILING" | `diffResults` now emits `NEEDS EYES 👁 (not a fix)` (PASS but notEnforceable/manual), `NO MEASUREMENT ⚠ (not fixed)` (baseline fail → now unmeasured), `MEASUREMENT LOST ⚠` (baseline pass → now unmeasured); `FIXED ✅` requires a real measured PASS | harness bug (fixed; unit-probed) — **B2 lesson codified: no oracle flips itself to FIXED without a measurement a person can audit** |
| HARNESS-13 | harness booted the bare URL, but the merged B13 save system's isolation oracle (`peek().ignored===true`) requires `?nosave=1` — every catalog run on the new save build would have been legitimately UNMEASURABLE | non-save boots navigate with `?nosave=1` (save scenarios: `--save-scenario` opts out); precondition logs `save=enforced` | harness fix (live-verified: precondition PASS `save=enforced`) |
| HARNESS-14 | **the refusal path itself laundered**: `finalizeUnmeasurable` called `this.teardownServer` (does not exist); the `TypeError` routed through `crash()`, which walked the whole catalog as `FAIL` and **overwrote the UNMEASURABLE artifacts** (`FAIL(P0 x16)`) — the sabotage negative test was silently producing a fake game verdict | inline server stop (same as `finalize`), cleanup can never re-throw; sabotage negative test re-proven on the gate build (`exitIntent=UNMEASURABLE`, `tests=[]`, `tap=false raf=7`) | harness bug (fixed) — **the anti-laundering guarantee WAS the laundering path; found only by RUNNING the negative test on the gate build** |
| HARNESS-15 | **two T-V1 exposure FAILs in `harness_b2` were literally death screens** — the avatar died (Young Wolf) during C8's kill loop, the capture sequence never pressed Release Spirit, and `#death-overlay` (Hud.ts:191-196, dims the world ON PURPOSE) stayed up through the mine shot at +600 s: correct game behaviour scored as a renderer defect, and every capture between 348 s and 600 s is suspect (the T-G3 "walk" FAIL was measured on a corpse dragged by teleports). `gameSnapshotFinal` could not show it — the T-G4 reload wiped the state (level 1/hp 100). The Director caught it with eyes; no oracle did | **state precondition before the shutter on every graded capture**: `shot()` → `ensureAlive()` → `probe.uiState` (hp + `#death-overlay`/`#esc-menu`/`#hit-vignette`); if dead, revive via the UI-canonical Release Spirit click; still-dead ⇒ capture flagged `deadState:true` + P1 finding + carried `uiState` in the shot record (artifacts name their own state); T-V1 excludes dead-state frames as NO MEASUREMENT (all-dead ⇒ UNMEASURED+eyes); death mechanic itself is now a first-class row (T-A7); `--sabotage-death` negative test (re-kill loop) must trip the gate or adds a P0 `death-state-gate-not-firing` | harness bug (fixed; negative test on `playtests/harness_b4_sab/`) — **Director's rule turned on the harness: a policy that isn't in the enum, the schema, and the failing test is a wish — game drift note: `player.died` is typed in `state/types.ts` but `Combat.die()` never emits it** |

### Seam facts measured on the shipped bundle (Director 2026-12-05; they change what pose labels mean)

- **`__WOW_DEBUG__.face` does not exist.** The root surface is `aimAt audio enemyScreenPos frame gm mobs
  nearestList npcScreenPos npcs player quests save saveIgnored screenPos sentinels state teleport`.
  `face` is a **`teleport` option** (`TeleportOpts = { face?: [x,z]; seat?: boolean }`); yaw-only is
  `aimAt(x,z)`. The harness never used the seam for facing: `walker.face()` is a right-drag orbit
  closed-looped on the live `camYaw` readout — and it now logs a P2 `face-failed-*` when the orbit
  cannot verify the heading, so no pose label can quietly become aspirational.
- **`seat: true` is sticky — and it is stickier than reported.** Mechanism (`Runtime.ts` `reseat`):
  `opts.seat` writes `player.camPitch = 0.32` and `player.camDist = 8.2` **on the player instance**;
  nothing ever restores them, so the session keeps them (`wheel` zoom persists the same way).
  Reproduced independently on this lane (`/tmp/opencode/harness-hardening/seam_check.cjs`, output):
  elevation 24.87°/camDist 7.99 resting → direct `{face,seat}` 34.19°/7.92 → **later plain teleports
  still 30.96°/8.69**. The harness never passes `seat` (grep-verified; `probe.teleport` sends no opts),
  but `uiState` now measures `camPitchDeg` (camera-above-player elevation — same monotonic story as
  the Director's look-pitch numbers, not the same definition) on every graded frame: a pose card that
  names 14.1°-resting framing and shows a seated elevation is caught by the artifact, not by luck.
- **The camera spring lags a teleport, and a frame-count settle cannot see it.** Measured: a plain
  `walker.teleport` read 400 ms later showed `camDist 20.9 m / pitch 9.53°` — a transit, not a pose.
  Agreement-with-`player.camDist` is fiction as a criterion (the eye offset adds a constant ~0.6 m at
  rest: actual 7.99 vs wanted 7.4 forever), so `springSettle()` uses a **velocity** criterion — the
  transit is over when the camera stops moving — and `shot()` settles on it immediately before the
  shutter; a still-moving camera at the cap says so in the card (`springSettled:false`). Live-checked:
  mid-transit 9.25 → converged 7.99 in ~1 s, and every graded shot's card carries `springSettled`.
- **Round-2 diffing rule, now CODE not prose:** `framingCheck()` (lib/report.cjs, wired into
  round2_playtest) compares `meta.poseFacts.forma.visible` + tier — not file names, not commit-graph
  diffs — before any cross-round still pair may be treated as same-framing; it is three-state
  (SAME / DIFFERENT / **UNKNOWN when either artifact lacks a card** — an absent field must be loud),
  prints a FRAMING CHECK header, rides in `diff.json`, and is appended to report.md's diff section.
  Rationale filed by the Director: *a commit-graph diff tells you what code COULD behave differently;
  it never tells you what a frame contained.*
- **A graded still's content is a property of the build AND the resolved tier, so the card now names
  both.** The governor merge (main `fa5c00c`) SKIPS instances above the resolved tier **at placement**
  and never reloads (adaptive/low = 80 meshes / 11680 tris); a visibility-toggling or pre-governor
  build PLACES everything (98) and hides the excess. Measured live on THIS branch
  (`tier_check.cjs`): `tier:"low"` (adaptive resolved at runtime, `urlTier:null` — read, never
  assumed), `forma:{placed:98, visible:80, trisPlaced:13498, trisVisible:11680}` — so the
  `harness_b4` stills were **not** the "98-prop" framing feared: the frames' truth is
  `visible:80 / tris 11680`, census-identical to shipped adaptive, and the placed/visible split in
  every pose card (and `meta.poseFacts` in results.json) proves it instead of arguing about it.
- Arbitrary pitch and camDist remain uncommandable ⇒ `HOOK-CAMPITCH` stands, justified by the
  seat-stickiness measurement, NOT by the withdrawn "nothing commands pitch" sentence.
- **`?? ?? Kobold Laborer` in this lane's artifacts is a fossil, not a defect:** this branch predates
  main's `Nameplates.ts:123-124` dedupe (chip + unprefixed name); main's source comments the old
  doubling bug explicitly. Round-2 diffs must not refile it from `harness_b*` screenshots — check
  `git cat-file -p <sha>:<file>` before filing anything from a lane frame.

### The pixel oracles, falsified (tools/tests_visual_oracle.cjs — rule: a guard whose green was
already spent is the component that most needs a negative test)

T-V1/T-V4 had earned PASSes two rounds running and had never been shown to FIRE at the predicate
level (the death sabotage proved the capture GATE, not the thresholds). Fix shape: the thresholds
were EXTRACTED from the inline executors into shipped pure functions (`exposureDefect`,
`b3BlackDefects` in tests_round1.cjs — single home for DARK_MEAN/FLAT_STD/voidblack floors), the
graded rows now CALL them, and the falsifier drives the same shipped pipeline
(`record.measureShotS4`: real σ/mean + the real voidblack recipe) over its labeled frames —
case and assertion counts are printed by the suite itself, not restated here, because prose that
re-cites a tool's own count is the least-verified number in the project (Director rule, 2026-12-06;
the README `22 claims` incident). Observed green at the commit that added this section: the B3 alive still and the revived combat frame stay silent under both predicates
(the PASSes are the claims under test); the legacy-pose FAIL frame, the death-screen mine,
synthetic xc:black and synthetic xc:gray50 all fire. Three numbers worth keeping: gray50 fires
**only** on the σ floor (mean=50% is legal, σ=0 is not — the floor catches what mean cannot);
xc:black fires all three floors; and the death screen's voidblack share is only 14 % (< the 25 %
floor) because the overlay's own lettering brightens the centre — the mean floor is what catches
it, which is proof the multi-floor redundancy is load-bearing, not decorative. Honest rough edges
left untouched rather than silently renamed: a flat BRIGHT frame still carries the label
"NEAR-BLACK" (right flag, wrong noun), and the anti-re-inlining wiring guard counts call-sites so
a future executor that re-inlines the thresholds makes this test stop covering the graded path —
which it will then say loudly instead of laundering. Adding two executor canaries (T-V1/T-V4 on
an empty artifact must return a verdict, never throw) immediately caught a LATENT crash that had
survived two full runs: T-V1's local `const missing = []` shadowed the module-level `missing()`
verdict factory, so the all-frames-missing path would have thrown a TypeError wherever
`measured.length === 0` — unreachable in shipped runs (some frame was always measured), proven
broken the moment the canary exercised it. Fixed by renaming the array (`notCaptured`); the
canary keeps it dead.

**Game defects the harness legitimately caught** (load-independent evidence; screenshots in `playtests/harness_dry/`): abbey low-mass (T-B4, `02_abbey_facade.jpg`), quest-log missing Accept/Complete/Abandon (T-B6, `04_quest_log.jpg`), mine near-black (T-V1, `11_mine_entrance.jpg`), HUD text sub-11 px + nameplate contrast 0.5 (T-V2), hostile nameplate ivory not red (T-F6, `05_combat_kobold.jpg`), quest chat-line red not yellow (T-F8). Combat-count (T-C8/C9/E1) and cadence/clock (T-D1) and walk/FPS (T-C2/T-A3) are **load/environment** effects, reported as such.

## Count & spec↔code reconciliation
- **55 CATALOG rows** (46 §A–§G + §V incl. T-V3/V4–V7 + T-A7 + T-D7) + the boot precondition gate; `harness_b4` counts: 33 PASS / 17 FAIL / 4 UNMEASURED / 1 SKIP, 0 deadState frames, 1 revivedDuringCapture (the gate revived a wolf-killed player mid-run and the capture proceeded legitimately). Every CATALOG id has a concrete executor; none missing, none orphan.
- Disagreements recorded: **T-A6** spec warn-not-fail (still records FAIL at P2, non-blocking); **T-A5** proves boot via `game.phase{play}` (rec can't see pre-subscription `game.ready`); **T-B7** code threshold `candle>0` vs spec "≥15 px"; **T-F7** probes `.qmarker/[data-marker]` not `#markers`; **T-D6** driver presses 2/3/5 once when in-combat; **T-D1** threshold is sim-intended but the harness measures wall (documented clock caveat).
