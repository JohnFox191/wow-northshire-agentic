// pacing_2b.cjs — DAYTONA SwiftShader pacing / hitch attribution (Round 2b deliverable 3).
// ---------------------------------------------------------------------------
// Round 2 reported (adaptive, settled minimal): p50 183 ms, p95 417 ms, WORST 2317 ms, 20% of
// frames > 250 ms. That is a hitch, not a slow average — fixing the mean without collapsing the
// tail does not pass the pacing sub-gate (<=5% frames >250 ms). This records the HONEST frame
// series from the FIRST rAF frame and a timeline of tier changes + buffer resizes, then attributes
// every >250 ms frame to one of three causes:
//   BOOT      — within the first frames after load (shader compile + first texture upload)
//   SETTLE    — within ~200 ms of a governor tier change / applyViewport buffer resize
//   STEADY    — a post-settle frame with no tier event nearby (slow-average tail / GC / driver)
// It runs THREE bases so the reader can see the tail move:
//   adaptive : the shipped default (governor live, full -> low -> minimal settling)  = Round 2's basis
//   minimal  : tier frozen at minimal (governor OFF) — isolates boot + steady from settle
//   floor    : tier frozen at a low candidate scale — shows the >250 ms tail collapsing as fps rises
//
//   node pacing_2b.cjs <URL> <OUT_DIR>
// env: FLOOR (default 0.40, the "floor" basis scale), WINDOW_MS (default 45000), STALL_MS (250),
//      BOOT_MS (window treated as boot, default 6000), SETTLE_LINK_MS (default 250).
// RUNTIME DEPENDENCY (Director fleet post-mortem, 2026-12-05): this scenario cannot run
// from a warm snapshot that lacks playwright-core — MODULE_NOT_FOUND's bare NAME read as a
// game defect; the real cause was a skipped install step, which is load-bearing. The guard
// below turns that crash into a self-explanatory artifact instead of a mystery stack.
let chromium;
try { ({ chromium } = require('playwright-core')); } catch (e) {
  console.log(JSON.stringify({ scenario: 'pacing_2b', ok: false, error: 'playwright-core is not resolvable (' + String((e && e.message) || e) + ') — cannot run from a snapshot that lacks it; run the install step or set NODE_PATH=/usr/local/lib/node_modules. NOT a game failure.' }));
  process.exit(2);
}
const fs = require('fs');
const path = require('path');
const URL_ = process.argv[2] || 'http://127.0.0.1:4173/';
const OUT = process.argv[3] || '/app/artifacts';
fs.mkdirSync(OUT, { recursive: true });
const FLOOR = parseFloat(process.env.FLOOR || '0.40') || 0.40;
const WINDOW_MS = parseInt(process.env.WINDOW_MS || '45000', 10) || 45000;
const STALL = parseFloat(process.env.STALL_MS || '250') || 250;
const BOOT_MS = parseFloat(process.env.BOOT_MS || '6000') || 6000;
const LINK = parseFloat(process.env.SETTLE_LINK_MS || '250') || 250;
const VP = { width: 1280, height: 720 };
const withQuery = (b, k, v) => `${b}${b.includes('?') ? '&' : '?'}${k}=${v}`;
const BUILD = { sha: process.env.BUILD_SHA || 'unknown', class: process.env.BUILD_CLASS || 'branch build', sha_source: 'BUILD_SHA env (git stripped from sandbox tarball)', clock: 'wall-clock rAF from first frame; run UTC ' + new Date().toISOString() };

