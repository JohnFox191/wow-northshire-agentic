/**
 * AudioRoot — the audio-soundscape lane's mount point (ONE additive line in main.ts).
 *
 * It does NOT own the AudioContext: AudioEngine.ts already owns the context, the gesture
 * gate, the mix buses, the reverb and the mute latch, and duplicating that would give the
 * page two contexts and two masters. AudioRoot waits for AudioEngine's rig to exist (it
 * appears on the first user gesture), builds a SynthKit over the engine's three buses,
 * attaches the lane's modules, ticks them, counts their cue marks, and publishes
 * `window.__AUDIO_LANE__` so a playtest can assert which cues actually fired.
 *
 * Ownership: L2 lane file. L3 modules never edit it — they only appear in MODULES below,
 * a list the L2 owner wrote once, so three children can never conflict on main.ts or here.
 */
import type { Game, System } from '../state/types';
import { RT, isHeadless } from '../ui/Runtime';
import { SynthKit } from './SynthKit';
import { LANE_CUES, type AudioLevels, type AudioModule, type AudioRig, type LaneCue } from './AudioContract';
import { installAudioOptions } from './AudioOptions';
import { SfxCombat } from './sfx-combat';
import { SfxUi } from './sfx-ui';
import { Footsteps } from './footsteps';
import { AmbientWorld } from './ambient';
import { MusicBed } from './music';

/** Attach order = mix order. Deterministic, and the L2 owner's merge surface. */
const MODULES: AudioModule[] = [
  new SfxCombat(),
  new SfxUi(),
  new Footsteps(),
  new AmbientWorld(),
  new MusicBed(),
];

interface LaneDebug {
  attached: boolean;
  modules: string[];
  moduleErrors: Record<string, string>;
  cues: Record<string, number>;
  levels: AudioLevels;
  muted: boolean;
  ctx: string;
  rms: number;
  forced: boolean;
  /** how many `ui.volume` rows have crossed the bus since boot (both sound surfaces) */
  volumeEvents: number;
}

export class AudioRoot implements System {
  name = 'audio-root';
  private game!: Game;
  private rig: AudioRig | null = null;
  private kit: SynthKit | null = null;
  private analyser: AnalyserNode | null = null;
  private probe: Float32Array<ArrayBuffer> | null = null;
  private attached = false;
  private errors = new Map<string, string>();
  private tally = new Map<string, number>();
  private warned = new Set<string>();
  private rmsTimer = 0;
  private rms = 0;
  private volumeEvents = 0;
  /** ?audio=1 forces beds/music/ambience on inside an automated (headless) run. */
  private force = new URLSearchParams(location.search).get('audio') === '1';

  constructor(game: Game) { this.game = game; }

  init(game: Game): void {
    this.game = game;
    installAudioOptions();
    // INSTRUMENT, not behaviour: a second, count-only listener on the sanctioned row. Both sound
    // surfaces (this lane's chip and the Esc Options window) put their intent on `ui.volume`, so
    // "did the fader actually reach the bus?" is one number a driver can read instead of a claim.
    game.bus.on('ui.volume', () => { this.volumeEvents++; });
    // Autoplay policy: the engine only opens a context from a trusted gesture. BootCard
    // already does this on its dismiss click; this one-shot is the belt so the lane works
    // even if the boot surface changes hands later.
    const arm = () => { RT.audio?.enableFromGesture(); };
    window.addEventListener('pointerdown', arm, { once: true });
    window.addEventListener('keydown', arm, { once: true });

    const api = (() => ({
      attached: this.attached,
      modules: MODULES.map((m) => m.name),
      moduleErrors: Object.fromEntries(this.errors),
      cues: Object.fromEntries(this.tally),
      levels: RT.audio?.getLevels() ?? ({} as AudioLevels),
      muted: RT.audio?.isMuted ?? false,
      ctx: RT.audio?.laneCtxState() ?? 'none',
      rms: +this.rms.toFixed(4),
      forced: this.force,
      volumeEvents: this.volumeEvents,
    })) as (() => LaneDebug) & { captureStart?: (s: number) => boolean; captureRead?: () => string | null };
    /**
     * Playtest-only master recorder, dormant until a driver calls it. This is how an AUDIO
     * lane ships evidence: a .wav of the real master bus muxed under the gameplay video is
     * proof that the fix is audible, which no screenshot or counter can be. It allocates a
     * ScriptProcessor tap on the master bus for N seconds and hands back base64 PCM; nothing
     * in the game ever calls it, and a driver that never calls it costs one if-branch.
     */
    api.captureStart = (s: number) => this.captureStart(s);
    api.captureRead = () => this.captureReadBase64();
    (window as unknown as { __AUDIO_LANE__?: unknown }).__AUDIO_LANE__ = api;
  }

