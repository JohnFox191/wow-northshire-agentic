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
| `*_after_*` shots (A/C/E, landing) | branch build at their lane commit SHA (named per lane report) | — |
| Round-2 VERDICTS | **merged SHA** (Director interim smoke wave) | post-`62167b0` |

## 1. HUD elements

| Element | Classic §8 target | Baseline grade | Findings (UI-n) | Owner | After |
|---|---|---|---|---|---|
| Player frame portrait ring | 64px circular portrait, gold filigree ring | **P2** | 54px portrait, plain double ring reads acceptable; face portrait is crude but legible. No click-to-cast behavior (P2, out of budget) | C | ⧖ |
| Player health/rage bars + text | green `#1f8a2e`, name strip small serif, bar text legible | **PASS** | 100/100 white text on green reads; rage amber ✓; Warrior class strip ✓ | C | ⧖ |
| Target frame name+level+classification+colour | name + `?? ` level prefix, grey-brown flange, hostile red | **P1** | Name + `?? ` badge + 111/120 red bar legible; **no classification line** (beast/humanoid…) and 11.5px name is small for B9 acceptance | C | ⧖ |
| Cast bar | purple text ≥ readable | **P1** | `.tf-cast .bar-text` 8.5px — below legibility floor at 720p | C | ⧖ |
| XP bar (segmented) | full-width 8-12px strip, royal-blue fill, `XP: n/m` FRIZ-outlined text, above action bars | **P2** | Segments + blue fill + `XP: 0/400` ✓; strip sits BELOW the action bar (Classic: flush above); text 10.5px OK | C | ⧖ |
| Action bars, hotkey labels + cooldown sweep | 2×10 36px slots, `1–6` labels, grey radial sweep, GCD flash | **P1** | Row-0 6 slots ✓ but: hotkey labels 9.5px (B9); cooldown = dark tint + number only, **no sweep**; row-1 empties render as black squares merging into the XP strip (reads as mush at a glance) | C+E | ⧖ |
| Minimap frame + N label + zone text | parchment disc, gold filigree bezel, letter N, +/− buttons, `Elwynn forest` | **P1** | Bezel ✓ +/− ✓ zone plate ✓; player arrow ✓; **letter N not visible** in either baseline shot; disc is satellite-green, not painted parchment (art P2); `+`/`−` sit half outside the 178px wrap (P2) | D | ⧖ |
| Buff/debuff row | 32px icons, duration bottom-right | **P1** | **UI-1**: at boot, with zero combat state, one stray green/red-cross buff icon sits under the minimap (looks like the First Aid bandage rendered as a permanent buff). Buff icons also 30px. | C (renders) / D (row CSS) | ⧖ |
| Quest tracker (right, under minimap) | gold "Quests", white objectives, green check+text | **P2** | Structure + colours match (audit_before_questtracker/questlog show `A Threat Within` + objective); 12px text with double-shadow is legible in PNG, borderline after JPEG compression — bump to 12.5–13px | D | ⧖ |
| Combat log formatting ("You crit for X") | Classic lines + channel colours, system red | **P2** | Lines present (mob shout italic tan, quest gold, system red ✓). Font 11.5px (B9: bump ~13px). Verify swing/crit sentence shape: `You hit X for N.` / `You crit X for N!` | D | ⧖ |
| Chat tabs / font / scrolling | ~30% width translucent, tabs, scroll | **PASS*** | All/General/Combat/Loot tabs + Say input ✓; auto-scroll to bottom needs explicit check (D to assert); *font size folded into row above | D | ⧖ |
| Loot window | brown-purple window, item quality colours | **ungraded (base)** | Not triggerable in lead baseline without a kill chain; D captures before/after around a real kill (gameplay-data fixed kill pacing B12 separately) | D | ⧖ |
| Bags (bag-bar 6 slots + bag pane B) | 6 slots bottom-right; pane B | **P1** | **B25 half (P1)**: Hud hardcodes 6 `.bag-slot` cells; `Loot.ts` truncates overflow silently while `loot.acquired` emits full count — HUD must render the count the loot system reports. Bag pane grid 62px cells fine. | C | ⧖ |
| Tooltip | `#20142a` fill, 1px gold border, ivory text | **PASS** | Palette matches T-F9 in existing captures; untouched by split | L | ✔ |
| Nameplates (mob name + level + hp tick) | red `#ff2e2e`, ~19m, level prefix | **P1 (B9/B16)** | Legible in lossless PNG but thin 11.5px — in the director's JPEG shots it smears; needs outline/backplate + de-overlap for stacked mobs + occlusion proof | C | ⧖ |
| NPC labels | readable, quest-giver highlighted | **P1 (B9)** | Same family as nameplates; questee bold ✓ in CSS | C | ⧖ |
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
Fix direction for lane E: despawn/replace old floaters on the NEXT damage event rather than
pure wall-clock expiry, and label the effect timings in code comments.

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

## 6. Sign-off status

- [ ] every P1 row has an after-PNG beating the director baseline shot at 1280×720
- [ ] T-F1..F9 green in `node tools/gameplay_smoke.cjs <lane preview>` + verifier build
- [ ] icon contact sheet judged by lead + L4 visual critic
- [ ] save selftest green; SAVE_WIRING_REQUEST.md sent to Director
- [ ] `npx tsc --noEmit && npm run build` green at lane head
