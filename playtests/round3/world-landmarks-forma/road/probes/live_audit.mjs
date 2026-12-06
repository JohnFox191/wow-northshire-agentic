// FULL-TABLE LIVE-SURFACE AUDIT — the definitive validator for the 17 `road` landmark rows.
// =====================================================================================
// Why this exists and not just an offline probe: `ctx.y` is the LIVE surface the game grounds
// props on and it also carries every structure the world draws. An offline `groundHeight`
// relief number agreed with the live surface to <= 0.01 m on 15 of 17 rows and was 60x wrong on
// the 16th (0.02 offline vs 1.274 live, a fingerpost straddling a bridge-deck edge). So relief
// here is measured in the running page against ctx.y, and every other rule is computed node-side
// from the game's OWN modules (Terrain.ts / River.ts / layout.ts, esbuild-bundled), never from a
// hand-copied constant.
//
// Rules audited per row, at 15 samples on the model's TRUE .glb footprint box:
//   road     >= width/2 + 3.25 m from every ROADS polyline   (3 m beyond carriageway + corner margin)
//   water    >= riverHalf(z) + 1.2 m from RIVER_PATH
//   occ      >= measured circumscribed radius + 0.7 m of every FOREIGN standing prop
//            (all sibling landmark rows + the shipped FormaProps rows + procedural anchors;
//             radii measured from their own .glb, coordinates resolved through their own module)
//   sibling  >= 0 m of oriented-BOX gap to my own other rows (exact rect-to-rect distance,
//            because a circumscribed radius is meaningless for a 4.14 x 0.92 m wall)
//   relief   live ctx.y max-min <= 0.14 m signposts / 0.20 m walls+fences / 0.34 m dens
//   lift     |ctx.y - groundHeight| <= 0.35 m  (a road prop stands on ground, not on a deck)
//
// It refuses to report anything if the occupancy set is incomplete: per-family parsed/loaded
// counts are printed against the number of rows written in each source, and a shortfall aborts.
// Run: node live_audit.mjs        (expects `vite preview` of dist on LIVE_PORT, default 4340)
import { createRequire } from 'node:module';
import { writeFileSync, unlinkSync, readFileSync, existsSync, readdirSync, readFile } from 'fs';
import http from 'http';
import path from 'path';

const ROOT = '/root/orca/workspaces/wow-northshire-agentic/forma-road-markers';
const DIST = ROOT + '/dist';
const PORT = Number(process.env.LIVE_PORT || 4340);
const nodeRequire = createRequire(ROOT + '/package.json');
const { build } = nodeRequire('esbuild');
const { chromium } = nodeRequire('/usr/local/lib/node_modules/playwright-core');

// ── the game's own geometry ────────────────────────────────────────────────────────────
const entry = '/tmp/opencode/roadprobe/_la.mjs', bundle = '/tmp/opencode/roadprobe/bla.mjs';
writeFileSync(entry, `
export { groundHeight, riverHalf, riverDist } from '${ROOT}/src/world/Terrain.ts';
export { waterY } from '${ROOT}/src/world/River.ts';
export { ROADS, LANDMARKS, ABBEY, RIVER_PATH } from '${ROOT}/src/data/layout.ts';
`);
await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: bundle, logLevel: 'error' });
unlinkSync(entry);
const M = await import('file://' + bundle);

