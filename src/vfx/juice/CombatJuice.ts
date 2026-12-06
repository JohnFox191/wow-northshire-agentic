/**
 * CombatJuice — the combat-feel lane's WORLD-VFX layer (owner: worker `combat-vfx-juice`).
 *
 * What this layer adds to a fight, and why each piece is keyed to the bus row it reads:
 *
 *  · **Blade trail on the real weapon path** (`combat.swing`, source player). Samples
 *    `findHeroSockets(player.object3d).handR` every frame through the 0.5 s attack animation and
 *    lays a fading ribbon through the sampled grip+tip poses (`RibbonTrail`). The pre-lane effect
 *    it replaces was one crescent decal pinned to `player.position + facing`; that reads the same
 *    whether the arm is coiled or finished, and it detaches from the weapon the moment the camera
 *    moves. This one cannot: its vertices ARE the weapon's positions.
 *  · **Impact read** (`combat.hit`): a tight white spark fan biased away from the player, plus the
 *    small hot core quad (`BURST_FRAG` knob 0). Scales with `crit`/`overkill`, halves on `lowFx`.
 *    The crit's camera punch and hitstop come from `Combat.ts` through `FeelHost`; this layer only
 *    adds a light punch on a PLAIN hit (so a normal swing is not dead by comparison) and a heavier
 *    one on the kill blow. It never re-issues the crit pair — that would double-kick the crit.
 *  · **Charge** (`charge.begin` / `charge.done`): ground streaks laid along the actual leap vector,
 *    time-staggered so they light up as he travels and packed denser toward the arrival end, plus
 *    dust emitted from the live player position during the leap, and a landing burst on arrival.
 *  · **Shout / thunder-clap class casts** (`ability.cast` with radius > 0): a gold aura bloom off
 *    the chest and a terrain-conforming expanding ground ring (`GroundRing`) out to the ability's
 *    real radius. `intimidating_shout` (8 m) gets a second inner pulse; nothing here renames or
 *    re-styles any ability the copy deck owns.
 *  · **Enemy telegraph** (`mob.telegraph`): the ground wedge + body glow in `TelegraphField`.
 *
 * House rules this file keeps: it READS the bus and may emit only `fx.punch` / `fx.hitstop`; it
 * never writes `camera.position`, `camera.quaternion` or `player.position`; `update()` allocates
 * nothing (every pool is a flat typed array built at init); every batch hides itself when idle so
 * a quiet valley pays zero draw calls for this file; `?juice=off` returns from `init()` before any
 * of it exists, which is what makes the before/after pair come out of ONE artifact.
 */
import * as THREE from 'three';
import type { BusEvents, Game } from '../../state/types';
import type { FeelDebug } from '../../feel/FeelHost';
import { FEEL } from '../../feel/contract';
import { findHeroSockets, socketWorld } from '../../feel/rigSockets';
import { PAL } from '../../data/palette';
import { Batch, flatQuad, upQuad } from '../internal/Batch';
import { ParticlePool, PK, type ParticleSpawn } from '../internal/ParticlePool';
import { sparkTexture } from '../internal/Textures';
import { RibbonTrail } from './RibbonTrail';
import { GroundRing } from './GroundRing';
import { TelegraphField } from './TelegraphField';
import { BURST_FRAG, STREAK_FRAG } from './JuiceShapes';

/** Additive debug surface: the lane's `FeelDebug` plus this layer's own counters on the same
 *  object `FeelHost` publishes as `window.__feel` (no new bus events, no lane-file edits). */
export interface JuiceDebug extends FeelDebug {
  juiceOn: boolean;
  /** live samples in the blade ribbon right now (0 at rest, ~8-18 through a swing) */
  trailSamples: number;
  /** impact bursts drawn so far */
  impacts: number;
  /** charge streak quads laid so far */
  streaks: number;
  /** live ground rings */
  rings: number;
  /** live mob telegraphs */
  telegraphArmed: number;
  /** measured blade length in metres (0 until the hero rig resolves) */
  bladeTipLen: number;
}

/** Frame-rate-adaptive life scale, same contract as VfxSystem: at ≤17 fps a 190 ms trail would be
 *  born and dead between two presented frames, so seconds of life stretch with the real dt. */
const DT_REF = 1 / 60;
const LIFE_SCALE_MAX = 3.6;

