# Audio P1/P2 fix batch — deferred cross-file edits (owner: src/audio/** only)

Implemented here with defensive coverage noted; these one-liners belong to other files'
owners. Once they land, the AudioEngine 80 ms same-cue dedup guard absorbs the duplicate
fire automatically — no audio-side change needed afterwards.

## Cross-file one-liners (from AUDIT_AUDIO §7 item 13)

| ID | File:line | Ask | Current audio-side defense |
|---|---|---|---|
| A5 | `src/combat/Combat.ts` (player swing connect, ~:423 after `RT.enemy.damage`) | `this.emitSfx('hit_flesh')` on player-swing hit | `AudioEngine` plays `hit_flesh` (+0.05 s) on `combat.swing{source:'player',hit}` **and** `combat.hit`; dedup collapses to one impact. When the direct emit lands, first-fire-wins, still exactly one. |
| A6 | `src/combat/Combat.ts` `intimidating_shout` case (~:570) | `this.emitSfx('shout')` | `AudioEngine` keys `shout` off the ability's exact combat-chat lines ("You frighten N enemies." / "You shout, but no enemy cowers."); dedup absorbs the Enemy fear-alert `shout`. If the chat strings are ever reworded, this defense silently stops firing — the direct emit is the real fix. |
| A9 | `src/combat/Combat.ts:563` (heroic_strike activation) | remove `this.emitSfx('swing')` (activation whoosh + empowered swing whoosh = double) | Not audio-fixable: the two swings are >2 s apart, dedup correctly refuses to swallow either. |
| A3-alt | `src/ui/BootCard.ts:56/58` | (optional now) swap `emit('sfx','boot')` after `enableFromGesture()` | Implemented fully audio-side: pre-gesture queue (≤8 cues) flushed on enable — boot is audible without touching BootCard. Swap is now cosmetic, not required. |

## Audited P2/P2-adjacent items intentionally NOT done in this batch

| ID | Item | Why deferred |
|---|---|---|
| A8 | `clang` dead cue | Needs a miss/parry/weapon-slash-shield gameplay event that doesn't exist yet; inventing an emit site is gameplay-owner territory. Cue stays banked for when a parry mechanic lands. |
| A10 (stereo) | Pan-scatter (coins ±0.6, harp L, birds R) | Needs `StereoPannerNode`s threaded through `SfxBank` voice helpers + ambience beds; mix-bus split (amb 0.45 < music 0.55 + dedicated sfx bus) is done, pan is the follow-up. |
| A11 (combat layer) | Dedicated combat music layer reacting to `combat.fight` | Feature, not a fix; valley↔abbey proximity crossfade is done, a fight layer needs a second musical texture + re-arming logic — schedule separately. |
| A17 (UI) | UI hover/click sines (spec row 16) | Needs UI button wiring in `Dialogue.ts`/`Hud.ts` (hover events don't exist) — cross-file; bank cue would be speculative until then. |
| A19 | Duplicate headless truth (`Game.ts:21` `headless` field unused vs `isHeadless()` re-parse) | `Game.ts` is outside ownership; audio side consistently uses the single `isHeadless()` helper. |
| §4.4 | Shared noise cache thrash across multiple AudioContexts | Theoretical only (one context per page by design). |

## Done beyond the P1 mandate (all inside src/audio)

Mix ladder (amb 0.45 / music 0.55 / sfx bus 0.9), BPM 66, drift clamp, `quest_log_open`
paper-shuffle cue + `isSfxName` guard with alias/warn-once, abbey interior v2 (convolver
RT60 2.5 s, 4-voice vibrato choir + air layer), cast-bell `quest_turnin` partials,
hour-toll bell timer, valley↔abbey crossfade, vineyard trellis creak, swing ±8 % variance,
hit_flesh −6 dB under swing, objective_ting −12 dB, bag_open crinkles, bird band, metallic
mine clink, throttled automation writes, `resume().catch`, dead-branch/ternary hygiene.
