// rec_capture.cjs — lane `qa-review-daytona-fleet` / sub-lane `fleet-records`.
// =============================================================================
// BEFORE/AFTER GAMEPLAY VIDEO CAPTURES for the Round-3 polish backlog
// (docs/QA_ROUND3_FEEDBACK.md §1–§6). One sandbox serves ONE build; this driver
// records one short gameplay video per backlog feature that the build can show,
// selected by REC_BEATS. Video is the evidence that a fix is real: motion is what
// the stills in the lane reports cannot prove (camera slam, clipping, routing, the
// loot click that silently drops).
//
// Contract (identical to tools/daytona/scenarios/video_*.cjs):
//   node rec_capture.cjs <URL> <OUT_DIR>   → stdout is ONE JSON line, exit 0/1
//   full detail in OUT_DIR/telemetry.json, one file per beat OUT_DIR/beat_*.json
//
// Discipline inherited from the three merged video scenarios (copied, not invented):
//   * CDP Page.startScreencast → one JPEG per REAL rendered frame, and the encode
//     framerate is the MEASURED capture rate, never the requested one;
//   * every wait is on COUNTED rAF frames (`advance(n)`) — headless SwiftShader
//     runs ~4 fps, so a blind sleep captures a stale frame and a stale frame
//     looks like a result;
//   * encode `libx264 -crf 28 -pix_fmt yuv420p -movflags +faststart`, crf bumped
//     only if the file would bust REC_MAX_MB (GitHub wants < 15 MB);
//   * audio: the mux step adds `-c:a aac` ONLY if a capture actually produced an
//     audio track for that beat; the audio lane has not landed, so the row says
//     `audio: none (lane not landed)` and nothing is re-encoded later to add it;
//   * every mp4 is verified with ffprobe (duration/size/codec/streams) and the
//     numbers are written into that beat's telemetry — an unverified mp4 is ok=false.
//
// Frames are written OUTSIDE OUT_DIR (/tmp/qa3rec/<beat>) and deleted after the
// encode: `run_playtest` downloads EVERYTHING under /app/artifacts, and a frames
// dir is 10 MB of pixels nobody asked to commit.
//
// What each beat measures (the falsifiable part, not just pixels):
//   sign       §2  gate-board screen coverage (projected world bbox), camera→board
//                distance, Deputy Willem on-screen samples, during a real held-W
//                approach through the arch + a hold at the known slam pose (0,21).
//   parapet    §2  metres traversed on the terrace/wall band, stuck windows (>2 s
//                with <0.25 m of movement), player y vs world.heightAt.
//   mine       §2  closed-loop walk entrance→drift→chamber: waypoints reached,
//                y-jumps >1.5 m, stuck windows, chamber arrival (z < -120).
//   quest      §3  accept A Threat Within → turn in to McBride → is Kobold Camp
//                Cleanup in McBride's offer list AT LEVEL 1 (level/xp stamped).
//   silhouette §4  rear third-person idle → walk → real auto-attack swings
//                (combat.fighting + stats.damageDealt delta prove the swing).
//   water      §5  river + waterfall camera pans, plus a palette probe of the live
//                materials (riverWater/waterfall/grass/sun/fog colour hexes).
//   interior   §5  nave walk-through: floor/pews/altar/sconces, interior mesh +
//                light census, player y vs the nave slab datum.
//   notice     §6  force two real governor tier changes; is the Auto-quality line
//                visible in the RP log while the All tab is up, and is there a
//                quiet Info tab that holds it instead.
//   loot3      §1  real kill → 3 consecutive corpse clicks in ONE take, each click
//                bounds-checked, each reading #loot-window + the chat tail.
// =============================================================================
'use strict';
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

function loadPlaywright() {
  for (const m of ['playwright-core', '/app/node_modules/playwright-core',
    '/usr/local/lib/node_modules/playwright-core', 'playwright-core']) {
    try { return require(m); } catch (e) { /* next candidate */ }
  }
  throw new Error('playwright-core not resolvable (bare, /app/node_modules, global)');
}
const { chromium } = loadPlaywright();

const URL_ = process.argv[2] || 'http://127.0.0.1:4173/';
const OUT = process.argv[3] || '/app/artifacts';
fs.mkdirSync(OUT, { recursive: true });

const W = 1280, H = 720;
const CRF = parseInt(process.env.REC_CRF || '28', 10) || 28;
const MAX_MB = parseFloat(process.env.REC_MAX_MB || '14') || 14;      // < 15 MB on GitHub
const SHEET_MAX_KB = parseFloat(process.env.REC_SHEET_MAX_KB || '1500') || 1500;
const EVERY = parseInt(process.env.REC_EVERY_NTH || '1', 10) || 1;    // CDP everyNthFrame
const JPEG_Q = parseInt(process.env.REC_JPEG_Q || '72', 10) || 72;
const MIN_S = parseFloat(process.env.REC_MIN_S || '8') || 8;          // 8-20 s of gameplay
const CAP_S = parseFloat(process.env.REC_CAP_S || '20') || 20;
const MAX_FRAMES = parseInt(process.env.REC_MAX_FRAMES || '600', 10) || 600;
const FRAME_ROOT = process.env.REC_FRAME_ROOT || '/tmp/qa3rec';
const WARMUP = parseInt(process.env.REC_WARMUP || '2500', 10) || 2500;
const READY_MS = parseInt(process.env.REC_READY_MS || '180000', 10) || 180000;
const BEATS = String(process.env.REC_BEATS || 'sign,parapet,mine,water,interior,silhouette,loot3,quest,notice')
  .split(',').map((s) => s.trim()).filter(Boolean);

// Every visual/geometry beat is filmed at a LOCKED tier so a before/after pair cannot
// differ because one build's governor happened to step down mid-take (?tier=low freezes
// it: Game.ts sets tierLock and sampleFps returns early). §6 is the exception — it needs
// the governor UNLOCKED, because its own downgrade is the trigger being filmed.
const suffixFor = (name) => {
  const def = BEAT_DEFS[name];
  if (!def || def.unlock) return '';
  return (URL_.includes('?') ? '&' : '?') + 'tier=low';
};

const hasBin = (b) => { try { execSync(`command -v ${b} >/dev/null 2>&1`, { stdio: 'ignore' }); return true; } catch (e) { return false; } };
function pickBin(...names) { for (const n of names) if (hasBin(n)) return n; return null; }
function sh(cmd) { return execSync(cmd, { stdio: ['ignore', 'pipe', 'ignore'] }).toString(); }
function ffprobeJson(file) {
  try {
    return JSON.parse(sh(`ffprobe -v error -print_format json -show_format -show_streams ${JSON.stringify(file)}`));
  } catch (e) { return { probe_error: String(e).slice(0, 160) }; }
}

/* ────────────────────────── counted-rAF + screencast helpers ────────────────────────── */
const INIT_COUNTERS = () => {
  window.__qaFrames = 0;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf((t) => { window.__qaFrames++; cb(t); });
};

class Rec {
  constructor(session, dir) {
    this.session = session; this.dir = dir; this.n = 0; this.files = [];
    this.pts = []; this.walls = []; this.t0 = Date.now(); this.stopped = 0; this.dropped = 0;
    this.onError = [];
  }
  offset() { return (Date.now() - this.t0) / 1000; }            // wall seconds since start
  frameNear(offsetSec) {                                        // → frame index (1-based)
    let best = 0, bd = Infinity;
    const target = this.t0 / 1000 + offsetSec;
    for (let i = 0; i < this.walls.length; i++) {
      const d = Math.abs(this.walls[i] - target); if (d < bd) { bd = d; best = i; }
    }
    return { index: best + 1, dt_ms: Math.round(bd * 1000) };
  }
}

async function startRec(page, context, tag) {
  const dir = path.join(FRAME_ROOT, tag);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const session = await context.newCDPSession(page);
  const rec = new Rec(session, dir);
  session.on('Page.screencastFrame', (ev) => {
    try { session.send('Page.screencastFrameAck', { sessionId: ev.sessionId }).catch(() => {}); } catch (e) { /* dead */ }
    if (rec.stopped || rec.n >= MAX_FRAMES) { rec.dropped++; return; }
    const n = ++rec.n;
    const file = path.join(dir, `frame_${String(n).padStart(4, '0')}.jpg`);
    try {
      fs.writeFileSync(file, Buffer.from(ev.data, 'base64'));
      rec.files.push(file);
      rec.pts.push(ev.metadata && typeof ev.metadata.timestamp === 'number' ? ev.metadata.timestamp : null);
      rec.walls.push(Date.now() / 1000);
    } catch (e) { rec.onError.push(String(e).slice(0, 120)); }
  });
  await session.send('Page.startScreencast',
    { format: 'jpeg', quality: JPEG_Q, maxWidth: W, maxHeight: H, everyNthFrame: EVERY });
  return rec;
}
async function stopRec(rec) {
  rec.stopped = 1;
  try { await rec.session.send('Page.stopScreencast'); } catch (e) { /* already gone */ }
  rec.wall_s = (Date.now() - rec.t0) / 1000;
  try { await rec.session.detach(); } catch (e) { /* best effort */ }
  return rec;
}
/** REAL capture rate measured from the frames themselves (never from the request). */
function captureFps(rec) {
  const n = rec.files.length, pts = rec.pts.filter((p) => typeof p === 'number'), wl = rec.walls;
  let raw = null, basis = null;
  if (pts.length > 1 && pts[pts.length - 1] - pts[0] > 0.5) { raw = (pts.length - 1) / (pts[pts.length - 1] - pts[0]); basis = 'cdp_frame_timestamps'; }
  else if (wl.length > 1 && wl[wl.length - 1] - wl[0] > 0.5) { raw = (wl.length - 1) / (wl[wl.length - 1] - wl[0]); basis = 'host_arrival_clock'; }
  else if (rec.wall_s) { raw = n / rec.wall_s; basis = 'wall_budget'; }
  const fps = raw == null ? null : Math.round(Math.max(1, Math.min(30, raw)) * 10) / 10;
  const capture_s = pts.length > 1 ? pts[pts.length - 1] - pts[0] : (wl.length > 1 ? wl[wl.length - 1] - wl[0] : rec.wall_s || 0);
  return { frames: n, fps_capture: fps, fps_capture_raw: raw === null ? null: Math.round(raw * 100) / 100, fps_basis: basis, capture_s: Math.round(capture_s * 10) / 10 };
}

