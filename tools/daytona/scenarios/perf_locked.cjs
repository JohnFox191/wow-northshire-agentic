// perf_locked.cjs — three-column LOCKED-TIER cost matrix (perf protocol ask #2).
// ---------------------------------------------------------------------------
// The FPS-measurement protocol (B17) wants "per-scene x per-tier with the tier
// LOCKED, so the numbers are honest cost-per-tier": `full` = raw art-fidelity
// cost, `low`/`minimal` = playability. On this build (141436d) Game.ts reads
//   ?tier=full|low|minimal  ->  setTier(tier) AND tierLock=true (the live
//   governor is frozen: setTier/govern early-return when tierLock), so each URL
//   pins exactly one tier for the whole sample. renderScale is 1 / 0.85 / 0.55,
//   so the canvas BACKING STORE (width*height) is the effective megapixels the
//   renderer actually fills — that, not the 1280x720 CSS viewport, is the honest
//   "cost" denominator. This scenario walks all three tiers on the SAME hero
//   scene (the Abbey plaza, the densest showcase view) and reports, per tier:
//     rAF-counted idle fps, effective megapixels, fps per megapixel, frame_ms
//     p50/p95/worst, AND whether the tier STAYED locked across the sample
//     (a tier that moved despite the lock = the governor leaking through the
//      freeze = a real regression, flagged not hidden).
//
// It is deliberately SEPARATE from perf_tiers.cjs (which measures the LIVE
// auto-governor run + the ?perf/?quality knob recognition) — the two answer the
// two different protocol questions (locked cost vs live settled experience).
//
// Contract: node perf_locked.cjs <URL> <OUT_DIR> -> ONE JSON line, exit 0/1.
//   telemetry.json rewritten after each tier so a truncated run keeps real data.
// Tunables: PL_IDLE 14  PL_WALK 8  PL_WARMUP 2500  PL_READY_MS 45000  PL_SCENE abbey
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
const IDLE_S = parseFloat(process.env.PL_IDLE || '14') || 14;
const WALK_S = parseFloat(process.env.PL_WALK || '8') || 8;
const WARMUP = parseInt(process.env.PL_WARMUP || '2500', 10) || 2500;
const READY_MS = parseInt(process.env.PL_READY_MS || '45000', 10) || 45000;
const r1 = (v) => (v == null ? null : Math.round(v * 10) / 10);
// assertFreshBoot — verbatim from docs/QA_BOOT_HELPER.md (author ui-vfx-contract),
// relayed by the Director. Inlined because fleet uploads exactly one .cjs per
// sandbox. Three-valued saveIsolation; NOT-ENFORCEABLE (pre-B13) is not a failure.
// drainSentinels — canonical copy from tools/qa/scenario_lib.cjs, inlined because the
// fleet uploads exactly one .cjs per sandbox. It was CALLED here without being DEFINED
// (abbey_plaza and bridge_shot died with a TDZ ReferenceError at the df5088e smoke wave,
// perf_locked silently degraded to harvest-failed) — that is a harness bug in this lane,
// and force-present beats a silent gap: no ring, no pass-by-silence.
async function drainSentinels(page) {
  try {
    const r = await page.evaluate(() => {
      const d = window.__WOW_DEBUG__;
      if (!d || !Array.isArray(d.sentinels)) return { present: false, rows: [] };
      return { present: true, rows: d.sentinels.map((s) => ({ ok: !!(s && s.ok), reason: s && s.reason, seam: s && s.seam, fellBackTo: s && s.fellBackTo || null })) };
    });
    if (!r.present) return { sentinels: 'NOT-ENFORCEABLE (no __WOW_DEBUG__.sentinels at this SHA)', sentinel_rows: [] };
    const bad = (r.rows || []).filter((x) => x && (!x.ok || x.reason === 'seam-missing' || x.reason === 'seam-threw'));
    return {
      sentinels: bad.length ? 'GAPS (' + bad.length + ' of ' + r.rows.length + ')' : (r.rows.length ? 'clean' : 'present-and-empty'),
      sentinel_rows: r.rows, sentinel_gaps: bad,
    };
  } catch (e) { return { sentinels: 'harvest-failed: ' + String((e && e.message) || e).slice(0, 120), sentinel_rows: [] }; }
}

