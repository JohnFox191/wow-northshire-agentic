/**
 * Procedural SFX bank (plan §9): every ear-cons of Classic Northshire synthesised from
 * oscillators and noise — sword whoosh, flesh thud, wolf bark-yip, kobold squeal, Defias
 * grunt, harp gliss (accept), double chime + coin cascade (turn-in), objective ting,
 * 3-note brass level-up fanfare, bell toll, bag rustle, error thud. No audio assets.
 */

export type SfxName =
  | 'swing' | 'swing_crit' | 'hit_flesh' | 'hit_taken' | 'clang' | 'wolf_bark' | 'wolf_bite'
  | 'wolf_yelp' | 'kobold_squeak' | 'defias_grunt' | 'mob_death' | 'shout' | 'charge' | 'rend'
  | 'heal' | 'levelup' | 'levelup_soft' | 'quest_accept' | 'quest_turnin' | 'coins'
  | 'objective_ting' | 'error' | 'window_open' | 'window_close' | 'bag_rustle' | 'bag_open'
  | 'map_open' | 'page_turn' | 'loot_pickup' | 'boot' | 'death' | 'target_lock' | 'bell_toll'
  | 'quest_fanfare' | 'quest_log_open';

/** A4 (AUDIT_AUDIO): runtime truth-check for the bus `sfx` name (it is an untyped
 *  string at the wire). Replaces the silent `as SfxName` swallow — unknown names are
 *  now aliased or warned-once instead of vanishing into `default: break`. */
const SFX_NAMES: ReadonlySet<string> = new Set<SfxName>([
  'swing', 'swing_crit', 'hit_flesh', 'hit_taken', 'clang', 'wolf_bark', 'wolf_bite',
  'wolf_yelp', 'kobold_squeak', 'defias_grunt', 'mob_death', 'shout', 'charge', 'rend',
  'heal', 'levelup', 'levelup_soft', 'quest_accept', 'quest_turnin', 'coins',
  'objective_ting', 'error', 'window_open', 'window_close', 'bag_rustle', 'bag_open',
  'map_open', 'page_turn', 'loot_pickup', 'boot', 'death', 'target_lock', 'bell_toll',
  'quest_fanfare', 'quest_log_open',
]);
export function isSfxName(name: string): name is SfxName { return SFX_NAMES.has(name); }

let noiseBuffer: AudioBuffer | null = null;

export function getNoise(ctx: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) return noiseBuffer;
  const len = Math.floor(ctx.sampleRate * 2);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0;   // cheap pink-ish noise
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    b0 = 0.99765 * b0 + w * 0.099;
    b1 = 0.963 * b1 + w * 0.2965;
    b2 = 0.57 * b2 + w * 1.0526;
    d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.22;
  }
  noiseBuffer = buf;
  return buf;
}

interface VoiceBus {
  ctx: AudioContext;
  out: GainNode;
  reverb?: GainNode;
  /** P2-D (AUDIT A16): the ONE shared comb-resonance tap, created at gesture time by
   *  AudioEngine.enableFromGesture(). Optional: absent = no ring, never a new node here. */
  ring?: AudioNode | null;
}

/** One-shot helpers. `t` is the ctx time to start at. */
export class SfxBank {
  constructor(private bus: VoiceBus) {}

  private get ctx(): AudioContext { return this.bus.ctx; }

  /** Route a voice into the stone-vault send (abbey bell / turn-in bells). */
  private send(node: AudioNode, level = 0.5): void {
    if (!this.bus.reverb) return;
    const s = this.ctx.createGain();
    s.gain.value = level;
    node.connect(s);
    s.connect(this.bus.reverb);
  }

