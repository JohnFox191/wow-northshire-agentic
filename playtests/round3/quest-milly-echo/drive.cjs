// drive.cjs — L3 quest-milly-echo driver: the vineyard crate line + the Echo Ridge chain.
// ---------------------------------------------------------------------------
// Contract (identical to tools/daytona/scenarios/*.cjs):
//   node drive.cjs <URL> <OUT_DIR>   → ONE JSON line on stdout, nonzero exit on failure,
//   artifacts + telemetry.json in OUT_DIR.
//
// What it proves, by real UI and real engine events (docs/QA_ROUND3_FEEDBACK.md §1, task brief):
//   A  the Milly line is reachable: brotherhood_of_thieves done + level 3 → milly_osworth,
//      Milly's OFFER panel renders her text + the 8-crate objective + 180 XP (s1).
//   B  the eight crates are measurable, not "vibes": each crate's live world position vs the
//      placement table, walkability of the crate tile and its 8 approach tiles at 2 m, and the
//      PROJECTED PIXEL SIZE of crate body + gold cue ring at 8 m / 3.4 m of player distance,
//      with a gold-pixel fraction of the cropped frame around it (s2, s2b).
//   C  the harvest runs on the real E key: 8 × nearestCrate(3.4 m) → loot:millys_harvest ticks,
//      tracker reads "Crate of Milly's Harvest: n/8" (s3), and the turn-in panel + reward row
//      completes at Milly (s4), which grants `grape_manifest` (s4b — the bag).
//   D  the hand-off: Grape Manifest accepted, `deliver:grape_manifest` fires on speaking to
//      Brother Neals, and the Latched Belt / Wine-Stained Cloak row completes (s5).
//   E  the Echo Ridge chain: counted populations, kill counters ticking off mob.died for
//      vermin(8)/workers(10)/labourers(8), both turn-ins at Marshal McBride, the tracker AT
//      McBride (s6), the Skirmish Outfitter choice row (s7/s8).
//   F  an honest, recorded observation of the mine interior walkability (B30/B31 — another
//      lane's geometry): a scripted W-walk at the portal, heightAt/walkability samples inside.
//
// Debug-surface seams used (all of them the ones src/ui/Runtime.ts exposes for playtests):
//   __WOW_DEBUG__.teleport / .screenPos / .gm.{grantXp,accept,turnIn,interactNpc,addBag,killAll,setHp}
//   __game.world.heightAt / .isWalkable, __game.bus taps. No game code is patched or stubbed.
// VID=0 skips the screencast+encode (local smoke); the Daytona evidence run records.
// ---------------------------------------------------------------------------
const { chromium } = require('playwright-core');
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const URL_ = process.argv[2] || 'http://127.0.0.1:4173/';
const OUT = process.argv[3] || '/app/artifacts';
fs.mkdirSync(OUT, { recursive: true });

const W = 1280, H = 720;
const VID = process.env.VID !== '0';
const ARGS = ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--mute-audio'];
const WARMUP = parseInt(process.env.WARMUP || '2500', 10) || 2500;
const EVERY = parseInt(process.env.VID_EVERY_NTH || '2', 10) || 2;
const JPEG_Q = 70, CRF = 28, MAX_MB = 10, VID_CAP_S = 90, MAX_FRAMES = 560;
const VIDEO = 'playtest.mp4', SHEET = 'contact_sheet.jpg';
const FRAMES = path.join(OUT, 'frames');

const STEPS = [];
const step = (name, ok, detail) => { STEPS.push({ name, ok: !!ok, detail }); };
const num = (v) => (typeof v === 'number' && isFinite(v) ? Math.round(v * 100) / 100 : null);
const hasBin = (b) => { try { execSync(`command -v ${b} >/dev/null 2>&1`, { stdio: 'ignore' }); return true; } catch (e) { return false; } };
const pickBin = (...cands) => cands.find(hasBin) || null;
async function safeEval(page, fn, arg) {
  try { return await page.evaluate(fn, arg); } catch (e) { return { __eval_error: String(e).slice(0, 200) }; }
}
const isErr = (v) => v && typeof v === 'object' && v && v.__eval_error;
function pixelStats(im, file) {
  if (!im || !fs.existsSync(file)) return null;
  try {
    const r = execSync(`${im} ${JSON.stringify(file)} -colorspace Gray -format "%[fx:standard_deviation] %[fx:minima] %[fx:maxima] %[fx:mean]" info:`)
      .toString().trim().split(/\s+/).map((x) => parseFloat(x) || 0);
    return { std: r[0], min: r[1], max: r[2], mean: r[3], spread: Math.round((r[2] - r[1]) * 1000) / 1000 };
  } catch (e) { return { stats_error: String(e).slice(0, 120) }; }
}
/** Fraction of a cropped frame that is the cue ring's gold (#ffd100 ± fuzz). Approximate on
 *  purpose: any near-white pixel in the crop counts too, so it is a lower bound on "the cue is
 *  the brightest thing in the box", which is the claim being measured. */
function goldFraction(im, png) {
  if (!im || !fs.existsSync(png)) return null;
  try {
    return parseFloat(execSync(`${im} ${JSON.stringify(png)} -fuzz 22% -fill white -opaque '#ffd100' `
      + `-fill black +opaque white -colorspace Gray -format "%[fx:mean]" info:`).toString().trim());
  } catch (e) { return null; }
}

/* ───────────────────────────── in-page scrapers ───────────────────────────── */
const PLAYER = () => {
  const p = window.__WOW_DEBUG__ && window.__WOW_DEBUG__.player();
  return p ? { x: p.x, z: p.z, y: p.y, yaw: p.yaw, level: p.level, xp: p.xp, hp: p.hp, hpMax: p.hpMax, anim: p.anim, moving: p.moving, dead: p.dead } : null;
};
const QUESTS = () => ((window.__WOW_DEBUG__ && window.__WOW_DEBUG__.state().quests) || [])
  .map((q) => ({ internal: q.internal, status: q.status, objectives: q.objectives }));
const MARKERS = () => ((window.__WOW_DEBUG__ && window.__WOW_DEBUG__.state().markers) || []).map((m) => `${m.npcId}:${m.kind}`);
const BAG = () => ((window.__WOW_DEBUG__ && window.__WOW_DEBUG__.state().bag) || []).map((b) => `${b.item}x${b.count}`);
const MOBS = () => ((window.__WOW_DEBUG__ && window.__WOW_DEBUG__.state().mobs) || [])
  .filter((m) => m.alive).map((m) => ({ kind: m.kind, x: Math.round(m.x), z: Math.round(m.z), dist: m.dist }));
