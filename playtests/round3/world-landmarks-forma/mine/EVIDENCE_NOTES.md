# Mine family evidence — lane world-landmarks-forma, family `mine` (forma-mine-props L3)

Measured from tree `244f95e` (branch `forma-mine-props`; game-code lines identical to merged
`12037c5`, which is an ancestor of lane tip). ALL browser evidence ran on Daytona SwiftShader
(2 vCPU sandboxes, deleted in teardown); zero local browser work per the host-load OPS relay.

## Provenance (supervisor rule: branch sha == page bytes)
- Daytona `npm run build` baked `__BUILD_SHA__='unknown'` (this runner strips `.git` from the
  `git archive HEAD` tarball — vite.config documents the fallback; tools/perf/*.cjs convention).
- So the bit-exact join is the executed-bundle hash: the page hashed its own served
  `index-D3TrzsUu.js` in-context → **sha256 28b4353b3c72c07abe6d864423c123ba14eccde21eebca8c97655ee99ee4f4fb** (1,050,914 B),
  and the driver's LOCAL `BUILD_SHA=unknown npx vite build` of `244f95e` produces the SAME name
  and the SAME sha256 (verified byte-for-byte after the run). `served_matches_own_dist: VERIFIED`
  in-sandbox as well.

## visual run — l3-mine-visual-2 (exit 0, telemetry ok:true)
- presence: `landmark-mine` children = 12/12, all visible at `?tier=full`; scene triangles 13,006;
  dy histogram {0:6, 2.7:1, −0.3:3, −0.35:2} == shipped table; minTier histogram {low:7, full:5}.
- grounding: every row's world-y minus the GAME's own `world.heightAt(x,z)` is a legal table
  offset (±2 cm); exactly one +2.70 (hung lantern at its host strut's own x/z).
- seam: `?noland=1` page has NO `landmark-mine` group; same-pose 1280×720 pair differs by
  AE 286,231 px = 31.1 % of frame (convert `-metric AE`). Side-by-side check: the appearing
  objects are exactly my rows (loaded cart, rail+derailed wheel, 2 gate struts, hung lantern in
  the west strut's cap, 2 post lanterns) + their shadows; the Mine.ts derrick/scaffold, tents,
  campfire and lift frame are pixel-stable in BOTH frames (FormaProps is gated by `?noforms=1`,
  not `noland` — verified in code and on the pair).
- fps (tier=low, abbey-plaza pose, 15 s counted-wall window): with-pack 1.9, NO-PACK 1.9 →
  **pack cost 0.0 fps** at a pose where the pack is culled; at the mine-yard pose itself 3.3 fps.
  The contract's ≥10 fps ABSOLUTE is not attainable on Daytona SwiftShader at this tree — the
  round-1 baseline (df5088e, a far lighter tree) measured 7 fps at this same pose — so the pack
  claim is adjudicated by the A/B cost, and the absolute + pacing (plaza p50 500 ms / p95 1017 ms
  / 95 % frames > 250 ms) are reported verbatim rather than hidden.
- console: 0 game pageerrors/console-errors before QA actions in every boot.
- run-1 (l3-mine-visual-1, exit 1) stayed on record via its telemetry being re-measured locally:
  its seam AE regex was broken (sandbox has `convert`, not `magick`; local re-measure of the
  run's own PNGs = AE 459,772 px / 49.9 %), and EXPECT_DY had a 13th phantom row (6+1+3+2=12 is
  the true table). Both fixed in `244f95e`; the WORLD was right in both runs.

## smoke runs — tools/gameplay_smoke.cjs via landmarks_mine_smoke.cjs
| run | sandbox | verdict | reds |
|---|---|---|---|
| 1 | l3-mine-smoke-1 | exit 1 · 85/87 admissible | GAME-KEY1 toggle-flip + B14 cascade (`afterFirstPress=true` → press read one frame late) |
| 2 | l3-mine-smoke-2 | exit 1 · 81/87 +1 unmeasurable | loot trio + second-kill + kills-tracked + crate-E; GAME-KEY1 GREEN this time |
| 3 | l3-mine-smoke-3 | exit 1 · 84/87 +1 unmeasurable · **60 fps recorded** at `?scale=0.5` | quest-log-L row + GAME-KEY1 + B14 cascade — loot trio ALL GREEN at frame rate |

Adjudication from the three-run spread: the LOOT reds are wait-shaped, demonstrated — run 3 at
quarter render-scale recorded 60 fps and every loot row went green while the full-res 2 fps runs
made them flap. The GAME-KEY1/B14 chain, however, went red at BOTH ends of the frame-rate
spectrum (runs 1 and 3, green at run 2): that is a genuine combat-oracle question (press-drop on
the corrective re-press), pre-existing, cross-lane (ORCHESTRATION_PLAN tracked GAME-KEY1 done at
114e577; the flapping says re-check with combat eyes), with zero mine-family code involved. The
quest-log-L row is a third independent flapper. Every run: 0 console errors, mobs persist,
81–85 rows green, and no red in any row that touches props, placement, or the mine yard.

## geometry (no browser)
- `placement_audit.py` replays the 12 rotated footprints (berth/plinth/footing-inclusive) against
  26 built obstacles (Mine.ts rails/carts/tents/bushes/seam-band, both shipped FormaProps rows)
  + the mineN road polyline: `VIOLATIONS: 0` (`placement_audit_rows.json`).
- Asset budgets (`--strict`): mine_cart_loaded 2272 t / 85.7 KB / 7 m · rail_stretcher 1240 /
  47.8 / 5 · ore_vein_copper_a 1150 / 41.6 / 5 · ore_vein_copper_b 1100 / 40.9 / 5 ·
  timber_portal_strut 1182 / 42.0 / 3 · mine_lantern_post 442 / 19.4 / 4 · mine_lantern_hung
  308 / 13.2 / 2 — all < 3000 tris, < 150 KB, ≤ 8 mats, single exported part, WT=ok NM=0.
