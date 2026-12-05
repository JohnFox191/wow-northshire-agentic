# L4 Independent Visual Critic — HUD / VFX / Icons Evidence Audit

**Critic:** L4 (independent, adversarial). **Date:** 2026-12-05.
**Method:** Every sheet was read at full resolution; native-resolution crops were re-sliced
(`icon_sheet.png` bands at 1:1 and point-filtered 3×; the contact sheet per-panel; the 2×4 sheet
per-panel and per-window; the four VFX shots at true 1280×720) and judged *as a player sees them at
1280×720 presentation size*, not at 400% pixel-peep. Calibrated against the repo's canonical refs:
`hud_minimap_classic.jpg`, `hud_experience_bar.jpg`, `hud_nameplates_original.png`,
`hud_nameplates_hostile.png`, `hud_quest_log.png` (note: that last one is a **WotLK-era** log —
Dalaran/Icecrown in the list — useful for parchment/window language, but *not* vanilla layout).
Lane self-reports (`lane_c_frames_evidence.json`, `vfx_evidence.json`) were read to catch claims
the imagery does not support.

**Ref inventory honesty note:** `docs/references/` contains **no canonical vanilla icon atlas** —
the only images carrying Classic item icons are `hud_quest_log.png` (WotLK icons) and the nameplate
level bubbles. Sheet 1 is therefore judged against general Classic hand-painted icon sensibility
plus those partial refs, and the sheet itself should not be allowed to define the target.

---

## Sheet 1 — `docs/references/icon_sheet.png`

### (a) What now reads clearly and is Classic-faithful
- The **144px judgement band is genuinely good painting**: clear massing, 3–4 tonal steps, one
  glint, warm rim on the top-left light direction. `shield_144` (heraldic blue board, gold rim,
  boss), `crate_144` (X-braced lid), `potion_144` (cork + fluid highlight), `scroll_144`,
  `barrel_144`, `hammer_144` are the set's A-team and would not embarrass themselves in a bag
  grid next to a wiki screenshot.
- The **36px acceptance band holds up** better than most procedural sets: at true bag-slot size I
  could identify ~24 of 30 keys unaided in the blind-check row. `hammer`, `hammer2h`, `crate`,
  `shield`, `pants`, `boots`, `gloves`, `cloak`, `potion`, `scroll`, `barrel`, `tunic`, `aid`
  (white quatrefoil + red cross) all read at 1:1.
