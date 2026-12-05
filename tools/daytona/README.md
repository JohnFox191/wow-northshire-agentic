# DAYTONA Sandbox Playtest Pipeline (`tools/daytona`)

Offloads a headless-Chromium playtest of the Northshire Valley build to an
**ephemeral Daytona cloud sandbox**, then carries the produced *real pixels* +
telemetry back to the host. The pipeline is fully self-contained: it archives a
git checkout, builds it in the cloud (`npm install` → `vite build` → `vite
preview`), drives it with Playwright-core over SwiftShader, and downloads the
screenshot/telemetry — **zero broken asset links**, nothing but the API key read
from the environment.

> The key (`$DAYTONA_KEY`, from `source /root/.daytona_env`) is **only ever**
> read by the host process for SDK auth. It is never printed, never written to
> a file, and never forwarded into the sandbox.

```
host                                    DAYTONA sandbox (node:22-bookworm)
──────────────────────────────────────────────────────────────────────────
1 create  ───────────────────────────▶  provision 4c/8G/10G, poll to STARTED
2 upload  ──git archive HEAD──upload─▶  /app  (no node_modules/.git/dist)
3 apt     ───────────────────────────▶  chromium + ffmpeg + imagemagick
4 install ───────────────────────────▶  npm install + playwright-core (no-save)
5 build   ───────────────────────────▶  vite build  → /app/dist
6 preview ───────────────────────────▶  vite preview :4173 (bg, poll → HTTP 200)
7 scenario───────────────────────────▶  node scenario.cjs  → /app/artifacts/*
8 download ◀──────fs.download_file────  screenshot + telemetry → --out
9 teardown (ALWAYS, try/finally) ────▶  sb.delete()   (unless --keep)
```

## Three ways to run

1. **Single** — `run_playtest.py` boots one sandbox, runs one scenario, tears down.
2. **Fleet** — `fleet.py` runs a JSON/YAML **scenario matrix** on N sandboxes at once
   and aggregates one `results.json` (this is the 3G2 FLEET upgrade; it imports the
   single pipeline, so the single path is unchanged).
3. **Warm image** — `warm_image.py` bakes `apt chromium/ffmpeg/imagemagick` into a
   reusable v0 **snapshot** once, so every single/fleet run can **skip the 30 s apt
   tax** (`--warm-snapshot`).

## CLI (single run)

```
python3 tools/daytona/run_playtest.py \
    --name    wow-pt-r1 \
    --src     /workspace/wow-northshire-agentic \
    --scenario boot|script \
    --script  <sandbox-run .cjs>          # required for --scenario script
    --artifacts 'artifacts/**'            # glob relative to /app (repeatable)
    --out     /tmp/opencode/daytona_pilot \
    [--keep]  [--budget 15m]
```

| flag | default | meaning |
|------|---------|---------|
| `--name` | — | sandbox name (`wow-pt-XX`). Use a unique name per run. |
| `--src` | — | host dir to archive (a git worktree/checkout). |
| `--scenario` | `boot` | `boot` = render smoke test; `script` = run your own `.cjs`. |
| `--script` | `scenarios/boot_check.cjs` | the `.cjs` uploaded and run inside the sandbox. |
| `--artifacts` | (always grabs `/app/artifacts/**`) | glob **relative to `/app`** of extra files to pull. |
| `--out` | — | host directory for downloaded artifacts. |
| `--keep` | off | leave the sandbox alive after the run (debug only). |
| `--budget` | `15m` | hard overall wall-clock cap (`15m`, `900s`, …). On overrun the run aborts **and the sandbox is still deleted**. |
| `--image` | `node:22-bookworm` | sandbox image. |
| `--cpu/--mem/--disk` | `4/8/10` | sandbox resources. |
| `--autostop` | `60` | idle auto-stop minutes (backstop so an abandoned sandbox self-recycles). |
| `--port` | `4173` | in-sandbox `vite preview` port. |
| `--playwright` | `1.65.2` | `playwright-core` version pinned to match the host recipe. |

## Output contract (machine-readable)

Progress/log → **stderr**. **stdout is exactly one JSON line** when finished:

```json
{"ok":true,"sandbox":"wow-pt-r1","sandbox_id":"…","duration_s":612.3,
 "phases":{"create":74.2,"priv":0.8,"upload":9.1,"apt":148.5,"install":86.0,
           "build":31.7,"preview":12.0,"scenario":18.4,"download":22.1},
 "artifacts":["/tmp/opencode/daytona_pilot/artifacts/boot.png",
              "/tmp/opencode/daytona_pilot/artifacts/boot.jpg",
              "/tmp/opencode/daytona_pilot/artifacts/telemetry.json"],
 "boot_json":{"ok":true,"ready":true,"std":41.2,"inspect":{...},"errors":[]}}
```

`boot_json` is the scenario script's own summary. For `boot` it reports the
grayscale **spread** (max−min) and mean of the screenshot: a blank/black or
all-white canvas scores ~0 spread, while any genuinely rendered frame — even
flat-shaded stylized placeholder sky+ground art — scores high, so `spread >= 0.25
&& 0.02 < mean < 0.98` (or `std >= 2`) is the cheap "real pixels" gate. It also
inspects `window.__game` / `window.__WOW_DEBUG__` when present. The raw
screenshot + `telemetry.json` are always saved under `--out` regardless.

Exit code: `0` on success, non-zero otherwise (always accompanied by the JSON).

## Scenarios

- **`boot`** — runs `scenarios/boot_check.cjs`: loads `127.0.0.1:4173`, clicks to
  dismiss the boot card, screenshots, measures canvas stddev, returns JSON.
  Proves the build renders real pixels.
- **`script`** — uploads any `.cjs` you pass and runs it as
  `node scenario.cjs <url> /app/artifacts` with `cwd=/app`, `playwright-core` in
  `/app/node_modules`, and `/usr/bin/chromium` available. Write anything you want
  back on the host under `/app/artifacts/`, and finish by printing **one JSON
  line**. `scenarios/round1_hook_example.cjs` is the starter to replace with the
  real 3D harness driver.

- **`fps_bench`** — runs `scenarios/fps_bench.cjs`: patches `requestAnimationFrame`
  before the game loads, counts real frames over `FPS_SECONDS` (default 20 s) per
  sample and takes **four** samples — `idle_default`, `idle_perf`, `walk_default`,
  `walk_perf` — i.e. standing still vs **holding W** (a real walk, verified by
  `__WOW_DEBUG__().player()` position delta, not assumed) at `/` and at `?perf=1`.
  Reports per-sample `fps` plus `frame_ms.p50/p95/p99/worst` (a mean hides hitches),
  the GPU renderer string, `moved_m`, and a `merge_gate {threshold_fps, worst_sample_fps,
  pass}` verdict. Independent of any game debug surface, so it also works on a build
  with none. `telemetry.json` is rewritten **after every sample**, so a truncated
  run still leaves the completed samples. `ok` iff every sample got real frames, no
  page errors, and no walk sample measured ~0 m.
  > ⚠ Do **not** quote `__WOW_DEBUG__().state().fps` as the frame rate: `Game.ts`
  > clamps `dt` at 0.1 s, so that 60-frame average can never read below 10. It is
  > reported as `game_fps` for cross-reference only; the rAF count is ground truth.
- **`walk_check`** — runs `scenarios/walk_check.cjs`: boots, dismisses the boot
  card, holds **W** for `WALK_SECONDS` (default 10) and proves the game is
  *playable* rather than a still frame: `moved_m > 0.5`, `anim == 'walk'`,
  rAF-counted fps over the walk (the mid-walk screenshot is deliberately taken
  **outside** the measured window, so screenshot cost never dilutes fps), plus
  `walk_start/mid/end.png|jpg` and a snapshot of quests / NPC / mob counts. The
  cheapest scenario that catches "it renders but nothing happens".

### Hero-video + coverage scenarios (`video_*`, `mine_interior`, `interact_loot_corpse`)

Four scenarios that produce **shareable evidence**, not just numbers. Each is one
uploaded file — they inline their helpers, because the pipeline ships exactly ONE
`.cjs` to the sandbox — print one JSON line, and exit 0/1.

