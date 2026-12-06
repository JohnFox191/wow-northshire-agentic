// Does the phantom-light fix pay once or every burst? three.js caches compiled programs by key,
// so the FIRST time the visible-light count changes it compiles; the second time it should hit the
// cache. Two bursts, same page, same pose.
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');
const url = process.argv[2];
const TAG = process.argv[3] || 'run';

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
    await page.goto(url + '?nosave=1&tier=full', { waitUntil: 'networkidle' });
    // assert WHICH artifact this arm actually loaded, out of the served HTML (two servers pointed
    // at the same mutable dist is a real way to "measure" the same build twice)
    const servedBundle = await page.evaluate(() => fetch('/').then((r) => r.text())
      .then((t) => (t.match(/assets\/index-[A-Za-z0-9_.-]+\.js/) || [null])[0]));
    await page.waitForTimeout(3000);
    await page.mouse.click(640, 360);
    await page.waitForTimeout(1200);
    await page.evaluate(() => { const d = window.__WOW_DEBUG__; d.teleport(0, 22); d.aimAt(0, -2); });
    await page.waitForFunction(() => {
      const g = window.__game, p = g.player;
      const k = window.__ls || { x: p.position.x, z: p.position.z, y: g.camera.position.y, yaw: p.camYaw };
      const still = Math.abs(k.x - p.position.x) < 0.002 && Math.abs(k.z - p.position.z) < 0.002
        && Math.abs(k.y - g.camera.position.y) < 0.005 && Math.abs((k.yaw ?? 0) - (p.camYaw ?? 0)) < 0.0005;
      window.__ls = { x: p.position.x, z: p.position.z, y: g.camera.position.y, yaw: p.camYaw };
      return still;
    }, undefined, { timeout: 60000, polling: 200 }).catch(() => null);

    const state = () => page.evaluate(() => {
      const g = window.__game;
      const chain = (o) => { let n = o; while (n) { if (!n.visible) return false; n = n.parent; } return true; };
      let vis = 0; g.scene.traverse((o) => { if (o.isLight && chain(o)) vis++; });
      const l = g.scene.getObjectByName('vfx.levelup.light');
      return { lights_counted: vis, gold_counted: l && chain(l) ? 1 : 0,
        draws: g.renderer.info.render.calls, programs: g.renderer.info.programs.length };
    });

    const burst = () => page.evaluate(() => new Promise((res) => {
      const g = window.__game;
      const dts = []; let last = performance.now(); const t0 = last; let peak = 0, progs = 0;
      g.bus.emit('levelup', { level: (g.combat.level ?? 1) + 1 });
      const tick = () => {
        const now = performance.now(); const dt = now - last; last = now;
        dts.push(+dt.toFixed(1)); peak = Math.max(peak, dt); progs = g.renderer.info.programs.length;
        if (now - t0 < 1500) requestAnimationFrame(tick);
        else res({ frames: dts.length, worstFrameMs: +peak.toFixed(1), programsSeen: progs });
      };
      requestAnimationFrame(tick);
    }));

    const rest1 = await state();
    const burst1 = await burst();
    await page.waitForTimeout(4000);           // let the 2.3 s effect expire
    const rest2 = await state();
    const burst2 = await burst();
    await page.waitForTimeout(4000);
    const rest3 = await state();

    console.log(JSON.stringify({ tag: TAG, url, servedBundle, build: await page.evaluate(() => window.__northshire.build), rest1, burst1, rest2, burst2, rest3, errors }, null, 1));
  } finally { await browser.close(); }
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
