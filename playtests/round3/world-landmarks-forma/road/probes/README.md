# Placement probes for the road family (committed so the numbers in RoadMarkers.ts are reproducible)

| file | what it does |
|---|---|
| `live_audit.mjs` | the definitive validator: 17 rows x 15 samples on true `.glb` footprint boxes; road/water/occupancy node-side from the game's own `Terrain.ts`/`River.ts`/`layout.ts`, relief + structure-lift in the running page against live `ctx.y`; exact oriented-rect gaps row-to-row. Aborts on any per-family load shortfall. |
| `audit.json` | its machine-readable output — the tags in `RoadMarkers.ts` are GENERATED from this file. |
| `retag2.mjs` | rewrites every `tag:` measurement clause from `audit.json`, so a tag cannot disagree with its measurement. |
| `joint_solve.mjs` | solves out row-row rectangle overlaps (what turned my "0.06 m butt joint" into a measured -0.05 m overlap). |
| `solve_rows.mjs` | nearest-site re-solver for a refused row. Deliberately imports the SAME rule code as `live_audit.mjs` and aborts on any load shortfall: the previous solver had its own weaker `FormaProps.ts` loader, proposed a site 0.58 m inside the shipped `defias_camp`, and a site whose end sat inside the vineyard barn collider. Two tools disagreeing about the world is how a bad site ships. |
| `hero_audit.mjs` (+ `hero_audit.json`, `posecheck.png`) | "can a player actually SEE this prop": projects each row's true .glb footprint box through the live camera after posing at a legal stance, and reports the pixel box. Proved 17/17 road rows are screen-visible, and that aiming AT a prop puts its centre at px (640,~320) — behind the third-person avatar — which is why two early A/B framings looked empty. `POSE_CHECK="x,z,ax,az"` holds one stance and lists everything in frame from it. |
| `ask_barn.cjs` | reads the solid structures the game actually built, off the running page's own log (`[vineyard] ... barn @84,39`), instead of re-deriving them offline. Source of the `BARN_RECT` used by rule 6. |
| `bridge_claim.mjs` | the measured footbridge SKIP: riverHalf/waterY/ribbon/bed/bank numbers quoted in the source header. |
| `live_grid.cjs` | prints a live `ctx.y` grid vs the bare heightfield around any point — how the deck edge at x~20.5 was found. |

Run order after any change to `src/world/landmarks/RoadMarkers.ts` or a sibling family landing:
`vite preview --port 4321` then `LIVE_PORT=4349 node live_audit.mjs` (exit 0 = table clean),
`node retag2.mjs`, then `npx tsc --noEmit`. They are host probes, not lane evidence: all lane
evidence in this directory comes from Daytona.
