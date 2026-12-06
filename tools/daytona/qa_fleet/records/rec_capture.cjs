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
// Per-RUN root, not per-beat. Two drivers on one host sharing /tmp/qa3rec can delete each
// other's frames between the last capture and the encode, and the symptom is a lie: ffmpeg
// says 'could find no file with path … index in the range 0-4' and the row reads as a failed
// capture of the game when it was a collision between two instruments. Observed on the host
// with two smoke legs running back to back; a cloud leg never shares /tmp, but the driver is
// the same file and the bug should not be able to exist.
const FRAME_ROOT = process.env.REC_FRAME_ROOT || `/tmp/qa3rec-${process.pid}`;
// Protocol qa-fleet/1 (qa-review-daytona-fleet, qa_lib.protocol_stamp()). A capture row is only
// comparable with rows filmed under the same measurement contract, so the exact launch args are
// stamped into every telemetry. The two extras are capture-side needs and are listed SEPARATELY
// rather than folded into the protocol list: --mute-audio keeps the sandbox's audio device from
// misbehaving (the tap mirrors the graph, not the speakers, so muting output does not mute the
// recorded track — proven locally: mean -27.2 dB with it on), and
// --autoplay-policy=no-user-gesture-required lets the AudioContext reach 'running' without a
// human click, which is the only way a headless run gets a master bus to record at all.
const PROTOCOL_ARGS = ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'];
const CAPTURE_EXTRA_ARGS = ['--mute-audio', '--autoplay-policy=no-user-gesture-required'];
const PROTOCOL = {
  version: 'qa-fleet/1',
  browser_args: PROTOCOL_ARGS,
  capture_extra_args: CAPTURE_EXTRA_ARGS,
  raf_unthrottle_flags: false,
  served_assert_required: true,
  // boot_class is DECLARED here and MEASURED by the fleet. One leg of wave 3 carried
  // REC_BOOT_CLASS=warm while its phases said the snapshot did not serve it (apt phase nonzero ->
  // cold). A row that printed 'warm' from an environment variable was asserting an intention, so the
  // authoritative value in every table is the one derived from the fleet's own phase timings, and
  // this field is labelled for what it is.
  boot_class_declared: process.env.REC_BOOT_CLASS || 'unknown',
  boot_class_source: 'declared by the launch matrix; the fleet-measured phase value (apt 0.0 => warm) is authoritative',
  source: 'mirrors qa_lib.protocol_stamp(); the sandbox cannot import the host module, so the row carries its own copy',
};
const WARMUP = parseInt(process.env.REC_WARMUP || '2500', 10) || 2500;
const READY_MS = parseInt(process.env.REC_READY_MS || '180000', 10) || 180000;
const BEATS = String(process.env.REC_BEATS || 'sign,parapet,mine,water,interior,silhouette,loot3,quest,notice')
  .split(',').map((s) => s.trim()).filter(Boolean);

