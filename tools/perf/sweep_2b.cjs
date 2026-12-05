// sweep_2b.cjs — DAYTONA SwiftShader renderScale FLOOR sweep (Round 2b deliverable 1).
// ---------------------------------------------------------------------------
// The gate: >=10 fps AND <=5% frames >250 ms at CSS 1280x720 with adaptive scaling.
// Round 2 settled the scene is fill-rate bound (rendering-off ~59 fps) and pixel count is
// the dominant lever, so this sweeps the governor's renderScale FLOOR and reports, per floor,
// the HONEST wall-clock rAF frame profile the merge decision is made on:
//
//   fps            frames / elapsed seconds          (rAF-counted, never Game.ts's clamped 1/dt)
//   p50 / p95 / worst frame ms                        (hitch profile)
//   pctOver250     % frames > 250 ms                   (the pacing sub-gate)
//   effectiveMpx   renderer.domElement.width*height    (the ACTUAL buffer SwiftShader rasterises)
//   lastFrameCalls renderer.info.render.calls          (per-frame draw cost — cite this, not scene-total)
//
// Basis: tier is LOCKED to minimal (?tier=minimal) so dressing/far-plane sit at the settled floor
// config and the ONLY thing varying between rows is the pixel budget (?scale=FLOOR). The CSS
// window stays 1280x720 — this shrinks the internal buffer, NOT the window (a Director-gate call).
// The ?scale=<0..1> override and its governor-freeze live in src/core/Game.ts (perf lane).
//
// The renderScale=1.0 native row is ALWAYS measured first and published unsoftened.
//
// Contract (identical to every scenario in this pipeline):
//   node sweep_2b.cjs <URL> <OUT_DIR>
// env: FLOORS csv (default "0.55,0.45,0.40,0.33"), POSES csv, SAMPLES (default 2), SEC (default 12)
//   TIER (default "minimal"), BASELINE=1 also sample the shipped adaptive (no tier/scale) path.
// RUNTIME DEPENDENCY (Director fleet post-mortem, 2026-12-05): this scenario cannot run
// from a warm snapshot that lacks playwright-core — MODULE_NOT_FOUND's bare NAME read as a
// game defect; the real cause was a skipped install step, which is load-bearing. The guard
// below turns that crash into a self-explanatory artifact instead of a mystery stack.
let chromium;
try { ({ chromium } = require('playwright-core')); } catch (e) {
  console.log(JSON.stringify({ scenario: 'sweep_2b', ok: false, error: 'playwright-core is not resolvable (' + String((e && e.message) || e) + ') — cannot run from a snapshot that lacks it; run the install step or set NODE_PATH=/usr/local/lib/node_modules. NOT a game failure.' }));
  process.exit(2);
}
const fs = require('fs');
const path = require('path');

const URL_ = process.argv[2] || 'http://127.0.0.1:4173/';
const OUT = process.argv[3] || '/app/artifacts';
fs.mkdirSync(OUT, { recursive: true });

const FLOORS = (process.env.FLOORS || '0.55,0.45,0.40,0.33').split(',').map((s) => parseFloat(s)).filter((n) => n > 0 && n <= 1);
const TIER = (process.env.TIER || 'minimal').toLowerCase();
const SAMPLES = parseInt(process.env.SAMPLES || '2', 10) || 2;
const SEC = parseFloat(process.env.SEC || '12') || 12;
const WARMUP = parseInt(process.env.WARMUP || '3000', 10) || 3000;
const SETTLE = parseInt(process.env.SETTLE || '3000', 10) || 3000;
const GATE = parseFloat(process.env.FPS_GATE || '10') || 10;
const PACING = parseFloat(process.env.PACING_MS || '250') || 250;
const DO_BASELINE = process.env.BASELINE === '1';
const VP = { width: 1280, height: 720 };

// 6 canonical gate poses (src/data/layout.ts). A subset is selectable via POSES=csv.
const POSES = [
  { name: 'abbey_exterior', x: 0, z: 34, look: [0, -10] },
  { name: 'vineyard',       x: 78, z: 52, look: [68, 42] },
  { name: 'open_field',     x: 2, z: -44, look: [2, -64] },
  { name: 'mine_portal',    x: 8, z: -90, look: [8, -96] },
  { name: 'spawn_vista',    x: -12, z: 52, look: [0, 0] },
  { name: 'mine_chamber',   x: 8, z: -124, look: [8, -130] },
];
const WANT = (process.env.POSES || 'abbey_exterior,open_field').split(',').map((s) => s.trim());
const ACTIVE = POSES.filter((p) => WANT.includes(p.name));

const withQuery = (b, k, v) => `${b}${b.includes('?') ? '&' : '?'}${k}=${v}`;
const BUILD = { sha: process.env.BUILD_SHA || 'unknown', class: process.env.BUILD_CLASS || 'branch build', sha_source: 'BUILD_SHA env (git stripped from sandbox tarball)', clock: 'wall-clock rAF from first frame; run UTC ' + new Date().toISOString() };