  /** Called once per frame until AudioEngine's context exists, then never again. */
  private tryAttach(): void {
    const engine = RT.audio;
    const nodes = engine?.laneNodes();
    if (!engine || !nodes) return;
    const { ctx, music, ambient, sfx, reverb, master } = nodes;
    this.kit = new SynthKit(ctx, { music, ambient, sfx }, reverb);

    // Meter tap: master → analyser → 0-gain sink → destination. The sink keeps the
    // analysis path traversed by the graph (an analyser with no downstream is not
    // guaranteed to process) while adding exactly nothing to what the player hears.
    try {
      this.analyser = ctx.createAnalyser();
      this.analyser.fftSize = 1024;
      const sink = ctx.createGain();
      sink.gain.value = 0;
      master.connect(this.analyser);
      this.analyser.connect(sink);
      sink.connect(ctx.destination);
      this.probe = new Float32Array(this.analyser.fftSize);
    } catch {
      this.analyser = null;
    }

    const rig: AudioRig = {
      game: this.game,
      ctx,
      kit: this.kit,
      bus: { music, ambient, sfx },
      levels: () => engine.getLevels(),
      muted: () => engine.isMuted,
      forced: () => !isHeadless() || this.force,
      mark: (cue: LaneCue) => this.mark(cue),
      riverDist: (x, z) => (this.game.world?.distToRiver?.(x, z) ?? 999),
      groundY: (x, z) => (this.game.world?.heightAt?.(x, z) ?? 0),
      musicGrid: () => engine.laneMusicGrid(),
      chordAt: (i) => engine.laneChord(i),
      hour: () => this.hour(),
    };
    this.rig = rig;

    for (const m of MODULES) {
      try { m.attach(rig); } catch (e) {
        // A broken module must never take the mix (or the game) down with it.
        this.errors.set(m.name, e instanceof Error ? e.message : String(e));
        console.error(`[audio] module "${m.name}" failed to attach:`, e);
      }
    }
    this.attached = true;
  }

  /**
   * Playtest-only master recorder — dormant until a driver calls captureStart(). This is how
   * an AUDIO lane ships evidence: a .wav of the real master bus muxed under a gameplay video
   * proves the fix is AUDIBLE, which no screenshot or counter can. Allocated on demand, lives
   * for the requested seconds, then disconnects itself; nothing in the game ever calls it.
   */
  private rec: { sp: ScriptProcessorNode; want: number; got: number; chunks: Float32Array[] } | null = null;

  private captureStart(seconds: number): boolean {
    const nodes = RT.audio?.laneNodes();
    if (!nodes || this.rec) return false;
    try {
      const sp = nodes.ctx.createScriptProcessor(2048, 1, 1);
      const want = Math.max(1, Math.floor(seconds * nodes.ctx.sampleRate));
      this.rec = { sp, want, got: 0, chunks: [] };
      sp.onaudioprocess = (e) => {
        const r = this.rec;
        if (!r) return;
        const inp = e.inputBuffer.getChannelData(0);
        r.chunks.push(new Float32Array(inp));
        r.got += inp.length;
        if (r.got >= r.want) this.captureStop();
      };
      nodes.master.connect(sp);
      sp.connect(nodes.ctx.destination);   // a ScriptProcessor only runs if it reaches destination
      return true;
    } catch {
      this.rec = null;
      return false;
    }
  }

