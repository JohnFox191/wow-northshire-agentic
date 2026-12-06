# SECOND GATE — `src/ui/Trade.ts` re-proved on the shipped tip

**Verdict: 69 rows / 69 pass, 0 console errors, provenance `VERIFIED`, in-page build stamp
`9c9fc0d` == the sha the dist was built with.** Sandbox `qa3-vendor-trade-tipgate`, scenario wall
305.7 s, fleet wall 365.1 s, teardown verified (`ours_alive: []`).

Gate-(b)'s PASS replayed the **combat** bytes (byte-identical `8514d93` → tip) and therefore never
contained this file's delta. This directory is the missing half: the same `drive.cjs`, pointed at a
dist built from the tip tree, plus the two identity rows the lane run did not have.

## Identity: measured, not assumed

| Layer | Proof in the artifacts |
|---|---|
| Which bytes were served | `telemetry.json → provenance.served_bundle == own_dist_bundle == ["index-KSe5KmeO.js"]`, `match: "VERIFIED"`. The fleet independently refuses the row unless the served `index.html` and bundle hash match the uploaded dist: `served_html_sha256 == own_html_sha256 == remote_idx_sha256 == 98e8e1c362328acb`, `own_dist.bundle_sha256 = 59a98f7b4ec65f9f`. |
| **Which commit built them** | `in_page_build_stamp_is_the_built_commit`: the page prints `window.__northshire.build = "9c9fc0d"` (`src/main.ts:142`, baked by `vite.config.ts:9-20` from `BUILD_SHA`), and the row refuses `"unknown"` outright. This is what makes a stale lane-era bundle (`index-CDav9HAy.js` and friends) unable to pass. |
| How it was built | `cd /tmp/opencode/gate-tip && BUILD_SHA=$(git rev-parse --short HEAD) npx vite build` at detached HEAD `9c9fc0d` → `dist/assets/index-KSe5KmeO.js`. The `build` phase in the sandbox was `0.0 s`: the sandbox served this dist and built nothing. |

## The acceptance rows, as numbers

| Claim | Row → value in `telemetry.json` |
|---|---|
| purse line agrees with the bag-bar HUD at every step | `purse_agrees_with_hud_at_open` `{window:"5 Silver", hud:"5 Silver"}`, plus `purse_line_and_hud_follow_the_buy` and `hud_purse_is_still_the_truth_after_the_windows_close` |
| 25c × 2 deletes exactly 50c | `buy_deletes_exactly_25c_twice` `{purse:[500,475,450]}` |
| pouch dims + refuses when short-by-buying | `unaffordable_row_marked_poor` (`row: "trade-row clickable poor"`) after `buy_water_1` spent the purse, then `unaffordable_buy_refuses_with_a_line` |
| Sell All Junk keeps quest items **and** food | `sell_all_junk_credits_and_keeps_quest_item_provisions_and_stock` `{purse:[327,345]}` (+18c), bag keeps `tough_hunk_of_breadx2`, `refreshing_spring_waterx1`, `rough_arrowx10`, `tough_wolf_meatx1` |
| tray eats on click and on `KeyQ` | `eating_consumes_one_from_the_stack` (`breadx2 → breadx1`) and `tray_follows_the_stack_and_keeps_the_remaining_kind` (bread gone, water cell kept, tray open) |
| training ladder numbers reproduce | `bandage_heal_grew_after_training` **55 → 67** (`hp 40→95` then `40→107`, same 144 ceiling) and `rend_bled_harder_after_training` **3 → 5** (`damage_drops [3,3,3,3]` → `[5,5,5,5]`) |
| zero console errors | `zero_console_errors` `{count: 0, first: []}` over the whole run |
| the fleet's own verdict | `fleet_summary.json` — `"ok": true, "n_ok": 1, "n_failed": 0`, `verdict: "PASS"`, `teardown.ours_alive: []`, phases `apt 33.4 / scenario 305.7 / download 5.5` (verbatim row with the 160 artifact paths elided; they are this directory) |

The bandage delta is exactly +12 here and in the lane run (55/67 vs 56/68); `Combat.ts:697`
`30 + 6*level + bonus` = 48 at Level 3, the remainder is the regeneration that landed inside the
measurement window — both rows carry `hp_before`/`hp_after`/`max` so the arithmetic is checkable.

## The first attempt failed, and what it found

The first tip run (`/tmp/opencode/daytona_gate.log`, out `/tmp/opencode/l3d-gate`) came back
**66/69**: all three bleed rows red, `hp` flat at 65 for seven seconds with the target at
`dist 8.7, 9.7, 10.5, 12.2 …`. Not flake — the tip added a reach gate to the ability:

> `src/combat/Combat.ts:622` — `else if (def.id === 'rend' && !this.canReachTarget()) { usable = false; reason = 'Target too far'; }`

My rewrite had removed the melee close, so the cast was **refused**, and a refused cast reads
exactly like a bleed that never ticks. Fixed in `273e0eb`: the measurement closes into melee before
pressing `Digit4`, and the row now records `cast_from_dist` (4.1), the mob's real AI state
(`["chase","attack"]`) and the bar's own refusal line, so this failure mode can never be silent
again. The second run is the one committed here.

## One disclosure that matters for reproducing this

The tip's `tools/daytona/run_playtest.py` **does not parse** — commit `9c9fc0d` carries committed
conflict markers at lines 421 and 486 (`<<<<<<< HEAD` / `>>>>>>> origin/combat-feel-abilities`), so
`python3 -m py_compile tools/daytona/run_playtest.py` dies with `IndentationError: expected an
indented block after 'with' statement on line 420`, and `qa_fleet.py` cannot even `--dry-run`. It is
the only tracked file at the tip with markers (`git grep -n "^<<<<<<< \|^>>>>>>> " 9c9fc0d -- .`).

To avoid smuggling a fix for another lane's file into my branch, the run was driven from a **scratch
worktree** (`git worktree add --detach /tmp/opencode/gate-tip 9c9fc0d`) in which that one file had
the HEAD side of both conflicts kept, uncommitted. Nothing about the game build changed: the served
bytes are the tip's, and the page said so. The defect itself is reported to the coordinator — every
lane's self-serve cloud path is dead at the tip until it is resolved.

## Reproduce

```bash
git worktree add --detach /tmp/opencode/gate-tip 9c9fc0d
ln -s <a node_modules> /tmp/opencode/gate-tip/node_modules
# repair tools/daytona/run_playtest.py locally (see the disclosure above), then:
cp playtests/round3/npcs-vendor-trainer/drive.cjs /tmp/opencode/gate-tip/playtests/round3/npcs-vendor-trainer/
cp playtests/round3/npcs-vendor-trainer/matrix-tipgate.json /tmp/opencode/gate-tip/playtests/round3/npcs-vendor-trainer/
cd /tmp/opencode/gate-tip && BUILD_SHA=$(git rev-parse --short HEAD) npx vite build
source /root/.daytona_env
DAYTONA_API_KEY=$DAYTONA_KEY QA_DIST_DIR=/tmp/opencode/gate-tip/dist \
  python3 tools/daytona/qa_fleet/qa_fleet.py \
    --matrix playtests/round3/npcs-vendor-trainer/matrix-tipgate.json \
    --src /tmp/opencode/gate-tip --out /tmp/opencode/l3d-gate2 --parallel 1
```

`matrix-tipgate.json` sits next to `drive.cjs` in this lane directory and carries
`EXPECT_BUILD_SHA: "9c9fc0d"` — change it to the sha you actually build from and the stamp row will
tell you if you did not.
