import * as THREE from 'three';
import type { Game, MobHandle, MobKind, SpawnDef, System } from '../state/types';
import { MOB_STATS, SPAWNS, type MobStats } from '../data/spawns';
import { buildKobold, type KoboldRig } from './builders/Kobold';
import { equipHuman, equipKobold, gearForMob } from './CharacterGear';
import { buildWolf } from './builders/Wolf';
import { buildHuman } from './builders/Human';
import { animateRig, type Rig } from './builders/geo';
import { approachAngle } from './Npc';
import { RT, dist2D, registerPickable } from '../ui/Runtime';
import { MOB_WINDUP_S } from '../feel/contract';

export type MobState = 'idle' | 'wander' | 'chase' | 'attack' | 'return' | 'flee' | 'dead';

export interface MobDropStack { item: string; count: number }

export interface Mob extends MobHandle {
  stats: MobStats;
  rig: Rig;
  def: SpawnDef;
  home: THREE.Vector3;
  state: MobState;
  stateT: number;
  speed: number;
  swingT: number;
  attackAnim: number;
  /** combat-feel lane: seconds of visible wind-up left (0 = none), and whether the swing currently
   *  winding has already shown its tell. Additive: damage timing never reads either. */
  tell: number;
  tellArmed: boolean;
  aggroed: boolean;
  stunT: number;
  fearT: number;
  dotDmg: number; dotT: number; dotLeft: number;
  deathT: number;
  corpseT: number;
  respawnT: number;
  safeT: number;
  phase: number;
  wander: THREE.Vector3;
  drops: MobDropStack[];
  copper: number;
  looted: boolean;
  vanished: boolean;
  candleLight: THREE.PointLight | null;
  hitFlash: number;
}

const CORPSE_SECONDS = 25;
const ATTACK_RANGE = 2.2;
/**
 * P1 spacing: how much room to leave beyond `aggro + ATTACK_RANGE` when separating sight-aggro spawns.
 * 7 m is not arbitrary: a thug wanders at 1.2 m/s (stats.wanderSpeed), so 5 s of idle wandering before a
 * pull is spotted covers 6 m of drift, and the player is knocked/moved mid-pull. The threshold the lore
 * lane quotes as their acceptance oracle is therefore: same-kind, non-pack neighbours must sit no closer
 * than stats.aggro + 2.2 + 7 (defias_thug: 9 + 2.2 + 7 = 18.2 m), measured on live spawn positions.
 */
const SPAWN_CLEARANCE_MARGIN = 2;
/**
 * P1-FLAKE: the roam a mob performs AFTER placement. doWander picks `r = Math.random() * m.def.radius`
 * (Enemy.ts:386-394), so every mob can stand anywhere inside its own SpawnDef radius at any moment,
 * forever. Separating the HOME points by `aggro + melee + margin` therefore does not bound the live
 * configuration at all: two `defias_thug` spawns 12.4 m apart with radii 6 and 3 can meet 3.4 m apart,
 * inside the 11.2 m chain threshold, which is the hazard the vineyard split was supposed to end. It is
 * also why a live-position spacing row reads red in one arm and green in another on a byte-identical
 * build: wander is `Math.random()`-scheduled, so the closeness is real and only its timing moves.
 * The requirement is now per-pair and includes BOTH roam budgets.
 */
/**
 * How far a kobold's candle light is worth compiling. The pool is 3 lights assigned to the 3 nearest
 * living candle-holders (updateCandles), and until now that assignment ran to any distance, so the
 * Abbey pose paid for three flames on kobolds nobody could see. 46 m is CampGlow.ts's own campfire
 * number — the repo has already decided that is the distance past which a small warm glow stops
 * being perceptible on this renderer — and tools/r3candle_percept.cjs re-measures it for the candle
 * specifically (per-distance crop RMSE with the same light forced on and off) instead of trusting
 * the borrowing.
 */
const CANDLE_LIGHT_RANGE = 46;

/**
 * EnemySystem — bestiary spawns + Classic AI FSM (plan §5, lore §6).
 *
 * States: idle/wander → chase → attack → return(evade) → dead; `flee` for kobolds ≤22 % HP
 * and for anything feared by Intimidating Shout. Defensive mobs (kobolds, wolves) only
 * aggro once struck — and shout their line on the first hit. Defias/Garrick are hostile at
 * 9 m (measured: `MOB_STATS.aggro` is a raw METRE radius at `Enemy.ts:172`, and the world is
 * metric, so the shipped 12 was 13.1 yd against Classic's 9-10 yd — see B18). Same-pack wolves
 * link at any distance through `packId`; **no kind-level pack chaining exists** — every
 * `assistRadius` in data/spawns.ts is 0 by design, so a 7-mob camp does not wipe the player.
 */
export class EnemySystem implements System {
  name = 'enemies';
  game!: Game;
  constructor(game: Game) { this.game = game; }

  mobs: Mob[] = [];
  /**
   * HOOK-SNAP (approved): how many spawns this system had to slide onto legal ground at placement. Counted
   * inside walkableNear() from the world's own predicate, so the number IS the truth the guard acted on
   * rather than a second estimate kept somewhere else. Surfaced on the debug snapshot for every QA sweep.
   */
  spawnNudged = 0;
  /** how many spawns had to be slid for spacing -- mob/mob clearance or off a quest interactable */
  spawnSeparated = 0;
  /** how many could NOT be separated legally -- the harness row asserts this is 0 */
  spawnCrowded = 0;
  private scene = new THREE.Group();
  private nextId = 1;
  /** up to 3 kobold candle lights (plan §1 light budget) */
  private candleLights: THREE.PointLight[] = [];
  private candleReassign = 0;
  private clock = 0;

