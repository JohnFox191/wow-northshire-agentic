// Observed reproduction of the smoke's corpse-click row, against two builds.
// Instruments Combat.pick and Loot.openLoot from the page, records what the canvas sees,
// and what DOM node is at the corpse's projected pixel. Prints ONE json line per URL.
'use strict';
const PW = (function () { for (const p of ['/usr/local/lib/node_modules/playwright-core','/usr/lib/node_modules/playwright-core','playwright-core']) { try { return require(p); } catch (e) {} } throw new Error('no playwright-core'); })();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function probe(browser, url, tag) {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  const out = { tag, url };
  await page.goto(url, { waitUntil: 'networkidle' });
  await sleep(3200);
  await page.mouse.click(640, 360);          // dismiss boot
  await sleep(1600);

  // Instrument the two seams the click path uses, before any click happens.
  await page.evaluate(() => {
    const c = window.__game.combat;
    window.__probe = { picks: [], opens: 0, hits: [] };
    const p0 = c.pick.bind(c);
    c.pick = (x, y) => { const r = p0(x, y); window.__probe.picks.push({ x: +x.toFixed(3), y: +y.toFixed(3), hit: r && r.type }); return r; };
    const lo = window.__game.loot;
    const o0 = lo.openLoot.bind(lo);
    lo.openLoot = (m) => { window.__probe.opens++; return o0(m); };
    document.addEventListener('pointerdown', (e) => {
      const t = e.composedPath()[0];
      window.__probe.hits.push({ b: e.button, x: e.clientX, y: e.clientY,
        el: (t.tagName || '?') + '.' + ((t.className && t.className.baseVal !== undefined ? t.className.baseVal : t.className) || '').toString().split(' ')[0] });
    }, true);
  });

  // Kill everything of one kind the same way the debug seam does, take a corpse near spawn.
  const corpse = await page.evaluate(() => {
    const D = window.__WOW_DEBUG__;
    const killed = D.gm.killAll('any');   // kind 'any' bypasses the filter (Runtime.ts killAll)
    const dead = D.mobs().filter((m) => !m.alive);
    const c = dead.sort((a, b) => a.dist - b.dist)[0];
    return c ? { id: c.id, x: +c.x.toFixed(2), z: +c.z.toFixed(2), killed } : { err: 'killed=' + killed + ' deadArr=' + dead.length };
  });
  if (!corpse || corpse.err) { out.err = (corpse && corpse.err) || 'no corpse'; return out; }
  out.corpse = corpse;
  await page.evaluate((c) => window.__WOW_DEBUG__.teleport(c.x + 1.7, c.z + 1.4), corpse);
  await sleep(900);

  const steps = [];
  let opened = false;
  for (let attempt = 0; attempt < 3 && !opened; attempt++) {
    const cp = await page.evaluate((id) => window.__WOW_DEBUG__.enemyScreenPos(id), corpse.id);
    await sleep(160);
    const cp2 = await page.evaluate((id) => window.__WOW_DEBUG__.enemyScreenPos(id), corpse.id);
    const drift = cp && cp2 ? Math.round(Math.hypot(cp.x - cp2.x, cp.y - cp2.y)) : 999;
    let dom = null, clicked = false;
    if (cp2 && cp2.inFront) {
      dom = await page.evaluate(([x, y]) => {
        const el = document.elementFromPoint(x, y);
        if (!el) return null;
        const cn = (el.className && el.className.baseVal !== undefined ? el.className.baseVal : el.className) || '';
        return el.tagName + '#' + (el.id || '') + '.' + String(cn).split(' ')[0] + (el.id === 'bag-bar' ? ' (BAG BAR!)' : '');
      }, [cp2.x, cp2.y]);
      if (drift <= 3 || attempt === 2) { await page.mouse.click(cp2.x, cp2.y); clicked = true; }
    }
    opened = false;
    for (let t = 0; t < 20 && !opened; t++) {
      opened = await page.evaluate(() => !document.querySelector('.loot-window').classList.contains('hidden'));
      if (!opened) await sleep(200);
    }
    steps.push({ attempt, drift, x: cp2 && Math.round(cp2.x), y: cp2 && Math.round(cp2.y), dom, clicked });
  }
  out.steps = steps;
  out.opened = opened;
  out.probe = await page.evaluate(() => window.__probe);
  out.fps = await page.evaluate(() => window.__WOW_DEBUG__.state().fps);
  await page.close();
  return out;
}

(async () => {
  const browser = await PW.chromium.launch({ executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const a = await probe(browser, 'http://127.0.0.1:4492/?nosave=1', 'f075990 tick-fix');
  const b = await probe(browser, 'http://127.0.0.1:4493/?nosave=1', '39ba5c0 merged');
  console.log(JSON.stringify(a));
  console.log(JSON.stringify(b));
  await browser.close();
})().catch((e) => { console.error('FAIL', String(e)); process.exit(1); });
