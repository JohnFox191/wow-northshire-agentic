# Round 3 — Final Report (2026-12-06)

One page; the full ledger is `docs/BASELINE_DIRECTOR_CHECK.md`, the defect analysis is `docs/GAMEPLAY_AUDIT.md`,
the lane specs are `docs/QA_ROUND3_FEEDBACK.md`.

## What shipped (player-visible, all on origin/main, all evidence-linked)
| Fix | Evidence |
|---|---|
| **B38 — first-click corpse loot** (the round's longest-armed defect) | `playtests/round3/qa-fleet/loot3arm-confirm/VERDICT.md`; tap-into-router proof the "far silences" were the harness's own easing camera; `final-capture/reshoot-780bc5a/after_lootfix.mp4` |
| **Garrick Padfoot fair fight** (GATE-j: camp honours its own 18.4 m separation; closest approach 18.6 m measured on shipped data) | `tools/gameplay_smoke.cjs` rows on the ship build; GAMEPLAY_AUDIT approach-aggro class |
| **P1-FLAKE rule** — per-pair separation includes both roam budgets (home-point spacing was a fiction) | same smoke rows: 0 violations, 8 pairs tested |
| **Kobold candle gate** — Abbey pose compiles 1 light where it compiled 4; chamber byte-identical | loot-lane census; 46 m borrow disclosed, perceptibility curve is Round 4's one line |
| **Vendor + trainer live** (Danil buy/sell, Beshere train; readable refusal semantics) | `npcs-vendor-trainer/tip_gate_9c9fc0d/telemetry.json` (69/0) |
| **Escape single-owner router**; audio fader pair state-synced; phantom zero-intensity light removed | UI/audio lane rows in the register |
| **Level 1→2 pacing** keeps bandage economy honest (H-10b approach survival) | h10b branch artifacts, merged at the final gate |

Ship checks: tsc 0 · build green · smoke 87/93 (6 reds = the tool's self-documented driver-skill rows;
the loot mechanism is independently proven at tap level) · boot with 0 console errors · claims guard 21/21.

## What this round really built: an instrument culture
- **The settle law, four costumes**: waits must key on camYaw, then on click-delivery, then on dt-clamped
  game-time predicates, then on the *screen coordinate itself* (re-project until the pixel stops; refuse on
  drift). Each costume was a defect class that a prior round's tooling would have silently scored green.
- **Self-red-proving sweepers**: a check must catch its own known bug every run or its zero means nothing
  (`repo_argslot_sweep.cjs`, with committed fixtures and bidirectional drift proofs). Gates are calibrated
  against the trees they gate — *a gate that fails on prose is a gate people route around*.
- **Harness fixed, never policy weakened** — three separate lanes red-lined a bar, repaired the instrument or
  the game, and left the honest red in place (the SwiftShader Abbey fps miss stays in the README unsoftened).
- **The commit is the witness**: a silent file-restore anomaly (old-mtime, path-scoped, actor unidentified,
  no blame) was answered with posture — commit-verify protocol, copy-idiom hardening, an armed canary with an
  epitaph. Most "mystery" tree events evaporated into named own-verbs.
- **Dated corrections are the cheapest move available**: ~15 register entries where someone (including the
  Director, three times) corrected their own published number, dated, never erased.

## Deliberate carry-forwards
Perceptibility curve + boundary strobe (candle claim currently carries its disclosed borrow; the strobe RATE is UNMEASURED on this host — the v2 sampler aborted, honestly retracted by the lane — and the ceiling hold-off fix ca2d6c3 waits on its lane branch with its measurement); smoke's loot
rows need the camera-settle law applied to the harness; GATE-j's acceptance finder-scenario extends to the
other two approach-aggro members. None blocks playability; all are named above with owners' wording.

*Built by ~30 orchestrated agents on one B300. Evidence over vibes, dated or not at all.*
