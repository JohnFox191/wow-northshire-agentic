// quick boot diagnostic: does the page expose __northshire/__game, and what errors appear?
// usage: node boot_diag.cjs [URL]   ·  env DIST=<dist dir> PORT=<port> serves that dir itself
const fs = require('fs'), path = require('path'), http = require('http');
const { launch, VP } = require('./lib.cjs');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary' };
async function ownServer(dir, port) {
  const srv = http.createServer((req, res) => {
    let u = decodeURIComponent((req.url || '/').split('?')[0]);
    if (u === '/' || u === '') u = '/index.html';
    const file = path.join(dir, path.normalize(u).replace(/^(\.\.[/\\])+/, ''));
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); res.end('nope'); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(fs.readFileSync(file));
  });
  await new Promise((r, j) => { srv.once('error', j); srv.listen(port, '127.0.0.1', r); });
  return srv;
}
(async () => {
  let srv = null, url = process.argv[2] || 'http://127.0.0.1:4711/';
  if (process.env.DIST) { srv = await ownServer(process.env.DIST, +(process.env.PORT || 4711)); url = `http://127.0.0.1:${process.env.PORT || 4711}/`; }
  const b = await launch();
  const ctx = await b.newContext({ viewport: { width: VP.width, height: VP.height } });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push('pageerror: ' + String(e)));
  p.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  p.on('requestfailed', (r) => errs.push('reqfail: ' + r.url()));
  p.on('response', (r) => { if (r.status() >= 400) errs.push('http ' + r.status() + ' ' + r.url()); });
  await p.goto(url, { waitUntil: 'networkidle', timeout: 90000 });
  await p.waitForTimeout(3500);
  await p.mouse.click(640, 360);
  await p.waitForTimeout(2500);
  const info = await p.evaluate(() => ({
    northshire: (window).__northshire || null,
    game: !!(window).__game,
    renderer: !!((window).__game && (window).__game.renderer),
    tier: (window).__game && (window).__game.quality,
    census: (window).__PERF_CENSUS__ ? (window).__PERF_CENSUS__() : null,
    lod: (window).__DRAW_BUDGET__ ? (window).__DRAW_BUDGET__() : null,
    scripts: Array.from(document.querySelectorAll('script[src]')).map((s) => s.getAttribute('src')),
  }));
  console.log(JSON.stringify({ url, info, errs: errs.slice(0, 12) }, null, 1).slice(0, 4000));
  await b.close();
  if (srv) srv.close();
})().catch((e) => { console.error(String(e && e.stack || e)); process.exit(1); });