/** Encode ONE beat: -ss/-t pick the meaningful window, crf bumps only to fit MAX_MB. */
function encodeBeat(tag, rec, capInfo, fps, window_, capS) {
  if (!hasBin('ffmpeg')) return { ok: false, encode_error: 'ffmpeg not installed in sandbox' };
  const capMax = capS || CAP_S;
  const out = path.join(OUT, `${tag}.mp4`);
  const seq = path.join(rec.dir, 'frame_%04d.jpg');
  const dur = Math.max(MIN_S, Math.min(capMax, window_.end - window_.start));
  const ss = Math.max(0, window_.start);
  // AUDIO CONTRACT: mux a real track only if this capture produced one. The audio
  // lane (audio-soundscape) has not landed, so today there is never a track, and the
  // row records that instead of shipping a silent file that pretends otherwise.
  const audioFile = ['wav', 'm4a', 'aac', 'ogg'].map((e) => path.join(OUT, 'audio', `${tag}.${e}`))
    .find((p) => fs.existsSync(p) && fs.statSync(p).size > 0) || null;
  const tried = [];
  for (const crf of [CRF, CRF + 2, CRF + 4, CRF + 6, CRF + 8]) {
    const af = audioFile ? `-i ${JSON.stringify(audioFile)} -map 0:v -map 1:a -c:a aac -b:a 96k -shortest ` : '';
    const cmd = `ffmpeg -hide_banner -loglevel error -y -framerate ${fps} -i ${JSON.stringify(seq)} `
      + `-ss ${ss.toFixed(2)} -t ${dur.toFixed(2)} -c:v libx264 -preset veryfast -crf ${crf} `
      + `-pix_fmt yuv420p -movflags +faststart ${af}${JSON.stringify(out)}`;
    try {
      execSync(cmd, { stdio: 'ignore' });
      const bytes = fs.existsSync(out) ? fs.statSync(out).size : 0;
      tried.push({ crf, bytes });
      if (bytes > 0 && bytes < MAX_MB * 1024 * 1024) {
        return { ok: true, video_path: out, video_bytes: bytes, crf, fps, ss: +ss.toFixed(2),
          target_duration_s: +dur.toFixed(2), audio_track: audioFile ? path.basename(audioFile) : null,
          audio: audioFile ? `muxed aac from ${path.basename(audioFile)}` : 'none (lane not landed)',
          attempts: tried, cmd: cmd.replace(JSON.stringify(seq), 'frames/frame_%04d.jpg') };
      }
      try { fs.rmSync(out); } catch (e) { /* nothing to clear */ }
    } catch (e) { tried.push({ crf, error: String(e).slice(0, 140) }); }
  }
  return { ok: false, encode_error: 'no crf produced an mp4 under the size cap', attempts: tried };
}
/** 1 frame/sec contact sheet FROM THE ENCODED MP4 (so sheet and motion cannot disagree). */
function contactSheet(tag, videoPath, title) {
  const out = path.join(OUT, `${tag}_sheet.jpg`);
  const tmpDir = path.join(FRAME_ROOT, `${tag}_sheet`);
  fs.rmSync(tmpDir, { recursive: true, force: true });
  fs.mkdirSync(tmpDir, { recursive: true });
  try { execSync(`ffmpeg -hide_banner -loglevel error -y -i ${JSON.stringify(videoPath)} `
    + `-vf fps=1 ${JSON.stringify(path.join(tmpDir, 's_%03d.png'))}`, { stdio: 'ignore' }); } catch (e) { /* fall through */ }
  const picks = fs.readdirSync(tmpDir).filter((f) => /^s_\d{3}\.png$/.test(f)).sort();
  let info = null;
  const montage = pickBin('montage', 'magick');
  if (picks.length && montage) {
    const cols = picks.length <= 4 ? picks.length : picks.length <= 9 ? 3 : 4;
    const rows = Math.ceil(picks.length / cols);
    const list = picks.map((f) => JSON.stringify(path.join(tmpDir, f))).join(' ');
    let font = '';
    for (const fb of ['montage', 'convert', 'magick']) {
      if (!hasBin(fb)) continue;
      try { const m = /\n\s*Font:\s*(\S+)/.exec(execSync(`${fb} -list font 2>/dev/null`, { encoding: 'utf8' })); if (m) { font = m[1]; break; } } catch (e) { /* no listing */ }
    }
    const head = montage === 'magick' ? 'magick montage' : 'montage';
    const tail = `-tile ${cols}x${rows} -geometry 320x180+3+3 -background '#111418' -bordercolor '#2b2b2b' -border 1`;
    const cands = [];
    if (font) cands.push(`${head} ${list} -font ${font} ${tail} -title ${JSON.stringify(title.slice(0, 90))} ${JSON.stringify(out)}`);
    cands.push(`${head} ${list} ${tail} ${JSON.stringify(out)}`);
    for (const cmd of cands) {
      try { fs.rmSync(out); } catch (e) { /* nothing to clear */ }
      try { execSync(cmd, { stdio: 'ignore' }); if (fs.existsSync(out) && fs.statSync(out).size > 0) { info = { tool: head.split(' ')[0], tiles: picks.length, font: font || null, titled: cmd.includes('-title ') }; break; } } catch (e) { /* next variant */ }
    }
  }
  if (!info) {   // single-ffmpeg tile fallback (ImageMagick absent or its montage failed)
    const cols = Math.min(4, Math.max(1, picks.length || 4));
    try {
      execSync(`ffmpeg -hide_banner -loglevel error -y -i ${JSON.stringify(videoPath)} -vf `
        + `"fps=1,scale=320:180,tile=${cols}x-1" -frames:v 1 -q:v 6 ${JSON.stringify(out)}`, { stdio: 'ignore' });
      if (fs.existsSync(out) && fs.statSync(out).size > 0) info = { tool: 'ffmpeg-tile', tiles: picks.length || null };
    } catch (e) { return { ok: false, sheet_error: String(e).slice(0, 140) }; }
  }
  if (!info) return { ok: false, sheet_error: 'neither montage nor ffmpeg-tile produced a sheet' };
  // ≤1.5 MB per lane rule: shrink with quality before anything else.
  let bytes = fs.statSync(out).size, q = null;
  const im = pickBin('magick', 'convert');
  for (const quality of [80, 70, 60, 50]) {
    if (bytes <= SHEET_MAX_KB * 1024 || !im) break;
    try { execSync(`${im} ${JSON.stringify(out)} -quality ${quality} ${JSON.stringify(out)}`, { stdio: 'ignore' }); } catch (e) { break; }
    bytes = fs.statSync(out).size; q = quality;
  }
  fs.rmSync(tmpDir, { recursive: true, force: true });
  return Object.assign({ ok: true, contact_sheet_path: out, contact_sheet_bytes: bytes, quality_step: q }, info);
}
/** One 1280×720 still, extracted FROM THE MP4 (still and motion cannot disagree). */
function stillFromVideo(tag, videoPath, atSecInVideo) {
  const out = path.join(OUT, `${tag}_still.jpg`);
  try {
    execSync(`ffmpeg -hide_banner -loglevel error -y -ss ${atSecInVideo.toFixed(2)} -i ${JSON.stringify(videoPath)} `
      + `-frames:v 1 -q:v 2 ${JSON.stringify(out)}`, { stdio: 'ignore' });
    if (!fs.existsSync(out) || !fs.statSync(out).size) return { ok: false, still_error: 'ffmpeg wrote nothing' };
    const p = ffprobeJson(out);
    const vs = (p.streams || []).find((s) => s.codec_type === 'video') || {};
    const bytes = fs.statSync(out).size;
    return { ok: true, still_path: out, still_bytes: bytes, still_at_s: +atSecInVideo.toFixed(2),
      width: vs.width || null, height: vs.height || null,
      over_1_5mb: bytes > SHEET_MAX_KB * 1024 ? true : false };
  } catch (e) { return { ok: false, still_error: String(e).slice(0, 140) }; }
}