/** Seconds the blade ribbon remembers a sample. */
const TRAIL_LIFE = 0.19;
/** PlayerAvatar's attack animation runs 0.5 s; sample a hair past it so the follow-through lands. */
const SWING_WINDOW = 0.54;
/** CombatSystem lerps the leap over 0.32 s. */
const CHARGE_DUR = 0.34;

export class CombatJuice {
  readonly name = 'juice';
  private game!: Game;
  private db: JuiceDebug | null = null;
  private off = false;
  private unsubs: Array<() => void> = [];

  private group = new THREE.Group();
  private trail: RibbonTrail | null = null;
  private rings: GroundRing | null = null;
  private tel: TelegraphField | null = null;
  private pool: ParticlePool | null = null;
  private burst: Batch | null = null;
  private streak: Batch | null = null;

  private now = 0;
  private dtEma = DT_REF;

  // swing sampling
  private swingT = 0;
  private swingHot = 1;
  private hasPrev = false;
  private prevT = 0;
  private prevTip = new THREE.Vector3();
  private prevGrip = new THREE.Vector3();
  private tipLocal = new THREE.Vector3(0, 0.66, 0);
  private gripLocal = new THREE.Vector3(0, 0.24, 0);
  private tipMeasured = false;

  // charge
  private charging = false;
  private chargeT = 0;
  private chargeFrom = new THREE.Vector3();
  private chargeTo = new THREE.Vector3();

  // palette, resolved once
  private cWhite = new THREE.Color(0xffffff);
  private cHot = new THREE.Color(0xfff4d6);
  private cGold = new THREE.Color(PAL.questGold);
  private cAura = new THREE.Color(0xffd873);
  private cDustPale = new THREE.Color(PAL.dirt).lerp(new THREE.Color(0xe9dcbb), 0.5);
  private cHeal = new THREE.Color(0x9ff0a6);

  // scratch — nothing below is allocated after construction
  private _spawn: ParticleSpawn = {
    x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, r: 1, g: 1, b: 1,
    size: 0.1, sizeEnd: 0.02, life: 0.4, grav: -9, drag: 1.4, fadeIn: 0.02, floorY: -1e8, kind: PK.Spark,
  };
  private _m = new THREE.Matrix4();
  private _q = new THREE.Quaternion();
  private _p = new THREE.Vector3();
  private _tip = new THREE.Vector3();
  private _grip = new THREE.Vector3();
  private _s = new THREE.Vector3(1, 1, 1);
  private _up = new THREE.Vector3(0, 1, 0);
  private _col = new THREE.Color();
  private _size = new THREE.Vector2();
  private _camPos = new THREE.Vector3();

  /** Shared height probe handed to the CPU-built meshes; bound once, never re-created. */
  private heightAt = (x: number, z: number): number => {
    const w = this.game.world;
    return w ? w.heightAt(x, z) : 0;
  };

  attachDebug(d: FeelDebug): void {
    const j = d as JuiceDebug;
    this.db = j;
    j.juiceOn = true;
    j.trailSamples = 0;
    j.impacts = 0;
    j.streaks = 0;
    j.rings = 0;
    j.telegraphArmed = 0;
    j.bladeTipLen = 0;
  }

  // ------------------------------------------------------------ lifecycle

  init(game: Game): void {
    this.game = game;
    this.off = FEEL.juice === 'off';
    if (this.db) this.db.juiceOn = !this.off;
    // `?juice=off`: draw nothing at all. Nothing is built, nothing subscribes, so the "before" half
    // of the A/B pair is genuinely the pre-lane render out of the same artifact.
    if (this.off) return;

    const low = game.quality.lowFx;
    this.trail = new RibbonTrail();
    this.group.add(this.trail.mesh);

    this.rings = new GroundRing(low ? 2 : 3, low ? 30 : 40);
    this.group.add(this.rings.mesh);

    this.tel = new TelegraphField();
    this.group.add(this.tel.mesh);

    this.pool = new ParticlePool(low ? 90 : 150, sparkTexture());
    this.pool.points.name = 'juice.particles';
    this.group.add(this.pool.points);

    this.burst = new Batch({
      name: 'juice.burst',
      capacity: low ? 6 : 12,
      geometry: upQuad(1, 1),
      fragment: BURST_FRAG,
      renderOrder: 10,
    });
    this.group.add(this.burst.mesh);

    this.streak = new Batch({
      name: 'juice.streak',
      capacity: low ? 8 : 16,
      geometry: flatQuad(1, 1),
      fragment: STREAK_FRAG,
      renderOrder: 7,
    });
    this.group.add(this.streak.mesh);

    game.scene.add(this.group);

    const b = game.bus;
    this.unsubs.push(
      b.on('combat.swing', this.onSwing),
      b.on('combat.hit', this.onHit),
      b.on('ability.cast', this.onCast),
      b.on('charge.begin', this.onChargeBegin),
      b.on('charge.done', this.onChargeDone),
      b.on('mob.telegraph', this.onTelegraph),
      b.on('mob.died', this.onMobDied),
      b.on('mob.respawned', this.onMobRespawned),
    );
  }

