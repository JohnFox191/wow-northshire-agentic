import type { Game, System } from '../state/types';
import { ABBEY, LANDMARKS } from '../data/layout';
import { RT, dist2D, isHeadless } from '../ui/Runtime';
import { SfxBank, getNoise, isSfxName, type SfxName } from './Sfx';

/** D-major pastoral loop, 66 bpm (spec anchor 60–70, AUDIT A13): pad + harp arpeggio + answering horn line. */
const BPM = 66;
const BEAT = 60 / BPM;
const BAR = BEAT * 4;
/** LORE §9 mix ladder: ambience sits ~6 dB under the music, sfx on its own bus above both. */
const AMBIENT_LEVEL = 0.45;
const MUSIC_LEVEL = 0.55;
const SFX_LEVEL = 0.9;
const CHORDS: number[][] = [
  [146.83, 185.00, 220.00],   // D  (D3 F#3 A3)
  [123.47, 146.83, 185.00],   // Bm (B2 D3 F#3)
  [196.00, 246.94, 293.66],   // G  (G3 B3 D4)
  [220.00, 277.18, 329.63],   // A  (A3 C#4 E4)
];
/** pentatonic melody notes (D major) used by the answering horn phrase */
const MELODY = [587.33, 659.25, 739.99, 880.0, 987.77, 1174.66];

/**
 * AudioEngine — 100 % procedural WebAudio (plan §9). Master → compressor bus, an
 * Elwynn-style pastoral loop, wind/bird/river/mine ambience beds with distance-driven
 * gain, and the SfxBank ear-cons. Nothing starts before the first user gesture, and
 * `?headless=1` skips the music + beds but keeps the API safe for automated runs.
 */
export class AudioEngine implements System {
  name = 'audio';
  game!: Game;
  constructor(game: Game) { this.game = game; }

  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicBus!: GainNode;
  private ambBus!: GainNode;
  private sfxBus!: GainNode;
  private reverbSend: GainNode | null = null;
  private sfxBank: SfxBank | null = null;
  private enabled = false;
  private muted = false;
  private started = false;

  private nextBar = 0;
  private barIndex = 0;
  private birdTimer = 8;
  private pickTimer = 6;
  private riverGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private choirGain: GainNode | null = null;
  private bellTimer = 45;
  private creakTimer = 9;
  private musicRampEnd = 0;
  /** A3 (AUDIT_AUDIO): cues emitted before the gesture gate (e.g. `boot` from
   *  BootCard, ~60 ms before enableFromGesture) are buffered and flushed once the
   *  context exists — the boot sting is now genuinely audible without touching BootCard. */
  private static readonly MAX_PENDING = 8;
  private pendingCues: Array<{ name: SfxName; when: number }> = [];

  init(game: Game): void {
    this.game = game;
    RT.audio = this;

    game.bus.on('sfx', (p) => this.emitCue(p.name));
    game.bus.on('quest.turnedIn', (p) => { if (p.quest === 'grape_manifest') this.sfx('bell_toll'); });
    // A1/A2 (AUDIT_AUDIO): the old `mob.aggro`→wolf_bark and `death.released`→levelup_soft
    // handlers are DELETED — the data-driven `aggroSfx` path (Enemy/spawns) and Combat's
    // direct `levelup_soft` emit already fire those cues; listening here doubled them.
    // Defense-in-depth: sfx() now collapses same-name re-fires within 80 ms (see dedup).

    // A5 defensive (impact ear-con): player swings must never be silent. `combat.hit`
    // fires for every mob-damage application; `combat.swing{source:'player'}` fires the
    // instant the swing lands, milliseconds apart from the hit in the same frame. The
    // 80 ms dedup collapses the pair into ONE impact, and keeps working if a deferred
    // cross-file fix later emits hit_flesh directly from Combat.ts (dedupe wins).
    game.bus.on('combat.swing', (p) => { if (p.source === 'player' && p.hit) this.sfx('hit_flesh', 0.05); });
    game.bus.on('combat.hit', () => this.sfx('hit_flesh', 0.05));

    // A6 defensive (intimidating_shout): Combat.ts's ability case emits no sfx (AUDIT A6,
    // deferred cross-file ask). Its chat lines are emitted from the exact code path the
    // missing emitSfx('shout') belongs to, so key the cue off them. The 80 ms dedup
    // absorbs the enemy-side fear-alert 'shout' (Enemy.fearNear) and any future direct
    // emit in Combat — one shout per cast, never zero, never twice.
    game.bus.on('chat', (p) => {
      if (p.channel === 'combat' && /^(You frighten \d+ enemies?\.|You shout, but no enemy cowers\.)$/.test(p.text)) this.sfx('shout');
    });
  }

