// video_spawn_vista.cjs — HERO VIDEO SHOT 1: the recruit's first look at the Abbey.
// ---------------------------------------------------------------------------
// What it does, in order, with real inputs only:
//   1. boot → dismiss the parchment card → wait for state().phase === 'play'
//   2. golden hour: PROBE for a shipped time-of-day control (__WOW_DEBUG__/.gm/
//      __game/world `setTime|setHour|setDayNight|setSun…`). If one exists it is
//      called and recorded as `golden_hour.mode = "shipped_control"`. v0.1 ships
//      none, so the fallback grades the SAME scene lights the game built (low
//      amber sun, warm hemi/ambient, amber fog + sky) at RUNTIME through THREE
//      setters and records `golden_hour.mode = "qa_runtime_grade"` — never sold
//      as a shipped feature, exactly like lighting_daynight.cjs does for night.
//   3. camera: the debug surface has aimAt(x,z) (it sets the follow-camera yaw),
//      so no walking is needed. A real mouse wheel pulls the follow-camera out
//      to its 12 m maximum for a wide vista; aimAt turns the hero to face the
//      Abbey tower. → spawn_vista_01.jpg
//   4. CDP screencast (jpeg q70, everyNthFrame 2) for ~26 s while the view
//      SLOWS-PANS across the Abbey (aimAt swept ±32° in 4° steps), then a real
//      held-W dolly toward the gate, then a hold on the tower. Frames are saved
//      as OUT_DIR/frames/frame_0001.jpg …, each with its CDP + wall timestamp.
//   5. stops, teleports to the plaza (0,20), faces the tower → spawn_vista_02.jpg
//   6. encodes INSIDE the sandbox:
//        ffmpeg -y -framerate <real captured fps> -i frames/frame_%04d.jpg \
//               -c:v libx264 -crf 28 -pix_fmt yuv420p -movflags +faststart -t 35 playtest.mp4
//      (crf is raised to 31/34/37 only if the result would bust 15 MB), and
//      builds contact_sheet.jpg from 12 evenly spaced frames with ImageMagick.
//      If ffmpeg/magick are missing the frames + telemetry are still written,
//      so the host can encode with tools/qa/encode_frames.sh.
//
// Contract: node video_spawn_vista.cjs <URL> <OUT_DIR>
//   → stdout is ONE JSON line: {ok, video_path, video_bytes, contact_sheet_path,
//     frames_count, duration_s, fps_capture, …}; exit 0/1. Full detail in
//     OUT_DIR/telemetry.json.
//
// Tunables: VID_REC_S 26 · VID_EVERY_NTH 2 · VID_JPEG_Q 70 · VID_MAX_FRAMES 420
//           VID_CRF 28 · VID_MAX_MB 14 · VID_GOLDEN 1 · VID_PLAZA 1 · VID_NAME
// ---------------------------------------------------------------------------
'use strict';
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

function loadPlaywright() {
  for (const m of ['playwright-core', '/app/node_modules/playwright-core', '/usr/local/lib/node_modules/playwright-core']) {
    try { return require(m); } catch (e) { /* next candidate */ }
  }
  throw new Error('playwright-core not resolvable (tried bare, /app/node_modules, global)');
}
const { chromium } = loadPlaywright();

const URL_ = process.argv[2] || 'http://127.0.0.1:4173/';
const OUT = process.argv[3] || '/app/artifacts';
const SCENARIO = 'video_spawn_vista';
fs.mkdirSync(OUT, { recursive: true });

