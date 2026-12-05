# FORMA HERO-PROP CATALOG — Northshire Valley

Prototype batch of hero props built with **Forma 0.4.5** (pure-Rust headless polyhedral
modeler) by *Implementer-FM1*. Branch `feat/forma-props`. Nothing here is wired into the
running game: **Phase 5 integration is the orchestrator's call.** Each prop ships as

```
public/models/<name>.glb                     runtime asset (Y-up glTF 2.0, PBR-approx flat colours)
docs/references/forma/src/<name>.forma       FORMASPEC source — re-iterate with the tool
docs/references/forma/renders/<name>-{quad,iso}.png        studio evidence (+ -front.png where useful)
```

Rebuild / re-iterate any single asset:

```bash
./docs/references/forma/build.sh <name> [iso|quad|front|top] [px]
# = forma eval --scene --strict --critique --out public/models/<name>.glb
#           --render docs/references/forma/renders/<name>-<view>.png --view <view> --size <px> \
#           docs/references/forma/src/<name>.forma   + a tri/KB budget report
```

`--strict` is never relaxed: every shipped mesh reports `WT=ok NM=0` and forma exits 0.

---

## 1. Scoreboard

| # | asset | verdict | unique tris | **drawn tris** | .glb | dims (W×H×D m) | mats | what it replaces |
|---|-------|---------|------------|----------------|------|----------------|------|------------------|
| 1 | `abbey_bell_tower` | **PASS** | 1 984 | **2 584** | 105.9 KB | 16.90 × 17.79 × 16.90 | 10 | `Abbey.ts` crossing→spire tiers |
| 2 | `battered_chest` | **PASS** | 688 | **1 168** | 41.8 KB | 1.42 × 1.14 × 1.01 | 6 | `Vineyard.ts` `batteredChest` box |
| 3 | `mine_cart` | **PASS** | 2 136 | **2 136** | 94.4 KB | 2.08 × 1.59 × 5.12 | 12 | `Mine.ts` ore cart + tipped cart |
| 4 | `defias_crate_cluster` | **PASS** | 1 444 | **1 680** | 68.5 KB | 2.82 × 0.82 × 2.58 | 8 | `Vineyard.ts`/`Mine.ts` crate+barrel dressing |
| 5 | `timber_footbridge` | **PASS** (with a span note, §3.5) | 1 758 | **2 340** | 64.2 KB | 5.40 × 2.82 × 10.07 | 7 | `River.ts buildBridge()` |
| 6 | `kobold_candle_helmet` | **PASS** (bonus) | 492 | **492** | 33.3 KB | 0.73 × 1.42 × 0.54 | 9 | `Mine.ts` camp lantern boxes |

*`drawn tris` counts every node instance (forma `inst()` shares one mesh across N nodes, so the
GPU pays per node). Budget was `< 3 000 drawn tris` and `≤ 150 KB` per asset — **all six pass**.
Total batch: 6 assets, 411 KB, 10 400 drawn tris.*

**FAILs: none.** Nothing had to be dropped. The two things I deliberately did *not* fake:
the abbey's stained-glass lead lattice (flat emissive discs read as oculi at 15 m, lattice would
need a texture) and rope/twig lashings on the bridge (a texture job, not a mesh job).

---

## 2. Per-asset quality verdicts (3 lines each) + iteration log

### 1 · `abbey_bell_tower.glb` — PASS
```
Reads at 15 m: pale octagonal ashlar drum with paired dark lancet panels, crenellated corbel
table, steep terracotta octagonal helmet on a gilt eaves band, open lantern cupola with the
bell visible through the piers, iron cresting, needle spire + gilt cross, four pedimented
dormers with glowing yellow oculi — the abbey silhouette a player is looking for from the plaza.
Built to NOTES_ARCH_ABBEY.md §3 tiers T0→T5; colours are PAL hexes (stoneLight / roofTile /
goldTrim / stormwindGold oculi). Iterations: v1 dome-ball roof + detached instance rings (forma
`inst()` is proto-relative) → v2 hipped crossing collar + cone helmet → v3 steeper 1:1 roof,
paired blind arches, glint-free gilt band → v4 node groups + oculus sizing = shipped.
```
Datum: `z=0` = top of the corbel course; the piece runs `y = −3.16 … +14.63` in glTF.
Node groups already baked in for filtering: `abbey/{crossing,corbel,drum,helmet,lantern,spire,dormers}`
and instanced `tower/{corbels,pilasters,piers,cresting}`.

