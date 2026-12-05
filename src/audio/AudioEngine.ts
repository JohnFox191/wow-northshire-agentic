import type { Game, System } from '../state/types';
import { ABBEY, LANDMARKS } from '../data/layout';
import { RT, dist2D, isHeadless } from '../ui/Runtime';
import { SfxBank, getNoise, isSfxName, type SfxName } from './Sfx';
import { DEFAULT_LEVELS, LEVELS_KEY, type AudioLevels, type LevelKind } from './AudioContract';

/** audio-soundscape lane: the player's four mix sliders scale this ladder, they do not
 *  replace it (a slider at 1.0 must land on exactly the pre-lane mix). */
const MASTER_BASE = 0.9;

/** Player mix persisted by the audio lane's options panel; unreadable storage = defaults. */
function readStoredLevels(): AudioLevels {
  try {
    const raw = localStorage.getItem(LEVELS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AudioLevels>;
      const out: AudioLevels = { ...DEFAULT_LEVELS };
      for (const k of ['master', 'music', 'ambient', 'sfx'] as LevelKind[]) {
        const v = parsed[k];
        if (typeof v === 'number' && Number.isFinite(v)) out[k] = Math.max(0, Math.min(1, v));
      }
      return out;
    }
  } catch { /* storage disabled or corrupt json: defaults */ }
  return { ...DEFAULT_LEVELS };
}

/** D-major pastoral loop, 66 bpm (spec anchor 60–70, AUDIT A13): pad + harp arpeggio + answering horn line. */
const BPM = 66;
const BEAT = 60 / BPM;
const BAR = BEAT * 4;
/** P2-A (AUDIT A10 honesty): the ladder comment claimed ~6 dB and delivered 1.7 dB.
 *  0.30 vs MUSIC_LEVEL 0.55 = 20·log10(.30/.55) = −5.3 dB — now the code implements
 *  its own comment. sfx stays on its own bus above both. */
