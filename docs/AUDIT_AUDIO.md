# AUDIO QA AUDIT — AR1 (read-only)

- **Scope:** merged procedural `AudioEngine` (343 L) + `SfxBank` (265 L), cue coverage vs `docs/references/clips/NOTES_CLIPS_C.md` §4 16-cue synthesis table + `docs/LORE_AND_REFERENCES.md` §9. `docs/references/NOTES_AUDIO_PARAMS.md` **does not exist** (cancelled) → §4 table is the sole spec.
- **Commit audited:** `7b55146` @ main (`dist/` built 17:30, fresh vs src).
- **Live probe:** probe served at `http://127.0.0.1:4179/` (pre-existing vite preview from a parallel session; my own static server failed to bind and died — nothing left running). Playwright-core + `/usr/bin/chromium`, WebGL2 SwiftShader. Real click gesture on BootCard, then `window.__game.bus.emit('sfx',…)` for **35 cue names** (34 in the `SfxName` union + 1 unknown) in both `?headless=1` and full modes, with `AudioContext`/factory instrumentation. Artifacts: `/tmp/opencode/audio_qa/probe_report.json`, `A1_headless_no_gesture.jpg`, `B1_bootcard.jpg`, `B2_post_gesture.jpg`, `B3_after_cue_barrage.jpg`. Runtime ≈ 3 min.
- **Verdict:** no P0s. Engine is safe and alive; the gaps are coverage/fidelity, not stability.

---

## 1. Live probe results (genuine, measured)

| Test | Result |
|---|---|
| `?headless=1`, no gesture, 35 cue emits | **35/35 ok, 0 AudioContexts created, 0 nodes created, 0 console/page errors** — headless path is airtight |
| Real gesture ("Click to begin") | ctx created, `state: running`, 44100 Hz ✓ (autoplay gate works) |
| boot cue ordering | `boot` emit t=5754.2 ms **<** ctx creation t=5813.8 ms → **boot cue is always swallowed** (see D3) |
| Music scheduler churn (10 s, no input) | 47 osc + 32 gain + 3 filter / ~3 bars ≈ 16 nodes/bar — modest, finite |
| 35-cue barrage (gesture mode, 220 ms apart) | **0 throws**; 34/35 cues create nodes (audible); **1 silent: `quest_log_open` (0 nodes)** |
| 6-concurrent loud burst (shout+hit_taken+bell_toll+levelup+charge+coins) | 0 errors; compressor holds; game HUD/chat visually intact (B3 screenshot — full game playable after 41 events) |
| Node-settle leak smoke (4 s post-burst) | created 261 osc / **live 18** (just the persistent beds+pad), src 59/2 → returns to baseline, **no hard leak** |
| Console / page errors, entire session | **0** |

Node-count-per-cue table (probe): swing 2, swing_crit 4, hit_flesh 4, hit_taken 4, clang 6, wolf_bark 12, wolf_bite 4, wolf_yelp 4, kobold_squeak 6, defias_grunt 4, mob_death ~4, shout/charge/rend/heal ~4, levelup 26, levelup_soft 2, quest_accept 34, quest_turnin 40, coins 28, objective_ting 4, error 4, window_open/close 4, bag_rustle/open 2, map_open 4, page_turn 2, loot_pickup 12, boot 6, death 4, target_lock 2, bell_toll 4, quest_fanfare 26, **quest_log_open 0 ← dead**.

---

## 2. CUE COVERAGE MATRIX

Sources: spec = NOTES_CLIPS_C §4 table (16 rows) + LORE §9. "Emitted?" = grep of `bus.emit('sfx'…)` / `emitSfx(…)` across src.

### 2a. Spec §4 rows

