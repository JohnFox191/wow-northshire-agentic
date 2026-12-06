'use strict';
/**
 * UI LANE `ui-hud-map-polish` — the moving evidence for what this lane changed. Screenshots
 * can show a panel; only motion shows that a control is WIRED: a tooltip arriving beside the
 * cursor, the render buffer jumping 512x288 -> 1280x720 when the Options window changes tier,
 * a zoomable hand-painted zone map, and the paper-doll sheet opening on C.
 *
 * Recipe is the `cdp-visual-evidence` skill: real CDP input, CDP screencast, ffmpeg encode,
 * contact sheet, telemetry. Nothing is composited or faked.
 *
 *   PORT=4691 node playtests/round3/ui-hud-map-polish/video/drive_ui_lane_video.cjs
 *
 * Refuses to measure unless the bundle named in the SERVED html equals the built one.
 */
const fs = require('fs');
const path = require('path');
const { execSync, spawn } = require('child_process');
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');

const ROOT = path.resolve(__dirname, '../../../../');
const OUT = path.resolve(__dirname);
const FRAMES = path.join(OUT, 'frames');
const PORT = Number(process.env.PORT || 4691);
const URL = `http://127.0.0.1:${PORT}/?headless=1&nosave=1`;
const wait = (p, ms) => p.waitForTimeout(ms);