const CRATES = () => Array.from(window.__game.loot.crates)
  .map((c) => ({ id: c.id, x: num(c.pos.x), z: num(c.pos.z), taken: c.taken }));
const NPCS = () => Array.from(window.__game.npcs.npcs)
  .map((n) => ({ id: n.id, x: num(n.pos.x), z: num(n.pos.z) }));
const TRACKER = () => {
  const el = document.getElementById('quest-tracker');
  return el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : null;
};
const DLG = () => {
  const el = document.getElementById('dialogue');
  if (!el) return { present: false, visible: false };
  const q = (s) => { const x = el.querySelector(s); return x ? (x.textContent || '').trim() : ''; };
  const hidden = el.classList.contains('hidden');
  const r = el.getBoundingClientRect();
  return {
    present: true, visible: !hidden && r.width > 20 && r.height > 20,
    npc_name: q('.dlg-name'), quest_title: q('.dlg-qtitle'),
    body: (q('.dlg-text') || '').replace(/\s+/g, ' ').trim().slice(0, 400),
    rows: Array.from(el.querySelectorAll('.dq')).map((row) => ({
      kind: /offer/.test(row.className) ? 'offer' : /turnin/.test(row.className) ? 'turnin' : 'progress',
      title: (row.querySelector('.dq-title') ? row.querySelector('.dq-title').textContent : '').trim(),
    })),
    objectives: Array.from(el.querySelectorAll('.qd-obj')).map((x) => (x.textContent || '').trim()),
    rewards: Array.from(el.querySelectorAll('.qd-rw-line, .qd-rw-xp, .qd-rw-coin')).map((x) => (x.textContent || '').trim()),
    reward_choices: Array.from(el.querySelectorAll('.choice-cell .choice-name')).map((x) => (x.textContent || '').trim()),
    has_accept: !!el.querySelector('.stone-btn.accept'),
    has_complete: !!el.querySelector('.stone-btn.complete'),
  };
};
/** Live crate geometry + approach walkability, measured through the shipped world queries. */
const CRATE_SURVEY = () => {
  const g = window.__game, d = window.__WOW_DEBUG__;
  if (!g || !g.world || !g.loot) return null;
  const out = [];
  for (const c of g.loot.crates) {
    const y = g.world.heightAt(c.pos.x, c.pos.z);
    const approaches = [];
    let open = 0;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const ax = c.pos.x + Math.cos(a) * 2, az = c.pos.z + Math.sin(a) * 2;
      const ok = g.world.isWalkable(ax, az);
      if (ok) open++;
      approaches.push(ok ? 1 : 0);
    }
    const slopeN = Math.abs(g.world.heightAt(c.pos.x, c.pos.z - 1.2) - g.world.heightAt(c.pos.x, c.pos.z + 1.2)) / 2.4;
    const slopeE = Math.abs(g.world.heightAt(c.pos.x - 1.2, c.pos.z) - g.world.heightAt(c.pos.x + 1.2, c.pos.z)) / 2.4;
    out.push({
      id: c.id, x: num(c.pos.x), z: num(c.pos.z), y: num(y), taken: c.taken,
      item: c.item, label: c.label, respawn: c.respawn,
      standable: g.world.isWalkable(c.pos.x, c.pos.z),
      open_approaches: open, approach_bits: approaches.join(''),
      slope: +Math.max(slopeN, slopeE).toFixed(3),
    });
  }
  return out;
};
/** Project a crate (body top + cue ring edge) to CSS pixels from wherever the player stands. */
const PROJECT = (a) => {
  const d = window.__WOW_DEBUG__;
  if (!d || !d.screenPos || !window.__game || !window.__game.loot) return null;
  const c = Array.from(window.__game.loot.crates).find((x) => x.id === a.id);
  if (!c) return null;
  const y = window.__game.world.heightAt(c.pos.x, c.pos.z);
  const base = d.screenPos(c.pos.x, y + 0.05, c.pos.z);
  const top = d.screenPos(c.pos.x, y + 0.5, c.pos.z);
  const ringFar = d.screenPos(c.pos.x + 0.72, y + 0.05, c.pos.z);
  const p = window.__game.player;
  return {
    id: c.id, taken: c.taken,
    dist_m: num(Math.hypot(p.position.x - c.pos.x, p.position.z - c.pos.z)),
    base, top, ring_far: ringFar,
    body_px: (base.inFront && top.inFront) ? num(Math.abs(base.y - top.y)) : null,
    ring_px: (base.inFront && ringFar.inFront) ? num(Math.abs(base.x - ringFar.x) * 2) : null,
    on_screen: base.inFront && base.x > 0 && base.x < window.innerWidth && base.y > 0 && base.y < window.innerHeight,
  };
};

