'use strict';
/* one-shot camera/aim diagnostic for the corpse-click harness */
const { spawn } = require('child_process');
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const URL = process.argv[2] || 'http://127.0.0.1:4405/?nosave=1';

(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('PAGEERROR', String(e).split('\n')[0]));
  await page.goto(URL, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction('!!window.__game && !!window.__WOW_DEBUG__', null, { timeout: 60000 });
  await page.evaluate(() => document.getElementById('boot-card').click());
  await page.waitForFunction('window.__WOW_DEBUG__.state().phase === "play"', null, { timeout: 30000 });
  await sleep(2500);
  console.log('fps', await page.evaluate(() => window.__game.quality.fps));
  const out = await page.evaluate(() => {
    const g = window.__game, D = window.__WOW_DEBUG__;
    const m = g.enemies.mobs.find((x) => x.alive && x.kind === 'kobold_vermin');
    g.enemies.kill(m, true);
    D.teleport(m.pos.x + 2.9, m.pos.z, { face: [m.pos.x, m.pos.z], seat: true });
    const P = g.player, cam = g.camera;
    return {
      mob: { id: m.id, x: m.pos.x, y: m.pos.y, z: m.pos.z, alive: m.alive },
      player: { x: P.position.x, y: P.position.y, z: P.position.z, yaw: P.yaw },
      camPrivate: (() => { const c = P; return { camYaw: c.camYaw, camPitch: c.camPitch, camDist: c.camDist }; })(),
      camPos: { x: cam.position.x, y: cam.position.y, z: cam.position.z },
    };
  }).catch((e) => ({ err: String(e) }));
  console.log('immediately after teleport:', JSON.stringify(out, null, 1));
  for (const wait of [300, 800, 2000, 4000]) {
    await sleep(wait);
    const s = await page.evaluate(() => {
      const g = window.__game, D = window.__WOW_DEBUG__;
      const m = g.enemies.mobs.find((x) => !x.alive && !x.vanished);
      const p = g.player, c = g.camera;
      const eye = { x: p.position.x, y: p.position.y + 1.55, z: p.position.z };
      const fv = { x: eye.x - c.position.x, y: eye.y - c.position.y, z: eye.z - c.position.z };
      const fl = Math.hypot(fv.x, fv.y, fv.z) || 1;
      const dir = { x: fv.x / fl, y: fv.y / fl, z: fv.z / fl };
      const sp = D.screenPos(m.pos.x, m.pos.y + 0.15, m.pos.z);
      sp.onScreen = !!(sp.inFront && sp.x > 30 && sp.x < window.innerWidth - 30 && sp.y > 30 && sp.y < window.innerHeight - 150);
      const toCorpse = Math.atan2(m.pos.x - p.position.x, m.pos.z - p.position.z);
      return {
        id: m.id, fps: g.quality.fps,
        cam: { x: +c.position.x.toFixed(2), y: +c.position.y.toFixed(2), z: +c.position.z.toFixed(2) },
        camYaw: +p.camYaw.toFixed(3), wantYaw: +toCorpse.toFixed(3), yaw: +p.yaw.toFixed(3),
        dir: { x: +dir.x.toFixed(2), y: +dir.y.toFixed(2), z: +dir.z.toFixed(2) },
        sp: { x: Math.round(sp.x), y: Math.round(sp.y), onScreen: sp.onScreen, inFront: sp.inFront },
        corp: { x: +m.pos.x.toFixed(2), y: +m.pos.y.toFixed(2), z: +m.pos.z.toFixed(2) },
        pl: { x: +p.position.x.toFixed(2), y: +p.position.y.toFixed(2), z: +p.position.z.toFixed(2) },
        dist: +Math.hypot(p.position.x - m.pos.x, p.position.z - m.pos.z).toFixed(2),
        interior: g.world ? g.world.interiorKindAt(p.position.x, p.position.y + 1.55, p.position.z) : -1,
      };
    });
    console.log(`t+${wait}:`, JSON.stringify(s));
  }
  await page.screenshot({ path: 'playtests/round3/fix-loot-quests-mine/_aim_debug.jpg', type: 'jpeg', quality: 85 });
  await browser.close();
})();
