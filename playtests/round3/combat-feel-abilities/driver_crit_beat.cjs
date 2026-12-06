// Last lane measurement before worker_done: does the CRIT beat actually fire, and what does the
// hitstop cost in sim time on this host? Real code paths only: crits are forced through
// EnemySystem.damage (the same entry a player swing uses), never by faking the bus.
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');
const url = process.argv[2];
(async () => {
  const browser = await chromium.launch({
    executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  try {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
    const errors = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(url + '?nosave=1&tier=low', { waitUntil: 'networkidle' });
    await page.waitForTimeout(2500);
    await page.mouse.click(640, 360);
    await page.waitForTimeout(1200);
    await page.evaluate(() => {
      const gm = window.__WOW_DEBUG__;
      const m = gm.mobs().filter((x) => x.alive && x.kind.includes('kobold')).sort((a, b) => a.dist - b.dist)[0];
      window.__cid = m.id; gm.teleport(m.x - 2.5, m.z - 2.5); gm.aimAt(m.x, m.z);
    });
    await page.waitForFunction(() => {
      const g = window.__game, p = g.player;
      const k = window.__lc || { x: p.position.x, z: p.position.z, y: g.camera.position.y, yaw: p.camYaw };
      const still = Math.abs(k.x - p.position.x) < 0.002 && Math.abs(k.z - p.position.z) < 0.002
        && Math.abs(k.y - g.camera.position.y) < 0.005 && Math.abs((k.yaw ?? 0) - (p.camYaw ?? 0)) < 0.0005;
      window.__lc = { x: p.position.x, z: p.position.z, y: g.camera.position.y, yaw: p.camYaw };
      return still;
    }, { timeout: 60000, polling: 200 }).catch(() => null);

    const r = await page.evaluate(() => new Promise((res) => {
      const g = window.__game;
      const f = window.__feel;
      const m = g.enemies.mobs.find((x) => x.id === window.__cid);
      const before = { crits: f.crits, popups: f.popups, punches: f.punches, hitStops: f.hitStops, punchMaxDeg: f.punchMaxDeg };
      // 1) a NON-crit hit: should paint a plain number, no punch, no hitstop
      m.hp = m.maxHp;
      g.enemies.damage(m, 7, false, true);
      // 2) a crit: should paint gold, punch the camera, and ask for the freeze
      m.hp = m.maxHp;
      g.enemies.damage(m, 24, true, true);
      const asked = g.hitStopRemaining;
      const rawDtSamples = [];
      let last = performance.now();
      const t0 = g.time;
      let n = 0;
      const tick = () => {
        const now = performance.now();
        rawDtSamples.push(+((now - last) / 1000).toFixed(4));
        last = now;
        n++;
        if (n < 12) requestAnimationFrame(tick);
        else res({
          before, after: { crits: f.crits, popups: f.popups, punches: f.punches, hitStops: f.hitStops, punchMaxDeg: f.punchMaxDeg },
          hitStopRemainingRightAfterCrit: +asked.toFixed(4),
          hitStopRemainingAfterFrames: +g.hitStopRemaining.toFixed(4),
          simAdvanced: +(g.time - t0).toFixed(4),
          rawFrameDt: rawDtSamples.slice(0, 6),
          goldPainted: [...document.querySelectorAll('#floaters > *')]
            .filter((x) => x.style.display !== 'none' && x.classList.contains('crit'))
            .map((x) => `${x.textContent}:${getComputedStyle(x).color}`),
          build: f ? window.__northshire.build : null,
        });
      };
      requestAnimationFrame(tick);
    }));
    console.log(JSON.stringify({ url, ...r, errors }, null, 1));
  } finally { await browser.close(); }
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
