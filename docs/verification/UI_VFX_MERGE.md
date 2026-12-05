# ui-vfx-contract merged — verified, and two false alarms from my own probe

**Merge:** `ui-vfx-contract` @ `98d077f` (19 commits, 13 files under `src/`, **+2,508 / −424**; 117 docs files)
into `main`. **Zero conflicts**, automatic merge, no manual resolution. `tsc --noEmit` = **0**; `vite build`
green; shipped bundle `dist/assets/index-BJxDjZbG.js` **964.32 kB** (from 935.86 kB — the HUD frames, panels,
icons and graded effect code). Clock irrelevant: nothing below measures a frame rate, so the local host is
admissible.

## What I verified against the shipped bundle, not the branch

| check | result |
|---|---|
| Boot integrity | ✅ `phase: play`, WebGL2 `ANGLE … SwiftShader`, **0 page + 0 console errors**, `hp: 100` |
| Tier override | ✅ `?tier=full` / `?tier=minimal` both honoured (`state().quality.tier` reads back what was asked) |
| **Forma props, no regression** | ✅ **full = 19 children / 98 meshes / 13,498 tris**; **minimal = 8 / 53 / 6,804** — *byte-identical to the gate-build numbers the fleet measured*, so `minTier` tier gating still works after the merge |
| **B39 z-ladder, under paint** | ✅ **PASS** — quest log open with a visible nameplate: **1 plate rect intersects the window rect, 0 plates painted over it** (`document.elementFromPoint` at each plate centre, i.e. what the compositor actually put on top, not what a stylesheet implies) |
| Evidence still | `playtests/integration/ui_vfx_questlog_over_plates.jpg` |

## Two false alarms, both mine, recorded because they are the recurring failure

1. **Wrong scene root.** My first probe traversed `game.world.scene` for the `formaProps` group, found the
   dressing `props` group instead (12 / 12 / 6,656), and reported **`formaProps: FAIL` — props missing from the
   merged build**. That is a P0-shaped accusation and it was wrong: `src/main.ts:91` is intact
   (`const formaProps = buildFormaProps(game); if (formaProps) game.scene.add(formaProps);`) and the group is
   added to **`game.scene`**, which is **not the same object as `game.world.scene`** (`scene === world.scene` is
   `false`). This is the fourth instance today of *"two rigs disagree, one used the wrong handle"* — and the
   reason a probe must name the handle it reads, not just the field.
2. **Reading state without driving frames** (documented in `GAME-KEY1.md`): on a 3–5 fps host a frame is
   200–300 ms, so an immediate read observes the pre-input frame.

Had I trusted either reading, I would have filed a props regression and a keybind regression that do not exist.
Both instruments were fixed and re-run; the build was never in question.

## Still open after this merge

- **Post-gate item 1, B37: `VfxSystem` is not wired.** `src/main.ts:70` still carries only the comment pointing
  at `src/vfx/NOTES_INTEGRATION.md`; the seven effects are graded and reviewed but unreferenced by the boot
  path. That stays a separate commit with its own boot proof — the flame-block-after-`game.start()` ordering is
  exactly the seam that once produced a black screen with `tsc` 0 and a green build, so a merge that bundles it
  with 2,500 lines of unrelated UI would be unauditable if it broke.
- **Item 5 (`Hud` `BAG_CAPACITY`) and the rest of the lane's handoff list** (`docs/HUD_VFX_AUDIT.md` §6): quest
  hydration seam, elite-spawn data one-liner (recommend dormant), the tri-state smoke-fps request.

---

### Provenance and re-coverage (Director)

Re-checked **today on the current shipped bundle `index-CL1HlZJF.js`**: boot `phase: play`, **0 page + 0 console
errors**, forma props unregressed (**98 meshes / 13,498 tris / 19 children**, hit confirmed on `game.scene`), and
**B39 still PASS under paint** — `platesPaintedOverWindow: 0` via `elementFromPoint`, i.e. what the compositor
actually puts on top rather than what a stylesheet implies. The merge's acceptance therefore does not rest on the
pre-`gm.keys()` bundle it was written against; it reproduces on the artifact we would ship.
