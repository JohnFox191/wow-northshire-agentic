// One frame per arm: merchant window open, then ONE Escape. Baseline shows Options stacked on top of
// the merchant window (the bug a player sees); the fix shows both dismissed.
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');
const url = process.argv[2], out = process.argv[3];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--enable-webgl','--ignore-gpu-blocklist'] });
  try {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
    await page.goto(url + '?nosave=1&tier=low', { waitUntil: 'networkidle' });
    const bundle = await page.evaluate(() => fetch('/').then((r) => r.text())
      .then((t) => (t.match(/assets\/index-[A-Za-z0-9_.-]+\.js/) || [null])[0]));
    await page.waitForTimeout(3000); await page.mouse.click(640, 360); await page.waitForTimeout(1200);
    await page.evaluate(() => { const g = window.__WOW_DEBUG__;
      const n = (g.state().npcs || []).find((x) => x.id === 'danil'); if (n) g.teleport(n.x + 2.2, n.z + 2.2); });
    await sleep(1200);
    const pos = await page.evaluate(() => { const g = window.__WOW_DEBUG__;
      const n = (g.state().npcs || []).find((x) => x.id === 'danil'); return n ? g.npcScreenPos(n.id) : null; });
    if (pos && pos.inFront) await page.mouse.click(Math.round(pos.x), Math.round(pos.y));
    await sleep(1000);
    await page.screenshot({ path: out + '_before.jpg', quality: 72, type: 'jpeg' });
    await page.keyboard.press('Escape');
    await sleep(900);
    await page.screenshot({ path: out + '_after.jpg', quality: 72, type: 'jpeg' });
    const state = await page.evaluate(() => { const o = {};
      for (const e of document.querySelectorAll('.panel, .esc-menu')) { const r = e.getBoundingClientRect();
        if (r.width > 0) o[e.id || e.className.split(' ')[0]] = 'open'; } return o; });
    console.log(JSON.stringify({ url, bundle, openAfterEscape: state }));
  } finally { await browser.close(); }
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
