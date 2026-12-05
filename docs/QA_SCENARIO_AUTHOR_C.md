# QA Scenario Author C — HUD / minimap / lighting / perf-tier scenarios

Branch `qa/daytona-fleet-round1`, worktree `qa-daytona`. Four self-contained Daytona
scenario drivers under `tools/daytona/scenarios/`, each obeying the existing pipeline
contract (`node <script>.cjs <URL> <OUT_DIR>`, every artifact under `OUT_DIR`,
exactly one JSON line on stdout, nonzero exit on failure, no `src/**` touched).

Validated end-to-end locally against `vite preview` (dist build of this branch) in
headless Chromium + SwiftShader, which is the same rasteriser the sandboxes use.

| script | what it proves | PASS gate |
|---|---|---|
| `hud_suite.cjs` | HUD exists, is laid out, says real numbers; minimap/big-map pixels; panel keys M/L/B/C | minimap canvas non-blank **and** xp-bar matches `/XP:\s*\d+\/\d+/` **and** zone label exists (page errors also reported) |
| `levelup_fx.cjs` | a real level-up happens and the golden moment reaches the screen | `levelup` bus event **or** `#levelup-fx` visible **or** level ≥ 2, and records *how* it was triggered |
| `lighting_daynight.cjs` | whether a day/night control exists at all, and what the sky actually measures | required screenshots captured + sky luminance measured + no game errors |
| `perf_tiers.cjs` | extends `fps_bench` across `/`, `/?perf=1`, `/?quality=low`; idle 15 s + walk 10 s each | every sample produced frames (and pages are clean) |

## Run / matrix

```bash
node --check tools/daytona/scenarios/{hud_suite,levelup_fx,lighting_daynight,perf_tiers}.cjs
node tools/daytona/scenarios/hud_suite.cjs http://127.0.0.1:4173/ /tmp/opencode/hud
```

Drop-in fleet matrix entries (`scenario:` resolves to `scenarios/<stem>.cjs`):

```yaml
- name: c-hud
  scenario: hud_suite
  out: hud
  budget: 15m
  scenario_timeout: 300          # ready wait 30 s + minimap wait 25 s + verified presses
- name: c-levelup
  scenario: levelup_fx
  out: levelup
  budget: 15m
  scenario_timeout: 240
- name: c-lighting
  scenario: lighting_daynight
  out: lighting
  budget: 18m
  scenario_timeout: 420          # 5 real frames of settle per shot, 3 shots
- name: c-perf
  scenario: perf_tiers
  out: perf
  budget: 22m
  scenario_timeout: 600          # 3 tiers x (load + ready + 15 s idle + 10 s walk)
```

Tunables (matrix `env:`): `HUD_MM_WAIT_MS`, `HUD_HOLD_MS`, `HUD_PRESS_TRIES`,
`LU_FX_WAIT_MS`, `LU_XP_PAD`, `LIGHT_SETTLE_FRAMES`, `LIGHT_SYNTHETIC=0`, `SKY_CROP`,
`PT_IDLE`, `PT_WALK`, `PT_TIER3=0`, `PT_VIEWPORT`.

`run_playtest.py` hard-codes the scenario phase to 240 s. Measured in-sandbox at the
settings used below: `hud_suite` 27.6 s, `levelup_fx` 21.9 s, `lighting_daynight` 20.2 s,
`perf_tiers` 100.3 s (`PT_IDLE=8 PT_WALK=6`) — all inside the cap, but `perf_tiers` at
its default 15 s + 10 s per tier lands close to it, so give it a matrix
`scenario_timeout` (480) or pass the two env vars above. telemetry.json is rewritten
after every sample, so a truncated run still reports what it finished.

## Daytona validation (four concurrent sandboxes, `run_playtest.py --scenario script`)

All four green end-to-end in the cloud against this branch, one sandbox each
(`qa-c-hud` / `qa-c-level` / `qa-c-light` / `qa-c-perf`, all torn down by the runner):

