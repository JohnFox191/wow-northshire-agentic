#!/usr/bin/env node
/**
 * r3mine_matfind.cjs — names the material under a screen rectangle by hiding one material at a
 * time in a FIXED framing and measuring what the rectangle loses. The mine's meshes are merged per
 * material, so object names cannot localise a stray surface; this can.
 *
 *   node tools/r3mine_matfind.cjs --url http://127.0.0.1:4315/ --x 6.6 --z -105.5 --fx 8.4 --fz -113 \
 *        --rect 240,240,70,280
 */
const fs = require('fs');
const path = require('path');
const { launchBrowser } = require('./lib/browser.cjs');
const args = {};
for (let i = 2; i < process.argv.length; i++) { const a = process.argv[i]; if (a.startsWith('--')) { const k = a.slice(2); args[k] = process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[++i] : true; } }
const URL0 = args.url || 'http://127.0.0.1:4315/';
const X = +args.x, Z = +args.z, FX = +args.fx, FZ = +args.fz;
const [RX, RY, RW, RH] = (args.rect || '240,240,70,280').split(',').map(Number);
const OUT = args.out || '/tmp/opencode/matfind';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync(OUT, { recursive: true });
(async () => {
  const { browser, page } = await launchBrowser({ outDir: OUT, log: () => {} });
  await page.goto(URL0, { waitUntil: 'load' });
  await page.waitForSelector('.boot-go', { timeout: 40000 });
  const b = await page.$('.boot-go'); if (b) await b.click();
  await page.waitForFunction(() => window.__game && window.__game.world, null, { timeout: 30000 });
  await sleep(2500);
  await page.evaluate((a) => window.__WOW_DEBUG__.teleport(a.x, a.z, { face: [a.fx, a.fz] }), { x: X, z: Z, fx: FX, fz: FZ });
  await sleep(4000);
  const mats = await page.evaluate(() => {
    const g = window.__game, list = [], index = new Map();
    g.scene.traverse((o) => {
      if (!o.isMesh || !o.material || Array.isArray(o.material)) return;
      let i = index.get(o.material.uuid);
      if (i === undefined) {
        const m = o.material;
        i = list.length;
        list.push({ hex: m.color ? m.color.getHexString() : null, op: m.opacity, transparent: !!m.transparent,
          map: m.map && m.map.image ? `${m.map.image.width}x${m.map.image.height}` : null, side: m.side, flat: !!m.flatShading });
        index.set(o.material.uuid, i);
      }
      o.userData.__mf = i;
    });
    window.__mfIndex = list.length;
    return list;
  });
  const clip = { x: RX, y: RY, width: RW, height: RH };
  fs.writeFileSync(path.join(OUT, 'baseline.png'), await page.screenshot({ type: 'png', clip }));
  for (let i = 0; i < mats.length; i++) {
    await page.evaluate((idx) => { window.__game.scene.traverse((o) => { if (o.isMesh && o.userData.__mf === idx) o.visible = false; }); }, i);
    await sleep(120);
    fs.writeFileSync(path.join(OUT, `m${String(i).padStart(2, '0')}.png`), await page.screenshot({ type: 'png', clip }));
    await page.evaluate((idx) => { window.__game.scene.traverse((o) => { if (o.isMesh && o.userData.__mf === idx) o.visible = true; }); }, i);
    await sleep(60);
  }
  console.log(JSON.stringify(mats, null, 0).replace(/},{/g, '},\n{'));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
