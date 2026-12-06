/**
 * r3pick_inside.cjs — inside the shipped click router, one corpse click at a time.
 *
 * Patches the CombatSystem's own THREE.Raycaster instance so a single call to the game's own
 * pick() also tells us: how many pick roots it traversed, what the ray actually hit (with distance
 * and whether that object carries a pick owner), how far the ray passed from the hero's torso
 * sphere, and how far it passed from the corpse's near-miss sphere. That is the difference between
 * "the raycast missed", "the hero stole the click", and "the forgiving fallback rejected a click
 * that was standing right on the corpse".
 *
 *   node tools/r3pick_inside.cjs [--url=http://127.0.0.1:4406/] [--n=4]
 */
'use strict';
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const argv = {};
for (const a of process.argv.slice(2)) { const m = /^--([^=]+)(?:=(.*))?$/.exec(a); if (m) argv[m[1]] = m[2] === undefined ? true : m[2]; }
const URL = (argv.url || 'http://127.0.0.1:4406/') + (String(argv.url || '').includes('?') ? '&' : '?') + 'nosave=1';
const N = Number(argv.n || 4);

(async () => {
  const browser = await chromium.launch({
    executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  page.on('pageerror', (e) => console.log('PAGEERROR', String(e).split('\n')[0]));
  await page.goto(URL, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction('!!window.__game && !!window.__WOW_DEBUG__', null, { timeout: 60000 });
  await page.evaluate(() => document.getElementById('boot-card').click());
  await page.waitForFunction('window.__WOW_DEBUG__.state().phase === "play"', null, { timeout: 30000 });
  await sleep(2000);

  for (let i = 0; i < N; i++) {
    const setup = await page.evaluate((side) => {
      const g = window.__game, D = window.__WOW_DEBUG__;
      const m = g.enemies.mobs.find((x) => x.alive && /kobold/.test(x.kind));
      if (!m) return { err: 'no live kobold' };
      g.enemies.kill(m, true);
      D.teleport(m.pos.x + side * 2.9, m.pos.z, { face: [m.pos.x, m.pos.z], seat: true });
      D.aimAt(m.pos.x, m.pos.z);
      return { id: m.id };
    }, i % 2 ? 1 : -1);
    if (setup.err) { console.log('skip', JSON.stringify(setup)); continue; }
    let prev = null;
    for (let k = 0; k < 20; k++) {
      const c = await page.evaluate(() => { const p = window.__game.camera.position; return [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)]; });
      if (prev && Math.hypot(c[0] - prev[0], c[1] - prev[1], c[2] - prev[2]) < 0.02) break;
      prev = c; await sleep(200);
    }
    const out = await page.evaluate((id) => {
      const g = window.__game, D = window.__WOW_DEBUG__;
      const m = g.enemies.mobs.find((x) => x.id === id);
      const sys = (g.systems || []).find((s) => s.name === 'combat') || g.combat;
      const rc = sys.ray;                                     // the router's own Raycaster
      const orig = rc.intersectObjects.bind(rc);
      let seen = null;
      rc.intersectObjects = (objs, deep) => {
        const r = orig(objs, deep);
        seen = {
          roots: objs.length,
          deep,
          near: rc.near, far: rc.far,
          hits: r.slice(0, 4).map((h) => ({
            d: +h.distance.toFixed(2),
            name: h.object.name || h.object.type,
            pick: h.object.userData.pick || (h.object.parent && h.object.parent.userData && h.object.parent.userData.pick) || null,
          })),
        };
        return r;
      };
      const p = D.screenPos(m.pos.x, m.pos.y + 0.15, m.pos.z);
      const nx = (p.x / window.innerWidth) * 2 - 1, ny = -((p.y / window.innerHeight) * 2 - 1);
      let hit = null, threw = null;
      try { hit = sys.pick(nx, ny); } catch (e) { threw = String(e).split('\n')[0]; }
      rc.intersectObjects = orig;
      // now measure the two manual sphere tests against the same ray the router just used
      const ray = sys.ray.ray;
      const V = (x, y, z) => ({ x, y, z });
      const d2 = (px, py, pz) => {
        const ox = ray.origin.x, oy = ray.origin.y, oz = ray.origin.z;
        const dx = px - ox, dy = py - oy, dz = pz - oz;
        const t = dx * ray.direction.x + dy * ray.direction.y + dz * ray.direction.z;
        if (t < 0) return { t, perpSq: dx * dx + dy * dy + dz * dz };
        const cx = ox + ray.direction.x * t - px, cy = oy + ray.direction.y * t - py, cz = oz + ray.direction.z * t - pz;
        return { t: +t.toFixed(2), perpSq: +(cx * cx + cy * cy + cz * cz).toFixed(3) };
      };
      const pl = g.player.position;
      const self = d2(pl.x, pl.y + 0.95, pl.z);
      const corpse = d2(m.pos.x, m.pos.y + 0.35, m.pos.z);
      const corpseBody = d2(m.pos.x, m.pos.y + 0.15, m.pos.z);
      return {
        id: m.id, clickPx: [Math.round(p.x), Math.round(p.y)],
        origin: [+ray.origin.x.toFixed(2), +ray.origin.y.toFixed(2), +ray.origin.z.toFixed(2)],
        dir: [+ray.direction.x.toFixed(3), +ray.direction.y.toFixed(3), +ray.direction.z.toFixed(3)],
        player: [+pl.x.toFixed(2), +pl.y.toFixed(2), +pl.z.toFixed(2)],
        corpse: [+m.pos.x.toFixed(2), +m.pos.y.toFixed(2), +m.pos.z.toFixed(2)],
        self, corpse, corpseBody, seen, hit: hit ? { type: hit.type, id: hit.id } : null, threw,
        V: void 0,
      };
    }, setup.id);
    console.log(JSON.stringify(out));
    await sleep(400);
  }
  await browser.close();
})().catch((e) => { console.error('FAILED', e.message); process.exit(2); });
