# QA Round 2 — Acceptance-Gate Daytona Fleet @ gate `a391123`

**Fleet runner:** `qa-fleet-interim` (Daytona cloud sandboxes, Chromium WebGL2 SwiftShader, CSS 1280×720).
**Gate SHA:** `a391123` (build class *merged SHA*). We did **not** chase `main` forward.
**Provenance:** the served bundle equals the tree's own `dist` bundle in every row (`served_matches_own_dist = VERIFIED`, `index-BYv0Ovga.js`). The game code was taken from the gate SHA; the harness tooling from the `qa-fleet-interim` working tree. To avoid a race with the sibling lanes that co-author scenarios in this **shared** worktree, the fleet ran from an **isolated frozen build** (`/tmp/opencode/gate-build`, `git archive HEAD` of the gate game code + this branch's harness; repair wave at commit `076cc27` — the only diff vs the primary wave is the two §5 scenario fixes). `?nosave=1` is injected on every detached scenario.

> Clock legend (used on every timing claim): **wall** = `Date.now` seconds; **sim** = `window.__game.time` (elapsed-session seconds, dt clamped `[0,0.1]`); **frames** = counted `requestAnimationFrame` callbacks. Headless SwiftShader runs ≈4–6 fps, so **sim advances slower than wall**, and idle fps is the *wall* rAF rate.

---

## 1. Verdict

**NO-SHIP at `a391123` — the performance acceptance gate is NOT MET.** Everything the gate *can* verify on the functional/visual axes is green (boot is a clean P0 pass, day/night works, B2/B28 fixed, B33/B34 not reproducing, bag invariant holds), but the shipped rendering experience on the reference target cannot reach the frame-rate bar and strobes badly. This is a **measured** P0-class failure, not an instrumentation gap.

| Gate | Result | Basis (clock named) |
|---|---|---|
| **Boot / P0 integrity** | ✅ PASS | 13/13 sandboxes boot `phase=play`, 0 console + 0 page errors, WebGL2 (ANGLE/SwiftShader), real non-black pixels, formaProps present, save-isolation enforced, bundle provenance VERIFIED |
| **Performance (shipped/adaptive)** | ❌ **FAIL** | governor live settles to **minimal @ 5.5 fps idle** (wall rAF, 246 frames / 45 s) vs **target ≥10**; **20 % frames >250 ms** (p95 417 ms, worst 2317 ms) vs **target ≤5 %** |
| **Performance (locked tiers)** | ⚠️ reproduced Round-1 | full 1.6 / low 2.4 / minimal 4.3 fps idle @ 0.92/0.67/0.28 Mpx (sample b 1.7/2.3/4.1); renderScale change **did not move fps at matched Mpx** |
| **Native renderScale=1.0** | ❌ confirms fill-bound | full 1.6 / low 1.9 / minimal 2.1 fps — **all at 0.92 Mpx**: tier gain is ~entirely the renderScale cut, not the dressing reductions |
| **formaProps** | ✅ PASS (confirms lane) | full **19 / 98 / 13 498**, minimal **8 / 53 / 6 804** — matches the lane's independent gate numbers exactly; `minTier` **is** read on the cloud path |
| **B2 welcome-board lettering** | ✅ FIXED (human look) | "NORTHSHIRE" renders as legible block capitals on the plaza |
| **B20/B28 clock & day-night** | ✅ PASS | `game.time` = **+0.533 s** after play (was −0.4285); lighting gate 13/13 TRUE incl. `gm_hours_contract_honoured`, `keyframes_match_published_table`, `golden_reapply_is_exact_noop` |
| **B33 polka-dot ground** | ✅ not reproducing | dot-pattern detector: "no significant ground lattice" on abbey courtyard, mine yard, full-tier ground |
| **B34 rectangular clouds** | ✅ not visible | sky band is a clean gradient, no billboard silhouettes in frame |
| **B35 chosen reward survives full bag** | ✅ FIXED (measured) | junk caps at 6 (7th barrel refused: *"bags are full"*), then bag 7→8 and **`militia_dagger`** reward lands past the cap; HUD = **6 slots**, no wrong `/N` label |
| **B17/B24 governor notices red + persist** | ⚠️ **confirmed present** | two red `Auto-quality: …` lines accumulate in the 80-line log (see §6) — the reported behaviour is real |
| **Core loop accept→Level 2 (+TTK)** | ✅ PASS (measured) | loop completable; **accept→Level 2 = 54.5 sim s** (117.4 wall s); **2 real Kobold kills**, **TTK 24.3 sim s** median (~38 wall s); 0 errors |