// ── geometry helpers ───────────────────────────────────────────────────────────────────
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
  const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0;
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz)); };
// exact signed gap between two oriented footprint rectangles (negative = interpenetration).
// For disjoint convex polygons the closest approach is vertex-to-edge, so min over both
// polygons' vertices against the other's segments is exact; if SAT finds no separating axis
// they overlap and the answer is minus the smallest axis overlap.
function rectGap(ra, rb) {
  const A = corners(ra), B = corners(rb);
  let sep = -Infinity, minOverlap = Infinity;
  for (const rect of [A, B]) for (let e = 0; e < 4; e++) {
    const ex = rect[e][0] - rect[(e + 3) % 4][0], ez = rect[e][1] - rect[(e + 3) % 4][1];
    const nl = Math.hypot(-ez, ex) || 1, ux = -ez / nl, uz = ex / nl;
    const pa = A.map((p) => p[0] * ux + p[1] * uz), pb = B.map((p) => p[0] * ux + p[1] * uz);
    const gap = Math.max(Math.min(...pa) - Math.max(...pb), Math.min(...pb) - Math.max(...pa));
    if (gap > 0) sep = Math.max(sep, gap); else if (minOverlap === Infinity) minOverlap = -gap; else minOverlap = Math.min(minOverlap, -gap);
  }
  if (sep > 0) { let d = Infinity;
    for (const [P, Q] of [[A, B], [B, A]]) for (const p of P) for (let e = 0; e < 4; e++)
      d = Math.min(d, segD(p[0], p[1], Q[e][0], Q[e][1], Q[(e + 1) % 4][0], Q[(e + 1) % 4][1]));
    return d; }
  return -minOverlap;
}
const samples = (r) => { const c = Math.cos(r.rotY), s = Math.sin(r.rotY), out = [];
  for (const t of [-1, -0.5, 0, 0.5, 1]) for (const e of [-1, 0, 1])
    out.push([+(r.x + c * t * r.box.hx + s * e * r.box.hz).toFixed(3), +(r.z - s * t * r.box.hx + c * e * r.box.hz).toFixed(3)]);
  return out; };