- Quality tint rows at 64px are instantly ordered white < green < blue and never overpower the
  icon — correct Classic behavior (border communicates quality, the art doesn't change).
- `autoattack_144` (crossed swords + swing arc) and `rend_144` (three claw slashes) communicate
  their verb without labels. Good.

### (b) Defects visible at presentation size (what a player actually sees)
1. **`coin_36` / `coin_144` massing failure.** One large disc with two smaller discs peeking over
   the top reads as a **Mickey-Mouse / teddy-bear silhouette**, not "pile of gold." This is the
   single worst read in the set and it appears in the *acceptance* band too. `generic_144`
   (drawstring pouch with the same two-bump top) compounds the collision.
2. **Colored gradient backgrounds per tile.** Purple behind potion, blue behind cloak/pants, red
   behind rend/shout, teal behind aid. Classic item icons are cut-outs with no baked tile
   background; the colored plates make the grid read like a mobile-RPG inventory, and at 36px the
   background hue does more identification work than the object does. If a tile backing is wanted
   for the bag, it should be the *slot texture* (dark beveled), uniform across items.
3. **Mushy at 36px:** `bandana_36` is a red smear; `bracer_36` reads as a bag/cuirass;
   `charge_36` and `shout_144→36` are brown/red noise blobs (the running figure and the face
   collapse into texture); `staff_36` is a stick; `pelt_36`'s animal head is gone at slot size.
   These fail the sheet's own stated acceptance test more often than the caption admits.
4. **Quality border is a flat flush rectangle** (2px, square corners). Classic quality tint reads
   as part of the *slot's* beveled inset frame; the flat neon band sits on top of the art like a
   modern esports badge. Also, `#1eff00` (post-2.0 green) and `#40c0ff` (pre-1.12-era blue) are
   quality constants from **different eras** mixed in one system — for Classic-Era consistency pick
   one family (modern Classic era: green `#1eff00` / blue `#0070dd`).
5. `loot_36` and `generic_36` are near-identical brown-pouch blobs; a player cannot tell "loot
   node" from "junk item" at slot size.

### (c) Grades
| Category | Grade | Reason |
|---|---|---|
| 144px painting quality | **A−** | Real massing/tonal discipline; the top icons are legitimately Classic-flavored |
| 36px acceptance band | **B−** | ~80% identifiable blind, but coin/bandana/bracer/charge/shout fail at real slot size |
| Classic palette/material fidelity | **C+** | Colored per-tile backgrounds and flat quality borders are modern-game language, not Classic |
| Quality tint rows | **B** | Reads correctly at 64px; era-mixed hexes and flat rect styling |
| Evidence sheet honesty | **B** | Blind check is a genuinely good methodology; band labels hide that 5–6 keys fail it |

### (d) P2 polish (file/selector named where knowable)
- **P2-1:** Re-mass `coin` (painter in `src/ui/icons.ts`, coin painter) — a shallow *pile* of 3
  coins in a trapezoid, or one coin with a stamped face; kill the two top "ears."
- **P2-2:** Replace per-icon gradient tile backgrounds with a uniform slot backing (the bag/lane's
  slot CSS in `src/ui.css`, bag-slot class; icon painters stop drawing their own bg rect).
- **P2-3:** Quality border → inset bevel look: 1px inner dark + tinted 2px with slightly rounded
  inner corners; settle on one era's hex set and document it.
- **P2-4:** Re-silhouette `bandana` (knot + two trailing tails), `bracer` (cylinder + rivet row,
  distinctly narrower than belt), `charge`/`shout` (single-color figure, 2-step value, drop the
  motion-line confetti at 36px), differentiate `loot` (add coin glint peeking from the pouch).

**Verdict: ACCEPT-WITH-P2** — the painting lane earned acceptance of the system; the coin, the
colored tiles, and five mushy silhouettes go on the P2 list.

---

## Sheet 2 — `docs/references/hud_before_after/frames_contact_sheet_crops.png`

### (a) What now reads clearly and is Classic-faithful
- **The pile de-overlap is a real, dramatic fix.** The before camp is unreadable mush (plates
  printing on plates, a stray "6" floater landing inside a name). After: zero text-on-text
  collisions at the same mob density. That is the lane's headline claim and it survives
  inspection.
- **Target frame is now properly Classic:** portrait in a ring, level chip, red bar with numeric
  `39 / 65`, and the "Level 2 Humanoid" classification line — vanilla frames do carry the level +
  type line, and at 1280 this reads instantly.
- **Player frame (bottom pair) is the strongest panel in the game**: gold portrait ring, level
  badge bottom-right of the ring, name above bar, green HP with centered `100 / 100`, dark empty
  secondary bar under it. This is structurally exactly the vanilla player frame.
- **XP strip above the action bar** matches `hud_experience_bar.jpg`'s *empty* state surprisingly
  well: black segments with light dividers and centered `XP: 0/400`.
- NPC/cast label sizes went up and the targeted plate no longer double-prints "??".

### (b) Defects visible at presentation size
1. **The nameplate after-state is too big and too loud.** Plates are ~200px wide with 13px+ bold
   names and a salmon bar in a light outline. The canonical
   `hud_nameplates_original.png` / `hud_nameplates_hostile.png` plates are *thin, small, quiet*
   (~90px, dark beveled frame, ~5px bar). At 1280×720 with 9–10 kobolds, the after-camp is a wall
   of big red signage; ironically the **before** bars were closer to Classic proportion. The fix
   bought readability by abandoning the Classic size class.
2. **Level is a white digit prefixed to the name** on plain plates, but a **gold chip** on the
   selected plate — two inconsistent treatments. The reference shows level as a **gold bubble to
   the right of the bar**, always. Neither after-plate style matches.
3. **Plate↔mob association degrades in the pile.** The ladder/stack displacement lifts some plates
   well above their kobold's head; in the center cluster I cannot reliably pair plate→mob without
   tracking them frame-to-frame. Collisions went to zero, but anchoring paid for it. (Classic's
   name-value is that a plate is *always* pinned to its unit.)
4. **Screen-edge clipping:** right-edge plate reads "3 Kobold Worke" and the left plate is cut —
   Classic clamps plate width/position to the viewport.
5. **Selected-plate gold bar** is modern-UI shorthand (vanilla never re-colors hostile plates on
   select). Defensible as an affordance, but it introduces a gold-filled bar in a game where gold =
   friendly/quest, and it doesn't match the reference.
6. **Action bar after-state lost its warmth:** the before bar at least had a gold rounded frame;
   after, the slots are flat black squares with hairline gray borders and **white** hotkey digits.
   Classic action-bar slots are beveled stone/leather with **yellow** hotkeys. This is a fidelity
   regression dressed as a clarity win.
7. **Rage bar is blue.** In combat captures (`vfx_crit_after.png` "22", `vfx_impact_after.png`
   "17") the warrior's secondary resource fills **blue**; the chat itself says "Not enough Rage."
   Classic rage fills **orange-red**. Wrong resource color ships at presentation size.
8. **Evidence gap:** every capture is XP `0/400`. The XP strip's *filled* state (Classic blue
   segments) is never once proven on film by this lane.
