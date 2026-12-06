/**
 * FeelHost — the combat-feel lane's ONE system (registered last in main.ts, after VfxSystem).
 *
 * Why a host exists: the lane ships three independently-owned layers (world VFX juice, wearable
 * gear visuals, combat feedback text) and `src/main.ts` is frozen wiring whose append block every
 * lane edits. One additive line for the whole lane keeps the merge surface that small. The host
 * also owns the two pieces of the lane that touch machinery other lanes own:
 *
 *  · **Camera punch (rotation only).** `src/entities/PlayerAvatar.ts` owns camera POSITION and the
 *    fix-camera-collision lane is editing it. This lane therefore never writes
 *    `camera.position`: `PlayerAvatar.update()` re-issues `camera.lookAt()` every frame before we
 *    run, so a post-multiply of `camera.quaternion` here is re-written from scratch next frame —
 *    no undo bookkeeping, no lerp feedback, and no interference with the collision pull-in. The
 *    angle is clamped to ±PUNCH_LIMIT_DEG (2°) on every axis.
 *  · **Hitstop.** The sim clock belongs to `core/Game.ts`; the host only asks for it through
 *    `Game.requestHitStop()`, which refuses to start when the frame is already long.
 *
 * A layer that throws must not take the frame down (the loop has no per-system try/catch and the
 * lane has already learned twice that a boot-time exception is a black screen, not a warning), so
 * init and update are guarded and a faulting layer is switched off after its first error.
 */
import * as THREE from 'three';
import type { Game, System } from '../state/types';
import {
  FEEL, HITSTOP_SCALE, HITSTOP_SECONDS, PUNCH_RECOVER_S, clampPunchDeg, type CameraPunchFx,
} from './contract';
import { CombatJuice } from '../vfx/juice/CombatJuice';
import { GearVisuals } from '../gear/GearVisuals';
import { CombatText } from '../ui/combatText';

type Layer = {
  name: string;
  init?(game: Game): void;
  update(dt: number, now: number): void;
  /** optional: the host hands every layer the same counters object it publishes as __feel */
  attachDebug?(d: FeelDebug): void;
};

export interface FeelDebug {
  hitStops: number;
  hitStopSeconds: number;
  punches: number;
  punchMaxDeg: number;
  telegraphs: number;
  casts: number;
  equips: number;
  popups: number;
  /** gold crit numbers actually painted by the text layer (a crit that landed as `.floater.crit`).
   *  Same semantics as `popups`: counts what was drawn, so it stays 0 under `?text=off`. The engine's
   *  own crit roll is separately on `game.combat.stats.crits` for a cross-check. Incremented by
   *  CombatText (src/ui/combatText.ts) — the only consumer that both sees the crit and holds this. */
  crits: number;
  layersDown: string[];
}

export class FeelHost implements System {
  name = 'feel';
  game!: Game;

  private juice = new CombatJuice();
  private gear = new GearVisuals();
  private text = new CombatText();
  private layers: Layer[];
  private down = new Set<string>();
  private unsubs: Array<() => void> = [];

  /** camera punch state (degrees, decaying) */
  private punch = new THREE.Vector3();
  private punchEuler = new THREE.Euler();

  readonly debug: FeelDebug = {
    hitStops: 0, hitStopSeconds: 0, punches: 0, punchMaxDeg: 0,
    telegraphs: 0, casts: 0, equips: 0, popups: 0, crits: 0, layersDown: [],
  };

  constructor(game: Game) {
    this.game = game;
    this.layers = [this.juice, this.gear, this.text];
  }

  init(game: Game): void {
    this.game = game;
    for (const layer of this.layers) {
      try { layer.attachDebug?.(this.debug); } catch (e) { this.kill(layer, e); }
      try { layer.init?.(game); } catch (e) { this.kill(layer, e); }
    }
    const b = game.bus;
    this.unsubs.push(
      b.on('fx.punch', (p) => this.requestPunch(p)),
      b.on('fx.hitstop', (p) => this.requestHitStop(p.seconds, p.scale)),
    );
    // live debug surface for playtests: counters only, never gameplay state.
    (window as unknown as { __feel?: FeelDebug }).__feel = this.debug;
  }

