#!/usr/bin/env node
/**
 * r3candle_churn.cjs — does the candle-pool distance gate flicker, measured where it would flicker?
 *
 * The gate (Enemy.ts CANDLE_LIGHT_RANGE) drops a pooled PointLight when its holder is farther than the
 * ceiling. The objection that kills gates like this one is the strobe: a light that changes state twice
 * a second is worse than the milliseconds it saves. The answer is not "distance only changes when things
 * move" — it is a count of state changes per second at the distances where the claim is actually at
 * risk. Three poses, chosen on purpose:
 *
 *   near       ~18 m from a candle-holding kobold — deep inside the ceiling; a gate that works keeps
 *              the light ON here no matter what the pool's 500 ms reassignment does with holders.
 *   boundary   ~ceiling − 2 m — the stress case. Standing here, any step by the hero or a wander by the
 *              mob crosses the line, and this is where a strobe would live.
 *   outside    ~ceiling + 14 m — the light should be OFF and stay OFF.
 *
 * For 8 s per pose it samples every 100 ms: how many of the three pooled lights are VISIBLE, and which
 * object each visible light is parented to (the holder's candle on that mob's rig). A holder swap counts
 * even when the visible count stands still, because the light changing hands while staying on is exactly
 * the case a naive count would call stable.
 *
 *   node tools/r3candle_churn.cjs --url http://127.0.0.1:4596/ --dist dist --sha <sha> \
 *        --ceiling 46 --out playtests/round3/fix-loot-quests-mine/fps_ab6/churn_<label>.json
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
const URL0 = argv.url || 'http://127.0.0.1:4596/';
const DIST = argv.dist || 'dist', SHA = argv.sha, LABEL = argv.label || 'run';
const OUT = argv.out || 'playtests/round3/fix-loot-quests-mine/fps_ab6/churn.json';
const CEIL = Number(argv.ceiling || 46);
/** the isolation rule only binds the far poses; declared here because the file is strict */
// (was: `let CEIL_FOR_ISO = 0;` here, read from inside PLACE — see the note at the isolation rule)
const SAMPLE_MS = Number(argv.sampleMs || 100);
const WINDOW_MS = Number(argv.windowMs || 8000);
const CANDLE = 0x9dff6a;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
if (!SHA) { console.error('need --sha'); process.exit(2); }
fs.mkdirSync(path.dirname(path.resolve(OUT)), { recursive: true });
const load = () => { const [a, b, c] = require('os').loadavg(); return [+a.toFixed(2), +b.toFixed(2), +c.toFixed(2)]; };

