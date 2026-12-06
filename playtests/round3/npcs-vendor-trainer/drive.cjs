// ---------------------------------------------------------------------------
// playtests/round3/npcs-vendor-trainer/drive.cjs
//
// LANE: lore-quests-npcs / npcs-vendor-trainer — Brother Danil's wagon, Llane
// Beshere's training yard, the provisions tray, NPC say-chatter, militia patrols.
//
// Contract:  node drive.cjs <URL> <OUT_DIR>
//            → OUT_DIR/*.jpg (full 1280x720 JPEG q90), OUT_DIR/playtest.mp4,
//              OUT_DIR/telemetry.json, stdout ONE json line, exit 0/1.
//
// Rules honoured (the same discipline as tools/daytona/scenarios/*.cjs):
//   · every wait is on COUNTED rAF frames or on the GAME's own clock (game.time),
//     never a blind wall-clock sleep — at SwiftShader frame rates those differ 5x;
//   · bundle provenance is asserted from inside the page against /app/dist (FLEET-7);
//   · every trade window is driven by REAL page.click() on its row, and abilities by
//     REAL keypresses. The gm.* calls are only the setup the lane contract licenses:
//     purse coin, bag contents, XP, HP, the quest prerequisites, and rage;
//   · telemetry.json is rewritten after every phase, so a run cut short by its cap
//     still reports what it actually measured;
//   · an absent field is reported as absent, never coerced into a pass.
// ---------------------------------------------------------------------------
'use strict';
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

function loadPlaywright() {
  for (const m of ['playwright-core', '/app/node_modules/playwright-core',
    '/usr/local/lib/node_modules/playwright-core', 'node_modules/playwright-core']) {
    try { return require(m); } catch (e) { /* next */ }
  }
  throw new Error('playwright-core not resolvable');
}
const { chromium } = loadPlaywright();

const URL_ = process.argv[2] || 'http://127.0.0.1:4173/';
const OUT = process.argv[3] || 'artifacts';
const W = 1280, H = 720;
fs.mkdirSync(OUT, { recursive: true });
const FRAMES = path.join(OUT, 'frames');
const VIDEO = 'playtest.mp4';
const REC_EVERY = parseInt(process.env.REC_EVERY || '2', 10) || 2;
const REC_JPEG_Q = 70;
const MAX_FRAMES = 700;
const MAX_MB = 10;
const BUDGET_S = parseFloat(process.env.DRIVER_BUDGET_S || '380') || 380;
const ARGS = ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--mute-audio'];

const INIT = () => {
  window.__qaFrames = 0;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf((t) => { window.__qaFrames++; cb(t); });
  window.__st = () => { try { return window.__WOW_DEBUG__ ? window.__WOW_DEBUG__.state() : null; } catch (e) { return null; } };
  window.__frames = () => window.__qaFrames || 0;
  window.__dom = () => {
    const txt = (sel) => { const e = document.querySelector(sel); return e ? (e.textContent || '').trim() : null; };
    const vis = (sel) => { const e = document.querySelector(sel); return !!e && !e.classList.contains('hidden'); };
    const rows = (sel) => Array.from(document.querySelectorAll(sel)).map((r) => ({
      item: r.dataset.item || r.dataset.ability || null,
      rank: r.dataset.rank || null,
      text: (r.innerText || '').replace(/\s+/g, ' ').trim(),
      cls: r.className,
    }));
    return {
      tradeOpen: vis('#trade-window'),
      // geometry is part of the evidence: a pane that is open but off-screen is not readable
      rects: (() => { const r = {}; for (const k of ['trade-window', 'trade-purse', 'provisions-tray', 'trade-pips', 'bag-bar', 'dialogue']) {
        const e = document.getElementById(k) || document.querySelector(k); if (!e) { r[k] = null; continue; }
        const b = e.getBoundingClientRect(); r[k] = [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)]; } return r; })(),
      firstRow: (() => { const e = document.querySelector('#trade-window [data-trade="buy"], #trade-window [data-trade="train"]');
        if (!e) return null; const b = e.getBoundingClientRect(); const c = document.elementFromPoint(Math.round(b.x + b.width / 2), Math.round(b.y + b.height / 2));
        return { rect: [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)], hitIsRowOrChild: !!(c && e.contains(c)), hit: c ? (c.id || c.className || c.tagName) : null }; })(),
      tradeTitle: txt('#trade-window .pane-title'),
      dialogueOpen: vis('#dialogue'),
      bootVisible: (() => { const e = document.getElementById('boot-card'); if (!e) return false;
        const c = getComputedStyle(e); return c.display !== 'none' && c.visibility !== 'hidden' && +c.opacity > 0; })(),
      purse: txt('#trade-purse-amount'),
      hudPurse: txt('#bag-bar .money'),
      hudBag: Array.from(document.querySelectorAll('#bag-bar .bag-slot[data-item]')).map((e) => e.dataset.item),
      trayOpen: vis('#provisions-tray'),
      trayLabel: txt('#provisions-tray .prov-label'),
      trayCells: Array.from(document.querySelectorAll('#provisions-tray [data-provision]')).map((e) => e.dataset.provision),
      pip: vis('#wellfed-pip'),
      pipText: txt('#wellfed-pip .pip-dur'),
      buyRows: rows('#trade-window [data-trade="buy"]'),
      sellRows: rows('#trade-window [data-trade="sell"]'),
      questRows: rows('#trade-window [data-trade="quest-block"]'),
      trainRows: rows('#trade-window [data-trade="train"]'),
      chat: (() => { const e = document.querySelector('#chat-log'); return e ? (e.innerText || '').replace(/\s+/g, ' ').trim().slice(-1200) : null; })(),
      // the same log as ENTRIES, so a quote can be attributed to the line that actually carried it
      // (Chat.ts:185 appends one div per line into .chat-body — an invalid selector here once took
      // the whole driver down in both environments, which is why it is written out plainly).
      chatLines: (() => Array.from(document.querySelectorAll('#chat-log .chat-body > div'))
        .map((x) => (x.innerText || '').replace(/\s+/g, ' ').trim()).filter(Boolean).slice(-16))(),
      tracker: (() => { const e = document.querySelector('#quest-tracker'); return e ? (e.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 400) : null; })(),
    };
  };
};

const checks = [];
function step(name, ok, data) { checks.push({ name, ok: !!ok, data: data === undefined ? null : data }); return ok; }
const hasBin = (b) => { try { execSync(`command -v ${b} >/dev/null 2>&1`, { stdio: 'ignore' }); return true; } catch (e) { return false; } };
function imBin() { for (const b of ['magick', 'convert']) if (hasBin(b)) return b; return null; }
function pixelStats(im, file) {
  if (!im || !fs.existsSync(file)) return null;
  try {
    const r = execSync(`${im} ${JSON.stringify(file)} -colorspace Gray -format "%[fx:standard_deviation] %[fx:minima] %[fx:maxima]" info:`)
      .toString().trim().split(/\s+/).map((x) => parseFloat(x) || 0);
    return { std: r[0], min: r[1], max: r[2] };
  } catch (e) { return { error: String(e).slice(0, 120) }; }
}