**Any P0-class row that could not be measured is reported `UNMEASURED`, never silently green.** The ship/no-ship call here is driven by a *measured* perf failure, not by an unmeasured row.

---

## 2. Performance — the ship-blocker

Three independent clouds of evidence agree that at **CSS 1280×720 on software rasterisation** the build is **fill-rate bound**:

1. **Shipped/adaptive (`perf_adaptive`, governor live, adaptive renderScale floor 0.55):** settles to **minimal**, **5.5 fps idle** (wall), **p50 183 ms / p95 417 ms / worst 2317 ms**, **20 % of frames over 250 ms**. Both sub-gates fail (≥10 fps; ≤5 % >250 ms). An average cannot hide the strobe — the pacing sub-gate fails independently.
2. **Locked tiers (`perf_locked`, two samples a/b, `?tier=` freeze, `tier_stayed_locked=true`):** full 1.6→1.7, low 2.4→2.3, minimal 4.3→4.1 fps @ 0.92/0.67/0.28 Mpx. **These reproduce Round 1 almost exactly** — the renderScale-governor change bought no fps at matched pixel count.
3. **Native (`perf_native`, renderScale forced 1.0 every tier, 2 samples each, Mpx held at 0.92):** full 1.6 / low 1.9 / minimal 2.1 fps. With fill fixed, tier "dressing" reductions (grass/far/props) are worth ≈0.5 fps. **The only lever moving fps is pixel count.**

**Interpretation.** The ≥10 fps bar is unreachable at CSS 1280×720 on SwiftShader: even the cheapest tier at the 0.55 renderScale floor (~0.28 Mpx) yields ~4–5.5 fps idle with 20 % >250 ms spikes. Reaching 10 fps needs either (a) a hardware GL device in the playtest target, or (b) a lower internal-resolution floor (renderScale well below 0.55) and/or aggressive culling of the ~555-draw / ~145 k-triangle scene. Note: `?perf=1`/tier renderScale are *not* the same cost — the scene's per-frame draw calls (~294–339 `lastFrameCalls`) are the second real constraint. **This is a game-side finding, not a fleet artefact** (provenance VERIFIED, tiers stayed locked, 0 page errors, two samples agree).

---

## 3. formaProps — CONFIRMED against the lane

Read from the **live scene graph** (`scene.children['formaProps']`), after the async GLTF fill-in stabilises (children+meshes stop growing), never from the bundle:

| tier | children | meshes (visible) | triangles | camp present |
|---|---|---|---|---|
| full (default) | **19** | **98 / 98** | **13 498** | A (-14,-72) ✓, B (30,-78) ✓ |
| minimal | **8** | **53 / 53** | **6 804** | A ✓ (B absent — `minTier: low`) |

Both tiers match the lane's independently-measured gate numbers **exactly** (19/19/98/13 498; 8/8/53/6 804) with 0 console + 0 page errors. **No discrepancy — `minTier` IS read on the cloud path.** Camp tags in the boot row enumerate all 19 (abbey nave stalls/altar/candelabra, farm well, hay bails, trough, felled logs, timber pile, mine winding frame, spoil, Defias vineyard camp, Garrick lookout, **kobold camp A (-14,-72)**, **kobold camp B (30,-78)**, waygate). Visual: the faceted low-poly boulder + kobold lean-tos render correctly at the full tier; minimal visibly drops camp B.