| sandbox | scenario s | verdict | what it said |
|---|---|---|---|
| `qa-c-hud` | 27.6 | ok | minimap `opaque_frac 0.77`, 154 colours, **first paint 4614 ms** with `game_time -0.30 s` at phase `play`; map/quest-log/bag panels open *and close*; big-map canvas 255 colours; `KeyC` opens nothing |
| `qa-c-level` | 21.9 | ok | `__game.combat.addXp`, level 1→2, `levelup {level:2}`, `.lu-pillar/.lu-ring/.lu-sparkles` animations live (`pillar/0`, `ring/0.2`, `sparkle/0`), settled shot captured |
| `qa-c-light` | 20.2 | ok | **no time control**; sky `0.414 → 0.110` under the QA-injected night and back to `0.401`; canvas delta `-0.304` vs JPEG `-0.175`, `stale_screenshot_suspected: false`; 2–5 frames per settle window |
| `qa-c-perf` | 100.3 | ok | governor dropped **full → minimal** on the default tier mid-run; `?perf=1` recognised (707×397 backing store, 0.281 vs 0.389 effective Mpx, idle 4.5 vs 2.4 fps); `?quality=low` recognised by nothing (identical 1280×720 at boot); walks moved 17.8 / 24.4 / 18.8 m, none `walk_unverified`; worst idle 2.4 fps, worst walk 3.5 fps → `merge_gate.pass: false`, consistent with `FLEET_ROUND1_RESULTS.md` |

Renderer inside the sandbox: `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)))`.
`pickIm()` returned `convert` in these (apt-path) sandboxes — the ImageMagick
availability question in finding 4 is about the warm-snapshot path only.

## Measured results on this branch (local SwiftShader, 1280×720)

`hud_suite` — ok, 35 s: `xp_text "XP: 0/400"` (matches `__WOW_DEBUG__` exactly),
zone label `Elwynn forest`, minimap `opaque_frac 0.77`, 154 distinct colours;
big-map canvas while open: 255 distinct colours, `lum_spread 0.835`; `#player-frame`,
`#minimap-wrap`, `#chat-log`, `#action-bars`, `#xp-bar`, `#bag-bar` all visible with
real rects. `KeyM` → `#bigmap` 712×592, `KeyL` → `#quest-log` 660×462,
`KeyB` → `#bag-pane` 232×177, all closed again by their own key.

`levelup_fx` — ok, 18 s: only `__game.combat.addXp` exists (no xp hook on
`__WOW_DEBUG__` at all — `gm` is `accept/turnIn/interactNpc/setHp/damagePlayer/addBag/killAll/aggroAll`);
level 1 → 2, `xp.gained {amount:500}` then `levelup {level:2}` on the live bus,
`#levelup-fx` and the `Level 2!` toast both went visible, and the composited frames
carry the burst: FX frame `mean 0.640` vs post-FX `0.233` (`+0.407`).

`lighting_daynight` — ok, 20 s: **no time control exists** — `setTime`, `setDayNight`,
`setTimeOfDay`, `setHour`, `setSunAngle`, `setLighting`, `setDay`, `setNight` are
absent from `__WOW_DEBUG__`, `__WOW_DEBUG__.gm`, `__game`, `__game.world`,
`__game.world.sky` and every one of the 18 registered systems (`probe.systems` lists
them with their time-like methods, so the negative is evidence, not a claim).
The opt-in synthetic probe (QA-dimmed scene lights, flagged everywhere, never named
`lighting_night.jpg`) measured what a real night preset would have to travel:
sky band `0.378 → 0.118` mean, full frame `0.233 → 0.074`, restoring day returned the
frame to `0.376` — i.e. the lighting rig responds, the content for a cycle does not exist.

`perf_tiers` — ok, 69 s at `PT_IDLE=8 PT_WALK=6`: `?perf=1` **is** recognised
(`__game.perf` true, tier `low`, render scale 0.8, backing store 1280×720 → 870×489,
+0.9 fps idle / +3.5 fps walk); `?quality=low` is **not** a flag the build reads
(`Game.ts` reads `perf`, `aa`, `headless` only) — tier, render scale and canvas size
all match the default sample, reported in `findings[]`. The auto-quality governor
stepped `full → low` mid-run on the default tier, so the walk number is a lower-tier
number — also in `findings[]`.

## Findings for the defect list