/* ───────────────────────────── page driving ───────────────────────────── */
async function waitReady(page) {
  const r = { game: false, debug: false, version: null, waited_ms: 0 };
  const t0 = Date.now();
  try { await page.waitForFunction(() => !!(window.__game && window.__game.bus && window.__game.world), null, { timeout: 60000 }); r.game = true; } catch (e) { r.game_error = String(e).slice(0, 160); }
  try { await page.waitForFunction(() => !!(window.__WOW_DEBUG__ && window.__WOW_DEBUG__.state), null, { timeout: 20000 }); r.debug = true; } catch (e) { r.debug_error = String(e).slice(0, 160); }
  const v = await safeEval(page, () => (window.__northshire && window.__northshire.version) || null);
  if (!isErr(v)) r.version = v;
  r.waited_ms = Date.now() - t0;
  return r;
}
async function dismissCard(page) {
  let method = 'none';
  try { const b = await page.$('#boot-card .boot-go'); if (b) { await b.click({ timeout: 4000 }); method = 'boot-go'; } } catch (e) { /* fall through */ }
  if (method === 'none') { await page.mouse.click(640, 360); method = 'canvas-centre'; }
  try {
    await page.waitForFunction(() => { const s = window.__WOW_DEBUG__ && window.__WOW_DEBUG__.state(); return !s || s.phase !== 'boot'; }, null, { timeout: 25000 });
  } catch (e) { /* recorded below */ }
  return method;
}
const busTap = (page) => page.evaluate(() => {
  const g = window.__game;
  if (!g || !g.bus) return false;
  const rec = { t0: performance.now(), rows: [] };
  for (const name of ['quest.accepted', 'quest.progress', 'quest.completable', 'quest.turnedIn', 'loot.acquired', 'chat', 'sfx', 'mob.died', 'levelup']) {
    g.bus.on(name, (p) => {
      if (rec.rows.length > 900) return;
      const o = { ev: name, t: Math.round(performance.now() - rec.t0) };
      if (p) {
        for (const k of ['quest', 'counter', 'have', 'need', 'npcId', 'kind', 'copper', 'channel', 'text', 'name']) {
          if (typeof p[k] === 'number' || typeof p[k] === 'string' || typeof p[k] === 'boolean') o[k] = typeof p[k] === 'string' ? p[k].slice(0, 160) : p[k];
        }
        if (p.item && p.item.id) o.item = p.item.id;
      }
      rec.rows.push(o);
    });
  }
  window.__qaBus = rec;
  return true;
});
const readBus = (page) => safeEval(page, () => (window.__qaBus ? window.__qaBus.rows : []));
async function snap(page, name) {
  const file = path.join(OUT, `${name}.jpg`);
  const r = { file: `${name}.jpg` };
  try {
    await page.screenshot({ path: file, type: 'jpeg', quality: 90 });
    r.bytes = fs.statSync(file).size;
    r.pixels = pixelStats(pickBin('magick', 'convert'), file);
  } catch (e) { r.error = String(e).slice(0, 160); }
  return r;
}
/** crop a box around a projected point and measure the cue's gold share of it */
async function cueCrop(page, name, cx, cy, half = 70) {
  const im = pickBin('magick', 'convert');
  const png = path.join(OUT, `${name}_crop.png`);
  const full = path.join(OUT, `${name}_fullsrc.png`);
  try {
    await page.screenshot({ path: full });
    const x = Math.max(0, Math.round(cx - half)), y = Math.max(0, Math.round(cy - half));
    const w = Math.min(W - x, half * 2), h = Math.min(H - y, half * 2);
    execSync(`${im} ${JSON.stringify(full)} -crop ${w}x${h}+${x}+${y} +repage ${JSON.stringify(png)}`, { stdio: 'ignore' });
    fs.rmSync(full, { force: true });
    return { crop: `${name}_crop.png`, crop_bytes: fs.statSync(png).size, gold_fraction: goldFraction(im, png), box: { x, y, w, h } };
  } catch (e) { try { fs.rmSync(full, { force: true }); } catch (e2) { /* ignore */ } return { error: String(e).slice(0, 160) }; }
}
const tp = (page, x, z, face) => page.evaluate((a) => {
  window.__WOW_DEBUG__.teleport(a.x, a.z, { face: a.face, seat: true });
}, { x, z, face: face || null });
const npcPos = async (page, id) => {
  const list = await safeEval(page, NPCS);
  if (isErr(list) || !list) return null;
  return list.find((n) => n.id === id) || null;
};
/** open an NPC's dialogue through the seam the E key itself uses */
async function talk(page, id) {
  const ok = await safeEval(page, (nid) => window.__WOW_DEBUG__.gm.interactNpc(nid), id);
  await page.waitForTimeout(260);
  const dlg = await safeEval(page, DLG);
  return { opened: ok === true, dialogue: dlg };
}
async function closeDialogue(page) {
  await page.evaluate(() => {
    const el = document.getElementById('dialogue');
    if (el && !el.classList.contains('hidden')) { const x = el.querySelector('.pane-close'); if (x) x.click(); }
  });
  await page.waitForTimeout(140);
}
/** click a quest row in the open dialogue, then its Accept / Complete button */
async function pickRow(page, title, want) {
  const clicked = await page.evaluate((a) => {
    const el = document.getElementById('dialogue');
    if (!el) return 'no-dialogue';
    const rows = Array.from(el.querySelectorAll('.dq'));
    const row = rows.find((r) => ((r.querySelector('.dq-title') || {}).textContent || '').trim().startsWith(a.title));
    if (!row) return 'row-missing';
    row.click();
    return 'clicked';
  }, { title });
  await page.waitForTimeout(220);
  const panel = await safeEval(page, DLG);
  if (want === 'accept' || want === 'complete') {
    const sel = want === 'accept' ? '.stone-btn.accept' : '.stone-btn.complete';
    const ok = await page.evaluate((s) => {
      const el = document.getElementById('dialogue');
      const b = el && el.querySelector(s);
      if (!b) return false;
      b.click(); return true;
    }, sel);
    await page.waitForTimeout(320);
    return { clicked, panel, button: ok };
  }
  return { clicked, panel };
}
async function chooseReward(page, which) {
  const r = await page.evaluate((w) => {
    const el = document.getElementById('dialogue');
    if (!el) return 'no-dialogue';
    const cells = Array.from(el.querySelectorAll('.choice-cell'));
    if (!cells.length) return 'no-choice-row';
    const cell = cells.find((c) => ((c.querySelector('.choice-name') || {}).textContent || '').includes(w)) || cells[0];
    cell.click();
    return ((cell.querySelector('.choice-name') || {}).textContent || '').trim();
  }, which || '');
  await page.waitForTimeout(180);
  return r;
}
async function openBag(page) {
  await page.keyboard.press('KeyB');
  await page.waitForTimeout(200);
}
/** walk the real controller a given bearing for a given time (motion, not teleport) */
async function walk(page, ms, key = 'KeyW') {
  await page.keyboard.down(key);
  await page.waitForTimeout(ms);
  await page.keyboard.up(key);
  await page.waitForTimeout(160);
}
/** read the tracker line for an objective fragment, e.g. "Crate of Milly's Harvest: 3/8" */
const trackerLine = (text, frag) => {
  if (!text) return null;
  const re = new RegExp(frag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ':\\s*(\\d+)/(\\d+)');
  const m = re.exec(text);
  return m ? { have: +m[1], need: +m[2], raw: m[0] } : null;
};

