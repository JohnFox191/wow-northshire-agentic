import type { AggroType, MobKind, SpawnDef } from '../state/types';
import { LANDMARKS } from './layout';

/**
 * MOB SPAWN TABLES + bestiary stats — lore §6.
 * Classic aggro flags: kobolds & wolves are `defensive` (aggro 0 — they only fight back
 * until struck, and shout their aggro line on the first hit); the Defias and Garrick are
 * `hostile` and attack on sight at 12 m (lore §6: "Defias Thug ... hostile (−1) in Classic").
 */
export const SPAWNS: SpawnDef[] = [
  // GAME-SPAWN1 (docs/GAMEPLAY_AUDIT.md §2): the counted populations below are an acceptance
  // constraint, not decoration. `kobold_camp_cleanup` needs 8 kills and only 7 vermin existed, so
  // the objective was measurably unfinishable (killAll → killed:7, objective frozen at 7/8);
  // Investigate Echo Ridge wanted 10 from 4 workers and Skirmish wanted 8 from 6 laborers. The
  // kill-counted kinds are therefore sized so ONE wave satisfies the objective, and the two
  // loot-counted kinds (wolf meat, bandanas) are sized to two waves at most now that a mob's
  // respawn cycle is max(CORPSE_SECONDS, respawn) instead of the two added together.
  // Kobold Vermin — the woods north of the abbey (lore: ~50/36-38 on the zone map)
  { kind: 'kobold_vermin', count: 6, center: { x: 2, z: -52 }, radius: 26, respawn: 15 },
  { kind: 'kobold_vermin', count: 4, center: LANDMARKS.koboldCampA, radius: 9, respawn: 15 },
  // Kobold Workers — camps ringing Echo Ridge Mine
  { kind: 'kobold_worker', count: 5, center: LANDMARKS.koboldCampA, radius: 10, respawn: 20 },
  { kind: 'kobold_worker', count: 5, center: LANDMARKS.koboldCampB, radius: 10, respawn: 20 },
  // Kobold Laborers — inside the mine tunnel (falls back to the rock-cut if 3A's interior is missing)
  { kind: 'kobold_laborer', count: 8, center: LANDMARKS.mineInterior, radius: 13, respawn: 22 },
  // Wolf packs — linked assist per packId (lore §6 "attacking one aggroes the partner"). Packs
  // stay pairs: a 4-strong linked pack is a death sentence for a level-1 volunteer, so the third
  // pack is a new pair rather than a bigger one.
  { kind: 'timber_wolf', count: 1, center: LANDMARKS.wolfSpot1, radius: 22, packId: 'wolfA', respawn: 25 },
  { kind: 'young_wolf', count: 1, center: { x: LANDMARKS.wolfSpot1.x + 5, z: LANDMARKS.wolfSpot1.z + 4 }, radius: 20, packId: 'wolfA', respawn: 25 },
  { kind: 'timber_wolf', count: 1, center: LANDMARKS.wolfSpot2, radius: 20, packId: 'wolfB', respawn: 25 },
  { kind: 'young_wolf', count: 1, center: { x: LANDMARKS.wolfSpot2.x - 4, z: LANDMARKS.wolfSpot2.z + 5 }, radius: 18, packId: 'wolfB', respawn: 25 },
  { kind: 'timber_wolf', count: 1, center: { x: LANDMARKS.wolfSpot1.x - 12, z: LANDMARKS.wolfSpot1.z + 10 }, radius: 16, packId: 'wolfC', respawn: 25 },
  { kind: 'young_wolf', count: 1, center: { x: LANDMARKS.wolfSpot2.x + 10, z: LANDMARKS.wolfSpot2.z - 8 }, radius: 16, packId: 'wolfD', respawn: 25 },
  // Defias Thugs — the vineyards across the river (hostile). Six here plus Garrick's companion:
  // 8 bandanas with 4 thugs was two 55 s waits, and nothing links them, so a denser camp is
  // pullable one at a time rather than a wipe.
  { kind: 'defias_thug', count: 5, center: LANDMARKS.vineyard, radius: 15, respawn: 30 },
  // Garrick Padfoot + one thug companion at the shack east of the vineyards
  { kind: 'garrick_padfoot', count: 1, center: LANDMARKS.garrickShack, radius: 7, packId: 'garrick', respawn: 45, elite: true },
  { kind: 'defias_thug', count: 1, center: { x: LANDMARKS.garrickShack.x - 7, z: LANDMARKS.garrickShack.z + 3 }, radius: 6, packId: 'garrick', respawn: 30 },
];

export interface MobDrop { item: string; chance: number; count: number }

export interface MobStats {
  name: string;
  level: number;
  hp: number;
  /** melee damage roll, ± variance applied at runtime */
  dmg: [number, number];
  swingTime: number;
  xp: number;
  /** wander / chase / flee speeds, m/s */
  wanderSpeed: number;
  chaseSpeed: number;
  fleeSpeed: number;
  aggro: number;        // passive aggro radius (0 = defensive, must be attacked)
  /** same-KIND mobs within this radius answer the call. 0 = no assistance: Classic mobs
   *  do not chain unless they hunt as a pack, and the lore §6 pack link (the wolf pair,
   *  Garrick + his thug) is carried by SpawnDef.packId, which works at any distance. */
  assistRadius: number;
  leash: number;
  aggression: AggroType;
  copper: [number, number];
  drops: MobDrop[];
  aggroLine?: string;
  fleeLine?: string;
  /** sfx key routed to the AudioEngine */
  aggroSfx?: string;
  kind: 'humanoid' | 'kobold' | 'wolf';
}

