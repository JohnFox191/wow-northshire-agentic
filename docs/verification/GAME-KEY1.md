# GAME-KEY1 — landed post-gate, verified on the integrated build (twice: positive and negative)

**What:** `auto_attack` is exempted from the global-cooldown gate (`src/combat/Combat.ts`,
`if (this.gcd > 0.02 && def.id !== 'auto_attack')`). The toggle spends nothing — no rage, no swing, no cd —
so gating it reproduced the exact `B14` failure mode ("the corrective re-press is swallowed") through a
different door: a press during the GCD was rejected with an error sfx, and `Hud.ts:260` greyed the slot off the
same `usable` flag, so the button also lied about itself.

**Provenance:** cherry-picked verbatim from `gameplay-data` `0970e24` → integrated as `114e577`.
`tsc --noEmit` = 0, `vite build` green, bundle `dist/assets/index-CJsPQRmn.js` (935.86 kB), and the exemption is
present in the shipped artifact as `this.gcd>.02&&t.id!=="auto_attack"?(…)`. Local host is admissible here:
the assertion is a state transition, **not** a frame rate, so no clock claim is being made.

## The oracle, run by me rather than inherited

| build | `pre` | after press 1 | after press 2 | `gcd` at press 2 | verdict |
|---|---|---|---|---|---|
| **integrated `index-CJsPQRmn.js`** (fix present) | `true` | **`false`** | **`true`** | **1.35 — live** | **PASS — toggle works through a live GCD** |
| **pre-fix `index-BYv0Ovga.js`** (revert built to prove the oracle bites) | `true` | **`true`** | `true` | **0.38 — live** | **FAIL — toggle still swallowed** |

Same probe, same host, same pose (Kobold Camp A `-14,-72`), real combat, `Tab` target, `Digit1`/`Digit2` until
the GCD is demonstrably live, then two `Digit6` presses inside one GCD window. **The negative control matters
more than the pass:** an oracle that has never been forced to fail is not evidence, and the pre-fix row is what
proves the pass row means something. `phase: play`, 0 console + 0 page errors in both runs.

## The harness bug I hit on the way, because it is the same lesson again

My first version pressed `Digit6` and read `__WOW_DEBUG__.state()` immediately. It reported
`afterFirstPress: true, afterSecondPress: true` — and on a pre-fix-shaped reading that is indistinguishable from
the bug. The cause was mine: **this host renders at 3–5 fps, so a frame is 200–300 ms, and the game consumes
queued key events in its update loop** — a read issued microseconds after a dispatched keypress observes the
**pre-input frame**. Presses must be followed by real frames before a read. Until I added `frames(2)` between
press and read, that probe's output was noise dressed as an oracle, in both directions: it could have "passed"
the fix or "failed" it depending on nothing but scheduling.

Probe: `/tmp/opencode/gamekey1_probe.cjs`. Register: post-gate batch item 3 → **done**.

---

### Provenance and re-coverage (Director)

The bundle named above is **the artifact that existed at verification time**; `dist/` is rebuilt on every change,
so that hash is no longer on disk and this is not a broken citation. Status of the claim **today**, on the current
shipped bundle **`index-CL1HlZJF.js`**: re-covered by `tools/gameplay_smoke.cjs`, which asserts the behaviour
directly — *"auto-attack ships ON so a stray keypress cannot stop a fight (B14 precondition; toggle is Digit6)"*
→ **PASS**, inside the `85/85 admissible · 1 UNMEASURABLE · 0 console errors` run. The **negative control** (a
deliberately reverted bundle *fails* the same probe) was a one-off against a build that no longer exists and is not
re-runnable from `main`; it is preserved here as the record that the probe can distinguish the fix from its absence.
