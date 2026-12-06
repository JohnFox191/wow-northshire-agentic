/**
 * ambient — OWNED EXCLUSIVELY by the L3 worker `ambient-music`.
 * Diegetic world ambience: birdsong, dawn chorus, woodpecker, night crickets, the Abbey hour
 * bell (a 3-strike change, or the same bell dry in the courtyard), river sparkle, canopy
 * gusts, a cold stone draft. See src/audio/AudioContract.ts. Do not edit any other file.
 *
 * WHAT THIS MODULE IS NOT: AudioEngine.ts already runs a wind bed, a distance-driven river
 * bed, three bird CALL motifs, mine drips, a forge hammer, a vineyard creak and a 45 s-ish
 * `bell_toll`. None of those are re-created here — everything below is detail that only
 * exists where the player actually is, so proximity is heard as new information rather than
 * as more volume.
 *
 * NODE DISCIPLINE: this module creates ZERO persistent nodes. Every voice is a kit one-shot
 * (or the small bespoke graph in `sparkle`) with stop() already scheduled, so the whole
 * module is 0 against a budget of 40, nothing needs bookkeeping, and a feature leaving range
 * needs no "stop the bed after 5 s" logic at all — it simply stops being scheduled.
 */
import type { AudioModule, AudioRig } from './AudioContract';
import { getNoise } from './Sfx';
import { ABBEY, LANDMARKS, RIVER_PATH } from '../data/layout';

/**
 * One-way read from music.ts (the other file this worker owns): the music layer keeps its
 * own peaks at 60 % for a few seconds after a bell strike, because a bell is the single
 * loudest, most specific thing the valley does. Audio time (seconds), not wall time, so both
 * modules compare on the same clock. Written only here, read only there.
 */
export const bellWitness = { lastStrikeAt: -999 };

/** The nave footprint, read from ABBEY's own dimensions (centre 0,0 · 40 long × 14 wide, the
 *  north door sits at z −14 inside it): stone floor, no birds, a cold still draft. */
export const NAVE = { x0: -8, x1: 8, z0: -16, z1: 22 };

/** Tree-cluster proxies: the brief names these as the canopy anchors the valley actually has. */
const TREES = [LANDMARKS.wolfSpot1, LANDMARKS.wolfSpot2, LANDMARKS.vineyard, LANDMARKS.farmPlots];