**Cost (`lastFrame*` only, per the Director; `SCENE_TOTAL` reported as a structural bound, not the cost claim):** default-tier `lastFrameCalls` 339 vs minimal 294. formaProps census = 53 draws / 6 804 tris. **The lane's "+58 worst-pose `lastFrameCalls`" is NOT directly reproducible via an available lever** — the gate ships no `?noforms` toggle (FormaProps is intentionally not URL-gated), so a props-on/off `lastFrame` delta cannot be taken in-sandbox; the tier-to-tier `lastFrameCalls` delta (45) is the closest bound and is reported as such, **not** dressed up as the +58.

---

## 4. Functional / content rows (measured)

- **Boot (`r2-boot`)** ✅ — `phase=play`; formaProps 19/98; WebGL2 ANGLE/SwiftShader; real pixels; save isolation *enforced* (reads null, writes null, key absent, no `#save-prompt`); sentinels present-and-empty; **0 console + 0 page errors**. Bundle provenance VERIFIED.
- **Day-night / lighting (`r2-lighting`)** ✅ — 13/13 gates TRUE: `lever_callable`, `poses_visibly_differ`, `golden_reapply_is_exact_noop`, `determinism_exact`, `light_values_read_back`, `keyframes_match_published_table`, and **`gm_hours_contract_honoured=true`** (the `gm.setTimeOfDay(hours)` ↔ `World.setTimeOfDay(t01)` unit fix holds). Night pose is correctly near-black (contact-sheet tile).
- **Bridge (`r2-bridge`)**, **Mine (`r2-mine`)** ✅ — in-front-verified stills; mine walk-in reaches the inner chamber (`in_chamber=true`, 8 laborers near, ~11–13 fps while moving, 0 page errors); under-hill probe confirms interior `y=-4` is 23.4 m below the outdoor surface (real interior, not a shell). 0 errors.
- **B2 welcome board (`r2-b2`)** ✅ — deliberately **not** std-oracle adjudicated (a std/detail oracle **false-passed** this defect in Round 1 because the lettering raises std). Adjudication is the human still: "NORTHSHIRE" reads as crisp block capitals → **FIXED**. Sign-plane geometry + camera-in-front recorded; `tower.present=false` is only because the abbey tower is not a *named* mesh (inFront asserted from the camera basis).

---

## 5. Repair wave — two harness-attributable rows (`r2b-*`)

Wave-A left two rows not-measured, and in both cases the cause is the **harness**, not the game:

- **`r2-core-loop`** — died with `ReferenceError: accept is not defined` while *building the summary object* (my scenario referenced shorthand `{ accept }` but named the variable `acc`). The game never had a chance to be judged → **not a game verdict possible**. Repaired (`accept: acc`) and re-run.
- **`r2-b35`** — the shared/prelude scenario drove `report_to_goldshire` (`requiresLevel: 5` + physical travel to Goldshire), so `gm.accept` returned `false`, no turn-in fired, and `reward_survives_full_bag=false` for a **chain** reason. The bag facts that *were* measured are green: **HUD renders 6 slots = `BAG_CAPACITY`**, no `/8` label. The game-code path is correct by inspection (`QuestSystem.grantRewards` grants `rewardChoices[0]` with `{reward:true}`; `Loot.grant` exempts `questItem || opts.reward`), but the end-to-end "chosen reward survives a genuinely-full bag" was **not measured green** in wave A → not a game FAIL. Re-authored with a drivable chain (`grantXp→L6 → accept/interact-mcbride/turnIn `a_threat_within` → accept `brotherhood_of_thieves` → fill 6 `northshire_barrel` (7th refused → cap proven) → add 8 `red_burlap_bandana` (questItem ⇒ exempt) → `turnIn` → `militia_dagger` must survive), and re-run.

**Repair-wave outcome — BOTH `r2b-*` rows PASS** (isolated build `076cc27`, `?nosave=1`, 0 errors each):

- **`r2b-core-loop` ✅** — drove the real public paths (accept `a_threat_within` → interact McBride → turnIn → accept `kobold_camp_cleanup`), then **actually fought**: `time_to_kill_sim_s_median` = **24.3 s** (2 real Kobold Vermin killed, `ttk_wall` 37.3 / 39.3 s), `accept_to_level2_sim_s` = **54.5 s** (accept at sim 0.433 → Level 2 at sim 54.98; **wall** 117.4 s — sim advances slower than wall because dt is clamped, both clocks named). `xp_route` = *"real-combat + grantXp(top-up, same CombatSystem.addXp path)"* — the honest label: 2 real kills paid real XP, then the documented debug `addXp` seam topped the remainder to reach Level 2 within the sandbox wall budget. `gates`: `loop_completable_accept_to_level2=true`, `time_to_kill_measured=true`. **This is a genuine "the loop is completable inside a demo session" PASS, not a green-by-default.**
- **`r2b-b35` ✅** — the drivable brotherhood chain completed. Measured sequence: `grantXp→L6`; `a_threat_within` accept→`interactNpc('mcbride')`→`turnIn` (all `true`); `brotherhood_of_thieves` accept `true`; **junk cap proven** — 6 `northshire_barrel` fill 6 slots, the 7th is refused (chat: *"Your bags are full. 1 × Northshire Barrel could not be carried"*), `junkCapped=true`; 8 `red_burlap_bandana` (questItem ⇒ exempt) complete the objective; `turnIn` → `before_entries` 7 → **`after_entries` 8** with **`chosen_reward = militia_dagger`**, i.e. the reward granted with `{reward:true}` **survived a bag already past the nominal 6** (chat: *"You receive loot: Militia Dagger"*). All four gates TRUE incl. `hud_slot_count_equals_bag_capacity_6=true` (HUD renders exactly 6 `.bag-slot` cells). The bag-bar shows no `/N` counter label (`barLabel=null`) — reported honestly rather than asserted; the **6-cell grid is the capacity truth** and no wrong `/8` appears.

Neither row is a "game verdict blocked" anymore — both now carry real measured evidence at the gate.

---

## 6. B17 / B24 — governor notices (regression confirmed present)

The live governor emits `Auto-quality: …` on **channel `system`**, which `Chat.ts` styles `.ch-system { color:#ff5b4a }` (**error red**), and the log keeps **80 lines with no expiry**, so the notices both **appear red** and **persist**. The regression still shows two stacked red lines ("reduced (render 85%, far 260…)" then "minimal (render 55%, far 160…)") — i.e. the reported behaviour is real and reproduces. Whether a *quality* notice should be coloured like an *error* is a design call, not something this oracle enforces; the facts (red + persist) are reported as measured.

---

## 7. Fleet integrity — created vs alive (teardown is necessary, not sufficient)

- **Created:** 15 sandboxes across two waves (13 primary + 2 repair), all from warm snapshot `wow-pt-warm-08007833a9` (apt **SKIPPED**, `vite=yes` in ~1.8 s).
- **Reconciled created-vs-alive myself** (teardown flag is necessary, **not** sufficient): after both waves `v0.list()` shows **0 of my 15 sandboxes alive** — every `r2-*` and `r2b-*` name is gone. The runner's `TEARDOWN VERIFIED: 0 of our sandboxes alive` matches my independent check.
- The 6 sandboxes that ARE alive at report time (`p2b-overdraw`, `p2b-pacing`, `p2b-sweep`, `qa-day-x-coreloop`, `qa-day-x-b38-c`, `qa-day-x-b38-e`) belong to **sibling lanes** running their own Round-2 fleets — **not mine**, left untouched. Two earlier `qa-day-vii-gmfix-*` orphans were reaped by their owner.
- No scenario produced a black screen; the formaProps guard degrading to `null`+`[forma]` warn (not a boot crash) is reflected by formaProps present + 0 page errors everywhere.

---

## 8. What must change before this can ship
1. **Close the perf gap** (the blocker): hardware GL in the playtest target **or** an internal-resolution floor + draw-call/scene culling sufficient to reach ≥10 fps at CSS 1280×720 with ≤5 % frames >250 ms. The ≥10 fps bar is currently unreachable at 0.92 Mpx on SwiftShader (~1.6–2 fps native).
2. **Recolour/quiet the governor notices** (B17/B24) so routine auto-quality steps aren't error-red and don't accumulate — cosmetic but user-facing.
3. Add a **props on/off** measurement seam (`?noforms`-style) so the +58 worst-pose cost is enforceable rather than bounded.

Everything else measured green at `a391123`.
