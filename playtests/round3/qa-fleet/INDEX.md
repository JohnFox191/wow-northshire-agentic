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
The lane fix ports the fix as a depth-ordered candidate pass with self last, a body-size corpse
volume, travel-based press classification, no silent exits in the corpse path, `E` looting the
selected corpse, and a gold glimmer over loitable corpses in range. New sweep target: 15/15 with 0
silent on `2733e37`, plus the empty and out-of-range messages actually appearing.

### Review flags I refuted rather than forwarded

| Flag | Why it does not hold |
|---|---|
| "`perf-abbey-lod` deletes shared `twoSided` helpers → must merge first" | `git grep -l twoSided origin/main -- src/` = 5 files, on the lane head = 6. Their src diff is `DrawBudget.ts` + `Dressing.ts` + `World.ts`: they drop their own *use* of `Kit.twoSided` for the oak canopy, not the helper. No merge-order obligation. Real gap is visual (single-sided canopy read from below), which is what I asked them for. |
| "`ui-hud-map-polish` head `7a51712` adds `src/world/landmarks/**`, colliding with the landmarks contract" | `git diff --name-only origin/main...ui-hud-map-polish -- src/` → `Hud.ts`, `settings.ts`, `tooltip.ts`. Scanning every branch for additions under `src/world/landmarks` returns nothing. |

## Wave log

| Wave | Date | Builds measured (sha) | Sandboxes | Result | Artifacts |
|---|---|---|---|---|---|
| `fps wave_a..wave_g` | 2026-12-05/06 | `aa2bf95`, `0bb2929`, `16bbb15` + every Round-3 lane tip with commits at pin time (13 builds) | 23 (all `served_assert.match`, verified 1+9+5+1+2+2+3) | **0 of 16 scored adaptive rows clear ≥10 fps.** Best `perf-abbey-lod@ae30937` 6.6 fps / 0% >250 ms; worst `fix-loot-quests-mine@58cec99` 4.8 fps **and** 8.9% >250 ms (only row failing both); native `renderScale=1.0` 1.3–2.2 fps, ~100% >250 ms, published unsoftened | [`fps/TABLE.md`](fps/TABLE.md) (54 rows), [`fps/REPORT.md`](fps/REPORT.md), [`fps/ATTRIBUTION.md`](fps/ATTRIBUTION.md) |

## Videos

| Feature / lane | Build sha | Before | After | Video (size) | Contact sheet |
|---|---|---|---|---|---|
| _pending_ | | | | | |
