#!/usr/bin/env node
// abbey_gate.cjs — the perf-abbey-lod lane's own gate probe.
// ---------------------------------------------------------------------------
// Measures the shipped bar for THIS lane: >=10 fps at CSS 1280x720 at the hero Abbey
// viewpoint, at renderScale 0.65 (the bar) and renderScale 1.0 (published unsoftened),
// plus the LIVE adaptive path (no ?tier/?scale) to prove the governor no longer has to
// fall to the 0.40 blur floor to stay playable.
//
// Artifact discipline (Director rule, and the reason a 200 is not evidence): the served
// bundle name is read OUT OF THE LIVE PAGE (script[src*="assets/index-"]) and the build SHA
// out of window.__northshire.build (vite define __BUILD_SHA__). If EXPECT_SHA is set and the
// page disagrees, the probe REFUSES to measure and exits 2, printing both names.
//
//   node tools/perf/abbey_gate.cjs <URL> <OUT_DIR>
// env:
//   EXPECT_SHA   short SHA the page must report (bundle-identity assertion)
//   SEC          seconds per fps sample          (default 10)
//   SAMPLES      samples per condition           (default 2, best-of reported + all kept)
//   SETTLE       ms settle after teleport        (default 3500)
//   CONDITIONS   comma list of tier:scale pairs  (default adaptive:*,low:0.65,full:1.0,minimal:*,low:1.0)
//   VIEWS        comma list: abbey,approach,plaza_wide (default abbey,approach)
//   SHOTS        0 to skip screenshots
// ---------------------------------------------------------------------------
let chromium;
try { ({ chromium } = require('playwright-core')); } catch (e) {
  console.log('playwright-core not resolvable: ' + String((e && e.message) || e) + ' — set NODE_PATH=/usr/local/lib/node_modules. NOT a game failure.');
  process.exit(2);
}
const fs = require('fs');
const path = require('path');

let URL_ = process.argv[2] || 'http://127.0.0.1:4611/';
const OUT = process.argv[3] || '/tmp/opencode/abbey-gate';
fs.mkdirSync(OUT, { recursive: true });

const EXPECT_SHA = process.env.EXPECT_SHA || '';
const SEC = parseFloat(process.env.SEC || '10') || 10;
const SAMPLES = parseInt(process.env.SAMPLES || '2', 10) || 2;
const SETTLE = parseInt(process.env.SETTLE || '3500', 10) || 3500;
const WARMUP = parseInt(process.env.WARMUP || '3000', 10) || 3000;
const SHOTS = process.env.SHOTS !== '0';
const VP = { width: 1280, height: 720 };

// Named camera poses at the Abbey sightlines (the ones that decide the gate).
// A condition may carry a cost-ladder suffix: `low:0.65:-dressing` appends
// &nodress=dressing so a single object group's frame cost can be A/B'd at an identical
// pose and pixel budget (the ?nodress seam in src/world/World.ts).
const VIEWS = {
  abbey: { x: 0, z: 34, look: [0, -6], note: 'plaza/gate hero view: cream facade + rose window' },
  approach: { x: 2, z: 52, look: [0, 12], note: 'lane approach looking north at the Abbey through copses' },
  plaza_wide: { x: -14, z: 40, look: [8, 4], note: 'plaza wide: well, carts, fences, copses' },
  canopy: { x: 0, z: 30, look: [0, 10], canopy: true, note: 'under the nearest oak/pine canopy, camera pitched UP into the leaves' },
};
const VIEWS_ON = (process.env.VIEWS || 'abbey,approach').split(',').map((s) => s.trim()).filter(Boolean);
const CONDITIONS = (process.env.CONDITIONS || 'adaptive:*;low:0.65;full:1.0;minimal:*;low:1.0')
  .split(';').map((s) => s.trim()).filter(Boolean).map((c) => {
    const [tier, scale, hide] = c.split(':');
    return { tier: tier === 'adaptive' ? '' : (tier || ''), scale: !scale || scale === '*' ? '' : scale,
      hide: hide ? hide.split('+').join(',') : '', label: c };
  });

