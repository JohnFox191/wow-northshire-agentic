// video_quest_dialogue.cjs — HERO VIDEO SHOT 2: the quest-giver beat, on tape.
// ---------------------------------------------------------------------------
// What it does, in order, with real inputs only:
//   1. boot → dismiss the parchment card → wait for state().phase === 'play'
//   2. read Deputy Willem's LIVE position out of __WOW_DEBUG__.state().npcs
//      (src/data/npcs.ts puts him at ABBEY.gate + (2.5,-3) ≈ (2.5,25); the data
//      value is only a fallback if the roster cannot be read)
//   3. THE WALK IS IN THE SHOT: the CDP screencast is already rolling when a real
//      held W closes the gap (aim assist only sets the yaw, exactly like the
//      shipped aimAt helper a playtester would use). If SwiftShader frame rates
//      stop the walk short, a debug teleport finishes the approach and is logged
//      in debug_assist — never silently.
//   4. talk to him the player's way: world click on his model (Combat's click
//      router → NpcSystem.interact), then the real E key, then gm.interactNpc as
//      the last resort. The dialogue window is scraped from #dialogue DOM.
//   5. click the quest row (.dq) and the stone Accept button (.stone-btn.accept)
//      with real mouse clicks → the bus must emit interact.npc + quest.accepted,
//      and the tracker DOM must name Marshal McBride.
//   6. capture window 20-30 s (VID_REC_S, default 24, clamped) covering walk →
//      dialogue → accept → a closing slow pan back to the Abbey, then encodes
//      INSIDE the sandbox exactly like video_spawn_vista.cjs:
//        ffmpeg -y -framerate <real captured fps> -i frames/frame_%04d.jpg \
//               -c:v libx264 -crf 28 -pix_fmt yuv420p -movflags +faststart \
//               -t 35 quest_dialogue.mp4
//      (crf bumped to 31/34/37 only if it would bust 14 MB) plus a 4×3
//      contact_sheet.jpg via montage/magick/convert.
//   7. three key stills (willem_approach / willem_dialogue / quest_accepted) and
//      two hero FRAMES copied straight out of the screencast at the dialogue-open
//      and quest-accepted wall stamps.
//
// Contract: node video_quest_dialogue.cjs <URL> <OUT_DIR>
//   → stdout is ONE JSON line {ok, video_path, video_bytes, frames_count,
//     contact_sheet_path, duration_s, fps_capture, dialogue, quest_accepted_event…};
//     exit 0/1. Full detail in OUT_DIR/telemetry.json.
//
// Tunables: VID_REC_S 24 (clamped 20..30) · VID_EVERY_NTH 2 · VID_JPEG_Q 70 ·
//           VID_MAX_FRAMES 420 · VID_CRF 28 · VID_MAX_MB 14 · VID_CAP_S 35 ·
//           NPC_ID willem · QUEST_ID a_threat_within · WALK_S 14 · WARMUP 2500
// ---------------------------------------------------------------------------
'use strict';
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

/* ══════════ SELF-CONTAINED HELPERS (the sandbox ships exactly ONE file) ══════════ */
function loadPlaywright() {
  for (const m of ['playwright-core', '/app/node_modules/playwright-core', '/usr/local/lib/node_modules/playwright-core']) {
    try { return require(m); } catch (e) { /* next candidate */ }
  }
  throw new Error('playwright-core not resolvable (tried bare, /app/node_modules, global)');
}
const { chromium } = loadPlaywright();

const URL_ = process.argv[2] || 'http://127.0.0.1:4173/';
const OUT = process.argv[3] || '/app/artifacts';
const SCENARIO = 'video_quest_dialogue';
fs.mkdirSync(OUT, { recursive: true });

const W = 1280, H = 720;
const ARGS = ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--mute-audio'];
const WARMUP = parseInt(process.env.WARMUP || '2500', 10) || 2500;
const READY_MS = parseInt(process.env.VID_READY_MS || '60000', 10) || 60000;
// the brief asks for 20-30 s of capture — clamp whatever is injected
const REC_S = Math.max(20, Math.min(30, parseFloat(process.env.VID_REC_S || '24') || 24));
const EVERY = parseInt(process.env.VID_EVERY_NTH || '2', 10) || 2;
const JPEG_Q = parseInt(process.env.VID_JPEG_Q || '70', 10) || 70;
const MAX_FRAMES = parseInt(process.env.VID_MAX_FRAMES || '420', 10) || 420;
const CRF = parseInt(process.env.VID_CRF || '28', 10) || 28;
const MAX_MB = parseFloat(process.env.VID_MAX_MB || '14') || 14;
const VID_CAP_S = parseFloat(process.env.VID_CAP_S || '35') || 35;
const VIDEO = process.env.VID_NAME || 'quest_dialogue.mp4';
const SHEET = process.env.VID_SHEET || 'contact_sheet.jpg';
const FRAMES = path.join(OUT, 'frames');
const NPC_ID = process.env.NPC_ID || 'willem';
const QUEST_ID = process.env.QUEST_ID || 'a_threat_within';
const WALK_S = parseFloat(process.env.WALK_S || '14') || 14;
const STAND_R = parseFloat(process.env.STAND_R || '3.2') || 3.2;
// src/data/npcs.ts: willem = ABBEY.gate(0,28) + (2.5,-3). Only used if the live
// roster cannot be read — a moved NPC must not break the shot.
const FALLBACK = { willem: { x: 2.5, z: 25 } };
const ABBEY_TOWER = [0, -2];
const BUS_EVENTS = ['interact.npc', 'quest.accepted', 'quest.progress', 'quest.completed', 'quest.turnin',
  'chat', 'xp.gained', 'levelup', 'loot.acquired', 'money.gained', 'ui.toggle', 'sfx'];

