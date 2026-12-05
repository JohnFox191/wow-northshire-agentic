# Parallel Daytona playtests (scenario fan-out)

> **Prefer `fleet.py`** (`matrix/round1.yaml`) — it does everything below in one
> process: one tarball per unique src, N sandboxes on threads, one aggregated
> `results.json`, and a `list()`-verified teardown. Use the shell fan-out below
> when `fleet.py` itself is the thing that is broken, when you want to retry one
> scenario in isolation, or when you need a different flag per run.

Each `run_playtest.py` invocation is fully independent: its own sandbox, its own
`--name`, its own budget, and its own guaranteed teardown. Launch them as
background OS jobs and `wait` for all of them — Daytona provisions the sandboxes
concurrently. Use a **unique `--name` and `--out` per run** so downloads never
collide.

## Boot + fps + walk, 3 sandboxes at once (the merge-gate fan-out)

```bash
source /root/.daytona_env
SRC=/tmp/opencode/v01src                            # git archive of the tag under test
ROOT=/tmp/opencode/round1; mkdir -p "$ROOT"/{boot,fps,walk}
cd tools/daytona

# 1) render smoke test — proves real pixels on this source, and reads the live
#    __WOW_DEBUG__ state (phase / quests / npc / mob counts)
python3 run_playtest.py --name wow-pt-r1-boot --src "$SRC" --scenario boot \
    --out "$ROOT/boot" --budget 18m >"$ROOT/boot.json" 2>"$ROOT/boot.log" &

# 2) the merge-gate numbers — idle + W-walk x default + ?perf=1, 20 s each.
#    NOTE: run_playtest.py runs the scenario as ONE inline exec capped at 240 s;
#    four 20 s samples need ~200 s, which is cutting it close — this fan-out is
#    exactly why the fleet's detached scenario + scenario_timeout exist.
FPS_SECONDS=20 python3 run_playtest.py --name wow-pt-r1-fps --src "$SRC" \
    --scenario script --script scenarios/fps_bench.cjs \
    --out "$ROOT/fps" --budget 20m >"$ROOT/fps.json" 2>"$ROOT/fps.log" &

# 3) scripted W-walk drive — screenshots + moved_m/anim proof it is playable
WALK_SECONDS=10 python3 run_playtest.py --name wow-pt-r1-walk --src "$SRC" \
    --scenario script --script scenarios/walk_check.cjs \
    --out "$ROOT/walk" --budget 18m >"$ROOT/walk.json" 2>"$ROOT/walk.log" &

wait   # block until all three sandboxes have rendered AND self-deleted
echo "--- verdicts ---"
for j in boot fps walk; do echo "$j:"; cat "$ROOT/$j.json"; done
```

> This single-run path has **no `--warm-snapshot`** (it always pays the `apt` tax,
> ~150 s per run) and no `scenario_timeout`. Both exist only in `fleet.py`, which
> is the reason to prefer it. If you must fan out by shell and want warm boots,
> pass `--image <snapshot-name>` — Daytona accepts a snapshot name as an image —
> but verify chromium is present before relying on it.

Each `*.json` file is that run's single machine-readable verdict line
(`{ok, sandbox, duration_s, phases, artifacts, boot_json}`); each
`*/artifacts/` dir holds that run's screenshots/telemetry. Any run that blows
its `--budget` is killed **and its sandbox still deleted**, so a hung scenario
can't leak a sandbox into the others' budget.

## Reading the fan-out

```bash
# quick pass/fail matrix across the three parallel runs
python3 - <<'PY'
import json, glob
for f in sorted(glob.glob("/tmp/opencode/round1/*.json")):
    d = json.loads(open(f).read().strip() or "{}")
    print(f"{d.get('sandbox','?'):20} ok={d.get('ok')} "
          f"std={(d.get('boot_json') or {}).get('std')} "
          f"art={len(d.get('artifacts', []))} err={d.get('error')}")
PY
```

## Notes

- **Quota**: confirm your Daytona org can hold N sandboxes at once before fanning
  out; on a `DaytonaRateLimitError`/quota error at `create`, that run just reports
  `ok:false` and cleans up — retry with fewer parallel jobs.
- **Isolation is the feature**: 3 identical sources on 3 pristine sandboxes proves
  the result is the build's, not the host's cached `node_modules`/`dist`.
- `scenarios/round1_hook_example.cjs` is a **stub**: it boots, screenshots, and
  prints JSON. Replace the `TODO` block with real gameplay driven through
  `window.__WOW_DEBUG__` + `page.keyboard`/`page.mouse` (never raw physics),
  writing frames/telemetry under `/app/artifacts` so they get downloaded.
