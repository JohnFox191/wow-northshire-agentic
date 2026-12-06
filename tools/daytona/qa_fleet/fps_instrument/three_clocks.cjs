// three_clocks.cjs — THREE CLOCKS, ONE WINDOW + the falsifiable sensitivity arms.
// ---------------------------------------------------------------------------
// qa3-fps-instrument audit (measurements 2 + 3), one sandbox, three named arms
// at the Abbey plaza pose (abbey_fps-identical boot/park/settle, CSS 1280x720):
//
//   adaptive_default   no ?tier — the fleet's GATE arm (live governor)
//   nodress_formaProps ?nodress=formaProps — same arm + the World.ts:190-204
//                      dressing seam OFF (proven via window.__NODRESS mirror)
//   minimal_quarter    ?tier=minimal&scale=0.2 — governor frozen, backing store
//                      forced to ~a quarter of the adaptive 0.15 Mpix (256x144)
//
// In ONE sampling window per arm we record, per frame:
//   (a) rAF-timestamp deltas  — what the fleet's fps/p50/p95 actually measure;
//   (b) per-rAF-callback wall work (performance.now around the whole callback,
//       which is the game's entire loop body) + the game governor's own
//       quality.fps read — the game's self-clock;
//   (c) wall time INSIDE renderer.render() (instance wrapper) — draw-submission
//       cost — plus EXT_disjoint_timer_query_webgl2 availability (reported).
// If (a) ~ 200 ms while (b)+(c) are much smaller, the cap is the frame supply.
// Per-frame deltas ARE KEPT here (the abbey_fps telemetry kept only percentiles).
//
// Contract: node three_clocks.cjs <URL> <OUT_DIR> -> ONE JSON line + telemetry.json
// Tunables (env): TC_ADAPT_WIN=30 TC_QUARTER_WIN=20 TC_SETTLE_MS=60000
//                 TC_READY_MS=60000 TC_PARK_MS=2200
// ---------------------------------------------------------------------------
'use strict';
const fs = require('fs');
const path = require('path');
const { chromium } = (() => {
  for (const m of ['playwright-core', '/app/node_modules/playwright-core', '/usr/local/lib/node_modules/playwright-core']) {
    try { return require(m); } catch (e) { /* next */ }
  }
  throw new Error('playwright-core not resolvable');
})();

const URL_ = process.argv[2] || 'http://127.0.0.1:4173/';
const OUT = process.argv[3] || '/app/artifacts';
fs.mkdirSync(OUT, { recursive: true });
const W = 1280, H = 720;
const ADAPT_WIN = parseFloat(process.env.TC_ADAPT_WIN || '30') || 30;
const QUA_WIN = parseFloat(process.env.TC_QUARTER_WIN || '20') || 20;
const SETTLE_MS = parseInt(process.env.TC_SETTLE_MS || '60000', 10) || 60000;
const READY_MS = parseInt(process.env.TC_READY_MS || '60000', 10) || 60000;
const PARK_MS = parseInt(process.env.TC_PARK_MS || '2200', 10) || 2200;
const r1 = (v) => (v == null ? null : Math.round(v * 10) / 10);
const withQuery = (base, qs) => (qs ? base + (base.includes('?') ? '&' : '?') + qs : base);

// Same hook as the fleet's, PLUS per-callback work time + perf.now deltas.
const RAF = () => {
  window.__plF = 0; window.__plD = []; window.__plW = []; window.__plP = [];
  const raf = window.requestAnimationFrame.bind(window);
  let prev = 0, prevP = 0;
  window.requestAnimationFrame = (cb) => raf((t) => {
    const p0 = performance.now();
    if (prev) window.__plD.push(t - prev);
    if (prevP) window.__plP.push(p0 - prevP);
    prev = t; prevP = p0; window.__plF++;
    try { cb(t); } finally {
      window.__plW.push(performance.now() - p0);
      if (window.__plD.length > 40000) { window.__plD.shift(); window.__plW.shift(); window.__plP.shift(); }
    }
  });
};
// Clock (c): time around the actual render call + GL capability probe.
const RENDER_HOOK = () => {
  window.__plR = [];
  const g = window.__game; const gl = g.renderer.getContext();
  const orig = g.renderer.render.bind(g.renderer);
  g.renderer.render = function (scene, camera) {
    const a = performance.now(); orig(scene, camera); window.__plR.push(performance.now() - a);
    if (window.__plR.length > 20000) window.__plR.shift();
  };
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  window.__plGL = {
    webgl2: (typeof WebGL2RenderingContext !== 'undefined') && (gl instanceof WebGL2RenderingContext),
    unmasked_renderer: dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)).slice(0, 160) : null,
    timer_query_webgl2: !!gl.getExtension('EXT_disjoint_timer_query_webgl2'),
    ext_count: (gl.getSupportedExtensions() || []).length,
  };
};
const QPROBE = () => {
  const g = window.__game, d = window.__WOW_DEBUG__;
  let st = null; try { st = d && typeof d.state === 'function' ? d.state() : null; } catch (e) { /* */ }
  const runtimeQ = g && g.quality ? g.quality : null;
  const c = document.querySelector('#game');
  const derived = c && window.innerWidth ? Math.round((c.width / window.innerWidth) * 100) / 100 : null;
  const m = c ? /(\d+)x(\d+)/.exec(c.width + 'x' + c.height) : null;
  return {
    tier: runtimeQ ? runtimeQ.tier : null, governor_fps: runtimeQ ? runtimeQ.fps : null,
    render_scale: derived, render_scale_declared: g && g.renderScale != null ? g.renderScale : null,
    tier_lock: g && g.tierLock != null ? g.tierLock : null,
    phase: st ? st.phase : null,
    nodress_mirror: Array.isArray(window.__NODRESS) ? window.__NODRESS.join(',') : null,
    css_px: c ? `${window.innerWidth}x${window.innerHeight}` : null,
    canvas_px: c ? `${c.width}x${c.height}` : null,
    effective_mpix: m ? Math.round((+m[1] * +m[2]) / 1e6 * 100) / 100 : null,
  };
};
const CENSUS = () => {
  try {
    const c = window.__PERF_CENSUS__;
    if (!c) return { present: false, why: 'no __PERF_CENSUS__ at this SHA' };
    const raw = typeof c === 'function' ? c() : c;
    return { present: true,
      scene_total: raw.SCENE_TOTAL ? { draws: raw.SCENE_TOTAL.draws, tris_k: Math.round(raw.SCENE_TOTAL.tris / 100) / 10 } : null,
      last_frame_calls: raw.lastFrameCalls,
      last_frame_tris_k: raw.lastFrameTris != null ? Math.round(raw.lastFrameTris / 100) / 10 : null };
  } catch (e) { return { present: false, why: 'census threw: ' + String(e).slice(0, 120) }; }
};

