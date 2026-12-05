# Forma Placement — wiring, table, tier cuts & datum

This is the integrator hand-off for the two new files that put the shipped Forma `.glb` dressing
props into the live scene:

- [`src/models/ModelLibrary.ts`](../src/models/ModelLibrary.ts) — url-keyed GLTF loader + clone
  cache. Loads once per url, clones many, tolerates a **missing file by resolving `null`** (never
  throws / never gates boot). Enforces README rule 5 (`castShadow/receiveShadow = false` on the
  template; `clone()` copies the flags to every instance). Exposes an optional `remap` material
  hook (default identity) for the later atlas/Lambert rebind — no image textures ship yet, so
  Forma's flat `MeshStandardMaterial`s are used as-is for now.
- [`src/world/FormaProps.ts`](../src/world/FormaProps.ts) — `buildFormaProps(game)` builds the
  tier-aware placement of the 12 props. Imported by **nothing** else in `src/` (by design, until
  the integrator wires it in).

## 1. The wiring (integrator does this)

```ts
import { buildFormaProps } from './world/FormaProps';
// …AFTER game.start() (see boot-order note — this is the only safe main.ts anchor):
const formaProps = buildFormaProps(game); if (formaProps) game.scene.add(formaProps);
```

**Where / why — the boot-order facts (Round-1 P0 lesson, do not re-derive).** Call it
**after `game.start()`**. The lifecycle is: `boot(canvas)` only creates the renderer — it
does **not** set `running` and does **not** init systems; `registerSystem` inits immediately
*only if already running* (Game.ts:71-74), which during `main.ts` top-level code is never;
every system's `init` — including `World.init` creating the HeightField that `Ctx.y` reads —
is deferred to `start()` (Game.ts:107-110, `running = true` then the init loop). So the
"obvious" anchors between registration and `game.start()` all run prop grounding **before
the heightfield exists**. An earlier revision of this doc pointed integrators at such an
anchor and the shipped bundle booted black (P0, `docs/REVIEW_ROUND_1.md` §10; `tsc` was 0
and the build green throughout). The live call site is `src/main.ts` (after `game.start()`,
before the `window.__game` hooks) and `src/models/README.md` carries the same rule. Since
`a391123`-era main, `buildFormaProps` additionally **guards**: called too early it logs
`[forma] world not initialised (ctx.hf absent) - skipping prop placement` and returns
`null` — a wrong anchor now degrades to *props absent*, never *game absent*. Verified on
the shipped bundle at the Round-2 gate SHA: boots with 19/19 formaProps children at full
(98 meshes, 13 498 tris) and 8/8 at minimal, 0 console errors; guard returns null+warn
(pre-fix code threw) and the game still renders. Reasons the rest of the contract holds:

1. `buildFormaProps` grounds outdoor props on `game.world.ctx.y(x, z)`, which reads the baked
   heightfield **and** the abbey's installed `ctx.surface` override — both installed by
   `World.init`, which by `start()`-time is complete.
2. It is **additive and self-contained**: it returns a plain `THREE.Group` named `formaProps` and
   touches no existing group. Adding it after dressing means the Forma hero props sit on top of the
   procedural world without re-running any of it.
3. The instances fill in **asynchronously** (`ModelLibrary` resolves each url), so the synchronous
   `scene.add(fp)` is cheap and never blocks boot; a prop whose `.glb` the asset lanes have not
   finished yet simply appears later, or never — the game is unharmed either way.

> Note on the frozen world matrix: World sets `this.scene.matrixWorldAutoUpdate = false` after
> build (World.ts:127-128). `formaProps` is a **separate** root added straight to `game.scene`, so
> it keeps its own live matrix and the async children compose normally.

## 2. Placement table (world metres — +X east, +Z south, origin = Abbey centre)

Coordinates are anchored to the named landmarks in [`src/data/layout.ts`](../src/data/layout.ts)
(the "coordinate bible") wherever a landmark exists; `y` is `'ground'` (sample `ctx.y`) or an
explicit abbey height. Facing follows the asset contract (rotY 0 = front faces south/+Z). Lore cites
[`docs/LORE_AND_REFERENCES.md`](./LORE_AND_REFERENCES.md) ("L").

