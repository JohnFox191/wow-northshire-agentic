// Post-merge re-verification of the gear lane on the MERGED artifact (39ba5c0), both arms.
// Adds the one thing my lane report could not assert: that the union-resolved ui.css is not merely
// brace-balanced on disk but actually APPLIED at runtime (computed styles on a live bag cell).
'use strict';
const { chromium } = (function(){for (const p of ['/usr/local/lib/node_modules/playwright-core','/usr/lib/node_modules/playwright-core','playwright-core']) { try { return require(p); } catch (e) {} } throw new Error('playwright-core not found'); })();
const URL = process.argv[2] || 'http://127.0.0.1:4491/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const KIT = ['militia_shortsword', 'pikeman_shield', 'deputies_chainmail',
  'outfitters_boots', 'outfitters_gloves', 'ensign_cloak'];

async function arm(browser, url, tag) {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', (e) => errs.push('PAGEERROR ' + String(e)));
  await page.goto(url, { waitUntil: 'networkidle' });
  await sleep(3200);
  await page.mouse.click(640, 360);
  await sleep(1600);

  const out = { tag, url };
  out.build = await page.evaluate(() => ({
    build: (window.__northshire || {}).build,
    hasGearApi: !!(window.__game || {}).__gear,
    layersDown: (window.__feel || {}).layersDown,
  }));
  const swing = () => page.evaluate(() => {
    const s = []; for (let i = 0; i < 20; i++) s.push(window.__game.combat.swingDamage());
    return { min: Math.min.apply(null, s), max: Math.max.apply(null, s) };
  });
  out.swingBefore = await swing();
  out.hpCostRaw50 = await page.evaluate(() => {
    const c = window.__game.combat, hp0 = c.playerHpMax;
    c.playerHp = hp0;
    for (let i = 0; i < 10; i++) c.onPlayerHit(5);
    const lost = Math.round(hp0 - c.playerHp); c.playerHp = hp0; return lost;
  });
  await page.evaluate((ids) => { ids.forEach((id) => window.__WOW_DEBUG__.gm.addBag(id, 1)); }, KIT);
  await sleep(1200);

  // THE CSS ASSERTION: is the merged stylesheet live on a real cell? Computed style, not a grep.
  out.cssApplied = await page.evaluate(() => {
    const cell = document.querySelector('.bag-slot');
    if (!cell) return { cell: false };
    const cs = getComputedStyle(cell);
    const gearableCell = document.querySelector('.bag-slot.gearable');
    const after = gearableCell ? getComputedStyle(gearableCell, '::after') : null;
    return {
      cell: true,
      pointerEvents: cs.pointerEvents,
      tickCells: document.querySelectorAll('.bag-slot.gearable').length,
      tickBorder: after ? after.borderBottomColor : null,
      tickWidth: after ? after.borderLeftWidth : null,
      satedExists: !!document.getElementById('gear-sated'),
      satedOpacityRule: (() => {
        for (const sh of document.styleSheets) {
          try {
            for (const r of sh.cssRules) {
              if (r.selectorText === '#gear-sated') return getComputedStyle(document.body).getPropertyValue('--x') === '' ? 'present' : 'present';
            }
          } catch (e) { /* cross-origin sheet */ }
        }
        return 'absent';
      })(),
    };
  });

  const eq = await page.evaluate((ids) => (window.__game.__gear
    ? ids.map((id) => window.__game.__gear.equip(id)) : null), KIT);
  await sleep(1400);
  out.equipReturns = eq;
  out.equips = await page.evaluate(() => (window.__feel || {}).equips);
  out.visuals = await page.evaluate(() => (window.__game.__gear ? window.__game.__gear.visuals() : null));
  out.numbers = await page.evaluate(() => (window.__game.__gear ? window.__game.__gear.numbers() : null));
  out.swingAfter = eq ? await swing() : null;
  out.errors = errs;
  await page.close();
  return out;
}

(async () => {
  const browser = await chromium.launch({
    executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  const sep = URL.includes('?') ? '&' : '?';
  const off = await arm(browser, URL + sep + 'gear=off&nosave=1', 'gear=off');
  const on = await arm(browser, URL + sep + 'nosave=1', 'default');
  const report = { off, on, claims: {
      sameBuild: off.build.build === on.build.build,
      build: on.build.build,
      swingFloorLift: on.swingAfter.min - on.swingBefore.min,
      offHasNoApi: off.build.hasGearApi === false,
      onApi: on.build.hasGearApi === true,
      allEquipCallsTrue: (on.equipReturns || []).every(Boolean),
      equips: on.equips,
      layersDown: on.build.layersDown,
      cssPointerEvents: on.cssApplied.pointerEvents,
      tickCells: on.cssApplied.tickCells,
      errors: off.errors.length + on.errors.length,
    },
  };
  const txt = JSON.stringify(report, null, 1);
  console.log(txt);
  if (process.env.OUT) require('fs').writeFileSync(process.env.OUT, txt);
  await browser.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
