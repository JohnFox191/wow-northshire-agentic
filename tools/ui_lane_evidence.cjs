'use strict';
/**
 * Lane evidence driver — ui-hud-map-polish (Round 3).
 *
 *   node /tmp/opencode/ui_lane_evidence.cjs <outdir> [tag]
 *
 * Serves THIS worktree's own dist, asserts the served bundle name out of the returned HTML
 * before anything is measured, boots the real game, and captures 1280x720 evidence of the
 * three lane panels (world map / minimap, character sheet + tooltips, Esc options) plus the
 * M / C / Esc open-close key assertions. Not a self-test framework — an evidence driver.
 */
const fs = require('fs');
const path = require('path');
const { spawn, execSync } = require('child_process');
const { chromium } = (() => { for (const m of ['playwright-core', '/usr/local/lib/node_modules/playwright-core', '/app/node_modules/playwright-core']) { try { return require(m); } catch (e) { /* next */ } } throw new Error('playwright-core not resolvable'); })();

const ROOT = path.resolve(__dirname, '..');   // the repo that CONTAINS this driver: it must measure its own tree, never a hard-coded lane worktree that may not exist for the next reviewer
const OUT = process.argv[2] || path.join(ROOT, 'playtests/round3/ui-hud-map-polish');
const PORT = Number(process.env.PORT || 4621);
const URL = `http://127.0.0.1:${PORT}/?headless=1&nosave=1`;
const results = [];

function log(...a) { console.log(...a); }
function check(name, ok, info) {
  const state = ok === true ? 'PASS' : ok === false ? 'FAIL' : 'UNMEASURABLE';
  results.push({ name, state, info: info === undefined ? '' : String(info).slice(0, 200) });
  log(`${state.padEnd(11)} ${name}${info !== undefined ? ' :: ' + String(info).slice(0, 160) : ''}`);
}
const wait = (p, ms) => p.waitForTimeout(ms);
async function until(page, fn, ms, every = 250) {
  const t0 = Date.now();
  for (;;) {
    if (await page.evaluate(fn)) return true;
    if (Date.now() - t0 > ms) return false;
    await wait(page, every);
  }
}

