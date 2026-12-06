# Round 3 — RE-SHOOT `780bc5a`: the AFTER leg at the merged-shaft loot tip

Lane `qa-review-daytona-fleet`, worker **L3 re-shoot** (`task_65c8664d065b`), protocol
**qa-fleet/1**, branch `qa3-reshoot`. This directory holds **one** re-filmed AFTER leg at
`780bc5a` (origin/main's src-bearing tip — the merge that SHIPPED B38 loot). It is the only
thing this wave touches: the shipped `../before.mp4` (`f181f65`) and `../after.mp4`
(`9c9fc0d`) are **dated, not erased** — nothing here overwrites, re-scores or edits them.

> WHY A RE-SHOOT: the shipped closing pair carries ONE honest red that was TRUTH at its sha —
> `loot_click = F` at BOTH `f181f65` and `9c9fc0d` (the loot tell `LootSystem.loitableCorpses`
> was content-absent at both). Post-loot-merge that step becomes the B38-on-camera artifact.
> This wave re-shoots the AFTER leg at the merged sha and NOTHING else. **The driver got zero
> line changes** — `../_instrument/final_capture.cjs` is run byte-identical (`driver_rev`
> `sha256[:12] = 5dbfdc0f8a6e`, the same stamp as the shipped pair). A changed script would
> re-shoot a different experiment; the row's power is that nothing else moved.

## ARMS (this is the after side only)

| field | value |
|---|---|
| re-shoot sha | `780bc5a` = origin/main src-bearing tip (B38 LOOT SHIPS) |
| served bundle | `assets/index-C3OFFxnJ.js` (built `BUILD_SHA=780bc5a npm run build` on a detached worktree; the literal `780bc5a` greps INSIDE the bundle) |
| tip at re-shoot | `faf182a` (`git log --oneline 780bc5a..origin/main` = ONLY `faf182a`, a `docs(register)` commit touching `docs/BASELINE_DIRECTOR_CHECK.md` — **docs/register-only, src distance 0**, dated-not-wrong per rule 14) |
| driver | `../_instrument/final_capture.cjs`, `driver_rev=5dbfdc0f8a6e` (byte-identical to the shipped pair, cmp-verified before launch) |
| row | `qa3-l2reshoot-after-5dbfdc-r1` — Daytona sandbox, **warm snapshot `wow-pt-warm-08007833a9`** (apt 0.1s), owner `l2reshoot`, budget 45m, managed background job (rule 16) |

Build/identity gates: `npx tsc --noEmit` green (exit 0) + `npm run build` green on the worktree;
page-level assert `window.__northshire.build === "780bc5a"` (`identity_assert.match=true`) and
the served-bundle name read out of the live DOM before frame one; qa_lib served-artifact assert
`served_assert.match=true` (`served_bundle==own_bundle==assets/index-C3OFFxnJ.js`,
`served_html_sha256==own_html_sha256=caac4ec8ade037ce`, 2133 B both sides). Console errors: **0**.

## THE 9-STEP ROW — re-shoot `780bc5a` beside the shipped after-side `9c9fc0d`

| step | shipped AFTER `9c9fc0d` | **RE-SHOOT `780bc5a`** | reading |
|---|---|---|---|
| start_pose | T | **T** | |
| quest_accept | T | **T** | real click path + row provenance |
| camp_kill | T (dmg 0→68, `kobold_vermin_2`) | **T** (dmg 11→63, `kobold_vermin_2`, kills=1, tabs=1) | same byte-identical target-authority loop lands REAL damage |
| **loot_click** | **F** | **T** | **the ONE expected delta.** First click opens `#loot-window` on the CONFIRMED corpse — `window_opened_first_click=true`, tiles=1, item **“6 Copper”**, tell `loot_tell_fresh_corpse={seam_present:true, seam_ids:[kobold_vermin_2], glimmer_count:1}`. B38 on camera. |
| vineyard_crates | T | **T** | |
| mine_walkin | T | **F** | **NEWS, not the delta — see below.** |
| abbey_exterior | T | **T** | facade predicate green |
| night_pose | T | **T** | |
| floaters (notes) | `feel_present=true, popups=11` | **`feel_present=true, popups=11`** | numbers layer unchanged (no regression) |

**loot_click is a genuine, non-retryable green** (rule 18's respawn-slot class would read
*nothing* with the game healthy; here the click-level read is positive on the first press and
carries the light tell, so no re-run-into-a-green is warranted for this step). The loot tell
`seam_present=true` + `glimmer_count=1` (the `#ffe08a` additive octahedron over the corpse,
seen glowing in `stills/b38_window_open_780bc5a.jpg`) is the content proof the merge shipped.

The lane's **pre-armed dead-hero false-F classification** (the repo smoke's E-to-loot check
failing as `deadHero:true`/`'You have died.'` under the suite's ~12 s press spacing — mail
msg_071068d5f201) is **NOT the mechanism here**: this leg's loot step reads **T**, so the
classification branch never triggers, no `r3e_probe` leg is required, and the script was never
edited. Corroborating that the hero was alive at press (the precondition that makes T real):
the same step returned `window_opened_first_click=true`, `tiles=1`, item “6 Copper”, the corpse
`Health 0%` tooltip, and the fresh light tell — none of which a dead hero can produce — and the
immediately preceding `camp_kill` was green (`kills=1`, real damage 11→63). The loot is green by
its OWN read, not by absence of a red.

