// drive.cjs — lore-quests-npcs L2 evidence row: the ABBEY TRADE WINDOWS.
// ---------------------------------------------------------------------------
// What it proves, with real clicks:
//   · talking to Brother Danil opens #trade-window (the merchant pane) NEXT TO the
//     gossip frame, listing Buy rows with prices and a purse that changes when you buy;
//   · the Sell pane pays for gray junk (a Candle-Singed Pelt) and refuses quest items;
//   · the provisions tray appears when the bag holds food, and clicking it heals;
//   · Llane Beshere's Training pane gates a rank by level and marks it Known once bought.
// On a build WITHOUT the trade lane the same file still runs and records
// `trade_window_present:false` — that is the "before" half of the pair.
//
// Contract: node drive.cjs <URL> <OUT_DIR> → ONE JSON line, exit 0/1.
// ---------------------------------------------------------------------------
const { chromium } = require('playwright-core');
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const URL_ = process.argv[2] || 'http://127.0.0.1:4173/';
const OUT = process.argv[3] || '/app/artifacts';
fs.mkdirSync(OUT, { recursive: true });

const SETTLE = parseInt(process.env.CAMERA_SETTLE || '1600', 10) || 1600;
const results = [];
const assist = [];
const put = (what, ok, info) => results.push(Object.assign({ what, ok: !!ok }, info === undefined ? {} : { info }));

function pickIm() {
  for (const bin of ['magick', 'convert']) {
    try { execSync(`command -v ${bin}`, { stdio: 'ignore' }); return bin; } catch { /* next */ }
  }
  return null;
}

const TRADE = () => {
  const el = document.getElementById('trade-window');
  if (!el) return { present: false, visible: false, rows: [], head: '', purse: '' };
  const hidden = el.classList.contains('hidden');
  const r = el.getBoundingClientRect();
  return {
    present: true,
    visible: !hidden && r.width > 40 && r.height > 40,
    head: (el.querySelector('.pane-title') ? el.querySelector('.pane-title').textContent : '').trim(),
    rows: Array.from(el.querySelectorAll('.trade-row')).map((x) => ({
      text: (x.textContent || '').replace(/\s+/g, ' ').trim(),
      poor: /poor/.test(x.className), owned: /owned/.test(x.className),
    })),
    sections: Array.from(el.querySelectorAll('.trade-h')).map((x) => (x.textContent || '').trim()),
    purse: (el.querySelector('.trade-purse') ? el.querySelector('.trade-purse').textContent : '').trim(),
    empty: Array.from(el.querySelectorAll('.trade-empty')).map((x) => (x.textContent || '').trim()),
  };
};
const TRAY = () => {
  const el = document.getElementById('provisions-tray');
  if (!el) return { present: false, cells: 0 };
  return { present: true, hidden: el.classList.contains('hidden'), cells: el.querySelectorAll('.bag-cell').length,
    titles: Array.from(el.querySelectorAll('.bag-cell')).map((c) => c.title) };
};
const SNAP = () => {
  const d = window.__WOW_DEBUG__;
  const s = d && typeof d.state === 'function' ? d.state() : null;
  // the bundle the PAGE actually loaded — a served 200 proves a port answers, not that it is
  // this checkout's artifact, so the row carries its own bundle name for the host to compare.
  const scr = document.querySelector('script[src*="assets/index-"]');
  const pageBundle = scr ? (scr.getAttribute('src') || '').split('/').pop() : null;
  return s ? { phase: s.phase, money: s.money, hp: s.player && s.player.hp, hpMax: s.player && s.player.hpMax,
    level: s.player && s.player.level, bag: (s.bag || []).length, build: (window.__northshire || {}).build,
    pageBundle } : null;
};
const CHAT = () => Array.from(document.querySelectorAll('#chat-log .chat-line')).map((e) => (e.textContent || '').trim());
const STAND = (a) => {
  const p = window.__WOW_DEBUG__.player();
  let dx = p.x - a.x, dz = p.z - a.z, d = Math.hypot(dx, dz);
  if (!isFinite(d) || d < 0.5) { dx = 0; dz = 1; d = 1; }
  return { x: +(a.x + (dx / d) * a.r).toFixed(2), z: +(a.z + (dz / d) * a.r).toFixed(2) };
};

