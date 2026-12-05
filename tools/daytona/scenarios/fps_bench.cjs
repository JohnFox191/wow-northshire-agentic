// fps_bench.cjs — SwiftShader frame-rate benchmark for the MERGED v0.1 game.
// ---------------------------------------------------------------------------
// Measures the REAL frame rate of the game's own requestAnimationFrame render
// loop inside a CPU-only (SwiftShader) Daytona sandbox. It is independent of
// any game debug surface: it wraps window.requestAnimationFrame with an init
// script BEFORE the page's own scripts run, counts callbacks over a timed
// window and records every frame timestamp, then reports:
//
//   fps      frames / elapsed seconds  (the honest average — rAF-counted)
//   p50/p95/worst frame ms             (hitch profile, not just the mean)
//
// It crosses TWO conditions, so the merge-gate question "does the game hold
// >= 10 fps on SwiftShader while the player is actually MOVING?" is answered,
// not just "while it sits on spawn":
//
//   idle  : load, dismiss the boot card, sample standing still
//   walk  : hold W (classic walk, NOT shift-run), settle, then sample
//
// and TWO URLs:
//
//   default : the URL the pipeline hands us (http://127.0.0.1:PORT/)
//   perf    : the same URL with ?perf=1 (v0.1: World.ts renders at 0.85 scale)
//
// => 4 samples by default (idle_default, idle_perf, walk_default, walk_perf).
//
// HONESTY NOTES (read before quoting a number):
//  * `game.__WOW_DEBUG__().fps` is the game's OWN 60-frame average, and
//    Game.ts clamps dt at 0.1 s, so that figure can NEVER report below 10.
//    The rAF count below is the ground truth; the game's figure is reported
//    alongside it as `game_fps` purely for cross-reference.
//  * `moved_m` is how far the avatar actually travelled during the sample. A
//    walk sample that measured ~0 m means the key never reached the game — the
//    number is then an idle number wearing a walk label, so it is reported and
//    flagged (`walk_unverified`) rather than passed off as a load.
//
// Contract (identical to every other scenario in this pipeline):
//   node fps_bench.cjs <URL> <OUT_DIR>
//     - playwright-core resolved from /app/node_modules
//     - /usr/bin/chromium present (apt or baked into a warm image)
//     - EVERYTHING downloaded to the host must land under OUT_DIR (/app/artifacts)
//     - finish by printing EXACTLY ONE JSON line and exit(nonzero on failure)
//   telemetry.json is REWRITTEN AFTER EVERY SAMPLE, so a run truncated by the
//   fleet's scenario timeout still leaves the completed samples on disk.
//
// Tunables via env (matrix `env`, or SCENARIO_TIMEOUT in the matrix to raise
// the fleet's scenario-phase cap to cover 4 samples):
//   FPS_SECONDS   seconds to sample per condition  (default 20)
//   FPS_PERF      value of the perf flag           (default 1)
//   FPS_WALK      also take the walk samples?      (default 1 = yes)
//   FPS_IDLE      set 0 to skip the idle samples   (default 1)
//   FPS_WARMUP    settle ms after load + dismiss   (default 3000)
//   FPS_SETTLE    ms to hold W before sampling     (default 1500)
//   FPS_GATE      merge-gate fps threshold          (default 10)
// ---------------------------------------------------------------------------
const { chromium } = require('playwright-core');
const fs = require('fs');
const path = require('path');

const URL_ = process.argv[2] || 'http://127.0.0.1:4173/';
const OUT = process.argv[3] || '/app/artifacts';
fs.mkdirSync(OUT, { recursive: true });

const SEC = parseFloat(process.env.FPS_SECONDS || '20') || 20;
const PERF = process.env.FPS_PERF != null ? process.env.FPS_PERF : '1';
const DO_WALK = process.env.FPS_WALK !== '0';
const DO_IDLE = process.env.FPS_IDLE !== '0';
const WARMUP = parseInt(process.env.FPS_WARMUP || '3000', 10) || 3000;
const SETTLE = parseInt(process.env.FPS_SETTLE || '1500', 10) || 1500;
const GATE = parseFloat(process.env.FPS_GATE || '10') || 10;
// FPS_VIEWPORT="640x360" shrinks the framebuffer. This is the diagnostic that
// tells you WHY fps is low: the game sizes its canvas to window.innerWidth/
// Height, so halving each axis quarters the pixels SwiftShader must rasterise.
// If fps roughly quadruples, the build is FILL-RATE bound and an internal
// render scale can rescue it; if fps barely moves, the cost is elsewhere (draw
// calls, CPU culling, animation) and scaling will NOT save the merge gate.
// The merge-gate numbers themselves are always taken at the canonical 1280x720.
const VP = (() => {
  const m = /^(\d+)\s*x\s*(\d+)$/i.exec(process.env.FPS_VIEWPORT || '');
  return m ? { width: +m[1], height: +m[2] } : { width: 1280, height: 720 };
})();