const AMBIENT_LEVEL = 0.30;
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
  /** P2-H(1): Echo Ridge mine — stone drips are event-driven; `inMine` also hushes the wind. */
  private dripTimer = 5;
  /** P2-H(2): vendor-row forge hammer (Dermot/Janos/Godric/Danil wagon row). */
  private forgeTimer = 3;
  /** P2-D (AUDIT A16): ONE shared comb-resonance tap for the swing ring tail, created at
   *  gesture time inside enableFromGesture() — never per call (that would be a leak). */
  private ring: DelayNode | null = null;
  private musicRampEnd = 0;
  /** A3 (AUDIT_AUDIO): cues emitted before the gesture gate (e.g. `boot` from
   *  BootCard, ~60 ms before enableFromGesture) are buffered and flushed once the
   *  context exists — the boot sting is now genuinely audible without touching BootCard. */
  private static readonly MAX_PENDING = 8;
  private pendingCues: Array<{ name: SfxName; when: number }> = [];

  // ── audio-soundscape lane: player mix levels + module-rig accessors ──────────────────
  /** Persisted player settings. `1` means "the shipped ladder", so defaults are a no-op. */
  private lv: AudioLevels = readStoredLevels();
  /** ?audio=1 — automated runs that WANT the beds and music on (RMS capture, mix QA). */
  private readonly forceAudio = new URLSearchParams(location.search).get('audio') === '1';

  /** Player mix read (a copy — callers may keep it). */
  getLevels(): AudioLevels { return { ...this.lv }; }

  /** Apply player mix changes: persist, then ramp the live buses over 80 ms (no clicks). */
  setLevels(patch: Partial<AudioLevels>): AudioLevels {
    for (const k of ['master', 'music', 'ambient', 'sfx'] as LevelKind[]) {
      const v = patch[k];
      if (typeof v === 'number' && Number.isFinite(v)) this.lv[k] = Math.max(0, Math.min(1, v));
    }
    try { localStorage.setItem(LEVELS_KEY, JSON.stringify(this.lv)); } catch { /* storage off */ }
    if (this.ctx && this.master) {
      const t = this.ctx.currentTime;
      const ramp = (p: AudioParam, target: number) => {
        p.cancelScheduledValues(t);
        p.linearRampToValueAtTime(target, t + 0.08);
      };
      if (!this.muted) ramp(this.master.gain, MASTER_BASE * this.lv.master);
      ramp(this.sfxBus.gain, SFX_LEVEL * this.lv.sfx);
      ramp(this.ambBus.gain, AMBIENT_LEVEL * this.lv.ambient);
      // the music bus may be mid fade-in or mid abbey-duck; setLevels wins for this edit and
      // update() re-applies the duck against the new level from the next sample onward.
      if (this.musicRampEnd > 0) ramp(this.musicBus.gain, MUSIC_LEVEL * this.lv.music);
    }
    return this.getLevels();
  }

  /** The lane's module rig (src/audio/AudioRoot.ts). Null until the gesture has opened a ctx. */
  laneNodes(): {
    ctx: AudioContext; master: GainNode; music: GainNode; ambient: GainNode; sfx: GainNode;
    reverb: GainNode | null; ring: DelayNode | null;
  } | null {
    if (!this.ctx) return null;
    return {
      ctx: this.ctx, master: this.master, music: this.musicBus, ambient: this.ambBus,
      sfx: this.sfxBus, reverb: this.reverbSend, ring: this.ring,
    };
  }

  /** 'running' | 'suspended' | 'closed' | 'none' — for the lane's debug surface. */
  laneCtxState(): string { return this.ctx ? this.ctx.state : 'none'; }

  /**
   * The pastoral loop's scheduling grid, exposed so src/audio/music.ts can PHASE-LOCK to it
   * instead of drifting against it (two free-running 66 bpm loops in the same key is the
   * fastest way to make "procedural music" sound broken). Null until the loop is really
   * running — a module must treat null as "no music grid yet", never as 0.
   */
  laneMusicGrid(): { beat: number; bar: number; nextBarAt: number; barIndex: number } | null {
    if (!this.ctx || !this.started) return null;
    return { beat: BEAT, bar: BAR, nextBarAt: this.nextBar, barIndex: this.barIndex };
  }

  /** Chord tones of the bar at `barIndex` (D-Bm-G-A), so a melody voice can harmonise. */
  laneChord(barIndex: number): readonly number[] { return CHORDS[((barIndex % CHORDS.length) + CHORDS.length) % CHORDS.length]; }

  init(game: Game): void {
    this.game = game;
    RT.audio = this;

    game.bus.on('sfx', (p) => this.emitCue(p.name));
    // `ui.volume` is the ui-hud lane's sanctioned settings event (src/ui/settings.ts, 4c8557f,
    // branch ui-hud-map-polish — NOT on origin/main yet). The Director named it the shared
    // contract name for master volume, so the lane obeys it. Subscribed through a narrow cast
    // rather than a competing `declare module` augmentation: two lanes augmenting the same key
    // with different payload shapes is a type error at merge, and obeying the event does not
    // require owning its type. When their settings.ts lands, the merge owner switches this to
    // the typed form and deletes the cast.
    const bus = this.game.bus as unknown as { on(n: string, cb: (p: unknown) => void): void };
    bus.on('ui.volume', (p) => {
      const v = (p ?? {}) as { level?: number; master?: number; value?: number; muted?: boolean; music?: number; ambient?: number; sfx?: number };
      const patch: Partial<AudioLevels> = {};
      // Director decision: alias every plausible master-fader field name now, reconcile the
      // type when their settings.ts actually lands. `level` is what they were asked to emit;
      // `master`/`value` are accepted so a rename on their side never silences the slider.
      const master = v.level ?? v.master ?? v.value;
      if (typeof master === 'number' && Number.isFinite(master)) patch.master = master;
      if (typeof v.music === 'number') patch.music = v.music;
      if (typeof v.ambient === 'number') patch.ambient = v.ambient;
      if (typeof v.sfx === 'number') patch.sfx = v.sfx;
      if (Object.keys(patch).length) this.setLevels(patch);
      if (typeof v.muted === 'boolean' && v.muted !== this.muted) this.toggleMute();
    });
    game.bus.on('quest.turnedIn', (p) => { if (p.quest === 'grape_manifest') this.sfx('bell_toll'); });
    // A1/A2 (AUDIT_AUDIO): the old `mob.aggro`→wolf_bark and `death.released`→levelup_soft
    // handlers are DELETED — the data-driven `aggroSfx` path (Enemy/spawns) and Combat's
    // direct `levelup_soft` emit already fire those cues; listening here doubled them.
    // Defense-in-depth: sfx() now collapses same-name re-fires within 80 ms (see dedup).

    // A5 defensive (impact ear-con): player swings must never be silent. The swing event
    // fires the instant the blow lands, so it is the single, correctly-timed impact.
    // P1-B (AUDIT A5 artifact): the old `combat.hit` listener is DELETED. `combat.hit` is
    // generic mob-damage (Enemy.ts:359) and Rend ticks route through Enemy.damage
    // (Enemy.ts:212 applyDot → damage), so it manufactured 5 phantom flesh impacts per
    // Rend cast, and sharing the cue name let a mob's own melee impact dedup-steal the
    // player's inside the 80 ms window. Swing-driven impact alone is the spec row 6 behaviour.
    game.bus.on('combat.swing', (p) => { if (p.source === 'player' && p.hit) this.sfx('hit_flesh', 0.05); });

    // A6 defensive (intimidating_shout): Combat.ts's ability case emits no sfx (AUDIT A6,
    // deferred cross-file ask). Its chat lines are emitted from the exact code path the
    // missing emitSfx('shout') belongs to, so key the cue off them. The 80 ms dedup
    // absorbs the enemy-side fear-alert 'shout' (Enemy.fearNear) and any future direct
    // emit in Combat — one shout per cast, never zero, never twice.
    // P1-A (AUDIT A6): `enemies?` matched "enemies" but NOT the singular "enemy", so the
    // common single-target case silently missed. `enem(?:y|ies)` covers both branches.
    game.bus.on('chat', (p) => {
      if (p.channel === 'combat' && /^(You frighten \d+ enem(?:y|ies)\.|You shout, but no enemy cowers\.)$/.test(p.text)) this.sfx('shout');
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
      this.master.gain.value = this.muted ? 0 : MASTER_BASE * this.lv.master;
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
      this.ambBus.gain.value = AMBIENT_LEVEL * this.lv.ambient;
      this.ambBus.connect(this.master);
      // A10: dedicated sfx bus (was hard-wired to master) — one knob for all earcons.
      this.sfxBus = this.ctx.createGain();
      this.sfxBus.gain.value = SFX_LEVEL * this.lv.sfx;
      this.sfxBus.connect(this.master);
      // A12 (spec row 3): stone-vault reverb — procedural noise-decay IR, RT60 ≈ 2.5 s.
      // SfxBank gets a send tap so the abbey bell and turn-in bells ring in the nave.
      this.reverbSend = isHeadless() ? null : this.makeReverb(this.ctx);

      // P2-D (AUDIT A16, spec rows 1/5 "whoosh + ring"): ONE shared 3 kHz comb-resonance
      // tap for the swing tail. Bounded: exactly 4 persistent nodes, ever, all created here
      // on the gesture path (never per sfx call). Feedback 0.25 < 1 ⇒ stable, the tail
      // decays in ≈0.6 s. Nothing is constructed if the context creation above failed.
      this.ring = this.ctx.createDelay(0.05);
      this.ring.delayTime.value = 0.011;
      const ringFilter = this.ctx.createBiquadFilter();
      ringFilter.type = 'bandpass';
      ringFilter.frequency.value = 3000;
      ringFilter.Q.value = 2.4;
      const ringFeed = this.ctx.createGain();
      ringFeed.gain.value = 0.25;
      this.ring.connect(ringFilter); ringFilter.connect(ringFeed); ringFeed.connect(this.ring);
      const ringOut = this.ctx.createGain();
      ringOut.gain.value = 0.35;
      ringFilter.connect(ringOut); ringOut.connect(this.sfxBus);

      this.sfxBank = new SfxBank({ ctx: this.ctx, out: this.sfxBus, reverb: this.reverbSend ?? undefined, ring: this.ring });
      this.ctx.resume().catch(() => { /* autoplay policy edge: stay silent, stay alive */ });
      if (!isHeadless() || this.forceAudio) this.startBeds();
      if (!isHeadless() || this.forceAudio) {
        this.musicBus.gain.linearRampToValueAtTime(MUSIC_LEVEL * this.lv.music, this.ctx.currentTime + 3);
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
      this.master.gain.linearRampToValueAtTime(this.muted ? 0 : MASTER_BASE * this.lv.master, this.ctx.currentTime + 0.15);
    }
    return this.muted;
  }

  get isMuted(): boolean { return this.muted; }

  /** honest inspection for the playtest harness: is the graph actually alive?
   *  P2-I (AUDIT debug-surface verdict): the old six fields proved the graph existed but
   *  could not answer "did this cue actually fire?". Additive, allocation-light (a Map of
   *  strings, no audio nodes) and — because `__WOW_DEBUG__.audio()` sits outside the
   *  declared core type (AUDIT C8) — a pure `src/audio/**` change. A playtest can now
   *  assert pre-gesture `{enabled:false, ctx:'none'}`, post-click `cues.boot === 1`,
   *  `cues.hit_flesh <= swings` (P1-B: Rend adds 0), and `gains.amb < gains.music` (P2-A). */
  private cueTally = new Map<string, number>();
  private lastCue = '';

  debugState(): {
    enabled: boolean; muted: boolean; ctx: string; bars: number; music: number; beds: boolean
    headless: boolean; reverb: boolean; ring: boolean; pending: number
    gains: { master: number; music: number; amb: number; sfx: number }
    lastCue: string; cues: Record<string, number>
  } {
    const r3 = (n: number) => +n.toFixed(3);
    return {
      enabled: this.enabled,
      muted: this.muted,
      ctx: this.ctx ? this.ctx.state : 'none',
      bars: this.barIndex,
      music: this.musicBus ? r3(this.musicBus.gain.value) : -1,
      beds: !!this.windGain && !!this.riverGain,
      headless: isHeadless(),
      reverb: !!this.reverbSend,
      ring: !!this.ring,
      pending: this.pendingCues.length,
      gains: {
        master: this.master ? r3(this.master.gain.value) : -1,
        music: this.musicBus ? r3(this.musicBus.gain.value) : -1,
        amb: this.ambBus ? r3(this.ambBus.gain.value) : -1,
        sfx: this.sfxBus ? r3(this.sfxBus.gain.value) : -1,
      },
      lastCue: this.lastCue,
      cues: Object.fromEntries(this.cueTally),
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
      // P2-H(1): Echo Ridge proximity — the nearest of the mine mouth and the working face.
      const mineD = Math.min(
        dist2D(p.position.x, p.position.z, LANDMARKS.mineEntrance.x, LANDMARKS.mineEntrance.z),
        dist2D(p.position.x, p.position.z, LANDMARKS.mineInterior.x, LANDMARKS.mineInterior.z),
      );
      const inMine = Math.max(0, Math.min(1, (26 - mineD) / 18));      // 26 m → 8 m ramp
      if (this.windGain) {
        // gentle living breeze drift instead of the old per-frame constant re-write,
        // plus P2-H(1) cave dead-air: inside the works the valley breeze collapses to a
        // thin tunnel draft (0.025·inMine) — the only honest "wind inside the mine".
        const breeze = 0.10 + 0.025 * Math.sin(ctx.currentTime * 0.055);
        this.setSmooth(this.windGain.gain, breeze * (1 - 0.75 * inMine) + 0.05 * inMine, ctx.currentTime, 1.5);
      }
      // A11: valley ↔ abbey crossfade from the existing proximity data — inside the
      // 24→10 m band the pastoral loop duckes as the choir + vault take over.
      const abbeyD = dist2D(p.position.x, p.position.z, ABBEY.northDoor.x, ABBEY.northDoor.z);
      const near = Math.max(0, Math.min(1, (24 - abbeyD) / 14));
      if (this.choirGain) this.setSmooth(this.choirGain.gain, 0.18 * near, ctx.currentTime, 1.4);
      if (this.started && this.musicRampEnd > 0 && ctx.currentTime > this.musicRampEnd) {
        this.setSmooth(this.musicBus.gain, MUSIC_LEVEL * this.lv.music * (1 - 0.5 * near), ctx.currentTime, 1.8);
      }
      // A12: the abbey bell now tolls on its own (~every 4 min while within earshot)
      this.bellTimer -= dt;
      if (this.bellTimer <= 0) {
        this.bellTimer = 210 + Math.random() * 60;
        if (abbeyD < 45) this.sfx('bell_toll');
      }
      // LORE §9: vineyard trellis creaks, event-driven (no persistent node).
      // P2-F (AUDIT A17b): take the NEARER of the vineyard and Garrick's shack (they are
      // only 34.9 m apart, so the shack used to ride the vineyard's gate for free — a prop
      // move on either side can no longer silently mute the bed).
      this.creakTimer -= dt;
      if (this.creakTimer <= 0) {
        this.creakTimer = 7 + Math.random() * 7;
        const vd = Math.min(
          dist2D(p.position.x, p.position.z, LANDMARKS.vineyard.x, LANDMARKS.vineyard.z),
          dist2D(p.position.x, p.position.z, LANDMARKS.garrickShack.x, LANDMARKS.garrickShack.z),
        );
        if (vd < 40) this.creak(vd);
      }
      // distant mine pick-strikes (audio foreshadowing of Echo Ridge)
      this.pickTimer -= dt;
      if (this.pickTimer <= 0) {
        this.pickTimer = 4 + Math.random() * 5;
        const d = dist2D(p.position.x, p.position.z, LANDMARKS.mineEntrance.x, LANDMARKS.mineEntrance.z);
        if (d < 90) this.pick(d);
      }
      // P2-H(1): stone drips inside the works (0 persistent nodes, event-driven one-shot)
      if (inMine > 0.25) {
        this.dripTimer -= dt;
        if (this.dripTimer <= 0) {
          this.dripTimer = 1.4 + Math.random() * 3.2;
          this.drip(inMine);
        }
      } else this.dripTimer = Math.min(this.dripTimer, 1.2);
      // P2-H(2): the vendor-row forge/hammer (wagon row at LANDMARKS.vendorsW)
      const vd2 = dist2D(p.position.x, p.position.z, LANDMARKS.vendorsW.x, LANDMARKS.vendorsW.z);
      if (vd2 < 26) {
        this.forgeTimer -= dt;
        if (this.forgeTimer <= 0) {
          this.forgeTimer = 2.6 + Math.random() * 3.4;
          this.hammer(Math.max(0, 1 - vd2 / 26));
        }
      } else this.forgeTimer = Math.min(this.forgeTimer, 2.2);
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

  /** P2-E (AUDIT A17a, spec row 4): THREE distinct call motifs instead of one motif family.
   *  Budget is unchanged from before: bounded one-shot oscillators (2–6 per call), ≤1 call
   *  per 6 s, all `start(t)/stop(t+d)` one-shots into ambBus. */
  private bird(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + 0.05;
    const base = 2800 + Math.random() * 1400;   // spec row 4: 2.8–4.2 kHz songbird band
    const motif = Math.floor(Math.random() * 3);

    if (motif === 1) {
      // motif 2 — two short falling pips (≈3600 → 2400 Hz), 90 ms apart, then a rest.
      [0, 0.09].forEach((d, i) => {
        const tt = t + d;
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.setValueAtTime(base * (i ? 1.18 : 1.28), tt);
        o.frequency.exponentialRampToValueAtTime(base * (i ? 0.79 : 0.86), tt + 0.07);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, tt);
        g.gain.linearRampToValueAtTime(0.048, tt + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, tt + 0.1);
        o.connect(g); g.connect(this.ambBus);
        o.start(tt); o.stop(tt + 0.13);
      });
      return;
    }

    if (motif === 2) {
      // motif 3 — long trill: 6 ticks 45 ms apart walking 2800 → 4200, peaks decaying.
      for (let i = 0; i < 6; i++) {
        const tt = t + i * 0.045;
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.setValueAtTime(2800 + (1400 * i) / 5 + Math.random() * 60, tt);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, tt);
        g.gain.linearRampToValueAtTime(0.05 - i * 0.006, tt + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0001, tt + 0.05);
        o.connect(g); g.connect(this.ambBus);
        o.start(tt); o.stop(tt + 0.08);
      }
      return;
    }

    // motif 1 — the existing 2–4 note up-sweep chirp (kept: it is the established character).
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

  /** Route a bed one-shot into the stone-vault send (no-op in headless: reverbSend is null). */
  private sendTo(node: AudioNode, level = 0.5): void {
    const ctx = this.ctx;
    if (!ctx || !this.reverbSend) return;
    const s = ctx.createGain();
    s.gain.value = level;
    node.connect(s);
    s.connect(this.reverbSend);
  }

  /** P2-H(1): Echo Ridge stone drip — descending sine plink (1900→520 Hz, 45 ms) + vault
   *  send. 3 one-shot nodes per drip, self-GC'd, ≤1 drip / 1.4–4.6 s while inside the works. */
  private drip(near: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + 0.02;
    const g = 0.05 + 0.09 * near;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(1900 + Math.random() * 500, t);
    o.frequency.exponentialRampToValueAtTime(520, t + 0.045);
    const a = ctx.createGain();
    a.gain.setValueAtTime(0.0001, t);
    a.gain.linearRampToValueAtTime(g, t + 0.004);
    a.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    o.connect(a); a.connect(this.ambBus);
    this.sendTo(a, 0.35);
    o.start(t); o.stop(t + 0.2);
  }

  /** P2-H(2): the vendor-row forge — a smith's anvil strike (square partials 1420 / 2110 /
   *  3180 Hz with a strike wobble, Classic's 3-partial ring). Deliberately distinct from the
   *  banked `clang` cue, which stays reserved for a future miss/parry event (AUDIT A8/C6).
   *  6 one-shot nodes per strike, ≤1 strike / 2.6 s inside 26 m, 0 nodes outside it. */
  private hammer(near: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + 0.02;
    const g = 0.03 + 0.11 * near;
    for (const [f, a] of [[1420, 1], [2110, 0.5], [3180, 0.22]] as const) {
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.value = f * (0.98 + Math.random() * 0.04);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.0001, t);
      ng.gain.linearRampToValueAtTime(g * a, t + 0.003);
      ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.1 + a * 0.12);
      o.connect(ng); ng.connect(this.ambBus);
      o.start(t); o.stop(t + 0.3);
    }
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
      // P2-I: cue evidence trail — counts AUDIBLE plays only (a deduped re-fire is not a
      // play), so `cues.hit_flesh === swings` is a real assertion for P1-B.
      this.cueTally.set(name, (this.cueTally.get(name) ?? 0) + 1);
      this.lastCue = name;
    } catch {
      /* never let a sound break the game */
    }
  }
}
