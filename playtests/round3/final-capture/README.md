# Round 3 — FINAL CAPTURE: the before/after pair for the whole round

Lane `qa-review-daytona-fleet`, worker `final-capture` (task_f577fe7c6b55),
protocol **qa-fleet/1**. Director final-capture order: one scripted 60–90 s gameplay video per
arm, five same-pose still pairs, one adaptive fps row — captured in **Daytona sandboxes** (rule 1),
npm-free serve of host-built dists (rule 2), served-bundle assertion on every leg (rule 3), ledger
attribution and `finally`-delete hygiene (rules 4–5).

> STATUS: CAPTURED. Both arms are Daytona sandbox rows (`verdict=PASS`, `served_assert.match=true`,
> teardown verified 0-of-ours alive, `telemetry/wave_results.json`). The pair, the ten stills, the
> five pair cards and the fps row are on disk next to this README; every number below is quoted
> from the committed telemetry, never from memory.

## ARMS (identity is non-negotiable)

| arm | sha | served bundle | build identity |
|---|---|---|---|
| BEFORE | `f181f65` (round-3 kickoff, forever) | `index-66RvGKhS.js` | `BUILD_SHA=f181f65 npm run build` on a detached worktree; SHA string grep-verified INSIDE the bundle; page-level assert `window.__northshire.build === "f181f65"` + served bundle name read from the LIVE DOM before frame one — mismatch or `unknown` exits 2 and captures NOTHING |
| AFTER | `9c9fc0d` (**main tip at capture start**, re-pinned by the Director's tip-lock ping after a fresh fetch) | `index-KSe5KmeO.js` | `BUILD_SHA=9c9fc0d npm run build` on a detached worktree (the combat lane's prebuilt `index-C3rKbZDl.js` is deliberately NOT served — it is stale for the tip per the ping's own measurement); same page-level assert |

Both arms run the **byte-identical** driver `_instrument/final_capture.cjs` (driver_rev
`sha256[:12]` stamped into every telemetry). A BEFORE red is the round's delta; a BEFORE green is
also the round's truth. The script is never edited toward either side.

## The ABSENCES sentence (both arms, dated — rules 14 + 21)

BEFORE filmed at `f181f65`, AFTER filmed at `9c9fc0d` = main tip at capture start (re-pinned by
the Director's tip-lock ping; my own fresh fetch confirmed `origin/main = 9c9fc0d`). All presence
claims measured **by content grep at the correct LEVEL** (rule 21, as hardened tonight by the
ping's own correction): a **src-level** grep and a **bundle-level** grep need different defining
symbols — `combatText`/`FeelHost` exist at tip `src/` (Combat 2, FloatingText 1, Game 1, FeelHost
4) but the minified bundle carries the durable literal `__feel` (count 1) while the identifier
`combatText` is minifier-stripped (count 0). Quoting the wrong level re-creates the silent false
zero, so each claim below names its level:

* **the ccaf combat-numbers layer — PRESENT at AFTER `9c9fc0d`, ABSENT at BEFORE `f181f65`**
  (src-level `FeelHost`/`combatText`: non-zero at tip, zero at `f181f65`; bundle-level `__feel`:
  present in `index-KSe5KmeO.js`). History note kept because it is the round: the merge landed,
  was reverted, and the revert-of-revert landed at `9c9fc0d` at GATE-(b) PASS between my build
  prep and this capture — the ping caught it, I refetched and rebuilt (the combat lane's prebuilt
  `index-C3rKbZDl.js` was measured STALE for the tip and is deliberately not served).
* **'Numbers on camera' is NOT the round's delta, and the pair refuses to engineer a red.**
  `f181f65` ships a LIVE legacy `FloatingText` layer (`#floaters`, `.floater` slots;
  `Enemy.ts:361`/`Combat.ts:495` spawn on real damage at that sha) — the host smoke measured real
  damage painting real digits at BEFORE. So the scripted floater step reads honestly GREEN on
  BOTH arms; the true contrast lives in `notes.floaters` per-feature layer fields:
  `feel_present`/`popups` PRESENT at AFTER, ABSENT-with-`reason_if_absent` at BEFORE (rule-21
  shape: an absent layer reads `present:false` WITH a reason, never a zero-traffic ambiguity).
* **the loot tell (`LootSystem.loitableCorpses`) — ABSENT on BOTH sides** (src-level grep: 0 at
  tip, 0 at `f181f65`) — the B38 first-click loot-window row is expected to read the SAME on both
  sides; whatever `f181f65`-era loot behavior is, that is what AFTER ships; the row carries its
  own chat tail so silence vs "Empty." stays distinguishable.
* **vendor/trainer fixes — PRESENT at tip** (`Trade.ts` carries the 8989bdd/7f94adf re-lands);
  the capture script never opens a trade pane, so no row is affected — stated because the ping
  named it and a reader may expect a cell for it.
* **mine-camera threshold fix (`interiorArmLimit`/`interiorAirCeil`) — PRESENT at tip**; at the
  kickoff rev the mine walk-in measured GREEN on the host predicate (cam z −95.6 past the −92
  mouth, lag 4.6 m) — the bury-and-stuck defect the fix lane chased was introduced AND fixed
  INSIDE the round, between the bracketing shas; a before green that the fleet's own history
  explains (dated-not-wrong, rule 14).
* **landmark families (PropTable: vineyards/road) — PRESENT at tip, ABSENT at `f181f65`**: the
  vineyard-crates beat is the clean round delta — red before, green after.

## Instrument smoke (host, dated, NOT a fleet row)

Per the records lane's hard lesson, the driver was proven on the host BEFORE any sandbox was
spent: each dist served on its own port, the served `index.html` bundle asserted against the
dist's own (never trust the port), the same driver run on both arms.

**rev `0799852c13c0`** (dated 2026-12-06, host SwiftShader ~2.8 capture-fps — wiring evidence only):
BEFORE arm finished **leg ok=true**: video verify green (70.72 s, 4,434,235 B, h264/yuv420p,
faststart MEASURED via `ffprobe -v trace`, aac 48k stereo, volumedetect mean −23.9 dB / max
−6.1 dB, no silent carrier), identity gate passed, 0 console errors, five 1280×720 stills green.
Step ok-table (before): `start_pose=T quest_accept=T camp_kill=F loot_click=F vineyard_crates=F
mine_walkin=T abbey_exterior=F night_pose=T`. That run surfaced and forced THREE instrument fixes
(all instrument-side, never game-side), each traceable to its telemetry row:

1. **abbey_exterior projected a point BEHIND the camera** — the follow cam sits at z≈27 at the
   plaza pose and looks north, so the gate board at z=28.4 projected `{x:817,y:-2129,inFront:false}`
   (its own telemetry). A predicate the camera can never satisfy reds BOTH arms — one red on both
   sides is an instrument tell. The step now projects the nave facade point (0, ground+2.5, 13.5).
2. **the kill loop chased one fixed mob while the game fought another** — before-arm hp trail:
   hp 20→20 for ~5 s at 1.8 m while `damageDealt` climbed to 58: `Tab` targets the game's own
   nearest mob, which is not necessarily the one the nearest-probe named, and the runtime target
   carries no `.id`. The final loop reads the ENTIRE kobold field per iteration, fights the
   nearest living candidate (re-Tab when nothing is targeted), and a corpse is confirmed by an
   INDEPENDENT re-read of `alive === false` (rule 15) — never by the loop's own break.
3. **floater sampling tightened** (900 ms + `paintedEver` latch): the legacy layer lives on a slot
   pool with short lifetimes; 1.5 s sampling could have missed the whole paint on a slow renderer.
   The probe keeps the rule-21 shape: an ABSENT layer reads `present:false` WITH a reason;
   zero-traffic-on-live-counter stays distinguishable from layer-absent.

Plus the quest-row provenance patch (Director trap msg_c6f8e935d869): the accept beat clicks the
quest row first and the ok-flag carries `row_found` + `row_clicked` (the row's own text), so a
premise miss can never wear a game-defect costume.

**rev `73862170de5f`** (dated 2026-12-06, BEFORE arm re-smoke): leg ok=true again (72.02 s,
6,667,717 B, faststart measured, aac mean −22.7 dB, 0 silent carrier), all five stills green,
`abbey_exterior` flipped to green on the facade predicate (`{x:636,y:226,inFront:true}`), and the
step table honestly read `camp_kill=F loot_click=F vineyard_crates=F` — the last two ARE the
round's delta at `f181f65`, but the kill red was a NEW instrument bug of my own making: the
field-loop chased `field.ids[0]` (raw `mobs()` order) while the game's Tab-target sat elsewhere —
damage 0→0 across 38 s with `tabs=1`. Self-caught from my own telemetry, and the fix is the
fleet's read-what-you-hit contract: the loop now attacks **the game's own snapshot target**
(`Runtime.ts:229/627` carries `target{id,name,kind,hp,maxHp,x,z}` — the authority), re-Tabs
(counted) when nothing is targeted, cycles Tab (≤8, real keypresses) off a non-kobold, and a
corpse is confirmed only by an INDEPENDENT post-loop `alive === false` re-read (rule 15).

**rev `5dbfdc0f8a6e`** (final, both arms, both pinned dists, run 2026-12-06 in parallel):
**both legs clean, and the step table IS the round's delta story:**

| step | BEFORE `f181f65` | AFTER `9c9fc0d` | reading |
|---|---|---|---|
| start_pose | T | T | |
| quest_accept | T | T | real Willem click path, row provenance stamped |
| camp_kill | **T** (dmg 0→68, 21.5 s, `kobold_vermin_2`) | **T** (dmg 0→68, 18.2 s) | target-authority loop lands REAL damage both sides |
| loot_click | F | F | tell absent at BOTH shas — identical reading, as predicted |
| vineyard_crates | **F** | **T** | PropTable landmark delta, red-before/green-after |
| mine_walkin | T | T | |
| abbey_exterior | T | T | facade predicate green both sides |
| night_pose | T | T | |
| floaters (notes) | painted=T, `feel_present=false`, `popups=null` (reason stamped) | painted=T, **`feel_present=true`, `popups=10`** | the true numbers-layer contrast, on camera |
| video | 62.50 s, 4,514,244 B, faststart measured, aac mean −23.1 dB | 62.72 s, 3,390,836 B, faststart measured, aac mean −20.5 dB | both inside 60–90 s / <15 MB / in-band |
| stills | 5/5 green at 1280×720 | 5/5 green | identical hard-coded args both sides |

Same kill, same damage total (68), same victim id on both arms from the byte-identical driver —
the instrument is symmetric; only the game differs across the pair. The Daytona wave rows are
what ship as evidence (rule 1); these host rows remain wiring proof only.

## THE WAVE (Daytona, `qa-fleet/1`, run 2026-12-06)

`qa_fleet.py --matrix _instrument/matrix_final.json --warm-snapshot wow-pt-warm-08007833a9
--parallel 2` — fleet wall 209.9 s; legs `qa3-finalcap-before-r1` (152.1 s) and
`qa3-finalcap-after-r1` (203.9 s); **both `verdict=PASS`**; teardown `verified, 0 of ours alive`;
every leg served-bundle asserted (`served_assert.match=true`, html-sha pair recorded in
`telemetry/wave_results.json`). Both legs stamp the same `driver_rev=5dbfdc0f8a6e` and
`tip_at_capture_start=9c9fc0d`.

| | **BEFORE `f181f65`** | **AFTER `9c9fc0d`** |
|---|---|---|
| in-page identity | build=`f181f65`, bundle `./assets/index-66RvGKhS.js`, match=true | build=`9c9fc0d`, bundle `./assets/index-KSe5KmeO.js`, match=true |
| console errors | **0** | **0** |
| start_pose | T | T |
| quest_accept | T — row clicked: **“! A Threat Within”** (found 1 of 1); opened via labelled `gm.interactNpc` fallback (the NPC-model click missed at this pose on this render) | T — row clicked: **“! A Threat Within”**; opened via the REAL `page.mouse.click` on Willem |
| camp_kill (REAL combat) | T — `kobold_vermin_3`, damage **13→66** (`kills=1`), 26.0 s, tabs=1 | T — `kobold_vermin_2`, damage **0→68** (`kills=1`), 27.5 s, tabs=1 |
| floaters-on-camera | painted=T **during the fight**; ccaf layer `feel_present=false`, `popups=null` (reason stamped) | painted=T; **`feel_present=true`, `popups=11`** — the new layer painted eleven numbers during one real fight |
| loot_click (first click) | F — window did NOT open; chat spoke (`Kobold Vermin: You no take candle!`) | F — identical reading, identical chat tell |
| vineyard_crates | **F** — `landmark-vineyards` group absent at this sha | **T** — ancestor-effective crates visible in frame |
| mine_walkin | T — crossed, cam z=−95.6, lag 4.60 m, in-room ratio 0.30 | T — crossed, cam z=−95.6, lag **4.28 m**, in-room ratio **0.70** (same-pose camera delta) |
| abbey_exterior | T | T |
| night_pose | T (crickets: NOTED in `steps[night_pose].notes.crickets`, not gated) | T (same) |
| mp4 | 65.88 s, 4,437,771 B, h264/yuv420p 1280×720, **faststart measured**, aac mean **−23.0 dB** max −5.8 dB, not silent | 61.69 s, 3,664,922 B, same codecs, **faststart measured**, aac mean **−21.7 dB** max −5.1 dB, not silent |
| stills | 5/5 green | 5/5 green |
| fps row | — (arm-pinned row lives on the tip) | **5.5 fps**, pacing 0 % frames >250 ms, settled tier `minimal` (scale 0.4, canvas 512×288, 0.15 MPix), sandbox loadavg pair `16.59…/15.47…` — **gate `fps>=10` FAILS at this sha under these conditions and the row says so**; reported with its sha, the table does the delta |

Both videos sit inside the 60–90 s bar, under 15 MB, and inside the −35…−15 dB master-bus band.
The `loot_click` and the before-side `vineyard_crates` reds are the deliverable, not failures; the
quest-beat `via` difference (fallback vs real click) is environmental (click hit on a live-NPC
frame) and is recorded per arm, with the row-click provenance identical on both sides.

**Falsifiable re-print (one command, reads only committed files):**

```bash
cd playtests/round3/final-capture && jq -r '"\(.video.identity_assert.page_build) \(.video.identity_assert.served_bundle) match=\(.video.identity_assert.match) | \([.video.step_ok_table[] | "\(.step)=\(if .ok then "T" else "F" end)"] | join(" ")) | dur=\(.video.verify.duration_s)s \(.video.verify.size_bytes)B h264/\(.video.verify.pix_fmt) faststart=\(.video.verify.faststart) mean=\(.video.verify.audio_mean_db)dB | floaters feel=\(.video.notes.floaters.end_state.feel_present) popups=\(.video.notes.floaters.end_state.popups)"' telemetry/before_telemetry.json telemetry/after_telemetry.json && ffprobe -v trace before.mp4 2>&1 | grep -m1 -oE "type:'(moov|mdat)'" && ffprobe -v trace after.mp4 2>&1 | grep -m1 -oE "type:'(moov|mdat)'" && jq -c '{fps, gate_pass: .gate.pass, tier: .settled_tier, canvas: .canvas_px, mpix: .effective_mpix, build}' fps/after_fps_row.json
```

Expected: two identity lines with `match=true`, before `vineyard_crates=F` / after `=T`, floaters
`feel=false popups=null` vs `feel=true popups=11`, two `type:'moov'` first-atom hits, and the fps
row `fps=5.5 gate_pass=false build="9c9fc0d"`.

## How to read a row

| field | where it comes from | what it can be wrong about |
|---|---|---|
| `identity_assert` | the RUNNING page: `window.__northshire.build` + the served bundle name from the live DOM | a mismatching leg exits 2 and captures NOTHING — an unreadable/`unknown` identity is inadmissible (Director ruling) |
| `served_assert` | qa_lib pipeline `results.json` (served bytes vs uploaded dist) | a row without `match == true` is inadmissible |
| `step_ok_table` | per-step predicates of the SAME driver on both arms (`driver_rev` equal ⇒ differences are game facts, not instruments) | a red is a FINDING (round delta or a NAMED harness blocker — rule 15's INCONCLUSIVE) |
| `verify` (per mp4) | `ffprobe -show_format -show_streams` + atom order via `ffprobe -v trace` + `volumedetect` on the MUXED file | faststart is MEASURED moov-before-mdat (rule 13); `max ≤ −60 dB` = silent carrier = fail |
| `fps_row` | rAF deltas over a 35 s window, LIVE governor (no `?tier`), `/proc/loadavg` pair read in the sandbox | pose verdict (rule 11): `teleport(0,22) aimAt(0,-2)` — the position IS the input |

## Files (the pair itself)

* `before.mp4` / `after.mp4` — 1280×720, h264/yuv420p/crf28, faststart measured, one aac track of
  REAL master-bus audio (in-page mirror tap), volumedetect quoted in each telemetry.
* `telemetry/before_telemetry.json` / `after_telemetry.json` — the full rows (steps, notes,
  verify, stills, fps_row, console errors) as downloaded from the sandboxes.
* `stills/<pose>_{before,after}.jpg` + `stills/<pose>_pair.jpg` — five poses, identical hard-coded
  teleport+aim+hour+cam args (in-telemetry `args` + `readback`), cross-poll camYaw+camPitch+XZ
  settle (rule 18) before every frame; pair cards label each side with the bundle it actually served.
* `fps/after_fps_row.json` — the one adaptive row at the AFTER tip with the three MEASURED pixel
  fields (`canvas_px`, `render_scale`, `effective_mpix`) and the sandbox loadavg pair.
* `_instrument/` — the driver (byte-identical on both arms), the host smoke scripts, and the wave
  matrix, as executable evidence (re-film shape, rule 13).
