# QA Defects — Interim Wave (measured evidence)

Companion to `docs/QA_FLEET_INTERIM.md`. Every row here is a **measurement with an artifact**, not an
impression. `B<n>` references are canonical (`docs/BASELINE_DIRECTOR_CHECK.md`, Director-assigned only);
genuinely-new items were **candidates described in one line** for the Director to number, never
self-numbered. **He has since assigned them** (`docs/REVIEW_ROUND_1.md` §4 on `main`): **B28** negative
`game.time` seed · **B29** corpse loot emits no `loot.acquired` · **B30** mine checkerboard ·
**B31** mine black void cube · **B32** indoor floating quest marker · **B33** the shared polka-dot ground
artefact. This file keeps its Round-1 measurements frozen and only relabels those references; the
`df5088e` re-measurement of all of them lives in **`docs/QA_SMOKE_DF5088E.md`**. Fleet bugs are kept in `QA_FLEET_INTERIM.md` §5 under `FLEET-*` and are **not** game defects.

Attribution legend: **game** = the shipped code is wrong · **fleet** = my harness/sandbox failed ·
**harness** = an oracle/contract measurement problem.

---

## 1. Baseline defects re-measured at the frozen SHA

### B3 — Echo Ridge Mine interior is still effectively black · severity **P1** · attribution **game**
- **Measured:** mean luminance **23.4 → 27.0 / 255** (`e1d91d2` → `ffd78fc`), detail **std 23.3 → 19.0**.
  So +15.7 % brightness and **−18 % local contrast**: the interior got marginally less dark and *less* readable.
- **Verdict:** NOT fixed for the complaint that started it. W1b's mine work (atlas-UV root fix, timber
  portal) is visible as texture correctness, but nothing raised interior light or contrast.
- **Evidence:** `playtests/round1_interim/before_e1d91d2/mine_interior/mine_interior.jpg` ↔
  `playtests/round1_interim/after_ffd78fc/mine_interior/mine_interior.jpg`; pair sheet
  `playtests/round1_interim/before_after.jpg` (row 1); `after_ffd78fc/mine_interior/telemetry.json`.
- **Clock:** none (pixel statistics, clock-independent).

### B8 — East bridge still crosses land, not water · severity **P2** · attribution **game**
- **Measured:** per-band blue-minus-green at the crossing = **−0.151 / −0.123 / −0.119** (top/middle/bottom).
  Still water reflecting sky is blue-dominant (`b ≥ g`); all three bands are green-dominant → no waterline.
- **Independent corroboration:** the same metric on the Director's own two bridge captures gives
  −0.068…−0.109 (`director_baseline/04_east_bridge.jpg`) and −0.109…−0.138 (`director_b2fix/04_east_bridge.jpg`).
  Three captures, two authors, same sign and magnitude.
- **Verdict:** OPEN. Heuristic reports `SUSPECTED_B8_PERSISTS`.
- **Evidence:** `playtests/round1_interim/after_ffd78fc/bridge_shot/bridge_water_side.jpg` (+
  `bridge_along.jpg`, `bridge_wide.jpg`), `telemetry.json` → `b8_adjudication`.

### B2 — Abbey hero plane: **my oracle produced a false pass** · severity **P1** · attribution **harness (my oracle) + game (the defect)**
- **What my code claimed:** `b2_adjudication: LIKELY_FIXED` (lower-⅔ detail std 0.159 vs flat threshold 0.075;
  whole-frame white fraction 4.1e-4).
- **What is actually in those frames:** Group B's visual review found the defect **still present** — a giant
  opaque **NORTHSHIRE logo plane standing in the Abbey courtyard, filling the entire lower half** of the
  shipped shot. The heuristic only tests *flatness*, and heavy lettering drives std **up**, so a broken frame
  reads as "carries detail". This is a textbook false pass, and I am publishing the refutation rather than
  the hint.
- **Consequence for the record:** no B2 verdict is issued by this lane at either SHA. The Director closed the
  sign **material** at `ffd78fc` (`Mats.sign` warm-tan multiply); whether the **plane's presence** is
  resolved is a geometry question my pixel statistics cannot settle, and my earlier "consistent with CLOSED"
  wording was unsafe and is withdrawn.
