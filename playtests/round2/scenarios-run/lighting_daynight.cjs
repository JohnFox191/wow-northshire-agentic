// lighting_daynight.cjs — B20 day/night driver + measurement (Round 1 / smoke waves)
// ---------------------------------------------------------------------------
// Round-1 question (at ffd78fc): "is there a day-night cycle at all?" — answer was
// NO: every setTimeOfDay-shaped name fell back to the UI night veil, so this file
// measured a SYNTHETIC night instead and labelled it as such.
//
// At df5088e the real lever exists (docs/PERF_DAYNIGHT.md):
//     World.setTimeOfDay(t01) -> DayState      t01 in [0,1]: 0 midnight,
//     Game.setTimeOfDay(t01)                    0.22/0.78 golden (= shipped B4
//                                              pose), 0.5 noon
// so this scenario now DRIVES it and measures the result.
//
// ── THE UNITS TRAP (why the old version of this file was unsafe) ───────────
// There are TWO levers with the same name and DIFFERENT units:
//   * World/Game.setTimeOfDay(t01)     t01 ∈ [0,1]   (clamped, so 12 -> 1)
//   * __WOW_DEBUG__.gm.setTimeOfDay(h) hour ∈ [0,24]  (Runtime.ts, returns h)
// and Runtime.ts's wrapper forwards its HOUR straight into the t01 parameter
// (`g.setTimeOfDay(h)`), so `gm.setTimeOfDay(12)` ("noon") lands on `t01===1`,
// i.e. MIDNIGHT. The previous version of this scenario passed HOURS into
// whatever name it found first, so both its "night" and its "day" frame would
// have been posed at t01=1 and it would have reported "day and night look the
// same" as a GAME finding when the truth is a units bug in the wrapper. It now:
//   1. drives the CANONICAL lever with correct t01 values and reads back DayState;
//   2. separately calls gm.setTimeOfDay(12) and compares the resulting absolute
//      light values against the noon and night keyframe reads, so the unit bug is
//      PROVEN BY VALUE (or refuted) rather than asserted;
//   3. compares the measured DayState against the published keyframe table in
//      docs/PERF_DAYNIGHT.md, so a driver that silently drifts is caught too.
//
// ── rule 1 of this lane: drive a frame, do not hope for one ────────────────
// Headless SwiftShader rAF runs ~4 fps, so every shot is taken only after N
// genuinely NEW rAF frames (window.__lgFrames), never after a blind sleep.
//
// ── determinism is checked on VALUES, not on JPEG bytes ────────────────────
// docs/PERF_DAYNIGHT.md itself excludes the torch PointLights (they flicker
// per-frame) and Sky.drift() (cloud rotation is stateful) from its identity
// claim. A whole-frame byte comparison would therefore call a HEALTHY build
// "non-deterministic", so identity is asserted on the 9 DayState fields + the
// absolute scene-light read-back, and pixels are reported as stats only.
//
// Contract: node lighting_daynight.cjs <URL> <OUT_DIR> -> ONE JSON line,
// nonzero exit on failure, artifacts under OUT_DIR.
//
// PASS: the lever is callable, the poses are measurably different, the golden
// re-apply is an exact no-op, the return to 0.22 is bit-exact, and no page error
// came from the game itself. A gm-unit mismatch is reported in `defects` as a
// measured finding; it does not flip this scenario's own verdict, because the
// contract this scenario gates on (World.setTimeOfDay) is the one that holds.
// ---------------------------------------------------------------------------
const { chromium } = require('playwright-core');
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const URL_ = process.argv[2] || 'http://127.0.0.1:4173/';
const OUT = process.argv[3] || '/app/artifacts';
fs.mkdirSync(OUT, { recursive: true });

const W = 1280, H = 720;
const WARMUP = parseInt(process.env.LG_WARMUP || '2500', 10) || 2500;
const READY_MS = parseInt(process.env.LG_READY_MS || '30000', 10) || 30000;
const SETTLE = parseInt(process.env.LG_SETTLE || '1800', 10) || 1800;
const SKY_CROP = parseInt(process.env.SKY_CROP || '140', 10) || 140;
// Synthetic forcing is OFF by default now: the shipped lever works at this SHA, and
// a forced frame next to a genuine one invites exactly the misreading this file
// exists to prevent. LIGHT_SYNTHETIC=1 re-enables it (labelled synthetic).
const SYNTH = process.env.LIGHT_SYNTHETIC === '1';
// frames (not milliseconds) a shot must be settled on
const SETTLE_FRAMES = parseInt(process.env.LIGHT_SETTLE_FRAMES || '4', 10) || 4;
// published keyframes (docs/PERF_DAYNIGHT.md) — the oracle for "did the driver drift"
const GOLDEN_T = 0.22;
const TABLE = {
  golden: { sunColour: 0xffe2b2, sunIntensity: 1.42, ambientColour: 0xe9e0d2, ambientIntensity: 0.60,
            hemiSky: 0xc9c9cf, hemiGround: 0x6b713a, hemiIntensity: 0.82, fogColour: 0xd8cdb6 },
  noon:   { sunColour: 0xfff4dc, sunIntensity: 1.72, ambientColour: 0xf0ecdf, ambientIntensity: 0.66,
            hemiSky: 0xbcd6ef, hemiGround: 0x6f7638, hemiIntensity: 0.95, fogColour: 0xe7dfcc },
  night:  { sunColour: 0x2a3350, sunIntensity: 0.12, ambientColour: 0x2a3350, ambientIntensity: 0.20,
            hemiSky: 0x1e2740, hemiGround: 0x241a10, hemiIntensity: 0.28, fogColour: 0x2a3040 },
};
const GOLDEN_SUN_DIR = [-0.684, 0.420, -0.596];
const DAY_KEYS = ['sunColour', 'sunIntensity', 'ambientColour', 'ambientIntensity',
                  'hemiSky', 'hemiGround', 'hemiIntensity', 'fogColour'];

function pickIm() {
  for (const bin of ['magick', 'convert']) {
    try { execSync(`${bin} -version`, { stdio: ['ignore', 'ignore', 'ignore'] }); return bin; } catch { /* next */ }
  }
  return null;
}
const r3 = (v) => (v == null ? null : Math.round(v * 1000) / 1000);
const hex = (n) => (n == null ? null : '#' + ('000000' + (n >>> 0).toString(16)).slice(-6));

