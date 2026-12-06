import * as THREE from 'three';
import { EventBus } from './EventBus';
import { Input } from './Input';
import type {
  CombatView, EnemiesView, FloatersView, Game as GameContract, LootView, NpcsView, QualityTier,
  QuestsView, System,
} from '../state/types';
import type { World } from '../world/World';
import type { PlayerAvatar } from '../entities/PlayerAvatar';
// combat-feel lane: the hitstop guard threshold lives in the lane's shared seam file. The import
// is a number from a module whose own imports are type-only, so it adds no cycle to core.
import { HITSTOP_MAX_FRAME } from '../feel/contract';

const params = new URLSearchParams(location.search);

export type ResolutionPreset = '720p' | '1080p' | '1440p' | '4k' | 'native';
export interface FxToggles {
  grass: boolean;
  sway: boolean;
  fog: boolean;
  campGlow: boolean;
  waterRipples: boolean;
  particles: boolean;
  cameraShake: boolean;
  meshCollision: boolean;
}
const GFX_KEY = 'northshire.gfx.v1';
const RES_CAPS: Record<Exclude<ResolutionPreset, 'native'>, { w: number; h: number }> = {
  '720p': { w: 1280, h: 720 },
  '1080p': { w: 1920, h: 1080 },
  '1440p': { w: 2560, h: 1440 },
  '4k': { w: 3840, h: 2160 },
};
const DEFAULT_FX: FxToggles = {
  grass: true, sway: true, fog: true, campGlow: true,
  waterRipples: true, particles: true, cameraShake: true, meshCollision: true,
};
function loadGfxPrefs(): { res: ResolutionPreset; fx: FxToggles } {
  let res: ResolutionPreset = '1080p';
  const fx: FxToggles = { ...DEFAULT_FX };
  try {
    const raw = localStorage.getItem(GFX_KEY);
    if (raw) {
      const p = JSON.parse(raw) as { res?: string; fx?: Partial<FxToggles> };
      if (p.res && ['720p', '1080p', '1440p', '4k', 'native'].includes(p.res)) res = p.res as ResolutionPreset;
      if (p.fx && typeof p.fx === 'object') {
        for (const k of Object.keys(DEFAULT_FX) as Array<keyof FxToggles>) {
          if (typeof p.fx[k] === 'boolean') fx[k] = p.fx[k]!;
        }
      }
    }
  } catch { /* storage disabled */ }
  return { res, fx };
}

/** Game facade: renderer, scene, camera, loop, system registry, quality governor. */
export class Game implements GameContract {
  bus = new EventBus();
  input = new Input();
  renderer!: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera!: THREE.PerspectiveCamera;
  world: World | null = null;
  player: PlayerAvatar | null = null;
  /**
   * System handles (contract P0-1, CI1 re-apply). main.ts assigns each one right next to its
   * registerSystem() call, in registration order; consumers read them through the structural
   * views in state/types.ts and must null-check: `game.combat?.playerHp`.
   * (The merged 3b UI currently self-registers into src/ui/Runtime.ts's RT — these handles are
   * the typed, contract-facing equivalent; both views point at the SAME live instances.)
   */
  npcs: NpcsView | null = null;
  enemies: EnemiesView | null = null;
  combat: CombatView | null = null;
  loot: LootView | null = null;
  quests: QuestsView | null = null;
  floaters: FloatersView | null = null;
  quality = { grass: true, fps: 60, lowFx: false, tier: 'full' as QualityTier };
  aa = params.get('aa') !== '0' && params.get('headless') !== '1' && params.get('perf') !== '1';
  headless = params.get('headless') === '1';
  /** ?perf=1 — force the low tier from boot (Daytona perf runs) */
  perf = params.get('perf') === '1';
  /** Clamped frame dt BEFORE hitstop scaling so camera follow never freezes during hitstop. */
  rawDt = 1 / 60;
  /** Target resolution ceiling (default 1080p; selectable 720p / 1080p / 1440p / 4k / native). */
  maxResolution: ResolutionPreset = loadGfxPrefs().res;
  /** Individual live FX quality toggles exposed in Esc -> Options -> Graphics. */
  fx: FxToggles = loadGfxPrefs().fx;
  /** ?tier=full|low|minimal — force AND lock a tier for deterministic benchmarking.
   *  No shipped URL uses this; the ?tier-less default path keeps the live auto-governor.
   *  (Render Performance & SwiftShader FPS Lead — bench hook.) */
  tierLock = ['full', 'low', 'minimal'].includes((params.get('tier') || '').toLowerCase());
  /**
   * ?scale=<0..1> — FORCE the internal render-BACKING-STORE scale and FREEZE the governor.
   * This is the perf floor-sweep bench seam (Round 2b, tools/perf/**): the CSS window stays
   * 1280×720, only the buffer SwiftShader rasterises changes, so the harness can read the
   * effective megapixels straight off `renderer.domElement.width×height`. Combine with
   * `?tier=<full|low|minimal>` to pin dressing/far-plane while pixels follow `?scale`. Out of
   * range or absent → 0 (no force), the shipped auto-governor path is untouched.
   */
  forceScale = (() => { const v = parseFloat(params.get('scale') || ''); return v > 0 && v <= 1 ? v : 0; })();
  time = 0;

