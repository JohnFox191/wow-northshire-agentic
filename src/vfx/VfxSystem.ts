/**
 * VfxSystem — self-contained, event-driven visual effects for Northshire Valley.
 *
 * Wiring contract (implementer 3c): this class talks to the rest of the game through
 * exactly one channel, `game.bus` (READ ONLY — the VFX module never emits bus events), plus
 * read-only peeks at `game.player`, `game.world.heightAt` and `game.quality`. Everything the
 * other systems want to trigger by hand is exposed as a public method (shake / dustPuff /
 * attachFlame / levelBurst / questShimmer / hitSpark) — see NOTES_INTEGRATION.md.
 *
 * Draw-call budget (worst case, everything on screen at once):
 *   1  particle pool (THREE.Points, 220 pooled sprites: sparks, dust, spiral, pollen)
 *   1  hit-flash billboard batch   (4 instanced quads)
 *   1  swing-arc batch             (3 instanced quads)
 *   1  kill-stain decal batch      (8 instanced quads)
 *   1  flame billboard batch       (up to 16 instanced quads)
 *   2  level-up pillar + shockwave ring (only while the ~2.3 s burst plays)
 *   =  <= 8 draw calls, and every batch hides itself (`mesh.visible = false`) when idle, so
 *      the steady state in a quiet valley is 0-2.
 *
 * Nothing in `update()` allocates: all particle state is flat typed arrays, all maths goes
 * through preallocated scratch objects, and textures are a handful of tiny canvases.
 */
import * as THREE from 'three';
import type { BusEvents, Game, MobHandle, System } from '../state/types';
import { PAL } from '../data/palette';
import { LANDMARKS } from '../data/layout';
import { Batch, flatQuad, upQuad } from './internal/Batch';
import { FlameField, type FlameHandle, type FlameOptions } from './internal/Flames';
import { LevelUpFx } from './internal/LevelUpFx';
import { ParticlePool, PK, type ParticleSpawn, type PKind } from './internal/ParticlePool';
import { sparkTexture, stainTexture } from './internal/Textures';

export type { FlameHandle, FlameOptions };

/** Total pooled sprites. All emitters share this one buffer. */
const POOL_CAPACITY = 220;
/** Sub-budget for hit sparks, so a mob pile-up can never starve dust/pollen of slots. */
const SPARK_BUDGET = 60;
const MOTE_MAX = 6;

const FLASH_LIFE = 0.1; // white hit flash, per brief
const SPARK_LIFE = 0.4; // 400 ms spark burst, per brief
const ARC_LIFE = 0.15; // 150 ms arc trail, per brief
const DECAL_LIFE = 22; // kill stain lingers, then fades
const SPIRAL_LIFE = 2.0; // quest-accept shimmer duration

// ---------------------------------------------------------------- shaders (effect bodies)

const FLASH_FRAG = /* glsl */ `
void main() {
  float d = length(vUv - vec2(0.5)) * 2.0;
  if (d > 1.0) discard;
  float m = pow(1.0 - d, 1.35);
  float a = m * vAlpha;
  if (a <= 0.004) discard;
  gl_FragColor = vec4(vColor * (0.75 + 0.95 * m), a);
  #include <colorspace_fragment>
}
`;

const ARC_FRAG = /* glsl */ `
void main() {
  // uv.x sweeps along the swing, uv.y is radial depth. The head travels handle -> tip.
  float s = vK * 1.4 - 0.2;
  float bend = (vUv.y - 0.5) * 0.5;              // slight arc, so it reads as a swipe
  float du = (vUv.x - s - bend) * 5.2;
  float head = exp(-du * du);
  float edge = sin(clamp(vUv.y, 0.0, 1.0) * 3.14159);
  float a = head * edge * vAlpha * 1.35;
  if (a <= 0.004) discard;
  gl_FragColor = vec4(vColor * (0.8 + 1.5 * head), a);
  #include <colorspace_fragment>
}
`;