const withQuery = (b, k, v) => `${b}${b.includes('?') ? '&' : '?'}${k}=${v}`;
const r1 = (v) => (v == null ? null : Math.round(v * 10) / 10);
const r2 = (v) => (v == null ? null : Math.round(v * 100) / 100);

// ---------------------------------------------------------------- own static server
// A 200 proves a port answers, not that it answers with YOUR artifact (Director rule, and this
// lane's predecessor published a delta against a stranger's bundle that way). When DIST is set the
// probe serves that directory itself and cross-checks the bundle name the PAGE loaded against the
// file list of the directory it served — so a stale/foreign server can never be measured.
const DIST = process.env.DIST || '';
const PORT = parseInt(process.env.PORT || '4611', 10) || 4611;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary', '.wasm': 'application/wasm' };
let servedFiles = [];
async function startOwnServer() {
  const http = require('http');
  const files = [];
  const walk = (d, rel = '') => { for (const f of fs.readdirSync(d)) { const p = path.join(d, f), st = fs.statSync(p); if (st.isDirectory()) walk(p, path.join(rel, f)); else files.push(path.join(rel, f)); } };
  walk(DIST);
  servedFiles = files.filter((f) => /^assets\/index-.*\.js$/.test(f));
  const srv = http.createServer((req, res) => {
    let u = decodeURIComponent((req.url || '/').split('?')[0]);
    if (u === '/' || u === '') u = '/index.html';
    const root = path.resolve(DIST);
    const file = path.join(root, path.normalize(u).replace(/^(\.\.[/\\])+/, ''));
    if (!file.startsWith(root) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); res.end('nope'); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(fs.readFileSync(file));
  });
  await new Promise((resolve, reject) => { srv.once('error', reject); srv.listen(PORT, '127.0.0.1', resolve); });
  return srv;
}