  update(dt: number, now: number): void {
    if (this.off) return;
    this.now = now;
    if (dt > 0 && dt < 2) this.dtEma += (dt - this.dtEma) * 0.09;

    if (this.swingT > 0) {
      this.swingT -= dt;
      this.sampleWeapon(now);
    }
    const trail = this.trail;
    if (trail) trail.render(now, TRAIL_LIFE * this.lifeScale, this.swingHot);

    if (this.charging) this.tickCharge(dt);

    const pool = this.pool;
    if (pool) pool.update(dt, this.pixelScale());
    this.burst?.update(now);
    this.streak?.update(now);
    this.rings?.update(now, this.heightAt);

    const cam = this.game.camera;
    if (cam && this.tel) {
      this._camPos.copy(cam.position);
      this.tel.update(now, this.heightAt, this._camPos);
    }

    const db = this.db;
    if (db) {
      db.trailSamples = trail?.samples ?? 0;
      db.rings = this.rings?.activeCount ?? 0;
      db.telegraphArmed = this.tel?.armed ?? 0;
      if (!db.bladeTipLen && this.tipMeasured) db.bladeTipLen = +(this.tipLocal.y - this.gripLocal.y).toFixed(3);
    }
  }

  dispose(): void {
    for (const u of this.unsubs) u();
    this.unsubs.length = 0;
    this.trail?.dispose();
    this.rings?.dispose();
    this.tel?.dispose();
    this.pool?.dispose();
    this.burst?.dispose();
    this.streak?.dispose();
    this.group.removeFromParent();
    this.trail = null; this.rings = null; this.tel = null;
    this.pool = null; this.burst = null; this.streak = null;
  }

  // ------------------------------------------------------------ 1 · blade trail

  private onSwing = (p: BusEvents['combat.swing']): void => {
    if (p.source !== 'player') return;
    const trail = this.trail;
    if (!trail) return;
    // A new swing starts a new ribbon: never connect two separate swings with one quad.
    trail.clear();
    this.hasPrev = false;
    this.swingT = SWING_WINDOW;
    this.swingHot = p.crit ? 1.75 : 1.3;
  };

  /**
   * One weapon pose per frame, subdivided so a slow client still gets a smooth arc: at 5 fps the
   * tip can move half a metre between frames, and interpolating the grip/tip pair into ~0.16 m
   * steps turns that single long chord into a readable sweep.
   */
  private sampleWeapon(now: number): void {
    const trail = this.trail;
    const pl = this.game.player;
    if (!trail || !pl) return;
    const sk = findHeroSockets(pl.object3d);
    if (!sk) return;                                  // the avatar does not exist yet: retry later
    if (!this.tipMeasured) this.measureBlade(sk.handR);

    socketWorld(sk.handR, this.tipLocal, this._tip);
    socketWorld(sk.handR, this.gripLocal, this._grip);

    if (!this.hasPrev) {
      this.prevTip.copy(this._tip);
      this.prevGrip.copy(this._grip);
      this.prevT = now;
      this.hasPrev = true;
      trail.push(this._tip.x, this._tip.y, this._tip.z, this._grip.x, this._grip.y, this._grip.z, now);
      return;
    }

    const moved = Math.hypot(this._tip.x - this.prevTip.x, this._tip.y - this.prevTip.y, this._tip.z - this.prevTip.z);
    let steps = Math.round(moved / 0.16);
    if (steps < 1) steps = 1;
    if (steps > 6) steps = 6;
    for (let i = 1; i <= steps; i++) {
      const u = i / steps;
      trail.push(
        this.prevTip.x + (this._tip.x - this.prevTip.x) * u,
        this.prevTip.y + (this._tip.y - this.prevTip.y) * u,
        this.prevTip.z + (this._tip.z - this.prevTip.z) * u,
        this.prevGrip.x + (this._grip.x - this.prevGrip.x) * u,
        this.prevGrip.y + (this._grip.y - this.prevGrip.y) * u,
        this.prevGrip.z + (this._grip.z - this.prevGrip.z) * u,
        this.prevT + (now - this.prevT) * u,
      );
    }
    this.prevTip.copy(this._tip);
    this.prevGrip.copy(this._grip);
    this.prevT = now;
  }