function withQuery(base, key, val) {
  // Append/merge a query param onto a URL string without a full URL parse,
  // so a preview URL with a trailing slash stays valid.
  const join = base.includes('?') ? '&' : '?';
  return `${base}${join}${key}=${val}`;
}

// The player snapshot we take at both ends of a sample: position proof from the
// game's own debug surface (optional — older builds without it still bench fine).
const PLAYER_PROBE = () => {
  const d = window.__WOW_DEBUG__;
  if (!d || typeof d.player !== 'function') return null;
  try {
    const p = d.player();
    return { x: p.x, z: p.z, moving: !!p.moving, anim: p.anim || '' };
  } catch { return null; }
};
const GAME_FPS_PROBE = () => {
  const d = window.__WOW_DEBUG__;
  if (!d || typeof d.state !== 'function') return null;
  try { return d.state().fps; } catch { return null; }
};

async function samplePage(browser, url, tag, opts, outDir, onSample) {
  const walk = !!(opts && opts.walk);
  // Fresh context per measurement so game state / JIT warmup never leaks across.
  const ctx = await browser.newContext({ viewport: { width: VP.width, height: VP.height } });
  const errors = [];
  // Patch rAF BEFORE any page script so every game frame is counted & timed.
  await ctx.addInitScript(() => {
    window.__fpsFrames = 0;
    window.__fpsTimes = [];
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) =>
      raf((t) => {
        window.__fpsFrames++;
        if (window.__fpsTimes.length < 20000) window.__fpsTimes.push(t);
        cb(t);
      });
  });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));

  const t0 = Date.now();
  await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(WARMUP);
  await page.mouse.click(640, 360); // dismiss the parchment boot card (audio gate)
  await page.waitForTimeout(500);

  if (walk) {
    // Real key events on the real target: Input.ts listens on window for
    // e.code === 'KeyW' and PlayerAvatar reads isDown('KeyW'). W alone is the
    // classic WALK (Shift is the run modifier), which is what we want to load.
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(SETTLE); // get past the accelerate-into-walk-cycle frames
  }

  // Sample window: frames + timestamps + player position at both ends.
  const a = await page.evaluate(() => ({
    f: window.__fpsFrames, t: performance.now(),
  }));
  const pA = await page.evaluate(PLAYER_PROBE);
  await page.waitForTimeout(Math.round(SEC * 1000));
  const b = await page.evaluate(() => ({
    f: window.__fpsFrames, t: performance.now(),
  }));
  const pB = await page.evaluate(PLAYER_PROBE);
  const gameFps = await page.evaluate(GAME_FPS_PROBE);

  // Frame-time distribution inside the sample window, computed in-page from the
  // timestamps the rAF patch recorded (mean fps alone hides hitches).
  const pcts = await page.evaluate(([t0ms, t1ms]) => {
    const T = (window.__fpsTimes || []).filter((t) => t >= t0ms && t <= t1ms);
    const d = [];
    for (let i = 1; i < T.length; i++) d.push(Math.max(0, T[i] - T[i - 1]));
    d.sort((x, y) => x - y);
    const at = (p) => (d.length ? d[Math.min(d.length - 1, Math.floor(p * (d.length - 1)))] : null);
    return { p50: at(0.5), p95: at(0.95), p99: at(0.99), worst: d.length ? d[d.length - 1] : null };
  }, [a.t, b.t]).catch(() => ({ p50: null, p95: null, p99: null, worst: null }));

  const dt = (b.t - a.t) / 1000;
  const frames = b.f - a.f;
  const fps = dt > 0 ? frames / dt : 0;

  await page.screenshot({ path: path.join(outDir, `fps_${tag}.png`) });
  const gpu = await page.evaluate(() => {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl');
    if (!gl) return { webgl: false };
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    return {
      webgl: true,
      renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
    };
  }).catch(() => ({ webgl: null }));

  if (walk) await page.keyboard.up('KeyW');
  await ctx.close();

  const r5 = (v) => (v == null ? null : Math.round(v * 10) / 10);
  const moved = (pA && pB) ? Math.hypot(pB.x - pA.x, pB.z - pA.z) : null;
  const res = {
    tag, url, walk,
    viewport: `${VP.width}x${VP.height}`,
    megapixels: Math.round((VP.width * VP.height) / 1e5) / 10,
    fps_per_mpix: dt > 0 && frames > 0
      ? Math.round((frames / dt / (VP.width * VP.height / 1e6)) * 10) / 10 : 0,
    frames, seconds: Math.round(dt * 100) / 100,
    fps: r5(fps),
    frame_ms: {
      p50: r5(pcts.p50), p95: r5(pcts.p95), p99: r5(pcts.p99), worst: r5(pcts.worst),
    },
    game_fps: gameFps,               // clamped >=10 by Game.ts — cross-reference only
    moved_m: moved == null ? null : Math.round(moved * 100) / 100,
    walk_unverified: walk ? (moved == null || moved < 0.5) : false,
    player_moving: pB ? pB.moving : null,
    player_anim: pB ? pB.anim : null,
    gpu,
    load_s: Math.round((Date.now() - t0) / 100) / 10,
    errors,
  };
  if (onSample) onSample(res);      // incremental telemetry flush (crash-safe numbers)
  return res;
}

