// combat_wolves.cjs — scenario "combat_wolves": does the melee loop actually happen?
// ---------------------------------------------------------------------------
// Boots the game, gets past the parchment gate, walks (teleports) up to the
// nearest wolf, takes it with Tab, and fights it for ~20 s of REAL combat —
// auto-attack, swings, damage floaters, a kill — while recording three things a
// reviewer can check independently:
//
//   1. the game's OWN bus (combat.swing / combat.hit / mob.died / xp.gained /
//      loot.acquired …) tapped off window.__game.bus, payload-sanitized page-side
//   2. three jpgs: before combat, mid-combat (gated on a damage floater being on
//      screen), and after the kill
//   3. an honest rAF fps over the fight, from segments that EXCLUDE the ~1 s a
//      SwiftShader screenshot stalls the loop (walk_check's lesson)
//
// PASS ORACLE (all of it, or ok:false — missing evidence is a finding, not a pass):
//   ≥1 combat.swing from the player · ≥1 combat.hit with amount>0 ·
//   ≥1 mob.died OR the engaged mob's hp demonstrably dropped · zero page errors ·
//   all three jpgs written.
//
// Wolves spawn at wolfSpot1 (-44,-55) / wolfSpot2 (38,-42) per src/data/spawns.ts;
// the -35,30 hunch from the task brief is tried too, and every search attempt is
// logged so a reviewer can tell "no wolves there" from "no wolf system".
//
// Contract: node combat_wolves.cjs <URL> <OUT_DIR> → ONE JSON line, exit 0/1.
// Tunables: COMBAT_SECONDS (20) · FPS_MIN_SECONDS (10) · WARMUP (2500)
// ---------------------------------------------------------------------------
'use strict';
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

