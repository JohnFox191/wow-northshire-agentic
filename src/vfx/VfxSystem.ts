/**
 * VfxSystem — self-contained, event-driven visual effects for Northshire Valley.
 *
 * Wiring contract (implementer 3c): this class talks to the rest of the game through
 * exactly one channel, `game.bus` (READ ONLY — the VFX module never emits bus events), plus
 * read-only peeks at `game.player`, `game.world.heightAt` and `game.quality`. Everything the
 * other systems want to trigger by hand is exposed as a public method (shake / dustPuff /
 * attachFlame / levelBurst / questShimmer / hitSpark) — see NOTES_INTEGRATION.md.
 * The only write this module ever performs outside its own scene group is the opt-in camera
 * nudge (`{ cameraShake: true }`, off by default), and the camera system can always do that
 * nudge itself with `applyShake(camera)` instead.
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
const ARC_LIFE = 0.16; // ~160 ms arc trail, per brief (60 fps reference)
const DECAL_LIFE = 22; // kill stain lingers, then fades
const SPIRAL_LIFE = 2.0; // quest-accept shimmer duration

/**
 * Frame-rate-adaptive life scale. A 150 ms arc is invisible when the client renders one
 * frame every 500 ms (headless SwiftShader, potato GPUs): the effect is born and dies
 * between two presented frames. Every GL transient's life is multiplied by this scale,
 * an EMA of the real dt vs the 60 fps reference, clamped to [1, 3.5] — at 60 fps it is
 * exactly 1 (shipping behaviour unchanged), at ≤ ~17 fps it saturates at 3.5 so at least
 * one rendered frame always carries the effect. Particle counts are unchanged (the pool
 * and the spark sub-budget still cap everything); only seconds-of-life stretches.
 */
const DT_REF = 1 / 60;
const LIFE_SCALE_MAX = 3.5;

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
  // vUv.x sweeps along the swing (head travels handle -> tip as vK goes 0 -> 1),
  // vUv.y is radial depth through the band. Tapered crescent: the band sags toward the
  // tail, thins as it goes, and fades out before any quad edge — it must read as a
  // curved blade trail in the swing plane, never as a sliding rectangle.
  float th = (vUv.x - 0.5) * 2.0;                    // -1 .. 1 along the sweep
  float head = vK * 2.5 - 0.72;                      // head position in th-space
  float behind = clamp(head - th, -1.6, 1.6);        // > 0: inside the tail
  float headHot = exp(-pow((th - head) * 5.5, 2.0)); // white-hot leading edge
  float tail = behind > 0.0 ? exp(-behind * 3.1) : 0.0; // soft warm exhaust trail
  float bn = min(behind, 1.4);
  float rc = 0.60 - 0.21 * bn;                       // crescent: tail arcs downward
  float bandT = exp(-pow((vUv.y - rc) * (2.5 + 2.3 * bn), 2.0)); // thins with age
  float edgeY = sin(clamp(vUv.y, 0.0, 1.0) * 3.14159);
  float tipFade = 1.0 - smoothstep(0.72, 1.0, abs(th));
  float a = (headHot * 1.2 + tail * 0.8) * bandT * edgeY * tipFade * vAlpha * (0.82 + 0.22 * vParam2);
  if (a <= 0.004) discard;
  vec3 warm = vColor * vec3(1.0, 0.74, 0.38);        // gold -> amber down the tail
  vec3 col = mix(vColor * (0.9 + 1.3 * headHot), warm * 1.25, clamp(tail, 0.0, 1.0));
  gl_FragColor = vec4(col, a);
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
  /**
   * Apply the decaying shake to `game.camera` at the END of this system's update() (default
   * FALSE, because this module's rule is that it never writes to the camera). Opt in only if
   * main.ts registers VfxSystem LAST — i.e. after PlayerAvatar has positioned the camera — and
   * then nobody else needs to call `applyShake()`. The alternative wiring (preferred for the
   * camera track) is one line in the camera system: `vfx.applyShake(game.camera)`.
   */
  cameraShake?: boolean;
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
  /** m/s lag velocity added along -trail (dust settling back as the runner pulls away) */
  drift?: number;
  /** spacing exponent along the trail (>1 packs puffs dense at the origin end) */
  bias?: number;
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

