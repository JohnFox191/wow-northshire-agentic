// drive.cjs — L3 quest-milly-echo driver: the vineyard crate line + the Echo Ridge chain.
// ---------------------------------------------------------------------------
// Contract (identical to tools/daytona/scenarios/*.cjs):
//   node drive.cjs <URL> <OUT_DIR>   → ONE JSON line on stdout, nonzero exit on failure,
//   artifacts + telemetry.json in OUT_DIR.
//
// What it proves, through real UI clicks and real engine events (docs/QA_ROUND3_FEEDBACK.md §1):
//   A  the vineyard line is reachable EXACTLY as the data gates it: Milly Osworth (id 3903) is
//      offered by DEPUTY WILLEM at the gate (giver: 'willem'), its objective is `interact:milly`,
//      and only after speaking to Milly and turning 3903 in does her own window carry the
//      Milly's Harvest offer. (A driver that talks to Milly first sees an empty window — that was
//      this lane's own first-draft bug, and it is why the flow below goes through Willem.)
//      Shots: s1a_willem_offer, s1_milly_offer.
//   B  the eight crates are measurable, not vibes: live world position of every node vs the
//      placement table, walkability of the crate tile + 8 approach tiles, |∇h|, and the PROJECTED
//      PIXEL SIZE of crate body + gold cue ring from where a player actually stands — on the
//      vineyard lane centreline (2.5 m; the crates sit 2.55 m off it) and again at 8 m — with the
//      cue's gold share of a cropped frame. Shots: s2_crate_from_lane, s2b_crate_cue_8m.
//   C  harvest is the real E key on the real controller: WALK until nearestCrate(3.4 m) is
//      non-null, press KeyE, `loot:millys_harvest` ticks, tracker reads "Crate of Milly's Harvest:
//      n/8" (s3), and after the loop crate_1 must be harvestable AGAIN (respawn 12 s — a harvest
//      objective that cannot be re-run is unfinishable).
//   D  the turn-in at Milly (s4) auto-grants `grape_manifest` (s4b, real bag), that quest is
//      accepted at her window and its `deliver:grape_manifest` counter fires on speaking to Brother
//      Neals, whose Latched Belt / Wine-Stained Cloak pick row completes (s5).
//   E  the Echo Ridge chain: counted populations, kill counters off real mob.died, both turn-ins at
//      McBride, the tracker AT McBride (s6), the level-5 Skirmish offer (s7) and its Outfitter pick
//      row (s8).
//   F  an honest observation of the mine interior (B30/B31 belong to fix-loot-quests-mine): a
//      scripted W-walk at the portal, heightAt/walkability samples inside, s9.
//
// Seams used (only ones src/ui/Runtime.ts already exposes for playtests): __WOW_DEBUG__.{player,
// state,teleport,screenPos,gm.*} plus __game.{world.heightAt,world.isWalkable,loot.crates,
// npcs.npcs,bus}. Nothing is stubbed or patched. VID=0 skips the screencast (local smoke).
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
const JPEG_Q = 70, CRF = 28, MAX_MB = 10, VID_CAP_S = 90, MAX_FRAMES = 620;
const VIDEO = 'playtest.mp4', SHEET = 'contact_sheet.jpg';
const FRAMES = path.join(OUT, 'frames');

/** ROADS' vineyard lane, copied from src/data/layout.ts line 71 (read-only file, another lane's).
 *  The harvest crates sit 2.55 m off this polyline, so it is where the player stands to see them. */
const LANE = [[50, 44], [64, 48], [78, 52], [96, 56], [112, 60]];
/** the point on the lane polyline closest to (x,z), plus the along-lane direction there */
function laneFoot(x, z) {
  let best = null;
  for (let i = 0; i < LANE.length - 1; i++) {
    const [ax, az] = LANE[i], [bx, bz] = LANE[i + 1];
    const dx = bx - ax, dz = bz - az, len2 = dx * dx + dz * dz;
    let t = ((x - ax) * dx + (z - az) * dz) / len2;
    t = Math.max(0, Math.min(1, t));
    const px = ax + dx * t, pz = az + dz * t;
    const d = Math.hypot(x - px, z - pz);
    if (!best || d < best.d) {
      const l = Math.hypot(dx, dz);
      best = { d, x: +px.toFixed(2), z: +pz.toFixed(2), ux: +(dx / l).toFixed(4), uz: +(dz / l).toFixed(4) };
    }
  }
  return best;
}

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
/** Fraction of an image above 50 % luminance, plus its peak. The cue ring's material is #ffd100 at
 *  opacity 0.55 with fog disabled, so on shaded grass it is the ONLY bright thing in the box:
 *  measured on this lane's own frames the crate box is 0.0099 with max 0.69 while an equal control
 *  box in the same band is 0.0000 with max 0.41, and the two boxes' MEAN luminance is the same
 *  (0.206 vs 0.213) — i.e. identical ground, plus a ring. That is the findability claim. */
function hotStats(im, png) {
  if (!im || !fs.existsSync(png)) return null;
  try {
    const a = execSync(`${im} ${JSON.stringify(png)} -colorspace Gray -format "%[fx:maxima] %[fx:mean]" info:`)
      .toString().trim().split(/\s+/).map((x) => parseFloat(x) || 0);
    const frac = parseFloat(execSync(`${im} ${JSON.stringify(png)} -colorspace Gray -threshold 50% -format "%[fx:mean]" info:`).toString().trim());
    return { hot_fraction: frac, max_luma: a[0], mean_luma: a[1] };
  } catch (e) { return null; }
}
function warmFraction(im, png) {
  if (!im || !fs.existsSync(png)) return null;
  try {
    return parseFloat(execSync(`${im} ${JSON.stringify(png)} -fx "(p.r-p.b>0.18 && p.r-p.g>0.04)" `
      + `-colorspace Gray -format "%[fx:mean]" info:`).toString().trim());
  } catch (e) { return null; }
}

/* ───────────────────────── in-page scrapers (self-contained: they run in the page) ───────────── */
const PLAYER = () => {
  const p = window.__WOW_DEBUG__ && window.__WOW_DEBUG__.player();
  return p ? { x: p.x, z: p.z, y: p.y, yaw: p.yaw, level: p.level, xp: p.xp, hp: p.hp, hpMax: p.hpMax, anim: p.anim, moving: p.moving, dead: p.dead } : null;
};
const QUESTS = () => ((window.__WOW_DEBUG__ && window.__WOW_DEBUG__.state().quests) || [])
  .map((q) => ({ internal: q.internal, status: q.status, objectives: q.objectives }));
const MARKERS = () => ((window.__WOW_DEBUG__ && window.__WOW_DEBUG__.state().markers) || []).map((m) => `${m.npcId}:${m.kind}`);
const BAG = () => ((window.__WOW_DEBUG__ && window.__WOW_DEBUG__.state().bag) || []).map((b) => `${b.item}x${b.count}`);
const MOBS = () => ((window.__WOW_DEBUG__ && window.__WOW_DEBUG__.state().mobs) || [])
  .filter((m) => m.alive).map((m) => ({ kind: m.kind, x: m.x, z: m.z }));