/** Bestiary build targets — lore §6 HP/damage table, tuned to Classic L1-5 feel. */
export const MOB_STATS: Record<MobKind, MobStats> = {
  kobold_vermin: {
    name: 'Kobold Vermin', level: 2, hp: 65, dmg: [4, 6], swingTime: 2, xp: 35,
    wanderSpeed: 1.6, chaseSpeed: 4.1, fleeSpeed: 4.6, aggro: 0, assistRadius: 0, leash: 45,
    aggression: 'defensive', copper: [4, 6],
    drops: [{ item: 'kobold_scalp', chance: 0.3, count: 1 }],
    aggroLine: 'You no take candle!', fleeLine: 'Yiieeeee! Me run!', aggroSfx: 'kobold_squeak',
    kind: 'kobold',
  },
  kobold_worker: {
    name: 'Kobold Worker', level: 3, hp: 110, dmg: [6, 8], swingTime: 2.1, xp: 65,
    wanderSpeed: 1.5, chaseSpeed: 4.3, fleeSpeed: 4.8, aggro: 0, assistRadius: 0, leash: 45,
    aggression: 'defensive', copper: [6, 10],
    drops: [{ item: 'kobold_scalp', chance: 0.35, count: 1 }, { item: 'small_wooden_hammer', chance: 0.12, count: 1 }],
    aggroLine: 'You no take candle!', fleeLine: 'Yiieeeee! Me run!', aggroSfx: 'kobold_squeak',
    kind: 'kobold',
  },
  kobold_laborer: {
    name: 'Kobold Laborer', level: 4, hp: 135, dmg: [7, 9], swingTime: 2.2, xp: 80,
    wanderSpeed: 1.4, chaseSpeed: 4.4, fleeSpeed: 5, aggro: 0, assistRadius: 0, leash: 45,
    aggression: 'defensive', copper: [9, 15],
    drops: [
      { item: 'small_wooden_hammer', chance: 0.3, count: 1 },
      { item: 'kobold_scalp', chance: 0.35, count: 1 },
    ],
    aggroLine: 'You no take candle!', fleeLine: 'Yiieeeee! Me run!', aggroSfx: 'kobold_squeak',
    kind: 'kobold',
  },
  timber_wolf: {
    name: 'Timber Wolf', level: 2, hp: 72, dmg: [5, 8], swingTime: 1.9, xp: 50,
    wanderSpeed: 2.2, chaseSpeed: 5.4, fleeSpeed: 5.6, aggro: 0, assistRadius: 0, leash: 45,
    aggression: 'defensive', copper: [12, 26],
    drops: [{ item: 'tough_wolf_meat', chance: 1, count: 1 }],
    aggroSfx: 'wolf_bark',
    kind: 'wolf',
  },
  young_wolf: {
    name: 'Young Wolf', level: 1, hp: 52, dmg: [5, 7], swingTime: 1.8, xp: 40,
    wanderSpeed: 2.4, chaseSpeed: 5.1, fleeSpeed: 5.4, aggro: 0, assistRadius: 0, leash: 45,
    aggression: 'defensive', copper: [8, 18],
    drops: [{ item: 'tough_wolf_meat', chance: 1, count: 1 }],
    aggroSfx: 'wolf_bark',
    kind: 'wolf',
  },
  defias_thug: {
    name: 'Defias Thug', level: 4, hp: 120, dmg: [8, 11], swingTime: 2, xp: 90,
    wanderSpeed: 1.2, chaseSpeed: 4.6, fleeSpeed: 4.6, aggro: 9, assistRadius: 0, leash: 45,
    aggression: 'hostile', copper: [25, 48],
    drops: [
      { item: 'red_burlap_bandana', chance: 1, count: 1 },
      { item: 'kobold_scalp', chance: 0.1, count: 1 },
    ],
    aggroLine: 'This land belongs to the Defias Brotherhood now!', aggroSfx: 'defias_grunt',
    kind: 'humanoid',
  },
  garrick_padfoot: {
    name: 'Garrick Padfoot', level: 5, hp: 190, dmg: [10, 14], swingTime: 2.1, xp: 165,
    wanderSpeed: 0.9, chaseSpeed: 4.7, fleeSpeed: 4.7, aggro: 9, assistRadius: 0, leash: 45,
    aggression: 'hostile', copper: [90, 145],
    drops: [
      { item: 'garricks_head', chance: 1, count: 1 },
      { item: 'red_burlap_bandana', chance: 0.5, count: 1 },
    ],
    aggroLine: 'For the People\'s Brotherhood!', aggroSfx: 'defias_grunt',
    kind: 'humanoid',
  },
};

/** Human pets (Ashley's hounds) are just tan wolves at 0.6 scale — data for NpcSystem. */
export const PET_STATS = { hp: 40, name: 'Hunter Pet' } as const;