  private systems: System[] = [];
  private running = false;
  private fpsSamples: number[] = [];
  /** B24: tiers the governor has ALREADY announced in chat this session. The auto-quality
   *  notice is emitted at most once per tier ever, so a settle cascade (full→low→minimal) or a
   *  later combat dip that re-enters a known tier no longer stacks duplicate lines in the log.
   *  (The informational recolour of these notices is the UI half — see
   *  docs/PERF_NOTICE_PATCH.md; this set fixes the accumulation, which is the governor's own.) */
  private noticeShown = new Set<QualityTier>();
  /** B41 startup probe (Round 2b pacing fix): until the first tier settles, sampleFps decides off
   *  a short 5-frame HARMONIC window (frames ÷ window-seconds — the arithmetic mean of 1/dt is
   *  poisoned by async-load frame gaps, measured "15 fps" on a 3 fps box), with a 1.5 s startup
   *  grace and a 0.6 s post-change settle, so a slow machine reaches a playable tier in ~2-5 s
   *  instead of the old ~28 s descent (30 arithmetic samples ≈ 11 s per decision at 2-3 fps plus
   *  8 s grace plus dwell). A "healthy" reading only disarms it after 8 s (the async-world grace):
   *  before that, load stutter makes any tier look healthy. Once disarmed — or bottomed at
   *  minimal — the full-hysteresis 30-sample + dwell + wide dead-band path governs every later
   *  change and the climb back up, so a transient combat dip still can't cascade/flicker. */
  private startupProbe = true;
  /** B17 hysteresis governor: minimum real-time ms between any two tier changes, so a
   *  transient combat dip can neither cascade multiple tiers nor flicker back and forth. */
  private lastTierChange = performance.now();
  private static readonly TIER_DWELL = 5000;      // ms between tier moves
  private static readonly DROP_TO_LOW = 9;         // step DOWN full→low below this avg fps
  private static readonly DROP_TO_MIN = 6;         // step DOWN low→minimal below this avg fps
  private static readonly RISE_TO_LOW = 22;        // step UP minimal→low above this avg fps
  private static readonly RISE_TO_FULL = 40;       // step UP low→full above this avg fps
  /** render-buffer scale applied by the tier governor (1 / 0.85 / 0.40 — CSS-upscaled; B41v4
   *  moved minimal 0.55→0.40 after cloud measurement: 0.55 landed the live governor ON the
   *  250 ms boundary (6.8-11.9% >250ms), 0.45 still missed it in 1 of 2 samples (8.1%), and
   *  0.40 measures 1.0-1.1% with STEADY 0/0 in four locked-floor runs — at slightly BETTER fps.
   *  Public + read by the perf harness (with renderer.domElement size) to report effective Mpx;
   *  a ?scale= bench run overrides this and freezes it (see start()). Not part of the frozen
   *  `quality` contract — plain field, consumers must not treat it as contract surface. */
  renderScale = 1;
  /**
   * Tier-side world knobs the frozen `quality` contract doesn't cover, so they live as
   * plain Game fields (the {grass,fps,lowFx,tier} contract shape is untouched). World /
   * Dressing / Ctx read these and shed per-frame work when the governor steps down:
   *   dressLevel — 0 full, 1 low (thin farm/bush/rock density), 2 minimal (also drop far
   *                pines + rocks + farm crops).
   *   sway       — when false, Ctx skips the per-frame banner vertex-waves + flicker
   *                (CPU) and World freezes the wind uniform (GPU trig) on all foliage.
   */
  dressLevel: 0 | 1 | 2 = 0;
  sway = true;

