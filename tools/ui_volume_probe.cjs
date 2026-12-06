'use strict';
/**
 * Cross-lane contract proof: does this lane's Options-window master-volume slider actually
 * move the audio engine's master gain, now that the audio lane's `ui.volume` subscriber is
 * in the merged tree?
 *
 *   PORT=4661 node /tmp/opencode/probe_volume.cjs <outdir>
 *
 * Prints one falsifiable line: VOLUME-LINK PASS (gain followed the fader) or VOLUME-LINK FAIL.
 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { chromium } = (() => { for (const m of ['playwright-core', '/usr/local/lib/node_modules/playwright-core', '/app/node_modules/playwright-core']) { try { return require(m); } catch (e) { /* next */ } } throw new Error('playwright-core not resolvable'); })();

const ROOT = path.resolve(__dirname, '..');   // the repo that CONTAINS this driver: it must measure its own tree, never a hard-coded lane worktree that may not exist for the next reviewer
const OUT = process.argv[2] || '/tmp/opencode/volprobe';
const PORT = Number(process.env.PORT || 4661);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const want = /assets\/(index-[A-Za-z0-9_-]+\.js)/.exec(fs.readFileSync(path.join(ROOT, 'dist/index.html'), 'utf8'))[1];
  const srv = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1', '--directory', 'dist'],
    { cwd: ROOT, stdio: 'ignore' });
  let browser;
  try {
    await wait(1200);
    const served = /assets\/(index-[A-Za-z0-9_-]+\.js)/
      .exec(require('child_process').execSync(`curl -s http://127.0.0.1:${PORT}/`, { encoding: 'utf8' }))[1];
    if (served !== want) throw new Error(`served bundle ${served} != built ${want} — refusing to measure`);

    browser = await chromium.launch({
      executablePath: '/usr/bin/chromium', headless: true,
      args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader', '--enable-webgl', '--mute-audio', '--window-size=1280,720'],
    });
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    page.setDefaultTimeout(30000);
    await page.goto(`http://127.0.0.1:${PORT}/?headless=1&nosave=1`, { waitUntil: 'load' });
    await page.waitForFunction(() => !!window.__WOW_DEBUG__, null, { timeout: 40000 });
    await wait(2500);
    await page.click('#boot-card .boot-go');
    await wait(3500);

    const before = await page.evaluate(() => window.__WOW_DEBUG__.audio().gains.master);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.getElementById('esc-menu').classList.contains('hidden'), null, { timeout: 8000 });
    await wait(900);

    // drive the fader the way a player does: set value + fire `input`
    const moved = await page.evaluate(() => {
      const r = document.querySelector('#esc-menu input[type=range]');
      if (!r) return null;
      // the fader is a percent range in the shipped panel: ask it what its own bounds are
      const lo = Number(r.min ?? 0), hi = Number(r.max ?? 100);
      const target = lo + (hi - lo) * 0.4;
      r.value = String(target);
      r.dispatchEvent(new Event('input', { bubbles: true }));
      return { lo, hi, target };
    });
    await wait(1200);
    const after = await page.evaluate(() => window.__WOW_DEBUG__.audio().gains.master);
    const label = await page.evaluate(() => {
      const n = document.querySelector('#esc-menu .settings-page, #esc-menu');
      return n ? n.innerText.replace(/\s+/g, ' ').match(/Master Volume[^.]*\.?[^.]*\.?/)?.[0] ?? '' : '';
    });
    await page.screenshot({ path: path.join(OUT, 'audio_after_fader.jpg') });

    const ok = !!moved && Math.abs(after - before) > 0.02 && after > 0.02;
    console.log(`bundle=${want} master.before=${before} master.after=${after} fader=${JSON.stringify(moved)}`);
    console.log(`label="${label}"`);
    console.log(ok
      ? `VOLUME-LINK PASS — emitting ui.volume from the Options window moved the engine's own master gain ${before} -> ${after}`
      : `VOLUME-LINK FAIL — master gain did not track the fader (${before} -> ${after})`);
    fs.writeFileSync(path.join(OUT, 'volume_link.json'),
      JSON.stringify({ bundle: want, before, after, moved, label }, null, 2));
    process.exitCode = ok ? 0 : 1;
  } finally {
    if (browser) await browser.close();
    try { process.kill(srv.pid, 'SIGKILL'); } catch { /* gone */ }
  }
})();
