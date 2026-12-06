#!/usr/bin/env node
'use strict';
/*
 * atmo_video.cjs — W1 (round 3) motion evidence: the warm campfire LIGHT POOLS and the sunlit
 * road. One continuous CDP screencast, three phases:
 *   1. dusk, camera locked on the mine-entrance campfire — the ember pool and halo flicker on
 *      their own (nothing else in frame moves, so any change inside the pool IS the fix);
 *   2. real W input walking into the pool, so the pool is shown to be light on the ground rather
 *      than a billboard that ignores the terrain;
 *   3. midday, real W input running down the mine road — the dirt track reads as warm earth
 *      against sunlit grass instead of a grey smear.
 * Frames are JPEG; encode with ffmpeg at the REAL computed fps (video_meta.json), which also
 * carries the host load so the frame rate is quotable (OPS round 3: load-stamp your numbers).
 *
 *   NODE_PATH=/usr/local/lib/node_modules node tools/atmo_video.cjs <url> <outDir>
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const { chromium } = require('playwright-core');

const URL0 = (process.argv[2] || 'http://127.0.0.1:4179/').replace(/\/$/, '') + '/';
const OUT = process.argv[3] || 'playtests/round3/world-atmosphere-water/atmo_motion';
const FRAMES = path.join(OUT, 'frames');
const MAX_FRAMES = 150;
const MAX_MS = 120000;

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
  try {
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

    // prove the artifact being recorded is the artifact that was built
    const served = await page.evaluate(() => {
      const m = performance.getEntriesByType('resource').find((r) => /assets\/index-.*\.js/.test(r.name));
      return m ? m.name.split('/').pop() : null;
    });
    const build = await page.evaluate(() => (window.__northshire && window.__northshire.build) || 'unknown');
    console.log(`serving ${URL0} bundle=${served} build=${build}`);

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
    await session.send('Page.startScreencast', { format: 'jpeg', quality: 74, maxWidth: 1280, maxHeight: 720, everyNthFrame: 2 });

    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const phase = async (ms) => { const end = Date.now() + ms; while (Date.now() < end && frames.length < MAX_FRAMES && Date.now() - t0 < MAX_MS) await sleep(150); };
    const setPose = (hour, px, pz, fx, fz, pitch, dist) => page.evaluate(([hour, px, pz, fx, fz, pitch, dist]) => {
      window.__WOW_DEBUG__.gm.setTimeOfDay(hour);
      window.__WOW_DEBUG__.teleport(px, pz, { face: [fx, fz] });
      const p = window.__game.player;
      p.camYaw = Math.atan2(fx - px, fz - pz); p.camPitch = pitch; p.camDist = dist;
    }, [hour, px, pz, fx, fz, pitch, dist]);

    // 1 — dusk on the kobold campfire: pool + halo flicker with the camera locked
    await setPose(19.6, 9.5, -79, 9.5, -87, 0.30, 6.4);
    await phase(7000);
    // 2 — walk into the pool with real input (the pool must stay welded to the ground)
    await page.keyboard.down('w');
    await phase(5000);
    await page.keyboard.up('w');
    await phase(2500);
    // 3 — midday run down the mine road
    await setPose(12.0, 2, -34, 6, -60, 0.26, 8.0);
    await phase(1500);
    await page.keyboard.down('w');
    await phase(9000);
    await page.keyboard.up('w');
    await phase(1500);

    done = true;
    await session.send('Page.stopScreencast');
    const n = frames.length;
    const spanS = n > 1 ? frames[n - 1].t - frames[0].t : 1;
    const fpsEncode = Math.max(3, Math.min(20, Math.round((n / spanS) * 10) / 10));
    const st = await page.evaluate(() => { const s = window.__WOW_DEBUG__.state(); return { player: s.player, fps: s.fps }; });
    const load = os.loadavg().map((v) => +v.toFixed(1));
    fs.writeFileSync(path.join(OUT, 'video_meta.json'), JSON.stringify({
      url: URL0, servedBundle: served, pageBuild: build, frames: n,
      spanSeconds: +spanS.toFixed(2), fpsEncode, endPlayer: st.player && { x: st.player.x, z: st.player.z },
      endFps: st.fps, hostLoadavg1_5_15: load, hostCores: os.cpus().length, errors,
    }, null, 1));
    console.log(JSON.stringify({ frames: n, spanSeconds: +spanS.toFixed(2), fpsEncode, endPlayer: st.player, endFps: st.fps, loadavg: load, errors: errors.length }));
  } finally {
    await browser.close().catch(() => { /* already down */ });
  }
})().catch((e) => { console.error('ATMO VIDEO FAIL', e); process.exit(1); });
