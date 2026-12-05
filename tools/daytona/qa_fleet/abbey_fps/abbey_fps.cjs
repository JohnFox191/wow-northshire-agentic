// abbey_fps.cjs — ONE sandbox, ONE branch's dist, the whole Round-3 Abbey FPS protocol.
// ---------------------------------------------------------------------------
// Lane: qa-review-daytona-fleet / fleet-abbey-fps (task_1a8d97e0f61b).
//
// Why a new scenario instead of three stock ones: perf_locked.cjs already owns the
// locked-tier protocol AT the Abbey plaza pose and its method is copied verbatim
// here (same pose teleport(0,22)+aimAt(0,-2), same rAF-delta capture, same
// p50/p95/worst/%>250ms pacing, same tier-provenance rule: authoritative
// window.__game.quality.tier first, backing-store megapixels as the cost
// denominator); perf_native.cjs owns the forced renderScale=1.0 override (also
// copied); but perf_adaptive.cjs measures at the SPAWN, not the Abbey viewpoint,
// and the Round-3 protocol demands the adaptive verdict AT the densest showcase
// view. One row per branch also means one sandbox per branch, which is 10
// sandboxes instead of 30 inside the shared fleet cap. Each phase runs in its own
// browser CONTEXT (fresh page, fresh boot, fresh localStorage) exactly as the
// stock scenarios do per tier — no phase contaminates another.
//
// Phases (all at CSS 1280x720, all idle samples at the Abbey plaza pose):
//   locked_full        ?tier=full  — governor FROZEN; cost attribution row.
//   locked_full_noland ?tier=full&noland=1 — same build, same pose, only the
//                      Round-3 landmark packs off (aa2bf95 seam). Env AB_NOLAND=1
//                      enables; absent elsewhere. A/B delta needs no second build.
//   adaptive           no ?tier — live governor; GATE ROW: >=10 fps AND <=5% of
//                      frames >250 ms, published with the tier AND the renderScale
//                      (derived from the backing store) it settled on.
//   native_full        ?tier=full then renderer.setPixelRatio(1)+setSize — the
//                      unsoftened native 0.92-Mpx fill-cost row, never blended
//                      into the adaptive verdict.
//
// Contract (fleet rule): node abbey_fps.cjs <URL> <OUT_DIR> -> ONE JSON line +
// telemetry.json (flushed after every phase so a truncated run keeps real data).
// URL already carries ?nosave=1 from the runner; phase params are appended.
// Tunables (env): AB_IDLE=18  AB_ADAPT_WIN=35  AB_SETTLE_MS=110000
//                 AB_READY_MS=60000  AB_NOLAND=0|1  AB_WARMUP=2200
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
const IDLE_S = parseFloat(process.env.AB_IDLE || '18') || 18;
const ADAPT_WIN = parseInt(process.env.AB_ADAPT_WIN || '35', 10) || 35;
const SETTLE_MS = parseInt(process.env.AB_SETTLE_MS || '110000', 10) || 110000;
const READY_MS = parseInt(process.env.AB_READY_MS || '60000', 10) || 60000;
const WARMUP = parseInt(process.env.AB_WARMUP || '2200', 10) || 2200;
const WANT_NOLAND = /^(1|true|yes)$/i.test(process.env.AB_NOLAND || '');
const r1 = (v) => (v == null ? null : Math.round(v * 10) / 10);
const withQuery = (base, qs) => (qs ? base + (base.includes('?') ? '&' : '?') + qs : base);

