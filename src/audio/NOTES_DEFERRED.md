# Audio P1/P2 fix batch — deferred cross-file edits (owner: src/audio/** only)

Implemented here with defensive coverage noted; these one-liners belong to other files'
owners. Once they land, the AudioEngine 80 ms same-cue dedup guard absorbs the duplicate
fire automatically — no audio-side change needed afterwards.

## Cross-file one-liners (from AUDIT_AUDIO §7 item 13)

| ID | File:line | Ask | Current audio-side defense |
|---|---|---|---|
| A5 | `src/combat/Combat.ts` (player swing connect, ~:423 after `RT.enemy.damage`) | `this.emitSfx('hit_flesh')` on player-swing hit | **GV-AUDIOFIX P1-B:** the `combat.hit` listener is DELETED (it fired 5 phantom impacts per Rend tick). `AudioEngine` now plays `hit_flesh` (+0.05 s) on `combat.swing{source:'player',hit}` **only**. If the direct Combat emit lands later, both fire within one frame and the 80 ms dedup collapses them to one. |
| A6 | `src/combat/Combat.ts` `intimidating_shout` case (~:570) | `this.emitSfx('shout')` | **GV-AUDIOFIX P1-A:** the chat-key regex is fixed (`enem(?:y|ies)`), so all three branches (n=0/1/≥2) now match. Still a defense, not the real fix: if the chat strings are ever reworded it silently stops firing. |
| A9 | `src/combat/Combat.ts:590` (heroic_strike activation) | remove `this.emitSfx('swing')` (activation whoosh + empowered swing whoosh = double) | Not audio-fixable: the two swings are >2 s apart, dedup correctly refuses to swallow either. |
| A3-alt | `src/ui/BootCard.ts:56/58` | (optional now) swap `emit('sfx','boot')` after `enableFromGesture()` | Implemented fully audio-side: pre-gesture queue (≤8 cues) flushed on enable — boot is audible without touching BootCard. Swap is now cosmetic, not required. |
| C4 | `src/combat/Combat.ts:707`, `src/entities/Enemy.ts:555`, `src/data/spawns.ts:57` | type the sfx wire `name: SfxName` (+ `import type { SfxName } from '../audio/Sfx'`) | Cross-file. `isSfxName` + alias/warn-once in `emitCue` catches typos at runtime only. |
| C1 | `src/core/Game.ts` — no time-of-day signal | see "Crickets" below | blocks night crickets / any dusk-dawn ambience. |
| C2 | `src/entities/Enemy.ts:258` | mob melee should emit `wolf_bite` for wolves only, not a generic `hit_flesh` that competes with the player's impact in the dedup window | P1-B removed the *engine-side* over-fire; the mob-side emit is still core's line. |
| C6 | a miss/parry gameplay event | gives `clang` a live emit site | `clang` stays banked-and-dead; inventing an emit site is gameplay-owner territory. |

## Audited P2/P2-adjacent items intentionally NOT done (re-audit GV-AUDIOFIX included)

