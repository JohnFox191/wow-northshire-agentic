/**
 * AudioContract — THE SHARED HEADER for the audio-soundscape lane. Owned by the L2 lane
 * owner; the three L3 modules read it and MUST NOT edit it. If a module needs a name that
 * is not here, it declares a private const in its own file and flags it in its report.
 *
 * WHY A HEADER INSTEAD OF THREE AGENTS EDITING ONE ENGINE: AudioEngine.ts (730 LOC, on
 * origin/main) already ships and owns the AudioContext, the gesture gate, the three mix
 * buses, the reverb and the mute latch. Three modules adding sound at once would collide
 * on that file. So the lane's contract is:
 *
 *   · AudioEngine.ts  — host. Owns ctx/buses/mute/levels. Edited only by the L2 owner.
 *   · AudioRoot.ts    — mounts the lane's modules into that rig. Edited only by the L2 owner.
 *   · SynthKit.ts     — shared synthesis primitives. Read-only for L3.
 *   · ONE FILE PER MODULE — each L3 owns its module files exclusively (table below).
 *
 * ┌────────────────┬──────────────────────────────────────────────────────────────────────┐
 * │ owner          │ owns these files (exclusive)                                         │
 * ├────────────────┼──────────────────────────────────────────────────────────────────────┤
 * │ sfx-combat     │ src/audio/sfx-combat.ts                                            │
 * │ sfx-ui-world   │ src/audio/sfx-ui.ts, src/audio/footsteps.ts                       │
 * │ ambient-music  │ src/audio/ambient.ts, src/audio/music.ts                          │
 * └────────────────┴──────────────────────────────────────────────────────────────────────┘
 *
 * CUE NAMING: every cue this lane adds is namespaced so it can NEVER collide with, or be
 * swallowed by, the 80 ms same-name dedup inside AudioEngine.sfx():
 *   cx_* combat earcons (sfx-combat) · ux_* UI/quest/loot earcons, fx_* footsteps (sfx-ui-world)
 *   ax_* diegetic world ambience, mx_* music voices (ambient-music)
 * A module fires a cue by (1) synthesising it through `rig.kit` and (2) calling
 * `rig.mark('cue_name')` exactly once per AUDIBLE fire — that counter is what the playtest
 * asserts, so a cue that is synthesised but never marked is invisible to QA.
 */
import type { Game } from '../state/types';
import type { BusName, SynthKit } from './SynthKit';

// ---------------------------------------------------------------- mix + rig

/** The four sliders the player gets. 0..1, multiplied onto the engine's internal ladder. */
export type LevelKind = 'master' | 'music' | 'ambient' | 'sfx';
export type AudioLevels = Record<LevelKind, number>;

export const DEFAULT_LEVELS: AudioLevels = { master: 0.85, music: 0.7, ambient: 0.6, sfx: 1 };
export const LEVELS_KEY = 'northshire.audio.v1';

/** What a module gets at attach time. Everything it needs to make sound, nothing else. */
export interface AudioRig {
  game: Game;
  ctx: AudioContext;
  kit: SynthKit;
  /** bus destinations — module voices connect here (via kit.out / the kind argument). */
  bus: Record<BusName, GainNode>;
  /** current player mix settings (read-only snapshot; the L2 options panel owns them). */
  levels(): AudioLevels;
  /** true when muted — a module may skip expensive scheduling while muted. */
  muted(): boolean;
  /** TRUE when continuous beds/loops should run: a normal browser always, an automated
   *  (headless) run only when it asked for audio with `?audio=1`. Gate every bed on this. */
  forced(): boolean;
  /** count an AUDIBLE cue fire so the harness can prove the cue exists. */
  mark(cue: LaneCue): void;
  /** distance in metres from (x,z) to the river centreline (world helper, pre-wired). */
  riverDist(x: number, z: number): number;
  /** walkable-ground height at (x,z) — use it to avoid triggering on mid-air positions. */
  groundY(x: number, z: number): number;
  /**
   * The pastoral loop's scheduling grid, or null until it is really running. Use it to
   * PHASE-LOCK a new voice to the loop (schedule at `grid.nextBarAt + k*grid.bar`) instead
   * of free-running a second clock, which is how procedural music turns into mush.
   */
  musicGrid(): { beat: number; bar: number; nextBarAt: number; barIndex: number } | null;
  /** The three chord tones sounding in bar `barIndex` (D–Bm–G–A cycle) — harmonise with these. */
  chordAt(barIndex: number): readonly number[];
  /** GM hour of day 0–24 (12 when nothing has posed one). Gate night-only beds on this. */
  hour(): number;
}