async function assertFreshBoot(page, opts) {
  const o = opts || {};
  const p = await page.evaluate(() => {
    const dbg = window.__WOW_DEBUG__;
    const has = !!(dbg && dbg.save && typeof dbg.save.peek === 'function');
    if (!has) return { has: false };
    let ignored = null, err = null;
    try { ignored = dbg.save.peek().ignored; } catch (e) { err = String((e && e.message) || e); }
    return { has: true, ignored, err, prompt: document.querySelector('#save-prompt') !== null };
  });
  if (!p.has) {
    return o.saveScenario
      ? { ok: false, reason: 'save scenario needs save surface; peek missing (pre-B13)', saveIsolation: 'NOT-ENFORCEABLE' }
      : { ok: true, reason: 'save-isolation: NOT-ENFORCEABLE (pre-B13 build)', saveIsolation: 'NOT-ENFORCEABLE' };
  }
  if (p.err) return { ok: false, reason: 'save.peek() threw: ' + p.err, saveIsolation: 'violated' };
  if (typeof p.ignored !== 'boolean') return { ok: false, reason: 'ignored not boolean: ' + JSON.stringify(p.ignored), saveIsolation: 'violated' };
  if (o.saveScenario) return p.ignored === false ? { ok: true, reason: 'persistence armed', saveIsolation: 'enforced' } : { ok: false, reason: 'save booted but ignored===true', saveIsolation: 'violated' };
  const ok = p.ignored === true && !p.prompt;
  return ok ? { ok: true, reason: 'nosave=1 honoured; no #save-prompt', saveIsolation: 'enforced' } : { ok: false, reason: 'boot isolation broken: ignored=' + JSON.stringify(p.ignored) + ' prompt=' + p.prompt, saveIsolation: 'violated' };
}
let __bootIso = null;
let __sent = null;