// ── page-side primitives (patterns verbatim from perf_locked.cjs) ──────────
const RAF = () => {
  window.__plF = 0; window.__plD = [];
  const raf = window.requestAnimationFrame.bind(window);
  let prev = 0;
  window.requestAnimationFrame = (cb) => raf((t) => {
    if (prev) { window.__plD.push(t - prev); if (window.__plD.length > 6000) window.__plD.shift(); }
    prev = t; window.__plF++; cb(t);
  });
};
const QPROBE = () => {
  const g = window.__game, d = window.__WOW_DEBUG__;
  let st = null; try { st = d && typeof d.state === 'function' ? d.state() : null; } catch (e) { /* */ }
  // Tier provenance (perf_locked QA-1 ruling): the runtime object is authoritative;
  // the DebugSnapshot contract omits tier at some SHAs — report the gap, don't hide it.
  const runtimeQ = g && g.quality ? g.quality : null;
  const c = document.querySelector('#game');
  const derived = c && window.innerWidth ? Math.round((c.width / window.innerWidth) * 100) / 100 : null;
  const m = c ? /(\d+)x(\d+)/.exec(c.width + 'x' + c.height) : null;
  return {
    tier: runtimeQ ? runtimeQ.tier : null,
    governor_fps: runtimeQ ? runtimeQ.fps : null,
    render_scale: derived,
    render_scale_declared: g ? (g.renderScale != null ? g.renderScale : null) : null,
    tier_lock: g ? (g.tierLock != null ? g.tierLock : null) : null,
    phase: st ? st.phase : null,
    build_version: (window.__northshire && window.__northshire.version) || null,
    css_px: c ? `${window.innerWidth}x${window.innerHeight}` : null,
    canvas_px: c ? `${c.width}x${c.height}` : null,
    effective_mpix: m ? Math.round((+m[1] * +m[2]) / 1e6 * 100) / 100 : null,
  };
};
// Draw/triangle census from the game's own window.__PERF_CENSUS__ (PERF-3 hook):
// the row's OWN attribution data for the REPORT's one-line cost verdict.
const CENSUS = () => {
  try {
    const c = window.__PERF_CENSUS__;
    if (!c) return { present: false, why: 'no __PERF_CENSUS__ at this SHA' };
    const raw = typeof c === 'function' ? c() : c;
    const rows = (raw && raw.SCENE_TOTAL && raw.SCENE_TOTAL.byTopLevel) || [];
    const dressRe = /dress|prop|landmark|forma|tree|grass|veget/i;
    const top = rows.slice(0, 10).map((r) => ({ child: r.child, draws: r.draws, tris_k: Math.round(r.tris / 100) / 10 }));
    const dressing = rows.filter((r) => dressRe.test(r.child))
      .reduce((a, r) => ({ draws: a.draws + r.draws, tris_k: a.tris_k + Math.round(r.tris / 100) / 10 }), { draws: 0, tris_k: 0 });
    return {
      present: true,
      scene_total: { draws: raw.SCENE_TOTAL.draws, tris_k: Math.round(raw.SCENE_TOTAL.tris / 100) / 10 },
      last_frame_calls: raw.lastFrameCalls, last_frame_tris_k: raw.lastFrameTris != null ? Math.round(raw.lastFrameTris / 100) / 10 : null,
      top_rows: top, dressing_rows_combined: dressing,
    };
  } catch (e) { return { present: false, why: 'census threw: ' + String(e).slice(0, 120) }; }
};

function pacing(all) {
  if (!Array.isArray(all) || all.length < 10) return null;   // UNMEASURED, never a silent pass
  const s = all.slice().sort((x, y) => x - y);
  const q = (p) => s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))];
  const over250 = all.filter((x) => x > 250).length;
  return {
    frames_in_window: all.length, p50_ms: Math.round(q(0.5)), p95_ms: Math.round(q(0.95)),
    worst_ms: Math.round(s[s.length - 1]), over_250ms: over250,
    pct_frames_over_250ms: Math.round((over250 / all.length) * 1000) / 10,
    pacing_ok: (over250 / all.length) <= 0.05,
  };
}

// ── driver ──────────────────────────────────────────────────────────────────
let __browser = null;
const t0 = Date.now();
const results = {};
const flush = () => fs.writeFileSync(path.join(OUT, 'telemetry.json'),
  JSON.stringify({ scenario: 'abbey_fps', partial: true, phases: results, url: URL_, clock_utc: new Date().toISOString(), duration_s: r1((Date.now() - t0) / 1000) }, null, 2));

