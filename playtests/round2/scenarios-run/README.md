# Round-2 fleet — exact scenario sources that ran

These are the **frozen copies** of the `.cjs` scenarios the Round-2 Daytona fleet executed, so this
run is reproducible from the branch even though `tools/daytona/scenarios/` is a *shared* worktree
location that sibling lanes co-edit concurrently.

- Gate game code: `a391123` (merged SHA). Harness: this branch.
- Build tree actually served: `/tmp/opencode/gate-build` (`git archive HEAD` of the gate game code +
  this branch's harness). Repair-wave commit: **`076cc27`**; the only diff vs the primary wave is the
  `core_loop.cjs` (`accept`→`acc` summary ref) and `b35_bag.cjs` (drivable `brotherhood_of_thieves`
  chain) fixes described in `docs/QA_ROUND2.md` §5.
- Fleet command:
  `python3 tools/daytona/fleet.py --matrix matrix/round2.json --src <gate-build> --warm-snapshot wow-pt-warm-08007833a9 --parallel 7`
  then `--matrix matrix/r2_repair.json --parallel 2`. `?nosave=1` auto-injected on the detached path.
