// Escape precedence, measured through player-reachable gestures only. Each state is entered the way
// a player enters it (keys, real mouse click on a projected NPC), read from the DOM, and left the way
// the code guarantees (the wired X). The pinned question: does ONE Escape close the topmost window,
// or does it open Options and leave the real pane behind?
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');
const url = process.argv[2];
const TAG = process.argv[3] || 'run';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const browser = await chromium.launch({
    executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  try {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
    const errors = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(url + '?nosave=1&tier=low', { waitUntil: 'networkidle' });
    const bundle = await page.evaluate(() => fetch('/').then((r) => r.text())
      .then((t) => (t.match(/assets\/index-[A-Za-z0-9_.-]+\.js/) || [null])[0]));
    await page.waitForTimeout(3000);
    await page.mouse.click(640, 360);
    await page.waitForTimeout(1200);

    const open = () => page.evaluate(() => {
      const out = {};
      for (const e of document.querySelectorAll('.panel, .esc-menu')) {
        const key = e.id || e.className.split(' ')[0];
        const r = e.getBoundingClientRect();
        out[key] = r.width > 0 ? 'open' : 'closed';
      }
      return out;
    });
    // close everything the way the code guarantees (wired X), because the key is the thing under test
    const closeAll = async () => { await page.evaluate(() => {
      for (const e of document.querySelectorAll('.panel, .esc-menu')) {
        if (e.getBoundingClientRect().width === 0) continue;
        const btn = e.querySelector('.pane-close, .panel-close, button');
        if (btn) btn.click();
      }
    }); await sleep(600); };
    const clickNpc = async (id) => {
      await page.evaluate((npc) => {
        const g = window.__WOW_DEBUG__;
        const n = (g.state().npcs || []).find((x) => x.id === npc);
        if (n) g.teleport(n.x + 2.2, n.z + 2.2);
      }, id);
      await sleep(1200);
      const pos = await page.evaluate((npc) => {
        const g = window.__WOW_DEBUG__;
        const n = (g.state().npcs || []).find((x) => x.id === npc);
        return n ? g.npcScreenPos(n.id) : null;
      }, id);
      if (pos && pos.inFront) await page.mouse.click(Math.round(pos.x), Math.round(pos.y));
      await sleep(1000);
      return pos;
    };

    const steps = {};
    // 1. bare world: one Escape opens Options
    await closeAll();
    await page.keyboard.press('Escape'); await sleep(700);
    steps.bare_escape_opens_menu = await open();
    // 2. Options open: one Escape closes it
    await page.keyboard.press('Escape'); await sleep(700);
    steps.menu_escape_closes_menu = await open();
    // 3. merchant pane open: one Escape must close the MERCHANT, not open Options
    await closeAll();
    await clickNpc('danil');
    steps.before_merchant_escape = await open();
    await page.keyboard.press('Escape'); await sleep(800);
    steps.merchant_escape = await open();
    await closeAll();
    // 4. dialogue open (a plain gossip NPC): one Escape closes the dialogue only
    await clickNpc('willem');
    steps.before_dialogue_escape = await open();
    await page.keyboard.press('Escape'); await sleep(800);
    steps.dialogue_escape = await open();
    await closeAll();
    // 5. bag open with nothing else: one Escape closes the bag only
    await page.keyboard.press('b'); await sleep(600);
    steps.before_bag_escape = await open();
    await page.keyboard.press('Escape'); await sleep(700);
    steps.bag_escape = await open();
    await closeAll();
    // 6. two windows open (bag + quest log): one Escape closes the TOPMOST, leaves the other
    await page.keyboard.press('b'); await sleep(500);
    await page.keyboard.press('l'); await sleep(600);
    steps.before_two_escape = await open();
    await page.keyboard.press('Escape'); await sleep(700);
    steps.two_windows_escape = await open();
    await closeAll();

    const stamp = await page.evaluate(() => window.__northshire.build);
    console.log(JSON.stringify({ tag: TAG, url, bundle, stamp, steps, errors }, null, 1));
  } finally { await browser.close(); }
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