(async () => {
  const t0 = Date.now();
  const DEADLINE = t0 + BUDGET_S * 1000;
  const left = () => DEADLINE - Date.now();
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_BIN || '/usr/bin/chromium', headless: true, args: ARGS });
  const ctx = await browser.newContext({ viewport: { width: W, height: H } });
  await ctx.addInitScript(INIT);
  const page = await ctx.newPage();
  const errors = [];
  const loreLines = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + String(e).slice(0, 200)));
  page.on('console', (m) => {
    const t = String(m.text());
    if (/lore-content/.test(t)) loreLines.push(t.slice(0, 240));
    if (m.type() === 'error') errors.push('console: ' + t.slice(0, 200));
  });

  const st = () => page.evaluate(() => window.__st());
  const dom = () => page.evaluate(() => window.__dom());
  const gm = (fn, ...args) => page.evaluate(([f, a]) => {
    const g = window.__WOW_DEBUG__;
    if (!g || !g.gm || typeof g.gm[f] !== 'function') return { __missing: f };
    try { return g.gm[f](...a); } catch (e) { return { __threw: String(e) }; }
  }, [fn, args]);
  const dbg = (fn, ...args) => page.evaluate(([f, a]) => {
    const g = window.__WOW_DEBUG__;
    if (!g || typeof g[f] !== 'function') return { __missing: f };
    try { return g[f](...a); } catch (e) { return { __threw: String(e) }; }
  }, [fn, args]);
  const gameEval = (fnStr) => page.evaluate(`(() => { try { const g = window.__game; if (!g) return null; return (${fnStr}); } catch (e) { return { err: String(e) }; } })()`);
  const frames = async (n, capMs) => {
    const s = await page.evaluate(() => window.__frames()); const t = Date.now();
    for (;;) {
      await page.waitForTimeout(150);
      const f = await page.evaluate(() => window.__frames()).catch(() => s);
      if (f - s >= n) return { got: f - s, ms: Date.now() - t, timed_out: false };
      if (Date.now() - t > (capMs || 60000)) return { got: f - s, ms: Date.now() - t, timed_out: true };
    }
  };
  /** wait N seconds of the GAME's clock (game.time): a Well Fed tick, a patrol step and a Rend
   *  tick are all paid for in simulated seconds, and the clock names itself. */
  const simWait = async (sec) => {
    const t0s = await page.evaluate(() => (window.__game ? window.__game.time : 0));
    const w0 = Date.now();
    for (;;) {
      await page.waitForTimeout(150);
      const t = await page.evaluate(() => (window.__game ? window.__game.time : 0));
      if (t >= t0s + sec) return { sim_s: +(t - t0s).toFixed(2), wall_ms: Date.now() - w0 };
      if (Date.now() - w0 > Math.max(8000, sec * 6000)) return { sim_s: +(t - t0s).toFixed(2), wall_ms: Date.now() - w0, timed_out: true };
    }
  };
  const shots = {};
  async function shot(name) {
    const file = path.join(OUT, `${name}.jpg`);
    const r = { file: `${name}.jpg` };
    try {
      await page.screenshot({ path: file, type: 'jpeg', quality: 90 });
      r.exists = fs.existsSync(file);
      if (r.exists) { r.bytes = fs.statSync(file).size; r.pixels = pixelStats(imBin(), file); }
    } catch (e) { r.error = String(e).slice(0, 160); }
    return r;
  }
  const run = { scenario: 'npcs-vendor-trainer', url: URL_, budget_s: BUDGET_S };
  /** the sha the host built the served dist with, when the caller passes one (see the stamp row) */
  const wantStamp = process.env.EXPECT_BUILD_SHA || null;
  let video = null, chatter = null, patrolReport = null, rendBefore = null, rendAfter = null, bandBefore = null, bandAfter = null, prov = null;
  function writeTelemetry(extra) {
    const failed = checks.filter((c) => !c.ok);
    const out = Object.assign({
      scenario: 'npcs-vendor-trainer', ok: failed.length === 0, url: URL_,
      wall_s: Math.round((Date.now() - t0) / 100) / 10,
      shots: Object.keys(shots).length, provenance: prov, lore_content_console: loreLines.slice(0, 4),
      boot_errors: errors.slice(0, 12), error_count: errors.length,
      simple_letter: run.simple_letter || null,
      bandage_heal: { untrained: bandBefore && bandBefore.healed, trained: bandAfter && bandAfter.healed, before: bandBefore, after: bandAfter },
      rend_tick: { untrained: rendBefore && rendBefore.tick_mode, trained: rendAfter && rendAfter.tick_mode },
      chatter, patrols: patrolReport, video, checks, failed: failed.map((f) => f.name),
    }, extra || {});
    try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(out, null, 2)); } catch (e) { }
    return out;
  }

  // ── boot ────────────────────────────────────────────────────────────────────
  await page.goto(URL_, { waitUntil: 'domcontentloaded', timeout: 90000 });
  try { await page.waitForFunction(() => !!(window.__game && window.__game.bus && window.__WOW_DEBUG__), null, { timeout: 90000 }); }
  catch (e) { step('boot_debug_api', false, String(e).slice(0, 200)); }
  for (let i = 0; i < 8; i++) {
    const s = (await st()) || {};
    if (s.phase === 'play') break;
    try { await page.locator('#boot-card .boot-go').first().click({ timeout: 4000 }); }
    catch (e) { try { await page.mouse.click(640, 620); } catch (e2) { } }
    await page.waitForTimeout(400);
  }
  const s0 = await st();
  step('boot_play_phase', !!s0 && s0.phase === 'play', s0 && s0.phase);
  await frames(30, 60000);

  // ── provenance: which bytes am I measuring? ─────────────────────────────────
  try {
    const html = await page.content();
    const served = Array.from(new Set((html.match(/assets\/index-[A-Za-z0-9_-]+\.js/g) || []).map((m) => m.split('/').pop())));
    let own = []; try { own = fs.readdirSync('/app/dist/assets').filter((f) => /^index-.*\.js$/.test(f)).sort(); } catch (e) { }
    let stamp = null; try { stamp = JSON.parse(fs.readFileSync('/app/SRC_STAMP.json', 'utf8')); } catch (e) { }
    const local = process.env.QA_LOCAL_PREVIEW === '1';
    prov = {
      mode: local ? 'local shake-out (NOT shippable evidence: no /app/dist to compare against)' : 'daytona',
      served_bundle: served, own_dist_bundle: own, src_stamp: stamp,
      match: own.length === 0 ? (local ? 'local-preview' : 'unknown (no /app/dist in this sandbox)')
        : (served.length && served.every((f) => own.indexOf(f) >= 0) ? 'VERIFIED' : 'MISMATCH'),
    };
  } catch (e) { prov = { error: String(e) }; }
  step('provenance_served_is_own_build', !!prov && (prov.match === 'VERIFIED' || prov.match === 'local-preview'), prov);

  // ── build identity, from the PAGE rather than from a filename ───────────────
  // A bundle NAME proves which bytes were served; it does not prove which COMMIT built them.
  // vite.config.ts:9-20 bakes __BUILD_SHA__ from process.env.BUILD_SHA (falling back to
  // `git rev-parse --short HEAD`, which a stripped tarball answers with 'unknown'), and
  // src/main.ts:142 publishes it as window.__northshire.build. So this is the row that makes a
  // stale lane-era bundle impossible to pass with: measure index-CDav9HAy.js all you like, the
  // page will say which commit it came from. EXPECT_BUILD_SHA is the sha the host built with.
  const pageBuild = await page.evaluate(() => (window.__northshire ? { version: window.__northshire.version, build: window.__northshire.build } : null));
  if (prov) { prov.page_build = pageBuild && pageBuild.build ? pageBuild.build : null; prov.stamp_expected = wantStamp; }
  step('in_page_build_stamp_is_the_built_commit',
    !!pageBuild && !!pageBuild.build && pageBuild.build !== 'unknown' && (!wantStamp || pageBuild.build === wantStamp),
    { page_build: prov && prov.page_build, expected: wantStamp, version: pageBuild && pageBuild.version,
      served_bundle: prov && prov.served_bundle,
      why: 'a dist built without BUILD_SHA exported stamps "unknown", which is how a stale bundle measures the past' });
  step('lore_chain_installed', loreLines.some((l) => /vendor-trainer/.test(l)), { lines: loreLines.slice(0, 2) });

  // ── world helpers ───────────────────────────────────────────────────────────
  async function npcPos(id) {
    const list = await dbg('npcs');
    const n = Array.isArray(list) ? list.find((x) => x.id === id) : null;
    return n ? { x: n.x, z: n.z, dist: n.dist } : null;
  }
  async function clickNpc(id) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const p = await dbg('npcScreenPos', id);
      if (!p || p.__missing || !p.inFront) { await frames(16, 30000); continue; }
      if (!(p.x >= 0 && p.x < W && p.y >= 0 && p.y < H)) { await frames(16, 30000); continue; }
      await page.mouse.click(Math.round(p.x), Math.round(p.y));
      await frames(12, 30000);
      // NPC-aware success: a merchant opens the trade window, a quest-giver opens the dialogue,
      // a trainer can do either. Asking only for #trade-window made McBride read as unclickable
      // when in fact his dialogue window was open in front of the camera.
      const d0 = await dom();
      if (d0.tradeOpen || d0.dialogueOpen)
        return { ok: true, at: [Math.round(p.x), Math.round(p.y)], attempt, world: p, opened: d0.tradeOpen ? 'trade' : 'dialogue', title: d0.tradeTitle };
      await frames(16, 30000);
    }
    const last = await dom();
    return { ok: false, note: 'neither the trade window nor the dialogue opened on 3 real clicks at the NPC anchor', last };
  }
  const teleport = (x, z) => page.evaluate(([a, b]) => window.__WOW_DEBUG__ && window.__WOW_DEBUG__.teleport(a, b), [x, z]);
  const closeDialogue = async () => {
    try { await page.locator('#dialogue .pane-close').first().click({ timeout: 2500 }); await frames(6, 30000); return true; }
    catch (e) { return false; }
  };
  const closeTrade = async () => {
    try { await page.locator('#trade-window .pane-close').first().click({ timeout: 2500 }); await frames(6, 30000); return true; }
    catch (e) { return false; }
  };
  async function clickRow(sel, label) {
    try {
      await page.locator(sel).first().click({ timeout: 5000 });
      await frames(8, 30000);
      step(`clicked:${label}`, true, sel);
      return true;
    } catch (e) { step(`clicked:${label}`, false, String(e).slice(0, 160)); return false; }
  }
  const purseNum = async () => { const s = await st(); return s ? s.money : null; };
  /** Purse is set up ONCE at the start and afterwards only moved by the game. A mid-run gm('money')
   *  overwrites the thing a sell/buy step is supposed to prove, so "genuinely short" is produced by
   *  the shop itself (the big bulk buy) and repaired by selling, i.e. by the economy under test. */
  const fund = async (copper) => { const r = await gm('money', copper); await frames(8, 30000); return r; };
  const bagNames = async () => { const s = await st(); return s && s.bag ? s.bag.map((b) => `${b.item}x${b.count}`) : null; };

  // ═════════════ PHASE 1 — level + quest prerequisites (gm-licensed setup) ═════
  const levelAfter = await gm('grantXp', 1200);            // XP_TO_NEXT 400 + 750 → level 3
  await frames(24, 60000);
  const sLev = await st();
  step('setup_level_3', !!sLev && sLev.player.level === 3, { from_gm: levelAfter, level: sLev && sLev.player.level });

  await gm('accept', 'a_threat_within');
  await gm('interactNpc', 'mcbride');                       // its objective is interact:mcbride
  await frames(8, 30000);
  const t1 = await gm('turnIn', 'a_threat_within');
  await frames(8, 30000);
  const accClean = await gm('accept', 'kobold_camp_cleanup');
  step('questchain_accepts', t1 === true && accClean === true, { a_threat_within: t1, cleanup_accept: accClean });
  writeTelemetry();

  // ═════════════ PHASE 2 — REND BASELINE (untrained rank-1 tick) ══════════════
  /** Bandage (Digit5) is the ladder's deterministic read: Combat.ts:697 heals
   *  30 + 6×level + abilityRankBonus.healing_aid, so one cast at a known hp answers "did the rank
   *  I just bought do anything?" with a single subtraction — no crit roll, no swing timer, no mob
   *  that has to survive long enough to be sampled. There are exactly two charges, so this runs
   *  once before training and once after. */
  async function measureBandage(tag) {
    const sBefore = await page.evaluate(() => {
      window.__WOW_DEBUG__.gm.setHp(40);
      const st0 = window.__WOW_DEBUG__.state();
      return { hp: st0.player.hp, max: st0.player.hpMax, charges: (st0.combat || {}).charges };
    });
    await frames(6, 30000);
    await page.keyboard.press('Digit5');                      // REAL Bandage keypress
    await frames(12, 30000);
    const sAfter = await st();
    const res = {
      hp_before: sBefore.hp, hp_after: sAfter.player.hp, max: sBefore.max,
      charges_before: sBefore.charges, charges_after: ((sAfter || {}).combat || {}).charges,
      healed: sAfter.player.hp - sBefore.hp,
    };
    step(`bandage_heal_${tag}`, res.healed > 0 && res.charges_after === res.charges_before - 1, res);
    return res;
  }
  /**
   * Rend's evidence is a damage-per-second reading, and three earlier drafts of this function were
   * wrong in three different measurable ways, all recorded in their own traces:
   *   · standing there swinging measured the weapon, not the bleed (a targeted hero auto-attacks);
   *   · stepping 21 m away put the kobold back into `wander`, where the bleed stops ticking
   *     (trace: 65, 65, 65 … with a cast Rend on it);
   *   · clicking a kobold that had wandered 14 m off in the woods never targeted anything at all,
   *     so the cast had no subject (trace: `targeted:false`, every sample `wander`).
   * What works: switch Auto-Attack off with the action-bar toggle BEFORE a target exists, take a
   * target that is physically next to the hero (and re-take it if the mob wanders away), keep the
   * one the engine actually selected, and sample that entity's own hp.
   */
  async function measureRendTick(tag) {
    await teleport(2, -48);                                  // the kobold woods north of the Abbey
    await frames(20, 60000);
    const autoAttackBefore = (((await st()) || {}).combat || {}).autoAttack;
    if (autoAttackBefore !== false) { await page.keyboard.press('Digit6'); await frames(10, 30000); }
    const autoAttack = (((await st()) || {}).combat || {}).autoAttack;   // src/combat/Combat.ts:647

    const liveMob = async (id) => {
      const mobs = await dbg('mobs');
      const m = (Array.isArray(mobs) ? mobs : []).find((x) => x.id === id);
      return m && m.alive ? m : null;
    };
    let subject = null, attempts = [], intended = null;
    for (let a = 0; a < 5 && !subject; a++) {
      const mobs = await dbg('mobs');
      const mine = (Array.isArray(mobs) ? mobs : []).filter((m) => m.alive && m.kind === 'kobold_vermin' && m.hp >= 55);
      mine.sort((x, y) => x.dist - y.dist);
      if (!mine.length) { attempts.push({ a, why: 'no healthy alive kobold_vermin' }); await simWait(5); continue; }
      const mob = mine[0];
      intended = mob.id;
      await teleport(mob.x + 1.5, mob.z + 1.5);
      await frames(10, 30000);
      const now = await liveMob(mob.id);                     // kobolds wander; it may already be gone
      if (!now || now.dist > 4) { attempts.push({ a, why: 'target wandered off', dist: now ? now.dist : null }); continue; }
      const sp = await dbg('enemyScreenPos', mob.id);
      if (!sp || sp.__missing || !sp.inFront) { attempts.push({ a, why: 'not on screen', sp }); continue; }
      await page.mouse.click(Math.round(sp.x), Math.round(sp.y));    // REAL target click
      await frames(10, 30000);
      let s1 = await st();
      if (!s1.target || s1.target.id !== mob.id) {
        await page.keyboard.press('Tab');                     // the same Tab-target the player uses
        await frames(8, 30000);
        s1 = await st();
      }
      const t = s1.target;
      if (t && t.kind !== 'npc') {
        const tm = await liveMob(t.id);
        if (tm && tm.dist <= 6) subject = { id: t.id, intended, dist: tm.dist, via: t.id === mob.id ? 'click' : 'tab' };
        else attempts.push({ a, why: 'target exists but is not beside the hero', id: t.id, dist: tm ? tm.dist : null });
      } else attempts.push({ a, why: 'nothing targeted' });
    }
    if (!subject) {
      const r = { ok: false, why: 'never got a kobold target within reach', attempts, auto_attack_off: autoAttack === false };
      step(`rend_tick_${tag}`, false, r);
      if (autoAttack === false && autoAttackBefore !== false) { await page.keyboard.press('Digit6'); await frames(8, 30000); }
      return r;
    }

    // Close into MELEE before casting, and this is the reason, from the tip's own source:
    // src/combat/Combat.ts:622 — `else if (def.id === 'rend' && !this.canReachTarget()) { usable =
    // false; reason = 'Target too far'; }`. The tip added a reach gate to the ability, so the cast
    // my earlier draft made from 5-12 m out was simply refused, and a refused cast measures a mob
    // standing at 65 hp for 7 seconds (that is the trace that failed the first tip gate run: dist
    // 8.7, 9.7, 10.5, 12.2 … hp flat at 65). Being in reach is also what puts the kobold in combat,
    // and the bleed only ticks in combat — measured the hard way at 21 m, where the same cast on a
    // wandering kobold also produced 65, 65, 65.
    const pre = await liveMob(subject.id);
    if (pre) { await teleport(pre.x + 1.6, pre.z + 1.6); await frames(12, 30000); }
    const inReach = await liveMob(subject.id);
    await gm('damagePlayer', 30);                            // Classic rage: +5 per 10% health lost
    await frames(8, 30000);
    const rage = ((await st()) || {}).player.rage;
    const chatBefore = await page.evaluate(() => { const e = document.querySelector('#chat-log .chat-body');
      return e ? Array.from(e.querySelectorAll('div')).map((x) => (x.innerText || '').trim()).filter(Boolean).slice(-3) : []; });
    await page.keyboard.press('Digit4');                     // REAL Rend keypress
    await frames(12, 30000);
    // A refusal has to be READ, not inferred from a flat trace: the bar states its own reason.
    const chatAfter = await page.evaluate(() => { const e = document.querySelector('#chat-log .chat-body');
      return e ? Array.from(e.querySelectorAll('div')).map((x) => (x.innerText || '').trim()).filter(Boolean).slice(-4) : []; });
    const refusal = chatAfter.filter((l) => !chatBefore.includes(l) && /too far|not enough rage|must face|no target|out of range/i.test(l));
    const hpNow = async () => {
      const s = await st();
      return s && s.target && s.target.id === subject.id ? Math.round(s.target.hp) : null;
    };
    const trace = [];
    for (let i = 0; i < 14; i++) {
      const s = await st();
      const ml = await liveMob(subject.id);
      trace.push({ i, hp: s.target && s.target.id === subject.id ? Math.round(s.target.hp) : null,
        state: ml ? ml.state : 'gone', dist: +(s.target ? Math.hypot(s.target.x - s.player.x, s.target.z - s.player.z) : 0).toFixed(1) });
      if (!s.target || s.target.id !== subject.id) break;
      await simWait(0.5);
    }
    // put the swing back exactly as this measurement found it, for the rest of the drive
    if (autoAttack === false && autoAttackBefore !== false) { await page.keyboard.press('Digit6'); await frames(8, 30000); }

    // The hero's weapon is off, so any drop is the DoT — but a drop bigger than any rank can
    // explain is still discarded, because a kill blow is not a tick.
    const drops = [];
    for (let i = 1; i < trace.length; i++) {
      const a = trace[i - 1], b = trace[i];
      if (a.hp == null || b.hp == null || !(b.hp < a.hp)) continue;
      if (a.hp - b.hp > 10) continue;
      drops.push(a.hp - b.hp);
    }
    const counts = {};
    for (const d of drops) counts[d] = (counts[d] || 0) + 1;
    const mode = Object.keys(counts).sort((x, y) => (counts[y] - counts[x]) || (y - x))[0];
    const firstHp = trace.length ? trace[0].hp : null;
    const res = { mob: subject.id, intended, acquired_by: subject.via, acquired_at_dist: subject.dist,
      cast_from_dist: inReach ? inReach.dist : null, mob_states_seen: Array.from(new Set(trace.map((x) => x.state))),
      cast_refusal: refusal.length ? refusal : null, chat_after_cast: chatAfter.slice(-2),
      attempts, mob_hp_at_start: (await liveMob(subject.id) || {}).hp, hp_at_first_sample: firstHp,
      targeted: true, auto_attack_before: autoAttackBefore, auto_attack_off: autoAttack === false,
      rage_before_cast: rage, trace, damage_drops: drops,
      tick_mode: mode === undefined ? null : Number(mode), tick_counts: counts };
    step(`rend_tick_${tag}`, autoAttack === false && firstHp != null && firstHp >= 45
      && res.tick_mode != null && drops.length >= 2, res);
    return res;
  }
  bandBefore = await measureBandage('before_training');
  rendBefore = await measureRendTick('rank1_before_training');
  shots.rend_before = await shot('11_rend_rank1_tick_untrained');

  // ── PHASE 2b — finish Kobold Camp Cleanup so the Simple Letter unlocks. Deliberately
  // AFTER the untrained Rend reading: killAll() empties the camp, and a Kobold corpse needs
  // corpse-time + respawn (≈27 simulated seconds) before the woods have anything to bleed on.
  let killed = 0;
  for (let i = 0; i < 3; i++) {
    const k = await gm('killAll', 'kobold_vermin');
    killed += (typeof k === 'number' ? k : 0);
    await frames(10, 30000);
    const q = (((await st()) || {}).quests || []).find((x) => x.internal === 'kobold_camp_cleanup');
    if (q && q.status === 'completable') break;
    await simWait(5);
  }
  const tClean = await gm('turnIn', 'kobold_camp_cleanup');
  await frames(16, 60000);
  const questsNow = (((await st()) || {}).quests || []).map((q) => ({ internal: q.internal, status: q.status, objectives: q.objectives }));
  const letterRow = questsNow.find((q) => q.internal === 'simple_letter');
  step('kobold_cleanup_turnin_unlocks_the_letter', tClean === true, { kobolds_killed: killed, turnin: tClean });
  step('simple_letter_registered_available', !!letterRow && letterRow.status === 'available',
    { row: letterRow || null, note: 'src/content/vendorTrainer.ts: id 3100, L3, 130 XP, giver mcbride, turnIn llane, counter interact:llane' });
  run.simple_letter = { registered_at_L3: !!letterRow && letterRow.status === 'available' };
  writeTelemetry();

  // ═════════════ THE RECORDING — buy → eat → train ════════════════════════════
  fs.rmSync(FRAMES, { recursive: true, force: true }); fs.mkdirSync(FRAMES, { recursive: true });
  const cdp = await ctx.newCDPSession(page);
  const rec = { n: 0, files: [], walls: [], stopped: 0, dropped: 0 };
  cdp.on('Page.screencastFrame', (ev) => {
    try { cdp.send('Page.screencastFrameAck', { sessionId: ev.sessionId }).catch(() => { }); } catch (e) { }
    if (rec.stopped || rec.n >= MAX_FRAMES) { rec.dropped++; return; }
    const n = ++rec.n;
    try {
      const f = path.join(FRAMES, `frame_${String(n).padStart(4, '0')}.jpg`);
      fs.writeFileSync(f, Buffer.from(ev.data, 'base64'));
      rec.files.push(f); rec.walls.push(Date.now() / 1000);
    } catch (e) { }
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: REC_JPEG_Q, maxWidth: W, maxHeight: H, everyNthFrame: REC_EVERY });
  const recStart = Date.now() / 1000;

  // ── PHASE 3 — Danil's wagon ─────────────────────────────────────────────────
  await fund(500);                                            // the purse this drive starts with: 5 silver
  const purseStart = await purseNum();
  const danil = await npcPos('danil');
  if (danil) { await teleport(danil.x + 2.6, danil.z + 2.2); await frames(26, 60000); }
  shots.wagon = await shot('01_danil_wagon');
  const openVendor = await clickNpc('danil');
  step('danil_window_opens_on_real_click', openVendor.ok, openVendor);
  const dlgClosed = await closeDialogue();                    // Classic: the merchant frame sits on top
  await frames(6, 30000);
  const vDom = await dom();
  step('window_reads_alone_without_the_dialogue', dlgClosed && vDom.tradeOpen, { dialogueClosed: dlgClosed, tradeOpen: vDom.tradeOpen });
  step('buy_rows_canon_stock', (vDom.buyRows || []).length >= 7,
    { count: (vDom.buyRows || []).length, rows: (vDom.buyRows || []).map((r) => r.text) });
  step('purse_agrees_with_hud_at_open', !!vDom.purse && vDom.purse === vDom.hudPurse, { window: vDom.purse, hud: vDom.hudPurse });
  shots.window = await shot('02_danil_window_buy_rows');

  const purseBefore = await purseNum();
  const bagBefore = await bagNames();
  await clickRow('#trade-window [data-trade="buy"][data-item="tough_hunk_of_bread"]', 'buy_bread_1');
  const purseMid = await purseNum();
  await clickRow('#trade-window [data-trade="buy"][data-item="tough_hunk_of_bread"]', 'buy_bread_2');
  await frames(6, 30000);
  const purseAfter = await purseNum();
  const bagAfter = await bagNames();
  const dAfter = await dom();
  step('buy_deletes_exactly_25c_twice', purseBefore - purseMid === 25 && purseMid - purseAfter === 25, { purse: [purseBefore, purseMid, purseAfter] });
  step('bag_gained_two_breads', !!bagAfter && bagAfter.some((b) => /tough_hunk_of_bread ?x2/.test(b)), { before: bagBefore, after: bagAfter });
  step('purse_line_and_hud_follow_the_buy', !!dAfter.purse && dAfter.purse === dAfter.hudPurse && purseAfter === purseBefore - 50,
    { window: dAfter.purse, hud: dAfter.hudPurse, hudBag: dAfter.hudBag });
  shots.afterBuy = await shot('03_after_buy_purse_and_bag');

  await clickRow('#trade-window [data-trade="buy"][data-item="refreshing_spring_water"]', 'buy_water_1');
  // 500c in, 75c of provisions out: the pouch's 5 silver is now genuinely out of reach, and the
  // shortness was produced by the shop, not by a purse teleport, so the row's poverty is a fact.
  const poorDom = await dom();
  step('purse_genuinely_short_of_the_pouch', (await purseNum()) < 500, { purse: await purseNum(), price: 500 });
  const pouch = (poorDom.buyRows || []).find((r) => r.item === 'small_brown_pouch');
  step('unaffordable_row_marked_poor', !!pouch && /\bpoor\b/.test(pouch.cls), { row: pouch && pouch.cls, text: pouch && pouch.text });
  const chatBeforePouch = poorDom.chat || '';
  await clickRow('#trade-window [data-trade="buy"][data-item="small_brown_pouch"]', 'buy_pouch_unaffordable');
  const chatAfterPouch = (await dom()).chat || '';
  step('unaffordable_buy_refuses_with_a_line', /enough money/i.test(chatAfterPouch) && chatAfterPouch !== chatBeforePouch, { tail: chatAfterPouch.slice(-180) });
  shots.poor = await shot('04_unaffordable_row_and_refusal');
  // The bulk gesture, on the wagon's cheapest staple, while there is still coin for it: a
  // shift-click buys 10 Rough Arrows for 100c. Rough Arrow is also Danil's OWN stock, so it is the
  // row that proves "Sell All Junk" leaves a vendor's wares (and the food) where they are.
  const bulkBefore = await purseNum();
  const bulkBagBefore = await bagNames();
  await page.locator('#trade-window [data-trade="buy"][data-item="rough_arrow"]').first().click({ modifiers: ['Shift'], timeout: 5000 });
  await frames(12, 30000);
  const bulkAfter = await purseNum();
  const bulkBagAfter = await bagNames();
  step('shift_click_bulk_buys_ten_at_once', bulkBefore - bulkAfter === 100 && !!bulkBagAfter && bulkBagAfter.some((b) => /rough_arrow ?x10/.test(b)),
    { purse: [bulkBefore, bulkAfter], before: bulkBagBefore, after: bulkBagAfter, unit: 10 });

  await gm('addBag', 'kobold_scalp', 3);
  await gm('addBag', 'small_wooden_hammer', 2);
  await gm('addBag', 'tough_wolf_meat', 1);                   // a QUEST item: must refuse a sale
  await frames(16, 60000);
  const sellDom = await dom();
  await page.evaluate(() => { const b = document.querySelector('#trade-window .trade-body'); if (b) b.scrollTop = b.scrollHeight; });
  await frames(4, 30000);
  step('sell_lists_gray_junk_at_a_quarter', (sellDom.sellRows || []).some((r) => r.item === 'kobold_scalp')
    && (sellDom.sellRows || []).some((r) => r.item === 'small_wooden_hammer'), { rows: (sellDom.sellRows || []).map((r) => r.text) });
  step('quest_pack_listed_not_sellable', (sellDom.questRows || []).some((r) => r.item === 'tough_wolf_meat'), { rows: (sellDom.questRows || []).map((r) => r.text) });
  shots.sell = await shot('05_sell_pane_gray_junk');

  const sellPurseBefore = await purseNum();
  await clickRow('#trade-window [data-trade="sell"][data-item="kobold_scalp"]', 'sell_scalp');
  const sellPurseAfter = await purseNum();
  step('sell_pays_a_quarter_of_value', sellPurseAfter - sellPurseBefore === 2, { before: sellPurseBefore, after: sellPurseAfter, note: 'Candle-Singed Pelt value 8c → 2c' });
  const refuseBefore = (await dom()).chat || '';
  await clickRow('#trade-window [data-trade="quest-block"][data-item="tough_wolf_meat"]', 'sell_quest_item_refused');
  const refuseAfter = (await dom()).chat || '';
  step('quest_item_sale_refused_with_a_line', /quest pack/i.test(refuseAfter) && refuseAfter !== refuseBefore, { tail: refuseAfter.slice(-180) });
  shots.refusal = await shot('06_quest_item_refused');
  // the repair is also the economy's job: the 12 breads bought above go back for 6c each
  const allBefore = await purseNum();
  await clickRow('#trade-window [data-trade="sell-all"]', 'sell_all_junk');
  const allAfter = await purseNum();
  const bagNow = await bagNames();
  // the sweep pays for the mob trash and keeps the quest item, the food AND the arrows the hero
  // bought from this very wagon: a "Sell All Junk" that eats your provisions is not a junk button.
  step('sell_all_junk_credits_and_keeps_quest_item_provisions_and_stock',
    allAfter - allBefore === 18 && !!bagNow && bagNow.some((b) => /tough_wolf_meat/.test(b))
    && bagNow.some((b) => /tough_hunk_of_bread ?x2/.test(b)) && bagNow.some((b) => /rough_arrow ?x10/.test(b))
    && bagNow.some((b) => /refreshing_spring_water ?x1/.test(b)),
    { purse: [allBefore, allAfter], bag: bagNow, expected_credit: '2 pelts (2c ea) + 2 hammers (7c ea) = 18c; food and the wagon stock stay' });
  writeTelemetry();

  // ── PHASE 4 — eating is discoverable and visibly heals ──────────────────────
  await closeTrade();
  // Read the number in the SAME breath as setting it: out-of-combat regeneration is ~4 health a
  // second at Level 3, so a setHp followed by a frames() wait is a different hp by the time it is
  // asserted (this driver reported "hp 74" for a 45 the game really had been set to).
  const low = await page.evaluate(() => {
    window.__WOW_DEBUG__.gm.setHp(30);
    const p = window.__WOW_DEBUG__.state().player;
    return { hp: p.hp, max: p.hpMax };
  });
  // the provisions tray is drawn by the HUD's per-frame tick, so give it frames before claiming it
  // is missing — and give it the CELL, not just the frame: the frame is drawn even when empty.
  try { await page.waitForSelector('#provisions-tray:not(.hidden) [data-provision]', { timeout: 12000 }); } catch (e) { }
  await frames(8, 60000);
  const trayDom = await dom();
  step('tray_visible_and_labelled', trayDom.trayOpen && !!trayDom.trayLabel && (trayDom.trayCells || []).length > 0,
    { label: trayDom.trayLabel, cells: trayDom.trayCells, rect: trayDom.rects && trayDom.rects['provisions-tray'] });
  step('hp_deliberately_low', !!low && low.hp <= 32, { hp: low && low.hp, max: low && low.max });

  // "health visibly rises" is only worth claiming if it rises FASTER than the hero's own
  // out-of-combat regeneration (maxHp*0.02 + 1.2 ≈ 4.1/s at Level 3), and only if there is room
  // under the ceiling to see it. So the baseline is taken FIRST, below the food, and the food
  // window is measured where hp can still climb — a run that saturates at 144/144 measures nothing.
  const regenA = (await st()).player.hp;
  const wBase = await simWait(3);
  const regenB = (await st()).player.hp;
  const regenRate = (regenB - regenA) / (wBase.sim_s || 3);

  const beforeEat = (await st()).player.hp;
  const bagEatBefore = await bagNames();
  await clickRow('#provisions-tray [data-provision="tough_hunk_of_bread"]', 'eat_bread_click');
  await frames(8, 30000);
  const sEat = await st();
  const eatDom = await dom();
  step('eating_heals_instantly', sEat.player.hp >= beforeEat + 15, { set_to: low.hp, before_eat: beforeEat, after_eat: sEat.player.hp });
  step('wellfed_pip_shows', eatDom.pip === true, { pip: eatDom.pip, dur: eatDom.pipText, rect: eatDom.rects && eatDom.rects['trade-pips'] });
  const bagEatAfter = await bagNames();
  step('eating_consumes_one_from_the_stack', !!bagEatAfter && bagEatAfter.some((b) => /tough_hunk_of_bread ?x1$/.test(b)) && !!bagEatBefore && bagEatBefore.some((b) => /tough_hunk_of_bread ?x2$/.test(b)),
    { before: bagEatBefore, after: bagEatAfter });
  const trickleFrom = (await st()).player.hp;
  const wFood = await simWait(6);                             // the Well Fed trickle, live on camera
  const trickleTo = (await st()).player.hp;
  const foodRate = (trickleTo - trickleFrom) / (wFood.sim_s || 6);
  step('wellfed_trickle_beats_plain_regen', trickleTo > trickleFrom && trickleTo < (low.max || 144) && foodRate > regenRate + 1,
    { regen_rate: +regenRate.toFixed(2), food_rate: +foodRate.toFixed(2), from: trickleFrom, to: trickleTo, max: low.max, sim_s: wFood.sim_s });
  shots.eating = await shot('07_eating_wellfed_health');

  await page.evaluate(() => window.__WOW_DEBUG__.gm.setHp(50));
  await frames(6, 30000);
  const beforeKey = (await st()).player.hp;
  await page.keyboard.press('KeyQ');                          // the unbound key this lane claims
  await frames(10, 30000);
  const afterKey = await st();
  const afterKeyDom = await dom();
  step('keyq_eats_top_provision', afterKey.player.hp >= beforeKey + 15, { before: beforeKey, after: afterKey.player.hp });
  const bagKeyAfter = await bagNames();
  const cellsLeft = (afterKeyDom.trayCells || []).length;
  // the hotkey ate the last hunk of bread: the tray must lose that cell and keep the drink, which
  // is the tray being a real read-out of the bag rather than a decoration drawn once.
  step('tray_follows_the_stack_and_keeps_the_remaining_kind',
    !!bagKeyAfter && !bagKeyAfter.some((b) => /tough_hunk_of_bread/.test(b)) && bagKeyAfter.some((b) => /refreshing_spring_water ?x1$/.test(b))
    && cellsLeft === 1 && afterKeyDom.trayOpen === true,
    { bag: bagKeyAfter, open: afterKeyDom.trayOpen, cells: afterKeyDom.trayCells });
  shots.keyQ = await shot('08_after_keyq_eat');
  writeTelemetry();

  // ── PHASE 5 — the Simple Letter, accepted with real clicks ──────────────────
  const mcbride = await npcPos('mcbride');
  if (mcbride) { await teleport(mcbride.x + 2.4, mcbride.z + 2.6); await frames(26, 60000); }
  const openMcBride = await clickNpc('mcbride');              // a real click on the marshal himself
  step('mcbride_dialogue_opens', openMcBride.ok, openMcBride);
  try { await page.locator('#dialogue .dq', { hasText: 'Simple Letter' }).first().click({ timeout: 4000 }); await frames(8, 30000); }
  catch (e) { /* if there is only one offer it is already selected */ }
  try { await page.locator('#dialogue .stone-btn.accept').first().click({ timeout: 4000 }); await frames(10, 30000); }
  catch (e) { step('simple_letter_accept_click', false, String(e).slice(0, 140)); }
  const trackerAfterAccept = (await dom()).tracker || '';
  const qActive = (((await st()) || {}).quests || []).find((q) => q.internal === 'simple_letter');
  step('simple_letter_accepted_by_click', !!qActive && qActive.status === 'active', { status: qActive && qActive.status, tracker: trackerAfterAccept.slice(0, 180) });
  shots.letter = await shot('09_simple_letter_accepted');

  // ── PHASE 6 — Llane's yard: a rank, the level gate, and the letter turned in ─
  await closeDialogue();
  const llane = await npcPos('llane');
  if (llane) { await teleport(llane.x + 2.2, llane.z + 2.4); await frames(26, 60000); }
  const openTrainer = await clickNpc('llane');                // the same click completes interact:llane
  step('llane_window_opens_on_real_click', openTrainer.ok, openTrainer);
  const tDom = await dom();
  const trainRows = tDom.trainRows || [];
  step('trainer_lists_a_ladder_with_known_ranks', trainRows.length >= 9 && trainRows.some((r) => /Known/.test(r.text)),
    { count: trainRows.length, rows: trainRows.map((r) => r.text) });
  const gated = trainRows.find((r) => r.item === 'heroic_strike' && r.rank === '2');
  step('level_gate_visible_on_unreachable_rank', !!gated && /Requires level 4/.test(gated.text) && /locked/.test(gated.cls),
    { row: gated && gated.text, cls: gated && gated.cls });
  const letterCompletable = (((await st()) || {}).quests || []).find((q) => q.internal === 'simple_letter');
  step('interact_llane_counter_fired', !!letterCompletable && letterCompletable.status === 'completable', { status: letterCompletable && letterCompletable.status });
  shots.trainBefore = await shot('10_llane_before_rank2');

  const trainPurseBefore = await purseNum();
  await clickRow('#trade-window [data-trade="train"][data-ability="rend"][data-rank="2"]', 'train_rend_rank2');
  const trainPurseAfter = await purseNum();
  const tDom2 = await dom();
  const bought = (tDom2.trainRows || []).find((r) => r.item === 'rend' && r.rank === '2');
  step('training_cost_spent_and_row_now_known', trainPurseBefore - trainPurseAfter === 150 && !!bought && /Known/.test(bought.text),
    { purse: [trainPurseBefore, trainPurseAfter], row: bought && bought.text });
  step('training_line_in_chat', /learned Rend, Rank 2/.test(tDom2.chat || ''), { tail: (tDom2.chat || '').slice(-180) });

  // Bandage Rank 2 (100c, level 2): the rank whose effect is read as one deterministic number.
  const bandPurseBefore = await purseNum();
  await clickRow('#trade-window [data-trade="train"][data-ability="healing_aid"][data-rank="2"]', 'train_bandage_rank2');
  const bandPurseAfter = await purseNum();
  const tDom3 = await dom();
  const boughtBand = (tDom3.trainRows || []).find((r) => r.item === 'healing_aid' && r.rank === '2');
  step('bandage_rank2_bought_and_known', bandPurseBefore - bandPurseAfter === 100 && !!boughtBand && /Known/.test(boughtBand.text),
    { purse: [bandPurseBefore, bandPurseAfter], row: boughtBand && boughtBand.text });
  shots.trainAfter = await shot('12_llane_after_rank2_known');

  const gated2 = (tDom3.trainRows || []).find((r) => r.item === 'rend' && r.rank === '3');
  const chatBeforeGate = (await dom()).chat || '';
  if (gated2) await clickRow('#trade-window [data-trade="train"][data-ability="rend"][data-rank="3"]', 'train_gate_refusal');
  const chatAfterGate = (await dom()).chat || '';
  step('too_low_rank_refuses_with_a_line', /must be level 5/.test(chatAfterGate) && chatAfterGate !== chatBeforeGate, { tail: chatAfterGate.slice(-180) });
  shots.gate = await shot('13_level_gate_refusal');

  // the Complete button belongs to the DIALOGUE window, not to the trainer frame, and Dialogue
  // only repaints when its open target changes — so click the trainer once more to reopen it, then
  // close the trade frame again: at z-index 27 it covers the dialogue's buttons at 50% width.
  // Dialogue builds its buttons once per open() (src/ui/Dialogue.ts:170 only makes the Complete
  // button when the window opens in 'turnin' mode). The pane that was already open on Llane had
  // been built in gossip mode — before this drive's click made the letter completable — so it has
  // to be CLOSED and reopened, or the button the whole quest exists for never appears.
  await closeTrade();
  await closeDialogue();
  await clickNpc('llane');
  await closeTrade();
  const dlgNow = await dom();
  step('dialogue_reopened_for_the_turnin', dlgNow.dialogueOpen, { rects: dlgNow.rects });
  // Classic again: the gossip frame lists the quest and does nothing until the player picks the
  // row — src/ui/Dialogue.ts:102 only sets mode='turnin' inside the row's own click handler, and
  // the Complete button is built in that branch. Three earlier attempts of mine looked for a
  // button that the frame has no reason to have drawn yet.
  await clickRow('#dialogue .dq.turnin', 'pick_the_letter_row_for_turnin');
  const rowSeen = await page.locator('#dialogue .dq.turnin').count().catch(() => 0);
  step('turnin_row_was_offered', rowSeen > 0, { rows: rowSeen, dlg: (await dom()).dialogueOpen });
  try { await page.locator('#dialogue .stone-btn.complete').first().click({ timeout: 6000 }); await frames(14, 30000); }
  catch (e) { step('simple_letter_complete_click', false, { err: String(e).slice(0, 140), dom: await dom() }); }
  const letterFinal = (((await st()) || {}).quests || []).find((q) => q.internal === 'simple_letter');
  step('simple_letter_turned_in', !!letterFinal && letterFinal.status === 'done', { status: letterFinal && letterFinal.status });
  run.simple_letter = Object.assign(run.simple_letter || {}, { accepted: qActive && qActive.status, turned_in: letterFinal && letterFinal.status });
  shots.turnin = await shot('14_simple_letter_turnin');
  await closeTrade(); await closeDialogue();

  // stop the recording and encode it NOW — before any optional phase can eat the budget
  rec.stopped = 1;
  try { await cdp.send('Page.stopScreencast'); } catch (e) { }
  const recWall = Date.now() / 1000 - recStart;
  const fps = rec.walls.length > 1 ? Math.max(2, Math.min(30, (rec.files.length - 1) / (rec.walls[rec.walls.length - 1] - rec.walls[0]))) : 5;
  video = { ok: false, capture_frames: rec.files.length, capture_wall_s: +recWall.toFixed(1), capture_fps: +fps.toFixed(2), dropped: rec.dropped };
  if (rec.files.length > 8 && hasBin('ffmpeg')) {
    const out = path.join(OUT, VIDEO);
    const enc = [];
    for (const crf of [28, 31, 34]) {
      try {
        execSync(`ffmpeg -hide_banner -loglevel error -y -framerate ${fps.toFixed(2)} -i ${JSON.stringify(path.join(FRAMES, 'frame_%04d.jpg'))} `
          + `-c:v libx264 -preset veryfast -crf ${crf} -pix_fmt yuv420p -movflags +faststart ${JSON.stringify(out)}`, { stdio: 'ignore' });
        const bytes = fs.existsSync(out) ? fs.statSync(out).size : 0;
        enc.push({ crf, bytes });
        if (bytes > 0 && bytes < MAX_MB * 1024 * 1024) {
          let dur = null, dims = null, rate = null;
          try {
            const probe = execSync(`ffprobe -v error -select_streams v:0 -show_entries stream=width,height,r_frame_rate,nb_frames -show_entries format=duration -of default=nw=1 ${JSON.stringify(out)}`).toString();
            const kv = (k) => { const m = new RegExp(k + '=([^\\r\\n]+)').exec(probe); return m ? m[1].trim() : null; };
            dur = kv('duration'); dims = (kv('width') || '?') + 'x' + (kv('height') || '?'); rate = kv('r_frame_rate');
          } catch (e) { }
          video = Object.assign(video, { ok: true, file: VIDEO, bytes, crf, fps: +fps.toFixed(2), duration_s: dur ? +dur : null, dimensions: dims, container_rate: rate, encode_attempts: enc });
          break;
        }
        try { fs.rmSync(out); } catch (e) { }
      } catch (e) { enc.push({ crf, error: String(e).slice(0, 120) }); }
    }
    if (!video.ok) video.encode_attempts = enc;
  } else if (!hasBin('ffmpeg')) video.why = 'no ffmpeg in this sandbox';
  step('playtest_video_under_10mb', video.ok, video);
  writeTelemetry();

  // ── PHASE 7 (optional, budget-guarded) — chatter, patrols, the trained tick ──
  if (left() > 90000) {
    for (let i = 0; i < 8; i++) {
      const d = await dom();
      // one voice, one line: match per chat entry, so the speaker cannot be a fragment of the
      // loot sentence that happened to scroll past in front of it.
      const lines = (d.chatLines && d.chatLines.length) ? d.chatLines : [(d.chat || '')];
      let hit = null;
      for (const ln of lines) {
        const m = /^([A-Z][A-Za-z' .-]{2,28}) says: [\u201c"]([^\u201d"]{6,})[\u201d"]/.exec(ln);
        if (m) { hit = { who: m[1].trim(), line: m[2].trim(), entry: ln.slice(0, 220) }; break; }
      }
      if (hit) { chatter = hit; break; }
      await simWait(2.5);
    }
    step('npc_say_chatter_appears', !!chatter, chatter || { note: 'no say-channel line inside the 8-sample window' });
    if (chatter) shots.chatter = await shot('15_npc_chatter');
  } else step('npc_say_chatter_appears', false, { skipped: 'budget', left_ms: left() });

  if (left() > 60000) {
    const patrolIds = ['guard_vendors', 'guard_road', 'guard_east'];
    // the waypoint list itself, read off the live NPC record: game.npcs is the NpcsView
    // (src/state/types.ts:302) whose .npcs array is the same NpcRuntime the system walks, and
    // NpcRuntime.patrol is the loop it lerps along (src/entities/Npc.ts:18).
    const wpCounts = await gameEval('(() => { const list = (g.npcs && g.npcs.npcs) || (g.systems ? (g.systems.find(x => x.name === "npcs") || {}).npcs : null);'
      + ' if (!list) return null; const o = {}; for (const id of ' + JSON.stringify(patrolIds) + ') {'
      + ' const n = list.find(x => x.id === id); o[id] = n && n.patrol ? n.patrol.map(p => [Math.round(p.x * 10) / 10, Math.round(p.z * 10) / 10]) : null; } return o; })()');
    const samples = {};
    for (let i = 0; i < 14; i++) {
      for (const id of patrolIds) {
        const p = await npcPos(id);
        if (!p) continue;
        const okWalk = await page.evaluate(([x, z]) => { try { return !!window.__game.world.isWalkable(x, z); } catch (e) { return null; } }, [p.x, p.z]);
        (samples[id] = samples[id] || []).push({ t: i, x: +p.x.toFixed(2), z: +p.z.toFixed(2), walkable: okWalk });
      }
      await simWait(1.4);
    }
    patrolReport = {};
    for (const id of patrolIds) {
      const s = samples[id] || [];
      const a = s[0], b = s[s.length - 1];
      const unwalk = s.filter((p) => p.walkable === false).length;
      let maxStep = 0;
      for (let i = 1; i < s.length; i++) maxStep = Math.max(maxStep, Math.hypot(s[i].x - s[i - 1].x, s[i].z - s[i - 1].z));
      patrolReport[id] = {
        waypoints: (wpCounts && wpCounts[id]) || null, samples: s.length,
        moved_m: a && b ? +Math.hypot(b.x - a.x, b.z - a.z).toFixed(2) : null,
        max_step_m: +maxStep.toFixed(2), unwalkable_samples: unwalk,
        path_head: s.slice(0, 4).map((p) => `${p.x},${p.z}`), path_tail: s.slice(-3).map((p) => `${p.x},${p.z}`),
      };
    }
    step('three_new_patrol_loops_exist', patrolIds.every((id) => wpCounts && wpCounts[id] && wpCounts[id].length >= 2), wpCounts);
    step('patrols_walk_and_stay_on_walkable_ground', patrolIds.every((id) => patrolReport[id].samples > 4 && patrolReport[id].unwalkable_samples === 0), patrolReport);
    try { await dbg('frame', 'guard_vendors'); } catch (e) { }
    await frames(20, 30000);
    shots.patrol = await shot('16_militia_patrol');
    writeTelemetry();
  }

  if (left() > 120000) {
    bandAfter = await measureBandage('after_rank2_training');
    step('bandage_heal_grew_after_training', !!bandBefore && !!bandAfter && bandAfter.healed > bandBefore.healed,
      { before: bandBefore && bandBefore.healed, after: bandAfter && bandAfter.healed,
        expected: 'Combat.ts:697 30 + 6*level + bonus: 48 at L3 untrained, +12 more once Rank 2 of Bandage is bought' });
    shots.bandage = await shot('17_bandage_rank2_heal');
  }
  if (left() > 60000) {
    rendAfter = await measureRendTick('rank2_after_training');
    shots.rend_after = await shot('18_rend_rank2_tick_trained');
    step('rend_bled_harder_after_training', !!rendBefore && !!rendAfter && rendBefore.tick_mode != null && rendAfter.tick_mode != null
      && rendAfter.tick_mode >= rendBefore.tick_mode + 1,
      { before: rendBefore.tick_mode, after: rendAfter.tick_mode,
        before_drops: rendBefore.damage_drops, after_drops: rendAfter.damage_drops,
        expected: 'Combat.ts:686 dotDmg = 3 + abilityRankBonus.rend → 5 a second once Rend Rank 2 is bought' });
  } else {
    step('bandage_heal_grew_after_training', false, { skipped: 'budget', left_ms: left() });
    step('rend_bled_harder_after_training', false, { skipped: 'budget', left_ms: left() });
  }

  // ── contact sheet + final telemetry ─────────────────────────────────────────
  const im = imBin();
  const picked = Object.values(shots).filter((s) => s && s.exists).map((s) => JSON.stringify(path.join(OUT, s.file))).join(' ');
  if (im && picked) {
    try {
      execSync(`${im === 'magick' ? 'magick montage' : 'montage'} ${picked} -tile 4x5 -geometry 400x225+3+3 -background '#1a1712' ${JSON.stringify(path.join(OUT, 'contact_sheet.jpg'))}`, { stdio: 'ignore' });
    } catch (e) { /* the sheet is triage, not evidence */ }
  }
  const hudEnd = await dom();
  const endState = await st();
  step('hud_purse_is_still_the_truth_after_the_windows_close', hudEnd.tradeOpen === false && !!hudEnd.hudPurse,
    { hud: hudEnd.hudPurse, snapshot_money: endState && endState.money });
  // The whole drive runs real UI clicks across three windows, the tray, three chatter voices and
  // two combat readings; any console error or uncaught page error anywhere in that is a defect in
  // what this lane ships or in what the tip shipped around it, so it is a row, not a footnote.
  step('zero_console_errors', errors.length === 0,
    { count: errors.length, first: errors.slice(0, 6), note: 'pageerror + console.error collected from the whole run' });
  const out = writeTelemetry({ steps_skipped_for_budget: checks.filter((c) => c.data && c.data.skipped === 'budget').map((c) => c.name) });
  console.log(JSON.stringify({
    ok: out.ok, ok_count: checks.length - out.failed.length, fail_count: out.failed.length, failed: out.failed,
    video: video && video.ok ? video.file + ':' + video.bytes : null, provenance: prov && prov.match,
    page_build: prov && prov.page_build, expected_build: wantStamp, console_errors: errors.length,
    bandage_heal: out.bandage_heal && { untrained: out.bandage_heal.untrained, trained: out.bandage_heal.trained },
    rend_tick: out.rend_tick, chatter: !!chatter, shots: Object.keys(shots).length, wall_s: out.wall_s,
  }));
  await browser.close();
  process.exit(out.ok ? 0 : 1);
})().catch((e) => {
  try {
    fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify({ ok: false, error: String((e && e.stack) || e), checks }, null, 2));
  } catch (x) { }
  console.log(JSON.stringify({ ok: false, error: String(e).slice(0, 300) }));
  process.exit(1);
});
