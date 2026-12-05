// perf_tiers.cjs — three-way quality-tier benchmark (extends fps_bench).
// ---------------------------------------------------------------------------
// fps_bench answers "is it fast enough". This answers the follow-up the merge
// review always asks: "does the perf knob actually do anything, and at what
// cost?" It walks THREE URLs through the SAME procedure:
//
//   /              the URL the pipeline hands us
//   /?perf=1       v0.1's documented perf flag (Game.ts forces the 'low' tier;
//                  World.ts also drops the render scale to 0.85)
//   /?quality=low  probed, because a reviewer asked whether such a knob exists.
//                  Game.ts only reads perf / aa / headless — if the tier does
//                  NOT change, that is recorded as `param_unrecognized` rather
//                  than being quietly dropped.
//
// Per URL, on a FRESH browser context (no JIT/state bleed between tiers):
//   load -> dismiss boot card -> wait RT.phase === 'play'
//        -> read quality snapshot -> sample IDLE for PT_IDLE s (default 15)
//        -> hold W (classic walk) for PT_WALK s (default 10), sampling
//        -> read the quality snapshot again + shoot perf_<tier>.jpg
//
// Reported per sample: rAF-counted fps, frame_ms p50/p95/p99/worst, frames,
// seconds, moved_m (proof the walk sample was really a walk), the renderer
// string, megapixels and fps_per_mpix, plus the tier the governor ended on —
// which on SwiftShader is the interesting part: the governor steps
// full -> low at avg<10 and low -> minimal at avg<5, all on its own.
//
// HONESTY NOTES:
//  * __WOW_DEBUG__.state().fps is the game's own 60-frame average and Game.ts
//    clamps dt at 0.1 s, so it can never print below 10. It is carried as
//    `game_fps` for cross-reference only; the rAF count is the ground truth.
//  * A walk sample that moved < 0.5 m is an idle number wearing a walk label:
//    it is flagged `walk_unverified`, not hidden.
//
// Contract: node perf_tiers.cjs <URL> <OUT_DIR> -> ONE JSON line, nonzero exit
// on failure, artifacts under OUT_DIR. telemetry.json is rewritten after every
// tier so a run truncated by the fleet timeout still reports real numbers.
//
// Tunables (matrix `env`): PT_IDLE=15  PT_WALK=10  PT_WARMUP=2500
//   PT_READY_MS=30000  PT_TIER3=1 (set 0 to skip /?quality=low)
//   PT_GATE=10 (fps threshold reported, same as fps_bench's merge gate)
// ---------------------------------------------------------------------------
const { chromium } = require('playwright-core');
const fs = require('fs');
const path = require('path');

const URL_ = process.argv[2] || 'http://127.0.0.1:4173/';
const OUT = process.argv[3] || '/app/artifacts';
fs.mkdirSync(OUT, { recursive: true });

const W = parseInt((process.env.PT_VIEWPORT || '1280x720').split('x')[0], 10) || 1280;
const H = parseInt((process.env.PT_VIEWPORT || '1280x720').split('x')[1], 10) || 720;
const IDLE_S = parseFloat(process.env.PT_IDLE || '15') || 15;
const WALK_S = parseFloat(process.env.PT_WALK || '10') || 10;
const WARMUP = parseInt(process.env.PT_WARMUP || '2500', 10) || 2500;
const READY_MS = parseInt(process.env.PT_READY_MS || '30000', 10) || 30000;
const SETTLE = parseInt(process.env.PT_SETTLE || '1500', 10) || 1500;
const GATE = parseFloat(process.env.PT_GATE || '10') || 10;
const DO_TIER3 = process.env.PT_TIER3 !== '0';

function withQuery(base, qs) {
  if (!qs) return base;
  return base + (base.includes('?') ? '&' : '?') + qs;
}
const r1 = (v) => (v == null ? null : Math.round(v * 10) / 10);

// rAF counter installed BEFORE any page script, exactly like fps_bench.
const RAF_PATCH = () => {
  window.__ptFrames = 0;
  window.__ptTimes = [];
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf((t) => {
    window.__ptFrames++;
    if (window.__ptTimes.length < 30000) window.__ptTimes.push(t);
    cb(t);
  });
};

