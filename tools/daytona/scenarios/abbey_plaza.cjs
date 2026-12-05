// abbey_plaza.cjs — B2 ADJUDICATION: the Abbey plaza hero shot, exactly as the
// Director baseline took it, so the before/after is a fair comparison.
// ---------------------------------------------------------------------------
// The baseline defect B2 (docs/BASELINE_DIRECTOR_CHECK.md, `02_abbey_plaza.jpg`):
//   at __WOW_DEBUG__.teleport(0, 22) the frame was "dominated by a giant
//   near-camera lettered plane — enormous NORTHSHI text on a beige wall filling
//   the lower ⅔ of the screen, blurry beige wall above". The Abbey hero view,
//   unusable. This scenario reproduces that EXACT camera (same coordinates, same
//   target, same 1280x720, no external grade) so the merged `exterior-fin`
//   "re-baked sign boards + per-text material key" fix can be judged against it.
//
// What it does (real inputs only, read-only against the game surface):
//   1. boot → dismiss the parchment boot card → wait state().phase === 'play'
//   2. __WOW_DEBUG__.teleport(PLAZA_X, PLAZA_Z)  (defaults 0,22 — the B2 coords)
//      __WOW_DEBUG__.aimAt(ABBEY tower)          (0,-2 per src/data/layout.ts)
//      → CONFIRM the camera is where we put it (player x/z) and that the Abbey
//        tower base projects IN FRONT of the camera (screenPos.inFront) — a
//        "camera clipped inside a wall" B2 must not silently look like a pass.
//   3. SHIPPED-LOOK hero frame  → abbey_plaza_shipped.jpg  (the B2 comparison shot)
//   4. per-band grayscale stats over thirds of the frame — the objective signal
//      for "a giant flat bright plane fills the lower ⅔": bottom-third high mean
//      + low std while top is also flat = B2 signature; a graded lower ⅔ that
//      reads as ground/plaza with detail = B2 gone. Numbers, not a guess.
//   5. GOLDEN-HOUR hero frame → abbey_plaza_hero.jpg (the same Abbey the demo
//      wants to ship, graded through the game's OWN lights/fog/sky at runtime;
//      never sold as a shipped feature — v0.1 ships no time-of-day control)
//   6. a WIDE follow-cam pull (real mouse wheel out) → abbey_plaza_wide.jpg
//
// PASS ORACLE (ok): the shipped shot AND hero shot were written with real pixels
//   (non-zero grayscale spread) AND zero page errors AND zero console errors.
//   The B2 verdict is a REPORTED heuristic (b2_hint) + the named shot to look at;
//   the human reviewer makes the call, this scenario only measures honestly.
//
// Contract: node abbey_plaza.cjs <URL> <OUT_DIR> → ONE JSON line, exit 0/1.
//   Full detail in OUT_DIR/telemetry.json.
//
// Tunables: PLAZA_X 0 · PLAZA_Z 22 · TOWER_X 0 · TOWER_Z -2 · WARMUP 2500
//           READY_MS 60000 · B2_BOTTOM_MEAN 0.62 · B2_LOW_STD 0.075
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
const SCENARIO = 'abbey_plaza';
fs.mkdirSync(OUT, { recursive: true });

const W = 1280, H = 720;
const ARGS = ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--mute-audio'];
const WARMUP = parseInt(process.env.WARMUP || '2500', 10) || 2500;
const READY_MS = parseInt(process.env.READY_MS || '60000', 10) || 60000;
const SETTLE = parseInt(process.env.SETTLE || '2600', 10) || 2600;
const PLAZA = [parseFloat(process.env.PLAZA_X || '0'), parseFloat(process.env.PLAZA_Z || '22')];
const TOWER = [parseFloat(process.env.TOWER_X || '0'), parseFloat(process.env.TOWER_Z || '-2')];
// B2 signature thresholds (a giant near-camera plane): lower ⅔ bright + flat.
const B2_BOTTOM_MEAN = parseFloat(process.env.B2_BOTTOM_MEAN || '0.62') || 0.62;
const B2_LOW_STD = parseFloat(process.env.B2_LOW_STD || '0.075') || 0.075;

