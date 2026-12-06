// landmarks_lane_final.cjs — LANE-INTEGRATED evidence for world-landmarks-forma (round 3).
// One sandbox, three boots, all from the SAME git-archived lane tip:
//   A) ?tier=full           -> census every family's placed rows (47 expected: abbey 9,
//                              mine 12, road 17, vineyards 9) + hero shot at abbey plaza
//   B) ?tier=low            -> 15 s fps at the abbey sightline, packs ON  + screenshot
//   C) ?tier=low&noland=1   -> identical pose, round-3 packs OFF + screenshot (the seam pair)
// Provenance: the runner now exports BUILD_SHA at build time; the page must self-report
// the lane sha (first cloud run in the fleet that CAN do this — assert it, fail if 'unknown').
// Self-contained single file (uploaded as /app/scenario.cjs). Budget < 210 s wall.
'use strict';
const fs = require('fs'), path = require('path');
const EXPECT_BUILD = process.env.LANE_SHA || null; // via --scenario-env LANE_SHA=... (runner consumes it at main tip)
const OUT = process.argv[3] || '/app/artifacts';
const BASE = process.argv[2] || 'http://127.0.0.1:4173/';
const EXPECT = { 'abbey-yard': 9, mine: 12, road: 17, vineyards: 9 }; // keys = makeLandmarkPack names
const T = { t0: Date.now(), steps: [] };
const step = (n, o) => T.steps.push({ n, ms: Date.now() - T.t0, ...o });
const summary = { scenario: 'landmarks_lane_final', pass: false, notes: [] };