const DECAL_FRAG = /* glsl */ `
uniform sampler2D uMap;
void main() {
  float cov = texture2D(uMap, vUv).a;
  float a = cov * vAlpha;
  if (a <= 0.004) discard;
  gl_FragColor = vec4(vColor, a);
  #include <colorspace_fragment>
}
`;

// ---------------------------------------------------------------- public option shapes

export interface VfxOptions {
  /** pooled sprite slots (default 220) */
  capacity?: number;
  /** max simultaneous torch/lantern billboards (default 16) */
  flames?: number;
  /** bonus red hit-puff on the player when combat.playerFired arrives (default true) */
  playerHitFx?: boolean;
}

export interface PuffOptions {
  count?: number;
  /** spawn scatter radius in metres */
  radius?: number;
  color?: THREE.Color;
  /** multiplier on the default upward velocity */
  rise?: number;
  life?: number;
  /** sprite size in metres at birth */
  size?: number;
  /** 'cloud' spreads puffs along a line of this length in metres (charge / flee streak); 0 = round puff */
  trail?: number;
  /** unit heading the trail is laid along (world XZ), e.g. the direction the mob fled away in */
  trailX?: number;
  trailZ?: number;
}

export interface VfxDebug {
  particles: number;
  freeSlots: number;
  sparks: number;
  dust: number;
  rising: number;
  motes: number;
  flashAlive: number;
  arcAlive: number;
  decalAlive: number;
  flames: number;
  levelActive: boolean;
  shake: number;
  drawCalls: number;
  lowFx: boolean;
}

// ---------------------------------------------------------------- the system

export class VfxSystem implements System {
  readonly name = 'vfx';

  private game: Game;
  private cap: number;
  private flameCap: number;
  private wantPlayerFx: boolean;

  private group = new THREE.Group();
  private pool: ParticlePool | null = null;
  private flash: Batch | null = null;
  private arc: Batch | null = null;
  private decal: Batch | null = null;
  private flames: FlameField | null = null;
  private level: LevelUpFx | null = null;
  private unsubs: Array<() => void> = [];
  private now = 0;

  // palette-derived colours, pre-resolved once
  private cGold = new THREE.Color(PAL.questGold);
  private cGoldDeep = new THREE.Color(PAL.goldTrim);
  private cWhite = new THREE.Color(0xffffff);
  private cBlood = new THREE.Color(PAL.bloodBandana);
  private cCrit = new THREE.Color(0xfff3c8);
  private cDust = new THREE.Color(PAL.dirt);
  private cStain = new THREE.Color(PAL.soil).lerp(new THREE.Color(PAL.stoneShadow), 0.5);
  private cPollen = new THREE.Color(PAL.sunTint).lerp(new THREE.Color(PAL.grassSun), 0.4);
  private cHitSelf = new THREE.Color(0xff5a3c);

  // screen shake state (the orchestrator decides how/where it is applied)
  private shakeAmp = 0;
  private shakeOff = new THREE.Vector3();

  // quest-accept spiral emitter (tiny state machine, no allocations)
  private spiral = { on: false, t: 0, acc: 0, rate: 0.05, phase: 0 };

  // ambient pollen motes near the player
  private moteSlots = new Int32Array(MOTE_MAX).fill(-1);

  // recently seen mob handles: mob.flee / mob.aggro carry no position in the frozen contract,
  // so we best-effort the last place we saw a mob of that kind.
  private recent = new Map<string, MobHandle>();
  private readonly recentMax = 24;

  // scratch — update() and every spawn path are allocation-free
  private _spawn: ParticleSpawn = {
    x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, r: 1, g: 1, b: 1,
    size: 0.1, sizeEnd: 0.02, life: 0.5, grav: -9, drag: 1, fadeIn: 0.02, floorY: -1e8, kind: PK.Spark,
  };
  private _m = new THREE.Matrix4();
  private _q = new THREE.Quaternion();
  private _s = new THREE.Vector3();
  private _p = new THREE.Vector3();
  private _p2 = new THREE.Vector3();
  private _size = new THREE.Vector2();
  private _col = new THREE.Color();
  private _col2 = new THREE.Color();
  private _up = new THREE.Vector3(0, 1, 0);