(async () => {
  fs.rmSync(FRAMES, { recursive: true, force: true });
  fs.mkdirSync(FRAMES, { recursive: true });

  const builtHtml = fs.readFileSync(path.join(ROOT, 'dist/index.html'), 'utf8');
  const want = /assets\/(index-[A-Za-z0-9_-]+\.js)/.exec(builtHtml)[1];
  const srv = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1', '--directory', 'dist'],
    { cwd: ROOT, stdio: 'ignore' });

  const consoleErrors = [], pageErrors = [], failedRequests = [];
  let browser, session, frames = [], shots = [];
  const t0 = Date.now();

  try {
    await new Promise((r) => setTimeout(r, 1500));
    const served = /assets\/(index-[A-Za-z0-9_-]+\.js)/
      .exec(execSync(`curl -s http://127.0.0.1:${PORT}/`, { encoding: 'utf8' }))[1];
    if (served !== want) throw new Error(`served bundle ${served} != built ${want} — refusing to measure a stranger's build`);

    browser = await chromium.launch({
      executablePath: '/usr/bin/chromium', headless: true,
      args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--window-size=1280,720'],
    });
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    page.setDefaultTimeout(40000);
    page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
    page.on('pageerror', (e) => pageErrors.push(String(e)));
    page.on('requestfailed', (r) => failedRequests.push(`${r.url()} :: ${r.failure()?.errorText}`));

    await page.goto(URL, { waitUntil: 'load' });
    await page.waitForFunction(() => !!window.__WOW_DEBUG__, null, { timeout: 60000 });

    const gl = await page.evaluate(() => {
      const c = document.createElement('canvas'); const g = c.getContext('webgl2');
      if (!g) return null;
      const d = g.getExtension('WEBGL_debug_renderer_info');
      return d ? g.getParameter(d.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER);
    });
    if (!gl) throw new Error('WebGL2 unavailable — P0 environment failure');

    await page.evaluate(() => {
      window.__fps = { frames: 0, samples: [], t0: performance.now() };
      const loop = () => { window.__fps.frames++; requestAnimationFrame(loop); };
      requestAnimationFrame(loop);
      const tick = () => { const f = window.__fps, el = (performance.now() - f.t0) / 1000;
        f.samples.push({ t: Math.round(el), fps: +(f.frames / el).toFixed(1) }); setTimeout(tick, 2000); };
      setTimeout(tick, 2000);
    });

    await page.click('#boot-card .boot-go');
    await wait(page, 3500);
    // real loot in the real bag so the tooltip has something true to say
    await page.evaluate(() => window.__WOW_DEBUG__.gm.addBag('militia_shortsword'));
    await wait(page, 800);

    session = await ctx.newCDPSession(page);
    let fIdx = 0;
    session.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
      const f = path.join(FRAMES, `f${String(++fIdx).padStart(4, '0')}.jpg`);
      fs.writeFileSync(f, Buffer.from(data, 'base64'));
      frames.push({ file: f, t: metadata.timestamp });
      try { await session.send('Page.screencastFrameAck', { sessionId }); } catch { /* gone */ }
    });
    await session.send('Page.startScreencast', { format: 'jpeg', quality: 72, maxWidth: 1280, maxHeight: 720, everyNthFrame: 1 });

    const shot = async (name) => {
      const p = path.join(OUT, `${String(shots.length + 1).padStart(2, '0')}_${name}.jpg`);
      await page.screenshot({ path: p, type: 'jpeg', quality: 90 });
      shots.push(path.relative(ROOT, p));
    };
    const hover = async (sel) => {
      const box = await page.evaluate((s) => { const e = document.querySelector(s); if (!e) return null;
        const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, sel);
      if (box) { await page.mouse.move(box.x, box.y); await wait(page, 1100); }
      return box;
    };
    const gov = () => page.evaluate(() => {
      const c = document.querySelector('canvas');
      const s = window.__WOW_DEBUG__.state();
      return { buf: c ? `${c.width}x${c.height}` : '?', auto: s.combat.autoAttack };
    });

    // ---- 1 the HUD as the lane found it
    await wait(page, 1800); await shot('hud_world');

    // ---- 2 tooltips, the two defects this lane closed, with a real cursor
    await hover('#bag-bar .bag-slot'); await shot('tooltip_item');
    await hover('#action-bars .slot[data-ability]'); await shot('tooltip_ability');
    await page.mouse.move(640, 360); await wait(page, 900);

    // ---- 3 the Options window: Controls, then Graphics driving the LIVE governor
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.getElementById('esc-menu').classList.contains('hidden'), null, { timeout: 10000 });
    await wait(page, 1200); await shot('esc_controls');
    await page.locator('#esc-menu button', { hasText: 'Graphics' }).first().click();
    await wait(page, 1500); const gMin0 = await gov(); await shot('esc_graphics_minimal');
    await page.locator('#esc-menu button', { hasText: 'Full' }).first().click();
    await wait(page, 3000); const gFull = await gov(); await shot('esc_graphics_full');
    await page.locator('#esc-menu button', { hasText: 'Minimal' }).first().click();
    await wait(page, 2500); const gMin1 = await gov(); await shot('esc_graphics_back_to_minimal');
    await page.keyboard.press('Escape'); await wait(page, 1000);

    // ---- 4 the hand-painted zone map, and its zoom actually zooms
    await page.keyboard.press('m');
    await page.waitForFunction(() => !document.getElementById('bigmap').classList.contains('hidden'), null, { timeout: 10000 });
    await wait(page, 2000); await shot('zone_map');
    await page.click('#bigmap-zoom-in');
    await wait(page, 900); await page.click('#bigmap-zoom-in');
    await wait(page, 1800); await shot('zone_map_zoomed');
    await page.keyboard.press('m'); await wait(page, 900);

    // ---- 5 the minimap with the Classic icon set (crop is taken from the element's own rect)
    const mmRect = await page.evaluate(() => { const w = document.getElementById('minimap-wrap');
      if (!w) return null; const r = w.getBoundingClientRect();
      return { x: Math.max(0, r.x - 22), y: Math.max(0, r.y - 22), width: r.width + 44, height: r.height + 44 }; });
    if (mmRect) { await page.screenshot({ path: path.join(OUT, `${String(shots.length + 1).padStart(2, '0')}_minimap.jpg`),
      type: 'jpeg', quality: 90, clip: mmRect }); shots.push(path.relative(ROOT, path.join(OUT, `${String(shots.length + 1).padStart(2, '0')}_minimap.jpg`))); }
    await wait(page, 900);

    // ---- 6 the paper-doll sheet
    await page.keyboard.press('c');
    await page.waitForFunction(() => { const e = document.getElementById('character-panel');
      return !!e && !e.classList.contains('hidden'); }, null, { timeout: 10000 });
    await wait(page, 2200); await shot('character_sheet');
    await page.keyboard.press('c'); await wait(page, 1200);

    await session.send('Page.stopScreencast');
    const fpsSamples = await page.evaluate(() => window.__fps.samples);
    const runSeconds = (Date.now() - t0) / 1000;
    const load = fs.readFileSync('/proc/loadavg', 'utf8').trim().split(' ').slice(0, 3).join(' ');

    // Real capture rate, for the encode. CDP's metadata.timestamp is ALREADY in seconds —
    // dividing it once more made this print span=0.0s and silently clamp the rate to 20, which
    // would have played a 35 s recording back in 10 s. The frame files' own mtimes are the
    // trustworthy clock: they are stamped when the frame actually arrived.
    const mt = frames.map((f) => fs.statSync(f.file).mtimeMs);
    const span = frames.length > 1 ? (mt[mt.length - 1] - mt[0]) / 1000 : runSeconds;
    const capFps = Math.max(4, Math.min(20, Math.round(frames.length / Math.max(1, span))));

    fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify({
      webglRenderer: gl, servedBundle: served, builtBundle: want, url: URL,
      fpsSamples, consoleErrors, pageErrors, failedRequests,
      framesCaptured: frames.length, runSeconds: +runSeconds.toFixed(1), captureFps: capFps,
      governor: { beforeGraphicsPage: gMin0, afterFull: gFull, backToMinimal: gMin1 },
      hostLoadavgAtMeasure: load, stampedUtc: new Date().toISOString(),
      buildCommit: execSync('git rev-parse HEAD', { cwd: ROOT, encoding: 'utf8' }).trim(),
      shots,
    }, null, 2));
    console.log(`bundle=${want} frames=${frames.length} span=${span.toFixed(1)}s captureFps=${capFps} loadavg=${load}`);
    console.log(`governor: ${JSON.stringify(gMin0)} -> Full ${JSON.stringify(gFull)} -> Minimal ${JSON.stringify(gMin1)}`);
    console.log(`errors: console=${consoleErrors.length} page=${pageErrors.length} requests=${failedRequests.length}`);
    if (consoleErrors.length || pageErrors.length) throw new Error('errors during the recorded run — see telemetry.json');
  } finally {
    if (session) { try { await session.send('Page.stopScreencast'); } catch { /* already stopped */ } }
    if (browser) await browser.close();
    try { process.kill(srv.pid, 'SIGKILL'); } catch { /* gone */ }
  }
})();