/* ─────────────────────────────── page-side in-page probes ─────────────────────────────── */
// Installed via addInitScript so they exist before any game code runs.
const INIT_PROBES = () => {
  const D = () => window.__WOW_DEBUG__;
  const G = () => window.__game;
  const num = (v, d) => (typeof v === 'number' && isFinite(v) ? +v.toFixed(3) : (d === undefined ? null : d));

  window.__qaState = () => { try { return D().state(); } catch (e) { return { err: String(e).slice(0, 120) }; } };
  window.__qaTrace = (tag) => {
    try {
      const s = D().state();
      return { t: performance.now() / 1000, x: num(s.player.x), y: num(s.player.y), z: num(s.player.z),
        anim: s.player.anim, moving: !!s.player.moving, level: s.player.level, xp: s.player.xp,
        cam: s.camera ? { x: num(s.camera.x), y: num(s.camera.y), z: num(s.camera.z) } : null,
        fighting: !!(s.combat && s.combat.fighting),
        dmg: s.stats ? s.stats.damageDealt : null, fps: num(s.fps) };
    } catch (e) { return { err: String(e).slice(0, 100), tag }; }
  };
  /** walk query + the surface the avatar is standing on (clipping is a y-vs-floor gap). */
  window.__qaGround = () => {
    try {
      const p = D().player(); const w = G().world;
      const h = w && w.heightAt ? w.heightAt(p.x, p.z) : null;
      const wk = w && w.isWalkable ? w.isWalkable(p.x, p.z) : null;
      return { x: num(p.x), z: num(p.z), y: num(p.y), heightAt: num(h), gap: (h == null ? null : num(p.y - h)), isWalkable: wk };
    } catch (e) { return { err: String(e).slice(0, 120) }; }
  };
  /** the NORTHSHIRE ABBEY gate board: find it by its authored dimensions, project its
   *  world bbox through the live camera → how much of the SCREEN the board covers. */
  window.__qaSign = () => {
    try {
      const g = G(); let found = null;
      g.scene.traverse((o) => {
        if (found || !o.isMesh || !o.geometry) return;
        const geo = o.geometry; geo.computeBoundingBox();
        const bb = geo.boundingBox; if (!bb) return;
        const sx = bb.max.x - bb.min.x, sy = bb.max.y - bb.min.y, sz = bb.max.z - bb.min.z;
        o.updateWorldMatrix(true, false);
        const e = o.matrixWorld.elements;                       // translation column = world position
        const wx = e[12], wy = e[13], wz = e[14];
        if (sx > 3.0 && sx < 4.0 && sy > 0.9 && sy < 1.4 && sz < 0.4 && Math.abs(wx) < 3 && wz > 25 && wy > 3) {
          found = { mesh: o, x: num(wx), y: num(wy), z: num(wz), w: num(sx), h: num(sy), d: num(sz) };
        }
      });
      if (!found) return { board_found: false };
      const geo = found.mesh.geometry, m = found.mesh.matrixWorld, e = m.elements;
      const corners = [];
      for (const dx of [-1, 1]) for (const dy of [-1, 1]) for (const dz of [-1, 1]) {
        const bb = geo.boundingBox;
        const lx = dx < 0 ? bb.min.x : bb.max.x, ly = dy < 0 ? bb.min.y : bb.max.y, lz = dz < 0 ? bb.min.z : bb.max.z;
        // world position by hand: no THREE import exists in an addInitScript page world
        const X = e[0] * lx + e[4] * ly + e[8] * lz + e[12];
        const Y = e[1] * lx + e[5] * ly + e[9] * lz + e[13];
        const Z = e[2] * lx + e[6] * ly + e[10] * lz + e[14];
        const sp = window.__WOW_DEBUG__.screenPos(X, Y, Z);
        if (sp && sp.inFront) corners.push({ x: sp.x, y: sp.y });
      }
      let coverage = null, centre_off = null;
      if (corners.length >= 4) {
        const xs = corners.map((c) => Math.max(-200, Math.min(1480, c.x)));
        const ys = corners.map((c) => Math.max(-200, Math.min(920, c.y)));
        const wpx = Math.max(0, Math.max.apply(null, xs) - Math.min.apply(null, xs));
        const hpx = Math.max(0, Math.max.apply(null, ys) - Math.min.apply(null, ys));
        coverage = Math.round((wpx * hpx) / (1280 * 720) * 1000) / 10;   // % of the viewport
        const cx = (Math.max.apply(null, xs) + Math.min.apply(null, xs)) / 2;
        const cy = (Math.max.apply(null, ys) + Math.min.apply(null, ys)) / 2;
        centre_off = Math.round(Math.hypot(cx - 640, cy - 360));
      }
      const cam = window.__WOW_DEBUG__.state().camera;
      const dCam = num(Math.hypot(cam.x - found.x, cam.y - found.y, cam.z - found.z));
      return { board_found: true, board: { x: found.x, y: found.y, z: found.z, w: found.w, h: found.h, d: found.d },
        corners_on_screen: corners.length, screen_coverage_pct: coverage, centre_offset_px: centre_off,
        cam_to_board_m: dCam };
    } catch (e) { return { board_found: null, err: String(e).slice(0, 160) }; }
  };
  /** Deputy Willem's on-screen box: the complaint was that he is HIDDEN by the board. */
  window.__qaWillem = () => {
    try {
      const sp = window.__WOW_DEBUG__.npcScreenPos('willem');
      if (!sp) return { willem: null };
      const inBounds = sp.inFront && sp.x > 0 && sp.x < 1280 && sp.y > 0 && sp.y < 720;
      return { willem: { x: Math.round(sp.x), y: Math.round(sp.y), inFront: !!sp.inFront, in_bounds: inBounds } };
    } catch (e) { return { willem: null, err: String(e).slice(0, 120) }; }
  };
  /** live material/light palette (the water+lighting row's numeric before/after). */
  window.__qaPalette = () => {
    const hex = (c) => (c && c.getHex ? '#' + c.getHex().toString(16).padStart(6, '0') : null);
    const out = { meshes: {}, lights: {}, fog: null, sky: null };
    try {
      const g = window.__game;
      const want = ['riverWater', 'waterfall', 'river', 'hallFloor', 'terrain', 'grass'];
      g.scene.traverse((o) => {
        if (!o.isMesh || !o.material || !o.material.color) return;
        const nm = o.name || (o.parent && o.parent.name) || '';
        for (const k of want) if (nm.toLowerCase().includes(k.toLowerCase())) {
          const m = o.material;
          out.meshes[k] = out.meshes[k] || { count: 0, colors: [] };
          out.meshes[k].count++;
          const h = hex(m.color); if (h && out.meshes[k].colors.indexOf(h) < 0) out.meshes[k].colors.push(h);
          if (m.emissive && out.meshes[k].emissive === undefined) out.meshes[k].emissive = hex(m.emissive);
          if (m.opacity === undefined) return;
          out.meshes[k].opacity = m.opacity;
        }
      });
      g.scene.traverse((o) => {
        if (!o.isLight) return;
        const key = o.type.replace(/Light$/, '').toLowerCase();
        out.lights[key] = { color: hex(o.color), intensity: num(o.intensity), count: (out.lights[key] && out.lights[key].count || 0) + 1 };
        if (key === 'directional' && o.position) out.lights[key].pos = [num(o.position.x), num(o.position.y), num(o.position.z)];
      });
      if (g.scene.fog) out.fog = { color: hex(g.scene.fog.color), density: num(g.scene.fog.density) };
      const sky = g.world && g.world.sky ? (g.world.sky.group || g.world.sky) : null;
      if (sky && sky.children && sky.children[0] && sky.children[0].material && sky.children[0].material.color) out.sky = hex(sky.children[0].material.color);
    } catch (e) { out.err = String(e).slice(0, 140); }
    return out;
  };
  /** chat DOM truth: the tab strip + what the visible log actually shows. */
  window.__qaChat = () => {
    try {
      const tabs = Array.from(document.querySelectorAll('.chat-tab')).map((b) => ({
        id: b.dataset.tab || b.textContent.trim(), label: b.textContent.trim(), active: !!b.classList.contains('active') }));
      const body = document.querySelector('#chat-log .chat-body') || document.querySelector('#chat-log');
      const text = body ? (body.innerText || body.textContent || '') : '';
      const lines = text.split('\n').map((s) => s.trim()).filter(Boolean);
      return { tabs, visible_log: lines.slice(-14), char_len: text.length,
        auto_quality_visible: /Auto-quality/.test(text), info_tab_present: tabs.some((t) => t.id === 'info') };
    } catch (e) { return { err: String(e).slice(0, 140) }; }
  };
  /** dialogue panel truth (quest offers / turn-in rows). */
  window.__qaDialogue = () => {
    try {
      const el = document.getElementById('dialogue');
      if (!el) return { present: false };
      const hidden = /(^|\s)hidden(\s|$)/.test(el.className || '');
      const rows = Array.from(el.querySelectorAll('.dq, .dialogue-row, li')).map((r) => ({
        text: (r.innerText || r.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 120),
        kind: r.dataset.kind || r.className }));
      const btns = Array.from(el.querySelectorAll('button')).map((b) => b.textContent.trim()).filter(Boolean);
      return { present: true, hidden, rows, buttons: btns.slice(0, 12), title: (el.querySelector('h1,h2,h3,.dq-title') || {}).textContent || null };
    } catch (e) { return { present: null, err: String(e).slice(0, 140) }; }
  };
  /** loot window + the last chat lines (an empty corpse must SAY so, not drop the click).
   *  The "empty" case matters: LootSystem.openLoot() emits 'Empty.' and returns WITHOUT a
   *  window when the corpse is looted/blank, and closeLoot() marks the mob looted — so a
   *  second click on a corpse you just looted is EXPECTED to say 'Empty.' rather than open.
   *  A B38 dropped click is neither: no window AND no new line. */
  window.__qaLootWindow = () => {
    try {
      const w = document.querySelector('#loot-window');
      const visible = !!(w && !/(^|\s)hidden(\s|$)/.test(w.className || '') && w.offsetParent !== null);
      const items = w ? Array.from(w.querySelectorAll('.loot-tile, .loot-row > *, .loot-empty, li, .item'))
        .map((n) => (n.innerText || n.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60)).filter(Boolean).slice(0, 8) : [];
      const body = document.querySelector('#chat-log .chat-body') || document.querySelector('#chat-log');
      const lines = ((body && (body.innerText || body.textContent)) || '').split('\n').map((s) => s.trim()).filter(Boolean);
      const st = window.__WOW_DEBUG__.state();
      const tail = lines.slice(-4);
      return { present: !!w, visible, items, tiles: w ? w.querySelectorAll('.loot-tile').length : 0,
        chat_tail: tail, said_empty: /Empty\.|corpse is empty/i.test(tail.join(' | ')),
        bag_count: (st.bag || []).length, money: st.money };
    } catch (e) { return { err: String(e).slice(0, 140) }; }
  };
  /** interior census: pews/altar/sconces/lectern meshes + interior lights, by name or geometry. */
  window.__qaInterior = () => {
    try {
      const g = window.__game, out = { named: {}, lights: 0, sconce_lights: 0, total_meshes: 0, abbey_meshes: 0 };
      let inAbbey = null;
      g.scene.traverse((o) => { if (o.isMesh) out.total_meshes++; if (o.name === 'abbey') inAbbey = o; });
      if (inAbbey) inAbbey.traverse((o) => {
        if (o.isMesh) {
          out.abbey_meshes++;
          const nm = (o.name || '').toLowerCase();
          for (const k of ['pew', 'altar', 'lectern', 'sconce', 'carpet', 'flag', 'banner', 'font', 'reredos', 'bench', 'table'])
            if (nm.indexOf(k) >= 0) { out.named[k] = (out.named[k] || 0) + 1; }
        }
      });
      g.scene.traverse((o) => {
        if (!o.isLight) return;
        out.lights++;
        if (o.type === 'PointLight' || o.type === 'SpotLight') out.sconce_lights++;
      });
      const fl = g.world && g.world.heightAt ? g.world.heightAt(0, 0) : null;
      return Object.assign(out, { height_at_nave_centre: typeof fl === 'number' ? +fl.toFixed(3) : null });
    } catch (e) { return { err: String(e).slice(0, 140) }; }
  };
  /** camera pose write (the same structural cast the lane's atmo_shots.cjs uses) so a
   *  rear-view or a locked framing shot is REPEATABLE across two different builds. */
  window.__qaCamPose = (yaw, pitch, dist) => {
    try {
      const p = window.__game.player;
      if (typeof yaw === 'number') p.camYaw = yaw;
      if (typeof pitch === 'number') p.camPitch = pitch;
      if (typeof dist === 'number') p.camDist = dist;
      return { ok: true, yaw: num(p.camYaw), pitch: num(p.camPitch), dist: num(p.camDist) };
    } catch (e) { return { ok: false, err: String(e).slice(0, 120) }; }
  };
  window.__qaSetPose = (x, z, fx, fz, pitch, dist) => {
    try {
      window.__WOW_DEBUG__.teleport(x, z, { face: [fx, fz] });
      const p = window.__game.player;
      p.camYaw = Math.atan2(fx - x, fz - z);
      if (typeof pitch === 'number') p.camPitch = pitch;
      if (typeof dist === 'number') p.camDist = dist;
      return { ok: true };
    } catch (e) { try { window.__WOW_DEBUG__.teleport(x, z); return { ok: 'no-opts-thrown', err: String(e).slice(0, 80) }; } catch (e2) { return { ok: false, err: String(e).slice(0, 120) }; } }
  };
  window.__qaMobNear = (kindHint) => {
    try {
      const ms = window.__WOW_DEBUG__.mobs().filter((m) => m.alive);
      if (!ms.length) return { found: false, alive: 0 };
      const mine = ms.filter((m) => !kindHint || m.kind === kindHint || m.name.toLowerCase().indexOf(kindHint) >= 0);
      const pool = mine.length ? mine : ms;
      pool.sort((a, b) => a.dist - b.dist);
      const m = pool[0];
      return { found: true, alive: ms.length, id: m.id, kind: m.kind, name: m.name, level: m.level, hp: m.hp, x: num(m.x), z: num(m.z), dist: num(m.dist) };
    } catch (e) { return { found: null, err: String(e).slice(0, 120) }; }
  };
  window.__qaMobById = (id) => {
    try {
      const ms = window.__WOW_DEBUG__.mobs();
      const m = ms.find((q) => q.id === id) || null;
      if (!m) return { found: false };
      const sp = window.__WOW_DEBUG__.screenPos(m.x, (window.__game.world && window.__game.world.heightAt
        ? window.__game.world.heightAt(m.x, m.z) : ((window.__WOW_DEBUG__.state().player || {}).y || 1)) + 0.35, m.z);
      return { found: true, alive: !!m.alive, x: num(m.x), z: num(m.z), hp: m.hp, screen: sp ? { x: Math.round(sp.x), y: Math.round(sp.y), inFront: !!sp.inFront } : null };
    } catch (e) { return { found: null, err: String(e).slice(0, 120) }; }
  };
  window.__qaNpc = (id) => {
    try {
      const ns = window.__WOW_DEBUG__.npcs();
      const n = ns.find((q) => q.id === id) || null;
      return n ? { found: true, id: n.id, name: n.name, x: num(n.x), z: num(n.z), dist: num(n.dist) } : { found: false, ids: ns.map((q) => q.id) };
    } catch (e) { return { found: null, err: String(e).slice(0, 120) }; }
  };
  window.__qaQuests = () => { try { return window.__WOW_DEBUG__.quests(); } catch (e) { return { err: String(e).slice(0, 120) }; } };
  window.__qaWalkLine = (pts) => {
    try {
      const w = window.__game.world;
      return pts.map(([x, z]) => ({ x, z, walkable: w.isWalkable ? !!w.isWalkable(x, z) : null,
        h: typeof w.heightAt === 'function' ? num(w.heightAt(x, z)) : null }));
    } catch (e) { return { err: String(e).slice(0, 120) }; }
  };
  window.__qaTier = () => { try { const q = window.__game.quality; return { tier: q.tier, fps: num(q.fps), grass: !!q.grass, lowFx: !!q.lowFx }; } catch (e) { return { err: String(e).slice(0, 100) }; } };
};

