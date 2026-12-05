// sharpness_2b.cjs — DAYTONA "what the player loses" capture pair (Round 2b deliverable 2).
// ---------------------------------------------------------------------------
// A 720p window rendering ~500x281 internally is soft. To make the floor decision decidable this
// shoots the SAME named poses at renderScale 1.0 (native) and at each candidate floor, at the real
// CSS 1280x720 presentation size, so the reader can see exactly what legibility the lower buffer
// costs. Screenshots are the compositor-upscaled output the player sees — full resolution.
//
//   node sharpness_2b.cjs <URL> <OUT_DIR>
// env: FLOORS csv (default "0.40,0.33"), NATIVE (default 1 -> always shoot scale 1.0), POSES csv.
// RUNTIME DEPENDENCY (Director fleet post-mortem, 2026-12-05): this scenario cannot run
// from a warm snapshot that lacks playwright-core — MODULE_NOT_FOUND's bare NAME read as a
// game defect; the real cause was a skipped install step, which is load-bearing. The guard
// below turns that crash into a self-explanatory artifact instead of a mystery stack.
let chromium;
try { ({ chromium } = require('playwright-core')); } catch (e) {
  console.log(JSON.stringify({ scenario: 'sharpness_2b', ok: false, error: 'playwright-core is not resolvable (' + String((e && e.message) || e) + ') — cannot run from a snapshot that lacks it; run the install step or set NODE_PATH=/usr/local/lib/node_modules. NOT a game failure.' }));
  process.exit(2);
}
const fs = require('fs');
const path = require('path');
const URL_ = process.argv[2] || 'http://127.0.0.1:4173/';
const OUT = process.argv[3] || '/app/artifacts';
fs.mkdirSync(OUT, { recursive: true });
const FLOORS = (process.env.FLOORS || '0.40,0.33').split(',').map((s) => parseFloat(s)).filter((n) => n > 0 && n <= 1);
const SHOOT = (process.env.NATIVE === '0' ? [] : [1.0]).concat(FLOORS);
const TIER = (process.env.TIER || 'minimal').toLowerCase();
const WARMUP = parseInt(process.env.WARMUP || '3500', 10) || 3500;
const SETTLE = parseInt(process.env.SETTLE || '4000', 10) || 4000;
const VP = { width: 1280, height: 720 };
const withQuery = (b, k, v) => `${b}${b.includes('?') ? '&' : '?'}${k}=${v}`;
const BUILD = { sha: process.env.BUILD_SHA || 'unknown', class: process.env.BUILD_CLASS || 'branch build', sha_source: 'BUILD_SHA env (git stripped from sandbox tarball)', clock: 'wall-clock rAF from first frame; run UTC ' + new Date().toISOString() };

// Poses chosen for legibility content (signs, banners, cobble, rock, rose window), not just pretty.
const POSES = [
  { name: 'spawn_vista',    x: -12, z: 52,  look: [0, 0] },
  { name: 'abbey_exterior', x: 0,   z: 34,  look: [0, -10] },
  { name: 'abbey_interior', x: 0,   z: 6,   look: [0, -12] },
  { name: 'mine_chamber',   x: 8,   z: -124, look: [8, -130] },
];
const WANT = (process.env.POSES || 'spawn_vista,abbey_exterior,abbey_interior,mine_chamber').split(',').map((s) => s.trim());
const ACTIVE = POSES.filter((p) => WANT.includes(p.name));

(async () => {
  const t0 = Date.now();
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const shots = [];
  for (const sc of SHOOT) {
    const url = withQuery(URL_, 'tier', TIER) + `&scale=${sc}`;
    const ctx = await browser.newContext({ viewport: VP });
    const page = await ctx.newPage();
    await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
    await page.waitForTimeout(WARMUP);
    await page.mouse.click(VP.width / 2, VP.height / 2);
    await page.waitForTimeout(500);
    const buf = await page.evaluate(() => { const g = window.__game; return g ? { w: g.renderer.domElement.width, h: g.renderer.domElement.height, scale: g.renderScale } : null; });
    for (const pose of ACTIVE) {
      await page.evaluate(([x, z]) => window.__WOW_DEBUG__ && window.__WOW_DEBUG__.teleport(x, z), [pose.x, pose.z]).catch(() => {});
      await page.evaluate(([x, z]) => window.__WOW_DEBUG__ && window.__WOW_DEBUG__.aimAt(x, z), pose.look).catch(() => {});
      await page.waitForTimeout(SETTLE); // let camera lerp + texture upload settle (B23)
      const file = `sharp_scale${sc}_${pose.name}.png`;
      await page.screenshot({ path: path.join(OUT, file) });
      shots.push({ scale: sc, bufScaleReadBack: buf ? buf.scale : null, bufW: buf ? buf.w : null, bufH: buf ? buf.h : null, pose: pose.name, file });
    }
    await ctx.close();
  }
  await browser.close();
  const summary = { scenario: 'sharpness_2b', build: BUILD, ok: shots.length > 0, basis: `Daytona SwiftShader, tier=${TIER}, CSS ${VP.width}x${VP.height} (buffer scaled per ?scale), full-res captures`,
    scales: SHOOT, poses: WANT, shots, n: shots.length, duration_s: Math.round((Date.now() - t0) / 100) / 10 };
  fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary));
  process.exit(summary.ok ? 0 : 1);
})().catch((e) => { const msg = { scenario: 'sharpness_2b', ok: false, error: String((e && e.stack) || e) }; try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(msg, null, 2)); } catch { /* ignore */ } console.log(JSON.stringify(msg)); process.exit(1); });
