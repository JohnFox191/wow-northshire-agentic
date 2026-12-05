// gear-progression lane evidence driver (round 3, lane combat-feel-abilities).
// usage: node driver.cjs <url> <outDir>            (Daytona passes exactly these two args)
//
// ONE build, TWO query strings. `?gear=off` is the lane's A/B seam (FEEL in src/feel/contract.ts),
// so the before/after pair differs by one flag instead of two checkouts: the same artifact bytes, the
// same teleport, the same hero facing, the same camera arm, and the SAME items in the SAME bag.
//
// Writes into <outDir>: before_*/after_*.jpg at 1280x720, the pair sheets, the screencast frames
// (removed once the encode succeeds), upgrade.mp4 (the sandbox's own ffmpeg), and telemetry.json.
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');

const URL0 = process.argv[2];
const OUT = process.argv[3] || '.';
fs.mkdirSync(OUT, { recursive: true });

const KIT = ['militia_shortsword', 'pikeman_shield', 'deputies_chainmail',
  'outfitters_boots', 'outfitters_gloves', 'ensign_cloak'];
const UPGRADE = 'militia_warhammer';

// The silhouette stand: the road clearing below the Abbey gate. Facing SOUTH gives a back view over
// the road and the vineyards; swinging the camera round to face NORTH frames him on the Abbey's rose
// window. Both are open ground — no board, no wall, no interior — so the pair compares silhouettes
// instead of telling a camera-collision story. Scouted with /tmp/opencode/scout_pose.cjs.
const POSE = { x: 4, z: 40, yaw: 0 };
// combat stand: the kobold camp north-west of the vineyards (six targetable mobs, probe-verified)
const CAMP = { x: -14, z: -60, aimZ: -72 };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Put the hero, his facing and the spring camera exactly where the pair needs them. */
async function pose(page, opt) {
  await page.evaluate(([x, z, heroYaw, camYaw, dist, pitch]) => {
    window.__WOW_DEBUG__.teleport(x, z);
    const p = window.__game.player;
    p.yaw = heroYaw;
    // camYaw == heroYaw puts the follow camera BEHIND him; +π swings it round onto his face.
    // Writing those three is the same sanctioned playtest write __WOW_DEBUG__.aimAt already does.
    p.camYaw = camYaw; p.camPitch = pitch; p.camDist = dist;
  }, [POSE.x, POSE.z, opt.heroYaw, opt.camYaw, opt.dist, opt.pitch]);
  await sleep(4600);                  // SwiftShader: let the spring arm actually arrive
}