// ── inline helpers (mirror of tools/qa/scenario_lib.cjs — the sandbox ships ONE file) ──
function loadPlaywright() {
  for (const m of ['playwright-core', '/app/node_modules/playwright-core', '/usr/local/lib/node_modules/playwright-core']) {
    try { return require(m); } catch (e) { /* next candidate */ }
  }
  throw new Error('playwright-core not resolvable (tried /app/node_modules and global)');
}
const { chromium } = loadPlaywright();
const URL_ = process.argv[2] || 'http://127.0.0.1:4173/';
const OUT = process.argv[3] || '/app/artifacts';
fs.mkdirSync(OUT, { recursive: true });
const ARGS = ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--mute-audio'];
const num = (v) => (typeof v === 'number' && isFinite(v) ? Math.round(v * 100) / 100 : null);
const median = (a) => {
  const v = (a || []).filter((x) => typeof x === 'number' && isFinite(x)).sort((x, y) => x - y);
  if (!v.length) return null;
  const h = v.length >> 1;
  return v.length % 2 ? v[h] : Math.round(((v[h - 1] + v[h]) / 2) * 100) / 100;
};
async function safeEval(page, fn, arg) {
  try { return await page.evaluate(fn, arg); } catch (e) { return { __eval_error: String(e).slice(0, 200) }; }
}
const isErr = (v) => v && typeof v === 'object' && v.__eval_error;
async function launch() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_BIN || '/usr/bin/chromium', headless: true, args: ARGS,
  });
  const W = parseInt(process.env.VIEWPORT_W || '1280', 10) || 1280;
  const H = parseInt(process.env.VIEWPORT_H || '720', 10) || 720;
  const ctx = await browser.newContext({ viewport: { width: W, height: H } });
  await ctx.addInitScript(() => {
    window.__qaFrames = 0;
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) => raf((t) => { window.__qaFrames++; cb(t); });
  });
  const page = await ctx.newPage();
  const errors = { page: [], console: [] };
  page.on('pageerror', (e) => errors.page.push(String((e && e.stack) || e).split('\n').slice(0, 3).join(' | ')));
  page.on('console', (m) => { if (m.type() === 'error') errors.console.push(String(m.text()).slice(0, 300)); });
  page.on('crash', () => errors.page.push('PAGE CRASH (renderer died)'));
  return { browser, page, errors };
}
async function waitReady(page, timeout = parseInt(process.env.GAME_WAIT_MS || '45000', 10) || 45000) {
  const r = { game: false, bus: false, debug: false, version: null, debug_keys: [], waited_ms: 0 };
  const t0 = Date.now();
  try { await page.waitForFunction(() => !!(window.__game && window.__game.bus), null, { timeout }); r.game = true; r.bus = true; }
  catch (e) { r.game_error = String(e).slice(0, 160); }
  try { await page.waitForFunction(() => !!(window.__WOW_DEBUG__ && window.__WOW_DEBUG__.state), null, { timeout: Math.min(timeout, 15000) }); r.debug = true; }
  catch (e) { r.debug_error = String(e).slice(0, 160); }
  const v = await safeEval(page, () => (window.__northshire && window.__northshire.version) || null);
  if (!isErr(v)) r.version = v;
  const k = await safeEval(page, () => Object.keys(window.__WOW_DEBUG__ || {}));
  if (!isErr(k)) r.debug_keys = k;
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
async function waitForPlay(page, timeout = 15000) {
  const r = { phase: null, play: false };
  try {
    await page.waitForFunction(() => {
      const d = window.__WOW_DEBUG__;
      if (!d || !d.state) return true;              // no surface → nothing to wait on
      const s = d.state();
      return !!s && s.phase !== 'boot';
    }, null, { timeout });
    r.play = true;
  } catch (e) { r.phase_error = String(e).slice(0, 160); }
  const s = await safeEval(page, () => (window.__WOW_DEBUG__ && window.__WOW_DEBUG__.state().phase) || null);
  if (isErr(s) || !s) r.no_surface = true;            // nothing to read: say so, don't fake 'play'
  else r.phase = s;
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
      const put = (k) => { const v = p[k]; if (typeof v === 'number' || typeof v === 'boolean') o[k] = typeof v === 'number' ? n(v) : v; else if (typeof v === 'string') o[k] = v.slice(0, 160); };
      put('source'); put('hit'); put('crit'); put('overkill'); put('amount'); put('total');
      put('level'); put('count'); put('copper'); put('inCombat'); put('kind'); put('npcId');
      put('channel'); put('line'); put('text'); put('reason');
      if (p.pos && typeof p.pos.x === 'number') { o.x = n(p.pos.x); o.z = n(p.pos.z); }
      if (p.target && typeof p.target === 'object') {
        o.target = { id: p.target.id, kind: p.target.kind, name: p.target.name, hp: n(p.target.hp), maxHp: n(p.target.maxHp) };
      }
      if (p.item && typeof p.item === 'object') { o.item = p.item.id || p.item.name; o.item_name = p.item.name; }
      return o;
    };
    for (const name of evs) {
      g.bus.on(name, (p) => {
        rec.counts[name] = (rec.counts[name] || 0) + 1;
        const rows = rec.rows[name] || (rec.rows[name] = []);
        if (rows.length < 500) rows.push(sane(p));
      });
    }
    window.__qaBus = rec; window.__qaBusTap = true;
    return true;
  }, events);
}
const busCounts = (page) => safeEval(page, () => (window.__qaBus && window.__qaBus.counts) || null);
const readBus = (page) => safeEval(page, () => (window.__qaBus
  ? { counts: window.__qaBus.counts, rows: window.__qaBus.rows, ms: Math.round(performance.now() - window.__qaBus.t0) }
  : null));
