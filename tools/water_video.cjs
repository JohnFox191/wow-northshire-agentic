#!/usr/bin/env node
'use strict';
/*
 * water_video.cjs — B8 / WATERFALL evidence (round 3).
 * ONE continuous CDP screencast proving the river and the falls actually MOVE:
 * the player stands at the river (surface ripples scroll under a stationary camera),
 * walks north to the falls with real W input, and stands facing the rushing sheets.
 * Encode separately with ffmpeg at the REAL computed frame rate (meta.json).
 *
 *   NODE_PATH=/usr/local/lib/node_modules node tools/water_video.cjs <url> <outDir>
 */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright-core');

const URL0 = (process.argv[2] || 'http://127.0.0.1:4185/').replace(/\/$/, '') + '/';
const OUT = process.argv[3] || 'playtests/round3/world-atmosphere-water/after_water';
const FRAMES = path.join(OUT, 'frames');
const MAX_FRAMES = 66;
const MAX_MS = 95000;

(async () => {
  fs.mkdirSync(FRAMES, { recursive: true });
  const browser = await chromium.launch({
    executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  // OPS (round 3 host hygiene): never leak a browser - if anything below throws, the chromium
  // process tree still goes down with this process instead of haunting the host.
  const __killBrowser = () => { try { browser.process()?.kill('SIGKILL'); } catch { /* already gone */ } };
  process.on('exit', __killBrowser); process.on('SIGINT', __killBrowser); process.on('SIGTERM', __killBrowser);
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(URL0 + '?nosave=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof window.__WOW_DEBUG__?.teleport === 'function', null, { timeout: 180000 });
  await page.waitForTimeout(2500);
  await page.mouse.click(640, 360);
  await page.waitForTimeout(1500);

  const session = await ctx.newCDPSession(page);
  const frames = [];
  let done = false, fIdx = 0;
  const t0 = Date.now();
  session.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
    if (!done && frames.length < MAX_FRAMES && Date.now() - t0 < MAX_MS) {
      const f = path.join(FRAMES, `f${String(++fIdx).padStart(4, '0')}.jpg`);
      fs.writeFileSync(f, Buffer.from(data, 'base64'));
      frames.push({ file: f, t: metadata.timestamp });
    }
    try { await session.send('Page.screencastFrameAck', { sessionId }); } catch { /* closed */ }
  });
  await session.send('Page.startScreencast', { format: 'jpeg', quality: 70, maxWidth: 1280, maxHeight: 720, everyNthFrame: 3 });

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const phase = async (ms) => { const end = Date.now() + ms; while (Date.now() < end && frames.length < MAX_FRAMES && Date.now() - t0 < MAX_MS) await sleep(200); };
  const setPose = (px, pz, fx, fz, pitch, dist) => page.evaluate(([px, pz, fx, fz, pitch, dist]) => {
    window.__WOW_DEBUG__.gm.setTimeOfDay(12.0);
    window.__WOW_DEBUG__.teleport(px, pz, { face: [fx, fz] });
    const p = window.__game.player;
    p.camYaw = Math.atan2(fx - px, fz - pz); p.camPitch = pitch; p.camDist = dist;
  }, [px, pz, fx, fz, pitch, dist]);

  // 1) stand at the river, camera still — the water must move on its own
  await setPose(38.5, 18, 47, 20, 0.5, 3.4);
  await phase(5500);
  // 2) real W input: walk north through the gorge mouth toward the falls
  await setPose(30.5, -111, 31, -127, 0.1, 7.0);
  await phase(2000);
  await page.keyboard.down('w');
  await phase(6500);
  await page.keyboard.up('w');
  // 3) at the pool, tilt up onto the falling sheets and stand — sheets/foam/mist churn
  await page.evaluate(() => { const p = window.__game.player; p.camPitch = -0.34; p.camDist = 8.2; });
  await phase(20000);

  done = true;
  await session.send('Page.stopScreencast');
  const n = frames.length;
  const spanS = n > 1 ? frames[n - 1].t - frames[0].t : 1;
  const fpsEncode = Math.max(3, Math.min(20, Math.round((n / spanS) * 10) / 10));
  const st = await page.evaluate(() => { const s = window.__WOW_DEBUG__.state(); return { player: s.player, fps: s.fps }; });
  fs.writeFileSync(path.join(OUT, 'video_meta.json'), JSON.stringify({
    url: URL0, frames: n, spanSeconds: +spanS.toFixed(2), fpsEncode,
    endPlayer: st.player && { x: st.player.x, z: st.player.z }, endFps: st.fps, errors,
  }, null, 1));
  console.log(JSON.stringify({ frames: n, spanSeconds: +spanS.toFixed(2), fpsEncode, endPlayer: st.player, endFps: st.fps, errors: errors.length }));
  await browser.close();
  if (errors.length) process.exitCode = 2;
})().catch((e) => { console.error('WATER VIDEO FAIL', e); process.exit(1); });
