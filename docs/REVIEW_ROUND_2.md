# Review Round 2 — acceptance gate at `a391123`

Round 2 is the acceptance gate. It ran on **`a391123`** (all six lanes integrated, plus my three
integration fixes: the B2 sign, the `gm.setTimeOfDay` HOURS→`t01` unit boundary, and the Forma P0 boot
crash), in Daytona cloud sandboxes, 15 sandboxes across a primary wave and a repair wave, **teardown
reconciled independently: 0 alive**, concurrency ≤ 8, warm snapshot.

**Verdict: the gate returned NO-SHIP, on one measured axis.** Every functional and content row the gate can
verify is green. Performance is not, and the failure is a measurement, not an instrumentation gap — which is
the correct shape for a gate verdict and the reason I would trust it to fail me.

## 1. Row results

| Row | Verdict at `a391123` | Basis (clock named) |
|---|---|---|
| Boot / P0 integrity | ✅ PASS | 13/13 sandboxes reach `phase=play`, **0 console + 0 page errors**, WebGL2 ANGLE/SwiftShader, real non-black pixels, `formaProps` present, save isolation **enforced**, bundle provenance VERIFIED |
| Forma props | ✅ PASS | live scene graph: full **19 children / 98 meshes / 13,498 tris**, minimal **8 / 53 / 6,804** — matches the lane's independent numbers exactly; **`minTier` is read on the cloud path**; camp B correctly absent at `minimal` (`minTier: low`) |
| Day-night / lighting | ✅ PASS | 13/13 gates TRUE incl. `gm_hours_contract_honoured`, `keyframes_match_published_table`, `golden_reapply_is_exact_noop`, `determinism_exact` |
| **B28** clock | ✅ PASS | `game.time` = **+0.533 s** after `phase: play` (was −0.4285 s) |
| **B2/B40** welcome board | ⚠️ **real but narrow** — follow-camera passes behind the gate sign on the plaza lane | *Director restatement, see §3 + `BASELINE_DIRECTOR_CHECK.md`*: camera `camDist = 7.4`, so a player at `z = 22` parks the camera 0.83 m behind the board (measured 1.19 m, 63 % of frame) |
| **B33** polka-dot ground | ✅ not reproducing | dot-lattice detector clean on Abbey courtyard, mine yard, full-tier ground |
| **B34** rectangular clouds | ✅ not visible | sky band is a clean gradient, no billboard silhouettes |
| **B35** bag invariant | ✅ **CLOSED end-to-end** | junk cap proven (7th barrel refused with a chat message), quest-item bandanas exempt, `turnIn` takes the bag 7→8 entries with **`militia_dagger` surviving past nominal 6**; `hud_slot_count_equals_bag_capacity_6=true`; no `/N` label exists (`barLabel=null`), reported as measured |
| **B17/B24** governor notices | ⚠️ confirmed present | emitted on channel `system`, which `Chat.ts` styles `#ff5b4a` (error red); log holds 80 lines with no expiry ⇒ red **and** persistent |
| **Performance — adaptive/shipped** | ❌ **FAIL** | settles to `minimal`, **5.5 fps idle** (wall `rAF`), **20% of frames > 250 ms** (p95 417 ms, worst 2317 ms) vs ≥10 fps and ≤5% |
| Performance — locked tiers | ⚠️ reproduces Round 1 | 1.6→1.7 / 2.4→2.3 / 4.3→4.1 fps @ 0.92/0.67/0.28 Mpx; **the renderScale-governor change bought nothing at matched Mpx** |
| Performance — native | ❌ confirms fill-bound | 1.6 / 1.9 / 2.1 fps **all at 0.92 Mpx** ⇒ tier "dressing" is worth ≈0.5 fps |
| **B12** core loop | ✅ **PASS — the loop is completable** | **accept → Level 2 = 54.5 `sim` s** (wall 117.4 s, `sim` slower than wall under clamped `dt`), median **TTK 24.3 `sim` s** over two real kills, `loop_completable_accept_to_level2=true`. Honest label: 2 real kills paid real XP, a documented `addXp` seam topped the remainder to fit the sandbox wall budget — **not** a contradiction of the 170 `sim` s full-chain model figure |
| **B38** corpse click | ✅ CLOSED as a harness defect | the harness projected an **absolute** `y=0.35` while the pick sphere is **terrain-relative** (`Combat.ts:326` / `Enemy.ts:206`), i.e. it clicked metres underground; `E` worked because `interactNearest` is distance-based. Click row → `PASS` |
| **B30 / B31 / B32** mine artefacts | ❓ **`UNMEASURED`** | recorded by me as unmeasured rather than left silent — an omitted row reads as "nothing found". Cheap stills, next round |

