// interact_loot_corpse.cjs — scenario "interact_loot_corpse": does killing actually PAY?
// ---------------------------------------------------------------------------
// Classic's reward loop is the last thing a level-1 recruit does over and over:
// kill → click/E the corpse → the loot window → coin + hide go in the bag. This
// build implements it in src/combat/Combat.ts (interactNearest: E/F picks the
// nearest harvest crate, then the nearest un-looted corpse within 3.4 m, then an
// NPC; the click router maps a click on a corpse to LootSystem.openLoot) and
// src/combat/Loot.ts (openLoot renders #loot-window with a coin tile that emits
// `money.gained` and item tiles whose grant() emits `loot.acquired`).
//
// Drive, real inputs first:
//   1. boot → dismiss the parchment card → wait for phase 'play' → tap the bus
//   2. teleport to koboldCampA (-14,-72, src/data/layout.ts), pick the nearest
//      live kobold, stand 2.8 m off it, Tab-target (world-click fallback), arm
//      auto-attack is SHIPPED ON (B36: Digit1 is Charge, so it is asserted, never
//      pressed as a recovery) and FIGHT for up to FIGHT_SECONDS (22). Bandage is Digit5,
//      the shipped Bandage, pressed when hp < 35 % so the recruit survives the
//      tape. If the mob is still upright after KILL_FALLBACK_MS the scenario uses
//      the shipped debug surface once — __WOW_DEBUG__.gm.killAll(kind) — and
//      records that in debug_assist + kill_method, never silently.
// B36 REMAP (driver-side only, gate SHA untouched): the shipped map is
// Digit1=Charge, Digit2=Heroic Strike, Digit3=Intimidating Shout, Digit4=Rend,
// Digit5=Bandage, Digit6=Auto-Attack. Pressing Digit1 as an 'auto-attack recovery' fires
// Charge (20 rage + a target, cannot restore a toggle) and pressing Digit6 for Bandage
// toggles auto-attack OFF -- both manufacture the B12 zero-swing player.
//   3. find the corpse in __WOW_DEBUG__.mobs() (alive:false), teleport 2 m from
//      it, put the camera on it → corpse_loot.jpg (the body on the ground), then
//      press the real E key. Fallback order for opening loot: real E → a real
//      world click on the corpse (Combat's own corpse router). There is no debug
//      shortcut for looting, and this scenario does not fake one.
//   4. scrape #loot-window (title + every tile label) → loot_window.jpg, then
//      click the tiles with REAL mouse clicks, tile 0 at a time because refresh
//      rebuilds the window after each pickup. Coin tile → `money.gained`;
//      item tile → LootSystem.grant → `loot.acquired`.
//   5. press B (the shipped bag toggle) and shoot bag_after.jpg as the "it went
//      in my bag" proof, with state().money and state().bag read before/after.
//
// PASS ORACLE (ok): at least one `money.gained` OR `loot.acquired` event actually
//   fired from clicking the window, AND corpse_loot.jpg + loot_window.jpg were
//   written, AND zero page errors.
//
// Contract: node interact_loot_corpse.cjs <URL> <OUT_DIR> → ONE JSON line, exit 0/1.
//   Full detail in OUT_DIR/telemetry.json.
//
// Tunables: FIGHT_SECONDS 22 · KILL_FALLBACK_MS 15000 · WARMUP 2500 · READY_MS 45000
//           CAMP_X/CAMP_Z -14/-72 · MAX_CORPSES 3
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
const SCENARIO = 'interact_loot_corpse';
fs.mkdirSync(OUT, { recursive: true });