  update(dt: number, now: number): void {
    this.frameDt = dt;
    for (const layer of this.layers) {
      if (this.down.has(layer.name)) continue;
      try { layer.update(dt, now); } catch (e) { this.kill(layer, e); }
    }
    this.applyPunch();
  }

  dispose(): void {
    for (const u of this.unsubs) u();
    this.unsubs.length = 0;
  }

  // ------------------------------------------------------------ camera punch

  /** Queue a rotation-only punch. Angles are clamped per axis; repeated hits add, then decay. */
  requestPunch(p: CameraPunchFx): void {
    if (FEEL.punch === 'off') return;
    const pitch = clampPunchDeg(p.pitch ?? 0);
    const yaw = clampPunchDeg(p.yaw ?? 0);
    const roll = clampPunchDeg(p.roll ?? 0);
    // adding, then clamping the RESULT, is what makes two crits in a row stay inside 2 degrees.
    this.punch.set(
      clampPunchDeg(this.punch.x + pitch),
      clampPunchDeg(this.punch.y + yaw),
      clampPunchDeg(this.punch.z + roll),
    );
    this.debug.punches++;
    const deg = Math.max(Math.abs(this.punch.x), Math.abs(this.punch.y), Math.abs(this.punch.z));
    if (deg > this.debug.punchMaxDeg) this.debug.punchMaxDeg = deg;
  }

  /** Applies the current punch and eases it back out. Rotation only — see the class doc. */
  private applyPunch(): void {
    const cam = this.game.camera;
    if (!cam) return;
    const deg = Math.max(Math.abs(this.punch.x), Math.abs(this.punch.y), Math.abs(this.punch.z));
    if (deg < 0.01) {
      if (this.punch.lengthSq() > 0) this.punch.set(0, 0, 0);
      return;
    }
    // PlayerAvatar wrote camera.position + lookAt() earlier in this same frame, so the quaternion
    // we post-multiply is this frame's, and next frame's lookAt discards our contribution.
    const rad = THREE.MathUtils.degToRad;
    this.punchEuler.set(rad(this.punch.x), rad(this.punch.y), rad(this.punch.z), 'YXZ');
    this._punchQ.setFromEuler(this.punchEuler);
    cam.quaternion.multiply(this._punchQ);
    // Exponential ease-out: 0.02 is what survives PUNCH_RECOVER_S seconds, expressed per 60 fps
    // frame and raised to the number of such frames this dt is worth (frame-rate independent).
    const perFrame = Math.pow(0.02, 1 / (PUNCH_RECOVER_S * 60));
    this.punch.multiplyScalar(Math.pow(perFrame, THREE.MathUtils.clamp(this.frameDt, 0, 0.25) * 60));
  }

  private _punchQ = new THREE.Quaternion();
  /** last dt seen, so the punch decay is frame-rate independent */
  private frameDt = 1 / 60;

  // ------------------------------------------------------------ hitstop

  requestHitStop(seconds = HITSTOP_SECONDS, scale = HITSTOP_SCALE): void {
    if (FEEL.hitstop === 'off') return;
    const g = this.game as unknown as {
      requestHitStop?: (sec: number, sc: number, force?: boolean) => boolean;
    };
    if (typeof g.requestHitStop !== 'function') return;   // host build without the seam: inert
    if (g.requestHitStop(seconds, scale, FEEL.hitstop === 'force')) {
      this.debug.hitStops++;
      this.debug.hitStopSeconds += seconds;
    }
  }

  // ------------------------------------------------------------ fault isolation

  private kill(layer: Layer, e: unknown): void {
    if (this.down.has(layer.name)) return;
    this.down.add(layer.name);
    this.debug.layersDown = [...this.down];
    console.error(`[feel] layer "${layer.name}" failed and was switched off:`, e);
  }
}
