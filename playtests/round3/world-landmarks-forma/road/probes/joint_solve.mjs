// Solves OUT the two end-joint interpenetrations the exact rect-gap audit exposed.
// ---------------------------------------------------------------------------
// My earlier tags claimed rows 6/7 "butt-joint at 0.06 m" and rows 9/12 "T-joint at 0.20 m".
// Those numbers were measured ALONG the run's centreline, not box-to-box. The oriented-rect
// gap in live_audit.mjs says the truth: 6/7 interpenetrate by 0.05 m and 9/12 by 0.77 m. Both
// still read as joints, but I am not going to ship a tag whose number I now know is wrong, and
// a table with a hand-approved exception list is weaker evidence than a table with none. So:
// find the nearest site for each of rows 6, 7, 12 where every sibling rectangle gap is >= 0.05 m
// while road / water / occupancy / LIVE ctx.y relief / struct lift all still pass.
import { createRequire } from 'node:module';
import { writeFileSync, unlinkSync, readFileSync, existsSync, readdirSync, readFile } from 'fs';
import http from 'http'; import path from 'path';
const ROOT = '/root/orca/workspaces/wow-northshire-agentic/forma-road-markers';
const DIST = ROOT + '/dist', PORT = Number(process.env.LIVE_PORT || 4344);
const require = createRequire(ROOT + '/package.json');
const { build } = require('esbuild');
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');

const entry = '/tmp/opencode/roadprobe/_ls2.mjs', bundle = '/tmp/opencode/roadprobe/bls2.mjs';
writeFileSync(entry, `
export { groundHeight, riverHalf, riverDist } from '${ROOT}/src/world/Terrain.ts';
export { waterY } from '${ROOT}/src/world/River.ts';
export { ROADS, LANDMARKS, ABBEY } from '${ROOT}/src/data/layout.ts';
`);
await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: bundle, logLevel: 'error' });
unlinkSync(entry);
const M = await import('file://' + bundle);

const boxOf = (abs) => { const buf = readFileSync(abs); const jl = buf.readUInt32LE(12);
  const j = JSON.parse(buf.slice(20, 20 + jl).toString('utf8'));
  const accs = (j.meshes || []).flatMap((mm) => mm.primitives.map((pr) => j.accessors[pr.attributes.POSITION])).filter((a) => a && a.min);
  const mn = [0, 1, 2].map((k) => Math.min(...accs.map((a) => a.min[k])));
  const mx = [0, 1, 2].map((k) => Math.max(...accs.map((a) => a.max[k])));
  return { hx: (mx[0] - mn[0]) / 2, hz: (mx[2] - mn[2]) / 2, circR: Math.max(Math.hypot(mx[0], mx[2]), Math.hypot(mn[0], mn[2])) }; };
const cache = {}; const boxCached = (a) => cache[a] || (cache[a] = boxOf(a));
const corners = (r) => { const c = Math.cos(r.rotY), s2 = Math.sin(r.rotY), out = [];
  for (const [tx, ez] of [[1, 1], [1, -1], [-1, -1], [-1, 1]])
    out.push([r.x + c * tx * r.box.hx + s2 * ez * r.box.hz, r.z - s2 * tx * r.box.hx + c * ez * r.box.hz]);
  return out; };
const segD = (px, pz, ax, az, bx, bz) => { const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0; return Math.hypot(px - (ax + t * dx), pz - (az + t * dz)); };
function rectGap(ra, rb) { const A = corners(ra), B = corners(rb); let minOverlap = Infinity, sep = -Infinity;
  for (const rect of [A, B]) for (let e = 0; e < 4; e++) {
    const ex = rect[e][0] - rect[(e + 3) % 4][0], ez = rect[e][1] - rect[(e + 3) % 4][1];
    const nl = Math.hypot(-ez, ex) || 1, ux = -ez / nl, uz = ex / nl;
    const pa = A.map((p) => p[0] * ux + p[1] * uz), pb = B.map((p) => p[0] * ux + p[1] * uz);
    const gap = Math.max(Math.min(...pa) - Math.max(...pb), Math.min(...pb) - Math.max(...pa));
    if (gap > 0) { sep = Math.max(sep, gap); minOverlap = -1; } else if (minOverlap !== -1) minOverlap = Math.min(minOverlap, -gap); }
  if (sep > 0) { let d = Infinity;
    for (const [P, Q] of [[A, B], [B, A]]) for (const p of P) for (let e = 0; e < 4; e++)
      d = Math.min(d, segD(p[0], p[1], Q[e][0], Q[e][1], Q[(e + 1) % 4][0], Q[(e + 1) % 4][1]));
    return d; }
  return -minOverlap; }

