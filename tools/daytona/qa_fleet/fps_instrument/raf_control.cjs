// raf_control.cjs — rAF-SUPPLY CONTROL (qa3-fps-instrument audit, measurement 1).
// ---------------------------------------------------------------------------
// A page that runs NOTHING but a requestAnimationFrame counter, served from the
// SAME dist directory (file written at runtime into /app/dist inside the sandbox
// — never part of the repo), same 1280x720 viewport, same Chromium flags the
// abbey_fps fleet uses. If the empty page's rAF deltas also sit at p50 ~200 ms,
// the fleet's adaptive rows measure the frame supply, not the game.
//
// Second launch relaunches the SAME page with the unthrottle candidates
//   --disable-frame-rate-limit --disable-gpu-vsync --bursting-rate-limit=120
// and reports exactly what they do to the supply on this sandbox class.
//
// Contract (fleet rule): node raf_control.cjs <URL> <OUT_DIR> -> ONE JSON line
// + telemetry.json. URL comes in as .../?nosave=1 from the runner; we navigate
// to <origin>/raf_control.html instead (no game, no localStorage).
// Tunables (env): FC_SAMPLE=60 (seconds per launch)
// ---------------------------------------------------------------------------
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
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
const SAMPLE_S = parseFloat(process.env.FC_SAMPLE || '60') || 60;
const r1 = (v) => (v == null ? null : Math.round(v * 10) / 10);

// Same origin as the served game dist, same port — only the page is trivial.
const CONTROL_HTML = '<!doctype html><meta charset=utf-8><title>rAF supply control (qa3-fps-instrument)</title>\n'
  + '<body style="margin:0;background:#111"></body>\n'
  + '<script>window.__plF=0;window.__plD=[];window.__plP=[];window.__plW=[];'
  + '(function(){var raf=window.requestAnimationFrame.bind(window),pt=0,pp=0;'
  + 'var loop=function(t){var p=performance.now();'
  + 'if(pt)window.__plD.push(t-pt);if(pp)window.__plP.push(p-pp);'
  + 'pt=t;pp=p;window.__plF++;window.__plW.push(0);raf(loop);};raf(loop);})();</script>\n';

const BASE_ARGS = ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'];
const UNTHROTTLE_ARGS = ['--disable-frame-rate-limit', '--disable-gpu-vsync', '--bursting-rate-limit=120'];

function stats(arr) {
  if (!Array.isArray(arr) || arr.length < 10) return null;
  const s = arr.slice().sort((a, b) => a - b);
  const q = (p) => s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))];
  return { n: s.length, min_ms: r1(s[0]), p50_ms: r1(q(0.5)), p95_ms: r1(q(0.95)),
    max_ms: r1(s[s.length - 1]), mean_ms: r1(s.reduce((a, b) => a + b, 0) / s.length),
    pct_under_183ms: r1(s.filter((x) => x < 183).length / s.length * 100),
    pct_195_to_205: r1(s.filter((x) => x >= 195 && x <= 205).length / s.length * 100) };
}
function histogram(arr) {
  const B = [[0, 10], [10, 16.7], [16.7, 20], [20, 33.4], [33.4, 60], [60, 100], [100, 182.9],
    [182.9, 199.9], [199.9, 217], [217, 300], [300, 600], [600, Infinity]];
  const out = {};
  for (const [lo, hi] of B) out[`${lo}-${hi}`] = (arr || []).filter((x) => x >= lo && x < hi).length;
  return out;
}

async function sampleLaunch(label, extraArgs) {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_BIN || '/usr/bin/chromium', headless: true,
    args: BASE_ARGS.concat(extraArgs),
  });
  try {
    const ctx = await browser.newContext({ viewport: { width: W, height: H } });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
    const resp = await page.goto(process.env.FC_CONTROL_URL || 'http://127.0.0.1:4173/raf_control.html',
      { waitUntil: 'load', timeout: 30000 });
    if (!resp || resp.status() !== 200) throw new Error(`control page not served: ${resp && resp.status()}`);
    await page.waitForTimeout(3000);
    const a = await page.evaluate(() => ({ f: window.__plF, t: performance.now(), d: window.__plD.length }));
    await page.waitForTimeout(Math.round(SAMPLE_S * 1000));
    const b = await page.evaluate(() => ({ f: window.__plF, t: performance.now(), d: window.__plD.length,
      deltas: window.__plD.slice(0), perf: window.__plP.slice(0), work: window.__plW.slice(0),
      title: document.title }));
    const wall = (b.t - a.t) / 1000;
    const deltas = b.deltas.slice(a.d);
    return {
      label, chromium_launch_args: BASE_ARGS.concat(extraArgs),
      chromium_version: browser.version(),
      control_page: { served_status: resp.status(), document_title: b.title },
      wall_s: r1(wall), frames: b.f - a.f, fps: r1((b.f - a.f) / wall),
      raf_deltas: { stats: stats(deltas), histogram_ms: histogram(deltas),
        deltas_ms: deltas.map((x) => r1(x)).slice(0, 8000) },
      perfnow_deltas_stats: stats(b.perf.slice(a.d)),   // 2nd reading of the same supply
      errors,
    };
  } finally { await browser.close().catch(() => { /* */ }); }
}

(async () => {
  // Write the 3-line page INTO the sandbox's served dist dir (never the repo).
  fs.writeFileSync('/app/dist/raf_control.html', CONTROL_HTML);
  const t0 = Date.now();
  const launches = [];
  launches.push(await sampleLaunch('default_fleet_args', []));                    // the fleet's exact launch
  launches.push(await sampleLaunch('unthrottle_flags', UNTHROTTLE_ARGS));         // can we uncap the supply?
  const summary = {
    scenario: 'raf_control',
    ok: launches.every((l) => l.raf_deltas && l.raf_deltas.stats && l.raf_deltas.stats.n >= 100),
    purpose: 'rAF-supply floor of THIS sandbox class with an empty page: if p50 ~200 ms here, '
      + 'fleet adaptive fps is the frame supply, not the game',
    basis: `empty page, CSS ${W}x${H}, served from /app/dist (same dir/port as the game rows), `
      + `${SAMPLE_S}s sample per launch, sandbox cpus=${os.cpus().length} mem_gib=${r1(os.totalmem() / 2 ** 30)}`,
    url: URL_, clock_utc: new Date().toISOString(), duration_s: r1((Date.now() - t0) / 1000),
    launches,
  };
  fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary));
  process.exitCode = summary.ok ? 0 : 1;
})().catch((e) => {
  const msg = { scenario: 'raf_control', ok: false, error: String((e && e.stack) || e) };
  try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(msg, null, 2)); } catch (e2) { /* */ }
  console.log(JSON.stringify(msg));
  process.exitCode = 1;
});