  constructor(game: Game, opts?: VfxOptions) {
    this.game = game;
    this.cap = Math.max(32, opts?.capacity ?? POOL_CAPACITY);
    this.flameCap = Math.max(1, opts?.flames ?? 16);
    this.wantPlayerFx = opts?.playerHitFx ?? true;
  }

  // ------------------------------------------------------------ lifecycle

  init(game: Game): void {
    this.game = game;
    const low = game.quality.lowFx;

    this.pool = new ParticlePool(this.cap, sparkTexture());
    this.group.add(this.pool.points);

    this.flash = new Batch({
      name: 'vfx.flash',
      capacity: low ? 2 : 4,
      geometry: upQuad(1, 1),
      fragment: FLASH_FRAG,
      renderOrder: 9,
    });
    this.group.add(this.flash.mesh);

    this.arc = new Batch({
      name: 'vfx.arc',
      capacity: 3,
      geometry: flatQuad(1.95, 0.72),
      fragment: ARC_FRAG,
      renderOrder: 9,
    });
    this.group.add(this.arc.mesh);

    this.decal = new Batch({
      name: 'vfx.decal',
      capacity: low ? 4 : 8,
      geometry: flatQuad(1, 1),
      fragment: DECAL_FRAG,
      uniforms: { uMap: { value: stainTexture() } },
      blending: THREE.NormalBlending,
      depthWrite: false,
      polygonOffset: -2,
      renderOrder: 2,
    });
    this.group.add(this.decal.mesh);

    this.flames = new FlameField(this.flameCap);
    this.group.add(this.flames.mesh);

    this.level = new LevelUpFx();
    this.group.add(this.level.group);
    this.group.add(this.level.light);

    game.scene.add(this.group);

    const b = game.bus;
    this.unsubs.push(
      b.on('combat.hit', this.onHit),
      b.on('combat.swing', this.onSwing),
      b.on('combat.playerHit', this.onPlayerHit),
      b.on('mob.died', this.onMobDied),
      b.on('mob.flee', this.onMobFlee),
      b.on('mob.aggro', this.onMobAggro),
      b.on('levelup', this.onLevelUp),
      b.on('quest.accepted', this.onQuestAccepted),
    );

    // seed the ambient pollen so the meadow is alive before the first mob dies
    for (let i = 0; i < this.moteWant(); i++) this.moteSlots[i] = this.spawnMote();
  }

  update(dt: number, now: number): void {
    this.now = now;
    const game = this.game;

    // ---- screen shake (decays here; application is the orchestrator's call)
    if (this.shakeAmp > 1e-4) {
      this.shakeAmp *= Math.pow(0.02, dt);
      if (this.shakeAmp < 1e-4) this.shakeAmp = 0;
      const a = this.shakeAmp;
      this.shakeOff.set(
        a * (Math.sin(now * 61.7) * 0.6 + Math.sin(now * 143.3) * 0.4),
        a * (Math.sin(now * 83.1 + 1.7) * 0.5 + Math.sin(now * 171.7) * 0.5),
        a * 0.35 * Math.sin(now * 111.3 + 0.4),
      );
    } else if (this.shakeOff.lengthSq() > 0) {
      this.shakeOff.set(0, 0, 0);
    }

    const pool = this.pool;
    if (pool) pool.update(dt, this.pixelScale());

    const flash = this.flash;
    if (flash) flash.update(now);
    const arc = this.arc;
    if (arc) arc.update(now);
    const decal = this.decal;
    if (decal) decal.update(now);

    const level = this.level;
    if (level) level.update(dt, now);

    const flames = this.flames;
    if (flames) flames.update(dt, now, game.camera);

    this.tickSpiral(dt);
    this.tickMotes();
  }

  dispose(): void {
    for (const u of this.unsubs) u();
    this.unsubs.length = 0;
    this.recent.clear();
    this.pool?.dispose();
    this.flash?.dispose();
    this.arc?.dispose();
    this.decal?.dispose();
    this.flames?.dispose();
    this.level?.dispose();
    this.group.removeFromParent();
    this.pool = null;
    this.flash = null;
    this.arc = null;
    this.decal = null;
    this.flames = null;
    this.level = null;
  }

