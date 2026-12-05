// perf_native.cjs — the renderScale = 1.0 NATIVE row, unsoftened.
// ---------------------------------------------------------------------------
// The restated perf gate asks: publish the native (no downscale) fps per tier
// so the cost is attributed to FILL, not the compositor upscale. Round 1's
// published matrix is at each tier's OWN render scale (full 0.92 Mpx 1.6 fps /
// low 0.67 2.4 / minimal 0.28 4.0 — those Mpx ARE scales 1/0.85/0.55). Here we
// pin the tier's ART FIDELITY (?tier locks art + freezes the governor) but then
// FORCE the render backing store back to native 1.0 (renderer.setPixelRatio(1) +
// setSize(innerWidth,innerHeight,false)). The governor cannot undo it (tierLock
// freezes setTier; the only other applyViewport caller is a resize we never fire).
// Every tier now fills the SAME 1280x720 (≈0.92 Mpx), so deltas hold Mpx
// comparable and isolate where the cost actually lives.
//
// Two samples per tier (rule #7: one sample cannot resolve a 5% draw change).
// rAF fps + pacing (% frames >250 ms), canvas_px verified as the native denominator.
//
//   node perf_native.cjs <URL> <OUT_DIR> -> ONE JSON line, exit 0/1.
'use strict';
const fs = require('fs'), path = require('path');
const { chromium } = (() => { for (const m of ['playwright-core', '/app/node_modules/playwright-core', '/usr/local/lib/node_modules/playwright-core']) { try { return require(m); } catch (e) { /* next */ } } throw new Error('playwright-core not resolvable'); })();
const URL_ = process.argv[2] || 'http://127.0.0.1:4173/';
const OUT = process.argv[3] || '/app/artifacts'; fs.mkdirSync(OUT, { recursive: true });
const W = 1280, H = 720;
const IDLE_S = parseFloat(process.env.PN_IDLE || '14') || 14;
const WARMUP = parseInt(process.env.PN_WARMUP || '2500', 10) || 2500;
const READY_MS = parseInt(process.env.PN_READY_MS || '45000', 10) || 45000;
const SAMPLES = parseInt(process.env.PN_SAMPLES || '2', 10) || 2;
const r1 = (v) => (v == null ? null : Math.round(v * 10) / 10);
const withQuery = (b, q) => (q ? b + (b.includes('?') ? '&' : '?') + q : b);
const RAF = () => {
  window.__plF = 0; window.__plD = [];
  const raf = window.requestAnimationFrame.bind(window); let prev = 0;
  window.requestAnimationFrame = (cb) => raf((t) => { if (prev) { window.__plD.push(t - prev); if (window.__plD.length > 4000) window.__plD.shift(); } prev = t; window.__plF++; cb(t); });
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
  } catch (e) { /* pacing=null (UNMEASURED), never a silent pass */ }
  return { seconds: r1(dt), frames, fps: r1(fps), pacing };
}

async function sampleTier(tier) {
  const url = withQuery(URL_, `tier=${tier}`);
  const ctx = await browser.newContext({ viewport: { width: W, height: H } });
  try {
    await ctx.addInitScript(RAF);
    const page = await ctx.newPage();
    const errors = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
    page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
    await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
    await page.waitForTimeout(WARMUP);
    try { const btn = await page.$('#boot-card .boot-go'); if (btn) await btn.click({ timeout: 4000 }); else await page.mouse.click(640, 360); } catch (e) { await page.mouse.click(640, 360).catch(() => {}); }
    let st = null; const t0 = Date.now();
    while (Date.now() - t0 < READY_MS) { st = await page.evaluate(() => { const d = window.__WOW_DEBUG__, g = window.__game; let ph = null; try { ph = d && d.state ? d.state().phase : null; } catch (e) { } return { phase: ph, tier: g && g.quality ? g.quality.tier : null }; }).catch(() => null); if (st && st.phase && st.phase !== 'boot') break; await page.waitForTimeout(400); }
    await page.evaluate(() => { try { window.__WOW_DEBUG__.teleport(0, 22); } catch (e) { } try { window.__WOW_DEBUG__.aimAt(0, -2); } catch (e) { } }).catch(() => {});
    await page.waitForTimeout(2000);
    // FORCE NATIVE SCALE 1.0 (override the tier's renderScale; governor is frozen).
    await page.evaluate(() => { try { const g = window.__game; g.renderer.setPixelRatio(1); g.renderer.setSize(window.innerWidth, window.innerHeight, false); } catch (e) { } });
    await page.evaluate(() => { for (let i = 0; i < 5; i++) requestAnimationFrame(() => { }); }).catch(() => {});
    await page.waitForTimeout(1500);
    const probe = await page.evaluate(() => {
      const g = window.__game, c = document.querySelector('#game');
      let tier = null; try { tier = g && g.quality ? g.quality.tier : null; } catch (e) { }
      const derived = c && window.innerWidth ? Math.round((c.width / window.innerWidth) * 100) / 100 : null;
      const m = c ? /(\d+)x(\d+)/.exec(c.width + 'x' + c.height) : null;
      return { tier, canvas_px: c ? `${c.width}x${c.height}` : null, render_scale: derived, mpix: m ? Math.round((+m[1] * +m[2]) / 1e6 * 100) / 100 : null, tier_lock: g ? g.tierLock != null ? g.tierLock : null : null };
    }).catch(() => null);
    const s = await measure(page, IDLE_S);
    return { tier_requested: tier, url, tier_after_native_override: probe ? probe.tier : null, canvas_px: probe ? probe.canvas_px : null, render_scale_after: probe ? probe.render_scale : null, effective_mpix: probe ? probe.mpix : null, native_expected_mpix: Math.round((W * H) / 1e6 * 100) / 100, idle_fps: s.fps, frames: s.frames, pacing: s.pacing, errors };
  } finally { await ctx.close().catch(() => {}); }
}