const rowRe = /url: '([^']+)',\s*x: ([^,]+),\s*z: ([^,]+),\s*rotY: ([^,]+),\s*y: (?:'ground'|[A-Z_]+[A-Z_.]*),\s*minTier: '(\w+)',/g;
const constsOf = (t) => { const env = { Math, HALF_PI: Math.PI / 2 };
  for (const m of t.matchAll(/^\s*const ([A-Za-z_$][\w$]*) = (\{[^};]*\}|-?[\d.]+|Math[^;\n]*)\s*;?$/gm)) {
    try { env[m[1]] = Function('Math', 'return (' + m[2] + ')')(Math); } catch (e) { /* unusable */ } } return env; };
const ev = (e, env) => { try { return Number(Function(...Object.keys(env), 'return (' + e + ')')(...Object.values(env))); } catch (x) { return NaN; } };
const DIR = { AbbeyYard: 'abbey-yard', MineProps: 'mine', Vineyards: 'vineyards', RoadMarkers: 'road', TrainingDummy: 'training' };
const ALL = [];
for (const f of readdirSync(ROOT + '/src/world/landmarks').filter((x) => /\.ts$/.test(x) && x !== 'PropTable.ts' && x !== 'index.ts')) {
  const fam = f.replace('.ts', ''), src = readFileSync(ROOT + `/src/world/landmarks/${f}`, 'utf8'), env = constsOf(src);
  rowRe.lastIndex = 0; let m;
  while ((m = rowRe.exec(src))) { const x = ev(m[2], env), z = ev(m[3], env); if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
    const abs = ROOT + `/public/models/landmarks/${DIR[fam] || fam}/${m[1]}.glb`; if (!existsSync(abs)) continue;
    ALL.push({ fam, url: m[1], x, z, rotY: ev(m[4], env) || 0, box: boxCached(abs) }); } }
const MINE = ALL.filter((r) => r.fam === 'RoadMarkers');
const fp = readFileSync(ROOT + '/src/world/FormaProps.ts', 'utf8'), fpE = constsOf(fp), fpRe = /url: '([^']+?)',\s*x: ([^,]+),\s*z: ([^,]+)/g; let fm;
while ((fm = fpRe.exec(fp))) { const x = ev(fm[2], fpE), z = ev(fm[3], fpE); const abs = ROOT + '/public/models/' + fm[1] + '.glb';
  if (Number.isFinite(x) && Number.isFinite(z) && existsSync(abs)) ALL.push({ fam: 'FormaProps', url: fm[1], x, z, rotY: 0, box: boxCached(abs) }); }
const L = M.LANDMARKS;
for (const [n, x, z, r] of [['footbridgeW', 40, -6, 6.5], ['footbridgeE', 16, 86, 6.5], ['abbeyGate', M.ABBEY.gate.x, M.ABBEY.gate.z, 3],
  ['spawn', L.spawn.pos.x, L.spawn.pos.z, 2], ['waygate', 12, 91, 4.2]])
  ALL.push({ fam: 'procedural', url: n, x, z, rotY: 0, box: { hx: r, hz: r, circR: r } });

const ptsOf = (r) => { const c = Math.cos(r.rotY), s = Math.sin(r.rotY), out = [];
  for (const t of [-1, -0.5, 0, 0.5, 1]) for (const e of [-1, 0, 1]) out.push([+(r.x + c * t * r.box.hx + s * e * r.box.hz).toFixed(3), +(r.z - s * t * r.box.hx + c * e * r.box.hz).toFixed(3)]);
  return out; };
const segDist = (px, pz, ax, az, bx, bz) => segD(px, pz, ax, az, bx, bz);
const LIM = { wolf_den_rocks: 0.34, stone_boundary_wall: 0.20, field_fence: 0.20, signpost_4way: 0.14, signpost_single: 0.14 };

// current joint reality, printed for the record
console.log('measured oriented-box gaps in the current table (negative = interpenetration):');
for (let i = 0; i < MINE.length; i++) for (let j = i + 1; j < MINE.length; j++) {
  const g = rectGap(MINE[i], MINE[j]); if (g < 1.0) console.log(`  rows ${i + 1}|${j + 1}  ${MINE[i].url} vs ${MINE[j].url}: ${g.toFixed(3)} m`); }

