// lighting_daynight.cjs — sky/lighting probe: is there a day-night cycle at all?
// ---------------------------------------------------------------------------
// Round-1 question: does the build ship a time-of-day control, and if it does,
// do night and day actually LOOK different (not just rename a variable)?
//
//   boot -> hud dismissed -> settle -> lighting_default.jpg
//       -> probe for a real control:  __WOW_DEBUG__.setTime / setDayNight /
//          setTimeOfDay / setSunAngle / setLighting, and the same names on
//          __game, __game.world, __game.world.sky and every registered system
//       -> if found:  set night -> lighting_night.jpg, set day -> lighting_day.jpg
//          then report the measured luminance delta (that is the proof)
//       -> if not found: record `time_control: "unavailable"` with the exact
//          key lists that were probed, so the finding is evidence, not a claim
//       -> optionally (LIGHT_SYNTHETIC=1, the default) force a synthetic night
//          by dimming the scene's own lights + sky dome and write
//          lighting_synthetic_night.jpg / lighting_synthetic_day.jpg.
//          THESE ARE NOT A GAME CYCLE — they measure how much luminance headroom
//          a real night preset would have to travel, and they are flagged
//          `synthetic` everywhere so nobody mistakes them for shipped art.
//
// Sky measurement (two independent methods, because SwiftShader lies sometimes):
//   * in-page: the #game framebuffer is read back (Game.ts boots with
//     preserveDrawingBuffer: true) and the top `SKY_CROP` CSS pixels are
//     averaged — pure render, no HUD in it.
//   * host-side: ImageMagick stats on the saved JPEG, whole frame and a
//     sky-only crop with the minimap column trimmed off.
//
// Contract: node lighting_daynight.cjs <URL> <OUT_DIR> -> ONE JSON line,
// nonzero exit on failure, artifacts under OUT_DIR.
//
// PASS: the required screenshots were captured with no page errors, and the
// luminance stats exist for at least the default frame. Whether day/night is
// CONTROLLABLE is reported as `time_control` — unavailable is a documented
// result, not a failure.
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
const SKY_CROP = parseInt(process.env.SKY_CROP || '140', 10) || 140;   // CSS px of sky band
const SYNTH = process.env.LIGHT_SYNTHETIC !== '0';
// frames (not milliseconds) a shot must be settled on: at these frame rates the
// compositor serves a stale frame for the first 2-3 rAF callbacks after a change
const SETTLE_FRAMES = parseInt(process.env.LIGHT_SETTLE_FRAMES || '5', 10) || 5;
const NIGHT_HOURS = parseFloat(process.env.LG_NIGHT_HOURS || '22');
const DAY_HOURS = parseFloat(process.env.LG_DAY_HOURS || '12');

// Detection RUNS the binary rather than asking the shell where it lives: ImageMagick 6
// (the sandbox's version) ships `convert` and no `magick`, so a naive probe for
// `magick` must not be treated as "no imagemagick", and a failed lookup must never be
// mistaken for "there to measure with". Whether the tool exists at all depends on the
// sandbox's provisioning path (see docs/QA_SCENARIO_AUTHOR_C.md finding 4), so its
// absence is reported in the telemetry instead of silently dropping the stats.
function pickIm() {
  for (const bin of ['magick', 'convert']) {
    try {
      execSync(`${bin} -version`, { stdio: ['ignore', 'ignore', 'ignore'] });
      return bin;
    } catch { /* next */ }
  }
  return null;
}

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
  return {
    full: run(null),
    sky_band: run(`${W}x${SKY_CROP}+0+0`),
    // pure sky: drop the right-hand minimap/zone-label column from the band
    sky_band_no_minimap: run(`${Math.max(64, W - 300)}x${SKY_CROP}+0+0`),
  };
}
const r3 = (v) => (v == null ? null : Math.round(v * 1000) / 1000);