const W = 1280, H = 720;
const WARMUP = parseInt(process.env.VID_WARMUP || '2500', 10) || 2500;
const READY_MS = parseInt(process.env.VID_READY_MS || '60000', 10) || 60000;
const REC_S = parseFloat(process.env.VID_REC_S || '26') || 26;      // capture budget (wall)
const EVERY = parseInt(process.env.VID_EVERY_NTH || '2', 10) || 2;  // CDP everyNthFrame
const JPEG_Q = parseInt(process.env.VID_JPEG_Q || '70', 10) || 70;
const MAX_FRAMES = parseInt(process.env.VID_MAX_FRAMES || '420', 10) || 420;
const CRF = parseInt(process.env.VID_CRF || '28', 10) || 28;
const MAX_MB = parseFloat(process.env.VID_MAX_MB || '14') || 14;    // GitHub wants < 15 MB
const VID_CAP_S = parseFloat(process.env.VID_CAP_S || '35') || 35;  // ffmpeg -t
const GOLDEN = process.env.VID_GOLDEN !== '0';
const USE_PLAZA = process.env.VID_PLAZA !== '0';
const VIDEO = process.env.VID_NAME || 'playtest.mp4';
const SHEET = process.env.VID_SHEET || 'contact_sheet.jpg';
const FRAMES = path.join(OUT, 'frames');
const ABBEY_TOWER = [0, -2];            // src/data/layout.ts ABBEY.tower
const PLAZA = [0, 20];                  // src/data/layout.ts ABBEY.plaza

/* ══════════════ VIDEO HELPERS (canonical copy — keep the 3 video_*.cjs in sync) ══════════════
   Inlined on purpose: run_playtest.py / fleet.py upload exactly ONE file as
   /app/scenario.cjs, so a scenario can never require() the repo's scenario_lib. */
const hasBin = (b) => { try { execSync(`command -v ${b} >/dev/null 2>&1`, { stdio: 'ignore' }); return true; } catch (e) { return false; } };
function pickMontageBin() { for (const b of ['montage', 'magick', 'convert']) if (hasBin(b)) return b; return null; }
function pickImBin() { for (const b of ['magick', 'convert']) if (hasBin(b)) return b; return null; }
function pixelStats(im, file) {
  if (!im) return null;
  try {
    const r = execSync(`${im} ${JSON.stringify(file)} -colorspace Gray -format "%[fx:standard_deviation] %[fx:minima] %[fx:maxima] %[fx:mean]" info:`)
      .toString().trim().split(/\s+/).map((x) => parseFloat(x) || 0);
    return { std: r[0], min: r[1], max: r[2], mean: r[3], spread: Math.round((r[2] - r[1]) * 1000) / 1000 };
  } catch (e) { return { stats_error: String(e).slice(0, 120) }; }
}

/** rAF counter installed BEFORE any game script runs — honest render fps. */
const INIT_COUNTERS = () => {
  window.__qaFrames = 0;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf((t) => { window.__qaFrames++; cb(t); });
};

