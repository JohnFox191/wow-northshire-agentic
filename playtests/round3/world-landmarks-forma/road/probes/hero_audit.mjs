// "Is it actually on screen?" audit for the road family.
// =========================================================
// mesh.visible === true and "17/17 placed" do NOT mean a player can see a prop. The lane has
// already been bitten by exactly that gap once (vineyards fix c378d22, "count EFFECTIVELY visible
// meshes"), and I found it here myself: I posed a close-up of row 14 and could not find my fence
// in the frame. This probe answers it with geometry instead of opinion.
//
// For each of my 17 rows it picks a LEGAL camera stance — 7 m from the row's front face, on a side
// that is bare ground, outside the vineyard barn collider and outside the trellis band — teleports
// the real player there, aims at the prop with the same debug seams the Daytona scenario uses,
// waits for frames to advance, then projects the prop's true .glb footprint box (8 corners) into
// screen pixels through the live camera matrices. A row passes when its projected box overlaps the
// viewport and its centre distance is <= 12 m.
//
// Usage: LIVE_PORT=4390 node hero_audit.mjs [--shots]
import { createRequire } from 'node:module';
import { writeFileSync, unlinkSync, readFileSync, existsSync, readdirSync, readFile } from 'fs';
import http from 'http'; import path from 'path';
const ROOT = '/root/orca/workspaces/wow-northshire-agentic/forma-road-markers';
const DIST = ROOT + '/dist', PORT = Number(process.env.LIVE_PORT || 4390);
const SHOTS = process.argv.includes('--shots');
const nodeRequire = createRequire(ROOT + '/package.json');
const { build } = nodeRequire('esbuild');
const { chromium } = nodeRequire('/usr/local/lib/node_modules/playwright-core');

const entry = '/tmp/opencode/roadprobe/_ha.mjs', bundle = '/tmp/opencode/roadprobe/bha.mjs';
writeFileSync(entry, `
export { groundHeight } from '${ROOT}/src/world/Terrain.ts';
export { LANDMARKS, ABBEY } from '${ROOT}/src/data/layout.ts';
`);
await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: bundle, logLevel: 'error' });
unlinkSync(entry);
const M = await import('file://' + bundle);