| # | Cue | Spec-required | Implemented | Emitted from gameplay? | Audible? |
|---|---|---|---|---|---|
| 1 | Zone pad (valley) | 3× detuned saws D3/D4/A4, 55–65 BPM, lp+LFO, 0.6 s delay + chorus | ✅ pad `AudioEngine.ts:257-277` (6 saws ±7¢, LFO-less filter sweep); ❌ **no delay/chorus** (probe: delay/conv created = 0); ⚠️ **BPM=72** vs 60–70 anchor (`AudioEngine.ts:7`) | always-on after gesture | ✅ (harmonically close, drier than spec) |
| 2 | Zone melody (harp arp + lead) | triangle lead + harp arp every beat, 8-bar phrase, wistful bVI, pan L | ✅ `scheduleBar` arp 6 plucks/bar + answering horn `AudioEngine.ts:289-313`; ❌ pan; bVI absent | always-on | ✅ |
| 3 | Abbey interior | 4 sine choir voices +vibrato ±4¢ + air noise, convolver RT60 2.5 s, **hourly bell** | ⚠️ partial: 3 plain sines `AudioEngine.ts:196-204`, **no vibrato/air/convolver**; bell exists but only on one quest turn-in (`AudioEngine.ts:52`) — no hour toll | proximity fade <13 m of north door ✅ `AudioEngine.ts:132-135` | ✅ weak |
| 4 | Wind / birds / river beds (+LORE vineyard trellis creak) | wind bp400–900 LFO; birds **2–3 motifs**, 6–14 s; river by proximity; **vineyard creak**; mine picks = metallic clinks | ✅ wind LFO `AudioEngine.ts:167-179`, birds 6–14 s `:145-150` (1 motif family, 2.0–3.3 kHz vs spec 2.8–4.2), river `distToRiver` `:124-128`, pick strikes `:137-142` (noise sweep, not 3-sine clink 2100/3170/4460); ❌ **vineyard creak missing entirely** | automatic | ✅ partial |
| 5 | Sword swing | bp2.4k→800 whoosh + comb ring + **±8 % pitch per swing** | ✅ `Sfx.ts:93-95` ❌ no ring tail, ❌ **identical every swing** (fatigue) | ✅ `Combat.ts:422` | ✅ |
| 6 | Sword hit (flesh) | 90→55 Hz thud + squelch, **−6 dB under swing** | ✅ `Sfx.ts:100-103` but **peak 0.30 > swing 0.22** (inverted mix priority) | ⚠️ **only on mob→player swings** (`Enemy.ts:258`); player hits `Combat.ts:423` produce **no impact earcon** | ⚠️ mis-targeted |
| 7 | Wolf bark-yip | 2 saws, **60 ms gap**, pup +5 st; "bark, not howl" | ✅ `Sfx.ts:113-120` (190 ms gap, no pup variant) | ⚠️ **DOUBLE-FIRED**: `AudioEngine.ts:53` (bus `mob.aggro`) **and** `Enemy.ts:321` via `spawns.ts:92,100 aggroSfx:'wolf_bark'` — two identical barks at t=0 every wolf aggro | ✅ too loud |
| 8 | Kobold squeak | FM carrier1100; flee = **3 rising yips**; work-pick clink | ⚠️ `Sfx.ts:129-133` (2 sines + bp noise, not FM); flee = 1 squeak | ✅ aggro (`spawns.ts:65,73,84`) + flee `Enemy.ts:363` | ✅ |
| 9 | Defias grunt | saw130→95 + distortion | ⚠️ `Sfx.ts:134-137`, no waveshaper | ✅ `spawns.ts:111,122 aggroSfx:'defias_grunt'` | ✅ |
| 10 | Quest accept harp gliss | 14 plucks 18 ms apart, swell to catch, last +30 % brighter — model on PD clip tail | ✅ **faithful** `Sfx.ts:173-186` (16 plucks 17 ms, envelope swell, +octave tail partial, ~0.28 s) | ✅ `QuestSystem.ts:153` | ✅ best-in-class |
| 11 | Quest turn-in | **2 bells** partials (1, 2.76, 5.4) @880/1108 + 7-coin pan-scatter | ⚠️ 2 plain triangle plucks `Sfx.ts:187-191` (no inharmonic bell partials) + 9 coins, mono | ✅ `QuestSystem.ts:176,253,408` | ✅ (bell character weak) |
| 12 | Objective ✔ ting | ~**−12 dB**, never louder than turn-in | ⚠️ `Sfx.ts:198-201` peak 0.13 == turn-in pluck 0.13 | ✅ `QuestSystem.ts:225` | ✅ (mix spec broken) |
| 13 | Level-up fanfare | 3-note brass D4→F#4→A4 +8vb, 12-sine shimmer, ~2.8 s | ✅ `Sfx.ts:157-169` (4 notes one octave up, noise shimmer) | ✅ `LevelUpFx.ts:48` | ✅ |
| 14 | Error thud | triangle 160→120, dry | ✅ sine 170→120 `Sfx.ts:202-205` | ✅ bag-full `Loot.ts:123`, unusable ability `Combat.ts:533` | ✅ |
| 15 | Bag open | **6× 30 ms crinkle bursts**, hp 1200 | ⚠️ single 340 ms bp sweep `Sfx.ts:214-219` | ✅ `Loot.ts:129,230` | ✅ (wrong character) |
| 16 | UI hover/click | sine 880 / square 660 for quest-dialog buttons | ❌ **not implemented**; no hover anywhere | — | ❌ |

