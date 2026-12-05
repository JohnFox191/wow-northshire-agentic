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

## CLI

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

## Teardown & budget guarantees

- The sandbox is deleted in a `finally` block on **every** path — success,
  scenario failure, budget overrun, or crash — unless you explicitly pass
  `--keep`. `--autostop` (60 min idle) is a second backstop.
- The `--budget` is enforced between phases and clamps every individual
  `process.exec` timeout, so a hung `apt`/`npm`/render cannot outlive the cap.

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

- `run_playtest.py` — the orchestrator (this pipeline).
- `scenarios/boot_check.cjs` — sandbox boot/render smoke test.
- `scenarios/round1_hook_example.cjs` — stub for the real 3D harness driver.
- `parallel_example.md` — launching 2–3 sandboxes in parallel.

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