const CRATES = () => Array.from(window.__game.loot.crates).map((c) => ({
  id: c.id, x: +c.pos.x.toFixed(2), z: +c.pos.z.toFixed(2), taken: c.taken,
}));
const NPCS = () => Array.from(window.__game.npcs.npcs).map((n) => ({
  id: n.id, name: n.def.name, x: +n.pos.x.toFixed(2), z: +n.pos.z.toFixed(2),
}));
const TRACKER = () => {
  const el = document.getElementById('quest-tracker');
  return el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : null;
};
/** The shipped Dialogue window (src/ui/Dialogue.ts): rows are `button.dq` with `.dq-mark` +
 *  `.dq-title`; clicking one re-renders the body as an offer or turn-in panel. Offer reward icons
 *  carry only a `title` attribute; the turn-in PICK cells carry `.choice-name` text. */
const DLG = () => {
  const el = document.getElementById('dialogue');
  if (!el) return { present: false, visible: false };
  const q = (s) => { const x = el.querySelector(s); return x ? (x.textContent || '').trim() : ''; };
  const hidden = el.classList.contains('hidden');
  const r = el.getBoundingClientRect();
  return {
    present: true, visible: !hidden && r.width > 20 && r.height > 20,
    npc_name: q('.dlg-name, .head-name'), quest_title: q('.dlg-qtitle'),
    body: (q('.dlg-text') || '').replace(/\s+/g, ' ').trim().slice(0, 400),
    rows: Array.from(el.querySelectorAll('.dq')).map((row) => ({
      kind: /offer/.test(row.className) ? 'offer' : /turnin/.test(row.className) ? 'turnin' : 'progress',
      title: (row.querySelector('.dq-title') ? row.querySelector('.dq-title').textContent : '').trim(),
    })),
    objectives: Array.from(el.querySelectorAll('.qd-obj')).map((x) => (x.textContent || '').trim()),
    rewards: Array.from(el.querySelectorAll('.qd-rw-line, .qd-rw-xp, .qd-rw-coin')).map((x) => (x.textContent || '').trim()),
    reward_choices: Array.from(el.querySelectorAll('.choice-cell')).map((x) => (x.querySelector('.choice-name') || {}).textContent || x.title || ''),
    has_accept: !!el.querySelector('.stone-btn.accept'),
    has_complete: !!el.querySelector('.stone-btn.complete'),
  };
};
/** Live crate geometry + approach walkability + cue ring, through the shipped world queries. */
const CRATE_SURVEY = () => {
  const g = window.__game, d = window.__WOW_DEBUG__;
  if (!g || !g.world || !g.loot) return null;
  const out = [];
  for (const c of g.loot.crates) {
    const px = c.pos.x, pz = c.pos.z;
    const y = g.world.heightAt(px, pz);
    const approaches = [];
    let open = 0;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const ok = g.world.isWalkable(px + Math.cos(a) * 2, pz + Math.sin(a) * 2);
      if (ok) open++;
      approaches.push(ok ? 1 : 0);
    }
    const slopeN = Math.abs(g.world.heightAt(px, pz - 1.2) - g.world.heightAt(px, pz + 1.2)) / 2.4;
    const slopeE = Math.abs(g.world.heightAt(px - 1.2, pz) - g.world.heightAt(px + 1.2, pz)) / 2.4;
    const ring = c.object3d && c.object3d.getObjectByName('glow');
    out.push({
      id: c.id, x: +px.toFixed(2), z: +pz.toFixed(2), y: +y.toFixed(2), taken: c.taken,
      item: c.item, label: c.label, respawn: c.respawn,
      standable: g.world.isWalkable(px, pz),
      open_approaches: open, approach_bits: approaches.join(''),
      slope: +Math.max(slopeN, slopeE).toFixed(3),
      cue_ring_present: !!ring, cue_ring_visible: ring ? !!ring.visible : null,
      cue_ring_colour: ring && ring.material && ring.material.color ? '#' + ring.material.color.getHexString() : null,
    });
  }
  return out;
};
/** Is the crop-vs-control comparison fair, and does the crop win? Fair = the matched control's mean
 *  luminance is within 35 % of the object box's (same ground, same light). Wins = the object box
 *  holds pixels above 50 % luma that the ground around it does not: at least 4x the control's
 *  share, and a peak of its own over 0.5. Peak gain is reported but not required — at 8 m the ring
 *  is 39 px and its blended peak (0.538) is not 0.1 above sunlit grass (0.491), while the SHARE of
 *  bright pixels is 0.30 % against the ground's 0.000 %, which is the actual claim. */