  /**
   * How long the thing in his hand is. Measured from the geometry actually parented to the weapon
   * pivot — the art lane's Forma sword may replace the war hammer at any merge, and this layer must
   * follow whatever is hung there instead of assuming a number (the lane orchestrator's standing
   * instruction: never assume a node name, never assume a size).
   */
  private measureBlade(pivot: THREE.Object3D): void {
    this.tipMeasured = true;
    let top = 0;
    for (const child of pivot.children) {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh || !mesh.geometry) continue;
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      const bb = mesh.geometry.boundingBox;
      if (!bb) continue;
      const y = bb.max.y + mesh.position.y;
      if (y > top) top = y;
    }
    const len = Number.isFinite(top) && top > 0.2 ? Math.min(1.15, top) : 0.7;
    this.tipLocal.set(0, len, 0);
    // The ribbon spans nearly the whole weapon: starting at the fist would sweep a wide slow arc off
    // the shoulder (the "flag, not blade" read this layer must not give), starting at the middle
    // loses the length that makes the sweep legible at all at a gameplay camera distance.
    this.gripLocal.set(0, len * 0.15, 0);
  }

  // ------------------------------------------------------------ 2 · impact read

  private onHit = (p: BusEvents['combat.hit']): void => {
    const t = p.target;
    const low = this.game.quality.lowFx;
    if (!t || !t.alive) return;
    const pl = this.game.player;
    const x = t.pos.x, y = t.pos.y + 1.06, z = t.pos.z;
    // biased away from the player: a hit reads as the blade driving INTO the mob and throwing
    // spray off its far side, not as a firework centred on the mob's silhouette
    let dx = 0, dz = 1;
    if (pl) {
      dx = x - pl.position.x; dz = z - pl.position.z;
      const l = Math.hypot(dx, dz);
      if (l > 1e-3) { dx /= l; dz /= l; } else { dx = 0; dz = 1; }
    }
    let n = p.crit ? 13 : 8;
    if (p.overkill) n += 4;
    if (low) n = Math.max(3, n >> 1);
    this.sparks(x, y, z, n, dx, dz, p.crit);
    this.core(x, y, z, p.crit, p.overkill === true);
    const db = this.db;
    if (db) db.impacts++;

    const b = this.game.bus;
    if (p.overkill) {
      b.emit('fx.punch', { pitch: 1.15, yaw: 0, roll: Math.random() < 0.5 ? -0.7 : 0.7 });
    } else if (!p.crit) {
      // Only plain hits: a crit already emits pitch 1.4 + hitstop from Combat.ts, and stacking a
      // second pair would just pin the clamp and flatten the difference between the two.
      b.emit('fx.punch', { pitch: 0.5, yaw: 0, roll: 0 });
    }
  };

  /** Tight, fast, near-white sparks — VfxSystem's gold burst stays as the ambient spray. */
  private sparks(x: number, y: number, z: number, n: number, dx: number, dz: number, crit: boolean): void {
    const pool = this.pool;
    if (!pool) return;
    const room = Math.max(0, (crit ? 70 : 46) - pool.kindCount(PK.Spark));
    if (room <= 0) return;
    if (n > room) n = room;
    const gy = this.heightAt(x, z);
    const base = Math.atan2(dz, dx);
    const sp0 = crit ? 4.4 : 2.8;
    const sp1 = crit ? 9.6 : 5.6;
    for (let i = 0; i < n; i++) {
      const a = base + (Math.random() - 0.5) * (crit ? 1.7 : 1.25);
      const sp = sp0 + Math.random() * (sp1 - sp0);
      const hot = Math.random();
      this._col.copy(crit ? this.cHot : this.cWhite).lerp(this.cGold, hot * (crit ? 0.35 : 0.6));
      const s = this._spawn;
      s.x = x + (Math.random() - 0.5) * 0.14;
      s.y = y + (Math.random() - 0.5) * 0.2;
      s.z = z + (Math.random() - 0.5) * 0.14;
      s.vx = Math.cos(a) * sp;
      s.vy = 0.9 + Math.random() * (crit ? 3.6 : 2.2);
      s.vz = Math.sin(a) * sp;
      s.r = this._col.r; s.g = this._col.g; s.b = this._col.b;
      s.size = (crit ? 0.15 : 0.12) + Math.random() * 0.1;
      s.sizeEnd = 0.014;
      s.life = (0.24 + Math.random() * 0.16) * this.lifeScale;
      s.grav = -13.5;
      s.drag = 2.3;
      s.fadeIn = 0.015;
      s.floorY = gy + 0.02;
      s.kind = PK.Spark;
      pool.spawn(s);
    }
  }

  /** The small hot core quad on the struck body: tighter and whiter than the vfx lane's flash. */
  private core(x: number, y: number, z: number, crit: boolean, overkill: boolean): void {
    const batch = this.burst;
    if (!batch) return;
    const cam = this.game.camera;
    const yaw = cam ? Math.atan2(cam.position.x - x, cam.position.z - z) : 0;
    this._q.setFromAxisAngle(this._up, yaw);
    const s = overkill ? 1.15 : crit ? 0.86 : 0.52;
    this._s.set(s, s, 1);
    this._p.set(x, y, z);
    this._m.compose(this._p, this._q, this._s);
    this._col.copy(crit ? this.cHot : this.cWhite);
    batch.spawn(this._m, this._col, this.now, 0.13 * this.lifeScale, crit ? 1.05 : 0.8, 0);
  }

  // ------------------------------------------------------------ 4 · shouts + shockwaves

  private onCast = (p: BusEvents['ability.cast']): void => {
    const db = this.db;
    if (db) db.casts++;
    const low = this.game.quality.lowFx;
    const ls = this.lifeScale;
    const x = p.pos.x, y = p.pos.y, z = p.pos.z;

    if (p.radius > 0) {
      const rings = this.rings;
      if (rings) {
        // The ring's final radius IS the ability's radius: a shout that fears everything inside 8 m
        // shows 8 m of ground, which is the honest visual contract for the player.
        rings.spawn({
          x, z, r0: Math.min(0.8, p.radius * 0.14), r1: p.radius, life: 0.62 * ls,
          color: this.cGold, baseAlpha: 0.95, lift: 0.06,
        }, this.now);
        if (p.radius >= 6) {
          rings.spawn({ x, z, r0: 0.4, r1: p.radius * 0.55, life: 0.4 * ls, color: this.cAura, baseAlpha: 0.7 }, this.now);
        }
      }
      this.bloomAt(x, y, z, 3.1, 0.44 * ls, this.cAura, 0.95);
      // a curtain of gold rising off the ground as the wave passes
      let n = p.radius >= 6 ? 22 : 12;
      if (low) n = Math.max(5, n >> 1);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = 0.5 + Math.random() * p.radius * 0.8;
        const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
        const s = this._spawn;
        s.x = px; s.y = this.heightAt(px, pz) + 0.1; s.z = pz;
        s.vx = Math.cos(a) * 0.7; s.vy = 1.7 + Math.random() * 2.4; s.vz = Math.sin(a) * 0.7;
        s.r = this.cAura.r; s.g = this.cAura.g; s.b = this.cAura.b;
        s.size = 0.12 + Math.random() * 0.1; s.sizeEnd = 0.02;
        s.life = (0.5 + Math.random() * 0.4) * ls;
        s.grav = -0.7; s.drag = 0.9; s.fadeIn = 0.06; s.floorY = -1e8; s.kind = PK.Rise;
        this.pool?.spawn(s);
      }
      return;
    }

    // Single-target casts still need a touch on the hero, or the hotbar buttons read dead.
    const heal = p.id === 'healing_aid';
    this.bloomAt(x, y, z, heal ? 1.5 : 1.0, 0.3 * this.lifeScale, heal ? this.cHeal : this.cAura, 0.62);
  };

  /** Camera-facing expanding bloom at a world point (knob 1 → `BURST_FRAG`'s growing ring). */
  private bloomAt(x: number, y: number, z: number, size: number, life: number, col: THREE.Color, alpha: number): void {
    const batch = this.burst;
    if (!batch) return;
    const cam = this.game.camera;
    const yaw = cam ? Math.atan2(cam.position.x - x, cam.position.z - z) : 0;
    this._q.setFromAxisAngle(this._up, yaw);
    this._s.set(size, size, 1);
    this._p.set(x, y, z);
    this._m.compose(this._p, this._q, this._s);
    batch.spawn(this._m, col, this.now, life, alpha, 1);
  }

  // ------------------------------------------------------------ 3 · charge

  private onChargeBegin = (p: BusEvents['charge.begin']): void => {
    // `from`/`to` are Combat's own scratch vectors (contract P2-2): copy, never store the reference.
    this.chargeFrom.copy(p.from);
    this.chargeTo.copy(p.to);
    this.charging = true;
    this.chargeT = 0;

    const batch = this.streak;
    const low = this.game.quality.lowFx;
    if (!batch) return;
    const dx = p.to.x - p.from.x, dz = p.to.z - p.from.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.5) return;
    const ux = dx / len, uz = dz / len;
    // a rotation about Y by `yaw` sends local +X to (cos yaw, -sin yaw): solving for the travel
    // direction is what puts uv.x = 1 (the bright head of the streak) at the ARRIVAL end.
    const yaw = Math.atan2(-uz, ux);
    this._q.setFromAxisAngle(this._up, yaw);

    const K = low ? 6 : 12;
    const ls = this.lifeScale;
    for (let i = 0; i < K; i++) {
      // pow-biased so the streaks pack denser where he arrives — the eye reads "it all converges
      // on the target" instead of a dotted line of equal dashes.
      const u = Math.pow(i / (K - 1), 1.55);
      const px = p.from.x + dx * u;
      const pz = p.from.z + dz * u;
      const dust = i % 3 === 2;
      const gy = this.heightAt(px, pz);
      const sl = 0.5 + 0.95 * u;
      const w = dust ? 0.34 + 0.2 * u : 0.1 + 0.06 * (1 - u);
      const lift = dust ? 0.07 : 0.2 + 0.34 * u;
      this._p.set(px, gy + lift, pz);
      this._s.set(sl, 1, w);
      this._m.compose(this._p, this._q, this._s);
      this._col.copy(dust ? this.cDustPale : this.cHot);
      batch.spawn(
        this._m, this._col,
        this.now + u * 0.26,                        // staggered: they light up as he passes
        (0.3 + 0.24 * u) * ls,
        (dust ? 0.5 : 0.85) + 0.35 * u,
        dust ? 1 : 0,
      );
      const db = this.db;
      if (db) db.streaks++;
    }
  };

  /** Dust from the LIVE player position while he travels: the streaks are the plan, this is the
   *  actual path, and if the leap is cut short it stops where he actually stopped. */
  private tickCharge(dt: number): void {
    this.chargeT += dt;
    if (this.chargeT > CHARGE_DUR + 0.5) { this.charging = false; return; }
    const pl = this.game.player;
    if (!pl || !this.charging) return;
    const low = this.game.quality.lowFx;
    const n = low ? 1 : 2;
    const dx = this.chargeTo.x - this.chargeFrom.x, dz = this.chargeTo.z - this.chargeFrom.z;
    const l = Math.hypot(dx, dz) || 1;
    const ux = dx / l, uz = dz / l;
    const gy = this.heightAt(pl.position.x, pl.position.z);
    for (let i = 0; i < n; i++) {
      const s = this._spawn;
      s.x = pl.position.x - ux * 0.3 + (Math.random() - 0.5) * 0.3;
      s.y = gy + 0.1 + Math.random() * 0.2;
      s.z = pl.position.z - uz * 0.3 + (Math.random() - 0.5) * 0.3;
      s.vx = -ux * (1.4 + Math.random()) + (Math.random() - 0.5) * 0.6;
      s.vy = 0.7 + Math.random() * 0.9;
      s.vz = -uz * (1.4 + Math.random()) + (Math.random() - 0.5) * 0.6;
      s.r = this.cDustPale.r; s.g = this.cDustPale.g; s.b = this.cDustPale.b;
      s.size = 0.16 + Math.random() * 0.12; s.sizeEnd = 0.42;
      s.life = (0.4 + Math.random() * 0.3) * this.lifeScale;
      s.grav = -1.1; s.drag = 2.1; s.fadeIn = 0.05; s.floorY = gy - 0.02; s.kind = PK.Dust;
      this.pool?.spawn(s);
    }
  }

  private onChargeDone = (p: BusEvents['charge.done']): void => {
    this.charging = false;
    const pl = this.game.player;
    const x = pl ? pl.position.x : this.chargeTo.x;
    const z = pl ? pl.position.z : this.chargeTo.z;
    const gy = this.heightAt(x, z);
    const ls = this.lifeScale;
    const low = this.game.quality.lowFx;

    this.rings?.spawn({
      x, z, r0: 0.3, r1: p.reached ? 2.7 : 2.0, life: 0.5 * ls,
      color: this.cDustPale, baseAlpha: 0.9, lift: 0.05,
    }, this.now);
    let n = low ? 6 : 14;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.3;
      const sp = 2.2 + Math.random() * 2.6;
      const s = this._spawn;
      s.x = x + Math.cos(a) * 0.3; s.y = gy + 0.12; s.z = z + Math.sin(a) * 0.3;
      s.vx = Math.cos(a) * sp; s.vy = 0.9 + Math.random() * 1.3; s.vz = Math.sin(a) * sp;
      s.r = this.cDustPale.r; s.g = this.cDustPale.g; s.b = this.cDustPale.b;
      s.size = 0.2 + Math.random() * 0.14; s.sizeEnd = 0.5;
      s.life = (0.45 + Math.random() * 0.3) * ls;
      s.grav = -1.6; s.drag = 2.0; s.fadeIn = 0.04; s.floorY = gy - 0.02; s.kind = PK.Dust;
      this.pool?.spawn(s);
    }
    // four radial speed lines kicked back out of the landing
    const batch = this.streak;
    if (batch) {
      for (let i = 0; i < 4; i++) {
        const a = Math.random() * Math.PI * 2;
        const ux = Math.cos(a), uz = Math.sin(a);
        const px = x + ux * 0.9, pz = z + uz * 0.9;
        this._q.setFromAxisAngle(this._up, Math.atan2(-uz, ux));
        this._p.set(px, gy + 0.24, pz);
        this._s.set(0.9, 1, 0.1);
        this._m.compose(this._p, this._q, this._s);
        batch.spawn(this._m, this.cHot, this.now, 0.22 * ls, 0.9, 0);
        const db = this.db;
        if (db) db.streaks++;
      }
    }
    if (pl) this.bloomAt(pl.position.x, pl.position.y + 1.1, pl.position.z, 1.6, 0.26 * ls, this.cHot, 0.8);
  };

  // ------------------------------------------------------------ 5 · enemy telegraph

  private onTelegraph = (p: BusEvents['mob.telegraph']): void => {
    this.tel?.arm(p.mob, p.windup, this.now);
    const db = this.db;
    if (db) db.telegraphs++;
  };

  private onMobDied = (p: BusEvents['mob.died']): void => {
    this.tel?.drop(p.handle.id);
  };

  private onMobRespawned = (p: BusEvents['mob.respawned']): void => {
    // `npcId` is the same runtime id as `MobHandle.id` (Enemy.ts emits both from `m.id`).
    this.tel?.drop(p.npcId);
  };

  // ------------------------------------------------------------ shared helpers

  /** Same contract as VfxSystem's: metres-of-scene per radian of fov, from the real drawing buffer. */
  private pixelScale(): number {
    const r = this.game.renderer;
    const cam = this.game.camera;
    let h = 720;
    if (r) {
      r.getDrawingBufferSize(this._size);
      if (this._size.y > 0) h = this._size.y;
    }
    const fov = cam ? cam.fov : 55;
    return (h * 0.5) / Math.tan((fov * Math.PI) / 360);
  }

  private get lifeScale(): number {
    const s = this.dtEma / DT_REF;
    return s < 1 ? 1 : s > LIFE_SCALE_MAX ? LIFE_SCALE_MAX : s;
  }
}