// Every visual/geometry beat is filmed at a LOCKED tier so a before/after pair cannot
// differ because one build's governor happened to step down mid-take (?tier=low freezes
// it: Game.ts sets tierLock and sampleFps returns early). §6 is the exception — it needs
// the governor UNLOCKED, because its own downgrade is the trigger being filmed.
//
// `audio=1` is the audio lane's OWN automation hook (AudioEngine: "automated runs that
// WANT the beds and music on (RMS capture, mix QA)"). It is appended on every leg because
// a query parameter a build does not know is simply ignored: on main ≥ 16bbb15 it is what
// makes the tapped master bus non-silent, on the older shas in these pairs it does nothing.
const suffixFor = (name) => {
  const def = BEAT_DEFS[name];
  const q = (k) => (URL_.includes('?') ? '&' : '?') + k;
  return (def && def.unlock) ? q('audio=1') : q('tier=low') + '&audio=1';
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
  // Count the frames BEFORE asking ffmpeg for a movie. An empty directory used to surface as
  // "Could find no file with path … index in the range 0-4" from inside ffmpeg at crf 28, again at
  // 30, and then as 'no crf produced an mp4 under the size cap' — a sentence about the encoder for a
  // fact about the capture, and it sent me looking at ffmpeg for a beat whose frames had been
  // deleted by another process. frames_captured now travels with the result either way.
  let framesCaptured = -1;
  try { framesCaptured = fs.readdirSync(rec.dir).filter((f) => /^frame_\d+\.jpg$/.test(f)).length; }
  catch (e) { framesCaptured = 0; }
  if (framesCaptured === 0) {
    return { ok: false, frames_captured: 0, dir: rec.dir,
      encode_error: 'frames_captured: 0 — the screencast produced no image files, so there is nothing to encode (this is a capture failure, not an encoder failure)' };
  }
  const dur = Math.max(MIN_S, Math.min(capMax, window_.end - window_.start));
  const ss = Math.max(0, window_.start);
  // AUDIO CONTRACT: mux a real track only if this capture PRODUCED one. CDP's screencast is
  // video-only, so the track comes from the page: INIT_AUDIO_TAP mirrors the game's own master
  // bus into a MediaRecorder, and from main 16bbb15 up (audio-soundscape merged) that yields one
  // webm/opus file per beat, muxed here with -c:a aac. On an older sha nothing connects to
  // ctx.destination, no file appears, and the row says `audio: none (lane not landed)` — never a
  // silent file pretending to be a soundtrack.
  const audioFile = ['webm', 'opus', 'wav', 'm4a', 'aac', 'ogg'].map((e) => path.join(OUT, 'audio', `${tag}.${e}`))
    .find((p) => fs.existsSync(p) && fs.statSync(p).size > 0) || null;
  // The recorder and the screencast do not start on the same millisecond. The recorder starts when
  // the beat starts; the first screencast frame arrives when SwiftShader gets round to producing
  // one, which on this pipeline is about a second LATER (measured: sync_offset_ms -1206 on the
  // 16bbb15 smoke run). Audio timestamps therefore run ahead of video timestamps and have to be
  // pulled BACK by that difference, which is what -itsoffset does. The part of the take before the
  // first frame lands on negative PTS and is simply not muxed — the video has nothing there either.
  const aoff = (audioFile && typeof rec.audioStartWallMs === 'number' && rec.walls.length)
    ? +((rec.audioStartWallMs / 1000) - rec.walls[0]).toFixed(3) : 0;
  const tried = [];
  for (const crf of [CRF, CRF + 2, CRF + 4, CRF + 6, CRF + 8]) {
    // INPUT options must all precede OUTPUT options. Putting `-itsoffset … -i audio` after
    // `-c:v/-pix_fmt/-movflags` makes ffmpeg read those output options as belonging to the audio
    // file and it refuses both files outright ("Option … cannot be applied to input url", "Error
    // parsing options for input file") — which is what killed every crf on the first local run.
    // Order here: inputs, then the output trim, then maps, then codecs, then the file.
    const audioIn = audioFile ? ` -itsoffset ${aoff.toFixed(3)} -i ${JSON.stringify(audioFile)}` : '';
    const maps = audioFile ? '-map 0:v -map 1:a ' : '-an ';
    const acodec = audioFile ? '-c:a aac -b:a 96k -shortest ' : '';
    const cmd = `ffmpeg -hide_banner -loglevel error -y -framerate ${fps} -i ${JSON.stringify(seq)}${audioIn} `
      + `-ss ${ss.toFixed(2)} -t ${dur.toFixed(2)} ${maps}-c:v libx264 -preset veryfast -crf ${crf} `
      + `-pix_fmt yuv420p ${acodec}-movflags +faststart ${JSON.stringify(out)}`;
    try {
      execSync(cmd, { stdio: ['ignore', 'ignore', 'pipe'] });
      const bytes = fs.existsSync(out) ? fs.statSync(out).size : 0;
      tried.push({ crf, bytes });
      if (bytes > 0 && bytes < MAX_MB * 1024 * 1024) {
        return { ok: true, video_path: out, video_bytes: bytes, crf, fps, ss: +ss.toFixed(2), frames_captured: framesCaptured,
          target_duration_s: +dur.toFixed(2), audio_track: audioFile ? path.basename(audioFile) : null,
          audio_offset_applied_s: audioFile ? aoff : null,
          audio: audioFile ? `muxed aac from ${path.basename(audioFile)}` : 'none (lane not landed)',
          attempts: tried, cmd: cmd.replace(JSON.stringify(seq), 'frames/frame_%04d.jpg') };
      }
      try { fs.rmSync(out); } catch (e) { /* nothing to clear */ }
    } catch (e) {
      // ffmpeg's own last words, not a truncated "Command failed" — a failed encode has to be
      // diagnosable from the telemetry alone
      const errText = (e && e.stderr) ? String(e.stderr).split('\n').filter(Boolean).slice(-4).join(' | ') : String(e);
      tried.push({ crf, error: errText.slice(0, 400) });
    }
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
/** Is the moov atom before the mdat? Measured off the file's own atom order, because a row that
 *  claims faststart from "the flag was in the ffmpeg command" is claiming an intention. Without
 *  moov-first the GitHub viewer cannot seek, which is the whole point of the flag. */
function hasFaststart(file) {
  try {
    const trace = sh(`ffprobe -v trace ${JSON.stringify(file)} 2>&1 | grep -m1 -oE "type:'(moov|mdat)'"`);
    if (/moov/.test(trace)) return true;
    if (/mdat/.test(trace)) return false;
    return null;                                            // probe said nothing: unknown, not true
  } catch (e) { return null; }
}

/** mean/max dB of the muxed track straight out of the mp4. A soundtrack that measures
 *  -91 dB mean is a silent carrier, which the lane's contract says is worse than none, so
 *  the row quotes the number rather than the intent. */
function audioLevelOf(file) {
  try {
    const txt = sh(`ffmpeg -hide_banner -nostats -i ${JSON.stringify(file)} -map 0:a -af volumedetect -f null - 2>&1`);
    const mean = /mean_volume:\s*(-?[\d.]+) dB/.exec(txt);
    const max = /max_volume:\s*(-?[\d.]+) dB/.exec(txt);
    return { ok: !!(mean || max), mean_db: mean ? +mean[1] : null, max_db: max ? +max[1] : null,
      silent_carrier: max ? (+max[1] <= -60) : null };
  } catch (e) { return { ok: false, error: String(e).slice(0, 120) }; }
}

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

/** Optional second still: a 2x-zoomed crop around a screen point, taken from the SAME
 *  encoded frame as the full still, so the detail card and the frame cannot disagree.
 *  Used where the defect is small (a 0.3 m crown wrap 4 m from the lens). */
function zoomFromVideo(tag, videoPath, atSecInVideo, cx, cy, half) {
  const out = path.join(OUT, `${tag}_zoom.jpg`);
  const side = Math.max(64, Math.min(2 * half, 720));
  const h = side / 2;
  const x = Math.max(0, Math.min(1280 - side, Math.round(cx - h)));
  const y = Math.max(0, Math.min(720 - side, Math.round(cy - h)));
  try {
    execSync(`ffmpeg -hide_banner -loglevel error -y -ss ${atSecInVideo.toFixed(2)} -i ${JSON.stringify(videoPath)} `
      + `-frames:v 1 -vf ${JSON.stringify(`crop=${side}:${side}:${x}:${y},scale=${Math.min(640, side * 2)}:-1`)} `
      + `-q:v 2 ${JSON.stringify(out)}`, { stdio: 'ignore' });
    if (!fs.existsSync(out) || !fs.statSync(out).size) return { ok: false, zoom_error: 'ffmpeg wrote nothing' };
    const bytes = fs.statSync(out).size;
    return { ok: true, zoom_path: out, zoom_bytes: bytes, zoom_at_s: +atSecInVideo.toFixed(2),
      crop_from: { cx: Math.round(cx), cy: Math.round(cy), side }, scale_to_px: Math.min(640, side * 2),
      over_1_5mb: bytes > SHEET_MAX_KB * 1024 };
  } catch (e) { return { ok: false, zoom_error: String(e).slice(0, 140) }; }
}

/* ─────────────── master-bus audio tap (audio-soundscape lane, main ≥ 16bbb15) ───────────────
 *
 * CDP Page.startScreencast carries VIDEO ONLY, so a real soundtrack has to be captured on
 * the page side. AudioEngine (src/audio/AudioEngine.ts:223-224) renders the whole mix into
 * one DynamicsCompressorNode and `comp.connect(this.ctx.destination)` — so mirroring every
 * AudioNode connection whose TARGET is a context's destination captures exactly the master
 * bus, with no per-sfx wiring and no dependency on the lane's internals.
 *
 * Everything here is fail-open by design: on a build with no AudioEngine nothing ever
 * connects to a destination, no stream exists, the recorder is never started, and the beat
 * reports `audio: none (lane not landed)` — the same honest row as before the merge.
 * The AnalyserNode gives the number that separates a real track from a silent carrier.
 */
const INIT_AUDIO_TAP = () => {
  const T = { taps: 0, contexts: [], mirrored: [], meters_only: 0, stream: null, rec: null,
    chunks: [], mime: null, err: null, started_at: 0, bytes: 0 };
  window.__qaAudioTap = T;
  const nodeName = (n) => { try { return (n && n.constructor && n.constructor.name) || String(n && n.nodeName) || 'node'; } catch (e) { return 'node'; } };
  try {
    const origConnect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (target) {
      try {
        const ctx = this.context;
        if (target && ctx && ctx.destination && target === ctx.destination) {
          // EVERY node that wires itself to a destination is mirrored, not just the first.
          // The lane's master bus is a DynamicsCompressorNode (AudioEngine.ts:224), but three.js
          // positional audio can reach the destination directly too, and whichever arrives first
          // must not latch the tap onto the wrong signal. One MediaStreamDestination per context
          // sums all of them, so the recorded track is what the master bus would actually play.
          if (!ctx.__qaTap) {
            const dest = ctx.createMediaStreamDestination();
            const an = ctx.createAnalyser();
            an.fftSize = 2048;
            ctx.__qaTap = { dest: dest, an: an, sources: [] };
            T.contexts.push(ctx);
            if (!T.stream) T.stream = dest.stream;      // the first context owns the recording
          }
          const tap = ctx.__qaTap;
          if (tap.dest.stream !== T.stream) {           // a second context: meter it, cannot join
            origConnect.call(this, tap.an);
            T.meters_only++;
          } else {
            origConnect.call(this, tap.dest);           // mirror the master bus…
            origConnect.call(this, tap.an);             // …and put a meter on it
            tap.sources.push(nodeName(this));
            T.mirrored.push(nodeName(this));
          }
          T.taps++;
        }
      } catch (e) { T.err = String(e).slice(0, 120); }
      return origConnect.apply(this, arguments);
    };
  } catch (e) { T.err = 'patch failed: ' + String(e).slice(0, 120); }

  window.__qaAudioStatus = () => ({
    taps: T.taps, stream: !!T.stream,
    tracks: T.stream ? T.stream.getAudioTracks().length : 0,
    ctx_states: T.contexts.map((c) => c.state),
    sample_rates: T.contexts.map((c) => Math.round(c.sampleRate)),
    // which node classes actually got mirrored — this is what proves the tap caught the master
    // compressor rather than a stray, and it is quoted in the row's telemetry
    mirrored_node_classes: T.mirrored.slice(0, 12), meters_only: T.meters_only, err: T.err,
    media_recorder: typeof window.MediaRecorder !== 'undefined',
  });

  /** live level of the tapped bus — 0.0 means a silent carrier, which is worse than none */
  window.__qaAudioRms = () => {
    try {
      const ctx = T.contexts[0];
      if (!ctx || !ctx.__qaTap) return { rms: null, peak: null };
      const an = ctx.__qaTap.an, buf = new Float32Array(an.fftSize);
      an.getFloatTimeDomainData(buf);
      let acc = 0, peak = 0;
      for (let i = 0; i < buf.length; i++) { const v = buf[i]; acc += v * v; if (Math.abs(v) > peak) peak = Math.abs(v); }
      return { rms: +Math.sqrt(acc / buf.length).toFixed(5), peak: +peak.toFixed(5) };
    } catch (e) { return { rms: null, peak: null, err: String(e).slice(0, 100) }; }
  };

  window.__qaAudioStart = () => {
    try {
      if (!T.stream) return { ok: false, reason: 'no tapped master bus (this build has no WebAudio destination connection)' };
      if (T.rec) return { ok: true, already: true };
      const want = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'];
      const mime = want.find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || null;
      if (!window.MediaRecorder) return { ok: false, reason: 'no MediaRecorder in this browser' };
      T.chunks = [];
      T.rec = mime ? new MediaRecorder(T.stream, { mimeType: mime }) : new MediaRecorder(T.stream);
      T.mime = T.rec.mimeType || mime;
      T.rec.ondataavailable = (ev) => { if (ev.data && ev.data.size) T.chunks.push(ev.data); };
      T.rec.start(250);
      T.started_at = performance.now();
      return { ok: true, mime: T.mime };
    } catch (e) { T.err = String(e).slice(0, 140); return { ok: false, reason: T.err }; }
  };

  /** returns the whole recording as base64 so Node can write it next to the frames */
  window.__qaAudioStop = async () => {
    try {
      const rec = T.rec;
      if (!rec) return { ok: false, reason: 'not recording' };
      const done = new Promise((res) => { rec.onstop = res; });
      if (rec.state !== 'inactive') rec.stop();
      await done;
      T.rec = null;
      const blob = new Blob(T.chunks, { type: T.mime || 'audio/webm' });
      T.bytes = blob.size;
      const buf = new Uint8Array(await blob.arrayBuffer());
      let bin = '';
      const CH = 0x8000;
      for (let i = 0; i < buf.length; i += CH) bin += String.fromCharCode.apply(null, buf.subarray(i, i + CH));
      return { ok: buf.length > 0, bytes: buf.length, mime: T.mime, b64: btoa(bin),
        record_s: +((performance.now() - T.started_at) / 1000).toFixed(2) };
    } catch (e) { return { ok: false, reason: String(e).slice(0, 140) }; }
  };
};

/** One card per ANGLE the beat filmed, pulled from the encoded mp4 at that angle's own
 *  timestamp: a full 1280x720 frame plus a 2x crop on the recorded screen point. This is how
 *  a before/after pair gets "the same angle" without anyone trusting a screenshot run —
 *  each card's timestamp and crop centre come from the telemetry of the take itself. */
function angleCards(tag, videoPath, windowStart, extras) {
  const made = [];
  for (const e of extras) {
    if (!e || typeof e.at !== 'number') continue;
    const at = e.at - windowStart;
    if (at < 0.05 || at > 600) continue;
    const label = String(e.label || `angle_${made.length}`).replace(/[^A-Za-z0-9._-]+/g, '-');
    const full = path.join(OUT, `${tag}_angle_${label}.jpg`);
    try {
      execSync(`ffmpeg -hide_banner -loglevel error -y -ss ${at.toFixed(2)} -i ${JSON.stringify(videoPath)} `
        + `-frames:v 1 -q:v 2 ${JSON.stringify(full)}`, { stdio: 'ignore' });
    } catch (e2) { continue; }
    const row = { label, at_s: +at.toFixed(2), full: path.basename(full),
      full_bytes: fs.existsSync(full) ? fs.statSync(full).size : 0 };
    if (typeof e.cx === 'number' && typeof e.cy === 'number') {
      const z = path.join(OUT, `${tag}_angle_${label}_zoom.jpg`);
      const side = Math.max(64, Math.min(2 * (e.half || 150), 720));
      const h = side / 2;
      const x = Math.max(0, Math.min(1280 - side, Math.round(e.cx - h)));
      const y = Math.max(0, Math.min(720 - side, Math.round(e.cy - h)));
      try {
        execSync(`ffmpeg -hide_banner -loglevel error -y -ss ${at.toFixed(2)} -i ${JSON.stringify(videoPath)} `
          + `-frames:v 1 -vf ${JSON.stringify(`crop=${side}:${side}:${x}:${y},scale=${Math.min(640, side * 2)}:-1`)} `
          + `-q:v 2 ${JSON.stringify(z)}`, { stdio: 'ignore' });
        row.zoom = path.basename(z);
        row.zoom_bytes = fs.existsSync(z) ? fs.statSync(z).size : 0;
        row.crop_centre = { cx: Math.round(e.cx), cy: Math.round(e.cy), side };
      } catch (e3) { row.zoom_error = String(e3).slice(0, 100); }
    }
    made.push(row);
  }
  return { ok: made.length > 0, cards: made };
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
  /** Does THIS build ship an audio bus? The capture path (CDP Page.startScreencast) only
   *  ever carries video, so a silent mp4 needs saying WHY: either the audio lane had not
   *  landed at this sha, or it has and the screencast simply cannot carry it. */
  window.__qaAudio = () => {
    try {
      const g = G(), D = window.__WOW_DEBUG__;
      const st = (D && typeof D.audio === 'function') ? (D.audio() || null) : null;
      return { present: !!(g.audio || st), debug_state: st };
    } catch (e) { return { present: null, err: String(e).slice(0, 120) }; }
  };
  /** walk query + the surface the avatar is standing on (clipping is a y-vs-floor gap). */
  window.__qaWorldY = (x, z) => {
    try { const w = G().world; return { x: num(x), z: num(z), heightAt: w && w.heightAt ? num(w.heightAt(x, z)) : null }; }
    catch (e) { return { err: String(e).slice(0, 120) }; }
  };
  window.__qaGround = () => {
    try {
      const p = D().player(); const w = G().world;
      const h = w && w.heightAt ? w.heightAt(p.x, p.z) : null;
      const wk = w && w.isWalkable ? w.isWalkable(p.x, p.z) : null;
      return { x: num(p.x), z: num(p.z), y: num(p.y), heightAt: num(h), gap: (h == null ? null : num(p.y - h)), isWalkable: wk };
    } catch (e) { return { err: String(e).slice(0, 120) }; }
  };
  /** The NORTHSHIRE ABBEY gate board, projected through the LIVE camera.
   *
   *  This does NOT hunt the scene for a mesh: `Kit.box` merges terrace/gate geometry into
   *  batched meshes, so a per-board mesh does not reliably exist, and the two builds'
   *  boards are different sizes anyway. Instead it projects the two boxes the SOURCE
   *  declares, with `gy` measured live from the world heightfield:
   *
   *    OLD (f181f65, src/world/Abbey.ts:303)  k.box(sign, 3.6, 1.5, 0.12, {p:[0, gy+3.2, gz+0.42]})
   *    NEW (f658ba7, src/world/Abbey.ts:314)  k.box(sign, 3.4, 1.1, 0.12, {p:[0, gy+4.7, gz+0.42]})
   *
   *  Both boxes are projected at every sample in BOTH builds, so the pair is directly
   *  comparable and the claim is falsifiable from the telemetry alone: it says how much of
   *  the 1280x720 frame each board would cover from where the camera actually stands. */
  window.__qaSign = () => {
    try {
      const g = G(), D = window.__WOW_DEBUG__;
      const gz = 28;                                            // ABBEY.gate.z
      const gy = (g.world && g.world.heightAt) ? g.world.heightAt(0, gz) : 0.6;
      const BOXES = {
        old_board_f181f65: { cy: gy + 3.2, cz: gz + 0.42, hx: 1.8, hy: 0.75, hd: 0.06, w: 3.6, h: 1.5 },
        new_board_f658ba7: { cy: gy + 4.7, cz: gz + 0.42, hx: 1.7, hy: 0.55, hd: 0.06, w: 3.4, h: 1.1 },
      };
      const cam = D.state().camera;
      const out = { gate_ground_y: num(gy), camera: { x: num(cam.x), y: num(cam.y), z: num(cam.z) }, boards: {} };
      for (const key of Object.keys(BOXES)) {
        const b = BOXES[key];
        const corners = [];
        for (const dx of [-1, 1]) for (const dy of [-1, 1]) for (const dz of [-1, 1]) {
          const sp = D.screenPos(dx * b.hx, b.cy + dy * b.hy, b.cz + dz * b.hd);
          if (sp && sp.inFront && isFinite(sp.x) && isFinite(sp.y)) corners.push({ x: sp.x, y: sp.y });
        }
        const dist = num(Math.hypot(cam.x - 0, cam.y - b.cy, cam.z - b.cz));
        let coverage = null, centre_off = null, wpx = null, hpx = null;
        if (corners.length >= 4) {
          const cl = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
          const xs = corners.map((c) => cl(c.x, -320, 1600)), ys = corners.map((c) => cl(c.y, -180, 900));
          wpx = Math.max(0, Math.max.apply(null, xs) - Math.min.apply(null, xs));
          hpx = Math.max(0, Math.max.apply(null, ys) - Math.min.apply(null, ys));
          coverage = Math.round((wpx * hpx) / (1280 * 720) * 1000) / 10;      // % of the frame
          centre_off = Math.round(Math.hypot((Math.max.apply(null, xs) + Math.min.apply(null, xs)) / 2 - 640,
                                            (Math.max.apply(null, ys) + Math.min.apply(null, ys)) / 2 - 360));
        }
        out.boards[key] = { declared: { w: b.w, h: b.h, centre_y_above_ground: num(b.cy - gy) },
          corners_in_front: corners.length, screen_coverage_pct: coverage,
          screen_w_px: num(wpx), screen_h_px: num(hpx), centre_offset_px: centre_off, cam_to_board_m: dist };
      }
      // which of the two is this build actually wearing? (the geometry is in the page)
      const boxKey = 'declared_from_source_both_projected';
      out.board_projection = boxKey;
      out.primary_coverage_pct = out.boards.old_board_f181f65.screen_coverage_pct;
      return out;
    } catch (e) { return { board_found: null, err: String(e).slice(0, 160) }; }
  };
  /** Head-census for the main-side double-headwear P1 — attributed PER MESH, discriminated by
   *  COLOUR, and impossible to read backwards.
   *
   *  Three facts, each of which alone would have wrecked an earlier version of this probe:
   *
   *  1. A humanoid is ONE merged vertex-coloured BufferGeometry (GeoMerge.add accumulates
   *     transformed arrays), so there is no per-part Object3D to count and a mesh census reports
   *     "no bandana" on the build that HAS the bug.
   *  2. The head window y1.44-1.90 is not empty on a correct rig either — neck y1.53, head sphere
   *     y1.67, nose y1.65, eye boxes y1.69, HAIR y1.66/1.715 — so a position-only count can never
   *     fall to zero and the verdict has to be about colour.
   *  3. And the colour alone cannot carry it either: the Forma hood is authored from the SAME red
   *     as the procedural bandana. docs/references/forma/src/defias_bandana_hood.forma declares
   *     `RED = (0.659, 0.196, 0.196)  # PAL.red`, which is 0xa83232 — the exact hex Enemy.ts:135
   *     gave the bandana boxes. The smoke run on 16bbb15 (where the bandana opt is GONE) measured
   *     288 red vertexes in the head window and 126 in the crown band, and every one of them is
   *     the hood doing its job. Counting red at head height without saying WHICH GEOMETRY it is
   *     on would have called a fixed build broken.
   *
   *  So the scan walks the rig's meshes and splits them by ancestry: anything under a named
   *  gear/hood/cowl group is MOUNTED GEAR, everything else is the rig's own merged BODY. The
   *  verdict numbers are BODY ONLY. The hood's own red is reported separately as the context it
   *  is — the thing the fix is supposed to leave alone.
   *
   *  Within the body the match is deterministic. geo.ts:110 bakes each part with
   *  setHex(o.color, THREE.SRGBColorSpace) then multiplies by `shade`, so stored floats are
   *  LINEAR-sRGB; Human.ts:145-147 draws the bandana as three boxes in the mob's red at shade 1.0
   *  (face mask y1.60), 0.92 (crown wrap y1.73) and 0.80 (tail y1.53). The expected triples are
   *  sRGBToLinear(kind red) x {1.0, 0.92, 0.80} on the published IEC 61966-2-1 curve, matched
   *  within 0.012 per channel (float32 slack on the same arithmetic). Against either rig's own
   *  palette the nearest non-bandana colour is 0.089-0.245 away, i.e. 7-20x the tolerance. Both
   *  mobs are mapped from the builder, because a single hard-coded hex would census the thug
   *  (0xa83232) and read a clean zero on Padfoot (0xc03434).
   *
   *  Positive control, so a zero can never be mistaken for "the probe found nothing":
   *  body_vertexes_in_head_window counts EVERY body vertex in the window regardless of colour
   *  (skin, hair, eyes, skull) and the body head-window colour histogram is quoted. On a healthy
   *  after-rig those stay large while the red triples go to zero. On the before-rig both are
   *  large. A probe that reached no head at all shows up immediately as control 0.
   *
   *  Heights are world-space, measured off the rig root and scaled by root.scale.x, because
   *  GeoMerge bakes a pivot into the limb meshes (mkArm's pivot is [px, 1.44, 0], so raw geometry y
   *  on an arm is relative to the shoulder) and rigs are scaled (Human.ts:179, Padfoot 1.07).
   *
   *  The rule, the authored hex, the three expected triples, the curve, the tolerance, both
   *  windows and the mesh attribution all go into the telemetry, so the claim can be re-derived
   *  without anyone's checkout.
   */
  window.__qaMobHead = (kind) => {
    try {
      const g = G();
      const list = (g.enemies && g.enemies.mobs) ? Array.from(g.enemies.mobs) : [];
      const m = list.filter((q) => q.alive && (!kind || q.kind === kind))[0] || list[0];
      if (!m || !m.object3d) return { found: false, live: list.length };
      const root = m.object3d;
      const mobKind = m.kind || (m.def && m.def.kind) || null;
      const named = [];
      root.traverse((o) => { if (o !== root && o.name) named.push(String(o.name)); });
      const hoodNames = named.filter((n) => /gear_bandana|hood|cowl/i.test(n));

      // ── the rule, in the telemetry, with its numbers ──────────────────────────────────
      const srgbToLinear = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
      const toLinear = (hex) => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255].map(srgbToLinear);
      const REDS_BY_KIND = { defias_thug: 0xa83232, garrick_padfoot: 0xc03434 };   // Enemy.ts:135/:140
      const SHADES = [1.0, 0.92, 0.8];                                             // Human.ts:145/146/147
      const TOL = 0.012;                                                           // per channel
      const authoredHex = REDS_BY_KIND[mobKind] !== undefined ? REDS_BY_KIND[mobKind] : null;
      const expected = [];
      if (authoredHex !== null) {
        const lin = toLinear(authoredHex);
        SHADES.forEach((s) => {
          const t = lin.map((v) => v * s);
          expected.push({ shade: s, stored: t.map((v) => +v.toFixed(4)),
            stored_hex: '#' + t.map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('') });
        });
      }
      const RULE = {
        verdict_measure: 'bandana-coloured vertexes ON THE RIG OWN MERGED BODY GEOMETRY only',
        why_per_mesh: 'the Forma hood is authored from the same red (defias_bandana_hood.forma: RED = 0.659,0.196,0.196 = 0xa83232 = PAL.red), so red at head height is only a verdict when it is counted on the body and not on the mounted gear',
        authored_bandana_hex_for_this_mob: authoredHex === null ? null : '0x' + authoredHex.toString(16),
        colour_map_from: 'src/entities/Enemy.ts:135 (defias_thug 0xa83232), :140 (garrick_padfoot 0xc03434)',
        shades_and_boxes: '1.0 face mask y1.60, 0.92 crown wrap y1.73, 0.80 tail y1.53 (Human.ts:145-147)',
        stored_colour_space: 'linear-sRGB: geo.ts:110 does setHex(color, SRGBColorSpace) then multiplies by shade',
        srgb_to_linear: 'IEC 61966-2-1: c <= 0.04045 ? c/12.92 : ((c+0.055)/1.055)^2.4',
        expected_stored_triples: expected,
        match_tolerance_per_channel: TOL,
        measured_margin: 'nearest non-bandana colour on the same rig is 0.089-0.245 away (Padfoot shirt at the tightest), so 7-20x this tolerance of clear air',
        head_window_y: [1.44, 1.9],
        crown_band_y: [1.65, 1.8],
        why_not_a_position_window: 'neck y1.53, head y1.67, nose y1.65, eyes y1.69 and HAIR y1.66/1.715 are in that window on a correct build too',
        positive_control: 'body_vertexes_in_head_window counts every body vertex there regardless of colour; if it is large while the red triples are 0, the fix worked and the probe is alive',
      };

      const hex = (v) => Math.max(0, Math.min(255, Math.round(v * 255))).toString(16).padStart(2, '0');
      const near = (a, b) => Math.abs(a[0] - b[0]) <= TOL && Math.abs(a[1] - b[1]) <= TOL && Math.abs(a[2] - b[2]) <= TOL;
      const isGearMesh = (o) => { let c = o, n = 0; while (c && c !== root && n++ < 12) { if (/gear|hood|cowl|bandana|hat|helm|mask/i.test(String(c.name || ''))) return true; c = c.parent; } return false; };

      const V = root.position.constructor;
      const rp = root.getWorldPosition ? root.getWorldPosition(new V()) : new V();
      const mobScale = (root.scale && root.scale.x) || 1;
      const Y0 = RULE.head_window_y[0] * mobScale, Y1 = RULE.head_window_y[1] * mobScale;
      const C0 = RULE.crown_band_y[0] * mobScale, C1 = RULE.crown_band_y[1] * mobScale;
      RULE.mob_scale = num(mobScale);
      RULE.head_window_y_scaled = [num(Y0), num(Y1)];
      RULE.crown_band_y_scaled = [num(C0), num(C1)];

      const body = [], gear = [];
      root.traverse((o) => { if (o.isMesh && o.geometry && o.geometry.attributes && o.geometry.attributes.position) (isGearMesh(o) ? gear : body).push(o); });

      const mkAcc = () => ({ meshes: 0, verts: 0, windowTotal: 0, matchedBody: 0, matchedHead: 0,
        matchedCrown: 0, ratioRed: 0, perTriple: {}, bands: {}, hist: {}, examples: [],
        redYMin: null, redYMax: null });
      const acc = { body: mkAcc(), gear: mkAcc() };
      expected.forEach((e) => { acc.body.perTriple['shade' + e.shade + '_' + e.stored_hex] = 0; });

      const scan = (meshes, a) => {
        meshes.forEach((o) => {
          const pos = o.geometry.attributes.position;
          const col = o.geometry.attributes.color;
          a.meshes++;
          if (o.updateWorldMatrix) o.updateWorldMatrix(true, false);
          if (!col) return;
          const n = Math.min(pos.count, col.count);
          a.verts += n;
          const vv = new V();
          for (let i = 0; i < n; i++) {
            const get = (c) => (col.itemSize >= 3 ? col.getComponent(i, c) : (col.getX ? col.getX(i) : 0));
            const cr = get(0), cg = get(1), cb = get(2);
            vv.set(pos.getX(i), pos.getY(i), pos.getZ(i));
            if (o.localToWorld) o.localToWorld(vv);
            const y = vv.y - rp.y;                                     // metres above its own feet
            if (Math.hypot(vv.x - rp.x, vv.z - rp.z) > 0.6 * mobScale) continue;
            const inHead = y >= Y0 && y <= Y1;
            if (inHead) {
              a.windowTotal++;
              const h = '#' + hex(cr) + hex(cg) + hex(cb);
              const e = a.hist[h] || (a.hist[h] = { count: 0, y_min: +y.toFixed(3), y_max: +y.toFixed(3) });
              e.count++; if (y < e.y_min) e.y_min = +y.toFixed(3); if (y > e.y_max) e.y_max = +y.toFixed(3);
            }
            const isRed = cr > 2.5 * cg && cr > 2.5 * cb && Math.abs(cg - cb) <= 0.06;
            if (isRed) a.ratioRed++;
            let which = null;
            for (const e of expected) if (near([cr, cg, cb], e.stored)) { which = e; break; }
            if (!which) continue;
            a.matchedBody++;
            a.perTriple['shade' + which.shade + '_' + which.stored_hex] = (a.perTriple['shade' + which.shade + '_' + which.stored_hex] || 0) + 1;
            if (a.examples.length < 6) a.examples.push({ stored_hex: '#' + hex(cr) + hex(cg) + hex(cb),
              matched_expected: which.stored_hex, shade: which.shade,
              rgb: [cr, cg, cb].map((v) => +v.toFixed(4)), y: +y.toFixed(3) });
            if (a.redYMin === null || y < a.redYMin) a.redYMin = y;
            if (a.redYMax === null || y > a.redYMax) a.redYMax = y;
            if (!inHead) continue;
            a.matchedHead++;
            const band = (Math.round((y / mobScale) * 10) / 10).toFixed(1);   // bands in rig units
            a.bands[band] = (a.bands[band] || 0) + 1;
            if (y >= C0 && y <= C1) a.matchedCrown++;
          }
        });
      };
      scan(body, acc.body);
      scan(gear, acc.gear);

      const top = (h) => Object.keys(h).sort((x, y) => h[y].count - h[x].count).slice(0, 10)
        .reduce((o, k) => (o[k] = h[k], o), {});
      const mapMatched = expected.length ? Object.keys(acc.body.perTriple).some((k) => acc.body.perTriple[k] > 0) : null;
      return {
        found: true, id: m.id, kind: mobKind, name: m.name, alive: !!m.alive,
        x: num(m.pos ? m.pos.x : m.x), z: num(m.pos ? m.pos.z : m.z),
        discrimination_rule: RULE,
        meshes: { body_geometry_meshes: body.length, mounted_gear_meshes: gear.length,
          body_vertex_total: acc.body.verts, gear_mesh_names: gear.map((o) => String(o.name || '(unnamed)')).slice(0, 8) },
        named_children: named.slice(0, 16),
        forma_hood_child_present: hoodNames.length > 0, hood_child_names: hoodNames.slice(0, 6),

        // ── THE VERDICT: the rig's own merged body geometry ─────────────────────────────
        positive_control_body_vertexes_in_head_window: acc.body.windowTotal,
        bandana_vertexes_colour_matched_on_body: acc.body.matchedBody,
        bandana_vertexes_colour_matched_in_head_window: acc.body.matchedHead,
        bandana_vertexes_colour_matched_in_crown_band: acc.body.matchedCrown,
        bandana_vertexes_by_y_band_body: acc.body.bands,
        bandana_red_y_extent_body: [num(acc.body.redYMin), num(acc.body.redYMax)],
        matched_vertexes_per_expected_triple_body: acc.body.perTriple,
        colour_map_matched_on_body: mapMatched,
        ratio_rule_red_vertexes_body: acc.body.ratioRed,
        matched_colour_examples_body: acc.body.examples,
        body_head_window_colour_histogram_top10: top(acc.body.hist),
        face_mask_and_crown_and_tail: !!(acc.body.bands['1.5'] && acc.body.bands['1.6'] && acc.body.bands['1.7']),

        // ── THE CONTEXT: the mounted hood, red BY DESIGN on both sides of the pair ──────
        gear_red_vertexes_expected_present: acc.gear.matchedBody,
        gear_vertexes_in_head_window: acc.gear.windowTotal,
        gear_colour_histogram_top10: top(acc.gear.hist),

        double_headwear: !!(acc.body.matchedHead > 0 && hoodNames.length > 0),
      };
    } catch (e) { return { found: null, err: String(e).slice(0, 150) }; }
  };
  /** §2 B/C as the fix actually defines it: the terrace walls, south parapet and gate posts
   *  are now SOLID bands (World.buildSolids). Sampling the live isWalkable() at points
   *  inside those bands is a direct before/after measurement — pre-fix they return true
   *  (that is the "walks into the parapet / sinks" defect), post-fix false. */
  window.__qaBands = () => {
    try {
      const w = G().world;
      const PTS = [
        { label: 'south-parapet-W', x: -10, z: 25.8, band: 'B(-21.85,-4.3, 24.9..26.7)' },
        { label: 'south-parapet-E', x: 10, z: 25.8, band: 'B(4.3,21.85, 24.9..26.7)' },
        { label: 'west-garden-wall', x: -21, z: 5, band: 'B(-21.85,-20.15, -16.85..26.85)' },
        { label: 'east-garden-wall', x: 21, z: 5, band: 'B(20.15,21.85, -16.85..26.85)' },
        { label: 'north-wall', x: 0, z: -16.1, band: 'B(-21.85,21.85, -16.85..-15.35)' },
        { label: 'gate-post-E', x: 3.6, z: 28.0, band: 'B(3.1,4.1, 27.55..28.45)' },
        { label: 'CONTROL-stair-corridor', x: 0, z: 25.8, band: 'the corridor the fix LEAVES open' },
        { label: 'CONTROL-plaza', x: 0, z: 20, band: 'open terrace' },
      ];
      return PTS.map((p) => ({ label: p.label, x: p.x, z: p.z, band: p.band,
        isWalkable: w && w.isWalkable ? !!w.isWalkable(p.x, p.z) : null,
        heightAt: w && w.heightAt ? num(w.heightAt(p.x, p.z)) : null }));
    } catch (e) { return { err: String(e).slice(0, 140) }; }
  };
  /** Sight-line obstruction, build-agnostic: cast the game's OWN raycaster through a
   *  5x5 grid and count the rays that hit something BETWEEN the camera and the player,
   *  above knee height. On the pre-fix build the board hangs at eye level dead-centre in
   *  the arch, so the centre rays land on it a metre or two from the lens; the blocker
   *  positions are recorded so the reader can see WHICH surface it was (the board is a
   *  merged Kit.box, so there is no per-site mesh to hunt for — geometry probing is
   *  best-effort only and reported as such). */
  window.__qaOccl = () => {
    try {
      const g = window.__game, D = window.__WOW_DEBUG__;
      const ray = g.combat && g.combat.ray;
      const st = D.state();
      const cam = st.camera, p = st.player;
      const camToPlayer = Math.hypot(cam.x - p.x, cam.y - p.y, cam.z - p.z);
      if (!ray || typeof ray.setFromCamera !== 'function') {
        return { probe: 'unavailable', reason: 'no live THREE.Raycaster on game.combat.ray', cam_to_player_m: num(camToPlayer) };
      }
      const scene = g.scene;
      let blocked = 0, total = 0; const hits = [];
      // A third-person camera LEGITIMATELY has the hero in the lower-centre of frame, so a
      // ray that lands on the player's own body is not a sight-line obstruction. Filtering
      // by geometry (not by mesh name — the avatar's merged mesh is unnamed on both builds)
      // keeps the number about the world, and the raw list still keeps both kinds flagged.
      const isPlayerBody = (pt) => Math.hypot(pt.x - p.x, pt.z - p.z) < 0.95 && pt.y > p.y - 0.4 && pt.y < p.y + 2.2;
      for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) {
        const nx = -0.8 + i * 0.4, ny = -0.8 + j * 0.4;                  // a 5x5 grid, centre included
        total++;
        try { ray.setFromCamera({ x: nx, y: ny }, g.camera); } catch (e) { continue; }
        let hs = [];
        try { hs = ray.intersectObject(scene, true) || []; } catch (e) { continue; }
        if (hs.length > 8) hs = hs.slice(0, 8);                          // the nearest handful is enough
        for (const h of hs) {
          const pt = h.point; if (!pt) continue;
          const dist = Math.hypot(pt.x - cam.x, pt.y - cam.y, pt.z - cam.z);
          if (dist > camToPlayer - 0.55) continue;                      // at/behind the player: not in front
          if (pt.y < p.y + 0.35) continue;                              // below the knee = ground/feet, not a sight-line block
          const own = isPlayerBody(pt);
          if (own) continue;                                            // the hero himself, not a blocker
          const nm = (h.object && (h.object.name || (h.object.parent && h.object.parent.name))) || '';
          blocked++;
          hits.push({ ndc: [nx, ny], at: [num(pt.x), num(pt.y), num(pt.z)], dist_m: num(dist), through: String(nm).slice(0, 24) });
          break;                                                        // one blocker per ray
        }
      }
      return { probe: 'grid-5x5', cam_to_player_m: num(camToPlayer), rays_total: total, rays_blocked: blocked,
        blocked_pct: Math.round((blocked / total) * 1000) / 10, blockers: hits.slice(0, 26) };
    } catch (e) { return { probe: 'error', err: String(e).slice(0, 160) }; }
  };
  /** Deputy Willem's on-screen box AND whether anything is standing between the camera
   *  and him: the §2 complaint is specifically that the board HIDES him, so "in bounds"
   *  is not enough — the ray through his pixels has to reach him. */
  window.__qaWillem = () => {
    try {
      const g = window.__game, D = window.__WOW_DEBUG__;
      const sp = D.npcScreenPos('willem');
      if (!sp) return { willem: null };
      const inBounds = sp.inFront && sp.x > 0 && sp.x < 1280 && sp.y > 0 && sp.y < 720;
      const npc = (D.npcs() || []).find((q) => q.id === 'willem') || null;
      const out = { x: Math.round(sp.x), y: Math.round(sp.y), inFront: !!sp.inFront, in_bounds: inBounds };
      const ray = g.combat && g.combat.ray;
      if (npc && ray && typeof ray.setFromCamera === 'function' && sp.inFront) {
        const cam = D.state().camera;
        const gy = (g.world && g.world.heightAt) ? g.world.heightAt(npc.x, npc.z) : 1;
        const wx = npc.x, wy = gy + 1.25, wz = npc.z;                 // his chest, not his feet
        const dist = Math.hypot(cam.x - wx, cam.y - wy, cam.z - wz);
        out.distance_m = num(dist);
        ray.setFromCamera({ x: (sp.x / 1280) * 2 - 1, y: -((sp.y / 720) * 2 - 1) }, g.camera);
        let hs = [];
        try { hs = (ray.intersectObject(g.scene, true) || []).slice(0, 6); } catch (e) { /* skip */ }
        let first = null;
        for (const h of hs) {
          const pt = h.point; if (!pt) continue;
          const d = Math.hypot(cam.x - pt.x, cam.y - pt.y, cam.z - pt.z);
          if (d > dist + 0.9) continue;                                // past him
          const pp = window.__WOW_DEBUG__.state().player;
          if (pp && Math.hypot(pt.x - pp.x, pt.z - pp.z) < 0.95 && pt.y > pp.y - 0.4 && pt.y < pp.y + 2.2) continue;
          first = { at: [num(pt.x), num(pt.y), num(pt.z)], dist_m: num(d), through: String((h.object && (h.object.name || (h.object.parent && h.object.parent.name))) || '').slice(0, 24) };
          break;
        }
        out.first_hit = first;
        out.occluded = !!(first && first.dist_m < dist - 0.5);
      }
      return { willem: out };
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
  /** §1 B38 — "there is no visual tell that a corpse can be looted". The fix's OWN SOURCE is the
   *  expectation: LootSystem adds one OctahedronGeometry(1,0) mesh per unlooted corpse inside
   *  SPARKLE_RANGE (16 m), with MeshBasicMaterial color 0xffe08a, transparent, opacity 0.9,
   *  AdditiveBlending, depthWrite false, and it publishes LootSystem.loitableCorpses()
   *  (docs/../src/combat/Loot.ts:138). Two readings, because they answer different questions: the
   *  seam proves the game REGISTERED a loitable corpse; only the scene graph proves there is
   *  something in the world a player can SEE without clicking. Both are fail-open — on a pre-fix
   *  build the seam is absent and the census is 0, and that is the finding, not an error.
   */
  window.__qaLootTell = () => {
    try {
      const g = window.__game;
      const out = { seam_present: false, seam_ids: null, glimmer_count: 0, glimmers: [],
        additive_basic_meshes: 0, additive_colors: {},
        expected: { hex: '#ffe08a', opacity: 0.9, blending: 'AdditiveBlending(2)', depth_write: false,
                    geometry: 'OctahedronGeometry(1,0)', seam: 'LootSystem.loitableCorpses()', range_m: 16 } };
      const lo = g.loot;
      out.seam_present = !!(lo && typeof lo.loitableCorpses === 'function');
      if (out.seam_present) { try { out.seam_ids = lo.loitableCorpses(); } catch (e) { out.seam_err = String(e).slice(0, 80); } }
      // three stores material.color in linear-sRGB; the authored hex is sRGB, so compare in sRGB
      const lin2srgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
      const hexOf = (col) => '#' + [col.r, col.g, col.b]
        .map((c) => Math.round(Math.max(0, Math.min(1, lin2srgb(c))) * 255).toString(16).padStart(2, '0')).join('');
      const V = g.camera.position.constructor;
      const camPos = new V(); g.camera.getWorldPosition(camPos);
      g.scene.traverse((o) => {
        if (!o.isMesh || !o.material || o.material.isMeshBasicMaterial !== true) return;
        if (o.material.blending !== 2 || o.material.depthWrite !== false) return;      // additive, see-through
        out.additive_basic_meshes++;
        const hex = hexOf(o.material.color);
        out.additive_colors[hex] = (out.additive_colors[hex] || 0) + 1;
        if (hex !== '#ffe08a') return;
        const pw = new V(); o.getWorldPosition(pw);
        const dist = Math.hypot(pw.x - camPos.x, pw.y - camPos.y, pw.z - camPos.z);
        const nv = (o.geometry && o.geometry.attributes && o.geometry.attributes.position) ? o.geometry.attributes.position.count : null;
        const pv = new V(pw.x, pw.y, pw.z); pv.project(g.camera);
        out.glimmers.push({ x: +pw.x.toFixed(2), y: +pw.y.toFixed(2), z: +pw.z.toFixed(2), dist_m: +dist.toFixed(2),
          verts: nv, opacity: o.material.opacity, visible: o.visible !== false, name: o.name || null,
          parent: (o.parent && o.parent.name) || null,
          screen: { x: Math.round((pv.x * 0.5 + 0.5) * window.innerWidth), y: Math.round((-pv.y * 0.5 + 0.5) * window.innerHeight), in_front: pv.z < 1 } });
      });
      out.glimmer_count = out.glimmers.length;
      return out;
    } catch (e) { return { err: String(e).slice(0, 160) }; }
  };

  /** §4 "mob/NPC silhouettes are indistinguishable" — measured, not implied. A census of every rig
   *  the game is holding (the hero, every alive mob, every NPC) reads the things that actually make
   *  two humanoids look different: world bbox height/width (a Box3 computed by hand from local
   *  geometry corners through matrixWorld, because there is no global THREE to borrow a Box3 from),
   *  mesh count, total vertexes, baked vertex-colour palette, and the NAMED gear children
   *  CharacterGear mounts (gear_bandana, cloak, belt, weapon…). The verdict-relevant number is not
   *  "the hero can swing" — it is how many subject PAIRS are distinguishable, and whether the gear
   *  layer that would distinguish them exists at all. Fail-open by design: on a build with no gear
   *  the census returns rows with zero gear children, which is the before-side finding.
   */
  window.__qaRoster = () => {
    try {
      const g = G();
      const V = g.camera.position.constructor;
      const lin2srgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
      const hexOf = (col) => '#' + [col.r, col.g, col.b]
        .map((c) => Math.round(Math.max(0, Math.min(1, lin2srgb(c))) * 255).toString(16).padStart(2, '0')).join('');
      const GEAR_RE = /^gear_|hood|cowl|cloak|cape|belt|boot|glove|gauntlet|quiver|shield|sword|dagger|axe|staff|mace|hammer|robe|apron|hat|helmet/i;
      const box = (root) => {                       // hand-rolled Box3 in world space
        let min = null, max = null;
        root.traverse((o) => {
          if (!o.isMesh || !o.geometry) return;
          const bb = o.geometry.boundingBox || (o.geometry.computeBoundingBox(), o.geometry.boundingBox);
          if (!bb) return;
          for (const ix of [0, 1]) for (const iy of [0, 1]) for (const iz of [0, 1]) {
            const v = new V(ix ? bb.max.x : bb.min.x, iy ? bb.max.y : bb.min.y, iz ? bb.max.z : bb.min.z);
            o.localToWorld(v);
            if (!min) { min = { x: v.x, y: v.y, z: v.z }; max = { x: v.x, y: v.y, z: v.z }; }
            min.x = Math.min(min.x, v.x); min.y = Math.min(min.y, v.y); min.z = Math.min(min.z, v.z);
            max.x = Math.max(max.x, v.x); max.y = Math.max(max.y, v.y); max.z = Math.max(max.z, v.z);
          }
        });
        return min ? { h: +(max.y - min.y).toFixed(2), w: +(Math.max(max.x - min.x, max.z - min.z)).toFixed(2),
                       base_y: +min.y.toFixed(2) } : null;
      };
      const one = (label, root, extra) => {
        if (!root) return null;
        let meshes = 0, verts = 0; const gear = [], colors = {};
        root.traverse((o) => {
          if (o !== root && o.name && GEAR_RE.test(String(o.name)) && gear.indexOf(String(o.name)) < 0) gear.push(String(o.name));
          if (!o.isMesh || !o.geometry) return;
          meshes++;
          const pa = o.geometry.attributes && o.geometry.attributes.position;
          if (pa) verts += pa.count;
          const ca = o.geometry.attributes && o.geometry.attributes.color;
          if (ca && ca.count) {   // baked vertex colours: sample up to 240 vertexes per mesh
            const n = Math.min(ca.count, 240);
            for (let i = 0; i < n; i++) {
              const r = ca.itemSize > 3 ? ca.array[i * ca.itemSize] : ca.array[i * 3];
              const gg = ca.itemSize > 3 ? ca.array[i * ca.itemSize + 1] : ca.array[i * 3 + 1];
              const bb = ca.itemSize > 3 ? ca.array[i * ca.itemSize + 2] : ca.array[i * ca.itemSize + 2];
              const hx = '#' + [r, gg, bb].map((c) => Math.round(Math.max(0, Math.min(1, lin2srgb(c))) * 255).toString(16).padStart(2, '0')).join('');
              colors[hx] = (colors[hx] || 0) + 1;
            }
          } else if (o.material && o.material.color) { colors[hexOf(o.material.color)] = (colors[hexOf(o.material.color)] || 0) + 1; }
        });
        const top = Object.keys(colors).sort((a, b) => colors[b] - colors[a]).slice(0, 6);
        return Object.assign({ label, meshes, verts, gear_children: gear, gear_count: gear.length,
          palette: top, distinct_colours: Object.keys(colors).length }, extra || {}, { bbox: box(root) });
      };
      const rows = [];
      const hero = one('hero', (g.player && (g.player.object3d || g.player.mesh || g.player.root)) || null,
        { kind: 'player' });
      if (hero) rows.push(hero);
      const mobs = (g.enemies && g.enemies.mobs) ? Array.from(g.enemies.mobs) : [];
      const byKind = {};
      for (const m of mobs) { if (!m.alive) continue; const k = m.kind || (m.def && m.def.kind) || 'mob'; if (byKind[k]) continue; byKind[k] = 1;
        const r = one(k, m.object3d, { kind: k, name: m.name || null, level: m.level || null }); if (r) rows.push(r); }
      const npcs = g.npcs ? (g.npcs.list || g.npcs.npcs || Array.from(g.npcs.items || [])) : [];
      for (const q of npcs) {
        const k = 'npc:' + (q.id || q.key || q.name || 'npc');
        const r = one(k, q.object3d || q.root, { kind: 'npc', name: q.name || null }); if (r) rows.push(r);
      }
      // distinguishability: a pair is distinguishable if their heights differ by >5% OR their gear-name
      // sets differ at all OR their top-3 palettes share no colour. That is the complaint, measured.
      const pairs = [];
      for (let i = 0; i < rows.length; i++) for (let j = i + 1; j < rows.length; j++) {
        const a = rows[i], b = rows[j];
        const dh = (a.bbox && b.bbox) ? Math.abs(a.bbox.h - b.bbox.h) / Math.max(0.01, Math.max(a.bbox.h, b.bbox.h)) : null;
        const ga = a.gear_children.join('|'), gb = b.gear_children.join('|');
        const pal = (a.palette || []).slice(0, 3), palb = (b.palette || []).slice(0, 3);
        const shared = pal.filter((c) => palb.indexOf(c) >= 0).length;
        pairs.push({ pair: a.label + ' vs ' + b.label, height_diff_pct: dh === null ? null : Math.round(dh * 100),
          gear_differs: ga !== gb, shared_top_colours: shared,
          distinguishable: !!(dh > 0.05 || ga !== gb || shared === 0) });
      }
      const dis = pairs.filter((p) => p.distinguishable).length;
      const hs = rows.map((r) => (r.bbox ? r.bbox.h : null)).filter((v) => typeof v === 'number');
      return { subjects: rows, pairs_checked: pairs.length, pairs_distinguishable: dis,
        bbox_height_spread_m: hs.length > 1 ? +(Math.max.apply(null, hs) - Math.min.apply(null, hs)).toFixed(2) : null,
        distinguishable_pct: pairs.length ? Math.round((dis / pairs.length) * 1000) / 10 : null,
        gear_children_total: rows.reduce((s, r) => s + r.gear_count, 0),
        pair_detail: pairs.slice(0, 28),
        rule: 'a pair counts as distinguishable when bbox height differs >5%, OR the mounted gear-name sets differ, OR their top-3 colour palettes share nothing' };
    } catch (e) { return { err: String(e).slice(0, 200) }; }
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
  d.occl = () => call('__qaOccl');
  d.palette = () => call('__qaPalette');
  d.chat = () => call('__qaChat');
  d.dialogue = () => call('__qaDialogue');
  d.loot = () => call('__qaLootWindow');
  d.lootTell = () => call('__qaLootTell');
  d.roster = () => call('__qaRoster');
  d.interior = () => call('__qaInterior');
  d.pose = (x, z, fx, fz, pitch, dist) => call('__qaSetPose', x, z, fx, fz, pitch === undefined ? null : pitch, dist === undefined ? null : dist);
  d.cam = (yaw, pitch, dist) => call('__qaCamPose', yaw === undefined ? null : yaw, pitch === undefined ? null : pitch, dist === undefined ? null : dist);
  d.mobNear = (hint) => call('__qaMobNear', hint || null);
  d.audio = () => call('__qaAudio');
  d.audioStatus = () => call('__qaAudioStatus');
  d.audioRms = () => call('__qaAudioRms');
  d.audioStart = () => call('__qaAudioStart');
  d.audioStop = () => call('__qaAudioStop');
  d.worldY = (x, z) => call('__qaWorldY', x, z);
  d.bands = () => call('__qaBands');
  d.mobHead = (kind) => call('__qaMobHead', kind || null);
  d.mobById = (id) => call('__qaMobById', id);
  // __WOW_DEBUG__.frame(id) turns the rig to face a subject; the Defias beat needs it because an
  // orbit of a mob that has turned away from the lens shows a head with no face to judge.
  d.frame = (id) => page.evaluate((i) => { try { return window.__WOW_DEBUG__.frame(i); } catch (e) { return null; } }, id).catch(() => null);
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
    const tr = [], cov = [], wim = [], occ = [];
    const occAt = async (label) => {
      const o = await ctx.d.occl();
      occ.push(Object.assign({ label, off: +ctx.rec.offset().toFixed(2), z: (await ctx.d.trace() || {}).z }, o || {}));
    };
    const sample = async () => {
      const t = await ctx.d.trace(); if (t && !t.err) tr.push(t);
      const s = await ctx.d.sign(); if (s) cov.push(Object.assign({ off: +ctx.rec.offset().toFixed(2) }, s));
      const w = await ctx.d.willem(); if (w) wim.push(Object.assign({ off: +ctx.rec.offset().toFixed(2) }, w));
    };
    await sample(); await occAt('start-road-z44');
    // (1) northbound through the gate, re-aiming like a player steering on the road
    ctx.page.keyboard.down('KeyW');
    let t0 = Date.now(), lastAim = 0, zStart = 44; const probeZ = [34, 30, 26];
    while ((Date.now() - t0) / 1000 < 15) {
      const st = await ctx.d.state();
      const z = st && st.player ? st.player.z : null;
      if (z != null) zStart = z;
      if (Date.now() - lastAim > 1600) { await ctx.d.aim(0, (z == null ? 20 : z) - 14); lastAim = Date.now(); }
      await ctx.advance(2, 4000);
      await sample();
      if (z != null && probeZ.length && z <= probeZ[0]) { await occAt(`approach-z${probeZ.shift()}`); }
      if (z != null && z <= 21.4) break;
    }
    ctx.page.keyboard.up('KeyW');
    await ctx.advance(3);
    const passedAt = ctx.rec.offset();
    await occAt('in-the-arch');
    // (2) hold the documented slam pose: plaza z=21 aiming at the arch (z=16)
    await ctx.d.pose(0, 21, 0, 16, 0.2, 8.0);
    await ctx.advance(6, 12000);
    const slamPose = { sign: await ctx.d.sign(), willem: await ctx.d.willem(), ground: await ctx.d.ground() };
    await occAt('slam-pose-z21');
    const slamAt = ctx.rec.offset();
    await ctx.advance(4, 9000);
    await sample();
    await occAt('slam-pose-hold');
    // (3) about-face and back out through the arch (the reverse corridor)
    await ctx.d.pose(0, 23, 0, 30, 0.2, 8.0);
    await ctx.advance(3);
    ctx.page.keyboard.down('KeyW');
    const t1 = Date.now();
    while ((Date.now() - t1) / 1000 < 7) { await ctx.advance(2, 4000); await sample(); }
    ctx.page.keyboard.up('KeyW');
    await ctx.advance(2);
    await occAt('back-on-road');
    const end = ctx.rec.offset();
    const keyOf = (k) => cov.map((c) => c.boards && c.boards[k] && c.boards[k].screen_coverage_pct).filter((v) => typeof v === 'number');
    const distOf = (k) => cov.map((c) => c.boards && c.boards[k] && c.boards[k].cam_to_board_m).filter((v) => typeof v === 'number');
    const slamBoards = (slamPose.sign && slamPose.sign.boards) || {};
    const blockPct = occ.map((o) => o.blocked_pct).filter((v) => typeof v === 'number');
    const slamOcc = occ.find((o) => o.label === 'slam-pose-z21') || occ[occ.length - 1];
    const oldAt = slamBoards.old_board_f181f65 || {};
    const newAt = slamBoards.new_board_f658ba7 || {};
    const oldAll = keyOf('old_board_f181f65'), newAll = keyOf('new_board_f658ba7');
    return {
      marks: { start: Math.max(0, passedAt - 8), end, still: Math.min(end - 1, slamAt + 1) },
      notes: {
        route: 'road z44 → through arch → HOLD slam pose (0,21) aiming (0,16) → back out',
        trace_points: tr.length, trace: tr.slice(0, 140),
        sight_line: occ,
        blocked_pct_min: blockPct.length ? Math.min.apply(null, blockPct) : null,
        blocked_pct_max: blockPct.length ? Math.max.apply(null, blockPct) : null,
        blocked_pct_at_slam_pose: slamOcc ? slamOcc.blocked_pct : null,
        slam_pose_blockers: slamOcc ? slamOcc.blockers : null,
        board_samples: cov.length,
        // Both authored boxes are projected at every sample in BOTH builds (see __qaSign),
        // so the before/after pair is directly comparable and the numbers are checkable
        // against src/world/Abbey.ts at each sha.
        board_projection_note: 'coverage of the OLD board (f181f65 Abbey.ts:303, 3.6x1.5 at gy+3.2) and the NEW board (f658ba7 Abbey.ts:314, 3.4x1.1 at gy+4.7), projected from the live camera at each sample',
        old_board_coverage_pct_at_slam_pose: oldAt.screen_coverage_pct,
        new_board_coverage_pct_at_slam_pose: newAt.screen_coverage_pct,
        old_board_coverage_pct_max_on_take: oldAll.length ? Math.max.apply(null, oldAll) : null,
        new_board_coverage_pct_max_on_take: newAll.length ? Math.max.apply(null, newAll) : null,
        old_board_centre_offset_px_at_slam: oldAt.centre_offset_px,
        new_board_centre_offset_px_at_slam: newAt.centre_offset_px,
        cam_to_old_board_min_m: distOf('old_board_f181f65').length ? +Math.min.apply(null, distOf('old_board_f181f65')).toFixed(2) : null,
        slam_pose_camera: (slamPose.sign && slamPose.sign.camera) || null,
        slam_pose_probe: slamPose,
        willem_on_screen_samples: wim.filter((w) => w.willem && w.willem.in_bounds).length,
        willem_occluded_samples: wim.filter((w) => w.willem && w.willem.occluded).length,
        willem_total_samples: wim.length,
        willem_ray_samples: wim.filter((w) => w.willem && typeof w.willem.distance_m === 'number').length,
        willem_slam_pose_ray: slamPose.willem && slamPose.willem.willem,
      },
    };
  },
};

// §2 B/C — the terrace garden walls, the south parapet and the gate posts.
//
// The defect is "the walkway is not on the walkability map: the player walks into the
// parapet, climbs a crenellation and sinks". The merged fix (f658ba7, World.buildSolids)
// answers it by making those bands SOLID in isWalkable(). So this beat measures exactly
// that, twice over:
//   (1) a STATIC census — isWalkable() at points INSIDE each banded volume (the band
//       extents are copied from the fix's own source, so the row is checkable by hand);
//   (2) three real held-W walks INTO a band edge, including a CONTROL through the stair
//       corridor the fix deliberately leaves open (|x| <= 4.3), so "blocked" cannot be
//       confused with "the whole terrace became a wall".
// Each walk also records the player's y trace, because the other half of the complaint is
// sinking (y dropping below the terrace deck of 1.45 m), not just clipping.
BEAT_DEFS.parapet = {
  feature: '§2 parapet / wall walkway',
  async prep(ctx) {
    // start inside the terrace, south of centre, facing the south parapet at x = -10
    await ctx.d.pose(-10, 21, -10, 27, 0.24, 7.0);
    await ctx.advance(10);
    return { entry: await ctx.d.ground(), band_census_at_prep: await ctx.d.bands() };
  },
  async act(ctx) {
    const census = await ctx.d.bands();
    const tr = [], ground = [];
    const sample = async () => {
      const t = await ctx.d.trace(); if (t && !t.err) tr.push(t);
      const g = await ctx.d.ground(); if (g && !g.err) ground.push(Object.assign({ off: +ctx.rec.offset().toFixed(2) }, g));
    };
    await sample();
    // axis 'z' → walking +z into a band whose near edge is `edge`; 'x' → walking -x.
    const attempts = [];
    const walkAt = async (spec) => {
      await ctx.d.pose(spec.from[0], spec.from[1], spec.aim[0], spec.aim[1], 0.24, 7.0);
      await ctx.advance(3, 9000);
      await sample();
      const s0 = await ctx.d.state();
      const p0 = s0 && s0.player ? s0.player : null;
      const start = p0 ? { x: +p0.x.toFixed(2), z: +p0.z.toFixed(2), y: +p0.y.toFixed(2) } : null;
      ctx.page.keyboard.down('KeyW');
      const t0 = Date.now(); const local = [];
      while ((Date.now() - t0) / 1000 < spec.secs) {
        await ctx.advance(2, 4000); await sample();
        const s = await ctx.d.state();
        const gl = ground.length ? ground[ground.length - 1] : null;   // __qaGround carries isWalkable
        if (s && s.player) local.push({ z: +s.player.z.toFixed(2), x: +s.player.x.toFixed(2), y: +s.player.y.toFixed(2), wk: gl ? gl.isWalkable : undefined });
      }
      ctx.page.keyboard.up('KeyW');
      await ctx.advance(2); await sample();
      const along = local.map((p) => (spec.axis === 'z' ? p.z : -p.x));
      const maxAlong = along.length ? Math.max.apply(null, along) : null;
      const ys = local.map((p) => p.y);
      attempts.push({
        label: spec.label, band: spec.band, from: spec.from, aims_at: spec.aim, edge: spec.edge, axis: spec.axis,
        start, furthest_along: maxAlong,
        crossed_the_edge: (maxAlong != null && maxAlong >= spec.edge),
        margin_m: maxAlong != null ? +(maxAlong - spec.edge).toFixed(2) : null,
        min_y_in_walk: ys.length ? Math.min.apply(null, ys) : null,
        isWalkable_false_at_player: local.filter((p) => p.wk === false).length,
        trace: local.slice(0, 40),
      });
    };
    await walkAt({ label: 'A: into south parapet (x -10)', band: 'B(-21.85,-4.3, 24.9..26.7)',
      from: [-10, 21], aim: [-10, 27], edge: 24.9, axis: 'z', secs: 5.5 });
    await walkAt({ label: 'B: into west garden wall (z 5)', band: 'B(-21.85,-20.15, -16.85..26.85)',
      from: [-18, 5], aim: [-22, 5], edge: 20.15, axis: 'x', secs: 5 });
    await walkAt({ label: 'C: CONTROL stair corridor (x 0)', band: 'the corridor the fix LEAVES open (|x| <= 4.3)',
      from: [0, 20], aim: [0, 27], edge: 24.9, axis: 'z', secs: 5.5 });
    const end = ctx.rec.offset();
    const ys = tr.map((t) => t.y);
    const gaps = ground.map((g) => g.gap).filter((v) => typeof v === 'number');
    const inside = (Array.isArray(census) ? census : []).filter((p) => !/CONTROL/.test(p.label));
    return {
      marks: { start: 0, end, still: Math.min(end - 1, (attempts[0] ? 5 : 4)) },
      notes: {
        band_census: census,
        census_points_inside_bands: inside.length,
        census_walkable_inside_bands: inside.filter((p) => p.isWalkable === true).length,
        census_control_walkable: (Array.isArray(census) ? census : []).filter((p) => /CONTROL/.test(p.label) && p.isWalkable === true).length,
        walks: attempts,
        walks_into_a_band: attempts.slice(0, 2).filter((a) => a.crossed_the_edge).length,
        control_reached: !!(attempts[2] && attempts[2].crossed_the_edge),
        trace_points: tr.length, trace: tr.slice(0, 120),
        player_y_min: ys.length ? Math.min.apply(null, ys) : null,
        player_y_max: ys.length ? Math.max.apply(null, ys) : null,
        deck: 1.45,
        sank_below_deck_samples: ys.filter((v) => v < 1.0).length,
        gap_to_floor_min: gaps.length ? +Math.min.apply(null, gaps).toFixed(3) : null,
        gap_to_floor_max: gaps.length ? +Math.max.apply(null, gaps).toFixed(3) : null,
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
    // §4's complaint is about SILHOUETTES, not about animation, so the beat censuses every rig the
    // game is holding (the hero, one alive mob per kind, every NPC) for the features that would tell
    // them apart: bbox height, mounted gear names, palette. "swing_happened" alone could be true on
    // a build where every humanoid is the same grey sack, which is precisely the complaint.
    const rosterIdle = await ctx.d.roster().catch(() => null);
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
        roster: rosterIdle && rosterIdle.err ? { err: rosterIdle.err, note: 'census threw' } : rosterIdle,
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

// MAIN-SIDE P1 (coordinator request, msg_3f983694a090): Defias double headwear.
// d0adb46 merged the Forma hood for defias_thug / garrick_padfoot but Enemy.ts still passes
// `bandana`, so Human.ts:146-148 draws the three procedural boxes UNDER the hood. Filmed on
// the shipping tree: a close head-on hold (the still), then five orbit stops and a strafe
// walk-past so the crown wrap at y1.73 is unambiguous rather than a single-frame artifact.
BEAT_DEFS.defias = {
  feature: 'main-side P1: Defias double headwear (procedural bandana under the Forma hood)',
  async prep(ctx) {
    let mob = await ctx.d.mobNear('defias_thug');
    if (!mob || !mob.found) mob = await ctx.d.mobNear('garrick_padfoot');
    if (!mob || !mob.found) return { mob, framed: false };
    // Runtime.ts:420 frame(id) orbits the follow-camera onto the mob; recorded rather than
    // assumed, because it returns false when the id cannot be resolved and a head-on close-up of
    // a mob that has turned away is worth nothing to a reader.
    const debugFrame = await ctx.d.frame(mob.id);
    // close head-on: player 1.3 m off its hip, camera pulled in and lifted over the shoulder
    await ctx.d.pose(mob.x + 1.3, mob.z + 0.5, mob.x, mob.z, 0.26, 1.9);
    await ctx.advance(12);
    return { mob, framed: true, head_at_prep: await ctx.d.mobHead(mob.kind),
      camera: (await ctx.d.state() || {}).camera };
  },
  async act(ctx) {
    const mob = (ctx.prepResult || {}).mob;
    const num2 = (v) => (typeof v === 'number' && isFinite(v) ? +v.toFixed(2) : null);
    if (!mob || !mob.found) return { marks: { start: 0, end: ctx.rec.offset() }, notes: { no_mob: true, mob } };
    const stops = [];
    const shoot = async (label, px, pz, pitch, dist) => {
      await ctx.d.pose(px, pz, mob.x, mob.z, pitch, dist);
      await ctx.advance(3, 10000);
      const head = await ctx.d.mobHead(mob.kind);
      const st = await ctx.d.state();
      const cam = st && st.camera;
      // where the HEAD actually lands on screen at this stop, so a frame can be pulled at
      // any named angle later (the pair's "exact same angle" card is then provable)
      const wy = await ctx.d.worldY(mob.x, mob.z);
      const hy = (wy && typeof wy.heightAt === 'number' ? wy.heightAt : 0) + 1.70;
      const hsp = await ctx.d.screenPos(mob.x, hy, mob.z);
      stops.push({ label, off: +ctx.rec.offset().toFixed(2), head_world_y: num2(hy),
        head_screen: hsp && hsp.inFront ? { x: Math.round(hsp.x), y: Math.round(hsp.y) } : null,
        player: { x: +(px).toFixed(1), z: +(pz).toFixed(1) },
        camera: cam ? { x: num2(cam.x), y: num2(cam.y), z: num2(cam.z), to_mob_m: num2(Math.hypot(cam.x - mob.x, cam.y - 1.7, cam.z - mob.z)) } : null,
        head });
    };
    // (1) the head-on close-up: this is the frame the still comes from
    await shoot('head-on close-up', mob.x + 1.3, mob.z + 0.5, 0.26, 1.9);
    const holdAt = ctx.rec.offset();
    await ctx.advance(6, 15000);
    await shoot('head-on hold', mob.x + 1.3, mob.z + 0.5, 0.26, 1.9);
    // (2) five orbit stops at 2.4 m so the crown wrap reads from several angles
    for (const deg of [60, 120, 180, 240, 300]) {
      const a = deg * Math.PI / 180;
      await shoot(`orbit ${deg}deg`, mob.x + Math.sin(a) * 2.4, mob.z + Math.cos(a) * 2.4, 0.22, 2.6);
      await ctx.advance(2, 8000);
    }
    // (3) strafe past it: parallax across the frame is what makes an overlapping
    //     crown-wrap-vs-hood read obvious rather than a single-angle illusion
    await ctx.d.pose(mob.x - 2.6, mob.z + 1.2, mob.x, mob.z, 0.22, 2.6);
    await ctx.advance(3, 10000);
    ctx.page.keyboard.down('KeyD');
    const t0 = Date.now(); const live = [];
    while ((Date.now() - t0) / 1000 < 3.5) { await ctx.advance(2, 6000); live.push({ off: +ctx.rec.offset().toFixed(2), head: await ctx.d.mobHead(mob.kind) }); }
    ctx.page.keyboard.up('KeyD');
    await ctx.advance(2);
    await shoot('after walk-past', mob.x + 0.4, mob.z - 2.8, 0.22, 2.6);
    const censuses = [].concat(stops.map((s) => s.head), live.map((l) => l.head)).filter((h) => h && h.found);
    const vOf = (h, k) => (h && typeof h[k] === 'number' ? h[k] : null);
    return {
      marks: { start: 0, end: ctx.rec.offset(), still: Math.min(ctx.rec.offset() - 1, holdAt),
        // the primary still gets a matching detail card on the head itself
        still_zoom: (stops[0] && stops[0].head_screen)
          ? { cx: stops[0].head_screen.x, cy: stops[0].head_screen.y, half: 110 } : null },
      // one card per stop, full frame + head crop, pulled from THIS take at each stop's own
      // timestamp — that is what makes "the same angle, before vs after" checkable
      angle_cards: stops.filter((s) => s.head_screen).map((s) => ({
        at: s.off, cx: s.head_screen.x, cy: s.head_screen.y, half: 110, label: s.label,
      })),
      notes: {
        subject: mob, why_this_take: 'head-on close-up, then 5 orbit stops and a strafe past; every stop re-runs the head census',
        how_it_is_measured: 'COLOUR, attributed PER MESH. A humanoid is one merged vertex-coloured geometry, so the bandana is counted as vertexes of the rig\'s OWN BODY geometry matching sRGBToLinear(kind red) x the three shades Human.ts:145-147 applies. '
          + 'The mounted Forma hood is authored from the SAME red (defias_bandana_hood.forma: RED = 0.659,0.196,0.196 = 0xa83232), so its red is reported separately and never enters the verdict; the hood itself is read as the NAMED child CharacterGear.ts:73 mounts (gear_bandana). '
          + 'A position window cannot be the verdict because neck/head/nose/eyes/HAIR live there too on a correct build.',
        discrimination_rule: censuses.length ? censuses[0].discrimination_rule : null,
        orbit_stops: stops, strafe_samples: live.slice(0, 14),
        samples_with_census: censuses.length,
        double_headwear_in_any_sample: censuses.some((h) => h.double_headwear),
        double_headwear_in_every_sample: censuses.length > 0 && censuses.every((h) => h.double_headwear),
        bandana_vertexes_on_body: censuses.map((h) => vOf(h, 'bandana_vertexes_colour_matched_on_body')),
        bandana_vertexes_head_window: censuses.map((h) => vOf(h, 'bandana_vertexes_colour_matched_in_head_window')),
        bandana_vertexes_crown_band: censuses.map((h) => vOf(h, 'bandana_vertexes_colour_matched_in_crown_band')),
        positive_control_body_vertexes_in_window: censuses.map((h) => vOf(h, 'positive_control_body_vertexes_in_head_window')),
        hood_red_vertexes_context: censuses.map((h) => vOf(h, 'gear_red_vertexes_expected_present')),
        colour_map_matched_on_body: censuses.map((h) => h.colour_map_matched_on_body),
        hood_child_present: censuses.map((h) => h.forma_hood_child_present),
        hood_child_names: censuses.length ? censuses[0].hood_child_names : null,
        gear_mesh_names: censuses.length ? (censuses[0].meshes || {}).gear_mesh_names : null,
        matched_vertexes_per_expected_triple: censuses.length ? censuses[0].matched_vertexes_per_expected_triple_body : null,
        body_head_window_colour_histogram_top10: censuses.length ? censuses[0].body_head_window_colour_histogram_top10 : null,
        matched_colour_examples: censuses.length ? censuses[0].matched_colour_examples_body : null,
        named_children_first_sample: censuses.length ? censuses[0].named_children : null,
        closest_camera_to_mob_m: Math.min.apply(null, stops.map((s) => s.camera && s.camera.to_mob_m).filter((v) => typeof v === 'number').concat([99])),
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
    // ---- the KILL: real input only (gm.killAll would make "the corpse said Empty" meaningless).
    //      The previous version of this loop held W for 14 s and bought ~25 damage with no corpse,
    //      because the game ALREADY walks the hero to the target (Combat.ts:406-416 AutoInteractFollow
    //      for d in (AUTO_RANGE*0.86, 30]) with auto-attack shipping ON: a held-W chase overshoots
    //      past the mob and keeps it OUT of AUTO_RANGE (5 m), so swings never land. The cadence is the
    //      game's too — swingDamage() is 9-13 at L1 (Combat.ts:446) on swingT's own timer, so a ~65 hp
    //      vermin needs tens of seconds of sustained range, not fourteen. Budget is 48 s; the encode
    //      window tail-anchors on the corpse work regardless. And a take that still produces no corpse
    //      is INCONCLUSIVE (harness) with ok=false, never a §1 verdict: the fake defect this beats is
    //      exactly the shape the combat lane posted about the GM seam — clicks on a living mob answer
    //      "You hit Kobold Vermin for 9", which a naive reader files as "loot clicks silently drop".
    const KILL_BUDGET_S = parseFloat(process.env.REC_KILL_BUDGET || '48') || 48;
    const k0 = Date.now();
    let dead = false, last = null, lowW = false, rounds = 0, abandoned = null;
    let lastClose = Date.now();
    const hpTrail = [], abandonedTargets = [];
    const releaseW = async () => { if (lowW) { ctx.page.keyboard.up('KeyW'); lowW = false; } };
    for (rounds = 1; rounds <= 4 && !dead; rounds++) {
      const t0 = await ctx.d.state();
      if (!t0 || !t0.target || !(t0.target.hp > 0)) {                 // pick a live target for this round
        const nx = await ctx.d.mobNear(rounds === 1 ? 'kobold' : 'kobold_vermin');
        if (!nx || !nx.found) break;
        targetId = nx.id; await ctx.d.aim(nx.x, nx.z); await ctx.advance(2, 6000);
        await ctx.page.keyboard.press('Tab'); await ctx.advance(2, 6000);
      } else targetId = t0.target.id;
      while ((Date.now() - k0) / 1000 < KILL_BUDGET_S) {
        const st = await ctx.d.state();
        const m = await ctx.d.mobById(targetId);
        if (m && m.found) last = m;
        let d = null;
        if (st && st.player && m && m.found) {
          d = Math.hypot(st.player.x - m.x, st.player.z - m.z);
          hpTrail.push({ off: +ctx.rec.offset().toFixed(1), hp: st.target ? st.target.hp : null, d: +d.toFixed(2) });
          // Face the target whenever it is not point-blank. W moves the hero where the CAMERA
          // points, so an unaimed chase runs in whatever direction the last frame left — which is
          // how the first fix ended up with a target at 83 m and hp 14, i.e. a nearly dead mob the
          // hero was walking away from.
          if (d > 3.4) await ctx.d.aim(m.x, m.z);
          if (d > 6.0 && !lowW) { ctx.page.keyboard.down('KeyW'); lowW = true; }   // out of follow range: walk
          else if (d <= 3.0 && lowW) await releaseW();                             // AutoInteractFollow owns the rest
          // Charge is the game's own gap-closer (Combat.ts:583 accepts d in (AUTO_RANGE*0.8, 18]).
          if (d > 4.2 && d <= 17) await ctx.page.keyboard.press('Digit1').catch(() => {});
          else if (st.combat && st.combat.fighting === false && st.target) await ctx.page.keyboard.press('Digit1').catch(() => {});
          if (d <= 9) lastClose = Date.now();
          // A leashed/terrified mob that outruns the follow system (which stops at 30 m) is not a
          // fight, it is a walk to the horizon: drop it and pick the nearest live mob instead.
          if (d > 12 && Date.now() - lastClose > 4000) { abandoned = targetId; break; }
        }
        if (m && m.found && m.alive === false) { dead = true; break; }
        if (m && m.found === false) { abandoned = targetId; break; }              // vanished: next round re-picks
        await ctx.advance(3, 6000);
      }
      await releaseW();
      if (abandoned) { abandonedTargets.push({ target: abandoned, at_off: +(ctx.rec.offset() || 0).toFixed(1) }); abandoned = null; lastClose = Date.now(); }
    }
    await releaseW();
    const killAt = ctx.rec.offset();
    const post = await ctx.d.state();
    const corpseRead = await ctx.d.mobById(targetId);
    const corpseConfirmed = !!(corpseRead && corpseRead.found && corpseRead.alive === false);
    notes.kill = {
      via: 'real auto-attack/heroic-strike input (no gm.killAll)', target_id: targetId,
      died: !!dead, corpse_confirmed: corpseConfirmed, fights_rounds: rounds,
      kill_budget_s: KILL_BUDGET_S, wall_s: +((Date.now() - k0) / 1000).toFixed(1),
      targets_dropped_as_unreachable: abandonedTargets,
      hp_trail_tail: hpTrail.slice(-20),
      damage_dealt_start: dmg0, damage_dealt_end: post && post.stats ? post.stats.damageDealt : null,
      real_damage_applied: !!(dmg0 != null && post && post.stats && post.stats.damageDealt > dmg0),
      last_mob_read: last, kills_stat: post && post.stats ? post.stats.kills : null,
    };
    const corpsePos = await ctx.d.mobById(targetId);
    // ---- §1's actual complaint is VISUAL ("no tell that a corpse can be looted"), so the tell is
    //      sampled at three moments in the same take: fresh corpse, immediately before the first
    //      click, and after that corpse has been emptied. A pre-fix build reads seam absent and
    //      zero glimmers, which is the before-side finding rather than a probe failure.
    const briefTell = (t) => (t ? { seam_present: t.seam_present, seam_ids: t.seam_ids,
      glimmer_count: t.glimmer_count, additive_basic_meshes: t.additive_basic_meshes,
      additive_colors: t.additive_colors, glimmers: (t.glimmers || []).slice(0, 4), err: t.err || null } : null);
    const tellAfterKill = briefTell(await ctx.d.lootTell().catch(() => null));
    let tellBeforeFirst = null, tellAfterFirstLoot = null;
    // ---- 3 CONSECUTIVE loot attempts in the same take, each bounds-checked — but ONLY against a
    //      corpse the game agrees is dead. Without this gate a failed kill quietly becomes "clicked a
    //      living mob three times", and living mobs answer with combat text, so the row would read as
    //      the very defect it is meant to measure. corpse_confirmed is in the summary for this reason.
    const attempts = [];
    let blocker = null;
    if (!corpseConfirmed) blocker = 'NO CORPSE (harness): real input produced no corpse inside '
      + KILL_BUDGET_S + ' s, so no loot click was attempted and this take carries NO §1 verdict '
      + '(not NOT FIXED either)';
    for (let i = 1; corpseConfirmed && i <= 3; i++) {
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
        if (i === 1) tellBeforeFirst = briefTell(await ctx.d.lootTell().catch(() => null));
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
      if (opened) {
        await ctx.page.evaluate(() => { try { window.__game.loot.closeLoot(); } catch (e) { const w = document.querySelector('#loot-window'); if (w) w.classList.add('hidden'); } }).catch(() => {});
        await ctx.advance(3);
        if (i === 1) tellAfterFirstLoot = briefTell(await ctx.d.lootTell().catch(() => null));
      }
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
    notes.loot_tell = {
      after_kill: tellAfterKill, before_first_click: tellBeforeFirst, after_first_loot: tellAfterFirstLoot,
      seam_present: !!(tellAfterKill && tellAfterKill.seam_present),
      glimmer_count_fresh_corpse: tellAfterKill ? tellAfterKill.glimmer_count : null,
      glimmer_count_after_emptying: tellAfterFirstLoot ? tellAfterFirstLoot.glimmer_count : null,
      tell_removed_when_looted: !!(tellBeforeFirst && tellAfterFirstLoot
        && tellAfterFirstLoot.glimmer_count < tellBeforeFirst.glimmer_count),
      expectation: 'LootSystem (fix-loot-quests-mine 2733e37/9b07896): one OctahedronGeometry(1,0) mesh per unlooted corpse within 16 m, MeshBasicMaterial 0xffe08a transparent opacity 0.9 AdditiveBlending depthWrite false; LootSystem.loitableCorpses() is the seam',
      rule: '§1 is FIXED when a fresh corpse has a glimmer the camera can see (glimmer_count > 0 with a projected screen position) AND emptying it removes that tell, with every in-bounds click answered. A build with no seam and no glimmers is the BEFORE state: clickable-or-not with no visual tell, which is what the backlog complained about.',
    };
    notes.control_e_key = { route: 'KeyE → Combat.interactNearest', visible: !!(eKey && eKey.visible), window: eKey };
    if (blocker) notes.verdict_blocker = blocker;
    notes.summary = {
      corpse_confirmed: corpseConfirmed,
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
      notes, blocker: blocker,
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
      '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--mute-audio',
      // the audio tap needs the AudioContext to reach 'running' without a real gesture
      '--autoplay-policy=no-user-gesture-required'],
  });
  const context = await browser.newContext({ viewport: { width: W, height: H } });
  await context.addInitScript(INIT_COUNTERS);
  await context.addInitScript(INIT_AUDIO_TAP);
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
    // which commit of THIS driver filmed the row, so a pair can be checked for having been
    // filmed by the same measurement code, not just the same game
    driver_rev: process.env.REC_DRIVER_SHA || null,
    // qa-fleet/1: rows are comparable only inside one protocol version, and lifetimes only inside
    // one boot class, so both travel with the data instead of living in a footnote
    protocol: PROTOCOL,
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
      ctx.prepResult = out.prep;                       // beats may need what prep discovered (e.g. which mob id)
      const rec = await startRec(page, context, name);
      ctx.rec = rec; out.rec = rec;
      // Master-bus recorder running alongside the screencast. CDP screencast is video-only,
      // so a real soundtrack has to come from the page (INIT_AUDIO_TAP). Fail-open: no tap
      // on a pre-audio build, and the row then says so.
      const aStat = await d.audioStatus().catch(() => null);
      const aStart = (aStat && aStat.stream) ? await d.audioStart().catch((e) => ({ ok: false, reason: String(e).slice(0, 90) }))
        : { ok: false, reason: 'no tapped master bus at beat start (no AudioContext connected to a destination)' };
      rec.audioStartWallMs = Date.now();
      out.audio_capture = { tap: aStat, recorder_start: aStart };
      const res = await def.act(ctx);
      // ── pad the take up to the lane's floor, and SAY so. advance() is frame-counted, so on a
      //    host that renders fast a beat can finish every one of its real actions in ~3 s of wall
      //    time and then fail the 8 s duration floor. That is an artifact of the instrument's clock,
      //    not of the game, so it is fixed here rather than by inflating each beat's budgets — and
      //    it is stamped: notes.pad_s is the number of seconds of running game added AFTER the
      //    beat's own actions, and marks.end moves to the padded span so the trim uses it.
      const padStart = ctx.rec.offset();
      let padTries = 0;
      while (ctx.rec.offset() < MIN_S + 2 && padTries++ < 30) await advance(8, 5000);
      const padS = +(ctx.rec.offset() - padStart).toFixed(2);
      if (padS > 0.2) {
        res.notes = res.notes || {};
        res.notes.pad_s = padS;
        res.marks = res.marks || {};
        res.marks.end = +ctx.rec.offset().toFixed(2);
        if (typeof res.marks.still === 'number' && res.marks.still >= res.marks.end - 0.6) {
          res.marks.still = +(res.marks.end - 1).toFixed(2);
        }
      }
      out.pad_s = padS > 0.2 ? padS : 0;
      out.audio_level_at_end = await d.audioRms().catch(() => null);
      out.audio_build = await d.audio().catch(() => null);
      out.notes = res.notes || {};
      if (res.blocker) out.blocker = res.blocker;        // a beat that could not measure says so
      out.marks = { start: +(res.marks.start || 0).toFixed(2), end: +(res.marks.end || 0).toFixed(2), still: +(res.marks.still || 0).toFixed(2) };
      out.raf_stalls = advance.stalls.slice(stallBase);
      const cap = await stopRec(rec);
      // stop the master-bus recorder at the same instant the screencast stops, and write the
      // track where encodeBeat looks for it (OUT/audio/<beat>.<ext>)
      try {
        const aStop = await d.audioStop().catch((e) => ({ ok: false, reason: String(e).slice(0, 90) }));
        out.audio_capture = out.audio_capture || {};
        out.audio_capture.sync_offset_ms = (typeof rec.audioStartWallMs === 'number' && rec.walls.length)
          ? Math.round(rec.audioStartWallMs - rec.walls[0] * 1000) : null;
        if (aStop && aStop.ok && aStop.b64) {
          const ext = /ogg/.test(aStop.mime || '') ? 'ogg' : 'webm';
          const adir = path.join(OUT, 'audio');
          fs.mkdirSync(adir, { recursive: true });
          fs.writeFileSync(path.join(adir, `${name}.${ext}`), Buffer.from(aStop.b64, 'base64'));
          out.audio_capture.recorder_stop = { ok: true, bytes: aStop.bytes, mime: aStop.mime,
            record_s: aStop.record_s, file: `audio/${name}.${ext}` };
        } else {
          out.audio_capture.recorder_stop = aStop || { ok: false, reason: 'audioStop returned nothing' };
        }
        out.audio_level_final = await d.audioRms().catch(() => null);
      } catch (e) { out.audio_capture = Object.assign(out.audio_capture || {}, { audio_stop_error: String(e).slice(0, 120) }); }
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
            faststart: hasFaststart(enc.video_path),
          };
          out.ok = !!(out.verify.duration_s >= MIN_S * 0.6 && out.verify.size_bytes < MAX_MB * 1024 * 1024
            && out.verify.codec === 'h264' && out.verify.pix_fmt === 'yuv420p'
             && out.verify.faststart === true);
           if (out.verify.faststart !== true) out.faststart_error = 'moov atom is not before mdat';
           if (out.blocker) { out.ok = false; }          // a green encode of an unmeasurable take is not a pass
          out.audio_stream = as[0] ? {
            codec_name: as[0].codec_name || null, sample_rate: as[0].sample_rate || null,
            channels: as[0].channels || null, channel_layout: as[0].channel_layout || null,
            bit_rate_bps: as[0].bit_rate ? +as[0].bit_rate : null, duration_s: as[0].duration ? +parseFloat(as[0].duration).toFixed(2) : null,
          } : null;
          out.audio_level = as.length ? audioLevelOf(enc.video_path) : null;
          // The row's audio cell, three honest states — and the level number decides
          // 'present' from 'a silent carrier', which the contract forbids shipping.
          if (as.length) {
            const lvl = out.audio_level || {};
            out.audio = `present (${out.audio_stream.codec_name} ${out.audio_stream.sample_rate} Hz ${out.audio_stream.channels}ch, `
              + `mean ${lvl.mean_db == null ? '?' : lvl.mean_db + ' dB'} / max ${lvl.max_db == null ? '?' : lvl.max_db + ' dB'}`
              + (lvl.silent_carrier ? ', SILENT CARRIER' : '') + `, muxed from ${enc.audio_track})`;
            if (lvl.silent_carrier) out.audio_warning = 'a track was muxed but it carries no signal';
          } else if (out.audio_build && out.audio_build.present) {
            out.audio = 'none (this build HAS an AudioEngine but the capture produced no track — see audio_capture)';
          } else if (enc.audio_track) {
            out.audio = `none (a track existed at ${enc.audio_track} but the encode did not mux one)`;
          } else {
            out.audio = 'none (lane not landed)';
          }
          // contact sheet + still FROM the mp4
          const sheet = contactSheet(name, enc.video_path, `${name} — ${def.feature} (${out.verify.duration_s}s @ ${fps} fps)`);
          out.sheet = sheet;
          const rawStill = out.marks.still - ws;
          const durV = out.verify.duration_s || (we - ws);
          const stillAt = (rawStill < 0.2 || rawStill > durV - 0.3) ? +(durV * 0.5).toFixed(2) : rawStill;
          if (stillAt !== rawStill) out.still_note = `marks.still (${out.marks.still}s) fell outside the encoded window → mid-clip frame used`;
          out.still = stillFromVideo(name, enc.video_path, Math.max(0, Math.min(durV - 0.3, stillAt)));
          // a beat that knows the defect is small on screen can ask for a matching detail
          // card — cropped out of the SAME encoded frame at the SAME timestamp, never a
          // separate screenshot run.
          if (out.still && out.still.ok && out.marks && out.marks.still_zoom) {
            const z = out.marks.still_zoom;
            if (typeof z.cx === 'number' && typeof z.cy === 'number') {
              out.zoom = zoomFromVideo(name, enc.video_path, Math.max(0, Math.min(durV - 0.3, stillAt)),
                z.cx, z.cy, z.half || 130);
            }
          }
          // every angle the beat stopped at gets its own card (full + crop) at ITS OWN
          // timestamp, so a pair can be compared angle by angle instead of frame by hope
          if (Array.isArray(res.angle_cards) && res.angle_cards.length) {
            out.angle_cards = angleCards(name, enc.video_path, ws, res.angle_cards);
          }
          out.ok = !!(out.ok && sheet.ok);
          fs.rmSync(rec.dir, { recursive: true, force: true });      // frames are NOT evidence
          out.frames_retained = false;
        } else {
          fs.rmSync(rec.dir, { recursive: true, force: true });
        }
      }
      out.beat_wall_s = +((Date.now() - bStart) / 1000).toFixed(1);
      fs.writeFileSync(path.join(OUT, `beat_${name}.json`), JSON.stringify({ beat: name, build: ready.build, url: URL_, out }, (k, v) => (k === "rec" ? undefined : v), 2));
      if (out.ok) anyOk++;
    } catch (e) {
      out.ok = false; out.error = String((e && e.stack) || e).slice(0, 400);
      out.raf_stalls = advance.stalls.slice(stallBase);
      out.beat_wall_s = +((Date.now() - bStart) / 1000).toFixed(1);
      try { if (out.rec) { const capd = await stopRec(out.rec); out.capture = captureFps(capd); fs.rmSync(capd.dir, { recursive: true, force: true }); } } catch (e2) { /* gone */ }
      delete out.rec;
      try { fs.writeFileSync(path.join(OUT, `beat_${name}.json`), JSON.stringify({ beat: name, build: ready.build, url: URL_, out }, (k, v) => (k === "rec" ? undefined : v), 2)); } catch (e3) { /* telemetry.json still has it */ }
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