### 2 · `battered_chest.glb` — PASS
```
Barrel-domed plank lid under three iron hoops that run down both sides, raised knopped bosses
on the hoops, iron-clad ends with a hasp plate and a punched keyhole, corner brackets, 22 rivets,
one smashed-in dome dent and one battered bottom corner — unmistakably "open me" at 15 m.
688 unique tris (rivets + bosses instanced) makes it the cheapest hero prop in the batch and
cheap enough to spawn several times per zone. Reference read: the ref chest's lid is a *barrel
vault*, so the silhouette is deliberately flat when viewed square-on the side; from the 3/4
game camera it reads as a dome.
```
Datum: origin = bottom centre, hasp on **+X** (glTF +X). One mesh is shared by all 22 rivets.

### 3 · `mine_cart.glb` — PASS
```
Tapered oak tub with batten ribs and an iron belt over a sprung rail stub, four flanged cast
wheels (the right-front one dropped off the rail head and the near rail kicks up at −26°),
spoil load with pale cassiterite chunks, coupling hook on each end, sleepers + a rusty pulloff.
Reads at a glance as "mine cart, gone wrong"; the rail stub makes it self-locating so the
dresser does not have to align it to the track. 2 136 tris / 94 KB, no instancing needed.
```
Datum: origin = rail-head level under the cart centre; track along forma `+Y` → **glTF −Z**;
sleepers sit below the datum (`ymin −0.16`), so bury the asset ~0.12 m into the yard.

### 4 · `defias_crate_cluster.glb` — PASS
```
Big batten crate, open crate with a genuinely cut-out dark interior and a lid leaning on it,
two hoop barrels (one stood, one on its side), and the hero beat: a blood-red bandana draped
over the middle crate with a hanging tail, knot and hem. Gold coin spill on the ground sells
"these are the bandits' loot" from the road; the red mass is visible at >20 m.
```
Datum: origin = ground at cluster centre, +X = the side the player approaches from. Coins are
one instanced mesh (8 nodes).

### 5 · `timber_footbridge.glb` — PASS, with the span note below
```
One low timber arch, 23 transverse planks in two alternating timber tints, twin arch ribs and
stringers under the deck, knee braces, chunky square posts with pyramidal caps at ~1.08 m
spacing, two log rails, timber crib abutments and bank apron planks. This is exactly the D1
screenshot grammar (all wood, no masonry) and reads as "the footbridge" at 15 m and at 40 m.
```
**Span note (honest):** the asset is authored to `NOTES_WATER_BRIDGES.md` §3 — span 7.5 m, deck
3.0 m wide, rise 1.15 m (≈1:6.5), circular arc R = 6.68 m, half-sweep 34.1°. The game's
`BRIDGES[]` currently uses `span: 12, width: 7.2`, i.e. ~1.5× the surveyed grammar. Either ship
the asset at authored scale and shrink `BRIDGES` to `span: 7.9, width: 3.4`, or uniformly scale
the loaded asset (`scale = 12 / 7.9 ≈ 1.52`) and multiply the walk-arc constants by the same
factor. Do not mix: deck planking and `bridgeDeckAt()` must agree or the player floats.
Datum: origin = **deck top surface at mid-span (crown)**; springing line at `y = −1.15`, crib
bottom at `y = −1.88`; span runs along forma `+Y` → **glTF −Z**.

### 6 · `kobold_candle_helmet.glb` — PASS (bonus, asked for as "maybe")
```
Hide scavenged helmet spiked to a forked camp post, candle stub + wax drips on the crown and a
low-poly flame carrying `emissive (1.0,0.62,0.14) @ 2.6` so it self-lights under our ambient-
dominant Lambert rig; spare candles and an iron ring on the ground. The flame reads at >18 m
against dark pine. 492 tris, 33 KB.
```
Datum: origin = ground at the post base. Recommended: parent a `mats.glowWarm` sprite card to the
flame node named `kobold_flame` instead of adding a real light (keeps the single-pass renderer).

---

## 3. Phase-5 integration