/* ───────────────────────────────── driver glue ───────────────────────────────── */
// page.evaluate serialises the FUNCTION IT IS GIVEN, so a driver call names the
// in-page helper and looks it up inside the page. (Passing `window.__qaSign` from
// Node would hand evaluate an undefined value — the helper lives in the page.)
function makeDriver(page) {
  const call = (name, ...args) => page.evaluate(([n, a]) => {
    const f = window[n];
    if (typeof f !== 'function') return { __nohelper: n };
    try { return f.apply(window, a); } catch (e) { return { err: String(e).slice(0, 140) }; }
  }, [name, args]).catch((e) => ({ err: String(e).slice(0, 100) }));
  const d = {};
  d.state = () => call('__qaState');
  d.trace = () => call('__qaTrace');
  d.ground = () => call('__qaGround');
  d.sign = () => call('__qaSign');
  d.willem = () => call('__qaWillem');
  d.palette = () => call('__qaPalette');
  d.chat = () => call('__qaChat');
  d.dialogue = () => call('__qaDialogue');
  d.loot = () => call('__qaLootWindow');
  d.interior = () => call('__qaInterior');
  d.pose = (x, z, fx, fz, pitch, dist) => call('__qaSetPose', x, z, fx, fz, pitch === undefined ? null : pitch, dist === undefined ? null : dist);
  d.cam = (yaw, pitch, dist) => call('__qaCamPose', yaw === undefined ? null : yaw, pitch === undefined ? null : pitch, dist === undefined ? null : dist);
  d.mobNear = (hint) => call('__qaMobNear', hint || null);
  d.mobById = (id) => call('__qaMobById', id);
  d.npc = (id) => call('__qaNpc', id);
  d.quests = () => call('__qaQuests');
  d.walkLine = (pts) => call('__qaWalkLine', pts);
  d.tier = () => call('__qaTier');
  d.screenPos = (x, y, z) => page.evaluate((a) => { try { return window.__WOW_DEBUG__.screenPos(a[0], a[1], a[2]); } catch (e) { return null; } }, [x, y, z]).catch(() => null);
  d.npcScreen = (id) => page.evaluate((i) => { try { return window.__WOW_DEBUG__.npcScreenPos(i); } catch (e) { return null; } }, id).catch(() => null);
  d.aim = (x, z) => page.evaluate((a) => { try { window.__WOW_DEBUG__.aimAt(a[0], a[1]); } catch (e) { /* no surface */ } }, [x, z]).catch(() => {});
  d.tele = (x, z) => page.evaluate((a) => { try { window.__WOW_DEBUG__.teleport(a[0], a[1]); } catch (e) { /* no surface */ } }, [x, z]).catch(() => {});
  d.gm = (fn, ...args) => page.evaluate(([f, a]) => { try { return window.__WOW_DEBUG__.gm[f](...a); } catch (e) { return { err: String(e).slice(0, 100) }; } }, [fn, args]).catch((e) => ({ err: String(e).slice(0, 90) }));
  d.tierSet = (t) => page.evaluate((tt) => { try { window.__game.setTier(tt); return true; } catch (e) { return String(e).slice(0, 100); } }, t).catch((e) => String(e).slice(0, 90));
  return d;
}

async function boot(page, url) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(WARMUP);
  const phaseOf = () => page.evaluate(() => { try { return window.__WOW_DEBUG__ && window.__WOW_DEBUG__.state ? window.__WOW_DEBUG__.state().phase : null; } catch (e) { return null; } }).catch(() => null);
  let phase = await phaseOf(), gate = null;
  for (let i = 0; i < 5 && phase !== 'play'; i++) {
    try { await page.locator('.boot-go').first().click({ timeout: 6000 }); gate = `.boot-go #${i + 1}`; }
    catch (e) { await page.mouse.click(640, 360); gate = `centre #${i + 1}`; }
    await page.waitForTimeout(900);
    phase = await phaseOf();
  }
  let ready = true;
  try {
    await page.waitForFunction(() => { const d = window.__WOW_DEBUG__; return !!(d && d.state && d.state().phase === 'play'); },
      null, { timeout: READY_MS, polling: 400 });
  } catch (e) { ready = false; }
  await page.waitForTimeout(1500);
  const build = await page.evaluate(() => (window.__northshire && window.__northshire.build) || null).catch(() => null);
  return { phase, gate, ready, build };
}

/** THE discipline: wait on COUNTED rAF frames, with a wall ceiling so a stalled
 *  renderer is reported as stalled instead of silently captured as a result. */
function makeAdvance(page) {
  const advance = async function advance(frames, wallCapMs) {
    const t0 = Date.now();
    const before = await page.evaluate(() => window.__qaFrames || 0).catch(() => 0);
    const target = before + frames;
    const cap = wallCapMs || Math.max(4000, frames * 900);
    try {
      await page.waitForFunction((n) => (window.__qaFrames || 0) >= n, target, { timeout: cap, polling: 80 });
      return { ok: true, frames, wall_ms: Date.now() - t0 };
    } catch (e) {
      const after = await page.evaluate(() => window.__qaFrames || 0).catch(() => null);
      const got = after === null ? null : after - before;
      advance.stalls.push({ frames_wanted: frames, frames_got: got, wall_ms: Date.now() - t0 });
      return { ok: false, stalled: true, frames_wanted: frames, frames_got: got, wall_ms: Date.now() - t0 };
    }
  };
  advance.stalls = [];
  return advance;
}

/* ══════════════════════════════ THE BEATS ══════════════════════════════
   A beat = prep() (unrecorded setup) → recorded act() → marks.
   act() returns { marks: {start, end, still}, notes: {...} } with offsets in
   seconds since THIS recording started. */
const BEAT_DEFS = {};

// §2 Abbey sign camera slam — real held-W approach through the arch, hold on the
// known slam pose (plaza z=21, aim 16), then back out. Coverage + Willem samples.
BEAT_DEFS.sign = {
  feature: '§2 Abbey sign camera slam',
  anchor: 'start',          // the APPROACH is the evidence; keep the head of the take
  async prep(ctx) {
    await ctx.d.pose(0, 44, 0, 30, 0.2, 8.0);
    await ctx.advance(10);
    return { start: { x: 0, z: 44 }, board: await ctx.d.sign(), willem: await ctx.d.willem() };
  },
  async act(ctx) {
    const tr = [], cov = [], wim = [];
    const sample = async () => {
      const t = await ctx.d.trace(); if (t && !t.err) tr.push(t);
      const s = await ctx.d.sign(); if (s) cov.push(Object.assign({ off: +ctx.rec.offset().toFixed(2) }, s));
      const w = await ctx.d.willem(); if (w) wim.push(Object.assign({ off: +ctx.rec.offset().toFixed(2) }, w));
    };
    await sample();
    // (1) northbound through the gate, re-aiming like a player steering on the road
    ctx.page.keyboard.down('KeyW');
    let t0 = Date.now(), lastAim = 0, zStart = 44;
    while ((Date.now() - t0) / 1000 < 15) {
      const st = await ctx.d.state();
      const z = st && st.player ? st.player.z : null;
      if (z != null) zStart = z;
      if (Date.now() - lastAim > 1600) { await ctx.d.aim(0, (z == null ? 20 : z) - 14); lastAim = Date.now(); }
      await ctx.advance(2, 4000);
      await sample();
      if (z != null && z <= 21.4) break;
    }
    ctx.page.keyboard.up('KeyW');
    await ctx.advance(3);
    const passedAt = ctx.rec.offset();
    // (2) hold the documented slam pose: plaza z=21 aiming at the arch (z=16)
    await ctx.d.pose(0, 21, 0, 16, 0.2, 8.0);
    await ctx.advance(6, 12000);
    const slamPose = { sign: await ctx.d.sign(), willem: await ctx.d.willem(), ground: await ctx.d.ground() };
    const slamAt = ctx.rec.offset();
    await ctx.advance(4, 9000);
    await sample();
    // (3) about-face and back out through the arch (the reverse corridor)
    await ctx.d.pose(0, 23, 0, 30, 0.2, 8.0);
    await ctx.advance(3);
    ctx.page.keyboard.down('KeyW');
    const t1 = Date.now();
    while ((Date.now() - t1) / 1000 < 7) { await ctx.advance(2, 4000); await sample(); }
    ctx.page.keyboard.up('KeyW');
    await ctx.advance(2);
    const end = ctx.rec.offset();
    const covNums = cov.map((c) => c.screen_coverage_pct).filter((v) => typeof v === 'number');
    return {
      marks: { start: Math.max(0, passedAt - 8), end, still: Math.min(end - 1, slamAt + 1) },
      notes: {
        route: 'road z44 → through arch → HOLD slam pose (0,21) aiming (0,16) → back out',
        trace_points: tr.length, trace: tr.slice(0, 140),
        board_samples: cov.length,
        board_found: cov.length ? cov[cov.length - 1].board_found : null,
        coverage_pct_min: covNums.length ? Math.min.apply(null, covNums) : null,
        coverage_pct_max: covNums.length ? Math.max.apply(null, covNums) : null,
        coverage_pct_at_slam_pose: slamPose.sign && slamPose.sign.screen_coverage_pct,
        cam_to_board_min_m: Math.min.apply(null, cov.map((c) => c.cam_to_board_m).filter((v) => typeof v === 'number').concat([Infinity])),
        slam_pose_probe: slamPose,
        willem_on_screen_samples: wim.filter((w) => w.willem && w.willem.in_bounds).length,
        willem_total_samples: wim.length,
      },
    };
  },
};

