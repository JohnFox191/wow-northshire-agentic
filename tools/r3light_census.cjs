#!/usr/bin/env node
/**
 * r3light_census.cjs — does the mine's lantern light cost the Abbey anything, and does the
 * footprint gate make it stop? (QA round 3, loot/mine lane; the number behind Ctx.gateLights.)
 *
 * three.js compiles a material's light loop from the lights VISIBLE IN THE SCENE, not from what the
 * camera can see, so "the lanterns are 100 m away and radius-limited" is not a cost argument: the
 * falloff is a per-fragment term, the light COUNT is a per-pixel term. The qa-fleet's equal-pixel
 * arms measured +133.5 ms/frame at the Abbey for four mine PointLights at identical megapixels.
 * This driver reads the thing that decision is made of — how many lights the renderer is being
 * asked to compile AT A GIVEN POSE — and the frame cost alongside it, at three poses:
 *
 *   abbey      the canonical showcase frame (the pose every fps row in this repo is scored at)
 *   mine yard  the spoil apron outside the portal   (gate should be ON here)
 *   chamber    the Laborer chamber, the quest room  (gate must be ON — a dark mine is a defect)
 *   abbey      again, to prove the set flips BACK off and to catch the recompile hitch crossing
 *
 * Frame cost is rAF-delta ms (mean / median / p95) at a FIXED canvas size and a held pose, which is
 * the only comparison SwiftShader on this shared box can honestly support; every row carries loadavg.
 *
 *   node tools/r3light_census.cjs --url http://127.0.0.1:4471/ --dist dist --sha <sha> \
 *        --out playtests/round3/fix-loot-quests-mine/light_census_<label>.json --label gated
 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { launchBrowser, webglProbe, shot } = require('./lib/browser.cjs');

const args = {};
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (a.startsWith('--')) { const k = a.slice(2); args[k] = process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[++i] : true; }
}
const URL0 = args.url, DIST = args.dist || 'dist', SHA = args.sha;
const OUT = args.out, LABEL = args.label || 'run';
const SAMPLE_MS = Number(args.sample || 9000);
// The poses, copied from src/data/layout.ts LANDMARKS (there is no runtime handle on them), and
// the shipped bench knobs: ?scale= forces the render BACKING STORE and freezes the governor, so
// both builds draw the SAME megapixels and the subtraction is about lights and nothing else.
const SPAWN = [-12, 52], ABBEY_FACE = [0, 24];
const MINE_MOUTH = [8, -95], MINE_CHAMBER = [8, -125];
const BENCH = 'tier=minimal&scale=0.55';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(...a);
if (!URL0 || !OUT || !SHA) { console.error('need --url --sha [--dist] --out [--label] [--sample]'); process.exit(2); }
fs.mkdirSync(path.dirname(OUT), { recursive: true });
process.on('SIGTERM', () => process.exit(143));
process.on('SIGINT', () => process.exit(130));

const load = () => { const [l1, l5, l15] = require('os').loadavg(); return [+l1.toFixed(2), +l5.toFixed(2), +l15.toFixed(2)]; };

/** the served page must be THIS tree's build, or the row is about somebody else's bytes */
async function assertArtifact(page) {
  const html = await (await fetch(URL0)).text();
  const names = (s) => [...String(s).matchAll(/(?:src|href)="\.?\/?(assets\/[^"]+\.js)"/g)].map((m) => m[1]);
  const served = names(html), local = names(fs.readFileSync(path.join(DIST, 'index.html'), 'utf8'));
  const asset = served.find((s) => local.includes(s));
  if (!asset) throw new Error(`served ${JSON.stringify(served)} is not dist's ${JSON.stringify(local)}`);
  const js = await (await fetch(new URL(asset, URL0).href)).arrayBuffer();
  const a = crypto.createHash('sha256').update(Buffer.from(js)).digest('hex');
  const b = crypto.createHash('sha256').update(fs.readFileSync(path.join(DIST, asset))).digest('hex');
  if (a !== b) throw new Error(`served ${asset} sha ${a.slice(0, 12)} != dist sha ${b.slice(0, 12)}`);
  const build = await page.evaluate(() => (window.__northshire && window.__northshire.build) || null);
  if (build !== SHA) throw new Error(`page reports build ${build}, expected ${SHA}`);
  return { asset, assetSha256_12: a.slice(0, 12), pageBuild: build };
}

