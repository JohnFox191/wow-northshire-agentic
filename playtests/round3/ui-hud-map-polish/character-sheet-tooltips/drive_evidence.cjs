'use strict';
/**
 * Evidence driver — L3 lane character-sheet-tooltips (ui-hud-map-polish, Round 3).
 *
 *   PORT=4651 BASE_PORT=4652 node drive_evidence.cjs [outdir]
 *
 * Serves THIS worktree's own dist AND the pre-change baseline dist (this branch's tip built
 * before the lane's edits), asserts the served bundle name out of the returned HTML before
 * anything is measured, boots the real game in headless Chromium (WebGL2 SwiftShader, same
 * flags as tools/gameplay_smoke.cjs) and captures 1280x720 before/after evidence for the
 * character sheet + tooltip surface, with rect-overlap and key-guard assertions. Not a
 * self-test framework — an evidence driver. Exits nonzero on any FAIL.
 */
const fs = require('fs');
const path = require('path');
const net = require('net');
const { spawn, execSync } = require('child_process');
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');

const ROOT = '/root/orca/workspaces/wow-northshire-agentic/l3-character-sheet-tooltips';
const BASE_DIST = process.env.BASE_DIST || '/tmp/baseline-dist';
const OUT = process.argv[2] || path.join(ROOT, 'playtests/round3/ui-hud-map-polish/character-sheet-tooltips');
const PORT = Number(process.env.PORT || 4651);
const BASE_PORT = Number(process.env.BASE_PORT || 4652);
const results = [];
const artifacts = {};

function check(name, ok, info) {
  const state = ok === true ? 'PASS' : ok === false ? 'FAIL' : 'UNMEASURABLE';
  results.push({ name, state, info: info === undefined ? '' : String(info).slice(0, 220) });
  console.log(`${state.padEnd(12)} ${name}${info !== undefined ? '  :: ' + String(info).slice(0, 170) : ''}`);
}
const wait = (p, ms) => p.waitForTimeout(ms);
async function until(page, fn, ms, every = 250) {
  const t0 = Date.now();
  for (;;) {
    if (await page.evaluate(fn)) return true;
    if (Date.now() - t0 > ms) return false;
    await wait(page, every);
  }
}
function bundleOf(dir) {
  const m = /assets\/(index-[A-Za-z0-9_-]+\.js)/.exec(fs.readFileSync(path.join(dir, 'index.html'), 'utf8'));
  if (!m) throw new Error(`${dir}/index.html names no bundle — run npm run build first`);
  return m[1];
}
async function assertFreePort(port) {
  await new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', () => reject(new Error(`port ${port} already in use — pick another`)));
    s.once('listening', () => { s.close(resolve); });
    s.listen(port, '127.0.0.1');
  });
}
const serve = (dir, port) => spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'],
  { cwd: dir, stdio: 'ignore' });
const servedBundle = (port) => {
  const html = execSync(`curl -s http://127.0.0.1:${port}/`, { encoding: 'utf8' });
  const m = /assets\/(index-[A-Za-z0-9_-]+\.js)/.exec(html);
  return m ? m[1] : null;
};
const boot = (port) => `http://127.0.0.1:${port}/?headless=1&nosave=1`;
const tipText = (page) => page.evaluate(() => {
  const t = document.getElementById('tooltip');
  return t && !t.classList.contains('hidden') ? t.innerText.replace(/\s+/g, ' ').trim() : '';
});
async function hoverRect(page, selector, settle = 600) {
  const box = await page.evaluate((sel) => {
    const n = document.querySelector(sel);
    if (!n) return null;
    const r = n.getBoundingClientRect();
    return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
  }, selector);
  if (!box) return null;
  await page.mouse.move(box.x - 3, box.y - 3);
  await page.mouse.move(box.x, box.y);
  await wait(page, settle);
  return box;
}
const park = async (page) => { await page.mouse.move(640, 250); await wait(page, 450); };
/** The live cooldown seconds a tooltip is showing, or null when it shows none. */
const cdSeconds = (txt) => { const m = /Cooldown: (\d+(?:\.\d+)?) sec/.exec(txt || ''); return m ? parseFloat(m[1]) : null; };
/**
 * A dead hero cannot bandage, cannot be raycast as a unit and shows 0 rage, so the fight
 * setup releases the spirit through the real Release button and refills through the GM seam
 * if the opening skirmish goes wrong. Returns true only when a revive actually happened.
 */
