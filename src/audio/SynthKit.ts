/**
 * SynthKit — shared synthesis primitives for the audio-soundscape lane's modules
 * (sfx-combat / sfx-ui / footsteps / ambient / music). 100 % procedural: oscillators,
 * one shared pink-ish noise buffer, biquads, envelopes, stereo pans and the stone-vault
 * reverb send. NO audio assets, NO network.
 *
 * OWNERSHIP: src/audio/SynthKit.ts belongs to the L2 lane owner. The three L3 modules
 * READ it and never edit it — a module that needs a new helper writes it in its own file.
 *
 * Leak discipline (the whole lane depends on this): every voice is a throwaway graph of
 * source nodes with `stop()` already scheduled at construction time, so nothing needs
 * bookkeeping and nothing accumulates when a cue is spammed.
 */
import { getNoise } from './Sfx';

export type BusName = 'music' | 'ambient' | 'sfx';

export interface ToneOpts {
  type?: OscillatorType;
  /** start frequency (Hz) */
  f0: number;
  /** end frequency (Hz) — exponential glide; equal to f0 for a steady tone */
  f1?: number;
  /** total sounding length in seconds */
  dur: number;
  peak: number;
  attack?: number;
  /** glide time as a fraction of dur (default 1 = full length) */
  sweep?: number;
  pan?: number;
  /** 0..1 send into the abbey reverb tap */
  rev?: number;
  /** schedule offset in seconds from `now()` */
  at?: number;
}

export class SynthKit {
  /** cached so a per-cue `createBuffer` never happens in a frame */
  private noiseBuf: AudioBuffer;
  private lfos = 0;

  constructor(
    readonly ctx: AudioContext,
    private readonly buses: Record<BusName, GainNode>,
    private readonly reverb: GainNode | null,
  ) {
    this.noiseBuf = getNoise(ctx);
  }

  /** Audio-clock seconds. Cue scheduling is always relative to this. */
  now(): number { return this.ctx.currentTime; }

  /** Destination bus for a voice; falls back to the sfx bus for an unknown name. */
  out(kind: BusName = 'sfx'): AudioNode {
    return this.buses[kind] ?? this.buses.sfx;
  }

  /** Attack/decay envelope on a fresh gain node, already connected to `dest`. */
  env(dest: AudioNode, t: number, dur: number, peak: number, attack = 0.006): GainNode {
    const g = this.ctx.createGain();
    const a = Math.min(attack, dur * 0.5);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(Math.max(0.0002, peak), t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(a + 0.02, dur));
    g.connect(dest);
    return g;
  }

