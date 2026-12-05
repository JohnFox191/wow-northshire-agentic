// overdraw_2b.cjs — DAYTONA SwiftShader overdraw test (Round 2b, Director priority msg_75efb6a).
// ---------------------------------------------------------------------------
// Question: "fill-rate bound" was fit to OUTDOOR frames, but the fleet's mine-interior runs
// ~11-13 fps at the SAME Mpx where outdoors is ~5.5. A software rasteriser has no early-Z, so a
// pixel touched by sky + three grass layers + a cobble disc costs several times the pixel count
// alone. If fps differs 2-3x at MATCHED Mpx AND matched call count, the lever is LAYERS (occlusion
// / culling / back-face / interior gating), which costs no sharpness — strictly better than a
// blurrier framebuffer. If the gap is explained by draw-call count, overdraw is NOT the lever.
//
// This holds the buffer scale FIXED (matched Mpx) and identical camera height, and measures the
// three poses the Director named — open field (low stack), Abbey facade head-on (stacked layers),
// mine chamber (enclosed) — reporting fps, lastFrameCalls, lastFrameTris, AND a direct overdraw
// proxy: the frustum-aware sum of each visible surface's projected SCREEN-AREA divided by the
// framebuffer area (mean layers per pixel; a software-rasteriser cost proxy, depth-ignorant on
// purpose because SwiftShader has no hierarchical-Z early-out). Raw-number scene walk; no THREE.
//
//   node overdraw_2b.cjs <URL> <OUT_DIR>
// env: SCALE (fixed renderScale for matched Mpx, default 0.55), TIER (default minimal),
//      SAMPLES (default 2), SEC (default 12), POSES csv, PROP_POSE (props on/off A/B pose).
// RUNTIME DEPENDENCY (Director fleet post-mortem, 2026-12-05): this scenario cannot run
// from a warm snapshot that lacks playwright-core — MODULE_NOT_FOUND's bare NAME read as a
// game defect; the real cause was a skipped install step, which is load-bearing. The guard
// below turns that crash into a self-explanatory artifact instead of a mystery stack.
let chromium;
try { ({ chromium } = require('playwright-core')); } catch (e) {
  console.log(JSON.stringify({ scenario: 'overdraw_2b', ok: false, error: 'playwright-core is not resolvable (' + String((e && e.message) || e) + ') — cannot run from a snapshot that lacks it; run the install step or set NODE_PATH=/usr/local/lib/node_modules. NOT a game failure.' }));
  process.exit(2);
}
const fs = require('fs');
const path = require('path');
const URL_ = process.argv[2] || 'http://127.0.0.1:4173/';
const OUT = process.argv[3] || '/app/artifacts';
fs.mkdirSync(OUT, { recursive: true });

const SCALE = parseFloat(process.env.SCALE || '0.55') || 0.55;
const TIER = (process.env.TIER || 'minimal').toLowerCase();
const SAMPLES = parseInt(process.env.SAMPLES || '2', 10) || 2;
const SEC = parseFloat(process.env.SEC || '12') || 12;
const WARMUP = parseInt(process.env.WARMUP || '3000', 10) || 3000;
const SETTLE = parseInt(process.env.SETTLE || '3500', 10) || 3500;
const VP = { width: 1280, height: 720 };

const POSES = [
  { name: 'open_field',   x: 2,   z: -44,  look: [2, -64],   expect: 'low stack (field + sky + distant rim)' },
  { name: 'abbey_exterior', x: 0, z: 34,   look: [0, -10],   expect: 'high stack (facade + sky + cobble + grass + banners)' },
  { name: 'mine_chamber', x: 8,   z: -124, look: [8, -130],  expect: 'enclosed (few walls; sky/terrain behind them, still rasterised)' },
];
const WANT = (process.env.POSES || 'open_field,abbey_exterior,mine_chamber').split(',').map((s) => s.trim());
const ACTIVE = POSES.filter((p) => WANT.includes(p.name));
const PROP_POSE = ACTIVE.find((p) => p.name === (process.env.PROP_POSE || 'abbey_exterior')) || ACTIVE[ACTIVE.length - 1];