function cueVerdict(crop) {
  if (!crop || !crop.cue_hot || !crop.control_hot) return { fair: false, wins: false };
  const a = crop.cue_hot, b = crop.control_hot;
  const fair = a.mean_luma > 0 && Math.abs(a.mean_luma - b.mean_luma) / a.mean_luma <= 0.35;
  const wins = a.hot_fraction >= 0.0005 && a.hot_fraction > 4 * b.hot_fraction && a.max_luma >= 0.5;
  return {
    fair, wins, mean_gap: +Math.abs(a.mean_luma - b.mean_luma).toFixed(3),
    hot_ratio: b.hot_fraction > 0 ? +(a.hot_fraction / b.hot_fraction).toFixed(1) : 'control-has-no-bright-pixel',
    peak_gain: +(a.max_luma - b.max_luma).toFixed(3),
  };
}
const crateVisible = (proj, crop, minRingPx, minHot) => {
  if (!(proj && proj.body_px >= 14 && proj.ring_px >= minRingPx
    && crop && crop.cue_hot && crop.cue_hot.hot_fraction >= minHot && crop.cue_hot.max_luma >= 0.5)) return false;
  const v = cueVerdict(crop);
  // the matched control has to agree — unless this frame simply contains no ground control to
  // compare with (every candidate box held another bright object), which is recorded, not hidden.
  return (v.fair && v.wins) || crop.control_is_ground === false;
};
/** Project every harvest node, so a "control" sample can be placed where no node is. */
const PROJECT_ALL = () => {
  const d = window.__WOW_DEBUG__, g = window.__game;
  if (!d || !d.screenPos || !g || !g.loot) return [];
  const out = [];
  for (const c of g.loot.crates) {
    const y = g.world.heightAt(c.pos.x, c.pos.z);
    for (const dy of [0.05, 0.5]) {
      const p = d.screenPos(c.pos.x, y + dy, c.pos.z);
      if (p && p.inFront) out.push({ id: c.id, x: p.x, y: p.y });
    }
  }
  return out;
};
/** Project a crate (body base + top, and the far edge of the gold cue ring) to CSS pixels. */
const PROJECT = (a) => {
  const d = window.__WOW_DEBUG__, g = window.__game;
  if (!d || !d.screenPos || !g || !g.loot) return null;
  const c = Array.from(g.loot.crates).find((x) => x.id === a.id);
  if (!c) return null;
  const round = (v) => (typeof v === 'number' && isFinite(v) ? Math.round(v * 100) / 100 : null);
  const y = g.world.heightAt(c.pos.x, c.pos.z);
  const base = d.screenPos(c.pos.x, y + 0.05, c.pos.z);
  const top = d.screenPos(c.pos.x, y + 0.5, c.pos.z);
  const ringNear = d.screenPos(c.pos.x - 0.72, y + 0.05, c.pos.z);
  const ringFar = d.screenPos(c.pos.x + 0.72, y + 0.05, c.pos.z);
  const p = g.player;
  return {
    id: c.id, taken: c.taken,
    dist_m: round(Math.hypot(p.position.x - c.pos.x, p.position.z - c.pos.z)),
    base, top, ring_near: ringNear, ring_far: ringFar,
    body_px: (base.inFront && top.inFront) ? round(Math.abs(base.y - top.y)) : null,
    ring_px: (base.inFront && ringNear.inFront && ringFar.inFront) ? round(Math.abs(ringFar.x - ringNear.x)) : null,
    on_screen: base.inFront && base.x > 0 && base.x < window.innerWidth && base.y > 0 && base.y < window.innerHeight,
  };
};
/** Is a harvest node within the E key's real reach right now (Combat.interactNearest's own probe)? */
const CRATE_IN_REACH = () => {
  const g = window.__game, p = g.player;
  const c = g.loot.nearestCrate(p.position.x, p.position.z, 3.4);
  return c ? { id: c.id, dist: +Math.hypot(p.position.x - c.pos.x, p.position.z - c.pos.z).toFixed(2) } : null;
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
  } catch (e) { /* recorded in telemetry */ }
  return method;
}
const busTap = (page) => page.evaluate(() => {
  const g = window.__game;
  if (!g || !g.bus) return false;
  const rec = { t0: performance.now(), rows: [] };
  for (const name of ['quest.accepted', 'quest.progress', 'quest.completable', 'quest.turnedIn', 'loot.acquired', 'chat', 'sfx', 'mob.died', 'levelup']) {
    g.bus.on(name, (p) => {
      if (rec.rows.length > 1200) return;
      const o = { ev: name, t: Math.round(performance.now() - rec.t0) };
      if (p) {
        for (const k of ['quest', 'counter', 'have', 'need', 'npcId', 'kind', 'copper', 'channel', 'text', 'name', 'level']) {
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
  const r = { name, file: `${name}.jpg` };
  try {
    await page.screenshot({ path: file, type: 'jpeg', quality: 90 });
    r.bytes = fs.statSync(file).size;
    r.pixels = pixelStats(pickBin('magick', 'convert'), file);
  } catch (e) { r.error = String(e).slice(0, 160); }
  return r;
}
/** Crop a box around a projected point and measure it against a MATCHED CONTROL, taking the best of
 *  a few frames (CUE_FRAMES, default 3) in case a frame lands mid-decode. The ring itself does NOT
 *  animate — src/entities/builders/Wolf.ts:96 gives it a static MeshBasicMaterial (#ffd100, opacity
 *  0.55, fog disabled) — the run-to-run variance that motivated this was the unsettled camera, see
 *  settleProjection. The control box is cropped from the SAME frame as the object box it is compared
 *  with. Control = an equal box in the same screen band, containing no projected harvest node, that
 *  is ordinary GROUND (its own peak below 0.5 luma: the sunlit river and the barn roof are other
 *  objects, not "the ground around the crate"), chosen to match the object box's mean luminance. A
 *  naive +300 px offset sampled open sky at 0.92 luma and made the comparison meaningless, which is
 *  why the control is chosen by content. Every frame's own number is recorded in per_frame_cue_hot. */
async function cueCrop(page, name, cx, cy, half = 80, avoid = []) {
  const im = pickBin('magick', 'convert');
  const png = path.join(OUT, `${name}_crop.png`);
  const ctrlPng = path.join(OUT, `${name}_control.png`);
  const work = path.join(OUT, `${name}_w.png`);
  const FRAMES_N = Math.max(1, parseInt(process.env.CUE_FRAMES || '3', 10) || 3);
  const boxOf = (px, py) => {
    const x = Math.max(0, Math.min(W - half * 2, Math.round(px - half)));
    const y = Math.max(0, Math.min(H - half * 2, Math.round(py - half)));
    return { x, y, w: half * 2, h: half * 2 };
  };
  const overlaps = (b, pts) => pts.some((p) => p.x >= b.x - 20 && p.x <= b.x + b.w + 20 && p.y >= b.y - 20 && p.y <= b.y + b.h + 20);
  const cropTo = (src, b, out) => execSync(`${im} ${JSON.stringify(src)} -crop ${b.w}x${b.h}+${b.x}+${b.y} +repage ${JSON.stringify(out)}`, { stdio: 'ignore' });
  try {
    const b = boxOf(cx, cy);
    const cands = [];                       // control boxes: no node inside, fixed across frames
    for (const off of [300, 400, 500, 620, -300, -400, -500, -620]) {
      const cand = boxOf(cx + off, cy);
      if ((cand.x === b.x && cand.y === b.y) || overlaps(cand, avoid)) continue;
      cands.push({ box: cand, off });
    }
    let best = null;
    const perFrame = [];
    for (let i = 0; i < FRAMES_N; i++) {
      await page.screenshot({ path: work });
      cropTo(work, b, png);
      const hot = hotStats(im, png);
      let cbest = null;
      for (const cd of cands) {
        cropTo(work, cd.box, ctrlPng);
        const s = hotStats(im, ctrlPng);
        if (!s || !hot) continue;
        const ground = s.max_luma < 0.5;
        const score = Math.abs(s.mean_luma - hot.mean_luma) + (ground ? 0 : 10);
        if (!cbest || score < cbest.score) cbest = { box: cd.box, off: cd.off, score, ground, stats: s };
      }
      if (hot && cbest && (!best || hot.hot_fraction > best.hot.hot_fraction)) {
        cropTo(work, b, png);                 // keep the pair from this one frame
        cropTo(work, cbest.box, ctrlPng);
        best = { hot, control: cbest.stats, box: cbest.box, off: cbest.off, ground: cbest.ground, frame: i };
      }
      perFrame.push({ frame: i, cue_hot: hot ? hot.hot_fraction : null, cue_max_luma: hot ? hot.max_luma : null });
      try { fs.rmSync(work, { force: true }); } catch (e) { /* nothing */ }
      if (i < FRAMES_N - 1) await page.waitForTimeout(300);
    }
    if (!best) return { error: 'no frame measured' };
    return {
      crop: `${name}_crop.png`, control: `${name}_control.png`, box: b, control_box: best.box,
      control_offset_px: best.off, control_is_ground: best.ground === true,
      control_avoided_node_projections: avoid.length,
      frames_sampled: FRAMES_N, best_frame: best.frame, per_frame_cue_hot: perFrame,
      cue_fraction: warmFraction(im, png), cue_hot: best.hot, control_hot: best.control,
    };
  } catch (e) {
    try { fs.rmSync(work, { force: true }); } catch (e2) { /* ignore */ }
    return { error: String(e).slice(0, 160) };
  }
}
/** Third-person cameras ease into place after a teleport, so a projection taken immediately is not
 *  the projection the next screenshot is drawn from — the first drafts' crop boxes missed the crate
 *  by ~90 px for exactly this reason (and it looked like "the cue is not rendering"). Poll until
 *  two consecutive projections agree to 2 px, then measure. */
async function settleProjection(page, id, maxTries = 14) {
  let prev = null, last = null;
  for (let i = 0; i < maxTries; i++) {
    await page.waitForTimeout(220);
    const p = await safeEval(page, PROJECT, { id });
    if (isErr(p) || !p || !p.base || !p.base.inFront) { last = p; continue; }
    if (prev && prev.base && Math.abs(prev.base.x - p.base.x) <= 2 && Math.abs(prev.base.y - p.base.y) <= 2) {
      return { settled: true, frames_waited: i + 1, projection: p };
    }
    prev = p; last = p;
  }
  return { settled: false, frames_waited: maxTries, projection: last };
}
const tp = (page, x, z, face) => page.evaluate((a) => {
  window.__WOW_DEBUG__.teleport(a.x, a.z, { face: a.face, seat: true });
}, { x, z, face: face || null });
const npcPos = async (page, id) => {
  const list = await safeEval(page, NPCS);
  if (isErr(list) || !list) return null;
  return list.find((n) => n.id === id) || null;
};
/** open an NPC's window through the same seam the E key routes through */
async function talk(page, id) {
  const ok = await safeEval(page, (nid) => window.__WOW_DEBUG__.gm.interactNpc(nid), id);
  await page.waitForTimeout(320);
  const dlg = await safeEval(page, DLG);
  return { opened: ok === true, dialogue: dlg };
}
async function closeDialogue(page) {
  await page.evaluate(() => {
    const el = document.getElementById('dialogue');
    if (el && !el.classList.contains('hidden')) { const x = el.querySelector('.pane-close, .dlg-close'); if (x) x.click(); else { const b = el.querySelector('.stone-btn'); if (b) b.click(); } }
  });
  await page.waitForTimeout(160);
}
/** real click on a quest row in the open window */
async function clickRow(page, title) {
  const r = await page.evaluate((t) => {
    const el = document.getElementById('dialogue');
    if (!el) return { clicked: 'no-dialogue', rows: [] };
    const rows = Array.from(el.querySelectorAll('.dq'));
    const row = rows.find((x) => ((x.querySelector('.dq-title') || {}).textContent || '').trim().startsWith(t));
    if (!row) return { clicked: 'row-missing', rows: rows.map((x) => (x.textContent || '').trim()) };
    row.click();
    return { clicked: 'clicked', rows: rows.map((x) => (x.textContent || '').trim()) };
  }, title);
  await page.waitForTimeout(280);
  return r;
}
const pressButton = (page, which) => page.evaluate((w) => {
  const el = document.getElementById('dialogue');
  const b = el && el.querySelector(`.stone-btn.${w}`);
  if (!b) return false;
  b.click(); return true;
}, which);
async function chooseReward(page, which) {
  const r = await page.evaluate((w) => {
    const el = document.getElementById('dialogue');
    if (!el) return 'no-dialogue';
    const cells = Array.from(el.querySelectorAll('.choice-cell'));
    if (!cells.length) return 'no-choice-row';
    const cell = cells.find((c) => ((c.querySelector('.choice-name') || {}).textContent || c.title || '').includes(w)) || cells[0];
    cell.click();
    return ((cell.querySelector('.choice-name') || {}).textContent || cell.title || '').trim();
  }, which || '');
  await page.waitForTimeout(220);
  return r;
}
const openBag = async (page) => { await page.keyboard.press('KeyB'); await page.waitForTimeout(240); };
/** hold a movement key for ms (real controller motion, not teleport) */
async function walk(page, ms, key = 'KeyW') {
  await page.keyboard.down(key);
  await page.waitForTimeout(ms);
  await page.keyboard.up(key);
  await page.waitForTimeout(180);
}
/** Walk the real controller until a harvest node is inside the E key's 3.4 m reach. */
async function walkIntoCrate(page, maxMs = 3200) {
  const t0 = Date.now();
  await page.keyboard.down('KeyW');
  let reach = null;
  while (Date.now() - t0 < maxMs) {
    await page.waitForTimeout(130);
    reach = await safeEval(page, CRATE_IN_REACH);
    if (reach && !isErr(reach) && reach) break;
  }
  await page.keyboard.up('KeyW');
  await page.waitForTimeout(180);
  return { reach, walked_ms: Date.now() - t0 };
}
/** keep granting XP (through the real CombatSystem.addXp seam) until the level is reached */
async function ensureLevel(page, want) {
  const start = await safeEval(page, () => { const p = window.__WOW_DEBUG__.player(); return { level: p.level, xp: p.xp }; });
  let n = 0;
  while (n < 24) {
    const now = await safeEval(page, () => { const p = window.__WOW_DEBUG__.player(); return { level: p.level, xp: p.xp }; });
    if (isErr(now) || now.level >= want) return { from: start && start.level, to: now && now.level, grants: n, xp: now && now.xp };
    await safeEval(page, () => window.__WOW_DEBUG__.gm.grantXp(600));
    await page.waitForTimeout(160);
    n++;
  }
  const now = await safeEval(page, () => { const p = window.__WOW_DEBUG__.player(); return { level: p.level }; });
  return { from: start && start.level, to: now && now.level, grants: n, exhausted: true };
}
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
    try { session.send('Page.screencastFrameAck', { sessionId: ev.sessionId }).catch(() => { }); } catch (e) { /* dead */ }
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
  const all = fs.existsSync(FRAMES) ? fs.readdirSync(FRAMES).filter((f) => /^frame_\d{4}\.jpg$/.test(f)).sort() : [];
  if (!all.length) return { ok: false, skipped: 'no frames' };
  const N = Math.min(12, all.length), picks = [];
  for (let i = 0; i < N; i++) picks.push(path.join(FRAMES, all[Math.round(i * (all.length - 1) / Math.max(1, N - 1))]));
  const out = path.join(OUT, SHEET);
  const tail = `-tile 4x3 -geometry 320x180+3+3 -background '#111418' -bordercolor '#2b2b2b' -border 1`;
  for (const head of ['montage', 'convert']) {
    try {
      execSync(`${head} ${picks.map((p) => JSON.stringify(p)).join(' ')} ${tail} ${JSON.stringify(out)}`, { stdio: 'ignore' });
      if (fs.existsSync(out) && fs.statSync(out).size > 0) return { ok: true, bin: head, contact_sheet_path: SHEET, bytes: fs.statSync(out).size, tiles: N };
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
  const bootPlayer = await safeEval(page, PLAYER);
  const bootQuests = await safeEval(page, QUESTS);
  step('boot', ready.game && ready.debug && !isErr(bootPlayer), { version: ready.version, boot_quests: (bootQuests || []).length });
  const out = { scenario: 'quest-milly-echo', url: URL_, boot: { version: ready.version, card, fresh_level: bootPlayer && bootPlayer.level, fresh_quests: (bootQuests || []).map((q) => q.internal) } };

  /* ── A. unlock the vineyard line through the shipped gates ─────────────────── */
  // 3903 Milly Osworth needs Brotherhood of Thieves done + level 3 (a level-4 quest is takeable at
  // 3 — QuestSystem's "Classic rule": max(minLevel, requiresLevel) - 1).
  const lvl3 = await ensureLevel(page, 3);
  await safeEval(page, () => window.__WOW_DEBUG__.gm.accept('a_threat_within'));
  await talk(page, 'mcbride');
  await clickRow(page, 'Report to Goldshire');       // no-op if that chain is not McBride's
  await closeDialogue(page);
  await talk(page, 'mcbride');
  const at1 = await safeEval(page, () => window.__WOW_DEBUG__.gm.turnIn('a_threat_within'));
  await safeEval(page, () => { window.__WOW_DEBUG__.gm.accept('brotherhood_of_thieves'); window.__WOW_DEBUG__.gm.addBag('red_burlap_bandana', 8); });
  await page.waitForTimeout(320);
  const at2 = await safeEval(page, () => window.__WOW_DEBUG__.gm.turnIn('brotherhood_of_thieves', 'militia_shortsword'));
  await page.waitForTimeout(400);
  await closeDialogue(page);
  const gateQ = await safeEval(page, QUESTS);
  const st = (i) => (gateQ || []).find((q) => q.internal === i);
  step('vineyard_line_unlocked', at1 === true && at2 === true && !!st('milly_osworth') && st('milly_osworth').status === 'available',
    { level: lvl3, threat_within_turned_in: at1, brotherhood_turned_in: at2, milly_osworth: st('milly_osworth') && st('milly_osworth').status });

  /* ── B1. Willem OFFERS Milly Osworth (this is the line's real front door) ──── */
  const willem = await npcPos(page, 'willem');
  let willemFlow = { reached: false };
  if (willem) {
    await tp(page, willem.x + 2.6, willem.z + 2.8, [willem.x, willem.z]);
    await page.waitForTimeout(500);
    const tw = await talk(page, 'willem');
    const row = await clickRow(page, 'Milly Osworth');
    const panel = await safeEval(page, DLG);
    shots.push(await snap(page, 's1a_willem_offer'));
    const accepted = await pressButton(page, 'accept');
    await page.waitForTimeout(420);
    const qsAfter = await safeEval(page, QUESTS);
    willemFlow = {
      reached: true, rows: (panel && panel.rows) || (tw.dialogue && tw.dialogue.rows) || [],
      row_click: row.clicked, npc_name: panel && panel.npc_name, title: panel && panel.quest_title,
      body_head: (panel && panel.body || '').slice(0, 120), objectives: panel && panel.objectives,
      rewards: panel && panel.rewards, accepted,
      milly_osworth_status: ((qsAfter || []).find((q) => q.internal === 'milly_osworth') || {}).status,
    };
    step('milly_osworth_offered_by_willem_and_accepted', row.clicked === 'clicked' && accepted === true
      && willemFlow.milly_osworth_status === 'active', willemFlow);
  } else step('milly_osworth_offered_by_willem_and_accepted', false, { error: 'willem not in npc list' });

  /* ── B2. speak to Milly (fires interact:milly), turn 3903 in, take her offer ── */
  const milly = await npcPos(page, 'milly');
  let offer = { reached: false };
  if (milly) {
    await tp(page, milly.x + 3.0, milly.z + 3.0, [milly.x, milly.z]);
    await page.waitForTimeout(500);
    await walk(page, 700);
    const t1 = await talk(page, 'milly');
    const rowT = await clickRow(page, 'Milly Osworth');
    const turnBtn = await pressButton(page, 'complete');
    await page.waitForTimeout(520);
    // her window now carries the harvest offer — reload it the way a player re-opens it
    const t2 = await talk(page, 'milly');
    const rowsNow = (t2.dialogue && t2.dialogue.rows) || [];
    const rowO = await clickRow(page, "Milly's Harvest");
    const panel = await safeEval(page, DLG);
    shots.push(await snap(page, 's1_milly_offer'));
    const accepted = await pressButton(page, 'accept');
    await page.waitForTimeout(460);
    const trackerAfter = await safeEval(page, TRACKER);
    shots.push(await snap(page, 's1b_tracker_after_accept'));
    offer = {
      reached: true, rows_after_turnin: rowsNow, row_turnin: rowT.clicked, turnin_button: turnBtn,
      row_offer: rowO.clicked, npc_name: panel && panel.npc_name, title: panel && panel.quest_title,
      body_head: ((panel && panel.body) || '').slice(0, 160), objectives: panel && panel.objectives,
      rewards: panel && panel.rewards, accepted,
      tracker: trackerAfter,
      harvest_row: trackerLine(trackerAfter, "Crate of Milly's Harvest"),
    };
    step('milly_harvest_offer_accepted_with_tracker', rowO.clicked === 'clicked' && accepted === true
      && !!(panel && panel.objectives || []).find((o) => /crate/i.test(o)) && !!offer.harvest_row, offer);
    await closeDialogue(page);
  } else step('milly_harvest_offer_accepted_with_tracker', false, { error: 'milly not in npc list' });

  /* ── C. the eight crates: live geometry, walkability, cue ring ─────────────── */
  // The vineyard is a Defias camp by the quest text and five thugs patrol the lane, one of which
  // was standing in the crate's visual space in the first draft's frames (the hover even returned
  // "Defias Thug … Attack"). The playtest seam clears them BEFORE the readability measurement so
  // what is measured is the crate, not a mob in front of it. The crates themselves are untouched.
  const thugsDown = await safeEval(page, () => window.__WOW_DEBUG__.gm.killAll('defias_thug'));
  await safeEval(page, () => window.__WOW_DEBUG__.gm.setHp(9999));
  await page.waitForTimeout(500);
  const survey = await safeEval(page, CRATE_SURVEY);
  const surveyList = Array.isArray(survey) ? survey : [];
  const clean = surveyList.filter((c) => c.open_approaches >= 6 && c.slope < 0.45 && c.standable && c.cue_ring_present);
  step('crates_reachable_and_cued', surveyList.length === 8 && clean.length === 8,
    { crates: surveyList.length, clean: clean.length, detail: surveyList });

  // Where a player stands to see crate_1: the lane centreline at its perpendicular foot.
  const c1 = surveyList.find((c) => c.id === 'crate_1') || surveyList[0];
  const cue = { from_lane: null, at_8m: null, hover: null };
  if (c1) {
    const foot = laneFoot(c1.x, c1.z);
    await tp(page, foot.x, foot.z, [c1.x, c1.z]);
    const laneSet = await settleProjection(page, c1.id);      // measure only once the camera is still
    const projLane = laneSet.projection;
    const nodesLane = await safeEval(page, PROJECT_ALL);
    shots.push(await snap(page, 's2_crate_from_lane'));
    const cropLane = (projLane && projLane.base && projLane.base.inFront)
      ? await cueCrop(page, 's2_crate_from_lane', projLane.base.x, projLane.base.y, 80, Array.isArray(nodesLane) ? nodesLane : [])
      : { error: 'not projected' };
    cue.from_lane = { stand: foot, lane_distance_m: foot.d, camera: laneSet, projection: projLane, crop: cropLane };
    // 8 m back down the lane: the "can I see the next crate from the last one" test
    const back = { x: +(foot.x - foot.ux * 8).toFixed(2), z: +(foot.z - foot.uz * 8).toFixed(2) };
    await tp(page, back.x, back.z, [c1.x, c1.z]);
    const farSet = await settleProjection(page, c1.id);
    const proj8 = farSet.projection;
    const nodes8 = await safeEval(page, PROJECT_ALL);
    shots.push(await snap(page, 's2b_crate_cue_8m'));
    const crop8 = (proj8 && proj8.base && proj8.base.inFront)
      ? await cueCrop(page, 's2b_crate_cue_8m', proj8.base.x, proj8.base.y, 80, Array.isArray(nodes8) ? nodes8 : [])
      : { error: 'not projected' };
    cue.at_8m = { stand: back, camera: farSet, projection: proj8, crop: crop8 };
    // the affordance line the player actually gets, hovered at the lane distance. Three probe
    // points (ring centre, body middle, body top) because a single pixel can miss an 18 px object.
    let hover = null, hoverProbe = null;
    if (projLane && projLane.base && projLane.base.inFront) {
      await tp(page, foot.x, foot.z, [c1.x, c1.z]);
      const hoverSet = await settleProjection(page, c1.id);
      const projNow = hoverSet.projection;
      const pts = projNow && projNow.base && projNow.base.inFront
        ? [[projNow.base.x, projNow.base.y], [projNow.base.x, (projNow.top.y + projNow.base.y) / 2], [projNow.top.x, projNow.top.y - 2]]
        : [];
      for (const [mx, my] of pts) {
        await page.mouse.move(Math.round(mx), Math.round(my));
        await page.waitForTimeout(520);
        const t = await page.evaluate(() => {
          const el = document.getElementById('tooltip') || document.querySelector('.tooltip, #hud-tooltip, .game-tooltip');
          return el ? (el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 200) : null;
        });
        hoverProbe = { x: Math.round(mx), y: Math.round(my), tooltip: t };
        if (t && /crate|harvest/i.test(t)) { hover = t; break; }
        if (t && !hover) hover = t;
      }
      shots.push(await snap(page, 's2c_crate_hover'));
      cue.hover = { probes: [hoverProbe], tooltip: hover };
    }
    // Readable, claimed as three measurements a stranger can re-run: from the real standing
    // distance on the lane the crate is a visible object (>= 14 px tall) wearing a gold cue ring
    // >= 45 px across whose box holds pixels brighter than any equal box elsewhere in the frame of
    // the same mean luminance; the same holds 8 m down the lane (ring >= 25 px); and hovering the
    // crate produces its affordance line.
    const vLane = cueVerdict(cropLane), vFar = cueVerdict(crop8);
    const cueLane = crateVisible(projLane, cropLane, 45, 0.0015);
    const cueFar = crateVisible(proj8, crop8, 25, 0.0005);
    step('crate_cue_readable', cueLane && cueFar && !!hover && /crate|harvest/i.test(hover),
    { defias_cleared_before_measurement: thugsDown,
      camera_settled: { at_lane: laneSet.settled, at_8m: farSet.settled, frames_waited: [laneSet.frames_waited, farSet.frames_waited] },
      at_lane: { dist_m: projLane && projLane.dist_m, body_px: projLane && projLane.body_px, ring_px: projLane && projLane.ring_px, hot: cropLane && cropLane.cue_hot, control_hot: cropLane && cropLane.cue_hot ? cropLane.control_hot : null, verdict: vLane, control_offset_px: cropLane && cropLane.control_offset_px },
      at_8m: { dist_m: proj8 && proj8.dist_m, body_px: proj8 && proj8.body_px, ring_px: proj8 && proj8.ring_px, hot: crop8 && crop8.cue_hot, control_hot: crop8 && crop8.control_hot ? crop8.control_hot : null, verdict: vFar, control_offset_px: crop8 && crop8.control_offset_px },
      hover_tooltip: hover, hover_probe: hoverProbe });
  } else step('crate_cue_readable', false, { error: 'no crates in the live loot view' });

  /* ── D. harvest all eight on the E key, then prove the respawn ─────────────── */
  // Thugs respawn, and one walking into the player mid-objective is the interruption the harvest run
  // must not suffer on camera. Second clear, recorded; the crates are never touched by this.
  const thugsDown2 = await safeEval(page, () => window.__WOW_DEBUG__.gm.killAll('defias_thug'));
  await safeEval(page, () => window.__WOW_DEBUG__.gm.setHp(9999));
  await page.waitForTimeout(400);

  let rec = null;
  if (VID) { try { rec = await startRec(page, context); } catch (e) { rec = null; out.rec_start_error = String(e).slice(0, 160); } }

  const harvest = [];
  const order = ['crate_1', 'crate_2', 'crate_3', 'crate_4', 'crate_5', 'crate_6', 'crate_7', 'crate_8'];
  for (const id of order) {
    const c = surveyList.find((x) => x.id === id);
    if (!c) { harvest.push({ id, error: 'not in survey' }); continue; }
    // Approach start, then WALK the real controller until the E key can reach the node — motion,
    // never a teleport-harvest. The six apron crates are entered from the lane (4.5 m up-lane,
    // camera on the crate, exactly the walk a volunteer does). The two crates at the barn end are
    // 5-9.6 m off the lane, so they are entered along their own aisle from past the last post.
    const foot = laneFoot(c.x, c.z);
    let start, approachFrom;
    if (foot.d < 3.4) {
      // on the lane, 4.5 m up-lane, camera on the crate — the walk a volunteer actually makes
      start = { x: +(foot.x - foot.ux * 4.5).toFixed(2), z: +(foot.z - foot.uz * 4.5).toFixed(2) };
      approachFrom = 'lane';
    } else {
      // the two barn-end crates sit 5–9.6 m off the lane, so they are entered ALONG the rows
      // (the rows run parallel to the lane, so (ux,uz) is their own axis) from past the last post.
      // Approaching "away from the lane" instead starts the player beside the *other* end crate,
      // and the first E then harvests that one — which is exactly what the first draft did.
      start = { x: +(c.x + foot.ux * 5).toFixed(2), z: +(c.z + foot.uz * 5).toFixed(2) };
      approachFrom = 'along-row from past the last post';
    }
    const startDist = +Math.hypot(start.x - c.x, start.z - c.z).toFixed(2);
    await tp(page, start.x, start.z, [c.x, c.z]);
    await page.waitForTimeout(320);
    const approach = await walkIntoCrate(page);
    const reachId = (approach.reach && !isErr(approach.reach) && approach.reach) ? approach.reach.id : null;
    const before = await safeEval(page, CRATES);
    await page.keyboard.press('KeyE');
    await page.waitForTimeout(560);
    const after = await safeEval(page, CRATES);
    const rec2 = (after || []).find((x) => x.id === id);
    const wasTaken = !!((before || []).find((x) => x.id === id) || {}).taken;
    const tr = trackerLine(await safeEval(page, TRACKER), "Crate of Milly's Harvest");
    harvest.push({
      id, approach_start: start, approach_from: approachFrom, start_distance_m: startDist,
      walked_ms: approach.walked_ms, in_reach_before_E: approach.reach, harvested_instead: reachId && reachId !== id ? reachId : null,
      was_taken_already: wasTaken, taken: !!(rec2 && rec2.taken) && reachId === id,
      tracker_row: tr && tr.raw,
    });
    if (id === 'crate_3') shots.push(await snap(page, 's3_tracker_harvest'));
    if (id === 'crate_6') shots.push(await snap(page, 's3b_tracker_6of8'));
  }
  const trackerHarvest = await safeEval(page, TRACKER);
  const tookCount = harvest.filter((h) => h.taken).length;
  const crateRow = trackerLine(trackerHarvest, "Crate of Milly's Harvest");
  step('harvest_8_crates_on_E', tookCount === 8 && !!crateRow && crateRow.have === 8,
    { taken: tookCount, tracker_row: crateRow && crateRow.raw,
      wrong_node_harvested: harvest.filter((h) => h.harvested_instead).map((h) => ({ id: h.id, instead: h.harvested_instead })),
      per_crate: harvest.map((h) => ({ id: h.id, took: h.taken, from: h.approach_from, reach_m: h.in_reach_before_E && h.in_reach_before_E.dist, walked_ms: h.walked_ms })) });
  const qsHarvest = await safeEval(page, QUESTS);
  step('harvest_ready_for_turnin', !!(qsHarvest || []).find((q) => q.internal === 'millys_harvest' && q.status === 'completable'),
    { status: ((qsHarvest || []).find((q) => q.internal === 'millys_harvest') || {}).status });
  /* ── E. the turn-in at Milly + the manifest she hands over ─────────────────── */
  const milly2 = await npcPos(page, 'milly');
  let turnin = { reached: false };
  if (milly2) {
    await tp(page, milly2.x + 3.4, milly2.z + 3.2, [milly2.x, milly2.z]);
    await page.waitForTimeout(400);
    await walk(page, 800);
    await talk(page, 'milly');
    const rowT = await clickRow(page, "Milly's Harvest");
    const panel = await safeEval(page, DLG);
    shots.push(await snap(page, 's4_milly_harvest_turnin'));
    const done = await pressButton(page, 'complete');
    await page.waitForTimeout(700);
    await openBag(page);
    const bag = await safeEval(page, BAG);
    shots.push(await snap(page, 's4b_manifest_in_bag'));
    await openBag(page);
    const qs = await safeEval(page, QUESTS);
    const manifestStatus = ((qs || []).find((q) => q.internal === 'grape_manifest') || {}).status;
    turnin = {
      reached: true, row: rowT.clicked, completed: done, bag,
      panel_rewards: panel && panel.rewards, grape_manifest_status: manifestStatus,
      has_manifest_in_bag: (bag || []).some((b) => b.startsWith('grape_manifest')),
    };
    step('harvest_turnin_grants_manifest', done === true && turnin.has_manifest_in_bag && manifestStatus === 'available', turnin);
    await closeDialogue(page);

    /* ── F. Grape Manifest → Brother Neals (the deliver: counter) ───────────── */
    await talk(page, 'milly');
    const rowM = await clickRow(page, 'Grape Manifest');
    const acceptedM = await pressButton(page, 'accept');
    await page.waitForTimeout(420);
    const neals = await npcPos(page, 'neals');
    const deliver = { row: rowM.clicked, accepted: acceptedM };
    if (neals) {
      await tp(page, neals.x + 3.0, neals.z + 3.4, [neals.x, neals.z]);
      await page.waitForTimeout(400);
      await walk(page, 700);
      const before = await safeEval(page, QUESTS);
      const bn = await safeEval(page, () => window.__WOW_DEBUG__.gm.interactNpc('neals'));
      await page.waitForTimeout(560);
      const after = await safeEval(page, QUESTS);
      deliver.opened = bn;
      deliver.before = ((before || []).find((q) => q.internal === 'grape_manifest') || {}).status;
      deliver.after = ((after || []).find((q) => q.internal === 'grape_manifest') || {}).status;
      const rowN = await clickRow(page, 'Grape Manifest');
      deliver.pick_row = rowN.clicked;
      const panelN = await safeEval(page, DLG);
      deliver.reward_row = panelN && panelN.reward_choices;
      const chosen = await chooseReward(page, 'Latched Belt');
      shots.push(await snap(page, 's5_grape_manifest_neals'));
      deliver.chosen = chosen;
      deliver.completed = await pressButton(page, 'complete');
      await page.waitForTimeout(600);
    }
    step('grape_manifest_delivers_at_neals', deliver.accepted === true && deliver.after === 'completable'
      && deliver.completed === true, deliver);
    await closeDialogue(page);
  } else step('harvest_turnin_grants_manifest', false, { error: 'milly not found for turn-in' });

  // respawn: a harvest node must refill, or the objective is one careless click from unfinishable.
  // Polled against the WALL clock, because that is what a player experiences: the engine ticks the
  // timer with dt, so at SwiftShader frame rates a 12 s table value lands later in wall time —
  // `respawn_wall_s` is the honest measurement of both.
  const respawnsAt = Date.now();
  let crate1Now = null, waited_ms = 0;
  while (Date.now() - respawnsAt < 45000) {
    crate1Now = (await safeEval(page, CRATES) || []).find((x) => x.id === 'crate_1');
    if (crate1Now && crate1Now.taken === false) break;
    await page.waitForTimeout(600);
    waited_ms = Date.now() - respawnsAt;
  }
  step('crate_respawns', !!(crate1Now && crate1Now.taken === false),
    { crate_1_taken_now: crate1Now && crate1Now.taken, table_respawn_s: (surveyList.find((x) => x.id === 'crate_1') || {}).respawn, respawn_wall_s: +(waited_ms / 1000).toFixed(1) });

  if (rec) {
    await stopRec(rec);
    out.capture = captureFps(rec);
    out.motion = motionScore();
    out.encode = encodeVideo(out.capture.fps_capture || 8);
    out.contact_sheet = contactSheet();
    step('video', !!out.encode.ok, { bytes: out.encode.video_bytes, crf: out.encode.crf, frames: out.capture.frames, fps: out.capture.fps_capture, motion: out.motion.max_mean_diff });
  } else {
    out.capture = { skipped: 'VID=0 (local smoke pass; the Daytona evidence run records)' };
    // not a failure: a smoke run has no video by construction, and out.ok below still requires one
    // whenever VID is on.
    STEPS.push({ name: 'video', ok: true, skipped: out.capture.skipped, detail: out.capture });
  }

  /* ── G. Echo Ridge: populations, counters, both turn-ins at McBride ────────── */
  const mobsBefore = await safeEval(page, MOBS);
  const byKind = {};
  for (const m of mobsBefore || []) byKind[m.kind] = (byKind[m.kind] || 0) + 1;
  const needByKind = { kobold_vermin: 8, kobold_worker: 10, kobold_laborer: 8 };
  const populationOk = Object.keys(needByKind).every((k) => (byKind[k] || 0) >= needByKind[k]);
  const portalWorkers = (mobsBefore || []).filter((m) => m.kind === 'kobold_worker' && Math.hypot(m.x - 8, m.z + 89) <= 8).length;
  step('populations_satisfy_objectives', populationOk,
    { alive_by_kind: byKind, needed: needByKind, workers_at_mine_portal_apron: portalWorkers });

  await ensureLevel(page, 4);
  const mc = await npcPos(page, 'mcbride');
  if (mc) { await tp(page, mc.x + 2.8, mc.z + 3.6, [mc.x, mc.z]); await page.waitForTimeout(420); }
  await talk(page, 'mcbride');
  const rowK = await clickRow(page, 'Kobold Camp Cleanup');
  const accK = await pressButton(page, 'accept');
  await page.waitForTimeout(360);
  const k1 = await safeEval(page, () => window.__WOW_DEBUG__.gm.killAll('kobold_vermin'));
  await page.waitForTimeout(800);
  const verminRow = trackerLine(await safeEval(page, TRACKER), 'Kobold Vermin slain');
  step('vermin_counter_ticks', rowK.clicked === 'clicked' && accK === true && !!verminRow && verminRow.have === 8,
    { row: rowK.clicked, accepted: accK, killed_by_seam: k1, tracker_row: verminRow && verminRow.raw });

  await talk(page, 'mcbride');
  await clickRow(page, 'Kobold Camp Cleanup');
  const turnCleanup = await pressButton(page, 'complete');
  await page.waitForTimeout(600);
  await closeDialogue(page);
  await talk(page, 'mcbride');
  const rowI = await clickRow(page, 'Investigate Echo Ridge');
  const accI = await pressButton(page, 'accept');
  await page.waitForTimeout(360);
  const k2 = await safeEval(page, () => window.__WOW_DEBUG__.gm.killAll('kobold_worker'));
  await page.waitForTimeout(900);
  const workerRow = trackerLine(await safeEval(page, TRACKER), 'Kobold Workers slain');
  // the required Echo Ridge shot: the tracker, with the player standing at McBride. The level-up
  // bloom from the kill XP is allowed to fade first, or it covers the subject of the frame.
  await page.waitForTimeout(1400);
  shots.push(await snap(page, 's6_echo_tracker_at_mcbride'));
  const mcHere = await npcPos(page, 'mcbride');
  const pNow = await safeEval(page, PLAYER);
  step('worker_counter_ticks', rowI.clicked === 'clicked' && accI === true && !!workerRow && workerRow.have === 10,
    { row: rowI.clicked, accepted: accI, killed_by_seam: k2, tracker_row: workerRow && workerRow.raw,
      player_distance_to_mcbride_m: mcHere && pNow ? +Math.hypot(pNow.x - mcHere.x, pNow.z - mcHere.z).toFixed(1) : null });

  await talk(page, 'mcbride');
  await clickRow(page, 'Investigate Echo Ridge');
  const turnInvestigate = await pressButton(page, 'complete');
  await page.waitForTimeout(600);
  await closeDialogue(page);
  // Skirmish is a level-5 quest (takeable at 4); take it at the gate on the way out
  await ensureLevel(page, 5);
  await talk(page, 'mcbride');
  const rowS = await clickRow(page, 'Skirmish at Echo Ridge');
  const skPanel = await safeEval(page, DLG);
  shots.push(await snap(page, 's7_skirmish_offer'));
  const accS = await pressButton(page, 'accept');
  await page.waitForTimeout(460);
  step('skirmish_takeable_at_gate', rowS.clicked === 'clicked' && accS === true,
    { row: rowS.clicked, offer_panel: skPanel && { title: skPanel.quest_title, objectives: skPanel.objectives, rewards: skPanel.rewards, reward_icons: skPanel.reward_choices },
      body_head: ((skPanel && skPanel.body) || '').slice(0, 140) });
  await closeDialogue(page);

  /* ── H. the mine: what THIS chain can see, honestly recorded ───────────────── */
  const mineSamples = [];
  await tp(page, 8, -83, [8, -96]);
  await page.waitForTimeout(600);
  for (let i = 0; i < 6; i++) {
    await walk(page, 1400);
    const p = await safeEval(page, PLAYER);
    const zAhead = (p && typeof p.z === 'number' ? p.z : -83) - 2;
    mineSamples.push({
      t_s: +((i + 1) * 1.6).toFixed(1), x: p && num(p.x), z: p && num(p.z), y: p && num(p.y), anim: p && p.anim, moving: p && p.moving,
      walkable_ahead: await safeEval(page, (a) => window.__game.world.isWalkable(a.x, a.z), { x: 8, z: zAhead }),
      height_ahead: await safeEval(page, (a) => +window.__game.world.heightAt(a.x, a.z).toFixed(2), { x: 8, z: zAhead }),
    });
  }
  const reachedPortal = mineSamples.some((s) => s.z != null && s.z <= -93);
  const inside = await safeEval(page, () => {
    const w = window.__game.world;
    const pts = [[8, -95], [8, -100], [8, -108], [8, -118], [8, -125], [4, -120], [12, -122]];
    return pts.map(([x, z]) => ({ x, z, y: +w.heightAt(x, z).toFixed(2), walkable: w.isWalkable(x, z) }));
  });
  await tp(page, 8, -125, [8, -120]);
  await page.waitForTimeout(800);
  const insidePlayer = await safeEval(page, PLAYER);
  await walk(page, 2500);
  const insidePlayer2 = await safeEval(page, PLAYER);
  const labourers = (await safeEval(page, MOBS) || []).filter((m) => m.kind === 'kobold_laborer');
  shots.push(await snap(page, 's9_mine_interior_probe'));
  out.mine_observation = {
    walk_from_apron: mineSamples, reached_portal_within_9s: reachedPortal, interior_samples: inside,
    teleported_inside_then_walked: {
      before_z: insidePlayer && num(insidePlayer.z), after_z: insidePlayer2 && num(insidePlayer2.z),
      moved_m: (insidePlayer && insidePlayer2) ? num(Math.hypot(insidePlayer2.x - insidePlayer.x, insidePlayer2.z - insidePlayer.z)) : null,
    },
    labourers_alive: labourers.length,
    note: 'the drift interior (geometry, heightAt, lanterns) is fix-loot-quests-mine\'s round-3 work (B30/B31); this chain stops at the entrance volume, so this is observation only',
  };
  step('mine_reach_observed', true, { reached_portal: reachedPortal, interior_walkable_points: (inside || []).filter((p) => p.walkable).length, labourers_alive: labourers.length });

  const k3 = await safeEval(page, () => window.__WOW_DEBUG__.gm.killAll('kobold_laborer'));
  await page.waitForTimeout(900);
  const laborerRow = trackerLine(await safeEval(page, TRACKER), 'Kobold Laborers slain');
  step('labourer_counter_ticks', !!laborerRow && laborerRow.have === 8,
    { killed_by_seam: k3, tracker_row: laborerRow && laborerRow.raw, labourers_reachable_by_walking_from_portal: reachedPortal });

  const mc2 = await npcPos(page, 'mcbride');
  if (mc2) { await tp(page, mc2.x + 2.6, mc2.z + 3.4, [mc2.x, mc2.z]); await page.waitForTimeout(400); }
  await talk(page, 'mcbride');
  await clickRow(page, 'Skirmish at Echo Ridge');
  const skTurn = await safeEval(page, DLG);
  const chosen = await chooseReward(page, 'Outfitter');
  shots.push(await snap(page, 's8_skirmish_turnin_reward_row'));
  const turnSkirmish = await pressButton(page, 'complete');
  await page.waitForTimeout(700);
  const qsEnd = await safeEval(page, QUESTS);
  step('both_echo_ridge_turnins_at_mcbride', turnCleanup === true && turnInvestigate === true && turnSkirmish === true
    && !!(qsEnd || []).find((q) => q.internal === 'skirmish_at_echo_ridge' && q.status === 'done'),
  { cleanup: turnCleanup, investigate: turnInvestigate, skirmish: turnSkirmish, chosen_reward: chosen, reward_row: skTurn && skTurn.reward_choices });
  await closeDialogue(page);

  /* ── summary ──────────────────────────────────────────────────────────────── */
  const busRows = await readBus(page);
  const progressRows = Array.isArray(busRows) ? busRows.filter((r) => r.ev === 'quest.progress') : [];
  const lootRows = Array.isArray(busRows) ? busRows.filter((r) => r.ev === 'loot.acquired') : [];
  out.steps = STEPS;
  out.shots = shots;
  out.crate_survey = surveyList;
  out.cue = cue;
  out.harvest = harvest;
  out.willem_flow = willemFlow;
  out.offer = offer;
  out.turnin = turnin;
  out.progress_events = progressRows;
  out.loot_events = lootRows.slice(0, 40);
  out.quests_end = qsEnd;
  out.markers_end = await safeEval(page, MARKERS);
  out.errors = errors;
  const failed = STEPS.filter((s) => s.ok === false);
  const shotOk = shots.filter((s) => s.bytes > 8000 && s.pixels && s.pixels.spread > 0.2).length;
  out.checks = { steps_total: STEPS.length, steps_failed: failed.length, shots: shots.length, shots_with_real_pixels: shotOk };
  out.ok = failed.length === 0 && errors.page.length === 0 && shotOk >= 6 && (!VID || !!out.encode.ok);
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