### 2b. Bank cues beyond the spec table (`Sfx.ts:8-14`, 34 names)

| Cue | Implemented | Emitted? | Audible? |
|---|---|---|---|
| `clang` | ✅ `Sfx.ts:108-112` | ❌ **never** (no miss/guard event exists) | ❌ dead cue |
| `boot` | ✅ `Sfx.ts:223-227` | ⚠️ emitted `BootCard.ts:56` **before** `enableFromGesture()` at `:58` — ctx is null, always swallowed (probe-confirmed) | ❌ never heard |
| `death` / `target_lock` / `charge` / `rend` / `heal` / `shout` / `mob_death` / `wolf_yelp` / `hit_taken` / `swing_crit` | ✅ | ✅ `Combat.ts:460,234,556,579,589`; `Enemy.ts:446,381,258`; `Combat.ts:422` | ✅ |
| `shout` (player `intimidating_shout` ability) | ✅ | ❌ ability case `Combat.ts:566-573` **emits no sfx** — only mob fear-alert (`Enemy.ts:446`) uses it | ⚠️ mob-only |
| `levelup_soft` | ✅ | ⚠️ **double**: `Combat.ts:481` emits `death.released` → `AudioEngine.ts:56` plays it, **and** `Combat.ts:484` emits it directly — two plucks at once on Release Spirit | ✅×2 |
| `bell_toll` | ✅ FM bell `Sfx.ts:235-252` | ✅ only for `grape_manifest` turn-in (`AudioEngine.ts:52`) | ✅ |
| `quest_fanfare` / `coins` / `loot_pickup` / `objective_ting` / `error` / window/bag/map/page cues / `map_open` | ✅ | ✅ `QuestSystem.ts:424` end-card; `Loot.ts:152-230`; `Dialogue.ts`; `Hud.ts:436,443`; `Chat.ts`; `BigMap.ts:63`; `QuestLog.ts:88` | ✅ |
| **`quest_log_open`** (not in union) | ❌ falls to `default: break` | emitted `QuestLog.ts:54` | ❌ **silent** (probe: 0 nodes) — opening the quest log has no earcon |

**Coverage:** bank implements **34/34 = 100 %**; actually emitted 33/34 = 97 % (`clang` never; `boot` swallowed ⇒ **94 % audible**). Spec §4: **8/16 full, 6/16 partial, 2/16 missing ⇒ 50 % strict / ≈69 % weighted**. Combined live-heard coverage of the 16-cue spec table: **87.5 % (14/16 at least present, 8 faithful)**.

