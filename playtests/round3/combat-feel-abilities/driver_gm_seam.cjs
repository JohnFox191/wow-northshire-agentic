// Evidence for the GM-seam contract change (Director ruling 2026-12-06):
// gm.damagePlayer(v) must (a) cost EXACTLY v HP (no double-fire), (b) draw the red number,
// (c) trip the shipped HUD vignette, (d) raise the shipped hit sfx on the bus.
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');
const fs = require('fs');
const url = process.argv[2];
const dir = process.argv[3];
const tag = process.argv[4] || 'arm';
fs.mkdirSync(dir, { recursive: true });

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
    // stand near a live kobold (so the seam has a real `source`), then settle
    await page.evaluate(() => {
      const gm = window.__WOW_DEBUG__;
      const m = gm.mobs().filter((x) => x.alive && x.kind.includes('kobold')).sort((a, b) => a.dist - b.dist)[0];
      gm.teleport(m.x - 3, m.z - 3); gm.aimAt(m.x, m.z);
    });
    await page.waitForFunction(() => {
      const g = window.__game, p = g.player;
      const k = window.__lp || { x: p.position.x, z: p.position.z, y: g.camera.position.y };
      const still = Math.abs(k.x - p.position.x) < 0.005 && Math.abs(k.z - p.position.z) < 0.005
        && Math.abs(k.y - g.camera.position.y) < 0.01;
      window.__lp = { x: p.position.x, z: p.position.z, y: g.camera.position.y };
      return still;
    }, undefined, { timeout: 40000, polling: 250 }).catch(() => null);

    const res = await page.evaluate(() => {
      const g = window.__game;
      window.__sfx = [];
      g.bus.on('sfx', (p) => window.__sfx.push(p.name));
      const hp0 = Math.round(g.combat.playerHp);
      const ret = window.__WOW_DEBUG__.gm.damagePlayer(12);
      window.__t = g.time;
      return { hp0, ret, hp1: Math.round(g.combat.playerHp) };
    });
    await page.waitForFunction(() => window.__game.time - window.__t >= 0.35, undefined, { timeout: 20000, polling: 60 }).catch(() => null);
    const after = await page.evaluate(() => {
      const g = window.__game;
      const vig = document.getElementById('hit-vignette');
      const cs = vig ? getComputedStyle(vig) : null;
      return {
        hpEnd: Math.round(g.combat.playerHp),
        sfx: window.__sfx.slice(0, 8),
        vignette: vig ? { cls: vig.className, opacity: cs.opacity } : null,
        floats: [...document.querySelectorAll('#floaters > *')]
          .filter((n) => (n.style.display || getComputedStyle(n).display) !== 'none')
          .map((n) => { const c = getComputedStyle(n);
            return `${n.textContent}|${n.className}|${c.fontSize}|${c.color}`; }),
        build: window.__northshire.build,
      };
    });
    await page.screenshot({ path: `${dir}/gm_seam_${tag}.jpg`, type: 'jpeg', quality: 92 });
    console.log(JSON.stringify({ tag, url, ...res, ...after, errors }, null, 1));
  } finally { await browser.close(); }
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
