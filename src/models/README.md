# `src/models/` — runtime mesh assets

This folder is the **code side of the shipped `.glb` hero props**. The meshes themselves live in
`public/models/` (Vite copies `public/` verbatim, so they are served at `/models/<name>.glb`);
the parametric sources that generate them live in
`docs/references/forma/src/*.forma` and are documented in
[`docs/references/forma/CATALOG.md`](../docs/references/forma/CATALOG.md).

Nothing in `src/world/` loads these files yet — Phase 5 wires them in. This README is the
contract for that wiring so the prop side and the world side cannot drift.

## Inventory

| url | asset | drawn tris | KB | datum (glTF local origin) | facing convention |
|---|---|---|---|---|---|
| `/models/abbey_bell_tower.glb` | abbey tower top, tiers T0-T5 | 2 584 | 105.9 | top of the corbel course | octagon flats face ±X/±Z, dormers on ±X/±Z |
| `/models/battered_chest.glb` | Garrick's loot chest | 1 168 | 41.8 | bottom centre | hasp/keyhole on **+X** |
| `/models/mine_cart.glb` | ore cart on a sprung rail stub | 2 136 | 94.4 | rail-head level under the tub | track runs along **−Z** |
| `/models/defias_crate_cluster.glb` | bandit crate + barrel cluster | 1 680 | 68.5 | ground at cluster centre | bandana crate presents to **+X** |
| `/models/timber_footbridge.glb` | D1 timber arched footbridge, 1 span | 2 340 | 64.2 | deck top at mid-span (crown) | span runs along **−Z** |
| `/models/kobold_candle_helmet.glb` | kobold candle-helmet camp lamp | 492 | 33.3 | ground at the post base | symmetrical |

All six are Y-up glTF 2.0, watertight (`WT=ok NM=0`), under 3 000 drawn triangles and under
150 KB, authored in metres at 1 unit = 1 game metre.

## Loading rules

1. **Load once, clone many.** `GLTFLoader` results are cached by url; `group.clone(true)` shares
   the buffers, so N copies of a prop cost N draw calls and ~0 extra geometry memory.
2. **Rebind materials, don't ship PBR.** Forma exports `MeshStandardMaterial` with flat base
   colours taken from `src/data/palette.ts`. Our renderer is one-atlas
   `MeshLambertMaterial` for SwiftShader headroom, so rebind by forma material name
   (`abbey_* / chest_* / cart_* / defias_* / bridge_* / kobold_*`) to `mats.roofTex`,
   `mats.atlasTex`, `mats.plank` — see the snippet in CATALOG §3.2. Keep any material whose
   `emissiveIntensity > 1.2` (abbey oculi, candle flame) as an unlit `uni()` material so it keeps
   glowing under the ambient-dominant rig.
3. **Respect the datum.** Placement offsets are per-prop (`PROP_XFORM` in CATALOG §3.2). The
   footbridge origin is the *deck crown*, not the ground — its walk arc is restated in CATALOG §3.5
   and must be the same arc `bridgeDeckAt()` returns, or the player floats.
4. **Filter by node group instead of re-exporting.** The abbey piece ships
   `abbey/{crossing,corbel,drum,helmet,lantern,spire,dormers}` node groups; our abbey has an open
   crossing, so `crossing` + `dormers` are hidden at load (CATALOG §3.3). Same trick for
   `cart_rails` / `cart_sprung` when a second cart is placed tipped over (§3.4).
5. **No shadow flags.** The rig has no shadow pass; leave `castShadow/receiveShadow` false.

## When to re-run Forma instead of editing a mesh

The `.forma` files are parametric: scale, segment counts, colours and repeat counts are scalars
and `def` macros. Re-run

```bash
./docs/references/forma/build.sh <name> iso 512      # from the repo root
```

after any edit, read the printed `drawn_tris` / KB budget line, and look at the rendered PNG —
the whole point of the toolchain is that a prop can be re-cut to a new size or tri budget in one
command. Keep `--strict` on: a mesh that is not watertight is not shipped.

## Call site (integration rule — added by the Director after a boot crash)

`buildFormaProps(game)` **must be called after `game.start()`**, not before it.

```ts
game.start();                                   // runs World.init() -> ctx.init(mats)
const formaProps = buildFormaProps(game);       // grounding reads ctx.y -> ctx.hf
if (formaProps) game.scene.add(formaProps);
```

Why the ordering is not optional: `World` is a registered system and its `init()` — which calls
`ctx.init(mats)` and creates the `HeightField` that `ctx.y(x, z)` reads — runs **inside**
`game.start()`. Called earlier, `Ctx.y` throws `Cannot read properties of undefined (reading 'at')`,
and because `main.ts` is a module body the throw kills the rest of boot: `window.__game` is never
assigned and the player gets a black screen, not a missing prop.

`buildFormaProps` now also refuses politely (`console.warn` + `return null`) when `ctx.hf` is absent,
so a wrong call site degrades to "props absent". That guard is a safety net, not a licence to call it
early — placement silently skipped is still a bug, it is just no longer a fatal one.
