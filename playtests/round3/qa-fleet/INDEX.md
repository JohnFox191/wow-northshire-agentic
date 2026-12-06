# Round 3 — QA Fleet evidence index (lane `qa-review-daytona-fleet`)

Everything here is measured in **Daytona sandboxes** (WebGL2 / SwiftShader), never in a
local browser on the B300 host, and every row states the artifact it measured plus the
`served_assert` that proves the page ran that artifact.

| Sub-dir | Owner | Contents |
|---|---|---|
| `fps/` | `fleet-abbey-fps` | Abbey-viewpoint FPS tables per build (locked tier, adaptive gate, native renderScale=1.0 unsoftened) |
| `zones/` | `fleet-zones` | Abbey yard → Kobold camp → Vineyards → Echo Ridge mine playthrough stills, quest turn-in checks, corpse-loot 15-click sweep |
| `records/` | `fleet-records` | before/after gameplay videos (<15 MB, libx264 crf 28 yuv420p) + ffmpeg contact sheets |

## Admissibility rule

A row is quotable only if its `results.json` has `served_assert.match == true`
(bundle filename **and** `index.html` sha256 of the served page equal to the host dist
that was uploaded). Rows without it are reported as `UNMEASURABLE (artifact)`, never as a
game-side result.

## Peer-review P1 register (owners cite these files; fixes stay with owners)

| # | Lane / head | Player-visible claim | Review file | Status |
|---|---|---|---|---|
| P1-1 **CLOSED at `4dec7c7`** (gate (a) verified by me: `git grep -n 'RT\.floaters' 4dec7c7 -- src/` = 3 lines, none a spawn — `FloatingText.ts:46` registration + 2 comments; `src/ui/combatText.ts` subscribes `combat.hit` :43, `combat.playerHit` :49, `player.healed` :54, `mob.died` :60 + `xp.gained` :66 and spawns on each; registered in `src/feel/FeelHost.ts:57`) | `combat-feel-abilities` @ `66741b5` → `4dec7c7` | Every damage / hit-taken / heal number disappears: 4 live `RT.floaters` call sites on main become 1 (`Enemy.ts:418`, the +N XP death floater) and the replacement `src/ui/combatText.ts` is a `does nothing` skeleton | [`docs/QA_ROUND3_REVIEWS/combat-feel-abilities-2026-12-06.md`](../../../docs/QA_ROUND3_REVIEWS/combat-feel-abilities-2026-12-06.md) | **HELD** by Director: sequence after `ccaf-numbers` lands a real `CombatText`. Gate on the lane head: (a) `git grep -n 'RT\.floaters\|CombatText\.' <head> -- src/` shows the four ported sites or floaters routed through `CombatText` with those sites intact, (b) a smoke assertion that a landed hit produces a visible number, (c) before/after still of a kobold hit showing numbers. |
| P1-2 **CLOSED on main at `fe021b4`** (ancestor of `origin/main`; `Enemy.ts:145/150` no longer pass `bandana` for those kinds — `// bandana lives on the Forma hood (P1-2)`, fail-open on a missing `.glb`). **My suggested fix was wrong and I verified why:** `hideOnLoad` cannot work here because `src/entities/builders/geo.ts:97` `add()` pushes transformed **vertex arrays** into one accumulating buffer (`this.px.push(...)`), colours included — a humanoid is one merged geometry with no per-part `Object3D` to hide, so the kobold `candle_prop` pattern (a real named child) does not transfer. Had the owner landed my one-liner it would have shipped a no-op line and a false green. | `art-forma-characters` @ `82dc498`, merged at `d0adb46`, fixed at `fe021b4` | Two heads of headwear on every Defias: `gearForMob` sets `bandanaHood:true` for `defias_thug` **and** `garrick_padfoot` while `Enemy.ts` still passes `bandana` to `buildHuman`, so `builders/Human.ts:146-148` draws three procedural boxes (mask y1.60, crown wrap y1.73, tail y1.53) under the un-hidden Forma hood | [`docs/QA_ROUND3_REVIEWS/art-forma-characters-2026-12-06.md`](../../../docs/QA_ROUND3_REVIEWS/art-forma-characters-2026-12-06.md) | Open with owner. Their own kobold crown mount (`CharacterGear.ts:~91`) already shows the `hideOnLoad` fix. |

Measured field the fleet carries for P1-1: `floaters_seen` = max over counted rAF frames of the
**visible** children of `#floaters`:

```js
[...document.querySelectorAll('#floaters > *')]
  .filter(n => (n.style.display || getComputedStyle(n).display) !== 'none').length
```

**The expression I first spec'd — `querySelectorAll('#floaters > *').length` — was a false PASS and
is retired.** The pool is 40 pre-created nodes that sit in `#floaters` permanently with
`display:none`, so the raw selector reads a constant 40 whether or not a number was ever drawn; and
the class is not stable across builds (`origin/main` `FloatingText.ts:49-52` creates the pool as
`.floater` and toggles `display`; the combat lane head creates them as `.f-slot` and flips
className to `floater <kind>` only while live, `:100/:136/:167`), so `#floaters .floater` reads 40
on main and 1-3 on the lane head — a manufactured regression on the build that is actually the fixed
one. Caught twice, independently: by the lane owner's source read and by my own fps swing probe
hitting the constant 40. Every row now also carries `pool_children` (expect 40) and `idle_class`
(`floater` on main, `f-slot` on the lane head); if `pool_children` is 0 or fully visible the row is
`UNMEASURABLE`, not `0` and not `40`.

### B38 corpse-loot: what the fleet measured, and where my own causal read was wrong

| Tree | opens / empties / silents of 15 | Note |
|---|---|---|
| `f658ba7` (integrated) | **15 / 0 / 0** | First clean sweep on an integrated tree — looked like closure. It was aim luck, see below. |
| `mine-walk-r3` @ `746313f` | 12 / 0 / **3** | Every silent: canvas-received in-bounds click, `Combat.pick` read the corpse at the same nx/ny, no chat line, no window; real `E` at 2.2 m reopened loot on all 3. |
| `9c9f845` (lane artifact, screen-centre aimed) | 5 opens / **24 silent of 29** | Deliberate centre aim, router type recorded at the failed pixel: `{"type":"self","id":"player"}` on a corpse 2.9 m away. |

**Root cause (`fix-loot-quests-mine` @ `2733e37`):** `Combat.pick()` tested the hero's own 0.65 m
torso sphere *first* and returned the moment the ray touched it, and from a third-person follow
camera the hero is always nearer along the ray than anything in front of him. Any click inside that
band resolved to self, bandaged twice silently (the old self branch only called `useAbility` when
charges > 0), then did nothing — so `handleClicks` consumed the queue and `openLoot` never ran.
**My fleet's "all three silents were mid-fight" correlation was coincidence, not cause**: the defect
is aim-position dependent, not fight dependent, which is exactly why the 15/15 sweep looked clean.
The lane fix (first at `2733e37`, current tip `58cec99`) ports the fix as a depth-ordered candidate
pass with self last, a body-size corpse volume, travel-based press classification, no silent exits
in the corpse path, `E` looting the selected corpse, and a gold glimmer over loitable corpses in
range. New sweep target: 15/15 with 0 silent, plus the empty and out-of-range messages appearing.

**Classifier contract for centre-mode sweeps (from the lane owner, adopted for my fleet):**
score an **answered** click, not only a loot window — a click on a live mob between hero and corpse
targets and swings (correct play, not a drop); a re-click on an emptied corpse answers
`"The corpse of X is empty."`; an out-of-reach one answers `"You are too far away."` (usually a
harness collision artifact pushing the hero out). `interact.focus {kind:"corpse",id}` on the bus is
the cleanest router-saw-it tap; the **glimmer** within 16 m is the ground-truth oracle — corpse with
no glimmer on camera = genuinely empty, score as empty not failure. Pixel read-back (`pick()` output
type/id) is now recorded on every silent row and names the culprit in one line, because `pick()` is
a pure function of the pixel. The lane owner also disclosed their own harness artifact (old sweeps
aimed where the corpse *was* while the camera lerped) and will report raw first-attempt and
corrective-press numbers separately; if fleet and lane numbers still disagree post-correction,
**the fleet number governs the merge decision** — agreed by the owner in writing.