1. **`game.time` is NEGATIVE for the first seconds of play, and the minimap is the
   visible symptom.** `Game.ts` seeds `last = performance.now()` then takes `dt` from
   rAF timestamps that land *before* it, so `dt` arrives negative and `this.time`
   starts at about −2 to −2.9 s (measured `game_time -2.87` at phase `play`).
   `Minimap.update`/`Hud.update` gate repaints on `acc >= 0.1`, so both start in debt
   and at SwiftShader frame rates the minimap disc is still **fully transparent**
   ~10–12 s after the boot card is dismissed (`minimap_first_paint_ms: 9605 / 12186`
   across runs). Any scenario that sleeps a fixed 3–4 s and then reads `#minimap`
   reports a false "minimap blank". Fix candidate: clamp `dt` to `>= 0` (and seed
   `last` from the first rAF timestamp).
2. **No character/paperdoll panel: `KeyC` opens nothing.** Reported as a note, not a
   failure, because the task's own panel list asked for it.
3. **`?quality=low` silently does nothing** (finding 3 of `perf_tiers`): either wire it
   to `setTier()` or drop it from QA vocabulary so nobody benchmarks a no-op.
4. **`boot_check`'s pixel verdict can be computed from zeros, because ImageMagick is
   only guaranteed by the apt step — and the warm path never runs it.**
   `run_playtest.py apt()` installs `ffmpeg imagemagick …`, but when `--warm-snapshot`
   is supplied it short-circuits on `command -v chromium` alone (`WARM_OK`), so a
   snapshot without imagemagick silently skips the install. `boot_check`/`walk_check`
   then log `"no imagemagick (magick/convert) available to measure pixels"` and return
   `std/spread/mean = 0` — and their `rendered` gate is `spread >= 0.25 || std >= 2`, so
   a *thin image reads as a rendering defect*, not as a missing tool. Three early runs
   in this session looked exactly like that; byte-identical later runs measured
   `std 0.15 / spread 1 / mean 0.234 / errors: []`. A probe inside a sandbox that did
   run apt confirms the tool itself is fine: `/usr/bin/convert ->
   /etc/alternatives/convert`, `command -v convert` rc 0, `convert --version` →
   ImageMagick 6.9.11-60, `%[fx:mean]` → `0.5` (`command -v magick` rc 127 is correct —
   IM6 ships no `magick`). I could not re-create the early condition on demand, which
   is itself the point: **record the sandbox image/snapshot tag with every fleet
   result.** Suggested fix, one line either way: extend the `WARM_OK` probe to
   `command -v chromium && command -v convert`, or bake imagemagick into the snapshot.
   None of my four scenarios is coupled to it: the primary luminance read is in-page,
   through the `preserveDrawingBuffer: true` `#game` canvas, and the two that also use
   ImageMagick report `imagemagick: null` instead of pretending nothing happened.
5. **At these frame rates a screenshot can be stale by several rAF callbacks.** After a
   state change the first 2–3 frames can composite the OLD image; a 1.2–1.5 s sleep was
   measurably enough to produce a "night" JPEG identical to the day JPEG. The lighting
   and level-up drivers therefore settle on **N new counted frames** (`LIGHT_SETTLE_FRAMES=5`,
   rAF counter installed before page scripts) and cross-check the in-page canvas delta
   against the JPEG delta, raising `stale_screenshot_suspected` if only one moved.
   `fps_bench`-style fixed sleeps elsewhere in the fleet are a latent false-negative.

## Deliberate design rules in these four files

* Never assert from a DOM class alone — `hidden`-class, `display`, `opacity` and a real
  rect are all checked, and canvas-backed panels are read back **while open**.
* Never fake a level-up: the script prefers the game's own `CombatSystem.addXp`
  (`honest_xp_path: true`) and only falls back to a bare `bus.emit('levelup')` if no
  real path exists, in which case the result is marked `fx_only`.
* Never let a QA-only injection pollute a gate: lighting's synthetic night is opt-out,
  clearly named `lighting_synthetic_*.jpg`, and the PASS gate only counts errors the
  game produced before the injection (`errors_from_game` vs `errors_from_qa_injection`).
* A slow build is a FINDING, not a scenario failure: `perf_tiers` passes when every
  sample produced frames and reports `merge_gate.pass` separately (it is `false`:
  2.4–4.1 fps idle, 2.7–6.2 fps walk at 0.39–0.59 effective Mpx).