// The full quality/perf surface, tolerant of __WOW_DEBUG__ being an object
// (v0.1) or a function (a surface some later build could expose).
const QUALITY_PROBE = () => {
  const g = window.__game;
  const d = window.__WOW_DEBUG__;
  const st = (() => {
    try { if (d && typeof d.state === 'function') return d.state(); } catch { /* partial */ }
    try { if (typeof d === 'function') return d(); } catch { /* not callable */ }
    return null;
  })();
  const q = g && g.quality ? g.quality : (st && st.quality ? st.quality : null);
  return {
    has_game: !!g,
    tier: q ? q.tier : null,
    grass: q ? q.grass : null,
    low_fx: q ? q.lowFx : null,
    game_fps: q ? q.fps : (st && st.fps != null ? st.fps : null),
    render_scale: g ? (g.renderScale != null ? g.renderScale : null) : null,
    game_perf_flag: g ? !!g.perf : null,
    game_aa_flag: g ? !!g.aa : null,
    game_headless_flag: g ? !!g.headless : null,
    phase: st ? st.phase : null,
    // canvas backing store is the governor's viewport scale made visible
    canvas_px: (() => { const c = document.querySelector('#game'); return c ? `${c.width}x${c.height}` : null; })(),
    camera_far: (g && g.camera) ? g.camera.far : null,
    debug_quality_from_state: st && st.quality ? st.quality : null,
  };
};
const PLAYER_PROBE = () => {
  const d = window.__WOW_DEBUG__;
  if (!d || typeof d.player !== 'function') return null;
  try { const p = d.player(); return { x: p.x, z: p.z, moving: !!p.moving, anim: p.anim || '' }; }
  catch { return null; }
};

// One timed window: frames, fps, frame-time percentiles, distance travelled.
async function measure(page, seconds) {
  const a = await page.evaluate(() => ({ f: window.__ptFrames, t: performance.now() }));
  const pA = await page.evaluate(PLAYER_PROBE);
  await page.waitForTimeout(Math.round(seconds * 1000));
  const b = await page.evaluate(() => ({ f: window.__ptFrames, t: performance.now() }));
  const pB = await page.evaluate(PLAYER_PROBE);
  const pct = await page.evaluate(([t0, t1]) => {
    const T = (window.__ptTimes || []).filter((t) => t >= t0 && t <= t1);
    const d = [];
    for (let i = 1; i < T.length; i++) d.push(Math.max(0, T[i] - T[i - 1]));
    d.sort((x, y) => x - y);
    const at = (p) => (d.length ? d[Math.min(d.length - 1, Math.floor(p * (d.length - 1)))] : null);
    return { p50: at(0.5), p95: at(0.95), p99: at(0.99), worst: d.length ? d[d.length - 1] : null, n: d.length };
  }, [a.t, b.t]).catch(() => ({ p50: null, p95: null, p99: null, worst: null, n: 0 }));

  const dt = (b.t - a.t) / 1000;
  const frames = b.f - a.f;
  const fps = dt > 0 ? frames / dt : 0;
  const mpix = (W * H) / 1e6;
  const moved = (pA && pB) ? Math.hypot(pB.x - pA.x, pB.z - pA.z) : null;
  return {
    seconds: r1(dt), frames, fps: r1(fps),
    fps_per_mpix: frames > 0 && dt > 0 ? r1(fps / mpix) : 0,
    frame_ms: { p50: r1(pct.p50), p95: r1(pct.p95), p99: r1(pct.p99), worst: r1(pct.worst), n_frames_timed: pct.n },
    moved_m: moved == null ? null : Math.round(moved * 100) / 100,
    player_moving: pB ? pB.moving : null,
    player_anim: pB ? pB.anim : null,
  };
}

