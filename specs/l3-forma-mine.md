# L3 SPEC — forma-mine-props (lane world-landmarks-forma, round 3)

You are ONE worker inside lane `world-landmarks-forma`. READ FIRST (in your worktree):
`docs/LANDMARKS_FORMA_CONTRACT.md` (frozen ownership/asset/placement contract) and
`src/world/landmarks/PropTable.ts` (FROZEN shared engine). Base = lane branch
`world-landmarks-forma` @ your worktree HEAD. Run `npm ci`. `npx tsc --noEmit` +
`npm run build` green. Do NOT spawn sub-workers.

SCOPE BOUNDARY: props ONLY. Mine walkability, cave interior, drift floor/ceiling
(`src/world/Mine.ts`) belong to `fix-loot-quests-mine`. Place your props in the mine
YARD around `LANDMARKS.mineEntrance (8,-95)`; anything you put NEAR the portal mouth must
be checked against their latest branch: `git fetch origin fix-loot-quests-mine` (if the
branch exists) and read their Mine.ts entrance geometry — do not intersect the entrance
walk volume. If it conflicts, stand the prop back and note it.

## Deliverables (only inside YOUR owned paths)

Owned: `src/world/landmarks/MineProps.ts` · `public/models/landmarks/mine/*.glb` ·
`docs/references/forma/src/landmarks/mine/**` · `docs/references/forma/renders/landmarks/mine/**` ·
`tools/daytona/scenarios/landmarks_mine.cjs` · `playtests/round3/world-landmarks-forma/mine/**`.
Everything else READ-ONLY.

### 1. Forma assets (binary `/usr/local/bin/forma`; `forma spec` = language ref)
- `mine_cart_loaded` — ore-laden cart on a short rail stub (the EMPTY `mine_cart.glb`
  already ships; yours loads its own model — do not reuse its file unless via `absUrl`),
- `rail_stretcher` — 4-6 m of mine rail on sleepers with a derailed tipped wheel,
- `ore_vein_copper` — rock-face chunk with 3-4 copper crystal cluster inserts
  (emissive-free; copper = warm (0.72,0.35,0.18)-ish facets) — 2 variants, place 4-6,
- `timber_portal_strut` — heavy timbered A-frame portal strut (echo of the mine portal
  idiom), pair-placeable,
- `mine_lantern_hung` — hanging mine lantern on a hook bracket, glass emissive ~(1.0,0.7,0.35)
  — model assumes bracket-top datum at ~2.6 m on a post/strut arm: document the datum
  in the .forma header and use `y:'ground'` + the bracket built into a post variant if
  easier (`mine_lantern_post`) so it grounds honestly.
Pipeline/budget per contract: `--strict` watertight, <3000 drawn tris / <150 KB / ≤8 mats,
sources + quad PNGs committed.

### 2. Placement (fill `PROP_TABLE` in MineProps.ts)
Mine yard ring around (8,-95): cart + rails leading from the portal, timber struts flanking
the yard path, ore vein chunks against the hillside (probe `ctx.y` + relief — the north rim
rises; sit them INTO the slope with yOff if needed), hanging/post lanterns by the portal and
the lift frame (existing `mine_lift_frame` row is at mineEntrance+7.0,-1.5 — see FormaProps.ts,
do not overlap it, do not re-place it). Kobold camps A(-14,-72)/B(30,-78) are other lanes' —
stay out of their pack footprints. ALL rows `y:'ground'`, zero floaters, off the `mineN`
road lane centre. Tiers: cart + portal struts 'low'; lanterns 'full'; ore veins 'low'/'full'.

### 3. Evidence (Daytona — NOT local SwiftShader)
`source /root/.daytona_env && DAYTONA_API_KEY=$DAYTONA_KEY python3 tools/daytona/run_playtest.py
--name l3-mine-<n> --src . --scenario script --script tools/daytona/scenarios/landmarks_mine.cjs
--out playtests/round3/world-landmarks-forma/mine --budget 25m`
Scenario (`node scenario.cjs <URL> <OUT>`; prelude pattern `tools/daytona/scenarios/forma_props.cjs`
+ spawn `node /app/tools/gameplay_smoke.cjs <URL>` for the real smoke, record exit) captures
before/after 1280x720 at the `mine_yard` sightline (same pose, `?noland=1` vs not), checks
each placed url resolved (scene-graph name probe), and a 15 s `?tier=low` fps sample at the
abbey plaza pose (≥10 fps, no regression). Commit artifacts.

### 4. Report
Commit on your branch, push it, `worker_done` with branch + sha + models/tris/KB +
falsifiable claims (tsc exit 0; `grep -c minTier:` ≥ N; GLB sizes; Daytona `pass: true`).