async function bootArm(browser, url, tag, errors) {
  const ctxb = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctxb.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`[${tag}] ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`[${tag}] PAGEERROR ${String(e)}`));
  await page.goto(url, { waitUntil: 'networkidle' });
  await sleep(3200);
  await page.mouse.click(640, 360);   // the boot card's "click anywhere begins"
  await sleep(1600);
  const ident = await page.evaluate(() => ({
    build: (window.__northshire || {}).build,
    bundle: Array.from(document.querySelectorAll('script[src*="assets/index-"]'))
      .map((s) => (s.getAttribute('src') || '').replace(/^\//, '')).join(','),
    hasGearApi: !!(window.__game || {}).__gear,
    layersDown: (window.__feel || {}).layersDown,
  }));
  return { page, tag, ident };
}

/** Identical inventory in both arms; only the after arm gets to wear it. */
async function stuffBag(page) {
  await page.evaluate((ids) => { ids.forEach((id) => window.__WOW_DEBUG__.gm.addBag(id, 1)); }, KIT);
  await sleep(900);
}

/** The measured numbers of an arm, taken at the identical pose. */
async function measure(page) {
  return await page.evaluate(() => {
    const g = window.__game, c = g.combat;
    const swing = []; for (let i = 0; i < 20; i++) swing.push(c.swingDamage());
    const hp0 = c.playerHpMax;
    c.playerHp = hp0;
    for (let i = 0; i < 10; i++) c.onPlayerHit(5);          // 50 raw damage through the armour seam
    const lostRaw = Math.round(hp0 - c.playerHp);
    c.playerHp = hp0;
    let meshes = 0;
    g.scene.traverse((o) => { if (/^gearAnchor:/.test(o.name || '')) meshes += o.children.length; });
    const calls = g.renderer.info.render.calls;
    const gear = g.__gear
      ? { numbers: g.__gear.numbers(), visuals: g.__gear.visuals(), equipped: g.__gear.equipped() }
      : null;
    return {
      swingMin: Math.min.apply(null, swing), swingMax: Math.max.apply(null, swing),
      lostFrom50Raw: lostRaw, drawCalls: calls, gearMeshes: meshes, gear,
      equips: (window.__feel || {}).equips,
    };
  });
}

const FRAMES = [
  ['behind', { heroYaw: POSE.yaw, camYaw: POSE.yaw, dist: 12, pitch: 0.2 }],
  ['front', { heroYaw: POSE.yaw, camYaw: POSE.yaw + Math.PI, dist: 12, pitch: 0.2 }],
  ['kit_close', { heroYaw: POSE.yaw, camYaw: POSE.yaw + Math.PI, dist: 8, pitch: 0.26 }],
];

async function shots(page, tag, out, log) {
  const rec = [];
  for (const [name, opt] of FRAMES) {
    await pose(page, opt);
    const m = await page.evaluate(() => {
      const p = window.__game.player, c = window.__game.camera;
      return {
        hero: [+p.position.x.toFixed(1), +p.position.y.toFixed(1), +p.position.z.toFixed(1)],
        yaw: +p.yaw.toFixed(2),
        cam: [+c.position.x.toFixed(1), +c.position.y.toFixed(1), +c.position.z.toFixed(1)],
        camDist: +Math.hypot(c.position.x - p.position.x, c.position.z - p.position.z).toFixed(1),
      };
    });
    await page.screenshot({ path: path.join(out, `${tag}_${name}.jpg`), type: 'jpeg', quality: 90 });
    rec.push({ name, file: `${tag}_${name}.jpg`, ...m });
    log(`${tag}_${name} cam=(${m.cam}) dist=${m.camDist} hero=(${m.hero}) yaw=${m.yaw}`);
  }
  return rec;
}

// ------------------------------------------------------------------ the upgrade video
async function video(browser, url, out, errors, log) {
  const arm = await bootArm(browser, url + (url.includes('?') ? '&' : '?') + 'nosave=1', 'video', errors);
  const page = arm.page;
  const session = await page.context().newCDPSession(page);
  const dir = path.join(out, 'frames');
  fs.mkdirSync(dir, { recursive: true });
  const stamps = [];
  let n = 0;
  session.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
    fs.writeFileSync(path.join(dir, `f${String(++n).padStart(4, '0')}.jpg`), Buffer.from(data, 'base64'));
    stamps.push(metadata.timestamp);
    try { await session.send('Page.screencastFrameAck', { sessionId }); } catch (e) { /* ack race */ }
  });
  await session.send('Page.startScreencast', {
    format: 'jpeg', quality: 72, maxWidth: 1280, maxHeight: 720, everyNthFrame: 1,
  });
  const mark = (label) => log(`video ${label} @frame ${n}`);

  await pose(page, { heroYaw: POSE.yaw, camYaw: POSE.yaw + Math.PI, dist: 9.5, pitch: 0.24 });
  await mark('bag full, nothing worn yet');

  // 1) the game dresses the recruit the moment the rewards land (auto-equip, no player knowledge needed)
  await page.evaluate((ids) => { ids.forEach((id) => window.__WOW_DEBUG__.gm.addBag(id, 1)); }, KIT);
  await sleep(4200);
  const dressed = await page.evaluate(() => ({
    visuals: window.__game.__gear.visuals(), equips: window.__feel.equips,
    numbers: window.__game.__gear.numbers(),
  }));
  await mark('auto-dressed: sword+shield+plate+helm+cloak');

  // 2) run at the camp with the kit on, so the gear visibly follows the run cycle
  await page.evaluate((c) => {
    window.__WOW_DEBUG__.teleport(c.x, c.z);
    window.__WOW_DEBUG__.aimAt(c.x, c.aimZ);
    window.__WOW_DEBUG__.gm.aggroAll('kobold');
  }, CAMP);
  await sleep(1600);
  await page.keyboard.press('Tab');
  await sleep(1200);
  await page.keyboard.press('Tab');
  await sleep(2600);
  const t1 = await page.evaluate(() => {
    const t = window.__game.combat.target;
    return { target: t ? t.name : null, dealt: Math.round(window.__game.combat.stats.damageDealt) };
  });
  await mark('tab-targeted, swinging with the shortsword');

  // 3) MID-FIGHT UPGRADE: the better weapon arrives and is right-clicked onto the hero
  await sleep(2600);
  await page.evaluate((id) => { window.__WOW_DEBUG__.gm.addBag(id, 1); }, UPGRADE);
  await sleep(1600);
  const cell = await page.evaluate((want) => {
    const el = Array.from(document.querySelectorAll('.bag-slot')).find((s) => s.dataset.item === want);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, cls: el.className };
  }, 'Militia Warhammer');
  if (cell) {
    await page.mouse.click(cell.x, cell.y, { button: 'right' });
    log(`video right-click on the bag cell at ${Math.round(cell.x)},${Math.round(cell.y)} (${cell.cls})`);
  } else {
    log('video WARNING: no warhammer bag cell found to right-click');
  }
  await sleep(4200);
  const upgraded = await page.evaluate(() => ({
    mainhand: window.__game.__gear.equipped().mainhand,
    numbers: window.__game.__gear.numbers(), equips: window.__feel.equips,
    swing: (() => { const s = []; for (let i = 0; i < 20; i++) s.push(window.__game.combat.swingDamage()); return Math.min.apply(null, s); })(),
    dealt: Math.round(window.__game.combat.stats.damageDealt),
    chat: ((document.querySelector('#chat-log .chat-body') || {}).innerText || '').split('\n').filter(Boolean).slice(-4),
  }));
  await mark('warhammer on mid-fight, still swinging');

  // 4) and then the meal: out of combat, hurt, the warm buff + green numbers
  await sleep(3600);
  await page.evaluate(() => { window.__game.combat.playerHp = 42; window.__game.__gear.eat(); });
  await sleep(4200);
  const meal = await page.evaluate(() => ({
    hp: Math.round(window.__game.combat.playerHp),
    satedDom: !!document.getElementById('gear-sated')?.classList.contains('on'),
  }));
  await mark('sated: HP climbing out of combat');
  await session.send('Page.stopScreencast');
  await sleep(500);
  await page.close();

  const spanS = stamps.length > 1 ? (stamps[stamps.length - 1] - stamps[0]) / 1e6 : 1;
  const fps = Math.max(4, Math.min(20, Math.round((stamps.length - 1) / (spanS || 1))));
  const mp4 = path.join(out, 'upgrade.mp4');
  let encode;
  try {
    execFileSync('ffmpeg', ['-y', '-framerate', String(fps), '-i', path.join(dir, 'f%04d.jpg'),
      '-c:v', 'libx264', '-crf', '28', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', mp4], { stdio: 'pipe' });
    encode = { ok: true, frames: n, fps, seconds: +spanS.toFixed(1), bytes: fs.statSync(mp4).size };
    fs.rmSync(dir, { recursive: true, force: true });          // the mp4 is the artifact, not the frames
  } catch (e) {
    encode = { ok: false, frames: n, fps, error: String(e).slice(0, 220) };
  }
  log('video ' + JSON.stringify(encode));
  return { build: arm.ident.build, bundle: arm.ident.bundle, dressed, fight: t1, upgraded, meal, encode };
}

(async () => {
  const errors = [];
  const logLines = [];
  const log = (m) => { logLines.push(m); console.error('[driver] ' + m); };
  if (!URL0) { console.error('usage: driver.cjs <url> <outDir>'); process.exit(2); }
  const browser = await chromium.launch({
    executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  });

  const sep = URL0.includes('?') ? '&' : '?';
  const telemetry = { url: URL0, startedAt: new Date().toISOString(), arms: {} };

  // ---- BEFORE: the same artifact with the gear layer switched off at init
  const before = await bootArm(browser, URL0 + sep + 'gear=off&nosave=1', 'before', errors);
  await stuffBag(before.page);
  await pose(before.page, FRAMES[0][1]);
  telemetry.arms.before = await measure(before.page);
  telemetry.arms.before.ident = before.ident;
  telemetry.arms.before.shots = await shots(before.page, 'before', OUT, log);
  await before.page.close();

  // ---- AFTER: default arm, same bag, the kit worn
  const after = await bootArm(browser, URL0 + sep + 'nosave=1', 'after', errors);
  await stuffBag(after.page);
  await after.page.evaluate((ids) => { ids.forEach((id) => window.__game.__gear.equip(id)); }, KIT);
  await sleep(1400);
  await pose(after.page, FRAMES[0][1]);
  telemetry.arms.after = await measure(after.page);
  telemetry.arms.after.ident = after.ident;
  telemetry.arms.after.shots = await shots(after.page, 'after', OUT, log);
  await after.page.close();

  const a = telemetry.arms.before, b = telemetry.arms.after;
  telemetry.claims = {
    sameBuild: a.ident.build === b.ident.build && !!a.ident.build,
    sameBundle: a.ident.bundle === b.ident.bundle,
    gearApiAbsentBefore: a.ident.hasGearApi === false,
    gearApiPresentAfter: b.ident.hasGearApi === true,
    swingFloorLift: b.swingMin - a.swingMin,
    armourAbsorbedOf50Raw: a.lostFrom50Raw - b.lostFrom50Raw,
    addedMeshes: b.gearMeshes - a.gearMeshes,
    addedDrawCalls: b.drawCalls - a.drawCalls,
    equips: b.equips,
    visuals: b.gear ? b.gear.visuals : null,
    numbers: b.gear ? b.gear.numbers : null,
  };
  log('claims ' + JSON.stringify(telemetry.claims));

  telemetry.video = await video(browser, URL0, OUT, errors, log);

  telemetry.errors = errors;
  telemetry.log = logLines;
  fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(telemetry, null, 1));

  // pair sheets need ImageMagick; optional so a missing binary cannot fail the run
  const pairs = [['before_behind.jpg', 'after_behind.jpg', 'pair_behind.jpg'],
    ['before_front.jpg', 'after_front.jpg', 'pair_front.jpg'],
    ['before_kit_close.jpg', 'after_kit_close.jpg', 'pair_kit.jpg']];
  for (const [l, r, out] of pairs) {
    if (!fs.existsSync(path.join(OUT, l)) || !fs.existsSync(path.join(OUT, r))) continue;
    try {
      execFileSync('montage', [path.join(OUT, l), path.join(OUT, r), '-tile', '2x1',
        '-geometry', '640x360+6+6', '-background', '#111',
        '-title', 'gear lane: ?gear=off (left) vs default (right) - same build, same pose',
        path.join(OUT, out)], { stdio: 'pipe' });
    } catch (e) { log('montage skipped for ' + out + ': ' + String(e).slice(0, 120)); }
  }

  await browser.close();
  console.log(JSON.stringify({ ok: errors.length === 0, claims: telemetry.claims, video: telemetry.video, errors: errors.length }));
})().catch((e) => { console.error('DRIVER FAIL', e); process.exit(1); });