/**
 * Fallback anchor (metres) for the rare frames with no `game.player`: the Abbey plaza, which is
 * where the player stands during boot. Deliberately a local constant rather than an import of
 * data/layout, so this module's dependency surface stays exactly
 * `state/types + three + data/palette` (see the 3c contract).
 */
const FALLBACK_POS = { x: 0, z: 20 };

// ---------------------------------------------------------------- optional-event payload duck-typing

/**
 * Reads a shake magnitude out of a payload that is not in the frozen BusEvents yet
 * (`fx.shake` from the contract patch). Accepts the documented `{ magnitude }` shape first,
 * then `{ amount }` and a bare number as tolerance for payload drift; anything else is 0.
 */
function readMagnitude(p: unknown): number {
  if (typeof p === 'number') return Number.isFinite(p) ? Math.abs(p) : 0;
  if (p && typeof p === 'object') {
    const o = p as { magnitude?: unknown; amount?: unknown };
    if (typeof o.magnitude === 'number' && Number.isFinite(o.magnitude)) return Math.abs(o.magnitude);
    if (typeof o.amount === 'number' && Number.isFinite(o.amount)) return Math.abs(o.amount);
  }
  return 0;
}

/**
 * Reads a damage school out of a `combat.hit` payload that (currently) carries none. Accepts
 * `school`, `damageType` or `type` string fields if a future combat revision adds them;
 * anything else returns '' and the effect keeps its neutral melee tint.
 */
function readSchool(p: unknown): string {
  if (p && typeof p === 'object') {
    const o = p as { school?: unknown; damageType?: unknown; type?: unknown };
    for (const v of [o.school, o.damageType, o.type]) {
      if (typeof v === 'string' && v) return v.toLowerCase();
    }
  }
  return '';
}

// ---------------------------------------------------------------- the system

export class VfxSystem implements System {
  readonly name = 'vfx';

  private game: Game;
  private cap: number;
  private flameCap: number;
  private wantPlayerFx: boolean;
  private wantCamShake: boolean;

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
  /** lighter, sunnier dust so the kobold flee streak reads against grass */
  private cDustLight = new THREE.Color(PAL.dirt).lerp(new THREE.Color(0xe8d9b0), 0.45);
  private cStain = new THREE.Color(PAL.soil).lerp(new THREE.Color(PAL.stoneShadow), 0.5);
  private cPollen = new THREE.Color(PAL.sunTint).lerp(new THREE.Color(PAL.grassSun), 0.4);
  private cHitSelf = new THREE.Color(0xff5a3c);

  // screen shake state (the orchestrator decides how/where it is applied)
  private shakeAmp = 0;
  private shakeOff = new THREE.Vector3();

  /** EMA of real frame time (seconds) — drives the frame-rate-adaptive `lifeScale` above. */
  private dtEma = DT_REF;
  get lifeScale(): number {
    const s = this.dtEma / DT_REF;
    return s < 1 ? 1 : s > LIFE_SCALE_MAX ? LIFE_SCALE_MAX : s;
  }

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
  /** swing-plane roll (the crescent lies in a diagonal slash plane, see onSwing) */
  private _qTilt = new THREE.Quaternion();
  private _xAxis = new THREE.Vector3(1, 0, 0);
  private _s = new THREE.Vector3();
  private _p = new THREE.Vector3();
  private _p2 = new THREE.Vector3();
  private _size = new THREE.Vector2();
  private _col = new THREE.Color();
  private _col2 = new THREE.Color();
  private _up = new THREE.Vector3(0, 1, 0);
  private _right = new THREE.Vector3();
  private _upv = new THREE.Vector3();
  /** the shake nudge currently sitting in game.camera (subtracted again next frame) */
  private _applied = new THREE.Vector3();
  private appliedOn = false;

