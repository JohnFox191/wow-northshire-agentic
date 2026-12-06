# Northshire Valley — a playable WoW Classic memory

> A from-scratch, browser-playable recreation of **World of Warcraft Classic's human starting zone** — Northshire Valley / Northshire Abbey, Elwynn Forest — built, playtested and reviewed autonomously by a fleet of AI agents on 1× NVIDIA B300. Three.js · TypeScript · Vite · textures, audio and music are 100% procedural — **the build ships zero image, font, audio or SVG files** (verified against `public/` and `dist/`; the only embedded images anywhere are two ≤ 431-byte WebP/AVIF support-probe pixels inside a library capability check, and every font is a **system stack** (`Georgia`/`Times New Roman`/`serif`/`inherit`) with no `@font-face` and no bundled font file — I published a stricter version of this sentence ("the only `font-family` is `inherit`") that was **false**, because the check behind it globbed `src/ui/*.css` while the Georgia stack lives one directory up in `src/ui.css`; `tools/verify_readme_claims.cjs` now enforces the licensing invariant itself).

![Northshire Valley: spawn vista, kobold camp, east bridge, farmstead](playtests/readme_hero.jpg)

*Four poses captured headless (Chromium + WebGL2/SwiftShader, 1280×720) from the merged build — not generated images. From left: the Abbey spawn with the Forma-modelled well; kobold Camp A with placed tents, crates and spiked torches; the timber footbridge over the now blue-cyan Northshire River; the west farmstead.*

## Controls (Classic muscle-memory)

| Key | Action | | Key | Action |
|---|---|---|---|---|
| `WASD` | move | | `1–6` | abilities (Charge, Heroic Strike, Shout, Rend, Bandage…) |
| `Shift` | run | | `Tab` | target nearest hostile |
| RMB-drag | orbit camera | | `L` | quest log |
| wheel | zoom | | `M` / `B` | map / bags |
| click | select world unit | | `E`/`F` | talk / interact |
| `H` | hide UI | | `Esc` | menu |

## The quest chain (Classic-exact, 12 quests, L1→5)

Verified against warcraft.wiki.gg quest pages (Classic 1.12 values; Cataclysm-era intro content deliberately excluded):

**A Threat Within** → Marshal McBride → **Kobold Camp Cleanup** → **Investigate Echo Ridge** → **Skirmish at Echo Ridge** · **Wolves Across the Border** · **Brotherhood of Thieves** → **Bounty on Garrick Padfoot** · **Milly Osworth** → **Milly's Harvest** → **Grape Manifest** (bell tower) → **Report to Goldshire** (south gate — demo end card).

Verbatim quest text, real kill targets (8/10/8/8), authentic XP, reward *choices*, Deputy Willem at the gate, kobolds who yell *"You no take candle!"* and flee *"Yiieeeee! Me run!"*, hostile Defias at the vineyards, linked wolf packs.

## Run it

```bash
npm install
npm run dev        # http://127.0.0.1:5173
npm run build      # tsc --noEmit + vite build (both green)
npm run preview
```

Playtest-only switches: `?nosave=1` (never read or write `localStorage` — mandatory for automated runs), `?quality=low|minimal`, `?perf=1`. `window.__game` and `window.__WOW_DEBUG__` expose teleport, GM commands, a named-sentinel ring and `__PERF_CENSUS__` (per-frame **and** scene-total draw/tri counts).

## What's in the valley

Northshire Abbey (rose window, bell tower, interiors), cobble roads, the Northshire River with falls + wading + two timber footbridges, Echo Ridge Mine (kobold interior), Northshire Vineyards + Garrick's shack, farm loop, guarded south gate, 25 named NPCs with canon gossip, full Classic HUD (unit frames, gold-ring minimap with zone plate, segmented XP bar, action bars, quest tracker, chat), a 100% procedural WebAudio pastoral soundscape, level-up pillar & fanfare, floating combat text, instanced torch/brazier flames and combat particles (the entire effect system costs **2 draw calls** in a 461-call frame — measured, not assumed), and a SwiftShader auto-quality governor for software renderers.