const num = (v) => (typeof v === 'number' && isFinite(v) ? Math.round(v * 100) / 100 : null);
async function safeEval(page, fn, arg) {
  try { return await page.evaluate(fn, arg); } catch (e) { return { __eval_error: String(e).slice(0, 200) }; }
}
const isErr = (v) => v && typeof v === 'object' && v.__eval_error;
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

const INIT_COUNTERS = () => {
  window.__qaFrames = 0;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf((t) => { window.__qaFrames++; cb(t); });
};

async function launch() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_BIN || '/usr/bin/chromium', headless: true, args: ARGS,
  });
  const context = await browser.newContext({ viewport: { width: W, height: H } });
  await context.addInitScript(INIT_COUNTERS);
  const page = await context.newPage();
  const errors = { page: [], console: [] };
  page.on('pageerror', (e) => errors.page.push(String((e && e.stack) || e).split('\n').slice(0, 3).join(' | ')));
  page.on('console', (m) => { if (m.type() === 'error') errors.console.push(String(m.text()).slice(0, 300)); });
  return { browser, context, page, errors };
}
async function waitReady(page, timeout = 45000) {
  const r = { game: false, bus: false, debug: false, version: null, waited_ms: 0 };
  const t0 = Date.now();
  try { await page.waitForFunction(() => !!(window.__game && window.__game.bus), null, { timeout }); r.game = true; r.bus = true; }
  catch (e) { r.game_error = String(e).slice(0, 160); }
  try { await page.waitForFunction(() => !!(window.__WOW_DEBUG__ && window.__WOW_DEBUG__.state), null, { timeout: 15000 }); r.debug = true; }
  catch (e) { r.debug_error = String(e).slice(0, 160); }
  const v = await safeEval(page, () => (window.__northshire && window.__northshire.version) || null);
  if (!isErr(v)) r.version = v;
  r.waited_ms = Date.now() - t0;
  return r;
}
async function dismissCard(page) {
  const r = { present: null, method: null };
  const p = await safeEval(page, () => {
    const c = document.getElementById('boot-card');
    return !!c && !c.classList.contains('done');
  });
  if (!isErr(p)) r.present = p;
  try {
    const btn = await page.$('#boot-card .boot-go');
    if (btn) { await btn.click({ timeout: 4000 }); r.method = 'boot-go'; }
  } catch (e) { r.boot_go_error = String(e).slice(0, 160); }
  if (!r.method) { await page.mouse.click(640, 360); r.method = 'canvas-center'; }
  return r;
}
async function waitForPlay(page, timeout) {
  const r = { phase: null, play: false };
  try {
    await page.waitForFunction(() => {
      const d = window.__WOW_DEBUG__;
      if (!d || !d.state) return true;
      const s = d.state();
      return !!s && s.phase !== 'boot';
    }, null, { timeout: timeout || 20000 });
    r.play = true;
  } catch (e) { r.phase_error = String(e).slice(0, 160); }
  const s = await safeEval(page, () => (window.__WOW_DEBUG__ && window.__WOW_DEBUG__.state().phase) || null);
  if (!isErr(s)) r.phase = s;
  return r;
}
async function busTap(page, events) {
  return page.evaluate((evs) => {
    const g = window.__game;
    if (!g || !g.bus || typeof g.bus.on !== 'function') return false;
    if (window.__qaBusTap) return true;
    const rec = { t0: performance.now(), counts: {}, rows: {} };
    const n = (v) => (typeof v === 'number' && isFinite(v) ? Math.round(v * 100) / 100 : null);
    const sane = (p) => {
      const o = { t: Math.round(performance.now() - rec.t0) };
      if (!p || typeof p !== 'object') return o;
      const put = (k) => { const v = p[k]; if (typeof v === 'number' || typeof v === 'boolean') o[k] = typeof v === 'number' ? n(v) : v; else if (typeof v === 'string') o[k] = v.slice(0, 200); };
      ['quest', 'npcId', 'internal', 'title', 'status', 'objective', 'text', 'channel', 'line', 'amount', 'total', 'copper', 'kind', 'count'].forEach(put);
      if (p.pos && typeof p.pos.x === 'number') { o.x = n(p.pos.x); o.z = n(p.pos.z); }
      if (p.item && typeof p.item === 'object') { o.item = p.item.id || p.item.name; }
      return o;
    };
    for (const name of evs) {
      g.bus.on(name, (p) => {
        rec.counts[name] = (rec.counts[name] || 0) + 1;
        const rows = rec.rows[name] || (rec.rows[name] = []);
        if (rows.length < 300) rows.push(sane(p));
      });
    }
    window.__qaBus = rec; window.__qaBusTap = true;
    return true;
  }, events);
}
const readBus = (page) => safeEval(page, () => (window.__qaBus
  ? { counts: window.__qaBus.counts, rows: window.__qaBus.rows, ms: Math.round(performance.now() - window.__qaBus.t0) }
  : null));