// ── every standing prop in the world, resolved the way the game resolves it ────────────
// A module's top-level consts are evaluated IN ORDER with the layout anchors in scope, so
// `const F = LANDMARKS.farmPlots` + `x: F.x + 6.0` means what the running game means. The
// first version of this audit accepted literals only and silently dropped all 16 shipped
// FormaProps rows — which made every occupancy margin read as a meaningless "+55 m (spawn)".
// A silent drop here is a FALSE PASS, hence the load accounting in reportLoad().
function constsOf(txt) {
  const env = { Math, LANDMARKS: M.LANDMARKS, ABBEY: M.ABBEY, RIVER_PATH: M.RIVER_PATH };
  // Per LINE, up to the first ';' or end of line, with a type annotation and a trailing
  // comment both allowed: `const F = LANDMARKS.farmPlots;   // west farmstead cluster` is how
  // FormaProps declares the anchor every one of its outdoor coordinates is built from, and the
  // earlier "must reach end-of-line" pattern refused to match it, which is how 16 shipped props
  // vanished from the occupancy set.
  for (const line of txt.split('\n')) {
    const m = line.match(/^\s*(?:export\s+)?const ([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(.+?)\s*(?:;|$)/);
    if (!m) continue;
    const rhs = m[2].replace(/\/\/.*$/, '').trim();
    if (!rhs) continue;
    // Only resolve RHS values that are plainly data: a one-line object literal, a string, a
    // number, a boolean, or a dotted path. `const PROP_TABLE: readonly X[] = [` opens a table
    // across many lines and `const buildPack = makeLandmarkPack(...)` calls into the engine;
    // trying to evaluate either produces a wall of parser noise and no information.
    if (!/^(\{[^]*\}|true|false|'[^']*'|-?[\d.]+|[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)$/.test(rhs)) continue;
    try { env[m[1]] = Function(...Object.keys(env), 'return (' + rhs + ')')(...Object.values(env)); }
    catch (e) { resolveErrors.push(`${txt.split('/').pop()}: const ${m[1]} = ${rhs.slice(0, 40)} -> ${String(e.message).slice(0, 70)}`); }
  }
  return env;
}
const evalNum = (expr, env) => { try { return Number(Function(...Object.keys(env), 'return (' + expr + ')')(...Object.values(env))); } catch (x) { return NaN; } };
const DIR = { AbbeyYard: 'abbey-yard', MineProps: 'mine', Vineyards: 'vineyards', RoadMarkers: 'road', TrainingDummy: 'training' };
// The tail between rotY and minTier is allowed to hold whatever a family adds (MineProps rows
// carry `y: 'ground', yOff: -0.30,` between them). Requiring y-then-minTier adjacency silently
// dropped 6 of MineProps' 12 rows - exactly the kind of partial load this tool now refuses.
const rowRe = /url: '([^']+)',\s*x: ([^,]+),\s*z: ([^,]+),\s*rotY: ([^,]+),[^\n]{0,220}?minTier: '(\w+)',/g;
const ALL = [], parsedByFam = {}, skipReasons = [], resolveErrors = [];
let fpParsed = 0; const fpSkip = [];

for (const f of readdirSync(ROOT + '/src/world/landmarks').filter((x) => /\.ts$/.test(x) && x !== 'PropTable.ts' && x !== 'index.ts')) {
  const fam = f.replace('.ts', '');
  const src = readFileSync(ROOT + `/src/world/landmarks/${f}`, 'utf8'), env = constsOf(src);
  rowRe.lastIndex = 0; let m;
  while ((m = rowRe.exec(src))) {
    parsedByFam[fam] = (parsedByFam[fam] || 0) + 1;
    const x = evalNum(m[2], env), z = evalNum(m[3], env);
    if (!Number.isFinite(x) || !Number.isFinite(z)) { skipReasons.push(`${fam}:${m[1]} unresolvable x/z (${m[2].trim()} , ${m[3].trim()})`); continue; }
    const abs = ROOT + `/public/models/landmarks/${DIR[fam] || fam}/${m[1]}.glb`;
    if (!existsSync(abs)) { skipReasons.push(`${fam}:${m[1]} no model at public/models/landmarks/${DIR[fam] || fam}/`); continue; }
    const ry = evalNum(m[4], env);
    ALL.push({ fam, url: m[1], x, z, rotY: Number.isFinite(ry) ? ry : 0, tier: m[5], box: boxCached(abs) });
  }
}
const fpSrc = readFileSync(ROOT + '/src/world/FormaProps.ts', 'utf8'), fpEnv = constsOf(fpSrc);
const fpRe = /url: '([^']+)',\s*x: ([^,]+),\s*z: ([^,]+)/g; let fm;
while ((fm = fpRe.exec(fpSrc))) {
  fpParsed++;
  const x = evalNum(fm[2], fpEnv), z = evalNum(fm[3], fpEnv);
  const abs = ROOT + '/public/models/' + fm[1] + '.glb';
  if (!Number.isFinite(x) || !Number.isFinite(z)) { fpSkip.push(`FormaProps:${fm[1]} unresolvable x/z (${fm[2].trim()} , ${fm[3].trim()})`); continue; }
  if (!existsSync(abs)) { fpSkip.push(`FormaProps:${fm[1]} indoor/absent model (public/models/${fm[1]}.glb not shipped — abbey interiors are procedural)`); continue; }
  ALL.push({ fam: 'FormaProps', url: fm[1], x, z, rotY: 0, box: boxCached(abs) });
}
// SOLID STRUCTURES that are not rows in any table. The vineyard barn is the one that matters:
// Vineyard.ts solves its site, publishes BARN_RECT (15 x 10 m footprint, 0.25 m pad) and
// World.ts:172 pushes that rect into WALLS, so it is a solid box a prop can visibly intersect
// even though no landmark row claims the space. My audit missed exactly this: after the
// vineyards family re-placed their pack, the site my solver proposed for row 14 had its west end
// inside the barn collider. The centre comes from the RUNNING page's own log line
// (`[vineyard] ... barn @84,39`, see ask_barn.cjs); W/D/pad come from Vineyard.ts:69/220.
const BARN = { x: 84, z: 39, rotY: 0, box: { hx: 15 / 2 + 0.25, hz: 10 / 2 + 0.25 } };
const RECT_OBSTACLES = [{ who: 'vineyard_barn_collider', ...BARN }];
const L = M.LANDMARKS;
for (const [n, x, z, r] of [['footbridgeW', 40, -6, 6.5], ['footbridgeE', 16, 86, 6.5], ['abbeyGate', M.ABBEY.gate.x, M.ABBEY.gate.z, 3],
  ['spawn', L.spawn.pos.x, L.spawn.pos.z, 2], ['waygate', 12, 91, 4.2]])
  ALL.push({ fam: 'procedural', url: n, x, z, rotY: 0, box: { hx: r, hz: r, circR: r } });

