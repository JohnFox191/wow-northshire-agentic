const { chromium } = require('/usr/local/lib/node_modules/playwright-core');
const url = process.argv[2];
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--enable-webgl','--ignore-gpu-blocklist'] });
  try {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
    const errors = []; page.on('pageerror', e => errors.push(String(e)));
    await page.goto(url + '?nosave=1&tier=low', { waitUntil: 'networkidle' });
    const bundle = await page.evaluate(() => fetch('/').then(r=>r.text()).then(t=>(t.match(/assets\/index-[A-Za-z0-9_.-]+\.js/)||[null])[0]));
    await page.waitForTimeout(3000); await page.mouse.click(640,360); await page.waitForTimeout(1200);
    const seen = await page.evaluate(() => { window.__esc = 0; const a = window.__game; return !!a; });
    // replicate the harness: Enter focuses chat, Enter again sends
    await page.keyboard.press('Enter'); await page.waitForTimeout(400);
    await page.keyboard.press('Enter'); await page.waitForTimeout(400);
    const pre = await page.evaluate(() => ({ active: document.activeElement && (document.activeElement.className || document.activeElement.tagName),
      textFocus: !!(window.__WOW_DEBUG__ && window.__WOW_DEBUG__.state && window.__WOW_DEBUG__.state().textFocus),
      panelsOpen: [...document.querySelectorAll('.panel, .esc-menu')].filter(e=>e.getBoundingClientRect().width>0).map(e=>e.id||e.className.split(' ')[0]) }));
    await page.keyboard.press('Escape'); await page.waitForTimeout(700);
    const post = await page.evaluate(() => ({ active: document.activeElement && (document.activeElement.className || document.activeElement.tagName),
      menu: !document.getElementById('esc-menu').classList.contains('hidden'),
      panelsOpen: [...document.querySelectorAll('.panel, .esc-menu')].filter(e=>e.getBoundingClientRect().width>0).map(e=>e.id||e.className.split(' ')[0]) }));
    console.log(JSON.stringify({ url, bundle, seen, pre, post, errors }));
  } finally { await browser.close(); }
})().catch(e => { console.error('FAIL', e); process.exit(1); });