  /** Stereo pan node (null on the rare engine without createStereoPanner — caller stays mono). */
  pan(amt: number): StereoPannerNode | null {
    if (typeof this.ctx.createStereoPanner !== 'function') return null;
    const p = this.ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, amt));
    return p;
  }

  /** Chain helper: source → [pan] → [reverb send] → dest. Returns the node to connect into. */
  private route(dest: AudioNode, opts: { pan?: number; rev?: number }): AudioNode {
    let node: AudioNode = dest;
    if (opts.rev && this.reverb) {
      const s = this.ctx.createGain();
      s.gain.value = Math.min(1, opts.rev);
      node.connect(s);
      s.connect(this.reverb);
    }
    if (opts.pan !== undefined) {
      const p = this.pan(opts.pan);
      if (p) {
        p.connect(node);
        node = p;
      }
    }
    return node;
  }

  /** One oscillator voice with an optional exponential pitch glide. Self-stopping. */
  tone(opts: ToneOpts, kind: BusName = 'sfx'): OscillatorNode {
    const t = this.now() + (opts.at ?? 0);
    const o = this.ctx.createOscillator();
    o.type = opts.type ?? 'sine';
    const f0 = Math.max(20, opts.f0);
    const f1 = Math.max(20, opts.f1 ?? opts.f0);
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) {
      const glide = t + Math.max(0.01, opts.dur * (opts.sweep ?? 1));
      o.frequency.exponentialRampToValueAtTime(f1, glide);
    }
    const g = this.env(this.route(this.out(kind), opts), t, opts.dur, opts.peak, opts.attack);
    o.connect(g);
    o.start(t);
    o.stop(t + opts.dur + 0.05);
    return o;
  }

  /** Plucked string / lute-ish body: triangle + a soft second partial, fast attack. */
  pluck(freq: number, dur: number, peak: number, opts: { at?: number; pan?: number; rev?: number; bright?: number; kind?: BusName } = {}): void {
    const kind = opts.kind ?? 'sfx';
    this.tone({ type: 'triangle', f0: freq, dur, peak, attack: 0.004, at: opts.at, pan: opts.pan, rev: opts.rev }, kind);
    this.tone({
      type: 'sine', f0: freq * 2, dur: dur * 0.55, peak: peak * (opts.bright ?? 0.28),
      attack: 0.004, at: opts.at, pan: opts.pan, rev: opts.rev,
    }, kind);
  }

  /** Filtered noise burst: whooshes, thuds, footsteps, breath, water sparkle. */
  noiseBurst(opts: {
    dur: number; peak: number; filter?: 'low' | 'high' | 'band';
    f0: number; f1?: number; q?: number; attack?: number; at?: number;
    pan?: number; rev?: number; rate?: number;
  }, kind: BusName = 'sfx'): void {
    const t = this.now() + (opts.at ?? 0);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    if (opts.rate) src.playbackRate.value = opts.rate;
    const bq = this.ctx.createBiquadFilter();
    bq.type = opts.filter === 'low' ? 'lowpass' : opts.filter === 'high' ? 'highpass' : 'bandpass';
    const f0 = Math.max(30, opts.f0);
    bq.frequency.setValueAtTime(f0, t);
    if (opts.f1 && opts.f1 !== opts.f0) {
      bq.frequency.exponentialRampToValueAtTime(Math.max(30, opts.f1), t + opts.dur);
    }
    bq.Q.value = opts.q ?? 1;
    const g = this.env(this.route(this.out(kind), opts), t, opts.dur, opts.peak, opts.attack ?? 0.005);
    src.connect(bq); bq.connect(g);
    src.start(t);
    src.stop(t + opts.dur + 0.05);
  }

  /** Inharmonic partial stack — the metal family: sword clangs, anvil, bell, shield ring. */
  metal(f0: number, dur: number, peak: number, opts: { partials?: number[]; amplitudes?: number[]; at?: number; pan?: number; rev?: number; kind?: BusName } = {}): void {
    const kind = opts.kind ?? 'sfx';
    const parts = opts.partials ?? [1, 2.76, 5.4, 8.93];
    const amps = opts.amplitudes ?? [1, 0.5, 0.26, 0.12];
    parts.forEach((m, i) => {
      const a = amps[i] ?? 0.1;
      this.tone({
        type: 'sine', f0: f0 * m, f1: f0 * m * 0.985, dur: dur * (1 - i * 0.14),
        peak: peak * a, attack: 0.002, at: opts.at, pan: opts.pan, rev: opts.rev,
      }, kind);
    });
  }

  /** Additive bell (cast-bell flavour with a slight hum), used by chimes and the Abbey hour bell. */
  bell(f0: number, dur: number, peak: number, opts: { at?: number; pan?: number; rev?: number; kind?: BusName } = {}): void {
    const kind = opts.kind ?? 'music';
    [[1, 1], [2.0, 0.42], [3.01, 0.22], [4.2, 0.11], [5.43, 0.06]].forEach(([m, a], i) => {
      this.tone({
        type: 'sine', f0: f0 * m, dur: dur * (1 - i * 0.1), peak: peak * a,
        attack: 0.006, at: opts.at, pan: opts.pan, rev: opts.rev ?? 0.5,
      }, kind);
    });
  }

  /** Beast voice: pitched saw through a formant band with growl AM. Kobolds/wolves/Defias. */
  growl(f0: number, dur: number, peak: number, opts: { grit?: number; f1?: number; at?: number; pan?: number; q?: number; kind?: BusName } = {}): void {
    const t = this.now() + (opts.at ?? 0);
    const kind = opts.kind ?? 'sfx';
    const o = this.ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, opts.f1 ?? f0 * 0.72), t + dur);

    const formant = this.ctx.createBiquadFilter();
    formant.type = 'bandpass';
    formant.frequency.value = f0 * 3.1;
    formant.Q.value = opts.q ?? 3.4;

    const g = this.env(this.route(this.out(kind), { pan: opts.pan }), t, dur, peak, 0.012);
    o.connect(formant); formant.connect(g);
    o.start(t); o.stop(t + dur + 0.05);

    // growl amplitude modulation — bounded LFO, self-stopping, counted for telemetry.
    const lfo = this.ctx.createOscillator();
    lfo.type = 'square';
    lfo.frequency.value = 21 + (opts.grit ?? 0.5) * 26;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = peak * (opts.grit ?? 0.5) * 0.55;
    lfo.connect(lfoGain);
    lfoGain.connect(g.gain);
    lfo.start(t); lfo.stop(t + dur + 0.05);
    this.lfos++;
  }

  /** Air sweep — sword/swing whoosh, wind gust, wing flap, page turn. */
  whoosh(dur: number, peak: number, opts: { f0?: number; f1?: number; q?: number; at?: number; pan?: number; kind?: BusName; attack?: number } = {}): void {
    this.noiseBurst({
      dur, peak, filter: 'band',
      f0: opts.f0 ?? 420, f1: opts.f1 ?? 2600, q: opts.q ?? 0.9,
      attack: opts.attack ?? dur * 0.35, at: opts.at, pan: opts.pan,
    }, opts.kind ?? 'sfx');
  }

  /** Rumble — charge footfalls, landslide, distant thunder, earthquake thud. */
  rumble(dur: number, peak: number, opts: { f0?: number; f1?: number; at?: number; rev?: number } = {}): void {
    this.noiseBurst({ dur, peak, filter: 'low', f0: opts.f0 ?? 120, f1: opts.f1 ?? 60, q: 0.7, attack: dur * 0.25, at: opts.at, rev: opts.rev }, 'sfx');
    this.tone({ type: 'sine', f0: opts.f0 ? opts.f0 * 0.35 : 62, f1: 32, dur: dur * 0.9, peak: peak * 0.5, attack: dur * 0.2, at: opts.at });
  }

  /** Convenience: schedule an arbitrary callback-free voice `delay` seconds out. */
  later(delay: number): number { return delay; }

  /** Telemetry: how many LFOs this kit has ever spawned (bounded, one per growl). */
  get lfoCount(): number { return this.lfos; }
}
