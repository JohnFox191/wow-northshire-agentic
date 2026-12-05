#!/usr/bin/env node
// fps_scenes.cjs — Daytona scenario wrapper for the 6-scene fps_local bench.
// ---------------------------------------------------------------------------
// The fleet uploads the scenario as /app/scenario.cjs and runs it with cwd=/app,
// but tools/perf/fps_local.cjs resolves its sibling ./lib.cjs relative to ITS
// own file (require('./lib.cjs') resolves relative to the module path, so the
// only real requirement is that the child runs with cwd=/app/tools/perf for the
// relative OUT/paths to match the local invocation contract). This wrapper is a
// faithful pass-through: same URL/out argv contract, same env (CONDITIONS,
// FPS_SECONDS, SCENES, CENSUS), same Chromium+SwiftShader flags baked into
// tools/perf/lib.cjs (byte-identical to the fleet's fps_bench scenario), and it
// forwards the child's exit code as its own. No measurement is altered here.
//
// Usage (as the fleet invokes it): node scenario.cjs <URL> <OUT_DIR>
const { spawnSync } = require('child_process');
const path = require('path');

const URL_ = process.argv[2] || 'http://127.0.0.1:4173/';
const OUT = process.argv[3] || '/app/artifacts';
const BENCH = '/app/tools/perf/fps_local.cjs';

const r = spawnSync(process.execPath, [BENCH, URL_, OUT], {
  cwd: path.dirname(BENCH), // /app/tools/perf  -> './lib.cjs' resolves
  env: process.env,        // CONDITIONS / FPS_SECONDS / SCENES / CENSUS pass through
  stdio: 'inherit',
});
process.exit(r.status == null ? 1 : r.status);
