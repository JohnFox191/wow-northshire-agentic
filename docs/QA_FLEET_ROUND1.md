# QA Fleet Round 1 — Daytona Playtest Report

**Author:** qa-daytona sub-orchestrator (Level-2)  
**Branch:** `qa/daytona-fleet-round1` (worktree)  
**Source under test:** `origin/main` frozen archive @ `8b46a3a` (extracted to `/tmp/opencode/qa-daytona/src`)  
**Warm snapshot:** `wow-pt-warm-08007833a9` (ACTIVE, node:22-bookworm + chromium/ffmpeg/imagemagick)  
**Fleet tooling:** `tools/daytona/fleet.py` + `tools/daytona/run_playtest.py` (patched in this lane for npm retry + warm-snapshot CLI + DAYTONA_API_KEY alias)

## 1. Infra proof (smoke)

### 1.1 Warm snapshot
- Snapshot: `wow-pt-warm-08007833a9` (ACTIVE) confirmed via Daytona SDK.
- Warm boot skips apt (chromium verified present). Per prior fleet results: create ~2.1s, apt 0.0s on warm.

### 1.2 Smoke fleet (3 sandboxes, warm)
Command:
```bash
source /root/.daytona_env && export DAYTONA_API_KEY="$DAYTONA_KEY"
python3 tools/daytona/fleet.py --matrix /tmp/opencode/qa-daytona/smoke_matrix.yaml \
  --src /tmp/opencode/qa-daytona/src --out /tmp/opencode/qa-daytona/fleet-smoke \
  --warm-snapshot wow-pt-warm-08007833a9 --budget 18m --parallel 3
```

Result (2026-12-05): **3/3 failed at npm install** due `npm error Exit handler never called!` (npm flake on warm image). Wall 199.4s.  
**Teardown proof:** `teardown.verified=true`, `ours_alive=[]`, `swept_deleted=0` (all 3 deleted by per-scenario finally; sweep found none left). `other_alive` contained only unrelated `perf-*` sandboxes (not touched).  
Sandbox ids (all ours, all deleted): `qa-boot-smoke 9d28c852-7ec8-4edd-b0cb-2d664410ff9f`, `qa-fps-smoke 3a09764e-50b0-4eb7-9e4e-47eef8acf219`, `qa-walk-smoke fa056003-e84f-41d5-82ee-1ba9fa2b1a49`.

### 1.3 Tooling fix applied
- `tools/daytona/run_playtest.py`: npm install retry/clean on exit-handler flake; accepts `--warm-snapshot`; skips apt when warm snapshot has chromium; accepts `DAYTONA_API_KEY` alias.
- `tools/daytona/fleet.py`/`warm_image.py`: `DAYTONA_API_KEY` alias.
- Single-sandbox ops smoke (`qa-day-ops-smoke-boot`) launched after patch to confirm retry path; result recorded in `/tmp/opencode/qa-daytona/fleet-ops-smoke.json` (see ledger).

### 1.4 Teardown / leak audit
- Audit: `/tmp/opencode/qa-daytona/leak_audit.json`.
- Policy: every sandbox name prefixed `qa-day-`; auto_stop_interval 60; try/finally delete; fleet sweep+list verification.
- Current known live qa-day sandbox at audit time: `qa-day-ops-smoke-boot` (owned, in-progress smoke) — must be verified deleted after completion. No other qa-day leaks.

## 2. Scenario matrix

Matrix file: `tools/daytona/matrix/round1_full.yaml` (16 scenarios).  
Planned coverage maps to TEST_PLAN_ROUND1:

| Scenario | Matrix name | Oracle / proof | Status |
|---|---|---|---|
| Boot + Abbey vista | qa-day-r1-boot / video_spawn_vista | boot_check rendered+no errors; vista screenshots | pending full run |
| NPC dialogue + quest accept (Willem/McBride) | qa-day-r1-quest-accept / video_quest_dialogue | interact.npc, dialogue visible, quest.accepted, tracker text | pending |
| Wolf pack combat + floaters/crits | qa-day-r1-combat-wolves | combat.swing/hit, mob.died/xp/loot, screenshots | pending |
| Kobold camp + "You no take candle!" flee | qa-day-r1-kobold | mob.aggro line contains "no take candle", mob.flee line Yiieeeee/me run | pending |
| Defias vineyard skirmish | qa-day-r1-defias | defias target/hit/swing | pending |
| Echo Ridge mine interior + cart | (covered by world/visual pass; no dedicated scenario yet) | screenshot proof required | GAP |
| HUD suite minimap/XP/level-up/big map/quest log | qa-day-r1-hud, qa-day-r1-levelup | DOM rects present, minimap non-blank, XP text regex, levelup event/fx | pending |
| Save/load roundtrip | qa-day-r1-save-load | state restored after reload | pending |
| fps_bench default vs ?perf=1 (+ quality tiers) | qa-day-r1-fps, qa-day-r1-perf-tiers | rAF fps, frame_ms p50/p95/worst, fps/Mpix, quality tier reported | pending |
| Night/day lighting + sky dome | qa-day-r1-lighting | screenshots default/night/day, luminance delta if control exists | pending |
| Scripted W-walk | qa-day-r1-walk | moved_m>0.5, anim walk, real frames | pending |

## 3. FPS / merge-gate numbers

### Baseline (prior, v0.1-playable / director)
- v0.1-playable fleet: idle 2.1-2.2 fps, walk 2.2-2.3 fps, perf1 2.6-2.7 fps @1280x720 SwiftShader. **FAIL** (gate >=10).
- Director baseline on merged main: p50 ~4.2 fps (worst 3.4, best 8.0). **FAIL**.
- Fill-rate diagnostic: 360p only ~1.6x => fixed ~215ms/frame CPU cost dominates; scaling cannot hit gate.

### This run (origin/main@8b46a3a)
- Pending full fleet completion. Will report per-sample fps, p50/p95/worst frame ms, fps/Mpix, moved_m, and quality tier fields.

## 4. Video / contact sheet pipeline

- Tool: `tools/qa/encode_frames.sh` (ffmpeg libx264 crf 28 yuv420p, max 45s, <15MB; ImageMagick montage 4x3 contact sheet).
- Hero scenario scripts: `video_spawn_vista.cjs`, `video_combat_kobold.cjs`, `video_quest_dialogue.cjs` (CDP screencast frames -> ffmpeg -> contact sheet). 
- Proof artifacts target: `playtests/round1/` (mp4 <15MB, contact_sheet.jpg, keyframes).

## 5. Defects
See `docs/QA_DEFECTS.md`.

## 6. Recommended merge gates (Round 1)
- P0: 0 console/page/request errors on boot + scripted play.
- P0: boot renders real pixels (not black/flat) with Abbey visible; no giant near-camera text plane artifact (B2).
- P0: FPS worst-sample >= 10 at 1280x720 SwiftShader on default+perf (current build fails badly; do not merge claiming pass).
- P0: quest accept + turn-in chain reaches L2 (A Threat Within -> Kobold Camp Cleanup turn-in) with real bus events.
- P1: "You no take candle!" aggro line and kobold flee line observable.
- P1: HUD elements present, XP text format valid, minimap non-blank.
- P1: save/load preserves quest/progress state.
- Evidence: >=5 named screenshots, 3 hero clips <15MB each + contact sheets, fleet results.json with teardown verified.

## 7. Gaps / next actions
- Run full `round1_full.yaml` after scenario scripts are complete and npm-retry patch validated.
- Add mine-interior/cart scenario.
- Add real-CDP-video capture inside sandbox (screencast frames confirmed working; ffmpeg/montage available in warm image).
- Reconcile final sandbox ledger (must show 0 leaked qa-day-* sandboxes).
