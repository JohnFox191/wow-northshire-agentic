#!/usr/bin/env node
/**
 * r3mine_walk.cjs — Echo Ridge Mine walk-in evidence driver (QA round 3, mine lane).
 *
 * Boots the SERVED build (asserting it is the artifact it claims: asset name + a sha256 of the
 * JS it serves + window.__northshire.build), then walks the avatar from the mine yard into the
 * Laborer chamber with REAL keyboard input (page.keyboard, closed-loop steering off the measured
 * key basis — no state pokes for movement) and records a position trace every ~200 ms with
 * isWalkable / heightAt / interiorKindAt / playerHp from the live game, so the y-jump (>1.5 m)
 * and stuck-window (>2 s) failure signatures are measured, not asserted.
 *
 *   node tools/r3mine_walk.cjs --url http://127.0.0.1:4311/ --dist dist --sha f181f65 \
 *        --out playtests/round3/fix-loot-quests-mine/mine/walk_before.json \
 *        --tag before --dir playtests/round3/fix-loot-quests-mine/mine --video --abbey
 *
 * --video records the walk-in (CDP screencast → playtests…/mine/playtest_<tag>.mp4).
 * --abbey measures draw calls + fps at the canonical Abbey frame first (the lantern-light
 * point-light A/B: the mine must not cost the Abbey anything).
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { launchBrowser, webglProbe, installFpsSampler, readFps, createRecorder, shot } = require('./lib/browser.cjs');
const { encodeVideo, measureShots } = require('./lib/evidence.cjs');

const args = {};
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (a.startsWith('--')) { const k = a.slice(2); args[k] = process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[++i] : true; }
}
const URL0 = args.url, DIST = args.dist || 'dist', SHA = args.sha;
const OUT = args.out, TAG = args.tag || 'run', DIR = args.dir || path.dirname(OUT || '.');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(...a);
if (!URL0 || !OUT || !SHA) { console.error('need --url --sha [--dist] --out [--tag] [--dir] [--video] [--abbey]'); process.exit(2); }
fs.mkdirSync(DIR, { recursive: true });

/** The served HTML must name dist/index.html's asset, and that asset must BE dist's bytes. */
async function assertArtifact(page) {
  const html = await (await fetch(URL0)).text();
  const mine = (s) => [...String(s).matchAll(/(?:src|href)="\.?\/?(assets\/[^"]+\.js)"/g)].map((m) => m[1]);
  const served = mine(html), local = mine(fs.readFileSync(path.join(DIST, 'index.html'), 'utf8'));
  const asset = served.find((s) => local.includes(s));
  if (!asset) throw new Error(`served bundle ${JSON.stringify(served)} is not dist/index.html's ${JSON.stringify(local)}`);
  const js = await (await fetch(new URL(asset, URL0).href)).arrayBuffer();
  const servedSha = crypto.createHash('sha256').update(Buffer.from(js)).digest('hex');
  const distSha = crypto.createHash('sha256').update(fs.readFileSync(path.join(DIST, asset))).digest('hex');
  if (servedSha !== distSha) throw new Error(`served ${asset} sha ${servedSha.slice(0, 12)} != dist sha ${distSha.slice(0, 12)}`);
  const build = await page.evaluate(() => (window.__northshire && window.__northshire.build) || null);
  if (build !== SHA) throw new Error(`page reports build ${build}, expected ${SHA}`);
  return { asset, assetSha256: servedSha, pageBuild: build };
}

async function boot(page, url) {
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForSelector('#boot-card .boot-go, .boot-go', { timeout: 40000 });
  const gl = await webglProbe(page);
  if (!gl || !gl.ok) throw new Error('WebGL2 unavailable — environment failure');
  const btn = await page.$('.boot-go');
  if (btn) await btn.click(); else await page.mouse.click(640, 360);
  await page.waitForFunction(() => window.__game && window.__game.player && window.__game.world, null, { timeout: 30000 });
  await sleep(2500);
  return gl;
}

