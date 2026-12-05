/**
 * FROZEN CONTRACT — shared types for the Northshire Valley build.
 * Owned by the orchestrator. Implementers (3a world / 3b gameplay) MUST NOT edit this file;
 * if something is missing, work around it in your own files and flag it in your final report.
 */
import type * as THREE from 'three';

/** Logical world coordinates: metres, origin = Abbey north door. +X east, +Z south, +Y up. */
export interface Vec2 { x: number; z: number; }

export type System = {
  name: string;
  init?(game: Game): void;
  update(dt: number, now: number): void;
};

// ---------------------------------------------------------------- data defs

export type AggroType = 'defensive' | 'hostile'; // classic flags (lore §6)
export type MobKind = 'kobold_vermin' | 'kobold_worker' | 'kobold_laborer'
  | 'timber_wolf' | 'young_wolf' | 'defias_thug' | 'garrick_padfoot';

export type EntityKind = 'player' | 'npc' | 'mob' | 'guard' | 'corpse';

export interface ItemDef {
  id: string;
  name: string;
  icon: string;          // icon key for procedural icon painter (ui/icons.ts)
  quality: 0 | 1 | 2 | 3; // poor / common / uncommon / rare
  stack?: number;
  questItem?: boolean;
  value?: number;        // copper
  desc?: string;
  equip?: { slot: 'head'|'neck'|'back'|'chest'|'legs'|'feet'|'hands'|'waist'|'mainhand'|'offhand'; stats?: string };
}

export interface QuestObjective {
  /** counter key, e.g. 'kill:kobold_vermin' | 'loot:tough_wolf_meat' | 'turnin:mcbride' | 'deliver:grape_manifest' | 'travel:south_gate' */
  counter: string;
  text: string;
  need: number;
}

export interface QuestDef {
  id: number;             // real Classic quest id (lore §5)
  internal: string;       // stable key, e.g. 'a_threat_within'
  title: string;
  minLevel: number;
  giver: string;          // npcId of giver
  turnIn: string;         // npcId of turn-in NPC ('self' = auto complete at objective done)
  requires?: string[];    // internal ids that must be TURNED IN first
  requiresLevel?: number; // extra level gate
  objectives: QuestObjective[];
  xp: number;             // Classic XP value
  rewardMoney?: number;   // copper
  rewardChoices?: ItemDef[];
  offerText: string;      // verbatim quest description (lore §5)
  goalText: string;       // 'Kill 8 Kobold Vermin' line
  completionText: string; // verbatim completion text
  progressText?: string;
}

export type QuestStatus = 'available' | 'active' | 'completable' | 'done';

export type NpcRole =
  | 'deputy' | 'marshal' | 'pelter' | 'farmer' | 'monk' | 'vendor' | 'trainer_war' | 'trainer_pri'
  | 'trainer_hun' | 'trainer_pal' | 'warlock' | 'demon' | 'traveler' | 'wounded' | 'guard' | 'flavor';

export interface NpcDef {
  id: string;
  name: string;
  title?: string;
  role: NpcRole;
  pos: Vec2;             // world metres (from layout.ts helpers)
  facing?: number;       // radians, 0 = south (+Z)
  quests?: string[];      // internal quest ids offered (offer markers derive from this)
  turnIns?: string[];     // internal quest ids turned in here
  gossip?: string[];      // verbatim quotes (lore §4)
  model?: 'human_m' | 'human_m_mail' | 'human_m_robe' | 'human_m_brown' | 'human_m_blue'
        | 'human_f' | 'human_f_robe' | 'monk' | 'guard' | 'wounded';
}

export interface SpawnDef {
  kind: MobKind;
  count: number;
  center: Vec2;
  radius: number;         // wander radius
  packId?: string;        // linked assist group (lore §5 wolves)
  respawn: number;        // seconds after death
  elite?: boolean;
}

// ---------------------------------------------------------------- events
// Event payload contracts on the bus (names are the API):
export interface BusEvents {
  'player.moved': { pos: THREE.Vector3; yaw: number; moving: boolean };
  'target.changed': { mob: MobHandle | null };
  'combat.swing': { source: 'player' | 'mob'; hit: boolean; crit: boolean };
  'combat.hit': { target: MobHandle | null; amount: number; crit: boolean; overkill?: boolean };
  'combat.playerHit': { amount: number; source: MobHandle };
  'combat.fight': { inCombat: boolean };
  'rage.changed': { rage: number; max: number };
  'health.changed': { hp: number; max: number };
  'mob.died': { kind: MobKind; npcId: string; pos: THREE.Vector3; handle: MobHandle };
  'mob.aggro': { kind: MobKind; line?: string };
  'mob.flee': { kind: MobKind; line?: string };
  'loot.acquired': { item: ItemDef; count: number };
  'money.gained': { copper: number };
  'xp.gained': { amount: number; total: number; level: number };
  'levelup': { level: number };
  'quest.accepted': { quest: string };
  'quest.progress': { quest: string; counter: string; have: number; need: number };
  'quest.completable': { quest: string };
  'quest.turnedIn': { quest: string; xp: number; money: number };
  'quest.marker.refresh': undefined;
  'interact.npc': { npcId: string };
  'chat': { channel: 'system' | 'combat' | 'quest' | 'loot' | 'say' | 'mob'; text: string };
  'ui.toggle': { panel: 'questlog' | 'bag' | 'map'; open: boolean };
  'game.ready': undefined;
  'game.phase': { phase: 'boot' | 'play' | 'endcard' };
  'death.released': undefined;
  'sfx': { name: string };
}

export type EventName = keyof BusEvents;

export interface MobHandle {
  id: string;             // unique runtime id
  kind: MobKind;
  name: string;
  level: number;
  hp: number;
  maxHp: number;
  pos: THREE.Vector3;
  object3d: THREE.Object3D;
  alive: boolean;
  targetable: boolean;
}

export interface NpcHandle {
  id: string;
  def: NpcDef;
  pos: THREE.Vector3;
  object3d: THREE.Object3D;
}

// forward-declared facade (implemented in core/Game.ts — import type from state/types to avoid cycles)
export interface Game {
  bus: {
    on<E extends EventName>(name: E, cb: (p: BusEvents[E]) => void): () => void;
    emit<E extends EventName>(name: E, payload: BusEvents[E]): void;
  };
  input: import('../core/Input').Input;
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  quality: { grass: boolean; fps: number; lowFx: boolean };
  world: import('../world/World').World | null;
  player: import('../entities/PlayerAvatar').PlayerAvatar | null;
  registerSystem(s: System): void;
}