// NOTE: addInitScript takes exactly ONE argument, so both tunables ride in one object.
const HELPERS = (opts) => {
  // Count the game's own frames. On a CPU-only sandbox the loop can be down to
  // one frame every couple of seconds, so "wait 1200 ms then screenshot" grabs
  // a frame rendered BEFORE the change you just made. Every shot here is taken
  // after N genuinely NEW frames.
  window.__lgFrames = 0;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf((t) => { window.__lgFrames++; cb(t); });
  const cropCss = (opts && opts.cropCss) || 140;
  const rightTrimCss = (opts && opts.rightTrimCss) || 0;
  window.__lightSky = () => {
    const cv = document.querySelector('#game');
    if (!cv) return { exists: false };
    const out = { exists: true, cw: cv.width, ch: cv.height, css_w: Math.round(cv.getBoundingClientRect().width), css_h: Math.round(cv.getBoundingClientRect().height) };
    try {
      // canvas rows are not CSS rows when the tier governor scales the buffer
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
      out.sky_max = Math.round(maxv * 1000) / 1000;
      out.sky_rgb_mean = [Math.round(sr / n), Math.round(sg / n), Math.round(sb / n)];
    } catch (e) { out.readback_error = String((e && e.message) || e); }
    return out;
  };
  // Which of these objects actually carries a time-of-day control?
  window.__lightProbe = (names) => {
    const hits = [];
    const seen = new Set();
    const walk = (obj, label, depth) => {
      if (!obj || depth > 2) return;
      let keys = [];
      try { keys = Object.keys(obj); } catch { return; }
      const funcs = keys.filter((k) => {
        try { return typeof obj[k] === 'function'; } catch { return false; }
      });
      for (const n of names) {
        if (funcs.includes(n)) hits.push({ where: label, key: n });
      }
      const near = funcs.filter((k) => /time|night|day|hour|sun|light|tod|sky/i.test(k));
      return { label, all_functions: funcs.slice(0, 60), time_like_functions: near.slice(0, 30) };
    };
    const surfaces = [];
    const d = window.__WOW_DEBUG__;
    const g = window.__game;
    for (const [label, obj] of [['__WOW_DEBUG__', d], ['__WOW_DEBUG__.gm', d && d.gm], ['__game', g], ['__game.world', g && g.world], ['__game.world.sky', g && g.world && g.world.sky]]) {
      if (!obj) { surfaces.push({ label, present: false }); continue; }
      walk(obj, label, 0);
      let info = null;
      try {
        info = { label, present: true, keys: Object.keys(obj).slice(0, 80), time_like_keys: Object.keys(obj).filter((k) => /time|night|day|hour|sun|light|tod|sky/i.test(k)).slice(0, 30) };
      } catch { info = { label, present: true, keys: [], error: 'un enumerable' }; }
      surfaces.push(info);
    }
    // every registered system too (Game.systems is TS-private but live at runtime)
    let systems = [];
    try {
      systems = ((g && g.systems) || []).map((s) => ({
        name: s && s.name,
        time_like_methods: Object.keys(s || {}).filter((k) => { try { return typeof s[k] === 'function' && /time|night|day|hour|sun|light|tod|sky/i.test(k); } catch { return false; } }).slice(0, 12),
      }));
    } catch { /* nothing */ }
    return { hits, surfaces, systems: systems.slice(0, 40) };
  };
  // Synthetic night/day: drive the scene's OWN lights and the sky dome colour.
  // Nothing in src/ is touched; this only calls THREE setters at runtime.
  window.__lightSynthetic = (mode) => {
    const g = window.__game;
    const log = [];
    if (!g || !g.scene) return { ok: false, error: 'no __game.scene', log };
    const night = mode === 'night';
    const scene = g.scene;
    const eachLight = (fn) => {
      try { scene.traverse((o) => { if (o && o.isLight) fn(o); }); } catch (e) { log.push('traverse: ' + String(e)); }
    };
    try {
      if (!window.__lightSaved) {
        window.__lightSaved = [];
        scene.traverse((o) => { if (o && o.isLight) window.__lightSaved.push({ obj: o, intensity: o.intensity, color: o.color ? o.color.getHex() : null }); });
      }
      eachLight((o) => {
        const base = (window.__lightSaved.find((l) => l.obj === o) || {}).intensity;
        if (base == null) return;
        o.intensity = night ? base * 0.12 : base;
        if (o.color && o.color.setHex && night) o.color.setHex(0x9fb6e8);      // cold moonlight tint
        else if (o.color && window.__lightSaved.find((l) => l.obj === o)) o.color.setHex(window.__lightSaved.find((l) => l.obj === o).color);
        log.push(`${o.type} intensity ${base} -> ${o.intensity}`);
      });
      // sky dome + sun sprites
      try {
        const sky = g.world && g.world.sky ? g.world.sky.group || g.world.sky : null;
        if (sky) sky.traverse((o) => {
          if (o.material && o.material.color) {
            if (!o.userData.__qaBase) o.userData.__qaBase = o.material.color.getHex();
            o.material.color.setHex(night ? 0x1b2340 : o.userData.__qaBase);
            if (o.material.color.setHex) o.material.needsUpdate = true;
            log.push(`sky ${o.name || o.type} colour -> ${n2(o.material.color.getHex())}`);
          }
        });
      } catch (e) { log.push('sky: ' + String(e)); }
      // fog + scene background
      try {
        if (!window.__lightSavedFog && scene.fog) { window.__lightSavedFog = { color: scene.fog.color.getHex(), density: scene.fog.density }; }
        if (scene.fog && window.__lightSavedFog) {
          scene.fog.color.setHex(night ? 0x0d1220 : window.__lightSavedFog.color);
          scene.fog.density = night ? window.__lightSavedFog.density * 1.6 : window.__lightSavedFog.density;
          log.push(`fog -> ${n2(scene.fog.color.getHex())} d=${Math.round(scene.fog.density * 1e4) / 1e4}`);
        }
      } catch (e) { log.push('fog: ' + String(e)); }
      // The game's own rAF loop repaints on the next frame; no manual render call needed.
      return { ok: true, mode, log: log.slice(0, 24) };
    } catch (e) { return { ok: false, error: String((e && e.message) || e), log: log.slice(0, 24) }; }
  };
  function n2(hex) { return '#' + ('000000' + hex.toString(16)).slice(-6); }
};

