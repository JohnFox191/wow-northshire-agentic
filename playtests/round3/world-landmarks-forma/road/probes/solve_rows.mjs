// Row re-solver that judges candidates with THE SAME code live_audit.mjs judges with.
// =====================================================================================
// Three of this lane's false results came from the solver and the audit disagreeing: the solver
// had a weaker FormaProps loader (so it proposed a site 0.58 m inside the shipped defias_camp),
// it had no barn-collider rule (so its "best" site for row 14 sat inside a WALLS box), and it
// measured row-row clearance with circumscribed radii (so it missed a real 0.77 m crossing).
// So there is now one rule implementation, and a candidate only appears here if the audit would
// pass it. Rules, all at 15 samples on the model's true .glb footprint box:
//   road    >= width/2 + 3.25 m  (3 m beyond the carriageway + 0.25 m corner margin)
//   water   >= riverHalf(z) + 1.2 m
//   occ     >= measured circumscribed radius + 0.7 m of every FOREIGN standing prop (all sibling
//             landmark tables + the 19 shipped FormaProps rows + procedural anchors)
//   sib     >= 0 m exact oriented-rectangle gap to my own other rows
//   solid   >= 1.0 m rectangle gap to solid structures that no table owns (vineyard barn collider)
//   relief  <= limit on the LIVE ctx.y surface, measured in the running page
//   lift    <= 0.35 m |ctx.y - groundHeight|  (on ground, not on a deck)
// Usage: node solve_rows.mjs '[{"n":14,"url":"field_fence","x":89.15,"z":46.93,"rotY":-0.278,
//                               "lim":0.2,"win":10,"step":0.25,"why":"..."}]'
import { createRequire } from 'node:module';
import { writeFileSync, unlinkSync, readFileSync, existsSync, readdirSync, readFile } from 'fs';
import http from 'http'; import path from 'path';
const ROOT = '/root/orca/workspaces/wow-northshire-agentic/forma-road-markers';
const DIST = ROOT + '/dist', PORT = Number(process.env.LIVE_PORT || 4376);
const nodeRequire = createRequire(ROOT + '/package.json');
const { build } = nodeRequire('esbuild');
const { chromium } = nodeRequire('/usr/local/lib/node_modules/playwright-core');

const entry = '/tmp/opencode/roadprobe/_sr.mjs', bundle = '/tmp/opencode/roadprobe/bsr.mjs';
writeFileSync(entry, `
export { groundHeight, riverHalf, riverDist } from '${ROOT}/src/world/Terrain.ts';
export { waterY } from '${ROOT}/src/world/River.ts';
export { ROADS, LANDMARKS, ABBEY } from '${ROOT}/src/data/layout.ts';
`);
await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: bundle, logLevel: 'error' });
unlinkSync(entry);
const M = await import('file://' + bundle);

// ── geometry (identical to live_audit.mjs) ─────────────────────────────────────────────
const cache = {};
function boxOf(abs) {
  const buf = readFileSync(abs); const jl = buf.readUInt32LE(12);
  const j = JSON.parse(buf.slice(20, 20 + jl).toString('utf8'));
  const accs = (j.meshes || []).flatMap((mm) => mm.primitives.map((pr) => j.accessors[pr.attributes.POSITION])).filter((a) => a && a.min);
  const mn = [0, 1, 2].map((k) => Math.min(...accs.map((a) => a.min[k])));
  const mx = [0, 1, 2].map((k) => Math.max(...accs.map((a) => a.max[k])));
  return { hx: (mx[0] - mn[0]) / 2, hz: (mx[2] - mn[2]) / 2, circR: Math.max(Math.hypot(mx[0], mx[2]), Math.hypot(mn[0], mn[2])) };
}
const boxCached = (a) => cache[a] || (cache[a] = boxOf(a));
const corners = (r) => { const c = Math.cos(r.rotY), s = Math.sin(r.rotY), out = [];
  for (const [tx, ez] of [[1, 1], [1, -1], [-1, -1], [-1, 1]])
    out.push([r.x + c * tx * r.box.hx + s * ez * r.box.hz, r.z - s * tx * r.box.hx + c * ez * r.box.hz]);
  return out; };
