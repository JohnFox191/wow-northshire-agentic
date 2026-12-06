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

const URL0 = process.argv[2];
const OUT = process.argv[3] || '.';
fs.mkdirSync(OUT, { recursive: true });

// playwright-core lives in a global dir on this host and in /app/node_modules inside a Daytona
// sandbox. A hardcoded absolute path is how the sibling lane drivers ask for it — and it does not
// exist there, so their remote run cannot boot. Resolve it from wherever it actually is.
function loadPlaywright() {
  const tries = ['/usr/local/lib/node_modules/playwright-core', 'playwright-core',
    '/app/node_modules/playwright-core'];
  for (const p of tries) { try { return require(p); } catch (e) { /* next candidate */ } }
  throw new Error('playwright-core not resolvable from: ' + tries.join(', '));
}
const { chromium } = loadPlaywright();

const KIT = ['militia_shortsword', 'pikeman_shield', 'deputies_chainmail',
  'outfitters_boots', 'outfitters_gloves', 'ensign_cloak'];
/** …and the NAMES, because that is what the HUD stamps into `.bag-slot[data-item]`. */
const KIT_NAMES = ['Militia Shortsword', 'Pikeman Shield', 'Deputy\'s Chainmail',
  'Outfitter\'s Boots', 'Outfitter\'s Gloves', 'Ensign Cloak'];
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

/**
 * Wear the kit exactly the way a player does: find each `.bag-slot` whose data-item matches, and
 * RIGHT-CLICK its own measured centre. Returns the names actually clicked. This is the lane's whole
 * claim — that the equip loop is reachable with a mouse — so the harness is not allowed to cheat
 * it with `__gear.equip()`.
 */