| ID | Item | Why deliberately left |
|---|---|---|
| **Crickets** (spec "night crickets") | **Shipped not at all.** There is no time-of-day signal in core (`Game.ts:100` is seconds-since-boot; `World.ts:83-86` is a fixed sunset `DirectionalLight`; `Sky.ts` only drifts clouds), and a dusk-free cricket bed chirping at high noon reads as broken. Gating it on a *real* proximity (farmPlots/vineyard grass edge) would still chirp at noon, so it is not an honest substitute for `night`. Needs hook **C1**; when `night` exists the bed is ~5 one-shot nodes (`cricket()`), zero cost while `night === 0`. |
| River deltas (re-audit P2-H(4)) | `1−d/34 → 1−d/25` + a −3 dB music duck above gain 0.6 | A spec delta on a bed that **already exists**, owned by `NOTES_WATER_BRIDGES.md`; narrowing the band changes what that owner's notes assert. Not a missing bed, so out of this task's mandate. |
| P2-G pup bark | `spawns.ts:57/103` `aggroSfx?: SfxName` + `wolf_bark_pup` | Touches `src/data/spawns.ts` (orchestrator-owned data) — outside the `src/audio/**` edit fence of this task. The bank is ready: the pup variant is the existing bark at `i * 0.062` and ×1.28 pitch. |
| A8 | `clang` dead cue | Needs a miss/parry/weapon-slash-shield gameplay event that doesn't exist yet. Cue stays banked for when a parry mechanic lands. |
| A10 (stereo) | Pan-scatter | **Partially landed now (P2-B):** the coin cascade fans ±0.6 per coin. Harp-L / birds-R are NOT done — the harp is a music bus voice (panning it changes the mix the music owner tuned) and bird pan needs per-bird proximity, which the beds do not have yet. |
| A16 ring pad feed | P2-D wired the comb tap to `swing`/`swing_crit` only | The ring returns on the **sfx bus**; feeding the string pad (musicBus) would leak music through the sfx level and past the abbey/combat ducking. Deliberately not connected. |
| A11 (combat layer) | Dedicated combat music layer reacting to `combat.fight` | Feature, not a fix; valley↔abbey proximity crossfade is done — schedule separately. |
| A17 (UI) | UI hover/click sines (spec row 16) | Needs UI button wiring in `Dialogue.ts`/`Hud.ts` (hover events don't exist) — cross-file; bank cue would be speculative until then. |
| A19 | Duplicate headless truth (`Game.ts:37` `headless` field unused vs `isHeadless()` re-parse) | `Game.ts` is outside ownership; audio side consistently uses the single `isHeadless()` helper. |
| §4.4 | Shared noise cache thrash across multiple AudioContexts | Theoretical only (one context per page by design). |
| A18 hard rate floor | `setSmooth` has Δ>0.01-or-0.5 s, not a true ≤4 Hz cap | Walking straight at the river can still write per-frame for a few seconds. Meets the letter of the fix list; a 0.25 s floor is a 1-line follow-up if QA ever sees param pressure. |

## Done beyond the P1 mandate (all inside src/audio)

**GV-AUDIOFIX batch (this round):** P1-A shout regex · P1-B `combat.hit` phantom-impact
listener deleted · P2-A `AMBIENT_LEVEL 0.45 → 0.30` (the −6 dB ladder is now real) ·
P2-B per-coin `StereoPanner` scatter (guarded, falls back to mono) · P2-C `objective_ting`
0.03/0.025 = −12 dB under the turn-in bell · P2-C2 `hit_flesh` 0.07/0.08 so the summed
impact sits under its own swing · P2-D ONE shared 3 kHz comb-resonance tap (4 nodes, made
once in `enableFromGesture`) feeding `swing`/`swing_crit` · P2-E three bird call motifs ·
P2-F creak bed takes the nearer of vineyard/Garrick's shack · P2-H(1) Echo Ridge stone
drips + cave dead-air wind hush (`LANDMARKS.mineEntrance`/`mineInterior`) · P2-H(2)
vendor-row forge hammer (`LANDMARKS.vendorsW`) · P2-I `debugState()` cue tally + bus gains
+ headless/reverb/ring/pending flags.

**Earlier P1 batch:** Mix ladder (amb 0.45 / music 0.55 / sfx bus 0.9), BPM 66, drift clamp,
`quest_log_open` paper-shuffle cue + `isSfxName` guard with alias/warn-once, abbey interior
v2 (convolver RT60 2.5 s, 4-voice vibrato choir + air layer), cast-bell `quest_turnin`
partials, hour-toll bell timer, valley↔abbey crossfade, vineyard trellis creak, swing ±8 %
variance, bag_open crinkles, bird band, metallic mine clink, throttled automation writes,
`resume().catch`, dead-branch/ternary hygiene.
