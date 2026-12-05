"use strict";
/*
 * probe_keys.cjs — what does the GATE bundle (a391123) actually expose about the keymap?
 *
 * The Director put gm.keys() on main at 8b1095f and asked drivers to resolve key codes instead of
 * hard-coding Digit1..Digit6. My gate SHA predates that commit, so the honest answer is not "use it"
 * and not "ignore it" — it is: resolve through it when the served bundle has it, and when it does
 * not, say so loudly and assert against the table the bundle actually ships. This probe finds out
 * which world the gate build is in, so the driver's comment is a measurement rather than a hope.
 */
const { chromium } = require('playwright-core');
(async () => {
  const b = await chromium.launch({
    executablePath: '/usr/bin/chromium',
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
  });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  const err = [];
  page.on('pageerror', (e) => err.push(String(e)));
  await page.goto(process.argv[2] + '?nosave=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__WOW_DEBUG__ && window.__WOW_DEBUG__.ready, null, { timeout: 120000 }).catch(() => {});
  for (let i = 0; i < 30; i++) await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r()))).catch(() => {});
  const out = await page.evaluate(() => {
    const D = window.__WOW_DEBUG__ || {};
    const g = D.game || window.__game;
    const res = { debug_keys: Object.keys(D), gm_keys: D.gm ? Object.keys(D.gm) : null,
                  gm_keys_is_fn: !!(D.gm && typeof D.gm.keys === 'function') };
    try { res.keys_call = res.gm_keys_is_fn ? D.gm.keys() : 'not present at this SHA'; } catch (e) { res.keys_call_error = String(e).slice(0, 90); }
    // hunt for the abilities table on the live objects, which IS present at every SHA
    const found = [];
    const hunt = (obj, pathName, depth) => {
      if (!obj || depth > 3) return;
      for (const k of Object.keys(obj)) {
        let v; try { v = obj[k]; } catch (e) { continue; }
        if (Array.isArray(v) && v.length && v[0] && typeof v[0] === 'object'
            && ('key' in v[0] || 'code' in v[0] || 'hotkey' in v[0]) && ('id' in v[0] || 'name' in v[0])) {
          found.push({ path: pathName + '.' + k, sample: v.slice(0, 8).map((x) => ({ id: x.id, name: x.name, key: x.key, code: x.code, hotkey: x.hotkey })) });
        }
      }
    };
    if (g) { hunt(g, 'game', 0); for (const k of Object.keys(g)) { try { hunt(g[k], 'game.' + k, 1); } catch (e) {} } }
    res.ability_tables_found = found;
    const hudSlots = Array.from(document.querySelectorAll('#hud .hotbar-slot, .hotbar-slot, .ability-slot')).slice(0, 8)
      .map((e) => ({ n: (e.querySelector('.slot-num') || {}).textContent, tip: e.getAttribute('data-ability') || e.title || null }));
    res.hud_hotbar = hudSlots;
    return res;
  }).catch((e) => ({ error: String(e) }));
  console.log(JSON.stringify({ out, errors: err.slice(0, 3) }, null, 1));
  await b.close();
})();
