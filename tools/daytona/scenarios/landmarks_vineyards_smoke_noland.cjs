// landmarks_vineyards_smoke_noland.cjs — the SAME smoke run as landmarks_vineyards_smoke.cjs
// with the landmark packs ablated out (?noland=1), so a smoke failure can be ATTRIBUTED
// instead of asserted: if the identical rows fail with the packs gone, this lane's props are
// not what broke them.
//
// Why a file instead of `--scenario-env SMOKE_EXTRA_QUERY=noland=1`: run_playtest.py PARSES
// --scenario-env (line 577) and never reads a.scenario_env anywhere, so the flag is dead — my
// l3-vineyards-6 "ablation" ran the plain URL and its 3b_smoke.json url proves it. That is a
// harness bug worth its own ticket; it is not mine to fix in a read-only shared tool.
//
// Why it requires out of /app/tools: run_playtest.py uploads ONE file as /app/scenario.cjs, so
// a sibling require('./x.cjs') cannot resolve (l3-vineyards-8 died exactly that way). The repo
// tarball IS extracted at /app, so the real module is there.
process.env.SMOKE_EXTRA_QUERY = 'noland=1';
const fs = require('fs');
const CANDIDATES = ['/app/tools/daytona/scenarios/landmarks_vineyards_smoke.cjs',
  __dirname + '/landmarks_vineyards_smoke.cjs'];
const target = CANDIDATES.find((c) => { try { return fs.existsSync(c); } catch (e) { return false; } });
if (!target) {
  const msg = { scenario: 'landmarks_vineyards_smoke_noland', pass: false,
    error: 'smoke driver module not found in any of ' + CANDIDATES.join(', ') };
  try { fs.mkdirSync(process.argv[3] || '.', { recursive: true }); } catch (e) {}
  try { fs.writeFileSync((process.argv[3] || '.') + '/summary.json', JSON.stringify(msg, null, 2)); } catch (e) {}
  console.log(JSON.stringify(msg)); process.exit(1);
}
require(target);
