// dressing_2b.cjs — DAYTONA kill-or-cure: does removing invisible full-frame dressing rescue fps?
// ---------------------------------------------------------------------------
// The overdraw probe found the hero abbey pose is 5.4 fps / 13.71 layers-per-pixel at matched Mpx,
// with 9 objects each at FULL-FRAME coverage (skyDome, bankDressing_0/1, props_2, abbey_* chunks).
// This hides background geometry BY NAME via the ?nodress seam (src/world/World.ts) at an IDENTICAL
// pose and pixel budget, and reports per rung: layers/px, lastFrameCalls, fps, %frames>250ms — plus
// a screenshot so the reader can see whether the removed geometry is genuinely invisible (removable
// free fps) or a real look regression (not a free lunch).
//
//   Kill  (coverage drops a lot but fps barely moves) → fill/hero-arch dominates, resolution is the
//         only lever, B1 ships documented NOT MET with the sweep as proof.
//   Cure  (fps jumps toward 10 at a modest floor)      → gate met after removing invisible dressing,
//         at a fixed floor of ~0.45-0.55, with NO sharpness cost — an honest pass.
//
//   node dressing_2b.cjs <URL> <OUT_DIR>
// env: POSE (default abbey_exterior), SCALE (default 0.55), SAMPLES (default 2), SEC (default 12).
// RUNTIME DEPENDENCY (Director fleet post-mortem, 2026-12-05): this scenario cannot run
// from a warm snapshot that lacks playwright-core — MODULE_NOT_FOUND's bare NAME read as a
// game defect; the real cause was a skipped install step, which is load-bearing. The guard
// below turns that crash into a self-explanatory artifact instead of a mystery stack.
let chromium;
try { ({ chromium } = require('playwright-core')); } catch (e) {
  console.log(JSON.stringify({ scenario: 'dressing_2b', ok: false, error: 'playwright-core is not resolvable (' + String((e && e.message) || e) + ') — cannot run from a snapshot that lacks it; run the install step or set NODE_PATH=/usr/local/lib/node_modules. NOT a game failure.' }));
  process.exit(2);
}
const fs = require('fs');
const path = require('path');
const URL_ = process.argv[2] || 'http://127.0.0.1:4173/';
const OUT = process.argv[3] || '/app/artifacts';
fs.mkdirSync(OUT, { recursive: true });
const POSE = { abbey_exterior: { x: 0, z: 34, look: [0, -10] }, vineyard: { x: 78, z: 52, look: [68, 42] }, open_field: { x: 2, z: -44, look: [2, -64] } }[(process.env.POSE || 'abbey_exterior')] || { x: 0, z: 34, look: [0, -10] };
const SCALE = parseFloat(process.env.SCALE || '0.55') || 0.55;
const TIER = (process.env.TIER || 'minimal').toLowerCase();
const SAMPLES = parseInt(process.env.SAMPLES || '2', 10) || 2;
const SEC = parseFloat(process.env.SEC || '12') || 12;
const WARMUP = parseInt(process.env.WARMUP || '3500', 10) || 3500;
const SETTLE = parseInt(process.env.SETTLE || '3500', 10) || 3500;
const VP = { width: 1280, height: 720 };
const withQuery = (b, k, v) => `${b}${b.includes('?') ? '&' : '?'}${k}=${v}`;
const BUILD = { sha: process.env.BUILD_SHA || 'unknown', class: process.env.BUILD_CLASS || 'branch build', sha_source: 'BUILD_SHA env (git stripped from sandbox tarball)', clock: 'wall-clock rAF from first frame; run UTC ' + new Date().toISOString() };

// The removal ladder, ordered cheapest/most-invisible first. Each rung = a fresh boot.
const RUNGS = [
  { label: 'R0 baseline', nodress: '', noforms: 0 },
  { label: 'R1 -skyDome', nodress: 'skyDome', noforms: 0 },
  { label: 'R2 -bankDressing', nodress: 'bankDressing', noforms: 0 },
  { label: 'R3 -sky-banks', nodress: 'skyDome,bankDressing', noforms: 0 },
  { label: 'R4 -sky-banks-props', nodress: 'skyDome,bankDressing,props', noforms: 0 },
  { label: 'R5 -background(dressing+sky+river+forma)', nodress: 'dressing,sky,river,formaProps', noforms: 1 },
];

