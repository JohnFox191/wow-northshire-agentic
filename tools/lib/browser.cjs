'use strict';
/**
 * browser.cjs — Playwright-core + CDP plumbing, exactly per .opencode/skill/cdp-visual-evidence:
 * verified SwiftShader flags, collectors installed before navigation, WebGL2 probe,
 * in-page rAF FPS sampler, CDP screencast frames to <out>/frames/ with a timestamped log,
 * and named JPEG screenshots.
 */
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');
const { mkdirp } = require('./util.cjs');

const CHROMIUM_ARGS = [
  '--no-sandbox',
  '--disable-dev-shm-usage',
  '--use-gl=angle',
  '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader',
  '--enable-webgl',
  '--ignore-gpu-blocklist',
  '--disable-features=PaintHolding',
  '--window-size=1280x720',
];

async function launchBrowser({ outDir, log = console.log, viewport = { width: 1280, height: 720 } }) {
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true, args: CHROMIUM_ARGS });
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  const session = await ctx.newCDPSession(page);
  log(`browser: chromium launched (viewport ${viewport.width}x${viewport.height})`);

  const collectors = { consoleErrors: [], consoleWarnings: [], pageErrors: [], failedRequests: [], consoleAll: [] };
  page.on('console', (m) => {
    const text = `${m.text()}`;
    if (collectors.consoleAll.length < 400) collectors.consoleAll.push({ type: m.type(), text: text.slice(0, 400) });
    if (m.type() === 'error') collectors.consoleErrors.push(text.slice(0, 800));
    else if (m.type() === 'warning') collectors.consoleWarnings.push(text.slice(0, 400));
  });
  page.on('pageerror', (e) => collectors.pageErrors.push(String(e && e.stack ? e.stack.split('\n').slice(0, 4).join(' | ') : e).slice(0, 800)));
  page.on('requestfailed', (r) => collectors.failedRequests.push(`${r.url()} :: ${(r.failure() && r.failure().errorText) || '?'}`.slice(0, 400)));
  page.on('crash', () => collectors.pageErrors.push('PAGE CRASHED (playwright crash event)'));

  return { browser, ctx, page, session, collectors };
}

/** WebGL2 sanity probe (P0 environment check). Returns {renderer, vendor, ok}. */
async function webglProbe(page) {
  return page.evaluate(() => {
    try {
      const c = document.createElement('canvas');
      const g = c.getContext('webgl2');
      if (!g) return { ok: false, renderer: null };
      const d = g.getExtension('WEBGL_debug_renderer_info');
      return {
        ok: true,
        renderer: d ? String(g.getParameter(d.UNMASKED_RENDERER_WEBGL)) : String(g.getParameter(g.RENDERER)),
        vendor: d ? String(g.getParameter(d.UNMASKED_VENDOR_WEBGL)) : null,
        maxTex: g.getParameter(g.MAX_TEXTURE_SIZE),
      };
    } catch (e) {
      return { ok: false, renderer: null, error: String(e) };
    }
  });
}

