// Quick live-state probe against a running dev/preview server (my own scratch tool).
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');
const URL = process.argv[2] || 'http://127.0.0.1:4183/';

(async () => {
  const browser = await chromium.launch({
    executablePath: '/usr/bin/chromium',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--disable-gpu-sandbox', '--ignore-gpu-blocklist', '--enable-webgl'],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => console.log('PAGEERROR:', e.message, '\n  ', (e.stack || '').split('\n').slice(0, 4).join('\n   ')));
  page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE:', m.text().slice(0, 240)); });
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: 'playtests/dev/3b_diag_boot.jpg' });

  const probe = await page.evaluate(async () => {
    let frames = 0;
    const tick = () => { frames++; requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    await new Promise((r) => setTimeout(r, 1000));
    const D = window.__WOW_DEBUG__;
    const g = window.__game;
    return {
      rafFramesIn1s: frames,
      qualityFps: g && g.quality ? g.quality.fps : 'no-quality',
      gameTime: g && typeof g.time === 'number' ? Math.round(g.time * 10) / 10 : 'n/a',
      dbgFps: D ? Math.round(D.state().fps) : 'no-api',
      phase: D ? D.state().phase : 'n/a',
      player: D ? D.state().player : 'n/a',
      counts: D ? D.state().stats : 'n/a',
      nearbyNpcs: D ? D.nearestList(60).filter((x) => x.kind !== 'crate').filter((x) => ['idle','wander','chase','attack','flee','return'].includes(x.kind)).length : 'n/a',
      nearby: D ? D.nearestList(60).slice(0, 6) : 'n/a',
      quests: D ? D.state().quests : 'n/a',
      markers: D ? D.state().markers : 'n/a',
      target: D ? D.state().target : 'n/a',
      camera: D ? D.state().camera : 'n/a',
      drawCalls: g && g.renderer ? g.renderer.info.render.calls : 'n/a',
      tris: g && g.renderer ? g.renderer.info.render.triangles : 'n/a',
      chatLines: document.querySelectorAll('#chat-log .chat-line').length,
      markers: document.querySelectorAll('#markers .qmarker:not(.hidden)').length,
      nameplates: document.querySelectorAll('#nameplates .np:not(.hidden)').length,
      labels: document.querySelectorAll('#nameplates .npc-label:not(.hidden)').length,
      slots: document.querySelectorAll('#action-bars .slot.filled').length,
      bootCardVisible: !!document.getElementById('boot-card') && getComputedStyle(document.getElementById('boot-card')).display !== 'none',
      xpWidth: (document.querySelector('.xp-fill') || {}).style ? document.querySelector('.xp-fill').style.width : 'n/a',
      bagSlots: document.querySelectorAll('#bag-bar .bag-slot').length,
    };
  });
  console.log(JSON.stringify(probe, null, 1));

  // dismiss the boot card and probe again
  await page.evaluate(() => {
    const c = document.getElementById('boot-card');
    if (c) c.style.display = 'none';
  });
  await page.keyboard.press('Tab');
  await page.waitForTimeout(700);
  console.log('after Tab:', JSON.stringify(await page.evaluate(() => ({
    target: window.__WOW_DEBUG__.state().target,
    phase: window.__WOW_DEBUG__.state().phase,
    nameplates: document.querySelectorAll('#nameplates .np:not(.hidden)').length,
    targetFrame: !document.getElementById('target-frame').classList.contains('hidden'),
  }))));
  await page.screenshot({ path: 'playtests/dev/3b_diag_play.jpg' });
  await browser.close();
})().catch((e) => { console.error('HARNESS', e); process.exit(1); });
