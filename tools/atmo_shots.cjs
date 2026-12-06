#!/usr/bin/env node
'use strict';
/*
 * atmo_shots.cjs — world-atmosphere-water lane: SAME-CAMERA before/after shots.
 *
 * Every view teleports the player, writes the avatar's own spring-camera fields
 * (camYaw/camPitch/camDist — the same structural cast __WOW_DEBUG__ uses), waits a fixed
 * settle time, and writes a full 1280x720 JPEG. The resulting camera position is read back
 * into telemetry.json so a before/after pair can be PROVED to share a camera, not merely
 * claim it. The served bundle name is asserted out of the returned HTML before anything is
 * measured: a 200 proves a port answers, not that it serves this checkout's artifact.
 *
 * usage: node tools/atmo_shots.cjs <url> <outDir> [viewFilterSubstr]
 */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright-core');

// label,             player x,  z,     face x, face z, pitch, dist, hour(null = shipped pose)
const VIEWS = [
  // The SHIPPED boot pose is the fixed golden keyframe: setTimeOfDay(0.22) is a snapshot of
  // the construction lights (World.ts), i.e. hour 5.28 reproduces what a player sees on boot.
  ['00_valley_boot_pose', -12, 52, 0, 0, 0.28, 8.2, 5.28],
  ['01_valley_midday_abbey', -12, 52, 0, 0, 0.28, 8.2, 12.0],
  ['02_farm_path_midday', -44, 34, -72, 42, 0.30, 8.2, 12.0],
  ['03_east_road_midday', 24, 2, 60, -4, 0.28, 8.2, 12.0],
  ['04_mine_road_midday', 2, -50, 8, -90, 0.28, 8.2, 12.0],
  ['05_camp_dusk', 9.5, -79, 9.5, -88, 0.26, 7.5, 19.6],
  ['06_campB_dusk', 30, -71, 30, -80, 0.26, 7.5, 19.6],
  ['10_water_close', 38.5, 18, 48, 20, 0.55, 3.2, 12.0],
  ['11_water_mid_bridge', 36, -9, 50, 14, 0.35, 7.0, 12.0],
  ['12_falls_close', 31, -113, 31, -128, 0.28, 6.5, 12.0],
  ['13_falls_wide', 24, -104, 32, -126, 0.28, 8.0, 12.0],
  ['20_ridge_east_vineyard', 78, 56, 130, 30, 0.30, 8.0, 12.0],
  ['21_ridge_east_road', 96, 56, 140, 44, 0.30, 8.0, 12.0],
  ['22_ridge_south', 16, 88, 60, 122, 0.30, 8.0, 12.0],
  ['23_ridge_north_mine', 2, -60, 10, -100, 0.28, 8.0, 12.0],
  ['24_ridge_west', -72, 42, -140, 30, 0.30, 8.0, 12.0],
  // Grounding-audit crop zooms (round 3, sub-task D). 30 looks down a vineyard row at eye
  // height — the vine cards stood a full metre off the soil before the fix. 31 stands beside a
  // dressing bush (26.2,10.2 — the worst measured bush floater, gap 1.80 m) on the east road.
  ['30_crop_vineyard_row', 70, 50, 86, 54, 0.08, 3.4, 12.0],
  ['31_crop_bush_east_road', 22.5, 13.5, 26.2, 10.2, 0.16, 2.6, 12.0],
];

const SETTLE_MS = 3800;

(async () => {
  const url = (process.argv[2] || 'http://127.0.0.1:4179/').replace(/\/$/, '') + '/';
  const out = process.argv[3] || '/tmp/opencode/atmo_shots';
  const filt = process.argv[4] || '';
  const views = VIEWS.filter((v) => !filt || v[0].includes(filt));
  fs.mkdirSync(out, { recursive: true });

  // ---- 1. prove the server is serving THIS artifact before measuring anything
  const wantJs = (fs.readFileSync(path.join(process.cwd(), 'dist/index.html'), 'utf8')
    .match(/assets\/index-[A-Za-z0-9_-]+\.js/) || [null])[0];
  const res = await fetch(url);
  const html = await res.text();
  const servedJs = (html.match(/assets\/index-[A-Za-z0-9_-]+\.js/) || [null])[0];
  if (!wantJs || servedJs !== wantJs) {
    console.error(`ARTIFACT MISMATCH: serving ${url} → ${servedJs}, dist/index.html says ${wantJs}`);
    process.exit(1);
  }
  console.log(`served bundle = ${servedJs} (matches dist/index.html)`);

  const browser = await chromium.launch({
    executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  // OPS (round 3 host hygiene): never leak a browser - if anything below throws, the chromium
  // process tree still goes down with this process instead of haunting the host.
  const __killBrowser = () => { try { browser.process()?.kill('SIGKILL'); } catch { /* already gone */ } };
  process.on('exit', __killBrowser); process.on('SIGINT', __killBrowser); process.on('SIGTERM', __killBrowser);
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('requestfailed', (r) => errors.push('reqfail ' + r.url()));
  await page.goto(url + '?nosave=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof window.__WOW_DEBUG__?.teleport === 'function', null, { timeout: 180000 });
  await page.waitForTimeout(2500);
  await page.mouse.click(640, 360);
  await page.waitForTimeout(1200);
  const build = await page.evaluate(() => (window.__northshire && window.__northshire.build) || 'unknown');
  console.log(`page build sha = ${build}`);

  const shots = [];
  for (const [label, px, pz, fx, fz, pitch, dist, hour] of views) {
    await page.evaluate(([px, pz, fx, fz, pitch, dist, hour]) => {
      if (hour != null) window.__WOW_DEBUG__.gm.setTimeOfDay(hour);
      window.__WOW_DEBUG__.teleport(px, pz, { face: [fx, fz] });
      const p = window.__game.player;
      const cam = p;                      // same structural cast __WOW_DEBUG__ uses
      cam.camYaw = Math.atan2(fx - px, fz - pz);
      cam.camPitch = pitch;
      cam.camDist = dist;
    }, [px, pz, fx, fz, pitch, dist, hour]);
    await page.waitForTimeout(SETTLE_MS);
    const st = await page.evaluate(() => {
      const s = window.__WOW_DEBUG__.state();
      return { player: s.player, camera: s.camera, fps: s.fps };
    });
    const file = path.join(out, `${label}.jpg`);
    await page.screenshot({ path: file, type: 'jpeg', quality: 90 });
    shots.push({ label, hour, player: st.player && { x: +st.player.x.toFixed(2), y: +(st.player.y || 0).toFixed(2), z: +st.player.z.toFixed(2) }, camera: st.camera, fps: st.fps });
    console.log(`${label}: cam ${st.camera.x.toFixed(2)},${st.camera.y.toFixed(2)},${st.camera.z.toFixed(2)} fps ${st.fps}`);
  }
  await browser.close();
  fs.writeFileSync(path.join(out, 'telemetry.json'), JSON.stringify({ url, servedJs, pageBuild: build, views: shots, errors }, null, 1));
  console.log(JSON.stringify({ ok: true, shots: shots.length, errors: errors.length }, null, 1));
  if (errors.length) process.exitCode = 2;
})().catch((e) => { console.error('SHOTS FAIL', e); process.exit(1); });