const INIT_SCRIPT = () => {
  window.__fpsTimes = [];
  window.__fpsFrames = 0;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf((t) => {
    window.__fpsFrames++;
    if (window.__fpsTimes.length < 100000) window.__fpsTimes.push(t);
    cb(t);
  });
  window.__probe = () => {
    const g = window.__game; if (!g || !g.renderer) return null;
    const de = g.renderer.domElement;
    const cen = window.__PERF_CENSUS__ ? window.__PERF_CENSUS__() : null;
    return {
      tier: g.quality ? g.quality.tier : null, renderScale: g.renderScale, tierLock: g.tierLock,
      bufW: de.width, bufH: de.height, cssW: window.innerWidth, cssH: window.innerHeight,
      lastFrameCalls: cen ? cen.lastFrameCalls : (g.renderer.info.render.calls || 0),
      lastFrameTris: cen ? cen.lastFrameTris : (g.renderer.info.render.triangles || 0),
    };
  };
  // Honest frame-time distribution inside [t0ms, t1ms] from the raw rAF timestamps.
  window.__dist = ([t0, t1]) => {
    const T = (window.__fpsTimes || []).filter((t) => t >= t0 && t <= t1);
    const d = [];
    for (let i = 1; i < T.length; i++) d.push(Math.max(0, T[i] - T[i - 1]));
    const sorted = d.slice().sort((a, b) => a - b);
    const at = (p) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(p * (sorted.length - 1)))] : null);
    const over = d.filter((x) => x > (window.__PACING || 250)).length;
    return { n: d.length, p50: at(0.5), p95: at(0.95), p99: at(0.99), worst: sorted.length ? sorted[sorted.length - 1] : null, over, pctOver: d.length ? (over / d.length) * 100 : null };
  };
  window.__PACING = parseFloat(new URLSearchParams(location.search).get('_pacing') || '250');
  window.__WOW_DEBUG__ = window.__WOW_DEBUG__; // game installs its own; nothing needed here
};

async function newLoadedPage(browser, url) {
  const ctx = await browser.newContext({ viewport: VP });
  await ctx.addInitScript(INIT_SCRIPT);
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(WARMUP);
  await page.mouse.click(VP.width / 2, VP.height / 2); // dismiss the parchment boot card
  await page.waitForTimeout(500);
  return { ctx, page, errors };
}

async function sampleWindow(page) {
  const a = await page.evaluate(() => ({ f: window.__fpsFrames, t: performance.now() }));
  await page.waitForTimeout(Math.round(SEC * 1000));
  const b = await page.evaluate(() => ({ f: window.__fpsFrames, t: performance.now() }));
  const dist = await page.evaluate(([t0, t1]) => window.__dist([t0, t1]), [a.t, b.t]).catch(() => null);
  const probe = await page.evaluate(() => window.__probe());
  const dt = (b.t - a.t) / 1000;
  const fps = dt > 0 ? (b.f - a.f) / dt : 0;
  return { fps, dist, probe };
}