const SAMPLE = () => {
  const g = window.__game, p = g.player, w = g.world;
  const x = p.position.x, y = p.position.y, z = p.position.z;
  window.__trace.push({ t: +((performance.now() - window.__t0) / 1000).toFixed(2), x: +x.toFixed(3), y: +y.toFixed(3), z: +z.toFixed(3),
    walkable: w.isWalkable(x, z), heightAt: +w.heightAt(x, z).toFixed(3), kind: w.interiorKindAt(x, y + 1.55, z),
    hp: g.combat ? +g.combat.playerHp.toFixed(0) : null });
};

async function readPos(page) {
  return page.evaluate(() => {
    const p = window.__game.player, g = window.__game;
    return { x: +p.position.x.toFixed(3), y: +p.position.y.toFixed(3), z: +p.position.z.toFixed(3),
      hp: g.combat ? +g.combat.playerHp.toFixed(0) : null, dead: !!g.combat && g.combat.playerHp <= 0 };
  });
}

/** Tap a key briefly and measure the world direction it actually produces (camera-relative). */
async function keyVector(page, key) {
  const a = await readPos(page);
  await page.keyboard.down(key); await sleep(700); await page.keyboard.up(key); await sleep(350);
  const b = await readPos(page);
  return { dx: b.x - a.x, dz: b.z - a.z, len: Math.hypot(b.x - a.x, b.z - a.z) };
}