/** Page.startScreencast → OUT_DIR/frames/frame_NNNN.jpg, one file per real frame. */
async function startRec(page, context) {
  fs.rmSync(FRAMES, { recursive: true, force: true });
  fs.mkdirSync(FRAMES, { recursive: true });
  const session = await context.newCDPSession(page);
  const rec = { session, n: 0, files: [], pts: [], walls: [], write_errors: [], t0_wall: Date.now(), stopped: 0, dropped: 0 };
  session.on('Page.screencastFrame', (ev) => {
    try { session.send('Page.screencastFrameAck', { sessionId: ev.sessionId }).catch(() => {}); } catch (e) { /* dead session */ }
    if (rec.stopped || rec.n >= MAX_FRAMES) { rec.dropped++; return; }
    const n = ++rec.n;
    const file = path.join(FRAMES, `frame_${String(n).padStart(4, '0')}.jpg`);
    try {
      fs.writeFileSync(file, Buffer.from(ev.data, 'base64'));
      rec.files.push(file);
      rec.pts.push(ev.metadata && typeof ev.metadata.timestamp === 'number' ? ev.metadata.timestamp : null);
      rec.walls.push(Date.now() / 1000);
    } catch (e) { rec.write_errors.push(String(e).slice(0, 120)); }
  });
  await session.send('Page.startScreencast', { format: 'jpeg', quality: JPEG_Q, maxWidth: W, maxHeight: H, everyNthFrame: EVERY });
  return rec;
}
async function stopRec(rec) {
  rec.stopped = 1;
  try { await rec.session.send('Page.stopScreencast'); } catch (e) { /* already gone */ }
  rec.wall_s = (Date.now() - rec.t0_wall) / 1000;
  return rec;
}
/** REAL capture rate, measured from the frames themselves (not from the request). */
function captureFps(rec) {
  const n = rec.files.length;
  const pts = rec.pts.filter((p) => typeof p === 'number');
  const wl = rec.walls;
  let raw = null, basis = null;
  if (pts.length > 1 && pts[pts.length - 1] - pts[0] > 0.5) { raw = (pts.length - 1) / (pts[pts.length - 1] - pts[0]); basis = 'cdp_frame_timestamps'; }
  else if (wl.length > 1 && wl[wl.length - 1] - wl[0] > 0.5) { raw = (wl.length - 1) / (wl[wl.length - 1] - wl[0]); basis = 'host_arrival_clock'; }
  else if (rec.wall_s) { raw = n / rec.wall_s; basis = 'wall_budget'; }
  const fps = raw == null ? null : Math.round(Math.max(2, Math.min(30, raw)) * 10) / 10;
  const capture_s = pts.length > 1 ? pts[pts.length - 1] - pts[0] : (wl.length > 1 ? wl[wl.length - 1] - wl[0] : rec.wall_s || 0);
  return { frames: n, fps_capture: fps, fps_capture_raw: raw === null ? null : Math.round(raw * 100) / 100, fps_basis: basis, capture_s: Math.round(capture_s * 10) / 10 };
}
/** wall time → the frame index closest to it (so a hero shot can be a real frame). */
function frameAtWall(rec, wallSeconds) {
  if (!rec.walls.length) return null;
  let best = 0, bd = Infinity;
  for (let i = 0; i < rec.walls.length; i++) { const d = Math.abs(rec.walls[i] - wallSeconds); if (d < bd) { bd = d; best = i; } }
  return { index: best + 1, file: rec.files[best], dt_ms: Math.round(bd * 1000) };
}
/** ffmpeg encode, crf bumped until the mp4 fits under MAX_MB. */
function encodeVideo(fps) {
  if (!hasBin('ffmpeg')) return { ok: false, skipped: 'ffmpeg not installed in sandbox (host can run tools/qa/encode_frames.sh)', video_path: null, video_bytes: null };
  const out = path.join(OUT, VIDEO);
  const tried = [];
  for (const crf of [CRF, CRF + 3, CRF + 6, CRF + 9]) {
    const cmd = `ffmpeg -hide_banner -loglevel error -y -framerate ${fps} -i ${JSON.stringify(path.join(FRAMES, 'frame_%04d.jpg'))} `
      + `-c:v libx264 -preset veryfast -crf ${crf} -pix_fmt yuv420p -movflags +faststart -t ${VID_CAP_S} ${JSON.stringify(out)}`;
    try {
      execSync(cmd, { stdio: 'ignore' });
      const bytes = fs.existsSync(out) ? fs.statSync(out).size : 0;
      tried.push({ crf, bytes });
      if (bytes > 0 && bytes < MAX_MB * 1024 * 1024) {
        let dur = null;
        try { dur = parseFloat(execSync(`ffprobe -v error -show_entries format=duration -of default=nk=1:nw=1 ${JSON.stringify(out)}`).toString().trim()); } catch (e) { /* no ffprobe */ }
        return { ok: true, video_path: out, video_bytes: bytes, crf, fps, duration_probe_s: dur, attempts: tried, cmd: cmd.replace(/-i [^ ]+/, '-i frames/frame_%04d.jpg') };
      }
      try { fs.rmSync(out); } catch (e) { /* nothing to remove */ }
    } catch (e) { tried.push({ crf, error: String(e).slice(0, 160) }); }
  }
  return { ok: false, error: 'ffmpeg produced no video under the size cap', attempts: tried, video_path: null, video_bytes: null };
}
/** ImageMagick contact sheet from 12 evenly spaced captured frames. */
function contactSheet(title) {
  const bin = pickMontageBin();
  const all = fs.existsSync(FRAMES) ? fs.readdirSync(FRAMES).filter((f) => /^frame_\d{4}\.jpg$/.test(f)).sort() : [];
  if (!all.length) return { ok: false, skipped: 'no frames captured', contact_sheet_path: null };
  if (!bin) return { ok: false, skipped: 'ImageMagick not installed in sandbox (host can run tools/qa/encode_frames.sh)', contact_sheet_path: null, source_frames: all.length };
  const picks = [];
  const N = Math.min(12, all.length);
  for (let i = 0; i < N; i++) picks.push(path.join(FRAMES, all[Math.round(i * (all.length - 1) / Math.max(1, N - 1))]));
  const out = path.join(OUT, SHEET);
  const tile = process.env.VID_SHEET_TILE || '4x3';
  const list = picks.map((p) => JSON.stringify(p)).join(' ');
  // A slim image (node:22-bookworm, like this host) ships ImageMagick with no
  // 'helvetica' alias — and then `-title` aborts the WHOLE montage, silently
  // costing the hero sheet. Resolve a real font first, and always keep a
  // title-less variant as the last out.
  let font = '';
  for (const fb of [bin, 'convert', 'magick']) {
    if (!hasBin(fb)) continue;
    try {
      const listing = execSync(`${fb} -list font 2>/dev/null`, { encoding: 'utf8' });
      const m = /\n\s*Font:\s*(\S+)/.exec(listing);
      if (m) { font = m[1]; break; }
    } catch (e) { /* this binary gives no font listing */ }
  }
  const tail = `-tile ${tile} -geometry 320x180+3+3 -background '#111418' -bordercolor '#2b2b2b' -border 1 -fill '#f4ead6'`;
  const heads = bin === 'convert' ? ['convert', 'montage'] : ['montage', 'magick montage', 'convert'];
  const cands = [];
  for (const h of heads) {
    if (font) cands.push(`${h} ${list} -font ${font} ${tail} -title ${JSON.stringify(title)} ${JSON.stringify(out)}`);
    cands.push(`${h} ${list} ${tail} -title ${JSON.stringify(title)} ${JSON.stringify(out)}`);
    cands.push(`${h} ${list} ${tail} ${JSON.stringify(out)}`);
  }
  for (const cmd of cands) {
    try { fs.rmSync(out); } catch (e) { /* nothing to clear */ }
    try {
      execSync(cmd, { stdio: 'ignore' });
      if (fs.existsSync(out) && fs.statSync(out).size > 0) {
        const im = pickImBin();
        if (im && fs.statSync(out).size > 8 * 1024 * 1024) {
          try { execSync(`${im} ${JSON.stringify(out)} -quality 75 ${JSON.stringify(out)}`, { stdio: 'ignore' }); } catch (e) { /* keep as-is */ }
        }
        return { ok: true, contact_sheet_path: out, bytes: fs.statSync(out).size, tiles: N, source_frames: all.length, titled: cmd.includes('-title '), font: font || null, tile };
      }
    } catch (e) { /* next font / binary / title variant */ }
  }
  return { ok: false, skipped: 'ImageMagick montage failed / not installed', contact_sheet_path: null, picks: picks.length };
}
/** copy a captured frame out as a named hero screenshot (zero extra render stalls). */
function nameFrame(file, name) {
  const out = path.join(OUT, `${name}.jpg`);
  try { fs.copyFileSync(file, out); return { file: `${name}.jpg`, bytes: fs.statSync(out).size, source_frame: path.basename(file), evidence: 'captured_screencast_frame' }; }
  catch (e) { return { file: `${name}.jpg`, error: String(e).slice(0, 120) }; }
}
function finishVideo(s) {
  try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(s, null, 2)); } catch (e) { /* telemetry is best-effort */ }
  console.log(JSON.stringify(s));
  process.exit(s.ok ? 0 : 1);
}
/* ════════════════ END VIDEO HELPERS ════════════════ */