const W = 1280, H = 720;
const ARGS = ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--mute-audio'];
const WARMUP = parseInt(process.env.WARMUP || '2500', 10) || 2500;
const READY_MS = parseInt(process.env.READY_MS || '45000', 10) || 45000;
const FIGHT_MS = (parseFloat(process.env.FIGHT_SECONDS || '22') || 22) * 1000;
const KILL_FALLBACK_MS = parseInt(process.env.KILL_FALLBACK_MS || '15000', 10) || 15000;
const CAMP = { x: parseFloat(process.env.CAMP_X || '-14'), z: parseFloat(process.env.CAMP_Z || '-72') };
const MAX_CORPSES = parseInt(process.env.MAX_CORPSES || '3', 10) || 3;
const BUS_EVENTS = ['combat.swing', 'combat.hit', 'combat.playerHit', 'mob.died', 'mob.aggro', 'mob.flee',
  'xp.gained', 'loot.acquired', 'money.gained', 'chat', 'sfx', 'ui.toggle', 'health.changed', 'levelup'];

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
const hasBin = (b) => { try { execSync(`command -v ${b} >/dev/null 2>&1`, { stdio: 'ignore' }); return true; } catch (e) { return false; } };
function pickImBin() { for (const b of ['magick', 'convert']) if (hasBin(b)) return b; return null; }
function pixelStats(im, file) {
  if (!im) return null;
  try {
    const r = execSync(`${im} ${JSON.stringify(file)} -colorspace Gray -format "%[fx:standard_deviation] %[fx:minima] %[fx:maxima] %[fx:mean]" info:`)
      .toString().trim().split(/\s+/).map((x) => parseFloat(x) || 0);
    return { std: r[0], min: r[1], max: r[2], mean: r[3], spread: Math.round((r[2] - r[1]) * 1000) / 1000 };
  } catch (e) { return { stats_error: String(e).slice(0, 120) }; }
}
async function launch() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_BIN || '/usr/bin/chromium', headless: true, args: ARGS,
  });
  const context = await browser.newContext({ viewport: { width: W, height: H } });
  await context.addInitScript(() => {
    window.__qaFrames = 0;
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) => raf((t) => { window.__qaFrames++; cb(t); });
  });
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
      ['source', 'hit', 'crit', 'amount', 'copper', 'kind', 'npcId', 'channel', 'text', 'line', 'count', 'panel', 'open', 'name', 'reason'].forEach(put);
      if (p.pos && typeof p.pos.x === 'number') { o.x = n(p.pos.x); o.z = n(p.pos.z); }
      if (p.target && typeof p.target === 'object') o.target = { id: p.target.id, kind: p.target.kind, name: p.target.name, hp: n(p.target.hp) };
      if (p.item && typeof p.item === 'object') { o.item = p.item.id || p.item.name; o.item_name = p.item.name; }
      return o;
    };
    for (const name of evs) {
      g.bus.on(name, (p) => {
        rec.counts[name] = (rec.counts[name] || 0) + 1;
        const rows = rec.rows[name] || (rec.rows[name] = []);
        if (rows.length < 400) rows.push(sane(p));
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
    if (typeof s.max_dist === 'number') ms = ms.filter((m) => Math.hypot(m.x - s.bias_x, m.z - s.bias_z) <= s.max_dist);
    if (!ms.length) return null;
    ms = ms.slice().sort((a, b) => Math.hypot(a.x - s.bias_x, a.z - s.bias_z) - Math.hypot(b.x - s.bias_x, b.z - s.bias_z));
    const out = ms[0];
    out.n_matching = ms.length;
    out.all = ms.slice(0, 6).map((m) => `${m.id}:${m.kind}@${m.x},${m.z} hp${m.hp}`);
    return out;
  }, { kinds: spec.kinds || [], name_re: spec.name_re || null, bias_x: spec.bias_x === undefined ? 0 : spec.bias_x, bias_z: spec.bias_z === undefined ? 0 : spec.bias_z, max_dist: spec.max_dist });
  return isErr(v) ? { search_error: v.__eval_error } : (v || null);
}
/** Dead-but-not-vanished bodies the snapshot can still see, nearest to `from`. */
async function findCorpses(page, from, maxDist) {
  const v = await safeEval(page, ([f, r]) => {
    const d = window.__WOW_DEBUG__;
    if (!d || !d.mobs) return null;
    return (d.mobs() || []).filter((m) => !m.alive)
      .map((m) => ({ id: m.id, kind: m.kind, name: m.name, x: m.x, z: m.z, state: m.state, dist: Math.round(Math.hypot(m.x - f.x, m.z - f.z) * 10) / 10 }))
      .filter((m) => m.dist <= r)
      .sort((a, b) => a.dist - b.dist)
      .slice(0, 6);
  }, [from, maxDist]);
  return isErr(v) ? null : v;
}
async function stepUpTo(page, target, gap) {
  const v = await safeEval(page, ([m, g]) => {
    const d = window.__WOW_DEBUG__;
    if (!d || !d.teleport) return null;
    const p = d.player();
    let dx = p.x - m.x, dz = p.z - m.z;
    let len = Math.hypot(dx, dz);
    if (!isFinite(len) || len < 0.5) { dx = 0; dz = 1; len = 1; }
    const px = m.x + (dx / len) * g, pz = m.z + (dz / len) * g;
    d.teleport(px, pz);
    if (d.aimAt) d.aimAt(m.x, m.z);
    const st = d.state().player;
    return { teleported_to: { x: Math.round(px * 10) / 10, z: Math.round(pz * 10) / 10 }, player: { x: st.x, z: st.z } };
  }, [target, gap]);
  return isErr(v) ? { teleport_error: v.__eval_error } : v;
}
async function targetMob(page, want, tries) {
  const out = { method: null, tabs: 0, target: null, click: null };
  for (let i = 0; i < (tries || 4); i++) {
    await page.keyboard.press('Tab');
    await page.waitForTimeout(240);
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
  if (!isErr(sp) && sp && sp.inFront && sp.x > 4 && sp.y > 4 && sp.x < W - 4 && sp.y < H - 4) {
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
  if (autoBefore !== true) { /* B36: Digit1 auto-attack recovery removed — Digit1 is Charge now, it cannot restore a toggle */ }
  await page.waitForTimeout(200);
  let after = await read();
  if (after && after.combat && after.combat.autoAttack === false) { /* B36: Digit1 auto-attack recovery removed — Digit1 is Charge now, it cannot restore a toggle */ await page.waitForTimeout(200); after = await read(); }
  return {
    digit1_presses: presses, auto_attack_before: autoBefore,
    auto_attack_after: after && after.combat ? after.combat.autoAttack : null,
    fighting_after: after && after.combat ? after.combat.fighting : null,
    target_after: after ? after.target : null,
  };
}
/** Loot window in every shape the reviewer wants: presence, tiles, money/bag. */
const LOOT_WIN = () => {
  const el = document.getElementById('loot-window');
  if (!el) return { present: false, visible: false };
  const hidden = el.classList.contains('hidden');
  const r = el.getBoundingClientRect();
  return {
    present: true, hidden,
    visible: !hidden && r.width > 10 && r.height > 10,
    title: (el.querySelector('.loot-title') ? el.querySelector('.loot-title').textContent : '').trim(),
    tiles: Array.from(el.querySelectorAll('.loot-tile')).map((t) => ({
      text: (t.textContent || '').trim().slice(0, 60), title: (t.title || '').slice(0, 80),
      rect: (({ x, y, width, height }) => ({ x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) }))(t.getBoundingClientRect()),
    })),
    empty_note: (el.querySelector('.loot-empty') ? el.querySelector('.loot-empty').textContent : '').trim(),
  };
};
const SNAP_STATE = () => {
  const d = window.__WOW_DEBUG__; if (!d || !d.state) return null;
  const s = d.state();
  return {
    money: s.money, bag: (s.bag || []).map((b) => `${b.item}×${b.count}`),
    player: { x: s.player.x, z: s.player.z, hp: s.player.hp, hpMax: s.player.hpMax, dead: s.player.dead, level: s.player.level, xp: s.player.xp },
    stats: s.stats, target: s.target, mobs: s.mobs, phase: s.phase, version: s.version, fps: s.fps,
  };
};
const floaterCount = (page) => safeEval(page, () => document.querySelectorAll('#floaters .floater, .floater').length);
const chatLines = (page) => safeEval(page, () => Array.from(document.querySelectorAll('#chat-log .chat-line')).slice(-14).map((e) => String(e.textContent || '').slice(0, 160)));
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
function finish(summary) {
  try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(summary, null, 2)); } catch (e) { /* best effort */ }
  console.log(JSON.stringify(summary));
  process.exit(summary.ok ? 0 : 1);
}

