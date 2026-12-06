/**
 * footsteps — OWNED EXCLUSIVELY by the L3 worker `sfx-ui-world`.
 * Surface-aware walking (grass / dirt / cobble / stone / wood / water). See AudioContract.
 *
 * The game had NO footstep sound at all before this file, so this is the loudest thing the
 * lane ships. Cadence is DISTANCE-based (one step per STEP_METRES of path travelled, not per
 * second) because a time-based cadence makes the player sound like they speed up when they
 * walk slowly and drag when they sprint. Everything happens in the `player.moved` handler and
 * NOTHING is scheduled while the player stands still — an idle player is zero audio nodes.
 * `pos` is the LIVE player vector (state/types.ts P2-2): x/z/y are read immediately and the
 * reference is never stored.
 */
import type { AudioModule, AudioRig } from './AudioContract';
import { bridgeDeckAt, waterY } from '../world/River';
import { nearestRoadInfo } from '../world/Terrain';
import { ABBEY, LANDMARKS } from '../data/layout';

type Surface = 'grass' | 'dirt' | 'cobble' | 'stone' | 'wood' | 'water';

/** ~1.35 m is a normal human stride; a sprint (9 m/s) then lands ~4.4 steps/s, which reads right. */
const STEP_METRES = 1.35;

/** Surface → contract cue name (spelled out so `rig.mark` type-checks against LaneCue). */
const CUE: Record<Surface, 'fx_step_grass' | 'fx_step_dirt' | 'fx_step_cobble' | 'fx_step_stone' | 'fx_step_wood' | 'fx_step_water'> = {
  grass: 'fx_step_grass', dirt: 'fx_step_dirt', cobble: 'fx_step_cobble',
  stone: 'fx_step_stone', wood: 'fx_step_wood', water: 'fx_step_water',
};

export class Footsteps implements AudioModule {
  readonly name = 'footsteps';
  private rig: AudioRig | null = null;
  private acc = 0;
  private side = -1;                    // L/R pan alternator
  private last: { x: number; z: number } | null = null;
  private stoppedAt = -1e9;

  attach(rig: AudioRig): void {
    this.rig = rig;
    rig.game.bus.on('player.moved', (p) => {
      const now = rig.ctx.currentTime;
      if (!p.moving) { this.stoppedAt = now; this.last = null; return; }   // idle: zero work
      const x = p.pos.x, z = p.pos.z, y = p.pos.y;
      // First moving frame after a stop: re-anchor (never measure the gap across the stop — that
      // distance teleports and fires a machine-gun burst) and, only if the pause was a real stop
      // (>0.6 s), start the cadence from zero. A step over a 0.2 s hesitation keeps the stride.
      if (this.last === null) {
        if (now - this.stoppedAt > 0.6) this.acc = 0;
        this.last = { x, z };
        return;
      }
      this.acc += Math.hypot(x - this.last.x, z - this.last.z);
      this.last = { x, z };
      if (this.acc < STEP_METRES) return;
      this.acc -= STEP_METRES;              // keep the residue: pace stays honest across fractions
      // A 200 ms hitch can span two full strides. Fire ONE step, not a machine-gun burst.
      if (this.acc >= STEP_METRES) this.acc = 0;
      if (!rig.muted()) this.play(this.surfaceOf(x, y, z));
    });
  }

  /** Priority order from the lane spec: bridge deck > water > road > abbey > mine > vineyard > grass. */
  private surfaceOf(x: number, y: number, z: number): Surface {
    // 1 a plank bridge is over the river, so it must beat the water test or it would splash.
    if (bridgeDeckAt(x, z) !== null) return 'wood';
    const d = this.rig!.riverDist(x, z);
    // 2 river is 9 m wide (half-width 4.5) → 7 m is bank plus wading depth. The height clause
    //   (spec's "y within 0.35 m of the water line") is clamped to 11 m, because Echo Ridge —
    //   where the mine works are — sits at exactly the river's surface elevation 16 m away, and
    //   an unclamped height test makes the mine yard splash.
    if (d < 7 || (d < 11 && Math.abs(y - waterY(x, z)) < 0.35)) return 'water';
    const r = nearestRoadInfo(x, z);
    // 3 0.55 of the painted width: the texture blend feathers well past the worn surface, and
    //   scuffing gravel while standing in grass is exactly the kind of lie players notice.
    if (r.dist < r.width * 0.55) return r.cobble ? 'cobble' : 'dirt';
    // 4 Abbey nave footprint (+2 m of flagstone skirt), plaza, stair base, graveyard.
    // (layout's Vec2 is {x, z} — the second component IS the world z, not a height.)
    if ((Math.abs(x - ABBEY.center.x) < ABBEY.naveWidth / 2 + 2 && Math.abs(z - ABBEY.center.z) < ABBEY.naveLength / 2 + 2)
      || Math.hypot(x - ABBEY.plaza.x, z - ABBEY.plaza.z) < 11
      || Math.hypot(x - ABBEY.bellTowerBase.x, z - ABBEY.bellTowerBase.z) < 6
      || Math.hypot(x - ABBEY.graveyard.x, z - ABBEY.graveyard.z) < 9) return 'stone';
    // 5 mine works: the portal + interior sit ~30 m apart, 22 m covers both aprons in one test.
    if (Math.hypot(x - LANDMARKS.mineEntrance.x, z - LANDMARKS.mineEntrance.z) < 22
      || Math.hypot(x - LANDMARKS.mineInterior.x, z - LANDMARKS.mineInterior.z) < 22) return 'stone';
    // 6 vineyard trellis walkboards and Garrick's plank porch.
    if (Math.hypot(x - LANDMARKS.vineyard.x, z - LANDMARKS.vineyard.z) < 14
      || Math.hypot(x - LANDMARKS.garrickShack.x, z - LANDMARKS.garrickShack.z) < 14) return 'wood';
    return 'grass';
  }