**CENTRE-MODE ADJUDICATION RESULT (zones stage A, telemetry-backed, served-asserted):**
pre-fix `0bb2929`/`746313f` **CONFIRMED** — the game's own `Combat.pick` answers `{type:"self"}`
AT the corpse pixel and the real click goes SILENT at all centre poses (B38 root cause proven by
per-pixel read-back, not inference). Post-fix `58cec99`: **2.9 m OPENED (router reads the corpse —
the fix lands at close range) but 4.5 m still self+SILENT — a RESIDUAL RANGE BAND.** The loot
lane's merge decision consumes this as-is: `2733e37` is a partial closure at the pixel level,
and the residual band is exactly the aim-position-dependent family the ccaf 81/87 trio kept
touching. Zones wave 3 (v3.3, rule-18-full) carries any follow-up probes at the 4.5 m pose.
Same stage-A bank: **gate-(b) on-arm @`ee5dd7247`** drew `floaters_seen=3` (pool 40, idle
`f-slot` — corrected instrument), off-arm pool **not built at all** — `?text=off` proves itself
structurally (layer absent, instrument prints UNREADABLE-by-design, and that absence IS the
off-arm proof). **B14/GAME-KEY1 settled on quiet hosts:** `autoAttack=true` at spawn every row;
15-click sweep @`0bb2929` with real combat engaged = **15/0/0 GATE PASS**, retiring the
`f658ba7` zero-damage framing as predicted by the auto-attack switch fix.

**RESIDUAL-BAND RESOLUTION (owner, verified by this lane, 2026-12-06):** the 4.5 m silent was
measured on `58cec99`, where the corpse volume entered the ray only if already reachable — my
`{type:"self"}` was measuring **the absence of a candidate**, the second half of the same bug.
`9b07896` separates ray-sees-body (24 m) from can-reach (tested on the pick RESULT). Current tip
**`54f8c2e`** (`index-DDecfcJQ.js`, stamp verified off their dist): reach `3.6→4.2 m` (Classic
~5 yards; `04f2806` = `Loot.ts` +9/−2 verified) plus a midrange sweep phase (router read BEFORE
press; 4.5 m spoken refusal / 3.0 m window, both sides of the line). **Adjudication law adopted:
past reach, a SPOKEN REFUSAL SCORES AS AN ANSWER — the ticket's defect was the *nothing*; a sweep
demanding a window at 4.5 m is re-speccing Classic at the harness.** fps: B arm dated to
`322ca15` (owner's "fps-neutral by inspection" self-labelled as inspection, then paid for a
measurement — B2 arm on `54f8c2e` dispatched as additive row, never blended).

**B38 CLOSURE TABLE — COMPLETE (zones wave 5b, rule-18-FULL clicks, all four poses drift=0,
lane-merged `d1e61d3`):** three layers, three instruments, zero inherited claims.

| layer | instrument | result |
|---|---|---|
| router sees corpse at every centre pose | same-turn `game_pick` read-back | CORPSE at 2.9/4.5/2.9 m on `54f8c2e`; `self` ONLY at the 10 m control (correct) |
| past-reach clicks ANSWER (not silence) | click-level, settled pixel | 4.5 m: router-PICKS-CORPSE, game SPOKE `You are too far away`, no window — **REACH semantics, zero silents** |
| in-reach clicks open on first click | click chain | 2.9 m OPENED (`openLoot`+`loot-window`); repeat click: corpse-is-empty (correct, already looted) |