### 3.1 Drop-in order of value
1. **`battered_chest`** — biggest visual win per tri, replaces the plainest placeholder
   (`Vineyard.ts` ~L201-208, the `BoxGeometry(1.3,0.85,0.9)` named `batteredChest` + its one iron
   band). Loot interaction is already keyed off that object name; keep the name.
2. **`timber_footbridge`** — replaces `River.ts buildBridge()`; both crossings can instance the
   same asset (see the span note).
3. **`abbey_bell_tower`** — replaces the tier stack in `Abbey.ts` (~L176-222: plinth band,
   octagon tier, belfry quads + colonettes, eaves, lantern drum, `ConeGeometry(2.74,7.5,8)`
   spire, vane). Keep the crossing piers/arches, the bell landing stair and the walkable hall.
4. **`mine_cart`** — replaces the `Mine.ts` cart + wheels and the second "tipped over" cart
   (second instance: `rotation.z ≈ 0.5`, `rotation.x ≈ 0.7`, drop the rail-stub group — see 3.4).
5. **`defias_crate_cluster`** — replaces the crate/barrel dressing loop at the bandit camps;
   scatter 2-3 copies with yaw jitter; keep the interactable Vineyard manifest crates as they are
   (they are gameplay, this prop is dressing).
6. **`kobold_candle_helmet`** — replaces the mine-camp lantern posts; 3-4 copies per camp.

### 3.2 Loader + material rebind (suggested `src/models/heroProps.ts`)

Forma writes Y-up glTF 2.0 with `pbrMetallicRoughness` (sRGB base colours already converted to
linear) and `KHR_materials_emissive_strength` on the flame/oculus materials. Our world is one
atlas + `MeshLambertMaterial` for SwiftShader headroom, so **rebind by material name** — forma
material names are stable and prefixed per prop (`abbey_*`, `chest_*`, `cart_*`, `defias_*`,
`bridge_*`, `kobold_*`):

```ts
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { lam, uni } from '../world/Kit';
import type { Mats } from '../world/Mats';

/** forma material name -> a shared world material, so hero props bind the same atlas. */
function rebind(m: THREE.MeshStandardMaterial, mats: Mats): THREE.Material {
  const n = m.name;
  const col = m.color.getHex();                       // forma colour, kept as the tint
  if (/glass_yellow|flame|gold/.test(n) || m.emissiveIntensity > 1.2)
    return uni(n, { color: col });                    // unlit: oculi, coins, flame
  if (/tile/.test(n))                                 return lam(n, { map: mats.roofTex, color: col });
  if (/stone|spoil|helmet_dark/.test(n))              return lam(n, { map: mats.atlasTex, color: col });
  return lam(n, { map: mats.plank.map ?? null, color: col });   // wood + cloth default to planks
}

const loader = new GLTFLoader();
const cache = new Map<string, THREE.Group>();

export async function heroProp(url: string, mats: Mats): Promise<THREE.Group> {
  let g = cache.get(url);
  if (!g) g = (await loader.loadAsync(url)).scene as THREE.Group;
  const root = g.clone(true);                         // instances share geometry after clone()
  root.traverse((o) => {
    if (!(o as THREE.Mesh).isMesh) return;
    const mesh = o as THREE.Mesh;
    const src = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    mesh.material = rebind(src as THREE.MeshStandardMaterial, mats);
    mesh.castShadow = false; mesh.receiveShadow = false;   // our rig has no shadow pass
  });
  cache.set(url, g);
  return root;
}

/** Placement recipes (datum is the glTF local origin; +Y up). */
export const PROP_XFORM: Record<string, { pos: [number, number, number]; yaw: number; scale: number }> = {
  battered_chest:          { pos: [0, 0, 0],        yaw: 0.8,   scale: 1 },      // + hasp faces +X
  mine_cart:               { pos: [0, 0.16, 0],     yaw: 0,     scale: 1 },      // track -> -Z
  defias_crate_cluster:    { pos: [0, 0, 0],        yaw: 0,     scale: 1 },
  timber_footbridge:       { pos: [0, 0, 0],        yaw: 0,     scale: 1 },      // origin = crown
  kobold_candle_helmet:    { pos: [0, 0, 0],        yaw: 0,     scale: 1 },
};
```