/** Golden hour WITHOUT touching src/: either the shipped control, or a runtime
 *  grade of the game's own lights/fog/sky (saved so it is reversible in-page). */
const INIT_GOLDEN = () => {
  window.__qaTimeProbe = (names) => {
    const hits = [];
    const hosts = { '__WOW_DEBUG__': window.__WOW_DEBUG__, '__WOW_DEBUG__.gm': window.__WOW_DEBUG__ && window.__WOW_DEBUG__.gm, '__game': window.__game, '__game.world': window.__game && window.__game.world, '__game.sky': window.__game && window.__game.sky };
    for (const [label, obj] of Object.entries(hosts)) {
      if (!obj) continue;
      for (const k of names) if (typeof obj[k] === 'function') hits.push({ where: label, key: k });
    }
    return hits;
  };
  window.__qaGolden = () => {
    const g = window.__game, log = [];
    if (!g || !g.scene) return { ok: false, error: 'no __game.scene', log };
    const scene = g.scene;
    if (!window.__qaLight0) {                       // remember the shipped look
      const saved = [];
      try { scene.traverse((o) => { if (o && o.isLight) saved.push({ o, i: o.intensity, c: o.color ? o.color.getHex() : null }); }); } catch (e) { log.push('traverse: ' + e); }
      window.__qaLight0 = saved;
    }
    const base = (o) => (window.__qaLight0 || []).find((l) => l.o === o);
    try {
      scene.traverse((o) => {
        if (!o || !o.isLight) return;
        const b = base(o); if (!b) return;
        if (o.type === 'DirectionalLight') {        // the sun: low + amber
          try { o.color.setHex(0xffa552); o.intensity = b.i * 1.16; if (o.position && o.position.set) o.position.set(-128, 24, -74); log.push('sun -> low amber'); } catch (e) { log.push('sun: ' + e); }
        } else if (o.type === 'HemisphereLight') {
          try { o.color.setHex(0xffd6a6); log.push('hemi sky -> warm'); } catch (e) { log.push('hemi: ' + e); }
        } else if (o.type === 'AmbientLight') {
          try { o.color.setHex(0xffdcb8); log.push('ambient -> warm'); } catch (e) { log.push('ambient: ' + e); }
        }
      });
    } catch (e) { log.push('lights: ' + e); }
    try {
      if (scene.fog) {
        if (!window.__qaFog0) window.__qaFog0 = { c: scene.fog.color.getHex(), d: scene.fog.density };
        scene.fog.color.setHex(0xffcb92); scene.fog.density = window.__qaFog0.d * 1.12; log.push('fog -> amber haze');
      }
    } catch (e) { log.push('fog: ' + e); }
    try {
      const sky = g.world && g.world.sky ? (g.world.sky.group || g.world.sky) : null;
      if (sky && sky.traverse) {
        sky.traverse((o) => {
          if (!o.material || !o.material.color || !o.material.color.setHex) return;
          if (o.userData.__qaG0 === undefined) o.userData.__qaG0 = o.material.color.getHex();
          o.material.color.setHex(0xffc189); o.material.needsUpdate = true; log.push('sky dome -> amber');
        });
      }
    } catch (e) { log.push('sky: ' + e); }
    return { ok: true, log: log.slice(0, 14) };
  };
};