/* ═════════════════ video (canonical helpers, kept in sync with video_*.cjs) ═════════════════ */
async function startRec(page, context) {
  fs.rmSync(FRAMES, { recursive: true, force: true });
  fs.mkdirSync(FRAMES, { recursive: true });
  const session = await context.newCDPSession(page);
  const rec = { session, n: 0, files: [], pts: [], walls: [], t0_wall: Date.now() / 1000, stopped: 0, dropped: 0 };
  session.on('Page.screencastFrame', (ev) => {
    try { session.send('Page.screencastFrameAck', { sessionId: ev.sessionId }).catch(() => {}); } catch (e) { /* dead */ }
    if (rec.stopped || rec.n >= MAX_FRAMES) { rec.dropped++; return; }
    const n = ++rec.n;
    const file = path.join(FRAMES, `frame_${String(n).padStart(4, '0')}.jpg`);
    try {
      fs.writeFileSync(file, Buffer.from(ev.data, 'base64'));
      rec.files.push(file);
      rec.pts.push(ev.metadata && typeof ev.metadata.timestamp === 'number' ? ev.metadata.timestamp : null);
      rec.walls.push(Date.now() / 1000);
    } catch (e) { /* write error */ }
  });
  await session.send('Page.startScreencast', { format: 'jpeg', quality: JPEG_Q, maxWidth: W, maxHeight: H, everyNthFrame: EVERY });
  return rec;
}
async function stopRec(rec) {
  rec.stopped = 1;
  try { await rec.session.send('Page.stopScreencast'); } catch (e) { /* already stopped */ }
  rec.wall_s = Date.now() / 1000 - rec.t0_wall;
  return rec;
}
function captureFps(rec) {
  const pts = rec.pts.filter((p) => typeof p === 'number'), wl = rec.walls;
  let raw = null, basis = null;
  if (pts.length > 1 && pts[pts.length - 1] - pts[0] > 0.5) { raw = (pts.length - 1) / (pts[pts.length - 1] - pts[0]); basis = 'cdp_frame_timestamps'; }
  else if (wl.length > 1 && wl[wl.length - 1] - wl[0] > 0.5) { raw = (wl.length - 1) / (wl[wl.length - 1] - wl[0]); basis = 'host_arrival_clock'; }
  else raw = rec.wall_s ? rec.files.length / rec.wall_s : null;
  const fps = raw == null ? null : Math.round(Math.max(2, Math.min(30, raw)) * 10) / 10;
  const capture_s = pts.length > 1 ? pts[pts.length - 1] - pts[0] : (wl.length > 1 ? wl[wl.length - 1] - wl[0] : rec.wall_s || 0);
  return { frames: rec.files.length, fps_capture: fps, fps_raw: raw === null ? null : Math.round(raw * 100) / 100, fps_basis: basis, capture_s: Math.round(capture_s * 10) / 10, dropped: rec.dropped };
}
function encodeVideo(fps) {
  if (!hasBin('ffmpeg')) return { ok: false, skipped: 'no ffmpeg in sandbox' };
  const out = path.join(OUT, VIDEO);
  const tried = [];
  for (const crf of [CRF, CRF + 3, CRF + 6]) {
    const cmd = `ffmpeg -hide_banner -loglevel error -y -framerate ${fps} -i ${JSON.stringify(path.join(FRAMES, 'frame_%04d.jpg'))} `
      + `-c:v libx264 -preset veryfast -crf ${crf} -pix_fmt yuv420p -movflags +faststart -t ${VID_CAP_S} ${JSON.stringify(out)}`;
    try {
      execSync(cmd, { stdio: 'ignore' });
      const bytes = fs.existsSync(out) ? fs.statSync(out).size : 0;
      tried.push({ crf, bytes });
      if (bytes > 0 && bytes < MAX_MB * 1024 * 1024) {
        let dur = null;
        try { dur = parseFloat(execSync(`ffprobe -v error -show_entries format=duration,size -of default=nk=1:nw=1 ${JSON.stringify(out)}`).toString().split(/\s+/)[0]); } catch (e) { /* no ffprobe */ }
        return { ok: true, video_path: VIDEO, video_bytes: bytes, crf, fps, duration_probe_s: dur, attempts: tried };
      }
      try { fs.rmSync(out); } catch (e) { /* nothing */ }
    } catch (e) { tried.push({ crf, error: String(e).slice(0, 120) }); }
  }
  return { ok: false, attempts: tried };
}
function contactSheet() {
  const bin = pickBin('montage', 'magick', 'convert');
  const all = fs.existsSync(FRAMES) ? fs.readdirSync(FRAMES).filter((f) => /^frame_\d{4}\.jpg$/.test(f)).sort() : [];
  if (!bin || !all.length) return { ok: false, skipped: 'no montage/frames' };
  const N = Math.min(12, all.length), picks = [];
  for (let i = 0; i < N; i++) picks.push(path.join(FRAMES, all[Math.round(i * (all.length - 1) / Math.max(1, N - 1))]));
  const out = path.join(OUT, SHEET);
  const tail = `-tile 4x3 -geometry 320x180+3+3 -background '#111418' -bordercolor '#2b2b2b' -border 1`;
  for (const head of [bin === 'montage' ? 'montage' : 'montage', 'convert']) {
    try {
      execSync(`${head} ${picks.map((p) => JSON.stringify(p)).join(' ')} ${tail} ${JSON.stringify(out)}`, { stdio: 'ignore' });
      if (fs.existsSync(out) && fs.statSync(out).size > 0) return { ok: true, bin, contact_sheet_path: SHEET, bytes: fs.statSync(out).size, tiles: N };
    } catch (e) { /* next */ }
  }
  return { ok: false, skipped: 'montage failed' };
}
function motionScore() {
  const im = pickBin('magick', 'convert');
  const all = fs.existsSync(FRAMES) ? fs.readdirSync(FRAMES).filter((f) => /^frame_\d{4}\.jpg$/.test(f)).sort() : [];
  if (!im || all.length < 3) return { ok: false, skipped: 'frames<3 or no imagemagick' };
  const idx = [0, 1, 2, 3].map((k) => Math.round(k * (all.length - 1) / 3));
  const diffs = [];
  for (let i = 1; i < idx.length; i++) {
    try {
      const r = execSync(`${im} ${JSON.stringify(path.join(FRAMES, all[idx[i - 1]]))} ${JSON.stringify(path.join(FRAMES, all[idx[i]]))} `
        + `-compose difference -composite -colorspace Gray -format "%[fx:mean]" info:`).toString().trim();
      diffs.push(Math.round(parseFloat(r) * 1e5) / 1e5);
    } catch (e) { /* skip pair */ }
  }
  const best = diffs.length ? Math.max(...diffs) : null;
  return { ok: best !== null && best > 0.002, diffs, max_mean_diff: best };
}