/** park the hero at `want` metres from the quietest candle-holding kobold, facing it */
const PLACE = ({ want, ceil }) => {
  const g = window.__game, D = window.__WOW_DEBUG__;
  for (const m of g.enemies.mobs) { if (m.alive) { m.threat = null; if (typeof g.enemies.aggro === 'function') g.enemies.aggro(m, false); } }
  const holders = g.enemies.mobs.filter((m) => m.alive && m.rig && m.rig.candle && !m.vanished);
  if (!holders.length) return { err: 'no living candle-holding kobold' };
  const crowd = (x) => Math.min(999, ...holders.filter((o) => o !== x).map((o) => Math.hypot(o.pos.x - x.pos.x, o.pos.z - x.pos.z)));
  const pick = holders.slice().sort((a, b) => crowd(b) - crowd(a))[0];
  // approach from the direction that has the most open ground, so the hero is not walled off from the
  // pose he is supposed to be standing in (a blocked teleport reads as a false 'no churn')
  let best = null;
  for (let a = 0; a < 8; a++) {
    const th = (a / 8) * Math.PI * 2;
    const x = pick.pos.x + Math.cos(th) * want, z = pick.pos.z + Math.sin(th) * want;
    const free = typeof D.walkable === 'function' ? D.walkable(x, z) : true;
    const d = Math.hypot(x - g.player.position.x, z - g.player.position.z);
    if (free && (!best || d < best.d)) best = { x, z, d };
  }
  if (!best) return { err: 'no walkable ring position at that distance' };
  // The pose has to ISOLATE. The first version teleported `want` metres from one chosen holder and
  // reported 'outside the ceiling' while 22 other holders sat nearer — so 'three candles still visible
  // at 60 m' measured the camp, not the gate. So: choose the direction that maximises the distance to
  // the NEAREST holder of any kind, then verify after the teleport that nothing is actually nearer than
  // `want`, and REFUSE the pose with the true nearest distance if something is.
  let bestIso = null;
  for (let a = 0; a < 24; a++) {
    const th = (a / 24) * Math.PI * 2;
    const x = pick.pos.x + Math.cos(th) * want, z = pick.pos.z + Math.sin(th) * want;
    if (typeof D.walkable === 'function' && !D.walkable(x, z)) continue;
    const nearestOther = Math.min(...holders.concat(g.enemies.mobs.filter((o) => o.alive && o.rig && o.rig.candle && !holders.includes(o)))
      .map((o) => Math.hypot(o.pos.x - x, o.pos.z - z)));
    if (!bestIso || nearestOther > bestIso.nearestOther) bestIso = { x, z, nearestOther };
  }
  if (bestIso) { best = { x: bestIso.x, z: bestIso.z, nearer: Math.hypot(bestIso.x - g.player.position.x, bestIso.z - g.player.position.z) }; }
  D.teleport(best.x, best.z, { face: [pick.pos.x, pick.pos.z], seat: true });
  D.aimAt(pick.pos.x, pick.pos.z);
  // REFUSE, do not fall back. The first version of this guard only fired when a walkable isolated
  // direction EXISTED, so on the arm that could not find one it quietly used the non-isolated pose and
  // the row reported "three candles visible at 60 m" while its own nearestHolder column read 7.6 m —
  // a camp measurement wearing a boundary label. A far pose that cannot be isolated is not a far pose.
  const ceilForIso = ceil * 0.6;   // only the far poses must isolate; passed in, not closed over
  if (want > ceilForIso) {
    if (!bestIso) return { err: `not-isolated(no walkable direction ${want} m from a holder at all)` };
    if (bestIso.nearestOther < want - 6) {
      return { err: `not-isolated(nearest candle-holder ${bestIso.nearestOther.toFixed(1)} m, wanted ${want} m)` };
    }
  }
  return { id: pick.id, dist: +Math.hypot(g.player.position.x - pick.pos.x, g.player.position.z - pick.pos.z).toFixed(2),
    neighbours: holders.filter((o) => o !== pick
      && Math.hypot(o.pos.x - g.player.position.x, o.pos.z - g.player.position.z) < ceil + 20).length };
};

const SAMPLER = ([intervalMs, windowMs]) => new Promise((res) => {
  const samples = [];
  const grab = () => {
    const g = window.__game, lights = [];
    g.scene.traverse((o) => { if (o.isPointLight && o.color && o.color.getHex() === 0x9dff6a) lights.push(o); });
    const vis = lights.filter((l) => l.visible);
    samples.push({
      t: Date.now(),
      visible: vis.length,
      holders: vis.map((l) => (l.parent ? l.parent.uuid.slice(0, 8) : 'none')).sort().join(','),
      // how far the nearest candle-holding mob actually is: the gate's own input, read back
      nearestHolder: Math.min(999, ...g.enemies.mobs.filter((m) => m.alive && m.rig && m.rig.candle)
        .map((m) => +Math.hypot(g.player.position.x - m.pos.x, g.player.position.z - m.pos.z).toFixed(1))),
    });
  };
  grab();
  const iv = setInterval(grab, intervalMs);
  setTimeout(() => {
    clearInterval(iv);
    const v = samples.map((s) => s.visible), h = samples.map((s) => s.holders), n = samples.map((s) => s.nearestHolder);
    const ch = (arr) => arr.filter((x, i) => i && x !== arr[i - 1]).length;
    res({
      samples: samples.length, windowMs: Date.now() - samples[0].t,
      // A rate computed from two samples 8 s apart is not a rate — that is exactly how the first run of
      // this file printed 0.12 changes/s for what was one holder swap. The row now refuses to be read as
      // a rate unless the sampling actually happened at the requested cadence.
      samplesWanted: Math.round(windowMs / intervalMs),
      samplingHonest: samples.length >= Math.round(windowMs / intervalMs) * 0.6,
      visibleMin: Math.min(...v), visibleMax: Math.max(...v),
      visibleChanges: ch(v), holderChanges: ch(h),
      perSecond: +((ch(v) + ch(h)) / ((Date.now() - samples[0].t) / 1000)).toFixed(2),
      nearestHolderMin: Math.min(...n), nearestHolderMax: Math.max(...n),
    });
  }, windowMs);
});

