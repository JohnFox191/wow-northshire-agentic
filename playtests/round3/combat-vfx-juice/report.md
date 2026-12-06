# Combat VFX "Juice" — before/after evidence (lane `combat-feel-abilities`, layer `combat-vfx-juice`)

**Build measured:** `@BUILD@` (asserted in-page as `window.__northshire.build` on both arms, plus the
hashed bundle filename from the served HTML; the driver refuses to certify a run whose artifact cannot
name itself — see "Artifact identity" below).
**Branch:** `ccaf-vfx-juice` @ `@HEAD@` · **Renderer:** WebGL2 on SwiftShader (headless) · 1280×720
**Capture reality:** this sandbox runs the game at **7–8 fps**, and the recording is encoded at the
**measured 7.97 fps** it was actually captured at. There is no 60 fps claim anywhere in this report.

## What this layer is

`src/vfx/juice/**` is a `FeelLayer` mounted by `FeelHost`: it reads the combat event bus and draws the
five beats that make a Level 1 warrior's swings feel like they are landing.

| Beat | File | What you see |
| --- | --- | --- |
| Blade trail | `RibbonTrail.ts` | a swept ribbon built from **real sampled grip/tip poses of the equipped weapon**, along the arc the hammer actually took |
| Impact | `CombatJuice.ts` + `JuiceShapes.ts` | a hot star at the hit point + a white core; overkills bloom bigger; a plain hit gets a light camera punch so it is not dead next to a crit |
| Charge | `CombatJuice.ts` | speed lines during the 0.32 s leap, a landing burst, and a **terrain-conforming** shockwave ring |
| Shout | `GroundRing.ts` | an expanding gold ring on the ground at the ability's real 8 m radius |
| Telegraph | `TelegraphField.ts` | per-mob: a terrain-hugging wedge from the mob toward its target + a body glow, during `mob.telegraph` |

## The A/B method (why the "before" frames are honest)

**One artifact, two arms.** `?juice=off` returns from `CombatJuice.init()` *before it constructs a
single mesh*, so the before arm is the same bytes with the layer absent — not an older checkout.

**Every shot gate has a juice-free twin.** In the `?juice=off` arm this layer's own counters are
legitimately zero forever, so a gate keyed on them could never fire and the pair would be lopsided.
Each gate therefore has a second half that reads only the base game — the avatar's own `attack`
animation state, the combat **crit counter**, the mob's `attack` state machine, the driver's own
keypress timestamps — and the arm decides only *which half it can honour*, never which **moment** the
gate points at.

## Measured counters (from `window.__feel`, telemetry.json)

| | after (juice live) | before (`?juice=off`) |
| --- | --- | --- |
| impacts | @IMPA@ | @IMPB@ |
| casts | @CASTSA@ | @CASTSB@ |
| telegraph events / armed peak | @TELA@ / @ARMA@ | @TELB@ / @ARMB@ |
| blade ribbon live samples (peak) | @TRA@ | @TRB@ |
| punches | @PUNA@ | @PUNB@ |
| layers killed by FeelHost | @LD@ | @LDB@ |

Harness nudges used (counted, not hidden): @HARNESS@. `gm.damagePlayer` is the same
`CombatSystem.onPlayerHit` a kobold calls — rage comes from the real rage path, not an invented setter.

## Files

- `after_*.jpg` / `before_*.jpg` — 6 pairs: bladetrail, crit, charge, shout, telegraph, closeup
- `fight.mp4` — @VID@
- `telemetry.json` — every number above, both arms' `__feel` snapshots, fps samples, error lists

## Visual review (my own read of the frames, including the bad ones)

@REVIEW@

## Cost

@COST@

## Honest limits

@LIMITS@
