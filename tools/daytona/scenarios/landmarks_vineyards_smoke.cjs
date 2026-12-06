// ---------------------------------------------------------------------------
// landmarks_vineyards_smoke.cjs — the real-gameplay half of the forma-vineyards lane
// evidence, given its OWN Daytona run.
//
// Why a separate run: tools/daytona/run_playtest.py caps a scenario exec at 240 s
// (step_timeout=240 at run_playtest.py:445-446). This lane's visual driver
// (landmarks_vineyards.cjs) already spends most of that on presence, prop-crop pixel pairs
// and two 15 s counted-fps windows; my l3-vineyards-2 run that tried to do both died at
// `scenario: 240.1s`. A full gameplay smoke (boot card, dialogue, quest accept, walking,
// combat, loot, bags, chat, death & release) cannot be squeezed into what is left, and a
// truncated smoke is not a claim. So this file does ONE thing:
//
//   node /app/tools/gameplay_smoke.cjs <URL>
//
// for real, and reports its exit code, its own tri-state check tally, and its 3b_smoke.json.
// Two things this harness has to survive to run at all, both reported instead of assumed:
//   (1) gameplay_smoke.cjs does `require('/usr/local/lib/node_modules/playwright-core')` —
//       an ABSOLUTE host path that does not exist in a Daytona sandbox, so the sandbox gets a
//       symlink into /app/node_modules. If that cannot be created the run is reported
//       NOT-RUNNABLE-IN-SANDBOX with the reason, never as a game failure.
//   (2) provenance: the page the smoke drives must be the bundle THIS sandbox built, so the
//       served index.html is read over HTTP and compared with /app/dist/assets.
//
// The smoke owns its own browser and closes it itself; this driver opens no browser at all,
// so there is nothing to leak in a finally block — it still wraps the child in try/finally to
// make sure the artifacts are written whatever the child does.
//
// Contract: node landmarks_vineyards_smoke.cjs <URL> <OUT_DIR>
//           -> <OUT_DIR>/{summary.json,3b_smoke.json}, exit 0 iff the smoke exited 0.
// ---------------------------------------------------------------------------
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const URL_ = process.argv[2] || 'http://127.0.0.1:4173/?nosave=1';
// /app exists only inside a Daytona sandbox; defaulting OUT there on a host would mkdir /app
// just to write a file, so fall back to a repo-local path when there is no sandbox.
const OUT = process.argv[3] || (fs.existsSync('/app') ? '/app/artifacts'
  : path.join(process.cwd(), 'playtests', 'dev', 'smoke_driver_local'));
fs.mkdirSync(OUT, { recursive: true });
// the smoke's own budget: the exec cap is 240 s, so leave ~35 s for setup + artifacts
const BUDGET_MS = Number(process.env.SMOKE_BUDGET_MS || 200000);
// SMOKE_EXTRA_QUERY (e.g. 'noland=1') ablates the landmark packs so a smoke failure can be
// attributed; SMOKE_FLAGS (e.g. '--fps-admissible') passes the smoke's own fps tri-state flag.
const EXTRA = (process.env.SMOKE_EXTRA_QUERY || '').trim();
const FLAGS = (process.env.SMOKE_FLAGS || '').trim();
const TARGET = EXTRA ? URL_ + (URL_.indexOf('?') >= 0 ? '&' : '?') + EXTRA : URL_;
const t0 = Date.now();
const el = () => Math.round((Date.now() - t0) / 100) / 10;

// ── (2) provenance before anything else: what bundle is this sandbox serving? ──
let provenance = null;
try {
  const html = execSync('curl -s ' + JSON.stringify(URL_), { encoding: 'utf8', timeout: 30000 });
  const served = Array.from(new Set((html.match(/assets\/index-[A-Za-z0-9_-]+\.js/g) || []).map((m) => m.split('/').pop())));
  let own = []; try { own = fs.readdirSync('/app/dist/assets').filter((f) => /^index-.*\.js$/.test(f)).sort(); } catch (e) {}
  let stamp = null; try { stamp = JSON.parse(fs.readFileSync('/app/SRC_STAMP.json', 'utf8')); } catch (e) {}
  provenance = { served_bundle: served, own_dist_bundle: own,
    served_matches_own_dist: own.length === 0 ? 'unknown (no /app/dist here)'
      : (served.length && served.every((f) => own.indexOf(f) >= 0) ? 'VERIFIED' : 'MISMATCH'),
    src_stamp: stamp };
} catch (e) { provenance = { error: String(e) }; }

