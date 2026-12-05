// bridge_shot.cjs — B8 ADJUDICATION: does the East bridge actually cross WATER?
// ---------------------------------------------------------------------------
// Baseline defect B8 (docs/BASELINE_DIRECTOR_CHECK.md, `04_east_bridge.jpg`):
//   "East bridge shows a big plank deck but NO visible water under or beside it
//   at (40,-6) — the crossing reads as a wooden platform on land." This scenario
//   reproduces that exact viewpoint so the River.ts / bridge-prop lane can be
//   judged before/after. It does not trust a human to spot the difference — it
//   measures the BLUE-vs-GREEN balance of the horizontal bands, because still
//   water reflecting sky reads blue-dominant (b >= g) while grass/bank reads
//   green-dominant (g > b), so a real waterline is a *measurable* signal.
//
// Geometry (read, never edited): LANDMARKS.riverBridgeE = (40,-6) per
//   src/data/layout.ts; Northshire River polyline passes (40,-40)→(42,-12)→
//   (45,18) i.e. the channel runs just WEST of x≈42 at the bridge's z; RIVER_WIDTH 9.
//
// Drive (real inputs only):
//   1. boot → dismiss boot card → wait phase 'play'
//   2. three framings of the crossing so at least one is not foreshortened to
//      nothing (B15: __WOW_DEBUG__.aimAt sets yaw only, not pitch, so a single
//      framing can miss the waterline — we shoot across, along, and wide):
//        a) from the W bank across the channel  → bridge_water_side.jpg
//        b) from the S end looking N along water  → bridge_along.jpg
//        c) wide from the E road                 → bridge_wide.jpg
//   3. per-band RGB means (r/g/b/std) on the SHIPPED shot so a waterline is
//      quantified, plus a b8_hint heuristic (a mid/lower band that is
//      blue-dominant and low-variance = water; all bands green-dominant = B8).
//
// PASS ORACLE (ok): bridge_water_side.jpg + bridge_wide.jpg written with real
//   pixels AND zero page/console errors. The B8 verdict is a REPORTED heuristic
//   + the named shot to look at; the reviewer decides, this only measures.
//
// Contract: node bridge_shot.cjs <URL> <OUT_DIR> → ONE JSON line, exit 0/1.
//   Full detail in OUT_DIR/telemetry.json.
//
// Tunables: WARMUP 2500 · READY_MS 60000 · SETTLE 2600 · BRIDGE_X 40 · BRIDGE_Z -6
// ---------------------------------------------------------------------------
'use strict';
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

function loadPlaywright() {
  for (const m of ['playwright-core', '/app/node_modules/playwright-core', '/usr/local/lib/node_modules/playwright-core']) {
    try { return require(m); } catch (e) { /* next */ }
  }
  throw new Error('playwright-core not resolvable (tried bare, /app/node_modules, global)');
}
const { chromium } = loadPlaywright();

const URL_ = process.argv[2] || 'http://127.0.0.1:4173/';
const OUT = process.argv[3] || '/app/artifacts';
const SCENARIO = 'bridge_shot';
fs.mkdirSync(OUT, { recursive: true });

const W = 1280, H = 720;
const ARGS = ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--mute-audio'];
const WARMUP = parseInt(process.env.WARMUP || '2500', 10) || 2500;
const READY_MS = parseInt(process.env.READY_MS || '60000', 10) || 60000;
const SETTLE = parseInt(process.env.SETTLE || '2600', 10) || 2600;
const BR = [parseFloat(process.env.BRIDGE_X || '40'), parseFloat(process.env.BRIDGE_Z || '-6')];

const hasBin = (b) => { try { execSync(`command -v ${b} >/dev/null 2>&1`, { stdio: 'ignore' }); return true; } catch (e) { return false; } };
function pickImBin() { for (const b of ['magick', 'convert']) if (hasBin(b)) return b; return null; }
const r3 = (v) => (v == null ? null : Math.round(v * 1000) / 1000);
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


// RGB band stats: a real waterline shows up as a blue-dominant (b>=g) band.
function bandStats(im, file) {
  if (!im) return null;
  const third = Math.round(H / 3);
  const band = (y) => {
    try {
      const s = execSync(`${im} ${JSON.stringify(file)} -crop ${W}x${third}+0+${y} +repage `
        + `-colorspace sRGB -format "%[fx:mean.r] %[fx:mean.g] %[fx:mean.b] %[fx:standard_deviation]" info:`)
        .toString().trim().split(/\s+/).map((x) => parseFloat(x) || 0);
      return { r: r3(s[0]), g: r3(s[1]), b: r3(s[2]), std: r3(s[3]), blue_minus_green: r3(s[2] - s[1]) };
    } catch (e) { return { stats_error: String(e).slice(0, 120) }; }
  };
  const full = (() => {
    try {
      const s = execSync(`${im} ${JSON.stringify(file)} -colorspace Gray -format "%[fx:mean] %[fx:standard_deviation] %[fx:minima] %[fx:maxima]" info:`)
        .toString().trim().split(/\s+/).map((x) => parseFloat(x) || 0);
      return { mean: r3(s[0]), std: r3(s[1]), min: r3(s[2]), max: r3(s[3]), spread: r3(s[3] - s[2]) };
    } catch (e) { return { stats_error: String(e).slice(0, 120) }; }
  })();
  return { full, top: band(0), middle: band(third), bottom: band(third * 2) };
}