/** A lane module: attached once when the AudioContext exists, then ticked every frame. */
export interface AudioModule {
  readonly name: string;
  attach(rig: AudioRig): void;
  update?(dt: number, now: number): void;
}

// ---------------------------------------------------------------- cue contract

/**
 * cx_* — combat earcons. Owner: sfx-combat.ts.
 * Live emit sites already exist in src/combat/Combat.ts / src/entities/Enemy.ts; these
 * names are NEW voices layered beside the old bank, never replacements for it.
 */
export type CombatCue =
  | 'cx_block_clang'        // a mob blow landing on steel — see VERIFIED SIGNALS (no parry event exists)
  | 'cx_crit_crunch'        // player crit impact: combat.swing{source:'player',crit:true}
  | 'cx_heroic_windup'      // Heroic Strike activation (sfx 'swing' with no combat.swing in the same frame)
  | 'cx_heroic_impact'      // the empowered swing landing (the swing after an activation)
  | 'cx_charge_roar'        // Charge launch: bus `sfx` name 'charge' (Combat.ts:620)
  | 'cx_charge_thud'        // Charge landing — scheduled ~0.5 s after the roar (charge.done never fires)
  | 'cx_battle_shout'       // Battle Shout / Intimidating Shout roar (chat 'combat' lines + sfx 'shout')
  | 'cx_rage_swell'         // rage crossing the 50 / 100 threshold: rage.changed
  | 'cx_growl_aggro_kobold' // mob.aggro{kind:kobold_*}
  | 'cx_growl_aggro_wolf'   // mob.aggro{kind:*wolf*} — distinct from the existing wolf_bark bank cue
  | 'cx_growl_aggro_defias' // mob.aggro{kind:defias_thug|garrick_padfoot}
  | 'cx_growl_hit'          // the mob VOCALISING as it takes a hit (kind-pitched, beside hit_flesh)
  | 'cx_growl_death'        // mob.died death cry, pitched by kind
  | 'cx_player_hurt';       // combat.playerHit — a voiced warrior grunt beside the existing hit_taken thunk

/** `ux_` and `fx_` — UI, quest, loot and movement. Owner: sfx-ui.ts + footsteps.ts. */
export type UiCue =
  | 'ux_ui_click'           // any HUD button press (delegated listener; see spec)
  | 'ux_ui_hover'           // subtle hover tick, rate-limited
  | 'ux_window_panel'       // a panel opened/closed from a click (bag/map/loot/quest log)
  | 'ux_quest_accept'       // quest.accepted — parchment snap + rising 4-note horn
  | 'ux_quest_complete'     // quest.turnedIn — short brass fanfare resolving on the tonic
  | 'ux_objective_ting'     // quest.progress — a bright pinpoint ping beside the old ting
  | 'ux_levelup_chime'      // levelup — 5-note pentatonic bell ascent + shimmer tail
  | 'ux_coin_jingle'        // money.gained — copper/silver cascade, pan-scattered
  | 'ux_loot_jingle'        // loot.acquired — cloth + small coin + item-quality sparkle by def.quality
  | 'ux_bag_open'           // ui.toggle{panel:'bag',open:true} — leather + contents rattle
  | 'ux_bag_close'          // ui.toggle{panel:'bag',open:false} — flap + clasp
  | 'fx_step_grass'         // footstep on grass/meadow
  | 'fx_step_dirt'          // footstep on the dirt track
  | 'fx_step_cobble'        // footstep on a cobble road (nearestRoadInfo().cobble)
  | 'fx_step_stone'         // footstep on Abbey stone/courtyard/plaza
  | 'fx_step_wood'          // footstep on vineyard/barn plank or a bridge deck
  | 'fx_step_water';        // footstep in the river shallows / wet sand