async function findMob(page, spec) {
  const v = await safeEval(page, (s) => {
    const d = window.__WOW_DEBUG__;
    if (!d || !d.mobs) return null;
    const kinds = s.kinds || [];
    const re = s.name_re ? new RegExp(s.name_re, 'i') : null;
    let ms = (d.mobs() || []).filter((m) => m.alive && (kinds.indexOf(m.kind) >= 0 || (re && re.test(m.name))));
    if (!ms.length) return null;
    ms = ms.slice().sort(typeof s.bias_x === 'number'
      ? (a, b) => Math.hypot(a.x - s.bias_x, a.z - s.bias_z) - Math.hypot(b.x - s.bias_x, b.z - s.bias_z)
      : (a, b) => a.dist - b.dist);
    const out = ms[0];
    out.n_matching = ms.length;
    out.all = ms.slice(0, 6).map((m) => `${m.id}:${m.kind}@${m.x},${m.z} hp${m.hp} d${m.dist}`);
    return out;
  }, { kinds: spec.kinds || [], name_re: spec.name_re || null, bias_x: spec.bias_x, bias_z: spec.bias_z });
  return isErr(v) ? { search_error: v.__eval_error } : (v || null);
}
async function nearestList(page, radius, nameRe) {
  const v = await safeEval(page, ([r, re]) => {
    const d = window.__WOW_DEBUG__;
    if (!d || !d.nearestList) return null;
    const rx = new RegExp(re, 'i');
    return (d.nearestList(r) || []).filter((e) => rx.test(e.name) || rx.test(e.kind)).slice(0, 8);
  }, [radius, nameRe]);
  return isErr(v) ? null : v;
}
async function stepUpTo(page, mob, from, gap) {
  const v = await safeEval(page, ([m, f, g]) => {
    const d = window.__WOW_DEBUG__;
    if (!d || !d.teleport) return null;
    const fx = (f && typeof f.x === 'number') ? f.x : m.x + 1;
    const fz = (f && typeof f.z === 'number') ? f.z : m.z + 1;
    let dx = fx - m.x, dz = fz - m.z;
    const len = Math.hypot(dx, dz) || 1;
    const px = m.x + (dx / len) * g, pz = m.z + (dz / len) * g;
    d.teleport(px, pz);
    if (d.aimAt) d.aimAt(m.x, m.z);
    const st = d.state ? d.state().player : null;
    return { teleported_to: { x: Math.round(px * 10) / 10, z: Math.round(pz * 10) / 10 },
      player: st ? { x: st.x, z: st.z } : null };
  }, [mob, from || null, gap]);
  return isErr(v) ? { teleport_error: v.__eval_error } : v;
}
async function targetMob(page, want, tries) {
  const vp = page.viewportSize() || { width: 1280, height: 720 };
  const out = { method: null, tabs: 0, target: null, click: null };
  for (let i = 0; i < (tries || 4); i++) {
    await page.keyboard.press('Tab');
    await page.waitForTimeout(260);
    out.tabs++;
    const t = await safeEval(page, () => {
      const d = window.__WOW_DEBUG__;
      return d && d.state ? d.state().target : null;
    });
    if (isErr(t)) break;
    out.target = t;
    if (t && (t.id === want.id || t.kind === want.kind)) { out.method = 'Tab'; return out; }
  }
  const sp = await safeEval(page, (id) => {
    const d = window.__WOW_DEBUG__;
    return d && d.enemyScreenPos ? d.enemyScreenPos(id) : null;
  }, want.id);
  if (!isErr(sp) && sp && sp.inFront && sp.x > 4 && sp.y > 4 && sp.x < vp.width - 4 && sp.y < vp.height - 4) {
    await page.mouse.click(Math.round(sp.x), Math.round(sp.y));
    await page.waitForTimeout(320);
    out.click = { x: Math.round(sp.x), y: Math.round(sp.y) };
    const t = await safeEval(page, () => {
      const d = window.__WOW_DEBUG__;
      return d && d.state ? d.state().target : null;
    });
    if (!isErr(t)) out.target = t;
    if (out.target && (out.target.id === want.id || out.target.kind === want.kind)) out.method = 'world-click';
    else if (out.target) out.method = 'world-click(wrong-target)';
  }
  return out;
}
async function ensureAutoAttack(page) {
  const read = async () => {
    const v = await safeEval(page, () => {
      const d = window.__WOW_DEBUG__;
      if (!d || !d.state) return null;
      const s = d.state();
      return { combat: s.combat, target: s.target };
    });
    return isErr(v) ? null : v;
  };
  const before = await read();
  let presses = 0;
  const autoBefore = before && before.combat ? before.combat.autoAttack : null;
  if (autoBefore !== true) { await page.keyboard.press('Digit1'); presses++; }
  await page.waitForTimeout(220);
  let after = await read();
  if (after && after.combat && after.combat.autoAttack === false) {
    await page.keyboard.press('Digit1'); presses++; await page.waitForTimeout(220); after = await read();
  }
  return {
    digit1_presses: presses,
    auto_attack_before: autoBefore,
    auto_attack_after: after && after.combat ? after.combat.autoAttack : null,
    fighting_after: after && after.combat ? after.combat.fighting : null,
    combat_after: after ? after.combat : null,
    target_after: after ? after.target : null,
  };
}
/** Make sure the mob is actually IN the frame before an evidence shot. aimAt only
 *  sets yaw, so after a teleport onto steep ground the follow-cam can be staring at
 *  empty sky (measured at koboldCampA: the whole camp frame came back sky). RMB drag
 *  IS the game's orbit control, so orbit it like a player would, up to 3 times, and
 *  record what the camera did — an unframed shot is reported, never quietly shipped. */