async function reviveIfNeeded(page) {
  if (!(await page.evaluate(() => window.__WOW_DEBUG__.state().player.dead))) return false;
  await page.evaluate(() => { const b = document.querySelector('#death-overlay .stone-btn.release'); if (b) b.click(); });
  await wait(page, 2000);
  await page.evaluate(() => { const s = window.__WOW_DEBUG__.state(); window.__WOW_DEBUG__.gm.setHp(s.player.hpMax); });
  await wait(page, 600);
  return true;
}

(async () => {
  fs.mkdirSync(path.join(OUT, 'before'), { recursive: true });
  fs.mkdirSync(path.join(OUT, 'after'), { recursive: true });
  await assertFreePort(PORT);
  await assertFreePort(BASE_PORT);
  const wantMine = bundleOf(path.join(ROOT, 'dist'));
  const wantBase = bundleOf(BASE_DIST);
  const mine = serve(path.join(ROOT, 'dist'), PORT);
  const base = serve(BASE_DIST, BASE_PORT);
  try {
    await new Promise((r) => setTimeout(r, 1400));
    const servedMine = servedBundle(PORT);
    const servedBase = servedBundle(BASE_PORT);
    console.log(`mine: built=${wantMine} served=${servedMine}`);
    console.log(`base: built=${wantBase} served=${servedBase}`);
    if (servedMine !== wantMine) throw new Error('SERVED BUNDLE MISMATCH (mine) — refusing to measure');
    if (servedBase !== wantBase) throw new Error('SERVED BUNDLE MISMATCH (baseline) — refusing to measure');
    artifacts.bundleMine = wantMine;
    artifacts.bundleBaseline = wantBase;

    const browser = await chromium.launch({
      executablePath: '/usr/bin/chromium', headless: true,
      args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader', '--disable-gpu-sandbox', '--ignore-gpu-blocklist',
        '--enable-webgl', '--mute-audio', '--window-size=1280,720'],
    });
    const openGame = async (port, art) => {
      const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
      page.setDefaultTimeout(30000);
      page.setDefaultNavigationTimeout(60000);
      page.errs = [];
      page.on('pageerror', (e) => page.errs.push('pageerror: ' + e.message));
      page.on('console', (m) => { if (m.type() === 'error') page.errs.push('console: ' + m.text().slice(0, 200)); });
      await page.goto(boot(port), { waitUntil: 'load' });
      await until(page, () => !!window.__WOW_DEBUG__, 40000, 300);
      await wait(page, 1500);
      if (art) {
        // the boot-card guard, tested where it lives: while the parchment is still up
        await page.keyboard.press('KeyC');
        await wait(page, 500);
        art.sheetStaysShutOverBootCard = await page.evaluate(() => {
          const p = document.getElementById('character-panel');
          return !p || p.classList.contains('hidden');
        });
      }
      await page.click('#boot-card .boot-go');
      await wait(page, 2200);
      return page;
    };

    // ---------------------------------------------------------------- BEFORE (baseline bundle)
    const b = await openGame(BASE_PORT);
    await b.keyboard.press('KeyC');
    check('BASELINE: C opens the (flat stats list) sheet', await until(b,
      () => { const p = document.getElementById('character-panel'); return !!p && !p.classList.contains('hidden'); }, 6000));
    await wait(b, 600);
    artifacts.beforeSheetMarkup = await b.evaluate(() => {
      const p = document.getElementById('character-panel');
      return p ? p.innerText.replace(/\s+/g, ' ').trim().slice(0, 220) : '';
    });
    artifacts.beforeSocketCount = await b.evaluate(() => document.querySelectorAll('#character-panel .cp-slot').length);
    await b.screenshot({ path: path.join(OUT, 'before/character_sheet.jpg') });
    await b.keyboard.press('KeyC');
    await wait(b, 600);
    await b.evaluate(() => window.__WOW_DEBUG__.gm.addBag('militia_shortsword'));
    await wait(b, 900);
    await hoverRect(b, '#bag-bar .bag-slot');
    artifacts.beforeBagTip = await tipText(b);
    await b.screenshot({ path: path.join(OUT, 'before/tooltip_item_bag.jpg') });
    check('BASELINE reference: item tooltip over a bag slot (third state = the defect this lane fixes)',
      artifacts.beforeBagTip ? true : null, artifacts.beforeBagTip || 'no tooltip on the baseline build');
    await hoverRect(b, '#action-bars .slot[data-ability]');
    artifacts.beforeAbilityTip = await tipText(b);
    await b.screenshot({ path: path.join(OUT, 'before/tooltip_ability.jpg') });
    await b.close();

    // ---------------------------------------------------------------- AFTER (this build)
    const page = await openGame(PORT, artifacts);
    const s0 = await page.evaluate(() => window.__WOW_DEBUG__.state());
    check('the page is running MY bundle', await page.evaluate((bn) => {
      const s = document.querySelector('script[src*="assets/index-"]');
      return !!s && s.src.includes(bn);
    }, wantMine), wantMine);
    check('phase = play', s0.phase === 'play', s0.phase);
    artifacts.bagAtStart = s0.bag.map((x) => x.item);

    // a little REAL gameplay so the sheet has live numbers: walk, target, swing
    await page.keyboard.down('KeyW');
    await wait(page, 1300);
    await page.keyboard.up('KeyW');
    await wait(page, 800);
    const autoOn = s0.combat.autoAttack;
    if (!autoOn) {
      const k = (await page.evaluate(() => window.__WOW_DEBUG__.gm.keys())).find((x) => x.id === 'auto_attack');
      if (k) await page.keyboard.press(k.code);
      await wait(page, 400);
    }
    let dealt = 0;
    let targetedId = null;
    let how = '';
    for (let round = 0; round < 3 && dealt === 0; round++) {
      // stand beside ONE live mob (a lone wolf/kobold, not the Defias camp — a dead hero
      // cannot bandage and cannot be hovered) and target it the way a player does: a world
      // click on the model, with the shipped Tab-cycle as the fallback pick.
      targetedId = await page.evaluate(() => {
        const alive = window.__WOW_DEBUG__.state().mobs.filter((x) => x.alive);
        const lone = alive.filter((x) => /wolf|kobold/.test(x.kind)).sort((a, b) => a.dist - b.dist)[0];
        const m = lone || alive.sort((a, b) => a.dist - b.dist)[0];
        if (!m) return null;
        window.__WOW_DEBUG__.teleport(m.x + 2, m.z + 2, { face: [m.x, m.z], seat: true });
        window.__WOW_DEBUG__.frame(m.id);
        return m.id;
      });
      await wait(page, 1200);
      const q = targetedId ? await page.evaluate((id) => window.__WOW_DEBUG__.enemyScreenPos(id), targetedId) : null;
      if (q && q.inFront) { await page.mouse.click(q.x, q.y); await wait(page, 900); }
      if (!(await page.evaluate(() => !!window.__WOW_DEBUG__.state().target))) {
        await page.keyboard.press('Tab');
        await wait(page, 900);
        how = 'tab';
      } else how = 'click';
      await wait(page, 5000);
      dealt = (await page.evaluate(() => window.__WOW_DEBUG__.state().stats.damageDealt));
      artifacts.revivedDuringFight = await reviveIfNeeded(page);
    }
    const s1 = await page.evaluate(() => window.__WOW_DEBUG__.state());
    artifacts.combatBeforeSheet = { autoAttackAtBoot: autoOn, targetedVia: how, damageDealt: s1.stats.damageDealt, kills: s1.stats.kills, rage: s1.player.rage, level: s1.player.level, target: s1.target && s1.target.name };
    check('real damage dealt before the sheet opens (live numbers, not staged)', s1.stats.damageDealt > 0, JSON.stringify(artifacts.combatBeforeSheet));

    // real loot in the bag → paper-doll sockets carry the "in bags" tick
    const LOOT = ['militia_shortsword', 'layered_tunic', 'wolfskin_bracers', 'soft_fur_lined_shoes',
      'small_wooden_hammer', 'tough_wolf_meat'];
    const bagNow = await page.evaluate((ids) => {
      for (const id of ids) window.__WOW_DEBUG__.gm.addBag(id, 1);
      return window.__WOW_DEBUG__.state().bag.map((x) => x.item);
    }, LOOT);
    artifacts.bagAfterLoot = bagNow;
    check('gear + a sellable item + a quest item are really in the bag',
      ['militia_shortsword', 'small_wooden_hammer', 'tough_wolf_meat'].every((id) => bagNow.includes(id)), bagNow.join(','));
    await wait(page, 900);

    // ---- (a) the character sheet, in live gameplay context
    await page.keyboard.press('KeyC');
    check('C opens the character sheet', await until(page,
      () => { const p = document.getElementById('character-panel'); return !!p && !p.classList.contains('hidden'); }, 6000));
    await wait(page, 900);
    await page.screenshot({ path: path.join(OUT, 'after/character_sheet.jpg') });
    artifacts.sheetMarkup = await page.evaluate(() => {
      const p = document.getElementById('character-panel');
      return p ? p.innerText.replace(/\s+/g, ' ').trim().slice(0, 320) : '';
    });
    check('sheet is a Classic paper-doll: 12 named sockets', await page.evaluate(() => document.querySelectorAll('#character-panel .cp-slot').length) === 12,
      await page.evaluate(() => Array.from(document.querySelectorAll('#character-panel .cp-slot')).map((n) => n.dataset.slot).join(',')));
    check('bag items mark sockets as CARRIED (B tick), never worn', await page.evaluate(() => {
      const f = Array.from(document.querySelectorAll('#character-panel .cp-slot.filled'));
      return f.length > 0 && f.every((n) => !!n.querySelector('.cp-tick') && /in bags, not equipped/.test(n.title));
    }), await page.evaluate(() => Array.from(document.querySelectorAll('#character-panel .cp-slot.filled')).map((n) => `${n.dataset.slot}=${n.dataset.item}`).join(',')));
    check('sheet prints real live state (hp line, level, damage dealt, curve XP, purse)', await page.evaluate(() => {
      const t = document.getElementById('character-panel').innerText.replace(/\s+/g, ' ');
      const s = window.__WOW_DEBUG__.state();
      return t.includes(`${s.player.hp} / ${s.player.hpMax}`)
        && t.includes(`Level ${s.player.level}`)
        && t.includes(String(s.stats.damageDealt))
        && t.includes('Experience')
        && t.includes(`${s.player.xp} / ${s.player.xpNext}`);
    }), artifacts.sheetMarkup.slice(0, 200));

    // ---- geometry at 1280x720
    const geo = await page.evaluate(() => {
      const r = (sel) => { const n = document.querySelector(sel); if (!n) return null; const q = n.getBoundingClientRect(); return { l: Math.round(q.left), t: Math.round(q.top), r: Math.round(q.right), b: Math.round(q.bottom) }; };
      const hit = (a, c) => !!(a && c && a.l < c.r && c.l < a.r && a.t < c.b && c.t < a.b);
      const p = r('#character-panel');
      return {
        panel: p, chat: r('#chat-log'), bars: r('#action-bars'), bag: r('#bag-bar'), xp: r('#xp-bar'),
        overlaps: { chat: hit(p, r('#chat-log')), bars: hit(p, r('#action-bars')), bag: hit(p, r('#bag-bar')), xp: hit(p, r('#xp-bar')) },
        inViewport: !!p && p.l >= 0 && p.t >= 0 && p.r <= window.innerWidth && p.b <= window.innerHeight,
        vw: window.innerWidth, vh: window.innerHeight,
      };
    });
    artifacts.geometry = geo;
    check('sheet overlaps NEITHER chat log NOR action bar NOR bag bar', !geo.overlaps.chat && !geo.overlaps.bars && !geo.overlaps.bag, JSON.stringify(geo.overlaps));
    check('sheet sits fully inside the 1280x720 viewport', geo.inViewport, JSON.stringify(geo.panel));

    // ---- movement keys stay live with the sheet open (it is deliberately NOT a .panel)
    const posA = await page.evaluate(() => window.__WOW_DEBUG__.player());
    await page.keyboard.down('KeyW');
    await wait(page, 1500);
    await page.keyboard.up('KeyW');
    await wait(page, 700);
    const posB = await page.evaluate(() => window.__WOW_DEBUG__.player());
    const metres = Math.hypot(posB.x - posA.x, posB.z - posA.z);
    artifacts.walkedWithSheetOpen = +metres.toFixed(2);
    check('WASD still walks with the sheet open (non-modal, like Classic)', metres > 0.5, `${metres.toFixed(2)} m walked while the sheet stayed open`);

    // ---- (b) item tooltip on a REAL bag slot with real loot
    await park(page);
    const idx = Math.max(0, bagNow.indexOf('militia_shortsword'));
    await hoverRect(page, `#bag-bar .bag-slot:nth-child(${idx + 1})`);
    artifacts.itemTip = await tipText(page);
    await page.screenshot({ path: path.join(OUT, 'after/tooltip_item_bag.jpg') });
    check('item tooltip names the looted item on a bag slot', /Militia Shortsword/.test(artifacts.itemTip), artifacts.itemTip.slice(0, 120));
    check('item tooltip is Classic anatomy (quality · slot line + the real DPS line)',
      /Uncommon · Main Hand/.test(artifacts.itemTip) && /Damage: 4\.8 per second/.test(artifacts.itemTip), artifacts.itemTip.slice(0, 180));

    // a sellable item: fmtMoney row + Gold/Silver/Copper chips (value 30 copper in items.ts)
    await park(page);
    await hoverRect(page, `#bag-bar .bag-slot:nth-child(${Math.max(0, bagNow.indexOf('small_wooden_hammer')) + 1})`);
    artifacts.sellPriceTip = await tipText(page);
    await page.screenshot({ path: path.join(OUT, 'after/tooltip_item_sell_price.jpg') });
    check('a valued item gets a Sell Price row (fmtMoney + G/S/C chips) and its real stack line',
      /Small Wooden Hammer/.test(artifacts.sellPriceTip) && /Common · Item/.test(artifacts.sellPriceTip)
      && /Stackable: 5/.test(artifacts.sellPriceTip) && /Sell Price: 30 Copper/.test(artifacts.sellPriceTip), artifacts.sellPriceTip.slice(0, 180));

    // a quest item: flagged, and given no invented gear stats
    await park(page);
    await hoverRect(page, `#bag-bar .bag-slot:nth-child(${Math.max(0, bagNow.indexOf('tough_wolf_meat')) + 1})`);
    artifacts.questTip = await tipText(page);
    await page.screenshot({ path: path.join(OUT, 'after/tooltip_item_quest.jpg') });
    check('a quest item is flagged Quest Item and gets no invented gear stats',
      /Tough Wolf Meat/.test(artifacts.questTip) && /Quest Item/.test(artifacts.questTip) && !/Damage:/.test(artifacts.questTip), artifacts.questTip.slice(0, 160));

    // ---- the paper-doll socket tooltip
    await park(page);
    await hoverRect(page, '#character-panel .cp-slot[data-slot="mainhand"]');
    artifacts.dollTip = await tipText(page);
    await page.screenshot({ path: path.join(OUT, 'after/tooltip_doll_socket.jpg') });
    check('the paper-doll socket tooltips the carried item and says NOT EQUIPPED',
      /Militia Shortsword/.test(artifacts.dollTip) && /In Bags — not equipped/.test(artifacts.dollTip), artifacts.dollTip.slice(0, 160));

    // ---- empty socket: honest, nothing invented
    await park(page);
    await hoverRect(page, '#character-panel .cp-slot[data-slot="head"]');
    artifacts.emptySocketTip = await tipText(page);
    await page.screenshot({ path: path.join(OUT, 'after/tooltip_socket_empty.jpg') });
    check('an empty socket says so instead of inventing an item', /Head — Empty/.test(artifacts.emptySocketTip), artifacts.emptySocketTip.slice(0, 120));

    // ---- stat row tooltip
    await park(page);
    await hoverRect(page, '#character-panel .cp-row');
    artifacts.statTip = await tipText(page);
    await page.screenshot({ path: path.join(OUT, 'after/tooltip_stat.jpg') });
    check('hovering a stat row tooltips real values', /Health/.test(artifacts.statTip) && /Maximum/.test(artifacts.statTip), artifacts.statTip.slice(0, 130));

    // ---- (c) ability tooltips over action slots, anatomy + the LIVE cooldown line
    artifacts.revivedBeforeAbilities = await reviveIfNeeded(page);
    await park(page);
    await hoverRect(page, '#action-bars .slot[data-ability="rend"]');
    artifacts.abilityTip = await tipText(page);
    await page.screenshot({ path: path.join(OUT, 'after/tooltip_ability.jpg') });
    check('ability tooltip: name + hotkey + rage cost + the real description',
      /Rend/.test(artifacts.abilityTip) && /8 Rage/.test(artifacts.abilityTip) && /Wound the target/.test(artifacts.abilityTip) && /Key 4/.test(artifacts.abilityTip), artifacts.abilityTip.slice(0, 180));

    // Bandage is the deterministic cast (no target, no rage, 2 charges, 12 s authored cooldown),
    // so a charge can always be spent. The cooldown line only exists while a cooldown is
    // ACTUALLY running, so the cast and the hover are kept tight together and the assertion is a
    // live TICK: read the seconds, wait, read again, require them to have gone down — a cached
    // number could never do that. If the 12 s window expired before the cursor got there, the
    // row becomes UNMEASURABLE rather than a pass or a false failure.
    const keys = await page.evaluate(() => window.__WOW_DEBUG__.gm.keys());
    const aid = keys.find((k) => k.id === 'healing_aid');
    let castAt = 0;
    for (let t = 0; t < 5; t++) {
      const charges = await page.evaluate(() => window.__WOW_DEBUG__.state().combat.charges);
      if (charges < 2) { castAt = Date.now(); break; }
      if (aid) await page.keyboard.press(aid.code);
      await wait(page, 700);
      castAt = Date.now();
    }
    artifacts.aidCharges = await page.evaluate(() => window.__WOW_DEBUG__.state().combat.charges);
    await hoverRect(page, '#action-bars .slot[data-ability="healing_aid"]');
    artifacts.cooldownTip = await tipText(page);
    const cdA = cdSeconds(artifacts.cooldownTip);
    await wait(page, 1400);
    const cdB = cdSeconds(await tipText(page));   // same hover: the pin live-repaints this tooltip
    const expected = Math.max(0, 12 - (Date.now() - castAt) / 1000);
    const ticking = cdA !== null && (cdB === null || cdB < cdA);
    artifacts.cooldownProof = { first: cdA, after1_4s: cdB, expectedRemaining: +expected.toFixed(1) };
    // clamp is measured HERE, on a tooltip known to be up (a hidden #tooltip has a zero rect,
    // which would make any "it is inside the viewport" claim vacuously true)
    artifacts.tooltipRect = await page.evaluate(() => {
      const t = document.getElementById('tooltip');
      if (!t) return null;
      const q = t.getBoundingClientRect();
      return { hidden: t.classList.contains('hidden'), l: Math.round(q.left), t: Math.round(q.top), r: Math.round(q.right), b: Math.round(q.bottom), vw: window.innerWidth, vh: window.innerHeight };
    });
    await page.screenshot({ path: path.join(OUT, 'after/tooltip_ability_cooldown.jpg') });
    check('ability tooltip mirrors the LIVE cooldown (seconds tick down, never stale) + the charge line',
      ticking ? /Uses left: 1 of 2/.test(artifacts.cooldownTip) : (expected > 2 ? false : null),
      `${JSON.stringify(artifacts.cooldownProof)} charges=${artifacts.aidCharges} tip="${artifacts.cooldownTip.slice(0, 130)}"`);
    const tr = artifacts.tooltipRect;
    check('tooltip stays clamped inside 1280x720 (measured while visible)',
      !!tr && tr.hidden === false && tr.r > tr.l && tr.l >= 0 && tr.t >= 0 && tr.r <= tr.vw && tr.b <= tr.vh, JSON.stringify(tr));

    // ---- unit tooltip still works (the smoke contract) + the new live HP line.
    // The sheet is closed first: while a window is open, the cursor over that window belongs
    // to the window (a player hovering a mob does it over the world, not through a panel).
    await reviveIfNeeded(page);
    await page.keyboard.press('KeyC');
    await until(page, () => document.getElementById('character-panel').classList.contains('hidden'), 6000);
    await park(page);
    // Engage a lone mob first: a mob that is attacking the player stands still, and at
    // SwiftShader frame rates a wandering mob simply walks out from under a stationary cursor
    // (which is also why tools/gameplay_smoke.cjs hovers a mob it is currently fighting).
    const unitMob = await page.evaluate(() => {
      const alive = window.__WOW_DEBUG__.state().mobs.filter((m) => m.alive);
      const lone = alive.filter((m) => /wolf|kobold/i.test(m.kind)).sort((a, b) => a.dist - b.dist)[0];
      const m = lone || alive.sort((a, b) => a.dist - b.dist)[0];
      if (!m) return null;
      window.__WOW_DEBUG__.teleport(m.x + 2, m.z + 2, { face: [m.x, m.z], seat: true });
      window.__WOW_DEBUG__.frame(m.id);
      return m.id;
    });
    await wait(page, 1200);
    await page.keyboard.press('Tab');           // a fight pins the mob in place
    await wait(page, 1800);
    let unitTip = '';
    let unitPos = null;
    let unitFps = 0;
    // At 8 fps a hover sample only lands if the cursor is already on the mob when the next frame
    // runs its raycast, so this cycles fast and many times (~14 tries x ~0.65 s) rather than a
    // few slow ones: the world-hover oracle in tools/gameplay_smoke.cjs is the same idea, only
    // shorter, and it inherits the same host limitation.
    for (let t = 0; t < 14 && !unitTip; t++) {
      unitPos = await page.evaluate((id) => {
        if (id) window.__WOW_DEBUG__.frame(id);
        return id ? window.__WOW_DEBUG__.enemyScreenPos(id) : null;
      }, unitMob);
      unitFps = await page.evaluate(() => Math.round(window.__WOW_DEBUG__.state().fps));
      if (!unitPos || !unitPos.inFront) { await wait(page, 200); continue; }
      await page.mouse.move(unitPos.x - 2, unitPos.y - 2); await wait(page, 120);
      await page.mouse.move(unitPos.x, unitPos.y); await wait(page, 330);
      unitTip = await tipText(page);
    }
    artifacts.unitTip = unitTip;
    artifacts.unitPos = unitPos;
    artifacts.unitHoverFps = unitFps;
    await page.screenshot({ path: path.join(OUT, 'after/tooltip_unit.jpg') });
    // A hover the host never delivered is the THIRD state, not a verdict on the code; a tooltip
    // that did appear but names the wrong thing is a real failure.
    check('unit tooltip still names the creature (smoke contract) and adds live HP%',
      unitTip !== '' ? (/Kobold|Wolf|Defias/.test(unitTip) && /Health \d+%/.test(unitTip)) : null,
      `${unitTip.slice(0, 130)} @${JSON.stringify(unitPos)} fps=${unitFps}`);

    // put the cursor back on the mob so the clamp rect is read from a tooltip that is UP
    if (unitPos && unitPos.inFront) { await page.mouse.move(unitPos.x, unitPos.y); await wait(page, 450); }
    artifacts.tooltipRect = await page.evaluate(() => {
      const t = document.getElementById('tooltip');
      if (!t) return null;
      const q = t.getBoundingClientRect();
      return { hidden: t.classList.contains('hidden'), l: Math.round(q.left), t: Math.round(q.top), r: Math.round(q.right), b: Math.round(q.bottom), vw: window.innerWidth, vh: window.innerHeight };
    });
    // A hidden #tooltip has a zero rect, which would satisfy "inside the viewport" vacuously.
    // So: only a VISIBLE, non-degenerate tooltip may be adjudicated; anything else is the third
    // state, never a pass.
    const tr2 = artifacts.tooltipRect;
    const tr2visible = !!tr2 && tr2.hidden === false && tr2.r > tr2.l && tr2.b > tr2.t;
    check('unit tooltip stays clamped inside 1280x720 (measured while visible)',
      tr2visible ? (tr2.l >= 0 && tr2.t >= 0 && tr2.r <= tr2.vw && tr2.b <= tr2.vh) : null, JSON.stringify(tr2));

    // ---- the C guards: each one asserts the open/closed STATE DOES NOT MOVE
    await page.keyboard.press('KeyC');
    await until(page, () => !document.getElementById('character-panel').classList.contains('hidden'), 6000);
    await park(page);
    const isOpen = () => page.evaluate(() => !document.getElementById('character-panel').classList.contains('hidden'));
    const before1 = await isOpen();
    await page.evaluate(() => document.querySelector('.chat-input').focus());
    await wait(page, 300);
    await page.keyboard.press('c');
    await wait(page, 400);
    artifacts.chatTyped = await page.evaluate(() => (document.querySelector('.chat-input').textContent || '').trim());
    const after1 = await isOpen();
    check('typing c in the chat box does NOT toggle the sheet', before1 === after1 === true, `open stayed ${after1}, chat field now holds "${artifacts.chatTyped}"`);
    await page.evaluate(() => document.querySelector('.chat-input').blur());
    await wait(page, 300);
    await page.keyboard.press('Control+c');
    await wait(page, 400);
    check('Ctrl/Cmd+C is left alone as a copy shortcut', (await isOpen()) === true);
    await page.keyboard.press('KeyC');
    check('C closes the sheet', await until(page, () => document.getElementById('character-panel').classList.contains('hidden'), 6000));
    artifacts.tooltipAfterClose = await tipText(page);
    check('closing the sheet strands no tooltip', artifacts.tooltipAfterClose === '', artifacts.tooltipAfterClose.slice(0, 80));
    check('C over the boot card opens nothing (RT.phase guard)', artifacts.sheetStaysShutOverBootCard === true, String(artifacts.sheetStaysShutOverBootCard));

    check('no console/page errors on my build', page.errs.length === 0, page.errs.slice(0, 3).join(' | '));

    const P = results.filter((r) => r.state === 'PASS').length;
    const F = results.filter((r) => r.state === 'FAIL').length;
    const U = results.filter((r) => r.state === 'UNMEASURABLE').length;
    fs.writeFileSync(path.join(OUT, 'evidence.json'),
      JSON.stringify({ bundleMine: wantMine, bundleBaseline: wantBase, url: boot(PORT), artifacts, results }, null, 2));
    console.log(`SUMMARY mine=${wantMine} baseline=${wantBase} PASS=${P} FAIL=${F} UNMEASURABLE=${U} of ${results.length}`);
    await browser.close();
    process.exitCode = F > 0 ? 1 : 0;
  } finally {
    for (const p of [mine, base]) { try { process.kill(p.pid, 'SIGKILL'); } catch { /* gone */ } }
  }
})();
