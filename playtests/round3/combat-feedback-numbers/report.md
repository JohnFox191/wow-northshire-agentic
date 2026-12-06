# Combat feedback numbers — floating-number layer (round 3)

Lane: `combat-feel-abilities` · child: `combat-feedback-numbers` · branch `ccaf-numbers`
Head under test: **`7e3ed7f`** · asserted bundle: **`index-Bx2VpIDQ.js`** (`__northshire.build == "7e3ed7f"`,
asserted out of the served HTML on the host; the Daytona sandbox build reports `"unknown"` because
`git archive` carries no `.git`, so build identity is asserted by the bundle hash + the host build).

Owns `src/ui/combatText.ts` (the FeelHost-driven layer) + `src/combat/FloatingText.ts` (the pooled DOM
renderer) + one append-hunk at the end of `src/ui.css`. It is the **only** writer of floating combat
text: `git grep -n RT.floaters -- src/` returns only `combatText.ts` spawn sites and `FloatingText`'s
own `RT.floaters = this` registration — zero spawn sites in `Enemy.ts` / `Combat.ts`.

## What the layer draws (all from existing bus events — no new event names, no fabricated numbers)

| kind | trigger (existing event) | look |
|------|--------------------------|------|
| `player`  | `combat.hit` (non-crit)        | cream, font-size scaled to the value (a 4 ≠ a 40); plain swings + DoT ticks **batch** per target into one rising number per ~0.55 SIM s |
| `crit`    | `combat.hit` crit              | bigger, gold, a scale punch + tilt + a faint `!` |
| `overkill`| `combat.hit` where amount > HP-before-hit | heaviest amber, biggest, `!!` — a genuine category off the pre-hit HP `Enemy` measures |
| `taken`   | `combat.playerHit`             | red, on the hero's live head |
| `heal`    | `player.healed` (amount actually absorbed) | green `+N`, drifts slower |
| `xp`      | `mob.died` (pos+kind) paired with the `xp.gained` `addXp` emits a line later | `+N XP` over the corpse, exactly main's look |

`xp.gained` / `mob.died` order is what the lane's port relies on: `Enemy.kill` now emits `mob.died`
**before** `addXp`, so the layer remembers the corpse briefly and prints XP over it. XP is drawn once
and once only; levelup / gear.equipped feedback is deliberately left to `LevelUpFx` / the gear layer.

## The taken/heal off-frame anchor fix (`7e3ed7f`)

**Defect (Director's repro).** `taken`/`heal` were anchored at the hero's *world* head, so the pooled
renderer dropped them whenever that point projected outside the frame — `gm.screenPos(head) = x:9669,
inFront:true` at the nearest-kobold corner. A warrior taking a bite in a corner saw nothing.

**Fix (this layer only).** `SpawnOpts.anchorHead` makes a `taken`/`heal` number follow the **live hero
head** and stay inside the frame (`anchorToScreen`): in-frame → sits on the head like main; in front
but off to a side → clamped to the nearest visible edge; behind the camera → parked just above the
crosshair. A world point (a mob's head, a corpse) passes `0` and still drops when off-screen — correct:
no number for a fight you cannot see. Only the (≤2) hero-anchored slots touch `left`/`top` after spawn,
and only when the point actually moves; the mob / crit / XP hot path stays compositor-only, and all
animation stays on the SIM clock.

## Evidence (Daytona sandbox `wow-ccaf-anchor-1`, torn down; SwiftShader WebGL2, 1280×720)

- **`numbers.mp4`** — one continuous wolf fight, 75 frames / 10.7 s / 496 KB: cream damage, gold crits,
  a red damage-taken, a green heal, ending on a crit/overkill. Real CDP screencast.
- **`after_crit.jpg` / `before_crit.jpg`** — same pose, default vs `?text=off`. After shows gold
  `19!!` (overkill) + green `+35 XP` + cream `11`; before shows the same fight with no numbers.
- **`after_normal.jpg` / `before_normal.jpg`**, **`after_taken.jpg` / `before_taken.jpg`** — a mid-swing
  hit and a hero taking a bite + bandaging, default vs `?text=off`.
- **`anchor_inframe_after.jpg` / `anchor_inframe_before.jpg`** — the taken/heal pair drawn on the hero's
  head in-frame (default: green `+24` over red `11`) vs `?text=off` (none).

### telemetry.json — the off-frame clamp, measured (the Director's acceptance metric)

`sandbox` (real fight): `framesCaptured 75`, `popupsAfterFight 11`, `consoleErrors []`, `pageErrors []`,
fps ~6 on the SwiftShader sandbox.

`clamp.on` (default build, hero head forced genuinely off-frame):
`head { x:2370, inFront:true }` → `headOffFrame:true`, yet `taken { drawn:true, text:"11", left:1224,
centerInView:true }` and `heal { drawn:true, text:"+24", left:1224, centerInView:true }`, `popupsDelta:2`.
`1224 = 1280 − 56` — the number is clamped to the right inset, i.e. **inside the frame**.

`clamp.off` (`?text=off`, same corner + pose + emits): `floatersOnScreen 0`, `poolNodes 0`,
`popupsDelta 0` — the seam draws nothing, single artifact.

Why a *held* off-frame screenshot is not possible on flat ground: the shipped camera controller
re-centres the hero every animation frame (the number then correctly rides back onto the head), so the
transient clamped state is a **synchronous** measurement (the `clamp` block forces the pose and emits on
the bus in one turn) rather than a held still; `anchor_inframe_*` shows the same numbers drawn in-frame.

## Local verification (host, same source as `7e3ed7f`)

- `npx tsc --noEmit` → exit 0; `npm run build` → green, bundle `index-Bx2VpIDQ.js`.
- `node tools/gameplay_smoke.cjs` → **87/87 ADMISSIBLE, 0 console errors**, exit 0 (the loot-window trio
  that intermittently fails is pure host-load starvation at load ~100, not this change; "floating combat
  text appeared" PASSES).
- In-page acceptance probe (`?text=off` arm on the same build): off-frame hero head → taken/+heal
  clamped on-screen; behind-camera → heal near crosshair; in-frame → number on the head; an off-screen
  **mob** → **0** numbers; `?text=off` → 0 floaters / 0 popups; 0 console errors.