async function runTier(browser, url, tag, shot, outDir, onTier) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H } });
  await ctx.addInitScript(RAF_PATCH);
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));

  const t0 = Date.now();
  await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(WARMUP);
  await page.mouse.click(640, 360);           // dismiss the parchment boot card
  // Quality right after dismiss: the governor needs a 30-sample window AND an
  // 8 s grace before it steps down, so this is the "as configured" tier, and the
  // later reads are the "as the governor left it" tier.
  const atBoot = await page.evaluate(QUALITY_PROBE);
  const r0 = Date.now();
  let phase = atBoot.phase;
  while (phase !== 'play' && Date.now() - r0 < READY_MS) {
    phase = (await page.evaluate(QUALITY_PROBE).catch(() => null) || {}).phase;
    await page.waitForTimeout(400);
  }

  const idle = await measure(page, IDLE_S);
  const afterIdle = await page.evaluate(QUALITY_PROBE).catch(() => null);
  await page.screenshot({ path: path.join(outDir, shot), type: 'jpeg', quality: 88 });

  await page.keyboard.down('KeyW');
  await page.waitForTimeout(SETTLE);
  const walk = await measure(page, WALK_S);
  await page.keyboard.up('KeyW');
  const afterWalk = await page.evaluate(QUALITY_PROBE).catch(() => null);
  await page.screenshot({ path: path.join(outDir, `perf_${tag}_walk.jpg`), type: 'jpeg', quality: 88 });

  const gpu = await page.evaluate(() => {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl');
    if (!gl) return { webgl: false };
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    return { webgl: true, renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) };
  }).catch(() => ({ webgl: null }));
  const canvasPx = await page.evaluate(() => { const c = document.querySelector('#game'); return c ? { w: c.width, h: c.height } : null; }).catch(() => null);

  await ctx.close();
  const res = {
    tag, url, shot,
    viewport: `${W}x${H}`, megapixels: Math.round(((W * H) / 1e6) * 100) / 100,
    quality_at_boot: atBoot, quality_after_idle: afterIdle, quality_after_walk: afterWalk,
    tier_at_boot: atBoot.tier, tier_after_walk: afterWalk ? afterWalk.tier : null,
    governor_stepped_during_run: !!(afterWalk && atBoot.tier && afterWalk.tier && afterWalk.tier !== atBoot.tier),
    idle, walk,
    // A walk sample that did not travel is not a walk sample.
    walk_unverified: walk.moved_m == null || walk.moved_m < 0.5,
    gpu, canvas_px_final: canvasPx ? `${canvasPx.w}x${canvasPx.h}` : null,
    load_s: Math.round((Date.now() - t0) / 100) / 10,
    errors,
  };
  if (onTier) onTier(res);
  return res;
}

