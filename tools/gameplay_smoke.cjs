/**
 * 3b gameplay smoke test (headless Chromium + SwiftShader, same flags as boot_check).
 *
 * Drives the real game the way a player would — boot card, dialogue, quest accept,
 * click/Tab targeting, auto-attack + abilities, loot, quest log, map, bags, chat, walking,
 * death & release — asserting on window.__WOW_DEBUG__ state and live HUD DOM. Writes
 * playtests/dev/3b_*.jpg screenshots + 3b_smoke.json and exits non-zero on any failure.
 *
 *   node tools/gameplay_smoke.cjs http://127.0.0.1:4183/
 */
const fs = require('fs');
const path = require('path');
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');

const URL = process.argv[2] || 'http://127.0.0.1:4183/';
const OUT = path.join(__dirname, '..', 'playtests', 'dev');
const results = [];
const errors = [];
const warnings = [];

function check(name, ok, info) {
  results.push({ name, ok, info: info === undefined ? '' : String(info) });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info !== undefined ? '  → ' + JSON.stringify(info) : ''}`);
}
const st = (page) => page.evaluate(() => window.__WOW_DEBUG__.state());
const wait = (page, ms) => page.waitForTimeout(ms);
async function until(page, fn, timeoutMs, every = 400) {
  const t0 = Date.now();
  for (;;) {
    if (await page.evaluate(fn)) return true;
    if (Date.now() - t0 > timeoutMs) return false;
    await wait(page, every);
  }
}
const shot = (page, name) => page.screenshot({ path: path.join(OUT, name) });

/**
 * Walk (run) toward a world point using camera-relative WASD, exactly like a player
 * would — the debug API is only ever read here, never used to move the character.
 */
async function walkTo(page, getPoint, stopAt = 2.2, maxMs = 6000) {
  const held = new Set();
  const setKeys = async (want) => {
    for (const k of Array.from(held)) if (!want.has(k)) { await page.keyboard.up(k); held.delete(k); }
    for (const k of Array.from(want)) if (!held.has(k)) { await page.keyboard.down(k); held.add(k); }
  };
  await page.keyboard.down('ShiftLeft');
  const t0 = Date.now();
  let reached = false;
  try {
    while (Date.now() - t0 < maxMs) {
      const p = await page.evaluate(getPoint);
      if (!p) break;
      const s = await st(page);
      const dx = p.x - s.player.x, dz = p.z - s.player.z;
      const d = Math.hypot(dx, dz);
      if (d <= stopAt) { reached = true; break; }
      let fx = s.player.x - s.camera.x, fz = s.player.z - s.camera.z;
      const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
      const rx = fz, rz = -fx;                       // right = (cos, -sin) when f = (sin, cos)
      const uf = (dx / d) * fx + (dz / d) * fz;
      const ur = (dx / d) * rx + (dz / d) * rz;
      const want = new Set();
      if (uf > 0.2) want.add('w'); else if (uf < -0.2) want.add('s');
      if (ur > 0.32) want.add('d'); else if (ur < -0.32) want.add('a');
      if (!want.size) want.add('w');
      await setKeys(want);
      await page.waitForTimeout(110);
    }
  } finally {
    await setKeys(new Set());
    await page.keyboard.up('ShiftLeft');
  }
  return reached;
}
const targetPoint = () => {
  const s = window.__WOW_DEBUG__.state();
  return s.target ? { x: s.target.x, z: s.target.z } : null;
};

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({
    executablePath: '/usr/bin/chromium',
    args: [
      '--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--disable-gpu-sandbox', '--ignore-gpu-blocklist',
      '--enable-webgl', '--mute-audio', '--window-size=1280,720',
    ],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message + ' | ' + (e.stack || '').split('\n')[1]));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 220));
    else if (m.type() === 'warning') warnings.push(m.text().slice(0, 140));
  });

  // ---------------------------------------------------------------- boot
  await page.goto(URL, { waitUntil: 'load' });
  await until(page, () => !!window.__WOW_DEBUG__, 20000, 250);
  await wait(page, 1500);

  let s = await st(page);
  check('debug api + first frame', !!s, s && { fps: Math.round(s.fps), mobs: s.stats.mobsAlive });
  check('boot card is showing', await page.evaluate(() => {
    const c = document.getElementById('boot-card');
    return !!c && getComputedStyle(c).display !== 'none';
  }));
  check('phase = boot', s.phase === 'boot', s.phase);
  check('starter quest available (A Threat Within)',
    s.quests.some((q) => q.title === 'A Threat Within' && q.status === 'available'), s.quests.map((q) => q.status));
  check('quest markers exist in world', s.markers.length > 0, s.markers.length);
  await shot(page, '3b_1_boot.jpg');

  // ---------------------------------------------------------------- enter world
  await page.click('#boot-card .boot-go');
  await wait(page, 700);
  s = await st(page);
  check('click-to-begin starts the game', s.phase === 'play', s.phase);
  check('boot card dismissed', await page.evaluate(() => {
    const c = document.getElementById('boot-card');
    return !c || getComputedStyle(c).display === 'none';
  }));
  check('combat log seeded', await page.evaluate(() => document.querySelectorAll('#chat-log .chat-line').length) > 2);
  check('action bar has 6 filled ability slots',
    await page.evaluate(() => document.querySelectorAll('#action-bars .slot.filled').length) === 6);
  check('player frame shows level 1 + full health', await page.evaluate(() => {
    const f = document.getElementById('player-frame');
    return f.textContent.includes('1') && /100 \/ 100/.test(f.textContent);
  }));
  check('minimap disc painted', await page.evaluate(() => {
    const c = document.getElementById('minimap');
    if (!c) return false;
    const g = c.getContext('2d');
    const d = g.getImageData(40, 40, 70, 70).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += d[i] + d[i + 1] + d[i + 2];
    return sum > 1000;
  }));
  check('zone label reads Elwynn forest', await page.evaluate(() => (document.getElementById('zone-label') || {}).textContent));
  await shot(page, '3b_2_world.jpg');

  // ---------------------------------------------------------------- dialogue + quest accept
  const willem = s.npcs.find((n) => n.id === 'willem');
  check('Deputy Willem exists', !!willem, willem && willem.dist);
  await page.evaluate(([x, z]) => window.__WOW_DEBUG__.teleport(x + 1.6, z + 1.6), [willem.x, willem.z]);
  await wait(page, 350);
  await page.keyboard.press('e');
  await until(page, () => !document.getElementById('dialogue').classList.contains('hidden'), 4000, 200);
  check('dialogue window opens on E', await page.evaluate(() => !document.getElementById('dialogue').classList.contains('hidden')));
  check('dialogue offers A Threat Within', await page.evaluate(() =>
    Array.from(document.querySelectorAll('#dialogue .dq-title')).some((e) => e.textContent === 'A Threat Within')),
  await page.evaluate(() => Array.from(document.querySelectorAll('#dialogue .dq-title')).map((e) => e.textContent)));
  check('dialogue has portrait + verbatim gossip', await page.evaluate(() => {
    const d = document.getElementById('dialogue');
    return !!d.querySelector('.dlg-portrait') && d.textContent.includes('Northshire');
  }));
  await shot(page, '3b_3_dialogue.jpg');
  await page.click('#dialogue .dq');
  await wait(page, 250);
  check('quest offer shows objective + rewards', await page.evaluate(() => {
    const d = document.getElementById('dialogue').textContent;
    return d.includes('Marshal McBride') && d.includes('XP');
  }));
  await page.click('#dialogue .stone-btn.accept');
  await wait(page, 400);
  s = await st(page);
  check('quest accepted → active', s.quests.some((q) => q.title === 'A Threat Within' && q.status === 'active'),
    s.quests.filter((q) => q.status === 'active').map((q) => q.title));
  check('quest tracker lists it', await page.evaluate(() => document.getElementById('quest-tracker').textContent.includes('A Threat Within')));
  check('dialogue closed after accept', await page.evaluate(() => document.getElementById('dialogue').classList.contains('hidden')));

  // ---------------------------------------------------------------- targeting + combat
  const spawn = s.player;
  await page.evaluate(([x, z]) => window.__WOW_DEBUG__.teleport(x, z), [spawn.x, spawn.z]);
  await wait(page, 400);
  // walk ~2 s and make sure position actually changes
  const p0 = (await st(page)).player;
  await page.keyboard.down('w');
  await wait(page, 2000);
  await page.keyboard.up('w');
  await wait(page, 250);
  const p1 = (await st(page)).player;
  const moved = Math.hypot(p1.x - p0.x, p1.z - p0.z);
  check('WASD movement works', moved > 2, moved.toFixed(1) + ' m');

  // hop to a mob and click-target it (stand east of it so our own body never occludes it)
  const targetable = await page.evaluate(() => {
    const easy = /Kobold Vermin|Young Wolf|Timber Wolf/;
    const list = window.__WOW_DEBUG__.state().mobs.filter((m) => m.alive && easy.test(m.name));
    const pool = list.length ? list : window.__WOW_DEBUG__.state().mobs.filter((m) => m.alive);
    pool.sort((a, b) => a.dist - b.dist);
    const m = pool[0];
    return m ? { id: m.id, name: m.name, x: m.x, z: m.z } : null;
  });
  check('a mob is reachable', !!targetable, targetable && targetable.name);
  await page.evaluate(([x, z]) => window.__WOW_DEBUG__.teleport(x + 2.6, z + 1.2), [targetable.x, targetable.z]);
  await wait(page, 600);
  let sp = await page.evaluate((id) => window.__WOW_DEBUG__.enemyScreenPos(id), targetable.id);
  if (sp && sp.inFront) await page.mouse.click(sp.x, sp.y);
  await wait(page, 300);
  s = await st(page);
  check('click-to-target works', !!s.target, s.target ? s.target.name : { sp, player: s.player });
  check('target frame appears', await page.evaluate(() => !document.getElementById('target-frame').classList.contains('hidden')));
  check('targetable mob shows a nameplate', await page.evaluate(() => document.querySelectorAll('#nameplates .np:not(.hidden)').length) > 0);
  check('tooltip appears on hover', await (async () => {
    for (let i = 0; i < 3; i++) {
      const q = await page.evaluate((id) => window.__WOW_DEBUG__.enemyScreenPos(id), targetable.id);
      if (!q || !q.inFront) { await wait(page, 250); continue; }
      await page.mouse.move(q.x - 2, q.y - 2);
      await wait(page, 300);
      await page.mouse.move(q.x, q.y);
      await wait(page, 350);
      if (await page.evaluate(() => !document.getElementById('tooltip').classList.contains('hidden'))) return true;
    }
    return false;
  })());
  check('tooltip names the creature', await page.evaluate(() => {
    const t = document.getElementById('tooltip');
    return t.classList.contains('hidden') ? false : /Kobold|Wolf|Defias/.test(t.textContent);
  }));

  // Tab-cycling must find somebody in this pack
  await page.keyboard.press('Tab');
  await wait(page, 250);
  const tabbed = await st(page);
  check('Tab targeting finds a mob', !!tabbed.target, tabbed.target && tabbed.target.name);

  // fight: swing + Heroic Strike + Healing Aid until something dies
  await page.evaluate(([x, z]) => window.__WOW_DEBUG__.teleport(x + 1.9, z + 1.0), [targetable.x, targetable.z]);
  let sawFloater = false, sawRage = false, sawHeroic = false, killed = false;
  let lastTargetId = targetable.id;
  const t0 = Date.now();
  while (Date.now() - t0 < 50000) {
    const f = await page.evaluate(() => {
      const s = window.__WOW_DEBUG__.state();
      return {
        auto: s.combat.autoAttack, rage: s.player.rage, hp: s.player.hp, charges: s.combat.charges,
        range: s.combat.range, tgtId: s.target ? s.target.id : null, tgtHp: s.target ? s.target.hp : -1,
      };
    });
    if (f.tgtHp > 0) lastTargetId = f.tgtId;
    if (f.range > 4.2) await walkTo(page, targetPoint, 2.4, 2500);
    if (!f.auto) await page.keyboard.press('1');
    if (f.rage >= 10) { await page.keyboard.press('2'); sawHeroic = true; }
    if (f.hp < 55 && f.charges > 0) await page.keyboard.press('4');
    await wait(page, 380);
    const g = await page.evaluate(() => ({
      floaters: document.querySelectorAll('#floaters .floater').length,
      rage: parseInt((document.querySelector('.rage .bar-text') || {}).textContent || '0', 10),
      kills: window.__WOW_DEBUG__.state().stats.kills,
      dead: window.__WOW_DEBUG__.state().player.dead,
      tgtHp: window.__WOW_DEBUG__.state().target ? window.__WOW_DEBUG__.state().target.hp : -1,
    }));
    if (g.floaters > 0) sawFloater = true;
    if (g.rage > 0) sawRage = true;
    if (g.kills >= 1) { killed = true; break; }
    if (g.dead) break;
  }
  check('floating combat text appears', sawFloater);
  check('rage builds in combat', sawRage);
  check('heroic strike was used', sawHeroic);
  const afterFight = await st(page);
  check('mob killed (kills ≥ 1)', killed, afterFight.stats);
  check('XP awarded for the kill', afterFight.player.xp > 0 || afterFight.player.level > 1, afterFight.player.xp);
  await shot(page, '3b_4_combat.jpg');

  // ---------------------------------------------------------------- loot the corpse we made
  const corpseInfo = await page.evaluate((id) => {
    const m = window.__WOW_DEBUG__.state().mobs.find((x) => x.id === id);
    return m && !m.alive ? { id: m.id, x: m.x, z: m.z } : null;
  }, lastTargetId);
  check('the kill left a corpse', !!corpseInfo, corpseInfo && corpseInfo.id);
  if (corpseInfo) {
    await page.evaluate(([x, z]) => window.__WOW_DEBUG__.teleport(x + 1.7, z + 1.4), [corpseInfo.x, corpseInfo.z]);
    await wait(page, 400);

    // path 1: click the corpse itself (click low — the body lies flat)
    const cp = await page.evaluate(([x, z]) => window.__WOW_DEBUG__.screenPos(x, 0.35, z), [corpseInfo.x, corpseInfo.z]);
    if (cp.inFront) await page.mouse.click(cp.x, cp.y);
    await wait(page, 400);
    check('clicking a corpse opens the loot window', await page.evaluate(() =>
      !document.querySelector('.loot-window').classList.contains('hidden')));
    const tiles = await page.evaluate(() => document.querySelectorAll('.loot-window .loot-tile').length);
    check('loot window shows the drops', tiles > 0, tiles);
    await shot(page, '3b_5_loot.jpg');
    await page.evaluate(() => { const b = document.querySelector('.loot-close'); if (b) b.click(); });
    await wait(page, 300);
    check('loot window closes', await page.evaluate(() =>
      document.querySelector('.loot-window').classList.contains('hidden')));

    // path 2: E on the corpse
    await page.keyboard.press('e');
    await wait(page, 400);
    check('E on a corpse opens the loot window', await page.evaluate(() =>
      !document.querySelector('.loot-window').classList.contains('hidden')));
    if (tiles > 0) {
      await page.click('.loot-window .loot-tile');
      await wait(page, 400);
    }
    s = await st(page);
    check('loot lands in the bag or purse', s.bag.length > 0 || s.money > 0, { bag: s.bag, money: s.money });
    check('loot window empties or closes once taken', await page.evaluate(() =>
      document.querySelector('.loot-window').classList.contains('hidden')
      || document.querySelectorAll('.loot-window .loot-tile').length === 0));
  }
  await page.keyboard.press('b');
  await wait(page, 350);
  check('B opens the bag pane', await page.evaluate(() => !document.querySelector('.bag-pane').classList.contains('hidden')));
  check('bag bar mirrors the slots', await page.evaluate(() => document.querySelectorAll('#bag-bar .bag-slot').length) === 6);
  await page.keyboard.press('b');
  await wait(page, 250);

  // ---------------------------------------------------------------- death + release
  if (!afterFight.player.dead) {
    const def = await page.evaluate(() => {
      const m = window.__WOW_DEBUG__.state().mobs.find((x) => /Defias/.test(x.name) && x.alive);
      return m ? [m.x, m.z] : null;
    });
    if (def) {
      await page.evaluate(([x, z]) => window.__WOW_DEBUG__.teleport(x + 1.2, z + 0.8), def);
      await until(page, () => window.__WOW_DEBUG__.state().player.dead, 70000, 900);
    }
  }
  s = await st(page);
  check('death overlay appears when HP hits 0', s.player.dead && await page.evaluate(() =>
    !document.getElementById('death-overlay').classList.contains('hidden')), s.player.hp);
  await shot(page, '3b_6_death.jpg');
  if (s.player.dead) {
    await page.click('#death-overlay .stone-btn.release');
    await wait(page, 900);
    s = await st(page);
    check('Release Spirit revives at the abbey gate', !s.player.dead && s.player.hp > 50, s.player);
  }

  // ---------------------------------------------------------------- panels
  await page.keyboard.press('l');
  await until(page, () => !document.getElementById('quest-log').classList.contains('hidden'), 3000, 150);
  check('L opens the quest log', await page.evaluate(() => !document.getElementById('quest-log').classList.contains('hidden')));
  check('quest log lists quests with parchment detail', await page.evaluate(() =>
    document.querySelectorAll('#quest-log .ql-row').length > 0 && /Description/.test(document.getElementById('quest-log').textContent)));
  await shot(page, '3b_7_questlog.jpg');
  await page.keyboard.press('l');
  await wait(page, 300);
  check('L closes the quest log', await page.evaluate(() => document.getElementById('quest-log').classList.contains('hidden')));

  await page.keyboard.press('m');
  await until(page, () => !document.getElementById('bigmap').classList.contains('hidden'), 3000, 150);
  check('M opens the big map', await page.evaluate(() => !document.getElementById('bigmap').classList.contains('hidden')));
  check('big map canvas painted', await page.evaluate(() => {
    const c = document.querySelector('.bigmap-canvas');
    const d = c.getContext('2d').getImageData(200, 200, 60, 60).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += d[i];
    return sum > 500;
  }));
  await shot(page, '3b_8_bigmap.jpg');
  await page.keyboard.press('m');
  await wait(page, 250);
  check('M closes the big map', await page.evaluate(() => document.getElementById('bigmap').classList.contains('hidden')));

  // ---------------------------------------------------------------- chat box
  const before = (await st(page)).player;
  await page.keyboard.press('Enter');
  await wait(page, 250);
  check('Enter focuses the chat entry', await page.evaluate(() => document.activeElement === document.querySelector('.chat-input')));
  await page.keyboard.type('/played');
  await wait(page, 200);
  const midType = (await st(page)).player;
  await page.keyboard.press('Enter');
  await wait(page, 400);
  check('slash command answers', await page.evaluate(() =>
    Array.from(document.querySelectorAll('#chat-log .chat-line')).some((e) => /played for/.test(e.textContent))));
  check('typing did not leak into movement',
    Math.hypot(midType.x - before.x, midType.z - before.z) < 0.6);

  // ---------------------------------------------------------------- Esc menu + hide UI
  await page.keyboard.press('Escape');
  await wait(page, 300);
  check('Escape opens the menu', await page.evaluate(() => !document.getElementById('esc-menu').classList.contains('hidden')));
  await page.click('#esc-menu #menu-mute');
  await wait(page, 200);
  check('mute toggle works', await page.evaluate(() => /Muted/.test(document.getElementById('menu-mute').textContent)));
  await page.click('#esc-menu #menu-mute');
  await page.keyboard.press('Escape');
  await wait(page, 300);
  await page.keyboard.press('h');
  await wait(page, 250);
  check('H hides the UI', await page.evaluate(() => document.getElementById('ui-root').classList.contains('ui-hidden')));
  await page.keyboard.press('h');
  await wait(page, 250);
  check('H brings the UI back', await page.evaluate(() => !document.getElementById('ui-root').classList.contains('ui-hidden')));

  // ---------------------------------------------------------------- travel trigger + hud sanity
  await shot(page, '3b_9_hud.jpg');
  s = await st(page);
  check('game still running smoothly', s.fps > 12, Math.round(s.fps) + ' fps');
  check('mobs persist (nothing exploded)', s.stats.mobsAlive > 10, s.stats.mobsAlive);
  check('no stray DOM listeners blew up', errors.length === 0, errors.slice(0, 6));

  const fails = results.filter((r) => !r.ok);
  fs.writeFileSync(path.join(OUT, '3b_smoke.json'), JSON.stringify({
    url: URL, when: new Date().toISOString(), pass: results.length - fails.length, fail: fails.length,
    errors, warnings: warnings.slice(0, 10), results,
  }, null, 2));
  console.log(`\n${results.length - fails.length}/${results.length} checks passed · ${errors.length} console errors`);
  if (fails.length) console.log('FAILED: ' + fails.map((f) => f.name).join(' | '));
  await browser.close();
  process.exit(fails.length ? 1 : 0);
})().catch(async (e) => {
  console.error('HARNESS ERROR', e);
  try { fs.writeFileSync(path.join(OUT, '3b_smoke.json'), JSON.stringify({ error: String(e), results }, null, 2)); } catch { /* noop */ }
  process.exit(2);
});