function stats(arr, round) {
  if (!Array.isArray(arr) || arr.length < 3) return null;
  const s = arr.slice().sort((a, b) => a - b);
  const q = (p) => s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))];
  const r = round || ((v) => Math.round(v * 10) / 10);
  return { n: s.length, min_ms: r(s[0]), p50_ms: r(q(0.5)), p95_ms: r(q(0.95)), max_ms: r(s[s.length - 1]),
    mean_ms: r(s.reduce((a, b) => a + b, 0) / s.length) };
}
function histogram(arr) {
  const B = [[0, 10], [10, 16.7], [16.7, 20], [20, 33.4], [33.4, 60], [60, 100], [100, 182.9],
    [182.9, 199.9], [199.9, 217], [217, 300], [300, 600], [600, Infinity]];
  const out = {};
  for (const [lo, hi] of B) out[`${lo}-${hi}`] = (arr || []).filter((x) => x >= lo && x < hi).length;
  return out;
}

let __browser = null;
const t0 = Date.now();
const results = {};
const flush = () => fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(
  { scenario: 'three_clocks', partial: true, arms: results, url: URL_, clock_utc: new Date().toISOString() }, null, 2));

async function openArm(name, query, locked) {
  const ctx = await __browser.newContext({ viewport: { width: W, height: H } });
  await ctx.addInitScript(RAF);
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
  const url = withQuery(URL_, query);
  try {
    await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
    await page.waitForTimeout(2200);
    try { const btn = await page.$('#boot-card .boot-go'); if (btn) await btn.click({ timeout: 4000 }); else await page.mouse.click(640, 360); }
    catch (e) { await page.mouse.click(640, 360).catch(() => { /* */ }); }
    const tR = Date.now(); let q = null;
    while (Date.now() - tR < READY_MS) {
      q = await page.evaluate(QPROBE).catch(() => null);
      if (q && q.phase === 'play') break;
      await page.waitForTimeout(400);
    }
    if (!q || q.phase !== 'play') return { ctx, failed: `never reached phase:play within ${READY_MS} ms`, url, errors };
    await page.evaluate(() => {
      try { window.__WOW_DEBUG__.teleport(0, 22); } catch (e) { /* */ }
      try { window.__WOW_DEBUG__.aimAt(0, -2); } catch (e) { /* */ }
    }).catch(() => { /* */ });
    await page.waitForTimeout(PARK_MS);
    await page.evaluate(RENDER_HOOK);           // clock (c) starts HERE
    const timeline = [];
    let stable = 0, last = 'INIT', settleWall = null;
    const tS = Date.now();
    while (!locked && Date.now() - tS < SETTLE_MS) {
      const s = await page.evaluate(QPROBE).catch(() => null);
      const tier = s ? s.tier : null;
      if (tier !== last) { stable = 0; last = tier; } else { stable++; }
      timeline.push({ at_s: r1((Date.now() - tS) / 1000), tier, scale: s ? s.render_scale : null });
      if (stable >= 3 && tier != null) { settleWall = r1((Date.now() - tS) / 1000); break; }
      await page.waitForTimeout(1500);
    }
    if (locked) await page.waitForTimeout(3000);
    return { ctx, page, errors, url, q, timeline, settleWall };
  } catch (e) {
    return { ctx, failed: 'open threw: ' + String(e).slice(0, 160), url, errors };
  }
}

