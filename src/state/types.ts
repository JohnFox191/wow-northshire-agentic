/**
 * FROZEN CONTRACT — shared types for the Northshire Valley build.
 * Owned by the orchestrator. Implementers (3a world / 3b gameplay) MUST NOT edit this file;
 * if something is missing, work around it in your own files and flag it in your final report.
 *
 * CONTRACT PATCH 3H (docs/AUDIT_CONTRACT.md, applied in that file's 8-step order), re-applied
 * by CI1 onto the MERGED v0.1 build — the facade views below were re-checked member-by-member
 * against the real merged classes (Combat/Loot/QuestSystem/Enemy/Npc/FloatingText), not the
 * old skeleton stubs:
 *  · `Game` now carries nullable SYSTEM HANDLES behind structural VIEWS (P0-1) — no more
 *    `window.__combat` inventions; see the view docs below.
 *  · BusEvents grew the CRITICAL/HIGH rows (P1-1): fx.shake, player.control, interact.focus,
 *    interact.object, player.died/alive, charge.done, mob.respawned, mob.assist,
 *    quality.changed and the wider `ui.toggle` panel union. Nothing was removed or re-typed.
 *  · DEVIATION from the audit text: `fx.shake` payload is `{ magnitude }`, not `{ mag }` —
 *    src/vfx/VfxSystem.ts (3C) already duck-types and self-tests that exact key
 *    (`readMagnitude` prefers `.magnitude`), so matching it keeps screen shake alive at merge.
 *
 * ESCAPE HATCH (sanctioned, use sparingly): a track may extend BusEvents from its OWN file —
 *   declare module '../state/types' { interface BusEvents { 'mythril.event': MyPayload } }
 * Names must be lowercase.dotted, never re-declared in two files, and must be flagged in the
 * track's report so the orchestrator folds them into this file. This exists to kill the more
 * dangerous fallback of raw `window` globals.
 */
import type * as THREE from 'three';

/** Logical world coordinates: metres, origin = ABBEY CENTRE (P1-6 — layout.ts is the single
 *  source; ABBEY.northDoor sits at (0,-14), it is not the origin). +X east, +Z south, +Y up. */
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

/** Quality tiers the Game governor steps DOWN through (never back up within a session).
 *  full    — everything on
 *  low     — grass cards off, renderer viewport ×0.8, camera far 260
 *  minimal — also mist/far sway expected off via lowFx, renderer viewport ×0.65 */
export type QualityTier = 'full' | 'low' | 'minimal';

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
// PAYLOADS ARE BORROWED, SINGLE-FRAME REFERENCES (P2-2): 'player.moved'.pos IS the live
// player Vector3 and 'mob.died'.pos aliases the mob rig — read them, never store or mutate
// them. Clone (`p.pos.clone()`) if you need the value past the frame.
export interface BusEvents {
  'player.moved': { pos: THREE.Vector3; yaw: number; moving: boolean };
  'target.changed': { mob: MobHandle | null };
  'combat.swing': { source: 'player' | 'mob'; hit: boolean; crit: boolean };
  'combat.hit': { target: MobHandle | null; amount: number; crit: boolean; overkill?: boolean };
  // `source` is the mob that landed the blow. It is optional because the GM seam
  // (gm.damagePlayer) emits this event with no attacker present, and every shipped listener
  // derives its position from the player, never from `source` — do not start reading it without
  // handling the synthetic case.
  'combat.playerHit': { amount: number; source?: MobHandle };
  'combat.fight': { inCombat: boolean };
  'rage.changed': { rage: number; max: number };
  'health.changed': { hp: number; max: number };
  'mob.died': { kind: MobKind; npcId: string; pos: THREE.Vector3; handle: MobHandle };
  'mob.aggro': { kind: MobKind; line?: string };
  /** `pos` is optional but DO FILL IT: VFX (3C) duck-types it for the kobold dust trail and
   *  otherwise has to guess the fleeing mob's position by kind (`guessMobPos`) — with pos the
   *  trail starts exactly where "Yiieeeee! Me run!" was shouted (CI1: Enemy.ts now fills it). */
  'mob.flee': { kind: MobKind; line?: string; pos?: THREE.Vector3 };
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
  'ui.toggle': { panel: 'questlog' | 'bag' | 'map' | 'dialogue' | 'loot' | 'menu' | 'endcard'; open: boolean };
  'game.ready': undefined;
  'game.phase': { phase: 'boot' | 'play' | 'endcard' };
  'death.released': undefined;
  'sfx': { name: string };