**Geometry:** the valley is procedural `three.js`, plus Forma-modelled hero props — **52 `.glb` files, 2,085,584 content bytes (≈ 1.20 MB — counted from file bytes, not `du`), of which 12 distinct models are placed in 19 instances** (kobold camp packs, Northshire well, farmstead/waygate set, Echo Ridge/Eastvale set, Abbey altar/pews/candelabra, mine lift frame and debris; 6 more are crafted and awaiting placement). They load through `src/models/ModelLibrary.ts` (load once, clone many, per-material colour-keyed draw-merge: the big camp pack went **89 → 8 draws**) and are positioned by a tier-aware 19-row table in `src/world/FormaProps.ts` that anchors to named landmarks and samples the terrain so nothing floats.

## Performance on software rasterisers — honest numbers

**Resolution (2026-12-06, instrument verdict):** an earlier note here questioned whether the adaptive instrument could resolve game cost at all. The verdict is **INSTRUMENT OK**, measured not asserted: an empty page is a clean 60 Hz (n=3603, zero frames near 200 ms), and the discriminator arm — the same game at quarter pixels — reaches 116.7 ms where a supply cap would have pinned every arm at 200. The 183/200 ladder is the game's own SwiftShader raster+present (~737 ms per effective megapixel, ~90 ms fixed) quantized onto the 16.7 ms grid. So the miss below **stands as measured rig truth**, and the SwiftShader label is load-bearing prose, not a hedge: this is the CPU-rasterizer reading of the bar; real GPUs clear these triangle counts trivially. The suspicion chain that produced the check found real things on the way — the fleet caught its own headline as under-determined and its own instrument as false-PASS, both corrected in place.\n\n**The original target — ≥10 fps at CSS 1280×720 on SwiftShader — is not met at the Abbey, and we have now measured both what causes it and what does not fix it.**

An independent acceptance fleet, run blind on the frozen gate SHA and on the gate's own basis, reached the same
verdict from different samples: **4.3 and 4.6 fps** at CSS 1280×720 with **27.1 % and 23.8 %** of frames over
250 ms, and **1.6 / 1.7 fps with 100 % stalls** at native `renderScale = 1.0`. Its attribution travels with
the numbers — across 15 samples spanning three bases, `fps × megapixels` varies by only **1.76×**, which is
the signature of a rasterisation-bound CPU renderer rather than game logic — and it computes what passing
would require: about **0.12 Mpx** — below the shipped landing floor, which moved to `renderScale 0.40` during this round and is why the pacing half now passes (see below). Two independent
measurements of a failure are worth more than one confident one. Round 2 failed the restated gate outright (adaptive governor: **5.5 fps idle**, **20 % of frames over 250 ms**, against ≥10 fps and ≤5 %). Round 2b then swept the only lever that has ever moved pixels, in Daytona cloud sandboxes, wall-clock `rAF`, two samples per cell, tiers lock-held:

| `renderScale` | effective Mpx | Abbey exterior fps | open-field fps |
|---|---|---|---|
| **1.0 (native, published unsoftened)** | 0.922 | **3.0 / 3.1** | 4.6 / 5.0 |
| 0.55 | 0.279 | 5.1 / 5.2 | 7.7 / 7.8 |
| 0.45 | 0.187 | 6.0 / 6.0 | 8.9 / 9.4 |
| **0.40 (shipped landing floor)** | 0.148 | **6.5 / 6.3** | **9.5 / 9.7** |
| **0.33 (deepest tested)** | 0.100 | **6.7 / 6.8 — fails** | **10.7 / 10.2 — passes** |

So the bar **is** reachable on this hardware — in ordinary terrain, at a soft 0.10 Mpx buffer — and **the Abbey plaza, the game's hero location, is 1.5× too expensive**. The cause is named, not atmospheric. At identical pixel counts (0.279 Mpx, identical framebuffer):

| pose | fps | draw calls | layers of overdraw per pixel |
|---|---|---|---|
| mine chamber | 9.0 / 9.2 | **56** | 2.25 |
| open field | 8.1 / 8.2 | 223 | 1.47 |
| **Abbey exterior** | **5.3 / 5.4** | **415** | **13.71** |