## 2. Performance — the ship-blocker, and what I am doing about it

Three independent clouds agree the build is **fill-rate bound** at CSS 1280×720 on software rasterisation:
rendering disabled runs ≈59 fps, native `renderScale = 1.0` sits at 1.6–2.1 fps in every tier, and the two
structural improvements that *did* land (W1c's −168 draws, the renderScale governor) moved nothing at matched
pixel count. **The only lever that has ever moved fps is pixels.**

That is the honest result and it is published, unsoftened, alongside a restated gate that the build **still
fails**. I am not going to spend a third round pretending the original target was met, and I am not going to
quietly move a goalpost either. **Round 2b** is therefore a focused, pre-registered attempt, not a re-litigation:

1. **A measured `renderScale` floor sweep** (0.55 / 0.45 / 0.40 / 0.33) with fps, p50/p95, `%>250 ms` and
   effective Mpx, two samples each, in Daytona. The working model `fps ≈ 0.98/Mpx + 0.53` puts 10 fps near
   **0.10–0.14 Mpx** — a 720p *window* rendering roughly 500×281 internally. Hypothesis to test, not a number
   I have pre-approved.
2. **A sharpness pair at the same poses, `renderScale 1.0` versus the new floor.** If you cannot show what the
   player loses, the recommendation is not decidable. Changing an internal buffer is my call; changing the CSS
   window or the measurement basis is not a commit.
3. **The pacing sub-gate separately.** 20% > 250 ms with a 2317 ms worst frame is a hitch, not a slow average;
   fix the average while p95 stays at 417 ms and you have not passed.
4. **A new lever the fill-rate story does not explain.** The mine interior — same CSS window, same Mpx — ran
   **≈11–13 fps while moving**. Same pixels, far fewer overlapping surfaces. That is an **overdraw** signature,
   and it is the strongest hint in the whole dataset that occlusion/frustum work and interior-style culling
   might buy what the dressing reductions did not. Round 2b must measure that rather than inherit "only pixels
   matter".
5. **Governor settle time and the red persistent notices (B17/B24)**, both owned by the same lane.
6. **A props on/off seam**, so the +58 worst-pose cost becomes enforceable instead of bounded.

**If Round 2b cannot reach the bar, the project ships documented as not meeting it.** I would rather publish
that than move a goalpost in code, and the README already says so.

### Round 2b interim — read from the lane's telemetry before its report

The sweep, the pacing A/B and the coverage decomposition are in `docs/BASELINE_DIRECTOR_CHECK.md`; the short
version is that **the failure now has a location and a cause instead of an adjective**:

- **Pacing passes today at a fixed floor** (`?scale=0.4`: **1.1 %** of frames >250 ms vs the gate's 5 %) — the
  adaptive governor's **28-second** `full → low → minimal` descent is what manufactures the stalls (**B41**),
  and steady state is 0 %.
- **≥10 fps is met in ordinary terrain at floor 0.33 (10.7 / 10.2) and never at the abbey exterior (6.7 / 6.8)**
  — and the lane recorded `passes_fps: false` at its own best floor rather than calling it a win.
- **The abbey renders 13.71 layers per pixel vs 1.47 in an open field at identical pixels**, from nine named
  full-frame objects, on a rasteriser with no early-Z (**B42**). Mine chamber, with 56 draw calls instead of
  415, runs 9.0 fps at the same Mpx.
- **My `fps ≈ 0.98/Mpx + 0.53` model is retracted**: it predicted ≈10 at 0.10 Mpx and measurement says 6.7.

So the honest ship sentence is now either *"met after deleting invisible full-frame geometry, at a fixed floor
of 0.45–0.55"* — which costs no sharpness — or *"not met, here is the sweep"*. The dressing-seam A/B decides
which, and I will publish whichever it is.

## 3. B2: five published verdicts, and the last one was mine and also wrong

The fleet's `FIXED` and my reopened `BROKEN` were both wrong about the cause, and my follow-up "it is not a
defect, the pose is unreachable" was **more wrong than either** because it was confident. T-V3 — the first
oracle in this saga that measures geometry instead of an opinion (live material signature → world bbox → screen
coverage, `<8 %` frame / `<25 %` lower third, `NOT-ENFORCEABLE` if the signature vanishes, **`std` nowhere in
the row**) — settles it: **63 % of frame, 100 % of the lower third, camera 1.19 m from a 3.6 × 1.5 m slab.**

The reconciliation is one line of code I had not read: `PlayerAvatar.ts:37`, `camDist = 7.4`. **The player is
not the camera.** A player at `z = 22` puts the camera at `z ≈ 29.25`, 0.83 m behind the gate board at
`z = 28.42` — so the fleet's pose is a pose a player reaches, and my 14 m and spawn shots are correct because
in those the *camera* is far from the sign. The real defect is a ~2.5 m band on the abbey plaza — the quest hub
the first chain walks you through — where the follow-camera parks behind the board. Recorded as **B40**, P2,
post-gate, with the systemic cause named honestly: **the camera has no collision**, so it sits inside any prop
it passes; this is the first time that produced a visible defect instead of a footnote.

**The rule that came out of it, and it is mine to carry: in a third-person game, evaluate pose reachability
for the camera, not the player** (`player ± camDist`). Five verdicts were published on this one row — flatness,
colour, presence, legibility, and my reachability guess — and every one of them was made without opening the
camera rig. An oracle pinned to one pose can fail a correct game exactly as easily as it can pass a broken one,
which is why T-V3 stays but must assert at the approach and spawn poses as first-class rows too.

## 4. What the fleet did that I want kept

- **The gate was allowed to fail.** A NO-SHIP verdict driven by a measured perf failure, with the sentence
  *"This is a measured P0-class failure, not an instrumentation gap"*, is worth more than a pass.
- **Two harness deaths were written as "no game verdict possible"**, not as game FAILs — including one where
  the bug was a `{ accept }` shorthand in a summary object, i.e. the game never got judged.
- **They refused to inflate a number they could not reproduce**: with no props on/off seam, the lane's `+58`
  worst-pose cost was reported as a **tier-to-tier bound of 45**, explicitly *not* dressed up as `+58`.
- **Teardown was reconciled rather than trusted**, and a flag the runner did not own was left alone.
- **B2 was deliberately not std-oracle adjudicated**, citing the Round-1 false pass. (It still went wrong — on
  the pose, not the oracle — which is the point: a correct method cannot rescue an invalid input.)
- **B17/B24 was reported as facts with the design question left open** — red and persistent are measurements;
  whether a quality notice *should* be red is mine to decide, and I have: it should not, and it is post-gate.

## 5. Status after this round

Open and tracked: **performance (Round 2b, the ship-blocker)**, B12 core-loop re-run, B35 end-to-end re-run,
**B38** (stale-projection race, driver-side, confirmation pending), **B39** (nameplates over windows),
**B30/B31/B32** (no verdict returned — owed as `UNMEASURED` or a still), and the seven-item post-gate batch in
`docs/ORCHESTRATION_PLAN.md` (VfxSystem wiring/B37 first, `gm.keys()`/B11, GAME-KEY1, the `--fps-unmeasurable`
tri-state, `Hud` `BAG_CAPACITY`, the `FormaProps` docstring, the B39 z-ladder).

Closed with evidence this round: boot P0, forma props with tier gating, day/night, B28 clock, B33, B34, the
bag invariant, **B2 as a non-defect**, and B36's blast radius narrowed so B12's pacing numbers stand.

## 6. Two precision notes I owe the reader

**`88/88` is not 88 admissible, and the lane caught that themselves.** Pinned: branch tip `aeda5fd`,
**production bundle** (`vite build` → `index-CJsPQRmn.js`, 935.86 kB, and a grep of the served asset finds
`gcd>.02&&t.id!=="auto_attack"`, so GAME-KEY1 really was under test), **run on this host** at load 40–50. The
smoke tool's `s.fps > 12` row printed **13 fps and passed** — by one unit, on a clock this container cannot
supply honestly. The publishable figure is therefore **87/87 admissible checks + 1 inadmissible row that
passed on a one-fps margin**, and I have written it that way rather than quoting the round number.

**The stronger result is what the same rule did to the earlier runs.** That row printed **FAIL** at 11, 11, 11
and 12 fps in runs F–I. So the host fps gate **manufactured four false failures and one false success** — the
`UNMEASURABLE (host)` ruling is not a courtesy to the game, it is the only way that ledger stops lying in
whichever direction the load happens to lean. A rule validated by numbers that cut both ways is worth more
than a rule I simply asserted.

**The two performance figures in this round answer different questions, and neither replaces the other.**
`54.5 sim s` is a stopwatch on a short two-quest chain with a documented `addXp` top-up; `170 sim s` is a
model of the **full** chain from measured primitives, with no browser in it. Both are honest. Treating one as
refuting the other is the stopwatch-versus-model error this register has spent a round eliminating, and the
`xp_route` label is preserved in `docs/BASELINE_DIRECTOR_CHECK.md` precisely so nobody can do it by accident.

**And the ledger underneath that number was wrong twice, found by the author.** When asked to pin the figure,
`gameplay-data` discovered (a) run F's total was **80/88**, not the 79/87 they had recorded, and (b) the run
that actually carries GAME-KEY1's before/after payload (`smoke_final4.txt`, 81/88, with all four B35 oracles
green) was **missing from the ledger entirely**. The corrected admissible series is
**80 / 81 / 81 / 82 / 84 / 87 of 87** — a monotone climb as checks were added, which is what a growing honest
suite looks like, versus the scattered totals that preceded it.

This is the round's best evidence-quality story, and it is not that their suite is large. It is that a request
to *pin a number* turned up two bookkeeping defects, one of which had an important run absent — and the fix
was to correct the record downward and sideways, not just upward. A harness that grows from 73 checks to 88
while its author audits his own totals is a different thing from a harness that grows and reports victory.

---

# §7 B1 — the fps half is now **closed**, and the pacing half is on its own track

Round 2b's kill-or-cure experiment landed after I had (wrongly) declared it missing; the full ladder and the
Director's error are recorded in `docs/BASELINE_DIRECTOR_CHECK.md`, the table itself in the README.

**The two sub-gates of the restated bar, as of now:**

| sub-gate | verdict | evidence |
|---|---|---|
| **≥10 fps at CSS 1280×720, adaptive, SwiftShader** | **NOT MET at the hero pose — final.** Met elsewhere in the valley (open field 10.7 / 10.2 at floor 0.33), never at the Abbey (6.7 / 6.8 best attempt, native 3.0 / 3.1 published unsoftened) | 8-rung removal ladder at matched Mpx, Daytona SwiftShader, 2 samples/rung, build `0ddea52` |
| **≤5 % of frames > 250 ms** | **pacing passes at a fixed floor** (1.1 % vs 36.9 % with the governor descending; steady state 0 % in both). The governor-policy fix (**B41**) is in flight with cloud before/after | `pacing` + `pacing2` artifacts; B41 committed `621f61c`, fleet2c re-measuring |

**Why the fps verdict is final rather than a give-up.** The ladder was a *cure* attempt, and the cure failed at
every price: removing 1–4 layers/px of geometry the player cannot see moved fps by −0.3…+0.1 (noise at both
scales), and the one rung that did move — deleting the sky, the river, all ground dressing and every Forma prop,
i.e. shipping a visibly broken valley — still reached only **7.0 fps @0.55** and **9.2 fps @0.45**. The residual is
the Abbey's own hero geometry and the terrain fill. **There is no configuration of this build that clears 10 fps at
the Abbey on SwiftShader without deleting the thing the screenshot is of.** That is what "not met" means here, and
it is a measurement, not a mood.

**What this bought the project.** Because the null was measured, the diagnosis could be corrected instead of
merely repeated: the overdraw story I had published (13.71 layers/px, nine full-frame contributors) was built on a
true metric and a false causal claim — cost tracks **draw calls and vertex throughput**, not coverage layers. A
win would have hidden that; the null exposed it.

**The bar did not move.** It was restated once, in §2, in the open, and this build failed the restatement too. A
third adjustment would retrospectively delegitimise the second.
