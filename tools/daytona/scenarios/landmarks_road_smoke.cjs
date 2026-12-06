// landmarks_road_smoke.cjs — DAYTONA evidence, in-sandbox REAL gameplay smoke
// (lane world-landmarks-forma, worker forma-road-markers, round 3).
// ---------------------------------------------------------------------------
// WHY THIS FILE EXISTS. run_playtest.py runs the scenario phase with
// step_timeout=240 s, and tools/gameplay_smoke.cjs is a full playthrough that can
// exceed that under SwiftShader. So instead of sharing a 240 s window with a visual
// audit pass (landmarks_road.cjs, which keeps its own env-gated spawn for runs with a
// bigger budget), this scenario spends the ENTIRE window on the smoke and nothing else:
// it spawns the repo's real smoke at t≈0 against the sandbox's own preview server, then
// only polls for its done-marker. No browser is opened by this wrapper at all, so every
// cycle in the sandbox goes to the smoke under test.
//
// The claim recorded here is the smoke's OWN exit code and its OWN 3b_smoke.json
// counts — pass / fail / UNMEASURABLE — because an UNMEASURABLE row is not a pass and
// must never be read as one (that identity mistake is what the smoke's own header
// warns about). The loot trio rows are quoted by name.
//
// Contract: node landmarks_road_smoke.cjs <URL> <OUT_DIR> -> telemetry.json, exit 0/1
// ---------------------------------------------------------------------------
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const URL_ = process.argv[2] || 'http://127.0.0.1:4173/';
const OUT = process.argv[3] || '/app/artifacts';
// Leave room for marker flush + artifact copy inside the pipeline's 240 s step.
const DEADLINE_MS = Number(process.env.ROAD_SMOKE_DEADLINE_MS || 220000);
const SMOKE = '/app/tools/gameplay_smoke.cjs';
const SMOKE_OUT = '/app/playtests/dev';
const LOG = path.join(OUT, 'gameplay_smoke_output.txt');
const MARK = path.join(OUT, '_smoke_exit');
fs.mkdirSync(OUT, { recursive: true });

const readIf = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch (e) { return null; } };
const load = () => { try { return fs.readFileSync('/proc/loadavg', 'utf8').split(' ').slice(0, 3).join(' '); } catch (e) { return null; } };

function harvest(log) {
  // 3b_smoke.json is the smoke's own verdict; the log lines are the fallback.
  let json = null;
  for (const cand of [path.join(OUT, 'smoke.json'), path.join(SMOKE_OUT, '3b_smoke.json')]) {
    try { json = JSON.parse(fs.readFileSync(cand, 'utf8')); break; } catch (e) { /* not written yet */ }
  }
  const line = (re) => { const m = (log || '').match(re); return m ? m[0] : null; };
  return {
    json_found: !!json,
    pass: json ? json.pass : null,
    fail: json ? json.fail : null,
    unmeasurable: json ? json.unmeasurable : null,
    total: json ? json.total : null,
    admissible: json ? json.admissible : null,
    console_errors: json && json.errors ? json.errors.length : null,
    build_as_reported_by_smoke: json ? json.build : null,
    failed_rows: json && json.results ? json.results.filter((r) => r.fail).map((r) => r.name) : [],
    unmeasurable_rows: json && json.results ? json.results.filter((r) => r.unmeasurable).map((r) => `${r.name} [${r.reason || r.state}]`) : [],
    summary_line: line(/\d+\/\d+ ADMISSIBLE checks passed[^\n]*/),
    failed_line: line(/FAILED: [^\n]*/),
    unmeasurable_line: line(/UNMEASURABLE \(not counted either way\): [^\n]*/),
    harness_error: /HARNESS ERROR/.test(log || ''),
  };
}