function bootPrelude(page) { // shared probe glue (road/vineyards idiom)
  return page.addInitScript(() => {
    // __WOW_DEBUG__.game does NOT exist (fleet-documented at a391123); the real surface
    // is window.__game + a merged __WOW_DEBUG__ WITHOUT a game field. Fallback idiom:
    const g = () => (window.__WOW_DEBUG__ && window.__WOW_DEBUG__.game) || window.__game || null;
    window.__landmarks = () => {
      const out = { byPack: {} };
      const game = g(); if (!game) return out;
      const root = game.scene && game.scene.getObjectByName('landmarkPacks'); if (!root) return out;
      root.traverse(o => {
        const lm = o.userData && o.userData.landmark; if (!lm || !lm.pack) return;
        const b = out.byPack[lm.pack] = out.byPack[lm.pack] || { placed: 0, visible: 0, tris: 0, draws: 0 };
        b.placed++;
        let vis = o.visible, p = o.parent; while (vis && p) { vis = p.visible; p = p.parent; } // ancestor-effective
        if (vis) b.visible++;
        if (o.isMesh && o.geometry) {
          const ix = o.geometry.index; b.tris += ((ix ? ix.count : (o.geometry.attributes.position || {}).count || 0) / 3) | 0;
          b.draws++;
        }
      });
      out.total = Object.values(out.byPack).reduce((s, b) => s + b.placed, 0);
      return out;
    };
    window.__build = () => ({ version: (window.__northshire || {}).version, build: (window.__northshire || {}).build });
    window.__pose = (x, z) => { const d = window.__WOW_DEBUG__; if (!d || !d.teleport) return false; d.teleport(x, z); return true; };
    window.__fps = async (ms) => new Promise(res => {
      const all = []; let last = performance.now(), stop = false;
      const tick = () => { const n = performance.now(); all.push(n - last); last = n; if (!stop && all.length < 1e6) requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
      setTimeout(() => { stop = true;
        const s = all.slice(2).sort((a, b) => a - b), mean = s.reduce((x, y) => x + y, 0) / Math.max(1, s.length);
        res({ frames: s.length, fps: +(1000 / mean).toFixed(1), p95_ms: +s[Math.floor(s.length * 0.95)].toFixed(1), over250ms: +(100 * s.filter(v => v > 250).length / Math.max(1, s.length)).toFixed(1) });
      }, ms);
    });
  });
}

async function main() {
  const { chromium } = require('playwright-core');
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const errs = [];
  const newPage = async (url) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    page.on('pageerror', e => errs.push(String(e).slice(0, 200)));
    await bootPrelude(page);
    await page.goto(BASE + url, { waitUntil: 'load', timeout: 60000 });
    await page.waitForFunction(() => { try { return !!((window.__game || (window.__WOW_DEBUG__ && window.__WOW_DEBUG__.game)) && document.querySelector('canvas')); } catch (e) { return false; } }, { timeout: 60000 });
    await page.waitForTimeout(3500); // let models + props settle
    return { ctx, page };
  };
  // -- BUILD-IDENTITY ARM (also proves --scenario-env is ALIVE, not dead) --
  summary.env_lane_sha = EXPECT_BUILD;
  try {
    const { ctx, page } = await newPage('?nosave=1&tier=full&hour=13');
    summary.build = await page.evaluate(() => window.__build());
    summary.build_nonunknown = !!(summary.build && summary.build.build && summary.build.build !== 'unknown');
    summary.build_matches_lane_sha = !!(EXPECT_BUILD && summary.build && String(summary.build.build).startsWith(EXPECT_BUILD.slice(0, 7)));
    // -- CENSUS at full tier --
    await page.waitForFunction(() => window.__landmarks().total >= 40, { timeout: 30000 }).catch(() => summary.notes.push('census never reached 40'));
    summary.census = await page.evaluate(() => window.__landmarks());
    summary.census_expect = EXPECT;
    summary.census_pass = Object.entries(EXPECT).every(([k, v]) => summary.census.byPack[k] && summary.census.byPack[k].placed === v);
    summary.tris_total = Object.values(summary.census.byPack || {}).reduce((s, x) => s + x.tris, 0);
    await page.evaluate(() => window.__pose(0, 22)); await page.waitForTimeout(1200);
    await page.screenshot({ path: path.join(OUT, 'lane_abbey_full.jpg') });
    await ctx.close();
  } catch (e) { summary.notes.push('full boot: ' + String(e).slice(0, 160)); }
  // -- FPS A/B arms at tier=low, abbey plaza pose --
  const fpsArms = {};
  for (const [name, url] of [['packs_on', '?nosave=1&tier=low&hour=13'], ['packs_off_noland', '?nosave=1&tier=low&hour=13&noland=1']]) {
    try {
      const { ctx, page } = await newPage(url);
      await page.evaluate(() => window.__pose(0, 22)); await page.waitForTimeout(1500);
      fpsArms[name] = await page.evaluate(() => window.__fps(15000));
      fpsArms[name].census_total = (await page.evaluate(() => window.__landmarks())).total;
      await page.screenshot({ path: path.join(OUT, `lane_abbey_low_${name}.jpg`) });
      await ctx.close();
    } catch (e) { summary.notes.push(name + ': ' + String(e).slice(0, 160)); }
  }
  summary.fps = fpsArms;
  if (fpsArms.packs_on && fpsArms.packs_off_noland) {
    const on = fpsArms.packs_on.fps, off = fpsArms.packs_off_noland.fps;
    summary.fps_ratio_on_over_off = +(on / Math.max(0.1, off)).toFixed(2);
    summary.noland_seam_works = fpsArms.packs_off_noland.census_total === 0; // round-3 packs fully hidden
  }
  summary.page_errors = errs.length; summary.errors = errs.slice(0, 5);
  summary.pass = !!(summary.census_pass && summary.noland_seam_works && summary.build_nonunknown &&
    (summary.build_matches_lane_sha || !EXPECT_BUILD) && summary.page_errors === 0 &&
    summary.fps_ratio_on_over_off !== undefined && summary.fps_ratio_on_over_off <= 1.25);
  return summary;
}
main().catch(e => { summary.fatal = String(e).slice(0, 300); return summary; })
  .then(s => { s.elapsed_s_wall = +((Date.now() - T.t0) / 1000).toFixed(1); s.steps = T.steps.length;
    fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify(s, null, 1));
    console.log('LANE-FINAL ' + JSON.stringify({ pass: s.pass, build: s.build && s.build.build, census: s.census && s.census.total, seam: s.noland_seam_works, ratio: s.fps_ratio_on_over_off }));
    process.exit(s.pass ? 0 : 1); });