async function frameTarget(page, want) {
  const vp = page.viewportSize() || { width: 1280, height: 720 };
  const read = () => safeEval(page, (id) => {
    const d = window.__WOW_DEBUG__;
    return d && d.enemyScreenPos ? d.enemyScreenPos(id) : null;
  }, want.id);
  const framed = (s) => !isErr(s) && !!s && s.inFront && s.x > vp.width * 0.12 && s.x < vp.width * 0.88
    && s.y > vp.height * 0.15 && s.y < vp.height * 0.85;
  const first = await read();
  let sp = first;
  const trail = [];
  for (let k = 0; k < 3 && !framed(sp); k++) {
    await page.mouse.move(Math.round(vp.width / 2), Math.round(vp.height / 2));
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(Math.round(vp.width / 2), Math.round(vp.height / 2 + (k % 2 ? -110 : 110)), { steps: 8 });
    await page.mouse.up({ button: 'right' });
    await page.waitForTimeout(700);
    sp = await read();
    trail.push(isErr(sp) ? 'eval_error' : { orbit: k + 1, x: sp && sp.x, y: sp && sp.y, inFront: !!(sp && sp.inFront) });
  }
  return { initial: isErr(first) ? null : first, framed: framed(sp),
    final: isErr(sp) ? null : sp, orbits: trail.length, trail };
}
const fpsMark = (page) => safeEval(page, () => ({ f: window.__qaFrames || 0, t: performance.now() }));
function fpsFromSegments(segs) {
  let f = 0, s = 0;
  for (const [a, b] of segs) {
    if (!a || !b || isErr(a) || isErr(b)) continue;
    const dt = (b.t - a.t) / 1000, df = b.f - a.f;
    if (dt > 0.05 && df >= 0) { f += df; s += dt; }
  }
  return { fps: s > 0.2 ? Math.round((f / s) * 10) / 10 : null, measured_s: Math.round(s * 10) / 10, frames: f };
}
const floaterCount = (page) => safeEval(page, () => document.querySelectorAll('#floaters .floater, .floater').length);
const chatLines = (page) => safeEval(page, () => Array.from(document.querySelectorAll('#chat-log .chat-line')).slice(-12).map((e) => String(e.textContent || '').slice(0, 160)));
function pickIm() {
  for (const bin of ['magick', 'convert']) {
    try { execSync(`command -v ${bin}`, { stdio: 'ignore' }); return bin; } catch (e) { /* next */ }
  }
  return null;
}
function pixelStats(im, file) {
  if (!im) return null;
  try {
    const r = execSync(`${im} ${file} -colorspace Gray -format "%[fx:standard_deviation] %[fx:minima] %[fx:maxima] %[fx:mean]" info:`)
      .toString().trim().split(/\s+/).map((x) => parseFloat(x) || 0);
    return { std: r[0], min: r[1], max: r[2], mean: r[3], spread: Math.round((r[2] - r[1]) * 1000) / 1000 };
  } catch (e) { return { stats_error: String(e).slice(0, 120) }; }
}
async function snap(page, name) {
  const file = path.join(OUT, `${name}.jpg`);
  const r = { file: `${name}.jpg`, exists: false };
  try {
    await page.screenshot({ path: file, type: 'jpeg', quality: 88 });
    r.exists = fs.existsSync(file);
    if (r.exists) r.bytes = fs.statSync(file).size;
    r.pixels = pixelStats(pickIm(), file);
  } catch (e) { r.error = String(e).slice(0, 200); }
  return r;
}
function finish(summary, code) {
  try {
    fs.mkdirSync(OUT, { recursive: true });
    fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(summary, null, 2));
  } catch (e) { /* the ONE line still has to print */ }
  console.log(JSON.stringify(summary));
  process.exit(code === undefined ? (summary.ok ? 0 : 1) : code);
}
// ───────────────────────── end of inline helper mirror ─────────────────────────