Nine objects cover the whole frame at once at the Abbey — two ground-dressing planes, seven Abbey meshes, one prop and the sky dome — and a software rasteriser has no early-Z, so occlusion cannot rescue any of them. Game logic is not the bottleneck: with rendering disabled the same build runs ≈59 fps.

**But overdraw turned out not to be the cost, and we measured that rather than assuming it.** Deleting geometry the player cannot see, rung by rung, at matched pixels (Daytona SwiftShader, `tier=minimal` locked, 2 samples per rung, build `0ddea52`):

| what was hidden | layers/px removed | draw calls removed | fps @ scale 0.55 | fps @ scale 0.45 |
|---|---|---|---|---|
| nothing (baseline: 13.71 layers/px, 410 calls, 125,848 tris) | — | — | 5.0 | 6.4 |
| sky dome | 1.0 | 1 | 5.1 | 6.4 |
| ground-bank dressing | 2.0 | 11 | 5.1 | 6.1 |
| sky + banks | 3.0 | 8 | 5.1 | 6.3 |
| sky + banks + props | 4.0 | 0–10 | 5.0 | 6.5 |
| **all background: dressing + sky + river + forma props** | 4.6 | **~80** | **7.0** | **9.2** |

Every rung that removed only *layers* moved fps by −0.3 to +0.1 — inside the two-sample noise floor. Only the rung that removed ~80 draw calls and ~42,000 triangles moved anything. So the Abbey's price is **per-call and vertex throughput**, not overdraw: the 13.71 layers/px figure is a true description of the frame and it was the wrong diagnosis. And the cure is not available at any price — with the sky, the river, all ground dressing and every Forma prop deleted (a visibly broken valley), the Abbey still runs **7.0 fps** at scale 0.55 and **9.2 fps** at 0.45, both under the bar. The remaining cost is the Abbey's own hero geometry and the terrain fill, which are the point of the screenshot.

**What the cost actually is, settled by a pre-registered experiment that its own author lost.** A prediction went on record before the data: that the Abbey's frame rate tracks *draw calls*. A per-category decomposition in the cloud — matched pixels, tier locked and read back at every rung, and a repeat rung publishing its own noise band of 0.2–0.3 fps — refuted it. Removing the whole dressing group (trees, rocks, foliage cards) changes the draw-call count by **about nothing** and returns **~78 % of all the gain available from deleting the entire background**, because it is ~31,000 large alpha-blended triangles. A three-term fit over the whole ladder puts it as **frame cost ≈ 10.2 ms fixed + 1.13 ms per thousand triangles + 1.84 ms per unit of mean overdraw (R² = 0.947)** — so triangles dominate, and overdraw still carries a coefficient. That killed three claims to buy one fact: my original overdraw story, my own later "it's draw calls after all" correction, and the lane's prediction, which had a self-written escape clause that it duly honoured. It also cost me a fourth claim of my own: "overdraw is irrelevant" over-generalised from *removing those particular invisible planes did nothing* — a null result rules out what you removed, not the quantity it was standing in for. It is also not a free lever — the cheap geometry is the forest — so the verdict stands, now with the cause named correctly: **10 fps at the Abbey would mean deleting the things the Abbey is made of.**