async function measure(page, seconds) {
  const a = await page.evaluate(() => ({ f: window.__plF, t: performance.now(), d: (window.__plD || []).length }));
  await page.waitForTimeout(Math.round(seconds * 1000));
  const b = await page.evaluate(() => ({ f: window.__plF, t: performance.now(), d: (window.__plD || []).length }));
  const dt = (b.t - a.t) / 1000, frames = b.f - a.f;
  let deltas = [];
  try { deltas = await page.evaluate(([from, to]) => (window.__plD || []).slice(from, to), [a.d, b.d]); } catch (e) { /* pacing=null */ }
  return { seconds: r1(dt), frames, fps: r1(dt > 0 ? frames / dt : 0), pacing: pacing(deltas) };
}

async function openPhase(query) {
  const ctx = await __browser.newContext({ viewport: { width: W, height: H } });
  await ctx.addInitScript(RAF);
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
  const url = withQuery(URL_, query);
  await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(WARMUP);
  try { const btn = await page.$('#boot-card .boot-go'); if (btn) await btn.click({ timeout: 4000 }); else await page.mouse.click(640, 360); }
  catch (e) { await page.mouse.click(640, 360).catch(() => { /* */ }); }
  // wait for phase:play (perf_locked's ready-loop, same 400 ms poll)
  let q = null; const tReady = Date.now();
  while (Date.now() - tReady < READY_MS) {
    q = await page.evaluate(QPROBE).catch(() => null);
    if (q && q.phase === 'play') break;
    await page.waitForTimeout(400);
  }
  if (!q || q.phase !== 'play') {
    await ctx.close().catch(() => { /* */ });
    return { failed: 'never reached phase:play within ' + READY_MS + ' ms', url, errors };
  }
  // park on the Abbey plaza hero pose (perf_locked/abbey_plaza: the densest showcase view)
  await page.evaluate(() => { try { window.__WOW_DEBUG__.teleport(0, 22); } catch (e) { /* */ } try { window.__WOW_DEBUG__.aimAt(0, -2); } catch (e) { /* */ } }).catch(() => { /* */ });
  await page.waitForTimeout(2200);
  return { ctx, page, errors, url, boot: q };
}

async function phaseLocked(name, query, shot) {
  let run = null;
  try {
    run = await openPhase(query);
    if (run.failed) return run;
    const atBoot = await run.page.evaluate(QPROBE);
    await run.page.screenshot({ path: path.join(OUT, shot), type: 'jpeg', quality: 88 });
    const m = await measure(run.page, IDLE_S);
    const after = await run.page.evaluate(QPROBE).catch(() => null);
    const census = await run.page.evaluate(CENSUS).catch(() => null);
    return {
      url: run.url, tier_requested: 'full',
      tier_at_boot: atBoot ? atBoot.tier : null, tier_after: after ? after.tier : null,
      tier_stayed_locked: !!(atBoot && after && atBoot.tier === 'full' && after.tier === 'full'),
      tier_lock_flag: atBoot ? atBoot.tier_lock : null,
      render_scale: atBoot ? atBoot.render_scale : null,
      render_scale_declared: atBoot ? atBoot.render_scale_declared : null,
      canvas_px: atBoot ? atBoot.canvas_px : null, effective_mpix: atBoot ? atBoot.effective_mpix : null,
      build_version: atBoot ? atBoot.build_version : null,
      fps: m.fps, frames: m.frames, p50_ms: m.pacing ? m.pacing.p50_ms : null,
      p95_ms: m.pacing ? m.pacing.p95_ms : null, worst_ms: m.pacing ? m.pacing.worst_ms : null,
      pct_frames_over_250ms: m.pacing ? m.pacing.pct_frames_over_250ms : 'UNMEASURED',
      pacing: m.pacing, census, errors: run.errors,
    };
  } finally { if (run && run.ctx) await run.ctx.close().catch(() => { /* */ }); }
}

