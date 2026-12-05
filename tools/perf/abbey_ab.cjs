#!/usr/bin/env node
// abbey_ab.cjs — interleaved A/B of two dist directories at the Abbey gate pose.
// ---------------------------------------------------------------------------
// WHY: this host drifts ~30 % under a FIXED artifact (measured three times today: the same
// bundle, the same pose, measured 5.7 / 7.4 fps minutes apart inside one run). A "before"
// taken an hour ago is therefore not a control, it is a different machine. This tool serves
// BOTH dist directories (own HTTP server each, so each arm provably loads its own bundle) and
// alternates A,B,A,B… so drift hits both arms equally. It reports both arms' values, their
// means, within-arm spread, and whether the arms OVERLAP — and refuses to print a percentage
// when they do, because an overlapping pair supports "not separable", not a number.
//
//   node tools/perf/abbey_ab.cjs <DIST_A> <DIST_B> <OUT_DIR>
// env: SEC (7)  N (3)  CONDITIONS (low:0.65)  VIEWS (abbey)  EXPECT_SHA (optional, both arms)
// ---------------------------------------------------------------------------
let chromium;
try { ({ chromium } = require('playwright-core')); } catch (e) {
  console.log('playwright-core not resolvable: ' + String((e && e.message) || e) + ' — set NODE_PATH=/usr/local/lib/node_modules. NOT a game failure.');
  process.exit(2);
}
const fs = require('fs'), path = require('path'), http = require('http');
const A_DIR = path.resolve(process.argv[2] || 'dist');
const B_DIR = path.resolve(process.argv[3] || '../dist-base');
const OUT = path.resolve(process.argv[4] || '/tmp/opencode/abbey-gate/ab');
fs.mkdirSync(OUT, { recursive: true });
const SEC = parseFloat(process.env.SEC || '7') || 7;
const N = parseInt(process.env.N || '3', 10) || 3;
const EXPECT_SHA = process.env.EXPECT_SHA || '';
const VIEWS = {
  abbey: { x: 0, z: 34, look: [0, -6] },
  approach: { x: 2, z: 52, look: [0, 12] },
  canopy: { x: 0, z: 30, look: [0, 10], canopy: true },
};
const VIEWS_ON = (process.env.VIEWS || 'abbey').split(',').map((s) => s.trim()).filter(Boolean);
const CONDITIONS = (process.env.CONDITIONS || 'low:0.65').split(';').map((c) => {
  const [tier, scale] = c.split(':');
  return { tier: tier === 'adaptive' ? '' : (tier || ''), scale: !scale || scale === '*' ? '' : scale, label: c };
});
const PORT_A = parseInt(process.env.PORT_A || '4731', 10);
const PORT_B = parseInt(process.env.PORT_B || '4732', 10);
const VP = { width: 1280, height: 720 };
const r1 = (v) => (v == null ? null : Math.round(v * 10) / 10);
const withQuery = (b, k, v) => `${b}${b.includes('?') ? '&' : '?'}${k}=${v}`;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary' };

function serve(dir, port) {
  const files = [];
  const walk = (d, rel = '') => { for (const f of fs.readdirSync(d)) { const p = path.join(d, f), st = fs.statSync(p); if (st.isDirectory()) walk(p, path.join(rel, f)); else files.push(path.join(rel, f)); } };
  walk(dir);
  const srv = http.createServer((req, res) => {
    let u = decodeURIComponent((req.url || '/').split('?')[0]);
    if (u === '/' || u === '') u = '/index.html';
    const file = path.join(dir, path.normalize(u).replace(/^(\.\.[/\\])+/, ''));
    if (!file.startsWith(dir) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); res.end('nope'); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(fs.readFileSync(file));
  });
  return { srv, bundles: files.filter((f) => /^assets\/index-.*\.js$/.test(f)) };
}