  private captureStop(): void {
    const r = this.rec;
    if (!r) return;
    try { r.sp.disconnect(); } catch { /* already gone */ }
    r.sp.onaudioprocess = null;
    this.recLive = r;
    this.rec = null;
  }

  /** the finished take, awaiting read (chunks are only ever appended before stop) */
  private recLive: { want: number; got: number; chunks: Float32Array[] } | null = null;

  /** base64 16-bit mono PCM at the context's sample rate, or null if nothing is ready.
   *  Reading ENDS the take: a driver that asks for the tape wants the tape now, not at the
   *  expiry of the window it requested (that is how a 60 s arm with a 40 s run handed back
   *  nothing on the first try). */
  private captureReadBase64(): string | null {
    if (this.rec) this.captureStop();
    const take = this.recLive;
    if (!take) return null;
    const total = take.chunks.reduce((n, c) => n + c.length, 0);
    const pcm = new Int16Array(total);
    let o = 0;
    for (const c of take.chunks) {
      for (let i = 0; i < c.length; i++) {
        const v = Math.max(-1, Math.min(1, c[i]));
        pcm[o++] = v < 0 ? Math.round(v * 0x8000) : Math.round(v * 0x7fff);
      }
    }
    this.recLive = null;
    const bytes = new Uint8Array(pcm.buffer);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
      bin += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 0x8000)));
    }
    return btoa(bin);
  }

  /**
   * GM hour of day, cached ~1 s. Core keeps it module-private and only surfaces it through
   * the debug snapshot (which builds a whole telemetry object), so the lane reads it at most
   * once a second instead of per call. 12 (noon) when nothing has ever posed a time of day —
   * which is exactly right: a bed gated on "night" stays silent on a noon build.
   */
  private hourCache = 12;
  private hourAge = 99;
  private hour(): number {
    if (this.hourAge > 1) {
      this.hourAge = 0;
      // The snapshot method is `state()` (Runtime.ts:239). My first version called
      // `snapshot()`, which does not exist, so the optional chain silently returned undefined
      // and this returned 12 forever — a clock that never moves is exactly as wrong as no
      // clock, and every bed gated on it would have shipped silent.
      const dbg = window.__WOW_DEBUG__ as { state?: () => { timeOfDay?: number } } | undefined;
      try {
        const h = dbg?.state?.().timeOfDay;
        if (typeof h === 'number' && Number.isFinite(h)) this.hourCache = h;
      } catch { /* snapshot not installed yet: keep the last hour */ }
    }
    return this.hourCache;
  }

  /** Cue telemetry — the only way QA can tell "synthesised" from "actually fired". */
  private mark(cue: LaneCue): void {    if (!LANE_CUES.has(cue) && !this.warned.has(cue)) {
      this.warned.add(cue);
      console.warn(`[audio] module fired an unregistered cue "${cue}" (add it to AudioContract)`);
    }
    this.tally.set(cue, (this.tally.get(cue) ?? 0) + 1);
  }

  update(dt: number, now: number): void {
    if (!this.attached) { this.tryAttach(); return; }
    this.hourAge += dt;
    if (this.kit && this.rig) {
      for (const m of MODULES) {
        if (!m.update) continue;
        try { m.update(dt, now); } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          if (!this.errors.has(m.name)) {
            this.errors.set(m.name, msg);
            console.error(`[audio] module "${m.name}" threw in update:`, e);
          }
        }
      }
    }
    // RMS is sampled ~5×/s — enough to prove signal, cheap enough to leave switched on.
    this.rmsTimer -= dt;
    if (this.rmsTimer <= 0 && this.analyser && this.probe) {
      this.rmsTimer = 0.2;
      this.analyser.getFloatTimeDomainData(this.probe);
      let sum = 0;
      for (let i = 0; i < this.probe.length; i++) sum += this.probe[i] * this.probe[i];
      this.rms = Math.sqrt(sum / this.probe.length);
    }
  }
}
