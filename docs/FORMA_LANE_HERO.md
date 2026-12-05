# FORMA LANE — PLAYER WARRIOR KIT (art-forma-characters, QA round 3 finding #4)

> "the player reads as a stiff box from behind"

Six Forma-sculpted armour parts answer it. **Assets only** — nothing in `src/`, no `.ts` touched,
no npm/tsc/vite run (this worktree has no `node_modules` and none is needed). The lead wires these
into the rig; every datum below is what was *actually shipped*, measured out of the `.glb`.

Built with **Forma 0.4.5** (`/usr/local/bin/forma`), never relaxing `--strict`: every part in every
file reports `WT=ok NM=0` and `forma eval --scene --strict` exits 0. Budget cap for this lane was
**≤1400 drawn tris / ≤120 KB per asset** — worst case here is `hero_shield` at **672 tris / 29.3 KB**.

Re-iterate any single part:

```bash
./docs/references/forma/build.sh hero_torso iso 512   # + quad
# = forma eval --scene --strict --critique --out public/models/hero_torso.glb
#           --render docs/references/forma/renders/hero_torso-iso.png --view iso --size 512 \
#           docs/references/forma/src/hero_torso.forma   (+ tri/KB budget line)
```

---

## 1. Datum convention I actually shipped (read this before mounting)

Forma is **Z-up**. Forma exports `.glb` **Y-up** with

```
glTF_x = forma_x        glTF_y = forma_z        glTF_z = -forma_y
```

so in every file: **the character's FRONT is forma -Y** (which becomes glTF **+Z**), the nape/back
is forma +Y (glTF **-Z**), "up the body" is forma +Z = glTF +Y. Every part's origin is the joint
named in its header comment, and every part's geometry is written in that joint's local space, so:

| asset | origin (datum) | hangs/stands | glTF-space bbox (min .. max), metres | drawn tris | .glb | materials |
|---|---|---|---|---|---|---|
| `hero_torso` | HIP PIVOT (waist/belt line) | stands up | `-0.370 -0.260 -0.171 .. +0.370 +0.780 +0.170` | 608 | 30.8 KB | torso_back_steel, torso_belt, torso_mail, torso_steel_light, torso_gold, torso_skirt, torso_tabard |
| `hero_arm` | SHOULDER JOINT | hangs down | `-0.194 -0.680 -0.185 .. +0.194 +0.060 +0.185` | 544 | 27.2 KB | arm_bracer_leather, arm_gauntlet_steel, arm_gold, arm_pauldron_steel, arm_sleeve_cloth |
| `hero_leg` | HIP JOINT (top of leg) | hangs down | `-0.106 -0.900 -0.106 .. +0.106 +0.000 +0.205` | 344 | 20.4 KB | leg_boot, leg_buckle_gold, leg_knee_steel, leg_sole, leg_strap, leg_mail |
| `hero_head` | NECK PIVOT (top of collar) | stands up | `-0.129 -0.024 -0.152 .. +0.129 +0.328 +0.140` | 452 | 20.3 KB | head_eyes, head_hair, head_skin |
| `hero_sword` | GRIP (fist closes / weapon mount) | blade up | `-0.103 -0.160 -0.052 .. +0.103 +0.740 +0.052` | 584 | 28.3 KB | blade_steel, collar_gold, grip_leather, guard_gold, pommel_steel |
| `hero_shield` | CENTRE BACK (strap point) | face to -Y | `-0.322 -0.382 -0.060 .. +0.330 +0.385 +0.104` | 672 | 29.3 KB | shield_boss_gold, shield_device_gold, shield_field, shield_rim_gold, shield_rim_steel, shield_rivets_steel |

*`hero_arm` and `hero_leg` are strictly symmetric about their own `x=0` plane (every piece is
centred on `x=0` or a mirrored pair), so **one asset serves both sides**; flip/mirror at mount time
is not required, only a `scale.x` of ±1 if the lead wants a handed look.*