const segD = (px, pz, ax, az, bx, bz) => { const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0; return Math.hypot(px - (ax + t * dx), pz - (az + t * dz)); };
function rectGap(ra, rb) {
  const A = corners(ra), B = corners(rb); let sep = -Infinity, minOverlap = Infinity;
  for (const rect of [A, B]) for (let e = 0; e < 4; e++) {
    const ex = rect[e][0] - rect[(e + 3) % 4][0], ez = rect[e][1] - rect[(e + 3) % 4][1];
    const nl = Math.hypot(-ez, ex) || 1, ux = -ez / nl, uz = ex / nl;
    const pa = A.map((p) => p[0] * ux + p[1] * uz), pb = B.map((p) => p[0] * ux + p[1] * uz);
    const gap = Math.max(Math.min(...pa) - Math.max(...pb), Math.min(...pb) - Math.max(...pa));
    if (gap > 0) sep = Math.max(sep, gap); else minOverlap = Math.min(minOverlap, -gap);
  }
  if (sep > 0) { let d = Infinity;
    for (const [P, Q] of [[A, B], [B, A]]) for (const p of P) for (let e = 0; e < 4; e++)
      d = Math.min(d, segD(p[0], p[1], Q[e][0], Q[e][1], Q[(e + 1) % 4][0], Q[(e + 1) % 4][1]));
    return d; }
  return -minOverlap;
}
const samples = (x, z, rotY, box) => { const c = Math.cos(rotY), s = Math.sin(rotY), out = [];
  for (const t of [-1, -0.5, 0, 0.5, 1]) for (const e of [-1, 0, 1])
    out.push([+(x + c * t * box.hx + s * e * box.hz).toFixed(3), +(z - s * t * box.hx + c * e * box.hz).toFixed(3)]);
  return out; };

// ── every standing prop, resolved the way the game resolves it ─────────────────────────
function constsOf(txt) {
  const env = { Math, LANDMARKS: M.LANDMARKS, ABBEY: M.ABBEY };
  for (const line of txt.split('\n')) {
    const m = line.match(/^\s*(?:export\s+)?const ([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(.+?)\s*(?:;|$)/);
    if (!m) continue;
    const rhs = m[2].replace(/\/\/.*$/, '').trim();
    if (!rhs) continue;
    if (!/^(\{[^]*\}|true|false|'[^']*'|-?[\d.]+|[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)$/.test(rhs)) continue;
    try { env[m[1]] = Function(...Object.keys(env), 'return (' + rhs + ')')(...Object.values(env)); } catch (e) { /* unresolved */ }
  }
  return env;
}
const evalNum = (expr, env) => { try { return Number(Function(...Object.keys(env), 'return (' + expr + ')')(...Object.values(env))); } catch (x) { return NaN; } };
const DIR = { AbbeyYard: 'abbey-yard', MineProps: 'mine', Vineyards: 'vineyards', RoadMarkers: 'road', TrainingDummy: 'training' };
const rowRe = /url: '([^']+)',\s*x: ([^,]+),\s*z: ([^,]+),\s*rotY: ([^,]+),[^\n]{0,220}?minTier: '(\w+)',/g;
const ALL = []; const perFam = {}; const skipped = [];
for (const f of readdirSync(ROOT + '/src/world/landmarks').filter((x) => /\.ts$/.test(x) && x !== 'PropTable.ts' && x !== 'index.ts')) {
  const fam = f.replace('.ts', '');
  const src = readFileSync(ROOT + `/src/world/landmarks/${f}`, 'utf8'), env = constsOf(src);
  rowRe.lastIndex = 0; let m;
  while ((m = rowRe.exec(src))) {
    const x = evalNum(m[2], env), z = evalNum(m[3], env);
    if (!Number.isFinite(x) || !Number.isFinite(z)) { skipped.push(`${fam}:${m[1]} unresolvable`); continue; }
    const abs = ROOT + `/public/models/landmarks/${DIR[fam] || fam}/${m[1]}.glb`;
    if (!existsSync(abs)) { skipped.push(`${fam}:${m[1]} no .glb`); continue; }
    const ry = evalNum(m[4], env);
    ALL.push({ fam, url: m[1], x, z, rotY: Number.isFinite(ry) ? ry : 0, box: boxCached(abs) });
    perFam[fam] = (perFam[fam] || 0) + 1;
  }
}
const fpSrc = readFileSync(ROOT + '/src/world/FormaProps.ts', 'utf8'), fpEnv = constsOf(fpSrc);
const fpRe = /url: '([^']+)',\s*x: ([^,]+),\s*z: ([^,]+)/g; let fm;
while ((fm = fpRe.exec(fpSrc))) {
  const x = evalNum(fm[2], fpEnv), z = evalNum(fm[3], fpEnv);
  const abs = ROOT + '/public/models/' + fm[1] + '.glb';
  if (!Number.isFinite(x) || !Number.isFinite(z)) { skipped.push(`FormaProps:${fm[1]} unresolvable`); continue; }
  if (!existsSync(abs)) { skipped.push(`FormaProps:${fm[1]} no .glb`); continue; }
  ALL.push({ fam: 'FormaProps', url: fm[1], x, z, rotY: 0, box: boxCached(abs) });
  perFam.FormaProps = (perFam.FormaProps || 0) + 1;
}
const L = M.LANDMARKS;
for (const [n, x, z, r] of [['footbridgeW', 40, -6, 6.5], ['footbridgeE', 16, 86, 6.5], ['abbeyGate', M.ABBEY.gate.x, M.ABBEY.gate.z, 3],
  ['spawn', L.spawn.pos.x, L.spawn.pos.z, 2], ['waygate', 12, 91, 4.2]])
  ALL.push({ fam: 'procedural', url: n, x, z, rotY: 0, box: { hx: r, hz: r, circR: r } });
  perFam.procedural = (perFam.procedural || 0) + 1;