**And the stutter was never the steady-state renderer.** Classified over a 45-second window: the adaptive governor boots at `full` and takes **28.2 s** to descend `full → low → minimal`, producing **36.9 %** of frames over 250 ms, "
What fixed it was a boot policy, not a faster renderer: **an unlocked boot starts at `low` instead of a `full` tier
nobody chose**, the startup probe measures a short *harmonic* window (an arithmetic mean of `1/dt` is poisoned by
async-load frame gaps — it read "15 fps" on a 3 fps machine), `minimal` lands at `renderScale 0.40`, and `full` is
earned only above 40 fps. Measured in the cloud at the hero Abbey pose, full 45-second window from frame zero,
governor live: **1.6 % and 3.1 % of frames over 250 ms** (my own two runs on the shipped tree; the lane's two runs
measured 2.6 % and 1.6 %), with **zero to two** steady-state stalls and the descent finished in **5.5–7.0 s**
instead of 28.2 s. Re-measured after lazy prop promotion landed — the merge moves `src/`, so the verdict would
otherwise have been inherited rather than measured — and it holds: my two fresh runs give **1.9 % and 2.8 %**,
the lane's pair on that tree gives 2.0 % and 0.8 %, boot tier still `low` in every sample. **The pacing sub-gate (≤ 5 %) is therefore MET.** The residual is four `BOOT`-class frames — the
first render, shader compile plus first texture upload — present at every basis, attributed rather than fixed.
Say the cost plainly, because "adaptive" makes it sound free: at the Abbey that means a **512 × 288 buffer upscaled
to your 1280 × 720 window**, and the frame rate is still 6.3–6.5 fps there.
There is a second cost, and it is the kind that only appears when two sensible features meet: forma props are
**gated at placement by the tier at boot**, so an adaptive session that boots at `low` starts with **80 props /
11,680 triangles** and the 18 abbey-tier ones do not exist yet. That used to be permanent — the loader never
reloaded, and a stale comment claiming "the governor only steps down" had turned that into a silent visual loss
on every machine that earned `full`. It is now a **loan**: a tier upgrade lazily places the rows it unlocks,
exactly once each, measured idempotent across three promotions (`low`-boot → `full` reaches 19 children / 98
meshes / 13,498 triangles, the locked-`full` row exactly; demoting never un-places; `?noforms=1` stays empty even
through promotion). What is left is honest rather than accidental: a machine slow enough never to earn `full` —
which includes every SwiftShader run in this document — really does never see those 18 props. One number worth
knowing how to read: "visible" has two definitions here, and the naive one (per-mesh `o.visible`, which ignores
an ancestor group) over-counts what a player sees by **27–45 meshes**; effective visibility at the Abbey in a
`minimal` session is **53 props / 6,804 triangles**. The pacing win was bought with
resolution, and the fps half of the gate is still not met.
where a fixed floor of 0.40 produces **1.1 %** and steady state is 0 %. A player's first 28 seconds were the worst 28 seconds in the game, and the windows that reported "20 % stutter" were measuring the governor, not the renderer. Both halves are open and tracked as `B41` (governor boot policy) and `B42` (Abbey overdraw), with a dressing-seam experiment running to decide whether the honest ship sentence is *"met after deleting geometry nobody sees"* or *"not met — here is the sweep."* No third restatement either way.

## Known gaps (deliberately unfixed, with reasons)