// §2 parapet / wall walkway — traverse the terrace band and the east wall base.
BEAT_DEFS.parapet = {
  feature: '§2 parapet / wall walkway',
  async prep(ctx) {
    await ctx.d.pose(-9, 24.4, 9, 24.4, 0.22, 8.0);
    await ctx.advance(10);
    return { entry: await ctx.d.ground() };
  },
  async act(ctx) {
    const tr = [], ground = [];
    const sample = async () => { const t = await ctx.d.trace(); if (t && !t.err) tr.push(t); const g = await ctx.d.ground(); if (g && !g.err) ground.push(Object.assign({ off: +ctx.rec.offset().toFixed(2) }, g)); };
    await sample();
    const legStart = [];
    const walk = async (aimPt, secs, label) => {
      await ctx.d.aim(aimPt[0], aimPt[1]);
      await ctx.advance(2);
      const s = await ctx.d.state();
      legStart.push({ label, off: +ctx.rec.offset().toFixed(2),
        at: s && s.player ? { x: +s.player.x.toFixed(1), z: +s.player.z.toFixed(1) } : null });
      ctx.page.keyboard.down('KeyW');
      const t0 = Date.now();
      while ((Date.now() - t0) / 1000 < secs) { await ctx.advance(2, 4000); await sample(); }
      ctx.page.keyboard.up('KeyW');
      await ctx.advance(2);
      await sample();
    };
    await walk([9, 24.4], 7, 'east-along-terrace-band');
    await walk([20.5, 6], 6, 'toward-east-wall-band');
    await walk([0, 26.8], 4, 'back-west-to-stair-mouth');
    const end = ctx.rec.offset();
    // traverse distance + stuck windows (movement <0.25 m across a 2 s window)
    let dist = 0;
    for (let i = 1; i < tr.length; i++) dist += Math.hypot(tr[i].x - tr[i - 1].x, tr[i].z - tr[i - 1].z);
    const stuck = [];
    const winMs = 2000;
    for (let i = 0; i < tr.length; i++) {
      const later = tr.filter((p) => p.t - tr[i].t <= winMs / 1000);
      if (!later.length) continue;
      const last = later[later.length - 1];
      const moved = Math.hypot(last.x - tr[i].x, last.z - tr[i].z);
      if (last.t - tr[i].t > 1.6 && moved < 0.25) stuck.push({ off: +tr[i].t.toFixed(1), moved_m: +moved.toFixed(2), at: [+tr[i].x.toFixed(1), +tr[i].z.toFixed(1)] });
    }
    const gaps = ground.map((g) => g.gap).filter((v) => typeof v === 'number');
    return {
      marks: { start: 0, end, still: Math.min(end - 1, (legStart[1] ? legStart[1].off : 4) + 2) },
      notes: {
        legs: legStart, trace_points: tr.length, trace: tr.slice(0, 150),
        metres_traversed: +dist.toFixed(2),
        stuck_windows: stuck.slice(0, 12), stuck_window_count: stuck.length,
        player_y_min: tr.length ? Math.min.apply(null, tr.map((t) => t.y)) : null,
        player_y_max: tr.length ? Math.max.apply(null, tr.map((t) => t.y)) : null,
        gap_to_floor_min: gaps.length ? +Math.min.apply(null, gaps).toFixed(3) : null,
        gap_to_floor_max: gaps.length ? +Math.max.apply(null, gaps).toFixed(3) : null,
        isWalkable_false_samples: ground.filter((g) => g.isWalkable === false).length,
        ground_samples: ground.slice(0, 60),
      },
    };
  },
};

// §2 Echo Ridge mine — closed-loop real-keyboard walk, entrance → drift → chamber.
BEAT_DEFS.mine = {
  feature: '§2 Echo Ridge mine walkability',
  async prep(ctx) {
    await ctx.d.pose(8, -86, 8, -95, 0.24, 8.0);
    await ctx.advance(10);
    return { at_mouth: await ctx.d.ground(), walk_probe: await ctx.d.walkLine([[8, -90], [8, -95], [7, -101], [6.3, -110], [8, -121], [8, -125]]) };
  },
  async act(ctx) {
    const WP = [[8, -93], [8, -96.6], [7.4, -101], [6.2, -105], [6.3, -110], [7.6, -114], [8.6, -118], [8, -121], [8, -124.5]];
    const tr = [], reached = [];
    const sample = async () => { const t = await ctx.d.trace(); if (t && !t.err) tr.push(t); };
    await sample();
    const tAll = Date.now();
    for (let i = 0; i < WP.length; i++) {
      const [wx, wz] = WP[i];
      const t0 = Date.now();
      let arrived = false;
      ctx.page.keyboard.down('KeyW');
      while ((Date.now() - t0) / 1000 < 7) {
        const st = await ctx.d.state();
        const p = st && st.player;
        if (!p) break;
        if (Math.hypot(p.x - wx, p.z - wz) < 1.5) { arrived = true; break; }
        await ctx.d.aim(wx, wz);
        await ctx.advance(2, 4500);
        await sample();
      }
      ctx.page.keyboard.up('KeyW');
      const p = (await ctx.d.state()) || {};
      reached.push({ wp: [wx, wz], arrived, off: +ctx.rec.offset().toFixed(1),
        pos: p.player ? [+p.player.x.toFixed(1), +p.player.y.toFixed(2), +p.player.z.toFixed(1)] : null });
      if (!arrived) await ctx.advance(2);
    }
    const end = ctx.rec.offset();
    const chamber = tr.filter((t) => t.z < -120);
    let maxJump = 0;
    for (let i = 1; i < tr.length; i++) maxJump = Math.max(maxJump, Math.abs(tr[i].y - tr[i - 1].y));
    let dist = 0;
    for (let i = 1; i < tr.length; i++) dist += Math.hypot(tr[i].x - tr[i - 1].x, tr[i].z - tr[i - 1].z);
    const enterIdx = tr.findIndex((t) => t.z < -92);
    const enterAt = enterIdx > 0 ? (tr[enterIdx].t - tr[0].t) : 0;
    return {
      // window starts as the avatar crosses the portal, so the clip is entrance→drift→chamber
      marks: { start: Math.max(0, enterAt - 1), end, still: Math.max(1, enterAt + 6) },
      notes: {
        portal_crossing_offset_s: +enterAt.toFixed(1),
        waypoints: reached, waypoints_reached: reached.filter((r) => r.arrived).length, waypoints_total: WP.length,
        chamber_reached: chamber.length > 0, samples_in_chamber: chamber.length,
        metres_walked: +dist.toFixed(2), max_step_y_jump_m: +maxJump.toFixed(2),
        y_min: tr.length ? +Math.min.apply(null, tr.map((t) => t.y)).toFixed(2) : null,
        y_max: tr.length ? +Math.max.apply(null, tr.map((t) => t.y)).toFixed(2) : null,
        trace_points: tr.length, trace: tr.slice(0, 150), wall_s: +((Date.now() - tAll) / 1000).toFixed(1),
      },
    };
  },
};

// §3 quest-flow pacing at L1: accept → turn in → is the kobold quest OFFERED at 1?
BEAT_DEFS.quest = {
  feature: '§3 Classic L1 quest-flow pacing',
  async prep(ctx) {
    await ctx.d.pose(-12, 52, 0, 28, 0.2, 8.0);
    await ctx.advance(8);
    const w = await ctx.d.npc('willem');
    const m = await ctx.d.npc('mcbride');
    if (w && w.found) await ctx.d.pose(w.x + 3, w.z + 3, w.x, w.z, 0.2, 6.0);
    await ctx.advance(8);
    return { willem: w, mcbride: m, quests_before: await ctx.d.quests() };
  },
  async act(ctx) {
    const notes = { steps: [] };
    const st0 = await ctx.d.state();
    notes.start_level = st0 && st0.player ? st0.player.level : null;
    const clickAt = async (sp) => {
      if (!sp || !sp.inFront) return false;
      const x = Math.max(2, Math.min(W - 2, Math.round(sp.x))), y = Math.max(2, Math.min(H - 2, Math.round(sp.y)));
      await ctx.page.mouse.click(x, y); return true;
    };
    // (1) open Willem's dialogue with a REAL click on him, then accept quest 1
    const w = await ctx.d.npc('willem');
    let opened = false;
    if (w && w.found) {
      const sp = await ctx.page.evaluate(([x, z]) => { try { const p = window.__WOW_DEBUG__.npcScreenPos('willem'); return p || window.__WOW_DEBUG__.screenPos(x, 1.4, z); } catch (e) { return null; } }, [w.x, w.z]).catch(() => null);
      opened = await clickAt(sp);
      await ctx.advance(5, 12000);
      let dlg = await ctx.d.dialogue();
      if (!dlg || dlg.hidden || !dlg.rows || !dlg.rows.length) {
        await ctx.d.gm('interactNpc', 'willem');
        await ctx.advance(5, 12000);
        dlg = await ctx.d.dialogue();
        notes.steps.push({ step: 'open_willem_dialogue', how: 'gm.interactNpc fallback', ok: !!(dlg && !dlg.hidden) });
      } else {
        notes.steps.push({ step: 'open_willem_dialogue', how: 'trusted page.mouse.click on the NPC', ok: true });
      }
      notes.willem_dialogue = dlg;
      // click the quest row, then Accept
      const rows = (dlg && dlg.rows) || [];
      const idx = rows.findIndex((r) => /threat within/i.test(r.text));
      if (idx >= 0) {
        await ctx.page.locator('#dialogue .dq').nth(idx).click({ timeout: 8000 }).catch(async () => {
          await ctx.page.evaluate((j) => { const r = document.querySelectorAll('#dialogue .dq')[j]; if (r) r.click(); }, idx).catch(() => {});
        });
        await ctx.advance(3);
      }
      const accBtn = await ctx.page.$('#dialogue .stone-btn.accept');
      if (accBtn) { await accBtn.click({ timeout: 8000 }).catch(async () => { await ctx.page.evaluate(() => { const b = document.querySelector('#dialogue .stone-btn.accept'); if (b) b.click(); }).catch(() => {}); }); }
      else await ctx.d.gm('accept', 'a_threat_within');
      await ctx.advance(6, 14000);
      const qs1 = await ctx.d.quests();
      notes.after_accept = qs1;
      notes.q1_active = !!(qs1 || []).some((q) => q.internal === 'a_threat_within' && /active|completable/.test(q.status));
      notes.accepted_via = accBtn ? 'dialogue .stone-btn.accept' : 'gm.accept';
    }
    const tAccept = ctx.rec.offset();
    // (2) speak to McBride (that IS the objective), turn in, and read his offer list
    const m = await ctx.d.npc('mcbride');
    if (m && m.found) {
      await ctx.d.pose(m.x + 2.5, m.z + 2.5, m.x, m.z, 0.2, 6.0);
      await ctx.advance(6, 14000);
      const sp = await ctx.page.evaluate(() => { try { return window.__WOW_DEBUG__.npcScreenPos('mcbride'); } catch (e) { return null; } }).catch(() => null);
      await clickAt(sp);
      await ctx.advance(5, 12000);
      let dlg = await ctx.d.dialogue();
      if (!dlg || dlg.hidden) { await ctx.d.gm('interactNpc', 'mcbride'); await ctx.advance(5, 12000); dlg = await ctx.d.dialogue(); notes.steps.push({ step: 'open_mcbride_dialogue', how: 'gm.interactNpc fallback' }); }
      else notes.steps.push({ step: 'open_mcbride_dialogue', how: 'trusted click on the NPC' });
      notes.mcbride_dialogue_first = dlg;
      const compBtn = await ctx.page.$('#dialogue .stone-btn.complete');
      if (compBtn) { await compBtn.click({ timeout: 8000 }).catch(async () => { await ctx.page.evaluate(() => { const b = document.querySelector('#dialogue .stone-btn.complete'); if (b) b.click(); }).catch(() => {}); }); }
      await ctx.advance(8, 16000);
      const qs2 = await ctx.d.quests();
      notes.after_turnin = qs2;
      notes.q1_done = !!(qs2 || []).some((q) => q.internal === 'a_threat_within' && /done|complete/.test(q.status));
      notes.turned_in_via = compBtn ? 'dialogue .stone-btn.complete' : 'no complete button offered (objective not flagged?)';
      // (3) re-open the dialogue: what does McBride OFFER at the CURRENT level?
      await ctx.page.keyboard.press('Escape').catch(() => {});
      await ctx.advance(3);
      await clickAt(await ctx.page.evaluate(() => { try { return window.__WOW_DEBUG__.npcScreenPos('mcbride'); } catch (e) { return null; } }).catch(() => null));
      await ctx.advance(5, 12000);
      let dlg2 = await ctx.d.dialogue();
      if (!dlg2 || dlg2.hidden) { await ctx.d.gm('interactNpc', 'mcbride'); await ctx.advance(5, 12000); dlg2 = await ctx.d.dialogue(); }
      notes.mcbride_offers_after = dlg2;
      const rowsTxt = ((dlg2 && dlg2.rows) || []).map((r) => r.text).join(' | ');
      notes.kobold_offer_present = /kobold camp cleanup/i.test(rowsTxt);
      notes.offer_rows = rowsTxt.slice(0, 400);
    }
    const st1 = await ctx.d.state();
    notes.level_after = st1 && st1.player ? st1.player.level : null;
    notes.xp_after = st1 && st1.player ? { xp: st1.player.xp, xp_next: st1.player.xpNext } : null;
    await ctx.advance(2);
    return { marks: { start: Math.max(0, tAccept - 3), end: ctx.rec.offset(), still: Math.max(1, ctx.rec.offset() - 2) }, notes };
  },
};

