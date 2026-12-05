# Parallel Daytona playtests (Round-1 scenario fan-out)

Each `run_playtest.py` invocation is fully independent: its own sandbox, its own
`--name`, its own budget, and its own guaranteed teardown. Launch them as
background OS jobs and `wait` for all of them — Daytona provisions the sandboxes
concurrently. Use a **unique `--name` and `--out` per run** so downloads never
collide.

## Boot + two script scenarios, 3 sandboxes at once

```bash
source /root/.daytona_env
SRC=/workspace/wow-northshire-agentic          # path to the branch worktree you want tested
ROOT=/tmp/opencode/round1
mkdir -p "$ROOT"/{boot,combat,ui}
cd tools/daytona

# 1) render smoke test — proves real pixels on this branch head
python3 run_playtest.py --name wow-pt-r1-boot    --src "$SRC" --scenario boot \
    --out "$ROOT/boot"    --budget 20m >"$ROOT/boot.json"    2>"$ROOT/boot.log" &

# 2) combat-drive scenario — reviewer swaps the stub for the real 3D harness
python3 run_playtest.py --name wow-pt-r1-combat  --src "$SRC" --scenario script \
    --script scenarios/round1_hook_example.cjs \
    --artifacts 'artifacts/**' --out "$ROOT/combat" --budget 25m >"$ROOT/combat.json" 2>"$ROOT/combat.log" &

# 3) UI-audit scenario — same stub today, a ui-audit driver tomorrow
python3 run_playtest.py --name wow-pt-r1-ui      --src "$SRC" --scenario script \
    --script scenarios/round1_hook_example.cjs \
    --artifacts 'artifacts/**' --out "$ROOT/ui"   --budget 25m >"$ROOT/ui.json"       2>"$ROOT/ui.log" &

wait   # block until all three sandboxes have rendered AND self-deleted
echo "--- verdicts ---"
for j in boot combat ui; do echo "$j:"; cat "$ROOT/$j.json"; done
```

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