const withQuery = (b, k, v) => `${b}${b.includes('?') ? '&' : '?'}${k}=${v}`;
const BUILD = { sha: process.env.BUILD_SHA || 'unknown', class: process.env.BUILD_CLASS || 'branch build', sha_source: 'BUILD_SHA env (git stripped from sandbox tarball)', clock: 'wall-clock rAF from first frame; run UTC ' + new Date().toISOString() };

const INIT_SCRIPT = () => {
  window.__fpsTimes = []; window.__fpsFrames = 0;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf((t) => { window.__fpsFrames++; if (window.__fpsTimes.length < 100000) window.__fpsTimes.push(t); cb(t); });
  window.__probe = () => {
    const g = window.__game; if (!g || !g.renderer) return null; const de = g.renderer.domElement;
    const cen = window.__PERF_CENSUS__ ? window.__PERF_CENSUS__() : null;
    return { tier: g.quality ? g.quality.tier : null, renderScale: g.renderScale, bufW: de.width, bufH: de.height,
      lastFrameCalls: cen ? cen.lastFrameCalls : g.renderer.info.render.calls, lastFrameTris: cen ? cen.lastFrameTris : g.renderer.info.render.triangles,
      noforms: !!window.__FORMA_NOFORMS };
  };
  window.__dist = ([t0, t1]) => { const T = (window.__fpsTimes || []).filter((t) => t >= t0 && t <= t1); const d = []; for (let i = 1; i < T.length; i++) d.push(Math.max(0, T[i] - T[i - 1])); const s = d.slice().sort((a, b) => a - b); const at = (p) => (s.length ? s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))] : null); const over = d.filter((x) => x > 250).length; return { n: d.length, p50: at(0.5), p95: at(0.95), worst: s.length ? s[s.length - 1] : null, pctOver: d.length ? over / d.length * 100 : null }; };
  // --- overdraw proxy: frustum-aware sum of projected screen-area / framebuffer area ---
  window.__coverage = (instCap) => {
    const g = window.__game, cam = g.camera, de = g.renderer.domElement;
    const W = de.width, H = de.height, fb = W * H, tanHalf = Math.tan((cam.fov * Math.PI / 180) / 2);
    g.scene.updateMatrixWorld();
    const V = cam.matrixWorldInverse.elements, P = cam.projectionMatrix.elements;
    const mpt = (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14], m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15]];
    // projected pixel area of a world sphere at view-space point e (w=1), radius r
    const area = (e, r) => {
      const cw = P[3] * e[0] + P[7] * e[1] + P[11] * e[2] + P[15]; if (cw <= 0) return 0;
      const nx = (P[0] * e[0] + P[4] * e[1] + P[8] * e[2] + P[12]) / cw, ny = (P[1] * e[0] + P[5] * e[1] + P[9] * e[2] + P[13]) / cw;
      if (nx < -1.35 || nx > 1.35 || ny < -1.35 || ny > 1.35) return 0; // center frustum-out
      const d = Math.max(0.02, -e[2]); const rpx = (r / (d * tanHalf)) * (H / 2);
      let a = Math.PI * rpx * rpx; if (!(a >= 0) || !isFinite(a)) return 0; return a > fb ? fb : a;
    };
    let covMesh = 0, covInst = 0, nMesh = 0, nInst = 0, instTotal = 0, culled = 0; const top = [];
    const walk = (o) => {
      if (o.visible === false) return;
      const isInst = o.isInstancedMesh === true;
      const drawable = o.isMesh || isInst || o.isPoints || o.isLine;
      if (drawable && o.geometry) {
        const geo = o.geometry; if (!geo.boundingSphere) { try { geo.computeBoundingSphere(); } catch { /* ignore */ } }
        const bs = geo.boundingSphere;
        if (bs && bs.radius > 0) {
          const name = o.name || (o.type);
          if (isInst) {
            const cnt = o.count || 1; instTotal += cnt; nInst++;
            const im = o.instanceMatrix && o.instanceMatrix.array;
            if (im) {
              const step = Math.max(1, Math.floor(cnt / (instCap || 1200)));
              let sampled = 0; let acc = 0;
              for (let i = 0; i < cnt; i += step) {
                const i0 = i * 16;
                const lx = bs.center.x, ly = bs.center.y, lz = bs.center.z;
                const ix = im[i0] * lx + im[i0 + 4] * ly + im[i0 + 8] * lz + im[i0 + 12];
                const iy = im[i0 + 1] * lx + im[i0 + 5] * ly + im[i0 + 9] * lz + im[i0 + 13];
                const iz = im[i0 + 2] * lx + im[i0 + 6] * ly + im[i0 + 10] * lz + im[i0 + 14];
                const world = mpt(o.matrixWorld.elements, [ix, iy, iz]);
                const e = mpt(V, [world[0], world[1], world[2]]);
                acc += area(e, bs.radius); sampled++;
              }
              if (sampled) covInst += (acc / sampled) * cnt; // extrapolate the mean sampled instance
            }
          } else {
            nMesh++;
            const world = mpt(o.matrixWorld.elements, [bs.center.x, bs.center.y, bs.center.z]);
            const e = mpt(V, [world[0], world[1], world[2]]);
            const a = area(e, bs.radius); if (a === 0) { culled++; } else { covMesh += a; top.push({ name, layers: +(a / fb).toFixed(3) }); }
          }
        }
      }
      for (const c of o.children) walk(c);
    };
    for (const child of g.scene.children) walk(child);
    top.sort((a, b) => b.layers - a.layers);
    return { coverageMeshes: +(covMesh / fb).toFixed(3), coverageInstanced: +(covInst / fb).toFixed(3), coverageTotal: +((covMesh + covInst) / fb).toFixed(3), meshCount: nMesh, culled: culled, instMeshes: nInst, instTotal, top: top.slice(0, 10), fb };
  };
};

