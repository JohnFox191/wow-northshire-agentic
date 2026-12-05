'use strict';
/**
 * server.cjs — spawns/owns a local vite server for the harness and always cleans it up.
 *
 * The child is spawned detached (own process group) so that `npm run dev` → vite → node
 * grandchildren are all killed with one `process.kill(-pgid)` — no orphan servers.
 */
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { sleep } = require('./util.cjs');

function repoRoot() {
  // tools/lib/server.cjs → repo root is two levels up from tools/
  return path.resolve(__dirname, '..', '..');
}

/**
 * Default preview/dev port for the fleet. 4400 (not vite's 4173) so concurrent harness lanes on a
 * shared host never collide with each other or with a manual `vite preview` on 4173 — the Round-1
 * fleet runs several of these at once. Override with --server-cmd/--url; --no-server still defaults
 * to this port.
 */
const DEFAULT_PORT = 4400;

/** Chooses a sensible default server command for the current checkout. */
function defaultServerCmd(root = repoRoot()) {
  const hasDist = fs.existsSync(path.join(root, 'dist', 'index.html'));
  return hasDist
    ? `npm run preview -- --host 127.0.0.1 --port ${DEFAULT_PORT} --strictPort`
    : `npm run dev -- --host 127.0.0.1 --port ${DEFAULT_PORT} --strictPort`;
}

function portFromCmd(cmd) {
  const m = /--port[= ](\d{2,5})/.exec(cmd || '');
  if (m) return Number(m[1]);
  return DEFAULT_PORT;
}

/**
 * @returns {Promise<{url:string, port:number, pid:number, stop:Function, stderr:string, exited:boolean|null}>}
 * Resolves once the port answers HTTP (any status), rejects only if the server dies / times out.
 */
async function startServer({ cmd, url, cwd, timeoutMs = 90000, log = console.log }) {
  const root = cwd || repoRoot();
  const command = cmd || defaultServerCmd(root);
  const port = url ? Number(new URL(url).port || 80) : portFromCmd(command);
  const target = url || `http://127.0.0.1:${port}/`;
  log(`server: spawning "${command}" (cwd ${root})`);

  const child = spawn(command, {
    cwd: root,
    shell: true,
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' },
  });

  let stderr = '';
  let stdout = '';
  let exited = null;
  child.stdout && child.stdout.on('data', (d) => { stdout += String(d); if (stdout.length > 40000) stdout = stdout.slice(-20000); });
  child.stderr && child.stderr.on('data', (d) => { stderr += String(d); if (stderr.length > 40000) stderr = stderr.slice(-20000); });
  child.on('exit', (code, signal) => { exited = { code, signal }; });

  const stop = async () => {
    if (exited) return;
    for (const sig of ['SIGTERM', 'SIGKILL']) {
      for (const target2 of [-child.pid, child.pid]) {
        try {
          process.kill(target2, sig);
        } catch {}
      }
      const t0 = Date.now();
      while (!exited && Date.now() - t0 < 4000) await sleep(120);
      if (exited) break;
    }
    log(`server: stopped (pgid ${child.pid})`);
  };

  const t0 = Date.now();
  let lastErr = '';
  while (Date.now() - t0 < timeoutMs) {
    if (exited) {
      await stop();
      throw new Error(
        `server process exited before serving ${target} (${JSON.stringify(exited)})\nstderr tail:\n${stderr.slice(-1500)}\nstdout tail:\n${stdout.slice(-800)}`,
      );
    }
    try {
      const ac = new AbortController();
      const to = setTimeout(() => ac.abort(), 2500);
      const res = await fetch(target, { signal: ac.signal });
      clearTimeout(to);
      if (res.status < 600) {
        log(`server: answering ${target} (HTTP ${res.status}) after ${((Date.now() - t0) / 1000).toFixed(1)}s`);
        return { url: target, port, pid: child.pid, stop, get stderr() { return stderr; }, get exited() { return exited; } };
      }
    } catch (e) {
      lastErr = String(e && e.message);
    }
    await sleep(400);
  }
  await stop();
  throw new Error(`server did not answer ${target} within ${timeoutMs}ms (last error: ${lastErr})\nstderr tail:\n${stderr.slice(-1500)}`);
}

module.exports = { startServer, defaultServerCmd, portFromCmd, repoRoot };