const INIT_SCRIPT = () => {
  window.__fpsTimes = []; window.__tierLog = []; let lastTier = null, lastW = 0;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf((t) => {
    window.__fpsTimes.push(t);
    try {
      const g = window.__game;
      if (g && g.quality && g.renderer) {
        const tier = g.quality.tier, w = g.renderer.domElement.width;
        if (tier !== lastTier || w !== lastW) { window.__tierLog.push({ t: Math.round(t), tier, bufW: w, tierChanged: tier !== lastTier, bufChanged: w !== lastW }); lastTier = tier; lastW = w; }
      }
    } catch { /* ignore */ }
    cb(t);
  });
  window.__analyze = ([base, stall, bootMs, link, winMs]) => {
    const T = window.__fpsTimes; if (T.length < 3) return null;
    const t0 = T[0];
    const dl = [];
    for (let i = 1; i < T.length; i++) dl.push({ i, t: Math.round(T[i] - t0), d: Math.round(T[i] - T[i - 1]) });
    const win = dl.filter((f) => f.t <= winMs);
    const tierEvs = window.__tierLog.map((e) => Math.round(e.t - 0));
    const nearTier = (t) => window.__tierLog.some((e) => (e.tierChanged || e.bufChanged) && Math.abs((e.t - t0) - t) <= link);
    const cls = (f) => (f.t <= bootMs ? 'BOOT' : nearTier(f.t) ? 'SETTLE' : 'STEADY');
    const stalls = win.filter((f) => f.d > stall);
    const byClass = { BOOT: 0, SETTLE: 0, STEADY: 0 }; stalls.forEach((f) => { byClass[cls(f)]++; });
    const sorted = win.map((f) => f.d).sort((a, b) => a - b);
    const at = (p) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(p * (sorted.length - 1)))] : null);
    const worst = win.length ? win.reduce((m, f) => (f.d > m.d ? f : m), win[0]) : null;
    // steady window = frames strictly after boot AND after the LAST tier/buffer event + 1 s
    const lastEv = window.__tierLog.length ? Math.round(window.__tierLog[window.__tierLog.length - 1].t - t0) : 0;
    const steadyStart = Math.max(bootMs, lastEv + 1000);
    const steady = win.filter((f) => f.t >= steadyStart);
    const steadyOver = steady.filter((f) => f.d > stall).length;
    return { nFrames: win.length, totalFrames: T.length, p50: at(0.5), p95: at(0.95), p99: at(0.99),
      worst: worst ? { d: worst.d, t: worst.t, index: worst.i, class: cls(worst) } : null,
      stalls: stalls.length, pctStall: win.length ? +(stalls.length / win.length * 100).toFixed(1) : null,
      stallsByClass: byClass,
      steady: { from_ms: steadyStart, n: steady.length, over: steadyOver, pctOver: steady.length ? +(steadyOver / steady.length * 100).toFixed(1) : null },
      topWorst: win.slice().sort((a, b) => b.d - a.d).slice(0, 8).map((f) => ({ d: f.d, t: f.t, index: f.i, class: cls(f) })),
      tierTimeline: window.__tierLog.map((e) => ({ t_ms: Math.round(e.t - t0), tier: e.tier, bufW: e.bufW, tierChanged: e.tierChanged, bufChanged: e.bufChanged })) };
  };
};

async function newCtx(browser, initFn) {
  const ctx = await browser.newContext({ viewport: VP }); await ctx.addInitScript(initFn); return ctx;
}

(async () => {
  const t0 = Date.now();
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const modes = [
    { tag: 'adaptive', url: URL_ },
    { tag: 'minimal', url: withQuery(URL_, 'tier', 'minimal') },
    { tag: `floor_${FLOOR}`, url: withQuery(URL_, 'tier', 'minimal') + `&scale=${FLOOR}` },
  ];
  const out = {};
  const flush = () => fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify({ scenario: 'pacing_2b', partial: true, out }, null, 2));
  for (const m of modes) {
    const ctx = await browser.newContext({ viewport: VP }); await ctx.addInitScript(INIT_SCRIPT); const page = await ctx.newPage(); const errors = [];
    page.on('console', (mm) => { if (mm.type() === 'error') errors.push(mm.text()); }); page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(m.url, { waitUntil: 'networkidle', timeout: 60000 });
    await page.mouse.click(VP.width / 2, VP.height / 2);
    await page.waitForTimeout(1500);
    await page.evaluate(([x, z]) => window.__WOW_DEBUG__ && window.__WOW_DEBUG__.teleport(x, z), [0, 34]).catch(() => {});
    await page.evaluate(([x, z]) => window.__WOW_DEBUG__ && window.__WOW_DEBUG__.aimAt(x, z), [0, -10]).catch(() => {});
    // let the FULL analysis window elapse (governor settles + steady runs) before reading the series
    await page.waitForTimeout(WINDOW_MS);
    const res = await page.evaluate(([b, stall, bootMs, link, winMs]) => {
      const a = window.__analyze([b, stall, bootMs, link, winMs]);
      const g = window.__game;
      return { analyze: a, game: g ? { tier: g.quality.tier, renderScale: g.renderScale, bufW: g.renderer.domElement.width, bufH: g.renderer.domElement.height, fps_reported: g.quality.fps } : null };
    }, [0, STALL, BOOT_MS, LINK, WINDOW_MS]).catch((e) => ({ err: String(e) }));
    out[m.tag] = { url: m.url, errors: errors.slice(0, 6), ...res };
    flush();
    await ctx.close();
  }
  await browser.close();
  const summary = { scenario: 'pacing_2b', build: BUILD, ok: Object.keys(out).length === modes.length,
    basis: 'Daytona SwiftShader, wall-clock rAF from frame 0, CSS 1280x720, abbey_exterior pose',
    thresholds: { stall_ms: STALL, boot_ms: BOOT_MS, settle_link_ms: LINK, window_ms: WINDOW_MS },
    modes: out, n: Object.keys(out).length, duration_s: Math.round((Date.now() - t0) / 100) / 10 };
  fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary));
  process.exit(summary.ok ? 0 : 1);
})().catch((e) => { const msg = { scenario: 'pacing_2b', ok: false, error: String((e && e.stack) || e) }; try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(msg, null, 2)); } catch { /* ignore */ } console.log(JSON.stringify(msg)); process.exit(1); });