async function assertFreePort(port) {
  // `ss` is not installed in this container: bind-probe the port ourselves.
  const net = require('net');
  await new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', () => reject(new Error(`port ${port} already in use — pick another`)));
    s.once('listening', () => { s.close(resolve); });
    s.listen(port, '127.0.0.1');
  });
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  await assertFreePort(PORT);
  const expected = /assets\/(index-[A-Za-z0-9_-]+\.js)/.exec(fs.readFileSync(path.join(ROOT, 'dist/index.html'), 'utf8'));
  if (!expected) throw new Error('dist/index.html names no bundle — run npm run build first');
  const wantBundle = expected[1];

  const srv = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'],
    { cwd: path.join(ROOT, 'dist'), stdio: 'ignore' });
  try {
    await wait({ waitForTimeout: (m) => new Promise((r) => setTimeout(r, m)) }, 1200);
    const html = execSync(`curl -s http://127.0.0.1:${PORT}/`, { encoding: 'utf8' });
    const served = /assets\/(index-[A-Za-z0-9_-]+\.js)/.exec(html);
    log(`bundle: built=${wantBundle} served=${served ? served[1] : 'NONE'}`);
    if (!served || served[1] !== wantBundle) throw new Error(`SERVED BUNDLE MISMATCH — refusing to measure`);

    const browser = await chromium.launch({
      executablePath: '/usr/bin/chromium', headless: true,
      args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader', '--disable-gpu-sandbox', '--ignore-gpu-blocklist',
        '--enable-webgl', '--mute-audio', '--window-size=1280,720'],
    });
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    page.setDefaultTimeout(30000);
    page.setDefaultNavigationTimeout(60000);
    const errs = [];
    page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 200)); });

    await page.goto(URL, { waitUntil: 'load' });
    await until(page, () => !!window.__WOW_DEBUG__, 30000, 300);
    await wait(page, 1800);
    const st0 = await page.evaluate(() => window.__WOW_DEBUG__.state());
    check('debug api + first frame', !!st0, st0 && `fps=${Math.round(st0.fps)} build=${st0.version}`);
    check('page runs MY bundle', await page.evaluate((b) => {
      const s = document.querySelector('script[src*="assets/index-"]');
      return !!s && s.src.includes(b);
    }, wantBundle), wantBundle);

    await page.click('#boot-card .boot-go');
    await wait(page, 1200);
    const s1 = await page.evaluate(() => window.__WOW_DEBUG__.state());
    check('phase = play', s1.phase === 'play', s1.phase);
    await wait(page, 2500);
    await page.screenshot({ path: path.join(OUT, 'hud_world.jpg') });

    // ---- world map (M)
    await page.keyboard.press('KeyM');
    const mapOpen = await until(page, () => !document.getElementById('bigmap').classList.contains('hidden'), 6000);
    check('M opens the world map', mapOpen);
    await wait(page, 900);
    check('map canvas painted', await page.evaluate(() => {
      const c = document.querySelector('.bigmap-canvas');
      if (!c) return false;
      const d = c.getContext('2d').getImageData(200, 200, 80, 80).data;
      let sum = 0; for (let i = 0; i < d.length; i += 4) sum += d[i] + d[i + 1] + d[i + 2];
      return sum > 1000;
    }));
    await page.screenshot({ path: path.join(OUT, 'world_map.jpg') });
    await page.keyboard.press('KeyM');
    check('M closes the world map', await until(page, () => document.getElementById('bigmap').classList.contains('hidden'), 6000));

    // ---- character sheet (C)
    await page.keyboard.press('KeyC');
    const charOpen = await until(page, () => {
      const p = document.getElementById('character-panel');
      return !!p && !p.classList.contains('hidden');
    }, 6000);
    check('C opens the character sheet', charOpen);
    await wait(page, 700);
    await page.screenshot({ path: path.join(OUT, 'character_sheet.jpg') });
    await page.keyboard.press('KeyC');
    check('C closes the character sheet', await until(page, () => {
      const p = document.getElementById('character-panel');
      return !!p && p.classList.contains('hidden');
    }, 6000));

    // ---- item tooltip with real loot in the bag
    await page.evaluate(() => window.__WOW_DEBUG__.gm.addBag('militia_shortsword'));
    await wait(page, 600);
    const bagShot = async (name) => {
      const box = await page.evaluate(() => {
        const s = document.querySelector('#bag-bar .bag-slot');
        if (!s) return null;
        const r = s.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      });
      if (!box) return false;
      await page.mouse.move(box.x, box.y);
      await wait(page, 700);
      const vis = await page.evaluate(() => {
        const t = document.getElementById('tooltip');
        return !!t && !t.classList.contains('hidden') ? t.innerText.replace(/\s+/g, ' ').slice(0, 120) : '';
      });
      if (vis) await page.screenshot({ path: path.join(OUT, name) });
      return vis;
    };
    const itemTip = await bagShot('tooltip_item.jpg');
    check('item tooltip shows on a real bag slot', !!itemTip, itemTip);
    await page.mouse.move(640, 360);

    // ---- ability tooltip
    const abTip = await (async () => {
      const box = await page.evaluate(() => {
        const s = document.querySelector('#action-bars .slot[data-ability]');
        if (!s) return null;
        const r = s.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      });
      if (!box) return '';
      await page.mouse.move(box.x, box.y);
      await wait(page, 700);
      const vis = await page.evaluate(() => {
        const t = document.getElementById('tooltip');
        return !!t && !t.classList.contains('hidden') ? t.innerText.replace(/\s+/g, ' ').slice(0, 120) : '';
      });
      if (vis) await page.screenshot({ path: path.join(OUT, 'tooltip_ability.jpg') });
      return vis;
    })();
    check('ability tooltip shows on an action slot', !!abTip, abTip);
    await page.mouse.move(640, 360);

    // ---- Esc options menu: open / close / reopen / close
    await page.keyboard.press('Escape');
    const esc1 = await until(page, () => !document.getElementById('esc-menu').classList.contains('hidden'), 6000);
    check('Escape opens the options menu (1st)', esc1);
    await wait(page, 800);
    await page.screenshot({ path: path.join(OUT, 'settings_graphics.jpg') });
    const govLine = await page.evaluate(() => {
      const q = window.__WOW_DEBUG__.state().quality;
      const c = document.getElementById('game');
      return { tier: q.tier, scale: window.__game ? window.__game.renderScale : null, buf: c.width + 'x' + c.height };
    });
    log('governor: ' + JSON.stringify(govLine));
    await page.keyboard.press('Escape');
    check('Escape closes the options menu (1st)', await until(page, () => document.getElementById('esc-menu').classList.contains('hidden'), 6000));
    await page.keyboard.press('Escape');
    check('Escape reopens the options menu', await until(page, () => !document.getElementById('esc-menu').classList.contains('hidden'), 6000));
    // Copy honesty, measured: a control may not promise something the game cannot do. The
    // Options footer used to read "Quit to Game" while its handler only closed the window,
    // and there is no login phase to quit back to.
    const footBtns = await page.evaluate(() => [...document.querySelectorAll('#esc-menu .esc-foot button')].map((b) => b.textContent.trim()));
    check('no Options button promises an action the game cannot perform',
      footBtns.length > 0 && !footBtns.some((t) => /quit|exit|logout/i.test(t)), footBtns.join(' | '));
    await page.keyboard.press('Escape');
    check('Escape closes the options menu (2nd)', await until(page, () => document.getElementById('esc-menu').classList.contains('hidden'), 6000));
    check('mute button still id-addressable', await page.evaluate(() => !!document.getElementById('menu-mute')));

    // ---- minimap close-up. This HUD's minimap lives top-RIGHT, so a fixed top-left crop
    // (which is what this driver used to do) photographed the PLAYER FRAME and passed anyway:
    // an evidence file that shows the wrong thing is worse than none. Ask the element where
    // it actually is, then crop that rect, and MEASURE that the disc is painted.
    const mm = await page.evaluate(() => {
      const w = document.getElementById('minimap-wrap');
      if (!w) return null;
      const r = w.getBoundingClientRect();
      const cv = w.querySelector('canvas');
      let painted = null;
      if (cv) {
        const g = cv.getContext('2d');
        if (g) {
          const d = g.getImageData(0, 0, cv.width, cv.height).data;
          let n = 0, s = 0, s2 = 0;
          for (let i = 0; i < d.length; i += 4 * 37) { const v = (d[i] + d[i + 1] + d[i + 2]) / 3; n++; s += v; s2 += v * v; }
          painted = { spread: Math.round(Math.sqrt(s2 / n - (s / n) ** 2) * 10) / 10 };
        }
      }
      return { x: r.x, y: r.y, w: r.width, h: r.height, painted };
    });
    check('minimap disc is painted (pixel spread > 8)', !!mm && !!mm.painted && mm.painted.spread > 8,
      mm && mm.painted ? `spread=${mm.painted.spread}` : 'no minimap canvas');
    if (mm) {
      const pad = 22;
      const clip = {
        x: Math.max(0, Math.round(mm.x - pad)), y: Math.max(0, Math.round(mm.y - pad)),
        width: Math.min(1280, Math.round(mm.w + pad * 2)), height: Math.min(720, Math.round(mm.h + pad * 2)),
      };
      clip.height = Math.min(clip.height, 720 - clip.y); clip.width = Math.min(clip.width, 1280 - clip.x);
      await wait(page, 400);
      await page.screenshot({ path: path.join(OUT, 'minimap.jpg'), clip });
    }

    check('no console/page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
    const P = results.filter((r) => r.state === 'PASS').length;
    const F = results.filter((r) => r.state === 'FAIL').length;
    const U = results.filter((r) => r.state === 'UNMEASURABLE').length;
    const load = fs.readFileSync('/proc/loadavg', 'utf8').trim().split(' ').slice(0, 3).join(' ');
    fs.writeFileSync(path.join(OUT, 'evidence.json'),
      JSON.stringify({ bundle: wantBundle, url: URL, host_loadavg: load, stamped_utc: new Date().toISOString(),
        note: 'OPS rule: every number here is stamped with the host load it was measured under (load-stamped numbers are quotable, unlabeled ones are not)',
        results }, null, 2));
    log(`STAMP bundle=${wantBundle} loadavg=${load} utc=${new Date().toISOString()}`);
    log(`SUMMARY bundle=${wantBundle} PASS=${P} FAIL=${F} UNMEASURABLE=${U} of ${results.length}`);
    await browser.close();
    process.exitCode = F > 0 ? 1 : 0;
  } finally {
    try { process.kill(srv.pid, 'SIGKILL'); } catch { /* gone */ }
  }
})();
