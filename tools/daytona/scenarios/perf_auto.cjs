// perf_auto.cjs — the GATE measurement: the LIVE adaptive governor, settled.
// ---------------------------------------------------------------------------
// Restated gate: ">=10 fps at CSS 1280x720 with the game's own adaptive
// renderScale enabled (floor 0.55), in the tier the governor settles to, wall-
// clock rAF, in Daytona", plus "no more than 5% of frames exceed 250 ms".
// So: boot with NO ?tier param (tierLock=false -> the B17 hysteresis governor
// runs and steps the tier DOWN as the real frame time demands), let it settle,
// then sample. We record WHICH tier it settles to and the renderScale that
// tier implies (full 1.0 / low 0.85 / minimal 0.55), the canvas backing-store
// Mpx, idle rAF fps, and the pacing distribution. Two samples.
//
// This is NOT the locked-tier matrix (perf_locked.cjs). It answers the single
// question the gate turns on: can the auto-quality game actually hold >=10 fps
// + pacing on this hardware — and if it cannot, name the tier it settled to and
// say plainly that the target is not met.
//
//   node perf_auto.cjs <URL> <OUT_DIR> -> ONE JSON line, exit 0/1.
'use strict';
const fs = require('fs'), path = require('path');
const { chromium } = (() => { for (const m of ['playwright-core', '/app/node_modules/playwright-core', '/usr/local/lib/node_modules/playwright-core']) { try { return require(m); } catch (e) { /* next */ } } throw new Error('playwright-core not resolvable'); })();
const URL_ = process.argv[2] || 'http://127.0.0.1:4173/';
const OUT = process.argv[3] || '/app/artifacts'; fs.mkdirSync(OUT, { recursive: true });
const W = 1280, H = 720;
const SETTLE_S = parseFloat(process.env.PA_SETTLE || '70') || 70;   // give the governor room to step down
const SAMPLE_S = parseFloat(process.env.PA_SAMPLE || '20') || 20;
const WARMUP = parseInt(process.env.PA_WARMUP || '2500', 10) || 2500;
const READY_MS = parseInt(process.env.PA_READY_MS || '45000', 10) || 45000;
const SAMPLES = parseInt(process.env.PA_SAMPLES || '2', 10) || 2;
const GATE_FPS = parseFloat(process.env.PA_GATE_FPS || '10') || 10;
const r1 = (v) => (v == null ? null : Math.round(v * 10) / 10);
const RAF = () => {
  window.__plF = 0; window.__plD = [];
  const raf = window.requestAnimationFrame.bind(window); let prev = 0;
  window.requestAnimationFrame = (cb) => raf((t) => { if (prev) { window.__plD.push(t - prev); if (window.__plD.length > 5000) window.__plD.shift(); } prev = t; window.__plF++; cb(t); });
};
let browser = null;

async function measure(page, seconds) {
  const a = await page.evaluate(() => ({ f: window.__plF, t: performance.now(), d: (window.__plD || []).length }));
  await page.waitForTimeout(Math.round(seconds * 1000));
  const b = await page.evaluate(() => ({ f: window.__plF, t: performance.now(), d: (window.__plD || []).length }));
  const dt = (b.t - a.t) / 1000, frames = b.f - a.f, fps = dt > 0 ? frames / dt : 0;
  let pacing = null;
  try {
    const all = await page.evaluate(([from, to]) => (window.__plD || []).slice(from, to), [a.d, b.d]);
    if (Array.isArray(all) && all.length) {
      const s = all.slice().sort((x, y) => x - y); const q = (p) => s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))];
      const over250 = all.filter((x) => x > 250).length;
      pacing = { frames_in_window: all.length, p50_ms: Math.round(q(0.5)), p95_ms: Math.round(q(0.95)), worst_ms: Math.round(s[s.length - 1]), over_250ms: over250, pct_frames_over_250ms: Math.round((over250 / all.length) * 1000) / 10, pacing_ok: (over250 / all.length) <= 0.05 };
    }
  } catch (e) { /* UNMEASURED */ }
  return { seconds: r1(dt), frames, fps: r1(fps), pacing };
}
async function probe(page) {
  return page.evaluate(() => {
    const g = window.__game, c = document.querySelector('#game');
    let tier = null, fps = null; try { tier = g && g.quality ? g.quality.tier : null; fps = g && g.quality ? g.quality.fps : null; } catch (e) { }
    const derived = c && window.innerWidth ? Math.round((c.width / window.innerWidth) * 100) / 100 : null;
    const m = c ? /(\d+)x(\d+)/.exec(c.width + 'x' + c.height) : null;
    let ph = null; try { ph = window.__WOW_DEBUG__ && window.__WOW_DEBUG__.state ? window.__WOW_DEBUG__.state().phase : null; } catch (e) { }
    return { phase: ph, tier, governor_fps: fps, render_scale: derived, canvas_px: c ? `${c.width}x${c.height}` : null, mpix: m ? Math.round((+m[1] * +m[2]) / 1e6 * 100) / 100 : null, tier_lock: g ? g.tierLock != null ? g.tierLock : null : null };
  }).catch(() => null);
}