const NEED = [
  { n: 6, url: 'stone_boundary_wall', x: -68.95, z: 32.60, rotY: 0.280, lim: 0.20, win: 2.0, step: 0.05 },
  { n: 7, url: 'stone_boundary_wall', x: -72.90, z: 33.70, rotY: 0.280, lim: 0.20, win: 2.0, step: 0.05 },
  { n: 12, url: 'field_fence', x: -58.00, z: 46.20, rotY: 1.850, lim: 0.20, win: 4.0, step: 0.10 },
];
const cands = [];
for (const r of NEED) {
  r.box = boxCached(ROOT + `/public/models/landmarks/road/${r.url}.glb`);
  const self = MINE[r.n - 1];
  for (let dx = -r.win; dx <= r.win + 1e-9; dx += r.step) for (let dz = -r.win; dz <= r.win + 1e-9; dz += r.step) {
    const cand = { url: r.url, x: +(r.x + dx).toFixed(2), z: +(r.z + dz).toFixed(2), rotY: r.rotY, box: r.box };
    const pts = ptsOf(cand);
    let road = Infinity, roadWho = '';
    for (const rd of M.ROADS) { const need = rd.width / 2 + 3.25;
      for (const [px, pz] of pts) { let d = Infinity; for (let k = 0; k < rd.pts.length - 1; k++) d = Math.min(d, segDist(px, pz, rd.pts[k][0], rd.pts[k][1], rd.pts[k + 1][0], rd.pts[k + 1][1]));
        if (d - need < road) { road = d - need; roadWho = rd.name; } } }
    if (road < 0) continue;
    let water = Infinity; for (const [px, pz] of pts) water = Math.min(water, M.riverDist(px, pz) - M.riverHalf(pz));
    if (water < 1.2) continue;
    let occ = Infinity, occWho = '';
    for (const o of ALL) { if (o.fam === 'RoadMarkers') continue;
      for (const [px, pz] of pts) { const d = Math.hypot(px - o.x, pz - o.z) - o.box.circR - 0.7; if (d < occ) { occ = d; occWho = o.url; } } }
    if (occ < 0.5) continue;
    let sib = Infinity, sibWho = '';
    MINE.forEach((o, k) => { if (k === r.n - 1) return; const g = rectGap(cand, o); if (g < sib) { sib = g; sibWho = `row ${k + 1} ${o.url}`; } });
    if (sib < 0.05) continue;
    const gh = pts.map(([px, pz]) => M.groundHeight(px, pz));
    if (Math.max(...gh) - Math.min(...gh) > 0.7 * r.lim) continue;
    cands.push({ n: r.n, x: cand.x, z: cand.z, d: Math.hypot(dx, dz), road: +road.toFixed(2), roadWho, water: +water.toFixed(1),
      occ: +occ.toFixed(2), occWho, sib: +sib.toFixed(2), sibWho, pts, gh, lim: r.lim });
  }
  console.log(`row ${r.n} ${r.url}: ${cands.filter((c) => c.n === r.n).length} candidates clear of every rule incl. >= 0.05 m rect gap from all siblings`);
}

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.png': 'image/png', '.json': 'application/json', '.wasm': 'application/wasm' };
const server = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
  readFile(path.join(DIST, p), (e, b) => { if (e) { res.statusCode = 404; res.end('no'); return; }
    res.setHeader('content-type', MIME[path.extname(p)] || 'application/octet-stream'); res.end(b); }); });

(async () => {
  await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  let live;
  try {
    const page = await (await browser.newContext({ viewport: { width: 800, height: 600 } })).newPage();
    await page.goto(`http://127.0.0.1:${PORT}/?nosave=1&tier=minimal`, { waitUntil: 'networkidle', timeout: 90000 });
    for (let i = 0; i < 12; i++) {
      const ph = await page.evaluate(() => { try { return window.__WOW_DEBUG__ ? window.__WOW_DEBUG__.state().phase : null; } catch (e) { return null; } }).catch(() => null);
      if (ph === 'play') break;
      try { await page.locator('#boot-card .boot-go').first().click({ timeout: 3000 }); } catch (e) { await page.mouse.click(400, 300).catch(() => {}); }
      await page.waitForTimeout(500); }
    await page.waitForTimeout(2500);
    live = await page.evaluate((list) => { const ctx = window.__game.world.ctx;
      return list.map((c) => { const ys = c.pts.map(([x, z]) => ctx.y(x, z));
        const lift = ys.map((v, i) => Math.abs(v - c.gh[i]));
        return { n: c.n, x: c.x, z: c.z, relief: +(Math.max(...ys) - Math.min(...ys)).toFixed(3), y: +ctx.y(c.x, c.z).toFixed(3), lift: +Math.max(...lift).toFixed(3) }; }); },
      cands.map((c) => ({ n: c.n, x: c.x, z: c.z, pts: c.pts, gh: c.gh })));
  } finally { await browser.close().catch(() => {}); server.close(); }
for (const r of NEED) {
  const rows = live.filter((l) => l.n === r.n && l.relief <= 0.7 * r.lim && l.lift <= 0.35)
    .map((l) => Object.assign(l, cands.find((c) => c.n === l.n && c.x === l.x && c.z === l.z)))
    .sort((a, b) => a.d - b.d);
  console.log(`\nROW ${r.n} ${r.url} at (${r.x},${r.z}) — nearest sites with NO sibling penetration:`);
  for (const c of rows.slice(0, 5)) console.log(`   (${c.x},${c.z}) moved ${c.d.toFixed(2)} m | live relief ${c.relief} | y ${c.y} | lift ${c.lift} | road +${c.road} (${c.roadWho}) | water +${c.water} | occ +${c.occ} (${c.occWho}) | sibling gap +${c.sib} (${c.sibWho})`);
  if (!rows.length) console.log('   none within the search window');
}
})().catch((e) => { console.error('FAILED', e); try { server.close(); } catch (x) {} process.exit(1); });
