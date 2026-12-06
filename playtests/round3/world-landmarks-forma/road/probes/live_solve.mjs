import { createRequire } from 'node:module';
import { writeFileSync, unlinkSync, readFileSync, existsSync, readdirSync, readFile } from 'fs';
import http from 'http'; import path from 'path';
// LIVE-SURFACE RE-SOLVER for the two rows the live audit refused (forma-road-markers).
// Why this exists: ctx.y is the live, struct-carried surface - the ONLY grounding truth -
// so a site chosen on offline heightfield maths can still straddle a deck edge (row 4
// measured 1.274 m of live relief across a 1.02 x 1.16 m board) or be taken over by a
// family merged after it was placed (row 15 vs Vineyards:defias_raid_camp, -2.67 m).
//
// Analytic rules (roads, water, occupancy) are evaluated node-side from the game's own
// Terrain/layout modules; RELIEF is evaluated in the page against the live ctx.y, in one
// batched evaluate. Candidates are ranked by displacement from the refused site.
const ROOT = '/root/orca/workspaces/wow-northshire-agentic/forma-road-markers';
const DIST = ROOT + '/dist', PORT = Number(process.env.LIVE_PORT || 4326);
const nodeRequire = createRequire(ROOT + '/package.json');
const require = nodeRequire;   // .mjs has no global require; the esbuild + playwright lookups below need one
const { build } = nodeRequire('esbuild');
const { chromium } = nodeRequire('/usr/local/lib/node_modules/playwright-core');

const entry = '/tmp/opencode/roadprobe/_ls.mjs', bundle = '/tmp/opencode/roadprobe/bls.mjs';
writeFileSync(entry, `
export { groundHeight, riverHalf, riverDist } from '${ROOT}/src/world/Terrain.ts';
export { waterY } from '${ROOT}/src/world/River.ts';
export { ROADS, LANDMARKS, ABBEY } from '${ROOT}/src/data/layout.ts';
`);
const boot = await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: bundle, logLevel: 'error' });
void boot; unlinkSync(entry);
const M = await import('file://' + bundle);

const boxOf = (abs) => { const buf = readFileSync(abs); const jl = buf.readUInt32LE(12);
  const j = JSON.parse(buf.slice(20, 20 + jl).toString('utf8'));
  const accs = (j.meshes || []).flatMap((mm) => mm.primitives.map((pr) => j.accessors[pr.attributes.POSITION])).filter((a) => a && a.min);
  const mn = [0, 1, 2].map((k) => Math.min(...accs.map((a) => a.min[k])));
  const mx = [0, 1, 2].map((k) => Math.max(...accs.map((a) => a.max[k])));
  return { hx: (mx[0] - mn[0]) / 2, hz: (mx[2] - mn[2]) / 2, circR: Math.max(Math.hypot(mx[0], mx[2]), Math.hypot(mn[0], mn[2])) }; };
const cache = {}; const boxCached = (a) => cache[a] || (cache[a] = boxOf(a));

// ---- all standing props (42 landmark rows + FormaProps + procedural anchors) -----
const rowRe = /url: '([^']+)',\s*x: ([^,]+),\s*z: ([^,]+),\s*rotY: ([^,]+),\s*y: (?:'ground'|[A-Z_]+[A-Z_.]*),\s*minTier: '(\w+)',/g;
const constsOf = (txt) => { const env = { Math, HALF_PI: Math.PI / 2 };
  for (const m of txt.matchAll(/^\s*const ([A-Za-z_$][\w$]*) = (\{[^};]*\}|[-\d.]+|Math[^;\n]*)\s*;?$/gm)) {
    try { env[m[1]] = Function('Math', 'return (' + m[2] + ')')(Math); } catch (e) { /* unusable */ } }
  return env; };