  /** BootCard calls this on the first click — the autoplay-policy gate. */
  enableFromGesture(): void {
    if (this.enabled) return;
    this.enabled = true;
    try {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.9;
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.knee.value = 22;
      comp.ratio.value = 3.4;
      comp.attack.value = 0.006;
      comp.release.value = 0.22;
      this.master.connect(comp);
      comp.connect(this.ctx.destination);

      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = 0.0;
      this.musicBus.connect(this.master);
      this.ambBus = this.ctx.createGain();
      this.ambBus.gain.value = AMBIENT_LEVEL;
      this.ambBus.connect(this.master);
      // A10: dedicated sfx bus (was hard-wired to master) — one knob for all earcons.
      this.sfxBus = this.ctx.createGain();
      this.sfxBus.gain.value = SFX_LEVEL;
      this.sfxBus.connect(this.master);
      // A12 (spec row 3): stone-vault reverb — procedural noise-decay IR, RT60 ≈ 2.5 s.
      // SfxBank gets a send tap so the abbey bell and turn-in bells ring in the nave.
      this.reverbSend = isHeadless() ? null : this.makeReverb(this.ctx);

      this.sfxBank = new SfxBank({ ctx: this.ctx, out: this.sfxBus, reverb: this.reverbSend ?? undefined });
      this.ctx.resume().catch(() => { /* autoplay policy edge: stay silent, stay alive */ });
      if (!isHeadless()) this.startBeds();
      if (!isHeadless()) {
        this.musicBus.gain.linearRampToValueAtTime(MUSIC_LEVEL, this.ctx.currentTime + 3);
        this.musicRampEnd = this.ctx.currentTime + 3.1;
        this.started = true;
      }
      // A3: flush cues buffered before the gate — the `boot` sting finally gets heard.
      const pending = this.pendingCues.splice(0, this.pendingCues.length);
      for (const c of pending) this.sfx(c.name, Math.max(c.when, 0.08));
    } catch {
      this.ctx = null;   // headless/no-audio environments: stay silent, stay alive
    }
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.ctx && this.master) {
      this.master.gain.cancelScheduledValues(this.ctx.currentTime);
      this.master.gain.linearRampToValueAtTime(this.muted ? 0 : 0.9, this.ctx.currentTime + 0.15);
    }
    return this.muted;
  }

  get isMuted(): boolean { return this.muted; }

  /** honest inspection for the playtest harness: is the graph actually alive? */
  debugState(): { enabled: boolean; muted: boolean; ctx: string; bars: number; music: number; beds: boolean } {
    return {
      enabled: this.enabled,
      muted: this.muted,
      ctx: this.ctx ? this.ctx.state : 'none',
      bars: this.barIndex,
      music: this.musicBus ? +this.musicBus.gain.value.toFixed(3) : -1,
      beds: !!this.windGain && !!this.riverGain,
    };
  }

  update(dt: number, _now: number): void {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    void _now;

    if (this.started) {
      if (this.nextBar < ctx.currentTime + 0.6) {
        if (this.nextBar === 0) this.nextBar = ctx.currentTime + 0.2;
        // A7 (AUDIT_AUDIO): a backgrounded tab throttles rAF and nextBar falls behind
        // currentTime. Clamp forward before scheduling — on tab-restore the loop skips
        // the backlog instead of stacking every missed bar back-to-back.
        if (this.nextBar < ctx.currentTime) this.nextBar = ctx.currentTime + 0.2;
        this.scheduleBar(this.nextBar, this.barIndex++);
        this.nextBar += BAR;
      }
    }

    // ---- ambience gains driven by where the player stands (A18: writes throttled) ----
    const p = this.game.player;
    if (p) {
      if (this.riverGain && this.game.world && typeof this.game.world.distToRiver === 'function') {
        const d = this.game.world.distToRiver(p.position.x, p.position.z);
        this.setSmooth(this.riverGain.gain, Math.max(0, 1 - d / 34) * 0.5, ctx.currentTime, 0.6);
      }
      if (this.windGain) {
        // gentle living breeze drift instead of the old per-frame constant re-write
        this.setSmooth(this.windGain.gain, 0.10 + 0.025 * Math.sin(ctx.currentTime * 0.055), ctx.currentTime, 1.5);
      }
      // A11: valley ↔ abbey crossfade from the existing proximity data — inside the
      // 24→10 m band the pastoral loop duckes as the choir + vault take over.
      const abbeyD = dist2D(p.position.x, p.position.z, ABBEY.northDoor.x, ABBEY.northDoor.z);
      const near = Math.max(0, Math.min(1, (24 - abbeyD) / 14));
      if (this.choirGain) this.setSmooth(this.choirGain.gain, 0.18 * near, ctx.currentTime, 1.4);
      if (this.started && this.musicRampEnd > 0 && ctx.currentTime > this.musicRampEnd) {
        this.setSmooth(this.musicBus.gain, MUSIC_LEVEL * (1 - 0.5 * near), ctx.currentTime, 1.8);
      }
      // A12: the abbey bell now tolls on its own (~every 4 min while within earshot)
      this.bellTimer -= dt;
      if (this.bellTimer <= 0) {
        this.bellTimer = 210 + Math.random() * 60;
        if (abbeyD < 45) this.sfx('bell_toll');
      }
      // LORE §9: vineyard trellis creaks, event-driven (no persistent node)
      this.creakTimer -= dt;
      if (this.creakTimer <= 0) {
        this.creakTimer = 7 + Math.random() * 7;
        const vd = dist2D(p.position.x, p.position.z, LANDMARKS.vineyard.x, LANDMARKS.vineyard.z);
        if (vd < 40) this.creak(vd);
      }
      // distant mine pick-strikes (audio foreshadowing of Echo Ridge)
      this.pickTimer -= dt;
      if (this.pickTimer <= 0) {
        this.pickTimer = 4 + Math.random() * 5;
        const d = dist2D(p.position.x, p.position.z, LANDMARKS.mineEntrance.x, LANDMARKS.mineEntrance.z);
        if (d < 90) this.pick(d);
      }
    }

    // ---- randomised birdsong (6-14 s, plan §9) ----
    this.birdTimer -= dt;
    if (this.birdTimer <= 0) {
      this.birdTimer = 6 + Math.random() * 8;
      this.bird();
    }
  }

  // ---------------------------------------------------------------- beds

  /** A18 (AUDIT_AUDIO): write a gain target only when it actually moved (Δ>0.01) or
   *  after a 0.5 s refresh — replaces the old 180-events/second setTargetAtTime spam. */
  private autoCache = new Map<AudioParam, { t: number; v: number }>();

  private setSmooth(param: AudioParam, target: number, ctxTime: number, tc: number): void {
    const rec = this.autoCache.get(param);
    if (rec && Math.abs(rec.v - target) < 0.01 && ctxTime - rec.t < 0.5) return;
    this.autoCache.set(param, { t: ctxTime, v: target });
    param.setTargetAtTime(target, ctxTime, tc);
  }

  /** Procedural stone-vault impulse response (spec row 3): stereo noise with a 2.4-power
   *  exponential decay, ~12 ms pre-delay fade-in to keep the bell strike legible. */
  private makeReverb(ctx: AudioContext): GainNode | null {
    try {
      const n = Math.floor(ctx.sampleRate * 2.5);
      const ir = ctx.createBuffer(2, n, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = ir.getChannelData(ch);
        const atk = ctx.sampleRate * 0.012;
        for (let i = 0; i < n; i++) {
          d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.4) * Math.min(1, i / atk);
        }
      }
      const conv = ctx.createConvolver();
      conv.buffer = ir;
      const send = ctx.createGain();
      send.gain.value = 0.42;
      send.connect(conv);
      const wet = ctx.createGain();
      wet.gain.value = 0.5;
      conv.connect(wet);
      wet.connect(this.master);
      return send;
    } catch { return null; }
  }

  private noiseSource(): AudioBufferSourceNode {
    const src = this.ctx!.createBufferSource();
    src.buffer = getNoise(this.ctx!);
    src.loop = true;
    return src;
  }

  private startBeds(): void {
    const ctx = this.ctx;
    if (!ctx) return;

    // wind through the oaks
    const wind = this.noiseSource();
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'lowpass';
    windFilter.frequency.value = 430;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0.1;
    wind.connect(windFilter); windFilter.connect(this.windGain); this.windGain.connect(this.ambBus);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 140;
    lfo.connect(lfoGain); lfoGain.connect(windFilter.frequency);
    wind.start(); lfo.start();

    // the Northshire River
    const river = this.noiseSource();
    const rf = ctx.createBiquadFilter();
    rf.type = 'bandpass';
    rf.frequency.value = 760;
    rf.Q.value = 0.7;
    this.riverGain = ctx.createGain();
    this.riverGain.gain.value = 0;
    river.connect(rf); rf.connect(this.riverGain); this.riverGain.connect(this.ambBus);
    river.start();

    // abbey interior choir (spec row 3 v2): 4 vibrato sine voices + breath/air layer,
    // feeding the stone-vault convolver; fades in as the player nears the north door
    this.choirGain = ctx.createGain();
    this.choirGain.gain.value = 0;
    this.choirGain.connect(this.ambBus);
    if (this.reverbSend) this.choirGain.connect(this.reverbSend);
    let vi = 0;
    for (const f of [196, 246.94, 293.66, 392]) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      o.detune.value = (vi - 1.5) * 3;               // chord spread, like real voices
      const vib = ctx.createOscillator();            // ±4 ¢ vibrato per voice
      vib.frequency.value = 4.6 + vi * 0.35;
      const vibDepth = ctx.createGain();
      vibDepth.gain.value = 4;
      vib.connect(vibDepth); vibDepth.connect(o.detune);
      const g = ctx.createGain();
      g.gain.value = vi === 3 ? 0.16 : 0.22;
      o.connect(g); g.connect(this.choirGain);
      o.start(); vib.start();
      vi++;
    }
    const air = this.noiseSource();                  // air/breath layer
    const af = ctx.createBiquadFilter();
    af.type = 'highpass';
    af.frequency.value = 1600;
    const ag = ctx.createGain();
    ag.gain.value = 0.04;
    air.connect(af); af.connect(ag); ag.connect(this.choirGain);
    air.start();
  }

  private bird(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + 0.05;
    const base = 2800 + Math.random() * 1400;   // spec row 4: 2.8–4.2 kHz songbird band
    const notes = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < notes; i++) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      const tt = t + i * (0.09 + Math.random() * 0.06);
      o.frequency.setValueAtTime(base * (0.9 + Math.random() * 0.35), tt);
      o.frequency.exponentialRampToValueAtTime(base * 1.5, tt + 0.06);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, tt);
      g.gain.linearRampToValueAtTime(0.05, tt + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, tt + 0.12);
      o.connect(g); g.connect(this.ambBus);
      o.start(tt); o.stop(tt + 0.16);
    }
  }

  /** Distant Echo Ridge pick-strikes (spec row 4): metallic 3-sine clink, 60 ms decay. */
  private pick(dist: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + 0.02;
    const gain = Math.max(0.02, 0.16 - dist / 620);
    for (const [f, a] of [[2100, 1], [3170, 0.6], [4460, 0.35]] as const) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f * (0.97 + Math.random() * 0.06);   // strike-ring wobble
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(gain * a, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06 + a * 0.05);
      o.connect(g); g.connect(this.ambBus);
      o.start(t); o.stop(t + 0.16);
    }
    const src = ctx.createBufferSource();
    src.buffer = getNoise(ctx);
    src.loop = true;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 3000;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.0001, t);
    ng.gain.linearRampToValueAtTime(gain * 0.4, t + 0.003);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    src.connect(hp); hp.connect(ng); ng.connect(this.ambBus);
    src.start(t); src.stop(t + 0.08);
  }

  /** LORE §9 vineyard trellis creak: slow-rising bandpassed wood-groan, 300→600 Hz. */
  private creak(dist: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + 0.02;
    const g0 = Math.max(0.015, 0.09 - dist / 600);
    const src = ctx.createBufferSource();
    src.buffer = getNoise(ctx);
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 7;
    bp.frequency.setValueAtTime(320, t);
    bp.frequency.linearRampToValueAtTime(560, t + 0.35);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(g0, t + 0.12);
    g.gain.linearRampToValueAtTime(g0 * 0.5, t + 0.3);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
    src.connect(bp); bp.connect(g); g.connect(this.ambBus);
    src.start(t); src.stop(t + 0.5);
  }

  // ---------------------------------------------------------------- music

  private scheduleBar(t: number, bar: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.musicBus) return;
    const chord = CHORDS[bar % CHORDS.length];
    const next = CHORDS[(bar + 1) % CHORDS.length];

    // --- string pad: detuned saws through a lowpass, one bar long ---
    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.setValueAtTime(760, t);
    padFilter.frequency.linearRampToValueAtTime(980, t + BAR * 0.6);
    const padGain = ctx.createGain();
    padGain.gain.setValueAtTime(0.0001, t);
    padGain.gain.linearRampToValueAtTime(0.12, t + BAR * 0.28);
    padGain.gain.setValueAtTime(0.12, t + BAR * 0.7);
    padGain.gain.linearRampToValueAtTime(0.0001, t + BAR * 1.02);
    padFilter.connect(padGain); padGain.connect(this.musicBus);
    for (let i = 0; i < chord.length; i++) {
      for (const det of [-7, 6]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = chord[i] * 2;
        o.detune.value = det;
        o.connect(padFilter);
        o.start(t); o.stop(t + BAR * 1.05);
      }
    }
    // a whisper of resolution into the next chord
    const tail = ctx.createOscillator();
    tail.type = 'triangle';
    tail.frequency.value = next[0] * 2;
    const tailGain = ctx.createGain();
    tailGain.gain.setValueAtTime(0.0001, t + BAR * 0.8);
    tailGain.gain.linearRampToValueAtTime(0.05, t + BAR);
    tailGain.gain.linearRampToValueAtTime(0.0001, t + BAR * 1.1);
    tail.connect(tailGain); tailGain.connect(this.musicBus);
    tail.start(t + BAR * 0.8); tail.stop(t + BAR * 1.12);

    // --- harp arpeggio: 8th-note plucks walking the chord ---
    const arp = [chord[0] * 2, chord[1] * 2, chord[2] * 2, chord[0] * 4, chord[2] * 2, chord[1] * 2];
    for (let i = 0; i < 6; i++) {
      const tt = t + i * (BEAT * 0.66);
      this.pluck(tt, arp[i % arp.length], 0.7, 0.085);
    }

    // --- answering horn every other bar ---
    if (bar % 2 === 1) {
      const seq = [0, 2, 3, 1];
      for (let i = 0; i < 4; i++) {
        const n = MELODY[(seq[i] + Math.floor(bar / 2)) % MELODY.length];
        const tt = t + i * BEAT * 0.9;
        const o = ctx.createOscillator();
        o.type = 'triangle';
        o.frequency.setValueAtTime(n, tt);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, tt);
        g.gain.linearRampToValueAtTime(0.075, tt + 0.09);
        g.gain.setValueAtTime(0.075, tt + BEAT * 0.55);
        g.gain.exponentialRampToValueAtTime(0.0001, tt + BEAT * 0.95);
        o.connect(g); g.connect(this.musicBus);
        o.start(tt); o.stop(tt + BEAT);
      }
    }
  }

  private pluck(t: number, freq: number, dur: number, peak: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.musicBus) return;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(freq, t);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.014);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.musicBus);
    o.start(t); o.stop(t + dur + 0.02);
  }

  // ---------------------------------------------------------------- sfx

  /** A4 (AUDIT_AUDIO): bus-name resolution — the `sfx` wire carries an untyped string.
   *  Known names play; unknown names alias by generic UI heuristics (never silence)
   *  and console.warn exactly once so integration gaps surface in playtests. */
  private warnedCues = new Set<string>();

  private emitCue(raw: string, when = 0): void {
    if (isSfxName(raw)) { this.sfx(raw, when); return; }
    const alias: SfxName | undefined =
      /close/.test(raw) ? 'window_close'
        : /open|unlock/.test(raw) ? 'window_open'
          : /error|fail|deny/.test(raw) ? 'error'
            : /click|lock/.test(raw) ? 'target_lock'
              : undefined;
    if (!this.warnedCues.has(raw)) {
      this.warnedCues.add(raw);
      console.warn(`[audio] unknown sfx cue "${raw}"${alias ? ` aliased to "${alias}"` : ' ignored'}`);
    }
    if (alias) this.sfx(alias, when);
  }

  /** A1/A2 defense-in-depth: same cue name re-fired within this window = one fire.
   *  Protects the signature ear-cons from double-emission (wolf bark, levelup_soft,
   *  shout, and the A5 swing/impact pair) regardless of which emitter fires twice. */
  private static readonly DEDUP_MS = 80;
  private lastFired = new Map<string, number>();

  private deduped(name: string, nowMs: number): boolean {
    const last = this.lastFired.get(name);
    if (last !== undefined && nowMs - last < AudioEngine.DEDUP_MS) return true;
    this.lastFired.set(name, nowMs);
    return false;
  }

  sfx(name: SfxName, when = 0): void {
    if (!this.ctx || !this.sfxBank) {
      // Pre-gesture (or after an enable failure). Before the gate we buffer a small
      // FIFO so the first sounds of the session (the `boot` sting above all) survive
      // the emit-ordering race; after a failed enable we stay silent like before.
      if (!this.enabled && this.pendingCues.length < AudioEngine.MAX_PENDING) {
        this.pendingCues.push({ name, when });
      }
      return;
    }
    if (this.deduped(name, performance.now())) return;
    try {
      this.sfxBank.play(name, when);
    } catch {
      /* never let a sound break the game */
    }
  }
}