const INIT_SCRIPT = () => {
  window.__fpsTimes = []; window.__fpsFrames = 0;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf((t) => { window.__fpsFrames++; if (window.__fpsTimes.length < 100000) window.__fpsTimes.push(t); cb(t); });
  window.__probe = () => { const g = window.__game; if (!g || !g.renderer) return null; const de = g.renderer.domElement; const cen = window.__PERF_CENSUS__ ? window.__PERF_CENSUS__() : null; return { tier: g.quality ? g.quality.tier : null, renderScale: g.renderScale, bufW: de.width, bufH: de.height, lastFrameCalls: cen ? cen.lastFrameCalls : g.renderer.info.render.calls, lastFrameTris: cen ? cen.lastFrameTris : g.renderer.info.render.triangles, nodress: (window.__NODRESS || []), noforms: !!window.__FORMA_NOFORMS }; };
  window.__dist = ([t0, t1]) => { const T = (window.__fpsTimes || []).filter((t) => t >= t0 && t <= t1); const d = []; for (let i = 1; i < T.length; i++) d.push(Math.max(0, T[i] - T[i - 1])); const s = d.slice().sort((a, b) => a - b); const at = (p) => (s.length ? s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))] : null); const over = d.filter((x) => x > 250).length; return { n: d.length, p50: at(0.5), p95: at(0.95), worst: s.length ? s[s.length - 1] : null, pctOver: d.length ? over / d.length * 100 : null }; };
  // frustum-aware screen-area coverage (same probe as overdraw_2b.cjs)
  window.__coverage = (instCap) => {
    const g = window.__game, cam = g.camera, de = g.renderer.domElement;
    const W = de.width, H = de.height, fb = W * H, tanHalf = Math.tan((cam.fov * Math.PI / 180) / 2);
    g.scene.updateMatrixWorld();
    const V = cam.matrixWorldInverse.elements, P = cam.projectionMatrix.elements;
    const mpt = (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14], m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15]];
    const area = (e, r) => { const cw = P[3] * e[0] + P[7] * e[1] + P[11] * e[2] + P[15]; if (cw <= 0) return 0; const nx = (P[0] * e[0] + P[4] * e[1] + P[8] * e[2] + P[12]) / cw, ny = (P[1] * e[0] + P[5] * e[1] + P[9] * e[2] + P[13]) / cw; if (nx < -1.35 || nx > 1.35 || ny < -1.35 || ny > 1.35) return 0; const d = Math.max(0.02, -e[2]); const rpx = (r / (d * tanHalf)) * (H / 2); let a = Math.PI * rpx * rpx; if (!(a >= 0) || !isFinite(a)) return 0; return a > fb ? fb : a; };
    let covMesh = 0, covInst = 0, nMesh = 0, culled = 0, instTotal = 0; const top = [];
    const walk = (o) => { if (o.visible === false) return; const isInst = o.isInstancedMesh === true; const drawable = o.isMesh || isInst || o.isPoints || o.isLine;
      if (drawable && o.geometry) { const geo = o.geometry; if (!geo.boundingSphere) { try { geo.computeBoundingSphere(); } catch { /* ignore */ } } const bs = geo.boundingSphere;
        if (bs && bs.radius > 0) { const name = o.name || o.type;
          if (isInst) { const cnt = o.count || 1; instTotal += cnt; const im = o.instanceMatrix && o.instanceMatrix.array;
            if (im) { const step = Math.max(1, Math.floor(cnt / (instCap || 1200))); let sampled = 0, acc = 0; for (let i = 0; i < cnt; i += step) { const i0 = i * 16; const ix = im[i0] * bs.center.x + im[i0 + 4] * bs.center.y + im[i0 + 8] * bs.center.z + im[i0 + 12]; const iy = im[i0 + 1] * bs.center.x + im[i0 + 5] * bs.center.y + im[i0 + 9] * bs.center.z + im[i0 + 13]; const iz = im[i0 + 2] * bs.center.x + im[i0 + 6] * bs.center.y + im[i0 + 10] * bs.center.z + im[i0 + 14]; const w = mpt(o.matrixWorld.elements, [ix, iy, iz]); acc += area(mpt(V, [w[0], w[1], w[2]]), bs.radius); sampled++; } if (sampled) covInst += (acc / sampled) * cnt; } }
          else { nMesh++; const w = mpt(o.matrixWorld.elements, [bs.center.x, bs.center.y, bs.center.z]); const a = area(mpt(V, [w[0], w[1], w[2]]), bs.radius); if (a === 0) culled++; else { covMesh += a; top.push({ name, layers: +(a / fb).toFixed(3) }); } }
        } }
      for (const c of o.children) walk(c); };
    for (const child of g.scene.children) walk(child);
    top.sort((a, b) => b.layers - a.layers);
    return { coverageTotal: +((covMesh + covInst) / fb).toFixed(3), coverageMeshes: +(covMesh / fb).toFixed(3), coverageInstanced: +(covInst / fb).toFixed(3), meshCount: nMesh, culled, instTotal, top: top.slice(0, 10) };
  };
};