/* ── in-page scrapers (defined here so both Node and the page see one source) ── */
const NPC_POS = (id) => {
  const d = window.__WOW_DEBUG__;
  if (!d || typeof d.state !== 'function') return null;
  const n = (d.state().npcs || []).find((x) => x.id === id);
  return n ? { id: n.id, name: n.name, x: n.x, z: n.z, dist: n.dist } : null;
};
const PLAYER = () => {
  const d = window.__WOW_DEBUG__;
  if (!d || typeof d.player !== 'function') return null;
  const p = d.player();
  return { x: p.x, z: p.z, y: p.y, yaw: p.yaw, anim: p.anim, moving: p.moving, hp: p.hp, level: p.level, xp: p.xp };
};
const STAND_POINT = (a) => {
  const p = window.__WOW_DEBUG__.player();
  let dx = p.x - a.x, dz = p.z - a.z;
  let d = Math.hypot(dx, dz);
  if (!isFinite(d) || d < 0.5) { dx = 0; dz = 1; d = 1; }        // never stand inside him
  return { x: +(a.x + (dx / d) * a.r).toFixed(2), z: +(a.z + (dz / d) * a.r).toFixed(2) };
};
/** Everything the QA gate reads off the dialogue window (#dialogue DOM). */
const DLG = () => {
  const el = document.getElementById('dialogue');
  if (!el) return { present: false, visible: false };
  const q = (sel) => { const x = el.querySelector(sel); return x ? (x.textContent || '').trim() : ''; };
  const hidden = el.classList.contains('hidden');
  const r = el.getBoundingClientRect();
  return {
    present: true, hidden,
    visible: !hidden && r.width > 20 && r.height > 20,
    npc_name: q('.dlg-name'), npc_title: q('.dlg-title'), quest_title: q('.dlg-qtitle'),
    body: (el.querySelector('.dlg-text') ? (el.querySelector('.dlg-text').textContent || '') : '').replace(/\s+/g, ' ').trim().slice(0, 700),
    rows: Array.from(el.querySelectorAll('.dq')).map((row) => ({
      kind: /offer/.test(row.className) ? 'offer' : /turnin/.test(row.className) ? 'turnin' : 'progress',
      title: (row.querySelector('.dq-title') ? row.querySelector('.dq-title').textContent : '').trim(),
    })),
    objectives: Array.from(el.querySelectorAll('.qd-obj')).map((x) => (x.textContent || '').trim()),
    buttons: Array.from(el.querySelectorAll('.stone-btn')).map((b) => (b.textContent || '').trim()),
    has_accept: !!el.querySelector('.stone-btn.accept'),
    has_complete: !!el.querySelector('.stone-btn.complete'),
  };
};
const TRACKER = () => {
  const el = document.getElementById('quest-tracker');
  return el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : null;
};
const QUESTS = () => {
  const d = window.__WOW_DEBUG__;
  if (!d || !d.state) return null;
  return (d.state().quests || []).map((q) => ({ internal: q.internal, status: q.status, title: q.title }));
};
async function snap(page, name) {
  const file = path.join(OUT, `${name}.jpg`);
  const r = { file: `${name}.jpg`, exists: false };
  try {
    await page.screenshot({ path: file, type: 'jpeg', quality: 90 });
    r.exists = fs.existsSync(file);
    if (r.exists) r.bytes = fs.statSync(file).size;
    r.pixels = pixelStats(pickImBin(), file);
  } catch (e) { r.error = String(e).slice(0, 160); }
  return r;
}