// §4 character silhouettes: rear third-person, idle → walk → REAL swing.
BEAT_DEFS.silhouette = {
  feature: '§4 Forma character silhouettes (rear view)',
  async prep(ctx) {
    // stand the hero on open ground north-west of the camp so a real mob is in front
    const mob = await ctx.d.mobNear('kobold');
    const anchor = mob && mob.found ? { x: mob.x, z: mob.z } : { x: -14, z: -72 };
    await ctx.d.pose(anchor.x + 9, anchor.z + 9, anchor.x, anchor.z, 0.2, 7.0);
    await ctx.advance(10);
    const rear = await ctx.d.trace();
    return { mob, anchor, rear_pose: rear && !rear.err ? { cam: rear.cam, player: { x: rear.x, z: rear.z } } : null,
      cam: await ctx.d.cam(undefined, 0.2, 7.0) };
  },
  async act(ctx) {
    const tr = [];
    const marks = {};
    const sample = async () => { const t = await ctx.d.trace(); if (t && !t.err) tr.push(t); };
    // (1) IDLE: no input at all
    for (let i = 0; i < 5; i++) { await ctx.advance(3, 8000); await sample(); }
    marks.idle_end = ctx.rec.offset();
    // (2) WALK away from camera (real held W), so the gait is on show from behind
    ctx.page.keyboard.down('KeyW');
    const t0 = Date.now();
    while ((Date.now() - t0) / 1000 < 7) { await ctx.advance(2, 4500); await sample(); }
    ctx.page.keyboard.up('KeyW');
    await ctx.advance(3);
    marks.walk_end = ctx.rec.offset();
    // (3) SWING: target the nearest mob with the real Tab key and let auto-attack run
    await ctx.page.keyboard.press('Tab');
    await ctx.advance(3);
    const tgt0 = await ctx.d.state();
    const dmg0 = tgt0 && tgt0.stats ? tgt0.stats.damageDealt : null;
    ctx.page.keyboard.down('KeyW');                    // close into melee range
    const t1 = Date.now();
    let swung = false;
    while ((Date.now() - t1) / 1000 < 11) {
      await ctx.advance(2, 4500);
      await sample();
      const st = await ctx.d.state();
      if (st && st.combat && st.combat.fighting) swung = true;
      if (st && st.stats && dmg0 != null && st.stats.damageDealt > dmg0) swung = true;
    }
    ctx.page.keyboard.up('KeyW');
    await ctx.advance(3);
    const st1 = await ctx.d.state();
    marks.swing_end = ctx.rec.offset();
    const anims = {};
    tr.forEach((t) => { anims[t.anim] = (anims[t.anim] || 0) + 1; });
    return {
      marks: { start: 0, end: marks.swing_end, still: Math.min(marks.swing_end - 0.5, marks.walk_end + 2) },
      notes: {
        marks, anim_label_histogram: anims,
        target_before_swing: tgt0 && tgt0.target ? { id: tgt0.target.id, name: tgt0.target.name, hp: tgt0.target.hp } : null,
        fighting_samples: tr.filter((t) => t.fighting).length,
        damage_dealt_start: dmg0, damage_dealt_end: st1 && st1.stats ? st1.stats.damageDealt : null,
        swing_happened: !!swung,
        auto_attack: st1 && st1.combat ? st1.combat.autoAttack : null,
        moving_samples: tr.filter((t) => t.moving).length, trace_points: tr.length, trace: tr.slice(0, 120),
        rear_view_camera: tr.length ? tr[0].cam : null,
      },
    };
  },
};

// §5 water + waterfall + lighting: locked-pose pans at the bridge and the falls.
BEAT_DEFS.water = {
  feature: '§5 water / waterfall / Elwynn lighting',
  async prep(ctx) {
    await ctx.d.pose(36, -9, 50, 14, 0.34, 7.2, null);
    await ctx.advance(10);
    return { palette_at_river: await ctx.d.palette() };
  },
  async act(ctx) {
    const notes = { pans: [] };
    const pan = async (baseYaw, swing, steps, label) => {
      const off = +ctx.rec.offset().toFixed(2);
      for (let i = 0; i < steps; i++) {
        const frac = i / (steps - 1 || 1);
        await ctx.d.cam(baseYaw - swing + frac * swing * 2, null, null);
        await ctx.advance(3, 9000);
      }
      notes.pans.push({ label, off, base_yaw: +baseYaw.toFixed(3), swing_deg: +(swing * 2 * 180 / Math.PI).toFixed(1), steps });
    };
    await pan(Math.atan2(50 - 36, 14 + 9), 0.32, 7, 'river-at-bridge');
    const palRiver = await ctx.d.palette();
    // second half: the waterfall
    await ctx.d.pose(31, -104, 32, -126, 0.28, 8.0, null);
    await ctx.advance(8, 16000);
    const base2 = Math.atan2(32 - 31, -126 + 104);
    await pan(base2, 0.26, 7, 'waterfall');
    const palFalls = await ctx.d.palette();
    const fps = [];
    for (let i = 0; i < 3; i++) { const t = await ctx.d.trace(); if (t && !t.err) fps.push(t.fps); await ctx.advance(2); }
    const end = ctx.rec.offset();
    return {
      marks: { start: 0, end, still: Math.min(end - 1, (notes.pans[1] ? notes.pans[1].off : 6) + 3) },
      notes: Object.assign(notes, {
        palette_at_river: palRiver, palette_at_falls: palFalls,
        water_mesh_found: Object.keys((palFalls && palFalls.meshes) || {}).filter((k) => /water|fall|river/i.test(k)),
        fps_samples: fps,
      }),
    };
  },
};

// §5 Abbey interior: nave walk-through (floor, pews, altar, sconces).
BEAT_DEFS.interior = {
  feature: '§5 Abbey interior walk-through',
  async prep(ctx) {
    // pick the most southerly walkable point on the nave axis, so the walk ENTERS
    const probe = await ctx.d.walkLine([[0, 12], [0, 8], [0, 4], [0, 0], [0, -4], [0, -8], [0, -11]]);
    const list = Array.isArray(probe) ? probe : [];
    const start = list.filter((p) => p.walkable !== false).slice(-1)[0] || { x: 0, z: 8 };
    await ctx.d.pose(start.x, start.z, 0, -14, 0.18, 7.0, null);
    await ctx.advance(10);
    return { walk_probe: probe, start, interior_before: await ctx.d.interior() };
  },
  async act(ctx) {
    const tr = [], marks = {};
    const sample = async () => { const t = await ctx.d.trace(); if (t && !t.err) tr.push(t); };
    await sample();
    ctx.page.keyboard.down('KeyW');                    // walk the nave toward the chancel
    const t0 = Date.now();
    while ((Date.now() - t0) / 1000 < 8) {
      await ctx.d.aim(0, -14);
      await ctx.advance(2, 4500);
      await sample();
    }
    ctx.page.keyboard.up('KeyW');
    await ctx.advance(2);
    marks.walked = ctx.rec.offset();
    const at = await ctx.d.state();
    const px = at && at.player ? at.player.x : 0, pz = at && at.player ? at.player.z : 0;
    // pans: west pews → east pews/altar → up the piers (sconces) → back to the altar
    const pans = [['west-pews', px - 7, pz], ['altar-and-east', 11.5, -3], ['piers-and-sconces', px + 3, pz - 4], ['rest-on-altar', 0, pz - 10]];
    const panRec = [];
    for (const [label, fx, fz] of pans) {
      await ctx.d.aim(fx, fz);
      await ctx.advance(4, 10000);
      await sample();
      panRec.push({ label, off: +ctx.rec.offset().toFixed(2), aim: [fx, fz] });
    }
    const interior = await ctx.d.interior();
    const pal = await ctx.d.palette();
    await ctx.advance(2);
    const end = ctx.rec.offset();
    let dist = 0;
    for (let i = 1; i < tr.length; i++) dist += Math.hypot(tr[i].x - tr[i - 1].x, tr[i].z - tr[i - 1].z);
    return {
      marks: { start: 0, end, still: Math.min(end - 1, marks.walked + 3) },
      notes: {
        pans: panRec, nave_metres_walked: +dist.toFixed(2), trace_points: tr.length, trace: tr.slice(0, 120),
        player_y_samples: tr.map((t) => t.y).slice(0, 60),
        interior_census: interior, palette: pal,
      },
    };
  },
};