/** `ax_` and `mx_` — diegetic ambience and the music bed. Owner: ambient.ts + music.ts. */
export type AmbientCue =
  | 'ax_bird_trill'         // single birdsong phrase, R-biased pan, dawn-dense
  | 'ax_bird_chorus'        // 3-voice answering chorus when the player is in meadow/forest
  | 'ax_woodpecker'         // dry tap roll on a tree trunk, occasional
  | 'ax_crickets'           // soft night cricket bed (gated on the GM hour when one exists)
  | 'ax_bell_hour'          // Abbey bell: hour-ish toll — a 3-strike change, tower-panned
  | 'ax_bell_close'         // the same bell when the player is standing in the abbey courtyard
  | 'ax_river_sparkle'      // high-frequency water sparkle layered over the existing river bed
  | 'ax_leaves_rustle'      // canopy rustle gust near trees
  | 'ax_wind_cold'          // cold draft inside the Abbey nave / mine, distinct from valley wind
  | 'mx_lute_phrase'        // Elwynn lute: pentatonic plucked phrase answering the existing harp
  | 'mx_pad_swell'          // slow warm pad swell under the chords (no attack, 4-bar cycle)
  | 'mx_harp_gliss'         // harp glissando sting on a musical accent (bar starts)
  | 'mx_motif_answer';      // 3-note answering motif (horn-ish) to the lute phrase

export type LaneCue = CombatCue | UiCue | AmbientCue;

/** Every cue the lane may fire — AudioRoot validates marks against this set at runtime. */
export const LANE_CUES: ReadonlySet<string> = new Set<string>([
  'cx_block_clang', 'cx_crit_crunch', 'cx_heroic_windup', 'cx_heroic_impact', 'cx_charge_roar',
  'cx_charge_thud', 'cx_battle_shout', 'cx_rage_swell', 'cx_growl_aggro_kobold',
  'cx_growl_aggro_wolf', 'cx_growl_aggro_defias', 'cx_growl_hit', 'cx_growl_death', 'cx_player_hurt',
  'ux_ui_click', 'ux_ui_hover', 'ux_window_panel', 'ux_quest_accept', 'ux_quest_complete',
  'ux_objective_ting', 'ux_levelup_chime', 'ux_coin_jingle', 'ux_loot_jingle', 'ux_bag_open',
  'ux_bag_close', 'fx_step_grass', 'fx_step_dirt', 'fx_step_cobble', 'fx_step_stone',
  'fx_step_wood', 'fx_step_water',
  'ax_bird_trill', 'ax_bird_chorus', 'ax_woodpecker', 'ax_crickets', 'ax_bell_hour',
  'ax_bell_close', 'ax_river_sparkle', 'ax_leaves_rustle', 'ax_wind_cold',
  'mx_lute_phrase', 'mx_pad_swell', 'mx_harp_gliss', 'mx_motif_answer',
]);

/**
 * Cues ALREADY LIVE on origin/main — the old bank is playing them today, so a lane module
 * that re-creates them is a DOUBLE, not an improvement. Read this table before wiring.
 *
 * live: swing, swing_crit, hit_flesh, hit_taken, wolf_bark, wolf_bite, wolf_yelp,
 *       kobold_squeak, defias_grunt, mob_death, shout, charge, rend, heal, levelup,
 *       levelup_soft, quest_accept, quest_turnin, coins, objective_ting, error,
 *       window_open, window_close, bag_rustle, bag_open, map_open, page_turn,
 *       loot_pickup, boot, death, target_lock, bell_toll, quest_fanfare, quest_log_open
 *       + engine beds: wind, river, birds (3 motifs), mine drips, forge hammer,
 *         vineyard creak, abbey choir/organ-less interior, pastoral loop (pad+harp+horn).
 *
 * dead today (a cue exists in Sfx.ts but NOTHING emits it): clang (block/parry),
 * wolf_bark_pup, and every night-time bed (no time-of-day signal in core).
 */