/* ══════════════ VIDEO HELPERS (canonical copy — keep the video_*.cjs in sync) ══════════════ */
async function startRec(page, context) {
  fs.rmSync(FRAMES, { recursive: true, force: true });
  fs.mkdirSync(FRAMES, { recursive: true });
  const session = await context.newCDPSession(page);
  const rec = { session, n: 0, files: [], pts: [], walls: [], write_errors: [], t0_wall: Date.now() / 1000, stopped: 0, dropped: 0 };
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
  rec.wall_s = Date.now() / 1000 - rec.t0_wall;
  return rec;
}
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
function frameAtWall(rec, wallSeconds) {
  if (!rec.walls.length) return null;
  let best = 0, bd = Infinity;
  for (let i = 0; i < rec.walls.length; i++) { const d = Math.abs(rec.walls[i] - wallSeconds); if (d < bd) { bd = d; best = i; } }
  return { index: best + 1, file: rec.files[best], dt_ms: Math.round(bd * 1000) };
}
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
function contactSheet(title) {
  const bin = pickMontageBin();
  const all = fs.existsSync(FRAMES) ? fs.readdirSync(FRAMES).filter((f) => /^frame_\d{4}\.jpg$/.test(f)).sort() : [];
  if (!all.length) return { ok: false, skipped: 'no frames captured', contact_sheet_path: null };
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
        return { ok: true, bin, contact_sheet_path: out, bytes: fs.statSync(out).size, tiles: N, source_frames: all.length, titled: cmd.includes('-title '), font: font || null, tile };
      }
    } catch (e) { /* next font / binary / title variant */ }
  }
  return { ok: false, skipped: 'ImageMagick montage failed / not installed', contact_sheet_path: null, picks: picks.length };
}
function nameFrame(file, name) {
  const out = path.join(OUT, `${name}.jpg`);
  try { return { file: `${name}.jpg`, bytes: (fs.copyFileSync(file, out), fs.statSync(out).size), source_frame: path.basename(file), evidence: 'captured_screencast_frame' }; }
  catch (e) { return { file: `${name}.jpg`, error: String(e).slice(0, 120) }; }
}
/** Anti-frozen-canvas check: pixel difference across evenly spaced captured frames. */
function motionScore() {
  const im = pickImBin();
  const all = fs.existsSync(FRAMES) ? fs.readdirSync(FRAMES).filter((f) => /^frame_\d{4}\.jpg$/.test(f)).sort() : [];
  if (!im || all.length < 3) return { ok: false, skipped: all.length < 3 ? 'fewer than 3 frames' : 'ImageMagick missing', pairs: [] };
  const idx = [0, 1, 2, 3].map((k) => Math.round(k * (all.length - 1) / 3)).filter((v, i, a) => a.indexOf(v) === i);
  const pairs = [];
  for (let i = 1; i < idx.length; i++) {
    const a = path.join(FRAMES, all[idx[i - 1]]), b = path.join(FRAMES, all[idx[i]]);
    try {
      const r = execSync(`${im} ${JSON.stringify(a)} ${JSON.stringify(b)} -compose difference -composite -colorspace Gray -format "%[fx:mean] %[fx:maxima]" info:`)
        .toString().trim().split(/\s+/).map((x) => parseFloat(x) || 0);
      pairs.push({ from: all[idx[i - 1]], to: all[idx[i]], mean_diff: Math.round(r[0] * 1e5) / 1e5, max_diff: Math.round(r[1] * 1e5) / 1e5 });
    } catch (e) { pairs.push({ from: all[idx[i - 1]], to: all[idx[i]], error: String(e).slice(0, 100) }); }
  }
  const good = pairs.filter((p) => typeof p.mean_diff === 'number');
  const best = good.length ? Math.max(...good.map((p) => p.mean_diff)) : null;
  return { ok: best !== null && best > 0.002, pairs, motion_mean_diff_max: best === null ? null : Math.round(best * 1e5) / 1e5, pairs_used: good.length };
}
function finishVideo(s) {
  try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(s, null, 2)); } catch (e) { /* telemetry is best-effort */ }
  console.log(JSON.stringify(s));
  process.exit(s.ok ? 0 : 1);
}