/* ────────────────────────── inline helpers (one file ships) ────────────────────────── */
const hasBin = (b) => { try { execSync(`command -v ${b} >/dev/null 2>&1`, { stdio: 'ignore' }); return true; } catch (e) { return false; } };
function pickImBin() { for (const b of ['magick', 'convert']) if (hasBin(b)) return b; return null; }
function statsOf(im, geomArgs, file) {
  if (!im) return null;
  try {
    const r = execSync(`${im} ${JSON.stringify(file)} ${geomArgs || ''} -colorspace Gray -format "%[fx:mean] %[fx:standard_deviation] %[fx:minima] %[fx:maxima]" info:`)
      .toString().trim().split(/\s+/).map((x) => parseFloat(x) || 0);
    return { mean: r3(r[0]), std: r3(r[1]), min: r3(r[2]), max: r3(r[3]), spread: r3(r[3] - r[2]) };
  } catch (e) { return { stats_error: String(e).slice(0, 140) }; }
}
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


// Per-band stats: split the frame into horizontal thirds (objective B2 signal).
function bandStats(im, file) {
  if (!im) return null;
  const third = Math.round(H / 3);
  const band = (y) => statsOf(im, `-crop ${W}x${third}+0+${y} +repage`, file);
  return {
    full: statsOf(im, '', file),
    top: band(0),
    middle: band(third),
    bottom: band(third * 2),        // the region B2 said was a beige text wall
    lower_two_thirds: band(third),  // baseline said "lower ⅔"
  };
}

// golden-hour grade of the game's OWN scene (reversible in-page), from
// video_spawn_vista.cjs — used ONLY for the hero frame, never the B2 comparison.
const INIT_GOLDEN = () => {
  window.__qaGolden = () => {
    const g = window.__game, log = [];
    if (!g || !g.scene) return { ok: false, error: 'no __game.scene', log };
    const scene = g.scene;
    if (!window.__qaLight0) {
      const saved = [];
      try { scene.traverse((o) => { if (o && o.isLight) saved.push({ o, i: o.intensity, c: o.color ? o.color.getHex() : null }); }); } catch (e) { log.push('traverse: ' + e); }
      window.__qaLight0 = saved;
    }
    const base = (o) => (window.__qaLight0 || []).find((l) => l.o === o);
    try {
      scene.traverse((o) => {
        if (!o || !o.isLight) return; const b = base(o); if (!b) return;
        if (o.type === 'DirectionalLight') { try { o.color.setHex(0xffa552); o.intensity = b.i * 1.16; if (o.position && o.position.set) o.position.set(-128, 24, -74); log.push('sun -> low amber'); } catch (e) { log.push('sun: ' + e); } }
        else if (o.type === 'HemisphereLight') { try { o.color.setHex(0xffd6a6); log.push('hemi sky -> warm'); } catch (e) { log.push('hemi: ' + e); } }
        else if (o.type === 'AmbientLight') { try { o.color.setHex(0xffdcb8); log.push('ambient -> warm'); } catch (e) { log.push('ambient: ' + e); } }
      });
    } catch (e) { log.push('lights: ' + e); }
    try {
      if (scene.fog) {
        if (!window.__qaFog0) window.__qaFog0 = { c: scene.fog.color.getHex(), d: scene.fog.density };
        scene.fog.color.setHex(0xffcb92); scene.fog.density = window.__qaFog0.d * 1.12; log.push('fog -> amber haze');
      }
    } catch (e) { log.push('fog: ' + e); }
    return { ok: true, log: log.slice(0, 12) };
  };
};