- **`video_combat_kobold`** — teleports to `LANDMARKS.koboldCampA` (-14,-72), Tab-targets
  the nearest kobold and films **25-35 s of continuous fighting** on a CDP screencast
  (`frames/frame_%04d.jpg`), re-targeting as mobs die so the tape never goes static. A
  page-side 250 ms sampler counts `#floaters .floater` nodes the whole time, so "damage
  floaters were on screen" is *measured* rather than assumed, and the peak-floater frame
  is copied out as `combat_floater_frame.jpg`. Three key stills (`combat_camp`,
  `combat_mid`, `combat_kill`) plus in-sandbox ffmpeg → `combat_kobold.mp4` (crf 28,
  yuv420p, ≤14 MB) and a 4×3 `contact_sheet.jpg`. `ok` demands the mp4 **and** the sheet
  **and** ≥8 frames **and** real player swings **and** a `combat.hit` with `amount>0`
  **and** a kill-or-hp-drop **and** a non-zero frame-to-frame **motion** score **and** a
  clean console — a valid mp4 of a frozen canvas cannot pass.
  Measured on the v0.1 build: 43 frames / 21.5 s / 398 KB with **40 damage floaters** on
  screen at the peak — plus the honest gameplay finding that a level-1 warrior lands only
  **6-9 swings in 25 s** at SwiftShader frame rates, which does **not** down a 65 hp
  kobold, so the third still is then written as a labelled `end_of_combat_window` frame
  instead of a fake kill shot.
- **`video_quest_dialogue`** — the Deputy Willem beat on tape: the screencast starts
  *before* the approach, so the clip contains the held-W walk, the world-click/E that
  opens `#dialogue`, the offer row, the stone **Accept** click and a closing pan to the
  Abbey (20-30 s). → `quest_dialogue.mp4` + contact sheet + `willem_approach`,
  `willem_dialogue`, `quest_accepted` stills. `ok` also requires content: the panel
  actually visible and the quest actually active, with `real_ui_path` (report-only)
  separating "a mouse click accepted it" from "the debug surface did".
  Measured on the v0.1 build: 26 frames / 13 s / 897 KB, panel opened by a real world
  click, `quest.accepted` fired off the stone button — `real_ui_path: true`.
- **`mine_interior`** — the Echo Ridge Mine, walked. Exterior from the road and from the
  portal yard (`mine_exterior.jpg`, `mine_portal_close.jpg`), then **held W through the
  five `TUN_PATH` waypoints** into the chamber (`mine_interior.jpg`,
  `mine_interior_back.jpg`). Reachability is *reported*, never assumed:
  `interior_reachable.on_foot / by_debug_teleport / why_the_walk_failed`, alongside the
  game's own `world.isIndoors / isWalkable / heightAt` query table for portal, corridor,
  chamber and an outdoor control point, and the `kobold_laborer` count inside. PASS per
  the brief = both named screenshots with real pixels and no errors. Verified on the
  v0.1 build: **in on foot, no teleport needed**, 6 laborers in the chamber.