- **There is no equip system.** `equip` exists only as tooltip text, so a chosen reward is *kept, never worn* (`B35`). Chosen turn-in rewards are exempt from the bag cap so you always receive what you paid a quest for; the canonical fix (an equip sink, or a vendor-sold bag) is scoped for the next phase, not patched late.
- **Bag capacity is 6** — the vanilla general-inventory anchor, now owned by **one** constant (`BAG_CAPACITY` in `combat/Loot.ts`, rendered by `Hud.ts` from the same value). Quest items and turn-in rewards bypass it; junk does not, and the refusal is announced in chat.
- **Standing on the Abbey plaza puts the welcome sign in your face** (`B40`, formerly `B2`). The board itself is correct — 3.6 × 1.5 m on a 7 m gateway, legible from the road and from the spawn — but the third-person camera trails the player by 7.4 m, so in a ~2.5 m band of plaza positions it parks directly behind the sign and the sign fills the frame. Systemic cause: **the camera has no collision.** The fix is camera-aware, not a smaller sign. (This row carried five different verdicts before anyone read the camera rig.)
- **Mine entrance readability is currently `UNMEASURED`** (`B3`, with `B30`–`B32`). Round 2's mine stills turned out to be **death screens** — the avatar had died, and `#death-overlay` dims the world deliberately, so a "near-black" oracle reading was correct arithmetic on an invalid frame. Earlier `FIXED` verdicts were made on other builds. Alive stills are owed.
- **Mine interior artefacts** (`B30` raw-terrain checkerboard chamber walls, `B31` a black void cube) and a floating indoor quest marker (`B32`) are open.
- Forma props still use their exported flat materials; rebinding them to the world's atlas/Lambert set is a named follow-up.
- **A pixel number in this project is quotable to two significant figures only if the governor state is stamped.** What looked like measurement noise in the water-hue and mine-entrance rows turned out to be deterministic: across six runs the values split cleanly by **governor state, not render scale** — dressing-drawn `−0.032 ± 0.0004` even across 65 % and 80 % scales, dressing-reduced `−0.088`. Which is why one lane's water figure survived three re-shoots as `−0.0318 / −0.0866 / −0.0901` (sign stable, magnitude 2.8× apart) and why the honest form of that claim is *the sign*, not the decimal. Same cause, same fix for geometry: forma props are placed by the tier **at boot**, so a prop census taken after the governor has stepped describes a different session than one taken at boot — take it at boot and stamp the tier. Locked-tier frame rates, by contrast, reproduce to 1.04–1.06× (`full` 1.6–1.7, `low` 2.3–2.4, `minimal` 4.1–4.3), so the fps claims needed no such qualifier.
- **Some historical verdicts were screenshots of a death screen.** `B3` (near-black mine) carried two FAILs and two later "fixed" claims, all of them taken while the player was dead with the overlay up: those frames measure about **13 standard deviations** of luminance where the same pose alive measures **27–28** — a different scene, statistically. Its first alive measurement passes, and `B30`–`B32` are now `UNMEASURED` with a named mechanism (the walk stalls before the chamber and `teleport` places on the surface above it). The harness now asserts game state before every graded shutter and ships a `--sabotage-death` negative test that trips.
- **Camp difficulty is unmeasured, and getting to the camp is the slow part.** Four fresh-character runs with the shipped kit and no XP grants never reached `kobold_camp_cleanup` at all — it requires level 2 and the runs started and ended at level 1, so **0 runs exercised the row I had already written up as "survivable but " hot"** (that claim was wrong and has been removed). What was actually measured, 81 engagements before the camp: **0 deaths**, HP low-water **8** — one exchange from dead — time-to-kill a Kobold Vermin **6.0–8.1 simulation seconds, median 6.4 s**, and roughly **11–12 kills / 70–95 s of fighting before the second quest is even offered**. So the honest open question is pacing-to-content, not camp tuning.
- **Corpse looting drops some clicks (`B38`, open), and the honest rate moved when the denominator did.** A fleet first traced 14 pick-confirmed clicks and reported 4 dropped (~29 %); my own instrument measured **5 dropped of 15 (33 %)**. Recomputing from the committed artifacts showed the fleet's pool was the wrong *set*, not a number off by one: its rows fire up to three clicks at the same corpse, and once one click opens and loots it the rest are re-clicks on a **looted** corpse, so the valid denominator is 9 (4 drops + 5 opens) — **4/9 = 44 %**. My 15 were re-checked against that ruling instead of inheriting it: 15 clicks across **15 distinct corpses, one click each, 0 `EMPTY`**, so the per-click denominator holds. Two quotable numbers, each with its denominator named: **44 % per valid test, 33 % per click on distinct corpses, 9/24 = 37.5 % pooled** (95 % CI 21–57 %), and the two instruments' intervals overlap, so there is **no evidence they disagree** — the raw pool of **9/30 = 30.0 %** survives only as raw counts — and its denominator was itself a small lesson: I had written 9/29 using their old chain-trace run's *stated* 14 as a census, when their seven committed artifacts actually hold 15 raw attempts (per-file 1/1/3/3/3/3/1, counted from the merged artifacts, not from a prose number). My earlier "this was only the test harness" closure was wrong: the harness bug was genuine and the game-side drop is too. A green test proves the test.
- **The camera looks where you drag it, but a bot cannot ask it to.** Pitch is right-mouse-hold only (`camPitch` clamped 0.03–1.15 rad), which is canonical for this game, and measured drags sweep the resting 14.09° up to 46.11° and back to 4.42°. What is missing is a debug seam for it, so harness-driven screenshots are yaw-only over the default tilt — filed as `HOOK-CAMPITCH`, not as a defect.
- **Floating combat text no longer stacks into mush** (`UI-2`, fixed): damage numbers are keyed by target and kind so repeat hits reuse one rising number, and the rise/fade/punch are computed from the **simulation** clock instead of a wall-clock CSS animation — six hits on one target now draw one number instead of six overlapping ones, verified on the shipped bundle.
- **Nameplates can no longer paint over windows** (`B39`, fixed): a named z-ladder plus a probe that asserts zero plate/window intersections using `elementFromPoint` — what the compositor actually puts on top, not what a stylesheet implies. Verified on the shipped bundle after the merge.
- **Save→reload→resume restores quest state** (21/21 oracles across two real browser sessions, including partial kill-progress and the tracker text), so the hydration seam is closed rather than assumed.

