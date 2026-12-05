// landmarks_abbey_yard_smoke.cjs — companion to landmarks_abbey_yard.cjs.
// ---------------------------------------------------------------------------
// WHY A SEPARATE RUN: run_playtest.py caps every scenario at 240 s (step_timeout=240). The visual
//   evidence run (before/after + fps + 30 s dummy screencast) fills that window; tools/gameplay_smoke.cjs
//   is a full standalone smoke with its own loads and a 60 s kill-wait loop, so the two cannot share
//   one exec. The spec asks that "the scenario also spawns gameplay_smoke and records its exit code" —
//   this companion does exactly that, in its own sandbox, and writes a telemetry.json the reviewer
//   joins with the visual run's.
//
// Contract: node landmarks_abbey_yard_smoke.cjs <URL> <OUT_DIR> -> telemetry.json + summary, exit 0/1
// ---------------------------------------------------------------------------
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const URL_ = process.argv[2] || 'http://127.0.0.1:4173/';
const OUT = process.argv[3] || '/app/artifacts';
fs.mkdirSync(OUT, { recursive: true });
const T0 = Date.now();
const BUDGET_S = +(process.env.BUDGET_S || 215);
const timeLeft = () => BUDGET_S - (Date.now() - T0) / 1000;

// so gameplay_smoke's hardcoded require('/usr/local/lib/node_modules/playwright-core') resolves
try { fs.mkdirSync('/usr/local/lib/node_modules', { recursive: true });
  fs.symlinkSync('/app/node_modules/playwright-core', '/usr/local/lib/node_modules/playwright-core'); } catch (e) {}

const RESULT = { scenario: 'landmarks_abbey_yard_smoke', url: URL_, budget_s: BUDGET_S,
  expected_head_sha: 'af7b3ed',
  build_sha_note: "gameplay_smoke runs against the same `git archive HEAD`@af7b3ed build; page build==='unknown' by design (git stripped from sandbox tarball)" };
const save = () => { RESULT.elapsed_s_wall = Math.round((Date.now() - T0) / 100) / 10;
  try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(RESULT, null, 2)); } catch (e) {} };
save();

try {
  const timeoutMs = Math.max(30000, Math.round((timeLeft() - 8) * 1000));
  const r = spawnSync('node', ['/app/tools/gameplay_smoke.cjs', URL_],
    { cwd: '/app', encoding: 'utf8', timeout: timeoutMs, maxBuffer: 1 << 26 });
  RESULT.exit_code = r.status;
  RESULT.killed = !!r.error && r.error.code === 'ETIMEDOUT';
  RESULT.stdout_tail = String(r.stdout || '').trim().split('\n').slice(-12).join('\n').slice(0, 1600);
  RESULT.stderr_tail = String(r.stderr || '').trim().split('\n').slice(-8).join('\n').slice(0, 800);
  const fails = String(r.stdout || '').split('\n').filter((l) => /^FAIL/.test(l));
  RESULT.fail_rows = fails.length;
  RESULT.fail_list = fails.slice(0, 20);
} catch (e) { RESULT.error = String(e).slice(0, 300); }

RESULT.pass = RESULT.exit_code === 0 && !RESULT.killed;
RESULT.ok = RESULT.pass; save();
console.log(JSON.stringify(RESULT).slice(0, 6000));
process.exit(RESULT.pass ? 0 : 1);
