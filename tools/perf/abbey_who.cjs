#!/usr/bin/env node
// abbey_who.cjs — one-shot cost attribution: per-MESH triangle census with the full
// ancestor path, sorted by triangles-in-the-scene (geometry tris x instance count).
// Scene-total (frustum-independent) — the frustum-aware number is abbey_gate.cjs's
// lastFrameTris + coverage, so this file answers only "WHO owns the geometry".
//   node tools/perf/abbey_who.cjs <URL>
// env: POSE_X POSE_Z LOOK_X LOOK_Z  (default the abbey_exterior hero pose), TIER
const { launch, VP } = require('./lib.cjs');
const fs = require('fs'), path = require('path'), http = require('http');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary' };
async function ownServer(dir, port) {
  const root = path.resolve(dir);
  const srv = http.createServer((req, res) => {
    let u = decodeURIComponent((req.url || '/').split('?')[0]);
    if (u === '/' || u === '') u = '/index.html';
    const file = path.join(root, path.normalize(u).replace(/^(\.\.[/\\])+/, ''));
    if (!file.startsWith(root) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); res.end('nope'); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(fs.readFileSync(file));
  });
  await new Promise((r, j) => { srv.once('error', j); srv.listen(port, '127.0.0.1', r); });
  return srv;
}
const X = parseFloat(process.env.POSE_X || '0'), Z = parseFloat(process.env.POSE_Z || '34');
const LX = parseFloat(process.env.LOOK_X || '0'), LZ = parseFloat(process.env.LOOK_Z || '-6');
const TIER = process.env.TIER || 'low';
(async () => {
  const b = await launch();
  const ctx = await b.newContext({ viewport: { width: VP.width, height: VP.height } });
  await ctx.addInitScript(() => {
    window.__who = (topN) => {
      const g = window.__game; if (!g) return null;
      const rows = [];
      const pathOf = (o) => { const p = []; let c = o; while (c) { p.unshift(c.name || (c.isInstancedMesh ? 'IM' : c.type)); c = c.parent; } return p.join('/'); };
      g.scene.traverse((o) => {
        if (!(o.isMesh || o.isInstancedMesh || o.isPoints)) return;
        const geo = o.geometry; if (!geo) return;
        const idx = geo.getIndex(), pos = geo.getAttribute('position');
        const t = idx ? idx.count / 3 : (pos ? pos.count / 3 : 0);
        const cnt = o.isInstancedMesh ? o.count : 1;
        const mat = Array.isArray(o.material) ? o.material[0] : o.material;
        rows.push({ path: pathOf(o), tris: Math.round(t), inst: cnt, trix: Math.round(t * cnt),
          visible: o.visible !== false, culled: o.frustumCulled !== false,
          mat: (mat && (mat.name || mat.type)) || '', side: mat ? mat.side : null,
          transparent: mat ? !!mat.transparent : null, alphaTest: mat ? mat.alphaTest : null });
      });
      rows.sort((a, b) => b.trix - a.trix);
      return { rows: rows.slice(0, topN || 40), total: rows.reduce((a, b) => a + b.trix, 0), meshes: rows.length };
    };
  });
  const p = await ctx.newPage();
  let srv = null;
  let base = process.argv[2] || 'http://127.0.0.1:4611/';
  if (process.env.DIST) { srv = await ownServer(process.env.DIST, +(process.env.PORT || 4741)); base = `http://127.0.0.1:${process.env.PORT || 4741}/`; }
  await p.goto(base + (base.includes('?') ? '&' : '?') + 'tier=' + TIER, { waitUntil: 'networkidle', timeout: 90000 });
  await p.waitForTimeout(3000); await p.mouse.click(640, 360); await p.waitForTimeout(800);
  await p.evaluate(([x, z]) => window.__WOW_DEBUG__.teleport(x, z), [X, Z]);
  await p.evaluate(([x, z]) => window.__WOW_DEBUG__.aimAt(x, z), [LX, LZ]);
  await p.waitForTimeout(2500);
  const r = await p.evaluate((n) => window.__who(n), +(process.env.TOPN || 45));
  console.log(`scene tris (geometry tris x instances, all visible): ${r.total} · drawable objects: ${r.meshes} · tier=${TIER}`);
  console.log(['tris_x', 'tris', 'inst', 'frustumCull', 'side', 'alphaTest', 'path'].join('\t'));
  for (const x of r.rows) console.log([x.trix, x.tris, x.inst, x.culled ? 'yes' : 'NO', x.side, x.alphaTest, x.path].join('\t'));
  await b.close();
  if (srv) srv.close();
})().catch((e) => { console.error(String(e && e.stack || e)); process.exit(1); });