| url | x | z | rotY | floor y | minTier | one-line lore anchor |
|---|---|---|---|---|---|---|
| `abbey_pew_row` | 6.1 | 5.0 | -1.5708 | nave 1.57 | **minimal** | Monks' nave stalls, E run — cruciform abbey nave (L:61,82) |
| `abbey_pew_row` | 6.1 | -4.2 | -1.5708 | nave 1.57 | low | Nave stalls, E run north of the crossing — z moved −6.0→−4.2: at −6.0 the 4.66 m row reached z −8.33, 1.5 m inside the transept wall band z∈[−7.9,−6.8] (L3G collision audit) |
| `abbey_pew_row` | -6.0 | -4.2 | 1.5708 | nave 1.57 | low | Monks' nave stalls, W run — z −4.5→−4.2, same wall band was grazing by 3 cm |
| `abbey_altar` | 11.5 | -3.0 | -1.5708 | nave 1.57 | **minimal** | Altar at the chancel end of the N–S liturgy axis (L:82) |
| `abbey_candelabra` | 5.9 | -10.5 | -1.5708 | nave 1.57 | full | Standing candle stand by the north nave wall (Holy Light rig) |
| `abbey_candelabra` | 1.6 | -17.0 | 0 | terrace 1.45 | low | Processional candelabra on the terrace by `ABBEY.northDoor` (0,-14) |
| `northshire_well` | F.x+6 (-66) | F.z+4 (46) | 0.7854 | ground | **minimal** | Farmstead village well beside the west plots `farmPlots` (-72,42), farm-road loop (L:30,32) |
| `northshire_haybail` | F.x+2 (-70) | F.z-6 (36) | 0.4 | ground | low | Harvest hay bail at the Westbrook farm plots (L:30) |
| `northshire_haybail` | F.x+8.5 (-63.5) | F.z+0.5 (42.5) | 1.9 | ground | full | Second hay bail stacked by the yard |
| `northshire_trough` | F.x+4.5 (-67.5) | F.z+6.5 (48.5) | 3.1416 | ground | low | Livestock water trough beside the farm yard |
| `eastvale_log_pile` | E.x−11 (107) | E.z+8 (2) | 0 | ground | low | Felled logs beside the Eastvale road — `eastBlockade` (118,-6) (L:20,78). Moved from (112,−1.5): the shoulder at (107,2) measures 40 cm heightfield relief vs 104 cm at the old spot |
| `eastvale_log_pile` | RB.x-4.5 (35.5) | RB.z-6 (-12) | -0.5 | ground | full | Timber pile by the east river crossing `riverBridgeE` (40,-6) (L:45,70) |
| `mine_lift_frame` | M.x+7 (15) | M.z-1.5 (-96.5) | -1.5708 | ground | **minimal** | Winding/lift frame beside the Echo Ridge Mine portal `mineEntrance` (8,-95) (L:74) |
| `mine_debris` | M.x-13.5 (-5.5) | M.z-3.5 (-98.5) | 2.66 | ground | **minimal** | Spoil/timber debris from the mine mouth (digging scratches, L:75) |
| `defias_camp` | V.x+12 (90) | V.z-8 (44) | -0.6 | ground | **minimal** | Defias camp in the vineyards `vineyard` (78,52) — "across the river to the east" (L:10,182,188) |
| `defias_camp` | G.x-6.5 (105.5) | G.z+4.5 (64.5) | 2.6 | ground | full | Defias lookout pack by Garrick's shack `garrickShack` (112,60) (L:73,185) |
| `kobold_camp_pack` | `koboldCampA` (-14,-72) | | 1.5708 | ground | **minimal** | Kobold vermin camp A on the north mine road (L:27,75) |
| `kobold_camp_pack` | `koboldCampB` (30,-78) | | -1.5708 | ground | low | Kobold labourer camp B (L:75) |
| `waygate_arch` | mid sRoad→gate x +3 (12) | mid z −4 (91) | -0.661 | ground | **minimal** | Waygate straddling the Goldshire road at (12,91), tangent of mainS segment (14,86)→(2,104) (L:20,71). rotY −0.661 = the exact chord bearing `atan2(−14,18)`; mesh occupancy proves the walkable void (|x|<2.12) walks along local +Z, so the portal is square on the road. Moved from (8,95) where raw-heightfield relief 113–216 cm under the 7.09 m base buried its uphill end (L3G audit + lead `HeightField` probe); (12,91) measures 35–44 cm — it follows the road grade, no sink needed |

`F`=farmPlots `M`=mineEntrance `V`=vineyard `G`=garrickShack `E`=eastBlockade `RB`=riverBridgeE (all `LANDMARKS.*`).
The waygate x is the road midpoint **minus 1 m** (west shoulder so it straddles, not blocks, the
path); z is the exact midpoint; rotY ≈ the bridge→gate road heading so the arch spans it.

## 3. Tier cut table (which props survive the perf governor)

The Game governor steps `game.quality.tier` **down** only, `full → low → minimal`
([`src/state/types.ts`](../src/state/types.ts):85-89,188). Rule: **distant / second copy / optional
dressing drops first**; a prop's `minTier` is the *lowest* (cheapest) tier at which it still renders.