  /** One footfall. `v` is a per-step ±10 % loudness/length jitter — identical steps sound robotic. */
  private play(s: Surface): void {
    const rig = this.rig!, k = rig.kit;
    const pan = this.side * 0.35;                       // feet alternate, so the image alternates
    const v = 0.9 + Math.random() * 0.2;                // no two footfalls are identical
    this.side = -this.side;
    if (s === 'grass') {                               // soft, damped, dry — nothing rings in grass
      k.noiseBurst({ dur: 0.095 * v, peak: 0.085, filter: 'low', f0: 700, f1: 200, q: 0.7, pan, attack: 0.006 });
      k.noiseBurst({ dur: 0.05, peak: 0.02, filter: 'high', f0: 3000, f1: 2400, at: 0.02, pan });
    } else if (s === 'dirt') {                         // drier + lower than grass, a little grit
      k.noiseBurst({ dur: 0.1 * v, peak: 0.095, filter: 'low', f0: 520, f1: 150, q: 0.7, pan, attack: 0.005, rate: 0.85 });
      k.noiseBurst({ dur: 0.04, peak: 0.017, filter: 'high', f0: 2200, f1: 1700, at: 0.025, pan });
    } else if (s === 'cobble') {                       // hard scuff + 3 grit ticks + a vault tail
      k.noiseBurst({ dur: 0.055 * v, peak: 0.105, filter: 'band', f0: 1900, f1: 900, q: 1.2, pan, rev: 0.18, attack: 0.003 });
      k.tone({ type: 'triangle', f0: 96, f1: 70, dur: 0.07, peak: 0.04, pan, attack: 0.002 });
      for (let i = 0; i < 3; i++)
        k.noiseBurst({ dur: 0.013, peak: 0.034, filter: 'band', f0: 3200 + Math.random() * 1200, q: 3, at: 0.02 + i * 0.022, pan: (Math.random() * 0.8 - 0.4), rev: 0.18 });
    } else if (s === 'stone') {                        // hardest, brightest, LONGEST ring
      k.noiseBurst({ dur: 0.05 * v, peak: 0.13, filter: 'high', f0: 1250, f1: 2400, q: 0.9, pan, rev: 0.3, attack: 0.002 });
      k.tone({ type: 'triangle', f0: 128, f1: 84, dur: 0.09, peak: 0.055, pan, attack: 0.002 });
      k.tone({ type: 'sine', f0: 186, f1: 178, dur: 0.34, peak: 0.02, pan, attack: 0.004, rev: 0.35 });
    } else if (s === 'wood') {                         // hollow plank: knock transient + body note
      k.noiseBurst({ dur: 0.04 * v, peak: 0.1, filter: 'band', f0: 760, f1: 380, q: 1.4, pan, attack: 0.002 });
      k.tone({ type: 'triangle', f0: 192 * v, f1: 150, dur: 0.17, peak: 0.065, pan, attack: 0.003, rev: 0.12 });
      k.tone({ type: 'sine', f0: 336, f1: 320, dur: 0.11, peak: 0.022, pan, rev: 0.12 });
    } else {                                           // water: splash only, never a scuff
      k.noiseBurst({ dur: 0.16 * v, peak: 0.115, filter: 'band', f0: 900, f1: 2600, q: 1.4, pan, rev: 0.15, attack: 0.008 });
      for (let i = 0; i < 3; i++)                      // droplets off the instep
        k.tone({ type: 'sine', f0: 2600 + Math.random() * 1600, f1: 1800, dur: 0.04, peak: 0.03, at: 0.06 + i * 0.05, pan: pan + 0.2, rev: 0.15 });
    }
    rig.mark(CUE[s]);
  }
}