/** read straight out of the live scene graph + renderer */
const CENSUS = () => {
  const g = window.__game;
  const lights = { point: 0, spot: 0, directional: 0, hemisphere: 0, ambient: 0 };
  const visible = { ...lights };
  const mineVisible = [];
  // Point lights in this scene come from two owners and they are told apart by COLOUR, not by
  // position: the mine's lanterns are 0xffb066 (Mine.lanternLight) and the enemy candle pool is
  // 0x9dff6a (Enemy.ts:78 — 3 pooled lights that ride along with whichever mob holds a candle, plus
  // one spare). Position would not do: the kobold camp sits at the mine mouth, and a green light
  // parked 90 m from the camera would be counted as a lantern.
  const MINE_LANTERN = 0xffb066, CANDLE = 0x9dff6a;
  let mineLights = 0, candleLights = 0, otherLights = 0;
  const otherColours = [];
  g.scene.traverse((o) => {
    if (!o.isLight) return;
    const kind = o.isPointLight ? 'point' : o.isSpotLight ? 'spot' : o.isDirectionalLight ? 'directional'
      : o.isHemisphereLight ? 'hemisphere' : o.isAmbientLight ? 'ambient' : null;
    if (!kind) return;
    lights[kind]++;
    // a light is only compiled if IT and every ancestor up to the scene is visible
    let on = o.visible, p = o.parent;
    while (on && p) { on = p.visible; p = p.parent; }
    if (on) visible[kind]++;
    if (on && kind === 'point') {
      const hex = o.color ? o.color.getHex() : -1;
      if (hex === MINE_LANTERN) { mineLights++; mineVisible.push(+o.intensity.toFixed(1)); }
      else if (hex === CANDLE) candleLights++;
      else { otherLights++; otherColours.push(hex); }
    }
  });
  const info = g.renderer.info.render;
  const q = g.quality || {};
  return {
    lightsInGraph: lights, lightsVisible: visible,
    mineLanternsVisible: mineLights, candlePoolLightsVisible: candleLights,
    otherPointLightsVisible: otherLights, otherPointColours: otherColours,
    visibleLanternIntensities: mineVisible,
    draws: info.calls, triangles: info.triangles,
    renderScale: q.renderScale === undefined ? null : q.renderScale,
    tier: q.tier || null,
    canvas: [g.renderer.domElement.width, g.renderer.domElement.height],
    mpix: +((g.renderer.domElement.width * g.renderer.domElement.height) / 1e6).toFixed(3),
    player: (() => { const p = g.player.position; return { x: +p.x.toFixed(1), z: +p.z.toFixed(1) }; })(),
  };
};

/**
 * A window sampler that keeps running while the DRIVER does something: started, then read later.
 * The footprint gate trades a steady per-pixel cost for a ONE-TIME material recompile when the hero
 * crosses the boundary, and a held-pose median is exactly the statistic that hides a spike. So the
 * crossing gets its own continuous delta series, with max and the count of frames over 500 ms and
 * over 1000 ms reported, because SwiftShader compiles shaders on the CPU and a recompile shows up as
 * one ugly hitch rather than as a lower average.
 */
const SAMPLER_START = (ms) => {
  window.__fr = [];
  window.__frStats = null;
  let last = performance.now();
  const t0 = last;
  const tick = (t) => {
    window.__fr.push(+(t - last).toFixed(1)); last = t;
    if (t - t0 < ms) requestAnimationFrame(tick);
    else {
      const s = window.__fr.slice(2).sort((a, b) => a - b);
      window.__frStats = {
        frames: s.length,
        median_ms: +s[Math.floor(s.length / 2)].toFixed(1),
        p95_ms: +(s[Math.floor(s.length * 0.95)] || s[s.length - 1]).toFixed(1),
        max_ms: s[s.length - 1],
        over_500ms: s.filter((v) => v > 500).length,
        over_1000ms: s.filter((v) => v > 1000).length,
      };
    }
  };
  requestAnimationFrame(tick);
  return 'sampling';
};

/** rAF-delta frame times over a window, with the pose held (no input, camera settled) */
const FRAMES = (ms) => new Promise((res) => {
  const out = [];
  let last = performance.now();
  const t0 = last;
  const tick = (t) => {
    out.push(t - last); last = t;
    if (t - t0 < ms) requestAnimationFrame(tick);
    else {
      const s = out.slice(2).sort((a, b) => a - b);   // drop the two warm-up deltas
      res({
        frames: s.length,
        mean_ms: +(s.reduce((x, y) => x + y, 0) / s.length).toFixed(1),
        median_ms: +s[Math.floor(s.length / 2)].toFixed(1),
        p95_ms: +(s[Math.floor(s.length * 0.95)] || s[s.length - 1]).toFixed(1),
        fps_from_median: +(1000 / s[Math.floor(s.length / 2)]).toFixed(2),
      });
    }
  };
  requestAnimationFrame(tick);
});