  constructor(game: Game, opts?: VfxOptions) {
    this.game = game;
    this.cap = Math.max(32, opts?.capacity ?? POOL_CAPACITY);
    this.flameCap = Math.max(1, opts?.flames ?? 16);
    this.wantPlayerFx = opts?.playerHitFx ?? true;
    this.wantCamShake = opts?.cameraShake ?? false;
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
      geometry: flatQuad(2.0, 0.82),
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
    // The golden level-up point light is added ONCE, here, or never — the object stays in the
    // graph so the scene light count never changes mid-session. It sits HIDDEN and is switched on
    // only for the burst, because three.js compiles a light into every material from VISIBILITY
    // (an intensity-0 visible light was costing every frame in the valley). On lowFx the valley
    // runs without it entirely; the pillar + ring + sparkles still carry the moment.
    if (!low) this.group.add(this.level.light);

    game.scene.add(this.group);

    const b = game.bus;
    this.unsubs.push(
      b.on('combat.hit', this.onHit),
      b.on('combat.swing', this.onSwing),
      b.on('combat.playerHit', this.onPlayerHit),
      b.on('mob.died', this.onMobDied),
      b.on('mob.flee', this.onMobFlee),
      b.on('levelup', this.onLevelUp),
      b.on('quest.accepted', this.onQuestAccepted),
    );
    // mob.aggro is deliberately NOT subscribed: its payload carries no position, and the aggro
    // tell belongs to nameplates/chat. See NOTES_INTEGRATION.md §"Events consumed".
    // The contract patch adds `fx.shake: { magnitude }`; subscribing defensively (below) is inert
    // until that patch merges and needs no change to BusEvents or to this module.
    this.onOptional('fx.shake', (payload): void => {
      const m = readMagnitude(payload);
      if (m > 0) this.shake(m);
    });

    // seed the ambient pollen so the meadow is alive before the first mob dies
    for (let i = 0; i < this.moteWant(); i++) this.moteSlots[i] = this.spawnMote();
  }

