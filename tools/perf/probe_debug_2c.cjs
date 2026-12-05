// probe_debug_2c.cjs — LOCAL debugging of the ladder's in-page probes (host: fps meaningless).
// Answers three things the ladder smoke run could not: (a) is window.__PERF_CENSUS__ callable,
// (b) who resizes the canvas backing store after we lock it, (c) what tier/renderScale the
// game actually reports at ?tier=minimal.
const { chromium } = require('playwright-core');
const URL_ = process.argv[2] || 'http://127.0.0.1:4179/';
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.addInitScript(() => {
    window.__sizeLog = [];
    const orig = window.HTMLCanvasElement.prototype; void orig;
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('PAGEERROR', String(e).slice(0, 300)));
  await page.goto(URL_ + '?tier=minimal&nosave=1', { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(4000);
  await page.mouse.click(640, 360);
  await page.waitForTimeout(1500);
  const info = await page.evaluate(() => {
    const g = window.__game; const de = g && g.renderer && g.renderer.domElement;
    let census = 'n/a';
    try { census = typeof window.__PERF_CENSUS__ + ' :: ' + (typeof window.__PERF_CENSUS__ === 'function' ? Object.keys(window.__PERF_CENSUS()).join(',') : String(window.__PERF_CENSUS__).slice(0, 60)); } catch (e) { census = 'THREW ' + String(e).slice(0, 120); }
    let infoCalls = 'n/a';
    try { infoCalls = g.renderer.info.render.calls + '/' + g.renderer.info.render.triangles; } catch (e) { infoCalls = 'THREW ' + String(e); }
    return {
      hasGame: !!g, tier: g.quality && g.quality.tier, renderScale: g.renderScale, tierLock: g.tierLock,
      deW: de && de.width, deH: de && de.height, cssW: de && de.clientWidth, innerW: window.innerWidth, innerH: window.innerHeight,
      dpr: window.devicePixelRatio, pixelRatio: g.renderer.getPixelRatio(), far: g.camera.far,
      census, infoCalls, hasDebug: typeof window.__WOW_DEBUG__,
      scripts: Array.from(document.querySelectorAll('script')).map((s) => s.getAttribute('src')),
    };
  });
  console.log('INFO', JSON.stringify(info, null, 1));
  // resize behaviour: patch setSize and re-apply our own lock, then watch for a rewrite
  const watch = await page.evaluate(async () => {
    const g = window.__game, de = g.renderer.domElement;
    const log = [];
    const proto = Object.getPrototypeOf(g.renderer);
    const orig = proto.setSize;
    proto.setSize = function (w, h, u) { log.push(['setSize', w, h, u, (new Error()).stack.split('\n').slice(1, 4).join(' | ')]); return orig.call(this, w, h, u); };
    orig.call(g.renderer, 576, 324, false);
    const t0 = de.width + 'x' + de.height;
    await new Promise((r) => setTimeout(r, 3000));
    const t1 = de.width + 'x' + de.height;
    proto.setSize = orig;
    return { immediatelyAfter: t0, after3s: t1, log: log.slice(0, 6) };
  });
  console.log('RESIZE', JSON.stringify(watch, null, 1).slice(0, 1800));
  await ctx.close(); await browser.close();
})().catch((e) => { console.log('FATAL', String(e)); process.exit(1); });
