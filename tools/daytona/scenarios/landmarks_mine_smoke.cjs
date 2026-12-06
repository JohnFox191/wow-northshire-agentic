// landmarks_mine_smoke.cjs — companion to landmarks_mine.cjs (same pattern the
// abbey-yard sibling established on this lane).
// ---------------------------------------------------------------------------
// WHY A SEPARATE RUN: run_playtest.py caps every scenario at 240 s (step_timeout=240).
// The visual-evidence scenario (3 boots + 15 s fps window + probes) fills that window;
// tools/gameplay_smoke.cjs is a full standalone smoke with its own loads and waits, so
// the two cannot share one exec. This companion runs the real gameplay smoke in its own
// sandbox against the same `git archive HEAD` build and records its exit code verbatim.
//
// Contract: node landmarks_mine_smoke.cjs <URL> <OUT_DIR> -> telemetry.json + summary, exit 0/1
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

// RENDER-SCALE ACCOMMODATION (run 1 + run 2 evidence, stamped in both telemetry.json files):
// Daytona SwiftShader runs this tree at ~2-3 fps (p50 400-500 ms). gameplay_smoke drives a few
// of its waits on WALL-clock 140-400 ms windows (gameplay_smoke.cjs:110), so at 2 fps the
// loot-trio / GAME-KEY1 read-outs land one frame late and flap between runs (run1: GAME-KEY1
// red, loot green; run2: loot red, GAME-KEY1 green — same 2.5 fps sandbox class both times).
// The smoke tests GAME LOGIC, not pixels, so this companion boots the game at ?scale=0.5:
// quarter the fragment load, more frames, the harness waits fit, and the assertions are
// unchanged. The full-resolution visual scenario (landmarks_mine.cjs) is unaffected and every
// pixel claim in this family rides THAT, not this file.
const SCALED = URL_ + (URL_.includes('?') ? '&' : '?') + 'scale=0.5';
const RESULT = { scenario: 'landmarks_mine_smoke', url: URL_, smoke_url: SCALED, budget_s: BUDGET_S,
  build_sha_note: 'gameplay_smoke runs against the same git-archive-HEAD build as landmarks_mine.cjs; page build==unknown by design (git stripped from the sandbox tarball)' };
const save = () => { RESULT.elapsed_s_wall = Math.round((Date.now() - T0) / 100) / 10;
  try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(RESULT, null, 2)); } catch (e) {} };
save();

try {
  const timeoutMs = Math.max(30000, Math.round((timeLeft() - 8) * 1000));
  const r = spawnSync('node', ['/app/tools/gameplay_smoke.cjs', SCALED],
    { cwd: '/app', encoding: 'utf8', timeout: timeoutMs, maxBuffer: 1 << 26 });
  RESULT.exit_code = r.status;
  RESULT.killed = !!r.error && r.error.code === 'ETIMEDOUT';
  RESULT.stdout_tail = String(r.stdout || '').trim().split('\n').slice(-12).join('\n').slice(0, 1600);
  RESULT.stderr_tail = String(r.stderr || '').trim().split('\n').slice(-8).join('\n').slice(0, 800);
  const fails = String(r.stdout || '').split('\n').filter((l) => /^FAIL/.test(l));
  RESULT.fail_rows = fails.length;
  RESULT.fail_list = fails.slice(0, 20);
  try { const j = JSON.parse(fs.readFileSync('/app/playtests/dev/3b_smoke.json', 'utf8'));
    RESULT.smoke_counts = { pass: j.pass, fail: j.fail, unmeasurable: j.unmeasurable };
    RESULT.failed_names = (j.results || []).filter((x) => x.ok === false).map((x) => x.name).slice(0, 15);
    fs.copyFileSync('/app/playtests/dev/3b_smoke.json', path.join(OUT, 'gameplay_smoke.json'));
  } catch (e) { RESULT.smoke_json = 'unreadable: ' + String(e).slice(0, 160); }
} catch (e) { RESULT.error = String(e).slice(0, 300); }

RESULT.pass = RESULT.exit_code === 0 && !RESULT.killed;
RESULT.ok = RESULT.pass; save();
console.log(JSON.stringify(RESULT).slice(0, 6000));
process.exit(RESULT.pass ? 0 : 1);