(async () => {
  const t0 = Date.now();
  const browser = await chromium.launch({
    executablePath: '/usr/bin/chromium',
    headless: true,
    args: [
      '--no-sandbox', '--disable-dev-shm-usage',
      '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
      '--enable-webgl', '--ignore-gpu-blocklist',
    ],
  });

  const samples = {};
  const perfUrl = withQuery(URL_, 'perf', PERF);
  // Flush telemetry after EVERY sample so a truncated run keeps real numbers.
  const flush = () => {
    const done = Object.values(samples);
    const arr = done.map((r) => r.errors.map((e) => `${r.tag}: ${e}`)).flat();
    const partial = {
      scenario: 'fps_bench', partial: true, fps_seconds: SEC, gpu: (done[0] || {}).gpu || null,
      n_samples: done.length, samples, errors: arr,
      duration_s: Math.round((Date.now() - t0) / 100) / 10,
    };
    fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(partial, null, 2));
  };

  const plan = [];
  if (DO_IDLE) plan.push(['idle_default', URL_, { walk: false }]);
  if (DO_IDLE) plan.push(['idle_perf', perfUrl, { walk: false }]);
  if (DO_WALK) plan.push(['walk_default', URL_, { walk: true }]);
  if (DO_WALK) plan.push(['walk_perf', perfUrl, { walk: true }]);

  for (const [tag, url, opts] of plan) {
    samples[tag] = await samplePage(browser, url, tag, opts, OUT, flush);
    flush();
  }
  await browser.close();

  const done = Object.values(samples);
  const noErrors = done.every((r) => r.errors.length === 0);
  const anyFrames = done.every((r) => r.frames > 10);
  const walkedOk = !DO_WALK || done.filter((r) => r.walk).every((r) => !r.walk_unverified);
  const worst = done.length ? Math.min(...done.map((r) => r.fps)) : 0;
  const d = (k1, k2) => (samples[k1] && samples[k2]
    ? Math.round((samples[k2].fps - samples[k1].fps) * 10) / 10 : null);

  const summary = {
    scenario: 'fps_bench',
    ok: noErrors && anyFrames && walkedOk && done.length === plan.length,
    fps_seconds: SEC,
    viewport: `${VP.width}x${VP.height}`,
    merge_gate: { threshold_fps: GATE, worst_sample_fps: worst, pass: worst >= GATE },
    // Headline numbers the merge decision is made on:
    idle_default_fps: (samples.idle_default || {}).fps,
    idle_perf_fps: (samples.idle_perf || {}).fps,
    walk_default_fps: (samples.walk_default || {}).fps,
    walk_perf_fps: (samples.walk_perf || {}).fps,
    perf_delta_idle: d('idle_default', 'idle_perf'),
    perf_delta_walk: d('walk_default', 'walk_perf'),
    walk_load_delta: d('idle_default', 'walk_default'),
    walk_unverified: done.filter((r) => r.walk_unverified).map((r) => r.tag),
    gpu: (done[0] || {}).gpu || null,
    samples,
    errors: done.flatMap((r) => r.errors.map((e) => `${r.tag}: ${e}`)),
    duration_s: Math.round((Date.now() - t0) / 100) / 10,
  };
  fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary));
  process.exit(summary.ok ? 0 : 1);
})().catch((e) => {
  const msg = { scenario: 'fps_bench', ok: false, error: String((e && e.stack) || e) };
  try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(msg, null, 2)); } catch { /* ignore */ }
  console.log(JSON.stringify(msg));
  process.exit(1);
});