---

## 3. Headless / autoplay safety (verdict: STRONG)

- `AudioContext` constructed **only** inside `enableFromGesture()` (`AudioEngine.ts:60-95`), called from the BootCard click (`BootCard.ts:58`). Probe phase A: `?headless=1` + 35 emits ⇒ **0 contexts, 0 nodes, 0 errors**. `?headless=1` additionally skips beds + music ramp (`AudioEngine.ts:87-91`) while keeping the bus API live.
- `void this.ctx.resume()` (`:86`) — works (state `running` after gesture) but a rejected resume would be an unobserved promise rejection (P2).
- Whole enable path is `try/catch → ctx=null` (`:92-94`); `update()` early-returns on null ctx (`:109`); `sfx()` never throws (probe 35/35).
- Nit: dead branch `sfx()` `:333-336` (`if(!enabled) return; return;`); duplicated headless truth — `Game.headless` field (`Game.ts:21`) appears **unused** while `isHeadless()` (`Runtime.ts:128`) re-parses the URL.

## 4. Runtime hazards (measured + read)

1. **No node leak** — every voice is a bounded `start(t)/stop(t+d)` one-shot; ended sources self-dispose. Probe settle: 261 osc created → 18 live (= wind+LFO+3 choir+river+held pad). The `!disconnect()` worry is **not** real under WebAudio GC semantics.
2. **P1 — scheduler catch-up burst:** `AudioEngine.ts:113-119` clamps `nextBar` only at `=== 0`. On tab-background (rAF throttled), `nextBar` falls behind `currentTime`; on return, bars with past `t` fire back-to-back at one-bar-per-frame until caught up → a cacophonous stack of overlapping bars. One-line clamp fix.
3. **P2 — per-frame automation spam:** `update()` calls `setTargetAtTime` ×3 **every frame** (`:127,130,134` ≈ 180 events/s), and `windGain` is re-targeted to a hard-coded 0.12 forever (`:129-131`) — wasteful and locks out any dynamic wind.
4. **P2 — shared noise cache** keyed on last-built sampleRate (`Sfx.ts:16-33`) is fine for one context, would thrash across contexts (theoretical).

## 5. Mix

- Bus topology: `master(0.9) → compressor(−16 dB, 3.4:1) → out`; `musicBus(0.5)`, `ambBus(0.85)`; **SfxBank wired straight to master** (`AudioEngine.ts:85`) — no dedicated sfx bus ⇒ no sfx volume control, no ducking, no pan (all mono; spec wanted coin pan-scatter + harp L).
- **Level inversion:** LORE/spec mix ladder says ambience ≈ −20 dB vs music ≈ −14 LUFS; code has **ambBus 0.85 > musicBus 0.5** — river+wind+bird can sit above the theme.
- **No combat layer / no crossfade at all:** nothing subscribes to `combat.fight`; §4 zone-pad row and LORE §9 "Fade cross: valley ↔ abbey interior" are unimplemented (only the choir bed proximity fade exists; the pastoral loop keeps swinging inside the abbey).
- Clipping risk: low — compressor absorbed a 6-cue simultaneous burst with zero errors. `objective_ting` at peak 0.13 equals turn-in (spec: must be ~−12 dB below it).

## 6. Defect list (severity-ranked)