| minTier (lowest render tier) | renders at | props |
|---|---|---|
| **minimal** | full · low · **minimal** | `abbey_pew_row`(E,5.0) · `abbey_altar` · `northshire_well` · `mine_lift_frame` · `mine_debris` · `defias_camp`(vineyard) · `kobold_camp_pack`(A) · `waygate_arch` |
| **low** | full · low (dropped at minimal) | `abbey_pew_row`(E,−4.2) · `abbey_pew_row`(W,−4.2) · `abbey_candelabra`(terrace) · `northshire_haybail`(-70,36) · `northshire_trough` · `eastvale_log_pile`(blockade) · `kobold_camp_pack`(B) |
| **full** | full only (dropped at low *and* minimal) | `abbey_candelabra`(nave) · `northshire_haybail`(-63.5,42.5) · `eastvale_log_pile`(river crossing) · `defias_camp`(Garrick) |

*(Every QUEST-objective landmark keeps an anchor prop at `minimal` — abbey, farmstead well,
mine portal, vineyard camp, kobold camp A, Goldshire road. The pure-atmosphere second
copies are the drops: `eastBlockade` (low), `riverBridgeE` (full) and `garrickShack` (full)
deliberately go empty at `minimal` — they are dressing, not objectives, and the tier
ceiling is the SwiftShader budget. The two purely-atmospheric candle stands are `full`/`low`
for the same reason.)*

**Mechanism.** At placement, `buildFormaProps` skips any instance whose `minTier` ranks above the
current `game.quality.tier` (so a `low` start never even loads the `full` props — free headroom,
since the tier only ever drops). It also subscribes once to
`game.bus.on('quality.tier', …)`; when the governor steps down it flips the `.visible` of the
already-placed instances — **it never reloads** (README rule 1: load once, clone many). This is the
concrete lever behind the playtest-lane **SwiftShader ≥10 fps gate**: hiding the far/optional
dressing cuts draw calls on every step-down without touching the loaded buffers.

**Draw-call merge.** Forma props are 24–40 primitives each; the L3G pre-fix census measured
placement at **+245 draw calls on a 394-call base** at the spawn vista — SwiftShader is draw-bound,
not triangle-bound. So every placement goes through `ModelLibrary.place(…, { merge: true })`: one
merged Mesh per material per template (matrices baked at load, hidden/instanced/multi-material
nodes preserved, unmerged template still available for the node-group filter trick). Measured
before/after per tier lives in `docs/FORMA_ASSETS.md §Aggregate (measured in-scene)`.

## 4. Datum & facing recap (trust the transform math)

Per the shared asset contract (ASSET_CONTRACT §5-6) and `src/models/README.md`, every shipped
`.glb` obeys:

- **Y-up, metres**, 1 unit = 1 game metre.
- **Origin = centre of the footprint at ground level** — the whole mesh sits in `y ≥ 0`, touching
  `y = 0`. So `FormaProps` sets `position.y` to the *ground / floor height* directly (no per-prop
  foot/lift offsets), with a deliberate `yOff` field reserved where grounding needs it
  (currently unused — the waygate was re-SPOTTED flat rather than sunk; see its row):
  outdoor props on `ctx.y(x,z)`, abbey interior props on the nave slab `1.57`,
  terrace props on the terrace top `1.45`.
- **Grounding residuals (L3G OBB relief audit + lead `HeightField` probes):** the mine pair
  (`mine_lift_frame`, `mine_debris`) sits where raw heightfield relief reaches 2.1–4.1 m —
  Mine.ts paints a flat gravel apron over that grade and the L3G shots show both props read
  correctly, so they stay anchored to the apron; flat pockets exist at (14,−88)/(2.5,−88)
  (~12–30 cm) if a future shot ever shows otherwise. `eastvale_log_pile`#1 was re-spotted to
  (107,2) (40 cm). `eastvale_log_pile`#2 (35.5,−12) and `kobold_camp_pack`#B (30,−78) keep
  ~1 m of raw relief: their flatter pockets ((39,−12)/(34,−82)) measure 2–7 cm but sit INSIDE
  the river's bank envelope (≤ 5 m of channel centre), so a seated camp would be a wet camp —
  documented residual, graded visually by L3G as readable.
- **Facing**: the "front"/presentation side faces local **+Z**; `rotY = 0` in game = front faces
  south (+Z). `+π/2` → east (+X), `-π/2` → west, `π` → north. The table's `rotY` values are exactly
  what `ModelLibrary.place()` writes to `object.rotation.y`.

With the datum at the footprint base and Y-up, the placement transform is simply
`position = (x, groundY, z)`, `rotation.y = rotY`, uniform `scale` — which is what `place()` applies
after `template.clone(true)`.