const boot = async (page, url) => {
  await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(WARMUP);
  const phaseOf = () => page.evaluate(() => { try { return window.__WOW_DEBUG__ && window.__WOW_DEBUG__.state ? window.__WOW_DEBUG__.state().phase : null; } catch (e) { return null; } }).catch(() => null);
  let phase = await phaseOf(), gate = null;
  for (let i = 0; i < 4 && phase !== 'play'; i++) {
    try { await page.locator('.boot-go').first().click({ timeout: 5000 }); gate = `click .boot-go #${i + 1}`; }
    catch (e) { await page.mouse.click(640, 360); gate = `click centre #${i + 1}`; }
    await page.waitForTimeout(700);
    phase = await phaseOf();
  }
  try {
    await page.waitForFunction(() => { const d = window.__WOW_DEBUG__; return !!(d && d.state && d.state().phase === 'play'); }, null, { timeout: READY_MS, polling: 400 });
  } catch (e) { /* recorded in the summary, the run still tries to film */ }
  await page.waitForTimeout(1200);
  return { phase, gate };
};

(async () => {
  const t0 = Date.now();
  if (!hasBin('ffmpeg')) console.error('[video] WARN no ffmpeg in this sandbox — frames + telemetry only');
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_BIN || '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--mute-audio'],
  });
  const context = await browser.newContext({ viewport: { width: W, height: H } });
  await context.addInitScript(INIT_COUNTERS);
  await context.addInitScript(INIT_GOLDEN);
  const page = await context.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(String(m.text()).slice(0, 200)); });
  page.on('pageerror', (e) => errors.push(String((e && e.stack) || e).split('\n').slice(0, 2).join(' | ')));

  const drive = [];
  const step = (what, ok, info) => drive.push(Object.assign({ what, ok: !!ok }, info === undefined ? {} : { info }));
  const stateOf = () => page.evaluate(() => { try { return window.__WOW_DEBUG__.state(); } catch (e) { return null; } }).catch(() => null);
  const aim = async (x, z) => { await page.evaluate((a) => { try { window.__WOW_DEBUG__.aimAt(a[0], a[1]); } catch (e) { /* no surface */ } }, [x, z]).catch(() => {}); };
  const viewYaw = async (deg, r) => {
    const p = await page.evaluate(() => { try { const q = window.__WOW_DEBUG__.player(); return { x: q.x, z: q.z }; } catch (e) { return null; } }).catch(() => null);
    if (!p) return;
    const y = deg * Math.PI / 180;
    await aim(p.x + Math.sin(y) * r, p.z + Math.cos(y) * r);
  };
  const yawTo = async (x, z) => page.evaluate((a) => { try { const p = window.__WOW_DEBUG__.player(); return Math.atan2(a[0] - p.x, a[1] - p.z) * 180 / Math.PI; } catch (e) { return null; } }, [x, z]).catch(() => null);
  const tele = async (x, z) => { await page.evaluate((a) => { try { window.__WOW_DEBUG__.teleport(a[0], a[1]); } catch (e) { /* no surface */ } }, [x, z]).catch(() => {}); };
  const shot = async (name, q) => {
    const file = path.join(OUT, `${name}.jpg`);
    const r = { file: `${name}.jpg` };
    try { await page.screenshot({ path: file, type: 'jpeg', quality: q || 90 }); r.bytes = fs.statSync(file).size; r.pixels = pixelStats(pickImBin(), file); }
    catch (e) { r.error = String(e).slice(0, 160); }
    return r;
  };

  let fatal = null, rec = null, cap = null;
  const shots = [];
  try {
    const ready = await boot(page, URL_);
    step('boot_to_play', ready.phase === 'play', ready);

    const gl = await page.evaluate(() => {
      const c = document.createElement('canvas'); const g2 = c.getContext('webgl2'); if (!g2) return null;
      const d = g2.getExtension('WEBGL_debug_renderer_info');
      return d ? String(g2.getParameter(d.UNMASKED_RENDERER_WEBGL)) : String(g2.getParameter(g2.RENDERER));
    }).catch(() => null);
    step('webgl2', !!gl, gl);

    const s0 = await stateOf();
    // ---- golden hour: shipped control first, runtime grade as the honest fallback
    let golden = { wanted: GOLDEN, mode: 'none', applied: false };
    if (GOLDEN) {
      const NAMES = ['setTime', 'setTimeOfDay', 'setDayNight', 'setHour', 'setHours', 'setSunAngle', 'setSun', 'setLighting'];
      const hits = await page.evaluate((n) => (window.__qaTimeProbe ? window.__qaTimeProbe(n) : []), NAMES).catch(() => []);
      let used = null;
      for (const h of hits || []) {
        for (const arg of [17.5, 'evening', 'golden', { hours: 17.5 }]) {
          try {
            // page.evaluate takes ONE argument, so the host+arg pair travels as a tuple
            await page.evaluate(([hh, aa]) => {
              const host = hh.where === '__WOW_DEBUG__.gm' ? window.__WOW_DEBUG__.gm : hh.where === '__game.world' ? window.__game.world : hh.where === '__game.sky' ? (window.__game && window.__game.sky) : hh.where === '__game' ? window.__game : window.__WOW_DEBUG__;
              if (host && typeof host[hh.key] === 'function') host[hh.key](aa);
            }, [h, arg]);
            used = { where: h.where, key: h.key, arg: String(arg) }; break;
          } catch (e) { /* next arg */ }
        }
        if (used) break;
      }
      if (used) golden = Object.assign({ wanted: true, mode: 'shipped_control', applied: true }, used);
      else {
        const g = await page.evaluate(() => (window.__qaGolden ? window.__qaGolden() : { ok: false, error: 'no helper' })).catch((e) => ({ ok: false, error: String(e).slice(0, 120) }));
        golden = { wanted: true, mode: 'qa_runtime_grade', applied: !!(g && g.ok), detail: g, note: 'v0.1 ships no time-of-day control; these are the game\'s own lights/fog/sky recoloured at runtime for a golden-hour look' };
      }
      await page.waitForTimeout(1400);
    }
    step('golden_hour', golden.applied, golden.mode);

    // ---- camera set-up: real wheel out to the widest follow-cam, face the Abbey
    await page.mouse.move(640, 400);
    for (let i = 0; i < 2; i++) { await page.mouse.wheel(0, 600); await page.waitForTimeout(420); }
    await aim(ABBEY_TOWER[0], ABBEY_TOWER[1]);
    await page.waitForTimeout(1600);
    const spawnYaw = await yawTo(ABBEY_TOWER[0], ABBEY_TOWER[1]);
    shots.push(Object.assign({ at: 'spawn' }, await shot('spawn_vista_01')));
    const camBefore = s0 && s0.camera ? s0.camera : null;
    step('vista_framing', true, { spawn_yaw_deg: spawnYaw, camera: camBefore });

    // ---- the shot itself: pan across the Abbey, then walk in while facing it
    rec = await startRec(page, context);
    const fMark0 = await page.evaluate(() => ({ f: window.__qaFrames || 0, t: performance.now() })).catch(() => null);
    const tRec0 = Date.now();
    const centre = spawnYaw == null ? 180 : spawnYaw;
    const SWEEP_DEG = parseFloat(process.env.VID_SWEEP_DEG || '32') || 32;
    const STEPS = parseInt(process.env.VID_PAN_STEPS || '14', 10) || 14;
    const DWELL = parseInt(process.env.VID_PAN_DWELL_MS || '820', 10) || 820;
    let peakFrameWall = Date.now() / 1000 + 1.2;    // the wide pan is the other hero beat
    for (let i = 0; i < STEPS && (Date.now() - tRec0) / 1000 < REC_S * 0.55; i++) {
      const frac = i / (STEPS - 1 || 1);
      await viewYaw(centre - SWEEP_DEG + frac * SWEEP_DEG * 2, 40);
      await page.waitForTimeout(DWELL);
    }
    await aim(ABBEY_TOWER[0], ABBEY_TOWER[1]);
    await page.waitForTimeout(700);
    // dolly: a REAL held W toward the gate, re-aimed so the Abbey stays on screen
    const tWalk = Date.now();
    await page.keyboard.down('KeyW');          // Input.ts keys off e.code, and 'w' maps to KeyW
    while ((Date.now() - tWalk) / 1000 < Math.min(8, REC_S * 0.3)) {
      await page.waitForTimeout(1100);
      await aim(ABBEY_TOWER[0], ABBEY_TOWER[1]);
    }
    await page.keyboard.up('KeyW');
    await page.waitForTimeout(1200);
    const sWalk = await stateOf();
    peakFrameWall = Date.now() / 1000 - 0.6;
    const remain = Math.max(1.5, REC_S - (Date.now() - tRec0) / 1000);
    await page.waitForTimeout(remain * 1000);
    const fMark1 = await page.evaluate(() => ({ f: window.__qaFrames || 0, t: performance.now() })).catch(() => null);
    rec = await stopRec(rec);
    cap = captureFps(rec);
    const renderFps = (fMark0 && fMark1 && fMark1.t > fMark0.t) ? Math.round(((fMark1.f - fMark0.f) / ((fMark1.t - fMark0.t) / 1000)) * 10) / 10 : null;
    step('screencast', cap.frames > 0, cap);

    // ---- beat 2: the plaza close-up (a second angle of the same hero building)
    let plaza = null;
    if (USE_PLAZA) {
      await tele(PLAZA[0], PLAZA[1]);
      await aim(ABBEY_TOWER[0], ABBEY_TOWER[1]);
      await page.waitForTimeout(2200);
      const s1 = await stateOf();
      plaza = { teleported_to: PLAZA, player: s1 && s1.player ? { x: s1.player.x, z: s1.player.z } : null, camera: s1 && s1.camera };
      shots.push(Object.assign({ at: 'plaza' }, await shot('spawn_vista_02')));
      step('plaza_close_up', true, plaza);
    }

    // ---- hero frames: one real captured frame per beat (no extra render stalls)
    const hero = [];
    const wide = frameAtWall(rec, rec.t0_wall / 1000 + Math.min(2.0, (cap.capture_s || 4) * 0.12));
    if (wide) hero.push(Object.assign({ beat: 'abbey_wide_pan' }, nameFrame(wide.file, 'vista_wide_frame')));
    const close = frameAtWall(rec, peakFrameWall);
    if (close) hero.push(Object.assign({ beat: 'abbey_dolly_in' }, nameFrame(close.file, 'vista_dolly_frame')));

    // ---- encode inside the sandbox
    const fpsForEncode = cap.fps_capture || 8;
    const enc = encodeVideo(fpsForEncode);
    step('encode', enc.ok, { fps: fpsForEncode, crf: enc.crf, bytes: enc.video_bytes });
    const sheet = contactSheet(`${SCENARIO} — Northshire Abbey, golden hour (${cap.frames} frames @ ${fpsForEncode} fps)`);
    step('contact_sheet', sheet.ok, { tiles: sheet.tiles });

    const sf = await stateOf();
    const videoDur = enc.duration_probe_s != null ? Math.round(enc.duration_probe_s * 10) / 10
      : (cap.frames && fpsForEncode ? Math.round(Math.min(VID_CAP_S, cap.frames / fpsForEncode) * 10) / 10 : 0);
    const summary = {
      scenario: SCENARIO, ok: !!(enc.ok && sheet.ok && cap.frames >= 8),
      video_path: enc.video_path, video_bytes: enc.video_bytes, contact_sheet_path: sheet.contact_sheet_path || null,
      frames_count: cap.frames, duration_s: videoDur, fps_capture: cap.fps_capture,
      fps_capture_raw: cap.fps_capture_raw, fps_basis: cap.fps_basis, fps_render_raf: renderFps,
      capture_s: cap.capture_s, video_duration_probe_s: enc.duration_probe_s,
      crf: enc.crf || null, encode_cmd: enc.cmd || null, encode_attempts: enc.attempts || null,
      encode_note: enc.skipped || enc.error || null,
      contact_sheet_bytes: sheet.bytes || null, sheet_tiles: sheet.tiles || null,
      screenshots: shots, hero_frames: hero, golden_hour: golden,
      url: URL_, viewport: `${W}x${H}`, version: sf && sf.version, phase: sf && sf.phase,
      player_spawn: s0 && s0.player ? { x: s0.player.x, z: s0.player.z, yaw: s0.player.yaw } : null,
      player_after_dolly: sWalk && sWalk.player ? { x: sWalk.player.x, z: sWalk.player.z, anim: sWalk.player.anim } : null,
      plaza, camera_before: camBefore, webgl_renderer: gl, fps_in_game: sf && sf.fps,
      drive, frames_dir: 'frames/', frames_write_errors: rec.write_errors.length, frames_dropped_after_cap: rec.dropped,
      console_errors: errors.slice(0, 12), console_error_count: errors.length,
      total_s: Math.round((Date.now() - t0) / 100) / 10,
    };
    await page.waitForTimeout(200);
    await browser.close().catch(() => {});
    finishVideo(summary);
  } catch (e) {
    fatal = String((e && e.stack) || e).slice(0, 400);
    cap = rec ? captureFps(rec) : { frames: 0, fps_capture: null, capture_s: 0 };
    if (rec) { try { await stopRec(rec); } catch (e2) { /* ignore */ } }
    const enc = cap.frames > 1 ? encodeVideo(cap.fps_capture || 8) : { ok: false, video_path: null, video_bytes: null, error: 'not enough frames' };
    const sheet = cap.frames > 0 ? contactSheet(`${SCENARIO} (partial)`) : { ok: false, contact_sheet_path: null };
    finishVideo({
      scenario: SCENARIO, ok: false, error: fatal,
      video_path: enc.video_path || null, video_bytes: enc.video_bytes || null,
      contact_sheet_path: sheet.contact_sheet_path || null, frames_count: cap.frames,
      duration_s: cap.capture_s || 0, fps_capture: cap.fps_capture, drive,
      console_errors: errors.slice(0, 12), total_s: Math.round((Date.now() - t0) / 100) / 10,
    });
  }
})();
