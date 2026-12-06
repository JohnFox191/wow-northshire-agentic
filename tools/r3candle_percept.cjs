#!/usr/bin/env node
/**
 * r3candle_percept.cjs — at what distance does a kobold's candle light stop being perceptible?
 *
 * The candle pool's new ceiling (Enemy.ts CANDLE_LIGHT_RANGE = 46 m, borrowed from CampGlow's campfire
 * pools) is a claim about what a player can SEE, and a claim about perception has to be measured as
 * one. So this puts one candle-holding kobold at a series of distances, holds its own light forced ON
 * and then forced OFF (re-asserted every animation frame, because the game's own 0.5 s reassignment
 * would otherwise win the race), shoots the identical framing both times, and reports the projected
 * crop so the pixel difference can be computed outside the browser. A distance where ON and OFF differ
 * by nothing is a distance where the gate cannot darken anything a player would notice; a distance
 * where they differ is inside the radius, and the radius is then wrong.
 *
 *   node tools/r3candle_percept.cjs --url http://127.0.0.1:4583/ --dist dist --sha <sha> \
 *        --dir playtests/round3/fix-loot-quests-mine/candle_percept --label gated
 * then:  python3 tools/r3candle_rmse.py <dir>/manifest_<label>.json   (ImageMagick RMSE per pair)
 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { launchBrowser, webglProbe } = require('./lib/browser.cjs');

const argv = {};
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (!a.startsWith('--')) continue;
  const k = a.slice(2), eq = k.indexOf('=');
  if (eq >= 0) argv[k.slice(0, eq)] = k.slice(eq + 1);
  else { const nx = process.argv[i + 1]; if (nx !== undefined && !nx.startsWith('--')) { argv[k] = nx; i++; } else argv[k] = true; }
}
const URL0 = argv.url || 'http://127.0.0.1:4583/';
const DIST = argv.dist || 'dist', SHA = argv.sha, DIR = argv.dir || 'playtests/dev/candle_percept';
const LABEL = argv.label || 'run';
const DISTS = (argv.dists || '8,20,30,40,46,60').split(',').map(Number);
const CROP = Number(argv.crop || 260);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
if (!SHA) { console.error('need --sha'); process.exit(2); }
fs.mkdirSync(DIR, { recursive: true });
const load = () => { const [a, b, c] = require('os').loadavg(); return [+a.toFixed(2), +b.toFixed(2), +c.toFixed(2)]; };

/** force ONE mob's own candle light to a state and keep it there across frames */
const HOLD = ([uuid, on, ms]) => new Promise((res) => {
  const g = window.__game;
  const mob = g.enemies.mobs.find((m) => m.id === uuid);
  if (!mob) return res({ err: 'no-mob' });
  const rigRoot = mob.rig && mob.rig.root;
  let light = null, borrowed = false;
  g.scene.traverse((o) => {
    if (!o.isPointLight || !o.color || o.color.getHex() !== 0x9dff6a) return;
    let p = o.parent;
    while (p) { if (p === rigRoot) { light = o; return; } p = p.parent; }
  });
  if (!light) {
    // On the gated build a 60 m mob is deliberately not holding anything — that IS the change — so
    // the comparison cannot use its own light. The pool is three interchangeable lights, so the
    // measurement borrows one, parks it at the flame anchor of THIS mob's candle, and holds it; the
    // game's own 500 ms reassignment takes it back on the next tick. Marked in the row, because a
    // borrowed light is a different thing from an owned one and the reader is owed the difference.
    const candle = rigRoot && mob.rig.candle;
    if (!candle) return res({ err: 'no candle rig' });
    const pool = [];
    g.scene.traverse((o) => { if (o.isPointLight && o.color && o.color.getHex() === 0x9dff6a) pool.push(o); });
    light = pool.find((l) => !l.visible) || pool[0];
    if (!light) return res({ err: 'no pooled lights exist at all' });
    const anchor = candle.userData.flameAnchor;
    candle.add(light);
    if (anchor) light.position.set(anchor[0], anchor[1], anchor[2]); else light.position.set(0, 1.12, 0.11);
    borrowed = true;
  }
  const t0 = performance.now();
  const tick = () => {
    light.visible = on;
    if (on) light.intensity = 2.6;
    if (performance.now() - t0 < ms) requestAnimationFrame(tick);
    else res({ ok: true, heldForMs: Math.round(performance.now() - t0), borrowed,
      intensity: +light.intensity.toFixed(2) });
  };
  tick();
});

