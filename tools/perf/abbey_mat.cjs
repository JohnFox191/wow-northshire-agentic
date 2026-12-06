// abbey_mat.cjs — material-class census AT the Abbey pose: calls + projected fill per
// {transparent | alphaTest | opaque} × {1|2-sided} × top-level system. Answers Phase-2:
// which MATERIAL CLASSES own the draw calls and which own the overdraw.
//   DIST=dist PORT=4793 node tools/perf/abbey_mat.cjs
const { chromium } = require('playwright-core');
const fs = require('fs'), path = require('path'), http = require('http');
const DIST = path.resolve(process.env.DIST || 'dist'), PORT = +(process.env.PORT || 4793);
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' };
(async () => {
  const srv = http.createServer((rq, rs) => {
    let u = decodeURIComponent((rq.url || '/').split('?')[0]); if (u === '/') u = '/index.html';
    const f = path.join(DIST, path.normalize(u).replace(/^(\.\.[/\\])+/, ''));
    if (!f.startsWith(DIST) || !fs.existsSync(f)) { rs.writeHead(404); rs.end(); return; }
    rs.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); rs.end(fs.readFileSync(f));
  });
  await new Promise(r => srv.listen(PORT, '127.0.0.1', r));
  const b = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const p = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
    await p.goto(`http://127.0.0.1:${PORT}/?tier=low&scale=0.65`, { waitUntil: 'networkidle' });
    await p.waitForTimeout(3000); await p.mouse.click(640, 360); await p.waitForTimeout(1000);
    await p.evaluate(() => { window.__WOW_DEBUG__.teleport(0, 34); window.__WOW_DEBUG__.aimAt(0, -6); });
    await p.waitForTimeout(6000);
    const r = await p.evaluate(() => {
      const g = window.__game, cam = g.camera, de = g.renderer.domElement;
      const W = de.width, H = de.height, fb = W * H, tanHalf = Math.tan((cam.fov * Math.PI / 180) / 2);
      g.scene.updateMatrixWorld(true);
      const V = cam.matrixWorldInverse.elements, P = cam.projectionMatrix.elements;
      const mul = (m, q) => [m[0]*q[0]+m[4]*q[1]+m[8]*q[2]+m[12]*q[3], m[1]*q[0]+m[5]*q[1]+m[9]*q[2]+m[13]*q[3],
                             m[2]*q[0]+m[6]*q[1]+m[10]*q[2]+m[14]*q[3], m[3]*q[0]+m[7]*q[1]+m[11]*q[2]+m[15]*q[3]];
      const area = (e, rad) => {
        const cw = P[3]*e[0]+P[7]*e[1]+P[11]*e[2]+P[15]*e[3]; if (cw <= 0) return 0;
        const nx = (P[0]*e[0]+P[4]*e[1]+P[8]*e[2]+P[12]*e[3])/cw, ny = (P[1]*e[0]+P[5]*e[1]+P[9]*e[2]+P[13]*e[3])/cw;
        if (nx < -1.35 || nx > 1.35 || ny < -1.35 || ny > 1.35) return 0;
        const d = Math.max(0.02, -e[2]); const rpx = (rad/(d*tanHalf))*(H/2);
        let a = Math.PI*rpx*rpx; return (!isFinite(a) || a < 0) ? 0 : Math.min(a, fb);
      };
      const groups = {}; const matCount = new Map();
      const system = (o) => { let n = o, guard = 0; while (n.parent && guard++ < 12) { if ((n.name||'').match(/dressing|terrain|abbey|river|vineyard|mine|sky|roads|formaprops|props|hero|winding|spoil/i)) return n.name.toLowerCase(); n = n.parent; } return (o.name||'other').slice(0,14); };
      const walk = (o) => {
        if (o.visible === false) return;
        if ((o.isMesh || o.isInstancedMesh) && o.geometry && o.material) {
          const geo = o.geometry; if (!geo.boundingSphere) { try { geo.computeBoundingSphere(); } catch {} }
          const bs = geo.boundingSphere;
          const m = Array.isArray(o.material) ? o.material[0] : o.material;
          if (bs && m) {
            matCount.set(m, (matCount.get(m) || 0) + 1);
            const cls = (m.transparent ? 'TRANSPARENT' : (m.alphaTest > 0 ? 'alphaTest' : 'opaque')) +
                        '/' + (m.side === 2 ? '2side' : '1side');
            const key = cls + ' :: ' + system(o);
            const cnt = o.isInstancedMesh ? Math.min(o.count, 60) : 1;
            let cov = 0;
            const mv = o.matrixWorld.elements;
            const e = mul(V, mul(mv, [bs.center.x, bs.center.y, bs.center.z, 1]));
            cov = area(e, bs.radius) * (o.isInstancedMesh ? Math.min(cnt, 24) : 1);
            const gg = groups[key] || (groups[key] = { calls: 0, layers: 0, tris: 0 });
            gg.calls++; gg.layers += cov / fb;
            gg.tris += (geo.index ? geo.index.count / 3 : geo.attributes.position.count / 3) * (o.isInstancedMesh ? o.count : 1);
          }
        }
        for (const c of o.children) walk(c);
      };
      walk(g.scene);
      const mats = [];
      for (const [m, n] of matCount) if (n >= 3) mats.push({ mat: m.name || m.type, n, transparent: !!m.transparent, alphaTest: +(m.alphaTest||0).toFixed(2), side: m.side });
      mats.sort((a, b2) => b2.n - a.n);
      return { groups, mats: mats.slice(0, 18), calls: g.renderer.info.render.calls, tris: g.renderer.info.render.triangles };
    });
    console.log('calls=' + r.calls + ' tris=' + r.tris);
    const rows = Object.entries(r.groups).map(([k, v]) => [k, v.calls, +v.layers.toFixed(2), v.tris]).sort((a, b2) => b2[2] - a[2]);
    for (const [k, c, l, t] of rows) if (c > 1 || l > 0.05) console.log(`${k.padEnd(38)} calls=${String(c).padStart(4)} layers=${String(l).padStart(6)} tris=${t}`);
    console.log('--- materials with >=3 submitted objects ---');
    for (const m of r.mats) console.log(`  ${m.mat} ×${m.n} transparent=${m.transparent} alphaTest=${m.alphaTest} side=${m.side}`);
    await b.close();
  } finally { try { await b.close(); } catch {} srv.close(); }
})().catch((e) => { console.log('FATAL ' + e); process.exit(1); });
