"use strict";
/*
 * probe_hud_dom.cjs — name the real HUD DOM so drivers stop guessing selectors.
 *
 * Three of this round's wrong verdicts came from querying an element that does not exist and then
 * reporting the absence as a fact about the game (#quest-marker, #nameplates as the marker host,
 * and a hotbar readback that came back empty while the hotbar is plainly visible on screen). This
 * prints the overlay/HUD element inventory of the served build so the next driver reads the truth.
 */
const { chromium } = require('playwright-core');
(async () => {
  const b = await chromium.launch({
    executablePath: '/usr/bin/chromium',
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
  });
  const page = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(process.argv[2] + '?nosave=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.__WOW_DEBUG__, null, { timeout: 120000 }).catch(() => {});
  for (let i = 0; i < 40; i++) await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r()))).catch(() => {});
  const out = await page.evaluate(() => {
    const ids = Array.from(document.querySelectorAll('[id]')).map((e) => ({
      id: e.id, tag: e.tagName, cls: (e.className || '').toString().slice(0, 30),
      kids: e.children.length, w: Math.round(e.getBoundingClientRect().width),
    }));
    const classCensus = {};
    Array.from(document.querySelectorAll('body *')).forEach((e) => {
      const c = (e.className || '').toString().split(/\s+/).filter(Boolean)[0];
      if (c) classCensus[c] = (classCensus[c] || 0) + 1;
    });
    const hot = Object.keys(classCensus).filter((c) => /slot|hot|abil|bar|icon/i.test(c))
      .map((c) => ({ cls: c, count: classCensus[c],
        sample: Array.from(document.querySelectorAll('.' + CSS.escape(c)))[0]
          ? (Array.from(document.querySelectorAll('.' + CSS.escape(c)))[0].textContent || '').trim().slice(0, 14) : null }));
    const xp = (Array.from(document.querySelectorAll('body *')).find((e) => /XP:\s*\d+\/\d+/.test(e.textContent || '') && e.children.length === 0) || {}).textContent;
    const aa = (() => { try { return window.__WOW_DEBUG__.state().combat.autoAttack; } catch (e) { return null; } })();
    return { ids_with_id: ids, hotbar_like_classes: hot, xp_label: (xp || '').trim().slice(0, 24), auto_attack_state: aa };
  }).catch((e) => ({ error: String(e) }));
  console.log(JSON.stringify({ out, errors: errors.slice(0, 3) }, null, 1));
  await b.close();
})();