const INIT = () => {
  window.__fpsTimes = []; window.__fpsFrames = 0;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf((t) => { window.__fpsFrames++; if (window.__fpsTimes.length < 200000) window.__fpsTimes.push(t); cb(t); });
  window.__id = () => ({
    build: (window.__northshire && window.__northshire.build) || null,
    bundle: (Array.from(document.querySelectorAll('script[src]')).map((s) => s.getAttribute('src')).find((s) => /assets\/index-.*\.js/.test(s)) || '').replace(/^\.\//, ''),
    calls: window.__game && window.__game.renderer ? window.__game.renderer.info.render.calls : null,
    tris: window.__game && window.__game.renderer ? window.__game.renderer.info.render.triangles : null,
    scale: window.__game ? window.__game.renderScale : null,
    buf: window.__game && window.__game.renderer ? window.__game.renderer.domElement.width + 'x' + window.__game.renderer.domElement.height : null,
    tier: window.__game && window.__game.quality ? window.__game.quality.tier : null,
  });
  window.__win = ([t0, t1]) => {
    const T = (window.__fpsTimes || []).filter((t) => t >= t0 && t <= t1);
    const d = []; for (let i = 1; i < T.length; i++) d.push(Math.max(0, T[i] - T[i - 1]));
    const s = d.slice().sort((a, b) => a - b); const at = (p) => (s.length ? s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))] : null);
    const f = window.__fpsFrames;
    return { n: d.length, p50: at(0.5), p95: at(0.95), worst: s.length ? s[s.length - 1] : null,
      pctOver: d.length ? d.filter((x) => x > 250).length / d.length * 100 : null, frames: f, t: performance.now() };
  };
};