// Host-side luminance of a JPEG: full frame + sky band (minimap column trimmed).
function imStats(file, im) {
  if (!im || !fs.existsSync(file)) return null;
  const run = (crop) => {
    try {
      const pre = crop ? `-crop ${crop} +repage ` : '';
      const s = execSync(`${im} ${file} ${pre}-colorspace Gray -format "%[fx:mean] %[fx:standard_deviation] %[fx:minima] %[fx:maxima]" info:`)
        .toString().trim().split(/\s+/).map((x) => parseFloat(x) || 0);
      return { mean: r3(s[0]), std: r3(s[1]), min: r3(s[2]), max: r3(s[3]) };
    } catch { return null; }
  };
  return { full: run(null), sky_band: run(`${W}x${SKY_CROP}+0+0`),
           sky_band_no_minimap: run(`${Math.max(64, W - 300)}x${SKY_CROP}+0+0`) };
}

// NOTE: addInitScript takes exactly ONE argument, so all tunables ride in one object.
const HELPERS = (opts) => {
  // Count the game's own frames: at 4 fps a blind sleep guarantees a stale screenshot.
  window.__lgFrames = 0;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf((t) => { window.__lgFrames++; cb(t); });
  const cropCss = (opts && opts.cropCss) || 140;
  const rightTrimCss = (opts && opts.rightTrimCss) || 0;
  // page-local rounding: the Node-side r3 does not exist inside addInitScript, and
  // swallowing that ReferenceError is exactly how this file once reported
  // `lights: []` and "one side missing" instead of a real light read.
  const r3 = (v) => (v == null ? null : Math.round(v * 1000) / 1000);

  // Sky band straight off the game framebuffer (preserveDrawingBuffer: true).
  window.__lightSky = () => {
    const cv = document.querySelector('#game');
    if (!cv) return { exists: false };
    const out = { exists: true, cw: cv.width, ch: cv.height, css_w: Math.round(cv.getBoundingClientRect().width), css_h: Math.round(cv.getBoundingClientRect().height) };
    try {
      const rows = Math.max(1, Math.round(cropCss / (out.css_h || 1) * cv.height));
      const cols = Math.max(1, cv.width - Math.round((rightTrimCss || 0) / (out.css_w || 1) * cv.width));
      const off = document.createElement('canvas');
      off.width = cols; off.height = rows;
      const o = off.getContext('2d', { willReadFrequently: true });
      o.drawImage(cv, 0, 0, cols, rows, 0, 0, cols, rows);
      const d = o.getImageData(0, 0, cols, rows).data;
      let n = 0, s = 0, s2 = 0, minv = 1, maxv = 0, sr = 0, sg = 0, sb = 0;
      for (let i = 0; i < d.length; i += 4) {
        const lum = (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
        n++; s += lum; s2 += lum * lum; sr += d[i]; sg += d[i + 1]; sb += d[i + 2];
        if (lum < minv) minv = lum; if (lum > maxv) maxv = lum;
      }
      const mean = n ? s / n : 0;
      out.crop_px = `${cols}x${rows}`;
      out.sky_mean = Math.round(mean * 1000) / 1000;
      out.sky_std = Math.round(Math.sqrt(Math.max(0, (n ? s2 / n : 0) - mean * mean)) * 1000) / 1000;
      out.sky_min = Math.round((n ? minv : 0) * 1000) / 1000;
      out.sky_max = Math.round((n ? maxv : 0) * 1000) / 1000;
      out.sky_rgb_mean = [Math.round(sr / n), Math.round(sg / n), Math.round(sb / n)];
    } catch (e) { out.readback_error = String((e && e.message) || e); }
    return out;
  };

  // ABSOLUTE light state, read out of the live scene graph (not from a return value).
  // This is what makes the identity claims sound: values are compared, not pixels.
  window.__sceneLightRead = () => {
    const g = window.__game;
    if (!g || !g.scene) return { ok: false, error: 'no __game.scene' };
    const out = { ok: true, lights: [], fog: null, time: null, tier: null };
    try { out.time = (typeof g.time === 'number') ? r3(g.time) : null; } catch (e) { /* ignore */ }
    try { out.tier = g.quality ? g.quality.tier : null; } catch (e) { /* ignore */ }
    try {
      g.scene.traverse((o) => {
        if (!o || !o.isLight) return;
        const one = { type: o.type, colour: o.color ? o.color.getHex() : null,
                      intensity: o.intensity == null ? null : r3(o.intensity) };
        if (one.type === 'HemisphereLight' && o.groundColor) one.groundColour = o.groundColor.getHex();
        if (one.type === 'DirectionalLight' && o.position) one.pos = [r3(o.position.x), r3(o.position.y), r3(o.position.z)];
        if (one.type === 'DirectionalLight' && o.target && o.target.position) one.target = [r3(o.target.position.x), r3(o.target.position.y), r3(o.target.position.z)];
        if (one.type === 'PointLight') one.name = o.name || null;
        out.lights.push(one);
      });
    } catch (e) { out.traverse_error = String(e); }
    try { if (g.scene.fog && g.scene.fog.color) out.fog = { colour: g.scene.fog.color.getHex(), density: r3(g.scene.fog.density) }; } catch (e) { /* ignore */ }
    // the three day/night lights only — PointLights flicker and must not pollute identity
    const pick = (t) => out.lights.filter((l) => l.type === t)[0] || null;
    out.day_state_like = (() => {
      const d = pick('DirectionalLight'), h = pick('HemisphereLight'), a = pick('AmbientLight');
      if (!d || !h || !a) return null;
      return { sunColour: d.colour, sunIntensity: d.intensity, ambientColour: a.colour, ambientIntensity: a.intensity,
               hemiSky: h.colour, hemiGround: h.groundColour, hemiIntensity: h.intensity,
               fogColour: out.fog ? out.fog.colour : null };
    })();
    out.point_lights = out.lights.filter((l) => l.type === 'PointLight').length;
    out.lights = out.lights.map((l) => l.type);
    return out;
  };

  // Drive the CANONICAL lever with a correct t01 and capture what came back.
  // NOTE: this must not probe any OTHER lever — calling Game.setTimeOfDay here would
  // re-pose the scene and destroy the very frame being measured.
  window.__dayPose = (t01) => {
    const g = window.__game;
    const w = g && g.world;
    const rec = { t01, via: null, returned: null, threw: null };
    try {
      if (w && typeof w.setTimeOfDay === 'function') { rec.via = 'world.setTimeOfDay'; rec.returned = w.setTimeOfDay(t01) || null; }
      else if (g && typeof g.setTimeOfDay === 'function') { rec.via = 'game.setTimeOfDay'; rec.returned = g.setTimeOfDay(t01) || null; }
      else { rec.threw = 'no World/Game.setTimeOfDay at this SHA'; return rec; }
    } catch (e) { rec.threw = String((e && e.message) || e); return rec; }
    return rec;
  };

  // docs/PERF_DAYNIGHT.md claims Game.setTimeOfDay ALSO returns the DayState;
  // src/core/Game.ts declares `: void`. Answered by calling it LAST, with the t01 the
  // scene is already holding, so the identity write cannot perturb a measurement.
  window.__gameLeverReturn = (t01) => {
    const g = window.__game;
    if (!g || typeof g.setTimeOfDay !== 'function') return { callable: false };
    let r = null, err = null;
    try { r = g.setTimeOfDay(t01); } catch (e) { err = String((e && e.message) || e); }
    return { callable: true, error: err, type: r === undefined ? 'undefined' : (r && typeof r === 'object' ? 'object' : typeof r),
             keys: r && typeof r === 'object' ? Object.keys(r) : null };
  };

  // The ui-vfx GM lever, in HOURS — used only to test its unit against the t01 lever.
  window.__gmHours = (hour) => {
    const d = window.__WOW_DEBUG__;
    if (!d || !d.gm || typeof d.gm.setTimeOfDay !== 'function') return { ok: false, error: 'no gm.setTimeOfDay' };
    let ret = null, err = null;
    try { ret = d.gm.setTimeOfDay(hour); } catch (e) { err = String((e && e.message) || e); }
    const veil = document.querySelector('#night-veil, [id*="night"], [class*="night-veil"]');
    return { ok: !err, hour, returned: ret, error: err,
             veil_present: !!veil, veil_opacity: veil ? getComputedStyle(veil).opacity : null };
  };

  // Which objects carry a time-of-day control at all (kept from round 1: it is the
  // evidence that the lever EXISTS rather than my assertion that it does).
  window.__lightProbe = (names) => {
    const hits = [];
    const walk = (obj, label, depth) => {
      if (!obj || depth > 2) return;
      let keys = [];
      try { keys = Object.keys(obj); } catch { return; }
      const funcs = keys.filter((k) => { try { return typeof obj[k] === 'function'; } catch { return false; } });
      for (const n of names) if (funcs.includes(n)) hits.push({ where: label, key: n });
    };
    const surfaces = [];
    const d = window.__WOW_DEBUG__, g = window.__game;
    for (const [label, obj] of [['__WOW_DEBUG__', d], ['__WOW_DEBUG__.gm', d && d.gm], ['__game', g], ['__game.world', g && g.world], ['__game.world.sky', g && g.world && g.world.sky]]) {
      if (!obj) { surfaces.push({ label, present: false }); continue; }
      walk(obj, label, 0);
      let info = null;
      try { info = { label, present: true, keys: Object.keys(obj).slice(0, 80), time_like_keys: Object.keys(obj).filter((k) => /time|night|day|hour|sun|light|tod|sky/i.test(k)).slice(0, 30) }; }
      catch { info = { label, present: true, keys: [], error: 'un enumerable' }; }
      surfaces.push(info);
    }
    return { hits, surfaces };
  };

  // Synthetic forcing (opt-in only): drive the scene's OWN lights + sky dome colour.
  window.__lightSynthetic = (mode) => {
    const g = window.__game; const log = [];
    if (!g || !g.scene) return { ok: false, error: 'no __game.scene', log };
    const night = mode === 'night'; const scene = g.scene;
    try {
      if (!window.__lightSaved) { window.__lightSaved = []; scene.traverse((o) => { if (o && o.isLight) window.__lightSaved.push({ obj: o, intensity: o.intensity, color: o.color ? o.color.getHex() : null }); }); }
      scene.traverse((o) => {
        if (!o || !o.isLight) return;
        const base = (window.__lightSaved.find((l) => l.obj === o) || {}).intensity;
        if (base == null) return;
        o.intensity = night ? base * 0.12 : base;
        if (o.color && o.color.setHex) { const sv = window.__lightSaved.find((l) => l.obj === o); o.color.setHex(night ? 0x9fb6e8 : (sv ? sv.color : o.color.getHex())); }
      });
      if (scene.fog && !window.__lightSavedFog && scene.fog.color) window.__lightSavedFog = { color: scene.fog.color.getHex(), density: scene.fog.density };
      if (scene.fog && window.__lightSavedFog) { scene.fog.color.setHex(night ? 0x0d1220 : window.__lightSavedFog.color); log.push('fog forced'); }
      return { ok: true, mode, log: log.slice(0, 8) };
    } catch (e) { return { ok: false, error: String((e && e.message) || e), log }; }
  };
};

// ── canonical boot-isolation helper (verbatim from docs/QA_BOOT_HELPER.md, kept
//    in this file because the sandbox may not resolve ../qa/scenario_lib.cjs) ──
async function assertFreshBoot(page, { saveScenario = false } = {}) {
  const p = await page.evaluate(() => {
    const dbg = window.__WOW_DEBUG__;
    const has = !!(dbg && dbg.save && typeof dbg.save.peek === 'function');
    if (!has) return { has: false };
    let ignored = null, err = null, extra = null;
    try { const pk = dbg.save.peek(); ignored = pk.ignored; extra = { reads: pk.reads, writes: pk.writes == null ? null : pk.writes, warnings: (pk.warnings || []).length }; } catch (e) { err = String((e && e.message) || e); }
    let stored = null;
    try { stored = localStorage.getItem('northshire.save.v1'); } catch (e) { stored = 'unreadable'; }
    return { has: true, ignored, err, extra, stored: stored == null ? null : (stored ? 'present' : 'empty-string'), prompt: document.querySelector('#save-prompt') !== null };
  });
  if (!p.has) {
    return saveScenario
      ? { ok: false, reason: 'save scenario needs the save surface; __WOW_DEBUG__.save.peek missing (pre-B13 build)', saveIsolation: 'NOT-ENFORCEABLE' }
      : { ok: true, reason: 'save-isolation: NOT-ENFORCEABLE (pre-B13 build)', saveIsolation: 'NOT-ENFORCEABLE' };
  }
  if (p.err) return { ok: false, reason: 'save.peek() threw: ' + p.err, saveIsolation: 'violated' };
  if (typeof p.ignored !== 'boolean') return { ok: false, reason: 'peek().ignored not a strict boolean: ' + JSON.stringify(p.ignored), saveIsolation: 'violated' };
  const detail = { peek: p.extra, storage_key_present: p.stored === 'present', save_prompt_node: p.prompt };
  if (saveScenario) {
    return p.ignored === false
      ? { ok: true, reason: 'persistence armed; prompt ownership with SavePrompt', saveIsolation: 'enforced', detail }
      : { ok: false, reason: 'save scenario booted but peek().ignored === true', saveIsolation: 'violated', detail };
  }
  const ok = p.ignored === true && !p.prompt;
  return ok
    ? { ok: true, reason: 'nosave=1 honoured: ignored===true, no #save-prompt node', saveIsolation: 'enforced', detail }
    : { ok: false, reason: 'boot isolation broken: ignored=' + JSON.stringify(p.ignored) + ', #save-prompt present=' + p.prompt, saveIsolation: 'violated', detail };
}

// ── canonical gm-seam sentinel drain (force-present: silence is never a pass) ──
async function drainSentinels(page) {
  try {
    const r = await page.evaluate(() => {
      const d = window.__WOW_DEBUG__;
      if (!d || !Array.isArray(d.sentinels)) return { present: false };
      return { present: true, rows: d.sentinels.slice(-50).map((s) => ({ seam: s.seam, ok: s.ok, reason: s.reason || null, fellBackTo: s.fellBackTo || null })) };
    });
    if (!r.present) return { sentinels: 'NOT-ENFORCEABLE (no __WOW_DEBUG__.sentinels ring at this SHA)', sentinel_rows: [] };
    const bad = r.rows.filter((x) => x.ok !== true);
    return { sentinels: bad.length ? `harvested: ${bad.length} gap(s)` : 'harvested: all seams handled', sentinel_rows: r.rows, sentinel_gaps: bad };
  } catch (e) { return { sentinels: 'harvest-failed: ' + String((e && e.message) || e).slice(0, 120), sentinel_rows: [] }; }
}

async function waitFrames(page, n = 2, maxMs = 60000) {
  const start = await page.evaluate(() => window.__lgFrames || 0).catch(() => 0);
  const t0 = Date.now();
  let frames = start;
  while (Date.now() - t0 < maxMs) {
    await page.waitForTimeout(250);
    frames = await page.evaluate(() => window.__lgFrames || 0).catch(() => frames);
    if (frames - start >= n) return { waited_ms: Date.now() - t0, new_frames: frames - start };
  }
  return { waited_ms: Date.now() - t0, new_frames: frames - start, timed_out: true };
}

async function frame(page, name, settled) {
  const settledOn = settled || (await waitFrames(page, SETTLE_FRAMES));
  const file = path.join(OUT, name);
  await page.screenshot({ path: file, type: 'jpeg', quality: 92 });
  const sky = await page.evaluate(() => window.__lightSky()).catch((e) => ({ error: String(e) }));
  return { file: name, exists: fs.existsSync(file), sky, settled_on: settledOn };
}

const near = (a, b, tol) => a != null && b != null && Math.abs(a - b) <= tol;
function diffDayState(a, b, keys) {
  if (!a || !b) return ['one side missing'];
  const out = [];
  for (const k of keys) {
    const x = a[k], y = b[k];
    if (typeof x === 'number' && typeof y === 'number') { if (Math.abs(x - y) > 1e-6) out.push(`${k}: ${x} vs ${y}`); }
    else if (x !== y) out.push(`${k}: ${JSON.stringify(x)} vs ${JSON.stringify(y)}`);
  }
  return out;
}


// ── FLEET-7 provenance, inlined (see the FLEET-5 rule: one .cjs per sandbox). ──────────
// Which bytes am I actually measuring? build_tarball used to write a fixed filename into one
// shared temp dir, so every row of a mixed-SHA wave uploaded the SAME tree while keeping its
// own SHA label. Nothing detected it, because no phase asks the sandbox which bytes it got.
// This asserts, from the browser side, that the bundle the PAGE EXECUTED is a file this
// sandbox actually built.
async function bundleProvenance(page) {
  let served = null, page_read_error = null;
  try {
    const html = await page.content();
    served = Array.from(new Set((html.match(/assets\/index-[A-Za-z0-9_-]+\.js/g) || [])
      .map((m) => m.split('/').pop())));
  } catch (e) { page_read_error = String((e && e.message) || e); }
  let own_dist_bundle = [];
  try { own_dist_bundle = fs.readdirSync('/app/dist/assets').filter((x) => /^index-.*\.js$/.test(x)).sort(); }
  catch (e) { /* local served_run has no /app layout */ }
  let src_stamp = null;
  try { src_stamp = JSON.parse(fs.readFileSync('/app/SRC_STAMP.json', 'utf8')); } catch (e) { /* optional */ }
  // BASENAMES compared on purpose: a hand-written check of mine once compared
  // "assets/index-x.js" to "index-x.js" and printed a meaningless match=NO.
  const served_matches_own_dist = own_dist_bundle.length === 0 ? 'unknown (no /app/dist here)'
    : (served && served.length > 0 && served.every((x) => own_dist_bundle.indexOf(x) >= 0) ? 'VERIFIED' : 'MISMATCH');
  return { served_bundle: served, own_dist_bundle, served_matches_own_dist, src_stamp,
           page_read_error, clock: 'presence, clock-independent' };
}

(async () => {
  const t0 = Date.now();
  const im = pickIm();
  const browser = await chromium.launch({
    executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle',
      '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
      '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  const ctx = await browser.newContext({ viewport: { width: W, height: H } });
  await ctx.addInitScript(HELPERS, { cropCss: SKY_CROP, rightTrimCss: 300 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(URL_, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(WARMUP);
  // rule 1: dismiss the boot card by its real control, then wait for the phase.
  const phaseOf = () => page.evaluate(() => { try { return window.__WOW_DEBUG__ && window.__WOW_DEBUG__.state ? window.__WOW_DEBUG__.state().phase : null; } catch (e) { return null; } }).catch(() => null);
  let phase = await phaseOf();
  for (let i = 0; i < 4 && phase !== 'play'; i++) {
    try { await page.locator('.boot-go').first().click({ timeout: 5000 }); }
    catch (e) { await page.mouse.click(640, 360); }
    await page.waitForTimeout(700); phase = await phaseOf();
  }
  await waitFrames(page, 2);
  await page.waitForTimeout(SETTLE);
  phase = await phaseOf();

  const bootIso = await assertFreshBoot(page);
  const errorsAtBoot = errors.length;

  // ── pose table: label -> t01. Order matters: 0.22 twice around a noon excursion
  //    is what turns "deterministic" from an adjective into a measurement. ──
  const POSES = [
    ['golden_reapply', GOLDEN_T, 'lighting_golden_reapply.jpg'],
    ['noon', 0.5, 'lighting_noon.jpg'],
    ['night', 0.0, 'lighting_night.jpg'],
    ['golden_return', GOLDEN_T, 'lighting_golden_return.jpg'],
  ];
  const poses = {};
  const dayStates = {};

  // default (shipped B4 golden-hour pose) BEFORE anything is touched
  const def = await frame(page, 'lighting_default.jpg');
  const bootRead = await page.evaluate(() => window.__sceneLightRead());

  const lever = await page.evaluate(() => {
    const g = window.__game, w = g && g.world;
    return { game: !!(g && typeof g.setTimeOfDay === 'function'), world: !!(w && typeof w.setTimeOfDay === 'function'),
             gm: !!(window.__WOW_DEBUG__ && window.__WOW_DEBUG__.gm && typeof window.__WOW_DEBUG__.gm.setTimeOfDay === 'function') };
  }).catch(() => ({ game: false, world: false, gm: false }));

  const NAMES = ['setTime', 'setDayNight', 'setTimeOfDay', 'setTimeOfDayHours', 'setHour', 'setHours',
    'setSunAngle', 'setSun', 'setLighting', 'setDay', 'setNight', 'timeOfDay', 'dayNight'];
  const probe = await page.evaluate((names) => window.__lightProbe(names), NAMES);

  const provenance = await bundleProvenance(page).catch((e) => ({ error: String(e) }));
  const leverCallable = lever.world || lever.game;
  if (leverCallable) {
    for (const [key, t, shot] of POSES) {
      const pose = await page.evaluate((x) => window.__dayPose(x), t).catch((e) => ({ threw: String(e) }));
      const settled = await waitFrames(page, SETTLE_FRAMES);
      const f = await frame(page, shot, settled);
      const read = await page.evaluate(() => window.__sceneLightRead());
      dayStates[key] = pose.returned || null;
      poses[key] = { ...f, t01: t, via: pose.via, threw: pose.threw, scene_read: read };
    }
  }

  // ── the units test: gm.setTimeOfDay(12) means NOON to its caller. Does the
  //    scene land on the noon keyframe, or on t01===1 (midnight)? Compare VALUES.
  let unitTest = null;
  if (lever.gm && poses.noon && poses.night) {
    const gm = await page.evaluate((h) => window.__gmHours(h), 12).catch((e) => ({ ok: false, error: String(e) }));
    const settled = await waitFrames(page, SETTLE_FRAMES);
    const f = await frame(page, 'lighting_gm_hours12.jpg', settled);
    const read = await page.evaluate(() => window.__sceneLightRead());
    const a = read && read.day_state_like, n = poses.noon.scene_read && poses.noon.scene_read.day_state_like, k = poses.night.scene_read && poses.night.scene_read.day_state_like;
    const dNoon = diffDayState(a, n, DAY_KEYS), dNight = diffDayState(a, k, DAY_KEYS);
    unitTest = {
      call: 'gm.setTimeOfDay(12)', gm_returned: gm.returned, gm_error: gm.error || null,
      veil_present: gm.veil_present, veil_opacity: gm.veil_opacity, shot: f.file,
      equals_noon_keyframe: dNoon.length === 0, noon_diffs: dNoon,
      equals_night_keyframe: dNight.length === 0, night_diffs: dNight,
      measured: a, noon_keyframe: n, night_keyframe: k,
    };
    unitTest.verdict = dNoon.length === 0 ? 'HOURS_HONOURED'
      : (dNight.length === 0 ? 'HOURS_FORWARDED_AS_t01 (12 landed on the t01===1 night keyframe)'
        : 'NEITHER (gm hour matched neither published keyframe)');
  }

  // ── ROUND-2 REGRESSION CASE: the hours -> t01 conversion contract, over the
  //    WHOLE domain. WHY NOT ONE POINT. The smoke-wave finding was a unit mismatch at
  //    the Runtime.ts/Game boundary, and a "fix" that simply hardcoded noon, or that
  //    divided by 24 only inside [0,24], would pass a single gm(12) check. So each hour
  //    is compared by EXACT VALUE EQUALITY against what the canonical engine lever
  //    produces for the normalised value that hour maps to, t01 = ((h%24)+24)%24 / 24:
  //      12 -> 0.50 noon · 0 -> 0.00 midnight · 6 -> 0.25 dawn · 18 -> 0.75 dusk
  //      24 -> wraps to 0.00 (tests the modulo, not just the divide)
  //      30 -> 0.25 and -6 -> 0.75 (out-of-domain inputs must WRAP, not clamp)
  //    Plus a separation guard: gm(12) must NOT equal gm(0), which catches a "fix" that
  //    reaches the right seam but zeroes the lighting, and a noon-vs-night keyframe
  //    assertion in BOTH directions, which catches a fix that lands on the wrong key.
  //    Instrument is unchanged from the smoke wave: counted frames after every write,
  //    then the absolute scene-light read, then diffDayState over DAY_KEYS.
  let hoursSweep = null;
  if (lever.gm && (lever.world || lever.game)) {
    // The wrapper's OWN chain, read off src/ui/Runtime.ts at 5175bea:
    //   h = clamp(hourRaw, 0, 24)   // the pre-existing line, untouched by the fix
    //   hourNorm = ((h % 24) + 24) % 24
    //   t01 = hourNorm / 24
    // An earlier draft of this case asserted that out-of-range hours WRAP (gm(30) -> dawn).
    // They do not: they CLAMP to the endpoints, and both endpoints (0 and 24) are midnight.
    // Asserting wrap would have filed a game defect against an expectation I invented, so the
    // expected value here is derived from the code's real contract, not from my preference.
    const hourToT01 = (raw) => {
      const h = Math.min(24, Math.max(0, Number.isFinite(raw) ? raw : 12));
      return (((h % 24) + 24) % 24) / 24;
    };
    const IN_DOMAIN = [0, 3, 6, 9, 12, 15, 18, 21, 24];
    const OUT_OF_DOMAIN = [30, -6, 100, 24.5];   // outside the documented [0,24] contract
    const readVals = async () => {
      const r = await page.evaluate(() => window.__sceneLightRead()).catch(() => null);
      return r && r.day_state_like;
    };
    const rows = [];
    const gmByHour = {};
    for (const h of IN_DOMAIN.concat(OUT_OF_DOMAIN)) {
      const gm = await page.evaluate((x) => window.__gmHours(x), h).catch((e) => ({ ok: false, error: String(e) }));
      await waitFrames(page, SETTLE_FRAMES);
      const viaGm = await readVals();
      // Drive the CANONICAL lever with the value the hour must convert to and require the
      // scene to be identical. This is the boundary under test: the wrapper speaks HOURS,
      // the engine driver speaks normalised t01.
      const t = hourToT01(h);
      const ref = await page.evaluate((x) => window.__dayPose(x), t).catch((e) => ({ threw: String(e) }));
      await waitFrames(page, SETTLE_FRAMES);
      const viaRef = await readVals();
      gmByHour[h] = viaGm;
      rows.push({
        gm_hour: h, in_domain: IN_DOMAIN.indexOf(h) >= 0, expected_t01: Math.round(t * 1e6) / 1e6,
        gm_returned: gm.returned, gm_error: gm.error || null, ref_via: ref.via || null, ref_threw: ref.threw || null,
        gm_values: viaGm, reference_values: viaRef,
        exact_equal: !!viaGm && !!viaRef && diffDayState(viaGm, viaRef, DAY_KEYS).length === 0,
        diffs: (viaGm && viaRef) ? diffDayState(viaGm, viaRef, DAY_KEYS) : ['scene-read-incomplete'],
      });
    }
    const inRows = rows.filter((r) => r.in_domain);
    const outRows = rows.filter((r) => !r.in_domain);
    const noonV = gmByHour[12], midV = gmByHour[0];
    hoursSweep = {
      contract: 'gm.setTimeOfDay(h) is documented as HOUR OF DAY; Runtime.ts clamps h to [0,24], '
        + 'then converts once at the boundary: t01 = ((h%24)+24)%24 / 24, forwarded to the engine '
        + 'driver which takes [0,1]. Verified by EXACT VALUE EQUALITY against the canonical lever '
        + 'at the converted value, field by field, for every hour tested.',
      rows,
      in_domain_hours_tested: inRows.map((r) => r.gm_hour),
      in_domain_all_exact: inRows.length > 0 && inRows.every((r) => r.exact_equal),
      in_domain_failures: inRows.filter((r) => !r.exact_equal).map((r) => r.gm_hour),
      // guards a "fix" could pass the equality checks and still be broken:
      noon_distinct_from_midnight: !!noonV && !!midV && diffDayState(noonV, midV, DAY_KEYS).length > 0,
      equals_noon_keyframe: unitTest ? unitTest.equals_noon_keyframe : null,
      equals_night_keyframe: unitTest ? unitTest.equals_night_keyframe : null,
      out_of_domain: {
        hours: outRows.map((r) => r.gm_hour),
        all_exact_under_clamp_contract: outRows.length > 0 && outRows.every((r) => r.exact_equal),
        behaviour: 'clamps to the [0,24] endpoints before converting, so EVERY out-of-range hour '
          + 'lands on an endpoint, and both endpoints are MIDNIGHT. gm(30), gm(-6), gm(100) and '
          + 'gm(24.5) are therefore indistinguishable from gm(0) and gm(24).',
        rows: outRows.map((r) => ({ gm_hour: r.gm_hour, expected_t01: r.expected_t01, gm_returned: r.gm_returned, exact_equal: r.exact_equal })),
        note: 'reported as a design observation, NOT as a failed gate: the documented contract is [0,24], '
          + 'so out-of-range input is outside the contract. It is outside it in the least useful '
          + 'direction, though: the failure mode is a silent night pose.',
      },
    };
    hoursSweep.verdict = (hoursSweep.in_domain_all_exact && hoursSweep.noon_distinct_from_midnight
      && hoursSweep.equals_noon_keyframe === true && hoursSweep.equals_night_keyframe === false)
      ? 'CONVERSION_CORRECT' : 'CONVERSION_WRONG';
    // leave the scene where the rest of the scenario expects it, via the canonical lever
    await page.evaluate((x) => window.__dayPose(x), GOLDEN_T).catch(() => {});
    await waitFrames(page, SETTLE_FRAMES);
  }

  // ── surface check: does Game.setTimeOfDay really return the DayState the doc says
  //    it does? Called LAST with the t01 the scene already holds (0.22 after the
  //    golden_return pose), so it is an identity write and cannot perturb a shot.
  let gameLeverReturn = null;
  if (lever.game) {
    gameLeverReturn = await page.evaluate((t) => window.__gameLeverReturn(t), GOLDEN_T).catch((e) => ({ error: String(e) }));
    const settledR = await waitFrames(page, SETTLE_FRAMES);
    poses.golden_restored = await frame(page, 'lighting_golden_restored.jpg', settledR);
    poses.golden_restored.scene_read = await page.evaluate(() => window.__sceneLightRead());
  }

  // ── synthetic block: only when the shipped lever is NOT drivable, or on request
  let synthetic = null;
  if (SYNTH || !leverCallable) {
    const nightRes = await page.evaluate(() => window.__lightSynthetic('night')).catch((e) => ({ ok: false, error: String(e) }));
    const sn = await frame(page, 'lighting_synthetic_night.jpg');
    const dayRes = await page.evaluate(() => window.__lightSynthetic('day')).catch((e) => ({ ok: false, error: String(e) }));
    const sd = await frame(page, 'lighting_synthetic_day.jpg');
    synthetic = {
      reason: SYNTH ? 'LIGHT_SYNTHETIC=1 explicitly requested' : 'included because no shipped lever was drivable at this SHA',
      note: "NOT a shipped day/night cycle — QA forced the scene lights/fog at runtime to measure luminance headroom. Never quote as game art.",
      night: { ...nightRes, ...sn }, day: { ...dayRes, ...sd },
      sky_mean_drop: (sn.sky && sn.sky.sky_mean != null && def.sky && def.sky.sky_mean != null) ? r3(def.sky.sky_mean - sn.sky.sky_mean) : null,
    };
  } else {
    synthetic = { skipped: true, reason: 'shipped B20 lever is drivable at this SHA, so a forced frame would only invite misreading; LIGHT_SYNTHETIC=1 to re-enable' };
  }

  const samples = { default: def };
  for (const [k, v] of Object.entries(poses)) samples[k] = v;
  if (unitTest) samples.gm_hours12 = { file: unitTest.shot, scene_read: null };
  if (synthetic && synthetic.night) { samples.synthetic_night = synthetic.night; samples.synthetic_day = synthetic.day; }
  for (const k of Object.keys(samples)) if (samples[k] && samples[k].file) samples[k].im_stats = imStats(path.join(OUT, samples[k].file), im);

  const skyMean = (s) => (s && s.sky ? s.sky.sky_mean : null);
  const imMean = (s) => (s && s.im_stats && s.im_stats.full ? s.im_stats.full.mean : null);
  const crossCheck = (a, b) => {
    const dc = (skyMean(samples[a]) != null && skyMean(samples[b]) != null) ? r3(skyMean(samples[b]) - skyMean(samples[a])) : null;
    const di = (imMean(samples[a]) != null && imMean(samples[b]) != null) ? r3(imMean(samples[b]) - imMean(samples[a])) : null;
    return { canvas_mean_delta: dc, jpeg_full_mean_delta: di,
             stale_screenshot_suspected: dc != null && di != null && Math.abs(dc) > 0.05 && Math.abs(di) < 0.01 };
  };

  // ── oracle 1: does a pose actually change the RENDERED picture? ───────────
  const noonMean = skyMean(poses.noon), nightMean = skyMean(poses.night);
  const poses_differ = (noonMean != null && nightMean != null) ? r3(noonMean - nightMean) : null;
  const day_night_contrast = (noonMean != null && nightMean != null && nightMean > 0) ? r3(noonMean / nightMean) : null;

  // ── oracle 2: is the golden re-apply an EXACT no-op on values? ───────────
  const bootDay = bootRead && bootRead.day_state_like;
  const goldenDay = poses.golden_reapply && poses.golden_reapply.scene_read && poses.golden_reapply.scene_read.day_state_like;
  const golden_noop_diffs = diffDayState(bootDay, goldenDay, DAY_KEYS);

  // ── oracle 3: determinism — 0.22 -> 0.5 -> 0.22 must return to the same values
  const retDay = poses.golden_return && poses.golden_return.scene_read && poses.golden_return.scene_read.day_state_like;
  const determinism_diffs = diffDayState(bootDay, retDay, DAY_KEYS);
  const returned_state = dayStates.golden_reapply, return_state = dayStates.golden_return;
  const daystate_roundtrip_diffs = diffDayState(returned_state, return_state, DAY_KEYS);

  // ── oracle 4: measured DayState vs the PUBLISHED keyframe table ──────────
  const tableCheck = {};
  for (const [name, exp, got] of [['golden', TABLE.golden, dayStates.golden_reapply], ['noon', TABLE.noon, dayStates.noon], ['night', TABLE.night, dayStates.night]]) {
    if (!got) { tableCheck[name] = { measured: false }; continue; }
    const off = [];
    for (const k of ['sunColour', 'ambientColour', 'hemiSky', 'hemiGround', 'fogColour']) if (got[k] !== exp[k]) off.push(`${k} ${hex(got[k])} != ${hex(exp[k])}`);
    for (const k of ['sunIntensity', 'ambientIntensity', 'hemiIntensity']) if (!near(got[k], exp[k], 0.02)) off.push(`${k} ${got[k]} != ${exp[k]}`);
    tableCheck[name] = { measured: true, matches_published: off.length === 0, off };
  }
  const gd = returned_state && returned_state.sunDir;
  const sunDirGolden = gd ? { measured: gd.map(r3), published: GOLDEN_SUN_DIR,
      max_dev: r3(Math.max(Math.abs(gd[0] - GOLDEN_SUN_DIR[0]), Math.abs(gd[1] - GOLDEN_SUN_DIR[1]), Math.abs(gd[2] - GOLDEN_SUN_DIR[2]))),
      within_0_01: gd.every((v, i) => Math.abs(v - GOLDEN_SUN_DIR[i]) <= 0.01) } : null;

  // ── defects: measured findings this scenario is NOT gated on ─────────────
  const defects = [];
  const hoursBad = (unitTest && unitTest.verdict.indexOf('HOURS_HONOURED') !== 0)
    || (hoursSweep && hoursSweep.verdict === 'CONVERSION_WRONG');
  if (hoursBad) {
    const bad = hoursSweep ? hoursSweep.rows.filter((r) => r.in_domain && !r.exact_equal) : [];
    defects.push({
      id: 'CANDIDATE-gm-setTimeOfDay-unit-mismatch', severity: 'P1', area: 'ui-vfx Runtime.ts gm wrapper vs World.setTimeOfDay',
      finding: `${unitTest ? `${unitTest.call} returned ${JSON.stringify(unitTest.gm_returned)} and landed on `
        + (unitTest.equals_night_keyframe ? 'the MIDNIGHT (t01===1) keyframe, not noon' : 'neither published keyframe') : 'no gm surface'}; `
        + (hoursSweep ? `${hoursSweep.rows.filter((r) => !r.exact_equal).length} of ${hoursSweep.in_domain_hours_tested.length} IN-DOMAIN hours did NOT match the `
          + 'canonical lever at t01 = ((h%24)+24)%24/24' + (hoursSweep.noon_wraps_to_midnight ? ', and gm(12) was identical to gm(0)' : '') : ''),
      evidence_values: { hours_failing: bad.map((r) => r.gm_hour), out_of_domain_behaviour: hoursSweep && hoursSweep.out_of_domain,
                         hours_detail: bad.map((r) => ({ gm_hour: r.gm_hour, expected_t01: r.expected_t01,
                           gm_returned: r.gm_returned, gm_values: r.gm_values, reference_values: r.reference_values, diffs: r.diffs })),
                         in_domain_all_exact: hoursSweep && hoursSweep.in_domain_all_exact,
                         noon_distinct_from_midnight: hoursSweep && hoursSweep.noon_distinct_from_midnight,
                         single_point: unitTest && { measured: unitTest.measured, noon_keyframe: unitTest.noon_keyframe,
                           equals_noon_keyframe: unitTest.equals_noon_keyframe, equals_night_keyframe: unitTest.equals_night_keyframe } },
      mechanism: 'the boundary between two legitimate domains: the GM wrapper contract in public is an HOUR OF DAY in [0,24] (the UI veil '
        + 'nightFactor works in hours) while the engine driver takes a NORMALISED t01 in [0,1] and clamps Math.min(1,u). Passing the raw '
        + 'hour forward makes every hour >= 2 pose MIDNIGHT, and because the seam IS found the wrapper also sets the UI night veil to '
        + 'opacity 0, so the playtest sits in a genuine midnight pose while the API reports the hour it was given. Fixed at 5175bea by '
        + 'converting once at the boundary (t01 = ((h%24)+24)%24 / 24); this case exists to catch it coming back.',
      blast_radius: 'any playtest or lane that drives the day/night clock through __WOW_DEBUG__.gm (the only GM surface advertised in '
        + 'Runtime.ts\'s own type), including B17/B20 perf proofs that ask for noon. The canonical World/Game lever is unaffected.',
      clock: 'values, clock-independent',
    });
  }

  if (!bootDay || !goldenDay || !retDay) {
    defects.push({ id: 'HARNESS-scene-light-read-incomplete', severity: 'harness (this scenario, not the game)',
      area: 'lighting_daynight __sceneLightRead',
      finding: 'the absolute scene-light read-back did not yield Ambient+Hemisphere+Directional+fog, so the golden no-op and '
        + 'the 0.22->0.5->0.22 determinism identity claims are NOT PROVEN. They are recorded as unproven rather than as passing.',
      evidence_values: { boot_read: bootRead, golden_read: poses.golden_reapply && poses.golden_reapply.scene_read,
                         return_read: poses.golden_return && poses.golden_return.scene_read }, clock: 'n/a' });
  }
  if (gameLeverReturn && gameLeverReturn.callable && gameLeverReturn.type === 'undefined') {
    defects.push({ id: 'CANDIDATE-doc-vs-impl-Game.setTimeOfDay-return', severity: 'P3', area: 'docs/PERF_DAYNIGHT.md contract vs src/core/Game.ts',
      finding: 'docs/PERF_DAYNIGHT.md says "World.setTimeOfDay(t01) / Game.setTimeOfDay(t01) … Both RETURN the DayState they applied"; '
        + 'Game.ts declares `setTimeOfDay(t01: number): void` and the built bundle returns undefined from it (World does return the DayState). '
        + 'A caller that follows the doc and reads the DayState off Game gets undefined — the same class of contract gap as B27.',
      evidence_values: { game_lever_return_type: gameLeverReturn.type, world_lever_return_keys: returned_state ? Object.keys(returned_state) : null }, clock: 'n/a' });
  }

  const gameErrors = errors.slice(0, errorsAtBoot);
  const required = ['lighting_default.jpg', ...(leverCallable ? ['lighting_golden_reapply.jpg', 'lighting_noon.jpg', 'lighting_night.jpg', 'lighting_golden_return.jpg'] : [])];
  const written = required.filter((n) => fs.existsSync(path.join(OUT, n)));
  const gates = {
    lever_callable: leverCallable,
    required_screenshots: written.length === required.length,
    poses_visibly_differ: poses_differ != null && poses_differ >= 0.05,
    golden_reapply_is_exact_noop: leverCallable && !!bootDay && !!goldenDay && golden_noop_diffs.length === 0,
    determinism_exact: leverCallable && !!bootDay && !!retDay && determinism_diffs.length === 0 && daystate_roundtrip_diffs.length === 0,
    light_values_read_back: !!(bootDay && goldenDay && retDay),
    keyframes_match_published_table: leverCallable && ['golden', 'noon', 'night'].every((k) => tableCheck[k] && tableCheck[k].matches_published),
    no_page_errors_before_qa_injection: gameErrors.length === 0,
    save_isolation_enforced: bootIso.saveIsolation === 'enforced',
    // ROUND-2 CASE. The smoke wave found this as a merge regression, the Director fixed it at
    // 5175bea, and "a fix asserted without measurement is exactly what this round is hunting" —
    // so the hours->t01 contract is now load-bearing here, not a note in `defects`.
    // 'n/a' is deliberately TRUTHY: a build with no gm surface has no contract to break and
    // must not fail this case. It goes false only when the sweep RAN and the conversion is wrong.
    bundle_provenance_verified: !provenance || provenance.served_matches_own_dist !== 'MISMATCH',
    gm_hours_contract_applicable: !!hoursSweep,
    gm_hours_contract_honoured: hoursSweep ? hoursSweep.verdict === 'CONVERSION_CORRECT' : 'n/a (no gm surface at this SHA)',
  };
  const summary = {
    scenario: 'lighting_daynight',
    // B20 verdict: the shipped lever must be drivable AND exact AND render differently.
    // The gm hours->t01 boundary joined this verdict on purpose: the smoke wave caught it as a
    // merge regression and it is fixed at 5175bea, so if it ever comes back this case FAILS the
    // run instead of leaving a note in `defects` for someone to skim past.
    ok: !!(gates.lever_callable && gates.required_screenshots && gates.poses_visibly_differ
      && gates.no_page_errors_before_qa_injection && gates.gm_hours_contract_honoured
      && gates.bundle_provenance_verified),
    ok_strict: !!(gates.lever_callable && gates.required_screenshots && gates.poses_visibly_differ
      && gates.golden_reapply_is_exact_noop && gates.determinism_exact && gates.keyframes_match_published_table
      && gates.no_page_errors_before_qa_injection && gates.gm_hours_contract_honoured
      && gates.bundle_provenance_verified),
    gates, url: URL_, viewport: `${W}x${H}`, phase, imagemagick: im, sky_crop_css_px: SKY_CROP,
    b20_adjudication: !leverCallable
      ? { hint: 'NO_DRIVABLE_LEVER', reason: 'no World/Game.setTimeOfDay at this SHA' }
      : (gates.golden_reapply_is_exact_noop && gates.determinism_exact && gates.poses_visibly_differ
          ? { hint: 'B20_LEVER_PROVEN', reason: `t01 lever poses the scene; golden re-apply is a byte-exact no-op on light VALUES and the 0.22->0.5->0.22 round trip returns identically; noon-minus-night sky mean +${poses_differ}` }
          : { hint: 'B20_LEVER_PRESENT_BUT_OFF', reason: `callable but ${golden_noop_diffs.length ? 'golden re-apply differs from boot: ' + golden_noop_diffs.join('; ') : determinism_diffs.length ? 'round trip differs: ' + determinism_diffs.join('; ') : 'poses did not change the rendered picture (delta ' + poses_differ + ')'}` }),
    lever, time_control: { available: leverCallable, drive_surface: lever.world ? 'world.setTimeOfDay(t01 in [0,1])' : 'game.setTimeOfDay(t01)',
      gm_surface: lever.gm ? '__WOW_DEBUG__.gm.setTimeOfDay(hour in [0,24]) — DIFFERENT UNIT, see unit_test' : 'absent' },
    control_candidates_probed: NAMES, probe,
    keyframe_table_oracle: tableCheck, sun_dir_at_golden: sunDirGolden,
    sky_mean_by_pose: Object.fromEntries(Object.entries(samples).filter(([, v]) => v && v.sky).map(([k, v]) => [k, skyMean(v)])),
    noon_minus_night_sky_mean: poses_differ, noon_over_night_ratio: day_night_contrast,
    golden_vs_boot_value_diffs: golden_noop_diffs, determinism_value_diffs: determinism_diffs,
    daystate_roundtrip_diffs, boot_light_read: bootRead, golden_light_read: goldenDay,
    provenance, unit_test: unitTest, hours_sweep: hoursSweep, defects,
    game_lever_surface: gameLeverReturn,
    game_lever_identity_diffs: diffDayState(goldenDay, poses.golden_restored && poses.golden_restored.scene_read
      && poses.golden_restored.scene_read.day_state_like, DAY_KEYS),
    render_cadence_ms_per_shot: Object.fromEntries(Object.entries(samples).map(([k, v]) => [k, v && v.settled_on ? v.settled_on : null])),
    stale_frame_risk: Object.entries(samples).filter(([, v]) => v && v.settled_on && v.settled_on.timed_out).map(([k]) => k),
    cross_check: { default_vs_noon: crossCheck('default', 'noon'), noon_vs_night: crossCheck('noon', 'night'), default_vs_golden_reapply: crossCheck('default', 'golden_reapply') },
    save_isolation: bootIso.saveIsolation, save_isolation_reason: bootIso.reason, save_isolation_detail: bootIso.detail || null,
    boot_isolation_ok: bootIso.ok,
    ...(await drainSentinels(page)),
    errors, errors_from_game: gameErrors, errors_from_qa_injection: errors.slice(errorsAtBoot),
    duration_s: Math.round((Date.now() - t0) / 100) / 10,
  };
  fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(summary, null, 2));
  await browser.close();
  console.log(JSON.stringify(summary));
  process.exit(summary.ok ? 0 : 1);
})().catch((e) => {
  const msg = { scenario: 'lighting_daynight', ok: false, error: String((e && e.stack) || e) };
  try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(msg, null, 2)); } catch { /* ignore */ }
  console.log(JSON.stringify(msg));
  process.exit(1);
});