(async () => {
  // the shared driver helper: same Chromium flags as every other evidence row in this repo, and the
  // same console/pageerror collectors, so "console errors empty" means the same thing here as elsewhere
  const { browser, page, collectors } = await launchBrowser({ outDir: path.dirname(OUT) });
  const errs = [];
  try {
    await page.goto(URL0 + (URL0.includes('?') ? '&' : '?') + 'nosave=1&' + BENCH, { waitUntil: 'load', timeout: 90000 });
    await page.waitForSelector('.boot-go', { timeout: 60000 });
    const gl = await webglProbe(page);
    if (!gl || !gl.ok) throw new Error('WebGL2 unavailable — environment failure, not a result');
    await (await page.$('.boot-go')).click();
    await page.waitForFunction('window.__WOW_DEBUG__ && window.__WOW_DEBUG__.state().phase === "play"', null, { timeout: 60000 });
    const artifact = await assertArtifact(page);
    log(`[${LABEL}] serving ${artifact.asset} · build ${artifact.pageBuild} · load=${load()}`);

    const poses = [
      ['abbey_first', null],          // where the boot puts the hero: the pose every fps row uses
      ['mine_yard', 'yard'],
      ['chamber', 'chamber'],
      ['abbey_again', 'back'],
    ];
    const rows = [];
    for (const [name, where] of poses) {
      if (where === 'yard' || where === 'chamber') {
        await page.evaluate(([which, mouth, chamber]) => {
          const D = window.__WOW_DEBUG__;
          const t = which === 'yard' ? [mouth[0] + 2.5, mouth[1] + 6] : [chamber[0], chamber[1]];
          D.teleport(t[0], t[1], { face: [mouth[0], mouth[1] - 20], seat: true });   // look into the hill
        }, [where, MINE_MOUTH, MINE_CHAMBER]);
      } else if (where === 'back') {
        await page.evaluate(([spawn, face]) => {
          window.__WOW_DEBUG__.teleport(spawn[0], spawn[1], { face, seat: true });
        }, [SPAWN, ABBEY_FACE]);
      }
      await sleep(3500);                       // camera settles, governor stops chasing
      const crossT0 = Date.now();
      const census = await page.evaluate(CENSUS);
      const frames = await page.evaluate(FRAMES, SAMPLE_MS);
      const row = { pose: name, ...census, ...frames, loadAtRow: load() };
      rows.push(row);
      log(`  ${name.padEnd(12)} visible lights ${JSON.stringify(census.lightsVisible)} · mpix ${census.mpix}` +
        ` · median ${frames.median_ms} ms (${frames.fps_from_median} fps) · draws ${census.draws} · load=${row.loadAtRow}`);
      if (name === 'abbey_again') row.crossMs = Date.now() - crossT0;
    }

    // ── churn: how often does a pooled light change hands or state while the player stands in a
    // kobold camp? A gate that flips twice a second is a strobe, and a strobe is worse than the
    // cost it saves, so the count is measured before anyone is allowed to trust the radius. Holder
    // identity is the object the light is parented to (the candle on that mob's rig), so a swap of
    // holders counts even when the visible COUNT does not change.
    await page.evaluate(([mouth]) => {
      window.__WOW_DEBUG__.teleport(mouth[0] + 2.5, mouth[1] + 6, { face: [mouth[0], mouth[1] - 20], seat: true });
    }, [MINE_MOUTH]);
    await sleep(2500);
    const churn = await page.evaluate((ms) => new Promise((res) => {
      const samples = [];
      const grab = () => {
        const g = window.__game;
        const lights = [];
        g.scene.traverse((o) => { if (o.isPointLight && o.color && o.color.getHex() === 0x9dff6a) lights.push(o); });
        samples.push({
          t: Date.now(),
          visible: lights.filter((l) => l.visible).length,
          holders: lights.filter((l) => l.visible).map((l) => (l.parent ? l.parent.uuid.slice(0, 8) : 'none')).sort().join(','),
        });
      };
      grab();
      const iv = setInterval(grab, 100);
      setTimeout(() => {
        clearInterval(iv);
        const v = samples.map((x) => x.visible), h = samples.map((x) => x.holders);
        res({
          samples: samples.length, windowMs: Date.now() - samples[0].t,
          visibleMin: Math.min(...v), visibleMax: Math.max(...v),
          visibleChanges: v.filter((x, i) => i && x !== v[i - 1]).length,
          holderChanges: h.filter((x, i) => i && x !== h[i - 1]).length,
          perSecond: +((v.filter((x, i) => i && x !== v[i - 1]).length + h.filter((x, i) => i && x !== h[i - 1]).length) /
            ((Date.now() - samples[0].t) / 1000)).toFixed(2),
        });
      }, ms);
    }), 8000);
    rows.push({ pose: 'churn_kobold_camp', ...churn, loadAtRow: load() });
    log(`  churn 8s       candle visible ${churn.visibleMin}-${churn.visibleMax} · visible flips ${churn.visibleChanges}` +
      ` · holder swaps ${churn.holderChanges} · ${(churn.perSecond).toFixed(2)}/s · load=${churn.loadAtRow}`);

    // the screenshot the reviewer asked for: a mob in the near field has to still be LIT
    await shot(page, path.dirname(OUT), `candles_${LABEL}`);

    // ── the crossing itself: the gate's one honest cost, measured as a spike, not an average ──
    // The hero is parked at the Abbey (lights off on a gated build), the sampler is running, and the
    // hero is put into the mine yard mid-window. A teleport rather than a walk is deliberate here:
    // the gate decision is a distance test, so the crossing event is identical either way, and the
    // WALK that a player actually makes is what tools/r3mine_walk.cjs already proves works.
    await page.evaluate(([spawn, face]) => {
      window.__WOW_DEBUG__.teleport(spawn[0], spawn[1], { face, seat: true });
    }, [SPAWN, ABBEY_FACE]);
    await sleep(3500);
    const beforeCross = await page.evaluate(CENSUS);
    await page.evaluate(SAMPLER_START, 9000);
    await sleep(2500);
    const tFlip0 = Date.now();
    await page.evaluate(([mouth]) => {
      window.__WOW_DEBUG__.teleport(mouth[0] + 2.5, mouth[1] + 6, { face: [mouth[0], mouth[1] - 20], seat: true });
    }, [MINE_MOUTH]);
    await sleep(7000);
    const crossStats = await page.evaluate(() => window.__frStats);
    const afterCross = await page.evaluate(CENSUS);
    const cross = {
      pose: 'crossing_abbey_to_yard',
      lanternsBefore: beforeCross.mineLanternsVisible, lanternsAfter: afterCross.mineLanternsVisible,
      teleportedAtMsIntoWindow: 2500, flipWallMs: Date.now() - tFlip0,
      ...crossStats, mpix: afterCross.mpix, draws: afterCross.draws, loadAtRow: load(),
    };
    rows.push(cross);
    log(`  crossing     lanterns ${cross.lanternsBefore} -> ${cross.lanternsAfter} · median ${cross.median_ms} ms` +
      ` · max ${cross.max_ms} ms · >500 ms ${cross.over_500ms} · >1000 ms ${cross.over_1000ms} · load=${cross.loadAtRow}`);

    const first = rows[0], back = rows[3];
    const verdict = {
      mineLanternsVisibleAtAbbey_first: first.mineLanternsVisible,
      mineLanternsVisibleInChamber: rows[2].mineLanternsVisible,
      mineLanternsVisibleAtAbbey_again: back.mineLanternsVisible,
      // 4 = the whole footprint set is on, 0 = the Abbey is back to what main draws minus nothing
      gateKeepsTheChamberLit: rows[2].mineLanternsVisible === 4,
      gateTurnsThemOffAtTheAbbey: (back.mineLanternsVisible || 0) === 0,
      // context, not a verdict: the enemy candle pool is main's own cost (Enemy.ts:78) and every
      // arm here carries the same number of them, so it cannot explain a between-arm difference
      candlePoolVisible: rows.filter((r) => r.candlePoolLightsVisible !== undefined).map((r) => r.candlePoolLightsVisible),
      crossing: cross.median_ms === undefined ? null : {
        lanterns: [cross.lanternsBefore, cross.lanternsAfter],
        medianMs: cross.median_ms, maxMs: cross.max_ms,
        framesOver500ms: cross.over_500ms, framesOver1000ms: cross.over_1000ms,
      },
      abbeyMedianMs_first_vs_again: [first.median_ms, back.median_ms],
      consoleErrors: errs.length, failedRequests: collectors.failedRequests.length,
    };
    const json = { label: LABEL, basis: `CSS 1280x720, renderScale pinned 0.55, pose held, rAF-delta ms`,
      servedBundle: artifact.asset, servedBundleSha256_12: artifact.assetSha256_12, pageBuild: artifact.pageBuild,
      requestedSha: SHA, sampleMsPerRow: SAMPLE_MS, hostLoad: load(), rows, verdict };
    fs.writeFileSync(OUT, JSON.stringify(json, null, 1));
    collectors.consoleErrors.forEach((e) => errs.push(e));
    collectors.pageErrors.forEach((e) => errs.push(e));
    log(`[${LABEL}] verdict ${JSON.stringify(verdict)} · console errors ${errs.length}`);
    log(`[${LABEL}] wrote ${OUT}`);
    process.exitCode = errs.length ? 1 : 0;
  } finally {
    try { await browser.close(); } catch (_) { /* already gone */ }
  }
})();