Mount points the lead needs (in each part's own glTF-local space):

* **weapon mount** — `hero_arm` fist: game-local `(0, -0.63, +0.06)`, which is forma
  `(0, -0.060, -0.630)`. The shipped fist block is `0.118 × 0.135` in cross-section spanning
  forma `x ±0.059`, `y -0.0755..+0.0595`, `z -0.680..-0.552`, so that point sits **inside the
  steel** — a hilt can be gripped around it without poking through. `hero_sword`'s grip origin is
  the same point, so the sword drops in with zero offset.
* **shield mount** — `hero_shield` origin is the centre-back strap point; the boss occupies
  glTF `y 0 .. +0.060` behind it, so the forearm passes through `z ≈ +0.02`.
* **head-on-collar** — see §4, there is one real datum conflict to decide at runtime.

---

## 2. Per-asset: what it must read as at 25 m

**`hero_torso`** — 608 tris, 30.8 KB, `z -0.26 .. +0.78`.
> Front: a pinched waist (hip 0.41 → waist 0.40 → chest 0.51 → shoulder 0.60 m, every step ≥3 cm)
> under a Stormwind-blue tabard with gold vertical trim, a raised gold diamond and a gold buckle.
> Back (the complaint): an offset steel back plate with **two vertical spine ridges** and a valley
> between them, a **gold-banded cloak bar** across the shoulder tops, steel shoulder caps that step
> the silhouette outward at `x ±0.37`. Nothing on the back is a flat slab.

**`hero_arm`** — 544 tris, 27.2 KB, `y -0.680 .. +0.060`.
> Three concentric rings, each visibly wider than the limb below it: a two-lame steel pauldron
> overhanging to **r 0.194** with a gold rim strip, a tapered blue sleeve (0.150 → 0.120) with two
> elbow folds, a leather bracer with a seven-stud gold row, then a steel fist. Reads as armour,
> not as a sleeve, even at silhouette distance.

**`hero_leg`** — 344 tris, 20.4 KB, `y -0.900 .. 0.000`.
> Four steps: tapering mail chausses (0.200 at the hip → 0.158 at the knee), a steel knee cuff with
> a front plate and a hex boss, a knee-high boot with a **turned-down cuff** flare, then a chunky
> dark sole + toe block. Sole bottom is exactly `y = -0.900`, footprint centred on `x = 0`, toe at
> glTF `+z 0.205` (forma `-Y`) — plant the foot on the ground and the hip pivot lands at `y = 0.90`.

**`hero_head`** — 452 tris, 20.3 KB, `y -0.024 .. +0.328`.
> A dark-brown hair cap reading as a hood-shaped mass over crown and nape (it is deliberately set
> `+y` so no hair grows over the face), a straight fringe lip, side locks, a wide jaw under a
> narrow chin, a protruding nose block, a brow ridge shading two dark eye plates, and a beard
> wedge. **No helmet** — the hairline is the silhouette.

**`hero_sword`** — 584 tris, 28.3 KB, `y -0.160 .. +0.740` (0.900 m overall).
> A wide gold cross-guard with upswept quillon cones (0.206 m across), a bright parallel ricasso,
> then a long tapered double-edge blade with a **real cut fuller** — a groove on each face, so the
> face splits into three shading planes and a light streak runs down the steel at 30 m. Blade
> half-thickness 0.011 (spec cap 0.014); leather-wrapped grip and a steel teardrop pommel.

**`hero_shield`** — 672 tris, 29.3 KB, `0.652 W × 0.767 H × 0.164 D`.
> A Stormwind **heater** outline (wide rounded top pulling to a rounded point below the centre),
> convex-dished so the deep blue field catches three shading planes, ringed by a 5 cm raised gold
> border inside a raised steel edge, six rivet bosses on that border, a raised gold heraldic device
> on the field (diamond + two shoulder chevrons), and a gold boss humped out of the centre back.
> Front face reaches forma `y = -0.104`, boss back reaches `y = +0.060`.

---

## 3. Honesty list — where I drifted from the brief

1. **`hero_head` vs `hero_torso` collar height (a real conflict in the datums I was given).**
   The torso's gorget tops out at torso-local `z = +0.78` = game `y = 1.68`, but the head pivot is
   game `y = 1.52`. Both assets were shipped to their *stated* datum, so mounting the head at 1.52
   buries its jaw (`y ≈ 1.56`) inside the collar tube (`r 0.082`). The collar is a narrow flared
   cone so the skull (half-width 0.120) does break out, but it will read as a head sitting too low.
   **Fix at runtime, not in mesh:** lower the collar top to torso-local ≈ `+0.66` (game 1.56), or
   mount the head at ≈ `1.60`. I did not silently shorten the torso, because the torso brief said
   `+0.78` explicitly.
2. `hero_head` shipped **452 tris / z -0.024..+0.328** — the neck root intentionally starts at
   `z = -0.024` (below the stated `z = 0` floor) so it overlaps the collar by ≥0.02 instead of
   kissing it; the hair crown tops out at `+0.328`, just inside the `+0.34` cap. Head-with-hair is
   1.52 → 1.848 m, i.e. the 1.86 m human is 12 mm short of a bare crown.
3. `hero_leg`: sole bottom is exactly `z = -0.900` as required, so the "geoms span down to -0.92"
   note is **not** met — I treated `-0.900` (the plantable sole) as the binding datum because the
   hip-pivot-at-0.90 arithmetic depends on it. Say the word if a 2 cm tread depression is wanted.
4. `hero_sword`: the gold **collar** sits at `z -0.118..-0.094` (between grip and pommel) rather
   than exactly at `-0.16`; the pommel itself carries the `z = -0.160` butt so the 0.900 m overall
   length is exact. Guard is 0.206 wide (nominal 0.20).
5. `hero_shield`: 0.652 × 0.767 m against a nominal 0.66 × 0.78 (the heater taper costs 13 mm of
   height at the point). The lion device is the permitted **abstract relief** (raised gold diamond
   + two raised gold chevrons), not a sculpted lion.
6. `hero_arm`: the fist is a *steel gauntlet* block, not bare skin — "bare gauntlet" was ambiguous
   and steel reads better against the leather bracer. Trivial re-colour if skin was meant.
7. Part granularity is deliberately **one mesh per material per region** (5–7 nodes per asset, one
   material each) to keep draw calls low; several of those meshes contain intentionally disjoint
   shells (gold studs, rivets, trim), which `forma lint` reports as `FLOATING_SHELL` **warnings**
   and `PART_INTERSECTION` warnings. Those intersections *are* the ≥0.02 m overlap joins the brief
   asked for (no kissing faces). No asset has an `ERR`, and `--strict` was never relaxed.

---

## 4. Evidence

Per asset: `docs/references/forma/src/<name>.forma` (source, with idea/datum/facing/dims header),
`public/models/<name>.glb` (shipped), and `docs/references/forma/renders/<name>-iso.png` plus
`<name>-quad.png` (F/R/T/ISO studio views, 512 px). The quad sheet is the fast correctness check:
it shows the front, the right profile (depth + dishing + boss), the top, and the iso.

`forma lint --json` on each file reports only `FLOATING_SHELL` / `EXTREME_ASPECT` (thin trim bands
and rivet rows) / `PART_INTERSECTION` (the overlap joins) — see §3.7. `section()` and the printed
bboxes were used to prove the steps: torso width 0.40 → 0.51 → 0.60 across waist/chest/shoulders;
pauldron `x ±0.194` over a `±0.075` sleeve; shield rim `y -0.104 .. +0.060` with a convex crown at
`k ≈ 0.26`; leg sole flat at `-0.900` with the toe block at forma `y -0.205`.