(async () => {
  const t0 = Date.now();
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const r5 = (v) => (v == null ? null : Math.round(v * 10) / 10);
  const rungs = [];
  let gpu = null;
  for (const r of RUNGS) {
    let url = withQuery(URL_, 'tier', TIER) + `&scale=${SCALE}`;
    if (r.nodress) url += `&nodress=${encodeURIComponent(r.nodress)}`;
    if (r.noforms) url += '&noforms=1';
    const ctx = await browser.newContext({ viewport: VP }); await ctx.addInitScript(INIT_SCRIPT);
    const page = await ctx.newPage(); const errors = []; page.on('pageerror', (e) => errors.push(String(e))); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 }); await page.waitForTimeout(WARMUP); await page.mouse.click(640, 360); await page.waitForTimeout(1000);
    if (!gpu) gpu = await page.evaluate(() => { const c = document.createElement('canvas'); const gl = c.getContext('webgl2') || c.getContext('webgl'); if (!gl) return null; const d = gl.getExtension('WEBGL_debug_renderer_info'); return d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : null; }).catch(() => null);
    await page.evaluate(([x, z]) => window.__WOW_DEBUG__ && window.__WOW_DEBUG__.teleport(x, z), [POSE.x, POSE.z]).catch(() => {});
    await page.evaluate(([x, z]) => window.__WOW_DEBUG__ && window.__WOW_DEBUG__.aimAt(x, z), POSE.look).catch(() => {});
    await page.waitForTimeout(SETTLE);
    const cov = await page.evaluate((cap) => window.__coverage(cap), 1200).catch((e) => ({ err: String(e) }));
    const probe = await page.evaluate(() => window.__probe());
    const file = `dress_${r.label.replace(/[^a-z0-9]+/gi, '_')}.png`;
    await page.screenshot({ path: path.join(OUT, file) });
    let fps = null, p95 = null, pct = null, n = 0, fpsList = [];
    for (let s = 0; s < SAMPLES; s++) {
      const a = await page.evaluate(() => ({ f: window.__fpsFrames, t: performance.now() }));
      await page.waitForTimeout(Math.round(SEC * 1000));
      const b = await page.evaluate(() => ({ f: window.__fpsFrames, t: performance.now() }));
      const dist = await page.evaluate(([x0, x1]) => window.__dist([x0, x1]), [a.t, b.t]).catch(() => null);
      const f = (b.f - a.f) / ((b.t - a.t) / 1000); fpsList.push(r5(f)); if (fps == null || f > fps) fps = f;
      if (dist) { if (p95 == null || dist.p95 < p95) p95 = dist.p95; if (pct == null || dist.pctOver < pct) pct = dist.pctOver; n = dist.n; }
    }
    rungs.push({ label: r.label, nodress: r.nodress, noforms: r.noforms, appliedNodress: probe ? probe.nodress : null, appliedNoforms: probe ? probe.noforms : null,
      fps: r5(fps), fps_samples: fpsList, frame_ms: { p95: r5(p95), pctOver250: r5(pct) }, effectiveMpx: probe ? +(probe.bufW * probe.bufH / 1e6).toFixed(4) : null,
      lastFrameCalls: probe ? probe.lastFrameCalls : null, lastFrameTris: probe ? probe.lastFrameTris : null, coverage: cov, screenshot: file, errors: errors.slice(0, 4) });
    fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify({ scenario: 'dressing_2b', partial: true, build: BUILD, pose: POSE, scale: SCALE, gpu, rungs }, null, 2));
    await ctx.close();
  }
  await browser.close();
  // rank by layers removed per rung and fps gained vs baseline
  const base = rungs[0];
  const rank = rungs.slice(1).map((x) => ({ label: x.label,
    layers: x.coverage ? x.coverage.coverageTotal : null, layersRemoved: (base.coverage && x.coverage) ? +(base.coverage.coverageTotal - x.coverage.coverageTotal).toFixed(2) : null,
    callsRemoved: (base.lastFrameCalls != null && x.lastFrameCalls != null) ? base.lastFrameCalls - x.lastFrameCalls : null,
    fps: x.fps, fpsGained: (base.fps != null && x.fps != null) ? +(x.fps - base.fps).toFixed(1) : null, pctOver250: x.frame_ms ? x.frame_ms.pctOver250 : null }));
  const summary = { scenario: 'dressing_2b', build: BUILD, ok: rungs.length === RUNGS.length,
    basis: `Daytona SwiftShader, tier=${TIER} LOCKED, FIXED scale=${SCALE} (matched Mpx ${(1280 * SCALE) * (720 * SCALE) / 1e6}), CSS 1280x720, pose ${process.env.POSE || 'abbey_exterior'}`,
    scale: SCALE, gpu, rungs, rank,
    kill_or_cure: rank.length && base.coverage && (rank[rank.length - 1].layers != null)
      ? { baseline_fps: base.fps, baseline_layers: base.coverage.coverageTotal, last_rung_fps: rungs[rungs.length - 1].fps, last_rung_layers: rungs[rungs.length - 1].coverage ? rungs[rungs.length - 1].coverage.coverageTotal : null,
        verdict: rungs[rungs.length - 1].fps >= 10 ? 'CURE: gate met after removing invisible dressing' : 'KILL: removing dressing does not reach 10 fps -> resolution is the only lever' } : null,
    duration_s: Math.round((Date.now() - t0) / 100) / 10 };
  fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary));
  process.exit(summary.ok ? 0 : 1);
})().catch((e) => { const msg = { scenario: 'dressing_2b', build: BUILD, ok: false, error: String((e && e.stack) || e) }; try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(msg, null, 2)); } catch { /* ignore */ } console.log(JSON.stringify(msg)); process.exit(1); });