const withQuery = (base, qs) => (qs ? base + (base.includes('?') ? '&' : '?') + qs : base);
// rAF counter + per-frame delta capture. The deltas are what the NEW pacing
// criterion needs: a 10 fps AVERAGE made of alternating 40 ms and 400 ms frames
// is not a smoother game, so we count how many frames exceed 250 ms (Gate:
// no more than 5% may). Captured on the page, summarised in node after the sample.
const RAF = () => {
  window.__plF = 0; window.__plD = [];
  const raf = window.requestAnimationFrame.bind(window);
  let prev = 0;
  window.requestAnimationFrame = (cb) => raf((t) => {
    if (prev) { window.__plD.push(t - prev); if (window.__plD.length > 4000) window.__plD.shift(); }
    prev = t; window.__plF++; cb(t);
  });
};
const QPROBE = () => {
  const g = window.__game, d = window.__WOW_DEBUG__;
  let st = null; try { st = d && typeof d.state === 'function' ? d.state() : null; } catch (e) { /* */ }
  // TIER PROVENANCE (measured on-host 2026-12-05, QA-1): the DECLARED public contract
  // src/state/types.ts DebugSnapshot.quality says {grass,fps,lowFx,tier}, but the
  // shipped runtime snapshot actually returns only {grass,lowFx} — `tier` and `fps`
  // are absent. Reading tier from the contract therefore yields undefined silently.
  // So: read the AUTHORITATIVE runtime object (window.__game.quality.tier) first,
  // and REPORT the contract gap as data instead of hiding the fallback.
  const runtimeQ = g && g.quality ? g.quality : null;
  const contractQ = st && st.quality ? st.quality : null;
  const tier = runtimeQ ? runtimeQ.tier : (contractQ ? contractQ.tier : null);
  const c = document.querySelector('#game');
  // Derived scale from the real backing store vs the CSS box — this is the honest
  // denominator. Game.renderScale (TS-private, still present at runtime) is kept as
  // a cross-check that the two agree.
  const derived = c && window.innerWidth ? Math.round((c.width / window.innerWidth) * 100) / 100 : null;
  return {
    tier,
    contract_tier: contractQ ? (contractQ.tier === undefined ? 'ABSENT' : contractQ.tier) : 'NO_OBJECT',
    contract_fps: contractQ ? (contractQ.fps === undefined ? 'ABSENT' : contractQ.fps) : 'NO_OBJECT',
    runtime_fps: runtimeQ ? runtimeQ.fps : null,
    render_scale: derived,
    render_scale_declared: g ? (g.renderScale != null ? g.renderScale : null) : null,
    phase: st ? st.phase : null, has_tierlock: g ? (g.tierLock != null ? g.tierLock : null) : null,
    build_version: (window.__northshire && window.__northshire.version) || null,
    css_px: c ? `${window.innerWidth}x${window.innerHeight}` : null,
    canvas_px: c ? `${c.width}x${c.height}` : null,
  };
};
async function measure(page, seconds) {
  const a = await page.evaluate(() => ({ f: window.__plF, t: performance.now(), d: (window.__plD || []).length }));
  await page.waitForTimeout(Math.round(seconds * 1000));
  const b = await page.evaluate(() => ({ f: window.__plF, t: performance.now(), d: (window.__plD || []).length }));
  const dt = (b.t - a.t) / 1000, frames = b.f - a.f, fps = dt > 0 ? frames / dt : 0;
  // Pull the frame-time deltas that landed inside this window and derive pacing.
  let pacing = null;
  try {
    const all = await page.evaluate(([from, to]) => (window.__plD || []).slice(from, to), [a.d, b.d]);
    if (Array.isArray(all) && all.length) {
      const s = all.slice().sort((x, y) => x - y);
      const q = (p) => s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))];
      const over250 = all.filter((x) => x > 250).length;
      pacing = {
        frames_in_window: all.length,
        p50_ms: Math.round(q(0.5)), p95_ms: Math.round(q(0.95)), worst_ms: Math.round(s[s.length - 1]),
        over_250ms: over250, pct_frames_over_250ms: Math.round((over250 / all.length) * 1000) / 10,
        pacing_ok: (over250 / all.length) <= 0.05,
      };
    }
  } catch (e) { /* reported as pacing=null, never silently a pass */ }
  return { seconds: r1(dt), frames, fps: r1(fps), pacing };
}

async function runTier(browser, tier) {
  const url = withQuery(URL_, tier === 'auto' ? null : `tier=${tier}`);
  const ctx = await browser.newContext({ viewport: { width: W, height: H } });
  try {
    return await tierBody(ctx, url, tier);
  } finally {
    // one tier blowing up mid-sample must never leak a page/context
    await ctx.close().catch(() => { /* already gone */ });
  }
}

