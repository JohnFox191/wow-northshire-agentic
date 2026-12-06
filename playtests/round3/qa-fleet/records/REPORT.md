# Round 3 — before/after capture records (lane `fleet-records`)

Every mp4 here is a **before/after gameplay video** for one line of
[`docs/QA_ROUND3_FEEDBACK.md`](../../../../docs/QA_ROUND3_FEEDBACK.md) §1–§6, plus the main-side
Defias double-headwear P1. Captures run in **Daytona sandboxes** (WebGL2 / SwiftShader), never in a
browser on this host. Two things in this directory were measured on the host and are labelled as
such: the instrument demonstration in [`_instrument_history/`](_instrument_history/) and nothing
else.

## How to read a row

| field | where it comes from | what it can be wrong about |
|---|---|---|
| `build sha` | `window.__northshire.build`, stamped per capture | — (read from the running page, not from the filename) |
| `served_assert` | the fleet's `results.json` (bundle name **and** `index.html` sha256 of the served page vs the uploaded dist) | a row without `match == true` is **inadmissible** and is not indexed, no matter how good the video looks |
| `protocol` | `qa-fleet/1` (coordinator's `qa_lib.protocol_stamp()`, mirrored per telemetry) | rows are comparable **only inside one protocol version**; my two capture-only launch args are named in `capture_extra_args`, never folded into the base list |
| `boot_class` | `warm` on every leg (host-built `dist` served in, `apt`/`build` phases 0.0) | lifetimes are comparable only within a boot class — a warm lifetime quoted against a cold baseline is a different kind of lie |
| `driver_rev` | last commit whose `rec_capture.cjs` is byte-identical to the one that filmed the row, computed with `git log -1 --format=%h` on the driver path | a before/after pair whose driver revs differ did not share measurement code |
| verdict class | declared per beat in the [lane README](../../../../tools/daytona/qa_fleet/records/README.md) | a **pose** verdict may reposition; a **trajectory** verdict walks with held keys |
| `audio` | three numbers, always together: ffprobe stream facts, volumedetect mean/max of the **muxed mp4**, and the game's own audio state | presence is not provenance and provenance is not content (see *Audio* below) |

## Instrument, and the three bugs found before any sandbox was spent on it

The wave that shipped these videos is the **third** attempt. Two earlier attempts failed on the
instrument, not the game, and both would have produced a *wrong verdict* rather than a missing one:

1. **The colour census counted the wrong mesh.** The Defias bandana is `0xa83232` (`Enemy.ts:135`);
   the mounted Forma hood is authored from the same hex (`defias_bandana_hood.forma`
   `RED = (0.659, 0.196, 0.196)`). A head-window census that attributes by *position* therefore
   measures the hood and reports `double_headwear = true` on the build where the bandana is deleted.
   Fixed by mesh-ancestry attribution plus a positive control
   ([`_instrument_history/`](_instrument_history/) runs the lying instrument against the fixed build
   so the failure is reproducible in about a minute).
2. **ffmpeg option order.** `-itsoffset`/`-i` sat after the output options, so `-pix_fmt`/`-movflags`
   were read as belonging to the audio file and both inputs were rejected — six legs of wave 2 died
   with one wrapper message (`no crf produced an mp4 under the size cap`, `attempts: null`) while
   every one of them had served the *right bundle*. A measurement gate that checks the artifact but
   not the encoder passes a wave that produces nothing. Encode attempts now carry ffmpeg's own last
   lines.
3. **Two clocks.** `advance()` budgets work in **frames**; the lane's duration floor is in
   **seconds**. The §6 notice beat completed every real action in 3.4 s of wall time on a fast render
   and failed an 8 s floor. Fixed by padding to the floor *and stamping* `notes.pad_s`, so padding is
   visible in the row instead of hidden in the cut.

Also: `verify.faststart` used to be `/faststart/.test(enc.cmd)` — proof that a flag was typed. It now
reads the atom order (`moov` before `mdat` under `ffprobe -v trace`) and a beat fails unless the
measurement is literally `true`, detector validated in both directions on synthetic clips.

## Encoding contract

`ffmpeg -c:v libx264 -crf 28 -pix_fmt yuv420p -movflags +faststart` (crf 30 re-encode if a take
crosses the cap), 8–20 s, under 15 MB, one 1 fps contact sheet ≤ 1.5 MB and one 1280×720 still per
feature, both extracted **from the video** so the sheet cannot show a frame the shipped mp4 does not
contain. `verify_captures.sh` re-derives every one of those numbers from the files; nothing in the
INDEX is quoted from a driver's own claim.

## Audio: presence, provenance, content

CDP screencast carries no audio, so the track is captured in the page: the tap mirrors **every** node
whose target is `ctx.destination` into one `MediaStreamDestination` → `MediaRecorder`, muxed with a
measured `-itsoffset`.

* **Presence** is not what the audio lane delivered. `f181f65` — well before the lane — measures mean
  **−22.7 dB / max −8.7 dB** with `nodes=[DynamicsCompressorNode]`. The cell
  `audio: none (lane not landed)` would have been contradicted by an ffprobe of the file in the same
  row, so it is not in this table.
* **Provenance**: `16bbb15` mirrors `[DynamicsCompressorNode, GainNode]` — the second node is the
  master fader the mute/volume panel drives. `mirrored_node_classes` is the column that says what the
  lane contributed.
* **Content** (do ambient *beds* differ?) needs a quiet pose and is measured as a pose-matched pair:
  `water` + `interior` at `16bbb15` (`maintip-atmo`) against the same beats at `f658ba7`
  (`main-visual`), no combat and no clicks on either side.

## Scope — what these rows do **not** claim

* The **§1 out-of-reach message** (`"You are too far away."`, `9b07896`) is not exercised here: my
  `loot3` beat clicks a *reachable* corpse three times. The lane's own evidence covers that path.
* The **Defias visual confirmation is not mine.** `INDEX.md`'s single Defias row cites
  `playtests/round3/qa-fleet/artemis/hero/defias_after_sheet.jpg` — **dated-not-wrong
  (rule 14, ls-files verified 2026-12-06): this path is an ART-LANE (artemis) artifact and
  exists in no repo tree or worktree this lane can see; the visual credit is theirs to
  publish or not — the Defias numbers above stand on the census + positive control alone,
  which is why they were written to survive the sheet's absence**,
  `defias_before_f658ba7.jpg` and `defias_after_16bbb15.jpg` for the visual verdict; my contribution
  is the vertex census, the angle-matched cards, and the numbers.
* **No fps** appears in this lane. Frame-rate claims live in `fps/TABLE.md` under their own author's
  name; the `duration` column here is a sandbox lifetime.
* **No floating combat text** is asserted anywhere, and the only GM seams used
  (`gm.accept`, `gm.interactNpc`) are the same public methods the click path calls
  (`Runtime.ts:448`, `:457`), so the `gm.damagePlayer` seam trap cannot manufacture a defect in this
  table. `gm.killAll` is never called — the §1 kill is real input, stamped
  `real_damage_applied`.

## Verdicts

Each entry cites the specific file and frame it rests on. Pairs filmed as a pair share one driver rev,
so both sides were measured by byte-identical code.

### §2 Abbey notice-board slam — **FIXED** (`before-cam/sign.mp4` `f181f65` → `main-cam/sign.mp4` `f658ba7`, driver `3f9dca1`)

At the slam pose — hero held at (0,21) aiming (0,16), the pose the complaint describes — a 5×5 ray
grid through the game's own raycaster says the sight line is **92 % blocked by geometry** on
`f181f65` and **16 %** on `f658ba7` (take-wide range 0–92 % → 0–72 %). The board itself: the OLD
board (3.6×1.5 at gy+3.2, `Abbey.ts:303`) projects to **85.8 % of the 1280×720 frame there, max
120.4 %** — bigger than the screen, i.e. in the lens; at the same pose on the fixed build the NEW
board (3.4×1.1 at gy+4.7, `Abbey.ts:314`) projects to **0 %, max 38.6 %** across the whole take.
Still: `before-cam/sign_still.jpg` vs `main-cam/sign_still.jpg`, both at the held pose.
The counterfactual numbers for the other board's spec are in the row notes precisely so the 0 % is
readable as "that board is not there", not "the projection failed".

### §2 Abbey parapet / wall walkway — **FIXED** (`before-cam/parapet.mp4` → `main-cam/parapet.mp4`)

Two independent instruments agree. The static one: `world.isWalkable()` at six points inside the
solid bands the fix declares — **6/6 walkable before, 0/6 after**, with two control points OUTSIDE
the bands walkable 2/2 on both sides (so the census is not "nothing is walkable"). The behavioral
one: three real held-W walks — band-edge crossings **2/2 before, 0/2 after**, control corridor
reached=True both sides, and player **y-minimum 0.15 m** against the 1.45 m terrace deck before
(10 samples below 1.0 m: the hero was under the deck) vs **1.11 m, 0 samples** after.

### §2 Echo Ridge mine walkability — **FIXED** (`main-cam/mine.mp4` → `mine-after/mine.mp4` `746313f`; holds at tip → `lootlane-after/mine.mp4` `322ca15`)

The same closed-loop real-keyboard walk (9 waypoints, entrance→drift→chamber) on three builds.
Waypoints 9/9 and chamber reached on all three — the walkability complaint is not about *whether*
the loop completes, it is about the terrain tearing it: **max step y-jump 1.72 m before → 0.61 m at
`746313f` → 0.61 m at the lane tip `322ca15`** (path length 37.88 / 37.61 / 37.44 m). The tip row
matters because `746313f` is NOT an ancestor of the tip — the lane shipped a second mine fix after
it (drift-bay sky slit), and the shipping state is re-measured here, not assumed.

### §6 Notice-board text routing — **FIXED** (`before-cam/notice.mp4` → `main-cam/notice.mp4`)

Watched for the governor's own downgrade, then forced `setTier(minimal)` / `setTier(full)` through
the live API. BEFORE: **no Info tab exists** (`info_tab_present=False`), and the Auto-quality lines
leak into the ALL view — 2 matching lines visible while ALL is up. AFTER: Info tab present,
Auto-quality lines **visible-on-info=True** and **0 matching lines in the ALL view**. Routing, not
just presence: the same forced-tier trigger produces text in the right tab and none in the wrong one.

### §1 B38 corpse-loot + the missing visual tell — **FIXED at lane tip `322ca15`** (`lootlane-before/loot3.mp4` `f658ba7` → `lootlane-after/loot3.mp4`, driver `28ed5ab` both sides)

Both sides begin with a kill the game itself confirms: `corpse_confirmed=true`
(`mobById → found && alive===false`), real input only, no `gm.killAll`. BEFORE: 2 target-picks,
25.1 s, `damageDealt 0→61`, `kills=1`, hp/d trail ends 13→4→dead at 2.8–4.2 m — a real fight that
ended in melee range. AFTER: 35.8 s, `0→70`, `kills=1`, same confirmation. Only then do the three
bounds-checked clicks run:

| | in-bounds | windows opened | said-Empty | silent | tell on fresh corpse |
|---|---|---|---|---|---|
| BEFORE `f658ba7` | 3/3 | **0** | 0 | **3** | seam absent, glimmers 0 (control: 25 additive meshes render) |
| AFTER `322ca15` | 3/3 | **1, on attempt 1** | 2 | 1 (see caveat) | **1 glimmer, `#ffe08a`, screen (638,331), `in_front=true`**, seam id `kobold_vermin_2` |

After emptying on the fixed build: `glimmer_count_after_emptying=0`, `seam_ids=[]`,
**`tell_removed_when_looted=true`** — the tell both appears and retires, which is the pair of
behaviors §1 actually asks for. Caveat, because the table's cell says "silent 1": attempt 3's chat
lines were *identical* to attempt 2's ("The corpse of Kobold Vermin is empty."), and my silent-drop
counter keys off NEW chat text — so read AFTER as two answered clicks and one ambiguous re-click,
not as a third drop. The out-of-reach message (`9b07896`) is out of scope here (see Scope).
**Superseded**: `main-cam/loot3` (waves 1/3) clicked a living fleeing mob — its
`silent_dropped_clicks=2` was my harness; see `superseded.json` + `_instrument_history/`.

### §3 Level-1 quest flow — **UNCHANGED by the lane, measured both ways** (`main-visual/quest.mp4` `f658ba7` → `lootlane-after/quest.mp4` `322ca15`)

Accept → complete → turn in → re-open McBride's offer list: **identical shape on both sides** —
`kobold_offer_present=False` at level 1, same single offer row ("A Threat Within — Ready for
turn-in"). The lane's label in INDEX says so out loud: *ships no quest change*. One footnote: the
AFTER leg shows `xp=35` at quest start vs `xp=0` BEFORE — that is **my own loot3 kill earlier in the
same page session**, not a game change; the level was 1 on both sides.

### §4 Mob/NPC silhouette distinctness — **FIXED at lane tip `82dc498`** (`main-visual/silhouette.mp4` `f658ba7` → `chars-tip/silhouette.mp4`, driver `28ed5ab` both sides)

The complaint is about silhouettes, so the row's discriminator is not `swing_happened` (true on both
sides and about animation) but a census of **33 rigs the game actually holds** — hero, one live mob
per kind, every NPC — measuring world bbox height, the NAMED gear children mounted on each rig, and
baked palettes. A pair counts as distinguishable when bbox height differs >5 %, the mounted gear-name
sets differ, or the top-3 palettes share nothing:

| | rigs | distinguishable pairs | mounted gear children, total |
|---|---|---|---|
| BEFORE `f658ba7` | 33 | 443/528 (83.9 %) | **0** |
| AFTER `82dc498` | 33 | **487/528 (92.2 %)** | **66** |

"gear children total 0" *is* the complaint, measured: on main nothing in the rig hierarchy tells two
humanoids apart beyond bbox and palette. The art lane mounts a gear layer and the distinguishability
number moves with it (+8.3 pp). The instrument is pre-tested false-capable on synthetic worlds
(AFTER-shaped notes must print distinguishable, BEFORE-shaped must print 0 gear) before any cloud
sandbox was spent on it.

### §5 River / waterfall — **the change ships at the lane tip `5cb19fa`, not at `fc1326a`** (`main-visual/water.mp4` → `atmo-after/water.mp4` → `atmo-tip/water.mp4`)

Locked-pose pans at the bridge and the falls, palette census per live water mesh. `fc1326a` is
**census-identical to `f658ba7`** — `riverWater #cfe4ee @ opacity 0.90`, 24 river sparkle meshes, same
falls stones — so the dated intermediate row honestly reports *no measured difference at these poses*.
At the tip: `riverWater #d8ecf4 @ 0.88`, **27** sparkle meshes with new cool tones
(`#bcdcef`, `#eaf6ff`, `#e8f6ff`). A dated row with no date reads as current, which is why both rows
ship and only the tip row carries the verdict.

### §5 Abbey interior kit — **INCONCLUSIVE (instrument), deliberately not a verdict** (`main-visual/interior.mp4` → `interior-after/interior.mp4` `29a638a`)

Named-mesh census inside the `abbey` subtree: `{}` — AND the scene-wide mesh count is **593 on both
builds**, identical lights (7, of which 4 point/spot) and nave floor (1.57 m). Either the kit's
meshes are anonymous in this codebase's idiom, or they are merged/instanced in a way a name-and-count
census cannot see. The videos and contact sheets are the artifact; **this row claims neither FIXED nor
NOT FIXED**, and says what is missing (a geometry-hash-level census) rather than rounding the blank
into a verdict. (For reference, `16bbb15` shows 729 scene meshes — other main-side art, not this kit.)

### P1 Defias double headwear — **FIXED at `fe021b4`, holds at tip `16bbb15`** (`main-defias/defias.mp4` → `mainfix-defias/defias.mp4` → `maintip-defias/defias.mp4`, driver `3f9dca1`)

Per-mesh vertex census at every orbit/head-on stop, colour-discriminated **and** per-mesh — because
the procedural bandana and the Forma hood are authored from the same `0xa83232` (`Enemy.ts:135` vs
`gear_bandana.forma`), which is exactly what blinded the superseded position-window census:

| stop-value across 13–14 samples | `0bb2929` | `fe021b4` | `16bbb15` |
|---|---|---|---|
| `double_headwear` | **true, every sample** | false, every sample | false, every sample |
| bandana mesh vertexes (head window) | 108 | 0 | 0 |
| bandana vertexes (crown band) | 36–54 | 0 | 0 |
| hood red vertexes (context) | 288 | 288 | 288 |

The 288 is the point: the hood's own red geometry is present on all three builds, so the AFTER zeros
mean "the bandana mesh is gone", not "the probe reached nothing". Angle-matched cards (same stop,
"head-on close-up", camera→mob 4.4 m, same-timestamp wave-3 files — checked, not assumed):
`pairs/defias_head-on close-up_pair_0bb2929_vs_16bbb15.jpg` and the crown `_croppair`, plus the
`fe021b4` pair, shas in `pairs/defias_manifest.json`. **The visual verdict is credited to artemis**
(`../artemis/hero/defias_after_sheet.jpg` — same dated-not-wrong note as §P1: never in any tree
this lane can see; the art lane owns that claim); this lane supplies the numbers. Orbit audio is real:
aac 48 kHz stereo, mean −22.8 / −26.7 dB.

## Instrument failures found by this lane's own checks (all fixed or recorded)

* **The living-mob loot clicks** — waves 1/3 `loot3` took their three "corpse" clicks at a fleeing
  mob with 40 hp because the kill loop held W while the game's own `AutoInteractFollow`
  (`Combat.ts:406-416`) was already walking the hero; the chase overshot `AUTO_RANGE` and no swings
  landed. The row printed B38's signature from a harness artifact. Fixed by `corpse_confirmed`
  gating + the honest INCONCLUSIVE (harness) path. Recorded in `superseded.json`.
* **The verifier inventing failures** — ffmpeg ate the audit loop's stdin and accused ten good
  captures of `DUR-OUT-OF-BAR/NO-FASTSTART`; separately, `ffprobe -nostdin -v trace` emits no atom
  trace on this build, so a `-nostdin` "fix" made every one of 28 good captures look non-faststart.
  Both are the same shape as rule 13: a check that cannot see is not a check that passed.
* **Wave-2 Defias instrument** — see `_instrument_history/README.md`, including its re-film calling
  the FIXED `16bbb15` build broken.
* **Frame-directory collision** — two drivers shared `/tmp/qa3rec/<beat>/`, one leg encoded zero
  frames, and ffmpeg's complaint was about filenames. `FRAME_ROOT` is per-run and
  `frames_captured` is counted before ffmpeg is invoked.