// §6 UI notice routing: an UNLOCKED boot (no ?tier=), because the governor's own
// descent is the real-world trigger; if it never fires, two real setTier calls do.
BEAT_DEFS.notice = {
  feature: '§6 UI notice routing (Auto-quality → quiet Info channel)',
  unlock: true,               // do NOT add ?tier= — the notice must be the governor's own event
  async prep(ctx) {
    await ctx.d.pose(0, 20, 0, 4, 0.22, 8.0, null);
    await ctx.advance(10);
    return { tier_before: await ctx.d.tier(), chat_before: await ctx.d.chat() };
  },
  async act(ctx) {
    const steps = [];
    // (1) watch for the governor's OWN notice for up to ~8 s (SwiftShader ~4 fps
    //     is exactly the load that makes it step down, so the trigger is authentic)
    let natural = null;
    for (let i = 0; i < 8 && !natural; i++) {
      await ctx.advance(4, 9000);
      const c = await ctx.d.chat();
      if (c && c.auto_quality_visible) natural = { off: +ctx.rec.offset().toFixed(2), snapshot: c };
    }
    steps.push({ off: +ctx.rec.offset().toFixed(2), after: natural ? 'governor stepped down on its own' : 'no governor notice in 12 s → forcing setTier(low)', snapshot: await ctx.d.chat() });
    // (2) force the other two transitions through the live API (same emit path the
    //     governor uses; 'low' is already shown so 'minimal' + 'full' are the new lines)
    await ctx.d.tierSet('minimal');
    await ctx.advance(6, 14000);
    const all1 = await ctx.d.chat();
    steps.push({ off: +ctx.rec.offset().toFixed(2), after: 'setTier(minimal)', tab: 'all (default)', snapshot: all1 });
    await ctx.page.screenshot({ path: path.join(OUT, 'notice_all_tab.jpg'), type: 'jpeg', quality: 88 }).catch(() => {});
    await ctx.d.tierSet('full');
    await ctx.advance(6, 14000);
    const all2 = await ctx.d.chat();
    steps.push({ off: +ctx.rec.offset().toFixed(2), after: 'setTier(full)', tab: 'all', snapshot: all2 });
    let info = null, infoClicked = false;
    const btn = await ctx.page.$('.chat-tab[data-tab="info"]');
    if (btn) {
      await btn.click({ timeout: 6000 }).catch(async () => { await ctx.page.evaluate(() => { const b = document.querySelector('.chat-tab[data-tab="info"]'); if (b) b.click(); }).catch(() => {}); });
      infoClicked = true;
      await ctx.advance(5, 12000);
      info = await ctx.d.chat();
      steps.push({ off: +ctx.rec.offset().toFixed(2), after: 'click Info tab', tab: 'info', snapshot: info });
      await ctx.page.screenshot({ path: path.join(OUT, 'notice_info_tab.jpg'), type: 'jpeg', quality: 88 }).catch(() => {});
    } else {
      await ctx.advance(3);
    }
    const end = ctx.rec.offset();
    const tiers = await ctx.d.tier();
    return {
      marks: { start: 0, end, still: Math.max(1, Math.min(end - 0.5, (infoClicked ? end - 2 : end - 3))) },
      notes: {
        steps, natural_governor_notice: natural, tier_after: tiers, info_tab_clicked: infoClicked,
        tabs_present: ((all2 && all2.tabs) || []).map((t) => t.id),
        auto_quality_visible_on_all: !!(all2 && all2.auto_quality_visible),
        auto_quality_visible_on_info: !!(info && info.auto_quality_visible),
        info_tab_present: !!(all2 && all2.info_tab_present),
        info_log: info ? info.visible_log : null,
        all_log_after_notices: all2 ? all2.visible_log : null,
        notice_lines_in_all: all2 ? all2.visible_log.filter((l) => /Auto-quality/.test(l)) : [],
      },
    };
  },
};

// §1 B38 loot reliability: real kill, then 3 consecutive corpse clicks in ONE take.
BEAT_DEFS.loot3 = {
  feature: '§1 B38 corpse-loot click reliability (3 attempts, one take)',
  cap: 20,                    // kill + three attempts must fit the 8-20 s gameplay bar
  async prep(ctx) {
    const mob = await ctx.d.mobNear('kobold');
    if (!mob || !mob.found) return { mob, note: 'no living mob readable from __WOW_DEBUG__.mobs()' };
    // stand just outside melee, facing the mob, so the kill is on camera
    await ctx.d.pose(mob.x + 6, mob.z + 6, mob.x, mob.z, 0.2, 7.0);
    await ctx.advance(8);
    await ctx.page.keyboard.press('Tab');
    await ctx.advance(3);
    const st = await ctx.d.state();
    return { mob, targeted: st && st.target ? { id: st.target.id, name: st.target.name, hp: st.target.hp } : null };
  },
  async act(ctx) {
    const notes = { attempts: [], kill: {} };
    const pre = await ctx.d.state();
    const dmg0 = pre && pre.stats ? pre.stats.damageDealt : null;
    let targetId = pre && pre.target ? pre.target.id : null;
    if (!targetId) targetId = (await ctx.d.mobNear('kobold') || {}).id || null;
    // ---- the KILL: real clicks + real swings, no gm.killAll (that would fake the loot)
    ctx.page.keyboard.down('KeyW');
    const t0 = Date.now();
    let dead = false, last = null;
    while ((Date.now() - t0) / 1000 < 14) {
      const st = await ctx.d.state();
      if (st && st.target) { targetId = st.target.id; if (st.target.hp <= 0) { dead = true; break; } }
      const m = await ctx.d.mobById(targetId);
      if (m && m.found && m.alive === false) { dead = true; break; }
      if (m && m.found === false) {                       // target vanished (died/respawned)
        const nx = await ctx.d.mobNear('kobold');
        if (nx && nx.found) { targetId = nx.id; await ctx.page.keyboard.press('Tab'); }
      }
      if (st && st.combat && st.combat.fighting === false && st.target) await ctx.page.keyboard.press('Digit1').catch(() => {});
      await ctx.advance(3, 6000);
      last = m;
    }
    ctx.page.keyboard.up('KeyW');
    const killAt = ctx.rec.offset();
    const post = await ctx.d.state();
    notes.kill = {
      via: 'real auto-attack/heroic-strike input (no gm.killAll)', target_id: targetId,
      died: !!dead, wall_s: +((Date.now() - t0) / 1000).toFixed(1),
      damage_dealt_start: dmg0, damage_dealt_end: post && post.stats ? post.stats.damageDealt : null,
      real_damage_applied: !!(dmg0 != null && post && post.stats && post.stats.damageDealt > dmg0),
      last_mob_read: last, kills_stat: post && post.stats ? post.stats.kills : null,
    };
    const corpsePos = await ctx.d.mobById(targetId);
    // ---- 3 CONSECUTIVE loot attempts in the same take, each bounds-checked
    const attempts = [];
    for (let i = 1; i <= 3; i++) {
      const c = await ctx.d.mobById(targetId);
      let sp = (c && c.screen) ? { x: c.screen.x, y: c.screen.y, inFront: c.screen.inFront, via: 'mobById.heightAt-projected' } : null;
      if (!sp && c && c.found) {
        const stp = (await ctx.d.state()) || {};
        const cy = (stp.player ? stp.player.y : 1) + 0.35;
        const raw = await ctx.d.screenPos(c.x, cy, c.z);
        if (raw) sp = { x: Math.round(raw.x), y: Math.round(raw.y), inFront: !!raw.inFront, via: 'state-projected' };
      }
      const inBounds = !!(sp && sp.inFront && sp.x > 0 && sp.x < W && sp.y > 0 && sp.y < H);
      let opened = false, loot = null, before = null;
      if (inBounds) {
        before = await ctx.d.loot();                       // chat state to diff against
        await ctx.d.aim(c.x, c.z);
        await ctx.advance(2, 6000);
        await ctx.page.mouse.click(Math.round(sp.x), Math.round(sp.y));
        await ctx.advance(5, 12000);
        loot = await ctx.d.loot();
        opened = !!(loot && loot.visible);
      }
      const beforeLines = (before && before.chat_tail) || [];
      const afterLines = (loot && loot.chat_tail) || [];
      const newLines = afterLines.filter((l) => beforeLines.indexOf(l) < 0);
      attempts.push({
        attempt: i, off: +ctx.rec.offset().toFixed(2),
        corpse: c, click: sp ? { x: Math.round(sp.x), y: Math.round(sp.y), in_front: !!sp.inFront, in_bounds: inBounds, via: sp.via } : null,
        in_bounds: inBounds, window_opened: opened, tiles: loot ? loot.tiles : null, window: loot,
        chat_new_lines: newLines,
        // B38 signature: NO window AND nothing said. A looted corpse answering 'Empty.'
        // is the shipped answer to the backlog's "must SAY so" clause, not a dropped click.
        silent_drop: !!(inBounds && !opened && newLines.length === 0),
        said_empty: !!(loot && loot.said_empty),
      });
      await ctx.page.screenshot({ path: path.join(OUT, `loot3_attempt_${i}.jpg`), type: 'jpeg', quality: 88 }).catch(() => {});
      if (opened) { await ctx.page.evaluate(() => { try { window.__game.loot.closeLoot(); } catch (e) { const w = document.querySelector('#loot-window'); if (w) w.classList.add('hidden'); } }).catch(() => {}); await ctx.advance(3); }
      // the second/third attempt must be a FRESH click, not a re-read of the first
      await ctx.advance(2, 6000);
    }
    // control: the E-key route (target-the-corpse-then-E, like Classic)
    let eKey = null;
    try {
      await ctx.page.keyboard.press('KeyE');
      await ctx.advance(5, 12000);
      eKey = await ctx.d.loot();
    } catch (e) { eKey = { err: String(e).slice(0, 100) }; }
    const end = ctx.rec.offset();
    const inb = attempts.filter((a) => a.in_bounds);
    const openedN = inb.filter((a) => a.window_opened).length;
    const silentN = inb.filter((a) => a.silent_drop).length;
    const saidN = inb.filter((a) => a.said_empty).length;
    notes.attempts = attempts;
    notes.control_e_key = { route: 'KeyE → Combat.interactNearest', visible: !!(eKey && eKey.visible), window: eKey };
    notes.summary = {
      attempts_total: attempts.length, in_bounds_attempts: inb.length,
      windows_opened: openedN, silent_dropped_clicks: silentN, said_empty_count: saidN,
      first_attempt_opened: !!(attempts[0] && attempts[0].window_opened),
      // the honest pass bar for §1: every in-bounds attempt either opened a window or
      // SAID something. A silent drop is the defect; a looted corpse answering 'Empty.'
      // is the shipped behaviour the backlog asked for.
      all_attempts_accounted_for: !!(inb.length > 0 && silentN === 0),
      all_three_consecutive_opens: !!(attempts.length === 3 && attempts.every((a) => a.in_bounds && a.window_opened)),
      note: 'closeLoot() marks the mob looted, so attempts after a successful open are EXPECTED to answer Empty. — read first_attempt_opened plus silent_dropped_clicks for the reliability claim',
    };
    return {
      // anchored to the tail by the runner: all three attempts must be INSIDE the clip
      marks: { start: Math.max(0, killAt - 4), end, still: (attempts[1] ? attempts[1].off : end - 3) },
      notes,
    };
  },
};