(async () => {
  const t0 = Date.now();
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_BIN || '/usr/bin/chromium', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const native = {};
  const flush = () => fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify({ scenario: 'perf_native', partial: true, native, duration_s: r1((Date.now() - t0) / 1000) }, null, 2));
  for (const tier of ['full', 'low', 'minimal']) {
    native[tier] = { samples: [] };
    for (let i = 0; i < SAMPLES; i++) {
      try { native[tier].samples.push(await sampleTier(tier)); } catch (e) { native[tier].samples.push({ tier_requested: tier, failed: String((e && e.message) || e), errors: [] }); }
      flush();
    }
    const okS = native[tier].samples.filter((r) => !r.failed && r.frames > 5);
    native[tier].median_idle_fps = okS.length ? (okS.map((r) => r.idle_fps).sort((a, b) => a - b)[Math.floor(okS.length / 2)]) : null;
    native[tier].all_native_scale = okS.every((r) => r.render_scale_after === 1 || (r.effective_mpix && Math.abs(r.effective_mpix - r.native_expected_mpix) < 0.06));
  }
  const tiers = Object.keys(native);
  const allOk = tiers.every((t) => native[t].median_idle_fps != null && native[t].samples.filter((r) => r.errors && r.errors.length === 0).length > 0);
  const summary = {
    scenario: 'perf_native', ok: allOk,
    // The native row is a FILL-cost measurement, so it is published unsoftened. It is still
    // only fps evidence if it ran in Daytona.
    evidence_host_class: fs.existsSync('/app/dist') ? 'Daytona sandbox — fps IS valid gate evidence'
      : 'shared host — fps is NOT gate evidence (contention)',
    fps_scored_as_gate_evidence: fs.existsSync('/app/dist'),
    basis: 'renderScale FORCED to 1.0 (native backing store) with the tier ART frozen via ?tier lock; every tier fills the SAME ~0.92 Mpx so deltas hold Mpx comparable',
    url: URL_, viewport: `${W}x${H}`, samples_per_tier: SAMPLES,
    native_row: tiers.map((t) => ({ tier: t, median_idle_fps: native[t].median_idle_fps, native_scale_held: native[t].all_native_scale, samples: native[t].samples.map((r) => ({ idle_fps: r.idle_fps, mpix: r.effective_mpix, pct_over_250ms: r.pacing ? r.pacing.pct_frames_over_250ms : 'UNMEASURED' })) })),
    note: 'Compare against Round 1 published native matrix: full 0.92Mpx 1.6fps / low 0.67 2.4 / minimal 0.28 4.0 (those were at the TIER scale, NOT forced-native). If fps did not move at held Mpx, say so plainly.',
    native, duration_s: r1((Date.now() - t0) / 1000),
  };
  fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary));
  process.exitCode = summary.ok ? 0 : 1;
})().catch((e) => { try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify({ scenario: 'perf_native', ok: false, error: String((e && e.stack) || e) }, null, 2)); } catch (e2) { } console.log(JSON.stringify({ scenario: 'perf_native', ok: false, error: String((e && e.stack) || e) })); process.exitCode = 1; })
  .finally(async () => { if (browser) { try { await browser.close(); } catch (e) { /* */ } } });