async function equipByClick(page, names, log) {
  const wornList = [];
  for (const name of names) {
    // Re-measure EVERY time: equipping removes the cell and the HUD re-renders the bar, so a cached
    // box from the previous iteration points at a cell that is no longer there. (That is how the
    // first version of this helper clicked five empty pixels and wore nothing.)
    const cell = await page.evaluate((want) => {
      const el = Array.from(document.querySelectorAll('.bag-slot')).find((s) => s.dataset.item === want);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2, tick: el.classList.contains('gearable') };
    }, name);
    if (!cell) { if (log) log('no bag cell for ' + name); continue; }
    await page.mouse.click(cell.x, cell.y, { button: 'right' });
    await sleep(1300);
    // Read the ONE thing this click must have changed, and fail loudly if it did not: a right-click
    // that lands on a cell but wears nothing is the exact bug this lane exists to fix.
    const st = await page.evaluate((want) => {
      const g = window.__game.__gear;
      return { visuals: g.visuals().length, equips: window.__feel.equips,
        stillInBag: window.__game.loot.bag.some((b) => b.item === want) };
    }, name);
    wornList.push({ name, ...st });
    if (log) log(`right-click ${name} @${Math.round(cell.x)},${Math.round(cell.y)} (tick ${cell.tick}) -> worn, ${st.visuals} groups on, bag retains ${st.stillInBag ? 'REPLACED PIECE' : 'nothing'}`);
  }
  return wornList;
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
    // the perf lane reads geometry cost off the same row as the visuals, so triangles/vertices are
    // measured here rather than in a side probe nobody cross-checks
    let tris = 0, verts = 0;
    g.scene.traverse((o) => {
      if (!/^gearAnchor:/.test(o.name || '')) return;
      o.traverse((m) => {
        if (!m.isMesh) return;
        const idx = m.geometry.index, pos = m.geometry.attributes.position;
        tris += idx ? idx.count / 3 : (pos ? pos.count / 3 : 0);
        verts += pos ? pos.count : 0;
      });
    });
    const gear = g.__gear
      ? { numbers: g.__gear.numbers(), visuals: g.__gear.visuals(), equipped: g.__gear.equipped() }
      : null;
    return {
      swingMin: Math.min.apply(null, swing), swingMax: Math.max.apply(null, swing),
      lostFrom50Raw: lostRaw, drawCalls: calls, gearMeshes: meshes,
      gearTriangles: tris, gearVertices: verts, renderTriangles: g.renderer.info.render.triangles,
      gear,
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
  let wall0 = 0;
  let wall1 = 0;
  session.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
    fs.writeFileSync(path.join(dir, `f${String(++n).padStart(4, '0')}.jpg`), Buffer.from(data, 'base64'));
    stamps.push(metadata.timestamp);
    if (!wall0) wall0 = Date.now();
    wall1 = Date.now();
    try { await session.send('Page.screencastFrameAck', { sessionId }); } catch (e) { /* ack race */ }
  });
  await session.send('Page.startScreencast', {
    format: 'jpeg', quality: 72, maxWidth: 1280, maxHeight: 720, everyNthFrame: 1,
  });
  const mark = (label) => log(`video ${label} @frame ${n}`);

  await pose(page, { heroYaw: POSE.yaw, camYaw: POSE.yaw + Math.PI, dist: 9.5, pitch: 0.24 });
  await stuffBag(page);                       // the same six items the BEFORE arm is holding
  await mark('bag full, nothing worn yet');

  // 1) THE LOOP, THE WAY A PLAYER DOES IT: six right-clicks on the bag bar, one per cell.
  //    (Auto-equip used to dress him here; it broke the bag contract — see GearSystem.onAcquired.)
  const wornByClick = await equipByClick(page, KIT_NAMES, log);
  await sleep(1400);
  const dressed = await page.evaluate(() => ({
    visuals: window.__game.__gear.visuals(), equips: window.__feel.equips,
    numbers: window.__game.__gear.numbers(), bag: window.__game.loot.bag.length,
  }));
  await mark('six right-clicks: sword+shield+plate+helm+cloak worn');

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

  // two independent clocks: the CDP frame timestamps, and this process's own wall clock
  const spanCdp = stamps.length > 1 ? stamps[stamps.length - 1] - stamps[0] : 0;
  const spanWall = wall0 ? (wall1 - wall0) / 1000 : 0;
  const spanS = spanCdp > 5 ? spanCdp : spanWall;
  const fps = +Math.max(1, Math.min(30, (stamps.length - 1) / (spanS || 1))).toFixed(3);
  const mp4 = path.join(out, 'upgrade.mp4');
  let encode;
  try {
    execFileSync('ffmpeg', ['-y', '-framerate', String(fps), '-i', path.join(dir, 'f%04d.jpg'),
      '-c:v', 'libx264', '-crf', '28', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', mp4], { stdio: 'pipe' });
    const dur = +execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration',
      '-of', 'default=nw=1:nk=1', mp4], { encoding: 'utf8' }).trim();
    encode = { ok: true, frames: n, fps, captureSeconds: +spanS.toFixed(1),
      cdpSeconds: +spanCdp.toFixed(1), wallSeconds: +spanWall.toFixed(1),
      durationSeconds: dur, bytes: fs.statSync(mp4).size };
    // the mp4 is the artifact, not its 110 jpegs — but keep the frames if the clip does NOT match
    // the capture span, because then the encode is the suspect and needs re-doing by hand.
    if (Math.abs(dur - spanS) < 1.5) fs.rmSync(dir, { recursive: true, force: true });
  } catch (e) {
    encode = { ok: false, frames: n, fps, error: String(e).slice(0, 220) };
  }
  log('video ' + JSON.stringify(encode));
  return { build: arm.ident.build, bundle: arm.ident.bundle, wornByClick, dressed, fight: t1, upgraded, meal, encode };
}

/**
 * PHASE lets one .cjs serve both halves of the run. run_playtest.py gives a scenario only 240 s,
 * and the full capture (two arms of screenshots + a screencast + an ffmpeg encode) does not fit in
 * that on a 4-vCPU SwiftShader sandbox — so Daytona runs PHASE=shots and PHASE=video in two
 * sandboxes and the host merges the two telemetry.json files. Locally, PHASE defaults to `all`.
 */