(async () => {
  const { browser, page, collectors } = await launchBrowser({ outDir: DIR });
  const manifest = { label: LABEL, url: URL0, requestedSha: SHA, cropPx: CROP, dists: [], hostLoadAtStart: load() };
  try {
    const html = await (await fetch(URL0)).text();
    const names = (s) => [...String(s).matchAll(/(?:src|href)="\.?\/?(assets\/[^"]+\.js)"/g)].map((m) => m[1]);
    const asset = names(html).find((s) => names(fs.readFileSync(path.join(DIST, 'index.html'), 'utf8')).includes(s));
    if (!asset) throw new Error('served bundle is not dist/index.html\'s');
    const js = await (await fetch(new URL(asset, URL0).href)).arrayBuffer();
    manifest.servedBundle = asset;
    manifest.bundleBytesMatch = crypto.createHash('sha256').update(Buffer.from(js)).digest('hex')
      === crypto.createHash('sha256').update(fs.readFileSync(path.join(DIST, asset))).digest('hex');
    if (!manifest.bundleBytesMatch) throw new Error('served bytes differ from dist');
    await page.goto(URL0 + (URL0.includes('?') ? '&' : '?') + 'nosave=1&tier=full&scale=1', { waitUntil: 'load', timeout: 90000 });
    await page.waitForSelector('.boot-go', { timeout: 60000 });
    const gl = await webglProbe(page);
    if (!gl || !gl.ok) throw new Error('WebGL2 unavailable — environment failure, not a result');
    await (await page.$('.boot-go')).click();
    await page.waitForFunction('window.__WOW_DEBUG__ && window.__WOW_DEBUG__.state().phase === "play"', null, { timeout: 60000 });
    manifest.pageBuild = await page.evaluate(() => (window.__northshire && window.__northshire.build) || null);
    if (manifest.pageBuild !== SHA) throw new Error(`page build ${manifest.pageBuild} != ${SHA}`);
    console.log(`[${LABEL}] serving ${asset} · build ${manifest.pageBuild} · load=${load()}`);

    // one candle-holding kobold, and the hero parked straight in front of it at a known distance
    for (const d of DISTS) {
      const place = await page.evaluate((d) => {
        const g = window.__game, D = window.__WOW_DEBUG__;
        for (const m of g.enemies.mobs) { if (m.alive) { m.threat = null; if (typeof g.enemies.aggro === 'function') g.enemies.aggro(m, false); } }
        const holders = g.enemies.mobs.filter((m) => m.alive && m.rig && m.rig.candle);
        // the holder whose pack is least crowded, so a packmate does not steal the framing
        const pick = holders.sort((a, b) => {
          const near = (x) => Math.min(999, ...holders.filter((o) => o.id !== x.id).map((o) => Math.hypot(o.pos.x - x.pos.x, o.pos.z - x.pos.z)));
          return near(b) - near(a);
        })[0];
        if (!pick) return { err: 'no candle-holding kobold alive' };
        D.teleport(pick.pos.x, pick.pos.z + d, { face: [pick.pos.x, pick.pos.z], seat: true });
        D.aimAt(pick.pos.x, pick.pos.z);
        return { id: pick.id, d: +Math.hypot(g.player.position.x - pick.pos.x, g.player.position.z - pick.pos.z).toFixed(2) };
      }, d);
      if (place.err) { manifest.dists.push({ intendedM: d, err: place.err }); continue; }
      await sleep(2500);
      const proj = await page.evaluate((id) => {
        const g = window.__game, D = window.__WOW_DEBUG__;
        const m = g.enemies.mobs.find((x) => x.id === id);
        const q = D.screenPos(m.pos.x, m.pos.y + 1.1, m.pos.z);
        return { inFront: !!q.inFront, x: Math.round(q.x), y: Math.round(q.y), actualD: +Math.hypot(g.player.position.x - m.pos.x, g.player.position.z - m.pos.z).toFixed(2) };
      }, place.id);
      if (!proj.inFront) { manifest.dists.push({ intendedM: d, actualM: place.d, err: 'mob off screen' }); continue; }
      const cx = Math.max(0, Math.min(1280 - CROP, proj.x - CROP / 2));
      const cy = Math.max(0, Math.min(720 - CROP, proj.y - CROP / 2));
      const clip = { x: cx, y: cy, width: CROP, height: CROP };
      const row = { intendedM: d, ...proj, crop: [cx, cy, CROP, CROP], pairs: {} };
      for (const on of [true, false]) {
        const held = await page.evaluate(HOLD, [place.id, on, 1500]);
        await sleep(120);
        const file = path.join(DIR, `candle_${LABEL}_${d}m_${on ? 'on' : 'off'}.jpg`);
        await page.screenshot({ path: file, type: 'jpeg', quality: 95, clip });
        row.pairs[on ? 'on' : 'off'] = path.basename(file);
        row.hold = held;
      }
      manifest.dists.push(row);
      console.log(`  ${String(d).padStart(3)} m  mob at (${proj.x},${proj.y}) actual ${proj.actualM} m · held=${JSON.stringify(row.hold)}`);
    }
    manifest.consoleErrors = collectors.consoleErrors.length + collectors.pageErrors.length;
    manifest.hostLoadAtEnd = load();
    fs.writeFileSync(path.join(DIR, `manifest_${LABEL}.json`), JSON.stringify(manifest, null, 1));
    console.log(`[${LABEL}] wrote ${path.join(DIR, `manifest_${LABEL}.json`)} · console errors ${manifest.consoleErrors} · load=${manifest.hostLoadAtEnd}`);
  } catch (e) {
    manifest.fatal = String(e && e.message ? e.message : e);
    fs.writeFileSync(path.join(DIR, `manifest_${LABEL}.json`), JSON.stringify(manifest, null, 1));
    console.error('FAILED:', manifest.fatal);
    process.exitCode = 1;
  } finally {
    try { await browser.close(); } catch (_) { /* already gone */ }
  }
})();
