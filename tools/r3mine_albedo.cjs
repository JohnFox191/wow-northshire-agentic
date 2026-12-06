#!/usr/bin/env node
/**
 * r3mine_albedo.cjs — isolated A/B of the mine rock albedo in ONE page.
 *
 * The atmosphere lane measured caveRockTexture's albedoMean at 0.236 with a cool #a9bccf tint on
 * the seam. Mine.ts now multiplies the map by a warm gain instead. To answer "does the drift
 * actually read lit" without the geometry/position confound, this frames the SAME camera once and
 * takes two shots: shipped material, then the same material's colour forced back to the old
 * plain white (1,1,1) — the exact value it shipped with. Mean luminance of the wall/floor band is
 * measured with ImageMagick by the caller.
 *
 *   node tools/r3mine_albedo.cjs --url http://127.0.0.1:4314/ --dir playtests/.../mine
 */
const path = require('path');
const { launchBrowser, shot } = require('./lib/browser.cjs');
const args = {};
for (let i = 2; i < process.argv.length; i++) { const a = process.argv[i]; if (a.startsWith('--')) { const k = a.slice(2); args[k] = process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[++i] : true; } }
const URL0 = args.url || 'http://127.0.0.1:4314/';
const DIR = args.dir || '.';
const log = console.log;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const { browser, page } = await launchBrowser({ outDir: DIR, log: console.log });
  await page.goto(URL0, { waitUntil: 'load' });
  await page.waitForSelector('.boot-go', { timeout: 40000 });
  const b = await page.$('.boot-go'); if (b) await b.click();
  await page.waitForFunction(() => window.__game && window.__game.world, null, { timeout: 30000 });
  await sleep(2500);
  // stand in the middle of the drift, look down it: walls + props + rails in frame
  await page.evaluate(() => window.__WOW_DEBUG__.teleport(6.6, -105.5, { face: [8.4, -113] }));
  await sleep(3500);
  // the gain must be present in the SHIPPED artifact, not just in source
  const found = await page.evaluate(() => {
    const out = [];
    window.__game.scene.traverse((o) => {
      const m = o.material;
      if (!m || !m.isMeshLambertMaterial || !m.color) return;
      if (m.color.r > 1.2) out.push({ r: +m.color.r.toFixed(3), g: +m.color.g.toFixed(3), b: +m.color.b.toFixed(3), map: !!m.map, meshes: (o.name || 'mesh') });
    });
    window.__gainMats = [...new Set(out.map((x) => JSON.stringify(x)))];
    return out;
  });
  const uniq = [...new Map(found.map((f) => [JSON.stringify(f), f])).values()];
  console.log(`gain materials live in the served bundle: ${JSON.stringify(uniq)} (${found.length} meshes)`);
  const settle = async () => { await sleep(1400); };
  await settle();
  await shot(page, DIR, 'after_05_drift_albedo_warm.jpg', { log, quality: 92 });
  const before = await page.evaluate(() => {
    const saved = [];
    window.__game.scene.traverse((o) => { const m = o.material; if (m && m.isMeshLambertMaterial && m.color && m.color.r > 1.2) { saved.push([m, m.color.r, m.color.g, m.color.b]); m.color.setRGB(1, 1, 1); } });
    window.__savedMats = saved;
    return saved.length;
  });
  await settle();
  await shot(page, DIR, 'after_06_drift_albedo_oldwhite.jpg', { log, quality: 92 });
  await page.evaluate(() => { for (const [m, r, g, b] of window.__savedMats) m.color.setRGB(r, g, b); });
  console.log(`reverted ${before} materials to plain white (1,1,1) for the second frame, then restored`);
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
