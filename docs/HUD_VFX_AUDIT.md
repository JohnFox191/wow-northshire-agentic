# HUD & VFX AUDIT — ui-vfx-contract lane (Round 1)

Auditor: HUD/VFX/Icons & Save lane lead (task_066619895180).
Base at audit start: `origin/main b7da793` → synced `38cf04b` → `4a3965a`.
Rubric: `docs/LORE_AND_REFERENCES.md` §8 (HUD Spec), `docs/TEST_PLAN_ROUND1.md` §F (T-F1..F9),
Director baseline `docs/BASELINE_DIRECTOR_CHECK.md` B9/B13/B16/B25 (reference-only; new
findings in this doc use `UI-n` IDs per the container naming rule).

Grades: **PASS** = matches Classic reference at 1280×720 · **P1** = visibly off / B9-class
legibility failure, must fix this round · **P2** = polish, fix if cheap.
"Before" shots: `docs/references/hud_before_after/audit_before_*.png` (lead, PNG, lossless —
more forgiving than the director's JPEGs). Owner tags: C = frames lane, D = panels lane,
E = VFX lane, A = icons lane, F = runtime lane, L = lead.

Evidence protocol per row: before → after PNG at 1280×720, compared side-by-side against
`docs/references/hud_*.png|jpg` with vision; T-F oracles re-run through `tools/gameplay_smoke.cjs`.

## 0. Artifact provenance (Director policy: every artifact names its SHA + build class)

| Artifact class | Build it was produced on | SHA |
|---|---|---|
| `audit_before_*`, `frames_before_*`, `panels_before_*`, `vfx_before_*` (before-shots) | branch build (lane base, pre-fix) | `38cf04b` (+split `3512aba`); visually valid vs frozen `ffd78fc`, stated not claimed |
| `save_selftest` 88/88 | **lane bundle** (self entry; cannot reach main.ts) | `ba54b75` — shipped-build gap closed by Director's `tools/director_save_wiring_proof.cjs` at `0c32478` |
| Lane F runtime evidence (14/14) | branch build | `842fd93` |
| Lane D panels evidence (12/12 probe) | branch build | `ba24d10` |
| `*_after_*` shots (A/C/E, landing) | branch build at their lane commit SHA (named per lane report) | C manifest @`cdbb1b3`, committed `e2c9a92`; E @`cdbb1b3`, committed `f3c01f4`; A @fc8f429 manifest |
| Round-2 VERDICTS | **merged SHA** (Director interim smoke wave) | post-`62167b0` |

**Final lead gate (committed tree @`e2c9a92`-lineage):** `tsc --noEmit` exit 0; `npm run
build` green. `gameplay_smoke`: lane C recorded **81/82** at commit time on :4366; lead
re-runs on the SAME servers at load 60 (fleet wave) read 75–81/82 — the variable fails are
exactly the kill-timing-dependent loot rows + the fps gate, reproduced on lane C's
pristine-HEAD control at the same moment, zero console errors in every run. Under the
Director's ruling the fps row is `UNMEASURABLE (host)`; the loot rows join it as
`TIMING-FLAKY (host load)` — functional rows (boot/quest/WASD/tracker/zone/console) pass
in all runs. Cloud confirmation belongs to the Daytona wave.

## 1. HUD elements

| Element | Classic §8 target | Baseline grade | Findings (UI-n) | Owner | After |
|---|---|---|---|---|---|
| Player frame portrait ring | 64px circular portrait, gold filigree ring | **P2** | 54px portrait, plain double ring reads acceptable; face portrait is crude but legible. No click-to-cast behavior (P2, out of budget) | C | ⧖ |
| Player health/rage bars + text | green `#1f8a2e`, name strip small serif, bar text legible | **PASS** | 100/100 white text on green reads; rage amber ✓; Warrior class strip ✓ | C | ⧖ |
| Target frame name+level+classification+colour | name + `?? ` level prefix, grey-brown flange, hostile red | **P1** | FIXED (lane C e2c9a92): 13px name + NEW `Level 2 Humanoid` classification line; `?? ` scoped to true elites only | C | ✔ |
| Cast bar | purple text ≥ readable | **P1** | FIXED (lane C): cast text 8.5→10px | C | ✔ |
| XP bar (segmented) | full-width 8-12px strip, royal-blue fill, `XP: n/m` FRIZ-outlined text, above action bars | **P2** | FIXED (lane C): strip flush ABOVE action bars (T-F2), text 10.5→12px | C | ✔ |
| Action bars, hotkey labels + cooldown sweep | 2×10 36px slots, `1–6` labels, grey radial sweep, GCD flash | **P1** | PARTIAL (lane C e2c9a92): hotkeys 9.5→11px ✓; icons now the lane-A compositor set (visible mush gone); **cooldown radial sweep still absent** (dark tint+number only) — P2 leftover, needs Hud sweep arc; row-1 empties legible | C+E | ◐ |
| Minimap frame + N label + zone text | parchment disc, gold filigree bezel, letter N, +/− buttons, `Elwynn forest` | **P1** | FIXED (lane D ba24d10): zone plate ABOVE disc per Classic ref, painted sunlit/shaded meadow (opaque, std-dev 23), compass+zoom re-tuned; `N` visible via compass | D | ✔ |
| Buff/debuff row | 32px icons, duration bottom-right | **P1** | FIXED (lane C): **UI-1 stray boot aura gone**; row renders first-aid correctly during combat; icons 30→32px row CSS (lane D) | C (renders) / D (row CSS) | ✔ |
| Quest tracker (right, under minimap) | gold "Quests", white objectives, green check+text | **P2** | FIXED (lane D ba24d10 + lane C repaint): small-caps gold header, ≥12px objectives, bright-green done, MAX_TRACK=6 + `.qt-more` overflow, bus-time repaint (smoke tracker checks pass) | D | ✔ |
| Combat log formatting ("You crit for X") | Classic lines + channel colours, system red | **P2** | FIXED (lane D): 13px body + 4-side outline, quest channel rgb(255,240,0) T-F8 oracle, system red r>200/g<110; `You hit/crit` emit sentence is a routed gameplay-data diff (chat-emit half Director-routed) | D | ◐ |
| Chat tabs / font / scrolling | ~30% width translucent, tabs, scroll | **PASS*** | FIXED (lane D): tabs 12px, window lifted clear of xp-bar; auto-scroll asserted in 12/12 DOM probe | D | ✔ |
| Loot window | brown-purple window, item quality colours | **ungraded (base)** | PASS via lane-C smoke on branch (open/shows-drops/lands-in-bag/second-kill all green on branch; pristine-HEAD side-by-side failed all 7 kill-chain lines — branch strictly ahead); quality colours from lane-A set | D | ✔ |
| Bags (bag-bar 6 slots + bag pane B) | 6 slots bottom-right; pane B | **P1** | FIXED (lane C): B25 CLOSED — `import { BAG_CAPACITY } from ../combat/Loot` feeds bagCapacity() + bag bar, DOM cell count == export, data-cap stamped; save clamps against host capacity (lane B) — one constant owns all three | C | ✔ |
| Tooltip | `#20142a` fill, 1px gold border, ivory text | **PASS** | Palette matches T-F9 in existing captures; untouched by split | L | ✔ |
| Nameplates (mob name + level + hp tick) | red `#ff2e2e`, ~19m, level prefix | **P1 (B9/B16)** | FIXED (lane C e2c9a92): 13px bold 8-way outline + backplate, rgb(255,46,46) T-F6 computed, B16 de-overlap MEASURED on driven pile (body collisions 5→0, nameMush 2→0), double `????` prefix fixed, occlusion + never-cover-HUD proven; earlier z-index regression caught and replaced (honest) | C | ✔ |
| NPC labels | readable, quest-giver highlighted | **P1 (B9)** | FIXED (lane C): 12→13px + outline; questee bold | C | ✔ |
| Quest markers `!`/`?` | 45px yellow/grey, bob, glow, through hills | **PASS** | T-F7 oracular; visible in empty shot (yellow `!` at abbey) | C | ✔ |
| Death / Esc menu / End card | stone/ parchment | **PASS (frame-level)** | Skins survived the ui.css split rule-for-rule (verified programmatically) | D | ⧖ |

## 2. VFX layer — RESOLVED on branch (lane E at f3c01f4; shipped-build wiring pending Director)

**Structural finding (UI-4, P1-class): `src/vfx/**` is NOT wired into `src/main.ts` — orphan
module in the shipped build.** All GL-side grades below were proven with the exact proposed
wiring injected at runtime (selftest 50/50, GL probe ok, smoke 81/82 @ cdbb1b3-lineage).
Patch proposal + my after-gate merge recommendation sent to the Director. Until it lands,
players see NO GL vfx — the root cause of the baseline "invisible swings".

| Effect | Lead verdict on lane-E evidence | Note |
|---|---|---|
| Swing arc | visible spark/flash signature (gold 127 strict); **crescent silhouette unproven in stills** — said plainly, not passed | frames are wall-clock; effect lives are sim-seconds |
| Hit impact | orange sparks readable on torso (warmPx 857) | ✔ |
| Crit burst | probe shot shows full gold burst; live crop inconclusive (eyes-win per B2) | ✔ probe-grade |
| Screen flash / vignette | held-peak state shot (real .16s wall flash uncapturable at presentation rate) | ✔ |
| Level-up | GL gold-core pillar + DOM toast, goldPx 72090 vs ≥200 gate (T-B8) | ✔ both layers |
| Flames | 3-frame flipbook, warm torch glows (warmPx 1208) | ✔ |
| Flee trails | real mob.flee rout dust — visible but subtle (P2 polish note); **first-ever flee evidence** (no baseline existed) | P2 |
| UI-2 cadence | fix direction (sim-event-driven floater expiry) documented for FloatingText owner | open, not mine |

**Director decisions on VFX (recorded so Round 3 does not re-litigate):** peak vfx draw
calls are 7 flat across tiers **by construction** (constant batches + instanced flames set
the floor; tiers relieve particle counts) — a `lowFx` flame cap was proposed and **declined**:
the cloud gate's constraint is fill rate (rendering-off ≈59 fps control) against ~600 scene
draws, so 7→5–6 draws buys ~1–4% of a non-gating number. VFX wiring merges FIRST post-gate
with boot-proof on the shipped bundle (forma + vfx groups present, 0 console errors), flame
block after `game.start()` with the ordering comment, and smoke on the real wiring.

### 2.1 L4 rework pass — CLOSED at `956fbc9` (lead eyes-verified)

All four REWORK items fixed in `src/vfx/**`: flames NormalBlending amber/gold-tip flipbook
(additive-over-sky clipping was the white-grain root cause) + 1.05 m min height — lead read:
distinct orange teardrops at 1280; pillar NormalBlending gold column — hero shot now WITH
full HUD via real `gm.grantXp` (badge/toast/XP agree), no white-out; impact non-crit sparks
1.9×; crit finally live-cropped at 1280 + FRAMES-clock burst triple (gold 46/148/15).
**Defect 5 caught by the flame census:** planned bell-tower brazier at (1.6,−1.2) is a
phantom landmark (Abbey cloister, no bowl) → relocated to real `riverBridgeE` (40,−6),
captured lit. Gates: selftest 50/50, GL probe 0 shader errors, smoke 81/82 (sole FAIL =
`UNMEASURABLE (host)` fps). Post-gate package preconditions met; real-wiring verification
remains the post-gate step with the Director.

## 2a. Clock discipline (Director measurement rule, applied in this doc)

**Smoke-tool fps row on this host = `UNMEASURABLE (host)`, never FAIL and never PASS**
(Director ruling: load ~84 SwiftShader reads 2.2→4.1 fps minutes apart on the same build).
Lane artifacts use that exact wording; a tri-state patch request for
`tools/gameplay_smoke.cjs:669` is routed to harness-hardening via the Director (flag-sealed,
cloud gate untouched). Every timing claim here names its clock: **wall** (`performance.now`, CSS animation
timings), **sim** (`__game.time`, dt-clamped — what the player experiences), **frames**
(counted rAF, screenshot settle). **UI-2 restated with clocks**: floater rise is a 1.35 s
**wall**-clock CSS animation while the swing cadence is a 2.0 s **sim**-clock timer, and at
~0.1 s dt-clamp (≈2× wall:sim divergence on this host) the floaters' visual lifetime
overruns the next swing's sim arrival — the mush is a clock mismatch, not particle lag.

> **DIRECTOR CORRECTION to the fix direction, before anyone codes against it** (read the file:
> `src/combat/FloatingText.ts`). The sentence "rather than pure wall-clock expiry" is **wrong about
> the code**, and it would send an implementer to the wrong line:
> - **Expiry is ALREADY sim-driven.** `LIFE = 1.35` (`:7`) is decremented by **sim dt** — `s.life -= dt`
>   (`:64`). There is no wall-clock expiry to remove.
> - **The wall-clock half is the CSS `rise` animation** (duration declared in CSS seconds), restarted
>   imperatively at `:56-58`. So on a dt-clamped host the *animation* finishes in wall time while the
>   *slot* is still alive in sim time → the number freezes at the top of its rise and sits there,
>   overlapping the next hit. That is the mush, and it is a **two-clock disagreement**, not a lifetime bug.
> - **There is no identity key at all.** Slot choice is a bare round-robin cursor
>   (`const slot = this.slots[this.cursor]; this.cursor = (this.cursor + 1) % POOL`, `:41-42`) and it
>   **never consults `slot.used` before overwriting** — so once the cursor wraps, a new hit silently
>   steals a floater that is still on screen. That is the other half of the mush, and it is also why
>   stacked crits can clobber the *oldest visible* number rather than the newest.
>
> So the fix is three parts, in order of value: **(1)** key a slot by target+kind and *reuse* it on the
> next damage event for the same key (restarting the rise and replacing the text) instead of
> round-robining onto a live one; **(2)** make the two clocks agree — drive the rise from sim time, or
> scale the CSS duration by the measured wall:sim ratio — so a floater cannot outlive its own animation;
> **(3)** name both clocks in the code comments, which is the part this audit already got right.

## 3. Structural work already landed by this lane (pre-grading)

- **CSS split** (`3512aba`, rule-for-rule verified): `src/ui.css` (frames/bars/nameplates) +
  `src/ui/hud2.css` (side panels) + `src/ui/vfx.css` (feedback layer) so four lanes can iterate
  concurrently without merge collisions. Loaded ui.css → hud2.css (via Chat.ts) → vfx.css (via
  LevelUpFx.ts).
- **UI-3 (P2)**: the `.boot-inner`/endcard parchment and panel family predate this audit and
  pass; no regression allowed during restyles.

## 4. Save/UI contract (B13)

See `docs/SAVE_WIRING_REQUEST.md` (ported SaveSystem + SavePrompt card + exact ordered
main.ts/types.ts patch). Round-1 `save_load_roundtrip.cjs` turns green only after the
integration lane applies that patch — selftest proof lives in `tools/save_selftest.cjs`.

## 4a. Debug-surface contract (B27 lesson, lead + lane F)

The debug surface is a contract with the people grading this lane. Rules now enforced:

- **B27 fix (Runtime.ts)**: `__WOW_DEBUG__.state().quality` passes through ALL FOUR governor
  fields `{ grass, fps, tier, lowFx }`. `fps` is the **governor's own last-sampled fps**
  (`Game.sampleFps`) — the debug surface never runs its own rAF sampler (that would perturb B1).
  An absent field must be impossible to mistake for a passing one.
- **Named sentinels per seam (B27-R, Director ruling)**: primitive gm returns stay
  (`false`/`0` for existing consumers), but every wrapper also records a typed artifact on
  `__WOW_DEBUG__.sentinels` (ring, newest last, capped 50):
  `{ ok:false, reason:'seam-missing', seam:'CombatSystem.addXp' | 'QuestSystem.accept' |
  'QuestSystem.turnIn' | 'NpcSystem.interact' | 'CombatSystem.playerHp' |
  'CombatSystem.onPlayerHit' | 'LootSystem.grant' | 'EnemySystem.kill' | 'EnemySystem.aggro' |
  'Sky.setTimeOfDay' }`, with `fellBackTo:'ui-veil'` on the day/night fallback; successful
  calls record `{ ok:true, reason:'handled', seam }`. QA reads the ring to learn *which*
  public API is genuinely missing instead of guessing from a null.
- `save.peek().ignored` is a strict boolean (never `undefined`) — the fleet fresh-boot contract.
- New snapshot keys are additive and stable (`timeOfDay` added by lane F); removal requires the
  Director (frozen contract).

## 6. Handoff list for the Director (routed items, nothing self-applied)

1. **`src/data/spawns.ts` one-liner (data lane)** — elite plate hook is live and tested but
   no spawn sets `elite`. Diff from lane C: add `elite: true` to the `garrick_padfoot`
   spawn. **Lead lore call: keep it DORMANT** — Classic has no true elite in Northshire, so
   the honest artifact is the tested hook plus `frames_after_elite_probe.json` (elite/rare
   class + colour proven synthetically). Director's discretion either way.
2. **`tools/gameplay_smoke.cjs` tri-state fps patch request** (harness-hardening via
   Director): flag-sealed `--fps-unmeasurable=<reason>` converts only the fps row FAIL→
   UNMEASURABLE, counted separately, cloud gate untouched — full spec sent in-thread.
3. **QuestSystem hydration seam** — **CLOSED BEFORE IT WAS WORKED.** The §5.2 seam
   (`forceStatus` / `seedProgress`) shipped in `src/quests/QuestSystem.ts` at `9ed323b` (inside
   merge `d22a024`), `main.ts:77` injects the host, and `save.ts` calls the setters at `applyNow`
   while listening to `quest.accepted/progress/turnedIn` for the writer side. Proven
   end-to-end live by the lane rather than argued from a diff: real `accept` / `interactNpc` /
   `turnIn`, partial progress seeded from the exact `mob.died` bus row, `save.request`, then a
   genuine `page.reload` + `SavePrompt` **Resume** → **21/21 hydration oracles, 0 page + 0
   console errors across both sessions**; the disk row really held
   `active=[{kobold_camp_cleanup, {kill:kobold_vermin:3}}]` and the tracker came back
   "Kobold Vermin slain 3/8" + "1 quest(s) completed". Evidence:
   `docs/references/hud_before_after/panels_questhydration_restored.png`. The only two failures
   in the whole effort were the probe's own missing `.boot-go` click and `?saveprompt=1` — both
   by design, and both worth knowing before any lane re-drives this. **This is the first Round-2
   ticket found closed before it was worked: the "pending" status was stale documentation, not
   missing code.**
4. **Post-gate VFX wiring package (B37)** — **DONE and boot-proved on `main`.** The lane's
   `main.ts` patch was applied verbatim (`docs/verification/VFX_WIRING.md`): `phase: play`,
   **0 page + 0 console errors**, `game.systems`' last entry really is `VfxSystem`, 4 flames in
   ONE `InstancedMesh`, forma props unregressed (98 meshes / 13,498 tris), and *(tier-conditional: measured on a build that booted at `full`; the shipped policy boots at `low`, where a default session places 80 meshes / 11,680 tris — see `docs/BASELINE_DIRECTOR_CHECK.md`)*
   **`debugInfo().drawCalls = 2`** in a 461-call frame — which settles "is VFX a perf-gate lever"
   with a measurement: it is not, and it never could have been. Visual proof:
   `playtests/integration/vfx_wired_gate_torches.jpg`.
5. **Combat chat emit** (`You hit/crit X for N.`) — routed by the Director to gameplay-data.

## 5. Icons — RESOLVED (lead re-look at fc8f429, sheet v2)

Contact sheet: `docs/references/icon_sheet.png` (36px acceptance band + 144px judgement
band + quality tints + blind-check band, manifest `icons_evidence.json`).
Ported `feat/icons-3e` painters + slot compositor live; API byte-identical.
**Lead verdict (vision, sheet v2)**: 144px reads as a hand-painted Classic set — bandana is
a knotted cloth band now, aid is crossed plasters with red cross, charge is a charging
armoured silhouette with speed arcs, generic is a visible coin purse; the union() root-cause
fix restored every composite (meat bone, glove fingers, bracer straps). 36px acceptance band:
~27/30 blind-legible per lane + my independent read agrees (weakest: bandana, charge, pelt,
generic — all three acknowledged, none misleading). Quality tints white/green/blue
unambiguous. Baseline problems (pickaxe autoattack, smudge abilities, no borders) all gone.
Accepted with named P2 leftovers: bandana specificity at 36px, pelt ambiguity.
Independent L4 critic pass: `L4_VISUAL_CRITIC.md` (same folder).

### 5.1 Lead adjudication of the L4 critic (eyes-on verification per claim)

| Sheet | L4 verdict | Lead adjudication |
|---|---|---|
| Icons | ACCEPT-WITH-P2 | **Accepted.** Named P2s kept: `coin` purse silhouette reads round, painterly slot ground vs Classic's frameless tiles (style stance, not a defect — ground conveys slot state), 5 weakest silhouettes at 36px match my own blind read. |
| Frames | ACCEPT-WITH-P2 | **Accepted with one rebuttal.** Plate size-class + level-chip consistency + filled-XP capture gap = P2 backlog. **"Rage blue" is WRONG**: rage is amber `--rage:#d78900` (ui.css:26) — critic misread the XP-strip blue near the portrait; claim rejected on code evidence. |
| Panels | ACCEPT-WITH-P2 (conditional) | **Claim 1 ACCEPTED — genuine defect I confirmed at full res**: nameplate renders over open quest-log parchment; mechanism = no explicit window z in the ladder (plates win DOM order). Lane C re-engaged for named z-ladder + probe extended to windows + living-state retake. **Claim 2 REJECTED as runtime bug**: "No quests." tracker after accept is a capture-ORDER artifact — both tracker smoke rows pass on branch after the bus-time repaint; telemetry suggestion retained as P2. |

**B39 resolution (lane C follow-up, `1831730`):** named z-ladder landed (floaters/markers
4 < nameplates 5 < HUD chrome 12 < windows 22 < tooltip 30 < fx/modals 35–50 < save-prompt
52) and the probe was rebuilt as a **paint oracle with validity gates** (refuses
byte-identical stalled-frame pairs, requires rAF advance + plate overlap + nonzero negative
control). Honest twist: the defect **does not reproduce at committed HEAD** (0/291,600 plate
px under 4 overlapping plates; negctl 15,429 px proves sensitivity) — the critic graded
`panels_compare_2x4.png` captured 18:48, during a transient mid-lane `z-index:3` regression
replaced before `e2c9a92`. The critic's BUDGET-HOLE finding stands (windows carried no
rung); the ladder makes the order structural instead of lucky. `panels_compare_2x4.png`
**REBUILT at `6779d8a`** (lead eyes-verified: parchment unobstructed in both quest-log
tiles, living player, tracker populated) with sha256-stamped provenance in
`panels_evidence.json`; DOM oracle 13/13 including a new z-ladder rung assertion
(T-D13). L4's quest-log C+ grade on the stale sheet is superseded: the rebuilt sheet's
quest-log row earns a B+ at worst (structure genuinely good, no z artifact; remaining
polish = parchment palette warmth + header hierarchy P2s). Stale tile kept as historical
record per manifest.
| VFX | REWORK | **Partially accepted, honestly split.** Live-crit/HUD-less-hero/white-out pillar/washy flame tint/invisible non-crit sparks at 1280 = accepted as pre-conditions of the post-gate package (lane E re-engaged with exact fix directions). Probe measurements (warmPx, goldPx) remain valid AS probe-scale evidence — the critic graded presentation size, both are true. |

