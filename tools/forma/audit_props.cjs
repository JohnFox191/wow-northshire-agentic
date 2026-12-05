#!/usr/bin/env node
/*
 * tools/forma/audit_props.cjs
 *
 * Standalone GLB audit harness for the shipped Forma hero props in public/models/.
 *
 * It spawns its OWN static file server for the repo root, drives a headless
 * chromium that loads three.js's GLTFLoader, parses EVERY public/models/*.glb,
 * and counts per file:
 *   - tris_drawn  : sum of triangles over every MESH NODE INSTANCE (a node that
 *                   reuses a geometry via forma inst() counts again — the GPU pays
 *                   per node). index ? index.count/3 : position.count/3.
 *   - tris_unique : sum of triangles over DISTINCT geometries only.
 *   - meshes      : number of distinct BufferGeometries (≈ glTF mesh count).
 *   - mats        : number of distinct materials (names are collected too).
 *   - nodes       : total Object3D count in the parsed scene.
 *   - KB          : content-length bytes / 1024.
 *
 * Budget: <= 4000 drawn tris AND <= 300 KB  ->  PASS.
 * Exit code 1 if ANY file is unparseable, over budget, or the page logs a console
 * error / throws. Zero console page errors expected.
 *
 * Deps: node http/fs/path, global playwright-core, repo node_modules/three (served
 * as ES modules to the page). No other third-party deps.
 */

'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');

// Global playwright-core (installed once on the VM). Absolute require so the
// script works regardless of NODE_PATH.
let chromium;
try {
  ({ chromium } = require('/usr/local/lib/node_modules/playwright-core'));
} catch (e) {
  try {
    ({ chromium } = require('playwright-core'));
  } catch (e2) {
    console.error('FATAL: cannot require playwright-core (tried absolute + NODE_PATH).', e.message);
    process.exit(1);
  }
}

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const MODELS_DIR = path.join(REPO_ROOT, 'public', 'models');
const CHROMIUM_BIN = process.env.CHROMIUM_BIN || '/usr/bin/chromium';

// --- port selection: env AUDIT_PORT only if within 4310-4319, else 4313 ------
function pickPort() {
  const env = parseInt(process.env.AUDIT_PORT || '', 10);
  let base = (Number.isFinite(env) && env >= 4310 && env <= 4319) ? env : 4313;
  return { base };
}

// --- content types: module scripts MUST be served as text/javascript ---------
const MIME = {
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.json': 'application/json',
  '.css': 'text/css',
  '.html': 'text/html',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.glb': 'application/octet-stream',
  '.gltf': 'model/gltf+json',
  '.bin': 'application/octet-stream',
  '.wasm': 'application/wasm',
};
function mimeFor(p) {
  return MIME[path.extname(p).toLowerCase()] || 'application/octet-stream';
}

