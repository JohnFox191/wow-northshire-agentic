/* eslint-disable no-undef */
/**
 * world-map-minimap evidence driver (lane ui-hud-map-polish).
 *
 *   node playtests/round3/ui-hud-map-polish/world-map-minimap/drive.cjs --label before --port 4611
 *
 * Serves THIS worktree's dist/ from an owned static server (exact-PID kill), asserts the
 * bundle name out of the returned HTML before measuring anything, drives real Chromium with
 * the same flags tools/gameplay_smoke.cjs uses, and writes full 1280x720 screenshots +
 * canvas-pixel assertions into this folder.
 */
const fs = require('fs');
const http = require('http');
const path = require('path');
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');

let ROOT = __dirname;
while (ROOT !== path.dirname(ROOT) && !fs.existsSync(path.join(ROOT, 'package.json'))) ROOT = path.dirname(ROOT);
const DIST = path.join(ROOT, 'dist');

function arg(name, dflt) {
  const i = process.argv.indexOf('--' + name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : dflt;
}
const LABEL = arg('label', 'after');
const PORT = Number(arg('port', '4611'));
const OUT = __dirname;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary' };

const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/index.html';
  const f = path.join(DIST, p);
  if (!f.startsWith(DIST) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end('nope'); return; }
  res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const claims = [];
function claim(name, ok, info) {
  claims.push({ name, ok: ok === true, info: info === undefined ? '' : String(info) });
  console.log(`${ok === true ? 'PASS' : 'FAIL'}  ${name}${info !== undefined ? '  -> ' + JSON.stringify(info) : ''}`);
}

(async () => {
  await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
  console.log(`server pid=${process.pid} port=${PORT} root=${DIST}`);

  // --- assert the served artifact identity BEFORE measuring anything ---
  const html = await new Promise((r) => http.get(`http://127.0.0.1:${PORT}/`, (res) => {
    let b = ''; res.on('data', (d) => (b += d)); res.on('end', () => r(b));
  }));
  const served = (html.match(/assets\/index-[A-Za-z0-9_-]*\.js/) || ['none'])[0];
  const onDisk = fs.readdirSync(path.join(DIST, 'assets')).filter((f) => /^index-.*\.js$/.test(f)).map((f) => 'assets/' + f);
  console.log(`SERVED BUNDLE  ${served}`);
  console.log(`ON DISK        ${onDisk.join(', ')}`);
  if (served === 'none' || !onDisk.includes(served)) { console.error('NOT SERVING THIS WORKTREE dist/'); server.close(); process.exit(2); }

  const browser = await chromium.launch({
    executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--disable-gpu-sandbox', '--ignore-gpu-blocklist',
      '--enable-webgl', '--mute-audio', '--window-size=1280,720'],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.setDefaultTimeout(25000);
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 200)); });

  const until = async (fn, ms = 20000, step = 200) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) { if (await fn()) return true; await wait(step); }
    return false;
  };
  // full-frame evidence is JPEG (a 1280x720 WebGL frame is ~30x bigger as PNG and buys
  // nothing); element close-ups stay PNG so their pixels stay crisp.
  const shot = (name) => page.screenshot({
    path: path.join(OUT, name.replace(/\.png$/, '.jpg')), type: 'jpeg', quality: 82,
  });
  const elShot = (sel, name) => page.evaluate((s) => {
    const e = document.querySelector(s);
    if (!e) return false;
    const r = e.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  }, sel).then((b) => b && page.screenshot({ path: path.join(OUT, name), clip: { x: b.x, y: b.y, width: b.w, height: b.h } }));

  await page.goto(`http://127.0.0.1:${PORT}/?nosave=1&headless=1`, { waitUntil: 'load' });
  await until(() => page.evaluate(() => !!window.__WOW_DEBUG__));
  await wait(1200);
  await page.click('#boot-card .boot-go');
  await until(() => page.evaluate(() => window.__WOW_DEBUG__.state().phase === 'play'));
  await wait(1400);

  // ---------------------------------------------------------------- 1. minimap disc
  const hashSel = (sel) => page.evaluate((s) => {
    const c = document.querySelector(s);
    if (!c) return -1;
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let h = 0;
    for (let i = 0; i < d.length; i += 4) h = (h * 31 + ((d[i] >> 3) << 10) + ((d[i + 1] >> 3) << 5) + (d[i + 2] >> 3)) >>> 0;
    return h;
  }, sel);
  const miniPixels = () => page.evaluate(() => {
    const d = document.getElementById('minimap').getContext('2d').getImageData(40, 40, 70, 70).data;
    let sum = 0; for (let i = 0; i < d.length; i += 4) sum += d[i] + d[i + 1] + d[i + 2];
    return sum;
  });
  const miniHash = () => hashSel('#minimap');
  const mapHash = () => hashSel('.bigmap-canvas');

  // Drive a real slice of the L1 chain through the existing GM seams so the surfaces have
  // LIVE objective state: gold `!`, silver `?`, and objectives at several world points.
  const chain = await page.evaluate(async () => {
    const d = window.__WOW_DEBUG__;
    const accept = () => {
      const got = [];
      for (const q of d.quests().filter((x) => x.status === 'available')) if (d.gm.accept(q.internal)) got.push(q.internal);
      return got;
    };
    d.gm.grantXp(2500);
    const first = accept();
    d.gm.interactNpc('mcbride');                       // satisfies 'interact:mcbride'
    await new Promise((r) => setTimeout(r, 500));
    const turned = d.gm.turnIn('a_threat_within');
    const more = accept();
    const close = document.querySelector('#dialogue .pane-close');
    if (close) close.click();
    return { first, turned, more, active: d.quests().filter((q) => q.status === 'active').length };
  });
  await wait(600);
  claim('two or more quests active (live objective pins)', chain.active >= 2, chain);
  await elShot('#minimap-wrap', `${LABEL}_2b_minimap_quest_icons.png`);
  claim('minimap disc painted (smoke rect 40,40,70,70)', (await miniPixels()) > 1000, await miniPixels());
  await shot(`${LABEL}_1_world_720.png`);
  await elShot('#minimap-wrap', `${LABEL}_1_minimap_crop.png`);
  const zoneLabel0 = await page.evaluate(() => (document.getElementById('zone-label') || {}).textContent);
  claim('zone label is a documented name', typeof zoneLabel0 === 'string' && zoneLabel0.length > 0, zoneLabel0);

  // ---------------------------------------------------------------- 2. tracking toggle
  const trackBtn = await page.evaluate(() => !!document.getElementById('minimap-tracking'));
  claim('minimap tracking toggle exists', trackBtn);
  if (trackBtn) {
    const questOnly = await miniHash();
    await page.evaluate(() => document.getElementById('minimap-tracking').click());
    await wait(400);
    const trackingOn = await page.evaluate(() => document.getElementById('minimap-tracking').getAttribute('aria-pressed') === 'true');
    claim('tracking toggle turns on', trackingOn);
    await elShot('#minimap-wrap', `${LABEL}_2_minimap_tracking_on.png`);
    claim('tracking redraws the disc', (await miniHash()) !== questOnly);
    await page.evaluate(() => document.getElementById('minimap-tracking').click());
    await wait(400);
    claim('tracking defaults back off', await page.evaluate(() => document.getElementById('minimap-tracking').getAttribute('aria-pressed') === 'false'));
  }

  // ---------------------------------------------------------------- 3. big map
  await page.keyboard.press('KeyM');
  const opened = await until(() => page.evaluate(() => !document.getElementById('bigmap').classList.contains('hidden')));
  claim('M opens the big map', opened);
  await wait(700);
  const bigPixels = () => page.evaluate(() => {
    const d = document.querySelector('.bigmap-canvas').getContext('2d').getImageData(200, 200, 60, 60).data;
    let sum = 0; for (let i = 0; i < d.length; i += 4) sum += d[i];
    return sum;
  });
  claim('big map canvas painted (smoke rect 200,200,60,60)', (await bigPixels()) > 500, await bigPixels());
  await shot(`${LABEL}_3_bigmap_720.png`);
  await elShot('.bigmap-canvas', `${LABEL}_3_bigmap_canvas.png`);

  // zoom in twice, then out
  const zoomIn = await page.evaluate(() => !!document.getElementById('bigmap-zoom-in'));
  claim('big map has a zoom-in control', zoomIn);
  if (zoomIn) {
    const h0 = await mapHash(page);
    await page.evaluate(() => { document.getElementById('bigmap-zoom-in').click(); document.getElementById('bigmap-zoom-in').click(); });
    await wait(900);
    await shot(`${LABEL}_4_bigmap_zoom_in_720.png`);
    await elShot('.bigmap-canvas', `${LABEL}_4_bigmap_zoom_in.png`);
    const h1 = await mapHash(page);
    claim('zoom-in twice changes the whole map view', h0 !== h1, `${h0} vs ${h1}`);
    // centred on the player like Classic: the arrow must stay inside the window
    const arrow = await page.evaluate(() => {
      const c = document.querySelector('.bigmap-canvas');
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i] > 240 && d[i + 1] > 240 && d[i + 2] > 240) n++;
      return n;
    });
    claim('player arrow still drawn when zoomed in', arrow > 12, `${arrow} white px`);
    await shot(`${LABEL}_4b_bigmap_zoom_2_720.png`);
    await elShot('.bigmap-canvas', `${LABEL}_4b_bigmap_zoom_2.png`);
    await page.evaluate(() => { document.getElementById('bigmap-zoom-out').click(); document.getElementById('bigmap-zoom-out').click(); });
    await wait(700);
  }

  // ---------------------------------------------------------------- 4. corpse marker
  // Cool silver is the skull-and-crossbones' colour family and nothing else on the disc
  // uses it (terrain is warm green, the arrow is pure white), so counting it before/after
  // death proves the marker itself is painted, not just tracked in state.
  const silverPixels = () => page.evaluate(() => {
    const c = document.getElementById('minimap');
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) {
      const [r, gg, b] = [d[i], d[i + 1], d[i + 2]];
      if (r > 140 && b >= r && b < 246 && Math.abs(r - gg) < 26) n++;
    }
    return n;
  });
  const silverBefore = await silverPixels();
  await page.evaluate(() => { window.__WOW_DEBUG__.gm.damagePlayer(9999); });
  const dead = await until(() => page.evaluate(() => window.__WOW_DEBUG__.state().player.dead), 90000, 700);
  claim('player is dead (corpse marker precondition)', dead);
  await wait(600);
  if (!await page.evaluate(() => !document.getElementById('bigmap').classList.contains('hidden'))) {
    await page.keyboard.press('KeyM'); await until(() => page.evaluate(() => !document.getElementById('bigmap').classList.contains('hidden')));
  }
  await wait(500);
  await shot(`${LABEL}_5_death_bigmap_720.png`);
  await elShot('.bigmap-canvas', `${LABEL}_5_bigmap_corpse.png`);
  await elShot('#minimap-wrap', `${LABEL}_5_minimap_corpse.png`);
  const corpse = await page.evaluate(() => {
    const m = window.__WOW_MAP_DEBUG__ && window.__WOW_MAP_DEBUG__.corpse();
    return m ? { x: Math.round(m.x), z: Math.round(m.z) } : null;
  });
  claim('corpse marker is live while dead', !!corpse, corpse);
  const silverAfter = await silverPixels();
  claim('corpse marker paints its silver skull on the disc', silverAfter > silverBefore, { silverBefore, silverAfter });
  // the engine's death fade dims everything, so also take a readable frame with that DOM
  // overlay hidden — disclosed rather than quietly edited out of the evidence.
  await page.evaluate(() => { const o = document.getElementById('death-overlay'); if (o) o.style.display = 'none'; });
  await wait(200);
  await elShot('#minimap-wrap', `${LABEL}_5b_minimap_corpse_readable.png`);
  await elShot('.bigmap-canvas', `${LABEL}_5b_bigmap_corpse_readable.png`);
  await page.evaluate(() => { const o = document.getElementById('death-overlay'); if (o) o.style.display = ''; });
  await page.evaluate(() => document.querySelector('#death-overlay .stone-btn.release').click());
  await wait(1200);
  const gone = await page.evaluate(() => !(window.__WOW_MAP_DEBUG__ && window.__WOW_MAP_DEBUG__.corpse()));
  claim('corpse marker clears on Release Spirit', gone);
  await shot(`${LABEL}_6_released_720.png`);

  // ---------------------------------------------------------------- 5. close + zone label
  await page.keyboard.press('KeyM');
  const closed = await until(() => page.evaluate(() => document.getElementById('bigmap').classList.contains('hidden')));
  claim('M closes the big map', closed);
  await page.evaluate(() => window.__WOW_DEBUG__.teleport(78, 52, { face: [112, 60], seat: true }));
  // Poll for the banner; a fixed wait here is a timing assertion, not a behaviour one.
  const zoneOk = await until(() => page.evaluate(() =>
    (document.getElementById('zone-label') || {}).textContent === 'Northshire Vineyards'), 6000, 250);
  const zoneLabel1 = await page.evaluate(() => ({
    label: (document.getElementById('zone-label') || {}).textContent,
    p: (() => { const q = window.__WOW_DEBUG__.player(); return { x: +q.x.toFixed(1), z: +q.z.toFixed(1), dead: q.dead }; })(),
  }));
  claim('zone label follows the player', typeof zoneLabel1.label === 'string' && zoneLabel1.label === 'Northshire Vineyards', zoneLabel1);
  await elShot('#minimap-wrap', `${LABEL}_7_minimap_vineyards.png`);
  claim('zero console errors', errors.length === 0, errors.slice(0, 4).join(' | '));

  await browser.close();
  server.close();
  const fails = claims.filter((c) => !c.ok);
  fs.writeFileSync(path.join(OUT, `${LABEL}_claims.json`), JSON.stringify({ label: LABEL, port: PORT, served, claims, errors }, null, 2));
  console.log(`\n${LABEL}: ${claims.length - fails.length}/${claims.length} claims pass`);
  if (fails.length) console.log('FAILED: ' + fails.map((f) => f.name).join('; '));
  process.exit(0);
})().catch((e) => { console.error('DRIVER ERROR', e); try { server.close(); } catch (_) { } process.exit(1); });