/** Frame-time window the caller opens and closes: real rAF deltas, no cumulative averaging. */
async function fpsWindowOpen(page) {
  await page.evaluate(() => {
    const st = (window.__abFps = window.__abFps || { installed: false });
    st.frames = 0; st.slow = 0; st.t0 = performance.now(); st.last = st.t0; st.on = true;
    if (!st.installed) {
      st.installed = true;
      const loop = (now) => {
        const g = window.__abFps;
        if (g.on && window.__game && window.__game.renderer) {
          g.frames++;
          const dt = now - g.last; g.last = now;
          if (dt > 140) g.slow++;
        } else g.last = now;
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    }
  });
}
async function fpsWindowClose(page) {
  return page.evaluate(() => {
    const g = window.__abFps; g.on = false;
    const secs = (performance.now() - g.t0) / 1000;
    const info = window.__game.renderer.info.render;
    return { seconds: +secs.toFixed(1), frames: g.frames, fps: +(g.frames / secs).toFixed(2), slowFrames: g.slow,
      slowPct: +((100 * g.slow) / Math.max(1, g.frames)).toFixed(1), drawCalls: info.calls, frameTris: info.triangles };
  });
}

/**
 * Lantern-light A/B at the canonical Abbey frame, in ONE page, back to back:
 * mine point lights visible → hidden → visible again. The third window is the noise floor:
 * if on/off/off differs by less than on→off did, the difference is SwiftShader jitter.
 */
async function abbeyLightAB(page, tag) {
  await page.evaluate(() => window.__WOW_DEBUG__.teleport(-12, 52, { face: [0, -2] }));
  await sleep(6000);
  const mineLights = await page.evaluate(() => {
    const L = [];
    window.__game.scene.traverse((o) => { if (o.isPointLight && o.position.x > 2 && o.position.x < 14 && o.position.z < -90) L.push(o); });
    window.__mineLights = L;
    return L.map((o) => [+o.position.x.toFixed(1), +o.position.y.toFixed(1), +o.position.z.toFixed(1), +o.intensity.toFixed(2), +o.distance.toFixed(1)]);
  });
  const all = await page.evaluate(() => { let n = 0, pt = 0; window.__game.scene.traverse((o) => { if (o.isLight) { n++; if (o.isPointLight) pt++; } }); return { total: n, point: pt }; });
  /**
   * NAMING, and it is a correction not a cosmetic pass. This block used to write rows called
   * `mineLightsOn` / `mineLightsOff`, but `hide(y)` sets `o.visible = !y`, so the row labelled "On" is
   * the one where the four mine lantern PointLights are visible=false and the row labelled "Off" is
   * the one where they are forced visible. Every fps number in those files was right; the words next
   * to them were backwards, which is exactly the class of defect that lets a reader quote "10.82 fps
   * with the mine lights on" as evidence that lights are free. The older artifacts are kept (dated,
   * not erased) and this file now names the state it actually forces. Also note that on a build with
   * the footprint gate installed this loop OVERRIDES the gate for the duration of the pose, so these
   * rows price the light loop by force and never the gate.
   */
  const hide = async (yes) => page.evaluate((y) => { for (const o of window.__mineLights) o.visible = !y; }, yes);
  const out = { tag, mineLights, lightsInScene: all, renderScale: await page.evaluate(() => window.__game.renderer.getPixelRatio()),
    labelNote: 'rows are named for the state forced on the 4 mine lantern PointLights: lightsHidden = visible:false, lightsVisible = forced visible (this overrides the footprint gate for the pose). The pre-rename keys mineLightsOn/mineLightsOff meant the OPPOSITE of their names.' };
  for (const [name, hidden] of [['lightsHidden', true], ['lightsVisible', false], ['lightsHiddenAgain', true]]) {
    await hide(hidden); await sleep(2500);
    await fpsWindowOpen(page); await sleep(12000);
    out[name] = await fpsWindowClose(page);
    log(`abbey[${tag}] ${name}: ${out[name].fps} fps (${out[name].frames} frames / ${out[name].seconds}s, slow ${out[name].slowPct}%), calls=${out[name].drawCalls}, tris=${out[name].frameTris}`);
  }
  await hide(false);
  out.deltaVisibleMinusHiddenFps = +(out.lightsVisible.fps - out.lightsHidden.fps).toFixed(2);
  out.noiseHiddenAgainMinusHiddenFps = +(out.lightsHiddenAgain.fps - out.lightsHidden.fps).toFixed(2);
  return out;
}

(async () => {
  const T = { url: URL0, tag: TAG, expectedBuild: SHA, assertions: [], consoleErrors: [], pageErrors: [], failedRequests: [] };
  const assert = (name, ok, detail = '') => { T.assertions.push({ name, ok, detail: String(detail).slice(0, 300) }); log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`); };
  const { browser, ctx, page, session, collectors } = await launchBrowser({ outDir: DIR, log });
  try {
    const gl = await boot(page, URL0);
    T.webgl = gl;
    T.artifact = await assertArtifact(page);
    assert('served artifact is dist/index.html bundle + page build sha', true, `${T.artifact.asset} build=${T.artifact.pageBuild}`);
    await installFpsSampler(page, { intervalMs: 2000 });
    if (args.abbey) T.abbey = await abbeyLightAB(page, TAG);

    // ---- start of the recorded walk-in: the mine yard, facing the portal ------------------
    await page.evaluate(() => { window.__trace = []; window.__t0 = performance.now(); });
    await page.evaluate(() => window.__WOW_DEBUG__.teleport(8, -84, { face: [8, -96.2] }));
    await sleep(2000);
    const start = await readPos(page);
    assert('teleported to the mine yard', Math.hypot(start.x - 8, start.z + 84) < 3, JSON.stringify(start));
    const kW = await keyVector(page, 'KeyW');
    const kA = await keyVector(page, 'KeyA');
    T.keyBasis = { W: kW, A: kA };
    assert('KeyW and KeyA actually move the avatar', kW.len > 0.5 && kA.len > 0.3, `W=${kW.len.toFixed(2)}m A=${kA.len.toFixed(2)}m`);
    // normalise the basis (W/A are ~orthogonal camera-relative axes)
    const wv = { x: kW.dx / (kW.len || 1), z: kW.dz / (kW.len || 1) };
    const av = { x: kA.dx / (kA.len || 1), z: kA.dz / (kA.len || 1) };
    const det = wv.x * av.z - av.x * wv.z;
    await page.evaluate(() => { window.__t0 = performance.now(); window.__trace = []; });
    await page.evaluate(SAMPLE);
    if (args.video) {                        // never encode a previous run's frames out of a shared dir
      const fd = path.join(DIR, 'frames');
      if (fs.existsSync(fd)) for (const f of fs.readdirSync(fd)) if (/^f\d{4}\.jpg$/.test(f)) fs.unlinkSync(path.join(fd, f));
    }
    const recorder = args.video ? createRecorder({ session, outDir: DIR, log, maxFrames: 900, quality: 72 }) : null;
    if (recorder) await recorder.start();

    const WP = [[8, -93], [8, -96.6], [7.4, -101], [6.2, -105], [6.3, -110], [7.6, -114], [8.6, -118], [8, -121], [8, -124.5]];
    const held = new Set();
    const setKeys = async (keys) => {
      const want = new Set(keys);
      for (const k of held) if (!want.has(k)) { await page.keyboard.up(k); held.delete(k); }
      for (const k of want) if (!held.has(k)) { await page.keyboard.down(k); held.add(k); }
    };
    const shots = [];
    let shotMouth = false, shotDrift = false, wp = 0, t0 = Date.now(), arrived = false, died = false;
    while (Date.now() - t0 < 150000) {
      const p = await readPos(page);
      if (p.dead) died = true;
      const inChamber = Math.abs(p.x - 8) < 6.0 && Math.abs(p.z + 125) < 5.5;
      if (inChamber) { arrived = true; }
      if (!shotMouth && p.z < -89.5) { shotMouth = true; shots.push(await shot(page, DIR, `${TAG}_02_mouth_approach.jpg`, { log })); }
      if (!shotDrift && p.z < -100) { shotDrift = true; shots.push(await shot(page, DIR, `${TAG}_03_inside_drift.jpg`, { log })); }
      if (arrived) break;
      while (wp < WP.length - 1 && Math.hypot(p.x - WP[wp][0], p.z - WP[wp][1]) < 2.4) wp++;
      const [tx, tz] = WP[wp];
      let dx = tx - p.x, dz = tz - p.z;
      const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
      // decompose the desired direction in the measured key basis
      const a = (dx * av.z - av.x * dz) / (det || 1);       // along W
      const b = (wv.x * dz - dx * wv.z) / (det || 1);       // along A
      const keys = [];
      if (a > 0.22) keys.push('KeyW'); else if (a < -0.22) keys.push('KeyS');
      if (b > 0.22) keys.push('KeyA'); else if (b < -0.22) keys.push('KeyD');
      if (!keys.length) keys.push('KeyW');
      await setKeys(keys);
      await sleep(260);
      await page.evaluate(SAMPLE);
    }
    await setKeys([]);
    await sleep(1200);
    shots.push(await shot(page, DIR, `${TAG}_04_laborer_chamber.jpg`, { log }));
    if (recorder) { await recorder.stop(); }
    const trace = await page.evaluate(() => window.__trace);
    if (recorder) {
      const v = encodeVideo({ outDir: DIR, frames: recorder.frames, log, maxMB: 14 });
      const named = path.join(DIR, `playtest_mine_${TAG}.mp4`);
      if (v && v.ok && fs.existsSync(v.file || path.join(DIR, 'playtest.mp4'))) {
        fs.renameSync(v.file || path.join(DIR, 'playtest.mp4'), named);
        v.file = named;
      }
      T.video = v;
    }
    measureShots(shots, log, { colors: [] });
    T.shots = shots;

    // ---- the failure signatures ------------------------------------------------------------
    let maxYJump = 0, jumpAt = null;
    for (let i = 1; i < trace.length; i++) {
      const dy = Math.abs(trace[i].y - trace[i - 1].y);
      if (dy > maxYJump) { maxYJump = dy; jumpAt = trace[i]; }
    }
    // 2 s immobility windows, coalesced into stall EPISODES (adjacent windows are the same stall).
    const wins = [];
    for (let i = 0; i < trace.length; i++) {
      let j = i; while (j + 1 < trace.length && trace[j + 1].t - trace[i].t <= 2.4) j++;
      const moved = Math.hypot(trace[j].x - trace[i].x, trace[j].z - trace[i].z);
      if (trace[j].t - trace[i].t >= 2.0 && moved < 0.35) { wins.push({ fromT: trace[i].t, toT: trace[j].t, x: trace[i].x, z: trace[i].z }); i = j; }
    }
    const stuck = [];
    for (const w of wins) {
      const last = stuck[stuck.length - 1];
      if (last && w.fromT - last.toT < 1.5 && Math.hypot(w.x - last.at[0], w.z - last.at[1]) < 1.2) { last.toT = w.toT; last.seconds = +(last.toT - last.fromT).toFixed(1); }
      else stuck.push({ fromT: w.fromT, toT: w.toT, seconds: +(w.toT - w.fromT).toFixed(1), at: [w.x, w.z] });
    }
    const end = trace.length ? trace[trace.length - 1] : null;
    const kinds = [...new Set(trace.map((t) => t.kind))];
    T.walk = {
      traceSeconds: trace.length ? trace[trace.length - 1].t : 0, samples: trace.length,
      reachedChamber: !!arrived, died, maxYJump: +maxYJump.toFixed(2), jumpAt,
      stuckWindows2s: stuck, totalStalledSeconds: +stuck.reduce((a, b) => a + b.seconds, 0).toFixed(1), interiorKindsSeen: kinds,
      endPos: end ? [end.x, end.y, end.z] : null, endKind: end ? end.kind : null,
      minY: Math.min(...trace.map((t) => t.y)), maxY: Math.max(...trace.map((t) => t.y)),
      walkableTrueFrac: +(trace.filter((t) => t.walkable).length / (trace.length || 1)).toFixed(3),
    };
    T.trace = trace;
    assert('walk-in reaches the Laborer chamber', !!arrived, `end=${JSON.stringify(T.walk.endPos)} kind=${T.walk.endKind}`);
    assert('no y jump > 1.5 m in the trace', maxYJump <= 1.5, `maxYJump=${maxYJump.toFixed(2)} at ${JSON.stringify(jumpAt && [jumpAt.t, jumpAt.x, jumpAt.y, jumpAt.z])}`);
    assert('no stuck window longer than 2 s', stuck.length === 0, JSON.stringify(stuck.slice(0, 3)));
    assert('camera stays interior inside the mine (kinds seen 2=drift,1=chamber)', kinds.includes(2) && kinds.includes(1), JSON.stringify(kinds));
    assert('screenshots are not flat images', shots.every((s) => s.metrics && s.metrics.full && s.metrics.full.stddev > 3),
      shots.map((s) => `${s.name}σ=${s.metrics && s.metrics.full ? s.metrics.full.stddev.toFixed(1) : '?'}`).join(' '));
    const fps = await readFps(page);
    T.fps = fps;
    T.consoleErrors = collectors.consoleErrors; T.pageErrors = collectors.pageErrors; T.failedRequests = collectors.failedRequests;
    assert('console errors empty', collectors.consoleErrors.length === 0, JSON.stringify(collectors.consoleErrors.slice(0, 3)));
    fs.writeFileSync(OUT, JSON.stringify(T, null, 2));
    log(`wrote ${OUT}`);
    if (args.abbey) log(`abbey summary: ${JSON.stringify(T.abbey && { hidden: T.abbey.lightsHidden && T.abbey.lightsHidden.fps, visible: T.abbey.lightsVisible && T.abbey.lightsVisible.fps, again: T.abbey.lightsHiddenAgain && T.abbey.lightsHiddenAgain.fps, calls: T.abbey.lightsHidden && T.abbey.lightsHidden.drawCalls, mineLights: T.abbey.mineLights.length })}`);
    if (T.video) log(`video: ${T.video.file || ''} ${T.video.human || ''} fps=${T.video.fps} frames=${T.video.frames}`);
    log(`fps: ${JSON.stringify(fps && { median: fps.median, min: fps.min, peak: fps.peak, slowFrames: fps.slowFrames })}`);
    log(`walk: ${JSON.stringify({ ...T.walk, jumpAt: T.walk.jumpAt && T.walk.jumpAt.t })}`);
  } finally {
    await browser.close();
  }
  const failed = T.assertions.filter((a) => !a.ok);
  log(failed.length ? `${failed.length} FAILING ASSERTIONS` : 'all assertions PASS');
  process.exit(0);
})().catch((e) => { console.error('R3MINE_WALK FAILED:', e && e.stack || e); process.exit(1); });