  // ============================ CONTRACT PATCH 3H — additive rows (P1-1) ============================
  // Screen shake, design pillar 5 ("8 px on hits"). Camera belongs solely to PlayerAvatar, so
  // combat asks for shake instead of writing camera.position (that would lerp-fight the cam).
  // `magnitude` is metres of camera offset, already clamped by the consumer (vfx 3C caps 0.4).
  'fx.shake': { magnitude: number; reason?: 'hit' | 'death' | 'levelup' | 'charge' };
  // Input/camera control lock: Charge leap, death, dialogue and the end card all need the
  // avatar to stop responding to WASD without anybody writing `player.position` behind 3A's
  // back. Emit locked:true on entry, locked:false on exit; PlayerAvatar honours the last one.
  'player.control': { locked: boolean; reason: 'charge' | 'dead' | 'dialogue' | 'endcard' };
  // What the pick-router found under the cursor this frame (null/null clears the hover).
  // Exactly ONE router emits this (P0-2 priority corpse > npc > crate > mob); in the merged
  // build CombatSystem.hoverPick() owns that knowledge (RT.hover) until it adopts this row.
  'interact.focus': { kind: 'npc' | 'mob' | 'corpse' | 'crate' | null; id: string | null };
  // World-object interact objectives (the 8 vineyard crates, shovel nodes, chests) so quest
  // counters ('loot:*', 'deliver:grape_manifest') can fire on them — 'interact.npc' never did.
  'interact.object': { objId: string; kind: 'crate' | 'shovel' | 'chest' };
  // Death/respawn bookends: Hud desaturation, audio duck, input freeze, resurrection.
  'player.died': { pos: THREE.Vector3 };
  'player.alive': { pos: THREE.Vector3 };
  // Charge leap finished (landed or cut short): GCD reset, combat FSM, camera unlock.
  'charge.done': { reached: boolean };
  // Counterpart of 'mob.died' so minimap dots / tracker can un-grey a respawned mob.
  'mob.respawned': { kind: MobKind; npcId: string };
  // Linked-assist fired (pack wolves / guards, docs §86-87) — chat + floaters want the line
  // when a packmate pulls, not only when their own aggro does.
  'mob.assist': { kind: MobKind; line?: string };
  // The quality governor (Game.sampleFps) flipped a flag; World/Grass/Audio react once here
  // instead of polling game.quality every frame.
  'quality.changed': { grass: boolean; lowFx: boolean; fps: number };
  // CI1 addendum (dead-governor fix): the governor stepped DOWN a tier — renderer viewport
  // scale + camera far already re-applied by Game.setTier; grass/mist honour quality.grass/
  // lowFx (World polls), and banner/sway listeners key off this event or quality.tier.
  'quality.tier': { tier: QualityTier };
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

// ---------------------------------------------------------------- facade views
// Concrete record types live in their own system modules; referencing them by NAME keeps the
// contract honest across the merge (a value read out of a view can be handed straight back to
// a system method: `game.loot.harvestCrate(game.loot.nearestCrate(...))`,
// `game.combat.setTarget(game.enemies.find(id))`).
type MobRec = import('../entities/Enemy').Mob;
type CrateRec = import('../combat/Loot').Crate;
type AbilityRec = import('../combat/Combat').AbilityState;
type MarkerRec = import('../quests/QuestSystem').MarkerInfo;
type TrackerRec = import('../quests/QuestSystem').TrackerQuest;
type DialogueRec = import('../quests/QuestSystem').DialogueView;

/**
 * Structural views behind `Game`'s system handles (P0-1).
 *
 * WHY structural and not `import('../combat/Combat').CombatSystem`: UI systems (Hud, Minimap,
 * Nameplates, QuestLog, Dialogue, Tooltip) read this state through the FROZEN facade without
 * importing a concrete class — that is precisely what stops the `window.__combat` bolt-ons the
 * audit predicted — while the member shapes below were verified against the REAL merged
 * classes (CI1), so the 3b implementations satisfy them unchanged.
 * Members are read-only where a consumer must not write state it does not own; actions are
 * methods, and each one is a call into the owning system, never a shared mutable field.
 */
export interface CombatView {
  readonly playerHp: number; readonly playerHpMax: number;
  readonly playerRage: number; readonly rageMax: number;
  readonly level: number; readonly xp: number;
  readonly xpToNext: number; readonly xpProgress: number;
  readonly target: MobRec | null;
  readonly playerDead: boolean; readonly autoAttack: boolean;
  readonly heroicReady: boolean; readonly healingCharges: number;
  readonly swingIn: number; readonly gcdRemaining: number; readonly fighting: boolean;
  readonly stats: { kills: number; damageDealt: number; damageTaken: number; crits: number };
  /** hotbar slots in bar order (cooldown sweep + grey-out reason for the HUD) */
  abilityStates(): AbilityRec[];
  /** returns true when the ability actually fired (rage/GCD/validity all passed) */
  useAbility(id: string): boolean;
  cycleTarget(): void;
  setTarget(mob: MobRec | null): void;
  clearTarget(): void;
  swingDamage(): number;
  onPlayerHit(amount: number): void;
  /** release the corpse at the graveyard */
  release(): void;
  addXp(amount: number): void;
  noteKill(kind: MobKind): void;
}

export interface EnemiesView {
  readonly mobs: readonly MobRec[];
  find(id: string): MobRec | undefined;
  /** dead-but-not-yet-looted corpse with this id */
  corpseAt(id: string): MobRec | undefined;
  nearestMob(x: number, z: number, r: number): MobRec | null;
  /** dead-but-not-vanished corpse near a point — the E-loot router's probe */
  nearestCorpse(x: number, z: number, r?: number): MobRec | null;
  /** Tab-cycle candidates: alive, in range, biased to the camera's view cone */
  candidates(x: number, z: number, camYaw: number, range?: number): MobRec[];
  targetableMobs(): MobHandle[];
  /** true when the mob survived */
  damage(m: MobRec, amount: number, crit: boolean, byPlayer: boolean): boolean;
  stun(m: MobRec, dur: number): void;
  fearNear(x: number, z: number, r: number, dur: number): number;
  markLooted(m: MobRec): void;
  aggro(m: MobRec, byPlayer: boolean): void;
  kill(m: MobRec, byPlayer: boolean): void;
}

export interface LootView {
  readonly bag: readonly { item: string; count: number }[];
  readonly moneyCopper: number;
  readonly crates: readonly CrateRec[];
  readonly bagOpen: boolean;
  crateById(id: string): CrateRec | undefined;
  nearestCrate(x: number, z: number, r: number): CrateRec | null;
  harvestCrate(crate: CrateRec): void;
  openLoot(mob: MobRec): void;
  closeLoot(): void;
  autoCollectQuestItems(mob: MobRec): void;
  grant(itemId: string, count: number): void;
  toggleBag(): void;
  bagIconKeys(): { icon: string; count: number; quality: number; name: string }[];
}

/** Pooled world-projected combat text (#floaters host). */
export interface FloatersView {
  spawn(text: string, worldPos: { x: number; y: number; z: number }, kind: 'player' | 'crit' | 'taken' | 'xp' | 'miss'): void;
}

export interface NpcsView {
  readonly npcs: readonly NpcHandle[];
  byId(id: string): NpcHandle | undefined;
  /** interact router's NPC probe (see 'interact.npc' + P0-2 priority rules) */
  nearest(x: number, z: number, radius?: number): NpcHandle | null;
  interact(npcId: string): void;
}

export interface QuestsView {
  status(internal: string): QuestStatus | 'locked';
  def(internal: string): QuestDef | undefined;
  /** '!'/ '?' markers to project over NPCs (Nameplates) and dot (Minimap) */
  markerList(): MarkerRec[];
  activeList(): TrackerRec[];
  logList(): { internal: string; title: string; status: QuestStatus | 'locked'; objectives: string[] }[];
  /** the __WOW_DEBUG__ variant of logList (string statuses) */
  debugList(): { internal: string; title: string; status: string; objectives: string[] }[];
  doneCount(): number;
  accept(internal: string): boolean;
  decline(internal: string): void;
  turnIn(internal: string, choiceItem?: string): boolean;
  /** is any ACTIVE quest counting this key? lets the router decide crate vs. junk clicks */
  counterActive(counter: string): boolean;
  dialogueFor(npcId: string): DialogueRec;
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
  quality: { grass: boolean; fps: number; lowFx: boolean; tier: QualityTier };
  /** true when launched with ?headless=1 — audio/boot-gate/UI must skip the human gesture
   *  (AUDIT P2-3: this flag existed but had no consumer, so nothing honoured it). */
  headless: boolean;
  /** seconds since the loop started (playtest harnesses wait on this, not on wall clock). */
  time: number;
  world: import('../world/World').World | null;
  player: import('../entities/PlayerAvatar').PlayerAvatar | null;
  /**
   * SYSTEM HANDLES (P0-1). Same forward-declare idiom as `world`/`player`: they are null until
   * core/Game.ts declares them and main.ts assigns `game.combat = combat` next to the
   * registration. Optional (`?`) on purpose — a build that has not wired a system simply has
   * no handle, and every consumer must null-check (`game.combat?.playerHp`) exactly as it does
   * with `game.world`. Read them through the views above; never cast to a concrete class.
   */
  npcs?: NpcsView | null;
  enemies?: EnemiesView | null;
  combat?: CombatView | null;
  loot?: LootView | null;
  quests?: QuestsView | null;
  floaters?: FloatersView | null;
  registerSystem(s: System): void;
}
