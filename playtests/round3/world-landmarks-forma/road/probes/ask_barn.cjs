// Asks the RUNNING game what it actually built, instead of me re-deriving it offline.
// Vineyard.ts logs its own solved layout (`[vineyard] rows ... barn @x,z · clear: ...`), and the
// barn's axis-aligned AABB is 15 x 10 m at that centre. My fence rows have to clear that box, and
// after the vineyards family's re-placement my offline derivation of their row block was stale -
// so the game's own console line is the authority, read straight off the page.
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');
const http = require('http'); const fs = require('fs'); const path = require('path');
const ROOT = '/root/orca/workspaces/wow-northshire-agentic/forma-road-markers';
const DIST = ROOT + '/dist', PORT = Number(process.env.LIVE_PORT || 4366);
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.json': 'application/json', '.wasm': 'application/wasm' };
const server = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
  fs.readFile(path.join(DIST, p), (e, b) => { if (e) { res.statusCode = 404; res.end('no'); return; }
    res.setHeader('content-type', MIME[path.extname(p)] || 'application/octet-stream'); res.end(b); }); });

(async () => {
  await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const page = await (await browser.newContext({ viewport: { width: 800, height: 600 } })).newPage();
    const lines = [];
    page.on('console', (m) => { const t = m.text(); if (/vineyard|barn|trellis|arbor/i.test(t)) lines.push(t.slice(0, 240)); });
    await page.goto(`http://127.0.0.1:${PORT}/?nosave=1&tier=full`, { waitUntil: 'networkidle', timeout: 90000 });
    for (let i = 0; i < 14; i++) {
      const ph = await page.evaluate(() => { try { return window.__WOW_DEBUG__ ? window.__WOW_DEBUG__.state().phase : null; } catch (e) { return null; } }).catch(() => null);
      if (ph === 'play') break;
      try { await page.locator('#boot-card .boot-go').first().click({ timeout: 3000 }); } catch (e) { await page.mouse.click(400, 300).catch(() => {}); }
      await page.waitForTimeout(500);
    }
    await page.waitForTimeout(4000);
    // and the barn's collider, as the physics world actually holds it
    const walls = await page.evaluate(() => {
      try {
        const w = window.__game.world;
        const list = w.WALLS || w.walls || (w.collision && w.collision.walls) || null;
        if (!Array.isArray(list)) return { found: false, keys: Object.keys(w || {}).slice(0, 30) };
        const hits = list.filter((b) => b && b.minX !== undefined && b.maxX !== undefined
          && b.maxX > 70 && b.minX < 120 && b.maxZ > 25 && b.minZ < 60)
          .map((b) => ({ x0: +b.minX.toFixed(2), x1: +b.maxX.toFixed(2), z0: +b.minZ.toFixed(2), z1: +b.maxZ.toFixed(2) }));
        return { found: true, total: list.length, nearVineyard: hits.slice(0, 8) };
      } catch (e) { return { error: String(e).slice(0, 160) }; }
    });
    console.log('vineyard/barn console lines:\n  ' + (lines.join('\n  ') || '(none)'));
    console.log('\nbarn-region colliders: ' + JSON.stringify(walls, null, 1));
  } finally { await browser.close().catch(() => {}); server.close(); }
})().catch((e) => { console.error('FAILED', e); try { server.close(); } catch (x) {} process.exit(1); });