  init(game: Game): void {
    this.game = game;
    RT.enemy = this;
    game.scene.add(this.scene);

    for (const light of this.candleLights) light.intensity = 0;
    for (let i = 0; i < 3; i++) {
      const l = new THREE.PointLight(0x9dff6a, 0, 6, 2);
      l.visible = false;
      this.candleLights.push(l);
      game.scene.add(l);
    }

    for (const def of SPAWNS) {
      for (let i = 0; i < def.count; i++) this.spawnMob(def, i);
    }
  }

  private ground(x: number, z: number): number {
    return this.game.world ? this.game.world.heightAt(x, z) : 0;
  }

  /**
   * The nearest point the world's OWN predicate accepts, or the original point when it is already fine.
   *
   * Why this exists: the spawn lattice below derives (hx, hz) from a centre + radius + index maths and never
   * asks the world whether the answer is standing ground. Measured on f658ba7 through the shipped seam
   * (`window.__game.world.isWalkable`, the same call PlayerAvatar.ts:208-209 uses to move the player):
   *   defias_thug_36        80.3,44.4   0 of 24 ring probes at 1.5 m walkable, outdoors
   *                         -> the player cannot stand within melee range, so the mob cannot be killed
   *   kobold_laborer_26     9.8,-130.2  frozen inside the mine, 34/34 samples unwalkable 700 ms apart
   * and `stepTowards` is gated on isWalkable (Enemy.ts:295-302), so a mob placed in a solid cell can never
   * leave it: it idles and wanders in place forever. With the parapet / garden-wall / gate-post bands just
   * gone solid in isWalkable (World.ts:368-382), a lattice that used to be legal can now be inside a wall,
   * which is exactly what happened to NPC trainee1 in the same merge.
   *
   * The search is constrained to the SAME VOLUME as the original point, because the first version of this
   * guard exempted interiors wholesale on the theory that mine floors are not in the nav grid by design.
   * indoors_census.cjs refuted that in the same sitting: 75 of 88 sampled indoor points in the mine ARE
   * walkable, and 9 probes within 2 m of the rock-embedded labourer are walkable AND indoors - so "indoors"
   * is not an excuse for an unwalkable point, and the exemption would have protected the very mob the guard
   * exists to free. Same-volume instead: a mine mob slides onto the mine floor beside it, an outdoor mob
   * stays outdoors, and nothing is ever teleported out of a building through a wall.
   */
  /**
   * P1 (spawns.ts:38, assigned) — no spawn lattice may park sight-aggro mobs inside each other's eye shot.
   *
   * The mechanism, because the data comment got it wrong once already: `assistRadius: 0` and no `packId`
   * do NOT make a camp pullable one at a time. `stats.aggro` is aggro-ON-SIGHT, tested per mob against
   * the player's own position, so a neighbour standing within `aggro` of where the player has to be to
   * swing (ATTACK_RANGE) joins any fight with no link of any kind. For `defias_thug` that radius is 9 m,
   * so the chain threshold is 11.2 m while the old `count: 5, radius: 15` lattice produced neighbours
   * 6.5–8.1 m apart.
   *
   * Two deliberate exclusions. A `packId` is a DESIGNED group — Garrick and his companion are supposed
   * to stand together, and separating them would be me editing someone else's intent with a formula — so
   * packs are exempt. And kinds with `aggro: 0` (the kobold vermin: they only engage what they are told
   * to, proven in docs/GAMEPLAY_AUDIT.md 11i) cannot chain by geometry at all, so they are left alone
   * rather than shuffled for a hazard they do not have.
   *
   * When no legal separated point exists inside 16 m the mob stays where it is and `spawnCrowded`
   * increments: a placement the world could not honour has to be visible, not smoothed over.
   */
  private clearanceFrom(spot: { x: number; z: number }, def: SpawnDef, stats: MobStats): { x: number; z: number } {
    const w = this.game.world;
    if (!w) return spot;
    // A mob may not be PARKED on a quest interactable either, and that rule is for every kind: Milly's
    // harvest crates sit in the same vineyard as the Defias camp, and a thug standing in the apron wins
    // the hover raycast there (measured with tools/qa/spawn_band_audit.cjs: the tooltip at a crate's own
    // projected pixel read "Defias Thug Level 4 ... Attacks on sight" instead of "Harvest Crate / Open
    // Crate"). Note what this does NOT claim: E-harvest is distance-based (Combat.interactNearest asks
    // nearestCrate(x, z, 3.4)) and quest-gated (Loot.ts:132-138), so a mob cannot block the objective --
    // the exposure is the tooltip and the click affordance. Placement-time separation reduces the overlap
    // at spawn and after every respawn; wander drift is a behaviour change this lane will not make while
    // the Enemy seam is shared with combat-feel (the H-10b precedent), and the probe above is its
    // acceptance oracle whenever it is made.
    const crateClear = this.awayFromInteractables(spot);
    if (!(stats.aggro > 0)) return crateClear;   // a kind with no sight cannot chain, proven in 11i
    // P1-FLAKE: the pack exemption was too wide. The intent was "do not pull a wolf off its partner",
    // and what the code said was "a mob in ANY pack need not be separated from ANYONE" -- so Garrick's
    // companion (radius 6, packId 'garrick') was parked 12.4 m from a vineyard thug, roam included 3.4 m
    // from it. A pack is exempt from being separated from ITS OWN pack only; every other same-kind
    // sight-aggro neighbour still has to be kept out of sight.
    const tooClose = (x: number, z: number) => this.mobs.some((m) => {
      if (!m.alive || m.kind !== def.kind) return false;
      if (def.packId && m.def.packId === def.packId) return false;      // same designed pack only
      const sight = Math.max(stats.aggro, m.stats?.aggro ?? 0);         // whoever can see the player
      if (!(sight > 0)) return false;
      const need = sight + ATTACK_RANGE + (def.radius ?? 0) + (m.def.radius ?? 0) + SPAWN_CLEARANCE_MARGIN;
      return Math.hypot(m.pos.x - x, m.pos.z - z) < need;
    });
    const free = this.awayFromInteractables(spot);
    if (!tooClose(free.x, free.z)) return free;
    // GATE-j — THE GUARD MUST NOT CURE ONE CHAIN PULL BY BUILDING ANOTHER. The spiral used to ask only
    // "is this point far enough from the same kind I was too close to?", and an earlier version of this
    // file answered that question for the lore lane's bounty picket by putting it 8.1 m from Garrick
    // Padfoot, whose sight is also 9 m and whose pack answers at any distance: the vineyard separation
    // then required 18+ m of a body that was standing inside the door fight's. A Level-6 volunteer died
    // twice at Garrick with him left on 51 hp (landmark lane, l3-shack-swap-a11). Separation that lands
    // the mob in the NEXT camp is not separation; it is the same defect with better paperwork.
    // So every candidate point is also asked whether it sits inside a DIFFERENT camp's neighbourhood —
    // any sight-aggro mob of another kind, over its own roam budget and this mob's. If no such point
    // exists, the guard does not improvise: it keeps the authored home and counts `spawnCrowded`, which
    // the smoke row reads. Two designed camps that cannot both stand where they were designed is a DATA
    // conflict for the owning lanes to settle in data, loudly — never something to hide by relocating a
    // quest-critical body at load time.
    const hostileCamp = (x: number, z: number) => this.mobs.some((m) => {
      if (!m.alive || m.kind === def.kind) return false;
      const sight = Math.max(m.stats?.aggro ?? 0, 0);
      if (!(sight > 0)) return false;                        // a body that cannot see the player cannot chain
      if (m.def.packId && m.def.packId === def.packId) return false;   // its own camp is its own camp
      const need = sight + ATTACK_RANGE + (m.def.radius ?? 0) + (def.radius ?? 0) + SPAWN_CLEARANCE_MARGIN;
      return Math.hypot(m.pos.x - x, m.pos.z - z) < need;
    });
    // the search has to reach at least the widest pair requirement (aggro + melee + both radii + margin),
    // so 16 m is not enough for a radius-7 pack neighbour: scale the ring with the requirement
    const reach = 2 + Math.max(8, stats.aggro + ATTACK_RANGE + 2 * (def.radius ?? 0) + SPAWN_CLEARANCE_MARGIN);
    const indoors = w.isIndoors(spot.x, spot.z);
    for (let r = 2; r <= reach; r += 1.5) {
      for (let k = 0; k < 20; k++) {
        const a = (k / 20) * Math.PI * 2 + r * 0.7;          // spiral, so rings do not share angles
        const nx = spot.x + Math.cos(a) * r, nz = spot.z + Math.sin(a) * r;
        if (!w.isWalkable(nx, nz) || w.inRiver(nx, nz)) continue;
        if (w.isIndoors(nx, nz) !== indoors) continue;        // same-volume rule as walkableNear
        if (tooClose(nx, nz) || hostileCamp(nx, nz)) continue;
        this.spawnSeparated++;
        return { x: nx, z: nz };
      }
    }
    this.spawnCrowded++;
    return spot;
  }