// solid structures no table owns: the vineyard barn collider (centre from the running page's own
// `[vineyard] ... barn @84,39`; W/D/pad from Vineyard.ts:69/220; pushed into WALLS by World.ts:172)
const SOLID = [{ who: 'vineyard_barn_collider', x: 84, z: 39, rotY: 0, box: { hx: 15 / 2 + 0.25, hz: 10 / 2 + 0.25 } }];
const written = {};
for (const f of readdirSync(ROOT + '/src/world/landmarks').filter((x) => /\.ts$/.test(x) && x !== 'PropTable.ts' && x !== 'index.ts'))
  written[f.replace('.ts', '')] = (readFileSync(ROOT + `/src/world/landmarks/${f}`, 'utf8').match(/minTier:/g) || []).length;
written.FormaProps = (fpSrc.match(/url: '/g) || []).length;
let short = 0;
for (const k of Object.keys(written)) { const got = perFam[k] || 0; if (got < written[k]) { short++; console.log(`  SHORT ${k}: ${got}/${written[k]}`); } }
if (short) { console.error('ABORT: occupancy set incomplete - a site chosen against a partial set is a false pass'); process.exit(3); }
console.log(`occupancy set complete: ${ALL.length} standing props + ${SOLID.length} solid structure box(es)`);

// ── analytic rules ─────────────────────────────────────────────────────────────────────
const NEED = JSON.parse(process.argv[2]);
const cands = [];
for (const r of NEED) {
  r.box = boxCached(ROOT + `/public/models/landmarks/road/${r.url}.glb`);
  const selfKey = `${r.url}|${r.x}|${r.z}`;
  const mine = ALL.filter((o) => o.fam === 'RoadMarkers');
  const selfRow = mine.find((o) => `${o.url}|${o.x}|${o.z}` === selfKey);
  for (let dx = -r.win; dx <= r.win + 1e-9; dx += r.step) for (let dz = -r.win; dz <= r.win + 1e-9; dz += r.step) {
    const x = +(r.x + dx).toFixed(2), z = +(r.z + dz).toFixed(2);
    const cand = { url: r.url, x, z, rotY: r.rotY, box: r.box };
    const pts = samples(x, z, r.rotY, r.box);
    let road = Infinity, roadWho = '';
    for (const rd of M.ROADS) { const need = rd.width / 2 + 3.25;
      for (const [px, pz] of pts) { let d = Infinity;
        for (let k = 0; k < rd.pts.length - 1; k++) d = Math.min(d, segD(px, pz, rd.pts[k][0], rd.pts[k][1], rd.pts[k + 1][0], rd.pts[k + 1][1]));
        if (d - need < road) { road = d - need; roadWho = rd.name; } } }
    if (road < 0) continue;
    let water = Infinity; for (const [px, pz] of pts) water = Math.min(water, M.riverDist(px, pz) - M.riverHalf(pz));
    if (water < 1.2) continue;
    let occ = Infinity, occWho = '';
    for (const o of ALL) { if (o.fam === 'RoadMarkers') continue;
      for (const [px, pz] of pts) { const d = Math.hypot(px - o.x, pz - o.z) - o.box.circR - 0.7; if (d < occ) { occ = d; occWho = o.url; } } }
    if (occ < 0.5) continue;
    let sib = Infinity, sibWho = '';
    mine.forEach((o) => { if (o === selfRow) return; const g = rectGap(cand, o); if (g < sib) { sib = g; sibWho = o.url; } });
    if (sib < 0.5) continue;
    let solid = Infinity, solidWho = '';
    for (const o of SOLID) { const g = rectGap(cand, o); if (g < solid) { solid = g; solidWho = o.who; } }
    if (solid < 1.0) continue;
    const gh = pts.map(([px, pz]) => M.groundHeight(px, pz));
    if (Math.max(...gh) - Math.min(...gh) > r.lim) continue;
    cands.push({ n: r.n, x, z, d: +Math.hypot(dx, dz).toFixed(2), road: +road.toFixed(2), roadWho, water: +water.toFixed(1),
      occ: +occ.toFixed(2), occWho, sib: +sib.toFixed(2), sibWho, solid: +solid.toFixed(2), solidWho, pts, gh, lim: r.lim, why: r.why });
  }
  console.log(`row ${r.n} ${r.url}: ${cands.filter((c) => c.n === r.n).length} candidates clear of every analytic rule (${r.why})`);
}

// ── live surface ───────────────────────────────────────────────────────────────────────
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.png': 'image/png', '.json': 'application/json', '.wasm': 'application/wasm' };
const server = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
  readFile(path.join(DIST, p), (e, b) => { if (e) { res.statusCode = 404; res.end('no'); return; }
    res.setHeader('content-type', MIME[path.extname(p)] || 'application/octet-stream'); res.end(b); }); });