const boot = async (page, url) => {
  await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(WARMUP);
  await page.mouse.click(640, 360);
  const t0 = Date.now();
  let phase = null;
  while (Date.now() - t0 < READY_MS) {
    phase = await page.evaluate(() => {
      try { return window.__WOW_DEBUG__ && window.__WOW_DEBUG__.state ? window.__WOW_DEBUG__.state().phase : null; }
      catch { return null; }
    }).catch(() => null);
    if (phase === 'play') break;
    await page.waitForTimeout(300);
  }
  await page.waitForTimeout(SETTLE);
  return { phase, ready_ms: Math.round((Date.now() - t0) / 100) / 10 };
};

// Wait until the game has genuinely produced `n` NEW rendered frames. At
// SwiftShader frame rates a fixed sleep is not a settle window: it is a
// guaranteed stale screenshot.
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
  // settle on real frames first, unless the caller already did the waiting
  const settledOn = settled || (await waitFrames(page, SETTLE_FRAMES));
  const file = path.join(OUT, name);
  await page.screenshot({ path: file, type: 'jpeg', quality: 92 });
  const sky = await page.evaluate(() => window.__lightSky()).catch((e) => ({ error: String(e) }));
  return { file: name, exists: fs.existsSync(file), sky, settled_on: settledOn };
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

  const ready = await boot(page, URL_);

  // ── default lighting ───────────────────────────────────────────────────────
  const def = await frame(page, 'lighting_default.jpg');

  // ── is there a control? ────────────────────────────────────────────────────
  const NAMES = ['setTime', 'setDayNight', 'setTimeOfDay', 'setTimeOfDayHours', 'setHour', 'setHours',
    'setSunAngle', 'setSun', 'setLighting', 'setDay', 'setNight', 'timeOfDay', 'dayNight'];
  const probe = await page.evaluate((names) => window.__lightProbe(names), NAMES);
  const callable = (h) => {
    const [label, key] = [h.where, h.key];
    return label === '__WOW_DEBUG__' ? ['window.__WOW_DEBUG__', key]
      : label === '__WOW_DEBUG__.gm' ? ['window.__WOW_DEBUG__.gm', key]
      : label === '__game' ? ['window.__game', key]
      : label === '__game.world' ? ['window.__game.world', key]
      : ['window.__game.world.sky', key];
  };
  let control = null;      // what actually worked, with the argument that worked
  const tried = [];
  for (const h of probe.hits) {
    const [objExpr, key] = callable(h);
    for (const argset of [[NIGHT_HOURS], ['night'], [{ hours: NIGHT_HOURS }], [NIGHT_HOURS, 0]]) {
      try {
        const r = await page.evaluate(([expr, k, args]) => {
          const host = expr.split('.').reduce((o, p, i) => (i === 0 ? (p === 'window' ? window : (o || {})[p]) : (o || {})[p]), window);
          if (!host || typeof host[k] !== 'function') return { failed: 'not callable' };
          host[k].apply(host, args);
          return { ok: true };
        }, [objExpr, key, argset]);
        tried.push({ where: h.where, key, argset: argset.map(String), result: r.ok ? 'called' : (r.failed || 'threw') });
        if (r.ok) { control = { where: h.where, key, first_arg: String(argset[0]) }; break; }
      } catch (e) { tried.push({ where: h.where, key, argset: argset.map(String), result: 'threw: ' + String((e && e.message) || e) }); }
    }
    if (control) break;
  }

  const samples = { default: def };
  const errorsBeforeFx = errors.length;    // gate only on the game's own errors

  if (control) {
    const setAndShoot = async (shot, argsets) => {
      const ok = await page.evaluate(([expr, k, list]) => {
        const host = expr.split('.').reduce((o, p, i) => (i === 0 ? (p === 'window' ? window : (o || {})[p]) : (o || {})[p]), window);
        for (const a of list) { try { host[k].apply(host, a); } catch { /* try next shape */ } }
        return true;
      }, [callable(control)[0], control.key, argsets]).catch(() => false);
      const settled = await waitFrames(page, SETTLE_FRAMES);
      const f = await frame(page, shot, settled);
      return { ...f, applied: ok };
    };
    samples.night = await setAndShoot('lighting_night.jpg', [[NIGHT_HOURS], ['night'], [{ hours: NIGHT_HOURS }], [NIGHT_HOURS, 0]]);
    samples.day = await setAndShoot('lighting_day.jpg', [[DAY_HOURS], ['day'], [{ hours: DAY_HOURS }], [DAY_HOURS, 0]]);
  }

  // ── synthetic fallback (opt-out with LIGHT_SYNTHETIC=0) ────────────────────
  let synthetic = null;
  if (SYNTH) {
    const nightRes = await page.evaluate((m) => window.__lightSynthetic(m), 'night').catch((e) => ({ ok: false, error: String(e) }));
    const snSettled = await waitFrames(page, SETTLE_FRAMES);
    const sn = await frame(page, 'lighting_synthetic_night.jpg', snSettled);
    const dayRes = await page.evaluate((m) => window.__lightSynthetic(m), 'day').catch((e) => ({ ok: false, error: String(e) }));
    const sdSettled = await waitFrames(page, SETTLE_FRAMES);
    const sd = await frame(page, 'lighting_synthetic_day.jpg', sdSettled);
    synthetic = {
      note: 'NOT a shipped day/night cycle — QA forced the scene lights/sky colour at runtime to measure the renderer\'s response and the luminance headroom a real night preset would need.',
      night: { ...nightRes, ...sn }, day: { ...dayRes, ...sd },
      sky_mean_drop: (sn.sky && sn.sky.sky_mean != null && def.sky && def.sky.sky_mean != null)
        ? r3(def.sky.sky_mean - sn.sky.sky_mean) : null,
    };
    samples.synthetic_night = sn;
    samples.synthetic_day = sd;
  }

  // host-side stats for every frame we captured
  for (const k of Object.keys(samples)) samples[k].im_stats = imStats(path.join(OUT, samples[k].file), im);

  const skyMean = (s) => (s && s.sky ? s.sky.sky_mean : null);
  const imMean = (s) => (s && s.im_stats && s.im_stats.full ? s.im_stats.full.mean : null);
  // Cross-check the two measurement methods. If the canvas read-back moved but
  // the JPEG did not, the compositor served a stale frame and the screenshot is
  // NOT evidence — say so instead of quietly reporting "no visible change".
  const crossCheck = (a, b) => {
    const dc = (skyMean(samples[a]) != null && skyMean(samples[b]) != null) ? r3(skyMean(samples[b]) - skyMean(samples[a])) : null;
    const di = (imMean(samples[a]) != null && imMean(samples[b]) != null) ? r3(imMean(samples[b]) - imMean(samples[a])) : null;
    return {
      canvas_mean_delta: dc, jpeg_full_mean_delta: di,
      stale_screenshot_suspected: dc != null && di != null && Math.abs(dc) > 0.05 && Math.abs(di) < 0.01,
    };
  };
  const dropReal = (control && samples.night) ? r3((skyMean(def) ?? 0) - (skyMean(samples.night) ?? 0)) : null;
  const gameErrors = errors.slice(0, errorsBeforeFx);
  const requiredShots = ['lighting_default.jpg', ...(control ? ['lighting_night.jpg', 'lighting_day.jpg'] : [])];
  const allPresent = requiredShots.every((n) => samples[Object.keys(samples).find((k) => samples[k].file === n)]);
  const measured = !!(def.sky && def.sky.sky_mean != null);

  const summary = {
    scenario: 'lighting_daynight',
    // PASS as scoped by the task: screenshots captured + no game errors.
    ok: allPresent && measured && gameErrors.length === 0,
    gates: { required_screenshots: allPresent, sky_luminance_measured: measured, no_page_errors_before_qa_injection: gameErrors.length === 0 },
    url: URL_, viewport: `${W}x${H}`, ready, imagemagick: im,
    sky_crop_css_px: SKY_CROP,
    // how long it took the loop to produce 2 genuinely new frames per shot —
    // the honest statement of how slowly this build renders on this CPU
    render_cadence_ms_per_shot: Object.fromEntries(Object.entries(samples).map(([k, v]) => [k, v.settled_on || null])),
    stale_frame_risk: Object.entries(samples).filter(([, v]) => v.settled_on && v.settled_on.timed_out).map(([k]) => k),
    time_control: control ? { available: true, ...control } : { available: false, note: 'no setTime/setDayNight/setTimeOfDay/setSunAngle/setLighting on __WOW_DEBUG__, __game, __game.world, __game.world.sky or any registered system' },
    control_candidates_probed: NAMES,
    control_calls_tried: tried,
    probe,
    samples,
    cross_check: {
      default_vs_night: crossCheck('default', 'night'),
      default_vs_synthetic_night: crossCheck('default', 'synthetic_night'),
      synthetic_night_vs_synthetic_day: crossCheck('synthetic_night', 'synthetic_day'),
    },
    stale_screenshot_shots: ['default', 'night', 'synthetic_night', 'synthetic_day']
      .filter((k) => samples[k] && crossCheck(k === 'night' ? 'default' : (k === 'synthetic_night' ? 'default' : 'synthetic_night'), k).stale_screenshot_suspected),
    night_minus_default_sky_mean: dropReal,
    day_minus_night_sky_mean: (samples.night && samples.day) ? r3((skyMean(samples.day) ?? 0) - (skyMean(samples.night) ?? 0)) : null,
    synthetic,
    errors, errors_from_game: gameErrors,
    errors_from_qa_injection: errors.slice(errorsBeforeFx),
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