  /**
   * Slides a spawn off a quest interactable (a harvest crate) if it landed on one. 2.5 m: the shipped
   * harvest range is 3.4 m, so a mob at 2.5 m or more is no longer the nearest thing to the player's
   * click, and the crate's own hover pixel is its own.
   */
  private awayFromInteractables(spot: { x: number; z: number }): { x: number; z: number } {
    // LIMIT, stated because an inert guard is worse than none: main.ts constructs EnemySystem (line 55)
    // BEFORE LootSystem (line 57) and the crate list is built from scene geometry inside LootSystem's own
    // constructor, so during the BOOT placement pass this sees no crates and returns untouched -- the rule
    // binds from the first RESPAWN onward. Whether boot placement actually parks anything in an apron is
    // therefore answered by measurement (tools/qa/spawn_band_audit.cjs samples crate distances at rest,
    // before the probe moves the player), not by the existence of this code. Making it bind at boot needs
    // either loot constructed first or the crate table handed to Enemy -- both are a main.ts change, which
    // is outside this lane's fence, so it is reported rather than done.
    const crates = (this.game.loot && (this.game.loot as unknown as { crates?: { pos: { x: number; z: number }; taken: boolean }[] }).crates)
      || (RT.loot && (RT.loot as unknown as { crates?: { pos: { x: number; z: number }; taken: boolean }[] }).crates);
    if (!crates || !crates.length) return spot;
    const onOne = (x: number, z: number) => crates.some((c) => !c.taken && Math.hypot(c.pos.x - x, c.pos.z - z) < 2.5);
    if (!onOne(spot.x, spot.z)) return spot;
    const w = this.game.world;
    if (!w) return spot;
    const indoors = w.isIndoors(spot.x, spot.z);
    for (let r = 1; r <= 8; r += 1) {
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2 + r * 0.7;
        const nx = spot.x + Math.cos(a) * r, nz = spot.z + Math.sin(a) * r;
        if (!w.isWalkable(nx, nz) || w.inRiver(nx, nz)) continue;
        if (w.isIndoors(nx, nz) !== indoors) continue;
        if (onOne(nx, nz)) continue;
        this.spawnSeparated++;
        return { x: nx, z: nz };
      }
    }
    this.spawnCrowded++;            // same honesty rule as the spacing guard: report what it could not fix
    return spot;
  }

  private walkableNear(x: number, z: number): { x: number; z: number } {
    const w = this.game.world;
    if (!w || w.isWalkable(x, z)) return { x, z };
    const indoors = w.isIndoors(x, z);
    for (let r = 0.5; r <= 6; r += 0.5) {
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2 + r * 0.7;      // spiral, so rings do not share angles
        const nx = x + Math.cos(a) * r, nz = z + Math.sin(a) * r;
        // inRiver too: isWalkable answers true for a bridge deck, and a mob slid onto the deck
        // or into the shallows would be stuck in exactly the way this guard exists to prevent
        if (w.isWalkable(nx, nz) && !w.inRiver(nx, nz) && w.isIndoors(nx, nz) === indoors) {
          this.spawnNudged++;
          return { x: nx, z: nz };
        }
      }
    }
    return { x, z };   // give up rather than move a mob 6+ m away from its designed camp
  }

  private spawnMob(def: SpawnDef, index: number): void {
    const stats = MOB_STATS[def.kind];
    const rig = this.buildModel(def.kind);
    const a = (index / Math.max(1, def.count)) * Math.PI * 2 + def.center.x * 0.13;
    const spread = def.count > 1 ? def.radius * 0.55 : 2;
    const hx = def.center.x + Math.cos(a) * spread * (0.5 + ((index * 37) % 11) / 18);
    const hz = def.center.z + Math.sin(a) * spread * (0.5 + ((index * 53) % 9) / 16);

    // One validated point fixes all three, because pos, home and wander are all clones of this transform
    // (lines 108-117) - and respawn walks a mob back to `home`, so the guard covers respawns for free.
    // one validated, separated point fixes all three, because pos/home/wander clone this transform
    const spot = this.clearanceFrom(this.walkableNear(hx, hz), def, stats);
    rig.root.position.set(spot.x, this.ground(spot.x, spot.z), spot.z);
    rig.root.rotation.y = Math.random() * Math.PI * 2;
    const id = `${def.kind}_${this.nextId++}`;
    this.scene.add(rig.root);
    registerPickable(rig.root, 'mob', id);

    const mob: Mob = {
      id, kind: def.kind, name: stats.name, level: stats.level,
      hp: stats.hp, maxHp: stats.hp, pos: rig.root.position.clone(), object3d: rig.root,
      alive: true, targetable: true,
      stats, rig, def,
      home: rig.root.position.clone(),
      state: 'idle', stateT: Math.random() * 3, speed: 0, swingT: Math.random() * stats.swingTime,
      attackAnim: 0, tell: 0, tellArmed: false, aggroed: false, stunT: 0, fearT: 0,
      dotDmg: 0, dotT: 0, dotLeft: 0,
      deathT: 0, corpseT: 0, respawnT: 0, safeT: 0,
      phase: Math.random() * 6.28,
      wander: rig.root.position.clone(),
      drops: rollDrops(stats), copper: 0, looted: false, vanished: false,
      candleLight: null, hitFlash: 0,
    };
    mob.copper = randInt(stats.copper[0], stats.copper[1]);
    this.mobs.push(mob);
  }

  private buildModel(kind: MobKind): Rig {
    // The bestiary's Forma gear (QA round 3 #4): every kobold gets the candle-helmet that is its
    // silhouette cue, every Defias gets the blood-red bandana + hood. Both are additive swaps that
    // leave the procedural body on if the asset is absent.
    const gear = (rig: Rig): Rig => { equipHuman(rig, gearForMob(kind)); return rig; };
    const kobold = (v: 'vermin' | 'worker' | 'laborer'): Rig => {
      const rig = buildKobold(v) as KoboldRig;
      equipKobold(rig);
      return rig;
    };
    switch (kind) {
      case 'kobold_vermin': return kobold('vermin');
      case 'kobold_worker': return kobold('worker');
      case 'kobold_laborer': return kobold('laborer');
      case 'timber_wolf': return buildWolf('timber');
      case 'young_wolf': return buildWolf('young');
      case 'defias_thug':
        return gear(buildHuman({
          skin: 0xd9a066, hair: 0x5a3a22, shirt: 0x556b4a, pants: 0x4a4a33, boots: 0x5a340b,
          weapon: 'sword', belt: 0x2f2418, apron: 0x6b4a2a, // bandana lives on the Forma hood (P1-2)
        }));
      case 'garrick_padfoot':
        return gear(buildHuman({
          skin: 0xe8bc8a, hair: 0xc2a15a, shirt: 0x9c2f2f, pants: 0x8c3a3a, boots: 0x4a2f2f,
          weapon: 'dagger', scale: 1.07, belt: 0x3a3a44, mail: false, // bandana lives on the Forma hood (P1-2)
        }));
    }
  }

  update(dt: number, now: number): void {
    this.clock += dt;
    const player = this.game.player;
    const combat = RT.combat;
    if (!player) return;
    const pPos = player.position;
    const playerDead = !!combat?.playerDead;
    const playing = RT.phase === 'play';

    for (const m of this.mobs) {
      if (!m.alive) { this.updateDead(m, dt); continue; }

      // --- damage over time (Rend) ---
      if (m.dotLeft > 0) {
        m.dotT -= dt;
        if (m.dotT <= 0) {
          m.dotT = 1;
          m.dotLeft -= 1;
          this.applyDot(m);
          if (!m.alive) continue;
        }
      }
      if (m.hitFlash > 0) m.hitFlash = Math.max(0, m.hitFlash - dt * 4);
      if (m.stunT > 0) m.stunT -= dt;
      if (m.fearT > 0) m.fearT -= dt;
      if (m.attackAnim > 0) m.attackAnim = Math.max(0, m.attackAnim - dt / m.stats.swingTime);

      const distToPlayer = dist2D(m.pos.x, m.pos.z, pPos.x, pPos.z);

      // --- hostile aggro on sight (Defias / Garrick only: kobolds & wolves are defensive) ---
      if (!m.aggroed && m.fearT <= 0 && playing && !playerDead && m.stats.aggro > 0 && distToPlayer < m.stats.aggro) {
        this.aggro(m, false);
      }
      if (m.fearT > 0 && m.state !== 'flee' && m.state !== 'dead') { m.state = 'flee'; m.safeT = 0; }

      // --- fleeing kobold recovers once safely away ---
      if (m.state === 'flee') {
        m.safeT += distToPlayer > 14 ? dt * 2.5 : dt;
        if (m.safeT > 5 && m.hp / m.maxHp > 0.55) {
          m.state = 'return'; m.stateT = 0; m.aggroed = false; m.fearT = 0;
        }
      }

      m.speed = 0;
      switch (m.state) {
        case 'idle': this.doWander(m, dt, true); break;
        case 'wander': this.doWander(m, dt, false); break;
        case 'chase': this.doChase(m, dt, distToPlayer); break;
        case 'attack': this.doAttack(m, dt, distToPlayer, pPos); break;
        case 'return': this.doReturn(m, dt); break;
        case 'flee': this.doFlee(m, dt, pPos); break;
        case 'dead': break;
      }
      if (m.stunT > 0) m.speed = 0;

      // leash: dragged too far from home → evade, walk back, heal
      if ((m.state === 'chase' || m.state === 'attack') && dist2D(m.pos.x, m.pos.z, m.home.x, m.home.z) > m.stats.leash) {
        this.evade(m);
      }

      // sync handle + model transform
      m.pos.set(m.rig.root.position.x, this.ground(m.pos.x, m.pos.z), m.rig.root.position.z);
      m.rig.root.position.y = m.pos.y;
      animateRig(m.rig, now, m.speed, m.phase, { attack: m.attackAnim, flee: m.state === 'flee' });
    }

    this.updateCandles(dt, pPos);
  }

  private applyDot(m: Mob): void {
    this.damage(m, m.dotDmg, false, true);
  }

  // ---------------------------------------------------------------- behaviours

  private doWander(m: Mob, dt: number, isIdle: boolean): void {
    m.stateT -= dt;
    if (m.stateT <= 0) {
      m.stateT = 3 + Math.random() * 5;
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * m.def.radius;
      m.wander.set(m.home.x + Math.cos(a) * r, 0, m.home.z + Math.sin(a) * r);
      m.state = 'wander';
    }
    if (isIdle) return;
    const d = dist2D(m.pos.x, m.pos.z, m.wander.x, m.wander.z);
    if (d > 0.7) {
      this.stepTowards(m, m.wander.x, m.wander.z, m.stats.wanderSpeed, dt);
    } else {
      m.state = 'idle';
      m.stateT = 2 + Math.random() * 4;
    }
  }

  private doChase(m: Mob, dt: number, distToPlayer: number): void {
    const p = this.game.player;
    if (!p || RT.combat?.playerDead) { this.evade(m); return; }
    if (distToPlayer <= ATTACK_RANGE) { m.state = 'attack'; m.stateT = 0; return; }
    this.stepTowards(m, p.position.x, p.position.z, m.stats.chaseSpeed, dt);
  }

  private doAttack(m: Mob, dt: number, distToPlayer: number, pPos: THREE.Vector3): void {
    const face = Math.atan2(pPos.x - m.pos.x, pPos.z - m.pos.z);
    m.rig.root.rotation.y = approachAngle(m.rig.root.rotation.y, face, dt * 5);
    if (distToPlayer > ATTACK_RANGE * 1.35) { m.state = 'chase'; return; }
    if (m.stunT > 0 || m.fearT > 0) return;
    if (distToPlayer > ATTACK_RANGE * 0.95) {
      this.stepTowards(m, pPos.x, pPos.z, m.stats.chaseSpeed * 0.6, dt);
    }
    m.swingT -= dt;
    // combat-feel lane — THE TELEGRAPH. A swing that arrives with no warning is unreadable at
    // 1280x720 and unfair at 4 fps, so the wind-up is announced MOB_WINDUP_S before the hit and
    // exactly once per swing. Damage below fires on the schedule it always did: the tell is
    // additive, it never delays or advances a blow, and nothing here reads `tell`.
    if (m.tell > 0) m.tell = Math.max(0, m.tell - dt);
    if (m.tellArmed && m.swingT <= 0) m.tellArmed = false;      // the swing landed: re-arm
    if (!m.tellArmed && m.swingT > 0 && m.swingT <= MOB_WINDUP_S) {
      m.tellArmed = true;
      m.tell = m.swingT;
      this.game.bus.emit('mob.telegraph', { mob: m, windup: m.swingT });
    }
    if (m.swingT <= 0) {
      m.swingT = m.stats.swingTime;
      m.attackAnim = 1;
      const dmg = Math.round(rand(m.stats.dmg[0], m.stats.dmg[1]) * (0.9 + Math.random() * 0.2));
      this.game.bus.emit('combat.swing', { source: 'mob', hit: true, crit: false });
      this.game.bus.emit('combat.playerHit', { amount: dmg, source: m });
      this.emitSfx(m.stats.kind === 'wolf' ? 'wolf_bite' : 'hit_flesh');
    }
  }

  private doReturn(m: Mob, dt: number): void {
    const d = dist2D(m.pos.x, m.pos.z, m.home.x, m.home.z);
    if (d < 0.8) {
      m.hp = m.maxHp;
      m.state = 'idle'; m.stateT = 1 + Math.random() * 3;
      return;
    }
    this.stepTowards(m, m.home.x, m.home.z, m.stats.chaseSpeed * 1.15, dt);
    m.hp = Math.min(m.maxHp, m.hp + m.maxHp * 0.25 * dt); // evade regen
  }

  private doFlee(m: Mob, dt: number, pPos: THREE.Vector3): void {
    const away = Math.atan2(m.pos.x - pPos.x, m.pos.z - pPos.z);
    let tx = m.pos.x + Math.sin(away) * 8;
    let tz = m.pos.z + Math.cos(away) * 8;
    // never run further than the leash allows — they corner near their camp
    if (dist2D(tx, tz, m.home.x, m.home.z) > m.stats.leash * 0.8) {
      tx = m.home.x; tz = m.home.z;
    }
    this.stepTowards(m, tx, tz, m.stats.fleeSpeed, dt);
  }

  /** moves the mob, refuses to swim or leave the valley, faces travel direction */
  private stepTowards(m: Mob, tx: number, tz: number, speed: number, dt: number): void {
    const dx = tx - m.pos.x, dz = tz - m.pos.z;
    const d = Math.hypot(dx, dz) || 1;
    const step = Math.min(speed * dt, d);
    const nx = m.pos.x + (dx / d) * step;
    const nz = m.pos.z + (dz / d) * step;
    const w = this.game.world;
    if (!w || w.isWalkable(nx, nz)) {
      m.rig.root.position.x = nx;
      m.rig.root.position.z = nz;
      m.speed = speed;
    } else {
      // blocked (the river, the ridge): slide sideways along the obstacle
      const sx = m.pos.x + (dz / d) * step, sz = m.pos.z - (dx / d) * step;
      if (w.isWalkable(sx, sz)) {
        m.rig.root.position.x = sx;
        m.rig.root.position.z = sz;
        m.speed = speed * 0.7;
      }
    }
    m.rig.root.rotation.y = approachAngle(m.rig.root.rotation.y, Math.atan2(dx, dz), dt * 6);
  }

  // ---------------------------------------------------------------- state transitions

  /** First blood / sighted: shout the Classic line and pull the pack. */
  aggro(m: Mob, byPlayer: boolean): void {
    if (!m.alive || m.aggroed) return;
    m.aggroed = true;
    m.state = 'chase';
    m.safeT = 0;
    const line = m.stats.aggroLine;
    this.game.bus.emit('mob.aggro', { kind: m.kind, line });
    if (line) {
      this.game.bus.emit('chat', { channel: 'mob', text: `${m.name}: ${line}` });
    }
    if (m.stats.aggroSfx) this.emitSfx(m.stats.aggroSfx);
    void byPlayer;

    // Linked assist — lore §6 names exactly one link: the wolf pair ("attacking one
    // aggroes the partner at any distance — implement as shared tag-id assist"), so a
    // shared packId always answers the call, however far away. Everything else has to
    // be standing right beside it: chaining every same-kind mob inside 10 m turned the
    // first Kobold Vermin pull of the game into a 7-mob camp wipe at level 1, which
    // dead-ends the whole 8-kill objective.
    for (const other of this.mobs) {
      if (other === m || !other.alive || other.aggroed) continue;
      const samePack = m.def.packId !== undefined && other.def.packId === m.def.packId;
      const touching = other.kind === m.kind &&
        dist2D(other.pos.x, other.pos.z, m.pos.x, m.pos.z) < m.stats.assistRadius;
      if (samePack || touching) {
        other.aggroed = true;
        other.state = 'chase';
      }
    }
  }

  private evade(m: Mob): void {
    m.aggroed = false;
    m.state = 'return';
    m.stateT = 0;
    m.fearT = 0;
    m.stunT = 0;
    m.dotLeft = 0;
  }

  /** Called by CombatSystem for every source of damage on a mob. */
  damage(m: Mob, amount: number, crit: boolean, byPlayer: boolean): boolean {
    if (!m.alive) return false;
    this.aggro(m, byPlayer);
    const before = m.hp;
    m.hp = Math.max(0, m.hp - amount);
    m.hitFlash = 1;
    m.safeT = 0;
    // Every floating number now routes through src/ui/combatText.ts (the merge-gate port): the four
    // direct RT.floaters.spawn sites main carried are gone, and this event is their replacement.
    // combat-feel lane: `overkill` is measured against the health that was there BEFORE the hit, so
    // the text layer can print a genuinely bigger number instead of guessing from the total.
    this.game.bus.emit('combat.hit', {
      target: m, amount: Math.round(amount), crit,
      overkill: Math.round(amount - before) > 0,
    });

    // kobolds break and run below 22 % (lore §5/§6: "Yiieeeee! Me run!")
    if (byPlayer && m.stats.kind === 'kobold' && m.hp > 0 && m.hp / m.maxHp <= 0.22 && m.fearT <= 0) {
      m.state = 'flee';
      m.safeT = 0;
      m.aggroed = false;
      // pos is a borrowed same-frame reference (types.ts P2-2) so VFX anchors the dust trail
      // on the shout instead of guessing by kind (contract 3H merge note).
      this.game.bus.emit('mob.flee', { kind: m.kind, line: m.stats.fleeLine, pos: m.pos });
      this.game.bus.emit('chat', { channel: 'mob', text: `${m.name}: ${m.stats.fleeLine ?? 'Yiieeeee! Me run!'}` });
      this.emitSfx('kobold_squeak');
    }
    if (m.hp <= 0) { this.kill(m, byPlayer); return true; }
    return false;
  }

  kill(m: Mob, byPlayer: boolean): void {
    if (!m.alive) return;
    m.alive = false;
    m.targetable = false;
    m.hp = 0;
    m.state = 'dead';
    m.deathT = 0;
    m.corpseT = CORPSE_SECONDS;
    m.respawnT = Math.max(12, m.def.respawn);
    m.dotLeft = 0;
    m.rig.root.rotation.x = 0;
    this.game.bus.emit('mob.died', { kind: m.kind, npcId: m.id, pos: m.pos.clone(), handle: m });
    this.emitSfx(m.stats.kind === 'wolf' ? 'wolf_yelp' : 'mob_death');
    if (byPlayer) {
      RT.combat?.addXp(m.stats.xp);
      RT.combat?.noteKill(m.kind);
      // The '+N XP' floater main drew here now comes from combatText, which pairs this kill's
      // mob.died (position + kind) with the xp.gained that addXp emits a line later.
    }
    if (m.candleLight) { m.candleLight.visible = false; m.candleLight.intensity = 0; m.candleLight = null; }
  }

  private updateDead(m: Mob, dt: number): void {
    m.deathT += dt;
    // GAME-SPAWN1 (docs/GAMEPLAY_AUDIT.md §2): the respawn countdown now runs from the moment of
    // death. It used to tick only inside the `vanished` branch, i.e. after the whole corpse fade,
    // so a mob's real cycle was CORPSE_SECONDS + max(12, respawn): a pack that says `respawn: 15`
    // refilled in 40 s, which starves the 8- and 10-count kill/loot objectives (measured: only 7
    // Kobold Vermin alive against an objective of 8, and 90 s of unsatisfiable time on the 10-count
    // worker quest). The corpse is deliberately NOT shortened — it stays visible and clickable for
    // the full CORPSE_SECONDS, because interact_loot_corpse and the loot path depend on it — so the
    // cycle becomes max(CORPSE_SECONDS, respawn) rather than the sum.
    m.respawnT -= dt;
    if (m.vanished) {
      if (m.respawnT <= 0) this.respawn(m);
      return;
    }
    animateRig(m.rig, this.clock, 0, m.phase, { dead: Math.min(1, m.deathT * 1.6) });
    m.corpseT -= dt;
    if (m.corpseT <= 0) {
      // unlooted quest items are never lost (plan §12: every objective re-obtainable)
      if (!m.looted) RT.loot?.autoCollectQuestItems(m);
      m.vanished = true;
      m.rig.root.visible = false;
    }
  }

  private respawn(m: Mob): void {
    m.hp = m.maxHp;
    m.alive = true;
    m.targetable = true;
    m.state = 'idle';
    m.stateT = 1 + Math.random() * 3;
    m.aggroed = false;
    m.deathT = 0; m.corpseT = 0; m.looted = false; m.vanished = false;
    m.drops = rollDrops(m.stats);
    m.copper = randInt(m.stats.copper[0], m.stats.copper[1]);
    m.stunT = 0; m.fearT = 0; m.dotLeft = 0; m.attackAnim = 0;
    m.tell = 0; m.tellArmed = false;                     // combat-feel lane: no stale telegraph
    m.rig.root.visible = true;
    m.rig.root.rotation.set(0, Math.random() * Math.PI * 2, 0);
    m.rig.root.position.copy(m.home);
    m.pos.copy(m.home);
    if (RT.combat?.target === m) RT.combat.clearTarget();
  }

  /** corpse → nothing: mark looted so no auto-collect happens */
  markLooted(m: Mob): void {
    // GAME-1 (docs/GAMEPLAY_AUDIT.md §3): quest items are secured the moment the loot window
    // closes. Previously `m.drops = []` here deleted a quest item the player had not clicked, and
    // nothing could recover it — a `looted` corpse is force-closed by Loot.ts:55 and skipped by
    // the vanish-time auto-collect at Enemy.ts:416, so the objective just vanished. grant() now
    // exempts quest items from the bag cap, so this always succeeds. Non-quest drops keep
    // Classic's behaviour: whatever you did not click stays behind.
    RT.loot?.autoCollectQuestItems(m);
    m.looted = true;
    m.drops = [];
    m.copper = 0;
  }

  /** Intimidating Shout: everyone within r runs in fear for `dur` seconds. */
  fearNear(x: number, z: number, r: number, dur: number): number {
    let n = 0;
    for (const m of this.mobs) {
      if (!m.alive) continue;
      if (dist2D(m.pos.x, m.pos.z, x, z) > r) continue;
      m.fearT = dur;
      m.state = 'flee';
      m.safeT = 0;
      m.aggroed = false;
      n++;
      this.game.bus.emit('mob.flee', { kind: m.kind, line: m.stats.fleeLine });
      if (m.stats.fleeLine) this.game.bus.emit('chat', { channel: 'mob', text: `${m.name}: ${m.stats.fleeLine}` });
    }
    if (n) this.emitSfx('shout');
    return n;
  }

  stun(m: Mob, dur: number): void { m.stunT = dur; }

  // ---------------------------------------------------------------- kobold candles

  private updateCandles(dt: number, pPos: THREE.Vector3): void {
    this.candleReassign -= dt;
    if (this.candleReassign <= 0) {
      this.candleReassign = 0.5;
      // light the 3 nearest living kobolds only (budget: 3 point lights)
      const lit: Mob[] = [];
      for (const m of this.mobs) {
        if (!m.alive || !(m.rig as KoboldRig).candle) continue;
        m.candleLight = null;
        lit.push(m);
      }
      lit.sort((a, b) => dist2D(a.pos.x, a.pos.z, pPos.x, pPos.z) - dist2D(b.pos.x, b.pos.z, pPos.x, pPos.z));
      // The three-light budget is already the nearest three to the hero, but "nearest" had no
      // ceiling: a light was ON for every one of them, however far, so standing at the Abbey (the
      // pose every fps row in this repo is scored at) the scene carried three lit candles for
      // kobolds 90 m away and off camera. That is not free — three.js sizes a material's light loop
      // by the number of lights VISIBLE IN THE SCENE, and the mine's four lanterns were measured at
      // +150 ms/frame at equal pixels for exactly that reason (qa-fleet loot3arm-confirm; the light
      // census in playtests/round3/fix-loot-quests-mine/fps_ab5 counted these three at every pose,
      // including the Abbey, on both arms).
      //
      // So the ceiling is the repo's own campfire idiom (CampGlow hides its pools past 46 m, the
      // falls foam past 60 m): past this distance a candle flame cannot land on anything the player
      // can see, so the light goes out and the scene's light count drops. Distance rather than a
      // frustum test is the deliberate choice: this block re-runs every 0.5 s, and a frustum test
      // would flip a light every time the player orbits the camera at the edge of frame — a strobe,
      // which is worse than the cost being saved. The radius is checked against perceptibility in
      // tools/r3candle_percept.cjs (crop RMSE with the same light forced on and off), and a lit mob
      // in the near field is proved unchanged by the screenshot pair in the same evidence folder.
      const seen = lit.filter((m) => dist2D(m.pos.x, m.pos.z, pPos.x, pPos.z) <= CANDLE_LIGHT_RANGE);
      for (let i = 0; i < this.candleLights.length; i++) {
        const light = this.candleLights[i];
        const m = seen[i];
        if (!m) { light.visible = false; light.intensity = 0; continue; }
        const candle = (m.rig as KoboldRig).candle;
        candle.add(light);
        // the Forma candle-crown moves the flame (it stands 0.32 m above the crown it fits over);
        // the asset stamps flameAnchor when it lands, and the procedural cap keeps the old height.
        const anchor = candle.userData.flameAnchor as [number, number, number] | undefined;
        if (anchor) light.position.set(anchor[0], anchor[1], anchor[2]);
        else light.position.set(0, 1.12, 0.11);
        light.visible = true;
        m.candleLight = light;
      }
    }
    // flicker
    for (const light of this.candleLights) {
      if (!light.visible) continue;
      light.intensity = 2.2 + Math.sin(this.clock * 21 + light.id) * 0.5 + Math.random() * 0.35;
    }
    // candle flame pulse
    for (const m of this.mobs) {
      const candle = (m.rig as KoboldRig).candle;
      if (!candle || !m.alive) continue;
      const flame = candle.getObjectByName('flame') as THREE.Mesh | undefined;
      if (flame) {
        const s = 1 + Math.sin(this.clock * 9 + m.phase) * 0.16 + Math.random() * 0.06;
        flame.scale.setScalar(s);
      }
    }
  }

  // ---------------------------------------------------------------- queries

  targetableMobs(): MobHandle[] { return this.mobs.filter((m) => m.alive && m.targetable); }

  find(id: string): Mob | undefined { return this.mobs.find((m) => m.id === id); }

  /** mobs that can be Tab-targeted: alive + within range (aggroed ones always eligible) */
  candidates(x: number, z: number, camYaw: number, range = 30): Mob[] {
    const fx = Math.sin(camYaw), fz = Math.cos(camYaw);
    const out: Mob[] = [];
    for (const m of this.mobs) {
      if (!m.alive || !m.targetable) continue;
      const dx = m.pos.x - x, dz = m.pos.z - z;
      const d = Math.hypot(dx, dz);
      if (d > range) continue;
      if (!m.aggroed && d > 0.5) {
        const dot = (dx / d) * fx + (dz / d) * fz;
        if (dot < 0.0) continue;             // ±45° frontal cone ≈ cos 75°
      }
      out.push(m);
    }
    out.sort((a, b) =>
      dist2D(a.pos.x, a.pos.z, x, z) - dist2D(b.pos.x, b.pos.z, x, z));
    return out;
  }

  /** nearest live mob to a point (used by Charge + Intimidating Shout) */
  nearestMob(x: number, z: number, r: number): Mob | null {
    let best: Mob | null = null, bd = r;
    for (const m of this.mobs) {
      if (!m.alive) continue;
      const d = dist2D(m.pos.x, m.pos.z, x, z);
      if (d < bd) { bd = d; best = m; }
    }
    return best;
  }

  /** live corpse/crate pick lookup for the click router */
  /** nearest still-lootable corpse (E-key looting, like Classic's click-the-corpse) */
  nearestCorpse(x: number, z: number, r = 3.2): Mob | null {
    let best: Mob | null = null, bd = r;
    for (const m of this.mobs) {
      if (m.alive || m.vanished || m.looted) continue;
      const d = dist2D(m.pos.x, m.pos.z, x, z);
      if (d < bd) { bd = d; best = m; }
    }
    return best;
  }

  corpseAt(id: string): Mob | undefined {
    const m = this.find(id);
    return m && !m.alive && !m.vanished ? m : undefined;
  }

  private emitSfx(name: string): void {
    this.game.bus.emit('sfx', { name });
  }

}

// ---------------------------------------------------------------- helpers

function rollDrops(stats: MobStats): MobDropStack[] {
  const out: MobDropStack[] = [];
  for (const d of stats.drops) {
    if (Math.random() <= d.chance) {
      const found = out.find((s) => s.item === d.item);
      if (found) found.count += d.count; else out.push({ item: d.item, count: d.count });
    }
  }
  return out;
}

function rand(lo: number, hi: number): number { return lo + Math.random() * (hi - lo); }
function randInt(lo: number, hi: number): number { return Math.round(rand(lo, hi)); }

/** nameplate / floater anchor height above the ground for a given mob */
export function anchorY(m: Mob): number {
  return m.stats.kind === 'wolf' ? 0.95 : m.stats.kind === 'kobold' ? 1.15 : 1.75;
}

export const MOB_ATTACK_RANGE = ATTACK_RANGE;
export const MOB_CORPSE_SECONDS = CORPSE_SECONDS;