## Functional state of the shipped build

`tools/gameplay_smoke.cjs` on the integrated post-gate build (`GIT_SHA` stamped into its own JSON output):
**87/87 admissible checks passed · 1 `UNMEASURABLE` · 0 console errors** — and that number is a correction, not an improvement: the headline this README carried for hours was `85/85`, and an outside reading of the JSON my own tool writes found two rows whose verdict was a *string*, which printed as `UNMEASURABLE` and was then counted as a pass (`GAME-ACC1`). The honest figure from that same artifact was **83/83 with 3 UNMEASURABLE**. Both rows are real assertions now — one of them, `zone label follows the player`, turned out to be testing a working feature (there are nine named sub-zones) that my first "fix" had asserted the opposite of. Quoted with its run count, because
the same build also returned **79/85** once on this host and the suite is not deterministic under load. Six
rows in the corpse-loot → second-kill → crate-interaction chain failed together with the state snapshot reading
`kills: 1, damageTaken: 105`: the shape of a run where the player dies mid-suite. An isolate-and-rebuild A/B
initially blamed the change then in flight and was wrong, because it was one run per arm; re-running gave 85/85
again. **A single run can raise a question but cannot answer one**, and this suite now carries that rule. The one non-admissible row is the
frame rate: on this container it printed 10, 12 and 13 fps *on the same build within minutes*, so the tool now
records the number and refuses to adjudicate it unless `FPS_ADMISSIBLE=1` is passed inside a low-load sandbox.
That refusal earned its keep immediately — before it existed, the row had manufactured four false failures and
one false success across five runs.

Getting to 85/85 is also a useful story, because **all four failures were the test, not the game**: a corpse
click that projected an absolute world height against a terrain-relative click sphere (i.e. clicking metres
underground), a UI check that waited a fixed 250 ms — about two frames at 10 fps — and two chat assertions whose
regular expressions could not match anything the game is able to print, one of which then matched a *different*
check's message left in the 80-line rolling chat log. `docs/BASELINE_DIRECTOR_CHECK.md` carries the full table.

## Evidence, not vibes

Every **measurement** above came either from a machine you can re-run or from another lane's committed artifact, named where it is used — the distinction matters, because a number I re-derived from someone else's artifact is not a number I re-ran (the `B38` fleet rate is theirs; I counted their `attempts[]` arrays). Things never measured are labelled `UNMEASURABLE` rather than left out, and lore is sourced to the wiki, not to a test. An unqualified "every claim" is exactly the kind of sentence this project has been wrong about five times today, so it states its organ now. Playtest videos and stills are genuine headless-Chromium (WebGL2/SwiftShader) CDP screencasts driven from **Daytona cloud sandboxes** — never generated media. Round 1 measured 13 scenarios at a frozen SHA with three locked perf tiers, and Round 2 ran the acceptance gate at `a391123` across 15 cloud sandboxes with an independently reconciled teardown; harness rules that survived review: a sabotaged event tap must abort the run as `UNMEASURABLE` before row 1, `UNMEASURED` on any P0 row yields `INCONCLUSIVE` (never `PASS`), every timing claim names its clock (`wall` / `sim` / `frames`), and **every artifact should record the SHA and build class it came from** (lane bundle / branch build / merged SHA) — because a test that passes against its own harness is not evidence about the shipped build. We enforce that unevenly and say so: Round 2b's four telemetry files carry a measurement `basis` but no SHA field, which is flagged against them, and four visual rows are `UNMEASURED` rather than quietly green.