- **`interact_loot_corpse`** — does the kill actually pay? Fights a kobold (Digit6
  Bandage keeps the recruit standing; `gm.killAll` only as a *logged* fallback in
  `kill_method`), finds the corpse in `mobs()`, stands 2 m off it (`corpse_loot.jpg`),
  presses **E** (fallback: a real click on the body — Combat's own corpse router),
  scrapes `#loot-window` (`loot_window.jpg`), clicks its tiles with the mouse, then
  presses **B** for `bag_after.jpg`. `ok` needs a real `money.gained` / `loot.acquired`
  event **and** the purse delta to equal the summed `money.gained` payloads **and** both
  stills **and** a clean console. Verified on the v0.1 build: `key_E` opened the window
  and one click moved the purse 0 → 6 copper.

`matrix/round1_full.yaml` already names `qa-day-r1-video-combat` and
`qa-day-r1-video-quest`; the other two are one-liners:

```jsonc
[{"name":"r1-mine","scenario":"mine_interior","budget":"12m","scenario_timeout":300},
 {"name":"r1-loot","scenario":"interact_loot_corpse","budget":"12m","scenario_timeout":300}]
```

Env tunables: `VID_REC_S` (clamped to 25-35 combat / 20-30 dialogue), `VID_EVERY_NTH`,
`VID_JPEG_Q`, `VID_CRF`, `VID_MAX_MB`, `VID_NAME`, `VID_SHEET_TILE`, `FIGHT_SECONDS`,
`KILL_FALLBACK_MS`, `WALK_SECONDS`, `CAMP_X`/`CAMP_Z`, `ENTRY_X`/`ENTRY_Z`, `NPC_ID`,
`QUEST_ID`.

## Fleet: run a scenario matrix in parallel (`fleet.py`)

`fleet.py` is `run_playtest` for **N scenarios at once**: it *imports* the pipeline
(no shell loop), provisions N sandboxes concurrently on worker threads, aggregates
one `results.json` + per-scenario artifact dirs on the host, and tears **every**
sandbox down in a `finally` + a final `list()` sweep — partial-failure tolerant (one
red scenario never aborts the others and never leaks its sandbox).

```bash
source /root/.daytona_env
python3 tools/daytona/fleet.py \
    --matrix  tools/daytona/matrix/round1.yaml \        # JSON or YAML; '-' = stdin
    --src     /workspace/wow-northshire-agentic \        # default src for scenarios that omit it
    --out     /tmp/opencode/fleet/round1 \               # fleet root -> <root>/<name> per scenario
    [--warm-snapshot NAME|auto] [--parallel 3] [--budget 25m] [--keep] [--dry-run]
```

**Matrix** — a list of scenarios, each `{name, src, scenario|script, out, [artifacts,
budget, scenario_timeout, env, warm_snapshot, image, cpu, mem, disk, port]}`.
`scenario` is `boot`, or the stem of a `scenarios/*.cjs` (`fps_bench`, `walk_check`),
or use `script:` for an explicit `.cjs`. The shipped `matrix/round1.yaml` =
boot + fps-bench(4 samples) + scripted W-walk.

```jsonc
[
  {"name":"r1-boot","scenario":"boot","out":"boot","budget":"20m"},
  {"name":"r1-fps","scenario":"fps_bench","out":"fps","scenario_timeout":600}
]
```

> Flat matrices (this shape) parse with a built-in mini-YAML reader — **no PyYAML
> needed**. For nested `env:`/`artifacts:` *block* syntax, install PyYAML or use the
> JSON inline form above. JSON files (`[...]`) and stdin are first-class regardless.

**`scenario_timeout` (fleet-only, default 300 s)** — the scenario-phase cap per
sandbox. Four 20 s FPS samples + four page loads is ~200 s, so a bench entry needs
more than a single-run boot check does. The fleet runs the scenario **detached**
(`nohup bash -c '…; echo $? > /app/scenario.exit'`) and polls that marker with 5 s
execs: the scenario length is then independent of any HTTPS request limit, and if
it does hit the cap the scenario is `pkill`ed and its partial `telemetry.json` is
still downloaded. (The single-run pipeline still uses one inline `exec`, which is
fine for its 240 s budget.)

`stdout` = one aggregated JSON line (`{ok, wall_s, n_ok, n_failed, swept_deleted,
teardown:{verified, total_alive, ours_alive, other_alive}, results:[…each
run_playtest summary…]}`); also written to `<root>/results.json`.
`--dry-run` validates the matrix + resolves scripts/src with zero provisioning.
`--budget` clamps each scenario so no run outlives the fleet wall-clock cap.

## Warm image: bake chromium+ffmpeg+imagemagick once (`warm_image.py`)

PROBE RESULT: **yes** — the Daytona **v0** SDK exposes a snapshot/image API.
`client.v0.snapshot.create(CreateSnapshotParams(name, image=Image.base(base).run_commands(…)))`
builds a container image and registers it as a reusable **ACTIVE snapshot**, and
`client.v0.create(CreateSandboxFromSnapshotParams(name, snapshot=<name>))` boots a
sandbox from it. That lets the **30 s `apt` tax be paid once**, not per run.

```bash
source /root/.daytona_env
python3 tools/daytona/warm_image.py probe                     # print the verdict (no sandbox)
python3 tools/daytona/warm_image.py build                     # bake the warm snapshot once
python3 tools/daytona/warm_image.py bench                      # measure cold vs warm create+setup
python3 tools/daytona/warm_image.py list                       # show org snapshots (warm one starred)
python3 tools/daytona/warm_image.py delete                      # remove the warm snapshot
# then run any fleet/boot warm (skips apt entirely):
python3 tools/daytona/fleet.py --matrix tools/daytona/matrix/round1.yaml \
    --src /workspace/wow-northshire-agentic --out /tmp/opencode/fleet/warm \
    --warm-snapshot "$(python3 tools/daytona/warm_image.py ensure)"
```

The snapshot name is content-hashed (`wow-pt-warm-<sha>`), so editing the apt recipe
yields a fresh build instead of a stale cache. A fleet booted warm overrides
`Pipeline.connect`/`apt` to boot from the snapshot and **skip apt** (verifying
chromium is present, falling back to a full apt if a warm image is unexpectedly
incomplete). `npm install` / `vite build` are still per-run (source-specific).

## Teardown & budget guarantees

- The sandbox is deleted in a `finally` block on **every** path — success,
  scenario failure, budget overrun, or crash — unless you explicitly pass
  `--keep`. `--autostop` (60 min idle) is a second backstop.
- **Fleet**: every sandbox — cold *or* warm — is registered in a module-level
  registry the moment `create()` returns, so the `finally` sweep can delete it
  even if its worker thread died before its own `finally`. After the sweep the
  fleet calls `list()` again and reports what is *actually* still alive:
  `teardown.verified == true` means **zero of its own sandboxes remain** (not
  merely "delete was called"). `other_alive` names unrelated org sandboxes so
  the operator sees them without the fleet touching them.
- The `--budget` is enforced between phases and clamps every individual
  `process.exec` timeout, so a hung `apt`/`npm`/render cannot outlive the cap.

## Measured cold vs warm (same org, 4c/8G/10G)

| | create | setup tax |
|---|---|---|
| cold `node:22-bookworm` | ~74 s | `apt chromium+ffmpeg+imagemagick` ~150 s |
| **warm snapshot** | **1.9 s** | 0 s (verified `CHROMIUM_OK`, `node v22.23.5`, `ffmpeg`, `convert`) |

So `--warm-snapshot wow-pt-warm-<sha>` is the default for matrix runs; `npm install`
and `vite build` stay per-run because they are source-specific.

## How reviewers should use this at Round-1

Single quick runs can keep using the **host** fallback (`tools/boot_check.cjs`
via the cdp-visual-evidence skill) — that path is fine and faster for one check.
Reach for Daytona when you need **scale or isolation**:

1. **Parallel scenario fan-out** — boot vs combat-drive vs ui-audit on 3
   sandboxes at once (see `parallel_example.md`).
2. **Clean-room verification** — build & playtest a *specific branch head* in a
   pristine sandbox so host `node_modules`/`dist` drift can't mask a regression.
3. **Headless-only host** — when the reviewer's own browser can't get WebGL2,
   let the cloud SwiftShader sandbox produce the pixels.

Reviewer invocation (Round-1):

```bash
source /root/.daytona_env
# fast render smoke test of a branch checkout:
python3 tools/daytona/run_playtest.py --name wow-pt-r1-boot \
  --src <path-to-branch-worktree> --scenario boot --out /tmp/opencode/r1/boot
# then inspect /tmp/opencode/r1/boot/artifacts/boot.png and telemetry.json
```

Capture the single stdout JSON line as the run's verdict; the screenshot under
`--out/artifacts/` is the visual proof.

## Files

- `run_playtest.py` — the single-sandbox orchestrator (this pipeline).
- `fleet.py` — concurrent scenario-matrix runner (imports the pipeline; see above).
- `warm_image.py` — v0 snapshot-API prober + warm-snapshot build/bench/list/delete.
- `matrix/round1.yaml` — reviewer fleet matrix (boot + 3D-harness stub + fps-bench).
- `scenarios/boot_check.cjs` — sandbox boot/render smoke test.
- `scenarios/fps_bench.cjs` — rAF-counted SwiftShader FPS benchmark (baseline vs `?perf=1`).
- `scenarios/round1_hook_example.cjs` — stub for the real 3D harness driver.
- `parallel_example.md` — launching 2–3 sandboxes in parallel (pre-`fleet.py` recipe).

## SDK notes (Daytona v0, sync)

- `client = Daytona(DaytonaConfig(api_key=...))`; sandbox ops on `client.v0.*`.
- `client.v0.create(CreateSandboxFromImageParams(name, image, resources=Resources(cpu,
  memory, disk), auto_stop_interval), timeout=300)` — internally polls to
  `STARTED`; raise `timeout` for cold image builds.
- `client.v0.list()` returns a **generator** (iterate, don't `len()`).
- `sb.process.exec(cmd, cwd, env, timeout)` → `{exit_code, result, artifacts.stdout}`.
  Background servers need full output redirection (`>log 2>&1 </dev/null &`) or the
  call blocks on the open stdout.
- `sb.fs.upload_file(local_path, remote_path)` / `download_file(remote, local)`
  stream to/from disk; absolute remote paths are used here (`/app/...`).
- Teardown: `sb.delete()` (or `client.v0.delete(sb)`); `--keep` is debug-only.
- **Snapshots / warm images (v0):** `client.v0.snapshot` is a `SnapshotService` with
  `.create(CreateSnapshotParams(name, image=Image.base(base).run_commands(…)), on_logs=,
  timeout=)` → polls internally to `ACTIVE` (or raises on `BUILD_FAILED`), and
  `.list()/.get(name)/.delete(snap)/.activate(snap)`. Boot from it with
  `client.v0.create(CreateSandboxFromSnapshotParams(name, snapshot=<name>), …)`.
  There is **no `create_from_snapshot()` method** — `create()` accepts *both*
  `CreateSandboxFromImageParams` and `CreateSandboxFromSnapshotParams`.
- `Image.base(img).run_commands(cmd, …)` generates a Dockerfile (each command = one
  `RUN`); passing it as `image=` makes Daytona build+register it as a snapshot.

## Combat scenarios (SA-A) — `combat_wolves`, `kobold_candle_flee`, `defias_vineyard`

The three L3 gameplay-verification scenarios live in `scenarios/` and are driven
purely through `window.__game.bus` + `window.__WOW_DEBUG__` + real key/mouse events:

| scenario | what it proves | PASS oracle |
|---|---|---|
| `combat_wolves` | teleport → Tab-target → auto-attack → kill a wolf, ~20 s of combat | ≥1 player `combat.swing`, ≥1 `combat.hit` with amount>0, `mob.died` or a measured hp drop, 3 jpgs, 0 page errors |
| `kobold_candle_flee` | the two lore voice lines + the ≤22 % break-and-run at kobold camp A | swing+hit, "You no take candle!" (bus `mob.aggro` **or** chat), "Yiieeeee! Me run!" (`mob.flee`/chat), 2 jpgs, 0 page errors |
| `defias_vineyard` | the HOSTILE camp at LANDMARKS.vineyard (78,52) aggros on sight and can be fought | a Defias targeted AND (≥1 hit or swing), 2 jpgs, 0 page errors |

Each prints ONE JSON line, writes `telemetry.json` + jpgs into `OUT_DIR`, samples a
segment-honest rAF `combat_fps` during the fight, retries the whole run once if the
browser dies, and degrades (never crashes) when `__WOW_DEBUG__` is missing. Shared
plumbing: `tools/qa/scenario_lib.cjs` (canonical copy — each scenario embeds it, since
the pipeline uploads exactly one file as `/app/scenario.cjs`). Run them as a fleet with
`tools/daytona/matrix/round2_combat.yaml`; locally-verified numbers and frames are in
`playtests/scenario_smoke_sa_a/`.
