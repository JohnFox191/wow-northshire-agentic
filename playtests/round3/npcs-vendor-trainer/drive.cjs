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
      tradeTitle: txt('#trade-window .pane-title'),
      dialogueOpen: vis('#dialogue'),
      bootVisible: !!document.querySelector('#boot-card:not(.gone), #boot-card:not([style*="display: none"])'),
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
  let video = null, chatter = null, patrolReport = null, rendBefore = null, rendAfter = null, prov = null;
  function writeTelemetry(extra) {
    const failed = checks.filter((c) => !c.ok);
    const out = Object.assign({
      scenario: 'npcs-vendor-trainer', ok: failed.length === 0, url: URL_,
      wall_s: Math.round((Date.now() - t0) / 100) / 10,
      shots: Object.keys(shots).length, provenance: prov, lore_content_console: loreLines.slice(0, 4),
      boot_errors: errors.slice(0, 12), error_count: errors.length,
      simple_letter: run.simple_letter || null, rend_tick: { untrained: rendBefore && rendBefore.tick_mode, trained: rendAfter && rendAfter.tick_mode },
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
  async function measureRendTick(tag) {
    await teleport(2, -48);                                  // the kobold woods north of the Abbey
    await frames(24, 60000);
    let mob = null;
    for (let i = 0; i < 6; i++) {
      const mobs = await dbg('mobs');
      const alive = (Array.isArray(mobs) ? mobs : []).filter((m) => m.alive && m.kind === 'kobold_vermin');
      alive.sort((a, b) => a.dist - b.dist);
      if (alive.length) { mob = alive[0]; break; }
      await simWait(6);                                       // corpse-time + respawn is ~27 simulated seconds
    }
    if (!mob) { const r = { ok: false, why: 'no alive kobold_vermin' }; step(`rend_tick_${tag}`, false, r); return r; }
    await teleport(mob.x + 1.6, mob.z + 1.6);
    await frames(24, 60000);
    const sp = await dbg('enemyScreenPos', mob.id);
    if (!sp || sp.__missing || !sp.inFront) { const r = { ok: false, why: 'mob not on screen', sp }; step(`rend_tick_${tag}`, false, r); return r; }
    await page.mouse.click(Math.round(sp.x), Math.round(sp.y));      // REAL target click
    await frames(12, 30000);
    let sBefore = await st();
    if (!sBefore.target || sBefore.target.id !== mob.id) {
      await page.keyboard.press('Tab');
      await frames(10, 30000);
      sBefore = await st();
    }
    const targeted = !!sBefore.target && sBefore.target.id === mob.id;
    await gm('damagePlayer', 30);                            // Classic rage: +5 per 10% health lost
    await frames(8, 30000);
    const rage = ((await st()) || {}).player.rage;
    await page.keyboard.press('Digit4');                     // REAL Rend keypress
    await frames(16, 30000);
    const seq = [];
    for (let i = 0; i < 6; i++) {
      const s = await st();
      seq.push(s.target ? Math.round(s.target.hp) : null);
      await simWait(1);
    }
    const deltas = [];
    for (let i = 1; i < seq.length; i++) if (seq[i] != null && seq[i - 1] != null) deltas.push(seq[i - 1] - seq[i]);
    const counts = {};
    for (const d of deltas) counts[d] = (counts[d] || 0) + 1;
    const mode = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
    const res = { mob: mob.id, targeted, rage_before_cast: rage, hp_sequence: seq, per_second_deltas: deltas, tick_mode: mode === undefined ? null : Number(mode) };
    step(`rend_tick_${tag}`, targeted && res.tick_mode != null, res);
    return res;
  }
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
  await fund(1500);                                           // the purse this drive starts with: 15 silver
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
  step('bag_gained_two_breads', !!bagAfter && bagAfter.some((b) => /tough_hunk_of_bread x2/.test(b)), { before: bagBefore, after: bagAfter });
  step('purse_line_and_hud_follow_the_buy', !!dAfter.purse && dAfter.purse === dAfter.hudPurse && purseAfter === purseBefore - 50,
    { window: dAfter.purse, hud: dAfter.hudPurse, hudBag: dAfter.hudBag });
  shots.afterBuy = await shot('03_after_buy_purse_and_bag');

  // genuinely short for the pouch's 5 silver, and short by a MECHANISM the player has: 9 breads
  // bulk-bought for 225c on top of the two 25c ones. No purse teleport, so the numbers stay live.
  for (let i = 0; i < 9; i++) await page.locator('#trade-window [data-trade="buy"][data-item="tough_hunk_of_bread"]').first().click({ timeout: 5000 });
  await frames(14, 30000);
  const bulkPurse = await purseNum();
  step('bulk_buy_deletes_ten_times_the_price', purseStart - bulkPurse === 25 * 12, { purse: [purseStart, bulkPurse], note: '2 singles + 9 bulk clicks = 12 breads' });
  const poorDom = await dom();
  const pouch = (poorDom.buyRows || []).find((r) => r.item === 'small_brown_pouch');
  step('unaffordable_row_marked_poor', !!pouch && /\bpoor\b/.test(pouch.cls), { row: pouch && pouch.cls, text: pouch && pouch.text });
  const chatBeforePouch = poorDom.chat || '';
  await clickRow('#trade-window [data-trade="buy"][data-item="small_brown_pouch"]', 'buy_pouch_unaffordable');
  const chatAfterPouch = (await dom()).chat || '';
  step('unaffordable_buy_refuses_with_a_line', /enough money/i.test(chatAfterPouch) && chatAfterPouch !== chatBeforePouch, { tail: chatAfterPouch.slice(-180) });
  shots.poor = await shot('04_unaffordable_row_and_refusal');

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
  step('sell_all_junk_credits_and_keeps_quest_item', allAfter > allBefore && !!bagNow && bagNow.some((b) => /tough_wolf_meat/.test(b)), { purse: [allBefore, allAfter], bag: bagNow });
  writeTelemetry();

  // ── PHASE 4 — eating is discoverable and visibly heals ──────────────────────
  await closeTrade();
  await gm('setHp', 45);
  // the provisions tray is drawn by the HUD's per-frame tick, so give it frames before claiming
  // it is missing; a 12-frame wait read as "absent" at 11 s of SwiftShader time.
  try { await page.waitForSelector('#provisions-tray:not(.hidden)', { timeout: 12000 }); } catch (e) { }
  await frames(20, 60000);
  const low = await st();
  const trayDom = await dom();
  step('tray_visible_and_labelled', trayDom.trayOpen && !!trayDom.trayLabel, { label: trayDom.trayLabel, cells: trayDom.trayCells });
  step('hp_deliberately_low', !!low && low.player.hp <= 46, { hp: low && low.player.hp, max: low && low.player.hpMax });
  await clickRow('#provisions-tray [data-provision="tough_hunk_of_bread"]', 'eat_bread_click');
  await frames(8, 30000);
  const sEat = await st();
  const eatDom = await dom();
  step('eating_heals_instantly', sEat.player.hp >= low.player.hp + 10, { before: low.player.hp, after: sEat.player.hp });
  step('wellfed_pip_shows', eatDom.pip === true, { pip: eatDom.pip, dur: eatDom.pipText });
  shots.eating = await shot('07_eating_wellfed_health');
  // "health visibly rises" is only worth claiming if it rises FASTER than the hero's own
  // out-of-combat regeneration (maxHp*0.02 + 1.2 ≈ 4.1/s at Level 3). So measure that baseline
  // first, then the rate with the pip running, and compare the rates, not the endpoints.
  const regenA = (await st()).player.hp;
  const wBase = await simWait(3);
  const regenB = (await st()).player.hp;
  const regenRate = (regenB - regenA) / (wBase.sim_s || 3);
  const trickleFrom = (await st()).player.hp;
  const wFood = await simWait(6);                             // the Well Fed trickle, live on camera
  const trickleTo = (await st()).player.hp;
  const foodRate = (trickleTo - trickleFrom) / (wFood.sim_s || 6);
  step('wellfed_trickle_beats_plain_regen', trickleTo > trickleFrom && foodRate > regenRate + 0.5,
    { regen_rate: +regenRate.toFixed(2), food_rate: +foodRate.toFixed(2), from: trickleFrom, to: trickleTo, sim_s: wFood.sim_s });
  await gm('setHp', 50);
  await frames(8, 30000);
  const beforeKey = (await st()).player.hp;
  await page.keyboard.press('KeyQ');                          // the unbound key this lane claims
  await frames(10, 30000);
  const afterKey = await st();
  const afterKeyDom = await dom();
  step('keyq_eats_top_provision', afterKey.player.hp >= beforeKey + 10, { before: beforeKey, after: afterKey.player.hp });
  step('tray_empties_when_provisions_run_out', afterKeyDom.trayOpen === false || (afterKeyDom.trayCells || []).length === 0,
    { open: afterKeyDom.trayOpen, cells: afterKeyDom.trayCells });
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
  shots.trainAfter = await shot('12_llane_after_rank2_known');

  const gated2 = (tDom2.trainRows || []).find((r) => r.item === 'rend' && r.rank === '3');
  const chatBeforeGate = (await dom()).chat || '';
  if (gated2) await clickRow('#trade-window [data-trade="train"][data-ability="rend"][data-rank="3"]', 'train_gate_refusal');
  const chatAfterGate = (await dom()).chat || '';
  step('too_low_rank_refuses_with_a_line', /must be level 5/.test(chatAfterGate) && chatAfterGate !== chatBeforeGate, { tail: chatAfterGate.slice(-180) });
  shots.gate = await shot('13_level_gate_refusal');

  // the Complete button belongs to the DIALOGUE window, not to the trainer frame, and Dialogue
  // only repaints when its open target changes — so click the trainer once more to reopen it.
  await closeTrade();
  await clickNpc('llane');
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
      const m = /([A-Z][\w' .-]{2,28}) says: [\u201c"]([^\u201d"]{4,})[\u201d"]/.exec(d.chat || '');
      if (m) { chatter = { who: m[1].trim(), line: m[2].trim(), chat_tail: (d.chat || '').slice(-160) }; break; }
      await simWait(2.5);
    }
    step('npc_say_chatter_appears', !!chatter, chatter || { note: 'no say-channel line inside the 8-sample window' });
    if (chatter) shots.chatter = await shot('15_npc_chatter');
  } else step('npc_say_chatter_appears', false, { skipped: 'budget', left_ms: left() });

  if (left() > 60000) {
    const patrolIds = ['guard_vendors', 'guard_road', 'guard_east'];
    const wpCounts = await gameEval('(() => { const s = (g.systems||[]).find(x => x.name === "npcs"); if (!s) return null; const o = {}; for (const id of '
      + JSON.stringify(patrolIds) + ') { const n = s.npcs.find(x => x.id === id); o[id] = n && n.patrol ? n.patrol.map(p => [p.x, p.z]) : null; } return o; })()');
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

  if (left() > 45000) {
    rendAfter = await measureRendTick('rank2_after_training');
    shots.rend_after = await shot('17_rend_rank2_tick_trained');
    step('rend_tick_grew_after_training', !!rendBefore && !!rendAfter && rendBefore.tick_mode != null && rendAfter.tick_mode != null && rendAfter.tick_mode > rendBefore.tick_mode,
      { before: rendBefore.tick_mode, after: rendAfter.tick_mode, before_seq: rendBefore.hp_sequence, after_seq: rendAfter.hp_sequence });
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
  const out = writeTelemetry({ steps_skipped_for_budget: checks.filter((c) => c.data && c.data.skipped === 'budget').map((c) => c.name) });
  console.log(JSON.stringify({
    ok: out.ok, ok_count: checks.length - out.failed.length, fail_count: out.failed.length, failed: out.failed,
    video: video && video.ok ? video.file + ':' + video.bytes : null, provenance: prov && prov.match,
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