const SCENARIO = 'combat_wolves';
const SEC = parseFloat(process.env.COMBAT_SECONDS || '20') || 20;
const COMBAT_MS = SEC * 1000;
const FPS_MIN_S = parseFloat(process.env.FPS_MIN_SECONDS || '10') || 10;
const WARMUP = parseInt(process.env.WARMUP || '2500', 10) || 2500;
const BUS_EVENTS = ['combat.swing', 'combat.hit', 'mob.died', 'mob.aggro', 'mob.flee', 'xp.gained',
  'loot.acquired', 'money.gained', 'levelup', 'chat', 'combat.playerHit', 'combat.fight', 'health.changed'];
// x=-35,z=30 is the brief's hunch; the -44/-55 and 38/-42 pair is src/data/spawns.ts.
const HUNCHES = [{ name: 'brief_-35_30', x: -35, z: 30 }, { name: 'wolfSpot1', x: -44, z: -55 },
  { name: 'wolfSpot2', x: 38, z: -42 }];

async function runBody(browser, page, errors, attempt) {
  const t0 = Date.now();
  await page.goto(URL_, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(WARMUP);

  const ready = await waitReady(page);
  const card = await dismissCard(page);
  await page.waitForTimeout(700);
  const phase = await waitForPlay(page);
  let tapped = null;
  if (ready.bus) { try { tapped = await busTap(page, BUS_EVENTS); } catch (e) { tapped = String(e).slice(0, 160); } }

  const out = {
    scenario: SCENARIO, url: URL_, ready, card, phase, bus_tapped: tapped,
    bus_events_watched: BUS_EVENTS,
    search_log: [], mob: null, engagement: null, shots: {},
  };

  const startState = await safeEval(page, () => {
    const d = window.__WOW_DEBUG__; if (!d || !d.state) return null;
    const s = d.state();
    return { player: s.player, stats: s.stats, mobs_alive: s.mobs.filter((m) => m.alive).length, mobs: s.mobs.length, quality: s.quality, version: s.version };
  });
  out.state_before_combat = isErr(startState) ? null : startState;

  // ── find a wolf: global search first, then the brief's hunch spot, then the spawn table
  if (ready.debug) {
    let mob = await findMob(page, { kinds: ['timber_wolf', 'young_wolf'], name_re: 'wolf' });
    out.search_log.push({ where: 'global', found: !!mob, detail: mob && mob.all ? mob.all : null });
    for (const h of HUNCHES) {
      if (mob) break;
      await safeEval(page, ([x, z]) => window.__WOW_DEBUG__ && window.__WOW_DEBUG__.teleport(x, z), [h.x, h.z]);
      await page.waitForTimeout(600);
      const nl = await nearestList(page, 60, 'wolf');
      mob = await findMob(page, { kinds: ['timber_wolf', 'young_wolf'], name_re: 'wolf', bias_x: h.x, bias_z: h.z });
      out.search_log.push({ where: h.name, at: [h.x, h.z], found: !!mob, nearestList_wolves: nl, detail: mob && mob.all ? mob.all : null });
    }
    out.mob = mob;
  }

  if (!out.mob || !out.mob.id) {
    out.shots.no_wolf = await snap(page, 'combat_wolves_start');
    out.reason = 'no alive wolf found via __WOW_DEBUG__.mobs()/nearestList — cannot run the combat oracle';
    out.ok = false;
    out.errors = errors;
    out.duration_s = Math.round((Date.now() - t0) / 100) / 10;
    out.attempt = attempt;
    return out;
  }

  // ── stand next to it, camera on it, shoot BEFORE the fight, then take it
  const p0 = out.state_before_combat && out.state_before_combat.player;
  out.engagement = await stepUpTo(page, out.mob, p0 ? { x: p0.x, z: p0.z } : null, 3.2);
  await page.waitForTimeout(1000);
  const floatersBefore = await floaterCount(page);
  out.framing = await frameTarget(page, out.mob);
  out.shots.start = await snap(page, 'combat_wolves_start');
  const tabbing = await targetMob(page, out.mob, 4);
  out.targeting = tabbing;
  out.auto_attack = await ensureAutoAttack(page);
  out.target_locked = !!(out.auto_attack.target_after && (out.auto_attack.target_after.id === out.mob.id || out.auto_attack.target_after.kind === out.mob.kind));

  // ── ~20 s of real combat, segmented fps, three timed pieces of evidence
  const segs = [];
  let mark = await fpsMark(page);
  const closeSegment = async () => { const b = await fpsMark(page); segs.push([mark, b]); mark = await fpsMark(page); };
  const deadline = Date.now() + COMBAT_MS;
  const polls = [];
  let hpStart = null, hpMin = null, midTaken = false, killTaken = false, reEngaged = false,
    floatersAtMid = null, killSeenAt = null;
  const startedAt = Date.now();

  // The fps sample must include the segment we are STILL in, otherwise measured_s
  // only ever grows at a screenshot and the loop fights on for no reason.
  const measuredSoFar = async () => {
    const m = await fpsMark(page);
    return fpsFromSegments(segs.concat([[mark, m]])).measured_s;
  };
  while (Date.now() < deadline || ((await measuredSoFar()) < FPS_MIN_S && Date.now() < deadline + 12000)) {
    await page.waitForTimeout(500);
    const st = await safeEval(page, (id) => {
      const d = window.__WOW_DEBUG__; if (!d || !d.state) return null;
      const s = d.state();
      const m = (s.mobs || []).find((x) => x.id === id) || null;
      return {
        ms: Math.round(performance.now() - (window.__qaBus ? window.__qaBus.t0 : performance.now())),
        player: { x: s.player.x, z: s.player.z, hp: s.player.hp, hpMax: s.player.hpMax, level: s.player.level, xp: s.player.xp, dead: s.player.dead, anim: s.player.anim },
        combat: s.combat, target: s.target, mob: m, stats: s.stats,
      };
    }, out.mob.id);
    if (!isErr(st) && st) {
      polls.push(st);
      const mhp = st.mob ? st.mob.hp : (st.target && st.target.id === out.mob.id ? st.target.hp : null);
      if (typeof mhp === 'number') { if (hpStart === null) hpStart = mhp; if (hpMin === null || mhp < hpMin) hpMin = mhp; }
    }
    const cnt = await busCounts(page);
    const c = isErr(cnt) ? {} : (cnt || {});
    const elapsed = Date.now() - startedAt;

    if (!reEngaged && elapsed > 6000 && !(c['combat.swing'] > 0)) {
      // nothing landed: re-select and re-arm, exactly what a player would do
      out.targeting.re_engage = await targetMob(page, out.mob, 3);
      out.auto_attack.re_engage = await ensureAutoAttack(page);
      reEngaged = true;
    }

    if (!midTaken && (elapsed > 4000)) {
      const fl = await floaterCount(page);
      const haveFloater = !isErr(fl) && fl > 0;
      if (haveFloater || (c['combat.hit'] > 0 && elapsed > COMBAT_MS * 0.45)) {
        floatersAtMid = isErr(fl) ? null : fl;
        await closeSegment();                      // the shot must not cost counted frames
        out.shots.mid = await snap(page, 'combat_wolves_mid');
        out.shots.mid.floaters_on_screen = floatersAtMid;
        midTaken = true;
      }
    }

    if (!killTaken && (c['mob.died'] > 0)) {
      killSeenAt = elapsed;
      await page.waitForTimeout(800);              // let the corpse/loot beat land in frame
      await closeSegment();
      out.shots.kill = await snap(page, 'combat_wolves_kill');
      out.shots.kill.mob_died_count_at_shot = c['mob.died'];
      killTaken = true;
    }
  }
  await closeSegment();

  if (!midTaken) {
    await closeSegment();
    out.shots.mid = await snap(page, 'combat_wolves_mid');
    out.shots.mid.note = 'no damage floater observed; frame taken at end of the combat window';
  }
  if (!killTaken) {
    out.shots.kill = await snap(page, 'combat_wolves_kill');
    out.shots.kill.note = 'no mob.died event in the window — after-combat frame, not a kill frame';
  }

  const bus = await readBus(page);
  const endState = await safeEval(page, () => {
    const d = window.__WOW_DEBUG__; if (!d || !d.state) return null;
    const s = d.state();
    return { player: s.player, stats: s.stats, mobs_alive: s.mobs.filter((m) => m.alive).length, bag: s.bag, money: s.money, target: s.target };
  });
  const chats = await chatLines(page);
  const rows = (bus && bus.rows) || {};
  const counts = (bus && bus.counts) || {};
  const swingRows = (rows['combat.swing'] || []).filter((r) => r.source === 'player');
  const hitRows = rows['combat.hit'] || [];
  const hitsGt0 = hitRows.filter((r) => (r.amount || 0) > 0);
  const diedRows = rows['mob.died'] || [];
  const swingTs = swingRows.map((r) => r.t);
  const swingGaps = swingTs.slice(1).map((t, i) => t - swingTs[i]);
  const fps = fpsFromSegments(segs);
  const sB = out.state_before_combat && out.state_before_combat.stats;
  const sE = !isErr(endState) && endState ? endState.stats : null;

  const hpDrop = (typeof hpStart === 'number' && typeof hpMin === 'number') ? Math.round((hpStart - hpMin) * 10) / 10 : null;
  const checks = {
    player_swing_ge_1: swingRows.length >= 1,
    hit_amount_gt0_ge_1: hitsGt0.length >= 1,
    kill_or_hp_drop: diedRows.length >= 1 || (hpDrop !== null && hpDrop > 0) ||
      !!(sB && sE && sE.damageDealt > sB.damageDealt),
    zero_page_errors: errors.page.length === 0,
    evidence_frames: ['combat_wolves_start', 'combat_wolves_mid', 'combat_wolves_kill']
      .every((n) => fs.existsSync(path.join(OUT, `${n}.jpg`))),
    mid_shows_floater: (floatersAtMid !== null && floatersAtMid > 0) || (floatersBefore !== null && floatersBefore > 0 && !isErr(floatersBefore)),
    combat_fps_sampled: !!fps.fps && fps.measured_s >= FPS_MIN_S * 0.75,
  };
  out.ok = checks.player_swing_ge_1 && checks.hit_amount_gt0_ge_1 && checks.kill_or_hp_drop &&
    checks.zero_page_errors && checks.evidence_frames;

  out.combat = {
    window_ms: Date.now() - startedAt,
    bus_counts: counts,
    swings_player: swingRows.length,
    swings_mob: (rows['combat.swing'] || []).length - swingRows.length,
    swing_median_ms: median(swingGaps),
    swing_median_note: 'wall-clock between swings. Game.ts:95 clamps dt to 0.1 s, so at '
      + 'SwiftShader frame rates the 2.0 s swing timer lands every ~3x that in wall time.',
    swing_intervals_ms: swingGaps.slice(0, 30),
    hits: hitRows.length,
    hits_amount_gt0: hitsGt0.length,
    hit_amounts: hitRows.map((r) => r.amount).slice(0, 40),
    hit_amount_median: median(hitRows.map((r) => r.amount)),
    crits: hitRows.filter((r) => r.crit).length,
    mob_died: diedRows.length,
    died_kinds: diedRows.map((r) => r.kind),
    mob_aggros: (rows['mob.aggro'] || []).length,
    xp_gained_events: (rows['xp.gained'] || []).length,
    xp_gained_total: (rows['xp.gained'] || []).reduce((a, r) => a + (r.amount || 0), 0),
    loot_events: (rows['loot.acquired'] || []).length,
    loot_items: (rows['loot.acquired'] || []).map((r) => r.item),
    money_copper: (rows['money.gained'] || []).reduce((a, r) => a + (r.copper || 0), 0),
    player_hits_taken: (rows['combat.playerHit'] || []).length,
    target_mob_hp_start: hpStart,
    target_mob_hp_min: hpMin,
    target_mob_hp_drop: hpDrop,
    target_mob_final_state: polls.length ? (polls[polls.length - 1].mob || null) : null,
    fighting_ever: polls.some((p) => p.combat && p.combat.fighting),
    player_hp_end: !isErr(endState) && endState ? endState.player.hp : null,
    player_dead_end: !isErr(endState) && endState ? endState.player.dead : null,
    stats_before: sB || null,
    stats_after: sE || null,
    polls: polls.length,
  };
  out.combat_fps = fps.fps;
  out.combat_fps_measured_s = fps.measured_s;
  out.combat_fps_frames = fps.frames;
  out.combat_fps_segments = segs.length;
  out.floaters_before_combat = isErr(floatersBefore) ? null : floatersBefore;
  out.floaters_at_mid_shot = floatersAtMid;
  out.kill_seen_at_ms = killSeenAt;
  out.chat_log_tail = isErr(chats) ? [] : chats;
  out.bus_rows = rows;            // full sanitized bus, the reviewer's ground truth
  out.state_after_combat = isErr(endState) ? null : endState;
  out.checks = checks;
  out.artifacts = Object.keys(out.shots).map((k) => out.shots[k].file);
  out.errors = errors;
  out.duration_s = Math.round((Date.now() - t0) / 100) / 10;
  out.attempt = attempt;
  return out;
}

// ── driver: one retry of the WHOLE run if the browser dies mid-run ─────────────
// On a shared CPU box a SwiftShader renderer can be lost at any moment; a lost
// browser is a FLAKE (retry), an honest ok:false is a RESULT (no retry).
const ATTEMPTS = parseInt(process.env.ATTEMPTS || '2', 10) || 2;
(async () => {
  const t0 = Date.now();
  const dead = [];
  let summary = null;
  for (let a = 1; a <= ATTEMPTS; a++) {
    const { browser, page, errors } = await launch();
    try {
      summary = await runBody(browser, page, errors, a);
      break;
    } catch (e) {
      dead.push({ attempt: a, error: String((e && e.stack) || e).split('\n').slice(0, 3).join(' | '), at_ms: Date.now() - t0 });
      if (a < ATTEMPTS) await new Promise((r) => setTimeout(r, 2500));
    } finally {
      try { await browser.close(); } catch (e) { /* already gone */ }
    }
  }
  if (!summary) summary = { scenario: SCENARIO, ok: false, error: `all ${ATTEMPTS} attempts died`, attempts: dead };
  else if (dead.length) summary.attempts_before = dead;
  summary.total_wall_s = Math.round((Date.now() - t0) / 100) / 10;
  finish(summary);
})().catch((e) => {
  const msg = { scenario: SCENARIO, ok: false, error: String((e && e.stack) || e) };
  try { finish(msg, 1); } catch (e2) { console.log(JSON.stringify(msg)); process.exit(1); }
});