const cache = {};
function boxOf(abs) {
  const buf = readFileSync(abs); const jl = buf.readUInt32LE(12);
  const j = JSON.parse(buf.slice(20, 20 + jl).toString('utf8'));
  const accs = (j.meshes || []).flatMap((mm) => mm.primitives.map((pr) => j.accessors[pr.attributes.POSITION])).filter((a) => a && a.min);
  const mn = [0, 1, 2].map((k) => Math.min(...accs.map((a) => a.min[k])));
  const mx = [0, 1, 2].map((k) => Math.max(...accs.map((a) => a.max[k])));
  return { hx: (mx[0] - mn[0]) / 2, hz: (mx[2] - mn[2]) / 2, hy: (mx[1] - mn[1]) / 2, top: mx[1] };
}
const boxCached = (a) => cache[a] || (cache[a] = boxOf(a));
function constsOf(txt) {
  const env = { Math, LANDMARKS: M.LANDMARKS, ABBEY: M.ABBEY };
  for (const line of txt.split('\n')) {
    const m = line.match(/^\s*(?:export\s+)?const ([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(.+?)\s*(?:;|$)/);
    if (!m) continue;
    const rhs = m[2].replace(/\/\/.*$/, '').trim(); if (!rhs) continue;
    if (!/^(\{[^]*\}|true|false|'[^']*'|-?[\d.]+|[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)$/.test(rhs)) continue;
    try { env[m[1]] = Function(...Object.keys(env), 'return (' + rhs + ')')(...Object.values(env)); } catch (e) { /* unresolved */ }
  }
  return env;
}
const evalNum = (e, env) => { try { return Number(Function(...Object.keys(env), 'return (' + e + ')')(...Object.values(env))); } catch (x) { return NaN; } };

// my own table, straight out of the shipped source
const src = readFileSync(ROOT + '/src/world/landmarks/RoadMarkers.ts', 'utf8'), env = constsOf(src);
const rowRe = /url: '([^']+)',\s*x: ([^,]+),\s*z: ([^,]+),\s*rotY: ([^,]+),[^\n]{0,220}?minTier: '(\w+)',/g;
const ROWS = []; let m;
while ((m = rowRe.exec(src))) {
  const x = evalNum(m[2], env), z = evalNum(m[3], env), ry = evalNum(m[4], env);
  const abs = ROOT + `/public/models/landmarks/road/${m[1]}.glb`;
  if (!existsSync(abs)) continue;
  ROWS.push({ url: m[1], x, z, rotY: Number.isFinite(ry) ? ry : 0, tier: m[5], box: boxCached(abs) });
}
if (ROWS.length !== 17) { console.error('ABORT: parsed ' + ROWS.length + ' of 17 rows'); process.exit(3); }
// the two rectangles a camera must not be stood inside (barn collider: page log + Vineyard.ts:220)
const RECTS = [{ who: 'vineyard_barn_collider', x0: 76.25, x1: 91.75, z0: 33.75, z1: 44.25 },
  { who: 'vineyard_trellis_band', x0: 58.2, x1: 93.4, z0: 53.0, z1: 69.7 }];
const inRect = (x, z) => RECTS.find((r) => x > r.x0 - 0.5 && x < r.x1 + 0.5 && z > r.z0 - 0.5 && z < r.z1 + 0.5);

// stance candidates: front face first (that is the side the model was built to be seen from)
function stances(r) {
  const f = [Math.sin(r.rotY), Math.cos(r.rotY)], sd = [Math.cos(r.rotY), -Math.sin(r.rotY)], out = [];
  for (const d of [[f[0], f[1]], [-f[0], -f[1]], [sd[0], sd[1]], [-sd[0], -sd[1]]])
    for (const dist of [7, 8.5, 5.5]) {
      const x = +(r.x + d[0] * dist).toFixed(2), z = +(r.z + d[1] * dist).toFixed(2);
      const blocked = inRect(x, z);
      if (blocked) continue;
      const gh = M.groundHeight(x, z);
      out.push({ x, z, dist, gh: +gh.toFixed(2), bearing: +Math.atan2(d[0], d[1]).toFixed(2) });
    }
  return out;
}

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.png': 'image/png', '.json': 'application/json', '.wasm': 'application/wasm' };
const server = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
  readFile(path.join(DIST, p), (e, b) => { if (e) { res.statusCode = 404; res.end('no'); return; }
    res.setHeader('content-type', MIME[path.extname(p)] || 'application/octet-stream'); res.end(b); }); });
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const OUT = '/tmp/opencode/roadprobe/shots';
try {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  await page.goto(`http://127.0.0.1:${PORT}/?nosave=1&tier=full`, { waitUntil: 'networkidle', timeout: 90000 });
  for (let i = 0; i < 14; i++) {
    const ph = await page.evaluate(() => { try { return window.__WOW_DEBUG__ ? window.__WOW_DEBUG__.state().phase : null; } catch (e) { return null; } }).catch(() => null);
    if (ph === 'play') break;
    try { await page.locator('#boot-card .boot-go').first().click({ timeout: 3000 }); } catch (e) { await page.mouse.click(640, 360).catch(() => {}); }
    await page.waitForTimeout(500);
  }
  await page.waitForTimeout(2500);
  const camInfo = await page.evaluate(() => { const g = window.__game; return { fov: g.camera.fov, near: g.camera.near, far: g.camera.far, aspect: +g.camera.aspect.toFixed(3) }; });
  console.log(`camera: fov ${camInfo.fov} near ${camInfo.near} far ${camInfo.far} aspect ${camInfo.aspect}\n`);

  // POSE_CHECK="px,pz,ax,az" — instead of visiting every row, hold ONE stance and report where
  // every row lands in the frame from it. This is how a photograph gets chosen: it answers "what
  // is actually in frame from this pose, and is my prop clear of the avatar's column?"
  if (process.env.POSE_CHECK) {
    const [px, pz, ax, az] = process.env.POSE_CHECK.split(',').map(Number);
    await page.evaluate((a) => { window.__WOW_DEBUG__.teleport(a[0], a[1], { face: [a[2], a[3]] }); window.__WOW_DEBUG__.aimAt(a[2], a[3]); }, [px, pz, ax, az]);
    const f0 = await page.evaluate(() => window.__frames()).catch(() => 0);
    for (let k = 0; k < 24; k++) { const f = await page.evaluate(() => window.__frames()).catch(() => f0); if (f - f0 >= 6) break; await page.waitForTimeout(200); }
    const seen = await page.evaluate((rows) => {
      const g = window.__game, cam = g.camera; cam.updateMatrixWorld(true);
      const V = Object.getPrototypeOf(cam.position).constructor, W = window.innerWidth, H = window.innerHeight;
      const ndc = (p) => { const v = new V(p[0], p[1], p[2]); v.applyMatrix4(cam.matrixWorldInverse).applyMatrix4(cam.projectionMatrix); return [v.x, v.y, v.z]; };
      return rows.map((r) => {
        const px8 = r.corners.map((c) => { const n = ndc(c); return [(n[0] * 0.5 + 0.5) * W, (1 - (n[1] * 0.5 + 0.5)) * H, n[2]]; });
        const inF = px8.filter((p) => p[2] > -1 && p[2] < 1 && p[0] >= 0 && p[0] <= W && p[1] >= 0 && p[1] <= H).length;
        const cx = (px8[0][0] + px8[1][0] + px8[2][0] + px8[3][0]) / 4;
        const d = Math.hypot(cam.position.x - r.x, cam.position.y - r.y, cam.position.z - r.z);
        return { i: r.i, url: r.url, x: r.x, z: r.z, corners_in_frame: inF, dist: +d.toFixed(1),
          box: [Math.min(...px8.map((p) => p[0])), Math.min(...px8.map((p) => p[1])), Math.max(...px8.map((p) => p[0])), Math.max(...px8.map((p) => p[1]))].map((v) => Math.round(v)),
          clear_of_avatar: Math.abs(cx - W / 2) > 150 };
      });
    }, ROWS.map((r, k) => ({ i: k + 1, url: r.url, x: r.x, z: r.z, y: 0.5, corners: cornerList(r) })));
    const inframe = seen.filter((r) => r.corners_in_frame >= 2);
    console.log(`stance (${px},${pz}) aim (${ax},${az}) — ${inframe.length} of 17 rows have corners in frame:`);
    for (const r of inframe) console.log(`   row ${String(r.i).padStart(2)} ${r.url.padEnd(19)} ${r.dist} m | px box ${JSON.stringify(r.box)} | corners ${r.corners_in_frame}/8 | ${r.clear_of_avatar ? 'CLEAR of the avatar column' : 'behind the avatar column'}`);
    if (SHOTS) { const { mkdirSync } = await import('fs'); mkdirSync(OUT, { recursive: true }); await page.screenshot({ path: OUT + '/posecheck.png', timeout: 90000 }); console.log('wrote shots/posecheck.png'); }
    { await browser.close().catch(() => {}); server.close(); process.exit(0); }
  }
  const results = [];
  for (let i = 0; i < ROWS.length; i++) {
    const r = ROWS[i], st = stances(r);
    if (!st.length) { results.push({ i: i + 1, url: r.url, verdict: 'NO LEGAL STANCE' }); continue; }
    let best = null;
    for (const s of st) {
      await page.evaluate((a) => { window.__WOW_DEBUG__.teleport(a[0], a[1], { face: [a[2], a[3]] }); window.__WOW_DEBUG__.aimAt(a[2], a[3]); },
        [s.x, s.z, r.x, r.z]);
      const f0 = await page.evaluate(() => window.__frames()).catch(() => 0);
      for (let k = 0; k < 24; k++) { const f = await page.evaluate(() => window.__frames()).catch(() => f0); if (f - f0 >= 6) break; await page.waitForTimeout(200); }
      const proj = await page.evaluate((a) => {
        const g = window.__game, cam = g.camera; cam.updateMatrixWorld(true);
        const V = Object.getPrototypeOf(cam.position).constructor;
        const ndc = (p) => { const v = new V(p[0], p[1], p[2]); v.applyMatrix4(cam.matrixWorldInverse).applyMatrix4(cam.projectionMatrix); return [v.x, v.y, v.z]; };
        const W = window.innerWidth, H = window.innerHeight;
        const pts = a.corners.map(ndc);
        const px = pts.map((p) => [(p[0] * 0.5 + 0.5) * W, (1 - (p[1] * 0.5 + 0.5)) * H, p[2]]);
        const inside = px.filter((p) => p[2] > -1 && p[2] < 1 && p[0] >= 0 && p[0] <= W && p[1] >= 0 && p[1] <= H).length;
        const box = [Math.min(...px.map((p) => p[0])), Math.min(...px.map((p) => p[1])), Math.max(...px.map((p) => p[0])), Math.max(...px.map((p) => p[1]))];
        const c = ndc([a.cx, a.cy, a.cz]);   // ndc() returns an ARRAY [x,y,z]
        const camD = Math.hypot(cam.position.x - a.cx, cam.position.y - a.cy, cam.position.z - a.cz);
        const p = window.__WOW_DEBUG__.player();
        const playerD = p ? Math.hypot(p.x - a.cx, p.z - a.cz) : NaN;
        return { W, H, inside, box: box.map((v) => Math.round(v)), centre_px: [Math.round((c[0] * 0.5 + 0.5) * W), Math.round((1 - (c[1] * 0.5 + 0.5)) * H)], behind: c[2] < -1 || c[2] > 1, camD: +camD.toFixed(1), playerD: +playerD.toFixed(1), cam_y: +cam.position.y.toFixed(2), player: p ? [+p.x.toFixed(1), +p.z.toFixed(1)] : null };
      }, { corners: cornerList(r), cx: r.x, cy: (await rowY(page, r.x, r.z)) + r.box.hy, cz: r.z });
      proj.stance = s;
      if (!best || proj.inside > best.inside) best = proj;
      if (proj.inside >= 4 && !proj.behind) break;
    }
    const onScreen = best.inside >= 2 && !best.behind && best.camD <= 18 && best.playerD <= 12;
    const band = best.box[0] < 640 && best.box[2] > 640; // does it sit behind the avatar's column?
    const row = { i: i + 1, url: r.url, x: r.x, z: r.z, tier: r.tier, stance: [best.stance.x, best.stance.z], player_at: best.player,
      camDist: best.camD, playerDist: best.playerD, camY: best.cam_y, behind_avatar_column: band, centre_px: best.centre_px, box_px: best.box, corners_in_frame: best.inside, behind_cam: best.behind, verdict: onScreen ? 'on screen' : 'NOT ON SCREEN' };
    results.push(row);
    console.log(`row ${String(row.i).padStart(2)} ${row.url.padEnd(19)} stance ${JSON.stringify(row.stance)} player ${JSON.stringify(row.player_at)} | cam ${row.camDist} m (player ${row.playerDist} m)${row.behind_avatar_column ? ' [behind avatar column]' : ''} | centre ${JSON.stringify(row.centre_px)} px box ${JSON.stringify(row.box_px)} | corners in frame ${row.corners_in_frame}/8 | ${row.verdict}`);
    if (SHOTS && (i >= 12 || !onScreen)) { await page.screenshot({ path: `${OUT}/row${i + 1}_${r.url}.png`, timeout: 90000 }); }
  }
  const bad = results.filter((r) => r.verdict !== 'on screen');
  console.log(`\n${results.length} rows | on screen ${results.length - bad.length} | problems ${bad.length}` + (bad.length ? ': ' + bad.map((b) => `row ${b.i} ${b.url} (${b.verdict})`).join(', ') : ''));
  writeFileSync('/tmp/opencode/roadprobe/hero_audit.json', JSON.stringify({ camera: camInfo, results }, null, 1));
  console.log('wrote hero_audit.json' + (SHOTS ? ' + shots/' : ''));
} finally { await browser.close().catch(() => {}); server.close(); }

async function rowY(page, x, z) { const v = await page.evaluate((a) => { try { return window.__game.world.ctx.y(a[0], a[1]); } catch (e) { return null; } }, [x, z]);
  return Number.isFinite(v) ? v : 0; }
function cornerList(r) {
  const c = Math.cos(r.rotY), s = Math.sin(r.rotY), out = [];
  for (const tx of [-1, 1]) for (const ez of [-1, 1]) for (const uy of [0, r.box.top])
    out.push([+(r.x + c * tx * r.box.hx + s * ez * r.box.hz).toFixed(3), +(uy).toFixed(3), +(r.z - s * tx * r.box.hx + c * ez * r.box.hz).toFixed(3)]);
  return out;
}