/* ══════════════════════════════ THE DRIVE ══════════════════════════════ */
(async () => {
  const t0 = Date.now();
  if (!hasBin('ffmpeg')) console.error('[video_quest_dialogue] WARN no ffmpeg in this sandbox — frames + telemetry only');
  const { browser, context, page, errors } = await launch();
  const drive = [];
  const assist = [];
  const step = (what, ok, info) => drive.push(Object.assign({ what, ok: !!ok }, info === undefined ? {} : { info }));
  const useAssist = (what) => assist.push(what);
  const shots = [];
  const hero = [];
  let fatal = null, rec = null, cap = null;

  const aim = async (x, z) => { await safeEval(page, (a) => { try { window.__WOW_DEBUG__.aimAt(a[0], a[1]); } catch (e) { /* no surface */ } }, [x, z]); };
  const tele = async (x, z) => { await safeEval(page, (a) => { try { window.__WOW_DEBUG__.teleport(a[0], a[1]); } catch (e) { /* no surface */ } }, [x, z]); };
  const dlgWait = async (ms) => {
    const until = Date.now() + ms;
    let d = null;
    do {
      d = await safeEval(page, DLG);
      if (!isErr(d) && d && d.visible) return d;
      await page.waitForTimeout(200);
    } while (Date.now() < until);
    return d;
  };

  try {
    await page.goto(URL_, { waitUntil: 'networkidle', timeout: 60000 });
    await page.waitForTimeout(WARMUP);
    const ready = await waitReady(page);
    const card = await dismissCard(page);
    await page.waitForTimeout(700);
    const phase = await waitForPlay(page, READY_MS);
    let tapped = null;
    if (ready.bus) { try { tapped = await busTap(page, BUS_EVENTS); } catch (e) { tapped = String(e).slice(0, 160); } }
    step('boot_to_play', phase.play, { ready, card, phase, bus_tapped: tapped });

    const questsBefore = await safeEval(page, QUESTS);
    let willem = await safeEval(page, NPC_POS, NPC_ID);
    if (isErr(willem) || !willem) {
      willem = Object.assign({ id: NPC_ID, fallback: true }, FALLBACK[NPC_ID] || { x: 0, z: 28 });
      useAssist(`NPC roster unreadable — assumed Willem at data/npcs.ts gate position (${willem.x},${willem.z})`);
    }
    step('locate_npc', !willem.fallback, willem);

    // ══════════ THE SHOT (the screencast rolls from the walk onward) ══════════
    rec = await startRec(page, context);
    const mark0 = await safeEval(page, () => ({ f: window.__qaFrames || 0, t: performance.now() }));
    const tRec = Date.now();

    // ── beat 1: walk to Willem for real (aimAt only sets yaw; W is the shipped key)
    const p0 = await safeEval(page, PLAYER);
    const distOf = (p) => (p ? Math.hypot(p.x - willem.x, p.z - willem.z) : null);
    let dist = distOf(p0);
    let walk = { method: 'walk', from: p0 ? { x: p0.x, z: p0.z } : null };
    if (dist === null || dist > STAND_R + 0.6) {
      useAssist(`aimAt(${willem.x},${willem.z}) — sets the follow-cam yaw so held W walks at Willem`);
      await aim(willem.x, willem.z);
      await page.keyboard.down('KeyW');
      const until = Date.now() + Math.min(WALK_S * 1000, REC_S * 1000 * 0.42);
      while (Date.now() < until) {
        await page.waitForTimeout(600);
        dist = distOf(await safeEval(page, PLAYER));
        if (dist === null || dist <= STAND_R) break;
      }
      await page.keyboard.up('KeyW');
      await page.waitForTimeout(500);
      const p1 = await safeEval(page, PLAYER);
      walk = Object.assign(walk, {
        to: p1 ? { x: p1.x, z: p1.z } : null,
        moved_m: p1 ? Math.round(Math.hypot(p1.x - p0.x, p1.z - p0.z) * 100) / 100 : null,
        dist_to_npc_after_walk: dist === null ? null : Math.round(dist * 10) / 10,
      });
      if (dist === null || dist > STAND_R) {
        const sp = await safeEval(page, STAND_POINT, { x: willem.x, z: willem.z, r: STAND_R });
        if (!isErr(sp) && sp) {
          useAssist(`teleport(${sp.x},${sp.z}) — held W did not close the ${dist === null ? '?' : Math.round(dist)} m gap inside the capture budget at SwiftShader frame rates`);
          await tele(sp.x, sp.z);
        }
        walk.method = 'walk_then_debug_teleport';
        walk.stood_at = isErr(sp) ? null : sp;
      }
    } else {
      walk = { method: 'already_in_range', dist_m: dist === null ? null : Math.round(dist * 10) / 10 };
    }
    await aim(willem.x, willem.z);
    await page.waitForTimeout(1200);
    const pStand = await safeEval(page, PLAYER);
    walk.standing_at = pStand ? { x: pStand.x, z: pStand.z } : null;
    walk.dist_to_npc_final = distOf(pStand) === null ? null : Math.round(distOf(pStand) * 10) / 10;
    step('travel', walk.dist_to_npc_final !== null && walk.dist_to_npc_final <= STAND_R + 1.2, walk);
    shots.push(Object.assign({ at: 'approach' }, await snap(page, 'willem_approach')));

    // ── beat 2: talk to him — real world click, then the real E key, then gm
    let dialogue = null, dlgVisible = false, how = 'none', dlgWall = null;
    for (let attempt = 0; attempt < 3 && !dlgVisible; attempt++) {
      await aim(willem.x, willem.z);
      await page.waitForTimeout(700);
      const sp = await safeEval(page, (id) => (window.__WOW_DEBUG__.npcScreenPos ? window.__WOW_DEBUG__.npcScreenPos(id) : null), NPC_ID);
      if (!isErr(sp) && sp && sp.inFront && sp.x > 15 && sp.y > 15 && sp.x < W - 15 && sp.y < H - 15) {
        await page.mouse.click(Math.round(sp.x), Math.round(sp.y));
        dialogue = await dlgWait(3000);
        dlgVisible = !isErr(dialogue) && !!dialogue.visible;
        how = `world_click@${Math.round(sp.x)},${Math.round(sp.y)}`;
        step('interact_npc', dlgVisible, { how, attempt: attempt + 1, sp });
        if (dlgVisible) break;
      } else {
        step('interact_npc', false, { how: 'world_click_skipped(npc not on screen)', sp: isErr(sp) ? null : sp });
      }
      if (!dlgVisible) {
        await page.keyboard.press('KeyE');
        dialogue = await dlgWait(2500);
        dlgVisible = !isErr(dialogue) && !!dialogue.visible;
        if (dlgVisible) how = 'key_E';
        step('interact_npc', dlgVisible, { how: 'key_E', attempt: attempt + 1 });
      }
    }
    if (!dlgVisible) {
      useAssist(`gm.interactNpc('${NPC_ID}') — remote-controls the E key's own pick (LAST RESORT)`);
      await safeEval(page, (id) => { try { window.__WOW_DEBUG__.gm.interactNpc(id); } catch (e) { /* no surface */ } }, NPC_ID);
      dialogue = await dlgWait(2500);
      dlgVisible = !isErr(dialogue) && !!dialogue.visible;
      how = 'debug_gm.interactNpc';
      step('interact_npc', dlgVisible, { how });
    }
    if (dlgVisible) dlgWall = Date.now() / 1000;
    if (dialogue && !isErr(dialogue)) dialogue.interact_method = how;

    // ── beat 3: open the offer row, screenshot the window, then click Accept
    const rows = (!isErr(dialogue) && dialogue.rows) || [];
    let idx = rows.findIndex((r) => /threat/i.test(r.title));
    if (idx < 0) idx = rows.findIndex((r) => r.kind === 'offer');
    let offerView = null, rowHow = 'none', acceptHow = 'none', acceptWall = null;
    if (dlgVisible && idx >= 0) {
      try { await page.locator('#dialogue .dq').nth(idx).click({ timeout: 8000 }); rowHow = 'mouse_click(.dq)'; }
      catch (e) {
        useAssist(`in-page el.click() on the quest row (locator click failed: ${String(e).slice(0, 80)})`);
        await safeEval(page, (i) => { const r = document.querySelectorAll('#dialogue .dq')[i]; if (r) r.click(); }, idx);
        rowHow = 'dom_click(last_resort)';
      }
      await page.waitForTimeout(600);
      offerView = await safeEval(page, DLG);
      step('open_offer', !isErr(offerView) && !!offerView.has_accept, { rowHow, buttons: isErr(offerView) ? null : offerView.buttons });
    } else {
      step('open_offer', false, { note: dlgVisible ? 'no offer row in the dialogue' : 'dialogue never opened', rows });
    }
    shots.push(Object.assign({ at: 'dialogue_open', visible: dlgVisible }, await snap(page, 'willem_dialogue')));

    if (!isErr(offerView) && offerView.has_accept) {
      try { await page.locator('#dialogue .stone-btn.accept').first().click({ timeout: 8000 }); acceptHow = 'mouse_click(.stone-btn.accept)'; }
      catch (e) {
        useAssist(`in-page el.click() on the Accept button (${String(e).slice(0, 80)})`);
        await safeEval(page, () => { const b = document.querySelector('#dialogue .stone-btn.accept'); if (b) b.click(); });
        acceptHow = 'dom_click(last_resort)';
      }
      await page.waitForTimeout(800);
      const qs = await safeEval(page, QUESTS);
      const st = !isErr(qs) && qs ? qs.find((q) => q.internal === QUEST_ID) : null;
      if (!st || (st.status !== 'active' && st.status !== 'completable')) {
        useAssist(`gm.accept('${QUEST_ID}') — QuestSystem.accept, the same public call the button makes (LAST RESORT)`);
        await safeEval(page, (qid) => { try { window.__WOW_DEBUG__.gm.accept(qid); } catch (e) { /* no surface */ } }, QUEST_ID);
        acceptHow = 'debug_gm.accept';
        await page.waitForTimeout(600);
      }
      acceptWall = Date.now() / 1000;
      step('accept_quest', true, { acceptHow, status: st ? `${QUEST_ID}:${st.status}` : QUEST_ID });
    } else {
      step('accept_quest', false, { note: 'accept button never rendered' });
    }
    await page.waitForTimeout(900);
    shots.push(Object.assign({ at: 'quest_accepted' }, await snap(page, 'quest_accepted')));
    const tracker = await safeEval(page, TRACKER);

    // ── beat 4: closing move — close the window, pan to the Abbey, one step in
    const remain = () => REC_S - (Date.now() - tRec) / 1000;
    await page.keyboard.press('Escape').catch(() => {});
    await page.waitForTimeout(400);
    const centre = await safeEval(page, () => {
      try { const p = window.__WOW_DEBUG__.player(); return Math.atan2(ABBEY_TOWER[0] - p.x, ABBEY_TOWER[1] - p.z) * 180 / Math.PI; } catch (e) { return 180; }
    });
    const yawDeg = isErr(centre) || centre === null ? 180 : centre;
    const SWEEP = parseFloat(process.env.VID_SWEEP_DEG || '26') || 26;
    while (remain() > 4.5) {
      const frac = 0.5 - 0.5 * Math.cos(((Date.now() - tRec) / 1000) / 6);
      const y = (yawDeg - SWEEP + SWEEP * 2 * frac) * Math.PI / 180;
      const p = await safeEval(page, PLAYER);
      if (!isErr(p) && p) await aim(p.x + Math.sin(y) * 30, p.z + Math.cos(y) * 30);
      await page.waitForTimeout(900);
    }
    const fMarkEnd = await safeEval(page, () => ({ f: window.__qaFrames || 0, t: performance.now() }));
    rec = await stopRec(rec);
    cap = captureFps(rec);
    const renderFps = (mark0 && fMarkEnd && !isErr(mark0) && !isErr(fMarkEnd) && fMarkEnd.t > mark0.t)
      ? Math.round(((fMarkEnd.f - mark0.f) / ((fMarkEnd.t - mark0.t) / 1000)) * 10) / 10 : null;
    step('screencast', cap.frames > 0, cap);

    // hero frames straight out of the clip at the two stamps
    if (dlgWall != null) {
      const f = frameAtWall(rec, dlgWall + 0.4);
      if (f) hero.push(Object.assign({ beat: 'dialogue_open' }, nameFrame(f.file, 'willem_dialogue_frame')));
    }
    if (acceptWall != null) {
      const f = frameAtWall(rec, acceptWall + 0.4);
      if (f) hero.push(Object.assign({ beat: 'quest_accepted' }, nameFrame(f.file, 'quest_accepted_frame')));
    }

    const fpsForEncode = cap.fps_capture || 8;
    const enc = encodeVideo(fpsForEncode);
    step('encode', enc.ok, { fps: fpsForEncode, crf: enc.crf, bytes: enc.video_bytes });
    const sheet = contactSheet(`${SCENARIO} — Deputy Willem, "A Threat Within" (${cap.frames} frames @ ${fpsForEncode} fps)`);
    step('contact_sheet', sheet.ok, { tiles: sheet.tiles, bin: sheet.bin });

    const bus = await readBus(page);
    const questsAfter = await safeEval(page, QUESTS);
    const sf = await safeEval(page, () => {
      const d = window.__WOW_DEBUG__; if (!d || !d.state) return null;
      const s = d.state();
      return { version: s.version, phase: s.phase, fps: s.fps, player: s.player };
    });
    const rowsB = (bus && bus.rows) || {};
    const counts = (bus && bus.counts) || {};
    const interactRow = (rowsB['interact.npc'] || []).find((r) => r.npcId === NPC_ID);
    const acceptedRow = (rowsB['quest.accepted'] || []).find((r) => r.quest === QUEST_ID || r.internal === QUEST_ID);
    const trackerTxt = isErr(tracker) ? '' : (tracker || '');
    const trackerHasQuest = /McBride/i.test(trackerTxt) || /Threat Within/i.test(trackerTxt);
    const questActive = !isErr(questsAfter) && questsAfter
      ? (questsAfter.find((q) => q.internal === QUEST_ID) || {}).status : null;
    const evSrc = (!isErr(offerView) && offerView && offerView.visible) ? offerView : (!isErr(dialogue) ? dialogue : null);

    const motion = motionScore();
    const stillsReal = shots.filter((s) => s.exists)
      .filter((s) => s.pixels && typeof s.pixels.spread === 'number' && s.pixels.spread > 0.02).length;
    const checks = {
      video_encoded: !!enc.ok,
      frames_ge_8: cap.frames >= 8,
      interact_npc_event: !!interactRow,
      dialogue_visible: !!dlgVisible,
      quest_accepted: !!acceptedRow || questActive === 'active' || questActive === 'completable' || trackerHasQuest,
      three_key_screenshots: fs.existsSync(path.join(OUT, 'willem_approach.jpg'))
        && fs.existsSync(path.join(OUT, 'willem_dialogue.jpg')) && fs.existsSync(path.join(OUT, 'quest_accepted.jpg')),
      stills_have_real_pixels: stillsReal === shots.filter((s) => s.exists).length && stillsReal >= 3,
      contact_sheet: !!sheet.ok,
      frames_not_frozen: !!motion.ok,
      zero_page_errors: errors.page.length === 0,
      zero_console_errors: errors.console.length === 0,
      // report-only, so the fleet can tell "the UI worked" from "a debug call worked":
      real_ui_path: !String(how).startsWith('debug') && !String(acceptHow).startsWith('debug'),
    };
    const videoDur = enc.duration_probe_s != null ? Math.round(enc.duration_probe_s * 10) / 10
      : (cap.frames && fpsForEncode ? Math.round(Math.min(VID_CAP_S, cap.frames / fpsForEncode) * 10) / 10 : 0);

    const summary = {
      scenario: SCENARIO,
      // content, not container: the dialogue panel really opened, the quest really
      // landed, and the captured frames actually MOVE
      ok: checks.video_encoded && checks.frames_ge_8 && checks.dialogue_visible && checks.quest_accepted
        && checks.contact_sheet && checks.frames_not_frozen && checks.stills_have_real_pixels
        && checks.three_key_screenshots && checks.zero_page_errors && checks.zero_console_errors,
      url: URL_, npc_id: NPC_ID, quest_id: QUEST_ID, viewport: `${W}x${H}`,
      video_path: enc.video_path, video_bytes: enc.video_bytes, frames_count: cap.frames,
      contact_sheet_path: sheet.contact_sheet_path || null,
      duration_s: videoDur, capture_wall_s: Math.round(cap.capture_s * 10) / 10, rec_budget_s: REC_S,
      fps_capture: cap.fps_capture, fps_capture_raw: cap.fps_capture_raw, fps_basis: cap.fps_basis,
      fps_render_raf: renderFps, fps_in_game: !isErr(sf) && sf ? num(sf.fps) : null,
      crf: enc.crf || null, encode_cmd: enc.cmd || null, encode_attempts: enc.attempts || null,
      encode_note: enc.skipped || enc.error || null,
      contact_sheet_bytes: sheet.bytes || null, sheet_tiles: sheet.tiles || null, montage_bin: sheet.bin || null,
      motion: motion, real_ui_path: checks.real_ui_path,
      screenshots: shots, hero_frames: hero,
      interact_npc_event: !!interactRow, dialogue_visible: !!dlgVisible,
      quest_accepted_event: !!acceptedRow, quest_status_after: questActive, tracker_has_quest: trackerHasQuest,
      interact_method: how, quest_row_how: rowHow, accept_how: acceptHow,
      dialogue: evSrc ? {
        visible_at_scrape: evSrc.visible, npc_name: evSrc.npc_name || null, npc_title: evSrc.npc_title || null,
        quest_title: evSrc.quest_title || null, rows: evSrc.rows || [], objectives: evSrc.objectives || [],
        buttons: evSrc.buttons || [], body: evSrc.body || null,
      } : null,
      dialogueText: evSrc ? [evSrc.npc_name || '', evSrc.quest_title ? `[${evSrc.quest_title}]` : '', evSrc.body || ''].join(' ').trim() : null,
      trackerText: trackerTxt || null,
      travel: walk, npc_position_used: willem, debug_assist: assist,
      quests_before: isErr(questsBefore) || !questsBefore ? null : questsBefore.map((q) => `${q.internal}:${q.status}`),
      quests_after: isErr(questsAfter) || !questsAfter ? null : questsAfter.map((q) => `${q.internal}:${q.status}`),
      bus_counts: counts, bus_rows: rowsB,
      version: !isErr(sf) && sf ? sf.version : null, phase: !isErr(sf) && sf ? sf.phase : null,
      player_after: !isErr(sf) && sf && sf.player ? { x: sf.player.x, z: sf.player.z, level: sf.player.level, anim: sf.player.anim } : null,
      checks, drive, frames_dir: 'frames/',
      frames_write_errors: rec.write_errors.length, frames_dropped_after_cap: rec.dropped,
      page_errors: errors.page.slice(0, 12), page_error_count: errors.page.length,
      console_errors: errors.console.slice(0, 12), console_error_count: errors.console.length,
      artifacts_hint: [VIDEO, SHEET, 'willem_approach.jpg', 'willem_dialogue.jpg', 'quest_accepted.jpg', 'willem_dialogue_frame.jpg', 'quest_accepted_frame.jpg', 'frames/', 'telemetry.json'],
      total_s: Math.round((Date.now() - t0) / 100) / 10,
    };
    await browser.close().catch(() => {});
    finishVideo(summary);
  } catch (e) {
    fatal = String((e && e.stack) || e).slice(0, 400);
    cap = rec ? captureFps(rec) : { frames: 0, fps_capture: null, capture_s: 0 };
    if (rec) { try { await stopRec(rec); } catch (e2) { /* ignore */ } }
    const enc = cap.frames > 1 ? encodeVideo(cap.fps_capture || 8) : { ok: false, video_path: null, video_bytes: null, error: 'not enough frames' };
    const sheet = cap.frames > 0 ? contactSheet(`${SCENARIO} (partial)`) : { ok: false, contact_sheet_path: null };
    await browser.close().catch(() => {});
    finishVideo({
      scenario: SCENARIO, ok: false, error: fatal,
      video_path: enc.video_path || null, video_bytes: enc.video_bytes || null,
      contact_sheet_path: sheet.contact_sheet_path || null, frames_count: cap.frames,
      duration_s: cap.capture_s || 0, fps_capture: cap.fps_capture, drive, debug_assist: assist,
      screenshots: shots, hero_frames: hero,
      page_errors: errors.page.slice(0, 12), console_errors: errors.console.slice(0, 12),
      total_s: Math.round((Date.now() - t0) / 100) / 10,
    });
  }
})().catch((e) => {
  const msg = { scenario: SCENARIO, ok: false, error: String((e && e.stack) || e) };
  try { finishVideo(msg); } catch (e2) { console.log(JSON.stringify(msg)); process.exit(1); }
});