async function runArm(name, query, windowS, locked) {
  let run = null;
  try {
    run = await openArm(name, query, locked);
    if (run.failed) return Object.assign({ arm: name }, run);
    const a = await run.page.evaluate(() => ({ f: window.__plF, t: performance.now(),
      d: window.__plD.length, w: window.__plW.length, r: window.__plR.length }));
    await run.page.waitForTimeout(Math.round(windowS * 1000));
    const got = await run.page.evaluate(([ad, aw, ar]) => ({
      f: window.__plF, t: performance.now(),
      deltas: window.__plD.slice(ad), work: window.__plW.slice(aw),
      renders: window.__plR.slice(ar), perf: window.__plP.slice(ad), gl: window.__plGL,
    }), [a.d, a.w, a.r]);
    const wall = (got.t - a.t) / 1000;
    const q = await run.page.evaluate(QPROBE).catch(() => null);
    const census = await run.page.evaluate(CENSUS).catch(() => null);
    await run.page.screenshot({ path: path.join(OUT, `arm_${name}.jpg`), type: 'jpeg', quality: 85 });
    const deltas = got.deltas;
    return {
      arm: name, url: run.url, window_s: r1(wall),
      game_frames: got.f - a.f, fps_wall: r1((got.f - a.f) / wall),
      settle_wall_s: run.settleWall, tier_timeline_tail: run.timeline.slice(-8),
      q: q, census: census, gl: got.gl, errors: run.errors,
      clock_a_raf: { stats: stats(deltas), histogram_ms: histogram(deltas),
        deltas_ms: deltas.map((x) => r1(x)).slice(0, 6000) },
      clock_a_perfnow: stats(got.perf),
      clock_b_callback_work: Object.assign(stats(got.work), { sum_ms: r1(got.work.reduce((x, y) => x + y, 0)) }),
      clock_b_governor_fps: q ? q.governor_fps : null,
      clock_c_render_wall: Object.assign(stats(got.renders), { sum_ms: r1(got.renders.reduce((x, y) => x + y, 0)) }),
      bookkeeping: { raf_callbacks_in_window: deltas.length, game_frames: got.f - a.f,
        render_calls_in_window: got.renders.length },
    };
  } finally { if (run && run.ctx) await run.ctx.close().catch(() => { /* */ }); }
}

(async () => {
  __browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_BIN || '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  results.adaptive_default = await runArm('adaptive_default', null, ADAPT_WIN, false); flush();
  results.nodress_formaProps = await runArm('nodress_formaProps', 'nodress=formaProps', ADAPT_WIN, false); flush();
  results.minimal_quarter = await runArm('minimal_quarter', 'tier=minimal&scale=0.2', QUA_WIN, true); flush();

  const p50of = (a) => (a && a.clock_a_raf && a.clock_a_raf.stats ? a.clock_a_raf.stats.p50_ms : null);
  const D = results.adaptive_default, N = results.nodress_formaProps, Q = results.minimal_quarter;
  const summary = {
    scenario: 'three_clocks',
    ok: [D, N, Q].every((a) => a.clock_a_raf && a.clock_a_raf.stats && a.clock_a_raf.stats.n >= 30 && a.clock_c_render_wall),
    protocol: 'qa-fleet/1 launch args; three named arms at the Abbey plaza pose; three clocks in one window; per-frame deltas KEPT',
    basis: `CSS ${W}x${H}, Daytona SwiftShader sandbox, one context per arm, windows ${ADAPT_WIN}/${ADAPT_WIN}/${QUA_WIN} s`,
    pose: 'teleport(0,22) aimAt(0,-2) — abbey_plaza hero view (abbey_fps-identical)',
    url: URL_, clock_utc: new Date().toISOString(), duration_s: r1((Date.now() - t0) / 1000),
    sensitivity: {
      nodress_vs_default: { p50_ms_delta: (p50of(N) != null && p50of(D) != null) ? r1(p50of(N) - p50of(D)) : null,
        fps_delta: (N.fps_wall != null && D.fps_wall != null) ? r1(N.fps_wall - D.fps_wall) : null,
        tris_k_delta: (N.census && N.census.present && D.census && D.census.present)
          ? r1(N.census.last_frame_tris_k - D.census.last_frame_tris_k) : null },
      quarter_vs_default: { p50_ms_delta: (p50of(Q) != null && p50of(D) != null) ? r1(p50of(Q) - p50of(D)) : null,
        fps_delta: (Q.fps_wall != null && D.fps_wall != null) ? r1(Q.fps_wall - D.fps_wall) : null,
        mpix_default: D.q ? D.q.effective_mpix : null, mpix_quarter: Q.q ? Q.q.effective_mpix : null },
    },
    arms: results,
  };
  fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary));
  process.exitCode = summary.ok ? 0 : 1;
})().catch((e) => {
  const msg = { scenario: 'three_clocks', ok: false, error: String((e && e.stack) || e) };
  try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(msg, null, 2)); } catch (e2) { /* */ }
  console.log(JSON.stringify(msg));
  process.exitCode = 1;
}).finally(async () => { if (__browser) { try { await __browser.close(); } catch (e) { /* */ } } });