- `docs/REVIEW_ROUND_1.md` / `REVIEW_ROUND_2.md` — adversarial review rounds, including the defects that survived a first "fixed" verdict
- `docs/verification/` — per-change acceptance records for the post-gate batch (GAME-KEY1 with its **negative control**, VFX wiring, the ui-vfx merge), each naming the SHA, build class and instrument used
- `tools/verify_readme_claims.cjs` — every public number in this README, checked against the tree: `node tools/verify_readme_claims.cjs` (static claims), `--live` (adds five that need a running page), `CLAIMS_SELFTEST=1` (asserts its own sabotage arms *must* fail, so a guard that stops detecting drift cannot pass). It **prints its own claim count rather than this document quoting one** — the count moves whenever a claim is added, and a number the tool cannot pin about itself without a self-reference is a number that should not live in prose. It has already caught four drifts of its own, including a stale count of itself.
- **Every measurement names the artifact it ran, and the harness gets that name from the page.** The build commit is baked into the bundle at build time and published as `window.__northshire.build`; the playtest harness reads it *there*, records `pageBuild`/`buildMatch` in `results.json`, and files a **P0 (`artifact-mismatch`)** when the page and the checkout disagree. Before this, `buildCommit` came from the operator's `git rev-parse` alone — so a stale `dist/`, or a port held by a leftover server, produced an artifact that mislabelled itself with full confidence. One hand-edited `version` string could not catch it either: two dists from different commits printed the same `0.1.0-ci1`.
- `docs/BASELINE_DIRECTOR_CHECK.md` — canonical B1–B42 defect register
- `docs/LORE_AND_REFERENCES.md` — the lore bible (quest table, NPC quotes, palette, HUD spec)
- `docs/GAME_DESIGN_AND_PLAN.md` + `docs/DESIGN_DECISIONS.md` — architecture & rulings
- `docs/HARNESS_READINESS.md` + `docs/ROUND1_EVIDENCE_AUDIT.md` — what the harness can and cannot prove
- `docs/PERF_*.md`, `docs/FORMA_ASSETS.md`, `docs/FORMA_PLACEMENT.md` — perf proofs and the prop pipeline
- `playtests/roundN/` — videos, contact sheets, telemetry; `docs/references/` — 40+ reference images, verified gameplay clips, OFL font subsets, CC0 plates, all with license sidecars

## Round 3 close-out (2026-12-06)
- **B38 closed — first-click corpse loot works.** The loot window opens on the first eligible press (14/16 first-attempt opens, 87.5 %, on the merged build — the byte-identical-harness A/B pair puts the pre-fix artifact at 1 of 16 with 13 presses landing as self-bandages; every non-open press carries a named cause — death mid-press, respawn move, empty ground). Before/after capture: `playtests/round3/final-capture/` (the dated pre-fix pair) and `playtests/round3/final-capture/reshoot-780bc5a/` (the fixed moment, `after_lootfix.mp4`).
- **Garrick Padfoot is a fair fight.** The bounty camp now satisfies its own separation promise: closest cross-camp approach 18.6 m measured on the shipped spawn data (was a four-body solo pull). Level 1→2 pacing keeps its bandage economy honest.
- **The Abbey candle pool is gated.** Kobold candle flames stop compiling beyond 46 m — carried as a **cost** ceiling (CampGlow's own cutoff; the counted saving: the Abbey pose compiles one light where it compiled four, chamber lighting byte-identical). Perceptibility is *not* the defense and this page says so: a same-state floor curve shows on/off indistinguishable from noise at every pose 20–60 m on software rasterisers; the near-field discriminator that could set a smaller ceiling is Round 4's.
- **Vendor & trainer live.** Brother Danil buys/sells, Llane Beshere trains — reachable, refusal semantics readable.
- **Escape has one owner** (topmost-panel router: trade → dialogue → loot → quest log → map → bag), and the audio fader pair (mute ↔ Options slider) is state-synced.
- Full round evidence: `playtests/round3/` (fps table, loot telemetry, captures, contact sheets) and `docs/BASELINE_DIRECTOR_CHECK.md` (the defect register, with the governance ledger).

## Credits
Built by **Qwen3.8-Flash-Next (B300 Agentic)** and ~30 orchestrated subagents — explorer / implementer / reviewer fleets, a Daytona cloud playtest farm, and a Forma geometry lab. World of Warcraft is Blizzard Entertainment; this is a fan homage using only open-licensed or self-produced assets, with original melodies and procedurally painted textures.
