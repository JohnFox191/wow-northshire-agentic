/**
 * smoke_quietbox.cjs — runs the repo's OWN tools/gameplay_smoke.cjs on a QUIET machine.
 *
 * Why this exists: this host sits at load 30-120 with other lanes' Chromium fleets, and the
 * timing-shaped rows (loot/`E`, the GCD-timed auto-attack toggle) move red<->green run to run on
 * the SAME artifact. My three host arms proved the flake (88/89 then 84/89 on one bundle); they
 * could not produce a number worth quoting. A Daytona sandbox is quiet, so this prints one.
 *
 * The one obstacle is real and is NOT mine to patch in another lane's harness:
 * tools/gameplay_smoke.cjs:14 does `require('/usr/local/lib/node_modules/playwright-core')`, a
 * global host path. In the sandbox Playwright installs to /app/node_modules, so the harness dies
 * with MODULE_NOT_FOUND. The bridge is a SYMLINK in the sandbox filesystem — the harness is
 * untouched, the resolution succeeds, and the run is the repo's own code path.
 *
 * Prints one JSON line: page identity, the smoke's own summary lines, and its exit code.
 */
const fs = require('fs');
const { spawnSync } = require('child_process');

const URL0 = process.argv[2] || 'http://127.0.0.1:4173/';
const out = { url: URL0, bridge: null, exit: null, summary: [], tail: null };

try {
  fs.mkdirSync('/usr/local/lib/node_modules', { recursive: true });
  try { fs.unlinkSync('/usr/local/lib/node_modules/playwright-core'); } catch { /* absent */ }
  fs.symlinkSync('/app/node_modules/playwright-core', '/usr/local/lib/node_modules/playwright-core');
  const st = fs.statSync('/usr/local/lib/node_modules/playwright-core/package.json');
  out.bridge = { linked: true, resolvesTo: '/app/node_modules/playwright-core', ok: !!st };
} catch (e) {
  out.bridge = { linked: false, why: String(e.message).slice(0, 160) };
}
// the harness writes screenshots into playtests/dev, which the git archive does not carry
fs.mkdirSync('/app/playtests/dev', { recursive: true });

const r = spawnSync('node', ['tools/gameplay_smoke.cjs', URL0], {
  cwd: '/app', encoding: 'utf8', timeout: 20 * 60 * 1000, maxBuffer: 64 * 1024 * 1024,
});
out.exit = r.status;
out.signal = r.signal;
out.spawnError = r.error ? String(r.error.message || r.error).slice(0, 200) : null;
const all = String(r.stdout || '') + '\n' + String(r.stderr || '');
out.summary = all.split('\n').filter((l) => /ADMISSIBLE checks|FAILED:|UNMEASURABLE \(/.test(l));
if (!out.summary.length) out.tail = all.trim().split('\n').slice(-8).join(' | ').slice(0, 800);
const rows = all.match(/^(PASS|FAIL|UNMEASURABLE)\b/gm) || [];
out.rows = { pass: rows.filter((x) => x === 'PASS').length, fail: rows.filter((x) => x === 'FAIL').length, unmeasurable: rows.filter((x) => x === 'UNMEASURABLE').length };

console.log(JSON.stringify(out));
process.exit(out.summary.length && out.exit !== null ? 0 : 1);