- **Evidence:** `before_e1d91d2/abbey_plaza/*.jpg`, `after_ffd78fc/abbey_plaza/*.jpg` (hero, wide, shipped),
  `telemetry.json` → `b2_adjudication` (**treat as refuted**); `report_interim_b.json`.

### New visual defects observed in the mine chamber at `e1d91d2` — now **B30 / B31 / B32** · attribution **game**
Three findings from Group B's walk-in probe (on foot, `why_the_walk_failed: null`, 6 laborers present) that
B3's luminance measurement does not capture. Submitted unnumbered; the Director has assigned them
**B30** (raw-terrain checkerboard), **B31** (black void cube), **B32** (floating indoor quest marker):
1. *Interior walls render as a **checkerboard of raw terrain tiles*** — atlas/UV correctness did not finish
   the job; evidence `before_e1d91d2/mine_interior/mine_interior.jpg`, `mine_portal_close.jpg`.
2. *A **black void cube** is visible inside the chamber* — an untextured/zero-material box;
   evidence `before_e1d91d2/mine_interior/mine_interior_back.jpg`.
3. *A **floating quest marker** appears indoors with `below_outdoor_surface: false`* — marker projection is
   not occlusion-tested; evidence `before_e1d91d2/mine_interior/mine_interior.jpg`.

### B4 — Atmosphere: warmth confirmed, day/night lever not testable · severity **P2** · attribution **game**
- **Measured:** default and synthetic-day are **identical to 3 s.f.** (mean 60.0/255, R−B **+0.056**);
  synthetic night is **18.7/255** (3.2× darker), R−B +0.006.