function reportLoad() {
  const perFam = {}; for (const r of ALL) perFam[r.fam] = (perFam[r.fam] || 0) + 1;
  const declared = {};
  for (const f of readdirSync(ROOT + '/src/world/landmarks').filter((x) => /\.ts$/.test(x) && x !== 'PropTable.ts' && x !== 'index.ts'))
    declared[f.replace('.ts', '')] = (readFileSync(ROOT + `/src/world/landmarks/${f}`, 'utf8').match(/minTier:/g) || []).length;
  declared.FormaProps = (fpSrc.match(/url: '/g) || []).length;
  let bad = 0;
  console.log('occupancy set — parsed = the row regex matched, loaded = coordinates resolved AND a .glb found:');
  for (const k of Object.keys(declared)) {
    const got = perFam[k] || 0, parsed = parsedByFam[k] ?? (k === 'FormaProps' ? fpParsed : 0);
    const short = got < declared[k];
    if (short) bad++;
    console.log(`   ${k.padEnd(14)} parsed ${String(parsed).padStart(2)}  loaded ${String(got).padStart(2)} / written ${String(declared[k]).padStart(2)}${short ? '   <-- shortfall: margins below would be FALSE PASSES' : ''}`);
  }
  for (const r of skipReasons.slice(0, 8)) console.log('   skip   ' + r);
  for (const r of fpSkip.slice(0, 8)) console.log('   skip   ' + r);
  for (const r of resolveErrors.slice(0, 4)) console.log('   unresolved const: ' + r.slice(0, 120));
  if (bad) { console.error(`ABORT: ${bad} famil${bad > 1 ? 'ies' : 'y'} short — fix the loader before trusting any margin`); process.exit(3); }
}
reportLoad();

// ── the 17 rows under audit ────────────────────────────────────────────────────────────
const MINE = ALL.filter((r) => r.fam === 'RoadMarkers');
const LIM = { wolf_den_rocks: 0.34, stone_boundary_wall: 0.20, field_fence: 0.20, signpost_4way: 0.14, signpost_single: 0.14 };
const rows = MINE.map((r) => {
  const pts = samples(r);
  let road = Infinity, roadWho = '';
  for (const rd of M.ROADS) { const need = rd.width / 2 + 3.25;
    for (const [px, pz] of pts) { let d = Infinity;
      for (let k = 0; k < rd.pts.length - 1; k++) d = Math.min(d, segD(px, pz, rd.pts[k][0], rd.pts[k][1], rd.pts[k + 1][0], rd.pts[k + 1][1]));
      if (d - need < road) { road = d - need; roadWho = rd.name; } } }
  let water = Infinity; for (const [px, pz] of pts) water = Math.min(water, M.riverDist(px, pz) - M.riverHalf(pz));
  let occ = Infinity, occWho = '';
  for (const o of ALL) { if (o.fam === 'RoadMarkers') continue;
    for (const [px, pz] of pts) { const d = Math.hypot(px - o.x, pz - o.z) - o.box.circR - 0.7; if (d < occ) { occ = d; occWho = o.url; } } }
  let sib = Infinity, sibWho = '', sibIdx = 0;
  MINE.forEach((o, k) => { if (o === r) return; const g = rectGap(r, o); if (g < sib) { sib = g; sibWho = o.url; sibIdx = k + 1; } });
  let rectObs = Infinity, rectWho = '';
  for (const o of RECT_OBSTACLES) { const g = rectGap(r, o); if (g < rectObs) { rectObs = g; rectWho = o.who; } }
  const gh = pts.map(([px, pz]) => M.groundHeight(px, pz));
  return { url: r.url, x: r.x, z: r.z, tier: r.tier, lim: LIM[r.url], pts, gh, yTable: M.groundHeight(r.x, r.z),
    road: +road.toFixed(2), roadWho, water: +water.toFixed(2), occ: +occ.toFixed(2), occWho,
    sib: +sib.toFixed(2), sibWho, sibIdx, rectObs: +rectObs.toFixed(2), rectWho, offlineRelief: +(Math.max(...gh) - Math.min(...gh)).toFixed(3) };
});

// ── the live surface, sampled in the running game ───────────────────────────────────────
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.png': 'image/png', '.json': 'application/json', '.wasm': 'application/wasm' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
  readFile(path.join(DIST, p), (e, b) => { if (e) { res.statusCode = 404; res.end('no ' + p); return; }
    res.setHeader('content-type', MIME[path.extname(p)] || 'application/octet-stream'); res.end(b); });
});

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
  live = await page.evaluate((list) => {
    const ctx = window.__game.world.ctx;
    return list.map((c) => {
      const ys = c.pts.map(([x, z]) => ctx.y(x, z));
      const lift = ys.map((v, i) => Math.abs(v - c.gh[i]));
      return { relief: +(Math.max(...ys) - Math.min(...ys)).toFixed(3), y: +ctx.y(c.x, c.z).toFixed(3),
        centreDelta: +(ctx.y(c.x, c.z) - c.yTable).toFixed(3), lift: +Math.max(...lift).toFixed(3) };
    });
  }, rows.map((r) => ({ pts: r.pts, gh: r.gh, x: r.x, z: r.z, yTable: r.yTable })));
} finally { await browser.close().catch(() => {}); server.close(); }