const INIT_SCRIPT = () => {
  window.__fpsTimes = []; window.__fpsFrames = 0;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf((t) => { window.__fpsFrames++; if (window.__fpsTimes.length < 200000) window.__fpsTimes.push(t); cb(t); });
  window.__dist = ([t0, t1]) => {
    const T = (window.__fpsTimes || []).filter((t) => t >= t0 && t <= t1);
    const d = []; for (let i = 1; i < T.length; i++) d.push(Math.max(0, T[i] - T[i - 1]));
    const s = d.slice().sort((a, b) => a - b); const at = (p) => (s.length ? s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))] : null);
    const over = d.filter((x) => x > 250).length;
    return { n: d.length, p50: at(0.5), p95: at(0.95), worst: s.length ? s[s.length - 1] : null, pctOver: d.length ? over / d.length * 100 : null };
  };
  window.__probe = () => {
    const g = window.__game; if (!g || !g.renderer) return null;
    const de = g.renderer.domElement;
    const cen = window.__PERF_CENSUS__ ? window.__PERF_CENSUS__() : null;
    const lod = window.__DRAW_BUDGET__ ? window.__DRAW_BUDGET__() : null;
    return {
      build: (window.__northshire && window.__northshire.build) || null,
      nodressApplied: (window.__NODRESS || []),
      bundle: (Array.from(document.querySelectorAll('script[src]')).map((s) => s.getAttribute('src')).find((s) => /assets\/index-.*\.js/.test(s)) || null),
      tier: g.quality ? g.quality.tier : null, governorFps: g.quality ? g.quality.fps : null,
      renderScale: g.renderScale, bufW: de.width, bufH: de.height, cssW: window.innerWidth, cssH: window.innerHeight,
      far: g.camera.far,
      lastFrameCalls: cen ? cen.lastFrameCalls : g.renderer.info.render.calls,
      lastFrameTris: cen ? cen.lastFrameTris : g.renderer.info.render.triangles,
      sceneTotal: cen ? cen.SCENE_TOTAL : null,
      byTopLevel: cen && cen.SCENE_TOTAL ? cen.SCENE_TOTAL.byTopLevel : null,
      lod,
    };
  };
  // frustum-aware screen-area coverage (same estimator as tools/perf/overdraw_2b.cjs)
  window.__coverage = (instCap) => {
    const g = window.__game, cam = g.camera, de = g.renderer.domElement;
    const W = de.width, H = de.height, fb = W * H, tanHalf = Math.tan((cam.fov * Math.PI / 180) / 2);
    g.scene.updateMatrixWorld();
    const V = cam.matrixWorldInverse.elements, P = cam.projectionMatrix.elements;
    const mul = (m, p) => [
      m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12] * p[3],
      m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13] * p[3],
      m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14] * p[3],
      m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15] * p[3]];
    // view-space clip coords (NO w-division): area() applies the projection itself, exactly as
    // tools/perf/overdraw_2b.cjs does. Dividing first and then applying P measures nothing — the
    // first draft of this probe did exactly that and reported 0 layers on a fully-drawn frame.
    const view = (mv, vp, p) => mul(mv, mul(vp, [p[0], p[1], p[2], 1]));
    const area = (e, r) => {
      const cw = P[3] * e[0] + P[7] * e[1] + P[11] * e[2] + P[15] * e[3];
      if (cw <= 0) return 0;
      const nx = (P[0] * e[0] + P[4] * e[1] + P[8] * e[2] + P[12] * e[3]) / cw, ny = (P[1] * e[0] + P[5] * e[1] + P[9] * e[2] + P[13] * e[3]) / cw;
      if (nx < -1.35 || nx > 1.35 || ny < -1.35 || ny > 1.35) return 0;
      const d = Math.max(0.02, -e[2]); const rpx = (r / (d * tanHalf)) * (H / 2);
      let a = Math.PI * rpx * rpx; if (!(a >= 0) || !isFinite(a)) return 0; return a > fb ? fb : a;
    };
    let covMesh = 0, covInst = 0, nMesh = 0, culled = 0, instTotal = 0, instShown = 0; const top = [];
    const walk = (o) => {
      if (o.visible === false) return;
      const isInst = o.isInstancedMesh === true;
      const drawable = o.isMesh || isInst || o.isPoints || o.isLine;
      if (drawable && o.geometry) {
        const geo = o.geometry;
        if (!geo.boundingSphere) { try { geo.computeBoundingSphere(); } catch { /* ignore */ } }
        const bs = geo.boundingSphere;
        if (bs && bs.radius > 0) {
          const name = o.name || o.type;
          if (isInst) {
            const cnt = o.count || 1; instTotal += cnt;
            const im = o.instanceMatrix && o.instanceMatrix.array;
            if (im) {
              const step = Math.max(1, Math.floor(cnt / (instCap || 1200)));
              let sampled = 0, acc = 0, shown = 0;
              for (let i = 0; i < cnt; i += step) {
                const i0 = i * 16;
                const ix = im[i0] * bs.center.x + im[i0 + 4] * bs.center.y + im[i0 + 8] * bs.center.z + im[i0 + 12];
                const iy = im[i0 + 1] * bs.center.x + im[i0 + 5] * bs.center.y + im[i0 + 9] * bs.center.z + im[i0 + 13];
                const iz = im[i0 + 2] * bs.center.x + im[i0 + 6] * bs.center.y + im[i0 + 10] * bs.center.z + im[i0 + 14];
                const e = view(V, o.matrixWorld.elements, [ix, iy, iz]);
                const a = area(e, bs.radius); acc += a; sampled++; if (a > 0) shown++;
              }
              if (sampled) { covInst += (acc / sampled) * cnt; instShown += Math.round((shown / sampled) * cnt); }
            }
          } else {
            nMesh++;
            const e = view(V, o.matrixWorld.elements, [bs.center.x, bs.center.y, bs.center.z]);
            const a = area(e, bs.radius);
            if (a === 0) culled++; else { covMesh += a; top.push({ name, layers: +(a / fb).toFixed(3) }); }
          }
        }
      }
      for (const c of o.children) walk(c);
    };
    for (const child of g.scene.children) walk(child);
    top.sort((a, b) => b.layers - a.layers);
    return {
      coverageTotal: +((covMesh + covInst) / fb).toFixed(3), coverageMeshes: +(covMesh / fb).toFixed(3),
      coverageInstanced: +(covInst / fb).toFixed(3), meshCount: nMesh, culled, instTotal, instVisibleEst: instShown,
      top: top.slice(0, 8),
    };
  };
};