  registerSystem(s: System): void {
    this.systems.push(s);
    if (this.running) s.init?.(this);
  }

  boot(canvas: HTMLCanvasElement): void {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: this.aa,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true, // CDP screencast-safe
      stencil: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1));
    this.applyViewport();
    this.renderer.setClearColor(0x8fb8d8, 1);
    this.camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 400);
    this.camera.position.set(0, 12, -30);

    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.applyViewport();
    });
    this.input.attach(canvas);
  }

  /** Size the render BACKING STORE at the active resolution ceiling × renderScale (up to 4K).
   *  The canvas CSS stays 100vw/100vh with updateStyle=false, preserving exact aspect ratio. */
  applyViewport(): void {
    const vw = Math.max(1, window.innerWidth);
    const vh = Math.max(1, window.innerHeight);
    let baseW = vw;
    let baseH = vh;
    if (!this.headless && !this.perf && this.forceScale <= 0) {
      const aspect = vw / vh;
      if (this.maxResolution === 'native') {
        const dpr = Math.min(window.devicePixelRatio || 1, 3);
        baseW = Math.min(3840, Math.round(vw * dpr));
        baseH = Math.min(2160, Math.round(vh * dpr));
      } else {
        const cap = RES_CAPS[this.maxResolution];
        baseH = Math.min(cap.h, Math.max(1, Math.round(cap.w / aspect)));
        baseW = Math.min(cap.w, Math.max(1, Math.round(baseH * aspect)));
      }
    }
    const w = Math.min(3840, Math.max(160, Math.round(baseW * this.renderScale)));
    const h = Math.min(2160, Math.max(90, Math.round(baseH * this.renderScale)));
    this.renderer.setSize(w, h, false);
  }

  private saveGfxPrefs(): void {
    try { localStorage.setItem(GFX_KEY, JSON.stringify({ res: this.maxResolution, fx: this.fx })); } catch { /* ignore */ }
  }

  setResolutionPreset(preset: ResolutionPreset): void {
    this.maxResolution = preset;
    this.renderScale = 1;
    this.tierLock = true;
    this.applyViewport();
    this.saveGfxPrefs();
  }

  setFx(patch: Partial<FxToggles>): void {
    Object.assign(this.fx, patch);
    this.quality.grass = this.fx.grass;
    this.sway = this.fx.sway;
    this.quality.lowFx = !this.fx.sway && !this.fx.fog && !this.fx.campGlow;
    if (this.world && typeof patch.meshCollision === 'boolean') {
      (this.world as unknown as { meshCollisionEnabled?: boolean }).meshCollisionEnabled = patch.meshCollision;
    }
    this.saveGfxPrefs();
    this.bus.emit('quality.changed', { grass: this.quality.grass, lowFx: this.quality.lowFx, fps: this.quality.fps });
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    for (const s of this.systems) s.init?.(this);
    // P0 perf (CI1 addendum): ?perf=1 forces the low tier from start — AFTER system inits, so
    // World's own ?perf hook (setPixelRatio 0.85) cannot out-rank the governor's viewport.
    if (this.perf) this.setTier('low');
    // B22: the documented ?quality=low|medium|minimal entry point existed in the docs but was
    // never read, so it changed nothing. Map it to setTier so it actually applies the tier's
    // pixel/geometry work (renderScale + far + dressing). Like ?perf it sets the START tier and
    // leaves the live governor free to adapt; ?tier=... below still wins and freezes.
    const qParam = (params.get('quality') || '').toLowerCase();
    if (qParam === 'low' || qParam === 'medium') this.setTier('low');
    else if (qParam === 'minimal' || qParam === 'potato' || qParam === 'lowest') this.setTier('minimal');
    // ?tier=full|low|minimal — force AND lock one tier (deterministic FPS bench +
    // before/after art A/B). setTier still steps down to low/minimal; ?tier=full simply
    // freezes the default high tier. The lock then stops the live governor.
    const tierParam = (params.get('tier') || '').toLowerCase();
    if (tierParam === 'full' || tierParam === 'low' || tierParam === 'minimal') {
      this.setTier(tierParam as QualityTier);
      this.tierLock = true;
    }
    // B41v5 (Director-prescribed boot policy — "the expensive tier is a reward, not a
    // default"): an UNLOCKED boot starts at `low`, not `full`. All four measured floors
    // (fleet2c/2d/2e) started the descent from a full tier nobody chose, burning 2-7 s of
    // 2-3 fps frames before the probe could even decide — and every pacing miss left after
    // B41v2 lived in that window. `low` halves it; `full` is now earned: the hysteresis path
    // climbs low->full once the 30-sample average clears RISE_TO_FULL (40 fps) after the 8 s
    // grace + dwell — on this SwiftShader box ~t=10-14 s on fast hardware, and never at the
    // abbey. Bench semantics untouched: ?tier=/?scale=/?quality=/?perf paths above and the
    // tier lock all still win. The notice is suppressed for this deliberate start (it is a
    // default, not a reactive downgrade); 'restored to full quality' still fires when earned.
    // Headless/SwiftShader boots start at `low` for CI pacing; interactive browser web-deploy
    // boots crisp at `full` + 1080p (honouring saved FX toggles) unless URL flags override.
    if (this.headless && !this.tierLock && !this.perf && !qParam && this.forceScale <= 0) {
      this.noticeShown.add('low');
      this.setTier('low');
    } else if (!this.headless && !this.perf && !qParam && !this.tierLock && this.forceScale <= 0) {
      this.quality.grass = this.fx.grass;
      this.sway = this.fx.sway;
      this.applyViewport();
    }
    // ?scale=<0..1> — force the internal buffer scale and freeze the governor (explicit bench
    // intent). Applied AFTER the tier params so ?tier still sets dressing/far-plane while the
    // pixel budget follows ?scale. tierLock stops sampleFps→setTier from clobbering it later.
    if (this.forceScale > 0) {
      this.renderScale = this.forceScale;
      this.tierLock = true;
      this.applyViewport();
    }
    this.bus.emit('game.ready', undefined);
    // B19/B22: seed `last` from the FIRST rAF timestamp, NOT construction time. rAF timestamps
    // can lag performance.now() at boot, so the first (now - last) went NEGATIVE, driving
    // game.time — and every HUD/minimap/VFX accumulator that reads it — into debt (the minimap
    // disc was transparent for the first several seconds). dt is now clamped on both ends.
    let last = 0;
    const loop = (now: number) => {
      if (last === 0) { last = now; requestAnimationFrame(loop); return; }  // first frame: seed only
      const raw = (now - last) / 1000;                 // TRUE frame time (now always >= 0)
      // W1b: a negative dt (the rAF timestamp briefly lagging performance.now() in headless
      // SwiftShader) turns the camera's 1-0.0015^dt follow factor negative and the lerp
      // diverges (camPos.y -118000 observed). The first-frame seed above kills the bogus first
      // delta; clamping both ends here is belt-and-braces (anti-tunnel + no accumulator debt).
      const dt = Math.min(0.1, Math.max(0, raw));      // …physics stays clamped
      last = now;
      this.lastRawDt = raw;                            // the hitstop guard reads THIS frame's length
      this.rawDt = dt;                                 // camera spring reads un-slowed clamped dt
      // combat-feel lane seam: a hitstop slows the SIM clock only — `game.time` and every system's
      // dt — while the renderer keeps presenting frames at full rate. sampleFps still sees the raw
      // delta, so the quality governor can never be fooled by a slowed clock, and the hitstop is
      // capped at 0.12 s of real time, so it cannot be mistaken for a stall by any pacing metric.
      let sim = dt;
      if (this.hitStopT > 0) {
        this.hitStopT -= raw;
        sim = dt * this.hitStopScale;
        if (this.hitStopT <= 0) { this.hitStopT = 0; this.hitStopScale = 1; }
      }
      this.time += sim;
      this.sampleFps(raw, now);                        // governor must see the UCLAMPED delta
      for (const s of this.systems) s.update(sim, this.time);
      this.input.endFrame();
      this.renderer.render(this.scene, this.camera);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  /**
   * DEAD-GOVERNOR FIX (Daytona CI1 addendum): the old sampler fed the CLAMPED dt into
   * 1/dt, so a 2 fps frame still reported ≥10 and `avg < 9` could never fire. FPS is now
   * measured from the raw, unclamped delta; the 30-sample window ≈ 15 s in a 2 fps
   * SwiftShader run, and an 8 s real-time grace keeps init/first-bake stutter from tripping it.
   * Tiers (B17 two-way hysteresis): avg <10 → 'low' (grass off, viewport ×0.8, far 260);
   *                      avg <5  → 'minimal' (viewport ×0.65; sway/banner/extra shaders off
   *                                 by reading quality.lowFx/tier).
   */
  private sampleFps(raw: number, now: number): void {
    if (this.tierLock) return;                        // bench: tier frozen — never retune
    if (raw <= 0 || raw > 2) return;                   // skip hidden-tab rAF pauses entirely
    this.fpsSamples.push(1 / raw);
    if (this.fpsSamples.length > 30) this.fpsSamples.shift();
    // Fast startup probe: settle the FIRST tier within ~2-4 s (a 5-frame window, 1.5 s grace, a
    // 0.6 s post-change settle) so a slow machine is never stuck in the expensive full/low tiers
    // while the 30-sample window fills — the old ~28 s full→low→minimal descent was the single
    // worst first-impressions defect (it put STEADY pacing stalls at 50/45 s). One notch at a
    // time; once we HOLD at a tier that isn't too slow (or hit minimal) this disarms and the
    // full-hysteresis path below governs later changes + the climb back (no flicker, no cascade).
    if (this.startupProbe) {
      if (this.fpsSamples.length < 5 || now - this.startedAt < 1500 || now - this.lastTierChange < 600) return;
      // WINDOW fps = frames / total window seconds (harmonic), NOT the arithmetic mean of 1/dt.
      // The mean lies in exactly the situation the probe exists for: one honest 0.6 s frame and a
      // few async-load 0.02 s frames report "15 fps" while the game runs at 3 (measured, local
      // trace). Harmonic counts real elapsed time, so a slow box cannot disguise itself as fast.
      const dur = this.fpsSamples.reduce((a, b) => a + 1 / b, 0);
      const pavg = dur > 0 ? this.fpsSamples.length / dur : 0;
      this.quality.fps = Math.round(pavg);
      const pt = this.quality.tier;
      if (pt === 'full' && pavg < Game.DROP_TO_LOW) this.setTier('low');
      else if (pt === 'low' && pavg < Game.DROP_TO_MIN) this.setTier('minimal');
      // Only disarm on a "healthy" reading AFTER the async world has settled (>= 8 s, the same
      // grace the hysteresis path uses). During load, rAF frame gaps fake fast samples (measured:
      // a SwiftShader box reported pavg 14 at t=6 s while its true sustained rate was ~3 fps),
      // and the probe used to disarm at `full` on that lie — the 27 s descent then ran anyway.
      else if (now - this.startedAt >= 8000) this.startupProbe = false;      // genuinely healthy
      if (this.quality.tier === 'minimal') this.startupProbe = false;        // bottomed out
      return;
    }
    if (this.fpsSamples.length < 10) return;
    const avg = this.fpsSamples.reduce((a, b) => a + b, 0) / this.fpsSamples.length;
    this.quality.fps = Math.round(avg);
    if (this.fpsSamples.length < 30 || now - this.startedAt < 8000) return;
    // B17 hysteresis: one notch per change, Game.TIER_DWELL minimum between changes, and a
    // wide dead-band (RISE_* well above DROP_*) so a transient combat dip can neither cascade
    // two tiers nor flicker, and the game climbs back once the load clears.
    if (now - this.lastTierChange < Game.TIER_DWELL) return;
    const t = this.quality.tier;
    if (t === 'full' && avg < Game.DROP_TO_LOW) this.setTier('low');
    else if (t === 'low' && avg < Game.DROP_TO_MIN) this.setTier('minimal');
    else if (t === 'minimal' && avg > Game.RISE_TO_LOW) this.setTier('low');
    else if (t === 'low' && avg > Game.RISE_TO_FULL) this.setTier('full');
  }

  /** Set a quality tier (B17: both directions allowed; the hysteresis gates the climb).
   *  Viewport scale + far plane are
   *  applied here; scene-side consumers read quality.grass/lowFx (World polls) or listen
   *  to 'quality.tier' / 'quality.changed'. */
  setTier(tier: QualityTier): void {
    if (tier === this.quality.tier) return;            // B17: both directions now (recover allowed)
    this.lastTierChange = performance.now();           // arm the dwell for whichever way we moved
    this.quality.tier = tier;
    this.quality.grass = tier === 'full';
    this.quality.lowFx = tier !== 'full';
    this.fx.grass = this.quality.grass;
    this.fx.sway = tier === 'full';
    this.fx.fog = tier !== 'minimal';
    this.fx.campGlow = tier !== 'minimal';
    this.fx.waterRipples = tier !== 'minimal';
    this.renderScale = tier === 'minimal' ? 0.4 : tier === 'low' ? 0.85 : 1;
    this.dressLevel = tier === 'minimal' ? 2 : tier === 'low' ? 1 : 0;
    this.sway = tier === 'full';
    this.applyViewport();
    this.camera.far = tier === 'full' ? 400 : tier === 'low' ? 260 : 160;
    this.camera.updateProjectionMatrix();
    // B24: announce each tier at most once per session — the settle cascade and later dips that
    // re-enter a known tier no longer stack duplicate (currently red) lines in the chat log.
    if (!this.noticeShown.has(tier)) {
      this.noticeShown.add(tier);
      this.bus.emit('chat', { channel: 'system', text:
        tier === 'minimal' ? 'Auto-quality: minimal (render 40%, far 160, dressing thinned)'
          : tier === 'low' ? 'Auto-quality: reduced (render 85%, far 260, dressing reduced)'
            : 'Auto-quality: restored to full quality' });
    }
    this.bus.emit('quality.changed', { grass: this.quality.grass, lowFx: this.quality.lowFx, fps: this.quality.fps });
    this.bus.emit('quality.tier', { tier });
    this.fpsSamples.length = 0;                        // re-baseline the window post-change
  }

  /** B20: stable game-level hook for day/night (delegates to world.setTimeOfDay); the ui-vfx
   *  lane wraps gm.setTimeOfDay on top of this. No-op until the world exists / is driven. */
  setTimeOfDay(t01: number): void { this.world?.setTimeOfDay(t01); }

  // ─────────────────────── combat-feel lane seam (src/feel/contract.ts) ───────────────────────
  /** Seconds of REAL time left on the current hitstop, and the sim-dt multiplier it applies. */
  private hitStopT = 0;
  private hitStopScale = 1;
  /** This frame's unclamped delta, refreshed once per frame before any system runs. */
  private lastRawDt = 0;

  /**
   * Slows the sim clock to `scale` × real time for `seconds` of REAL time (micro-slow-mo: the
   * "hitstop" that makes a crit land). Refuses — returning false, changing nothing — when the
   * frame currently being rendered is already longer than HITSTOP_MAX_FRAME: on a 10 fps box a
   * freeze is not punch, it is latency added on top of stutter the player can already see. The
   * lane's `?hitstop=force` evidence seam passes `force` to bypass that guard.
   * Not part of the frozen `Game` contract: src/feel/FeelHost.ts duck-types for it, so a build
   * without this seam degrades to "no hitstop" rather than a crash.
   */
  requestHitStop(seconds: number, scale: number, force = false): boolean {
    if (!Number.isFinite(seconds) || seconds <= 0) return false;
    if (!force && this.lastRawDt > HITSTOP_MAX_FRAME) return false;
    this.hitStopT = Math.max(this.hitStopT, Math.min(seconds, 0.12));
    this.hitStopScale = Math.min(1, Math.max(0.05, Number.isFinite(scale) ? scale : 1));
    return true;
  }

  /** Seconds of hitstop left (playtest inspection). */
  get hitStopRemaining(): number { return this.hitStopT; }

  private startedAt = performance.now();
}