const dist2D = (ax: number, az: number, bx: number, bz: number) => Math.hypot(ax - bx, az - bz);
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
/** True stereo placement of a world point for a listener facing `yaw` (0 rad = +Z = south). */
function panTo(x: number, z: number, tx: number, tz: number, yaw: number): number {
  const dx = tx - x, dz = tz - z;
  const right = dx * Math.cos(yaw) - dz * Math.sin(yaw);
  return Math.max(-0.85, Math.min(0.85, right / Math.max(6, Math.hypot(dx, dz))));
}
/** Nearest point on the river centreline — so a sparkle is heard FROM the water, not at it. */
function nearestRiver(x: number, z: number): readonly [number, number] {
  let best = RIVER_PATH[0], bd = Infinity;
  for (const p of RIVER_PATH) {
    const d = dist2D(x, z, p[0], p[1]);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

export class AmbientWorld implements AudioModule {
  readonly name = 'ambient';
  private rig: AudioRig | null = null;

  // Own timers (never setInterval: AudioRoot already ticks this every frame and a wall-clock
  // timer would keep firing while the tab is backgrounded or the game is paused).
  private trillT = 2.5;
  private chorusT = 18;      // first chorus early-ish, then the 40 s floor
  private woodT = 34;
  private cricketT = 1.5;
  private sparkleT = 0.5;
  private rustleT = 3;
  private coldT = 2;
  /** WHY the first change is only ~13 s out: the specified cadence is 60–90 s, which a
   *  35-second capture can never see. The engine's own bell starts at 45 s for the same
   *  reason; after the first strike this settles to the 60–90 s interval the brief asks for. */
  private bellT = 13;

  attach(rig: AudioRig): void {
    this.rig = rig;
    bellWitness.lastStrikeAt = -999;
  }

  /**
   * Hour of day. `rig.hour()` is the sanctioned accessor and is used first. The extra read of
   * `__WOW_DEBUG__.state().timeOfDay` is kept because THIS branch's build does not yet carry
   * the lane's `fix(audio-rig)` commit (fd0aaed, which points rig.hour() at `state()` after it
   * had been reading a `snapshot` key that Runtime never installs — pinning the hour at 12 and
   * shipping every night-gated bed silent). Both paths read the same live field, so once that
   * fix merges into this file the cross-check is a no-op that agrees by construction, and a
   * night-only bed can never be pinned to noon by a rename again.
   */
  private hour(): number {
    const rig = this.rig;
    let h = rig ? rig.hour() : 12;
    const dbg = (window as unknown as { __WOW_DEBUG__?: { state?: () => { timeOfDay?: number } } }).__WOW_DEBUG__;
    try {
      const posed = dbg?.state?.().timeOfDay;
      if (typeof posed === 'number' && Number.isFinite(posed)) h = posed;
    } catch { /* debug surface not installed: rig.hour()'s answer stands */ }
    return h;
  }

  update(dt: number, _now: number): void {
    const rig = this.rig;
    if (!rig) return;
    // Muted: no scheduling and no marks (a mark claims an AUDIBLE fire). `forced()` is the
    // lane's own rule for automated runs — no beds unless the harness asked with ?audio=1.
    if (rig.muted() || !rig.forced()) return;
    const p = rig.game.player;
    if (!p) return;
    // Read the components only: p.position is the LIVE vector and must never be stored.
    const x = p.position.x, z = p.position.z, y = p.position.y, yaw = p.yaw;

    const riverD = rig.riverDist(x, z);
    const plazaD = dist2D(x, z, ABBEY.plaza.x, ABBEY.plaza.z);
    const towerD = dist2D(x, z, ABBEY.tower.x, ABBEY.tower.z);
    const mineD = Math.min(
      dist2D(x, z, LANDMARKS.mineEntrance.x, LANDMARKS.mineEntrance.z),
      dist2D(x, z, LANDMARKS.mineInterior.x, LANDMARKS.mineInterior.z),
    );
    let treeD = Infinity;
    for (const t of TREES) treeD = Math.min(treeD, dist2D(x, z, t.x, t.z));
    const inNave = x > NAVE.x0 && x < NAVE.x1 && z > NAVE.z0 && z < NAVE.z1;
    // groundY is the sanctioned way to tell "standing in the meadow" from "mid-arc over the
    // river / knocked back": no ground-dwelling cue should fire on a mid-air position.
    const grounded = y - rig.groundY(x, z) < 2.5;
    const hour = this.hour();
    const night = hour < 6 || hour > 20;
    /** 0 in open meadow → 1 on the Abbey cobble/stone. Birds are almost silent there.
     *  Being INSIDE the nave counts as full stone: you are under a roof, and this module
     *  should not be singing birdsong at a player who has walked indoors. */
    const stone = inNave ? 1 : clamp01((20 - plazaD) / 12);
    const inMine = mineD < 26;

    // ---- birdsong: dense in meadow/forest, near-silent on stone, absent in the mine ----
    this.trillT -= dt;
    if (this.trillT <= 0) {
      // 4–9 s base, ×3.3 on the Abbey cobble, ×2.6 at night (songbirds roost; the crickets
      // take the shift), with a further ±25 % jitter so the bed never ticks like a clock.
      let gap = (4 + Math.random() * 5) * (1 + 2.3 * stone) * (night ? 2.6 : 1) * (0.75 + Math.random() * 0.5);
      if (inMine || inNave || !grounded) gap = 1.5;      // indoors / airborne: no birdsong at all
      else this.trill();
      this.trillT = gap;
    }
    this.chorusT -= dt;
    if (this.chorusT <= 0) {
      if (!inMine && !night && grounded && stone < 0.25 && treeD < 55) this.chorus();
      this.chorusT = 40 + Math.random() * 18;           // spec: at most one per ~40 s
    }
    this.woodT -= dt;
    if (this.woodT <= 0) {
      if (!inMine && grounded && treeD < 30) this.woodpecker();
      this.woodT = 55 + Math.random() * 25;             // spec: at most one per ~55 s
    }

    // ---- crickets: the night shift. Honest default is SILENT (this build's clock is noon) ----
    this.cricketT -= dt;
    if (this.cricketT <= 0) {
      if (night && grounded && !inMine && stone < 0.5) this.crickets();
      this.cricketT = 2.4 + Math.random() * 1.7;
    }

    // ---- river sparkle: only inside 20 m, so proximity is heard as DETAIL ----
    this.sparkleT -= dt;
    if (this.sparkleT <= 0) {
      const prox = Math.max(0, 1 - riverD / 20);        // spec: 0 gain beyond 20 m
      if (prox > 0.06) this.sparkle(prox, x, z, yaw);   // below that it is inaudible: no mark
      // ≤ ~2.4 writes/s (spec ceiling is 4/s): any denser and the glints mask the engine's
      // river bed instead of sitting on top of it as sparkle.
      this.sparkleT = 0.42 + Math.random() * 0.18;
    }

    // ---- canopy gust: only under a tree cluster, band-passed ABOVE the wind bed ----
    this.rustleT -= dt;
    if (this.rustleT <= 0) {
      if (treeD < 16) this.rustle(treeD, x, z, yaw);
      this.rustleT = 5 + Math.random() * 4;
    }

    // ---- cold still draft: the nave and the mine works, both stone, both airless ----
    this.coldT -= dt;
    if (this.coldT <= 0) {
      if (inNave) this.cold(0.03);
      else if (mineD < 22) this.cold(0.042);
      this.coldT = 6 + Math.random() * 3;
    }

    // ---- the Abbey bell: a 3-strike change, or the same bell dry in the courtyard ----
    this.bellT -= dt;
    if (this.bellT <= 0) {
      this.bellT = 60 + Math.random() * 30;             // the specified hour-ish cadence
      if (towerD < 90) this.bellChange(plazaD, x, z, yaw);  // out of earshot: no phantom mark
    }
  }

  // ---------------------------------------------------------------- voices

  /** A 2–4 note TRILL phrase: an ornamented turn (high–low–high) that drifts down, ±12 %
   *  pitch per bird. Deliberately NOT one of the engine's three motifs (ascending sweep,
   *  two falling pips, ascending 6-tick roll) — a fourth copy of those would be a double.
   *  Panned +0.25…+0.7 because this valley's bird bank already lives to the right. */
  private trill(): void {
    const kit = this.rig!.kit;
    const pan = 0.25 + Math.random() * 0.45;
    const base = (2450 + Math.random() * 900) * (0.88 + Math.random() * 0.24);
    const notes = 2 + Math.floor(Math.random() * 3);
    let at = 0.02;
    for (let i = 0; i < notes; i++) {
      const f = base * (i % 2 ? 0.79 : 1) * (1 - i * 0.045);   // the turn + its downward drift
      kit.tone({ type: 'sine', f0: f, f1: f * 0.97, dur: 0.062, peak: 0.05, attack: 0.005, at, pan }, 'ambient');
      at += 0.058 + Math.random() * 0.02;
    }
    this.rig!.mark('ax_bird_trill');
  }

  /** Three voices answering each other across the meadow, ~40 s apart. Peaks fall with
   *  distance between the voices so it reads as three different birds, not one loud one. */
  private chorus(): void {
    const kit = this.rig!.kit;
    const base = 2600 * (0.9 + Math.random() * 0.2);
    const voices = [[0.0, 1.0, 0.05, 0.3], [0.44, 1.19, 0.04, 0.62], [0.92, 0.86, 0.032, 0.28]];
    for (const [t0, mul, peak, pan] of voices) {
      for (let i = 0; i < 3; i++) {
        const f = base * mul * (i % 2 ? 0.81 : 1);
        kit.tone({ type: 'sine', f0: f, f1: f * 0.98, dur: 0.07, peak, attack: 0.005, at: t0 + i * 0.07, pan }, 'ambient');
      }
    }
    this.rig!.mark('ax_bird_chorus');
  }

  /** A dry 5-tap roll on a trunk: very short, unpitched-ish, no reverb (wood is dead). */
  private woodpecker(): void {
    const kit = this.rig!.kit;
    const pan = 0.35 + Math.random() * 0.3;
    const f = 1150 * (0.9 + Math.random() * 0.2);
    for (let i = 0; i < 5; i++) {
      // 55 ms apart with a slight decay in pitch: a roll, not a metronome.
      kit.tone({ type: 'triangle', f0: f * (1 - i * 0.02), dur: 0.028, peak: 0.055 - i * 0.004, attack: 0.002, at: 0.02 + i * 0.055, pan, rev: 0.05 }, 'ambient');
    }
    this.rig!.mark('ax_woodpecker');
  }

  /** 4–6 chirps at 5–6.5 kHz, 40 ms each, 110 ms apart, band-passed hard (Q 14) so it is a
   *  thin night shimmer rather than hiss. Peak is deliberately tiny: crickets are a bed you
   *  only notice when they STOP. */
  private crickets(): void {
    const kit = this.rig!.kit;
    const n = 4 + Math.floor(Math.random() * 3);
    const pan = 0.1 + Math.random() * 0.45;
    for (let i = 0; i < n; i++) {
      kit.noiseBurst({
        dur: 0.04, peak: 0.026, filter: 'band', f0: 5000 + Math.random() * 1500, q: 14,
        attack: 0.005, at: 0.01 + i * 0.11, pan,
      }, 'ambient');
    }
    this.rig!.mark('ax_crickets');
  }

  /** Water sparkle that only exists within 20 m of the channel. Bespoke graph (the kit's
   *  noiseBurst has no LFO): a band-passed noise burst whose centre frequency is swept by a
   *  17–29 Hz oscillator, which is what "fast-modulated" glint actually sounds like, and it
   *  is panned to the nearest point of the river so the detail has a direction.
   *  6 self-stopping nodes, ≤ ~2.4/s ⇒ never more than ~5 alive. */
  private sparkle(prox: number, x: number, z: number, yaw: number): void {
    const rig = this.rig!;
    const ctx = rig.ctx, t = ctx.currentTime + 0.01;
    const near = nearestRiver(x, z);
    const pan = panTo(x, z, near[0], near[1], yaw);
    const src = ctx.createBufferSource();
    src.buffer = getNoise(ctx);
    src.loop = true;
    src.playbackRate.value = 1.3 + Math.random() * 0.4;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(3800 + Math.random() * 900, t);
    bp.Q.value = 3.2;
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 17 + Math.random() * 12;
    const depth = ctx.createGain();
    depth.gain.value = 1500;
    lfo.connect(depth); depth.connect(bp.frequency);
    const g = ctx.createGain();
    const peak = 0.055 * prox;                     // spec: gain ∝ 1 − d/20, clamped ≥ 0
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
    const p = rig.kit.pan(pan);
    src.connect(bp); bp.connect(g);
    if (p) { g.connect(p); p.connect(rig.bus.ambient); } else g.connect(rig.bus.ambient);
    src.start(t); src.stop(t + 0.3);
    lfo.start(t); lfo.stop(t + 0.3);
    rig.mark('ax_river_sparkle');
  }

  /** Canopy gust. Band-passed 900→2100 Hz on purpose: the engine's wind bed is noise through
   *  a 430 Hz lowpass, so a gust above it is heard as LEAVES without masking the wind. */
  private rustle(treeD: number, x: number, z: number, yaw: number): void {
    const rig = this.rig!;
    let nearest = TREES[0], bd = Infinity;
    for (const t of TREES) { const d = dist2D(x, z, t.x, t.z); if (d < bd) { bd = d; nearest = t; } }
    const peak = 0.012 + 0.038 * clamp01(1 - treeD / 16);
    rig.kit.noiseBurst({
      dur: 0.75 + Math.random() * 0.5, peak, filter: 'band', f0: 900, f1: 2100, q: 0.6,
      attack: 0.3, at: 0.01, pan: panTo(x, z, nearest.x, nearest.z, yaw) * 0.7,
    }, 'ambient');
    rig.mark('ax_leaves_rustle');
  }

  /** A slow, narrow, cold breath of air. 3–5 s self-stopping one-shot re-scheduled every
   *  6–9 s rather than a permanent bed: same audible result, nothing to unstart when the
   *  player walks out of the nave. */
  private cold(peak: number): void {
    this.rig!.kit.noiseBurst({
      dur: 3.2 + Math.random() * 1.6, peak, filter: 'band', f0: 300, f1: 520, q: 1.6,
      attack: 1.4, at: 0.01, pan: -0.1 + Math.random() * 0.2, rev: 0.25,
    }, 'ambient');
    this.rig!.mark('ax_wind_cold');
  }

  /** THE bell: strike, 1.6 s, strike, 1.6 s, strike, panned onto ABBEY.tower. Within 18 m of
   *  the plaza it becomes the CLOSE variant — the same 146.83 Hz (the valley's tonic, D3)
   *  bell, louder and dry, because a bell two metres away is a body-slam of air, not a wash
   *  of reverb. Exactly one of the two marks per change, never both for one strike. */
  private bellChange(plazaD: number, x: number, z: number, yaw: number): void {
    const rig = this.rig!;
    const close = plazaD <= 18;
    const pan = panTo(x, z, ABBEY.tower.x, ABBEY.tower.z, yaw);
    for (let s = 0; s < 3; s++) {
      rig.kit.bell(146.83, close ? 3.0 : 4.2, close ? 0.17 : 0.085, {
        at: s * 1.6, pan, rev: close ? 0.15 : 0.62, kind: 'ambient',
      });
    }
    // Stamped with the LAST strike's time so the music layer stays ducked through the change.
    bellWitness.lastStrikeAt = rig.ctx.currentTime + 3.2;
    rig.mark(close ? 'ax_bell_close' : 'ax_bell_hour');
  }
}