  /** Additive inharmonic bell (partials 1 / 2.76 / 5.4) — real cast-bell character. */
  private bell(t: number, f0: number, dur: number, peak: number): void {
    [[1, 1], [2.76, 0.45], [5.4, 0.18]].forEach(([m, a]) => {
      const o = this.ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f0 * m;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak * a, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur * (1 - 0.25 * m / 5.4));
      o.connect(g);
      g.connect(this.bus.out);
      this.send(g, 0.45);
      o.start(t); o.stop(t + dur + 0.05);
    });
  }

  private gainEnv(t: number, dur: number, peak: number, attack = 0.005, dest: AudioNode | null = null): GainNode {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.connect(dest ?? this.bus.out);
    return g;
  }

  private tone(t: number, type: OscillatorType, f0: number, f1: number, dur: number, peak: number, attack = 0.006): OscillatorNode {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    o.connect(this.gainEnv(t, dur, peak, attack));
    o.start(t);
    o.stop(t + dur + 0.02);
    return o;
  }

  /**
   * P2-D (AUDIT A16): hand a voice's *enveloped* output into the one shared comb tap.
   * Deliberately fed post-envelope rather than raw off the filter as the audit sketch
   * showed: an unenveloped 0.22 whoosh into a 0.25-feedback loop pushes the ring tail back
   * up to the swing's own level and undoes the P2-C2 swing/impact ladder. One tap node, no
   * new nodes when `bus.ring` is absent.
   */
  private ring(g: GainNode): void {
    if (this.bus.ring) g.connect(this.bus.ring);
  }

  /**
   * P2-B (AUDIT A10b/A14): optional per-voice stereo placement. Returns a one-shot pan node
   * (self-releasing with its voice, like every other node here) or `null` to fall back to
   * the mono bus — so `createStereoPanner` being absent on old WebKit changes nothing.
   */
  private pan(amt: number): AudioNode | null {
    if (typeof this.ctx.createStereoPanner !== 'function') return null;
    const sp = this.ctx.createStereoPanner();
    sp.pan.value = Math.max(-1, Math.min(1, amt));
    sp.connect(this.bus.out);
    return sp;
  }

  private noise(t: number, dur: number, peak: number, filter: 'low' | 'high' | 'band', f0: number, f1: number, q = 1, opts?: { dest?: AudioNode | null; ring?: boolean }): void {
    const src = this.ctx.createBufferSource();
    src.buffer = getNoise(this.ctx);
    src.loop = true;
    const bq = this.ctx.createBiquadFilter();
    bq.type = filter === 'low' ? 'lowpass' : filter === 'high' ? 'highpass' : 'bandpass';
    bq.frequency.setValueAtTime(f0, t);
    bq.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
    bq.Q.value = q;
    src.connect(bq);
    const env = this.gainEnv(t, dur, peak, 0.005, opts?.dest ?? null);
    bq.connect(env);
    if (opts?.ring) this.ring(env);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  private pluck(t: number, freq: number, dur = 0.5, peak = 0.16, type: OscillatorType = 'triangle', dest: AudioNode | null = null): void {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest ?? this.bus.out);
    o.start(t); o.stop(t + dur + 0.02);
  }

  play(name: SfxName, when = 0): void {
    const t = this.ctx.currentTime + when;
    switch (name) {
      case 'swing': {
        // A16: ±8 % pitch roll per swing — the identical whoosh was fatiguing fast.
        // P2-D: + the shared comb tap's metallic ring tail (spec row 5 "whoosh + ring").
        const v = 0.92 + Math.random() * 0.16;
        this.noise(t, 0.16, 0.22, 'band', 2400 * v, 800 * v, 1.3, { ring: true });
        break;
      }
      case 'swing_crit': {
        const v = 0.92 + Math.random() * 0.16;
        this.noise(t, 0.2, 0.3, 'band', 2400 * v, 500 * v, 1.6, { ring: true });
        this.tone(t + 0.02, 'square', 980 * v, 720 * v, 0.35, 0.06);
        break;
      }
      case 'hit_flesh':
        // spec row 6: the impact must sit ~-6 dB UNDER the swing whoosh (0.22).
        // P2-C2 (AUDIT A15-adjacent): the two layers start on the same sample, so their
        // linear sum is what the player hears — 0.12 + 0.13 peaked ≈0.25, i.e. +1.1 dB
        // OVER its own swing. 0.07 + 0.08 = 0.15 single-layer / ≈0.17 summed = −3.2 dB
        // worst case and −4.7 dB per layer: the inversion is gone, not just smaller.
        this.noise(t, 0.09, 0.07, 'low', 700, 180);
        this.tone(t, 'sine', 130, 62, 0.16, 0.08);
        break;
      case 'hit_taken':
        this.noise(t, 0.13, 0.34, 'low', 520, 120);
        this.tone(t, 'sine', 96, 48, 0.22, 0.34);
        break;
      case 'clang':
        this.tone(t, 'square', 1420, 900, 0.4, 0.1);
        this.tone(t, 'square', 2110, 1500, 0.3, 0.05);
        this.noise(t, 0.2, 0.16, 'high', 2600, 1800);
        break;
      case 'wolf_bark':
        for (let i = 0; i < 2; i++) {
          const tt = t + i * 0.19;
          this.tone(tt, 'sawtooth', 470, 210, 0.13, 0.2);
          this.tone(tt, 'square', 240, 130, 0.11, 0.09);
          this.noise(tt, 0.1, 0.1, 'band', 1300, 700, 2);
        }
        break;
      case 'wolf_bite':
        this.noise(t, 0.1, 0.24, 'low', 900, 250);
        this.tone(t, 'triangle', 210, 90, 0.12, 0.2);
        break;
      case 'wolf_yelp':
        this.tone(t, 'sawtooth', 380, 900, 0.16, 0.16);
        this.tone(t + 0.14, 'sawtooth', 820, 240, 0.3, 0.13);
        break;
      case 'kobold_squeak':
        this.tone(t, 'sine', 900, 2100, 0.18, 0.16);
        this.tone(t + 0.02, 'sine', 1500, 2600, 0.16, 0.08);
        this.noise(t, 0.2, 0.07, 'band', 3200, 1800, 6);
        break;
      case 'defias_grunt':
        this.tone(t, 'sawtooth', 150, 82, 0.3, 0.2);
        this.noise(t, 0.22, 0.12, 'low', 620, 220);
        break;
      case 'mob_death':
        this.tone(t, 'sawtooth', 220, 60, 0.55, 0.2);
        this.noise(t, 0.4, 0.14, 'low', 900, 160);
        break;
      case 'shout':
        // intimidating_shout earcon: brassy roar + expanding sonar-cone whoosh sweep
        this.tone(t, 'sawtooth', 84, 140, 0.5, 0.34);
        this.noise(t, 0.5, 0.2, 'band', 700, 240, 0.9);
        this.noise(t, 0.42, 0.14, 'band', 1900, 240, 2.4);
        break;
      case 'charge':
        this.noise(t, 0.3, 0.24, 'band', 400, 2200, 0.8);
        this.tone(t + 0.24, 'sine', 120, 50, 0.24, 0.3);
        break;
      case 'rend':
        for (let i = 0; i < 3; i++) this.noise(t + i * 0.11, 0.1, 0.2, 'band', 1500, 520, 3);
        break;
      case 'heal':
        this.pluck(t, 660, 0.5, 0.14);
        this.pluck(t + 0.09, 990, 0.6, 0.11);
        break;
      case 'levelup':
      case 'quest_fanfare': {
        // Classic's ascending brass: D5 F#5 A5 -> D6 with a shimmer tail
        const notes = [587.33, 739.99, 880, 1174.66];
        notes.forEach((f, i) => {
          const tt = t + i * 0.16;
          this.tone(tt, 'sawtooth', f, f * 1.005, 0.5, 0.11, 0.02);
          this.tone(tt, 'triangle', f / 2, f / 2, 0.55, 0.09, 0.02);
          this.pluck(tt, f * 2, 0.45, 0.05);
        });
        this.noise(t + 0.5, 1.5, 0.05, 'high', 5200, 3400);
        break;
      }
      case 'levelup_soft':
        this.pluck(t, 880, 0.7, 0.12);
        break;
      case 'quest_accept': {
        // Harp gliss upward, modelled on the analysed PD reference clip (clips/NOTES_CLIPS_C §4):
        // a real gliss is a slow shimmer whose "catch" is the dense final third — 16 plucks
        // 17 ms apart walking a D-major scale, envelope swelling toward the tail, and the
        // last note carrying a +30 % brighter octave partial. Time-compressed to ~0.28 s.
        const scale = [293.66, 329.63, 369.99, 392.00, 440.00, 493.88, 554.37, 587.33,
          659.25, 739.99, 783.99, 880.00, 987.77, 1109.23, 1174.66, 1318.51];
        scale.forEach((f, i) => {
          const catchUp = i / (scale.length - 1);                     // shimmer → catch
          this.pluck(t + i * 0.017, f, catchUp > 0.75 ? 0.62 : 0.42, 0.05 + 0.075 * catchUp);
        });
        this.pluck(t + 15 * 0.017 + 0.01, scale[15] * 2, 0.5, 0.05);  // bright tail partial
        break;
      }
      case 'quest_turnin':
        // A14 (spec row 11): two cast bells (880 / 1108 Hz, inharmonic partials) 150 ms
        // apart + the coin cascade — plain plucks had no bronze character.
        this.bell(t, 880, 1.1, 0.12);
        this.bell(t + 0.15, 1108.7, 1.3, 0.11);
        this.coins(t + 0.2, 9);
        break;
      case 'coins':
        this.coins(t, 7);
        break;
      case 'loot_pickup':
        this.coins(t, 3);
        break;
      case 'objective_ting':
        // P2-C (AUDIT A15, spec row 12): true ~-12 dB under the turn-in bell (peak 0.12).
        // 20·log10(0.03/0.12) = −12.0 dB; the old 0.06 was only −6 dB.
        this.pluck(t, 1568, 0.5, 0.03);
        this.pluck(t + 0.05, 2093, 0.45, 0.025);
        break;
      case 'error':
        this.tone(t, 'sine', 170, 120, 0.22, 0.26);
        this.noise(t, 0.12, 0.1, 'low', 420, 160);
        break;
      case 'window_open':
        this.noise(t, 0.09, 0.12, 'band', 1500, 700, 1.4);
        this.tone(t, 'triangle', 620, 520, 0.09, 0.07);
        break;
      case 'window_close':
        this.noise(t, 0.1, 0.12, 'band', 900, 420, 1.4);
        this.tone(t, 'triangle', 420, 300, 0.11, 0.07);
        break;
      case 'bag_open': {
        // spec row 15: six 30 ms high-passed crinkle bursts, not one long sweep
        for (let i = 0; i < 6; i++) {
          this.noise(t + i * 0.055 + Math.random() * 0.012, 0.03, 0.14 - i * 0.012, 'high', 1200 + Math.random() * 600, 900);
        }
        break;
      }
      case 'bag_rustle':
      case 'map_open':
        this.noise(t, 0.34, 0.16, 'band', 1700, 900, 0.8);
        if (name === 'map_open') this.pluck(t + 0.1, 880, 0.4, 0.07);
        break;
      case 'page_turn':
        this.noise(t, 0.08, 0.1, 'band', 2200, 1100, 1.2);
        break;
      case 'quest_log_open': {
        // A4: opening the quest log = parchment journal unfolding. Paper-shuffle synth:
        // 4 crisp high-passed flip bursts (staggered, decaying) + a soft leather-cover
        // thunk + one settling rustle — the Classic journal "whump-fffft".
        const flips = [0, 0.055, 0.115, 0.16];
        flips.forEach((d, i) => {
          this.noise(t + d, 0.045, 0.13 - i * 0.022, 'high', 2600 - i * 250, 1500, 0.8);
        });
        this.tone(t + 0.02, 'sine', 180, 90, 0.14, 0.1, 0.012);
        this.noise(t + 0.19, 0.12, 0.06, 'band', 1900, 2600, 1.1);
        break;
      }
      case 'boot':
        this.tone(t, 'sawtooth', 146.83, 146.83, 1.6, 0.14, 0.3);
        this.tone(t + 0.05, 'triangle', 220, 220, 1.5, 0.1, 0.35);
        this.noise(t, 1.8, 0.05, 'high', 3200, 1400);
        break;
      case 'death':
        this.tone(t, 'sine', 220, 55, 1.6, 0.24, 0.05);
        this.noise(t, 1.4, 0.08, 'low', 500, 90);
        break;
      case 'target_lock':
        this.tone(t, 'square', 760, 640, 0.07, 0.05);
        break;
      case 'bell_toll': {
        // FM bell with a long tail (abbey bell: grape_manifest turn-in / hour toll).
        // A12: layered inharmonic partial stack underneath the FM strike, and the whole
        // toll now sends into the abbey convolver — it rings across the valley.
        const car = this.ctx.createOscillator();
        const mod = this.ctx.createOscillator();
        const modGain = this.ctx.createGain();
        const env = this.ctx.createGain();
        car.type = 'sine'; car.frequency.value = 262;
        mod.type = 'sine'; mod.frequency.value = 262 * 3.46;
        modGain.gain.value = 320;
        mod.connect(modGain); modGain.connect(car.frequency);
        env.gain.setValueAtTime(0.0001, t);
        env.gain.linearRampToValueAtTime(0.3, t + 0.02);
        env.gain.exponentialRampToValueAtTime(0.0001, t + 4.2);
        car.connect(env); env.connect(this.bus.out);
        this.send(env, 0.6);
        this.bell(t, 262, 4.2, 0.09);          // bronze partials + hum
        car.start(t); mod.start(t);
        car.stop(t + 4.3); mod.stop(t + 4.3);
        break;
      }
      default:
        break;
    }
  }

  /**
   * P2-B (AUDIT A10b/A14, spec row 11): the cascade now fans across the stereo field with
   * one one-shot `StereoPannerNode` per coin (±0.6). `pan()` returns null when the node type
   * is unavailable, which restores the previous mono wiring exactly — the headless/no-audio
   * shield is untouched either way.
   */
  private coins(t: number, n: number): void {
    for (let i = 0; i < n; i++) {
      const tt = t + i * 0.045 + Math.random() * 0.03;
      const p = this.pan(Math.random() * 1.2 - 0.6);
      this.pluck(tt, 1600 + Math.random() * 1400, 0.18, 0.075, 'square', p);
      this.noise(tt, 0.05, 0.03, 'high', 4200, 2600, 1, { dest: p });
    }
  }
}