// ── verdict ─────────────────────────────────────────────────────────────────────────────
console.log(`\n# url                 x       z     tier road  limiting       water    occ   owner              sibling  solidGap  liveREL/lim  live y   lift   offline  verdict`);
let bad = 0;
rows.forEach((r, i) => {
  const o = live[i], fails = [];
  if (r.road < 0) fails.push(`road ${r.road} under the applied bar`);
  if (r.water < 1.2) fails.push(`water ${r.water}`);
  if (r.occ < 0) fails.push(`occupancy ${r.occ} (${r.occWho})`);
  if (r.sib < 0) fails.push(`sibling overlap ${r.sib} with row ${r.sibIdx} (${r.sibWho})`);
  if (r.rectObs < 0.2) fails.push(`inside solid structure ${r.rectWho}: gap ${r.rectObs} m`);
  if (o.relief > r.lim) fails.push(`live relief ${o.relief} > ${r.lim}`);
  if (o.lift > 0.35) fails.push(`standing on a structure: lift ${o.lift}`);
  if (fails.length) bad++;
  console.log(`${String(i + 1).padStart(2)} ${r.url.padEnd(20)}${String(r.x).padStart(6)}${String(r.z).padStart(7)}  ${r.tier.padEnd(4)}${('+' + r.road).padStart(5)} ${r.roadWho.padEnd(13)}${('+' + r.water).padStart(7)} ${('+' + r.occ).padStart(5)} ${r.occWho.padEnd(18)}${('+' + r.sib).padStart(8)} ${(r.rectObs >= 0 ? '+' : '') + r.rectObs + (r.rectObs < 0.2 ? '*' : ' ')}   ${(o.relief + '/' + r.lim).padStart(11)} ${String(o.y).padStart(7)} ${String(o.lift).padStart(6)}  ${String(r.offlineRelief).padStart(6)}   ${fails.length ? 'FAIL ' + fails.join(', ') : 'ok'}`);
});
const minOf = (k) => Math.min(...rows.map((r) => r[k]));
console.log(`\nrows ${rows.length}   RULE FAILURES ${bad}`);
console.log(`worst solid-structure gap ${minOf('rectObs')} m (needs >= +0.2 m; * marks a failure) | worst road margin ${minOf('road')} m beyond the applied bar (width/2 + 3.25 = the 3 m rule + 0.25 corner margin)`);
console.log(`worst water margin ${minOf('water')} m (rule +1.2) | worst occupancy ${minOf('occ')} m | worst sibling gap ${minOf('sib')} m`);
console.log(`worst LIVE relief ${Math.max(...live.map((o) => o.relief))} m | worst structure lift ${Math.max(...live.map((o) => o.lift))} m | worst |placed y - groundHeight| ${Math.max(...live.map((o) => Math.abs(o.centreDelta)))} m`);
// machine-readable copy, so the tags in RoadMarkers.ts can be GENERATED from this audit
// instead of retyped by hand (two of this lane's early tag numbers were wrong precisely
// because they were retyped).
writeFileSync('/tmp/opencode/roadprobe/audit.json', JSON.stringify({
  ts: new Date().toISOString(), rows: rows.map((r, i) => ({ i: i + 1, url: r.url, x: r.x, z: r.z, tier: r.tier,
    road: r.road, roadWho: r.roadWho, water: r.water, occ: r.occ, occWho: r.occWho, sib: r.sib, sibWho: r.sibWho, sibIdx: r.sibIdx,
    relief: live[i].relief, lim: r.lim, lift: live[i].lift, y: live[i].y, offlineRelief: r.offlineRelief })),
  worstRoad: minOf('road'), worstWater: minOf('water'), worstOcc: minOf('occ'), worstSib: minOf('sib'),
  worstRelief: Math.max(...live.map((o) => o.relief)), worstLift: Math.max(...live.map((o) => o.lift)), failures: bad,
}, null, 2));
console.log('wrote /tmp/opencode/roadprobe/audit.json');
process.exit(bad ? 1 : 0);