(async () => {
  const t0 = Date.now();
  const browser = await chromium.launch({
    executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle',
      '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
      '--enable-webgl', '--ignore-gpu-blocklist'],
  });

  const plan = [
    { tag: 'default', url: URL_, shot: 'perf_default.jpg', qs: null },
    { tag: 'perf1', url: withQuery(URL_, 'perf=1'), shot: 'perf_perf1.jpg', qs: 'perf=1' },
  ];
  if (DO_TIER3) plan.push({ tag: 'quality_low', url: withQuery(URL_, 'quality=low'), shot: 'perf_quality_low.jpg', qs: 'quality=low' });

  const tiers = {};
  const flush = () => {
    const done = Object.values(tiers);
    fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify({
      scenario: 'perf_tiers', partial: true, idle_seconds: IDLE_S, walk_seconds: WALK_S,
      viewport: `${W}x${H}`, n_tiers: done.length, tiers,
      errors: done.flatMap((r) => r.errors.map((e) => `${r.tag}: ${e}`)),
      duration_s: Math.round((Date.now() - t0) / 100) / 10,
    }, null, 2));
  };
  for (const t of plan) {
    try {
      tiers[t.tag] = await runTier(browser, t.url, t.tag, t.shot, OUT, flush);
    } catch (e) {
      tiers[t.tag] = { tag: t.tag, url: t.url, failed: String((e && e.message) || e), errors: [] };
    }
    flush();
  }
  await browser.close();

  const done = Object.values(tiers).filter((r) => !r.failed);
  const allFrames = done.length === plan.length && done.every((r) => r.idle.frames > 10 && r.walk.frames > 10);
  const noErrors = done.every((r) => r.errors.length === 0);
  // Did the knob do anything? Compare against the default tier's as-booted state.
  const base = tiers.default && !tiers.default.failed ? tiers.default : null;
  const effect = (tag) => {
    const t = tiers[tag];
    if (!t || t.failed || !base) return null;
    const b = base.quality_at_boot || {}, q = t.quality_at_boot || {};
    return {
      tier_at_boot: q.tier, base_tier_at_boot: b.tier,
      tier_differs_from_default: q.tier !== b.tier,
      render_scale: q.render_scale, base_render_scale: b.render_scale,
      canvas_px: t.canvas_px_final, base_canvas_px: base.canvas_px_final,
      game_perf_flag: q.game_perf_flag, base_game_perf_flag: b.game_perf_flag,
      // the honest verdict: the flag is only "recognized" if the game's own
      // config object or the resulting buffer/tier actually moved
      param_recognized: !!(q.game_perf_flag === true || (q.tier && q.tier !== b.tier) || (q.render_scale != null && b.render_scale != null && q.render_scale !== b.render_scale)),
      fps_delta_idle: base.idle.fps != null && t.idle.fps != null ? r1(t.idle.fps - base.idle.fps) : null,
      fps_delta_walk: base.walk.fps != null && t.walk.fps != null ? r1(t.walk.fps - base.walk.fps) : null,
    };
  };
  const worstIdle = done.length ? Math.min(...done.map((r) => r.idle.fps)) : 0;
  const worstWalk = done.length ? Math.min(...done.map((r) => r.walk.fps)) : 0;

  const summary = {
    scenario: 'perf_tiers',
    // PASS as scoped by the task: every sample produced frames (and clean pages).
    ok: allFrames && noErrors,
    gates: { all_samples_produce_frames: allFrames, no_page_errors: noErrors, tiers_completed: done.length, tiers_planned: plan.length },
    url: URL_, viewport: `${W}x${H}`, megapixels: Math.round(((W * H) / 1e6) * 100) / 100,
    idle_seconds: IDLE_S, walk_seconds: WALK_S,
    merge_gate: { threshold_fps: GATE, worst_idle_fps: r1(worstIdle), worst_walk_fps: r1(worstWalk), pass: worstIdle >= GATE && worstWalk >= GATE },
    gpu: (done[0] || {}).gpu || null,
    headline: done.map((r) => ({
      tier: r.tag, url: r.url, configured_tier: r.tier_at_boot, tier_after_walk: r.tier_after_walk,
      governor_stepped: r.governor_stepped_during_run,
      idle_fps: r.idle.fps, idle_fps_per_mpix: r.idle.fps_per_mpix,
      walk_fps: r.walk.fps, walk_fps_per_mpix: r.walk.fps_per_mpix,
      walk_moved_m: r.walk.moved_m, walk_unverified: r.walk_unverified,
      idle_worst_ms: r.idle.frame_ms.worst, walk_worst_ms: r.walk.frame_ms.worst,
      canvas_px: r.canvas_px_final,
    })),
    param_effects: { 'perf=1': effect('perf1'), 'quality=low': effect('quality_low') },
    // Documented reality check: src/core/Game.ts reads exactly these three.
    params_the_game_reads: ['perf', 'aa', 'headless'],
    tiers,
    walk_unverified: done.filter((r) => r.walk_unverified).map((r) => r.tag),
    errors: done.flatMap((r) => r.errors.map((e) => `${r.tag}: ${e}`)),
    duration_s: Math.round((Date.now() - t0) / 100) / 10,
  };
  fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary));
  process.exit(summary.ok ? 0 : 1);
})().catch((e) => {
  const msg = { scenario: 'perf_tiers', ok: false, error: String((e && e.stack) || e) };
  try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(msg, null, 2)); } catch { /* ignore */ }
  console.log(JSON.stringify(msg));
  process.exit(1);
});