/* ═════════════════════════════════ RUNNER ═════════════════════════════════ */
(async () => {
  const t0 = Date.now();
  const missing = ['ffmpeg', 'ffprobe'].filter((b) => !hasBin(b));
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_BIN || '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--mute-audio'],
  });
  const context = await browser.newContext({ viewport: { width: W, height: H } });
  await context.addInitScript(INIT_COUNTERS);
  await context.addInitScript(INIT_PROBES);
  const page = await context.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(String(m.text()).slice(0, 200)); });
  page.on('pageerror', (e) => errors.push(String((e && e.stack) || e).split('\n').slice(0, 2).join(' | ')));

  let currentSuffix = suffixFor(BEATS[0]);
  const ready = await boot(page, URL_ + currentSuffix);
  const url_used = URL_ + currentSuffix;
  const tier_policy = {
    locked_tier_low_for: BEATS.filter((b) => !BEAT_DEFS[b] || !BEAT_DEFS[b].unlock).join(','),
    unlocked_for: BEATS.filter((b) => BEAT_DEFS[b] && BEAT_DEFS[b].unlock).join(',') || null,
    why: 'a locked tier keeps a before/after pair from differing because one build\u2019s governor stepped down mid-take; \u00a76 needs the governor free because its own downgrade is the trigger',
  };
  const d = makeDriver(page);
  const advance = makeAdvance(page);
  const servedBundle = await page.evaluate(() => {
    const s = Array.from(document.querySelectorAll('script[src]')).map((x) => x.getAttribute('src')).filter((x) => /assets\/index-.*\.js/.test(x || ''));
    return s[0] || null;
  }).catch(() => null);
  const gl = await page.evaluate(() => {
    const c = document.createElement('canvas'); const g2 = c.getContext('webgl2'); if (!g2) return null;
    const e = g2.getExtension('WEBGL_debug_renderer_info');
    return e ? String(g2.getParameter(e.UNMASKED_RENDERER_WEBGL)) : String(g2.getParameter(g2.RENDERER));
  }).catch(() => null);

  const summary = {
    scenario: 'rec_capture', url: URL_, url_used, tier_policy, served_bundle: servedBundle, page_build: ready.build,
    boot: ready, webgl_renderer: gl, ffmpeg: !missing.length, missing_bins: missing,
    crf: CRF, max_mb: MAX_MB, every_nth_frame: EVERY, jpeg_q: JPEG_Q,
    beats_requested: BEATS, viewport: `${W}x${H}`, beats: {}, ok: false,
  };
  fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(summary, null, 2));  // live progress

  let anyOk = 0, anyTried = 0;
  for (const name of BEATS) {
    const def = BEAT_DEFS[name];
    anyTried++;
    if (!def) { summary.beats[name] = { ok: false, error: 'unknown beat name' }; continue; }
    const bStart = Date.now();
    const out = { feature: def.feature };
    const stallBase = advance.stalls.length;
    summary.beats[name] = out;
    fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(summary, null, 2));
    try {
      // a beat that needs a DIFFERENT boot (locked vs unlocked tier) re-navigates,
      // so no capture is ever filmed under a tier it did not ask for
      const wantSuffix = suffixFor(name);
      if (wantSuffix !== currentSuffix) {
        out.boot_reboot = { from: currentSuffix || 'unlocked', to: wantSuffix || 'unlocked' };
        const r2 = await boot(page, URL_ + wantSuffix);
        currentSuffix = wantSuffix;
        out.boot_reboot.build = r2.build; out.boot_reboot.phase = r2.phase;
      }
      const ctx = { page, context, d, advance, rec: null };
      out.prep = await def.prep(ctx);
      const rec = await startRec(page, context, name);
      ctx.rec = rec; out.rec = rec;
      const res = await def.act(ctx);
      out.notes = res.notes || {};
      out.marks = { start: +(res.marks.start || 0).toFixed(2), end: +(res.marks.end || 0).toFixed(2), still: +(res.marks.still || 0).toFixed(2) };
      out.raf_stalls = advance.stalls.slice(stallBase);
      const cap = await stopRec(rec);
      const fpsInfo = captureFps(rec);
      out.capture = fpsInfo;
      const fps = fpsInfo.fps_capture || 4;
      if (cap.files.length < 4) {
        out.ok = false; out.error = `only ${cap.files.length} frames captured`;
      } else {
        // window: the beat's marks, shifted to the TAIL when the take ran long
        // (the payoff — loot window, offer list, chamber arrival — is at the end)
        // unless the beat anchors on its start (the sign-slam approach).
        const span = out.marks.end - out.marks.start;
        const capS = def.cap || CAP_S;
        let ws = out.marks.start, we = out.marks.end;
        let window_note = null;
        if (span > capS) {
          if ((def.anchor || 'end') === 'end') { ws = Math.max(0, out.marks.end - capS); window_note = `take ran ${span.toFixed(1)}s > ${capS}s cap: window anchored to the tail`; }
          else { we = ws + capS; window_note = `take ran ${span.toFixed(1)}s > ${capS}s cap: window anchored to the start`; }
        }
        const w = { start: ws, end: we };
        out.window = { start: +ws.toFixed(2), end: +we.toFixed(2), note: window_note };
        const enc = encodeBeat(name, rec, fpsInfo, fps, w, capS);
        out.encode = enc;
        if (enc.ok) {
          const p = ffprobeJson(enc.video_path);
          const fmt = p.format || {}, vs = (p.streams || []).find((s) => s.codec_type === 'video') || {}, as = (p.streams || []).filter((s) => s.codec_type === 'audio');
          out.verify = {
            duration_s: fmt.duration ? +parseFloat(fmt.duration).toFixed(2) : null,
            size_bytes: fmt.size ? +fmt.size : enc.video_bytes,
            codec: vs.codec_name || null, pix_fmt: vs.pix_fmt || null,
            width: vs.width || null, height: vs.height || null,
            streams: (p.streams || []).length, audio_streams: as.length,
            faststart: /faststart/.test(enc.cmd || ''),
          };
          out.ok = !!(out.verify.duration_s >= MIN_S * 0.6 && out.verify.size_bytes < MAX_MB * 1024 * 1024
            && out.verify.codec === 'h264' && out.verify.pix_fmt === 'yuv420p');
          out.audio = enc.audio;
          // contact sheet + still FROM the mp4
          const sheet = contactSheet(name, enc.video_path, `${name} — ${def.feature} (${out.verify.duration_s}s @ ${fps} fps)`);
          out.sheet = sheet;
          const rawStill = out.marks.still - ws;
          const durV = out.verify.duration_s || (we - ws);
          const stillAt = (rawStill < 0.2 || rawStill > durV - 0.3) ? +(durV * 0.5).toFixed(2) : rawStill;
          if (stillAt !== rawStill) out.still_note = `marks.still (${out.marks.still}s) fell outside the encoded window → mid-clip frame used`;
          out.still = stillFromVideo(name, enc.video_path, Math.max(0, Math.min(durV - 0.3, stillAt)));
          out.ok = !!(out.ok && sheet.ok);
          fs.rmSync(rec.dir, { recursive: true, force: true });      // frames are NOT evidence
          out.frames_retained = false;
        } else {
          fs.rmSync(rec.dir, { recursive: true, force: true });
        }
      }
      out.beat_wall_s = +((Date.now() - bStart) / 1000).toFixed(1);
      fs.writeFileSync(path.join(OUT, `beat_${name}.json`), JSON.stringify({ beat: name, build: ready.build, url: URL_, out }, (x, k, v) => (k === 'rec' ? undefined : v), 2));
      if (out.ok) anyOk++;
    } catch (e) {
      out.ok = false; out.error = String((e && e.stack) || e).slice(0, 400);
      out.raf_stalls = advance.stalls.slice(stallBase);
      out.beat_wall_s = +((Date.now() - bStart) / 1000).toFixed(1);
      try { if (out.rec) { const capd = await stopRec(out.rec); out.capture = captureFps(capd); fs.rmSync(capd.dir, { recursive: true, force: true }); } } catch (e2) { /* gone */ }
      delete out.rec;
      try { fs.writeFileSync(path.join(OUT, `beat_${name}.json`), JSON.stringify({ beat: name, build: ready.build, url: URL_, out }, (x, k, v) => (k === 'rec' ? undefined : v), 2)); } catch (e3) { /* telemetry.json still has it */ }
    }
    try { await page.evaluate(() => { const w = document.querySelector('#loot-window'); if (w) w.classList.add('hidden'); const g = document.getElementById('dialogue'); if (g) g.classList.add('hidden'); }).catch(() => {}); } catch (e) { /* ignore */ }
    delete out.rec;
    fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(summary, null, 2));
  }

  summary.ok = anyOk > 0 && anyOk === anyTried;
  summary.beats_ok = anyOk; summary.beats_tried = anyTried;
  summary.console_errors = errors.slice(0, 20); summary.console_error_count = errors.length;
  summary.total_s = Math.round((Date.now() - t0) / 100) / 10;
  try { fs.rmSync(FRAME_ROOT, { recursive: true, force: true }); } catch (e) { /* tmp */ }
  fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(summary, null, 2));
  await browser.close().catch(() => {});
  console.log(JSON.stringify({
    scenario: 'rec_capture', ok: summary.ok, build: ready.build, served_bundle: servedBundle,
    beats_ok: anyOk, beats_tried: anyTried,
    beats: Object.fromEntries(Object.entries(summary.beats).map(([k, v]) => [k, {
      ok: !!v.ok, mp4: v.encode && v.encode.video_path ? path.basename(v.encode.video_path) : null,
      bytes: v.verify ? v.verify.size_bytes : null, duration_s: v.verify ? v.verify.duration_s : null,
      sheet: v.sheet && v.sheet.contact_sheet_path ? path.basename(v.sheet.contact_sheet_path) : null,
      sheet_bytes: v.sheet ? v.sheet.contact_sheet_bytes : null,
      still: v.still && v.still.still_path ? path.basename(v.still.still_path) : null,
      audio: v.audio || null, error: v.error || v.encode && v.encode.encode_error || null }])),
    console_error_count: errors.length, total_s: summary.total_s,
  }));
  process.exit(summary.ok ? 0 : 1);
})().catch((e) => {
  console.log(JSON.stringify({ scenario: 'rec_capture', ok: false, error: String((e && e.stack) || e).slice(0, 500) }));
  process.exit(1);
});
