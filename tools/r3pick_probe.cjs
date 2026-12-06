/**
 * r3pick_probe.cjs — what does the shipped click router actually do with a corpse click?
 *
 * Kills one kobold, stands 2.9 m away with the camera settled, then calls the game's OWN
 * CombatSystem.pick() at the screen point where the corpse is visible and prints exactly what came
 * back — the returned hit, or the thrown error. That is the difference between "the raycast missed",
 * "the hero's own body stole the click", and "the whole raycast pass died".
 *
 *   node tools/r3pick_probe.cjs [--url=http://127.0.0.1:4406/] [--n=6]
 */
'use strict';
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const argv = {};
for (const a of process.argv.slice(2)) { const m = /^--([^=]+)(?:=(.*))?$/.exec(a); if (m) argv[m[1]] = m[2] === undefined ? true : m[2]; }
const URL = (argv.url || 'http://127.0.0.1:4406/') + (String(argv.url || '').includes('?') ? '&' : '?') + 'nosave=1';
const N = Number(argv.n || 6);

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
  console.log('fps', await page.evaluate(() => window.__game.quality ? window.__game.quality.fps : null));

  for (let i = 0; i < N; i++) {
    const setup = await page.evaluate((side) => {
      const g = window.__game, D = window.__WOW_DEBUG__;
      const m = g.enemies.mobs.find((x) => x.alive && /kobold/.test(x.kind));
      if (!m) return { err: 'no live kobold' };
      g.enemies.kill(m, true);
      D.teleport(m.pos.x + side * 2.9, m.pos.z, { face: [m.pos.x, m.pos.z], seat: true });
      D.aimAt(m.pos.x, m.pos.z);
      return { id: m.id, kind: m.kind, copper: m.copper, drops: m.drops.length };
    }, i % 2 ? 1 : -1);
    if (setup.err) { console.log('skip', setup.err); continue; }
    // let the follow camera stop swinging (real frames)
    let prev = null;
    for (let k = 0; k < 20; k++) {
      const c = await page.evaluate(() => { const p = window.__game.camera.position; return [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)]; });
      if (prev && Math.hypot(c[0] - prev[0], c[1] - prev[1], c[2] - prev[2]) < 0.02) break;
      prev = c; await sleep(200);
    }
    const out = await page.evaluate((id) => {
      const g = window.__game, D = window.__WOW_DEBUG__;
      const m = g.enemies.mobs.find((x) => x.id === id);
      const cam = g.camera.position, pl = g.player.position;
      const sys = (g.systems || []).find((s) => s.name === 'combat') || g.combat;
      const pts = {
        body: D.screenPos(m.pos.x, m.pos.y + 0.15, m.pos.z),
        torso: D.screenPos(m.pos.x, m.pos.y + 0.85, m.pos.z),
        head: D.screenPos(m.pos.x, m.pos.y + 1.4, m.pos.z),
        me: D.screenPos(pl.x, pl.y + 0.95, pl.z),
      };
      const ndc = (p) => [(p.x / window.innerWidth) * 2 - 1, -((p.y / window.innerHeight) * 2 - 1)];
      const res = {};
      for (const key of ['body', 'torso', 'head']) {
        const [nx, ny] = ndc(pts[key]);
        try {
          const hit = sys.pick ? sys.pick(nx, ny) : 'no-pick-method';
          res[key] = { ok: true, hit: hit ? { type: hit.type, id: hit.id } : null };
        } catch (e) { res[key] = { threw: String(e).split('\n')[0] }; }
        // and what the hover router (same code path, throttled) says
        res[key].screen = [Math.round(pts[key].x), Math.round(pts[key].y)];
      }
      return {
        id: m.id, alive: m.alive, vanished: m.vanished, looted: m.looted,
        cam: { x: +cam.x.toFixed(2), y: +cam.y.toFixed(2), z: +cam.z.toFixed(2) },
        pl: { x: +pl.x.toFixed(2), y: +pl.y.toFixed(2), z: +pl.z.toFixed(2) },
        mPos: { x: +m.pos.x.toFixed(2), y: +m.pos.y.toFixed(2), z: +m.pos.z.toFixed(2) },
        dist: +Math.hypot(pl.x - m.pos.x, pl.z - m.pos.z).toFixed(2),
        pxFromMe: Math.round(Math.hypot(pts.body.x - pts.me.x, pts.body.y - pts.me.y)),
        res,
      };
    }, setup.id);
    console.log(JSON.stringify(out));
    await sleep(400);
  }
  await browser.close();
})().catch((e) => { console.error('FAILED', e.message); process.exit(2); });
