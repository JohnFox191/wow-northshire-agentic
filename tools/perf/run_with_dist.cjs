#!/usr/bin/env node
// run_with_dist.cjs — run a harness command against a dist directory THIS process serves.
// ---------------------------------------------------------------------------
// Background servers on this host get reaped mid-run (observed: three detached
// `vite preview` processes killed with SIGTERM while a lane worked), and a half-dead
// port that still answers 200 is exactly how a lane once measured a stranger's bundle.
// So: no long-lived server. Own the server for the lifetime of ONE command, hand the
// command the URL, print the bundle name read out of the served index.html, and exit
// with the child's exit code.
//
//   DIST=dist PORT=4780 node tools/perf/run_with_dist.cjs -- node tools/gameplay_smoke.cjs %URL%
const fs = require('fs'), path = require('path'), http = require('http');
const { spawn } = require('child_process');
const DIST = path.resolve(process.env.DIST || 'dist');
const PORT = +(process.env.PORT || 4780);
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2' };
const argv = process.argv.slice(2);
if (argv[0] === '--') argv.shift();
if (!argv.length) { console.log('usage: DIST=<dir> node run_with_dist.cjs -- <cmd> [args with %URL%]'); process.exit(2); }

const html = fs.readFileSync(path.join(DIST, 'index.html'), 'utf8');
const bundle = (html.match(/assets\/index-[\w-]+\.js/) || ['(none)'])[0];
console.log(`serving ${DIST} on 127.0.0.1:${PORT} · index.html names bundle ${bundle}`);
const srv = http.createServer((req, res) => {
  let u = decodeURIComponent((req.url || '/').split('?')[0]);
  if (u === '/' || u === '') u = '/index.html';
  const file = path.join(DIST, path.normalize(u).replace(/^(\.\.[/\\])+/, ''));
  if (!file.startsWith(DIST) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); res.end('nope'); return; }
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
  res.end(fs.readFileSync(file));
});
srv.listen(PORT, '127.0.0.1', () => {
  const url = `http://127.0.0.1:${PORT}/`;
  const cmd = argv.map((a) => a.replace(/%URL%/g, url));
  console.log('child: ' + cmd.join(' '));
  const child = spawn(cmd[0], cmd.slice(1), { stdio: 'inherit', env: process.env, cwd: process.cwd() });
  const bye = (code) => { try { srv.close(); } catch { /* ignore */ } process.exit(code == null ? 1 : code); };
  child.on('exit', bye);
  child.on('error', (e) => { console.log('spawn failed: ' + e); bye(127); });
});