(async () => {
  const t0 = Date.now();
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });

  const r5 = (v) => (v == null ? null : Math.round(v * 10) / 10);
  const rows = [];
  const flush = () => fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify({
    scenario: 'sweep_2b', partial: true, basis: `tier=${TIER} wall-rAF`, gate_fps: GATE, pacing_ms: PACING,
    css: `${VP.width}x${VP.height}`, floors: FLOORS, poses: WANT, samples: SAMPLES, sec: SEC, rows,
    duration_s: Math.round((Date.now() - t0) / 100) / 10,
  }, null, 2));

  // The rows to measure: the 1.0 native control (always, first) + each candidate floor.
  const scales = [1.0, ...FLOORS];
  const gpuInfo = [];
  for (const sc of scales) {
    const url = withQuery(URL_, 'tier', TIER) + `&scale=${sc}`;
    const { ctx, page, errors } = await newLoadedPage(browser, url);
    gpuInfo.push(await page.evaluate(() => { const c = document.createElement('canvas'); const gl = c.getContext('webgl2') || c.getContext('webgl'); if (!gl) return null; const d = gl.getExtension('WEBGL_debug_renderer_info'); return d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); }).catch(() => null));
    for (const pose of ACTIVE) {
      await page.evaluate(([x, z]) => window.__WOW_DEBUG__ && window.__WOW_DEBUG__.teleport(x, z), [pose.x, pose.z]).catch(() => {});
      await page.evaluate(([x, z]) => window.__WOW_DEBUG__ && window.__WOW_DEBUG__.aimAt(x, z), pose.look).catch(() => {});
      await page.waitForTimeout(SETTLE); // let the follow-camera finish its lerp (B38 lesson)
      for (let s = 0; s < SAMPLES; s++) {
        const { fps, dist, probe } = await sampleWindow(page);
        const bufMpx = probe ? +(probe.bufW * probe.bufH / 1e6).toFixed(4) : null;
        rows.push({
          renderScale: sc, native: sc === 1.0, tier: probe ? probe.tier : TIER, scaleReadBack: probe ? probe.renderScale : null, pose: pose.name, sample: s + 1,
          fps: r5(fps), frame_ms: dist ? { p50: r5(dist.p50), p95: r5(dist.p95), p99: r5(dist.p99), worst: r5(dist.worst) } : null,
          pctFramesOver250: dist ? (dist.pctOver == null ? null : Math.round(dist.pctOver * 10) / 10) : null, framesOver250: dist ? dist.over : null, frames: dist ? dist.n : null,
          effectiveMpx: bufMpx, cssMpx: +(VP.width * VP.height / 1e6).toFixed(4), lastFrameCalls: probe ? probe.lastFrameCalls : null, lastFrameTris: probe ? probe.lastFrameTris : null,
          fps_per_Mpx: fps > 0 && bufMpx ? +(fps / bufMpx).toFixed(1) : null,
        });
        flush();
      }
    }
    // props-off lastFrameCalls seam (deliverable 5): reopen the SAME dense pose with props gone.
    await ctx.close();
  }

  // Shipped adaptive baseline (no tier/scale) for context — the governor live, settling to its floor.
  let baseline = null;
  if (DO_BASELINE) {
    const { ctx, page } = await newLoadedPage(browser, URL_);
    await page.evaluate(([x, z]) => window.__WOW_DEBUG__ && window.__WOW_DEBUG__.teleport(x, z), [ACTIVE[0].x, ACTIVE[0].z]).catch(() => {});
    await page.evaluate(([x, z]) => window.__WOW_DEBUG__ && window.__WOW_DEBUG__.aimAt(x, z), ACTIVE[0].look).catch(() => {});
    await page.waitForTimeout(SETTLE + 6000); // give the governor time to settle to its floor
    const { fps, dist, probe } = await sampleWindow(page);
    baseline = { fps: r5(fps), tier: probe ? probe.tier : null, scaleReadBack: probe ? probe.renderScale : null, effectiveMpx: probe ? +(probe.bufW * probe.bufH / 1e6).toFixed(4) : null, lastFrameCalls: probe ? probe.lastFrameCalls : null, frame_ms: dist ? { p50: r5(dist.p50), p95: r5(dist.p95), worst: r5(dist.worst) } : null, pctFramesOver250: dist ? Math.round((dist.pctOver || 0) * 10) / 10 : null };
    await ctx.close();
  }

  await browser.close();

  // Aggregate: worst (min) fps per floor across poses/samples = the per-floor gate number.
  const byFloor = {};
  for (const r of rows) {
    const k = r.renderScale;
    byFloor[k] = byFloor[k] || { worst_fps: Infinity, max_p95: -Infinity, max_pctOver250: -Infinity, min_fps_row: null, n: 0 };
    const b = byFloor[k];
    if (r.fps < b.worst_fps) { b.worst_fps = r.fps; b.min_fps_row = `${r.pose}#${r.sample}`; }
    if (r.frame_ms && r.frame_ms.p95 > b.max_p95) b.max_p95 = r.frame_ms.p95;
    if (r.pctFramesOver250 != null && r.pctFramesOver250 > b.max_pctOver250) b.max_pctOver250 = r.pctFramesOver250;
    b.n++;
  }
  for (const k of Object.keys(byFloor)) { const b = byFloor[k]; if (b.worst_fps === Infinity) b.worst_fps = null; else b.worst_fps = Math.round(b.worst_fps * 10) / 10; if (b.max_p95 === -Infinity) b.max_p95 = null; if (b.max_pctOver250 === -Infinity) b.max_pctOver250 = null; }

  const bestFloor = FLOORS.map((f) => [f, byFloor[f]]).filter(([, b]) => b && b.worst_fps != null).sort((a, b) => b[1].worst_fps - a[1].worst_fps)[0];
  const summary = {
    scenario: 'sweep_2b', build: BUILD, ok: rows.length > 0 && rows.every((r) => r.fps != null),
    basis: 'Daytona SwiftShader, tier=minimal LOCKED, wall-clock rAF, CSS 1280x720 (window fixed, buffer scaled)',
    gate: { threshold_fps: GATE, pacing: { pct_frames_over_ms: PACING, max_pct: 5 } },
    css_mpx: +(VP.width * VP.height / 1e6).toFixed(4), gpu: gpuInfo[0] || null,
    native_row: { renderScale: 1.0, worst_fps: byFloor['1'] ? byFloor['1'].worst_fps : null, max_p95: byFloor['1'] ? byFloor['1'].max_p95 : null },
    floors: byFloor, adaptive_baseline: baseline,
    best_floor: bestFloor ? { renderScale: bestFloor[0], worst_fps: bestFloor[1].worst_fps, passes_fps: bestFloor[1].worst_fps >= GATE, passes_pacing: bestFloor[1].max_pctOver250 != null && bestFloor[1].max_pctOver250 <= 5 } : null,
    n_rows: rows.length, duration_s: Math.round((Date.now() - t0) / 100) / 10, rows,
  };
  fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary));
  process.exit(summary.ok ? 0 : 1);
})().catch((e) => {
  const msg = { scenario: 'sweep_2b', ok: false, error: String((e && e.stack) || e) };
  try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(msg, null, 2)); } catch { /* ignore */ }
  console.log(JSON.stringify(msg)); process.exit(1);
});
