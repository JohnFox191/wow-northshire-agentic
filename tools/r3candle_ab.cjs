#!/usr/bin/env node
/**
 * r3candle_ab.cjs — the candle pool's frame cost at the Abbey, measured by alternating, not by two runs.
 *
 * Two separate runs cannot price a few milliseconds here: the host load between the arms moved 31 -> 24
 * while the Abbey median moved 83 -> 50 ms, which is the same order, so any magnitude read off a pair of
 * runs is mostly the machine. The fix is the standard one: do both conditions IN THE SAME SESSION at the
 * SAME pose, alternating, and let the load drift hit both arms equally.
 *
 * The two conditions are the two things the builds actually do at this pose. Condition ON pins the three
 * pooled candle lights visible (that is the pre-gate build, whose pool never switches off, re-asserted
 * every animation frame so the game's own 500 ms reassignment cannot undo it); condition OFF pins them
 * invisible (that is the gated build at a pose where every holder is past the ceiling). Between windows
 * the pins are released so the game runs its own code, and the pose is re-taken so a wandering mob or a
 * settling camera cannot leak from one window into the next.
 *
 * Reported per window: median frame time, frame count, draw calls, visible point lights, and the host
 * loadavg at that moment — plus the two paired differences (ON-OFF) so the reader can see whether the
 * pairs agree with each other before deciding whether the mean means anything.
 *
 *   node tools/r3candle_ab.cjs --url http://127.0.0.1:4600/ --dist dist --sha <sha> \
 *        --out playtests/round3/fix-loot-quests-mine/fps_ab6/candle_ab.json --windows 4 --seconds 8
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
const URL0 = argv.url || 'http://127.0.0.1:4600/';
const DIST = argv.dist || 'dist', SHA = argv.sha, LABEL = argv.label || 'run';
const OUT = argv.out || 'playtests/round3/fix-loot-quests-mine/fps_ab6/candle_ab.json';
const WINDOWS = Number(argv.windows || 4);          // must be even, alternating ON, OFF, ON, OFF…
const SECONDS = Number(argv.seconds || 8);
const CANDLE = 0x9dff6a;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
if (!SHA) { console.error('need --sha'); process.exit(2); }
fs.mkdirSync(path.dirname(path.resolve(OUT)), { recursive: true });
const load = () => { const [a, b, c] = require('os').loadavg(); return [+a.toFixed(2), +b.toFixed(2), +c.toFixed(2)]; };

(async () => {
  const { browser, page, collectors } = await launchBrowser({ outDir: path.dirname(path.resolve(OUT)) });
  const out = { label: LABEL, url: URL0, requestedSha: SHA, windows: WINDOWS, secondsPerWindow: SECONDS,
    hostLoadAtStart: load(), rows: [] };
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
    // The frame rows in this repo are scored at the frozen pose: minimal tier, 0.55 scale, 0.279 Mpix.
    await page.goto(URL0 + (URL0.includes('?') ? '&' : '?') + 'nosave=1&tier=minimal&scale=0.55', { waitUntil: 'load', timeout: 90000 });
    await page.waitForSelector('.boot-go', { timeout: 60000 });
    const gl = await webglProbe(page);
    if (!gl || !gl.ok) throw new Error('WebGL2 unavailable — environment failure, not a result');
    await (await page.$('.boot-go')).click();
    await page.waitForFunction('window.__WOW_DEBUG__ && window.__WOW_DEBUG__.state().phase === "play"', null, { timeout: 60000 });
    out.pageBuild = await page.evaluate(() => (window.__northshire && window.__northshire.build) || null);
    if (out.pageBuild !== SHA) throw new Error(`page build ${out.pageBuild} != ${SHA} — stale/wrong dist`);
    console.log(`[${LABEL}] serving ${asset} · build ${out.pageBuild} · load=${load()}`);

    // The Abbey, which in this repo means "wherever the boot put the hero": that is the pose every fps
    // row is scored at and the pose the census above is measured at, so these windows sit directly next
    // to those rows. No teleport — teleporting would make it a different pose than the one being quoted.
    const absey = await page.evaluate(() => {
      const g = window.__game;
      const nearest = Math.min(999, ...g.enemies.mobs.filter((m) => m.alive && m.rig && m.rig.candle)
        .map((m) => +Math.hypot(g.player.position.x - m.pos.x, g.player.position.z - m.pos.z).toFixed(1)));
      let visPt = 0, totPt = 0, candles = 0;
      g.scene.traverse((o) => {
        if (!o.isPointLight) return;
        totPt++;
        if (o.visible) { visPt++; if (o.color && o.color.getHex() === 0x9dff6a) candles++; }
      });
      return { hero: [+g.player.position.x.toFixed(1), +g.player.position.z.toFixed(1)],
        nearestCandleHolder: nearest, visiblePointLights: visPt, totalPointLights: totPt, visibleCandles: candles };
    });
    out.pose = absey;
    await sleep(3000);
    console.log(`  boot pose (${absey.hero}) · nearest candle-holding kobold ${absey.nearestCandleHolder} m ·` +
      ` visible candles ${absey.visibleCandles}/${absey.totalPointLights} pt · load=${load()}`);

    for (let i = 0; i < WINDOWS; i++) {
      const on = i % 2 === 0;
      await sleep(800);
      // One page.evaluate per window: the pin and the frame sampler live in the SAME loop, so the frames
      // being timed are frames in which the condition is provably true. Splitting them across two calls
      // would let the game's 500 ms reassignment slip in between.
      const win = await page.evaluate(([on2, ms]) => new Promise((resolve) => {
        const g = window.__game;
        const pool = [];
        g.scene.traverse((o) => { if (o.isPointLight && o.color && o.color.getHex() === 0x9dff6a) pool.push(o); });
        if (!pool.length) return resolve({ err: 'no pooled candle lights exist in this build' });
        const times = [];
        let last = performance.now();
        const t0 = performance.now();
        const tick = () => {
          for (const l of pool) l.visible = on2;                 // the condition, re-asserted every frame
          const now = performance.now();
          times.push(now - last); last = now;
          if (now - t0 < ms) return requestAnimationFrame(tick);
          const s = times.slice(2).sort((a, b) => a - b);        // drop the two frames that straddle the switch
          let visPt = 0, totPt = 0, candles = 0;
          g.scene.traverse((o) => {
            if (!o.isPointLight) return;
            totPt++;
            if (o.visible) { visPt++; if (o.color && o.color.getHex() === 0x9dff6a) candles++; }
          });
          resolve({
            median_ms: +s[Math.floor(s.length / 2)].toFixed(1),
            p95_ms: +s[Math.floor(s.length * 0.95)].toFixed(1),
            max_ms: +s[s.length - 1].toFixed(1),
            frames: s.length, windowMs: Math.round(performance.now() - t0),
            visibleCandles: candles, visiblePointLights: visPt, totalPointLights: totPt,
            draws: g.renderer.info.render.calls, tris: g.renderer.info.render.triangles,
            mpix: +(g.renderer.domElement.width * g.renderer.domElement.height
              * (g.renderer.getPixelRatio() ** 2) / 1e6).toFixed(3),
          });
        };
        tick();
      }), [on, SECONDS * 1000]);
      const row = { window: i, condition: on ? 'candles_pinned_ON' : 'candles_pinned_OFF', ...win, loadAtRow: load() };
      out.rows.push(row);
      if (win.err) { console.log(`  #${i} ${on ? 'ON ' : 'OFF'} · ${win.err}`); continue; }
      console.log(`  #${i} ${on ? 'ON ' : 'OFF'} · median ${win.median_ms} ms (p95 ${win.p95_ms}, max ${win.max_ms}) ·` +
        ` ${win.frames} frames · candles visible ${win.visibleCandles}/${win.totalPointLights} pt · draws ${win.draws}` +
        ` · ${win.mpix} Mpix · load=${row.loadAtRow}`);
      await sleep(1500);
    }
    // Paired differences, in measurement order. If the pairs disagree with each other more than they
    // agree, the honest sentence is 'not resolvable at this resolution', and that is a result too.
    const pairs = [];
    for (let i = 0; i + 1 < out.rows.length; i += 2) {
      const a = out.rows[i], b = out.rows[i + 1];
      if (!a || !b || a.err || b.err || !a.condition.includes('ON') || !b.condition.includes('OFF')) continue;
      pairs.push({
        pair: i / 2 + 1,
        onMedian: a.median_ms, offMedian: b.median_ms, deltaOnMinusOffMs: +(a.median_ms - b.median_ms).toFixed(1),
        onCandles: a.visibleCandles, offCandles: b.visibleCandles,
        onDraws: a.draws, offDraws: b.draws, onMpix: a.mpix, offMpix: b.mpix,
        loadOn: a.loadAtRow[0], loadOff: b.loadAtRow[0],
      });
    }
    out.pairs = pairs;
    if (pairs.length) {
      const d = pairs.map((p) => p.deltaOnMinusOffMs);
      out.verdict = {
        pairs: pairs.length, deltasMs: d,
        meanDeltaMs: +(d.reduce((x, y) => x + y, 0) / d.length).toFixed(1),
        spreadMs: +(Math.max(...d) - Math.min(...d)).toFixed(1),
        // The claim is only allowed if the mechanism held in every pair (candles 3 vs 0) and the pairs
        // agree with each other to within their own mean.
        mechanismHeldEveryPair: pairs.every((p) => p.onCandles > 0 && p.offCandles === 0),
        pixelsIdenticalEveryPair: pairs.every((p) => p.onMpix === p.offMpix),
        consoleErrors: collectors.consoleErrors.length + collectors.pageErrors.length,
      };
      console.log(`[${LABEL}] deltas ${JSON.stringify(d)} ms · mean ${out.verdict.meanDeltaMs} ms · spread ${out.verdict.spreadMs} ms` +
        ` · mechanism ${out.verdict.mechanismHeldEveryPair ? 'held' : 'BROKE'} in every pair`);
    }
    out.consoleErrors = collectors.consoleErrors.length + collectors.pageErrors.length;
    out.hostLoadAtEnd = load();
    fs.writeFileSync(path.resolve(OUT), JSON.stringify(out, null, 1));
    console.log(`[${LABEL}] wrote ${path.resolve(OUT)} · pairs=${JSON.stringify(pairs.map((p) => [p.onVisibleCandles, p.offVisibleCandles]))}`);
  } catch (e) {
    out.fatal = String(e && e.message ? e.message : e);
    fs.writeFileSync(path.resolve(OUT), JSON.stringify(out, null, 1));
    console.error('FAILED:', out.fatal);
    process.exitCode = 1;
  } finally {
    try { await browser.close(); } catch (_) { /* already gone */ }
  }
})();