(async () => {
  const t0 = Date.now();
  let srv = null;
  if (DIST) { srv = await startOwnServer(); URL_ = `http://127.0.0.1:${PORT}/`; console.log(`serving ${DIST} on 127.0.0.1:${PORT} (own process) · dist bundle(s): ${servedFiles.join(', ') || 'NONE'}`); }
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const rows = [];
  let gpu = null, firstIdentity = null, asserted = false;
  for (const cond of CONDITIONS) {
    for (const viewName of VIEWS_ON) {
      const view = VIEWS[viewName]; if (!view) { console.log('unknown view ' + viewName); continue; }
      let url = URL_;
      if (cond.tier) url = withQuery(url, 'tier', cond.tier);
      if (cond.scale) url = withQuery(url, 'scale', cond.scale);
      if (cond.hide) url = withQuery(url, 'nodress', encodeURIComponent(cond.hide));
      const ctx = await browser.newContext({ viewport: VP }); await ctx.addInitScript(INIT_SCRIPT);
      const page = await ctx.newPage(); const errors = [];
      page.on('pageerror', (e) => errors.push(String(e))); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
      await page.goto(url, { waitUntil: 'networkidle', timeout: 90000 });
      await page.waitForTimeout(WARMUP);
      // Click-to-begin needs a TRUSTED event (synthetic MouseEvents do not pass it).
      await page.mouse.click(640, 360); await page.waitForTimeout(1200);
      if (!gpu) gpu = await page.evaluate(() => { const c = document.createElement('canvas'); const gl = c.getContext('webgl2') || c.getContext('webgl'); if (!gl) return null; const d = gl.getExtension('WEBGL_debug_renderer_info'); return d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : null; }).catch(() => null);
      await page.evaluate(([x, z]) => window.__WOW_DEBUG__ && window.__WOW_DEBUG__.teleport(x, z), [view.x, view.z]).catch(() => {});
      await page.evaluate(([x, z]) => window.__WOW_DEBUG__ && window.__WOW_DEBUG__.aimAt(x, z), view.look).catch(() => {});
      if (view.canopy) {
        // Stand under the nearest real canopy instance and look UP into the leaves — the pose
        // that would expose single-winding cards as holes if the DoubleSide material did not
        // already shade back faces. Trees are found in the LIVE scene (name-agnostic: material
        // alphaTest + instance height), so the identical code runs on the base build too.
        const cinfo = await page.evaluate(() => {
          const g = window.__game; if (!g || !g.scene || !g.player) return null;
          const V = g.camera.position.constructor; const M = g.camera.matrixWorld.constructor;
          const m = new M(); const pts = [];
          g.scene.traverse((o) => {
            // Candidates must be IDENTICAL between builds: filter on material + card size only.
            // (A count>50 filter here silently broke pose parity: chunking splits a 60-instance
            // canopy mesh into cells of 1-15, so the chunked build found different trees than
            // the base — an A/B of two different cameras, not of two builds.)
            if (!o.isInstancedMesh || !o.material || !(o.material.alphaTest > 0.3) || o.count < 1) return;
            if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
            const bs = o.geometry.boundingSphere; if (!bs || bs.radius < 1.8) return;   // leaf-scale, not grass
            o.updateWorldMatrix(true, false);
            for (let i = 0; i < o.count; i++) {
              o.getMatrixAt(i, m);
              const p = new V().setFromMatrixPosition(m).applyMatrix4(o.matrixWorld);
              pts.push({ x: p.x, y: p.y, z: p.z });
            }
          });
          if (!pts.length) return null;
          const pl = g.player.position;
          pts.sort((a, b) => ((a.x - pl.x) ** 2 + (a.z - pl.z) ** 2) - ((b.x - pl.x) ** 2 + (b.z - pl.z) ** 2));
          const t = pts[0];
          window.__WOW_DEBUG__.teleport(t.x + 2.0, t.z - 2.0);
          window.__WOW_DEBUG__.aimAt(t.x, t.z);
          const cam = g.player; cam.camDist = 4.2; cam.camPitch = -0.5;   // negative = up (seat pose uses +0.32 for down)
          return { tx: +t.x.toFixed(1), tz: +t.z.toFixed(1), trees: pts.length };
        }).catch((e) => ({ err: String(e) }));
        if (cinfo) console.log(`canopy pose: tree(${cinfo.tx},${cinfo.tz}) of ${cinfo.trees} candidates ${cinfo.err || ''}`);
      }
      await page.waitForTimeout(SETTLE);
      const probe = await page.evaluate(() => window.__probe());
      const bundle = probe ? probe.bundle : null;
      const sha = probe ? probe.build : null;
      const identity = { bundle, sha, url };
      if (!firstIdentity) firstIdentity = identity;
      // ASSERT THE ARTIFACT BEFORE MEASURING, not after: the page's own bundle name + build SHA
      // must match the checkout being tested before a single fps number is worth printing.
      if (!asserted) {
        if (EXPECT_SHA && sha !== EXPECT_SHA) {
          console.log(`REFUSING TO MEASURE: page reports build ${sha} (bundle ${bundle}), EXPECT_SHA=${EXPECT_SHA} — that port is not serving this checkout.`);
          console.log('page errors: ' + (errors.slice(0, 4).join(' | ') || 'none'));
          process.exit(2);
        }
        if (DIST && servedFiles.length && !servedFiles.includes(String(bundle || '').replace(/^\.\//, ''))) {
          console.log(`REFUSING TO MEASURE: page loaded ${bundle}, not a bundle in the served dist (${servedFiles.join(', ')}).`); process.exit(2);
        }
        console.log(`identity asserted before measurement: bundle ${bundle} · build sha ${sha}`);
        asserted = true;
      }
      if (bundle !== (firstIdentity && firstIdentity.bundle) && firstIdentity.bundle && bundle) {
        console.log('FATAL: bundle name changed mid-run ' + firstIdentity.bundle + ' -> ' + bundle); process.exit(2);
      }
      const cov = await page.evaluate((cap) => window.__coverage(cap), 1500).catch((e) => ({ err: String(e) }));
      const tag = `${cond.tier || 'adaptive'}_${cond.scale || 'gov'}${cond.hide ? '_off-' + cond.hide.replace(/,/g, '+') : ''}`;
      const file = `gate_${viewName}_${tag}.png`;
      if (SHOTS) await page.screenshot({ path: path.join(OUT, file) });
      const fpsList = []; let dist = null;
      for (let s = 0; s < SAMPLES; s++) {
        const a = await page.evaluate(() => ({ f: window.__fpsFrames, t: performance.now() }));
        await page.waitForTimeout(Math.round(SEC * 1000));
        const b = await page.evaluate(() => ({ f: window.__fpsFrames, t: performance.now() }));
        fpsList.push(r1((b.f - a.f) / ((b.t - a.t) / 1000)));
        dist = await page.evaluate(([x0, x1]) => window.__dist([x0, x1]), [a.t, b.t]).catch(() => dist);
      }
      const fpsMean = r1(fpsList.reduce((a, b) => a + b, 0) / fpsList.length);
      const fpsBest = fpsList.length ? Math.max(...fpsList) : null;
      rows.push({ view: viewName, condition: `${cond.tier || 'adaptive'}:scale=${cond.scale || 'governor'}${cond.hide ? ':off=' + cond.hide : ''}`, hide: cond.hide || null,
        servedBundle: bundle, pageBuildSha: sha, nodressApplied: probe ? probe.nodressApplied : null, fps_mean: fpsMean, fps_best: fpsBest, fps_samples: fpsList,
        frame_ms: dist ? { p50: r1(dist.p50), p95: r1(dist.p95), worst: r1(dist.worst), pctOver250: r1(dist.pctOver), n: dist.n } : null,
        tier: probe && probe.tier, governorFps: probe && probe.governorFps, renderScale: probe && probe.renderScale,
        buffer: probe ? `${probe.bufW}x${probe.bufH}` : null, effectiveMpx: probe ? r2(probe.bufW * probe.bufH / 1e6) : null,
        far: probe && probe.far, lastFrameCalls: probe && probe.lastFrameCalls, lastFrameTris: probe && probe.lastFrameTris,
        sceneDraws: probe && probe.sceneTotal ? probe.sceneTotal.draws : null, sceneTris: probe && probe.sceneTotal ? probe.sceneTotal.tris : null,
        byTopLevel: probe ? probe.byTopLevel : null,
        lod: probe ? probe.lod : null, coverage: cov, screenshot: SHOTS ? file : null, errors: errors.slice(0, 5) });
      fs.writeFileSync(path.join(OUT, 'gate_results.json'), JSON.stringify({ scenario: 'abbey_gate', partial: true, gpu, startedUtc: new Date(t0).toISOString(), rows }, null, 2));
      await ctx.close();
    }
  }
  await browser.close();
  if (srv) srv.close();
  const out = { scenario: 'abbey_gate', gpu, startedUtc: new Date(t0).toISOString(), elapsedS: Math.round((Date.now() - t0) / 1000), rows };
  fs.writeFileSync(path.join(OUT, 'gate_results.json'), JSON.stringify(out, null, 2));
  // identity assertion happens BEFORE the table is worth anything
  console.log(`served bundle from page HTML: ${firstIdentity && firstIdentity.bundle} · page build sha: ${firstIdentity && firstIdentity.sha}`);
  if (EXPECT_SHA && firstIdentity && firstIdentity.sha !== EXPECT_SHA) {
    console.log(`REFUSING TO MEASURE: page reports build ${firstIdentity && firstIdentity.sha}, EXPECT_SHA=${EXPECT_SHA} — the server is not serving this checkout's artifact.`);
    process.exit(2);
  }
  if (DIST && servedFiles.length && firstIdentity) {
    const pageBundle = String(firstIdentity.bundle || '').replace(/^\.\//, '');
    if (!servedFiles.includes(pageBundle)) {
      console.log(`REFUSING TO MEASURE: the page loaded ${pageBundle}, which is not a bundle in the dist directory served (${servedFiles.join(', ')}).`);
      process.exit(2);
    }
  }
  console.log('gpu: ' + gpu);
  const pad = (s, n) => String(s === null || s === undefined ? '-' : s).padStart(n);
  console.log(['view', 'cond', 'fps_mean', 'fps_best', 'p95', '>250ms%', 'scale', 'buffer', 'calls', 'tris_k', 'layers'].join('\t'));
  for (const r of rows) console.log([r.view, r.condition, pad(r.fps_mean, 8), pad(r.fps_best, 8), pad(r.frame_ms && r.frame_ms.p95, 5),
    pad(r.frame_ms && r.frame_ms.pctOver250, 7), pad(r.renderScale, 5), pad(r.buffer, 9), pad(r.lastFrameCalls, 5),
    pad(r.lastFrameTris ? Math.round(r.lastFrameTris / 1000) : null, 6), pad(r.coverage && r.coverage.coverageTotal, 6)].join('\t'));
  console.log('wrote ' + path.join(OUT, 'gate_results.json'));
})().catch((e) => { console.log('FATAL ' + String(e && e.stack || e)); process.exit(3); });