- **Reading:** the warm golden key is present (B4's fix holds), and the night path does change the frame.
  But "day" being indistinguishable from default means **there is no day/night control observable at this
  SHA** — consistent with `Sky.setTimeOfDay` still being `fellBackTo: 'ui-veil'` per the seam registry.
- **Evidence:** `after_ffd78fc/lighting_daynight/lighting_default.jpg`, `lighting_synthetic_day.jpg`,
  `lighting_synthetic_night.jpg`.

### B1 / B17 — FPS headroom and governor behaviour · severity **P0 (B1)** · attribution **game**
- **Measured (locked tiers, Daytona sandbox, `wall`-counted rAF, cost = canvas backing store):**
  `full` 0.92 Mpx **1.6 fps** (1.7 fps/Mpx) · `low` 0.67 Mpx **2.4 fps** (3.6) · `minimal` 0.28 Mpx
  **4.0 fps** (**14.3**). All three tiers stayed locked; **no lock leak**.
- **B1 verdict: measured below the ≥10 gate in every tier**, worst at full fidelity. Stated, not softened.
- **B17 verdict:** hysteresis stopped the *cascade* (no flicker, one step per change) but the live governor
  still steps `low → minimal` under genuine SwiftShader load. Locked-tier runs show zero changes.
- **Evidence:** `after_ffd78fc/perf_locked/telemetry.json` (`cost_matrix`, `gates`),
  `after_ffd78fc/perf_tiers/telemetry.json` (`param_effects`, `frame_ms`).

### B9 / B19 — HUD present; negative `game.time` still observable · severity **P2** · attribution **game**
- **Measured:** minimap **77 % opaque, 154 distinct colours, `blank: false`**, mean lum 0.458 → B19's
  blank-disc symptom did **not** reproduce at `ffd78fc`.
- **But:** `game.time` still reads **−0.4285 s** immediately after phase `play`, and the minimap needed
  **4594 ms `wall`** to first paint after the boot card dismissed.
- **Now B28** (Director-assigned; he filed it P2, my measurement suggested P3) — *area core loop seeding —
  `game.time` is negative right after `play` even though `dt` is clamped `>= 0`; the clamp fixes the frame
  delta but not the accumulated seed, so anything that integrates or gates on absolute `game.time` near boot
  still sees a negative value. Evidence: `playtests/round1_interim/after_ffd78fc/hud_suite/telemetry.json`
  (`notes`, `minimap`).*
- **Evidence:** `after_ffd78fc/hud_suite/hud_spawn.jpg`, `hud_questlog.jpg`, `telemetry.json`.

### B12 — Combat pacing is too slow to kill the first mob in play · severity **P1 (confirmed)** · attribution **game**
- **Confirmed, not merely at risk:** Group B's kobold run ended with `kill_method` falling back to
  **`debug gm.killAll`** after **16 500 ms `wall`** in which the player landed only **4 swings at median
  9.5 damage against a 65 HP kobold** (≈38 damage in 16.5 s against 65 HP, with mob damage landing
  meanwhile). Normal play cannot clear the zone's first kill, so the harness had to cheat to finish the
  phase — that is a pacing defect, not a test artifact.
- **Measured at the frozen SHA:** kobold `combat_fps` **4.3 `wall`**, Defias `combat_fps` **2.9 `wall`**;
  swings, hits, crits, aggro line ("You no take candle!") and flee line ("Yiieeeee! Me run!") all recorded
  at `e1d91d2` and re-recorded at `ffd78fc`.
- **The clock trap:** `Game.ts` clamps `dt` at 0.1 s, so wall-clock swing cadence (measured **3879 ms**
  median per swing in wave 1) and the in-game 2.0 s swing timer diverge ~2× at SwiftShader frame rates.
  Both numbers are correct and measure different quantities; **a pacing threshold must name `sim` or `wall`
  or the comparison is meaningless.** This measurement triggered the container-wide clock-naming rule.
- **Evidence:** `after_ffd78fc/kobold/telemetry.json`, `after_ffd78fc/defias_ffd78fc/telemetry.json`,
  `after_ffd78fc/defias_e1d91d2/telemetry.json` (the before/after combat pair), `report_interim_b.json`.

### B18 — Vineyard camp engagement · severity **P2** · attribution **game**
- **Measured:** Defias run reaches `defias_targeted`, `hit_or_swing`, `hostile_aggro_observed` all true,
  with `mid_shows_floater` true. The camp does engage from the measured stand-off.
- **Evidence:** `after_ffd78fc/defias_ffd78fc/defias_vineyard_mid.jpg`, `telemetry.json`.

### B22 — `?quality=low` now actually applies a tier · severity **P2** · attribution **game — FIXED**
- **Measured:** `?quality=low` → `tier_at_boot = low`, `render_scale = 0.85`, backing store **1088×612**;
  `?perf=1` → same tier, backing store **924×520** because World's own `?perf` pixelRatio 0.85 stacks on
  top of the governor's scale. Both knobs now mean something; previously `?quality=low` changed nothing.
- **Side note worth a look:** the two flags produce *different* pixel budgets for the same tier, so
  "low tier" is not one cost. Evidence: `after_ffd78fc/perf_tiers/telemetry.json` → `param_effects`.

### B25 — Lying `loot.acquired`: **my evidence contradicts the over-claim direction** · severity **P1 (as filed)** · attribution **game (open question)**
- **Measured** (`interact_loot_corpse`, `e1d91d2`): **`loot_events: []`** and check `loot_event: false` —
  the bus emitted **no** `loot.acquired` for the corpse interaction. Meanwhile
  `money_copper_increased: true`, `purse_matches_payload: true`, `loot_window_opened: true`, and
  **`bag_before == bag_after == []`**.
- **So:** the bus did not over-claim — there was nothing to over-claim, because the event never fired, and
  the reward surfaced only as money while the bag stayed empty. Two readings are possible and I am not
  going to pick one silently: either corpse loot legitimately grants money only (in which case
  `loot.acquired` is simply not the right event for this interaction), or the loot event is missing from
  this path, which is a bus-coverage gap rather than a lying one.
- **Now B29** (Director-assigned, **P1** — he rated it above my P3/P2 suggestion) — *area loot bus coverage — looting a corpse
  produces money and opens the loot window but emits no `loot.acquired` and adds nothing to the bag; any
  quest or telemetry oracle that waits on that event will stall or silently under-count. Evidence:
  `playtests/round1_interim/before_e1d91d2/loot/telemetry.json` (`loot_events`, `checks`),
  `loot_window.jpg`, `bag_after.jpg`.*
- **Clock:** event presence, clock-independent.

### B27 — Debug contract advertises fields the snapshot does not return · severity **P1** · attribution **game**
- **Measured on the built bundle at `ffd78fc`:** `window.__game.quality = {grass:true, fps:60, lowFx:false,
  tier:"full"}` versus `window.__WOW_DEBUG__.state().quality = {grass:true, lowFx:false}` — **`tier` and
  `fps` absent**, while `src/state/types.ts` declares both.
- **Why it earned P1:** the first version of my own locked-tier scenario trusted the declared contract,
  read `undefined`, and produced a **fabricated "governor leaked through the lock" on all three tiers** —
  a ghost that would have entered Round 1's performance verdict as fact. Fixed by reading the authoritative
  runtime object and emitting the gap as data (`telemetry.contract_gap`).
- **Evidence:** `after_ffd78fc/perf_locked/telemetry.json` → `contract_gap`
  (`contract_tier: "ABSENT"`, `contract_fps: "ABSENT"`).

---

## 2. What is NOT a game defect (attribution kept explicit)

| Observed failure | Class | Why |
|---|---|---|
| `abbey_plaza` emitting `b2_adjudication: LIKELY_FIXED` on frames that contain the NORTHSHIRE plane | **harness** (my oracle) | A std-vs-flatness test cannot see lettering; lettering raises std. The hint is refuted by visual review and no B2 verdict is issued from it. Fixed forward: never one statistic, and label hints as hints. |
| 5 of 9 wave-1 scenarios never rendered | **fleet** | npm `Exit handler never called!` (FLEET-2) + async-delete name conflict (FLEET-3). No game code was reached; no `GAME` verdict is possible for those rows. |
| `hud_suite` / `lighting_daynight` failing 4/4 attempts under the *fixed* installer while `vista` installs in 2.5 s | **fleet** | Per-sandbox-identity npm state. Proven by re-running the same two scenarios under fresh names in wave 3 → **both PASS**. |
| First wave-2 launch missing `?nosave=1` | **fleet** | My change landed in the code path that doesn't run (FLEET-4); wave killed and relaunched. |
| `perf_tiers` reporting `params_the_game_reads = [perf, aa, headless]` | **harness** | `?tier=` demonstrably locks (perf_locked, `tier_lock_flag: true` ×3), so the enumeration is a probe gap in that scenario, not a missing game knob. |
| fps figures measured on this host | **inadmissible** | Load average 69–84; host rates are quoted nowhere in this document. |

---

## 3. Deliverable integrity checks actually run (not assumed)

Performed by `tools/qa/aggregate_interim.py`, which re-derives every claim from bytes on disk rather than
trusting a scenario's own `ok` flag:

- **Video:** `playtests/round1_interim/after_ffd78fc/video_spawn/playtest.mp4` → ffprobe
  **h264 / yuv420p / 1280×720 / 48 frames / 24.0 s**, `du` **1.43 MB** (< 15 MB) ✅.
  Before-half twin: `before_e1d91d2/video_spawn/playtest.mp4` h264/yuv420p, **1.28 MB**, 43 frames, 21.5 s ✅.
- **Stills:** every copied jpg checked `>= 2048 bytes`; no undersized shot in either wave.
- **Contact sheets:** `playtests/round1_interim/contact_sheet.jpg` (16 labelled tiles, 1312×836, 376 KB)
  and `playtests/round1_interim/before_after.jpg` (3 defect pairs, 860×801, 232 KB), both built with an
  explicit `-font DejaVu-Sans` because the container has ImageMagick 6 and no default font path.
- **Teardown:** see `QA_FLEET_INTERIM.md` §6.

---

## 4. Reference note added after the Director's numbering pass

`B33` (the shared polka-dot ground artefact at the Abbey courtyard and the mine yard) is **not**
measured in this file — it was confirmed visually by the Director on his own post-merge shots.
`docs/QA_SMOKE_DF5088E.md` §5.2 records the oracle this lane built for it (`tools/qa/dot_pattern.py`,
self-tested against planted lattices, plus HUD-free `tools/qa/ground_probe.cjs` captures at
`ffd78fc` and `df5088e`), the fact that it **did not** find a periodic lattice in those crops, the
false positive I refused to report because it landed on HUD/sign lettering, a temporal test that
found frame instability but no periodic structure, and the recommended decisive test instead: an
assert on the ground material's texture filtering (`magFilter`/`minFilter`/mipmaps), which is a
mechanism check rather than a periodicity guess.