Call sites: `World.ts` / `Dressing.ts` add the returned group and push its bbox into the
existing collider/`groundHeight` plumbing (the props are all solid-from-the-ground, so the
current "no per-prop collision" rule still holds; the chest is already an interactable).

### 3.3 Filtering parts by node group (abbey piece)

```ts
const t = await heroProp('models/abbey_bell_tower.glb', mats);
// Our abbey has an OPEN crossing (piers + arches, walkable hall) — no hipped crossing roof.
// Keep the tower tiers; hide the ref-only roof collar and its dormers:
for (const hide of ['crossing', 'dormers']) {
  const n = t.getObjectByName(hide);          // groups are 'abbey/crossing' etc.
  if (n) n.visible = false;
}
t.position.set(ABBEY.tower.x, terrace + NAVE_H - 0.4 + 0.7, ABBEY.tower.z);
```
If the reviewer instead wants the screenshot-accurate hipped crossing roof, leave those groups
visible and delete the nave/transept roof faces that intersect the collar.

### 3.4 Second copy of an asset with a different sub-state
```ts
const cart = await heroProp('models/mine_cart.glb', mats);
cart.getObjectByName('cart_rails')?.remove();          // tip the tub only, no rail stub
cart.getObjectByName('cart_sprung')?.remove();
cart.rotation.set(0.55, 0.9, 0.4);                     // the "tipped over" second cart
```

### 3.5 Walk-surface arc for the footbridge
```
crown (deck top) at the asset origin; radius R = 6.68 m, half-sweep 34.1 deg,
deck top at lateral offset d (|d| <= 3.75):   y = crownY + R*cos(asin(d/R)) - R
flat beyond |d| > 3.75 (bank).  Uniform scale s multiplies R, the offsets and the 1.15 rise.
```

---

## 4. Forma gotchas learned this batch (worth keeping in the toolchain notes)

* **`inst(proto, at=…)` offsets are RELATIVE to the prototype's own placement** — define
  prototypes at the identity origin and put absolute positions in `at=`. The prototype is also
  emitted as a node, so keep it buried inside solid geometry (a proto left at the world origin is
  visible). `del("proto")` **destroys its instances** — don't try to clean it up.
* **`inst()` is keyed per prototype**: a second `inst()` call on the same proto *replaces* the
  first set. Duplicate the proto (glTF dedup collapses identical meshes anyway) or merge the
  position lists.
* **A macro parameter named `x`/`y`/`z` shadows the axis keyword** — `def strap(x) = cyl(..., axis=x)`
  silently built a wrong-oriented (invisible) hoop. Never name parameters `x`, `y`, `z`.
* **`torus()` is expensive** (3 hoops = 4 352 tris). A slightly-over-radius disc
  (`cyl(r+0.012, 0.05, segs=12)`) is a barrel hoop for 44 tris.
* **`sphere()` cuts are heavy** — a dent from `cut(sphere())` cost 690 faces; a rotated
  `cut(box())` costs nothing and looks the same stylised.
* **`revolve()` spline-smooths its profile**, so an ogee/helmet roof comes out as a dome. Straight
  steep sides = `cone(r0, r1, h, segs=8)`; keep revolve for barrels where the bulge is wanted.
* No `min`/`max`/`pow`, no list concatenation with `+`, and list comprehensions only iterate
  `range(...)`. Build square loft sections with a literal 4-point macro (`def sq(a) = [...]`).
* `rot()` is about **world origin** and `move()` after `rot()` translates in world space — for
  radial repeats, place at `+X` then `rot(0,0,k*step)` about the model axis.
* `--critique`'s `PART_INTERSECTION` warnings are *expected* for assembled props (intentional
  overlapping joins per the forma skill); the ones that mattered were `FLOATING_SHELL` (a real
  detached dormer ring) and `THIN_WALL` on rails.

## 5. Palette binding
Every `mat()` colour is a `src/data/palette.ts` hex converted to sRGB floats — no new colours
were invented except three sampled-from-the-shots tints that the notes already sanction:
timber `#A57A38/#8A652D/#6B4A1E` (bridge, NOTES_WATER_BRIDGES §3), chest/rail iron
(`PAL.stoneShadow` nudged blue) and cassiterite pale-grey ore chips (`PAL.ivory`).
