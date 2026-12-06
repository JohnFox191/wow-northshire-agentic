# Round-3 Abbey FPS fleet — REPORT (`fleet-abbey-fps`, lane `qa-review-daytona-fleet`)

**Run window:** 2026-12-05 23:15–23:56 UTC · 23 Daytona sandboxes (warm snapshot `wow-pt-warm`,
4 CPU / 8 GiB, SwiftShader WebGL2) · every row served its OWN prebuilt dist with
`served_assert.match == true` (qa_lib bundle-filename + html-sha256 assertion) — zero rows needed
the UNMEASURABLE (artifact) column. Per-row clocks + artifact html-sha + full shas: `TABLE.md`
(54 rows). Raw fleet summaries: `wave_a…g/results.json`; per-row `telemetry.json` committed next
to them. The local host drifts ~30% under a fixed artifact; these Daytona rows are the authority.

**Builds measured (sha on every row; lanes were committing throughout — later tips belong to the
next wave, per sha-on-every-row):**

* Integrated main, three stamped rows: `aa2bf95` (wave_a), `0bb2929` (wave_e: character kit +
  auto-attack switch), `16bbb15` (wave_f: audio engine live + P1-2 headwear fix). `9c9f845` is
  tooling-only vs `aa2bf95` (`git diff … -- src public index.html` empty), so no separate row.
* Round-3 branches with commits at pin time: `art-forma-characters 82dc498` (since merged at
  `d0adb46`), `atmo-water c8e4eeb`, `hero-forma-kit d7f5d6c`, `npc-forma-kit c4f08cb`,
  `world-atmosphere-water 5cb19fa`, `mine-walk-r3 7ad9b5b`, `gameplay-data 3b3cdf8`, and
  **multiple stamped tips** where the lane kept moving: `perf-abbey-lod` at `74a7761`,
  `43f858b`, `ae30937`; `ui-hud-map-polish` at `7a51712`, `ab41090`.
* End-of-run clause: `fix-loot-quests-mine` grew its first commits late (`58cec99`, 6 ahead) —
  measured in wave_g. `combat-feel-abilities 66741b5` — **HELD** per coordinator (floater-
  deletion regression): adaptive verdict withheld, fps informational, excluded from cost
  attribution and from the best/worst still pair. Its newer tip `4dec7c7` already grows
  `combatText.ts` (+95 lines) — the hold may be stale at the new head; flagging, not verdicting.
* `fix-camera-collision-ui` and the four forma/atmo branches merged 0-ahead get no separate rows
  once inside a stamped main row. Four wave_b rows whose matrix labels lagged the rebuilt dists
  are EXCLUDED from the table and superseded by wave_c rows at matching shas; the raw wave_b
  file stays committed unmodified.

## Verdict against the bar (≥10 fps adaptive at CSS 1280×720 AND ≤5% frames >250 ms)

**No build clears it: 0 of 16 scored adaptive rows pass — all fail on fps, and two now also fail
pacing: `fix-loot-quests-mine@58cec99` 8.9% and `mine-walk-r3@7ad9b5b` 4.7% (worst 8.9%).**
Every adaptive run settles to tier **`minimal`, renderScale 0.40 → 0.15 effective Mpx** at the
Abbey plaza pose — the shipped floor runs **4.8–6.6 fps** on this measurement class, ~1.5–2×
short. Native `renderScale=1.0`, published unsoftened: **1.3–2.2 fps, ~100% frames >250 ms**
(tier stayed locked, backing store verified native in every row).

* **Best:** `perf-abbey-lod @ae30937` — **6.6 fps, 0% >250 ms** (its trail across tips: 6.3 →
  5.7 → 6.6; the LOD lane is the only one measurably moving this bar).
* **Worst scored:** `fix-loot-quests-mine @58cec99` — 4.8 fps AND 8.9% >250 ms: the only row
  failing both criteria; locked-full is also the run's slowest (1.3 fps).
* Integrated: 5.3 (`aa2bf95`) / 5.0 (`0bb2929`) / 5.1 (`16bbb15`) — **the live audio engine costs
  nothing measurable** (5.0→5.1, census +8 draws) and the headwear fix moved nothing: the
  WebAudio frame-cost risk is ruled out at this pose.
* Landmark-pack A/B (`?noland=1`, same build same pose, all three integrated shas): **0 fps
  delta, 0 draw delta — the packs are still empty skeletons.** Draw-count growth 603→663→671
  across the three mains comes from the CHARACTER/art merges, not landmark packs.

## Failure attribution (each row's own census — one line, no theory; full lines in ATTRIBUTION.md)

* `origin/main` (all three shas) — **fill + call cost, not props**: dropping 0.92→0.15 Mpx
  (16% of pixels) is what moves 1.7→5.0–5.3 fps; at minimal last-frame is ~350–400 calls /
  121–138k tris, with nameless world `Group:` rows owning ~94k scene tris vs `formaProps`
  80 draws/11.7k tris (~13% of scene draws).
* `fix-loot-quests-mine` — last-frame 137k tris (+16k over main at the same pose) and the run's
  lowest locked-full (1.3 fps) + only pacing violation above the bar: its world-side edits cost
  real raster work, before any loot-logic question.
* `mine-walk-r3` — highest `Group:` tri count among the art-neutral rows (96.2k) and 4.9 fps:
  base geometry cost, plus 4.7% frames >250 ms.
