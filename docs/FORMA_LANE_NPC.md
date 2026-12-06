# FORMA LANE — NPC/Mob gear assets (QA round 3 finding #4: hero NPC silhouettes)

Crafted with `forma` v0.4.5 by the `art-forma-characters` lane (npc-forma-kit worker).
Six gear assets that go **ON** the existing procedural humanoid/kobold rigs. Sources in
`docs/references/forma/src/`, renders in `docs/references/forma/renders/`, models in `public/models/`.
All built `--strict`: **WT=ok NM=0** on every part. Forma is Z-up; glTF is Y-up
(`glTF_x=fx, glTF_y=fz, glTF_z=-fy`), so **game front (+Z) = forma -Y = glTF +Z**.
Bboxes below are parsed from the .glb POSITION accessors — i.e. exactly the Y-up space the game sees.
Per-asset bar (this lane): <=1200 drawn tris, <=120 KB — plus the tighter per-asset budgets; all met.

| asset | glTF bbox min | glTF bbox max | drawn tris | KB | materials (⚡=`*_glow`) | datum shipped |
|---|---|---|---|---|---|---|
| `npc_pauldron` | (-0.205, -0.140, -0.183) | (0.205, +0.100, +0.227) | 236 | 15.2 | pauldron_plate, pauldron_lame, pauldron_gold, pauldron_strap | shoulder-joint origin ✓; z +0.10..-0.14 exact; max radius 0.205; widest lame 0.41 across (≥0.34 ✓); symmetric about x=0, reusable L/R with a slight forward (glTF +z) sweep; leather strap boss + rivets front |
| `npc_militia_helm` | (-0.235, -0.070, -0.223) | (0.235, +0.210, +0.223) | 432 | 21.8 | helm_steel, helm_nasal, helm_gold, helm_crest | head-centre origin ✓; bowl outer r 0.19 ✓; crest top exactly +0.210 ✓; face window 0.25 wide open from rim up to z +0.105 (eyes at +0.02..+0.09 fully clear); nasal bar, brow rim w/ 2 gold studs, full neck-collar ring; **collar rim bottom is z -0.070, 0.010 below the -0.06 datum** (ring flange has to land somewhere); crest is red 0xa83232, re-colourable per NPC |
| `npc_spear` | (-0.050, -0.590, -0.095) | (0.050, +1.450, +0.095) | 360 | 19.8 | spear_shaft, spear_grip, spear_steel, spear_head, spear_iron, spear_gold | hand-grip origin ✓; shaft -0.55..+1.05 r 0.026, leather grip r 0.032 + 3 wrap ridges; diamond head +1.05..+1.45 with protruding midrib (widest 0.19 across); iron socket, gold lashing band at 1.0; steel butt-cap spans -0.59..-0.51 (overlaps the -0.55 shaft end, tip 0.04 below it) |
| `kobold_candle_crown` | (-0.202, -0.169, -0.200) | (0.202, +0.403, +0.200) | 400 | 24.1 | kobold_crown_hide, kobold_crown_leather, kobold_crown_brass, kobold_crown_wax, kobold_crown_iron, kobold_crown_bone, **⚡kobold_flame_glow** | crown-mount origin ✓ (game kobold crown z=1.08); cap spans y -0.10..+0.06, rim radius 0.20 (fits 0.34-wide head ✓ — hollow lathe shell, `section` shows a wall ring); chin straps to -0.169 (≈0.009 past -0.16); brass socket +0.06..+0.13; wax stub +0.115..+0.265 + 2 drips; **flame `kobold_flame_glow` spans ≈ +0.26..+0.403, 6-sided cone r 0.045, emissiveFactor≈(1.0,0.34,0.02) linear (= sRGB 1,0.62,0.14), KHR emissive_strength 2.6, glow geometry alone in that material**; candle leans 7° toward forma -Y (game +Z, forward); 3 iron rivets + bone skewer |
| `defias_bandana_hood` | (-0.240, -0.283, -0.335) | (0.240, +0.255, +0.188) | 636 | 26.9 | defias_bandana, defias_bandana_dark, defias_hood, defias_hood_dark | head-centre origin ✓; hood brim radius 0.24 (overhangs 0.15 head ✓); bandana wrap top **exactly z +0.02** → eye band +0.02..+0.09 open (`section(bandana, 0.05)` = 0 loops, verified) with dark read; headband ring z +0.09..+0.125 sits behind the hood opening (only visible through the face window — that's the bandit read, keep); hexagonal burlap cowl roll sunk into the opening edge; forked tail knot at forma +Y hangs to **-0.283** (spec was "down to -0.20": it hangs 0.08 past — longer trailing cloth, no rig impact, flag for the lead); back drape to shoulders |
| `npc_belt_baldric` | (-0.254, -0.119, -0.152) | (0.316, +0.527, +0.221) | 180 | 13.4 | belt_leather (2 meshes share the name), belt_leather_dark, belt_gold, belt_steel | waist-pivot origin ✓; belt ring y -0.05..+0.05 ✓, ellipse 0.48×0.304 across (form radii 0.24 × 0.16; the 10-gon's front-back *chord* is 0.152, 0.008 under the 0.16 form radius); gold buckle plate + steel prong at forma -Y (game front) ✓; baldric strap runs up-forward to +0.527 over the **forma -X** shoulder; **pouch is on forma +X (glTF +X = game right hip when facing forward) — mirror the asset for a left-hip pouch**; matches game pelvis box (0.46 × 0.29 at belt) |

## Notes for the lead (wiring)
- `kobold_flame_glow` is the ONLY material ending in `_glow`; its mesh (`kobold_flame`) contains glow geometry only → safe for the unlit split-mesh loader.
- `npc_pauldron` is authored symmetric about its own x=0: mount at shoulder joints (±0.26, 1.44) and negate x (or rotate 180° about z) for the other side. The dome is flat-topped so it tolerates a small yaw for attack poses.
- `npc_militia_helm` mounts at head centre (game head ~1.67); crest material `helm_crest` is a single material — tint per NPC (red shipped = McBride/Willem militia).
- `npc_spear` mounts in the fist grip at origin; blade broad axis is the game Z (cuts forward) — flip 90° about Y if you want a side profile.
- `kobold_candle_crown` mounts at the kobold crown point (z 1.08 above feet); forward lean is already baked toward game +Z.
- `defias_bandana_hood` mounts at head centre; the tail hangs past -0.20 as noted.
- Palette: all colors taken from the mandated sRGB triples; "brass" uses gold 0xc9a13c, "bone"/wick use wax-adjacent tints.

## Budget report (build.sh prints unique/drawn tris + KB; helper gates at <3000 tris / <150 KB)
All six: `budget: OK` from build.sh AND under this lane's tighter bar (≤1200 tris, ≤120 KB)
and under the per-asset bars (helm 432/500, spear 360/400, kobold 400/600, hood 636/650, belt 180/500, pauldron 236).
Largest asset: 26.9 KB (`defias_bandana_hood`).