let live;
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
  live = await page.evaluate((list) => { const ctx = window.__game.world.ctx;
    return list.map((c) => { const ys = c.pts.map(([x, z]) => ctx.y(x, z));
      const lift = ys.map((v, i) => Math.abs(v - c.gh[i]));
      return { n: c.n, x: c.x, z: c.z, relief: +(Math.max(...ys) - Math.min(...ys)).toFixed(3), y: +ctx.y(c.x, c.z).toFixed(3), lift: +Math.max(...lift).toFixed(3) }; }); },
    cands.map((c) => ({ n: c.n, x: c.x, z: c.z, pts: c.pts, gh: c.gh })));
} finally { await browser.close().catch(() => {}); server.close(); }

for (const r of NEED) {
  const rows = live.filter((l) => l.n === r.n && l.relief <= 0.7 * r.lim && l.lift <= 0.35)
    .map((l) => Object.assign(l, cands.find((c) => c.n === l.n && c.x === l.x && c.z === l.z)))
    .filter((c) => c.occ >= 0.5 && c.sib >= 0.5 && c.solid >= 1.5 && c.road >= 0.5)
    .sort((a, b) => a.d - b.d);
  console.log(`\nROW ${r.n} ${r.url} (${r.x},${r.z}) — nearest sites that pass every rule WITH SLACK:`);
  for (const c of rows.slice(0, 6)) console.log(`   (${c.x},${c.z}) moved ${c.d} m | live relief ${c.relief}/${r.lim} | y ${c.y} | lift ${c.lift} | barn ${c.solid} (${c.solidWho}) | road +${c.road} (${c.roadWho}) | water +${c.water} | occ +${c.occ} (${c.occWho}) | sibling +${c.sib} (${c.sibWho})`);
  if (!rows.length) console.log('   none inside the search window');
}
