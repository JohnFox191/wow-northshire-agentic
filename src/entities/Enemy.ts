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
 * How far a kobold's candle light is worth compiling. The pool is 3 lights assigned to the 3 nearest
 * living candle-holders (updateCandles), and until now that assignment ran to any distance, so the
 * Abbey pose paid for three flames on kobolds nobody could see. 46 m is CampGlow.ts's own campfire
 * number — the repo has already decided that is the distance past which a small warm glow stops
 * being perceptible on this renderer — and tools/r3candle_percept.cjs re-measures it for the candle
 * specifically (per-distance crop RMSE with the same light forced on and off) instead of trusting
 * the borrowing.
 */
const CANDLE_LIGHT_RANGE = 46;
/** how many consecutive 0.5 s checks a candle must sit beyond the ceiling before its light is dropped */
const CANDLE_HOLDOFF_CHECKS = 4;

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
  private scene = new THREE.Group();
  private nextId = 1;
  /** up to 3 kobold candle lights (plan §1 light budget) */
  private candleLights: THREE.PointLight[] = [];
  private candleReassign = 0;
  /** mob id -> consecutive 0.5 s checks on which it sat past CANDLE_LIGHT_RANGE (candle hysteresis) */
  private candleOutFor = new Map<string, number>();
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

  private spawnMob(def: SpawnDef, index: number): void {
    const stats = MOB_STATS[def.kind];
    const rig = this.buildModel(def.kind);
    const a = (index / Math.max(1, def.count)) * Math.PI * 2 + def.center.x * 0.13;
    const spread = def.count > 1 ? def.radius * 0.55 : 2;
    const hx = def.center.x + Math.cos(a) * spread * (0.5 + ((index * 37) % 11) / 18);
    const hz = def.center.z + Math.sin(a) * spread * (0.5 + ((index * 53) % 9) / 16);

    rig.root.position.set(hx, this.ground(hx, hz), hz);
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
      attackAnim: 0, aggroed: false, stunT: 0, fearT: 0,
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
    m.hp = Math.max(0, m.hp - amount);
    m.hitFlash = 1;
    m.safeT = 0;
    RT.floaters?.spawn(String(Math.round(amount)), { x: m.pos.x, y: m.pos.y + anchorY(m), z: m.pos.z }, crit ? 'crit' : 'player');
    this.game.bus.emit('combat.hit', { target: m, amount: Math.round(amount), crit });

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
      RT.floaters?.spawn(`+${m.stats.xp} XP`, { x: m.pos.x, y: (m.stats.kind === 'wolf' ? 0.9 : 1.6) + 0.4, z: m.pos.z }, 'xp');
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
      // HYSTERESIS, and why it is here rather than in a measurement. Distance was chosen over a frustum
      // test because this block re-runs every 0.5 s; but a bare distance ceiling has the same disease at
      // its own edge. The churn instrument (tools/r3candle_churn.cjs) watched the boundary for 8 s and
      // recorded the nearest candle-holder swinging from 1.9 m to 13.4 m inside one window — kobolds
      // wander, and a camp sitting near the ceiling therefore crosses it routinely. Without a memory a
      // light there blinks once per crossing, which is the strobe this whole block exists to avoid.
      //
      // The rate could not be measured on this host (every churn row reports `samplingHonest: false`: an
      // 8 s window at a 100 ms cadence yielded 3 grabs under the fleet's load, so no rate is quotable),
      // so the class is closed BY CONSTRUCTION instead of by a number, which is the cheap and honest
      // option the QA lead pre-approved. Rule: a candle LIGHTS IMMEDIATELY on entering the ceiling, and
      // goes out only after CANDLE_HOLDOFF_CHECKS consecutive checks beyond it — about two seconds of
      // real distance, so a player who walks away does see the flame go out, but a kobold pacing at the
      // edge cannot make it flicker. Entering is never delayed, so nothing is dimmer than it should be.
      const inside = new Map<string, boolean>();
      for (const m of lit) {
        const far = dist2D(m.pos.x, m.pos.z, pPos.x, pPos.z) > CANDLE_LIGHT_RANGE;
        const streak = far ? (this.candleOutFor.get(m.id) ?? 0) + 1 : 0;
        this.candleOutFor.set(m.id, streak);
        inside.set(m.id, !far || streak < CANDLE_HOLDOFF_CHECKS);
      }
      const seen = lit.filter((m) => inside.get(m.id));
      // forget mobs that no longer exist so the map cannot grow with the bestiary
      if (this.candleOutFor.size > lit.length + 8) {
        const live = new Set(lit.map((m) => m.id));
        for (const id of [...this.candleOutFor.keys()]) if (!live.has(id)) this.candleOutFor.delete(id);
      }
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