const evalNum = (e, env) => { try { return Number(Function(...Object.keys(env), 'return (' + e + ')')(...Object.values(env))); } catch (x) { return NaN; } };
const DIR = { AbbeyYard: 'abbey-yard', MineProps: 'mine', Vineyards: 'vineyards', RoadMarkers: 'road' };
const OCC = [];
for (const f of readdirSync(ROOT + '/src/world/landmarks').filter((x) => /\.ts$/.test(x) && x !== 'PropTable.ts' && x !== 'index.ts')) {
  const fam = f.replace('.ts', ''), src = readFileSync(ROOT + `/src/world/landmarks/${f}`, 'utf8'), env = constsOf(src);
  rowRe.lastIndex = 0; let m;
  while ((m = rowRe.exec(src))) {
    const x = evalNum(m[2], env), z = evalNum(m[3], env); if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
    const abs = ROOT + `/public/models/landmarks/${DIR[fam] || fam}/${m[1]}.glb`;
    if (!existsSync(abs)) continue;
    OCC.push({ who: `${fam}:${m[1]}`, fam, url: m[1], x, z, box: boxCached(abs) });
  }
}
const fpSrc = readFileSync(ROOT + '/src/world/FormaProps.ts', 'utf8');
const fpEnv = constsOf(fpSrc); const fpRe = /url: '([^']+)',\s*x: ([^,]+),\s*z: ([^,]+)/g; let fm;
const KV = { 'F.x + 6.0': 6, 'F.z + 4.0': 4 }; void KV;
while ((fm = fpRe.exec(fpSrc))) {
  const x = evalNum(fm[2], fpEnv), z = evalNum(fm[3], fpEnv);
  const abs = ROOT + '/public/models/' + fm[1] + '.glb';
  if (Number.isFinite(x) && Number.isFinite(z) && existsSync(abs)) OCC.push({ who: 'FormaProps:' + fm[1], fam: 'FormaProps', url: fm[1], x, z, box: boxCached(abs) });
}
const L = M.LANDMARKS;
for (const [n, x, z, r] of [['footbridgeW', 40, -6, 6.5], ['footbridgeE', 16, 86, 6.5], ['abbeyGate', M.ABBEY.gate.x, M.ABBEY.gate.z, 3], ['spawn', L.spawn.pos.x, L.spawn.pos.z, 2], ['waygate', 12, 91, 4.2]])
  OCC.push({ who: 'procedural:' + n, fam: 'procedural', url: n, x, z, box: { hx: r, hz: r, circR: r } });
console.log(`standing props loaded: ${OCC.length}`);

const segDist = (px, pz, ax, az, bx, bz) => { const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0; return Math.hypot(px - (ax + t * dx), pz - (az + t * dz)); };
const samples = (x, z, rotY, box) => { const c = Math.cos(rotY), s = Math.sin(rotY), out = [];
  for (const t of [-1, -0.5, 0, 0.5, 1]) for (const e of [-1, 0, 1]) out.push([+(x + c * t * box.hx + s * e * box.hz).toFixed(3), +(z - s * t * box.hx + c * e * box.hz).toFixed(3)]);
  return out; };
const roadMargin = (pts) => { let w = Infinity, who = '';
  for (const rd of M.ROADS) { const need = rd.width / 2 + 3.25;
    for (const [px, pz] of pts) { let d = Infinity; for (let k = 0; k < rd.pts.length - 1; k++) d = Math.min(d, segDist(px, pz, rd.pts[k][0], rd.pts[k][1], rd.pts[k + 1][0], rd.pts[k + 1][1]));
      const g2 = d - need; if (g2 < w) { w = g2; who = rd.name; } } } return { m: w, who }; };
const waterMargin = (pts) => { let w = Infinity; for (const [px, pz] of pts) w = Math.min(w, M.riverDist(px, pz) - M.riverHalf(pz)); return w; };
const occMargin = (pts, selfKey) => { let w = Infinity, who = '';
  for (const o of OCC) { if (`${o.fam}|${o.url}|${o.x}|${o.z}` === selfKey) continue;
    for (const [px, pz] of pts) { const d = Math.hypot(px - o.x, pz - o.z) - o.box.circR - 0.7; if (d < w) { w = d; who = o.who; } } }
  return { m: w, who }; };