(async () => {
  const t0 = Date.now();
  try { fs.unlinkSync(MARK); } catch (e) { /* fresh */ }
  // ENVIRONMENT SHIM (reported, not hidden): tools/gameplay_smoke.cjs requires
  // '/usr/local/lib/node_modules/playwright-core' by ABSOLUTE path — that is the host
  // global install, and it does not exist inside a Daytona sandbox, where the pipeline
  // npm-installs playwright-core into /app/node_modules. Without this the smoke dies in
  // 3 s with MODULE_NOT_FOUND and there is no verdict to quote. So the expected path is
  // linked to the real one; nothing in the repo is modified and the game is untouched.
  let shim = 'already-present';
  try {
    if (!fs.existsSync('/usr/local/lib/node_modules/playwright-core')) {
      fs.mkdirSync('/usr/local/lib/node_modules', { recursive: true });
      fs.symlinkSync('/app/node_modules/playwright-core', '/usr/local/lib/node_modules/playwright-core');
      shim = 'symlinked /usr/local/lib/node_modules/playwright-core -> /app/node_modules/playwright-core';
    }
  } catch (e) { shim = 'FAILED: ' + String(e); }
  // The boot params are the lane's established seams for running this harness under software
  // rendering, and both are recorded in telemetry so nothing is hidden:
  //   tier=low   the deterministic quality tier (this family's own fps gate is measured at low)
  //   hour=13    the noon pose, so this run and the visual A/B pairs are the same instant
  //   scale=0.5  render scale. SwiftShader gives this valley 2-3 fps at full res, and the
  //              harness's own 140 ms wait seam then misses frames it is not testing for -
  //              the mine family measured the same thing (6027f18). Half scale is the lane's
  //              answer; it changes pixel count, not a single assertion.
  //   --fps-admissible  tells gameplay_smoke.cjs it MAY adjudicate the FPS row instead of
  //              recording it UNMEASURABLE. That flag exists for exactly this host: an
  //              exclusive 4-vCPU sandbox, not a shared desktop.
  // Both knobs are env-overridable, because the two archived attempts measured a trade-off
  // that belongs in the open rather than buried in a default:
  //   scale=0.5  fixes the harness's 140 ms wait seam (attempt 3: quest log + loot trio green)
  //              but the two `auto_attack` rows then fail - and the mine family's archived run
  //              at the same scale fails the SAME two rows (84/3/1), while abbey-yard's clean
  //              87/87 run was at FULL scale. So scale changes which rows go red.
  //   ROAD_SMOKE_SCALE='' selects full resolution; --fps-admissible stays on so the FPS row is
  //              adjudicated instead of UNMEASURABLE. Attempt files for every configuration are
  //              kept, and telemetry records the configuration each run used.
  // 'none' / 'off' / 'full' / '' all select FULL resolution. This exists because attempt 5 was
  // launched with `--scenario-env ROAD_SMOKE_SCALE=` (empty value) and still booted at 0.5 -
  // an empty assignment never reached the scenario process, so the knob's own empty path was
  // never exercised. A knob that silently does nothing is worse than no knob, so the literal
  // env value the process actually saw is recorded in telemetry (env_as_seen).
  const RAW_SCALE = process.env.ROAD_SMOKE_SCALE === undefined ? '<unset>' : process.env.ROAD_SMOKE_SCALE;
  const SCALE = /^\s*(none|off|full)?\s*$/i.test(RAW_SCALE) && RAW_SCALE !== '<unset>' ? ''
    : (RAW_SCALE === '<unset>' ? '0.5' : RAW_SCALE.trim());
  const FPSAD = process.env.ROAD_SMOKE_FPS_ADMISSIBLE !== '0';
  const url = (() => { try { const x = new URL(URL_); x.searchParams.set('tier', 'low'); x.searchParams.set('hour', '13'); if (SCALE) x.searchParams.set('scale', SCALE); return x.toString(); } catch (e) { return URL_; } })();
  const out = fs.openSync(LOG, 'w');
  const child = spawn('node', [SMOKE, url].concat(FPSAD ? ['--fps-admissible'] : []), { cwd: '/app', detached: true, stdio: ['ignore', out, out],
    env: Object.assign({}, process.env, { GIT_SHA: process.env.BUILD_SHA || 'unlabelled', BUILD_CLASS: 'daytona in-sandbox (road lane)' }) });
  child.on('exit', (code) => { try { fs.writeFileSync(MARK, String(code == null ? -1 : code)); } catch (e) { /* gone */ } });
  child.unref();
  console.log(`[road-smoke] spawned ${SMOKE} pid=${child.pid} url=${url} deadline=${DEADLINE_MS}ms load=${load()} playwright=${shim}`);

  let exit = null, timedOut = false;
  while (Date.now() - t0 < DEADLINE_MS) {
    const m = readIf(MARK);
    if (m != null) { exit = Number(m); break; }
    await new Promise((r) => setTimeout(r, 2000));
  }
  if (exit == null) { timedOut = true; try { process.kill(-child.pid, 'SIGKILL'); } catch (e) { try { child.kill('SIGKILL'); } catch (e2) { /* already dead */ } } }
  await new Promise((r) => setTimeout(r, 1200));

  const log = readIf(LOG) || '';
  // copy the smoke's own artifacts next to this telemetry so the JSON is downloadable
  const copied = [];
  try {
    const j = path.join(SMOKE_OUT, '3b_smoke.json');
    if (fs.existsSync(j)) { fs.copyFileSync(j, path.join(OUT, 'smoke.json')); copied.push('smoke.json'); }
  } catch (e) { /* non-fatal */ }
  try {
    for (const f of fs.readdirSync(SMOKE_OUT)) {
      if (/^3b_.*\.(jpg|jpeg|png)$/.test(f)) {
        try { fs.copyFileSync(path.join(SMOKE_OUT, f), path.join(OUT, f)); copied.push(f); } catch (e) { /* skip a locked frame */ }
      }
    }
  } catch (e) { /* smoke never got to writing shots */ }

  const harvest_ = harvest(log);
  const RESULT = {
    scenario: 'landmarks_road_smoke',
    ok: !timedOut && exit === 0 && harvest_.json_found && harvest_.fail === 0 && !harvest_.harness_error,
    exit_code: exit,
    timed_out: timedOut,
    deadline_ms: DEADLINE_MS,
    wall_s: Math.round((Date.now() - t0) / 100) / 10,
    cmd: `node ${SMOKE} ${url}`,
    playwright_core_shim: shim,
    smoke_boot_params: { tier: 'low', hour: '13', scale: SCALE || 'full resolution', flag: FPSAD ? '--fps-admissible' : 'none',
      env_as_seen: { ROAD_SMOKE_SCALE: RAW_SCALE, ROAD_SMOKE_FPS_ADMISSIBLE: process.env.ROAD_SMOKE_FPS_ADMISSIBLE === undefined ? '<unset>' : process.env.ROAD_SMOKE_FPS_ADMISSIBLE },
      why: 'lane seams for software rendering: scale=0.5 keeps the harness wait seam honest at SwiftShader frame rates; --fps-admissible lets the FPS row be adjudicated on an exclusive sandbox' },
    load_at_start: load(),
    load_at_end: load(),
    artifacts_copied: copied,
    counts: harvest_,
    tail: log.trim().split('\n').slice(-24).join('\n').slice(0, 4000),
  };
  fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(Object.assign({ ts: new Date().toISOString(), url: URL_, smoke_url: url }, RESULT), null, 2));
  console.log(JSON.stringify(RESULT).slice(0, 20000));
  process.exit(RESULT.ok ? 0 : 1);
})().catch((e) => {
  const msg = { scenario: 'landmarks_road_smoke', ok: false, error: String((e && e.stack) || e) };
  try { fs.writeFileSync(path.join(OUT, 'telemetry.json'), JSON.stringify(msg, null, 2)); } catch (x) { /* nothing left */ }
  try { fs.writeFileSync(MARK, '-9'); } catch (x) { /* nothing left */ }
  console.log(JSON.stringify(msg));
  process.exit(1);
});