(async () => {
  const { browser, page, collectors } = await launchBrowser({ outDir: path.dirname(path.resolve(OUT)) });
  const out = { label: LABEL, url: URL0, requestedSha: SHA, ceilingM: CEIL, sampleMs: SAMPLE_MS,
    windowMs: WINDOW_MS, hostLoadAtStart: load(), poses: [] };
  try {
    const html = await (await fetch(URL0)).text();
    const names = (s) => [...String(s).matchAll(/(?:src|href)="\.?\/?(assets\/[^"]+\.js)"/g)].map((m) => m[1]);
    const asset = names(html).find((s) => names(fs.readFileSync(path.join(DIST, 'index.html'), 'utf8')).includes(s));
    if (!asset) throw new Error('served bundle is not dist/index.html\'s');
    const js = await (await fetch(new URL(asset, URL0).href)).arrayBuffer();
    out.servedBundle = asset;
    out.bundleBytesMatch = crypto.createHash('sha256').update(Buffer.from(js)).digest('hex')
      === crypto.createHash('sha256').update(fs.readFileSync(path.join(DIST, asset))).digest('hex');
    if (!out.bundleBytesMatch) throw new Error('served bytes differ from the artifact on disk');
    await page.goto(URL0 + (URL0.includes('?') ? '&' : '?') + 'nosave=1&tier=minimal&scale=0.55', { waitUntil: 'load', timeout: 90000 });
    await page.waitForSelector('.boot-go', { timeout: 60000 });
    const gl = await webglProbe(page);
    if (!gl || !gl.ok) throw new Error('WebGL2 unavailable — environment failure, not a result');
    await (await page.$('.boot-go')).click();
    await page.waitForFunction('window.__WOW_DEBUG__ && window.__WOW_DEBUG__.state().phase === "play"', null, { timeout: 60000 });
    out.pageBuild = await page.evaluate(() => (window.__northshire && window.__northshire.build) || null);
    if (out.pageBuild !== SHA) throw new Error(`page build ${out.pageBuild} != ${SHA} — stale/wrong dist`);
    console.log(`[${LABEL}] serving ${asset} · build ${out.pageBuild} · ceiling ${CEIL} m · load=${load()}`);

    for (const [name, want] of [['near', 18], ['boundary', CEIL - 2], ['outside', CEIL + 14]]) {
      const place = await page.evaluate(PLACE, { want, ceil: CEIL });
      if (place.err) { out.poses.push({ pose: name, intendedM: want, err: place.err }); console.log(`  ${name}: skip (${place.err})`); continue; }
      await sleep(2500);   // let the pool's 500 ms reassignment settle onto the new geometry
      const st = await page.evaluate(SAMPLER, [SAMPLE_MS, WINDOW_MS]);
      const row = { pose: name, intendedM: want, ...place, ...st, loadAtRow: load() };
      out.poses.push(row);
      console.log(`  ${name.padEnd(9)} holder at ${row.dist} m (drifted ${row.nearestHolderMin}-${row.nearestHolderMax}) ·` +
        ` visible ${row.visibleMin}-${row.visibleMax} · flips ${row.visibleChanges} · swaps ${row.holderChanges}` +
        ` · ${row.perSecond}/s · load=${row.loadAtRow}`);
    }
    out.consoleErrors = collectors.consoleErrors.length + collectors.pageErrors.length;
    out.hostLoadAtEnd = load();
    // The verdict is a rate, not a boolean: one flip per 8 s window is the pool doing its job; several a
    // second is a strobe and the radius or the hysteresis has to change.
    const b = out.poses.find((p) => p.pose === 'boundary');
    const o = out.poses.find((p) => p.pose === 'outside') || {};
    const n = out.poses.find((p) => p.pose === 'near') || {};
    out.verdict = {
      ceilingM: CEIL, consoleErrors: out.consoleErrors,
      boundaryFlipsPerSecond: b ? b.perSecond : null,
      boundaryVisibleRange: b ? [b.visibleMin, b.visibleMax] : null,
      // More than one state change per second at the boundary is a strobe, and a strobe is not
      // shippable at any fps — the radius moves or a hysteresis goes in before anything else does.
      strobe: !!(b && b.perSecond > 1),
      gateDarkOutside: o.visibleMax === 0,
      litInside: (n.visibleMax || 0) > 0,
    };
    fs.writeFileSync(path.resolve(OUT), JSON.stringify(out, null, 1));
    console.log(`[${LABEL}] wrote ${path.resolve(OUT)} · ${JSON.stringify(out.verdict)}`);
  } catch (e) {
    out.fatal = String(e && e.message ? e.message : e);
    fs.writeFileSync(path.resolve(OUT), JSON.stringify(out, null, 1));
    console.error('FAILED:', out.fatal);
    process.exitCode = 1;
  } finally {
    try { await browser.close(); } catch (_) { /* already gone */ }
  }
})();