async function phaseAdaptive() {
  let run = null;
  try {
    run = await openPhase(null);              // NO ?tier — the governor is live: the shipped experience
    if (run.failed) return run;
    // settle: 3 consecutive equal tier reads (perf_adaptive's rule), polled at the VIEWPOINT
    // so the tier is what THIS scene earns, capped at SETTLE_MS. Full timeline kept.
    const timeline = [];
    let stable = 0, last = null, settleWall = null;
    const tS = Date.now();
    while (Date.now() - tS < SETTLE_MS) {
      const q = await run.page.evaluate(QPROBE).catch(() => null);
      const tier = q ? q.tier : null;
      if (tier !== last) { stable = 0; last = tier; } else { stable++; }
      timeline.push({ at_s: r1((Date.now() - tS) / 1000), tier, scale: q ? q.render_scale : null, gov_fps: q ? q.governor_fps : null });
      if (stable >= 3 && tier != null) { settleWall = r1((Date.now() - tS) / 1000); break; }
      await run.page.waitForTimeout(1500);
    }
    const atSettle = await run.page.evaluate(QPROBE);
    await run.page.screenshot({ path: path.join(OUT, 'abbey_adaptive.jpg'), type: 'jpeg', quality: 88 });
    const m = await measure(run.page, ADAPT_WIN);
    const after = await run.page.evaluate(QPROBE).catch(() => null);
    const census = await run.page.evaluate(CENSUS).catch(() => null);
    const fpsAfter = m.fps, pct = m.pacing ? m.pacing.pct_frames_over_250ms : null;
    return {
      url: run.url,
      settled_tier: atSettle ? atSettle.tier : null, tier_after_sample: after ? after.tier : null,
      settle_wall_s: settleWall, tier_timeline: timeline.slice(-30),
      governor_lock_leak: atSettle && atSettle.tier_lock ? 'tierLock=' + JSON.stringify(atSettle.tier_lock) + ' on an UNLOCKED run' : null,
      render_scale: after ? after.render_scale : (atSettle ? atSettle.render_scale : null),
      render_scale_declared: after ? after.render_scale_declared : null,
      canvas_px: after ? after.canvas_px : null, effective_mpix: after ? after.effective_mpix : null,
      fps: fpsAfter, frames: m.frames, p50_ms: m.pacing ? m.pacing.p50_ms : null,
      p95_ms: m.pacing ? m.pacing.p95_ms : null, worst_ms: m.pacing ? m.pacing.worst_ms : null,
      pct_frames_over_250ms: pct == null ? 'UNMEASURED' : pct,
      pacing: m.pacing, census, errors: run.errors,
      // The Round-3 gate, as arithmetic, on THIS row:
      gate: {
        basis: 'CSS 1280x720, live governor, idle at Abbey plaza pose (0,22)->(0,-2)',
        fps_bar: 10, measured_fps: fpsAfter, fps_ok: fpsAfter != null ? fpsAfter >= 10 : 'UNMEASURED',
        pct_over_250ms_bar: 5, measured_pct: pct == null ? 'UNMEASURED' : pct,
        pct_ok: m.pacing ? m.pacing.pacing_ok : 'UNMEASURED',
        pass: !!(fpsAfter != null && m.pacing && fpsAfter >= 10 && m.pacing.pacing_ok),
      },
    };
  } finally { if (run && run.ctx) await run.ctx.close().catch(() => { /* */ }); }
}