  // ------------------------------------------------------------ public API (see NOTES_INTEGRATION.md)

  /**
   * Adds a screen-shake impulse (metres of camera offset at amplitude 0). Decays in update().
   * The VFX module deliberately never touches game.camera — read `shakeOffset` / use
   * `applyShake(camera)` from the camera system after it has positioned the camera.
   */
  shake(magnitude: number): void {
    this.shakeAmp = Math.min(0.4, this.shakeAmp + Math.abs(magnitude));
  }

  /** Current shake offset in camera right/up/forward units. Read-only: do not mutate. */
  get shakeOffset(): THREE.Vector3 { return this.shakeOff; }
  get shakeAmplitude(): number { return this.shakeAmp; }

  /** Convenience for the orchestrator: adds the current shake in camera space. Call AFTER the camera update. */
  applyShake(camera: THREE.Camera): void {
    if (this.shakeAmp <= 1e-4) return;
    const e = camera.matrixWorld.elements;
    this._p.set(e[0], e[1], e[2]).multiplyScalar(this.shakeOff.x);
    this._p2.set(e[4], e[5], e[6]).multiplyScalar(this.shakeOff.y);
    camera.position.add(this._p).add(this._p2);
  }

  /** Ground-level dust cloud (charge impact, footsteps, fleeing kobold feet...). */
  dustPuff(pos: THREE.Vector3, opts?: PuffOptions): void {
    const px = pos.x, py = pos.y, pz = pos.z;
    const low = this.game.quality.lowFx;
    let n = opts?.count ?? 6;
    if (low) n = Math.max(2, Math.round(n * 0.5));
    const r = opts?.radius ?? 0.35;
    const rise = opts?.rise ?? 1;
    const life = opts?.life ?? 0.85;
    const size = opts?.size ?? 0.2;
    const col = opts?.color ?? this.cDust;
    const trail = opts?.trail ?? 0;
    const tx = opts?.trailX ?? 0;
    const tz = opts?.trailZ ?? 0;
    const gy = this.groundY(px, pz, py - 0.4);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const along = trail > 0 ? (i / Math.max(1, n - 1)) * trail : 0;
      const sc = trail > 0 ? 0.35 : 1;
      const x = px + Math.cos(a) * r * sc - tx * along;
      const z = pz + Math.sin(a) * r * sc - tz * along;
      this.emit(PK.Dust,
        x, gy + 0.08 + Math.random() * 0.22, z,
        Math.cos(a) * 0.5, (0.55 + Math.random() * 0.9) * rise, Math.sin(a) * 0.5,
        col, 0.5 + Math.random() * 0.35,
        size * (0.7 + Math.random() * 0.6), size * 3.1,
        life * (0.7 + Math.random() * 0.6),
        -1.1, 2.4, 0.12, gy - 0.02);
    }
  }

  /** Gold/red hit spark burst at an arbitrary point (Combat can call this directly). */
  hitSpark(pos: THREE.Vector3, crit = false): void {
    this.sparks(pos.x, pos.y, pos.z, crit ? 10 : 7, crit);
    this.flashAt(pos.x, pos.y, pos.z, crit);
  }

  /** The classic golden pillar + shockwave + sparkle column at a world position. */
  levelBurst(pos: THREE.Vector3): void {
    const x = pos.x, y = pos.y, z = pos.z;
    this.level?.trigger(this._p.set(x, y, z), this.now);
    const low = this.game.quality.lowFx;
    let n = low ? 20 : 40;
    const pool = this.pool;
    if (pool) n = Math.min(n, pool.freeSlots - 8);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 0.18 + Math.random() * 0.75;
      this.emit(PK.Rise,
        x + Math.cos(a) * r, y + 0.1 + Math.random() * 0.5, z + Math.sin(a) * r,
        Math.cos(a) * (0.5 + Math.random() * 1.2), 3.1 + Math.random() * 4.6, Math.sin(a) * (0.5 + Math.random() * 1.2),
        Math.random() < 0.28 ? this.cCrit : this.cGold, 0.95,
        0.12 + Math.random() * 0.09, 0.015,
        1.3 + Math.random() * 1.1,
        -1.9, 0.85, 0.06, -1e8);
    }
    this.shake(0.1);
  }

  /** One-shot 2 s gold sparkle spiral rising off the player's chest (quest accept feedback). */
  questShimmer(): void {
    this.spiral.on = true;
    this.spiral.t = 0;
    this.spiral.acc = 0;
    this.spiral.rate = this.game.quality.lowFx ? 0.11 : 0.05;
    this.spiral.phase = Math.random() * 6.2831;
  }

  /**
   * Torch/lantern/bell-rail flame billboard parented to any Object3D (gate post, mine beam,
   * bell tower bracket). Returns a handle whose detach() removes it.
   */
  attachFlame(anchor: THREE.Object3D, opts?: FlameOptions): FlameHandle {
    const f = this.flames;
    if (!f) return { slot: -1, detach(): void { /* not initialised yet */ } };
    return f.attach(anchor, opts);
  }

  /** Flame at a fixed world position (no anchor object needed). */
  attachFlameAt(worldPos: THREE.Vector3, opts?: { scale?: number; phase?: number }): FlameHandle {
    const anchor = new THREE.Object3D();
    anchor.position.copy(worldPos);
    anchor.updateMatrixWorld();
    return this.attachFlame(anchor, { offset: new THREE.Vector3(0, 0, 0), scale: opts?.scale, phase: opts?.phase });
  }

  /** Snapshot for window.__WOW_DEBUG__ — cheap, no allocations beyond the returned literal. */
  debugInfo(): VfxDebug {
    const pool = this.pool;
    let calls = 0;
    if (pool && pool.aliveCount > 0) calls++;
    const f = this.flash?.aliveCount ?? 0;
    const a = this.arc?.aliveCount ?? 0;
    const d = this.decal?.aliveCount ?? 0;
    const fl = this.flames?.count ?? 0;
    if (f > 0) calls++;
    if (a > 0) calls++;
    if (d > 0) calls++;
    if (fl > 0) calls++;
    if (this.level?.active) calls += 2;
    return {
      particles: pool?.aliveCount ?? 0,
      freeSlots: pool?.freeSlots ?? 0,
      sparks: pool?.kindCount(PK.Spark) ?? 0,
      dust: pool?.kindCount(PK.Dust) ?? 0,
      rising: pool?.kindCount(PK.Rise) ?? 0,
      motes: pool?.kindCount(PK.Mote) ?? 0,
      flashAlive: f,
      arcAlive: a,
      decalAlive: d,
      flames: fl,
      levelActive: this.level?.active ?? false,
      shake: this.shakeAmp,
      drawCalls: calls,
      lowFx: this.game.quality.lowFx,
    };
  }

  /** Frees every transient effect (useful for the reviewer's teleport / phase-reset paths). */
  clearTransient(): void {
    this.pool?.clear();
    this.flash?.clear();
    this.arc?.clear();
    this.decal?.clear();
    this.level?.clear();
    this.spiral.on = false;
  }

  // ------------------------------------------------------------ bus handlers (READ ONLY)

  private onHit = (p: BusEvents['combat.hit']): void => {
    const t = p.target;
    if (!t) return;
    this.noteMob(t);
    const x = t.pos.x, y = t.pos.y + 1.02, z = t.pos.z;
    const low = this.game.quality.lowFx;
    let n = p.crit ? 10 : 7; // brief: 6-10 sprites per hit
    if (low) n = Math.max(3, Math.round(n * 0.5));
    if (p.overkill) n += 2;
    this.sparks(x, y, z, n, p.crit);
    this.flashAt(x, y, z, p.crit);
    this.shake(p.crit ? 0.1 : 0.05);
    if (p.overkill) this.shake(0.04);
  };

  private onPlayerHit = (p: BusEvents['combat.playerHit']): void => {
    if (!this.wantPlayerFx) return;
    const pl = this.game.player;
    if (!pl) return;
    const x = pl.position.x, y = pl.position.y + 1.05, z = pl.position.z;
    this.sparks(x, y, z, this.game.quality.lowFx ? 3 : 5, false, this.cHitSelf, 0.7);
    this.flashAt(x, y, z, false, 1.1, this.cHitSelf);
    this.shake(0.075);
  };

  private onSwing = (p: BusEvents['combat.swing']): void => {
    if (p.source !== 'player') return;
    const batch = this.arc;
    const pl = this.game.player;
    if (!batch || !pl) return;
    const yaw = pl.yaw;
    // quad lies flat in front of the chest; uv.x sweeps left -> right across the swing
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const x = pl.position.x + fx * 0.92;
    const z = pl.position.z + fz * 0.92;
    const y = pl.position.y + 1.12;
    this._q.setFromAxisAngle(this._up, yaw);
    this._p.set(x, y, z);
    this._s.set(1, 1, 1);
    this._m.compose(this._p, this._q, this._s);
    this._col.copy(p.crit ? this.cCrit : this.cGold).lerp(this.cWhite, p.crit ? 0.4 : 0.22);
    batch.spawn(this._m, this._col, this.now, ARC_LIFE * (p.crit ? 1.25 : 1), p.crit ? 1.25 : 1, 0);
  };

  private onMobDied = (p: BusEvents['mob.died']): void => {
    this.noteMob(p.handle);
    const gy = this.groundY(p.pos.x, p.pos.z, p.pos.y);
    const batch = this.decal;
    if (batch) {
      this._q.setFromAxisAngle(this._up, Math.random() * Math.PI * 2);
      this._p.set(p.pos.x, gy + 0.045, p.pos.z);
      const s = 1.5 + Math.random() * 0.9;
      this._s.set(s, 1, s);
      this._m.compose(this._p, this._q, this._s);
      this._col.copy(this.cStain).lerp(this.cBlood, 0.22);
      batch.spawn(this._m, this._col, this.now, DECAL_LIFE, 0.5, 0);
    }
    this.dustPuff(this._p2.set(p.pos.x, gy + 0.12, p.pos.z), { count: 8, radius: 0.62, rise: 1.15, size: 0.22 });
  };

  private onMobFlee = (p: BusEvents['mob.flee']): void => {
    if (p.kind.indexOf('kobold') !== 0) return; // brief: kobold-only dust trail
    const pos = this.guessMobPos(p.kind);
    if (!pos) return;
    const low = this.game.quality.lowFx;
    // lay the trail behind the fleeing tail, along the away-from-player heading
    const pl = this.game.player;
    let tx = 0, tz = 1;
    if (pl) {
      const dx = pos.x - pl.position.x;
      const dz = pos.z - pl.position.z;
      const l = Math.hypot(dx, dz);
      if (l > 0.001) { tx = dx / l; tz = dz / l; }
    }
    this.dustPuff(pos, { count: low ? 3 : 6, radius: 0.22, rise: 0.7, life: 0.6, size: 0.13, trail: 1.6, trailX: tx, trailZ: tz });
  };

  private onMobAggro = (p: BusEvents['mob.aggro']): void => {
    void p; // nameplates / chat own the aggro tell; VFX adds nothing here on purpose
  };

  private onLevelUp = (p: BusEvents['levelup']): void => {
    void p;
    const pl = this.game.player;
    if (pl) this.levelBurst(pl.position);
    else this.levelBurst(this._p2.set(LANDMARKS.spawn.pos.x, 0, LANDMARKS.spawn.pos.z));
  };

  private onQuestAccepted = (p: BusEvents['quest.accepted']): void => {
    void p;
    this.questShimmer();
  };

  // ------------------------------------------------------------ emitters

  /** Gold/red spark burst. Direction is biased away from the player so hits read as impacts. */
  private sparks(x: number, y: number, z: number, n: number, crit: boolean, tint?: THREE.Color, bright = 1): void {
    const pool = this.pool;
    if (!pool) return;
    const room = Math.max(0, SPARK_BUDGET - pool.kindCount(PK.Spark));
    if (room <= 0) return;
    if (n > room) n = room;
    const pl = this.game.player;
    const gy = this.groundY(x, z, y - 1);
    let dx = 0, dz = 0;
    if (pl) {
      dx = x - pl.position.x; dz = z - pl.position.z;
      const l = Math.hypot(dx, dz);
      if (l > 0.001) { dx /= l; dz /= l; } else { dx = 0; dz = 1; }
    } else { dx = 0; dz = 1; }
    const speed0 = crit ? 3.4 : 2.1;
    const speed1 = crit ? 8.2 : 5.2;
    for (let i = 0; i < n; i++) {
      const a = Math.atan2(dz, dx) + (Math.random() - 0.5) * 2.3;
      const sp = speed0 + Math.random() * (speed1 - speed0);
      this._col2.copy(tint ?? this.cGold);
      if (!tint) {
        const mix = Math.random();
        if (mix < 0.42) this._col2.copy(this.cBlood).lerp(this.cGold, Math.random());
        else this._col2.copy(this.cGold).lerp(this.cGoldDeep, Math.random() * 0.7);
        if (crit) this._col2.lerp(this.cCrit, 0.45);
      }
      this.emit(PK.Spark,
        x + (Math.random() - 0.5) * 0.22, y + (Math.random() - 0.5) * 0.3, z + (Math.random() - 0.5) * 0.22,
        Math.cos(a) * sp, 1.1 + Math.random() * (crit ? 3.4 : 2.1), Math.sin(a) * sp,
        this._col2, bright * (0.85 + Math.random() * 0.6),
        0.09 + Math.random() * (crit ? 0.11 : 0.07), 0.018,
        SPARK_LIFE * (0.72 + Math.random() * 0.6),
        -9.4, 1.15, 0.03, gy + 0.02);
    }
  }

  /** Short white (or tinted) glow quad on the struck body. */
  private flashAt(x: number, y: number, z: number, crit: boolean, sizeMul = 1, tint?: THREE.Color): void {
    const batch = this.flash;
    if (!batch) return;
    const cam = this.game.camera;
    const yaw = cam ? Math.atan2(cam.position.x - x, cam.position.z - z) : 0;
    this._q.setFromAxisAngle(this._up, yaw);
    this._p.set(x, y, z);
    const s = (crit ? 1.95 : 1.45) * sizeMul;
    this._s.set(s, s, 1);
    this._m.compose(this._p, this._q, this._s);
    this._col.copy(tint ?? this.cWhite);
    if (!tint && crit) this._col.setRGB(1, 0.92, 0.7);
    batch.spawn(this._m, this._col, this.now, FLASH_LIFE, crit ? 1.0 : 0.78, 0);
  }

  private tickSpiral(dt: number): void {
    const sp = this.spiral;
    if (!sp.on) return;
    sp.t += dt;
    if (sp.t >= SPIRAL_LIFE) { sp.on = false; return; }
    const pl = this.game.player;
    const k = sp.t / SPIRAL_LIFE;
    sp.acc -= dt;
    while (sp.acc <= 0) {
      sp.acc += sp.rate;
      if (sp.t >= SPIRAL_LIFE) break;
      const ang = sp.phase + sp.t * 7.4;
      const r = 0.24 + 0.42 * k;
      const bx = pl ? pl.position.x : LANDMARKS.spawn.pos.x;
      const by = pl ? pl.position.y : 0;
      const bz = pl ? pl.position.z : LANDMARKS.spawn.pos.z;
      this.emit(PK.Rise,
        bx + Math.cos(ang) * r, by + 0.95 + k * 0.55, bz + Math.sin(ang) * r,
        -Math.sin(ang) * 0.95, 0.72 + Math.random() * 0.35, Math.cos(ang) * 0.95,
        Math.random() < 0.3 ? this.cCrit : this.cGold, 0.9,
        0.085, 0.02,
        0.95 + Math.random() * 0.35,
        -0.5, 1.5, 0.25, -1e8);
    }
  }

  private moteWant(): number {
    return this.game.quality.lowFx ? 3 : MOTE_MAX;
  }

  private tickMotes(): void {
    const pool = this.pool;
    if (!pool) return;
    const want = this.moteWant();
    for (let i = 0; i < want; i++) {
      if (pool.isAlive(this.moteSlots[i])) continue;
      this.moteSlots[i] = this.spawnMote();
    }
  }

  /** Ultra-cheap drifting pollen mote; respawns in a ring around wherever the player is. */
  private spawnMote(): number {
    const pool = this.pool;
    if (!pool) return -1;
    const pl = this.game.player;
    const ax = pl ? pl.position.x : LANDMARKS.spawn.pos.x;
    const ay = pl ? pl.position.y : 0;
    const az = pl ? pl.position.z : LANDMARKS.spawn.pos.z;
    const a = Math.random() * Math.PI * 2;
    const d = 5 + Math.random() * 9;
    const x = ax + Math.cos(a) * d;
    const z = az + Math.sin(a) * d;
    const y = ay + 0.5 + Math.random() * 2.1;
    return this.emit(PK.Mote,
      x, y, z,
      (Math.random() - 0.5) * 0.14, 0.05 + Math.random() * 0.13, (Math.random() - 0.5) * 0.14,
      this.cPollen, 0.42,
      0.055, 0.02,
      9 + Math.random() * 6,
      0.015, 0.05, 0.35, -1e8);
  }

  /** Single funnel into the pool — every emitter fills the same scratch record. */
  private emit(
    kind: PKind,
    x: number, y: number, z: number,
    vx: number, vy: number, vz: number,
    color: THREE.Color, bright: number,
    size: number, sizeEnd: number, life: number,
    grav: number, drag: number, fadeIn: number, floorY: number,
  ): number {
    const pool = this.pool;
    if (!pool) return -1;
    const s = this._spawn;
    s.x = x; s.y = y; s.z = z;
    s.vx = vx; s.vy = vy; s.vz = vz;
    s.r = color.r * bright; s.g = color.g * bright; s.b = color.b * bright;
    s.size = size; s.sizeEnd = sizeEnd; s.life = life;
    s.grav = grav; s.drag = drag; s.fadeIn = fadeIn; s.floorY = floorY;
    s.kind = kind;
    return pool.spawn(s);
  }

  // ------------------------------------------------------------ helpers

  private groundY(x: number, z: number, fallback: number): number {
    const w = this.game.world;
    if (!w) return fallback;
    const h = w.heightAt(x, z);
    return Number.isFinite(h) ? h : fallback;
  }

  /** drawingBufferHeight/2 / tan(fov/2) => sprite sizes are in world metres. */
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

  private noteMob(h: MobHandle | null | undefined): void {
    if (!h || !h.id) return;
    if (this.recent.has(h.id)) this.recent.delete(h.id);
    this.recent.set(h.id, h);
    while (this.recent.size > this.recentMax) {
      const first = this.recent.keys().next();
      if (first.done) break;
      this.recent.delete(first.value);
    }
  }

  /** mob.flee carries no position in the frozen contract — best-effort last-seen lookup. */
  private guessMobPos(kind: string): THREE.Vector3 | null {
    const pl = this.game.player;
    let best: MobHandle | null = null;
    for (const h of this.recent.values()) {
      if (h.kind !== kind) continue;
      best = h; // insertion order => last seen wins
    }
    if (!best) {
      for (const h of this.recent.values()) {
        if (h.kind.indexOf('kobold') !== 0) continue;
        best = h;
      }
    }
    if (best) {
      this._p2.copy(best.pos);
      this._p2.y = this.groundY(this._p2.x, this._p2.z, this._p2.y);
      return this._p2;
    }
    if (!pl) return null;
    // never saw one this session: puff a couple of metres ahead of the player rather than nothing
    this._p2.set(pl.position.x + Math.sin(pl.yaw) * 2.5, pl.position.y, pl.position.z + Math.cos(pl.yaw) * 2.5);
    this._p2.y = this.groundY(this._p2.x, this._p2.z, this._p2.y);
    return this._p2;
  }
}