export const LIVE_BANK_CUES: readonly string[] = [
  'swing', 'swing_crit', 'hit_flesh', 'hit_taken', 'wolf_bark', 'wolf_bite', 'wolf_yelp',
  'kobold_squeak', 'defias_grunt', 'mob_death', 'shout', 'charge', 'rend', 'heal', 'levelup',
  'levelup_soft', 'quest_accept', 'quest_turnin', 'coins', 'objective_ting', 'error',
  'window_open', 'window_close', 'bag_rustle', 'bag_open', 'map_open', 'page_turn',
  'loot_pickup', 'boot', 'death', 'target_lock', 'bell_toll', 'quest_fanfare', 'quest_log_open',
];

// ---------------------------------------------------------------- verified signals
//
// A cue with no live emit site is a DEAD cue, and a dead cue is worse than no cue: it looks
// shipped. Every row below was counted (`grep -c "emit('<name>'"`) on commit 30a1d92, not
// copied from the type file. Wire your cues to the LIVE column only. If the effect you want
// needs a DEAD row, derive it from a live one (a timer, a counter, a chat line) and say so
// in your report — do not add an emit to another lane's file.
//
// │ LIVE (emit sites)                          │ WHERE                        │ SHAPE
// │ combat.swing                               │ Combat.ts:475 / Enemy.ts:259 │ player swings are ALWAYS hit:true,crit±; mob swings ALWAYS hit:true,crit:false
// │ combat.hit                                 │ Enemy.ts:362                 │ the MOB took damage (dots route through it too)
// │ combat.playerHit                           │ Enemy.ts:260                 │ {amount, source}
// │ combat.fight                               │ Combat.ts:725/729            │ {inCombat}
// │ rage.changed                               │ Combat.ts:175,737            │ {rage,max}
// │ health.changed                             │ 3 sites                      │ {hp,max}
// │ mob.aggro / mob.died / mob.flee            │ Enemy.ts:320 / :390 / 7 sites│ {kind,line?,pos?}
// │ levelup                                    │ Combat.ts:702                │ {level}
// │ xp.gained                                  │ Combat.ts:692                │ {amount,total,level}
// │ quest.accepted / .progress / .turnedIn     │ QuestSystem.ts:151/:266/:214 │ {quest,...}
// │ money.gained                               │ QuestSystem.ts:217/:301      │ {copper}
// │ loot.acquired                              │ Loot.ts (1 site)             │ {item,count}
// │ ui.toggle                                  │ BigMap:62, QuestLog:52, Loot:285 │ map/questlog/bag ONLY (no 'menu','loot','dialogue','endcard' emit exists)
// │ chat                                       │ Combat/Loot/QuestSystem/Chat │ {channel,text} — Combat's ability text is the only shout/rend signal
// │ sfx                                        │ Combat emitSfx + 14 UI sites  │ {name} untyped string
// │ player.moved                               │ PlayerAvatar (1 site)        │ {pos,yaw,moving} — pos is the LIVE vector, clone before storing
// │ target.changed, death.released, quality.changed │ 2/1/1 sites             │
//
// │ DEAD (declared in state/types.ts, ZERO emit sites — do not wire to these):
// │   fx.shake · interact.focus · mob.assist · player.died · player.alive · charge.done ·
// │   player.control · interact.object · quest.completable · quest.marker.refresh · game.ready
//
// Consequences already folded into the cue list above:
//   · `cx_block_clang` cannot key off a miss (there is none): fire it on `combat.swing{source:'mob'}`
//     for every OTHER blow (a parity counter, so a clang is guaranteed within two hits and QA can
//     assert it) and keep `cx_player_hurt` on `combat.playerHit`.
//   · `cx_charge_thud` cannot key off `charge.done`: schedule it 0.5 s after `cx_charge_roar`.
//   · Footsteps key off `player.moved` (the only movement signal).
//   · Bag sounds key off `ui.toggle{panel:'bag'}`; the map/quest-log panels have their own live cues.
