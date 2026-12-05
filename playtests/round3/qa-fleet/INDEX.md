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
| P1-1 | `combat-feel-abilities` @ `66741b5` | Every damage / hit-taken / heal number disappears: 4 live `RT.floaters` call sites on main become 1 (`Enemy.ts:418`, the +N XP death floater) and the replacement `src/ui/combatText.ts` is a `does nothing` skeleton | [`docs/QA_ROUND3_REVIEWS/combat-feel-abilities-2026-12-06.md`](../../../docs/QA_ROUND3_REVIEWS/combat-feel-abilities-2026-12-06.md) | **HELD** by Director: sequence after `ccaf-numbers` lands a real `CombatText`. Gate on the lane head: (a) `git grep -n 'RT\.floaters\|CombatText\.' <head> -- src/` shows the four ported sites or floaters routed through `CombatText` with those sites intact, (b) a smoke assertion that a landed hit produces a visible number, (c) before/after still of a kobold hit showing numbers. |
| P1-2 | `art-forma-characters` @ `82dc498` | Two heads of headwear on every Defias: `gearForMob` sets `bandanaHood:true` for `defias_thug` **and** `garrick_padfoot` while `Enemy.ts` still passes `bandana` to `buildHuman`, so `builders/Human.ts:146-148` draws three procedural boxes (mask y1.60, crown wrap y1.73, tail y1.53) under the un-hidden Forma hood | [`docs/QA_ROUND3_REVIEWS/art-forma-characters-2026-12-06.md`](../../../docs/QA_ROUND3_REVIEWS/art-forma-characters-2026-12-06.md) | Open with owner. Their own kobold crown mount (`CharacterGear.ts:~91`) already shows the `hideOnLoad` fix. |

Measured field the fleet carries for P1-1: `floaters_seen` = max over a few counted rAF frames of
`document.querySelectorAll('#floaters > *').length` after a landed swing (renderer
`src/combat/FloatingText.ts`, host `#floaters`, children `.floater`, life 1.35 s).
Expected ≥ 1 on `origin/main`; `floaters_seen = 0` **is** the damage-feedback regression.

### Review flags I refuted rather than forwarded

| Flag | Why it does not hold |
|---|---|
| "`perf-abbey-lod` deletes shared `twoSided` helpers → must merge first" | `git grep -l twoSided origin/main -- src/` = 5 files, on the lane head = 6. Their src diff is `DrawBudget.ts` + `Dressing.ts` + `World.ts`: they drop their own *use* of `Kit.twoSided` for the oak canopy, not the helper. No merge-order obligation. Real gap is visual (single-sided canopy read from below), which is what I asked them for. |
| "`ui-hud-map-polish` head `7a51712` adds `src/world/landmarks/**`, colliding with the landmarks contract" | `git diff --name-only origin/main...ui-hud-map-polish -- src/` → `Hud.ts`, `settings.ts`, `tooltip.ts`. Scanning every branch for additions under `src/world/landmarks` returns nothing. |

## Wave log

| Wave | Date | Builds measured (sha) | Sandboxes | Result | Artifacts |
|---|---|---|---|---|---|
| _pending_ | | | | | |

## Videos

| Feature / lane | Build sha | Before | After | Video (size) | Contact sheet |
|---|---|---|---|---|---|
| _pending_ | | | | | |