| ID | Sev | Defect | File:line |
|---|---|---|---|
| A1 | **P1** | Wolf aggro plays `wolf_bark` **twice simultaneously** (AudioEngine bus handler + aggroSfx data path) — 2× amplitude, comb filtering on the game's signature earcon | `AudioEngine.ts:53` × `Enemy.ts:321` (`spawns.ts:92,100`) |
| A2 | **P1** | Release Spirit plays `levelup_soft` twice (bus `death.released` handler + direct emit) | `AudioEngine.ts:56` × `Combat.ts:484` |
| A3 | **P1** | `boot` cue can never sound — emitted 60 ms before the context exists (probe-measured 5754.2 vs 5813.8) | `BootCard.ts:56→58` (fixable inside AudioEngine via pre-enable queue) |
| A4 | **P1** | `quest_log_open` emitted but unimplemented → silent quest-log open; also reveals the `as SfxName` cast (`AudioEngine.ts:51`) silently swallows unknown names | `QuestLog.ts:54`, `AudioEngine.ts:51`, `Sfx.ts:253` |
| A5 | **P1** | Player auto-attack has **no impact earcon** — only a whoosh; spec "Sword hit (flesh)" row is wired to mob swings only | `Combat.ts:422-423` (spec row 6) |
| A6 | **P1** | `intimidating_shout` (an ability key 1–6) fires **no sfx** though `shout` is in the bank | `Combat.ts:566-573` |
| A7 | **P1** | Backgrounded-tab music catch-up burst (no `nextBar` drift clamp) | `AudioEngine.ts:113-119` |
| A8 | P2 | `clang` implemented but never emitted (no miss/parry event) — dead cue | `Sfx.ts:108-112` |
| A9 | P2 | `heroic_strike` plays `swing` on activation *and* the empowered swing plays it again → doubled whoosh | `Combat.ts:563` + `:422` |
| A10 | P2 | Music/ambience bus levels inverted vs LORE ladder; no sfx bus; zero stereo | `AudioEngine.ts:78-85` |
| A11 | P2 | No valley↔abbey music crossfade, no combat layer | (missing feature) |
| A12 | P2 | Abbey choir 3 sines, no vibrato/air/convolver; bell_toll only for `grape_manifest`, no hour toll; probe confirms 0 delay/convolver nodes ever created (spec rows 1,3) | `AudioEngine.ts:192-205,52` |
| A13 | P2 | BPM 72 vs spec 60–70 | `AudioEngine.ts:7` |
| A14 | P2 | Turn-in "bells" are plain triangle plucks, lack inharmonic (1, 2.76, 5.4) partial character | `Sfx.ts:187-191` |
| A15 | P2 | `objective_ting` as loud as turn-in (spec: −12 dB below) | `Sfx.ts:198-201` |
| A16 | P2 | Swing identical every time (spec: ±8 % pitch + comb ring) — repetition fatigue | `Sfx.ts:93-95` |
| A17 | P2 | Bag open = single sweep, not spec 6× hp crinkle bursts; bird freq band low; pick = noise not metallic clink; no vineyard trellis creak bed (LORE §9); no UI hover click (spec row 16) | `Sfx.ts:214-219`, `AudioEngine.ts:207-247` |
| A18 | P2 | Per-frame `setTargetAtTime` spam + constant wind re-set | `AudioEngine.ts:124-135` |
| A19 | P2 | `void ctx.resume()` unobserved rejection; dead branch in `sfx()`; duplicate headless source of truth (`Game.ts:21` unused) | `AudioEngine.ts:86,333-336` |

No P0s: zero crashes, zero leaks, zero console errors across all probe phases.

## 7. Ranked fix list — Phase-5 audio implementer (owner: `src/audio/**`)