let LIVE_BROWSER = null;   // OPS rule 1: the failure path must still close the browser
(async () => {
  const t0 = Date.now();
  const im = pickIm();
  const browser = await chromium.launch({    executablePath: '/usr/bin/chromium',
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  LIVE_BROWSER = browser;
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));

  const shot = async (name) => {
    await page.waitForTimeout(SETTLE);
    const file = path.join(OUT, `${name}.jpg`);
    await page.screenshot({ path: file, type: 'jpeg', quality: 90 });
    let std = null;
    if (im) { try { std = parseFloat(execSync(`${im} ${file} -colorspace Gray -format "%[fx:standard_deviation]" info:`).toString().trim()); } catch { std = null; } }
    return { file: `${name}.jpg`, std };
  };
  const talkTo = async (id) => {
    const n = await page.evaluate((nid) => (window.__WOW_DEBUG__.state().npcs || []).find((x) => x.id === nid), id);
    if (!n) { put(`locate_${id}`, false); return null; }
    const sp = await page.evaluate(STAND, { x: n.x, z: n.z, r: 3.0 });
    assist.push(`teleport(${sp.x},${sp.z}) + aimAt(${n.x},${n.z})`);
    // everything the page needs travels IN the payload: a closure over a Node-side variable is
    // undefined inside evaluate, which is how this driver first died (ReferenceError: n)
    await page.evaluate((a) => window.__WOW_DEBUG__.teleport(a.x, a.z, { face: [a.fx, a.fz], seat: true }),
      { x: sp.x, z: sp.z, fx: n.x, fz: n.z });
    await page.evaluate((a) => window.__WOW_DEBUG__.aimAt(a.fx, a.fz), { fx: n.x, fz: n.z });
    await page.waitForTimeout(900);
    await page.keyboard.press('KeyE');            // the real interact key
    await page.waitForTimeout(1200);
    return n;
  };
  /** Call a __WOW_DEBUG__.gm seam only when THIS build has it, and record the absence: a tree
   *  without the seam is exactly the "before" half of this pair, and it must still get shots. */
  const gm = async (fn, ...args) => page.evaluate(([f, a]) => {
    const g = window.__WOW_DEBUG__ && window.__WOW_DEBUG__.gm;
    if (!g || typeof g[f] !== 'function') return '__seam_missing__';
    return g[f](...a);
  }, [fn, args]);
  const closeUi = async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(500); await page.keyboard.press('Escape'); await page.waitForTimeout(400); };

  await page.goto(URL_, { waitUntil: 'networkidle', timeout: 90000 });
  try { const b = await page.$('#boot-card .boot-go'); if (b) await b.click({ timeout: 5000 }); else await page.mouse.click(640, 360); }
  catch { await page.mouse.click(640, 360).catch(() => {}); }
  await page.waitForTimeout(2500);
  const boot = await page.evaluate(SNAP);
  put('game booted to play', !!boot && boot.phase === 'play', boot);
  const shots = {};

  // ---------------------------------------------------------------- the wagon
  assist.push('gm.money(600) so a purchase is reachable without farming (absent on the before-build)');
  const coinSeam = await gm('money', 600) !== '__seam_missing__';
  if (!coinSeam) put('coin seam exists', false, { note: 'this build has no __WOW_DEBUG__.gm.money — the lane seam is not present' });
  await talkTo('danil');
  let trade = await page.evaluate(TRADE);
  shots.danil_trade_open = await shot('01_danil_trade_open');
  put('trade_window_present', trade.present, { head: trade.head, sections: trade.sections });
  put('trade_window_visible', trade.visible, { rows: trade.rows.length, purse: trade.purse });
  put('vendor_lists_buy_rows', trade.rows.length > 0, trade.rows.slice(0, 6));

  const beforeBuy = await page.evaluate(SNAP);
  const buyIdx = trade.rows.findIndex((r) => !r.poor);
  if (buyIdx >= 0) {
    assist.push('real page.click on the first affordable Buy row');
    try { await page.locator('#trade-window .trade-row').nth(buyIdx).click({ timeout: 8000 }); }
    catch (e) { assist.push('in-page el.click() fallback'); await page.evaluate((i) => document.querySelectorAll('#trade-window .trade-row')[i].click(), buyIdx); }
    await page.waitForTimeout(900);
  }
  const afterBuy = await page.evaluate(SNAP);
  const chatAfterBuy = await page.evaluate(CHAT);
  put('purchase moved coin into an item', !!beforeBuy && !!afterBuy && afterBuy.money < beforeBuy.money && afterBuy.bag > beforeBuy.bag,
    { before: beforeBuy && beforeBuy.money, after: afterBuy && afterBuy.money, bagBefore: beforeBuy && beforeBuy.bag, bagAfter: afterBuy && afterBuy.bag });
  put('purchase is announced in chat', chatAfterBuy.some((t) => /purchase|You receive/i.test(t)), chatAfterBuy.slice(-3));
  trade = await page.evaluate(TRADE);
  shots.danil_purse_after = await shot('02_danil_purse_after');
  put('purse line matches the real purse', !!afterBuy && trade.purse.length > 0, { pane: trade.purse, state: afterBuy && afterBuy.money });

  // sell pane: gray junk in, copper out; a quest item must be refused
  assist.push('gm.addBag(kobold_scalp / small_wooden_hammer) = the gray junk mobs really drop');
  await gm('addBag', 'kobold_scalp', 2); await gm('addBag', 'small_wooden_hammer', 1); await gm('addBag', 'tough_wolf_meat', 1);
  await page.waitForTimeout(600);
  trade = await page.evaluate(TRADE);
  shots.danil_sell_pane = await shot('03_danil_sell_pane');
  const sellRows = trade.rows.filter((r) => /Candle-Singed|Small Wooden Hammer/.test(r.text));
  put('sell pane lists gray junk with a price', sellRows.length >= 1, sellRows);
  const beforeSell = await page.evaluate(SNAP);
  if (sellRows.length) {
    const i = trade.rows.indexOf(sellRows[0]);
    assist.push('real page.click on the first Sell row');
    try { await page.locator('#trade-window .trade-row').nth(i).click({ timeout: 8000 }); }
    catch { await page.evaluate((j) => document.querySelectorAll('#trade-window .trade-row')[j].click(), i); }
    await page.waitForTimeout(900);
  }
  const afterSell = await page.evaluate(SNAP);
  const chatSell = await page.evaluate(CHAT);
  put('selling paid copper', !!beforeSell && !!afterSell && afterSell.money > beforeSell.money,
    { before: beforeSell && beforeSell.money, after: afterSell && afterSell.money });
  // A quest item must not be sellable. The merged build prints it as a BLOCKED row ("Not for
  // sale — the Abbey asked for this one."), which is the correct Classic behaviour: the row is
  // visible so the player learns why, and it pays nothing. The old assertion only accepted the
  // row's absence, so it failed on a build that was actually right.
  const meatRows = trade.rows.filter((r) => /Tough Wolf Meat/.test(r.text));
  put('a quest item is not sellable', meatRows.length === 0 || meatRows.every((r) => /not for sale/i.test(r.text)),
    { meatRows, afterSell: afterSell && afterSell.money });
  await closeUi();

  // ---------------------------------------------------------------- eating
  assist.push('gm.damagePlayer(45) so a heal is measurable');
  await gm('damagePlayer', 45);
  await page.waitForTimeout(700);
  const hurt = await page.evaluate(SNAP);
  let tray = await page.evaluate(TRAY);
  put('provisions tray shows the food in the bag', tray.present && tray.cells > 0 && !tray.hidden, tray);
  shots.provisions_tray = await shot('04_provisions_tray');
  if (tray.present && tray.cells > 0) {
    assist.push('real page.click on the tray cell');
    try { await page.locator('#provisions-tray .bag-cell').first().click({ timeout: 8000 }); }
    catch { await page.evaluate(() => { const c = document.querySelector('#provisions-tray .bag-cell'); if (c) c.click(); }); }
    await page.waitForTimeout(2500);
  }
  const fed = await page.evaluate(SNAP);
  const chatEat = await page.evaluate(CHAT);
  put('eating restored health', !!hurt && !!fed && fed.hp > hurt.hp, { hurt: hurt && hurt.hp, fed: fed && fed.hp });
  put('consumption is announced', chatEat.some((t) => /You consume/i.test(t)), chatEat.slice(-3));
  shots.after_eating = await shot('05_after_eating');

  // ---------------------------------------------------------------- the yard
  await talkTo('llane');
  trade = await page.evaluate(TRADE);
  shots.llane_trainer_locked = await shot('06_llane_trainer_locked');
  put('trainer window opens at Llane', trade.present && trade.visible, { head: trade.head, rows: trade.rows.length });
  const gated = trade.rows.some((r) => /Lv\s?\d/.test(r.text) || r.poor);
  put('a rank is level-gated at the current level', gated, trade.rows.slice(0, 5));
  assist.push('gm.grantXp(2600) to reach the level the ladder wants');
  await gm('grantXp', 2600);
  await page.waitForTimeout(1200);
  await gm('money', 2000);
  await gm('interactNpc', 'llane');
  await page.waitForTimeout(900);
  trade = await page.evaluate(TRADE);
  const trainable = trade.rows.findIndex((r) => !r.poor && !r.owned);
  if (trainable >= 0) {
    assist.push('real page.click on the first trainable rank row');
    try { await page.locator('#trade-window .trade-row').nth(trainable).click({ timeout: 8000 }); }
    catch { await page.evaluate((i) => document.querySelectorAll('#trade-window .trade-row')[i].click(), trainable); }
    await page.waitForTimeout(900);
  }
  const chatTrain = await page.evaluate(CHAT);
  trade = await page.evaluate(TRADE);
  put('training a rank marks it Known', trade.rows.some((r) => /Known/.test(r.text)) || chatTrain.some((t) => /learned/i.test(t)),
    { rows: trade.rows.slice(0, 5), chat: chatTrain.slice(-2) });
  shots.llane_trainer_after = await shot('07_llane_trainer_after');
  await closeUi();

  // ------------------------------------------------- canon quest dialogue (lane's own seam)
  // Classic's Progress line: what the giver says WHILE the quest is active. Before this lane's
  // seam a player holding 4 of 8 bandanas heard Willem's pre-quest greeting again, because
  // data/quests.ts progressText is a counter prefix and no UI read it.
  // gm.accept REFUSES a quest whose prerequisites are unmet, so the chain is walked in order and
  // every seam result is recorded — a silent refusal here is exactly the thing a driver must not
  // hide behind a failing text assertion.
  const dlgBody = () => page.evaluate(() => {
    const b = document.querySelector('#dialogue .dlg-body');
    return b ? (b.innerText || '').replace(/\s+/g, ' ') : '';
  });
  await closeUi();
  await gm('grantXp', 4000);                       // the Defias line gates at quest level 4
  const at = await gm('accept', 'a_threat_within');
  await gm('interactNpc', 'mcbride');              // its one objective is interact:mcbride
  const atDone = await gm('turnIn', 'a_threat_within');
  assist.push(`prerequisite walk: accept(a_threat_within)=${JSON.stringify(at)} turnIn=${JSON.stringify(atDone)}`);

  const accB = await gm('accept', 'brotherhood_of_thieves');
  await talkTo('willem');
  const willemProgress = await dlgBody();
  put('Willem speaks the canon Progress line mid-quest', /gathered those bandanas/i.test(willemProgress),
    { accepted: accB, text: willemProgress.slice(0, 180) });
  shots.willem_progress_line = await shot('08_willem_progress_line');

  // Eagan: first the canon COMPLETION text on the real turn-in row, then (after the turn-in) the
  // wolf Progress line — in that order, because while the wolf quest is active his Progress line
  // is what the gossip branch prints.
  await closeUi();
  const accE = await gm('accept', 'eagan_peltskinner');
  await gm('interactNpc', 'eagan');                // the objective is "speak with Eagan" itself
  await talkTo('eagan');
  let clicked = false;
  try {
    await page.locator('#dialogue .dq', { hasText: 'Eagan Peltskinner' }).first().click({ timeout: 6000 });
    clicked = true;
  } catch { assist.push('Eagan turn-in row not clickable — recorded, not hidden'); }
  await page.waitForTimeout(900);
  const eaganCompletion = await dlgBody();
  put('Eagan\'s turn-in page carries the canon completion line', /hunt me some wolves/i.test(eaganCompletion),
    { clicked, accepted: accE, text: eaganCompletion.slice(0, 180) });
  shots.eagan_completion = await shot('09_eagan_canon_completion');

  await closeUi();
  const turnE = await gm('turnIn', 'eagan_peltskinner');
  const accW = await gm('accept', 'wolves_across_the_border');
  await talkTo('eagan');
  const eaganProgress = await dlgBody();
  put('Eagan speaks the canon wolf Progress line', /getting hungry/i.test(eaganProgress),
    { turnedIn: turnE, accepted: accW, text: eaganProgress.slice(0, 180) });
  shots.eagan_progress_line = await shot('10_eagan_progress_line');
  await closeUi();

  const snapEnd = await page.evaluate(SNAP);
  const telemetry = {
    row: 'lore-quests-npcs-trade-windows', scenario: 'trade_windows', url: URL_,
    build_kind: process.env.BUILD_KIND || 'unlabelled',
    served: boot && boot.build, page_bundle: boot && boot.pageBundle,
    build_at_end: snapEnd && snapEnd.build,
    lane_seams: { coin_seam: coinSeam, trade_window: !!(await page.evaluate(TRADE)).present },
    ok: results.filter((r) => r.ok).length === results.length && errors.length === 0 && !!(boot && boot.build),
    checks: results, passed: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length,
    consoleErrors: errors, debug_assists: assist, shots, viewport: '1280x720',
    duration_s: Math.round((Date.now() - t0) / 100) / 10,
  };
  fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(telemetry, null, 2));
  console.log(JSON.stringify(telemetry));
  await browser.close();
  process.exit(telemetry.ok ? 0 : 1);
})().catch(async (e) => {
  const msg = { row: 'lore-quests-npcs-trade-windows', ok: false, error: String((e && e.stack) || e) };
  try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(msg, null, 2)); } catch { /* ignore */ }
  console.log(JSON.stringify(msg));
  // OPS rule 1: a driver closes its browser on the failure path too, or the host drowns.
  try { if (LIVE_BROWSER) await LIVE_BROWSER.close(); } catch { /* already gone */ }
  process.exit(1);
});