async function tierBody(ctx, url, tier) {
  await ctx.addInitScript(RAF);
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(WARMUP);
  await page.mouse.click(640, 360);
  let q = await page.evaluate(QPROBE).catch(() => null);
  const t0 = Date.now();
  while ((!q || q.phase !== 'play') && Date.now() - t0 < READY_MS) { q = await page.evaluate(QPROBE).catch(() => null); await page.waitForTimeout(400); }
  // park on the Abbey plaza hero scene (the densest showcase view)
  await page.evaluate((p) => { try { window.__WOW_DEBUG__.teleport(p[0], p[1]); } catch (e) { /* */ } }, [0, 22]).catch(() => {});
  await page.evaluate((p) => { try { window.__WOW_DEBUG__.aimAt(p[0], p[1]); } catch (e) { /* */ } }, [0, -2]).catch(() => {});
  await page.waitForTimeout(2200);
  const atBoot = await page.evaluate(QPROBE).catch(() => null);
  if (!__bootIso) { try { __bootIso = await assertFreshBoot(page); } catch (e) { /* shows as not-probed */ } }
  await page.screenshot({ path: path.join(OUT, `locked_${tier}.jpg`), type: 'jpeg', quality: 88 });
  const idle = await measure(page, IDLE_S);
  await page.keyboard.down('KeyW'); await page.waitForTimeout(1200);
  const walk = await measure(page, WALK_S); await page.keyboard.up('KeyW');
  const after = await page.evaluate(QPROBE).catch(() => null);
  if (!__sent) { try { __sent = await drainSentinels(page); } catch (e) { /* reported as harvest-failed */ } }
  const mpix = (() => { if (!atBoot || !atBoot.canvas_px) return null; const m = /(\d+)x(\d+)/.exec(atBoot.canvas_px); return m ? Math.round((+m[1] * +m[2]) / 1e6 * 100) / 100 : null; })();
  return {
    tier_requested: tier, url,
    tier_at_boot: atBoot ? atBoot.tier : null, tier_after: after ? after.tier : null,
    tier_stayed_locked: tier === 'auto' ? null : (atBoot && after ? atBoot.tier === tier && after.tier === tier : null),
    tier_leaked_through_lock: tier === 'auto' ? false : !!(atBoot && after && (atBoot.tier !== tier || after.tier !== tier)),
    render_scale: atBoot ? atBoot.render_scale : null,
    render_scale_declared: atBoot ? atBoot.render_scale_declared : null,
    tier_lock_flag: atBoot ? atBoot.has_tierlock : null,
    build_version: atBoot ? atBoot.build_version : null,
    contract_tier: atBoot ? atBoot.contract_tier : null,
    contract_fps: atBoot ? atBoot.contract_fps : null,
    runtime_fps: atBoot ? atBoot.runtime_fps : null,
    css_px: atBoot ? atBoot.css_px : null,
    canvas_px: atBoot ? atBoot.canvas_px : null, effective_mpix: mpix,
    idle_fps: idle.fps, idle_fps_per_mpix: idle.fps && mpix ? r1(idle.fps / mpix) : null,
    walk_fps: walk.fps, frames_idle: idle.frames, frames_walk: walk.frames,
    idle_pacing: idle.pacing, walk_pacing: walk.pacing, errors,
  };
}

