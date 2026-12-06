// run_gameplay_smoke.cjs — DAYTONA scenario: run the repo's OFFICIAL acceptance smoke
// (tools/gameplay_smoke.cjs) inside an ephemeral cloud sandbox instead of the shared host.
// ---------------------------------------------------------------------------
// Why this exists: the shared B300 host has been running at loadavg 90-140 with 3 GB free of
// 340, and a full smoke run gets OOM-killed before it finishes — measured, not assumed: the
// lane worker's two attempts died, and a lane-owner attempt died at row 41 of 87. Rows that
// complete are then measured in a 5-7 fps world, which produces red SETS THAT MOVE
// (a Digit6 press swallowed inside one GCD window here, six loot rows there). So a smoke
// number from that host is not a fact about the build. The fleet protocol's answer is:
// run it on a quiet sandbox.
//
// This scenario adds nothing to the assertions. It runs the repo's own smoke UNMODIFIED and
// carries back its verbatim output plus the bundle it actually measured, so the provenance
// chain (source commit -> built bundle -> served bundle -> rows) is intact.
//
//   node run_gameplay_smoke.cjs [URL] [OUT_DIR] -> ONE JSON line, exit 0/1.
'use strict';
const fs = require('fs'), path = require('path'), { execFileSync, execSync } = require('child_process');
const { chromium } = (() => { for (const m of ['playwright-core', '/app/node_modules/playwright-core', '/usr/local/lib/node_modules/playwright-core']) { try { return require(m); } catch (e) { /* next */ } } throw new Error('playwright-core not resolvable'); })();

const URL_ = (process.argv[2] || 'http://127.0.0.1:4173/').replace(/\?.*$/, '');
const OUT = process.argv[3] || '/app/artifacts'; fs.mkdirSync(OUT, { recursive: true });

(async () => {
  // 1) provenance FIRST: what the sandbox built, and what it is actually serving.
  //    A port answering proves nothing about which artifact is on it.
  const distHtml = (() => { try { return fs.readFileSync('/app/dist/index.html', 'utf8'); } catch { return ''; } })();
  const built = (/assets\/(index-[A-Za-z0-9_-]+\.js)/.exec(distHtml) || [])[1] || null;
  let served = null;
  try {
    const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true,
      args: ['--no-sandbox', '--disable-dev-shm-usage'] });
    const page = await browser.newPage();
    await page.goto(URL_, { waitUntil: 'domcontentloaded' });
    served = (/assets\/(index-[A-Za-z0-9_-]+\.js)/.exec(await page.content()) || [])[1] || null;
    await browser.close();
  } catch (e) { served = `probe_failed: ${String(e).slice(0, 120)}`; }
  const commit = (() => { try { return execSync('git -C /app rev-parse HEAD 2>/dev/null || cat /app/.lane-commit 2>/dev/null || echo unknown', { encoding: 'utf8' }).trim(); } catch { return 'unknown'; } })();

  if (built && served && built !== served) {
    console.log(JSON.stringify({ row: 'official_gameplay_smoke', state: 'FAIL', why: `served ${served} != built ${built} — refusing to report rows from a stranger's build`, commit, built, served }));
    process.exit(1);
  }

  // 1a) The repo's smoke does `require('/usr/local/lib/node_modules/playwright-core')` — a HOST
  //     global path. The sandbox installed it under /app/node_modules instead, so without this
  //     the run dies at MODULE_NOT_FOUND and reports nothing at all.
  try {
    execSync('mkdir -p /usr/local/lib/node_modules && ln -sfn /app/node_modules/playwright-core /usr/local/lib/node_modules/playwright-core', { stdio: 'ignore' });
  } catch { /* best effort: the smoke's own require will say what happened */ }

  // 1b) Provenance across the archive boundary. vite bakes `git rev-parse --short HEAD` into the
  //     JS bundle (vite.config.ts:12) and `git archive` carries no .git, so the sandbox's JS hash
  //     CANNOT equal the host's even for identical source — comparing them would be a false alarm.
  //     The CSS hash has no git stamp, so EQUAL CSS is the real cross-check that both sides built
  //     the same styles; a CSS that differs means the archive was not this tree.
  // So: report BOTH hashes of what the sandbox built and served. The comparison against the host
  // build happens on the HOST, where both are actually readable — pretending to compare them in
  // here would be theatre, since the host's dist is not mounted in the sandbox.
  const cssOf = (t) => (/assets\/(index-[A-Za-z0-9_-]+\.css)/.exec(t) || [])[1] || null;
  const sandboxCss = cssOf(distHtml);

  // 2) the official smoke, unmodified, as its own process so a crash is a row and not a hole.
  const args = ['/app/tools/gameplay_smoke.cjs', URL_];
  let out = '', code = 0, killed = false;
  try {
    out = execFileSync('node', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 20 * 60 * 1000 });
  } catch (e) {
    out = (e.stdout || '') + (e.stderr || '');
    code = typeof e.status === 'number' ? e.status : 1;
    killed = e.signal === 'SIGKILL' || /out of memory|heap overflow/i.test(out);
  }
  fs.writeFileSync(path.join(OUT, 'gameplay_smoke.log'), out);

  const passes = (out.match(/^PASS/gm) || []).length;
  const fails = (out.match(/^FAIL/gm) || []).length;
  const uns = (out.match(/^UNMEASURABLE/gm) || []).length;
  const summary = (/(\d+)\/(\d+) ADMISSIBLE checks passed/.exec(out) || [])[0] || null;
  const failedRows = ((/FAILED: (.*)/.exec(out) || [])[1] || '').trim();
  const load = (() => { try { return fs.readFileSync('/proc/loadavg', 'utf8').trim().split(' ').slice(0, 3).join(' '); } catch { return 'unknown'; } })();

  const state = killed ? 'UNMEASURABLE' : (fails === 0 && summary ? 'PASS' : 'FAIL');
  const res = {
    row: 'official_gameplay_smoke', state, commit, built, served, css: sandboxCss, summary, passes, fails, unmeasurable: uns,
    failedRows, exitCode: code, killedByResource: killed, host: 'daytona-sandbox', loadavg: load,
    note: 'tools/gameplay_smoke.cjs run unmodified in an ephemeral sandbox. Provenance: built===served is asserted here; the JS hash cannot equal the host build because vite stamps git HEAD into it and `git archive` carries no .git, but the CSS hash has no git stamp, so compare `css` against the host dist on the host.',
  };
  fs.writeFileSync(path.join(OUT, 'smoke_result.json'), JSON.stringify(res, null, 2));
  console.log(JSON.stringify(res));
  process.exit(state === 'PASS' ? 0 : 1);
})();
