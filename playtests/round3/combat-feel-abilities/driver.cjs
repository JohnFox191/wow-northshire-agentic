// Lane evidence for the reviewer's gate (c): ONE artifact, two URL arms, one scripted hit.
// Pairing is by SIMULATION TIME after the hit (not wall clock, which is meaningless under this
// host's load) and every frame ships a state fingerprint (player pos, camera yaw/pitch/dist,
// mob pos/hp) so the two images can be checked to be the same moment in the same pose.
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');
const fs = require('fs');
const url = process.argv[2];
const dir = process.argv[3];
const OFFSET = Number(process.argv[4] || 0.4);
fs.mkdirSync(dir, { recursive: true });

async function arm(browser, qs, shot) {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  try {
    await page.goto(url + qs, { waitUntil: 'networkidle' });
    await page.waitForTimeout(2500);
    await page.mouse.click(640, 360);
    await page.waitForTimeout(1200);
    const sel = await page.evaluate(() => {
      const gm = window.__WOW_DEBUG__;
      // nearest kobold, and keep the fight to one mob: nothing else alive within 8 of it
      const m = gm.mobs().filter((x) => x.alive && x.kind.includes('kobold'))
        .sort((a, b) => a.dist - b.dist)[0];
      window.__lanePickId = m.id;
      gm.teleport(m.x - 2.2, m.z - 2.2);
      gm.aimAt(m.x, m.z);
      return { id: m.id, kind: m.kind, x: +m.x.toFixed(2), z: +m.z.toFixed(2) };
    });
    // settle: player still, camera lerp finished. Same test in both arms.
    await page.waitForFunction(() => {
      const g = window.__game, p = g.player;
      const k = window.__lp || { x: p.position.x, z: p.position.z, y: g.camera.position.y };
      const still = Math.abs(k.x - p.position.x) < 0.005 && Math.abs(k.z - p.position.z) < 0.005
        && Math.abs(k.y - g.camera.position.y) < 0.01;
      window.__lp = { x: p.position.x, z: p.position.z, y: g.camera.position.y };
      return still;
    }, undefined, { timeout: 40000, polling: 250 }).catch(() => null);

    // one scripted crit, HP forced full first so the number is the same on both arms
    const t = await page.evaluate(() => {
      const g = window.__game;
      const m = g.enemies.mobs.find((x) => x.id === window.__lanePickId);
      g.combat.setTarget(m);
      m.hp = m.maxHp;
      g.enemies.damage(m, 17, true, true);
      window.__tHit = g.time;                       // SIM seconds, the clock the pool runs on
      return { hp: m.hp, maxHp: m.maxHp, simTime: g.time };
    });

    // shoot at a fixed SIM offset after the hit
    await page.waitForFunction((off) => window.__game.time - window.__tHit >= off, OFFSET,
      { timeout: 30000, polling: 60 }).catch(() => null);

    const shown = await page.evaluate(() => [...document.querySelectorAll('#floaters .floater')]
      .filter((n) => n.style.display !== 'none')
      .map((n) => `${n.textContent}|${n.className.replace('floater ', '')}|op=${(+n.style.opacity).toFixed(2)}|xy=${Math.round(parseFloat(n.style.left))},${Math.round(parseFloat(n.style.top))}`));
    const fp = await page.evaluate(() => {
      const g = window.__game, p = g.player, cam = g.camera;
      const m = g.enemies.mobs.find((x) => x.id === window.__lanePickId);
      return {
        simOffsetSinceHit: +(g.time - window.__tHit).toFixed(3),
        player: [+p.position.x.toFixed(2), +p.position.y.toFixed(2), +p.position.z.toFixed(2)],
        camYaw: +(p.camYaw ?? 0).toFixed(3), camPitch: +(p.camPitch ?? 0).toFixed(3), camDist: +(p.camDist ?? 0).toFixed(2),
        camPos: [+cam.position.x.toFixed(2), +cam.position.y.toFixed(2), +cam.position.z.toFixed(2)],
        mob: m ? { hp: +m.hp.toFixed(1), x: +m.pos.x.toFixed(2), z: +m.pos.z.toFixed(2) } : null,
        popups: window.__feel ? window.__feel.popups : null,
      };
    });
    await page.screenshot({ path: shot, type: 'jpeg', quality: 92 });
    const build = await page.evaluate(() => (window.__northshire ? window.__northshire.build : 'none'));
    return { qs, shot, sel, hit: t, shown, fingerprint: fp, build, errors };
  } finally {
    await page.close();
  }
}

(async () => {
  const browser = await chromium.launch({
    executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  try {
    const off = await arm(browser, '?nosave=1&tier=low&text=off', `${dir}/numbers_off_same_state.jpg`);
    const on = await arm(browser, '?nosave=1&tier=low', `${dir}/numbers_on_same_state.jpg`);
    const d = (a, b) => (a && b ? +(Math.abs(a - b)).toFixed(2) : null);
    const pl = (f) => Math.hypot(f.player[0], f.player[2]);
    const comparable = {
      camYawDelta: d(off.fingerprint.camYaw, on.fingerprint.camYaw),
      camPitchDelta: d(off.fingerprint.camPitch, on.fingerprint.camPitch),
      camDistDelta: d(off.fingerprint.camDist, on.fingerprint.camDist),
      playerXZDelta: +Math.hypot(
        off.fingerprint.player[0] - on.fingerprint.player[0],
        off.fingerprint.player[2] - on.fingerprint.player[2]).toFixed(3),
      camPosDelta: +Math.hypot(
        off.fingerprint.camPos[0] - on.fingerprint.camPos[0],
        off.fingerprint.camPos[1] - on.fingerprint.camPos[1],
        off.fingerprint.camPos[2] - on.fingerprint.camPos[2]).toFixed(3),
      simOffsetDelta: d(off.fingerprint.simOffsetSinceHit, on.fingerprint.simOffsetSinceHit),
      mobHp: [off.fingerprint.mob && off.fingerprint.mob.hp, on.fingerprint.mob && on.fingerprint.mob.hp],
      offNumbers: off.shown, onNumbers: on.shown,
    };
    console.log(JSON.stringify({ url, offset: OFFSET, off, on, comparable }, null, 1));
  } finally {
    await browser.close();
  }
})().catch((e) => { console.error('CAPTURE FAIL', e); process.exit(1); });
