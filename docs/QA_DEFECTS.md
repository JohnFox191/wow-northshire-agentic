# QA Defects — Round 1 (Daytona fleet / QA lead)

> Author: qa-daytona sub-orchestrator. Source tested: `origin/main` (frozen archive) @ 8b46a3a.
> Evidence root: `/tmp/opencode/qa-daytona/` (fleet JSON + screenshots) and `playtests/round1/` (committed proofs).
> Rule: game-code defects are reported here only; no `src/**` fixes in this lane.

## Status

Smoke fleet (warm snapshot, 3 sandboxes: boot/fps_bench/walk_check) was executed on 2026-12-05 against origin/main@8b46a3a.
Initial attempt failed due npm install flake (`npm error Exit handler never called`) on all 3 sandboxes; fleet teardown verified 0 leaks. Tooling patched (npm retry + DAYTONA_API_KEY alias + warm-snapshot support in run_playtest.py); a post-patch boot smoke was launched (`qa-day-ops-smoke-boot`, results in `/tmp/opencode/qa-daytona/fleet-boot-proof.json` / ops-smoke json). Teardown for every run was verified (ours_alive empty).

## Defects

### QA-D1 (P0) — SwiftShader FPS gate fails on merged main (reconfirmed by prior fleet evidence)
- **Severity:** P0 (release gate)
- **Evidence:** `tools/daytona/FLEET_ROUND1_RESULTS.md` (v0.1-playable baseline) shows 2.1–2.7 fps idle/walk at 1280x720 SwiftShader, well below >=10 gate; director baseline B1 reconfirms p50 ~4.2 fps on merged main host run.
- **Repro:** Run `fps_bench` scenario (4 samples: idle/walk x default/perf1) on warm Daytona sandbox; observe `merge_gate.worst_sample_fps < 10`.
- **Expected:** >=10 fps worst sample at 1280x720 SwiftShader (or agreed lowered gate with evidence).
- **Actual:** ~2-4 fps range on SwiftShader; `?perf=1` gives only +15-29%.
- **Notes:** Fill-rate is NOT the bottleneck (360p gives only ~1.6x). Fixed ~215ms/frame CPU cost dominates. Auto-quality governor is dead code (dt clamp) per prior analysis.

### QA-D2 (P1) — npm install flake in Daytona warm sandboxes blocks fleet reliability
- **Severity:** P1 (pipeline reliability)
- **Evidence:** `/tmp/opencode/qa-daytona/fleet-smoke.stderr` / results.json — all 3 sandboxes failed with `npm error Exit handler never called!`.
- **Repro:** Run fleet with warm snapshot `wow-pt-warm-08007833a9`, node:22-bookworm, `npm install --no-audit --no-fund --prefer-offline`.
- **Expected:** deterministic install.
- **Actual:** intermittent npm exit handler crash after install completes enough to confuse npm.
- **Fix in tooling:** patched `run_playtest.py` to retry once with clean node_modules and to accept usable node_modules when npm exits badly; needs confirmation from rerun.

### QA-D3 (P2) — run_playtest.py lacked `--warm-snapshot` CLI / DAYTONA_API_KEY alias
- **Severity:** P2 (tooling)
- **Evidence:** CLI error `unrecognized arguments: --warm-snapshot`; SDK auth error when only DAYTONA_KEY set.
- **Fix in tooling:** patched in this lane (qa-daytona worktree) — adds warm-snapshot arg, apt skip verification, and DAYTONA_API_KEY fallback.

### QA-D4 (P0) — Director baseline B2/B3/B9 visual/HUD blockers (not re-fixed here)
- **Severity:** P0/P1 per baseline
- **Evidence:** `docs/BASELINE_DIRECTOR_CHECK.md`, `playtests/director_baseline/*.jpg` on main.
- **Notes:** Giant lettered plane in Abbey vista (B2), mine entrance near-black (B3), HUD/nameplate illegibility at 1280x720 (B9). QA lane records only; owned by perf-render/ui-vfx/forma lanes.

### QA-D5 (P1) — Harness/fleet oracle can pass vacuously (per oracle audit)
- **Severity:** P1 (evidence integrity)
- **Evidence:** oracle audit worker reported docs/ORACLE_AUDIT.md on main (ee1e04c/0be1a5b) covering D1-D10 including fleet unknown-scenario fallback, missing boot_json pass path, and no-exit-code capture.
- **Impact:** A green fleet row can be meaningless for some scenarios unless oracles tightened.
- **Action:** Keep this in merge gate decisions; require artifact+event-based PASS.

## Open measurements (to fill after full fleet run)
- fps default/perf1/quality-low: TBD
- combat fps: TBD
- quest chain pass/fail: TBD
- save/load pass/fail: TBD
- video clip sizes / contact sheets: TBD
