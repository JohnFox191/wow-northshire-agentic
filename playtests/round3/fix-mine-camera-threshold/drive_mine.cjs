// fix-mine-camera-threshold lane driver: Echo Ridge threshold before/after.
// usage: node drive_mine.cjs <url> <outDir> <tag>
'use strict';
const fs = require('fs');
const path = require('path');
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');

const URL = process.argv[2];
const OUT = process.argv[3];
const TAG = process.argv[4] || 'shot';
fs.mkdirSync(OUT, { recursive: true });

// portal plane z = -96.2 (Mine.ts PORTAL_Z); these poses bracket the crossing
const POSES = [
  ['T1_mouth', 8, -96.6],
  ['T2_in1', 8, -97.6],
  ['T3_in2', 8, -99],
  ['T4_in4', 8, -100.5],
  ['T5_deep', 8, -104],
];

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

  const probe = () => page.evaluate(() => {
    const g = window.__game, w = g.world, s = window.__WOW_DEBUG__.state();
    const p = s.player, c = s.camera;
    return {
      pz: +p.z.toFixed(2), py: +p.y.toFixed(2),
      cx: +c.x.toFixed(2), cy: +c.y.toFixed(2), cz: +c.z.toFixed(2),
      camInRoom: w.interiorAt(c.x, c.y, c.z) !== null,
      camInHill: !!w.mineHillAt && w.mineHillAt(c.x, c.y, c.z),
      playerKind: w.interiorKindAt(p.x, p.y + 1.55, p.z),
    };
  });

  const views = [];
  for (const [label, px, pz] of POSES) {
    await tele(px, pz, 8, -110);                  // face down the drift
    await page.waitForTimeout(3800);
    const t = await probe();
    views.push({ label, ...t });
    await page.screenshot({ path: path.join(OUT, `${TAG}_${label}.jpg`), type: 'jpeg', quality: 90 });
  }

  // ---- walk-in video + buried-window telemetry: real W-key crossing, poll the
  // camera's own containment every ~250 ms (game state, not pixels).
  const session = await ctxb.newCDPSession(page);
  const dir = path.join(OUT, 'frames');
  fs.mkdirSync(dir, { recursive: true });
  let fIdx = 0;
  session.on('Page.screencastFrame', async ({ data, sessionId }) => {
    fs.writeFileSync(path.join(dir, `f${String(++fIdx).padStart(4, '0')}.jpg`), Buffer.from(data, 'base64'));
    try { await session.send('Page.screencastFrameAck', { sessionId }); } catch {}
  });
  await session.send('Page.startScreencast', { format: 'jpeg', quality: 70, maxWidth: 1280, maxHeight: 720, everyNthFrame: 1 });
  await tele(8, -88, 8, -100);                    // apron, facing the portal
  await page.waitForTimeout(1500);
  await page.keyboard.down('w');
  const samples = [];
  const t0 = Date.now();
  for (let i = 0; i < 60; i++) {                  // ~20 s of walking + polling
    await page.waitForTimeout(330);
    samples.push({ ms: Date.now() - t0, ...(await probe()) });
    if (i === 30) { samples.push({ mark: 'aim-hold' }); await page.evaluate(() => window.__WOW_DEBUG__.aimAt(8, window.__game.player.position.z - 14)); }
  }
  await page.keyboard.up('w');
  await page.waitForTimeout(1000);
  await session.send('Page.stopScreencast');
  await page.screenshot({ path: path.join(OUT, `${TAG}_M_after_walkin.jpg`), type: 'jpeg', quality: 90 });

  // buried window = player is in a kind-2 interior AND the camera is NOT in room air
  let buriedMs = 0, firstCross = null, lastBuried = null;
  for (const s of samples) {
    if (s.mark) continue;
    if (s.playerKind === 2 && firstCross === null) firstCross = s.ms;
    if (s.playerKind === 2 && !s.camInRoom) { buriedMs += 330; lastBuried = s.ms; }
  }
  await browser.close();
  fs.writeFileSync(path.join(OUT, `${TAG}_mine_telemetry.json`),
    JSON.stringify({ url: URL, views, buriedMs, firstCrossMs: firstCross, lastBuriedMs: lastBuried,
      samples, frames: fIdx, errors }, null, 1));
  console.log(JSON.stringify({ ok: true, tag: TAG, buriedMs, firstCrossMs: firstCross, frames: fIdx, errors: errors.length }));
})().catch((e) => { console.error('DRIVER FAIL', e); process.exit(1); });