async function sample() {
  const ctx = await browser.newContext({ viewport: { width: W, height: H } });
  try {
    await ctx.addInitScript(RAF);
    const page = await ctx.newPage();
    const errors = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
    page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
    await page.goto(URL_, { waitUntil: 'networkidle', timeout: 60000 });   // NO ?tier -> live governor
    await page.waitForTimeout(WARMUP);
    try { const btn = await page.$('#boot-card .boot-go'); if (btn) await btn.click({ timeout: 4000 }); else await page.mouse.click(640, 360); } catch (e) { await page.mouse.click(640, 360).catch(() => {}); }
    let st = null; const t0 = Date.now();
    while (Date.now() - t0 < READY_MS) { st = await probe(page); if (st && st.phase && st.phase !== 'boot') break; await page.waitForTimeout(400); }
    await page.evaluate(() => { try { window.__WOW_DEBUG__.teleport(0, 22); } catch (e) { } try { window.__WOW_DEBUG__.aimAt(0, -2); } catch (e) { } }).catch(() => {});
    // Let the governor run + settle: it needs >=30 raw samples (>=~15 s at ~2 fps) + 8 s grace + 5 s dwell.
    const tierTrail = [];
    const trailT0 = Date.now();
    let lastTier = null;
    while ((Date.now() - trailT0) / 1000 < SETTLE_S) {
      const p = await probe(page); if (p && p.tier && p.tier !== lastTier) { tierTrail.push({ t_s: Math.round((Date.now() - trailT0) / 1000), tier: p.tier, render_scale: p.render_scale }); lastTier = p.tier; }
      // keep it "playing" — nudge the camera so sway/culling cost is real
      await page.keyboard.down('KeyW'); await page.waitForTimeout(600); await page.keyboard.up('KeyW');
      await page.waitForTimeout(400);
    }
    const atSample = await probe(page);
    await page.screenshot({ path: path.join(OUT, `auto_settled.jpg`), type: 'jpeg', quality: 88 });
    const s = await measure(page, SAMPLE_S);
    const after = await probe(page);
    return { settled_tier: atSample ? atSample.tier : null, render_scale: atSample ? atSample.render_scale : null, effective_mpix: atSample ? atSample.mpix : null, canvas_px: atSample ? atSample.canvas_px : null, governor_fps: atSample ? atSample.governor_fps : null, tier_lock: atSample ? atSample.tier_lock : null, tier_trail: tierTrail, idle_fps: s.fps, frames: s.frames, pacing: s.pacing, tier_still_same_after: !!(after && atSample && after.tier === atSample.tier), errors };
  } finally { await ctx.close().catch(() => {}); }
}

(async () => {
  const t0 = Date.now();
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_BIN || '/usr/bin/chromium', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const samples = [];
  const flush = () => fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify({ scenario: 'perf_auto', partial: true, samples, duration_s: r1((Date.now() - t0) / 1000) }, null, 2));
  for (let i = 0; i < SAMPLES; i++) { try { samples.push(await sample()); } catch (e) { samples.push({ failed: String((e && e.message) || e), errors: [] }); } flush(); }
  const okS = samples.filter((r) => !r.failed && r.frames > 5);
  const fpsList = okS.map((r) => r.idle_fps).filter((x) => x != null).sort((a, b) => a - b);
  const medianFps = fpsList.length ? fpsList[Math.floor(fpsList.length / 2)] : null;
  const settledTiers = okS.map((r) => r.settled_tier).filter(Boolean);
  const settledTier = settledTiers.length ? settledTiers[settledTiers.length - 1] : null;
  const pacingList = okS.map((r) => r.pacing).filter(Boolean);
  const fpsMeasured = medianFps != null;
  const pacingMeasured = pacingList.length === SAMPLES && pacingList.length > 0;
  const fpsPass = fpsMeasured && medianFps >= GATE_FPS;
  const pacingPass = pacingMeasured && pacingList.every((p) => p.pacing_ok === true);
  const summary = {
    scenario: 'perf_auto', ok: fpsMeasured && pacingMeasured,
    gate: {
      criterion: `>= ${GATE_FPS} fps at CSS ${W}x${H} with adaptive renderScale (floor 0.55) in the settled tier, wall rAF, AND <=5% frames >250ms`,
      settled_tier: settledTier, settled_render_scale: okS[okS.length - 1] ? okS[okS.length - 1].render_scale : null,
      median_idle_fps: medianFps, fps_measured: fpsMeasured, fps_ge_target: fpsPass,
      pacing_measured: pacingMeasured, pacing_within_5pct: pacingPass,
      verdict: !fpsMeasured || !pacingMeasured ? 'UNMEASURED' : (fpsPass && pacingPass ? 'PASS' : 'NOT MET'),
    },
    basis: 'live auto-governor (no ?tier); governor steps full->low->minimal on real frame time; renderScale 1.0/0.85/0.55',
    url: URL_, viewport: `${W}x${H}`, gate_fps_target: GATE_FPS, samples_per_run: SAMPLES, samples, duration_s: r1((Date.now() - t0) / 1000),
  };
  fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary));
  process.exitCode = summary.ok ? 0 : 1;
})().catch((e) => { try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify({ scenario: 'perf_auto', ok: false, error: String((e && e.stack) || e) }, null, 2)); } catch (e2) { } console.log(JSON.stringify({ scenario: 'perf_auto', ok: false, error: String((e && e.stack) || e) })); process.exitCode = 1; })
  .finally(async () => { if (browser) { try { await browser.close(); } catch (e) { /* */ } } });