* `art-forma-characters` / `0bb2929+` — art merges add draws (scene 584→644–652) and ~14k scene
  tris; adaptive cost unchanged within noise, so added vertex work is not the bottleneck.
* `atmo-water`, `hero/npc-forma-kit`, `ui-hud-map-polish` (both tips), `world-atmosphere-water`,
  `gameplay-data` — census within noise of main; none owns the Abbey bottleneck.
* `perf-abbey-lod` (all three tips) — the lane moving the right number: last-frame tris 81–87k
  (−33% vs main), pacing 0%, +1.3 fps best-vs-integrated; the ~90k-tri `Group:` world mass is
  still unabsorbed, and it is what the next LOD iteration has to eat to approach 10 fps.

## Combat-feedback probe (outside the perf table, coordinator-requested)

`cfa_swing_probe.cjs` on the held head `combat-feel-abilities@66741b5`, one sandbox, one swing:
a `combat.swing{source:'player',hit:true}` bus event LANDED (hits=1) and the kobold took **0**
observed hp damage (55/65 → 55/65; the player took 13) — and **`floaters_seen` = 0**: max over
8 s of 100 ms samples of VISIBLE `#floaters > *` children (`display != none`) was 0, while the
raw pool sits permanently at 40 (`display:none`). The raw `#floaters > *` selector the protocol
suggested counts the pre-created pool (POOL=40), NOT feedback — the visible-child metric is the
meaningful one and it says **no floating combat text reaches the screen on this head**: the
hold's premise is live behavior, not just dead call sites. `?text=off` is not supported in this
tree (no param parses it) — reported as not-supported. An earlier v1 probe row
(`wave_e/qa3-fps-cfa-swing-probe`, telemetry committed) shows the probe design before the bus
hook: player died beside the kobold and only the misleading raw-40 was captured; superseded by
`wave_f` same name. Probe results are NOT perf-table rows (swings change the idle basis).

## Evidence

* `TABLE.md` — 54 rows: branch | sha | tier | renderScale | fps | p50 | p95 | worst | %>250ms |
  megapixels | verdict | artifact html-sha | clock(UTC).
* `wave_*/results.json` + per-row `telemetry.json` (small JSON, no video); `ATTRIBUTION.md`
  census lines; probe telemetry at `wave_f/qa3-fps-cfa-swing-probe/telemetry.json`.
* Before/after still pair, 1280×720, adaptive basis, same Abbey plaza pose:
  `stills/perf-abbey-lod@ae3093745eeb_adaptive_6.6fps.jpg` (best) vs
  `stills/fix-loot-quests-mine@58cec995991b_adaptive_4.8fps.jpg` (worst). The upscale softness
  is identical — it belongs to the minimal-tier floor (renderScale 0.40), not to either lane.
* Protocol note: `perf_locked.cjs`/`perf_native.cjs` method copied verbatim (pose, rAF-delta
  pacing, backing-store Mpx, tier provenance, native override); `perf_adaptive.cjs` NOT reused
  because it measures at spawn — R3 requires the adaptive verdict AT the Abbey pose, so
  `tools/daytona/qa_fleet/abbey_fps/abbey_fps.cjs` runs every phase at `teleport(0,22)
  aimAt(0,-2)`, isolated browser contexts, one sandbox per build.
* Matrices + pin records (per-wave shas, sha→branch aliases): `tools/daytona/qa_fleet/abbey_fps/`.

## Falsifiable claims

1. Served-own-artifact rows across all seven committed wave summaries:
   `python3 -c "import json,glob; print(sum(sum(1 for x in json.load(open(f))['results'] if (x.get('served_assert') or {}).get('match')) for f in sorted(glob.glob('playtests/round3/qa-fleet/fps/wave_*/results.json'))))"` → expected `23`
2. `origin/main` tier=full (wave_a locked phase): **1.7 fps, 100% frames >250 ms**, tier stayed
   locked, native row identical 1.7 fps:
   `python3 -c "import json; t=json.load(open('playtests/round3/qa-fleet/fps/wave_a/qa3-fps-main/telemetry.json')); p=t['phases']; print(p['locked_full']['fps'], p['locked_full']['pct_frames_over_250ms'], p['locked_full']['tier_stayed_locked'], p['native_full']['fps'])"` → expected `1.7 100 True 1.7`
3. Adaptive bar cleared by zero scored builds (HELD combat-feel + probe rows excluded):
   `python3 -c "import json,glob; rows=[p['adaptive'] for f in glob.glob('playtests/round3/qa-fleet/fps/wave_*/qa3-fps-*/telemetry.json') for p in [json.load(open(f)).get('phases') or {}] if p.get('adaptive') and 'gate' in p['adaptive'] and 'combat-feel' not in f and 'cfa' not in f]; print(sum(1 for a in rows if a['gate']['pass']), 'of', len(rows))"` → expected `0 of 16`
4. Best measured adaptive fps is the LOD lane's newest tip and it still fails the bar:
   `python3 -c "import json; t=json.load(open('playtests/round3/qa-fleet/fps/wave_g/qa3-fps-perf-abbey-lod/telemetry.json')); a=t['phases']['adaptive']; print(a['fps'], a['pct_frames_over_250ms'], a['gate']['pass'])"` → expected `6.6 0 False`