### mine_walkin `T→F` — the one unexpected diff, named as NEWS (rule 19)

`mine_walkin` was T at both shipped shas and reads **F** at `780bc5a`. It is UNRELATED to the
loot merge (the walk-in predicate is a camera-crossing read, byte-identical driver, the merge
touched loot/reach/lantern code not the walk), and its own telemetry convicts the RIG, not the
game: **`crossed=false`**, `final_player.z = -86` = the pose's START z (the held-W walk
advanced **0 m**), `in_room_samples=0`, `behind_lag_m=8.69` (> 6.5 m). The whole take ran at
**capture fps 3.6** (rAF supply ≈ 278 ms/frame under SwiftShader WebGL2 — well past the
`>= ~200 ms` load line, rule 23). A player frozen at the start pose with zero net displacement
is a clock, not a walkability finding.

**Rule-19 disambiguation re-run `qa3-l2reshoot-after-5dbfdc-r2`** (same bytes, same warm
snapshot, `served_assert.match=true`, `verdict=PASS`) reproduced the exact same shape:
capture fps 3.8, `loot_click=T` again (`opened=true`, “6 Copper”, `seam_present=true`,
`glimmer=1`), and `mine_walkin=F` with the **identical** `crossed=false` / frozen `z=-86` /
`behind_lag=8.69` read. So `mine_walkin` is **reproducibly UNMEASURABLE on this rig at ~3.6–3.8
fps** — a rule-11 TRAJECTORY verdict that needs a real held-W walk the software renderer cannot
supply 6 m of within the 4.6 s/waypoint wall budget — **not** a single-run fluke and **not** a
loot-merge regression (the shipped `9c9fc0d` rows measured it green on faster runs, and nothing
in the merge touches the mine walk-in). It is **NOT re-scored** and **NOT folded into the loot
story**; it is a dated rig observation carried beside the row. The loot deliverable, by
contrast, is **reproducible**: `loot_click=T` with the light tell on both legs.


## mp4 facts (`after_lootfix.mp4`, all MEASURED off the muxed file, not asserted from the flag)

| field | value | bar |
|---|---|---|
| duration | 72.22 s | 60–90 s ✅ |
| size | 3,843,271 B (3.67 MB) | ≤ 15 MB ✅ |
| codec / pix_fmt | h264 / yuv420p | ✅ |
| resolution | 1280×720 | ✅ |
| faststart | **moov-before-mdat, MEASURED** (`ffprobe -v trace` → first atom `type:'moov'`) | ✅ |
| audio | 1× aac, 48000 Hz, 2ch, REAL master-bus tap | 1 aac track ✅ |
| audio level | mean **−19.7 dB**, max −3.4 dB, silent_carrier=false | −35…−15 band ✅ |
| capture | 260 frames @ 3.6 fps (cdp_frame_timestamps), pad 0 s | slow-rig note |

## Artifacts in this directory

