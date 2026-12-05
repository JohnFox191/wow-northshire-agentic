const { chromium } = require('/usr/local/lib/node_modules/playwright-core');
(async () => {
  const browser = await chromium.launch({
    executablePath: '/usr/bin/chromium',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--disable-gpu-sandbox', '--ignore-gpu-blocklist', '--enable-webgl', '--mute-audio'],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => console.log('PAGEERROR:', e.message, (e.stack || '').split('\n')[1] || ''));
  await page.goto(process.argv[2] || 'http://127.0.0.1:4183/', { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.__WOW_DEBUG__);
  await page.click('#boot-card .boot-go');
  await page.waitForTimeout(400);

  // find a mob, stand next to it, Tab-target, one press of 1, then watch
  const m = await page.evaluate(() => {
    const list = window.__WOW_DEBUG__.state().mobs.filter((x) => x.alive && /Kobold Vermin|Young Wolf/.test(x.name));
    list.sort((a, b) => a.dist - b.dist);
    return list[0];
  });
  console.log('mob:', m.name, m.level, 'hp', m.hp, 'at', m.x.toFixed(1), m.z.toFixed(1), m.state);
  await page.evaluate(([x, z]) => window.__WOW_DEBUG__.teleport(x + 1.9, z + 1.0), [m.x, m.z]);
  await page.waitForTimeout(500);
  await page.keyboard.press('Tab');
  await page.waitForTimeout(200);
  console.log('target:', JSON.stringify((await page.evaluate(() => window.__WOW_DEBUG__.state().target))));
  for (let i = 0; i < 40; i++) {
    await page.waitForTimeout(400);

    const t = await page.evaluate(() => {
      const s = window.__WOW_DEBUG__.state();
      const chat = Array.from(document.querySelectorAll('#chat-log .chat-line')).slice(-3).map((e) => e.textContent.slice(0, 60));
      return {
        tgt: s.target ? `${s.target.name} ${Math.round(s.target.hp)}/${s.target.maxHp}` : null,
        mobState: (s.mobs.find((x) => x.id === (s.target && s.target.id)) || {}).state,
        hp: Math.round(s.player.hp), rage: s.player.rage, kills: s.stats.kills,
        pos: [Math.round(s.player.x), Math.round(s.player.z)],
        cmb: s.combat,
        chat,
        floaters: document.querySelectorAll('#floaters .floater').length,
      };
    });
    console.log(i, JSON.stringify(t));
    if (t.kills > 0) break;
  }
  await browser.close();
})().catch((e) => { console.error('HARNESS', e); process.exit(1); });
