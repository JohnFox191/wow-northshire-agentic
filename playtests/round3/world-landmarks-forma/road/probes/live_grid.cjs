// LIVE ctx.y GRID SAMPLER (host Chromium, closed in a finally block; a tooling probe, not
// lane evidence). ctx.y is the live struct-carried surface and the only grounding truth, so
// where an offline heightfield number disagrees, this is what decides placement.
// Usage: node live_grid.cjs <centreX> <centreZ> [<half=3>] [<step=0.5>]
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');
const http = require('http'); const fs = require('fs'); const path = require('path');
const ROOT = '/root/orca/workspaces/wow-northshire-agentic/forma-road-markers';
const DIST = ROOT + '/dist', PORT = Number(process.env.LIVE_PORT || 4322);
const CX = Number(process.argv[2]), CZ = Number(process.argv[3]);
const HALF = Number(process.argv[4] || 3), STEP = Number(process.argv[5] || 0.5);
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json', '.wasm': 'application/wasm' };
const server = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
  fs.readFile(path.join(DIST, p), (e, b) => { if (e) { res.statusCode = 404; res.end('no'); return; }
    res.setHeader('content-type', MIME[path.extname(p)] || 'application/octet-stream'); res.end(b); }); });

(async () => {
  await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const page = await (await browser.newContext({ viewport: { width: 800, height: 600 } })).newPage();
    await page.goto(`http://127.0.0.1:${PORT}/?nosave=1&tier=minimal`, { waitUntil: 'networkidle', timeout: 90000 });
    for (let i = 0; i < 12; i++) {
      const ph = await page.evaluate(() => { try { return window.__WOW_DEBUG__ ? window.__WOW_DEBUG__.state().phase : null; } catch (e) { return null; } }).catch(() => null);
      if (ph === 'play') break;
      try { await page.locator('#boot-card .boot-go').first().click({ timeout: 3000 }); } catch (e) { await page.mouse.click(400, 300).catch(() => {}); }
      await page.waitForTimeout(500);
    }
    await page.waitForTimeout(2500);
    const out = await page.evaluate((a) => {
      const [cx, cz, half, step] = a;
      const ctx = window.__game.world.ctx;
      const xs = []; for (let x = cx - half; x <= cx + half + 1e-9; x += step) xs.push(+x.toFixed(2));
      const zs = []; for (let z = cz - half; z <= cz + half + 1e-9; z += step) zs.push(+z.toFixed(2));
      const rowsM = zs.map((z) => xs.map((x) => +ctx.y(x, z).toFixed(3)));
      // the same points on the bare heightfield, to show exactly what the structures add
      let bare = null; try { bare = zs.map((z) => xs.map((x) => +ctx.hf.heightAt(x, z).toFixed(3))); } catch (e) { bare = String(e); }
      return { xs, zs, rowsM, bare };
    }, [CX, CZ, HALF, STEP]);
    console.log(`live ctx.y around (${CX},${CZ}) +-${HALF} m at ${STEP} m  (columns are x)`);
    console.log('   z      ' + out.xs.map((x) => String(x).padStart(7)).join(''));
    out.zs.forEach((z, i) => console.log(String(z).padStart(6) + '   ' + out.rowsM[i].map((v) => String(v).padStart(7)).join('')));
    if (Array.isArray(out.bare)) {
      console.log('\nheightfield-only (ctx.hf) at the same points:');
      out.zs.forEach((z, i) => console.log(String(z).padStart(6) + '   ' + out.bare[i].map((v) => String(v).padStart(7)).join('')));
      const d = out.rowsM.flatMap((r, i) => r.map((v, j) => +(v - out.bare[i][j]).toFixed(3)));
      const mx = Math.max(...d.map(Math.abs));
      console.log(`\nstruct lift at these points: min ${Math.min(...d).toFixed(3)} max ${Math.max(...d).toFixed(3)} max|.| ${mx.toFixed(3)} m`);
    } else console.log('\nctx.hf.heightAt not reachable:', out.bare);
  } finally { await browser.close().catch(() => {}); server.close(); }
})().catch((e) => { console.error('FAILED', e); try { server.close(); } catch (x) {} process.exit(1); });