9. Plates still ride at screen-edge-clipped sizes on distant mobs at the same fixed size as near
   ones — acceptable (Classic is fixed-size), but combined with defect 1 it amplifies the noise.

### (c) Grades
| Category | Grade | Reason |
|---|---|---|
| Nameplate pile de-overlap | **B+** | Collision fix is real and legible; size inflation + anchor drift cost the Classic character |
| Target frame | **A−** | Name/level/type/numeric bar all read correctly at 1280; genuinely vanilla-shaped |
| XP strip + action bar | **B−** | Empty-state matches the ref well; black-slot/white-hotkey styling is modern; filled state never proven |
| Player frame | **A−** | Correct vanilla anatomy, reads at a glance; only the blue rage fill mars it |
| Before/after methodology | **B** | Pair crops are the right idea; several crops center the *plate*, not the named widget ("target frame" crop shows a nameplate over the player's head) |

### (d) P2 polish (selector/file where knowable)
- **P2-1:** Shrink plate footprint ~35% (`.np` in `src/ui/Nameplates.ts` / plate CSS):
  ~120px bar, 11–12px name, 5–6px bar, dark beveled frame instead of white outline, deep red
  (`rgb(255,46,46)` name is oracle-locked — keep the *name* red, the *bar* should darken).
- **P2-2:** One level treatment: gold bubble right of the bar for all plates (replace both the
  white prefix digit and the gold left chip).
- **P2-3:** Cap ladder displacement (≤1 plate-height) and clamp plate rects inside the viewport so
  names never clip at x=0/1280.
- **P2-4:** Action bar: yellow hotkey digits, beveled slot frame (`.slot .keybind`, bar frame in
  `src/ui.css`), restore a warm bar frame.
- **P2-5:** Rage fill → orange-red (`#e26706`-family; secondary bar class in `src/ui/Hud.ts` /
  `hud2.css`). This one is closer to P1 for class flavor.
- **P2-6:** Capture one XP bar with fill (gm.grantXp already exists in `src/ui/Runtime.ts`) to
  prove the blue segment state.

**Verdict: ACCEPT-WITH-P2**

---

## Sheet 3 — `docs/references/hud_before_after/panels_compare_2x4.png`

### (a) What now reads clearly and is Classic-faithful
- The **whole-HUD composition works at 1280**: frame, minimap, tracker, chat, XP+bars, bags all
  simultaneously legible without fighting each other — the before columns were dimmer and softer.
- **Minimap after** is a proper Classic silhouette: circular disc, compass **N**, gold zoom buttons
  on the rim, gold-serif zone plaque, player arrow. Against `hud_minimap_classic.jpg` the bezel is
  gold rather than steel-blue, but the *shape grammar* is right.
- **Quest tracker after** nails the Classic hierarchy: gold small-caps "Quests", yellow quest
  title, white objective bullet — and the added outline/shadow makes it survive a bright grass
  backdrop where the before version dissolved.
- **Chat after** is closer to Classic than before was: translucent black, no wooden header, mob
  yell in yellow italics ("*Kobold Vermin: You no take candle!*" — correct flavor, correct
  color-coding), green quest-accept, red system lines.
- **Quest log** structure is faithful in the right places: dark left list column with the selected
  quest in yellow, parchment right panel, gold small-caps DESCRIPTION/PROGRESS/REWARDS headers,
  objective text, "You will receive: 40 XP." That's the reference's skeleton.

### (b) Defects visible at presentation size
1. **Z-ORDER FAIL, plain in the after column: a hostile nameplate ("2 Kobold Vermin", gold bar =
   you-are-targeted) renders *on top of the open quest log parchment*, mid-Description, and is
   present in both before and after columns.** A Classic window is fully opaque and always above
   world plates. The lane's `frames_after_stack_probe.json` only proves plates avoid
   *minimap/tracker/chat* — **the quest log window is not in that oracle**, and this sheet shows
   the failure explicitly. The later `frames_after_questlog_open.png` is a death-veil shot and
   cannot be used to disprove it.
2. **Quest tracker auto-track regression visible across the same branch build:** `vfx_crit_after`,
   `vfx_impact_after` and `vfx_levelup_toast_after` (later captures, same tree) all show
   "QUESTS / No quests." *after* the chat line "A Threat Within accepted." Vanilla auto-tracks a
   newly accepted quest. This sheet's row-2 after-panel tracked correctly, so it worked-then-broke
   (or breaks on the gm/combat path) — either way, shipped evidence contradicts the tracker panel
   being graded here.
3. **Zone plaque placement:** in this sheet the "ELWYNN FOREST" plate sits **below** the minimap
   disc; the canonical reference has it **above**. (Later captures moved it above — the sheet as
   submitted shows the wrong side, and reviewers of the sheet will learn the wrong layout.)
4. **Minimap red dots everywhere** — vanilla minimaps show **no enemy units**. The gold quest
   objective dot is correct; a field of red pins is a radar, not Classic.
5. Chat input row: the empty black box beside "Say:" (before) survives as a cramped black stub in
   after; Classic's chat dock has a full-width input line.
6. Sheet technicality: this PNG carries a 2× density header (physical 1400×1575, presentation
   700×394) — a judge reading it at presentation size sees every panel at half resolution, which
   systematically *flatters* the crispness claims. The 1280-full-res `panels_after_*.png` files
   are the honest view; the comparison sheet should be rebuilt with density stripped.

### (c) Grades
| Category | Grade | Reason |
|---|---|---|
| Minimap | **B** | Correct circular grammar and N/zoom/plaque; wrong plaque side (in this sheet), non-Classic enemy red dots |
| Quest tracker | **B** | Best-looking tracker yet, but later same-branch captures show it failing to auto-track the accepted quest |
| Chat | **B+** | Proper translucent-black Classic chat, correct class-color-coded lines; input stub |
| Quest log | **C+** | Genuinely nice parchment/window structure — undermined by a nameplate drawn on the parchment in the very column meant to prove it |
| Full-HUD composition | **B+** | Everything legible at once; before/after honesty compromised by the 2× density downscale |

### (d) P2 polish (selector/file where knowable)
- **P2-1 (highest):** Add the quest-log window to the plate-vs-panel occlusion test and to the
  runtime z-budget (`src/ui/Nameplates.ts` stack-probe list + `#quest-log` z-index in `src/ui.css`
  / `hud2.css`). Plates must never paint inside any opaque window rect, only translucent regions.
- **P2-2:** Auto-track on accept (tracker source in `src/ui/Hud.ts`, tracker section / QuestLog
  event wiring); add a telemetry assertion "accepted → tracker item count ≥1" so a "No quests."
  regression can't ride along with pretty crops.
- **P2-3:** Zone plaque above the disc, as the reference (`.minimap-zone-label` placement in
  `src/ui/Minimap.ts` / CSS). Already moved in later captures — re-shoot this sheet.
- **P2-4:** Minimap enemy pins: switch to vanilla-honest set (quest objectives + player), or
  restyle them as non-Classic "tactical overlay" consciously and say so in the lane report.
- **P2-5:** Rebuild `panels_compare_2x4.png` with `convert -strip` (density) so presentation size =
  physical size; graders shouldn't get a 700×394 soft thumbnail by accident.

**Verdict: ACCEPT-WITH-P2**, *conditional* — P2-1 is a visible shipping defect in the submitted
sheet and must be proven fixed before the tracker/window category can rise above C+.

---

## Sheet 4 — `vfx_crit_after.png` + `vfx_levelup_after.png` + `vfx_impact_after.png` + `vfx_flames_after.png`

### (a) What now reads clearly and is Classic-faithful
- **Level-up rising stars** (`vfx_levelup_after.png`): gold four-point stars ascending through the
  beam — that is *exactly* the Classic level-up particle, correctly scaled and spaced.
- **The level-up toast + chat line** (`vfx_levelup_toast_after.png`): "Level 3! The valley seems a
  little less daunting." in chat yellow is perfectly Classic in voice and color, and the HUD stays
  fully live around it — proving effects don't *inherently* hide the HUD.
- **Impact/crit spark sprites** (probe crops): the four-point white-gold star sprites themselves are
  a good match for Classic's impact sparkle.
- **Screen stability:** no HUD element flickers or reflows in any of the four shots; combat-state
  plates/frames stay coherent. The GL vfx lane didn't break the UI, which the before-era could not
  be trusted for.

### (b) Defects visible at presentation size
1. **`vfx_crit_after.png` shows no crit.** At 1280 there is no burst, no enlarged crit number,
   nothing readable — just a warm-pixel oracle count (`warmPx=853`) and a pointer to the synthetic
   probe. The lane's own manifest admits "the crit live crop reads clean" and that "vision governs"
   — yet the vision verdict here is *fail*: the in-game crit moment was never captured on film.
   Evidence does not demonstrate the feature.
2. **`vfx_levelup_after.png` has no HUD at all** — player frame, minimap, chat, action bar are all
   absent from the level-up hero shot, while the toast variant shows a full HUD. Either the level-up
   sequence hides the HUD (bug) or the capture path hides it (invalid evidence). For a *HUD/VFX
   contract* sheet this is a headline miss.
3. **The level-up pillar is a screen-consuming blowout.** ~1/3 of frame width, core bricks blown to
   pure white, a hard vertical beam edge cutting the room in half, top of beam sawn off at the
   viewport. Classic's is a modest column of light *on the character*. The `vfx_probe_pillar.png`
   explains why: it's a translucent yellow **tube** with visible hard cylinder edges and an
   octagonal floor disc with a bright ring rim — reads as glowing plastic, not light.
4. **Flames read as white candle-drip grains, not fire.** In `vfx_probe_torches.png` the billboards
   are blown-out white teardrops and **one of five test pillars has no flame at all**; in-game, the
   torch head shows a dark blob plus a hazy warm glow, no legible flame shape at 1280. The
   `warmPx=1208` oracle passes while the actual color story (orange-amber flame core, cooler tips,
   visible flicker silhouette) is missing.
5. **Hit sparks are presentation-invisible.** In `vfx_impact_after.png` the "impact" is a few
   pixel-scale sparkles on the *player's torso* (the target is occluded behind the player, so the
   effect is anchored to the wrong body from the camera's view) and there is no floating combat
   number readable anywhere — Classic melee feedback (spark on the target's chest + white number)
   has no legible equivalent at this size.
6. **Level/frame state inconsistency:** toast says **Level 3**, player-frame badge says **1**, XP
   strip reads **0/400** (the level-1 threshold) in the same frame. If that's `gm.grantXp` misuse,
   it's invalid evidence; if the frame genuinely doesn't refresh on level, it's a live bug. Either
   way the lane graded it silently.

### (c) Grades
| Category | Grade | Reason |
|---|---|---|
| Crit burst | **D+** | Beautiful probe stars; zero live-game evidence the burst ever reads at 1280 |
| Level-up pillar | **C−** | Correct star particles, wrong everything else: no HUD, screen-wide blowout, hard tube edges, octagon floor decal |
| Impact sparks | **C−** | Sprite is right, scale/anchor are wrong; invisible at presentation, no damage numbers |
| Flipbook flames | **C** | Warm-glow oracle passes; visually reads as white grains/none, one test pillar flameless |
| Evidence integrity | **D** | The manifest's own "vision verdict governs" promise is contradicted by 3 of 4 shipped shots |

### (d) P2 polish (file/selector where knowable)
- **P2-1:** Re-shoot crit with a burst-visible frame (slow the effect's wall-life for capture or
  burst on a *visible* target; `src/vfx/` crit burst module; add a screenshot-on-event hook in the
  probe harness). Also render crit numbers as large yellow floaters — currently the crit has no
  numeric identity at all.
- **P2-2:** Level-up pillar: clamp core opacity to stop the white blowout, feather the cylinder
  edges in the shader/texture (`vfx_probe_pillar.png` "FINAL gold-core pillar texture" is not
  final), shrink the floor pool and dissolve its octagonal rim.
- **P2-3:** Fix the HUD-hidden condition during level-up capture (VfxSystem must not touch
  `#ui-root`; if it's a capture artifact, re-shoot with HUD on).
- **P2-4:** Flames: re-grade the flipbook palette (amber core `#ffae3b` → tip `#ffd97a`, alpha
  falloff instead of additive blowout) and enforce a minimum world-space size so a torch flame is
  ≥12px tall at 1280; find the missing-flame pillar (billboard not spawned? occluded?).
- **P2-5:** Impact sparks: 2× scale, anchor to the *target's* chest/head position, and wire a white
  floating combat number — vanilla's most legible melee feedback and currently absent.
- **P2-6:** Make the level-up evidence internally consistent (frame badge + XP threshold must match
  the announced level; `gm.grantXp` path should run through the same frame refresh as kills).

**Verdict: REWORK** — the particle craft (stars, sparkles, toast voice) shows the lane can hit
Classic; but at presentation size, crit is uncaptured, level-up has no HUD and blows out the
screen, flames read as candle wax, and impact is invisible. The visual evidence does not yet prove
the contract.

---

## Cross-sheet notes for the orchestrator (things every lane's grading passed quietly)

1. **Oracle-vs-eye drift.** Three of four sheets lean on `warmPx=`-style pixel counts that pass
   while the eye sees nothing (crit, flames, impact). `vfx_evidence.json` even states "vision
   verdict governs" — then ships shots where vision fails. A vision-check should gate future
   manifests.
2. **Z-budget is incomplete:** quest log / any opaque window is outside the plate-avoidance oracle.
   One crop in the submitted 2×4 sheet already proves the failure.
3. **Tracker auto-track** contradicts itself between sheets of the same tree (works in panels row 2,
   shows "No quests." after accepted in three later captures). Needs a telemetry assertion, not a
   screenshot.
4. **Resource color flavor:** blue rage on a Warrior is the kind of detail players forgive in
   geometry but never in a HUD; fix alongside the yellow hotkey digits.
5. **Evidence hygiene:** keep XP above 0 in at least one capture, keep the HUD on during
   cinematic VFX, strip image density headers from comparison sheets.

## Final verdicts

| Sheet | Verdict |
|---|---|
| `icon_sheet.png` | **ACCEPT-WITH-P2** |
| `frames_contact_sheet_crops.png` | **ACCEPT-WITH-P2** |
| `panels_compare_2x4.png` | **ACCEPT-WITH-P2** (conditional on the quest-log z-order proof) |
| `vfx_crit/levelup/impact/flames_after.png` | **REWORK** |
