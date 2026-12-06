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

/** park the hero at `want` metres from a living candle-holding kobold, facing it */
const PLACE_AT = ({ want, from }) => {
  const g = window.__game, D = window.__WOW_DEBUG__;
  for (const m of g.enemies.mobs) { if (m.alive) { m.threat = null; if (typeof g.enemies.aggro === 'function') g.enemies.aggro(m, false); } }
  const holders = g.enemies.mobs.filter((m) => m.alive && m.rig && m.rig.candle && !m.vanished);
  if (!holders.length) return { err: 'no living candle-holding kobold' };
  const crowd = (x) => Math.min(999, ...holders.filter((o) => o !== x).map((o) => Math.hypot(o.pos.x - x.pos.x, o.pos.z - x.pos.z)));
  // keep the SAME subject across a row's retries when we can: re-picking a different kobold every
  // attempt means the "distance ladder" is also a ladder of different mobs, which is two variables
  const keep = from && holders.find((m) => m.id === from);
  const pick = keep || holders.slice().sort((a, b) => crowd(b) - crowd(a))[0];
  let best = null;
  for (let a = 0; a < 12; a++) {
    const th = (a / 12) * Math.PI * 2;
    const x = pick.pos.x + Math.cos(th) * want, z = pick.pos.z + Math.sin(th) * want;
    const free = typeof D.walkable === 'function' ? D.walkable(x, z) : true;
    const nearer = Math.hypot(x - g.player.position.x, z - g.player.position.z);
    if (free && (!best || nearer < best.nearer)) best = { x, z, nearer };
  }
  if (!best) return { err: 'no walkable ring position' };
  D.teleport(best.x, best.z, { face: [pick.pos.x, pick.pos.z], seat: true });
  D.aimAt(pick.pos.x, pick.pos.z);
  return { id: pick.id, keptSubject: !!keep, neighbours: holders.filter((o) => o !== pick
    && Math.hypot(o.pos.x - g.player.position.x, o.pos.z - g.player.position.z) < want + 15).length };
};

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

    // One candle-holding kobold per row, and the hero parked in front of it at a KNOWN distance.
    //
    // The first version of this loop teleported once, waited 2.5 s, and re-projected — and the rows it
    // wrote were labelled 8/20/30/40/46 m while actually measuring 3.49/13.78/30/40/28.93 m, because a
    // kobold walks at 1.6 m/s and the one this tool deliberately picks (the least crowded holder in the
    // valley) is the one most likely to be walking. A perceptibility curve whose x-axis is wrong is the
    // borrowed-number failure mode this whole file exists to avoid, so the row is now CONVERGED or
    // REFUSED: re-place until the live distance is within 1 m of the intent, and refuse with the drift
    // named if it will not hold. The distance used for the row is the one re-measured immediately
    // before each screenshot, so a row cannot drift out from under its own number.
    let lastHolderId = null;
    for (const d of DISTS) {
      let place = { err: 'not-attempted' }, proj = null, tries = 0, drift = null;
      while (tries++ < 6) {
        place = await page.evaluate(PLACE_AT, { want: d, from: lastHolderId });
        if (place.err) { await sleep(600); continue; }
        // once a row has a subject it keeps it: a distance ladder that also swaps mobs is two variables
        if (place.id) lastHolderId = place.id;
        await sleep(900);
        proj = await page.evaluate((id) => {
          const g = window.__game, D = window.__WOW_DEBUG__;
          const m = g.enemies.mobs.find((x) => x.id === id);
          if (!m || m.vanished) return { err: 'holder-gone' };
          const q = D.screenPos(m.pos.x, m.pos.y + 1.1, m.pos.z);
          return { inFront: !!q.inFront, x: Math.round(q.x), y: Math.round(q.y),
            actualD: +Math.hypot(g.player.position.x - m.pos.x, g.player.position.z - m.pos.z).toFixed(2) };
        }, place.id);
        drift = proj.err ? null : Math.abs(proj.actualD - d);
        if (!proj.err && proj.inFront && drift <= 1.0) break;
        await sleep(500);
      }
      if (place.err || !proj || proj.err) {
        manifest.dists.push({ intendedM: d, err: (proj && proj.err) || place.err, tries });
        console.log(`  ${String(d).padStart(3)} m  REFUSED (${(proj && proj.err) || place.err}) after ${tries} placements`);
        continue;
      }
      if (drift > 1.0) {
        manifest.dists.push({ intendedM: d, err: `distance-would-not-converge`, actualD: proj.actualD,
          driftM: +drift.toFixed(2), tries });
        console.log(`  ${String(d).padStart(3)} m  REFUSED (stuck at ${proj.actualD} m, drift ${drift.toFixed(2)} m)`);
        continue;
      }
      lastHolderId = place.id;
      // The crop has to CONTAIN the flame with margin, not merely touch the viewport. At 40-60 m the
      // camera puts a small mob near the top edge, and clamping a 260 px box to y=0 put the flame half
      // outside the frame — which measures sky, not a candle. Try centred, then shifted, and refuse if
      // no fully-contained window exists.
      const box = await page.evaluate(([px, py]) => {
        const C = 260, M = 20;
        for (const dy of [0, -40, 40, -80, 80, -120, 120]) {
          const cy = Math.max(0, Math.min(720 - C, py - C / 2 + dy));
          if (py >= cy + M && py <= cy + C - M) {
            const cx = Math.max(0, Math.min(1280 - C, px - C / 2));
            if (px >= cx + M && px <= cx + C - M) return { x: cx, y: cy, width: C, height: C };
          }
        }
        return null;
      }, [proj.x, proj.y]);
      if (!box) {
        manifest.dists.push({ intendedM: d, actualD: proj.actualD, err: 'no-in-frame-crop', mobAt: [proj.x, proj.y], tries });
        console.log(`  ${String(d).padStart(3)} m  REFUSED (flame at ${proj.x},${proj.y} cannot fit a contained 260px window)`);
        continue;
      }
      const row = { intendedM: d, ...proj, mobId: place.id, neighbours: place.neighbours, crop: [box.x, box.y, box.width, box.height], pairs: {} };
      const clip = box;
      // WHY there are three shots and not two. The committed curve has no floor, and this world needs
      // one: the candle FLICKERS (the same held state reads intensity 2.71 on one row and 2.11 on
      // another, straight out of the rows' own hold records), so an on/off difference is partly phase
      // and not only the light. Without a same-state pair there is no number for what that instrument's
      // own noise is worth, and 'imperceptible' has no definition. So each distance photographs ON, then
      // ON again, then OFF: on-vs-on_b is the floor, on-vs-off is the signal, and the ratio is the only
      // sentence about perceptibility this file is allowed to make.
      for (const on of [true, true, false]) {
        // re-measure the distance the instant the shutter opens, per state, so the row reports the
        // distance it photographed rather than the one someone planned
        const tag = on ? (row.pairs.on ? 'on_b' : 'on') : 'off';
        row['actualD_' + tag] = await page.evaluate((id) => {
          const g = window.__game;
          const m = g.enemies.mobs.find((x) => x.id === id);
          return +Math.hypot(g.player.position.x - m.pos.x, g.player.position.z - m.pos.z).toFixed(2);
        }, place.id);
        const held = await page.evaluate(HOLD, [place.id, on, 1500]);
        await sleep(120);
        const file = path.join(DIR, `candle_${LABEL}_${d}m_${tag}.jpg`);
        await page.screenshot({ path: file, type: 'jpeg', quality: 95, clip });
        // THE BUG THIS LINE USED TO HAVE: it keyed the pair off the boolean, so the second ON shot
        // overwrote the first file and no on_b key ever existed — the control photographs were taken and
        // thrown away, and every rmse row printed `floor —`. Keyed off the tag now, and the per-shot hold
        // record is kept per tag too, because the intensity the flicker happened to be at when THIS
        // shutter opened is part of what the pair means.
        row.pairs[tag] = path.basename(file);
        row['hold_' + tag] = held;
        row.hold = held;
      }
      manifest.dists.push(row);
      console.log(`  ${String(d).padStart(3)} m  mob at (${proj.x},${proj.y}) · photographed at ` +
        `${row.actualD_on}/${row.actualD_off} m · held=${JSON.stringify(row.hold)}`);
    }
    manifest.measured = manifest.dists.filter((r) => r.pairs && Object.keys(r.pairs).length === 2).length;
    manifest.refused = manifest.dists.filter((r) => r.err).map((r) => ({ intendedM: r.intendedM, err: r.err }));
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