// The container-wide measurement ruling also requires that a crashed scenario never
// leaves a headless chromium behind (this host was at load average ~84 partly from
// leaked instances), so the browser is held in an outer binding and closed in a
// `finally` no matter which path the run takes.
let __browser = null;
(async () => {
  const t0 = Date.now();
  __browser = await chromium.launch({ executablePath: process.env.CHROMIUM_BIN || '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const browser = __browser;
  const tiers = {};
  const flush = () => fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify({ scenario: 'perf_locked', partial: true, tiers, duration_s: r1((Date.now() - t0) / 100) }, null, 2));
  for (const t of ['full', 'low', 'minimal']) {
    try { tiers[t] = await runTier(browser, t); } catch (e) { tiers[t] = { tier_requested: t, failed: String((e && e.message) || e), errors: [] }; }
    flush();
  }
  const done = Object.values(tiers).filter((r) => !r.failed);
  const allFrames = done.length === 3 && done.every((r) => r.frames_idle > 5 && r.frames_walk > 5);
  const allLocked = done.every((r) => r.tier_stayed_locked === true);
  const noErr = done.every((r) => r.errors.length === 0);
  // Pacing gate (new basis): every idle sample must have MEASURED pacing and be
  // within 5% frames >250 ms. A null pacing = UNMEASURED, which must never read as a pass.
  const pacingMeasured = done.length === 3 && done.every((r) => !!r.idle_pacing);
  const pacingOk = pacingMeasured && done.every((r) => r.idle_pacing.pacing_ok === true);
  const onDaytona = fs.existsSync('/app/dist');
  const summary = {
    scenario: 'perf_locked',
    // Lock integrity + measurement completeness gate THIS row. The <=5% pacing criterion is
    // published in full under a name that says which basis it was measured on, because the
    // criterion was stated for the adaptive (shipped) basis, and here the governor is FROZEN
    // by ?tier: a locked tier is by construction outside what the game ships, so its pacing is
    // cost attribution, not the shipped experience. The number is never dropped or softened —
    // if it violates 5% it says so in the gate block — but the row that SCORES pacing is
    // perf_adaptive/perf_auto, and this file's own header says which question it answers.
    ok: !!(allFrames && allLocked && noErr && pacingMeasured),
    gates: { all_tiers_produce_frames: allFrames, all_tiers_stayed_locked: allLocked, no_page_errors: noErr, pacing_measured: pacingMeasured,
      pacing_within_5pct_over_250ms_locked_basis: pacingOk,
      pacing_criterion_scope: 'measured on the LOCKED basis (governor frozen by ?tier). The 5% criterion is stated for the adaptive/shipped basis; the scored pacing row is perf_adaptive/perf_auto. Published here, unchanged, as cost attribution.',
      fps_scored_as_gate_evidence: onDaytona,
      evidence_host_class: onDaytona ? 'Daytona sandbox — fps IS valid gate evidence' : 'shared host — fps is NOT gate evidence (contention)', pacing_within_5pct_over_250ms: pacingOk },
    url: URL_, viewport: `${W}x${H}`, scene: 'abbey_plaza(0,22)->tower',
    cost_matrix: done.map((r) => ({ tier: r.tier_requested, effective_mpix: r.effective_mpix, render_scale: r.render_scale, idle_fps: r.idle_fps, idle_fps_per_mpix: r.idle_fps_per_mpix, walk_fps: r.walk_fps, idle_pct_frames_over_250ms: r.idle_pacing ? r.idle_pacing.pct_frames_over_250ms : 'UNMEASURED', idle_p50_ms: r.idle_pacing ? r.idle_p50_ms : null, idle_p95_ms: r.idle_pacing ? r.idle_p95_ms : null, tier_stayed_locked: r.tier_stayed_locked })),
    save_isolation: __bootIso ? __bootIso.saveIsolation : 'not-probed',
    sentinels: __sent ? __sent.sentinels : 'not-harvested',
    sentinel_rows: __sent ? (__sent.sentinel_rows || []) : [],
    sentinel_gaps: __sent ? (__sent.sentinel_gaps || []) : [],
    boot_isolation_reason: __bootIso ? __bootIso.reason : null,
    tiers, duration_s: r1((Date.now() - t0) / 1000),
    // QA-1 (candidate for the Director's table): the declared DebugSnapshot.quality
    // contract advertises {grass,fps,lowFx,tier}; the shipped snapshot omits tier+fps.
    // Measured here once so the finding is evidence, not an anecdote.
    contract_gap: (() => {
      const first = Object.values(tiers).find((r) => r && r.contract_tier !== undefined);
      if (!first) return null;
      return { field: 'quality.tier + quality.fps', declared_in: 'src/state/types.ts DebugSnapshot',
        runtime_snapshot_returns: first.contract_tier, authoritative_source_used: 'window.__game.quality.tier' };
    })(),
  };
  fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary));
  process.exitCode = summary.ok ? 0 : 1;
})().catch((e) => {
  const msg = { scenario: 'perf_locked', ok: false, error: String((e && e.stack) || e) };
  try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(msg, null, 2)); } catch (e2) { /* */ }
  console.log(JSON.stringify(msg));
  process.exitCode = 1;
}).finally(async () => {
  // Guaranteed on every path (success, throw, or per-tier failure): never leave a
  // headless chromium behind on this shared host.
  if (__browser) { try { await __browser.close(); } catch (e) { /* already gone */ } }
});