(async () => {
  const t0 = Date.now();
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_BIN || '/usr/bin/chromium', headless: true, args: ARGS });
  const context = await browser.newContext({ viewport: { width: W, height: H } });
  await context.addInitScript(() => {
    window.__qaFrames = 0;
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) => raf((t) => { window.__qaFrames++; cb(t); });
  });
  await context.addInitScript(INIT_GOLDEN);
  const page = await context.newPage();
  const errors = { page: [], console: [] };
  page.on('pageerror', (e) => errors.page.push(String((e && e.stack) || e).split('\n').slice(0, 3).join(' | ')));
  page.on('console', (m) => { if (m.type() === 'error') errors.console.push(String(m.text()).slice(0, 300)); });

  const drive = [];
  const step = (what, ok, info) => drive.push(Object.assign({ what, ok: !!ok }, info === undefined ? {} : { info }));
  const shots = [];
  const im = pickImBin();

  const tele = async (x, z) => { try { await page.evaluate((a) => { try { window.__WOW_DEBUG__.teleport(a[0], a[1]); } catch (e) { /* no surface */ } }, [x, z]); } catch (e) { /* swallow: recorded by the read-back */ } };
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
    // dismiss boot card
    const phaseOf = () => page.evaluate(() => { try { return window.__WOW_DEBUG__ && window.__WOW_DEBUG__.state ? window.__WOW_DEBUG__.state().phase : null; } catch (e) { return null; } }).catch(() => null);
    let phase = await phaseOf();
    for (let i = 0; i < 4 && phase !== 'play'; i++) {
      try { await page.locator('.boot-go').first().click({ timeout: 5000 }); }
      catch (e) { await page.mouse.click(640, 360); }
      await page.waitForTimeout(700); phase = await phaseOf();
    }
    try { await page.waitForFunction(() => { const d = window.__WOW_DEBUG__; return !!(d && d.state && d.state().phase === 'play'); }, null, { timeout: READY_MS, polling: 400 }); } catch (e) { /* recorded */ }
    await page.waitForTimeout(1200);
    phase = await phaseOf();
    step('boot_to_play', phase === 'play', { phase });
    const bootIso = await assertFreshBoot(page);   // fleet boot rule (?nosave=1)

    const gl = await page.evaluate(() => {
      const c = document.createElement('canvas'); const g2 = c.getContext('webgl2'); if (!g2) return null;
      const d = g2.getExtension('WEBGL_debug_renderer_info');
      return d ? String(g2.getParameter(d.UNMASKED_RENDERER_WEBGL)) : String(g2.getParameter(g2.RENDERER));
    }).catch(() => null);
    step('webgl2', !!gl, gl);

    // ── set the EXACT B2 camera: teleport to the plaza, face the tower ──
    await tele(PLAZA[0], PLAZA[1]);
    await aim(TOWER[0], TOWER[1]);
    await page.waitForTimeout(SETTLE);
    const cam = await page.evaluate((a) => {
      const d = window.__WOW_DEBUG__; if (!d || !d.state) return null;
      const s = d.state(); const p = s.player;
      let tower = null;
      try { if (typeof d.screenPos === 'function') tower = d.screenPos(a[0], 6, a[1]); } catch (e) { /* no surface */ }
      return {
        player: { x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10, z: Math.round(p.z * 10) / 10, anim: p.anim },
        aimed_yaw: s.camera ? s.camera.yaw : null,
        tower_screen: tower,   // {x,y,inFront} — is the Abbey actually in front, on screen?
        version: s.version, phase: s.phase, fps: s.fps,
      };
    }, [TOWER[0], TOWER[1]]).catch(() => null);
    const atPlaza = !!(cam && cam.player && Math.abs(cam.player.x - PLAZA[0]) < 2.5 && Math.abs(cam.player.z - PLAZA[1]) < 2.5);
    const towerInFront = !!(cam && cam.tower_screen && cam.tower_screen.inFront);
    step('camera_at_plaza', atPlaza, { requested: PLAZA, read_back: cam && cam.player });
    step('abbey_in_front', towerInFront, cam && cam.tower_screen);

    // ── SHIPPED-LOOK hero frame — THE B2 comparison shot ──
    const shipped = Object.assign({ at: 'abbey_plaza_shipped', camera: cam }, await shot('abbey_plaza_shipped'));
    shots.push(shipped);

    // ── wide follow-cam pull (real mouse wheel) for a second framing ──
    await page.mouse.move(640, 400);
    for (let i = 0; i < 2; i++) { await page.mouse.wheel(0, 600); await page.waitForTimeout(400); }
    await aim(TOWER[0], TOWER[1]);
    await page.waitForTimeout(1400);
    shots.push(Object.assign({ at: 'abbey_plaza_wide' }, await shot('abbey_plaza_wide')));

    // ── golden-hour hero frame (graded game lights — the demo image) ──
    const golden = await page.evaluate(() => (window.__qaGolden ? window.__qaGolden() : { ok: false, error: 'no helper' })).catch((e) => ({ ok: false, error: String(e).slice(0, 120) }));
    step('golden_hour', !!(golden && golden.ok), golden && golden.log);
    await page.waitForTimeout(1400);
    shots.push(Object.assign({ at: 'abbey_plaza_hero_golden', golden: !!(golden && golden.ok) }, await shot('abbey_plaza_hero')));

    // ── B2 heuristic from the SHIPPED shot's bands (measured, human decides) ──
    const b = shipped.bands || {};
    const bot = b.bottom || b.lower_two_thirds || {};
    let b2_hint = 'unknown', b2_reason = 'no pixel stats (ImageMagick unavailable)';
    if (typeof bot.mean === 'number' && typeof bot.std === 'number' && typeof (b.full || {}).std === 'number') {
      // B2 signature: lower ⅔ is a bright, FLAT near-camera plane; whole frame is low-detail.
      const lowerBrightFlat = bot.mean >= B2_BOTTOM_MEAN && bot.std <= B2_LOW_STD;
      const frameFlat = b.full.std <= B2_LOW_STD;
      if (lowerBrightFlat && frameFlat) { b2_hint = 'SUSPECTED_B2_PERSISTS'; b2_reason = `lower ⅔ mean ${bot.mean} ≥ ${B2_BOTTOM_MEAN} and flat (std ${bot.std}), whole frame flat (std ${b.full.std})`; }
      else if (bot.std > B2_LOW_STD && (b.full.std || 0) > B2_LOW_STD) { b2_hint = 'LIKELY_FIXED'; b2_reason = `lower ⅔ carries detail (std ${bot.std}) and frame detail ${b.full.std} > ${B2_LOW_STD} — not a flat near-camera plane`; }
      else { b2_hint = 'INDETERMINATE'; b2_reason = `bands present but ambiguous (bottom mean ${bot.mean} std ${bot.std}, full std ${b.full.std})`; }
    }
    step('b2_heuristic', b2_hint !== 'unknown', { hint: b2_hint, reason: b2_reason });

    const realPixels = (s) => !!(s.exists && s.bands && s.bands.full && typeof s.bands.full.spread === 'number' && s.bands.full.spread > 0.02);
    const checks = {
      shipped_screenshot: realPixels(shipped),
      hero_screenshot: realPixels(shots.find((s) => s.file === 'abbey_plaza_hero.jpg') || {}),
      zero_page_errors: errors.page.length === 0,
      zero_console_errors: errors.console.length === 0,
    };

    // Drain the gm-seam sentinel ring BEFORE building the summary. This call used to
    // sit below its own use, and the TDZ ReferenceError it produced destroyed the whole
    // scenario verdict (harness-reason — found by the df5088e smoke wave, not by me).
    const __sent = await drainSentinels(page);
    const summary = {
      scenario: SCENARIO,
      ok: checks.shipped_screenshot && checks.hero_screenshot && checks.zero_page_errors && checks.zero_console_errors,
      url: URL_, viewport: `${W}x${H}`, landmarks: { plaza: PLAZA, tower: TOWER },
      b2_adjudication: {
        hint: b2_hint, reason: b2_reason,
        shot_to_look_at: 'abbey_plaza_shipped.jpg',
        baseline_shot: 'playtests/director_baseline/02_abbey_plaza.jpg',
        thresholds: { bottom_mean: B2_BOTTOM_MEAN, low_std: B2_LOW_STD },
        bands_shipped: b,
      },
      boot_isolation_reason: bootIso.reason,
      save_isolation: bootIso.saveIsolation,
      sentinels: __sent.sentinels,
      sentinel_rows: __sent.sentinel_rows || [],
      sentinel_gaps: __sent.sentinel_gaps || [],
      checks, drive, screenshots: shots,
      camera: cam, webgl_renderer: gl,
      version: cam && cam.version,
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
    const s = { scenario: SCENARIO, ok: false, error: fatal, url: URL_, screenshots: shots, drive,
      page_errors: errors.page.slice(0, 12), console_errors: errors.console.slice(0, 12),
      total_s: Math.round((Date.now() - t0) / 100) / 10 };
    try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(s, null, 2)); } catch (e2) { /* best effort */ }
    console.log(JSON.stringify(s));
    process.exit(1);
  }
})().catch((e) => {
  const msg = { scenario: SCENARIO, ok: false, error: String((e && e.stack) || e) };
  try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(msg, null, 2)); } catch (e2) { /* ignore */ }
  console.log(JSON.stringify(msg)); process.exit(1);
});