  update(dt: number, now: number): void {
    this.now = now;
    const game = this.game;
    if (dt > 0 && dt < 2) this.dtEma += (dt - this.dtEma) * 0.08; // EMA ~30 frames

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

    // Optional camera nudge (VfxOptions.cameraShake). Undo-then-apply every frame keeps the
    // offset out of the follow-camera lerp, so the shake can never feed back into the
    // camera system's own smoothing and ring.
    if (this.wantCamShake) {
      const cam = game.camera;
      if (cam) {
        if (this.appliedOn) {
          cam.position.sub(this._applied);
          this.appliedOn = false;
        }
        const off = this.applyShake(cam);
        if (off.lengthSq() > 0) {
          this._applied.copy(off);
          this.appliedOn = true;
        }
      }
    }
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
   * NaN-proof: a bad magnitude from any system must never poison the camera transform.
   * Read the result with `shakeOffset` / `shakeAmplitude`, or call `applyShake(camera)` from the
   * camera system after it has positioned the camera — or construct with
   * `{ cameraShake: true }` and let this system nudge the camera itself at the end of its update.
   */
  shake(magnitude: number): void {
    if (!Number.isFinite(magnitude)) return;
    this.shakeAmp = Math.min(0.4, this.shakeAmp + Math.abs(magnitude));
  }

  /** Current shake offset in camera right/up/forward units. Read-only: do not mutate. */
  get shakeOffset(): THREE.Vector3 { return this.shakeOff; }
  get shakeAmplitude(): number { return this.shakeAmp; }

  /**
   * Adds the current shake offset in camera space (right + up) and returns the world-space
   * vector it added, so a caller that runs every frame can undo last frame's nudge first.
   * The basis comes from `camera.quaternion`, which the camera system has just written —
   * `matrixWorld` would still be one frame stale at this point in the loop.
   */
  applyShake(camera: THREE.Camera): THREE.Vector3 {
    const off = this._right.set(1, 0, 0).applyQuaternion(camera.quaternion).multiplyScalar(this.shakeOff.x);
    off.add(this._upv.set(0, 1, 0).applyQuaternion(camera.quaternion).multiplyScalar(this.shakeOff.y));
    camera.position.add(off);
    return off;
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
    const drift = opts?.drift ?? 0;
    const biasExp = opts?.bias ?? 1;
    const gy = this.groundY(px, pz, py - 0.4);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const along = trail > 0 ? Math.pow(i / Math.max(1, n - 1), biasExp) * trail : 0;
      const sc = trail > 0 ? 0.35 : 1;
      const x = px + Math.cos(a) * r * sc - tx * along;
      const z = pz + Math.sin(a) * r * sc - tz * along;
      const dw = drift > 0 ? drift * (1 - 0.6 * (along / Math.max(trail, 0.001))) : 0;
      this.emit(PK.Dust,
        x, gy + 0.08 + Math.random() * 0.22, z,
        Math.cos(a) * 0.5 - tx * dw, (0.55 + Math.random() * 0.9) * rise, Math.sin(a) * 0.5 - tz * dw,
        col, 0.5 + Math.random() * 0.35,
        size * (0.7 + Math.random() * 0.6), size * 3.1,
        life * (0.7 + Math.random() * 0.6) * this.lifeScale,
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
    // instant white-gold bloom at the chest so the first presented frame already pops
    this.flashAt(x, y + 1.15, z, true, 1.6);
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
    // damage-type tint: the frozen BusEvents carries no school yet, so read one
    // defensively — melee stays gold/blood, a future fire/frost/holy payload tints
    // the burst and the flash without any change here (see NOTES §7 gap 5).
    const school = readSchool(p);
    const tint = school ? this.schoolTint(school) : undefined;
    this.sparks(x, y, z, n, p.crit, tint);
    this.flashAt(x, y, z, p.crit, 1, tint);
    this.shake(p.crit ? 0.1 : 0.05);
    if (p.overkill) this.shake(0.04);
  };

  /** Pre-resolved Classic-friendly tints for optional damage schools (no rainbow). */
  private cFire = new THREE.Color(0xff8a3a);
  private cFrost = new THREE.Color(0x9fd8ff);
  private cHoly = new THREE.Color(0xffeec0);
  private cShadow = new THREE.Color(0x8f7bb8);
  private cNature = new THREE.Color(0xbcd46a);
  private schoolTint(s: string): THREE.Color | undefined {
    switch (s) {
      case 'fire': return this.cFire;
      case 'frost': return this.cFrost;
      case 'holy': return this.cHoly;
      case 'shadow': return this.cShadow;
      case 'nature': return this.cNature;
      default: return undefined; // 'physical'/melee/unknown => the gold/blood default
    }
  }

  private onPlayerHit = (p: BusEvents['combat.playerHit']): void => {
    if (!this.wantPlayerFx) return;
    const pl = this.game.player;
    if (!pl) return;
    const x = pl.position.x, y = pl.position.y + 1.05, z = pl.position.z;
    const low = this.game.quality.lowFx;
    this.sparks(x, y, z, low ? 3 : 5, false, this.cHitSelf, 0.7);
    this.flashAt(x, y, z, false, 1.1, this.cHitSelf);
    // bigger incoming hits shake the camera harder, capped so it never gets nauseating
    const bump = Math.min(0.14, 0.045 + Math.max(0, p.amount) * 0.004);
    this.shake(low ? bump * 0.6 : bump);
  };

  private onSwing = (p: BusEvents['combat.swing']): void => {
    if (p.source !== 'player') return;
    const batch = this.arc;
    const pl = this.game.player;
    if (!batch || !pl) return;
    const yaw = pl.yaw;
    // The crescent lies in a DIAGONAL slash plane (like a one-handed chop), not flat:
    // yaw the sweep so uv.x runs left -> right across the swing, then roll ~32° about the
    // long axis so the trail enters high-behind and finishes low-in-front.
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const x = pl.position.x + fx * 1.0;
    const z = pl.position.z + fz * 1.0;
    const y = pl.position.y + 1.06;
    this._q.setFromAxisAngle(this._up, yaw);
    this._qTilt.setFromAxisAngle(this._xAxis, p.crit ? 0.5 : 0.56);
    this._q.multiply(this._qTilt);
    this._p.set(x, y, z);
    const grow = p.crit ? 1.28 : 1;
    this._s.set(grow, grow, 1);
    this._m.compose(this._p, this._q, this._s);
    this._col.copy(p.crit ? this.cCrit : this.cGold).lerp(this.cWhite, p.crit ? 0.4 : 0.22);
    batch.spawn(this._m, this._col, this.now, ARC_LIFE * (p.crit ? 1.35 : 1) * this.lifeScale,
      (p.crit ? 1.22 : 1.02) * (this.game.quality.lowFx ? 0.85 : 1), p.crit ? 1 : 0);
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
    const low = this.game.quality.lowFx;
    // Runtime payloads from EnemySystem's low-HP rout carry `pos` even though the frozen
    // contract type omits it — prefer the real position, fall back to last-seen / ahead.
    const rp = (p as { pos?: { x: number; y: number; z: number } }).pos;
    const pos = rp ? (this._p2.set(rp.x, rp.y, rp.z), this._p2) : this.guessMobPos(p.kind);
    if (!pos) return;
    // lay the trail behind the fleeing tail, along the away-from-player heading
    const pl = this.game.player;
    let tx = 0, tz = 1;
    if (pl) {
      const dx = pos.x - pl.position.x;
      const dz = pos.z - pl.position.z;
      const l = Math.hypot(dx, dz);
      if (l > 0.001) { tx = dx / l; tz = dz / l; }
    }
    // A quick STREAK, not a confetti cannon: puffs packed dense at the fleeing feet,
    // thinning behind, drifting a touch further away as the dust lags the sprint.
    // Lighter dust + a slightly bigger birth size so the trail reads on green grass.
    this.dustPuff(pos, {
      count: low ? 3 : 6, radius: 0.16, rise: 0.5, life: 0.55, size: 0.16, color: this.cDustLight,
      trail: 1.8, trailX: tx, trailZ: tz, drift: 0.5, bias: 1.6,
    });
  };

  private onLevelUp = (p: BusEvents['levelup']): void => {
    void p;
    const pl = this.game.player;
    if (pl) this.levelBurst(pl.position);
    else this.levelBurst(this._p2.set(FALLBACK_POS.x, 0, FALLBACK_POS.z));
  };

  private onQuestAccepted = (p: BusEvents['quest.accepted']): void => {
    void p;
    this.questShimmer();
  };

  // ------------------------------------------------------------ emitters

  /** Gold/red hit spark burst. Direction is biased away from the player so hits read as impacts. */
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
        if (crit) this._col2.lerp(this.cCrit, 0.55);
      } else if (crit) this._col2.lerp(this.cCrit, 0.4);
      this.emit(PK.Spark,
        x + (Math.random() - 0.5) * 0.2, y + (Math.random() - 0.5) * 0.28, z + (Math.random() - 0.5) * 0.2,
        Math.cos(a) * sp, 1.1 + Math.random() * (crit ? 3.4 : 2.1), Math.sin(a) * sp,
        this._col2, (crit ? 1.0 : 1.35) * bright * (0.85 + Math.random() * 0.6),
        // L4 critic: the old 9 cm plain spark was a sub-pixel grain at 1280 presentation
        // distance. Non-crit ~1.9x, crit ~1.7x birth size; sizeEnd stays a fading mote.
        (crit ? 0.18 + Math.random() * 0.16 : 0.17 + Math.random() * 0.13), 0.018,
        SPARK_LIFE * (0.72 + Math.random() * 0.6) * this.lifeScale,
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
    // compact torso-sized pop (0.98 m normal); crits bloom larger (1.7 m) and read GOLD,
    // so a crit lands as "gold flash + bigger burst", a plain hit stays a quick white tick.
    const s = (crit ? 1.7 : 0.98) * sizeMul;
    this._s.set(s, s, 1);
    this._m.compose(this._p, this._q, this._s);
    this._col.copy(tint ?? this.cWhite);
    if (!tint && crit) this._col.setRGB(1, 0.87, 0.5);
    batch.spawn(this._m, this._col, this.now, FLASH_LIFE * (crit ? 1.3 : 1) * this.lifeScale, crit ? 0.92 : 0.62, 0);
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
      const bx = pl ? pl.position.x : FALLBACK_POS.x;
      const by = pl ? pl.position.y : 0;
      const bz = pl ? pl.position.z : FALLBACK_POS.z;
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
    const ax = pl ? pl.position.x : FALLBACK_POS.x;
    const ay = pl ? pl.position.y : 0;
    const az = pl ? pl.position.z : FALLBACK_POS.z;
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

  /**
   * Subscribes to a bus name that is not (yet) in the frozen `BusEvents` map.
   *
   * The contract patch on the parallel branch adds `'fx.shake': { magnitude: number }`.
   * `EventBus.on` is a plain string-keyed registry, so subscribing to a name nobody emits is
   * inert — but we still duck-type the call and swallow failures so a stricter bus (or the
   * pre-patch build) can never take the VFX module, or the frame, down. Unsubscribes with the
   * rest of the module in dispose(). Typing stays honest: `BusEvents` is never widened.
   */
  private onOptional(name: string, cb: (payload: unknown) => void): void {
    const bus = this.game.bus as unknown as { on?: (n: string, c: (p: unknown) => void) => unknown };
    if (typeof bus.on !== 'function') return;
    try {
      const off = bus.on(name, cb);
      if (typeof off === 'function') this.unsubs.push(off as () => void);
    } catch (e) {
      console.warn(`[vfx] optional bus event "${name}" unavailable — effect skipped`, e);
    }
  }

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