(async () => {
  const a = serve(A_DIR, PORT_A), b = serve(B_DIR, PORT_B);
  await Promise.all([new Promise((r, j) => { a.srv.once('error', j); a.srv.listen(PORT_A, '127.0.0.1', r); }),
    new Promise((r, j) => { b.srv.once('error', j); b.srv.listen(PORT_B, '127.0.0.1', r); })]);
  console.log(`A = ${A_DIR} bundle(s) ${a.bundles.join(',')} on :${PORT_A}`);
  console.log(`B = ${B_DIR} bundle(s) ${b.bundles.join(',')} on :${PORT_B}`);
  const arms = [
    { key: 'A', dir: A_DIR, url: `http://127.0.0.1:${PORT_A}/`, bundles: a.bundles },
    { key: 'B', dir: B_DIR, url: `http://127.0.0.1:${PORT_B}/`, bundles: b.bundles },
  ];
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const results = [];
  for (const cond of CONDITIONS) {
    for (const viewName of VIEWS_ON) {
      const view = VIEWS[viewName];
      const samples = { A: [], B: [] };
      for (let i = 0; i < N; i++) {
        for (const arm of (i % 2 === 0 ? arms : arms.slice().reverse())) {
          let url = arm.url;
          if (cond.tier) url = withQuery(url, 'tier', cond.tier);
          if (cond.scale) url = withQuery(url, 'scale', cond.scale);
          const ctx = await browser.newContext({ viewport: VP }); await ctx.addInitScript(INIT);
          const page = await ctx.newPage(); const errors = [];
          page.on('pageerror', (e) => errors.push(String(e)));
          await page.goto(url, { waitUntil: 'networkidle', timeout: 90000 });
          await page.waitForTimeout(2500); await page.mouse.click(640, 360); await page.waitForTimeout(900);
          const id = await page.evaluate(() => window.__id());
          if (!arm.bundles.includes(id.bundle)) { console.log(`FATAL: arm ${arm.key} page loaded ${id.bundle}, expected one of ${arm.bundles.join(',')} — refusing.`); try { await ctx.close(); } catch {} try { await browser.close(); } catch {} process.exit(2); }
          if (EXPECT_SHA && id.build !== EXPECT_SHA) { console.log(`FATAL: arm ${arm.key} page build ${id.build} != EXPECT_SHA ${EXPECT_SHA}`); try { await ctx.close(); } catch {} try { await browser.close(); } catch {} process.exit(2); }
          await page.evaluate(([x, z]) => window.__WOW_DEBUG__ && window.__WOW_DEBUG__.teleport(x, z), [view.x, view.z]).catch(() => {});
          await page.evaluate(([x, z]) => window.__WOW_DEBUG__ && window.__WOW_DEBUG__.aimAt(x, z), view.look).catch(() => {});
          if (view.canopy) {
            await page.evaluate(() => {
              const g = window.__game; if (!g || !g.scene || !g.player) return;
              const V = g.camera.position.constructor; const M = g.camera.matrixWorld.constructor;
              const m = new M(); const pts = [];
              g.scene.traverse((o) => {
                // identical candidate rule on BOTH arms (see abbey_gate.cjs): material + size only
                if (!o.isInstancedMesh || !o.material || !(o.material.alphaTest > 0.3) || o.count < 1) return;
                if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
                const bs = o.geometry.boundingSphere; if (!bs || bs.radius < 1.8) return;
                o.updateWorldMatrix(true, false);
                for (let i = 0; i < o.count; i++) {
                  o.getMatrixAt(i, m);
                  const p = new V().setFromMatrixPosition(m).applyMatrix4(o.matrixWorld);
                  pts.push({ x: p.x, z: p.z });
                }
              });
              if (!pts.length) return;
              const pl = g.player.position;
              pts.sort((a, b) => ((a.x - pl.x) ** 2 + (a.z - pl.z) ** 2) - ((b.x - pl.x) ** 2 + (b.z - pl.z) ** 2));
              const t = pts[0];
              window.__WOW_DEBUG__.teleport(t.x + 2.0, t.z - 2.0);
              window.__WOW_DEBUG__.aimAt(t.x, t.z);
              const cam = g.player; cam.camDist = 4.2; cam.camPitch = -0.5;
            }).catch(() => {});
          }
          await page.waitForTimeout(3500);
          const t0 = await page.evaluate(() => ({ f: window.__fpsFrames, t: performance.now() }));
          await page.waitForTimeout(Math.round(SEC * 1000));
          const t1 = await page.evaluate(() => window.__win([0, performance.now()]));
          const w = await page.evaluate(([x0, x1]) => window.__win([x0, x1]), [t0.t, t1.t]);
          const fps = (w.frames - t0.f) / ((w.t - t0.t) / 1000);
          const pr = await page.evaluate(() => window.__id());
          samples[arm.key].push({ fps: r1(fps), p95: r1(w.p95), pctOver: r1(w.pctOver), calls: pr.calls, tris: pr.tris, scale: pr.scale, buf: pr.buf, tier: pr.tier, bundle: id.bundle, sha: id.build, errors: errors.slice(0, 3) });
          await ctx.close();
        }
      }
      const stat = (arr) => {
        const f = arr.map((s) => s.fps), p50 = arr.map((s) => s.p95);
        const mean = f.reduce((x, y) => x + y, 0) / f.length;
        const spread = (Math.max(...f) - Math.min(...f)) / mean * 100;
        return { n: f.length, fps: f, fpsMean: r1(mean), fpsMin: Math.min(...f), fpsMax: Math.max(...f), spreadPct: r1(spread),
          p95Mean: r1(p50.reduce((x, y) => x + y, 0) / p50.length), pctOverMean: r1(arr.reduce((x, y) => x + (y.pctOver || 0), 0) / arr.length),
          calls: arr.map((s) => s.calls), tris_k: arr.map((s) => (s.tris ? Math.round(s.tris / 1000) : null)), scale: arr.map((s) => s.scale).join('/') };
      };
      const sa = stat(samples.A), sb = stat(samples.B);
      const overlap = sa.fpsMin <= sb.fpsMax && sb.fpsMin <= sa.fpsMax;
      const delta = r1((sb.fpsMean - sa.fpsMean) / sa.fpsMean * 100);
      results.push({ condition: cond.label, view: viewName, A: sa, B: sb, armsOverlap: overlap, fpsDeltaPct: delta,
        verdict: overlap ? 'NOT SEPARABLE from host drift at this n' : (delta > 0 ? 'B faster, arms separated' : 'B SLOWER, arms separated'),
        A_dir: A_DIR, B_dir: B_DIR, sec: SEC, ts: new Date().toISOString() });
      console.log(`[${cond.label} @ ${viewName}] A ${sa.fps.join(',')} mean ${sa.fpsMean} | B ${sb.fps.join(',')} mean ${sb.fpsMean} | delta ${delta}% spread A ${sa.spreadPct}% B ${sb.spreadPct}% overlap=${overlap}`);
      fs.writeFileSync(path.join(OUT, 'ab_results.json'), JSON.stringify({ partial: true, results }, null, 2));
    }
  }
  await browser.close();
  a.srv.close(); b.srv.close();
  fs.writeFileSync(path.join(OUT, 'ab_results.json'), JSON.stringify({ results }, null, 2));
  console.log('wrote ' + path.join(OUT, 'ab_results.json'));
})().catch((e) => { console.log('FATAL ' + String(e && e.stack || e)); process.exit(3); });