async function newLoadedPage(browser, url) {
  const ctx = await browser.newContext({ viewport: VP });
  await ctx.addInitScript(INIT_SCRIPT);
  const page = await ctx.newPage(); const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(WARMUP);
  await page.mouse.click(VP.width / 2, VP.height / 2);
  await page.waitForTimeout(500);
  return { ctx, page, errors };
}

(async () => {
  const t0 = Date.now();
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const r5 = (v) => (v == null ? null : Math.round(v * 10) / 10);
  const url = withQuery(URL_, 'tier', TIER) + `&scale=${SCALE}`;
  const rows = []; let gpu = null;

  // One page, scale locked; teleport across the 3 poses. Matched Mpx is guaranteed by ?scale.
  const { ctx, page, errors } = await newLoadedPage(browser, url);
  gpu = await page.evaluate(() => { const c = document.createElement('canvas'); const gl = c.getContext('webgl2') || c.getContext('webgl'); if (!gl) return null; const d = gl.getExtension('WEBGL_debug_renderer_info'); return d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); }).catch(() => null);
  await page.waitForTimeout(2000); // first render pass uploads textures + compiles programs (boot hitch is out of window)
  for (const pose of ACTIVE) {
    await page.evaluate(([x, z]) => window.__WOW_DEBUG__ && window.__WOW_DEBUG__.teleport(x, z), [pose.x, pose.z]).catch(() => {});
    await page.evaluate(([x, z]) => window.__WOW_DEBUG__ && window.__WOW_DEBUG__.aimAt(x, z), pose.look).catch(() => {});
    await page.waitForTimeout(SETTLE);
    // coverage + census snapshot ONCE at the settled pose (on-demand, no per-frame cost)
    const cov = await page.evaluate((cap) => window.__coverage(cap), 1200).catch((e) => ({ err: String(e) }));
    const probe = await page.evaluate(() => window.__probe());
    for (let s = 0; s < SAMPLES; s++) {
      const a = await page.evaluate(() => ({ f: window.__fpsFrames, t: performance.now() }));
      await page.waitForTimeout(Math.round(SEC * 1000));
      const b = await page.evaluate(() => ({ f: window.__fpsFrames, t: performance.now() }));
      const dist = await page.evaluate(([t0, t1]) => window.__dist([t0, t1]), [a.t, b.t]).catch(() => null);
      rows.push({ pose: pose.name, expect: pose.expect, sample: s + 1, scale: SCALE,
        fps: r5((b.f - a.f) / ((b.t - a.t) / 1000)), frame_ms: dist ? { p50: r5(dist.p50), p95: r5(dist.p95), worst: r5(dist.worst) } : null,
        pctOver250: dist ? r5(dist.pctOver) : null, effectiveMpx: probe ? +(probe.bufW * probe.bufH / 1e6).toFixed(4) : null,
        lastFrameCalls: probe ? probe.lastFrameCalls : null, lastFrameTris: probe ? probe.lastFrameTris : null, coverage: cov });
      fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify({ scenario: 'overdraw_2b', partial: true, scale: SCALE, tier: TIER, gpu, rows }, null, 2));
    }
  }

  // Props on/off lastFrameCalls A/B at the same locked scale + worst pose (deliverable 5).
  let propsAB = null;
  await ctx.close();
  const ctx2 = await browser.newContext({ viewport: VP }); await ctx2.addInitScript(INIT_SCRIPT); const p2 = await ctx2.newPage();
  await p2.goto(url + '&noforms=1', { waitUntil: 'networkidle', timeout: 60000 }); await p2.waitForTimeout(WARMUP); await p2.mouse.click(640, 360); await p2.waitForTimeout(500);
  await p2.evaluate(([x, z]) => window.__WOW_DEBUG__ && window.__WOW_DEBUG__.teleport(x, z), [PROP_POSE.x, PROP_POSE.z]).catch(() => {});
  await p2.evaluate(([x, z]) => window.__WOW_DEBUG__ && window.__WOW_DEBUG__.aimAt(x, z), PROP_POSE.look).catch(() => {});
  await p2.waitForTimeout(SETTLE);
  const covOff = await p2.evaluate((cap) => window.__coverage(cap), 1200).catch(() => null);
  const onProbe = await p2.evaluate(() => window.__probe());
  propsAB = { pose: PROP_POSE.name, scale: SCALE, propsOn_calls: (rows.find((r) => r.pose === PROP_POSE.name) || {}).lastFrameCalls, propsOff_calls: onProbe ? onProbe.lastFrameCalls : null, propsOff_coverage: covOff ? covOff.coverageTotal : null, noformsFlag: onProbe ? onProbe.noforms : null };
  await ctx2.close();
  await browser.close();

  // The decisive comparison: at matched Mpx, does fps track call count, or layers (coverage)?
  const byPose = {};
  for (const r of rows) { byPose[r.pose] = byPose[r.pose] || { fps: [], calls: [], tris: [], coverage: null, mpx: r.effectiveMpx }; byPose[r.pose].fps.push(r.fps); byPose[r.pose].calls.push(r.lastFrameCalls); byPose[r.pose].tris.push(r.lastFrameTris); byPose[r.pose].coverage = r.coverage; }
  for (const k of Object.keys(byPose)) { const b = byPose[k]; b.fps = Math.max(...b.fps); b.calls = Math.max(...b.calls.filter((x) => x != null)) || null; b.tris = Math.max(...b.tris.filter((x) => x != null)) || null; }
  const summary = { scenario: 'overdraw_2b', build: BUILD, ok: rows.length > 0 && Object.keys(byPose).length === ACTIVE.length,
    basis: `Daytona SwiftShader, tier=${TIER} LOCKED, FIXED scale=${SCALE} (matched Mpx), CSS 1280x720`, scale: SCALE, gpu,
    matched_mpx: rows[0] ? rows[0].effectiveMpx : null, poses: byPose, props_ab: propsAB, errors,
    interpretation_note: 'If fps spread across poses at matched Mpx is explained by lastFrameCalls, overdraw is NOT the lever; if a pose is faster at COMPARABLE calls but LOWER coverage(layers), overdraw IS the lever.',
    n_rows: rows.length, rows, duration_s: Math.round((Date.now() - t0) / 100) / 10 };
  fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary));
  process.exit(summary.ok ? 0 : 1);
})().catch((e) => { const msg = { scenario: 'overdraw_2b', ok: false, error: String((e && e.stack) || e) }; try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(msg, null, 2)); } catch { /* ignore */ } console.log(JSON.stringify(msg)); process.exit(1); });