1. **Delete the `mob.aggro` wolf handler** (`AudioEngine.ts:53`) — data-driven `aggroSfx` already covers wolf/kobold/defias. (A1)
2. **Delete the `death.released` handler** (`AudioEngine.ts:56`) — Combat already emits `levelup_soft`. (A2)
3. **Pre-gesture cue queue:** buffer up to 8 names in `sfx()` while ctx is null, flush on `enableFromGesture()` — makes `boot` audible without touching BootCard. (A3)
4. **Alias unknown names instead of silence:** map `quest_log_open→window_open` in `sfx()` + `console.warn` unknown cue names once. (A4)
5. **Drift clamp:** `if (this.nextBar < ctx.currentTime) this.nextBar = ctx.currentTime + 0.2;` before `scheduleBar`. (A7)
6. **Mix rebalance:** `ambBus 0.85→0.55`, `musicBus 0.5→0.65`; insert a `sfxBus` (gain 0.9, StereoPanner for coins/harp/birds) between SfxBank and master; drop `objective_ting` peaks to 0.06/0.04. (A10, A15)
7. **Swing variance:** ±8 % random detune per swing + a shared 3 kHz feedback-delay tap (0.6 s fb .25) reused by pad & swing — this also satisfies spec FX columns cheaply. (A16, spec rows 1/5)
8. **True bells:** in `quest_turnin`, stack partials (1, 2.76, 5.4) at 880/1108 Hz, 150 ms apart; coin cascade panned ±0.6. (A14)
9. **Abbey interior v2:** 4 sine voices with ±4¢ vibrato LFOs + pink-noise air layer; small procedural ConvolverNode (generated noise-decay IR, RT60 2.5 s) as send; add an hour-toll timer (~every 4 min near the abbey). (A12)
10. **Tempo:** `BPM 72→66` (inside 60–70 anchor). (A13)
11. **Texture fixes:** bag_open = 6× 30 ms hp-1200 crinkle bursts; birds base band → 2.8–4.2 kHz; mine pick = 3 sines 2100/3170/4460 60 ms decay; add vineyard proximity creak bed (creak = slow-rising bp noise ~300–600 Hz, gain by distance to `LANDMARKS.vineyard*`). (A17)
12. **Hygiene:** throttle ambience automation to ≤4 Hz (or write only on Δ>0.01); delete dead `sfx()` branch; `ctx.resume().catch(()=>{})`; single `isHeadless()` source of truth. (A18, A19)
13. **Cross-file asks for the orchestrator (outside owner scope, each 1 line):** emit `hit_flesh` on player-swing connect (`Combat.ts:423` path); `emitSfx('shout')` in `intimidating_shout` (`Combat.ts:570`); remove `emitSfx('swing')` at `Combat.ts:563`; swap `BootCard.ts:56/58` order if fix 3 is rejected. (A5, A6, A9, A3-alt)

## 8. Good — protect these

- **Gesture gate + headless path**: probe-verified 0 contexts / 0 nodes / 0 errors before any click; playtests can never crash the audio engine. Keep the `try/catch → ctx=null` shield and `update()` null-guard exactly as-is.
- **`quest_accept` harp gliss** (`Sfx.ts:173-186`): the faithful child of the PD clip analysis (16 plucks, tail "catch", +octave brighter tail) — matches NOTES_CLIPS_C §4 clip notes precisely; do not rewrite.
- **Originality/IP hygiene:** D-major 4-bar loop + pentatonic horn are original designs in the right spirit (key/tempo/instrumentation), honoring §5 "do not sample Blizzard".
- **Bounded one-shots**: every voice self-GCs (261→18 live measured) — no disconnect bookkeeping needed; don't add persistent nodes casually.
- **Bus-decoupled API** (`bus.emit('sfx')`): emitters never touch the engine; `sfx()` is non-throwing (35/35 probe). Keep any future cue as a name string, not an import.
- **rAF lookahead scheduling** (0.6 s window) instead of `setInterval` — sample-accurate; keep, just add the drift clamp.
- **Compressor master safety net** — survived a 6-cue peak burst clean.
- Shared pink-noise buffer built once (`Sfx.ts:16-33`) — cheap and effective.

---

**Coverage summary:** SfxBank implementation **34/34 (100 %)** · emitted-from-gameplay **33/34 (97 %)** · audibly reachable **32/34 (94 %)** · spec §4 16-cue table **8 full / 6 partial / 2 missing ≈ 69 % weighted** · runtime probe **35/35 cue emits pass, 0 exceptions, 0 console/page errors, 0 leaks**.