// --- harness page (inline route) ---------------------------------------------
function harnessHtml() {
  return `<!DOCTYPE html><html><head><meta charset="utf-8">
<title>GLB Audit Harness</title>
<link rel="icon" href="data:,">
<script type="importmap">
{ "imports": { "three": "/node_modules/three/build/three.module.js" } }
</script>
<style>html,body{background:#111;color:#eee;font:12px monospace;margin:0;padding:8px}</style>
</head><body>
<pre id="o">booting…</pre>
<script type="module">
window.__AUDIT__ = null;
window.__AUDIT_ERR__ = null;
(async () => {
  const log = (m) => { const o = document.getElementById('o'); if (o) o.textContent += '\\n' + m; };
  try {
    const THREE = await import('three');
    const { GLTFLoader } = await import('/node_modules/three/examples/jsm/loaders/GLTFLoader.js');
    const files = await (await fetch('/__files__')).json();
    const loader = new GLTFLoader();
    const results = [];
    const countTris = (g) => {
      if (!g) return 0;
      const idx = g.getIndex();
      const pos = g.getAttribute('position');
      return idx ? idx.count / 3 : (pos ? pos.count / 3 : 0);
    };
    for (const f of files) {
      const entry = { name: f.name, url: f.url, ok: false, tris_drawn: 0, tris_unique: 0,
        meshes: 0, nodes: 0, mat_count: 0, mats: [], kb: 0, bytes: 0, content_length: null, error: null };
      try {
        const resp = await fetch(f.url);
        entry.content_length = resp.headers.get('content-length');
        const buf = await resp.arrayBuffer();
        entry.bytes = buf.byteLength;
        entry.kb = +(entry.bytes / 1024).toFixed(1);
        const gltf = await new Promise((res, rej) => loader.parse(buf, '', res, rej));
        const root = gltf.scene || (gltf.scenes && gltf.scenes[0]);
        if (!root) throw new Error('parsed gltf has no scene');
        const geoTris = new Map();
        const matSet = new Set();
        const matObjSet = new Set();
        let drawn = 0, nodeCount = 0;
        root.traverse((o) => {
          nodeCount++;
          const isMesh = o.isMesh || o.isInstancedMesh;
          if (!isMesh) return;
          let t = countTris(o.geometry);
          if (o.isInstancedMesh) t *= (o.count || 1);
          drawn += t;
          if (o.geometry && !geoTris.has(o.geometry.uuid)) geoTris.set(o.geometry.uuid, countTris(o.geometry));
          const mm = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of mm) {
            if (!m) continue;
            matObjSet.add(m.uuid);
            if (m.name) matSet.add(m.name);
          }
        });
        let uniq = 0;
        for (const v of geoTris.values()) uniq += v;
        entry.tris_drawn = Math.round(drawn);
        entry.tris_unique = Math.round(uniq);
        entry.meshes = geoTris.size;
        entry.nodes = nodeCount;
        entry.mats = [...matSet].sort();
        entry.mat_count = matSet.size;
        entry.mat_objects = matObjSet.size; // distinct material objects (forma can re-export a
        // recipe under duplicate entries with the same name: mats is names, mat_objects is objects)
        entry.ok = true;
        log(f.name + ': ' + entry.tris_drawn + ' drawn tris');
      } catch (e) {
        entry.error = String((e && e.message) || e);
        log('ERR ' + f.name + ': ' + entry.error);
      }
      results.push(entry);
    }
    window.__AUDIT__ = results;
  } catch (e) {
    window.__AUDIT_ERR__ = String((e && e.message) || e);
    window.__AUDIT__ = [];
    log('FATAL ' + window.__AUDIT_ERR__);
  }
})();
</script>
</body></html>`;
}

// --- static file server for the repo root ------------------------------------
function createServer() {
  const server = http.createServer((req, res) => {
    let pathname;
    try {
      pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    } catch (e) {
      res.writeHead(400).end('bad url');
      return;
    }

    if (pathname === '/__files__') {
      const list = [];
      try {
        for (const name of fs.readdirSync(MODELS_DIR)) {
          if (name.toLowerCase().endsWith('.glb')) {
            list.push({ name, url: '/public/models/' + encodeURIComponent(name) });
          }
        }
      } catch (e) { /* ignore */ }
      list.sort((a, b) => a.name.localeCompare(b.name));
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(list));
      return;
    }

    if (pathname === '/__harness__') {
      const html = harnessHtml();
      res.writeHead(200, { 'Content-Type': 'text/html', 'Content-Length': Buffer.byteLength(html), 'Cache-Control': 'no-store' });
      res.end(html);
      return;
    }

    // static file under repo root, guarding against traversal
    const rel = path.normalize(pathname).replace(/^(\.\.[/\\])+/, '').replace(/^[/\\]+/, '');
    const abs = path.join(REPO_ROOT, rel);
    if (!abs.startsWith(REPO_ROOT)) {
      res.writeHead(403).end('forbidden');
      return;
    }
    fs.stat(abs, (err, st) => {
      if (err || !st.isFile()) { res.writeHead(404).end('not found: ' + pathname); return; }
      res.writeHead(200, {
        'Content-Type': mimeFor(abs),
        'Content-Length': st.size,
        'Cache-Control': 'no-store',
      });
      fs.createReadStream(abs).pipe(res);
    });
  });
  server.on('error', (e) => { server.__listenError = e; });
  return server;
}

function listenWithFallback(server, base) {
  // try base, then base..4319, then 4310..base-1 — all within the allowed band.
  const order = [];
  for (let p = base; p <= 4319; p++) order.push(p);
  for (let p = 4310; p < base; p++) order.push(p);
  return new Promise((resolve, reject) => {
    let i = 0;
    const attempt = () => {
      if (i >= order.length) { reject(new Error('no free port in 4310-4319')); return; }
      const port = order[i++];
      const onError = (e) => {
        server.removeListener('listening', onListen);
        if (e && e.code === 'EADDRINUSE') { attempt(); }
        else { reject(e); }
      };
      const onListen = () => { server.removeListener('error', onError); resolve(port); };
      server.once('error', onError);
      server.once('listening', onListen);
      server.listen(port, '127.0.0.1');
    };
    attempt();
  });
}