async function phaseNative() {
  let run = null;
  try {
    run = await openPhase('tier=full');
    if (run.failed) return run;
    // FORCE native: tier stays full (art + frozen governor), backing store goes to CSS size.
    await run.page.evaluate(() => {
      try { const g = window.__game; g.renderer.setPixelRatio(1); g.renderer.setSize(window.innerWidth, window.innerHeight, false); } catch (e) { /* */ }
    });
    await run.page.waitForTimeout(1500);
    const probe = await run.page.evaluate(QPROBE);
    await run.page.screenshot({ path: path.join(OUT, 'abbey_native.jpg'), type: 'jpeg', quality: 88 });
    const m = await measure(run.page, IDLE_S);
    const after = await run.page.evaluate(QPROBE).catch(() => null);
    const census = await run.page.evaluate(CENSUS).catch(() => null);
    const native_expected = Math.round((W * H) / 1e6 * 100) / 100;
    return {
      url: run.url + ' & setPixelRatio(1)+setSize (forced native)',
      tier: probe ? probe.tier : null, tier_stayed_locked: !!(probe && after && probe.tier === 'full' && after.tier === 'full'),
      render_scale: probe ? probe.render_scale : null, canvas_px: probe ? probe.canvas_px : null,
      effective_mpix: probe ? probe.effective_mpix : null, native_expected_mpix: native_expected,
      native_scale_held: !!(probe && probe.render_scale === 1 && probe.effective_mpix >= native_expected - 0.06),
      fps: m.fps, frames: m.frames, p50_ms: m.pacing ? m.pacing.p50_ms : null,
      p95_ms: m.pacing ? m.pacing.p95_ms : null, worst_ms: m.pacing ? m.pacing.worst_ms : null,
      pct_frames_over_250ms: m.pacing ? m.pacing.pct_frames_over_250ms : 'UNMEASURED',
      pacing: m.pacing, census, errors: run.errors,
    };
  } finally { if (run && run.ctx) await run.ctx.close().catch(() => { /* */ }); }
}

(async () => {
  __browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_BIN || '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  results.locked_full = await phaseLocked('locked_full', 'tier=full', 'abbey_locked_full.jpg'); flush();
  if (WANT_NOLAND) { results.locked_full_noland = await phaseLocked('locked_full_noland', 'tier=full&noland=1', 'abbey_locked_noland.jpg'); flush(); }
  results.adaptive = await phaseAdaptive(); flush();
  results.native_full = await phaseNative(); flush();

  const gates = (results.adaptive && results.adaptive.gate) || null;
  const phaseOk = (p) => p && !p.failed && p.frames > 5 && p.pacing;
  const summary = {
    scenario: 'abbey_fps',
    ok: !!(phaseOk(results.locked_full) && gates && gates.measured_fps !== 'UNMEASURED' && phaseOk(results.native_full)),
    protocol: 'Round-3 Abbey FPS: locked full / adaptive(governor live) / native renderScale=1.0 at the Abbey plaza pose; idle windows on counted rAF frames',
    basis: `CSS ${W}x${H}, Daytona SwiftShader sandbox, one context per phase, idle sample ${IDLE_S}s (${ADAPT_WIN}s adaptive)`,
    pose: 'teleport(0,22) aimAt(0,-2) — abbey_plaza hero view (perf_locked-identical)',
    url: URL_, clock_utc: new Date().toISOString(),
    adaptive_gate: gates,
    landmark_pack_ab: (results.locked_full && results.locked_full_noland && !results.locked_full_noland.failed)
      ? {
        with_landmarks_fps: results.locked_full.fps, without_landmarks_fps: results.locked_full_noland.fps,
        fps_delta: r1(results.locked_full_noland.fps - results.locked_full.fps),
        pct_over_250_with: results.locked_full.pct_frames_over_250ms, pct_over_250_without: results.locked_full_noland.pct_frames_over_250ms,
        scene_draws_with: results.locked_full.census && results.locked_full.census.scene_total ? results.locked_full.census.scene_total.draws : null,
        scene_draws_without: results.locked_full_noland.census && results.locked_full_noland.census.scene_total ? results.locked_full_noland.census.scene_total.draws : null,
        note: 'same build, same pose; ?noland=1 toggles ONLY the Round-3 landmark packs',
      } : (WANT_NOLAND ? 'noland phase failed' : 'not requested at this SHA'),
    phases: results, duration_s: r1((Date.now() - t0) / 1000),
  };
  fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary));
  process.exitCode = summary.ok ? 0 : 1;
})().catch((e) => {
  const msg = { scenario: 'abbey_fps', ok: false, error: String((e && e.stack) || e) };
  try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(msg, null, 2)); } catch (e2) { /* */ }
  console.log(JSON.stringify(msg));
  process.exitCode = 1;
}).finally(async () => { if (__browser) { try { await __browser.close(); } catch (e) { /* */ } } });