(async () => {
  const t0 = Date.now();
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_BIN || '/usr/bin/chromium', headless: true, args: ARGS });
  const context = await browser.newContext({ viewport: { width: W, height: H } });
  await context.addInitScript(() => {
    window.__qaFrames = 0;
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) => raf((t) => { window.__qaFrames++; cb(t); });
  });
  const page = await context.newPage();
  const errors = { page: [], console: [] };
  page.on('pageerror', (e) => errors.page.push(String((e && e.stack) || e).split('\n').slice(0, 3).join(' | ')));
  page.on('console', (m) => { if (m.type() === 'error') errors.console.push(String(m.text()).slice(0, 300)); });
  const im = pickImBin();
  const drive = [];
  const step = (what, ok, info) => drive.push(Object.assign({ what, ok: !!ok }, info === undefined ? {} : { info }));
  const shots = [];

  const tele = async (x, z) => { try { await page.evaluate((a) => { try { window.__WOW_DEBUG__.teleport(a[0], a[1]); } catch (e) { /* no surface */ } }, [x, z]); } catch (e) { /* read-back records */ } };
  const aim = async (x, z) => { try { await page.evaluate((a) => { try { window.__WOW_DEBUG__.aimAt(a[0], a[1]); } catch (e) { /* no surface */ } }, [x, z]); } catch (e) { /* no surface */ } };
  const shot = async (name) => {
    const file = path.join(OUT, `${name}.jpg`);
    const r = { file: `${name}.jpg`, exists: false };
    try {
      await page.screenshot({ path: file, type: 'jpeg', quality: 92 });
      r.exists = fs.existsSync(file); if (r.exists) r.bytes = fs.statSync(file).size;
      r.bands = bandStats(im, file);
    } catch (e) { r.error = String(e).slice(0, 160); }
    return r;
  };

  let fatal = null;
  try {
    await page.goto(URL_, { waitUntil: 'networkidle', timeout: 60000 });
    await page.waitForTimeout(WARMUP);
    const phaseOf = () => page.evaluate(() => { try { return window.__WOW_DEBUG__ && window.__WOW_DEBUG__.state ? window.__WOW_DEBUG__.state().phase : null; } catch (e) { return null; } }).catch(() => null);
    let phase = await phaseOf();
    for (let i = 0; i < 4 && phase !== 'play'; i++) {
      try { await page.locator('.boot-go').first().click({ timeout: 5000 }); }
      catch (e) { await page.mouse.click(640, 360); }
      await page.waitForTimeout(700); phase = await phaseOf();
    }
    try { await page.waitForFunction(() => { const d = window.__WOW_DEBUG__; return !!(d && d.state && d.state().phase === 'play'); }, null, { timeout: READY_MS, polling: 400 }); } catch (e) { /* recorded */ }
    await page.waitForTimeout(1200);
    step('boot_to_play', (await phaseOf()) === 'play', { phase: await phaseOf() });
    const bootIso = await assertFreshBoot(page);   // fleet boot rule (?nosave=1)

    const gl = await page.evaluate(() => {
      const c = document.createElement('canvas'); const g2 = c.getContext('webgl2'); if (!g2) return null;
      const d = g2.getExtension('WEBGL_debug_renderer_info');
      return d ? String(g2.getParameter(d.UNMASKED_RENDERER_WEBGL)) : String(g2.getParameter(g2.RENDERER));
    }).catch(() => null);
    step('webgl2', !!gl, gl);

    // ── a) from the W bank across the channel: the primary B8 shot ──
    await tele(BR[0] - 8, BR[1] - 2);      // (32,-8): west bank, a touch upstream
    await aim(BR[0] + 12, BR[1] + 2);       // look east, across the deck + channel
    await page.waitForTimeout(SETTLE);
    const side = Object.assign({ at: 'from_w_bank_across' }, await shot('bridge_water_side'));
    shots.push(side);

    // ── b) from the S end looking N along the water ──
    await tele(BR[0] - 2, BR[1] + 12);      // (38,6): south approach on the bank
    await aim(BR[0] + 2, BR[1] - 18);        // look north up the channel
    await page.waitForTimeout(SETTLE);
    shots.push(Object.assign({ at: 'from_s_looking_north' }, await shot('bridge_along')));

    // ── c) wide from the E road ──
    await tele(BR[0] + 20, BR[1] - 4);      // (60,-10): east road
    await aim(BR[0] - 6, BR[1]);             // look west at the crossing
    await page.waitForTimeout(SETTLE);
    shots.push(Object.assign({ at: 'from_e_road_wide' }, await shot('bridge_wide')));

    // ── B8 heuristic: is any band blue-dominant (water), or all green (land)? ──
    const b = side.bands || {};
    const bandsRGB = ['top', 'middle', 'bottom'].map((k) => b[k]).filter((x) => x && typeof x.blue_minus_green === 'number');
    let b8_hint = 'unknown', b8_reason = 'no pixel stats (ImageMagick unavailable)';
    if (bandsRGB.length) {
      const blueBands = bandsRGB.filter((x) => x.b >= (x.g || 0) && Math.abs(x.std || 0) < 0.18); // flat + blue = water sheen
      const allGreen = bandsRGB.every((x) => (x.g || 0) > (x.b || 0));
      if (blueBands.length) { b8_hint = 'WATER_CANDIDATE'; b8_reason = `${blueBands.length} band(s) blue-dominant & low-variance (b>=g) — a waterline is present`; }
      else if (allGreen) { b8_hint = 'SUSPECTED_B8_PERSISTS'; b8_reason = 'every sampled band is green-dominant (g>b) with no blue water sheen — crossing reads as land'; }
      else { b8_hint = 'INDETERMINATE'; b8_reason = 'mixed colour balance; rely on the shot + per-band r/g/b means'; }
    }
    step('b8_heuristic', b8_hint !== 'unknown', { hint: b8_hint, reason: b8_reason });

    const realPixels = (s) => !!(s.exists && s.bands && s.bands.full && typeof s.bands.full.spread === 'number' && s.bands.full.spread > 0.02);
    const checks = {
      water_side_screenshot: realPixels(side),
      wide_screenshot: realPixels(shots.find((s) => s.file === 'bridge_wide.jpg') || {}),
      zero_page_errors: errors.page.length === 0,
      zero_console_errors: errors.console.length === 0,
    };
    // Drain the ring BEFORE building the summary (see the note on drainSentinels: a
    // declaration below its own use killed this scenario at the df5088e smoke wave).
    const __sent = await drainSentinels(page);
    const summary = {
      scenario: SCENARIO,
      ok: checks.water_side_screenshot && checks.wide_screenshot && checks.zero_page_errors && checks.zero_console_errors,
      url: URL_, viewport: `${W}x${H}`, landmark: { riverBridgeE: BR, river_note: 'channel runs just west of x=42 at z=-6; RIVER_WIDTH 9' },
      b8_adjudication: { hint: b8_hint, reason: b8_reason, shot_to_look_at: 'bridge_water_side.jpg', baseline_shot: 'playtests/director_baseline/04_east_bridge.jpg', bands_water_side: b },
      boot_isolation_reason: bootIso.reason,
      save_isolation: bootIso.saveIsolation,
      sentinels: __sent.sentinels,
      sentinel_rows: __sent.sentinel_rows || [],
      sentinel_gaps: __sent.sentinel_gaps || [],
      checks, drive, screenshots: shots, webgl_renderer: gl,
      page_errors: errors.page.slice(0, 12), page_error_count: errors.page.length,
      console_errors: errors.console.slice(0, 12), console_error_count: errors.console.length,
      total_s: Math.round((Date.now() - t0) / 100) / 10,
    };
    await browser.close().catch(() => {});
    fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(summary, null, 2));
    console.log(JSON.stringify(summary));
    process.exit(summary.ok ? 0 : 1);
  } catch (e) {
    fatal = String((e && e.stack) || e).slice(0, 400);
    await browser.close().catch(() => {});
    const s = { scenario: SCENARIO, ok: false, error: fatal, url: URL_, screenshots: shots, drive, page_errors: errors.page.slice(0, 12), console_errors: errors.console.slice(0, 12), total_s: Math.round((Date.now() - t0) / 100) / 10 };
    try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(s, null, 2)); } catch (e2) { /* best effort */ }
    console.log(JSON.stringify(s)); process.exit(1);
  }
})().catch((e) => {
  const msg = { scenario: SCENARIO, ok: false, error: String((e && e.stack) || e) };
  try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(msg, null, 2)); } catch (e2) { /* ignore */ }
  console.log(JSON.stringify(msg)); process.exit(1);
});
