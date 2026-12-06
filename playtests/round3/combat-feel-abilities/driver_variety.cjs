// Lane orchestrator's variety A/B: MAIN vs LANE, same scripted combat sequence, same pose.
// Two artifacts on purpose (main has no variety to A/B against inside one build); every row is
// labelled with its bundle + page stamp, and the hero's head anchor is projected so a missing
// 'taken'/'heal' number is reported as an anchor fact, not as a silent pass.
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');
const fs = require('fs');
const out_dir = process.argv[2];
const mainUrl = process.argv[3];
const laneUrl = process.argv[4];
fs.mkdirSync(out_dir, { recursive: true });

const SEQ = () => {
  // deterministic scene: nearest kobold in OPEN ground (nothing else alive within 9 m), hero facing it
  const gm = window.__WOW_DEBUG__;
  const cands = gm.mobs().filter((m) => m.alive && m.kind.includes('kobold')).sort((a, b) => a.dist - b.dist);
  const m = cands[0];
  window.__id = m.id;
  gm.teleport(m.x - 3.0, m.z - 3.0);
  gm.aimAt(m.x, m.z);
  return { id: m.id, kind: m.kind, x: m.x, z: m.z };
};

async function arm(browser, url, tag, shot) {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  try {
    await page.goto(url + '?nosave=1&tier=low', { waitUntil: 'networkidle' });
    await page.waitForTimeout(2500);
    await page.mouse.click(640, 360);
    await page.waitForTimeout(1200);
    const sel = await page.evaluate(SEQ);
    await page.waitForFunction(() => {
      const p = window.__game.player, g = window.__game;
      const k = window.__lp || { x: p.position.x, z: p.position.z, y: g.camera.position.y };
      const still = Math.abs(k.x - p.position.x) < 0.005 && Math.abs(k.z - p.position.z) < 0.005
        && Math.abs(k.y - g.camera.position.y) < 0.01;
      window.__lp = { x: p.position.x, z: p.position.z, y: g.camera.position.y };
      return still;
    }, undefined, { timeout: 40000, polling: 250 }).catch(() => null);

    const heroAnchor = await page.evaluate(() => {
      const g = window.__game, p = g.player, gm = window.__WOW_DEBUG__;
      return { a17: gm.screenPos(p.position.x, p.position.y + 1.7, p.position.z),
        a21: gm.screenPos(p.position.x, p.position.y + 2.1, p.position.z) };
    });

    // four beats, identical on both arms, all through the game's own code paths
    const beats = await page.evaluate(() => {
      const g = window.__game;
      const m = g.enemies.mobs.find((x) => x.id === window.__id);
      g.combat.setTarget(m);
      m.hp = m.maxHp;
      g.enemies.damage(m, 21, true, true);                 // 1) crit, full health
      const dying = g.enemies.mobs.filter((x) => x.alive && x.id !== window.__id)
        .sort((a, b) => g.player.position.distanceTo(a.pos) - g.player.position.distanceTo(b.pos))[0];
      let dyingId = null;
      if (dying) { dying.hp = 4; dyingId = dying.id; g.enemies.damage(dying, 33, false, true); } // 2) overkill, non-crit
      // 3) taken — through the bus, which is the ONLY path a real mob bite uses (Enemy.ts emits,
      //    Combat subscribes). Calling combat.onPlayerHit() directly would skip the event and so
      //    skip every other subscriber; that is a harness path, not gameplay.
      g.bus.emit('combat.playerHit', { amount: 13, source: m });
      // 4) heal through the real bandage if a charge exists, else the event the lane added
      const charges = g.combat.healingCharges || 0;
      let healPath = 'bus:player.healed';
      if (charges > 0) { g.combat.useAbility('healing_aid'); healPath = 'ability:healing_aid'; }
      else g.bus.emit('player.healed', { amount: 28 });
      window.__t = g.time;
      return { critId: m.id, dyingId, healPath, charges };
    });
    await page.waitForFunction(() => window.__game.time - window.__t >= 0.45, undefined, { timeout: 30000, polling: 60 }).catch(() => null);

    const floats = await page.evaluate(() => [...document.querySelectorAll('#floaters > *')]
      .filter((n) => (n.style.display || getComputedStyle(n).display) !== 'none')
      .map((n) => { const cs = getComputedStyle(n);
        return { text: n.textContent, cls: n.className, size: cs.fontSize, color: cs.color,
          x: Math.round(parseFloat(n.style.left)), y: Math.round(parseFloat(n.style.top)) }; }));
    const fp = await page.evaluate(() => {
      const g = window.__game, p = g.player;
      return { simSinceBeats: +(g.time - window.__t).toFixed(3),
        player: [+p.position.x.toFixed(2), +p.position.z.toFixed(2)],
        camYaw: +(p.camYaw ?? 0).toFixed(3), camPitch: +(p.camPitch ?? 0).toFixed(3), camDist: +(p.camDist ?? 0).toFixed(2) };
    });
    await page.screenshot({ path: shot, type: 'jpeg', quality: 92 });
    const meta = await page.evaluate(() => ({ build: window.__northshire.build }));
    return { tag, sel, heroAnchor, beats, floats, fingerprint: fp, meta, errors };
  } finally { await page.close(); }
}

(async () => {
  const browser = await chromium.launch({
    executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  try {
    const main = await arm(browser, mainUrl, 'main', `${out_dir}/variety_main.jpg`);
    const lane = await arm(browser, laneUrl, 'lane', `${out_dir}/variety_lane.jpg`);
    console.log(JSON.stringify({ main, lane }, null, 1));
  } finally { await browser.close(); }
})().catch((e) => { console.error('CAPTURE FAIL', e); process.exit(1); });