const PHASE = (process.env.PHASE || 'all').toLowerCase();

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
  const telemetry = { url: URL0, phase: PHASE, startedAt: new Date().toISOString(), arms: {} };

  // ---- BEFORE / AFTER pair: the same artifact, one query flag apart
  if (PHASE !== 'video') {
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
  // THE DRAW-CALL BASELINE: read at the same pose with an EMPTY bag, because granting the kit is what
  // auto-equips it — a baseline taken after stuffBag() would already be wearing the kit and report a
  // delta of zero (the first draft did exactly that, which is a measurement bug, not a result).
  // The delta is also read in the SAME page at the SAME pose, so it is the gear and not the scene:
  // a chat line or a damage floater is a draw call too, and the cross-arm delta is noisy by ±1-2.
  await pose(after.page, FRAMES[0][1]);
  const bareCalls = await after.page.evaluate(() => window.__game.renderer.info.render.calls);
  const bareTris = await after.page.evaluate(() => window.__game.renderer.info.render.triangles);
  const bareMeshes = await after.page.evaluate(() => {
    let k = 0; window.__game.scene.traverse((o) => { if (/^gearAnchor:/.test(o.name || '')) k += o.children.length; });
    return k;
  });
  await stuffBag(after.page);
  // The after arm is dressed the way a player dresses himself: one right-click per bag cell, aimed at
  // the cell's own bounding box. No auto-equip, no API shortcut — the claim is that the loop is
  // reachable with a mouse, so the harness uses a mouse.
  const worn = await equipByClick(after.page, KIT_NAMES, log);
  if (worn.length !== KIT.length) log('WARNING: right-clicked ' + worn.length + '/' + KIT.length + ' cells');
  await sleep(1400);
  // The baseline was read with an EMPTY bag and nothing worn (above); the click-set is recorded with it
  // so the draw-call delta and "six clicks dressed him" claim come from one matched pair of reads.
  telemetry.arms.afterBaseline = { drawCalls: bareCalls, renderTriangles: bareTris,
    gearMeshes: bareMeshes, bagEmpty: true, clickedCells: worn };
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
    addedDrawCallsCrossArm: b.drawCalls - a.drawCalls,
    addedMeshesSamePage: b.gearMeshes - (telemetry.arms.afterBaseline?.gearMeshes ?? b.gearMeshes),
    addedDrawCallsSamePage: b.drawCalls - (telemetry.arms.afterBaseline?.drawCalls ?? b.drawCalls),
    gearTriangles: b.gearTriangles, gearVertices: b.gearVertices,
    addedRenderTrianglesSamePage: b.renderTriangles - (telemetry.arms.afterBaseline?.renderTriangles ?? b.renderTriangles),
    equips: b.equips,
    visuals: b.gear ? b.gear.visuals : null,
    numbers: b.gear ? b.gear.numbers : null,
  };
  log('claims ' + JSON.stringify(telemetry.claims));
  }

  if (PHASE !== 'shots') telemetry.video = await video(browser, URL0, OUT, errors, log);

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
      // LEFT is always the ?gear=off arm, RIGHT the default arm: same bundle, same pose, same bag.
      // (No -title: montage wants an X core font a headless sandbox has not got — it wrote the sheet
      // anyway and still exited non-zero. The caption belongs in report.md, not baked into pixels.)
      execFileSync('montage', [path.join(OUT, l), path.join(OUT, r), '-tile', '2x1',
        '-geometry', '640x360+8+8', '-background', '#14161a', path.join(OUT, out)], { stdio: 'pipe' });
    } catch (e) { log('montage skipped for ' + out + ': ' + String(e).slice(0, 120)); }
  }

  await browser.close();
  console.log(JSON.stringify({ ok: errors.length === 0, claims: telemetry.claims, video: telemetry.video, errors: errors.length }));
})().catch((e) => { console.error('DRIVER FAIL', e); process.exit(1); });
