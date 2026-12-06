'use strict';
/**
 * Where does a tooltip actually appear relative to the real cursor? Classic anchors it a
 * few px off the cursor; a tooltip that lands in a corner is unusable on a bag full of loot.
 * The lane's placer uses RT.game.input.mouseNDC, which is fed by a window mousemove listener
 * (src/core/Input.ts) — this checks the OBSERVED result with genuine CDP mouse input.
 *
 *   PORT=4681 node /tmp/opencode/probe_tippos.cjs [outfile.json]
 *
 * Falsifiable claim: TIP-POS PASS only when BOTH an item and an ability tooltip appear and
 * each lands within 90 px of the cursor position that produced it.
 */
const { spawn, execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { chromium } = (() => { for (const m of ['playwright-core', '/usr/local/lib/node_modules/playwright-core', '/app/node_modules/playwright-core']) { try { return require(m); } catch (e) { /* next */ } } throw new Error('playwright-core not resolvable'); })();
const ROOT = path.resolve(__dirname, '..');   // the repo that CONTAINS this driver: it must measure its own tree, never a hard-coded lane worktree that may not exist for the next reviewer
const PORT = Number(process.env.PORT || 4681);
const OUT = process.argv[2] || '/tmp/opencode/tippos.json';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const want = /assets\/(index-[A-Za-z0-9_-]+\.js)/.exec(fs.readFileSync(path.join(ROOT, 'dist/index.html'), 'utf8'))[1];
  const srv = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1', '--directory', 'dist'],
    { cwd: ROOT, stdio: 'ignore' });
  let browser;
  try {
    await wait(1200);
    const served = /assets\/(index-[A-Za-z0-9_-]+\.js)/
      .exec(execSync(`curl -s http://127.0.0.1:${PORT}/`, { encoding: 'utf8' }))[1];
    if (served !== want) throw new Error(`served ${served} != built ${want} — refusing to measure`);
    browser = await chromium.launch({
      executablePath: '/usr/bin/chromium', headless: true,
      args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader', '--window-size=1280,720'],
    });
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    page.setDefaultTimeout(30000);
    await page.goto(`http://127.0.0.1:${PORT}/?headless=1&nosave=1`, { waitUntil: 'load' });
    await page.waitForFunction(() => !!window.__WOW_DEBUG__, null, { timeout: 40000 });
    await wait(2200);
    await page.click('#boot-card .boot-go');
    await wait(3200);
    // a bag slot only has a tooltip if it HOLDS something: put real loot in the real bag
    await page.evaluate(() => window.__WOW_DEBUG__.gm.addBag('militia_shortsword'));
    await wait(700);

    const centre = (sel) => page.evaluate((s) => {
      const e = document.querySelector(s);
      if (!e) return null;
      const r = e.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    }, sel);

    const hover = async (label, sel) => {
      const c = await centre(sel);
      if (!c) return { label, shown: false, why: 'no such element' };
      await page.mouse.move(c.x, c.y);
      await wait(800);
      const t = await page.evaluate(() => {
        const el = document.getElementById('tooltip');
        if (!el || el.classList.contains('hidden')) return null;
        const r = el.getBoundingClientRect();
        return { left: Math.round(r.left), top: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height),
          text: el.innerText.replace(/\s+/g, ' ').slice(0, 60) };
      });
      if (!t) return { label, shown: false, cursor: [Math.round(c.x), Math.round(c.y)], why: 'no tooltip while hovering' };
      // Measure the GAP from the cursor to the nearest point of the box, not the distance to
      // its top-left corner: a tooltip beside a cursor near the bottom edge CORRECTLY flips
      // above it (the placer does that on purpose), which inflates a corner metric to 100+px
      // and would call correct Classic behaviour a defect.
      const gx = Math.max(t.left - c.x, 0, c.x - (t.left + t.w));
      const gy = Math.max(t.top - c.y, 0, c.y - (t.top + t.h));
      const d = Math.round(Math.hypot(gx, gy));
      const flipped = t.top + t.h < c.y ? ' (flipped above the cursor, as it should at the screen edge)' : '';
      console.log(`${label}: cursor=(${Math.round(c.x)},${Math.round(c.y)}) tooltip box=${t.w}x${t.h} @(${t.left},${t.top}) cursor-gap=${d}px${flipped} "${t.text}"`);
      return { label, shown: true, cursor: [Math.round(c.x), Math.round(c.y)], box: [t.left, t.top, t.w, t.h], distance: d };
    };

    const rows = [];
    rows.push(await hover('item tooltip (bag slot)', '#bag-bar .bag-slot'));
    await page.mouse.move(640, 360); await wait(500);
    rows.push(await hover('ability tooltip (action slot)', '#action-bars .slot[data-ability]'));
    await page.screenshot({ path: '/tmp/opencode/tippos.jpg' });

    const shown = rows.filter((r) => r.shown);
    const ok = shown.length === 2 && shown.every((r) => r.distance < 90);
    console.log(`bundle=${want} TIP-POS ${ok ? 'PASS' : 'FAIL'} — ${shown.length}/2 tooltips shown, distances ${shown.map((r) => r.distance + 'px').join(' / ')} (a Classic tooltip sits beside the cursor; over 90px means it has flown away from what you are pointing at)`);
    fs.writeFileSync(OUT, JSON.stringify({ bundle: want, ok, rows }, null, 2));
    process.exitCode = ok ? 0 : 1;
  } finally {
    if (browser) await browser.close();
    try { process.kill(srv.pid, 'SIGKILL'); } catch { /* gone */ }
  }
})();