// ── (1) make the smoke's hard-coded playwright path resolve inside the sandbox ──
let link = { ok: false, how: null, error: null };
// If the absolute path already resolves (a host with playwright-core installed globally),
// leave it ALONE: `ln -sfn X Y` where Y is an existing DIRECTORY does not fail, it drops a
// nested symlink inside it — litter that looks like a working link. I found out by running
// this file once on the host by accident; it created
// /usr/local/lib/node_modules/playwright-core/playwright-core -> /app/node_modules/...
try {
  execSync('node -e "require(\'/usr/local/lib/node_modules/playwright-core/package.json\')"',
    { encoding: 'utf8', timeout: 30000 });
  link = { ok: true, how: 'already resolvable at the absolute host path; nothing created' };
} catch (e) { /* genuinely absent: create the symlink below */ }
if (!link.ok) try {
  const out = execSync('mkdir -p /usr/local/lib/node_modules '
    + '&& ln -sfn /app/node_modules/playwright-core /usr/local/lib/node_modules/playwright-core '
    + '&& node -e "console.log(require(\'/usr/local/lib/node_modules/playwright-core/package.json\').version)"',
    { encoding: 'utf8', timeout: 60000 });
  link = { ok: true, how: 'symlink /usr/local/lib/node_modules/playwright-core -> /app/node_modules/playwright-core',
    playwright_version: out.trim().split('\n').pop() };
} catch (e) {
  link = { ok: false, error: String((e.stdout || '') + (e.stderr || '') || e.message).slice(0, 400) };
}

let smoke = null;
try {
  if (!link.ok) {
    smoke = { cmd: 'node /app/tools/gameplay_smoke.cjs ' + TARGET, ran: false, exit_code: null,
      status: 'NOT-RUNNABLE-IN-SANDBOX',
      reason: 'gameplay_smoke.cjs requires playwright-core at the absolute host path '
        + '/usr/local/lib/node_modules/playwright-core and the symlink could not be created: ' + link.error,
      wall_s: el() };
  } else {
    let out = ''; let code = 0; let timedOut = false;
    try {
      out = execSync('node /app/tools/gameplay_smoke.cjs ' + JSON.stringify(TARGET) + (FLAGS ? ' ' + FLAGS : '') + ' 2>&1',
        { encoding: 'utf8', timeout: BUDGET_MS, maxBuffer: 32 * 1024 * 1024 });
    } catch (e) {
      out = String((e.stdout || '') + (e.stderr || '') || e.message);
      timedOut = /ETIMEDOUT|timed out/i.test(String(e.message || '')) && typeof e.status !== 'number';
      code = typeof e.status === 'number' ? e.status : (timedOut ? null : 1);
    }
    // the smoke's own record: <repo>/playtests/dev/3b_smoke.json relative to /app/tools
    let rec = null; let recPath = null;
    for (const cand of ['/app/playtests/dev/3b_smoke.json', '/app/playtests/dev/smoke.json']) {
      if (fs.existsSync(cand)) { recPath = cand; break; }
    }
    if (recPath) {
      try {
        rec = JSON.parse(fs.readFileSync(recPath, 'utf8'));
        fs.copyFileSync(recPath, path.join(OUT, '3b_smoke.json'));
      } catch (e) { rec = { parse_error: String(e) }; }
    }
    // tally whatever tri-state shape the smoke's record carries (never assume a key exists)
    let tally = null;
    if (rec && Array.isArray(rec.results)) {
      tally = { results: rec.results.length,
        pass: rec.results.filter((r) => r.ok === true).length,
        fail: rec.results.filter((r) => r.ok === false).length,
        unmeasurable: rec.results.filter((r) => r.ok === null || r.ok === undefined).length,
        failed_names: rec.results.filter((r) => r.ok === false).map((r) => r.name).slice(0, 20) };
    } else if (rec && typeof rec === 'object') {
      tally = { record_top_level_keys: Object.keys(rec).slice(0, 40) };
    }
    smoke = { cmd: 'node /app/tools/gameplay_smoke.cjs ' + URL_, ran: true, exit_code: code,
      status: timedOut ? 'KILLED AT ' + BUDGET_MS + 'ms SANDBOX BUDGET (the smoke did not finish inside the runner\'s 240 s exec cap)'
        : (code === 0 ? 'GREEN' : 'NON-ZERO EXIT'),
      wall_s: el(), record_file: recPath ? recPath + ' (copied to artifacts/3b_smoke.json)' : 'NOT FOUND',
      tally, flags: FLAGS || 'none', tail: out.slice(-2500) };
  }
} finally {
  const summary = {
    scenario: 'landmarks_vineyards_smoke',
    url_used: TARGET, ablation_query: EXTRA || 'none', smoke_flags: FLAGS || 'none',
    pass: smoke && smoke.exit_code === 0,
    gameplay_smoke_exit: smoke ? smoke.exit_code : null,
    gameplay_smoke_status: smoke ? smoke.status : 'driver crashed',
    playwright_linkable: link.ok, playwright_version: link.playwright_version || null,
    sandbox_budget_ms: BUDGET_MS,
    tally: smoke ? smoke.tally : null,
    provenance: provenance ? provenance.served_matches_own_dist : null,
    provenance_detail: provenance,
    wall_s: el(),
    note: 'This is the lane\'s only real-gameplay claim. It is the conjunction of this file\'s '
      + 'gameplay_smoke_exit and landmarks_vineyards/summary.json that the lane is scored on; '
      + 'neither file imputes the other.',
  };
  try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify({ summary, smoke, link }, null, 2)); } catch (e) {}
  try { fs.writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify(summary, null, 2)); } catch (e) {}
  console.log(JSON.stringify(summary));
}
process.exit(smoke && smoke.exit_code === 0 ? 0 : 1);