/** Installs a continuous rAF FPS sampler + slow-frame counter in the page. */
async function installFpsSampler(page, { intervalMs = 2000 } = {}) {
  return page.evaluate((iv) => {
    try {
      if (window.__fps && window.__fps.installed) return window.__fps.samples.length;
      const st = { installed: true, frames: 0, samples: [], t0: performance.now(), last: performance.now(), slow: 0, max: 0 };
      window.__fps = st;
      const loop = (now) => {
        st.frames++;
        const dt = now - st.last;
        st.last = now;
        if (dt > 140) st.slow++;
        const f = dt > 0 ? 1000 / dt : 0;
        if (f > st.max) st.max = f;
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
      const tick = () => {
        const el = (performance.now() - st.t0) / 1000;
        const fps = el > 0 ? st.frames / el : 0;
        st.samples.push({ t: Math.round(el), fps: +fps.toFixed(1), slowFrames: st.slow });
        setTimeout(tick, iv);
      };
      setTimeout(tick, iv);
      return 0;
    } catch (e) {
      return -1;
    }
  }, intervalMs);
}

async function readFps(page) {
  return page.evaluate(() => {
    try {
      const s = window.__fps;
      if (!s) return null;
      const fps = (s.samples.map((x) => x.fps).filter((x) => x > 0).sort((a, b) => a - b)) || [];
      return {
        samples: s.samples,
        frames: s.frames,
        slowFrames: s.slow,
        peak: +(s.max || 0).toFixed(1),
        median: fps.length ? fps[Math.floor(fps.length / 2)] : 0,
        min: fps.length ? fps[0] : 0,
      };
    } catch (e) {
      return null;
    }
  });
}

/**
 * Screencast recorder. Frames are written as they arrive; every frame is logged with
 * wall time + document time so the video can be encoded at the REAL capture rate.
 */
function createRecorder({ session, outDir, log, maxFrames = 1400, quality = 70, everyNthFrame = 1 }) {
  const dir = mkdirp(path.join(outDir, 'frames'));
  const logPath = path.join(outDir, 'screencast.log');
  const fsStream = fs.createWriteStream(logPath, { flags: 'a' });
  const frames = [];
  let idx = 0;
  let t0 = 0;
  let active = false;
  let capped = false;

  session.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
    try {
      if (!active) return;
      if (idx >= maxFrames) {
        if (!capped) {
          capped = true;
          log(`screencast: frame cap ${maxFrames} reached — further frames dropped`);
        }
        return;
      }
      idx++;
      const file = path.join(dir, `f${String(idx).padStart(4, '0')}.jpg`);
      try {
        fs.writeFileSync(file, Buffer.from(data, 'base64'));
      } catch (e) {
        log(`screencast: write failed ${file}: ${e.message}`);
        return;
      }
      const rec = {
        i: idx,
        file: path.relative(outDir, file),
        docT: +(metadata.timestamp).toFixed(3),
        relT: +((metadata.timestamp - t0) / 1).toFixed(3),
        wall: new Date().toISOString().slice(11, 23),
        offsetTop: metadata.offsetTop || 0,
      };
      frames.push(rec);
      fsStream.write(
        `frame ${String(idx).padStart(4, '0')} wall=${rec.wall} cdpT=${rec.docT} rel=${rec.relT}s bytes=${fs.statSync(file).size}\n`,
      );
    } finally {
      try {
        await session.send('Page.screencastFrameAck', { sessionId });
      } catch {}
    }
  });

  return {
    frames,
    dir,
    logPath,
    get capped() {
      return capped;
    },
    get active() {
      return active;
    },
    async start() {
      t0 = Date.now() / 1000;
      active = true;
      await session.send('Page.startScreencast', {
        format: 'jpeg',
        quality,
        maxWidth: 1280,
        maxHeight: 720,
        everyNthFrame,
      });
      fsStream.write(`--- screencast started ${new Date().toISOString()} everyNthFrame=${everyNthFrame} quality=${quality}\n`);
      log(`screencast: started (max ${maxFrames} frames, quality ${quality}, everyNthFrame ${everyNthFrame})`);
    },
    async stop() {
      if (!active) return;
      active = false;
      try {
        await session.send('Page.stopScreencast');
      } catch {}
      fsStream.write(`--- screencast stopped ${new Date().toISOString()} frames=${frames.length}\n`);
      try {
        fsStream.end();
      } catch {}
      const secs = (Date.now() / 1000 - t0) / 1;
      log(`screencast: stopped — ${frames.length} frames in ${secs.toFixed(1)}s (${(frames.length / Math.max(1, secs)).toFixed(2)} fps capture)`);
      return { frames: frames.length, seconds: secs };
    },
    /** capture rate estimate from actual wall clock (frames / seconds running) */
    captureFps() {
      if (frames.length < 2) return 0;
      const span = frames[frames.length - 1].docT - frames[0].docT;
      return span > 0.5 ? (frames.length - 1) / span : 0;
    },
  };
}

/** Named screenshot → <outDir>/<name>.jpg (real CDP capture, quality 90). */
async function shot(page, outDir, name, { quality = 90, log = console.log } = {}) {
  const file = path.join(outDir, name);
  mkdirp(path.dirname(file));
  await page.screenshot({ path: file, type: 'jpeg', quality });
  const size = fs.existsSync(file) ? fs.statSync(file).size : 0;
  log(`shot: ${name} (${(size / 1024).toFixed(0)} KB)`);
  return { name, file, bytes: size };
}

module.exports = { launchBrowser, webglProbe, installFpsSampler, readFps, createRecorder, shot, CHROMIUM_ARGS };