/* ══════════════════════════════ THE DRIVE ══════════════════════════════ */
(async () => {
  const t0 = Date.now();
  const { browser, page, errors } = await launch();
  const drive = [];
  const assist = [];
  const step = (what, ok, info) => drive.push(Object.assign({ what, ok: !!ok }, info === undefined ? {} : { info }));
  const useAssist = (what) => assist.push(what);
  const shots = [];
  let fatal = null;

  const aim = async (x, z) => { await safeEval(page, (a) => { try { window.__WOW_DEBUG__.aimAt(a[0], a[1]); } catch (e) { /* no surface */ } }, [x, z]); };
  const tele = async (x, z) => { await safeEval(page, (a) => { try { window.__WOW_DEBUG__.teleport(a[0], a[1]); } catch (e) { /* no surface */ } }, [x, z]); };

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

    const before = await safeEval(page, SNAP_STATE);
    const moneyBefore = isErr(before) || !before ? null : before.money;
    const bagBefore = isErr(before) || !before ? null : before.bag;

    // ── 1. to the camp, pick a kobold, stand next to it
    await tele(CAMP.x, CAMP.z);
    await page.waitForTimeout(900);
    let mob = await findMob(page, { kinds: ['kobold_vermin'], bias_x: CAMP.x, bias_z: CAMP.z });
    const search = [{ where: 'kobold_vermin', found: !!mob }];
    if (!mob) { mob = await findMob(page, { kinds: ['kobold_worker', 'kobold_laborer'], name_re: 'kobold', bias_x: CAMP.x, bias_z: CAMP.z }); search.push({ where: 'any kobold kind', found: !!mob }); }
    if (!mob) { mob = await findMob(page, { bias_x: CAMP.x, bias_z: CAMP.z, max_dist: 45 }); search.push({ where: 'any live mob ≤45 m', found: !!mob, kind: mob && mob.kind }); }
    step('find_kobold', !!mob, { mob: mob ? { id: mob.id, kind: mob.kind, hp: mob.hp, x: mob.x, z: mob.z } : null, search });

    if (!mob || !mob.id) {
      shots.push(Object.assign({ at: 'camp' }, await snap(page, 'corpse_loot')));
      const out = {
        scenario: SCENARIO, ok: false, url: URL_, camp: CAMP,
        error: 'no live mob found near koboldCampA — nothing to kill or loot',
        money_before: moneyBefore, money_after: moneyBefore, loot_events: [], money_events: [],
        screenshots: shots, drive, debug_assist: assist,
        page_errors: errors.page.slice(0, 12), console_errors: errors.console.slice(0, 12),
        total_s: Math.round((Date.now() - t0) / 100) / 10,
      };
      await browser.close().catch(() => {});
      return finish(out);
    }

    // ── 2. kill it: real combat first, the shipped gm.killAll only as a logged fallback
    await stepUpTo(page, mob, 2.8);
    await page.waitForTimeout(900);
    const targeting = await targetMob(page, mob, 4);
    const auto = await ensureAutoAttack(page);
    step('engage', !!auto.target_after && (auto.target_after.id === mob.id || auto.target_after.kind === mob.kind), { targeting, auto_attack: auto });

    const tFight = Date.now();
    let killMethod = null, died = false, bandages = 0, hpStart = null, hpMin = null, debugKill = null, reTargets = 0;
    const polls = [];
    while ((Date.now() - tFight) / 1000 < FIGHT_MS / 1000) {
      await page.waitForTimeout(500);
      const st = await safeEval(page, SNAP_STATE);
      const cnt = await busCounts(page);
      const c = isErr(cnt) ? {} : (cnt || {});
      if (isErr(st) || !st) continue;
      const m = (st.mobs || []).find((x) => x.id === mob.id) || null;
      const mhp = m ? m.hp : null;
      if (typeof mhp === 'number') { if (hpStart === null) hpStart = mhp; if (hpMin === null || mhp < hpMin) hpMin = mhp; }
      const fighting = await safeEval(page, () => { try { return !!window.__WOW_DEBUG__.state().combat.fighting; } catch (e) { return null; } });
      polls.push({
        t_s: Math.round((Date.now() - tFight) / 100) / 10, mob_hp: mhp, mob_state: m ? m.state : 'gone/dead',
        player_hp: st.player.hp, fighting: isErr(fighting) ? null : fighting,
        died: c['mob.died'] || 0, swings: c['combat.swing'] || 0, hits: c['combat.hit'] || 0,
      });
      if (st.player.hp < st.player.hpMax * 0.35 && bandages < 2) { await page.keyboard.press('Digit5'); bandages++; }
      if (m) await aim(m.x, m.z);
      died = (c['mob.died'] || 0) > 0 || !m || !m.alive;
      if (died) { killMethod = killMethod || 'combat'; break; }
      // re-press the target if no swing has ever landed (at most twice)
      if (reTargets < 2 && (c['combat.swing'] || 0) === 0 && (Date.now() - tFight) > 6000) {
        reTargets++;
        const t2 = await targetMob(page, mob, 2);
        await ensureAutoAttack(page);
        step('re_target', !!t2.method, t2);
      }
      // still upright after the fallback budget → use the shipped debug kill ONCE
      if ((Date.now() - tFight) > KILL_FALLBACK_MS && debugKill === null) {
        useAssist(`gm.killAll('${mob.kind}') — src/ui/Runtime.ts debug surface, the same EnemySystem.kill the combat loop calls (combat did not finish the kill in ${Math.round(KILL_FALLBACK_MS / 100) / 10} s)`);
        debugKill = await safeEval(page, (k) => { try { return window.__WOW_DEBUG__.gm.killAll(k); } catch (e) { return String(e).slice(0, 120); } }, mob.kind);
        killMethod = 'debug_gm.killAll';
        step('debug_kill', typeof debugKill === 'number' && debugKill > 0, { killed: debugKill });
      }
    }
    await page.waitForTimeout(900);
    const fightMs = Date.now() - tFight;
    const busMid = await readBus(page);
    const diedCount = busMid && !isErr(busMid) ? ((busMid.counts || {})['mob.died'] || 0) : 0;
    if (!died && diedCount > 0) died = true;
    step('kill', !!died, { kill_method: killMethod, died, fight_ms: fightMs, bandage_presses: bandages, mob_hp_start: hpStart, mob_hp_min: hpMin, polls: polls.length });

    // ── 3. find the body and stand next to it
    const stNow = await safeEval(page, SNAP_STATE);
    const px = (!isErr(stNow) && stNow) ? stNow.player.x : CAMP.x;
    const pz = (!isErr(stNow) && stNow) ? stNow.player.z : CAMP.z;
    const corpses = await findCorpses(page, { x: px, z: pz }, 45);
    step('find_corpse', !!(corpses && corpses.length), { corpses, count: corpses ? corpses.length : 0 });

    let lootOpenedBy = null, lootWin = null, corpseShot = null, corpseUsed = null;
    const attempts = [];
    const list = (corpses || []).slice(0, MAX_CORPSES);
    for (const body of list) {
      // stand 2 m off the body, camera on it, shoot the corpse BEFORE the interaction
      const near = await stepUpTo(page, body, 2.0);
      await page.waitForTimeout(1400);
      corpseUsed = Object.assign({}, body, { stood: isErr(near) ? null : near.teleported_to });
      corpseShot = Object.assign({ at: 'corpse_before_loot', corpse: { id: body.id, kind: body.kind, x: body.x, z: body.z } }, await snap(page, 'corpse_loot'));
      shots.push(corpseShot);

      // (a) the real E key — Combat.interactNearest → nearestCorpse → Loot.openLoot
      await page.keyboard.press('KeyE');
      await page.waitForTimeout(900);
      let w = await safeEval(page, LOOT_WIN);
      attempts.push({ corpse: body.id, how: 'key_E', opened: !isErr(w) && !!w.visible, win: isErr(w) ? null : { title: w.title, tiles: w.tiles.length } });
      if (!isErr(w) && w.visible) { lootOpenedBy = 'key_E'; lootWin = w; break; }

      // (b) a real world click on the body — Combat's own corpse router
      const sp = await safeEval(page, (id) => {
        const d = window.__WOW_DEBUG__;
        return d && d.enemyScreenPos ? d.enemyScreenPos(id) : null;
      }, body.id);
      if (!isErr(sp) && sp && sp.inFront && sp.x > 4 && sp.y > 4 && sp.x < W - 4 && sp.y < H - 4) {
        await page.mouse.click(Math.round(sp.x), Math.round(sp.y));
        await page.waitForTimeout(900);
        w = await safeEval(page, LOOT_WIN);
        attempts.push({ corpse: body.id, how: `world_click@${Math.round(sp.x)},${Math.round(sp.y)}`, opened: !isErr(w) && !!w.visible, win: isErr(w) ? null : { title: w.title, tiles: w.tiles.length } });
        if (!isErr(w) && w.visible) { lootOpenedBy = 'world_click'; lootWin = w; break; }
      } else {
        attempts.push({ corpse: body.id, how: 'world_click_skipped(body not on screen)', opened: false, sp: isErr(sp) ? null : sp });
      }
    }
    step('open_loot', !!lootOpenedBy, { method: lootOpenedBy, attempts, corpse: corpseUsed });
    if (lootWin) shots.push(Object.assign({ at: 'loot_window', title: lootWin.title, tiles: lootWin.tiles.map((t) => t.text) }, await snap(page, 'loot_window')));

    // ── 4. click the tiles with the mouse: refresh rebuilds the window every pick
    const picks = [];
    let moneyEvents0 = 0, lootEvents0 = 0;
    const cntOf = async (name) => {
      const c = await busCounts(page);
      return isErr(c) || !c ? 0 : (c[name] || 0);
    };
    moneyEvents0 = await cntOf('money.gained');
    lootEvents0 = await cntOf('loot.acquired');
    if (lootWin && lootWin.visible) {
      for (let i = 0; i < 8; i++) {
        const w = await safeEval(page, LOOT_WIN);
        if (isErr(w) || !w || !w.visible || !w.tiles.length) { lootWin = isErr(w) ? lootWin : w; break; }
        lootWin = w;
        const label = w.tiles[0].text || w.tiles[0].title || 'tile';
        let clicked = false, how = 'locator_click';
        try {
          await page.locator('#loot-window .loot-tile').first().click({ timeout: 5000 });
          clicked = true;
        } catch (e) {
          how = 'dom_click(last_resort)';
          useAssist(`in-page el.click() on a loot tile (locator click failed: ${String(e).slice(0, 70)})`);
          const r = await safeEval(page, () => { const t = document.querySelector('#loot-window .loot-tile'); if (t) { t.click(); return true; } return false; });
          clicked = !isErr(r) && !!r;
        }
        await page.waitForTimeout(700);
        const me = await cntOf('money.gained');
        const le = await cntOf('loot.acquired');
        picks.push({ i, label, how, clicked, money_events_after: me, loot_events_after: le });
        if (!clicked) break;
        if (me === moneyEvents0 && le === lootEvents0 && i > 2) break;   // clicking is not doing anything
      }
    }
    const bus = await readBus(page);
    const rows = (bus && !isErr(bus) && bus.rows) || {};
    const counts = (bus && !isErr(bus) && bus.counts) || {};
    const moneyRows = rows['money.gained'] || [];
    const lootRows = rows['loot.acquired'] || [];
    const moneyFired = moneyRows.length > moneyEvents0 || (counts['money.gained'] || 0) > moneyEvents0;
    const lootFired = lootRows.length > lootEvents0 || (counts['loot.acquired'] || 0) > lootEvents0;

    // ── 5. the bag shot: press the shipped B toggle and shoot the pane
    await page.keyboard.press('KeyB');
    await page.waitForTimeout(800);
    shots.push(Object.assign({ at: 'bag_after' }, await snap(page, 'bag_after')));
    await page.keyboard.press('KeyB').catch(() => {});

    const after = await safeEval(page, SNAP_STATE);
    const chats = await chatLines(page);
    const floaters = await floaterCount(page);
    await browser.close().catch(() => {});

    const moneyAfter = isErr(after) || !after ? null : after.money;
    const bagAfter = isErr(after) || !after ? null : after.bag;
    const lootWindowShot = shots.find((s) => s.file === 'loot_window.jpg');
    // the purse must move by exactly what the money.gained payloads paid out
    const newMoneyRows = moneyRows.slice(moneyEvents0);
    const paidCopper = newMoneyRows.reduce((a, r) => a + (r.copper || 0), 0);
    const purseDelta = (moneyBefore !== null && moneyAfter !== null) ? moneyAfter - moneyBefore : null;
    const checks = {
      money_event: !!moneyFired,
      loot_event: !!lootFired,
      money_copper_increased: purseDelta !== null && purseDelta > 0,
      purse_matches_payload: !moneyFired || (purseDelta !== null && purseDelta === paidCopper),
      corpse_screenshot: fs.existsSync(path.join(OUT, 'corpse_loot.jpg')),
      loot_window_screenshot: !!(lootWindowShot && lootWindowShot.exists),
      loot_window_opened: !!lootOpenedBy,
      zero_page_errors: errors.page.length === 0,
      zero_console_errors: errors.console.length === 0,
    };
    const summary = {
      scenario: SCENARIO,
      // a real pickup, by the real interaction path, with the stills on disk and a
      // clean console — a bus blip alone is not a pass
      ok: (moneyFired || lootFired) && checks.corpse_screenshot && checks.loot_window_screenshot
        && checks.loot_window_opened && checks.purse_matches_payload
        && checks.zero_page_errors && checks.zero_console_errors,
      url: URL_, camp: CAMP, viewport: `${W}x${H}`,
      target_mob: { id: mob.id, kind: mob.kind, name: mob.name, hp: mob.hp, x: mob.x, z: mob.z },
      kill: { method: killMethod, died, fight_ms: fightMs, debug_kill: debugKill, bandage_presses: bandages, mob_hp_start: hpStart, mob_hp_min: hpMin },
      corpses_found: corpses ? corpses.length : null,
      corpses, corpse_looted: corpseUsed,
      loot_window_opened_by: lootOpenedBy,
      loot_window_final: isErr(lootWin) ? null : lootWin,
      tile_clicks: picks,
      money_before_copper: moneyBefore, money_after_copper: moneyAfter,
      money_gained_copper: purseDelta, money_paid_out_by_events_copper: paidCopper,
      bag_before: bagBefore, bag_after: bagAfter,
      loot_events: lootRows.map((r) => ({ t_ms: r.t, item: r.item, item_name: r.item_name, count: r.count })),
      money_events: moneyRows.map((r) => ({ t_ms: r.t, copper: r.copper })),
      bus_counts: counts, bus_rows: rows,
      combat_summary: {
        swings_player: (rows['combat.swing'] || []).filter((r) => r.source === 'player').length,
        hits_gt0: (rows['combat.hit'] || []).filter((r) => (r.amount || 0) > 0).length,
        hit_amount_median: median((rows['combat.hit'] || []).map((r) => r.amount)),
        mob_died: (rows['mob.died'] || []).length,
        died_kinds: (rows['mob.died'] || []).map((r) => r.kind),
        xp_events: (rows['xp.gained'] || []).length,
        xp_total: (rows['xp.gained'] || []).reduce((a, r) => a + (r.amount || 0), 0),
        floaters_at_end: isErr(floaters) ? null : floaters,
      },
      chat_tail: isErr(chats) ? [] : chats,
      targeting, auto_attack: auto, debug_assist: assist,
      screenshots: shots,
      version: !isErr(after) && after ? after.version : null,
      phase: !isErr(after) && after ? after.phase : null,
      fps_in_game: !isErr(after) && after ? num(after.fps) : null,
      checks, drive,
      page_errors: errors.page.slice(0, 12), page_error_count: errors.page.length,
      console_errors: errors.console.slice(0, 12), console_error_count: errors.console.length,
      artifacts_hint: ['corpse_loot.jpg', 'loot_window.jpg', 'bag_after.jpg', 'telemetry.json'],
      total_s: Math.round((Date.now() - t0) / 100) / 10,
    };
    finish(summary);
  } catch (e) {
    fatal = String((e && e.stack) || e).slice(0, 400);
    await browser.close().catch(() => {});
    finish({
      scenario: SCENARIO, ok: false, error: fatal, url: URL_, camp: CAMP,
      screenshots: shots, drive, debug_assist: assist,
      loot_events: [], money_events: [],
      page_errors: errors.page.slice(0, 12), console_errors: errors.console.slice(0, 12),
      total_s: Math.round((Date.now() - t0) / 100) / 10,
    });
  }
})().catch((e) => {
  const msg = { scenario: SCENARIO, ok: false, error: String((e && e.stack) || e) };
  try { finish(msg); } catch (e2) { console.log(JSON.stringify(msg)); process.exit(1); }
});