* `after_lootfix.mp4` — the re-shoot take (9 steps, 72.22 s, faststart measured).
* `telemetry/after_lootfix_telemetry.json` — the full row (steps, notes incl. `floaters`,
  `verify`, stills, `identity_assert`, `loot_tell_fresh_corpse`). `filmed_sha=780bc5a`,
  `tip_at_capture_start=faf182a`, `driver_rev=5dbfdc0f8a6e`.
* `telemetry/wave_results.json` — the Daytona pipeline proof (`served_assert`, sandbox name,
  phases, `build_class.tarball_sha256`, teardown-verified 0-of-ours alive).
* `stills/b38_window_open_780bc5a.jpg` — **the open loot window at max opacity**: `#loot-window`
  “Kobold Vermin” panel fully faded-in with the “6 Copper” tile, the corpse’s `Health 0%`
  tooltip, and the B38 light tell glowing on the corpse. Lifted from the on-camera take at
  `t≈45.05 s` (the driver is unchanged and records no loot still, so the still is derived from
  the video — no instrument added).
* `stills/still_{palette_grass_sunlit,azure_river,abbey_exterior,landmark_road_fingerpost,camp_night}_after.jpg`
  — the five standard same-hard-coded-args stills at `780bc5a` (unchanged driver pose args).
* `stills/camp_night_reshoot_pair.jpg` — labelled pair: shipped `f181f65` before side (read-only,
  untouched) beside the new `780bc5a` after side, each labelled with the bundle it served.

## Falsifiable re-print (one command, reads ONLY committed files)

The three-row loot comparison — `f181f65` F, `9c9fc0d` F, `780bc5a` **T** — plus the tell:

```bash
cd playtests/round3/final-capture && \
jq -r '"\(.video.identity_assert.page_build) loot_click=\(([.video.step_ok_table[]|select(.step=="loot_click").ok]|.[0])) window_open_first_click=\(.video.steps[]|select(.step=="loot_click").notes.window_opened_first_click) tell_seam_present=\(.video.steps[]|select(.step=="loot_click").notes.loot_tell_fresh_corpse.seam_present) glimmer_count=\(.video.steps[]|select(.step=="loot_click").notes.loot_tell_fresh_corpse.glimmer_count) mine_walkin=\(([.video.step_ok_table[]|select(.step=="mine_walkin").ok]|.[0])) | \([.video.step_ok_table[]|"\(.step)=\(if .ok then "T" else "F" end)"]|join(" "))"' \
  telemetry/before_telemetry.json telemetry/after_telemetry.json reshoot-780bc5a/telemetry/after_lootfix_telemetry.json
```

Expected and observed (verbatim):

```
f181f65  loot_click=false ... tell_seam_present=false glimmer_count=0 mine_walkin=true | start_pose=T quest_accept=T camp_kill=T loot_click=F vineyard_crates=F mine_walkin=T abbey_exterior=T night_pose=T
9c9fc0d  loot_click=false ... tell_seam_present=false glimmer_count=0 mine_walkin=true | start_pose=T quest_accept=T camp_kill=T loot_click=F vineyard_crates=T mine_walkin=T abbey_exterior=T night_pose=T
780bc5a  loot_click=true  ... tell_seam_present=true  glimmer_count=1 mine_walkin=false | start_pose=T quest_accept=T camp_kill=T loot_click=T vineyard_crates=T mine_walkin=F abbey_exterior=T night_pose=T
```

The ONE expected delta (loot_click `F,F → T`, seam `false,false → true`, glimmer `0,0 → 1`) is
present. The other diff — `mine_walkin T → F` — is named as NEWS above and not folded into the
loot story.

## Hygiene

Daytona-only (rule 1); npm-free serve of the host dist (rule 2); served-bundle assert on the
leg (rule 3, `match=true`); `source /root/.daytona_env` + `DAYTONA_API_KEY=$DAYTONA_KEY`;
`preflight --owner l2reshoot --want 1` before create (cap 18); sandbox `qa3-l2reshoot-*`
ledger-owned and **deleted in `finally`** (teardown verified 0-of-ours alive); the one foreign
sandbox `l3-shack-swap-a9`/`lane-final-2` was never created by this lane and never touched.
The reap functions are boundary-only and were NOT run mid-wave. All cited paths were
`ls`/`git status`-verified at write time.