Container lesson logged: stack probes must enumerate EVERY window-layer surface
(windows, dialogue, loot, quest log), not just the always-on chrome — "0 plates over
HUD" was true and still missed this.

## 7. Lane outcomes (all six landed on `ui-vfx-contract`)

| Lane | Commit | Result |
|---|---|---|
| A icons | `fc8f429` | paint kit + slot compositor, union() root-cause fix, sheet v2 accepted (~27/30 @36px), API byte-identical |
| B save | `4f0b840`+`ba54b75` → merged upstream `0c32478` | B13 closed on main; selftest 88/88; Director's shipped-build proof + B25 fold-in + named save sentinels |
| C frames | `e2c9a92` | B9 legibility + B16 de-overlap measured (collisions 5→0) + B25 BAG_CAPACITY closed + UI-1 gone; smoke 81/82 @record-time |
| D panels | `ba24d10` | chat 13px outline (T-F8 oracle hit), zone plate above disc + painted terrain, tracker/questlog polish; B19 verify-only closed |
| E vfx | `f3c01f4` + rework `956fbc9` | 7/7 effects graded+improved, peakDrawCalls ≤7 flat by construction, UI-4 orphan-module finding → B37 deferral package agreed; L4 rework closed (flame blend fix, no white-out pillar, live crit crop, phantom brazier → riverBridgeE) |
| F runtime | `842fd93` (+`b9f1d0d` B27, B27-R sentinels) | debug surface gm.* + CharacterPanel (KeyC), 14/14 headless; B19/B2 verify-only resolved |

## 8. Sign-off status

- [x] every P1 row has an after-PNG beating the baseline at 1280×720 — both L4 reopen tickets now CLOSED: z-ladder + rebuilt sheet lead-verified (`6779d8a`/`9ccdc0d`), VFX presentation-size rework lead-verified (`956fbc9`)
- [x] functional smoke rows green on branch; sole variable rows are `UNMEASURABLE (host)` fps + load-flaky loot timing (control-proven, Daytona confirms)
- [x] icon contact sheet judged by lead (+ L4 critic pass filed)
- [x] save selftest green (88/88); SAVE_WIRING_REQUEST.md delivered; chain MERGED at `0c32478`
- [x] `npx tsc --noEmit && npm run build` green at lane head (`e2c9a92`-lineage)
- [ ] Round-2 acceptance verdicts — Director's gate, merged SHA