function fmtRow(r) {
  const name = (r.name.replace(/\.glb$/i, '')).padEnd(22);
  const drawn = String(r.ok ? r.tris_drawn : '—').padStart(9);
  const uniq = String(r.ok ? r.tris_unique : '—').padStart(10);
  const meshes = String(r.ok ? r.meshes : '—').padStart(6);
  const mats = String(r.ok ? (r.mat_objects > r.mat_count ? `${r.mat_count}/${r.mat_objects}` : r.mat_count) : '—').padStart(7);
  const kb = r.ok ? (r.kb.toFixed(1) + ' KB').padStart(10) : '—'.padStart(10);
  let status;
  if (!r.ok) status = 'FAIL(parse)';
  else if (r.tris_drawn <= 4000 && r.kb <= 300) status = 'PASS';
  else status = 'FAIL(budget)';
  return `${name} | ${drawn} | ${uniq} | ${meshes} | ${mats} | ${kb} | ${status}`;
}

async function main() {
  const { base } = pickPort();
  const server = createServer();
  let browser = null;
  let failExit = 0;
  let port = null;
  const t0 = Date.now();

  try {
    port = await listenWithFallback(server, base);
    const origin = `http://127.0.0.1:${port}`;

    browser = await chromium.launch({
      executablePath: CHROMIUM_BIN,
      args: ['--headless=new', '--no-sandbox', '--disable-gpu'],
    });

    const page = await browser.newPage();
    const consoleErrors = [];
    const pageErrors = [];
    page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
    page.on('pageerror', (err) => pageErrors.push(String(err && err.message || err)));

    const resp = await page.goto(origin + '/__harness__', { waitUntil: 'domcontentloaded', timeout: 30000 });
    if (!resp || resp.status() !== 200) { throw new Error('harness page failed to load: ' + (resp && resp.status())); }

    await page.waitForFunction('window.__AUDIT__ !== null', null, { timeout: 45000 });
    const auditErr = await page.evaluate(() => window.__AUDIT_ERR__);
    const results = await page.evaluate(() => window.__AUDIT__);

    // --- print table -----------------------------------------------------------
    const header =
      'name'.padEnd(22) + ' | ' + 'tris_drawn'.padStart(9) + ' | ' + 'tris_unique'.padStart(10) +
      ' | ' + 'meshes'.padStart(6) + ' | ' + 'mats*'.padStart(7) + ' | ' + 'KB'.padStart(10) + ' | status';
    const sep = '-'.repeat(header.length);
    console.log('');
    console.log(`GLB AUDIT  (limits: <= 4000 drawn tris, <= 300 KB)   server :${port}   ${results.length} file(s)`);
    console.log(sep);
    console.log(header);
    console.log(sep);

    let anyFail = false;
    for (const r of results) {
      console.log(fmtRow(r));
      const rowFail = !r.ok || r.tris_drawn > 4000 || r.kb > 300;
      if (rowFail) anyFail = true;
      // per-file detail (material names, node count, errors, byte provenance)
      const bits = [];
      if (r.ok) {
        bits.push('nodes=' + r.nodes);
        bits.push('content-length=' + (r.content_length || ('' + r.bytes)));
        bits.push('mats=[' + r.mats.join(', ') + ']');
      } else {
        bits.push('ERROR=' + r.error);
      }
      console.log('    → ' + bits.join('  '));
    }
    console.log(sep);
    console.log('mats* = distinct material NAMES; name/objects when forma re-exports a recipe under duplicate entries (e.g. 7/13).');

    if (auditErr) { console.log('PAGE FATAL: ' + auditErr); anyFail = true; }

    // --- console / page errors ------------------------------------------------
    if (consoleErrors.length || pageErrors.length) {
      anyFail = true;
      console.log('PAGE ERRORS: console=' + consoleErrors.length + ' page=' + pageErrors.length);
      consoleErrors.slice(0, 10).forEach((e) => console.log('   console: ' + e));
      pageErrors.slice(0, 10).forEach((e) => console.log('   pageerr: ' + e));
    } else {
      console.log('PAGE ERRORS: none (0 console errors, 0 page errors)');
    }

    console.log(`elapsed ${((Date.now() - t0) / 1000).toFixed(1)}s`);
    failExit = anyFail ? 1 : 0;
  } catch (e) {
    console.error('HARNESS FATAL: ' + ((e && e.stack) || e));
    failExit = 1;
  } finally {
    if (browser) { try { await browser.close(); } catch (e) {} }
    await new Promise((resolve) => { try { server.close(() => resolve()); } catch (e) { resolve(); } });
  }
  process.exit(failExit);
}

main();