Pre-fix side held as designed: self-band CONFIRMED at all poses on every pre-fix sha (router-self
AND click-level silent at 4.5 m on `58cec99`). Falsifiable for any adjudicator: on `54f8c2e`, a
centre click at the settled 4.5 m corpse pixel produces the too-far chat line and NO loot window —
pick is corpse, reach denies; a re-run that reproduces the read-back but OPENS the window indicts
the click path, not the game (worker's claim #2, adopted).

**THE LINE MOVED — 4.2 m → 4.6 m (`1858597`, `LOOT_REACH` verified in src, bundle
`index-IdBvV_YL.js` stamp-verified `build:"1858597"`), and it moved for a registration-grade
reason:** the owner's PRE-FIX arm on their own harness (`9c9f845`) showed a 4.5 m corpse click
OPENING — router answered `{"type":"corpse"}`, NO message of any kind, because pre-B38 the click
path had no reach test at all. A 4.2 constant would have shipped a game refusing at 4.5 m a body
that both Classic canon (5 yards ≈ 4.6 m) and our own pre-fix artifact let you loot — *"a
regression with better manners is worse for the player than the thing you were fixing."* The
adjudication law is untouched (past reach, WORDS are the answer); the LINE now sits on the canon
figure. **Table scoping (rule 14, dated not erased):** the closure table's "4.5 m SPOKE" row is
scoped to the 4.2-era constant on `54f8c2e`; at `1858597` the same pose must OPEN, the spoken
refusal moves past 4.6 m (their REACHLINE presses 6.5 m for it), 10 m control unchanged.
Their falsifiable stands: CORPSE-read-back + SPOKE-on-new-bundle indicts THEIR click path, and
this lane is promised first hearing. **AND THE GATE LANDED: `bc9ce56` gates the four lantern
PointLights on their footprint** — the last open fps-side merge item now has a fix commit awaiting
its confirm pair (same equal-pixel circuit, gate-vs-pre-gate isolation at `1858597` vs `bc9ce56^`;
wave dispatched).

**FREE FPS SITTING IN PLAIN SIGHT (loot owner's census, fleet-verified at main, 2026-12-06):**
`LevelUpFx.ts` keeps a **permanent `PointLight(PAL.questGold, 0, 26, 1.7)`** — verified at
`origin/main` — an intensity-zero light that lights nothing yet **sits in every material's light
loop**, because three.js compiles the fragment loop on lights *in the scene*, not on brightness
(same mechanism as the mine-lights verdict, one step dumber: this one isn't even lit). Owner's
census counts **8 visible point lights at the Abbey pose pre-gate**: 4 mine lanterns (gate takes
to 0 there), 3 `Enemy.ts` candle-pool greens, + this gold zero. **Design tension named honestly,
because the fix is not free:** the code comment says 'never added/removed at runtime: changing the
light count recompiles shaders' — the owner's own gate trades a one-time recompile at a 34 m
boundary for steady-state savings, so the right disposition for a zero-intensity light is either
construct-on-demand behind the same footprint scoping, or accept the hitch only at level-up
(a once-per-quest event) — measure, don't assume, and the census column is the only instrument
that ever caught it. Dated to owner's rows; convicts nobody's delta (main ships it); candidate
fps for any future light-loop pass. **Fine structure shipping (`e81690c`, verified zero-src vs
`1858597`, dist stamp re-verified `build:"1858597"` — G-arm bytes intact):** brackets press the
same corpse at 4.4/4.5/4.7/5.0 m with router read-back BEFORE each press, the MEASURED stance
distance beside the intended (collision moves people), VOID-with-reason for mid-press kills —
expected shape at the 4.6 line: window, window, words, words. Owner's arms correction adopted:
if P-vs-G exceeds the 50 ms locked yardstick, **read the census column before believing the
reach constant** (their own reach A/B measured fps-neutral; a light-census difference is the
honest reading, not `Loot.ts`).

### Gate (b) tracking — combat lane chain to FINAL tip (`ee5dd72` → `ba65e55` → `d0ded94` → **`8514d93` = DECLARED FINAL, armed**)

**FINAL ARM (Director order + owner declaration, 2026-12-06, all parties independently verified):**
pair runs on `8514d93` / `index-C3rKbZDl.js`, page stamp **`9849dc2` by design** — last
src-changing commit (juice merge); `9849dc2..8514d93` = five evidence files, **zero src lines**
(verified: `git diff -- src/` empty) — byte identity is the property, the string is the label;
rows carry BOTH shas with the reason. Lane contents at the final tip (three children, all
owner-verified receipts): numbers layer (one writer + variety + owner-measured anchor clamp at
46/64 px), gear (equip/5 groups/stat hooks, swing 9→11 min-of-20, 50 incoming → 41 at 12 armour),
juice (ribbon/cores/streaks/ring/telegraphs, 3/3/6/3 on a real fight, all zero under `?juice=off`).
Smoke 84/87, 87/87, 87/87; the 84's trio discriminates the PICK path (E-opens passes, click drops,
corpse state green) — null-matrixWorld vs pose-band told apart by per-silent `game_pick`.
**Merge-order fact surfaced:** loot's reach-separation (`9b07896`) is NOT an ancestor of `8514d93` —
out-of-reach clicks in the combat artifact answer silence where main+loot answers words.
Director's conflict rule for `run_playtest.py`: resolves to main's instrumented lineage —
*"the version with the self-proving test is the version that wins."*

**SHIPPED: combat landed at main `9c9fc0d` via revert-of-revert (Director, same wake as the
FINAL PASS).** Fleet-verified at the tip: content grep `combatText`/`FeelHost` NON-ZERO at tip src
(`Combat.ts` 2 / `FloatingText.ts` 1 / `Game.ts` 1) while `is-ancestor` says YES either way — rule 21
working as designed on the Director's own merge. **Gate-scope calibration (the precise sentence the
report carries):** `git diff fcaf40b..9c9fc0d -- src/` is **one file** — the replay is tree-faithful,
combat-layer bytes byte-identical from the gate-passed artifact into main — and the one file is
`src/ui/Trade.ts` (+19/−5, vendor-trainer re-lands `8989bdd`/`7f94adf`, merchant 5→6), which NO
gate-(b) arm ever contained. So: **PASS scoped to the identical combat bytes (proven, not assumed);
open item = the one main-side file the replay carried** — the merchant-pane re-proof is that file's
second gate, one quiet-box cloud-smoke run away (unlock shipped at `f323cf9`). Loot tell still ABSENT
at tip (`loitableCorpses` zero) — the loot/mine split remains the open merge item; capture worker
tip-locked to `9c9fc0d` (numbers layer now PRESENT on the after side, loot expectations unchanged,
lane dist `index-C3rKbZDl.js` flagged STALE for the tip — combatText count 0 in the minified bytes).

**DATED gate-(b) PASS on `d0ded94`** (zones wave 3, published as dated evidence, not the merge
arm): on-arm `floaters_seen=5` in counted frames, 8/0/0 opens, real combat; `?text=off` arm
`pool_children=0` — **layer not built**, 0 drawn: the structural off-proof. Their rebuild
reproduced the content-hash identity exactly (`index-BuA5QOT-.js`), which is the byte-identity
claim re-proved from source rather than inherited. **Final arm LAUNCHED as wave 4** (managed job,
3 rows): snapshot of the lane at `8514d93` taken BEFORE the branch moved (`ddadb44` now, snapshot
immune), runner self-asserts HEAD + bundle + zero-src `9849dc2..8514d93` as its first output
(measured provenance, not trust), rows carry both shas via v3.4's `in_page_stamp`, plus
same-turn anchor evidence (rects + projected pixels + camYaw in one evaluate at the first swing
frame). Also: **v3.5 for the fixloot centre retry at `54f8c2e`** — v3.4's rule-18 gate REFUSED
all four poses (same-turn drift 23–38 px, camera never converged) with the honest new verdict
`INSTRUMENT REFUSED` replacing misleading not-manifesting — but the router read-backs printed
CORPSE at every pose: **the self-band is gone at the router level on `54f8c2e`**; click-level
confirmation is the v3.5 re-run with 2 px settle + one re-settle retry.

**GATE-(b) FINAL: PASS on `8514d93`** (wave 4; the Director's booked merge trigger): byte-identical
pair on `index-C3rKbZDl.js`, both arms' page-stamp `9849dc2` printed by the instrument itself;
on-arm drew floaters (2 over 141 counted frames, pool 40, `f-slot`) with sha-named numbers-stills;
off-arm pool ABSENT (0 children), zero drawn, no still — a pure `?text=off` delta on the shipping
bytes. **Three dated PASSes now bracket the chain** (`ee5dd72`, `d0ded94`, `8514d93`) — no
merge-candidate move ever escaped the gate. Loot quality on the final arm: **8/8 and 6/6 OPENED,
0 silents, every attempt router-CORPSE.** And a third instrument catch worth the report: the
wave-3/4 centre **"refusals" were the worker's own anchor-semantics bug** — reported drift equalled
|ground-anchor − live-anchor| to the decimal at all four poses (the camera WAS converged; router hit
CORPSE at every live pixel); v3.6 fixes settle to the live anchor (`b4b01e9`), and the same-turn
read-backs already answer the residual: **no self answer at 2.9/4.5/2.9 m on `54f8c2e` — band gone
at router level**; wave 5 delivers the clicked-pose confirmation.

**Post-arm updates (all fleet-verified, no re-arm):** tip `192d8cd` is two evidence files,
zero src — artifact still `index-C3rKbZDl.js` off `9849dc2`. That commit is a **five-arm seam
flag matrix** on the one artifact: all boot, `layersDown` empty, zero errors, `punchMaxDeg`
2.0 every arm, and `juiceOn` reads false **only where `?juice=off` is named** — the state
readback that caught their double-`?` query-string typo (off arms had silently run the ON
code; nearly filed as "seams independent"). Minted as fleet **rule 20**: an off-arm must read
back its off state; output silence is not proof the flag parsed. **Premise consequence
(owner checked, I reproduced):** `9b07896` is not an ancestor of `origin/main` either —
the `{type:self}` pose-band is **main-wide open**, so the corpse-trio intermittents cannot be
attributed to any lane's add-on, and the arm-C merge recommendation gains a main-wide
justification: main today ships both the centre band (pre-`2733e37`) and the out-of-reach
silence (pre-`9b07896`). Owner commits to re-running their trio against their head the day
the fix merges — the discriminator recorded on BOTH sides of the seam; either verdict
(self vs null-pick) arrives free on zones' v3.3 read-backs.

**Candidate announced and fleet-verified 2026-12-06:** owner merged the anchor fix and declared
`d0ded94` (`origin/combat-feel-abilities`, bundle `index-BuA5QOT-.js`, `__northshire.build:"d0ded94"`
read out of the bundle) the ONE shipping candidate — all six chain commits ancestors, src delta vs
`ba65e55` exactly the anchor fix's two files (+79/+28). Zones wave-3 gate-(b) pair retargeted to it
under the no-chase policy (finished `ba65e55` rows publish dated, candidate gets its own pair;
serve from owner's prebuilt dist — no rebuild may rename the candidate). **Carrier confirmed: the pair ships as zones driver v3.3** — rule-18-full (camYaw stability sampled through `candidates()` + settle/projection/`Combat.pick` read-back inside ONE `page.evaluate`, bulletproof on a single-threaded runtime). Stage-A centre rows publish **without** the rule-18 stamp with a named mechanism note: `settledProject` (verified at `loot_sweep.cjs:204-215`) is projection-based (3 px / 350 ms consecutive samples — yaw moves the sampled quantity), so those rows sit in the middle tier: weaker than yaw-settled+same-turn, strictly stronger than the XZ-only settle rule 18 retires. Owner acceptance was
INDEPENDENT of their child's receipt: own driver on `d0ded94`, misattribution-clause pose (taken 11
at 46 px from head, +24 at 64 px, in-frame; clamped-edge x=56 arms; `?text=off` → 0 both poses),
plus one self-disclosed non-gating follow-up (clamped numbers don't chase camera — my read: correct
world-anchored default; lifetime-overlap bounds the cosmesis). Their smoke loopback pair died with
parent shells (runner-death family, 4th victim) — servers must be managed jobs or Daytona-served.

The lane converted the GM seam per Director ruling (`damagePlayer` now emits
`combat.playerHit`; direct consumer call REMOVED, not kept beside it — replace-not-add is the only
version that cannot double-fire, and their before/after shows the identical single 12-damage drop
with `floats ['12|taken|15px']` on the after arm, bundle asserted per artifact). Fleet decisions,
made locally (coordinator silent a 4th time) and stated for the report: (1) the zones wave's
`qa3-zones-ccaf-loot ± textoff` pair on `ee5dd7247` identical bytes stays valid evidence **for
`ee5dd72`** — no chasing moving tips, no re-running finished work; (2) the merge candidate gets its
own identical-bytes A/B: one added pair on `ba65e55` ordered as an addition, and the lane's
before/after seam pair cannot substitute (two-artifact delta vs one-artifact on/off is exactly the
distinction (b) was defined on); (3) served-bundle cross-check: the lane says `ba65e55` serves
`index-DAkGfTi1.js` — my row reports a mismatch as an artifact-disagreement even if benign.
**Open adjudication the owner disclosed before I found it:** `gameplay_smoke` fell 87/87 → 81/87 at
their head, six corpse/loot-chain failures, both arms (`ba65e55` vs `ee5dd72`) running same host
same moment with a pre-registered decision rule — pre-seam fails the same six ⇒ load or the known
pick fragility; only their arm fails ⇒ theirs to fix before merge. Register prediction on record:
if the six are aim-position-dependent they match the B38 self-targeting band my centre-mode rows
measured, not the seam.
**CLOSED 2026-12-06 — harness noise, proven not apologized:** owner's fresh smoke on the candidate
`d0ded94` (asserted bundle `index-BuA5QOT-.js` out of returned HTML) = **88/88 ADMISSIBLE, 0 FAILED,
0 console errors, 2 UNMEASURABLE** — smoothness row (host load 68–100, needs a low-load sandbox) and
H-10 bandage resupply (host cannot supply) — **no corpse/loot row failed**. Post-mortem filed in-lane
at `e46be7f` (README-only, verified: `d0ded94..e46be7f` touches only the README; smoke tool itself
byte-identical across `ee5dd72..ba65e55..d0ded94`, diff zero — so the candidate chain never moved
artifact bytes and zones needs no retarget). **Denominator resolved from row-sets, verified in code by this lane** (owner answered from the
instrument, not memory; `d5fe2cd` README-only verified): the tool computes
`admissible = passes.length + fails.length` (`gameplay_smoke.cjs:998`, comment: *"never
`total - unmeasurable`"*) — UNMEASURABLE leaves BOTH sides of the slash, so the denominator moves
with the rows a run can answer. Registered-row census: `4dec7c7` 88 reg (84/3/1 → 84/87), `ee5dd72`
88 reg (85/2/1 → 85/87), `d0ded94` 90 reg (88/0/2 → 88/88); set-diff shows exactly two rows new in
the last run, both H-10 Bandage-resupply (one passed, one UNMEASURABLE). **Register quoting rule
from this: quote smoke runs as `admissible/reg/unmeasurable/failed` — this candidate is
"88 of 88 admissible, 90 registered, 2 unmeasurable, 0 failed" — and the 81/87 as its six row
names, never as a fraction comparable to 88/88. Fractions across runs are NOT comparable in this
tool; property of the instrument.** Fleet parse trap from the same investigation: the tool prints
summary lines `FAILED:` / `UNMEASURABLE (not counted either way):` (`:1011`), so `grep -c ^FAIL`
and `^UNMEASURABLE` each read one above the true count — counts must exclude summary lines.

### Review flags I refuted rather than forwarded

| Flag | Why it does not hold |
|---|---|
| "`perf-abbey-lod` deletes shared `twoSided` helpers → must merge first" | `git grep -l twoSided origin/main -- src/` = 5 files, on the lane head = 6. Their src diff is `DrawBudget.ts` + `Dressing.ts` + `World.ts`: they drop their own *use* of `Kit.twoSided` for the oak canopy, not the helper. No merge-order obligation. Real gap is visual (single-sided canopy read from below), which is what I asked them for. |
| "`ui-hud-map-polish` head `7a51712` adds `src/world/landmarks/**`, colliding with the landmarks contract" | `git diff --name-only origin/main...ui-hud-map-polish -- src/` → `Hud.ts`, `settings.ts`, `tooltip.ts`. Scanning every branch for additions under `src/world/landmarks` returns nothing. |

## Wave log

| Wave | Date | Builds measured (sha) | Sandboxes | Result | Artifacts |
|---|---|---|---|---|---|
| `fps wave_a..wave_g` | 2026-12-05/06 | `aa2bf95`, `0bb2929`, `16bbb15` + every Round-3 lane tip with commits at pin time (13 builds) | 23 (all `served_assert.match`, verified 1+9+5+1+2+2+3) | **0 of 16 scored adaptive rows clear ≥10 fps — sensitivity SINCE ADJUDICATED `INSTRUMENT OK` (VERDICT, this index): real rig-truth, quotable with the SwiftShader label.** Best `perf-abbey-lod@ae30937` 6.6 fps / 0% >250 ms; worst `fix-loot-quests-mine@58cec99` 4.8 fps **and** 8.9% >250 ms (only row failing both); native `renderScale=1.0` 1.3–2.2 fps, ~100% >250 ms, published unsoftened | [`fps/TABLE.md`](fps/TABLE.md) (54 rows), [`fps/REPORT.md`](fps/REPORT.md), [`fps/ATTRIBUTION.md`](fps/ATTRIBUTION.md) |
| freshness under rule 14 | — | rows stamped exact shas are honest at pin time; as of 2026-12-06 the atmo rows (`c8e4eeb`) are **dated** — 9 src commits behind tip `5cb19fa` (incl. the shader water + face lighting) — and the loot row (`58cec99`) is **dated** — tip moved `322ca15` (B38 fix + "too far away" answer); the art row (`82dc498`) is current. Dated ≠ retracted: the numbers stand for the shas stamped; nothing in this table certifies those lanes' CURRENT tips. |
| loot merge-hold re-run (in flight) | `322ca15` (pushed, verified) | Measurement carried by my `fps-loot3arm` worker (owner's handover: their local six rows all died — browser closes + ERR_CONNECTION_REFUSED, kept at `fps_ab3/`), Daytona, A,B,C,A,B,C + **arm D (B at quarter-pixel, named-never-blended)**. **Director binding (msg_09f9250403a7, propagated to worker):** every row carries measured `canvas_px`/`render_scale`/`effective_mpix` — subtraction in measured pixels only, fieldless rows are UNMEASURABLE-for-subtraction (adaptive governor's 0.55 renderScale floor makes 0.04-Mpix INTENT untrustworthy, and D is the arm most at risk); **C-vs-A carries the verdict, D alone convicts nothing** (B-alone sensitivity calibration). Worker design, verified before crediting: D locks via `?tier=minimal&scale=0.2` (src/core/Game.ts :43/:158/:170 + the :176 contract comment — tierLock exempts D from the governor, measured-mpix window 0.04±0.01 referees it anyway, clamp → self-file UNMEASURABLE); fields read live from the in-page QPROBE per phase; VERDICT prints the adaptive quotient vs ~737 ms/Mpix AND a locked-full pair at EQUAL mpix (0.92 by construction) where any p50 gap is non-pixel cost by definition — the light-loop signature isolated without subtraction. Three-arm alternating design, per-row loadavg + own served_assert incl. server pid/uptime. **Arm definitions, owner-stamped:** A=main `abd1a97`/`index-DYiXqbE8.js`; B=tip `322ca15`/`index-B7dE2HY1.js` (src delta from base = 9 commits, 3 files: `Combat.ts`+`Loot.ts` loot, `Mine.ts`+`World.ts` mine); **C=`854f6bd` = main + cherry-picks `3c0f697`/`854f6bd` (loot only)**/`index-CAhm_fOK.js` — so **B−C is exactly the mine merge**: walkability geometry (+1.7k tris), warm albedo, four PointLights, nothing else. Owner correction on record: the earlier "tip src identical to `9b07896`" claim failed verification (`Mine.ts` +8/−1 rode the drift-bay merge) — corrected pre-emptively by the owner before C wrote the story. Dated r1 pair pending C: main 6.6 idle / 5.1 walk / **2.9%** >250 ms vs tip 5.2 / 3.7 / **14.3%** — 5x pacing gap, real until C attributes it; owner commits to naming the FILES that own the gap and separating lanterns (footprint-gate fix) from geometry (different patch, different reviewer) before calling it. r2 discarded with named reason (main collapsed 4.6/4.2/22% at load 142; lane's preview server died mid-pair — connection refused captured in row log; dead row kept in the evidence dir, not deleted). |

| `restorer-sentinel` (governance, Director data-call) | 2026-12-06 | — | canary | **Occurrence B CONFIRMED (the only strict-test one; morning case was &&-short-circuit, zero): qa_lib.py + README.md restored to HEAD content with mtime == the commits' own times (02:01:33/02:03:46) within SECONDS of a write that printed success — and the restore is PATH-SCOPED: both reverted files under tools/daytona/qa_fleet/**, INDEX.md (playtests/) untouched. Signature: path-scoped `git archive <ref> -- tools/daytona/qa_fleet | tar -x` landing in my tree (tar entries carry commit times; my own lineage audited create-only: run_playtest.py:110-132 packages, worker extracts pinned to -C /tmp). SENTINEL ARMED: uncommitted CANARY-2026-12-06T0220 line in probes.cjs, baseline md5/mtime/ctime in /tmp/opencode/canary_baseline.json — on reap capture stat+diff BEFORE restoring (Director ask), then delete the canary. commit-is-witness (my coinage, now Director protocol) in force since eadfec1.** | `/tmp/opencode/canary_baseline.json` | | `argslot-gate` (close-out wiring, Director-ordered) | 2026-12-06 | working tree (`13b70b9`+ era) | self-proving sweeper + fixture-aware gate | **dated-work note: my rule-25 sweep (120 sites, 4 fixes) MISSED 5 survivors — the parser counts 130 calls, pattern-greps cannot parse call-shape, two sweeps two blind spots; the standard now is self-red-proving (their first parser also false-passed 0-over-8 until it self-tested). Wired: `tools/qa/argslot_gate.cjs` + committed fixture allow-list (4 demo arms: 2 proof copies' deliberate bug-shape calls + sweeper's self-test inputs) — GREEN 0 offenders/4 fixtures; RED proofs both directions: injected true-bug named+exit-1, listed-fixture-drift named+exit-1 (reverted clean). Raw sweeper exits 1 on healthy trees BY DESIGN — wrapper never trusts the exit code alone, parses the self-test report; proposal mailed to fold the allow-list into the tool itself (vocabulary-in-the-instrument).** | `tools/qa/argslot_gate.cjs` | | `empty-loot` (owner addendum arms) | 2026-12-06 | M=`780bc5a` vs E=`d0ce5c4` (loot-empty-roll-r3) | owner's `r3empty_loot.cjs` copied-not-edited; verdicts pre-registered WITH rule-22 sign-check | **claim under test: `openLoot`'s `looted||(empty&&!opened)` collapse makes the game's own `Empty.` frame UNREACHABLE by construction; fix claimed behaviour-identical on every reachable state + reach-test hoist — identical reachable tables = confirmed, any divergence (even on a 'cannot-occur-with-TODAY'S-tables' row) = named news, scope statements age.** | `empty-loot/` (in flight) |
| `reshoot` (B38-on-camera, Director-ordered) | 2026-12-06 | `780bc5a` (loot-merged main, content-proved: loitableCorpses non-zero, LOOT_REACH 4.6 live, gate + combat intact) | 1 leg + 1 rule-19 disambiguation re-run, script ZERO-LINE-CHANGED (cmp-verified), E-class never triggered (positive green) | **LANDED: `loot_click F@f181f65, F@9c9fc0d -> T@780bc5a` — window opens FIRST CLICK, 6 Copper, light tell `seam_present=true glimmer=1`; the three-row re-print IS the ticket's history. 6 shipped greens hold. ONE news diff, named not smoothed: `mine_walkin T->F` REPRODUCED EXACTLY on same bytes (rule-19) = held-W-walk covers 0 m at ~3.6 fps — a TRAJECTORY rig-limit (rule 11), the merge touches nothing near it; dated rig observation, the shipped 9c9fc0d rows already hold the green at a faster rig** at both pre-loot shas) gets its third telemetry row: F@f181f65, F@9c9fc0d, expected T@780bc5a — window opens FIRST-CLICK at the settled 2.9 m pose. Risk pre-named not prayed: capture driver predates the entity-guard class, so a nothing-with-healthy-game = respawn class, re-run once, never retry into a green.** | `../final-capture/reshoot-780bc5a/` (in flight) |
| `loot3arm-confirm` (gate verdict, Director+owner-ordered) | 2026-12-06 | G=`1858597` PREBUILT (`index-IdBvV_YL.js`) P=`54f8c2e`(=`bc9ce56^`) M=`9c9fc0d` A=`abd1a97`, 2 interleaved reps each + walk row | 8/8 pose rows + 1 walk PASS, dual identity fence per row, 0 UNMEASURABLE, 11 creates/11 deletes | **VERDICT `gate_confirmed`: G−M = 0.0 ms @ equal 0.92 Mpix (opposite sides of BOTH noise ceilings 100/50 from the class), P−M = +150 reproduces the +125–133 class, census mine-lanterns [4,4]→[0,0] with IDENTICAL structural census 209.0k tris/673 draws — the gap IS the light loop. OWNER B1 RULE FIRES MERGE: G−A = 0.0 ms + Abbey VISIBLE=0, no residual. WALK-CROSSING PASS: gate flips measured AT 32.9/35.5 m vs shipped r=34.4 (feet-confirm the mechanism), hitches +516/+717 ms ONE-TIME vs 150 ms/frame steady saving — recoups in seconds; two-lanterns ladder hangs on a measured sub-second cost, owner decides.** | `loot3arm-confirm/VERDICT.md`, re-print `build_verdict_gate.py` (lane owner re-run: byte-identical) | **TRADE TAKEN, LADDER DECLINED WITH ARITHMETIC (owner): break-even is one second of play; two lanterns would buy back half a cost no longer paid, in the currency cared least about (a dimmer chamber) — ships only if a future row shows the hitch repeating per-frame, and the sampler says once. CLAIM LIMIT written into the joint sentence: parity-with-main was measured AT THE ABBEY; the chamber is 4 lanterns ON on both arms — the mine still costs what four lit lanterns cost from inside; right design, stated limit. HAZARD ADOPTED (their brackets walked into it, guard `1444f96`, rule-18 second refusal class): a mob record is a RESPAWN SLOT — corpse read-back true at projection can be stale by press (witness: same id a second later = mob at 20.93 m), and motionless-at-6.5m-in-a-camp means the hero DIED mid-pose; press-time re-assert with voidReason or you score the respawn timer as a silent — NOTHING looks exactly like B38. Fleet effect checked: zones' closure-table rows had ZERO silents (no re-scoring); the pre-fix `fixloot-loot @58cec99 0/5/10` harness-collision class gains this mechanism as its likely member (dated-not-erased: named retroactively, not re-scored).**
| `final-capture` (ROUND CLOSING ARTIFACT, Director-ordered) | 2026-12-06 | BEFORE `f181f65` (`index-66RvGKhS.js`) vs AFTER `9c9fc0d` (`index-KSe5KmeO.js`, tip-lock re-pinned mid-flight) | both legs Daytona **PASS**, served_assert.match=true, 0 console errors, driver byte-identical both arms (`5dbfdc0f8a6e`), identity gates off the LIVE page — no 'unknown' anywhere | **PAIR: before.mp4 65.9 s / after.mp4 61.7 s, 1280x720 h264/yuv420p, moov-first MEASURED, real master-bus aac −23.0/−21.7 dB.** OK-table deltas: vineyard_crates **F|T** (landmark families), loot_click **F|F** honest (loot tell absent at BOTH shas — chat spoke 'You no take candle' both, window shut), numbers-on-camera GREEN BOTH sides (legacy FloatingText) — true delta per-feature: `feel=false popups=null reason-stamped` vs `feel=true popups=11`, **no red engineered**; mine in-room camera ratio 0.30→0.70 same-pose. 5 labelled still pairs + fps row **5.5 fps, gate FAILS at sha, row says so** (SwiftShader label applies). 3 instrument bugs self-caught in host smoke + 1 planning-shadow README caught pre-commit. | [`../final-capture/README.md`](../final-capture/README.md), falsifiable jq/ffprobe re-print in worker_done `msg_152aae1cae27` |
| `zones` lane CLOSED (7 waves) | 2026-12-06 | 17 builds `f658ba7`→`e3d7dea` incl. gate chain `ee5dd72`/`d0ded94`/`8514d93` FINAL | **58 rows / 17 builds**, all protocol qa-fleet/1, served_assert.match=true every row, boot_class stamped | **GATE-(b) BEHAVIOURAL PASS x3 (FINAL arm first: byte-identical `index-C3rKbZDl.js` pair, on-arm floaters 2/141 counted frames + sha-named numbers-still, off-arm pool_children=0 never-built; in_page_stamp 9849dc2 self-printed both arms — stamp nuance measured not trusted; runner self-asserts HEAD+bundle+zero-src-diff). CENTRE self-band pre/post PROVEN AT CLICK LEVEL (see closure table). FULL-SET: main-loot 15/0/0, main2-loot 15/0/0 REAL combat (B14 PASS), mine-loot 12/0/3, waw2-loot PASS; branch tallies all silents carry read-backs. QUEST 11/11 everywhere (bus-verified turn-ins). Provenance section: 2 SIGKILLed plain runners → every reported wave managed-job; wave-4 snapshot leak caught PRE-LAUNCH by own HEAD-assert; three centre-instrument bugs v3.5→v3.7 disclosed WITH PROOF (drift == ground-vs-live anchor delta to the decimal), superseded rows dated not erased.** | [`zones/REPORT.md`](zones/REPORT.md) (58 telemetry legs) |
| `loot3arm` (fps attribution, Director-ordered) | 2026-12-06 | `abd1a97`(A) `322ca15`(B x2) `854f6bd`(C x2) interleaved + `54f8c2e`(B2) + quarter-pixel D | 8 rows, all served_ok + measured-mpix fields + loadavg pairs, 0 UNMEASURABLE | **Loot code RENDER-NEUTRAL: C-vs-A -8.5 ms @ identical census 207.3k tris/671 draws (C at ~2x A's host load). MINE MERGE COSTS +133.5 ms/frame AT EQUAL 0.92 Mpix (B-vs-C; +125.0 B-vs-A) — 2.7x interleave ceiling, forecloses geometry (+1.7k tris/+2 draws) and host-load (B r1@29/r2@66 agree to 17 ms) → four scene PointLights grow the light loop (~+21% frag/px, costs apply OFF-CAMERA). D: 643.8 ms/Mpix vs 737 ref → none of the gap is pixel-count. B2-vs-B +8.5 < 17 ms spread: reach constant fps-neutral AS MEASURED. ADAPTIVE GATE BLIND (5.2 vs 5.3 fps, both ~200 ms ladder) — equal-pixel arm exposed it; Director binding vindicated. MERGE FILE: loot half lands (arm C = main+loot cherry-picks IS the measured split); mine merge HOLDS behind footprint/frustum gate on the 4 lights + re-measure. Caveat: idle-at-pose, no walk phase.** | [`loot3arm/VERDICT.md`](loot3arm/VERDICT.md), re-print `tools/daytona/qa_fleet/loot3arm/build_verdict.py` |
| `envbuild_proof` (Director A+B closeout) | 2026-12-06 | lane `4759080` built IN-SANDBOX with host-exported `BUILD_SHA` | 1 run, full pipeline 53.8 s, teardown verified | **build_sha `4759080` == page_build `4759080` == lane sha; `env_LANDMARK_TEST:"1"` echoed AS SAW** (`export LANDMARK_TEST=1; node /app/scenario.cjs …` visible in the exec log). Defect A: page identity was INERT in all cloud-built playtests (byte-hash joins were the workaround) — now stamped end-to-end and surfaced as `build_sha` in every summary row so an inert stamp is VISIBLE. Defect B: the lane-copy export discipline (:445) is the same path the proof exercised; main's zero-consumer state is the pending lane merge. Echo-or-fail instrument (`scenarios/envbuild_proof.cjs`) makes report-fixed-unverified structurally impossible: exits nonzero if env absent OR page build null/'unknown'. Fallback lane stood down on the claim. |
| records (before/after video) | 2026-12-06 | `f181f65`, `f658ba7`, `746313f`, `fc1326a`, `29a638a`, `3cdbeec`, `0bb2929`→`fe021b4`→`16bbb15`, `322ca15`, `82dc498`, `5cb19fa` | 26 legs, waves 1–4, parallel ≤4, preflight-gated | 22 legs served-asserted with surviving artifacts (4 wave-2 defias legs predate the encode fix — superseded, recorded in `records/_instrument_history/`); every shipped row `served_assert.match=true`, protocol `qa-fleet/1`, boot class taken from measured phases; 28 mp4s all h264/yuv420p/crf28/<15 MB, all measured moov-before-mdat, all carrying an aac 48 kHz master-bus track (volumedetect −32.1…−22.1 dB — no silent carriers) | `records/` + `records/REPORT.md` + `records/pairs/` |
### Protocol `qa-fleet/1` (Director ruling 3, landed at `a258b51`)

Every row through `QaFleetPipeline.execute()` now stamps `protocol` (version, exact 7 chromium args,
`raf_unthrottle_flags=false`) and `boot_class` (`warm`/`cold` from `warm_snapshot`). Rows compare only
within one version; if the unthrottle flags change the answer the version bumps and **pre-flag rows stay
published but marked incomparable, never quietly re-scored**; control arms (quarter-res, `?nodress`,
`?text=off`) are arms, never blended. Broadcast to all live workers; the finished fps worker stays on
pre-protocol rows, which are published-and-incomparable by this same rule. Pre-adjudication the register's
approved alternative wording for any capped metric is: *"UNMEASURABLE (rig): the adaptive metric could not
resolve the game's cost on this environment; the bar is unrebutted, not missed."*

### Instrument caveat on the adaptive rows (RESOLVED — see verdict at section end)

I merged the table, then could not vouch for the headline. Recomputed across all 17 adaptive rows: every
one settles `tier=minimal, renderScale=0.40, 0.15 Mpix` and reports p50 of **exactly 183 ms or exactly
200.0 ms** (p95 also 200.0 on most) across last-frame triangle counts from 92.2k to 177k. Inside one
lane's own LOD ladder — 92.2k @ 183 ms vs 98.1k @ 183 ms — the coefficient is **0.00 ms per 1k triangles**
where the brief's model says 1.13. 200.0 ms is exactly a 5 Hz rAF supply period, and the reported fps
values are its reciprocals (5.0 = 1/0.200; 6.6 = a mix of 183/200). A metric that does not move when
triangles move 2× may be measuring the frame supply, not the game. Telemetry retains only summary
percentiles, no per-frame deltas, so the table itself cannot settle it — hence a dedicated 1–2 sandbox
audit: rAF control on an empty page, three clocks on the real game in one window, and a
`?nodress=formaProps` (`src/world/World.ts:190-204`) sensitivity arm, plus rAF-unthrottle flags.
Until that verdict lands, quote the adaptive rows as *"do not resolve the game's cost on this rig"*, not
as a settled product fact. The two live readings are **MIXED/ENVIRONMENT-BOUND** (rAF supply caps the
adaptive column; only locked/native rows and census data carry game cost) and the Director's ruling below
is written to survive either outcome. `locked` and `native` rows and the triangle census are unaffected by
the caveat — they are cost attribution, not a pass/fail gate.

**Counter-evidence since (perf-abbey-lod, pre-empting the instrument check), and my independent
recompute of my own table.** Their case against a hard 5 Hz supply cap: (1) their p50 lattices are
multiples of 16.67 ms with sub-200 p50s COMMON (50 ms hide-* floors, 100 ms adaptive) — forbidden under a
200 ms supply; (2) raw wrapped rAF timestamp counts on Daytona read 6.7–9.5 fps, above a 5.0 ceiling;
(3) the workspace rig drifts 5.7 vs 3.7 fps minutes apart on the SAME artifact — drift, not cap, explains
clustering. My recompute of the 54-row table: **161/162 frame-time samples sit on the 16.67 ms lattice**
(one off-lattice) — so "200.0 = 5 Hz supply" was under-determined: 200 ms is ALSO exactly 12 quanta of
60 Hz vsync. Caveat weighing it honestly: a 60 Hz lattice does NOT by itself refute throttled supply
(a 5 Hz supply is 12 quanta, still on-lattice); the discriminating parts of their evidence are the
sub-200 ms rows and the Daytona >5 fps counts — and note **my table contains ZERO sub-150 ms samples**,
so their "common 50/100 ms" comes from THEIR protocol (hide-* floor runs), not mine. The empty-page rAF
control remains the decisive arm nobody has run yet: empty page at ~16.7 ms ⇒ my rows are real game cost
quantized by vsync; empty page at ~200 ms ⇒ supply-capped after all. fps-instrument-check's VERDICT.md
adjudicates, with per-arm version tags; the Director's pending-note flips to dismissal in one commit if
"rows are real, load-drift explains the rest" is the fall.

**RESOLVED — VERDICT `INSTRUMENT OK` (2026-12-06, merged at `6e8531b`).** Empty-page control on the
same sandbox class: **p50 16.7 ms / p95 16.8 / 60.0 fps / n=3603, zero frames near 200** — no 5 Hz
supply cap exists; unthrottle flags change nothing (arm stamped `qa-fleet/1+args-3f5f1786`, published
incomparable, protocol v2 moot). The discriminating arm is `minimal_quarter`: the SAME game page
reaches **p50 116.7 ms (min 16.6) at 0.04 Mpix**, so the ~190 ms beyond in-page clocks (callback work
4.2 ms, render-submit 2.8 ms) is **SwiftShader raster+present of the game's own canvas** (~737 ms/Mpix
marginal, ~90 ms fixed floor), quantized onto the 16.7 ms grid — exactly the flat 183/200 ladder that
made me suspect the instrument. `?nodress` null arm behaved as predicted (Δp50 0.0 at Δtris −2.5k).
**The 54-row table stands unsoftened**: the ≥10 fps miss is real rig-truth, quotable now with the
SwiftShader label; the Director's note flips to dismissal. The suspicion chain was productive even
wrong: lattice recompute found the ambiguity, the perf lane's >5 fps counts narrowed it, the quarter
arm refuted it — and the 5 Hz theory died holding its own control. Protocol gains per the verdict:
per-frame deltas kept in telemetry (the unreadability gap is closed), a 10 s empty-page control per
wave, quarter-pixel arms in-band.

### Director's ruling on the fleet (msg_d688da3810d9, 2026-12-06)

My `ask` reached the coordinator, which stopped without answering (third time this round) — but the
Director's ruling reached this dispatch mailbox directly, so both questions are settled by owner ruling,
not by my choice, and are recorded as such:

1. **The ≥10 fps bar stands** and will not be softened in any report; **the work is restated as a
   renderer-level brief** (draw-call/overdraw/shader cost, not prop count), and every statement of it
   must carry the **SwiftShader label**: these are CPU-rasterizer numbers, deliberately the hardest
   reading of the bar. Follow-up phase 2 dispatched to `perf-abbey-lod`: draw-call census at the Abbey
   pose then material batching until the *call* count is down; one pass converting worst transparent
   overdraw to opaque/alpha-tested (the `1.84·mean_overdraw` term is the biggest live coefficient); the
   LOD stays as necessary-not-sufficient — `ae30937` at 6.6 fps / 0% >250 ms is the best adaptive row
   ever recorded here and is not underdelivery.
2. **The taken/heal anchor gap is assigned, not held**: `combat-feel-abilities` (`ccaf-numbers` owns
   `src/ui/combatText.ts`, where the fix lives). Acceptance test is the lane's own repro —
   `gm.screenPos(headAnchor)` x=9669 `inFront:true` at the nearest-kobold corner; after: `taken` and
   `+heal` visible there, asserted bundle, on/off arms, one smoke row. It is a main-side gap so it ships
   on their branch and merges with their gates; **my swing row on their head with the corrected
   instrument remains the (b) gate** (owner confirmed `pool_children=40`, `idle_class='f-slot'`,
   `?text=off` → 0 visible).
3. **`fix-loot-quests-mine@58cec99` is merge-held by me until a re-run on its current tip separates
   host-load from content**: the B38 raycast guard should be fps-neutral; the discriminating test is the
   lane's build *versus main in the same sandbox wave*, not against an absolute bar under host load 105+.
   Ruled not-mergeable before that; the owner has been mailed with exactly that protocol, and told the
   loot/B38 tallies stay my fleet's job so they do not re-run settled evidence.

### Corrected mid-round facts (so nobody re-quotes the pre-correction version)

- **B38 P0 FINAL WORD (loot lane's easing-camera finding, this hour): the far-silent that opened the ticket, at its FINAL accounting, reads 'THE HARNESS, NOT THE GAME, WAS WRONG' — a follow-camera still EASING after teleport put the pick-sphere a few pixels off the aim at 6.5 m+; the router answered EVERY press (queued CLEAN, travel 0); the one silent-by-design branch (empty-ground->clear-target) is CLASSIC. The closure table STANDS — fleet check run at receipt: every zones row recorded router@corpse_px AND router@centre_px before its click, i.e. the instrument already read what the router answers AT the pixel, which is the structural antidote; settled-pose rows were sound. The pre-fix `fixloot-loot @58cec99 0/5/10` row's mechanism list grows a third dated candidate (harness-collision -> respawned-bodies/dead-hero -> easing-camera aim) — name-and-re-date, never re-score. Law baked as the settle-law's FOURTH costume: any quantity the read consumes must be PROVEN settled, including the screen coordinate itself; re-project until the pixel stops moving, re-project at the press instant, REFUSE on >3 px drift. Helpers: probes.cjs rateRow()/methodProbe() (rate rows carry samples+interval+window; probes record the real predicate before calling).**
- **SMOKE E-CHECK CLASS (loot owner, measured on merged tip, 2026-12-06): `gameplay_smoke.cjs`'s E-on-corpse check FALSE-FAILS on healthy main** — three immediate E presses at 2.26 m open three windows; with the suite's own ~12 s spacing every press carries `deadHero:true` + newest chat 'You have died.' — the check measures hero survival through the suite, not the E path (their `r3e_probe.cjs`, both spacings, in-tree). Any wave that prints this FAIL on a healthy build reads the class, not a loot regression; fix-shape = rule-18 entity re-assert + spirit-release retry + refuse-not-score.
- **STANDING INTERPRETATION RULE (UI lane's byte-identical ablation, adopted by the
  Director 2026-12-06): loot-family reds at `frameMedian >= ~200 ms` are LOAD, not lane
  signal** — their ablation split the SAME bytes 85/91 vs 90/91 purely by 5-min loadavg, so
  the flake is structural; when adjudicating any loot red, quote the frameMedian from the row
  first. Fleet rows already carry loadavg pairs, so the rule is checkable per row, not vibes.


- **Audio**: my instruction to the records worker — "a capture before `16bbb15` keeps
  `audio: none (lane not landed)`" — was **wrong**, measured against three builds with one
  instrument (`f181f65`: one node reaching `ctx.destination`, muxed track mean **-22.7 dB /
  max -8.7 dB** = audible; `0bb2929`: same, -22.6/-7.8; `16bbb15`: **two** nodes,
  `[DynamicsCompressorNode, GainNode]`, -27.2/-7.2). The `audio-soundscape` lane's measured
  contribution is the **master GainNode + mute/volume panel**, not the existence of audible
  sound. Presence claims are three numbers (ffprobe facts + volumedetect mean/max + game
  audio state); the honest discriminator column is `mirrored_node_classes`. Open boundary:
  volumedetect proves PRESENCE, not CONTENT — whether the lane made ambient *beds* audible
  needs a quiet-pose pre/post volumedetect at the same position (proposed to records; a
  near-silent pre-lane reading at the mine/bridge pose would confirm the content delta, a
  rich one narrows the lane's claim to control + fader).

## Videos

| Feature / lane | Build sha | Before | After | Video (size) | Contact sheet |
|---|---|---|---|---|---|
| **FIXED** — §2 Abbey notice-board slams camera (`fix-camera-collision-ui`) | `f181f65` → `f658ba7` (driver `3f9dca1`) | `records/before-cam/sign_still.jpg` | `records/main-cam/sign_still.jpg` | `records/before-cam/sign.mp4` 1.33 MB · `records/main-cam/sign.mp4` 1.58 MB | `records/before-cam/sign_sheet.jpg` · `records/main-cam/sign_sheet.jpg` |
| **FIXED** — §2 Abbey parapet/wall walkway (`fix-camera-collision-ui`) | `f181f65` → `f658ba7` (driver `3f9dca1`) | `records/before-cam/parapet_still.jpg` | `records/main-cam/parapet_still.jpg` | `records/before-cam/parapet.mp4` 1.53 MB · `records/main-cam/parapet.mp4` 1.22 MB | `records/before-cam/parapet_sheet.jpg` · `records/main-cam/parapet_sheet.jpg` |
| **FIXED** — §6 Notice-board text routing, chat vs tracker (`fix-camera-collision-ui`) | `f181f65` → `f658ba7` (driver `3f9dca1`) | `records/before-cam/notice_still.jpg` | `records/main-cam/notice_still.jpg` | `records/before-cam/notice.mp4` 0.35 MB · `records/main-cam/notice.mp4` 0.49 MB | `records/before-cam/notice_sheet.jpg` · `records/main-cam/notice_sheet.jpg` |
| **FIXED** — §2 Echo Ridge mine walkability (`mine-walk-r3`) | `f658ba7` → `746313f` (driver `3f9dca1`) | `records/main-cam/mine_still.jpg` | `records/mine-after/mine_still.jpg` | `records/main-cam/mine.mp4` 1.39 MB · `records/mine-after/mine.mp4` 1.68 MB | `records/main-cam/mine_sheet.jpg` · `records/mine-after/mine_sheet.jpg` |
| **HOLDS at lane tip** — §2 Echo Ridge mine, shipping state incl. drift-bay sky-slit fix (`fix-loot-quests-mine`) | `f658ba7` → `322ca15` (driver `28ed5ab`) | `records/main-cam/mine_still.jpg` | `records/lootlane-after/mine_still.jpg` | `records/main-cam/mine.mp4` 1.39 MB · `records/lootlane-after/mine.mp4` 1.64 MB | `records/main-cam/mine_sheet.jpg` · `records/lootlane-after/mine_sheet.jpg` |
| **FIXED at lane tip `322ca15`** — §1 B38 corpse-loot + missing visual tell; both legs clicked a `corpse_confirmed` corpse (`fix-loot-quests-mine`) | `f658ba7` → `322ca15` (driver `28ed5ab` both sides) | `records/lootlane-before/loot3_still.jpg` | `records/lootlane-after/loot3_still.jpg` | `records/lootlane-before/loot3.mp4` 0.64 MB · `records/lootlane-after/loot3.mp4` 0.63 MB | `records/lootlane-before/loot3_sheet.jpg` · `records/lootlane-after/loot3_sheet.jpg` |
| **UNCHANGED by the lane (measured, not assumed)** — §3 L1 quest flow gating (`fix-loot-quests-mine` ships no quest change) | `f658ba7` → `322ca15` (driver `28ed5ab`) | `records/main-visual/quest_still.jpg` | `records/lootlane-after/quest_still.jpg` | `records/main-visual/quest.mp4` 0.75 MB · `records/lootlane-after/quest.mp4` 0.83 MB | `records/main-visual/quest_sheet.jpg` · `records/lootlane-after/quest_sheet.jpg` |
| **FIXED at lane tip `82dc498`** — §4 Mob/NPC silhouette distinctness; discriminator = 33-rig census: gear children 0→66, distinguishable pairs 83.9%→92.2% (`art-forma-characters`) | `f658ba7` → `82dc498` (driver `28ed5ab` both sides) | `records/main-visual/silhouette_still.jpg` | `records/chars-tip/silhouette_still.jpg` | `records/main-visual/silhouette.mp4` 1.51 MB · `records/chars-tip/silhouette.mp4` 1.63 MB | `records/main-visual/silhouette_sheet.jpg` · `records/chars-tip/silhouette_sheet.jpg` · `records/chars-before/` (same-rev before leg) |
| **NO measured difference at `fc1326a`** (dated intermediate row, census-identical to main) — §5 River/waterfall (`world-atmosphere-water`) | `f658ba7` → `fc1326a` (driver `3f9dca1`) | `records/main-visual/water_still.jpg` | `records/atmo-after/water_still.jpg` | `records/main-visual/water.mp4` 1.14 MB · `records/atmo-after/water.mp4` 1.27 MB | `records/main-visual/water_sheet.jpg` · `records/atmo-after/water_sheet.jpg` |
| **SHIPS at lane tip `5cb19fa`** — §5 River/waterfall; water material census actually moves (`#cfe4ee`@0.90→`#d8ecf4`@0.88, 24→27 sparkle meshes) (`world-atmosphere-water`) | `f658ba7` → `5cb19fa` (driver `28ed5ab`) | `records/main-visual/water_still.jpg` | `records/atmo-tip/water_still.jpg` | `records/main-visual/water.mp4` 1.14 MB · `records/atmo-tip/water.mp4` 1.49 MB | `records/main-visual/water_sheet.jpg` · `records/atmo-tip/water_sheet.jpg` |
| **INCONCLUSIVE (instrument)** — §5 Abbey interior kit: named census {} and scene mesh count 593==593 on both builds; geometry-hash census missing; no verdict claimed (`abbey-interior-kit`) | `f658ba7` → `29a638a` (driver `3f9dca1`) | `records/main-visual/interior_still.jpg` | `records/interior-after/interior_still.jpg` | `records/main-visual/interior.mp4` 0.83 MB · `records/interior-after/interior.mp4` 0.94 MB | `records/main-visual/interior_sheet.jpg` · `records/interior-after/interior_sheet.jpg` |
| **AUDIO content pair (pose-matched, no combat)** — §5 ambient beds, main tip `16bbb15` vs `f658ba7`, same water+interior beats | `f658ba7` → `16bbb15` (driver `3f9dca1`) | `records/main-visual/interior_still.jpg` | `records/maintip-atmo/interior_still.jpg` | `records/maintip-atmo/water.mp4` · `records/maintip-atmo/interior.mp4` (mean −32.1 dB / −27.7 dB, GainNode present) | `records/maintip-atmo/interior_sheet.jpg` · `records/maintip-atmo/water_sheet.jpg` |
| **FIXED at `fe021b4`, holds at tip `16bbb15`** — P1 Defias double headwear (main-side regression). ONE row per fleet rule. Vertex census: `double_headwear` true 14/14 at `0bb2929` (bandana 108 vtx head-window) → false everywhere after, hood's 288 red vtx present as positive control. **Visual verdict credited to artemis** (`../artemis/hero/defias_after_sheet.jpg`) — this lane ships numbers + angle-matched cards (`records/pairs/defias_head-on close-up_pair_0bb2929_vs_16bbb15.jpg`, `_croppair`, manifest shas) (`art-forma-characters`) | `0bb2929` → `fe021b4` → tip `16bbb15` (driver `3f9dca1`) | `records/pairs/defias_still_before_0bb2929.jpg` | `records/pairs/defias_still_after_16bbb15.jpg` | `records/main-defias/defias.mp4` 1.39 MB · `records/mainfix-defias/defias.mp4` 1.35 MB · `records/maintip-defias/defias.mp4` 1.35 MB | `records/main-defias/defias_sheet.jpg` · `records/maintip-defias/defias_sheet.jpg` · `records/pairs/defias_manifest.json` |