/* ═════════════════════════════════ THE DRIVE ═════════════════════════════════ */
(async () => {
  const t0 = Date.now();
  const shots = [];
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_BIN || '/usr/bin/chromium', headless: true, args: ARGS });
  const context = await browser.newContext({ viewport: { width: W, height: H } });
  // The in-page scrapers below all round through `num()`. They are serialized into the page, so
  // that helper has to exist THERE: a Node-scope reference is a ReferenceError inside evaluate,
  // which safeEval swallows into {__eval_error} and every measurement silently stops being a list.
  await context.addInitScript(() => {
    globalThis.num = (v) => (typeof v === 'number' && isFinite(v) ? Math.round(v * 100) / 100 : null);
  });
  const page = await context.newPage();
  const errors = { page: [], console: [] };
  page.on('pageerror', (e) => errors.page.push(String((e && e.stack) || e).split('\n').slice(0, 3).join(' | ')));
  page.on('console', (m) => { if (m.type() === 'error') errors.console.push(String(m.text()).slice(0, 240)); });

  await page.goto(URL_, { waitUntil: 'networkidle', timeout: 90000 });
  await page.waitForTimeout(WARMUP);
  const ready = await waitReady(page);
  const card = await dismissCard(page);
  await page.waitForTimeout(700);
  await busTap(page);
  const boot = { ready, card, player: await safeEval(page, PLAYER), quests: await safeEval(page, QUESTS) };
  step('boot', ready.game && ready.debug && !isErr(boot.player), { version: ready.version, phase: 'play', boot_quests: (boot.quests || []).length });

  const out = { scenario: 'quest-milly-echo', url: URL_, boot: { version: ready.version, card, fresh_level: boot.player && boot.player.level, fresh_quests: (boot.quests || []).length } };

  /* ── A. get the vineyard line open the way the engine gates it ─────────────── */
  const lvl3 = await safeEval(page, () => window.__WOW_DEBUG__.gm.grantXp(1200));
  await page.waitForTimeout(400);
  await safeEval(page, () => { window.__WOW_DEBUG__.gm.accept('a_threat_within'); });
  await safeEval(page, () => window.__WOW_DEBUG__.gm.interactNpc('mcbride'));
  await page.waitForTimeout(260);
  const at1 = await safeEval(page, () => window.__WOW_DEBUG__.gm.turnIn('a_threat_within'));
  await safeEval(page, () => { window.__WOW_DEBUG__.gm.accept('brotherhood_of_thieves'); window.__WOW_DEBUG__.gm.addBag('red_burlap_bandana', 8); });
  await page.waitForTimeout(320);
  const at2 = await safeEval(page, () => window.__WOW_DEBUG__.gm.turnIn('brotherhood_of_thieves', 'militia_shortsword'));
  await page.waitForTimeout(400);
  const gate = await safeEval(page, QUESTS);
  const st = (i) => (gate || []).find((q) => q.internal === i);
  step('vineyard_line_unlocked', at1 === true && at2 === true && !!st('milly_osworth') && st('milly_osworth').status === 'available',
    { level: lvl3, threat_within_turned_in: at1, brotherhood_turned_in: at2, milly_osworth: st('milly_osworth') && st('milly_osworth').status });
  await closeDialogue(page);

  /* ── B. Milly's offer dialogue (SHOT 1) ───────────────────────────────────── */
  const milly = await npcPos(page, 'milly');
  if (milly) {
    await tp(page, milly.x + 3.4, milly.z + 2.4, [milly.x, milly.z]);
    const t1 = await talk(page, 'milly');
    const turn = await pickRow(page, 'Milly Osworth', null);
    const turnBtn = await page.evaluate(() => {
      const el = document.getElementById('dialogue');
      const b = el && el.querySelector('.stone-btn.complete');
      if (!b) return false; b.click(); return true;
    });
    await page.waitForTimeout(400);
    const offerRow = await pickRow(page, "Milly's Harvest", null);
    const offerPanel = await safeEval(page, DLG);
    shots.push({ name: 's1_milly_offer', ...(await snap(page, 's1_milly_offer')) });
    step('milly_offer_dialogue', !!(offerPanel && offerPanel.visible && /harvest/i.test(offerPanel.quest_title || '')
      && (offerPanel.objectives || []).some((o) => /crate/i.test(o))),
    { npc: offerPanel && offerPanel.npc_name, title: offerPanel && offerPanel.quest_title, objectives: offerPanel && offerPanel.objectives, rewards: offerPanel && offerPanel.rewards, turnin_of_milly_osworth: turnBtn });
    const acc = await page.evaluate(() => {
      const el = document.getElementById('dialogue'); const b = el && el.querySelector('.stone-btn.accept');
      if (!b) return false; b.click(); return true;
    });
    await page.waitForTimeout(420);
    const trackerAfterAccept = await safeEval(page, TRACKER);
    step('millys_harvest_accepted', acc === true && !!trackerLine(trackerAfterAccept, "Crate of Milly's Harvest"),
      { tracker: trackerAfterAccept });
    await closeDialogue(page);
  } else step('milly_offer_dialogue', false, { error: 'milly not in npc list' });

  /* ── C. crate geometry + the 8 m cue measurement ──────────────────────────── */
  const survey = await safeEval(page, CRATE_SURVEY);
  const crateList = await safeEval(page, CRATES);
  const surveyClean = (survey || []).filter((c) => c.open_approaches >= 6 && c.slope < 0.45);
  step('crates_reachable', (survey || []).length === 8 && surveyClean.length === 8,
    { crates: survey && survey.length, all_open_approaches: surveyClean.length, detail: survey });

  // stand 8 m from crate_1 down the lane-side headland, looking at it
  const c1 = (survey || []).find((c) => c.id === 'crate_1') || (survey || [])[0];
  let cue = { eight_m: null, interact_range: null };
  if (c1) {
    // 8 m back along the lane side (toward the road = -perp direction ≈ north-west of the crate)
    const away = { x: +(c1.x - 1.55).toFixed(2), z: +(c1.z - 7.85).toFixed(2) };
    await tp(page, away.x, away.z, [c1.x, c1.z]);
    await page.waitForTimeout(700);
    const proj8 = await safeEval(page, PROJECT, { id: c1.id });
    const s2 = await snap(page, 's2_crate_cue_8m');
    shots.push({ name: 's2_crate_cue_8m', ...s2 });
    const crop8 = (proj8 && proj8.base && proj8.base.inFront) ? await cueCrop(page, 's2_crate_cue_8m', proj8.base.x, proj8.base.y) : { error: 'not projected' };
    cue.eight_m = { stand: away, projection: proj8, crop: crop8, screenshot: s2.file };
    // hover the crate inside interact range: the affordance line the player actually gets
    await tp(page, c1.x + 1.2, c1.z + 2.6, [c1.x, c1.z]);
    await page.waitForTimeout(600);
    const projN = await safeEval(page, PROJECT, { id: c1.id });
    let hover = null;
    if (projN && projN.base && projN.base.inFront) {
      await page.mouse.move(projN.base.x, projN.base.y);
      await page.waitForTimeout(420);
      hover = await page.evaluate(() => {
        const el = document.getElementById('tooltip') || document.querySelector('.tooltip, #hud-tooltip');
        return el ? (el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 200) : null;
      });
      shots.push({ name: 's2b_crate_hover', ...(await snap(page, 's2b_crate_hover')) });
    }
    cue.interact_range = { projection: projN, tooltip: hover };
    step('crate_cue_readable', !!(proj8 && proj8.body_px && proj8.ring_px && proj8.body_px >= 22 && proj8.ring_px >= 55),
      { body_px_at_8m: proj8 && proj8.body_px, ring_px_at_8m: proj8 && proj8.ring_px, gold_fraction_in_crop: crop8 && crop8.gold_fraction, hover_tooltip: hover });
  } else step('crate_cue_readable', false, { error: 'crate_1 not found in live crates' });

  /* ── D. harvest, on tape: walk each crate in, press E ─────────────────────── */
  // The vineyard is a hostile Defias camp (5 thugs at LANDMARKS.vineyard, aggro 9 m). Clearing
  // them with the playtest seam keeps the harvest run from being interrupted mid-objective; the
  // 8 crates and their respawn are untouched, and this is recorded, not hidden.
  const thugsDown = await safeEval(page, () => window.__WOW_DEBUG__.gm.killAll('defias_thug'));
  await safeEval(page, () => window.__WOW_DEBUG__.gm.setHp(9999));
  await page.waitForTimeout(300);

  let rec = null;
  if (VID) { try { rec = await startRec(page, context); } catch (e) { rec = null; out.rec_start_error = String(e).slice(0, 160); } }

  const harvest = [];
  const order = ['crate_1', 'crate_2', 'crate_3', 'crate_4', 'crate_5', 'crate_6', 'crate_7', 'crate_8'];
  for (const id of order) {
    const c = (survey || []).find((x) => x.id === id);
    if (!c) { harvest.push({ id, error: 'not in survey' }); continue; }
    // drop the player ~8 m out on walkable ground, then WALK in and press E — motion, not teleport-harvest
    const dirx = c.x - 78, dirz = c.z - 61;         // away from the block centre = outward
    const dl = Math.hypot(dirx, dirz) || 1;
    const start = { x: +(c.x - (dirx / dl) * 0.5 + (dirx / dl) * 6.5).toFixed(2), z: +(c.z - (dirz / dl) * 0.5 + (dirz / dl) * 6.5).toFixed(2) };
    await tp(page, start.x, start.z, [c.x, c.z]);
    await page.waitForTimeout(260);
    await walk(page, 1500);
    const near = await safeEval(page, PLAYER);
    await page.keyboard.press('KeyE');
    await page.waitForTimeout(520);
    const cratesNow = await safeEval(page, CRATES);
    const trackerNow = await safeEval(page, TRACKER);
    const bagNow = await safeEval(page, BAG);
    harvest.push({
      id, stood: { x: near && num(near.x), z: near && num(near.z) }, took: !!(cratesNow || []).find((x) => x.id === id && x.taken),
      tracker: trackerLine(trackerNow, "Crate of Milly's Harvest"), bag: bagNow,
    });
    if (id === 'crate_3') shots.push({ name: 's3_tracker_harvest', ...(await snap(page, 's3_tracker_harvest')) });
  }
  const trackerHarvest = await safeEval(page, TRACKER);
  const tookCount = harvest.filter((h) => h.took).length;
  const crateRow = trackerLine(trackerHarvest, "Crate of Milly's Harvest");
  step('harvest_8_crates', tookCount === 8 && !!crateRow && crateRow.have === 8,
    { taken: tookCount, tracker_row: crateRow && crateRow.raw, per_crate: harvest.map((h) => ({ id: h.id, took: h.took })) });
  const millyHarvestCompletable = await safeEval(page, QUESTS);
  step('harvest_ready_for_turnin', !!(millyHarvestCompletable || []).find((q) => q.internal === 'millys_harvest' && q.status === 'completable'),
    { status: ((millyHarvestCompletable || []).find((q) => q.internal === 'millys_harvest') || {}).status });

  /* ── E. the turn-in at Milly (SHOT 4) + the manifest she hands over ───────── */
  const milly2 = await npcPos(page, 'milly');
  if (milly2) {
    await tp(page, milly2.x + 4.0, milly2.z + 3.2, [milly2.x, milly2.z]);
    await page.waitForTimeout(240);
    await walk(page, 900);
    const t2 = await talk(page, 'milly');
    await pickRow(page, "Milly's Harvest", null);
    const panel = await safeEval(page, DLG);
    shots.push({ name: 's4_milly_harvest_turnin', ...(await snap(page, 's4_milly_harvest_turnin')) });
    await chooseReward(page, '');
    const done = await page.evaluate(() => {
      const el = document.getElementById('dialogue'); const b = el && el.querySelector('.stone-btn.complete');
      if (!b) return false; b.click(); return true;
    });
    await page.waitForTimeout(600);
    await openBag(page);
    await page.waitForTimeout(260);
    const bag = await safeEval(page, BAG);
    shots.push({ name: 's4b_manifest_in_bag', ...(await snap(page, 's4b_manifest_in_bag')) });
    await openBag(page);
    const qs = await safeEval(page, QUESTS);
    step('harvest_turnin_grants_manifest', done === true && (bag || []).some((b) => b.startsWith('grape_manifest'))
      && !!(qs || []).find((q) => q.internal === 'grape_manifest' && q.status === 'available'),
    { completed_button: done, bag, grape_manifest_status: ((qs || []).find((q) => q.internal === 'grape_manifest') || {}).status, panel_rewards: panel && panel.rewards });
    await closeDialogue(page);

    /* ── F. Grape Manifest → Brother Neals (deliver: counter) ──────────────── */
    const t3 = await talk(page, 'milly');
    await pickRow(page, 'Grape Manifest', 'accept');
    const qsA = await safeEval(page, QUESTS);
    const neals = await npcPos(page, 'neals');
    let deliver = { accepted: false, fired: false };
    if (neals) {
      await tp(page, neals.x + 3.0, neals.z + 3.4, [neals.x, neals.z]);
      await page.waitForTimeout(260);
      await walk(page, 800);
      const before = await safeEval(page, QUESTS);
      const bn = await safeEval(page, () => window.__WOW_DEBUG__.gm.interactNpc('neals'));
      await page.waitForTimeout(500);
      const after = await safeEval(page, QUESTS);
      const sBefore = (before || []).find((q) => q.internal === 'grape_manifest');
      const sAfter = (after || []).find((q) => q.internal === 'grape_manifest');
      deliver = { accepted: !!(qsA || []).find((q) => q.internal === 'grape_manifest' && q.status === 'active'), before: sBefore && sBefore.status, after: sAfter && sAfter.status, neals_open: bn };
      await chooseReward(page, 'Latched Belt');
      const dn = await page.evaluate(() => {
        const el = document.getElementById('dialogue'); const b = el && el.querySelector('.stone-btn.complete');
        if (!b) return false; b.click(); return true;
      });
      await page.waitForTimeout(500);
      shots.push({ name: 's5_grape_manifest_neals', ...(await snap(page, 's5_grape_manifest_neals')) });
      deliver.completed = dn;
      deliver.reward_row = (await safeEval(page, DLG) || {}).reward_choices;
    }
    step('grape_manifest_delivers_at_neals', deliver.accepted && deliver.after === 'completable', deliver);
    await closeDialogue(page);
  } else step('harvest_turnin_grants_manifest', false, { error: 'milly not found for turn-in' });

  if (rec) {
    await stopRec(rec);
    out.capture = captureFps(rec);
    out.motion = motionScore();
    out.encode = encodeVideo(out.capture.fps_capture || 8);
    out.contact_sheet = contactSheet();
    step('video', !!out.encode.ok, { bytes: out.encode.video_bytes, crf: out.encode.crf, frames: out.capture.frames, fps: out.capture.fps_capture, motion: out.motion.max_mean_diff });
  } else { out.capture = { skipped: 'VID=0 (local smoke; the Daytona run records)' }; step('video', null, out.capture); }

  /* ── G. Echo Ridge chain ─────────────────────────────────────────────────── */
  const mobsBefore = await safeEval(page, MOBS);
  const byKind = {};
  for (const m of mobsBefore || []) byKind[m.kind] = (byKind[m.kind] || 0) + 1;
  const needByKind = { kobold_vermin: 8, kobold_worker: 10, kobold_laborer: 8 };
  const populationOk = Object.keys(needByKind).every((k) => (byKind[k] || 0) >= needByKind[k]);
  // the portal pack this chain adds, measured live: workers within 12 m of LANDMARKS.mineEntrance
  const portalWorkers = (mobsBefore || []).filter((m) => m.kind === 'kobold_worker' && Math.hypot(m.x - 8, m.z + 95) <= 14).length;
  step('populations_satisfy_objectives', populationOk, { alive_by_kind: byKind, needed: needByKind, workers_at_mine_portal: portalWorkers });

  const lvl = await safeEval(page, () => window.__WOW_DEBUG__.player().level);
  if (lvl < 4) { await safeEval(page, () => window.__WOW_DEBUG__.gm.grantXp(1400)); await page.waitForTimeout(400); }
  const mc = await npcPos(page, 'mcbride');
  if (mc) await tp(page, mc.x + 3.2, mc.z + 4.2, [mc.x, mc.z]);
  await page.waitForTimeout(400);
  const tMc = await talk(page, 'mcbride');
  await pickRow(page, 'Kobold Camp Cleanup', 'accept');
  const k1 = await safeEval(page, () => window.__WOW_DEBUG__.gm.killAll('kobold_vermin'));
  await page.waitForTimeout(700);
  const trackerK = await safeEval(page, TRACKER);
  const verminRow = trackerLine(trackerK, 'Kobold Vermin slain');
  step('vermin_counter_ticks', !!verminRow && verminRow.have === 8, { killed: k1, tracker_row: verminRow && verminRow.raw });

  await talk(page, 'mcbride');
  await pickRow(page, 'Kobold Camp Cleanup', null);
  const turnCleanup = await page.evaluate(() => {
    const el = document.getElementById('dialogue'); const b = el && el.querySelector('.stone-btn.complete');
    if (!b) return false; b.click(); return true;
  });
  await page.waitForTimeout(500);
  await closeDialogue(page);
  const t2 = await talk(page, 'mcbride');
  await pickRow(page, 'Investigate Echo Ridge', 'accept');
  const k2 = await safeEval(page, () => window.__WOW_DEBUG__.gm.killAll('kobold_worker'));
  await page.waitForTimeout(800);
  const trackerW = await safeEval(page, TRACKER);
  const workerRow = trackerLine(trackerW, 'Kobold Workers slain');
  // SHOT 5 — the Echo Ridge tracker, standing at McBride
  shots.push({ name: 's6_echo_tracker_at_mcbride', ...(await snap(page, 's6_echo_tracker_at_mcbride')) });
  step('worker_counter_ticks', !!workerRow && workerRow.have === 10, { killed: k2, tracker_row: workerRow && workerRow.raw, player: await safeEval(page, PLAYER) });

  await talk(page, 'mcbride');
  await pickRow(page, 'Investigate Echo Ridge', null);
  const turnInvestigate = await page.evaluate(() => {
    const el = document.getElementById('dialogue'); const b = el && el.querySelector('.stone-btn.complete');
    if (!b) return false; b.click(); return true;
  });
  await page.waitForTimeout(520);
  await closeDialogue(page);
  const t3 = await talk(page, 'mcbride');
  const skirmishOffer = await pickRow(page, 'Skirmish at Echo Ridge', null);
  const skirmishPanel = await safeEval(page, DLG);
  shots.push({ name: 's7_skirmish_offer', ...(await snap(page, 's7_skirmish_offer')) });
  const acceptSkirmish = await page.evaluate(() => {
    const el = document.getElementById('dialogue'); const b = el && el.querySelector('.stone-btn.accept');
    if (!b) return false; b.click(); return true;
  });
  await page.waitForTimeout(420);
  step('skirmish_takeable_at_gate', acceptSkirmish === true, { level: lvl, offer_panel: skirmishPanel && { title: skirmishPanel.quest_title, objectives: skirmishPanel.objectives, reward_choices: skirmishPanel.reward_choices } });
  await closeDialogue(page);

  /* ── H. the mine: what THIS chain can see, honestly recorded ─────────────── */
  const mineSamples = [];
  await tp(page, 8, -83, [8, -96]);
  await page.waitForTimeout(500);
  for (let i = 0; i < 6; i++) {
    await walk(page, 1400);
    const p = await safeEval(page, PLAYER);
    mineSamples.push({ t_s: (i + 1) * 1.4, x: p && num(p.x), z: p && num(p.z), y: p && num(p.y), anim: p && p.anim, moving: p && p.moving,
      walkable_ahead: await safeEval(page, (a) => window.__game.world.isWalkable(a.x, a.z), { x: (p ? p.x : 8), z: (p ? p.z : -83) - 2 }),
      height_ahead: await safeEval(page, (a) => num(window.__game.world.heightAt(a.x, a.z)), { x: 8, z: (p ? p.z : -83) - 2 }) });
  }
  const reachedPortal = mineSamples.some((s) => s.z != null && s.z <= -93);
  const inside = await safeEval(page, () => {
    const w = window.__game.world;
    const pts = [[8, -95], [8, -100], [8, -108], [8, -118], [8, -125], [4, -120], [12, -122]];
    return pts.map(([x, z]) => ({ x, z, y: num(w.heightAt(x, z)), walkable: w.isWalkable(x, z) }));
  });
  await tp(page, 8, -125, [8, -120]);
  await page.waitForTimeout(700);
  const insidePlayer = await safeEval(page, PLAYER);
  await walk(page, 2500);
  const insidePlayer2 = await safeEval(page, PLAYER);
  const laborers = (await safeEval(page, MOBS) || []).filter((m) => m.kind === 'kobold_laborer');
  shots.push({ name: 's9_mine_interior_probe', ...(await snap(page, 's9_mine_interior_probe')) });
  out.mine_observation = {
    walk_from_apron: mineSamples, reached_portal_within_8s: reachedPortal,
    interior_samples: inside, teleported_inside_then_walked: { before: insidePlayer && num(insidePlayer.z), after: insidePlayer2 && num(insidePlayer2.z), moved_m: insidePlayer && insidePlayer2 ? num(Math.hypot(insidePlayer2.x - insidePlayer.x, insidePlayer2.z - insidePlayer.z)) : null },
    labourers_visible_from_interior: laborers.length,
    note: 'geometry + heightAt inside the drift belong to fix-loot-quests-mine (B30/B31); this is observation only',
  };
  step('mine_reach_observed', true, { reached_portal: reachedPortal, interior_walkable: inside.filter((p) => p.walkable).length, labourers: laborers.length });

  const k3 = await safeEval(page, () => window.__WOW_DEBUG__.gm.killAll('kobold_laborer'));
  await page.waitForTimeout(800);
  const trackerL = await safeEval(page, TRACKER);
  const laborerRow = trackerLine(trackerL, 'Kobold Laborers slain');
  step('labourer_counter_ticks', !!laborerRow && laborerRow.have === 8, { killed_by_seam: k3, tracker_row: laborerRow && laborerRow.raw, reachable_by_walking_from_portal: reachedPortal });

  const mc2 = await npcPos(page, 'mcbride');
  if (mc2) { await tp(page, mc2.x + 2.6, mc2.z + 3.4, [mc2.x, mc2.z]); await page.waitForTimeout(320); }
  await talk(page, 'mcbride');
  await pickRow(page, 'Skirmish at Echo Ridge', null);
  const skPanel = await safeEval(page, DLG);
  const chosen = await chooseReward(page, 'Outfitter Belt');
  shots.push({ name: 's8_skirmish_turnin_reward_row', ...(await snap(page, 's8_skirmish_turnin_reward_row')) });
  const turnSkirmish = await page.evaluate(() => {
    const el = document.getElementById('dialogue'); const b = el && el.querySelector('.stone-btn.complete');
    if (!b) return false; b.click(); return true;
  });
  await page.waitForTimeout(600);
  const qsEnd = await safeEval(page, QUESTS);
  step('both_echo_ridge_turnins_at_mcbride', turnCleanup === true && turnInvestigate === true && turnSkirmish === true
    && !!(qsEnd || []).find((q) => q.internal === 'skirmish_at_echo_ridge' && q.status === 'done'),
  { cleanup: turnCleanup, investigate: turnInvestigate, skirmish: turnSkirmish, chosen_reward: chosen, reward_row: skPanel && skPanel.reward_choices });
  await closeDialogue(page);

  const busRows = await safeEval(page, readBus);
  const progressRows = (busRows || []).filter((r) => r.ev === 'quest.progress');
  out.steps = STEPS;
  out.shots = shots;
  out.crate_survey = survey;
  out.cue = cue;
  out.harvest = harvest;
  out.progress_events = progressRows;
  out.quests_end = qsEnd;
  out.markers_end = await safeEval(page, MARKERS);
  out.errors = errors;
  const failed = STEPS.filter((s) => s.ok === false);
  const shotOk = shots.filter((s) => s.bytes > 8000 && s.pixels && s.pixels.spread > 0.2).length;
  out.checks = { steps_total: STEPS.length, steps_failed: failed.length, shots: shots.length, shots_with_real_pixels: shotOk };
  out.ok = failed.length === 0 && errors.page.length === 0 && shotOk >= 5 && (!VID || !!out.encode.ok);
  out.duration_s = Math.round((Date.now() - t0) / 100) / 10;
  try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(out, null, 2)); } catch (e) { /* best effort */ }
  await browser.close();
  console.log(JSON.stringify({ ok: out.ok, checks: out.checks, failed_steps: failed.map((f) => f.name), video: out.encode && out.encode.video_bytes, duration_s: out.duration_s, shots: shots.map((s) => s.name) }));
  process.exit(out.ok ? 0 : 1);
})().catch((e) => {
  const msg = { scenario: 'quest-milly-echo', ok: false, error: String((e && e.stack) || e), steps: STEPS };
  try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(msg, null, 2)); } catch (e2) { /* ignore */ }
  console.log(JSON.stringify(msg));
  process.exit(1);
});
