// fix-camera-collision-ui lane: wall-route beside-walk shots + motion video
// (sign slam approach → gate passage → stair descent, plus the camp plate pack).
// usage: node drive_motion.cjs <url> <outDir> <tag>
'use strict';
const fs = require('fs');
const path = require('path');
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');

const URL = process.argv[2];
const OUT = process.argv[3];
const TAG = process.argv[4] || 'motion';
fs.mkdirSync(OUT, { recursive: true });

(async () => {
  const browser = await chromium.launch({
    executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  const ctxb = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctxb.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.waitForTimeout(3500);
  await page.mouse.click(640, 360);
  await page.waitForTimeout(1500);

  const tele = async (x, z, ax, az) => page.evaluate(([x, z, ax, az]) => {
    window.__WOW_DEBUG__.teleport(x, z);
    window.__WOW_DEBUG__.aimAt(ax, az);
  }, [x, z, ax, az]);

  // beside-the-wall route shots (the band itself is now solid — the lane is the deck edge)
  const VIEWS = [
    ['B2_wall_e_side', 19.2, 2, 19.2, -10],
    ['B2_wall_w_side', -19.2, 12, -19.2, 22],
    ['B2_parapet_side', -9, 24.4, -9, 20],
    ['B2_stair_walk', 0, 25.0, 0, 29],
  ];
  const views = [];
  for (const [label, px, pz, ax, az] of VIEWS) {
    await tele(px, pz, ax, az);
    await page.waitForTimeout(3600);
    const p = await page.evaluate(() => { const s = window.__WOW_DEBUG__.player(); return { px: +s.x.toFixed(2), pz: +s.z.toFixed(2), py: +s.y.toFixed(2) }; });
    views.push({ label, ...p });
    await page.screenshot({ path: path.join(OUT, `${TAG}_${label}.jpg`), type: 'jpeg', quality: 90 });
  }

  // ---- motion video: real key-driven walk, gate approach → passage → plaza (sign slam
  // corridor) → turn south → stair descent. Driven with held W + occasional re-aim.
  const session = await ctxb.newCDPSession(page);
  const dir = path.join(OUT, 'frames');
  fs.mkdirSync(dir, { recursive: true });
  let fIdx = 0; const t0 = Date.now(); const stamps = [];
  session.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
    fs.writeFileSync(path.join(dir, `f${String(++fIdx).padStart(4, '0')}.jpg`), Buffer.from(data, 'base64'));
    stamps.push(metadata.timestamp);
    try { await session.send('Page.screencastFrameAck', { sessionId }); } catch {}
  });
  await session.send('Page.startScreencast', { format: 'jpeg', quality: 70, maxWidth: 1280, maxHeight: 720, everyNthFrame: 1 });

  await tele(0, 40, 0, 28);                       // road south of the gate, facing the arch
  await page.keyboard.down('w');
  for (let i = 0; i < 10; i++) {                  // ~14 s walk north through the gate onto the plaza
    await page.waitForTimeout(1400);
    if (i % 3 === 2) await page.evaluate(() => window.__WOW_DEBUG__.aimAt(0, window.__game.player.position.z - 12));
  }
  await page.keyboard.up('w');
  await page.waitForTimeout(1200);
  await tele(0, 21, 0, 16);                       // hold the classic slam pose so the video shows it resolved
  await page.waitForTimeout(3000);
  await tele(0, 24, 0, 30);                       // about-face, walk back down through the gate
  await page.keyboard.down('w');
  for (let i = 0; i < 5; i++) {
    await page.waitForTimeout(1400);
    if (i % 3 === 2) await page.evaluate(() => window.__WOW_DEBUG__.aimAt(0, window.__game.player.position.z + 12));
  }
  await page.keyboard.up('w');
  await page.waitForTimeout(1000);
  await session.send('Page.stopScreencast');
  await page.screenshot({ path: path.join(OUT, `${TAG}_M_after_walk.jpg`), type: 'jpeg', quality: 90 });
  const fin = await page.evaluate(() => { const s = window.__WOW_DEBUG__.player(); return { px: +s.x.toFixed(2), pz: +s.z.toFixed(2), py: +s.y.toFixed(2) }; });

  await browser.close();
  const secs = (Date.now() - t0) / 1000;
  fs.writeFileSync(path.join(OUT, `${TAG}_motion_telemetry.json`),
    JSON.stringify({ url: URL, views, fin, frames: fIdx, wallSecs: +secs.toFixed(1), errors }, null, 1));
  console.log(JSON.stringify({ ok: true, frames: fIdx, secs: +secs.toFixed(1), fin, errors: errors.length }, null, 1));
})().catch((e) => { console.error('DRIVER FAIL', e); process.exit(1); });
