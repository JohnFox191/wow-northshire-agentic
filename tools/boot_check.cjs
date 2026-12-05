// Boot check v2 — loads a URL, fails on console/page errors, proves the game actually runs,
// and asserts the CONTRACT-CI1 oracles (containers, facade handles, boot gate).
// Ported from the feat/contract-3h v2 and RE-TUNED for the merged build:
//  1. no networkidle (the dev-server HMR socket never goes idle) → 'load' + waitForFunction
//  2. `!!window.__game` is not "alive": we require time > 2 s of rAF, quality, world, player,
//     the facade system handles (P0-1) and the reported version (catches a STALE dist/)
//  3. the centre click is a fallback — #boot-start is tried first and the card state is asserted
//  4. the flat-frame gate is NORMALISED: a rendered world frame must have std >= 0.04 and
//     sane mean exposure (a clear-colour-only or lost-context buffer sits at std ~ 0)
//  5. every temp file is PID-suffixed so parallel worktrees cannot clobber each other
//  6. the P0-4 name-field oracle runs only if a boot card exposes #player-name (the merged
//     BootCard has no name field yet — the editable-target GUARD is still real, ci1_probe.cjs
//     exercises it through the chat entry instead)
//  7. container oracles match where the merged systems actually put their roots:
//     static (#ui-root markup) + runtime-created by Loot/Hud/QuestSystem during init
const pw = process.env.PLAYWRIGHT_CORE_PATH || '/usr/local/lib/node_modules/playwright-core';
const { chromium } = require(pw);
const { execSync } = require('child_process');

const PID = process.pid;
const RAW = `/tmp/opencode/boot_raw_${PID}.png`;
const JPG = `/tmp/opencode/boot_check_${PID}.jpg`;
// expected build version; keep in sync with src/main.ts (a mismatch means dist/ was not rebuilt)
const EXPECT_VERSION = '0.1.0-ci1';

(async () => {
  const url = process.argv[2] || 'http://127.0.0.1:4173/';
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));

  const fail = [];
  await page.goto(url, { waitUntil: 'load', timeout: 45000 });          // (1)
  await page.waitForFunction(() => !!(window).__game && window.__game.time > 1, null, { timeout: 30000 });

  // --- P0-4 oracle: typing into the boot card must not touch the game ---------------------
  const cardUp = await page.evaluate(() => {
    const c = document.getElementById('boot-card');
    return !!c && !c.classList.contains('done');
  });
  let typing = null;
  if (cardUp) {
    const before = await page.evaluate(() => { const p = window.__game.player; return p ? [p.position.x, p.position.z] : null; });
    const hasField = await page.evaluate(() => !!document.getElementById('player-name'));
    if (hasField) {
      try { await page.click('#player-name', { timeout: 5000 }); }
      catch { await page.evaluate(() => document.getElementById('player-name')?.focus()); }
      await page.keyboard.type('WASD audit');                              // W/A/S/D are game keys
      typing = await page.evaluate((b) => {
        const el = document.getElementById('player-name');
        const p = window.__game.player;
        const moved = b ? Math.hypot(p.position.x - b[0], p.position.z - b[1]) : -1;
        return { value: el ? el.value : null, moved: +moved.toFixed(3) };
      }, before);
      if (typing.value !== 'WASD audit') fail.push(`name field lost keystrokes: "${typing.value}"`);
      if (typing.moved > 0.01) fail.push(`typing moved the player by ${typing.moved} m (P0-4 guard)`);
    } else {
      typing = { skipped: 'merged BootCard has no #player-name — ci1_probe covers the editable guard via chat' };
    }
  }

  // --- dismiss the card: real button first, canvas centre as the legacy fallback (3) ------
  if (cardUp) {
    const btn = await page.$('#boot-start') ?? await page.$('.boot-go');
    if (btn) await btn.click(); else await page.mouse.click(640, 360);
    await page.waitForFunction(() => {
      const c = document.getElementById('boot-card');
      return !c || c.classList.contains('done');
    }, null, { timeout: 10000 }).catch(() => fail.push('boot card never dismissed'));
  }
  await page.waitForFunction(() => window.__game.time > 2.5, null, { timeout: 30000 });

  const snap = await page.evaluate(() => {
    const g = window.__game;
    const el = (id) => !!document.getElementById(id);
    return {
      version: (window).__northshire ? (window).__northshire.version : null,
      time: g ? +g.time.toFixed(2) : -1,
      fps: g ? g.quality.fps : -1,
      quality: g ? { grass: g.quality.grass, lowFx: g.quality.lowFx } : null,
      world: !!g && !!g.world,
      player: !!g && !!g.player,
      headless: g ? g.headless : null,
      handles: g ? {
        npcs: !!g.npcs, enemies: !!g.enemies, combat: !!g.combat,
        loot: !!g.loot, quests: !!g.quests, floaters: !!g.floaters,
      } : null,
      playerPos: g && g.player ? [+g.player.position.x.toFixed(2), +g.player.position.z.toFixed(2)] : null,
      // static containers (index.html) + runtime roots the merged systems build during init
      containers: ['floaters', 'markers', 'nameplates', 'buff-row', 'tooltip', 'screen-flash',
        'loot-window', 'bag-pane', 'esc-menu', 'endcard'].filter((id) => !el(id)),
    };
  });

  await page.screenshot({ path: RAW });
  const px = execSync(`convert ${RAW} -colorspace Gray -format "%[fx:mean] %[fx:standard_deviation]" info:`).toString().trim().split(/\s+/).map(Number);
  const std = px[1];
  await page.screenshot({ path: JPG, type: 'jpeg', quality: 90 });
  await browser.close();

  // --- oracles (2) ------------------------------------------------------------------------
  if (snap.version !== EXPECT_VERSION) fail.push(`version "${snap.version}" !== "${EXPECT_VERSION}" (stale dist/?)`);
  if (!(snap.time > 2)) fail.push(`loop not advancing: time=${snap.time}`);
  if (!snap.world || !snap.player) fail.push('world/player not constructed');
  if (!snap.quality) fail.push('quality governor missing');
  if (snap.handles && Object.values(snap.handles).some((v) => !v)) fail.push(`facade handles unwired: ${JSON.stringify(snap.handles)}`);
  if (snap.containers.length) fail.push(`missing DOM containers: ${snap.containers.join(',')}`);
  // (4) Frame gate, NORMALISED for the merged world: a real 3D valley frame has real variance.
  //     mean catches black/blown buffers, std >= 0.04 catches clear-colour-only / lost contexts.
  if (!(px[0] > 0.02 && px[0] < 0.98)) fail.push(`frame exposure broken: mean=${px[0]}`);
  if (!(std >= 0.04)) fail.push(`frame is a flat single colour: std=${std} < 0.04 (renderer/world produced nothing)`);
  if (errors.length) fail.push(`${errors.length} console error(s): ${errors.slice(0, 3).join(' | ')}`);

  console.log(JSON.stringify({ url, ok: fail.length === 0, cardWasUp: cardUp, typing, ...snap, std, mean: px[0], failures: fail }, null, 2));
  process.exit(fail.length ? 1 : 0);
})().catch((e) => { console.error('BOOT FAIL', e); process.exit(1); });