const NEED = [
  { n: 4, fam: 'RoadMarkers', url: 'signpost_single', x: 21.55, z: -3.6, rotY: -0.870, lim: 0.14, win: 7, step: 0.25,
    why: 'live ctx.y relief 1.274 m: the SW corner straddles a deck edge at x~20.5 (live 1.45 vs ground 0.19)' },
  { n: 15, fam: 'RoadMarkers', url: 'field_fence', x: 102.23, z: 50.35, rotY: -0.278, lim: 0.20, win: 8, step: 0.25,
    why: 'Vineyards:defias_raid_camp merged at (104.0,51.5) after this row was placed: -2.67 m' },
];
const cands = [];
for (const r of NEED) {
  r.box = boxCached(ROOT + `/public/models/landmarks/road/${r.url}.glb`);
  for (let dx = -r.win; dx <= r.win + 1e-9; dx += r.step) for (let dz = -r.win; dz <= r.win + 1e-9; dz += r.step) {
    const x = +(r.x + dx).toFixed(2), z = +(r.z + dz).toFixed(2);
    const pts = samples(x, z, r.rotY, r.box);
    const selfKey = `${r.fam}|${r.url}|${r.x}|${r.z}`;
    const rm = roadMargin(pts), wm = waterMargin(pts), om = occMargin(pts, selfKey);
    if (rm.m < 0.25 || wm < 1.2 || om.m < 0) continue;
    const gh = pts.map(([px, pz]) => M.groundHeight(px, pz));
    if (Math.max(...gh) - Math.min(...gh) > r.lim) continue; // bare-ground relief first
    const sib = OCC.filter((o) => o.fam === 'RoadMarkers' && `${o.fam}|${o.url}|${o.x}|${o.z}` !== selfKey).map((o) => ({ w: Math.min(...pts.map(([px, pz]) => Math.hypot(px - o.x, pz - o.z) - o.box.circR - 0.7)), who: o.url })).sort((a, b) => a.w - b.w)[0];
    if (sib && sib.w < 0) continue;
    cands.push({ n: r.n, x, z, d: Math.hypot(dx, dz), gh, groundRelief: +(Math.max(...gh) - Math.min(...gh)).toFixed(3), sib: sib ? +sib.w.toFixed(2) : null, sibWho: sib ? sib.who : '', road: +rm.m.toFixed(2), roadWho: rm.who, water: +wm.toFixed(1), occ: +om.m.toFixed(2), occWho: om.who, pts, lim: r.lim });
  }
  console.log(`row ${r.n}: ${cands.filter((c) => c.n === r.n).length} analytic-OK candidates within ${r.win} m (${r.why})`);
}

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json', '.wasm': 'application/wasm' };
const server = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
  readFile(path.join(DIST, p), (e, b) => { if (e) { res.statusCode = 404; res.end('no'); return; }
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
    const live = await page.evaluate((list) => {
      const ctx = window.__game.world.ctx;
      return list.map((c) => { const ys = c.pts.map(([x, z]) => ctx.y(x, z));
        return { n: c.n, x: c.x, z: c.z, relief: +(Math.max(...ys) - Math.min(...ys)).toFixed(3), y: +ctx.y(c.x, c.z).toFixed(3),
          structLift: +(ys.map((v, i) => v - c.gh[i])).reduce((a2, v) => Math.abs(v) > Math.abs(a2) ? v : a2, 0).toFixed(3) }; });
    }, cands.map((c) => ({ n: c.n, x: c.x, z: c.z, pts: c.pts, gh: c.gh })));
    for (const r of NEED) {
      // live relief under the limit AND the live surface is the bare ground there
      let rows = live.filter((l) => l.n === r.n && l.relief <= r.lim && Math.abs(l.structLift) <= 0.35)
        .map((l) => Object.assign(l, cands.find((c) => c.n === l.n && c.x === l.x && c.z === l.z)))
        .filter((l) => l.relief <= 0.7 * r.lim && l.occ >= 0.5 && l.sib >= 0.75 && l.road >= 0.4)
        .sort((a, b) => a.d - b.d);
      if (!rows.length) rows = live.filter((l) => l.n === r.n && l.relief <= r.lim && Math.abs(l.structLift) <= 0.35).sort((a, b) => (b.relief - a.relief) * -1 + 0).sort((a, b) => a.d - b.d);
      console.log(`\nROW ${r.n} ${r.url} (${r.x},${r.z}) refused: ${r.why}`);
      console.log(`  candidates passing EVERY rule including LIVE ctx.y relief <= ${r.lim} m: ${rows.length}`);
      for (const c of rows.slice(0, 6)) console.log(`   (${c.x},${c.z}) moved ${c.d.toFixed(2)} m | live relief ${c.relief} | live y ${c.y} | struct lift ${c.structLift} | bare relief ${c.groundRelief} | road +${c.road} (${c.roadWho}) | water +${c.water} | occ +${c.occ} (${c.occWho}) | my nearest sibling +${c.sib} (${c.sibWho})`);
      if (!rows.length) { const near = live.filter((l) => l.n === r.n).sort((a, b) => a.relief - b.relief).slice(0, 4);
        console.log('   BEST LIVE RELIEF AVAILABLE (none under the limit):'); for (const c of near) console.log(`     (${c.x},${c.z}) relief ${c.relief}`); }
    }
  } finally { await browser.close().catch(() => {}); server.close(); }
})().catch((e) => { console.error('FAILED', e); try { server.close(); } catch (x) {} process.exit(1); });
