# art-forma-characters — peer code review, 2026-12-06
Range reviewed: `git log --oneline f658ba7..82dc498` (8 commits, first 0dcd599 / last 82dc498)
Build check on the branch: `npx tsc --noEmit` -> `(no output, exit 0)`; `npm run build` -> `✓ 73 modules transformed. ✓ built in 4.41s`
(Ref remote note: this branch's remote ref was pruned from origin after my snapshot; head 82dc498 is present in the shared repo — reviewed from that sha.)

## Findings

1. [P1] Every Defias wears TWO bandanas — the procedural face-box under the Forma hood — `src/entities/Enemy.ts:142-151` + `src/entities/CharacterGear.ts:71-73`
   Why: the thug/Padfoot builders still pass a bandana colour into the procedural body —
   `bandana: 0xa83232` (`Enemy.ts:145`) — which `buildHuman` draws as two solid boxes (`src/entities/builders/Human.ts:145-147`: `body.add(prim.box(0.2,0.13,0.11)…, { color: o.bandana })`), and THEN `equipHuman` mounts the Forma hood on top: `mountForma(root, M('defias_bandana_hood'), { pos: [0, HEAD_Y - 0.06, 0], name: 'gear_bandana' })` with **no** `hideOnLoad`. The lane knows the right pattern — the kobold crown passes `hideOnLoad: candle_prop` (`CharacterGear.ts:91-95`) — but the human bandana boxes are merged into the body geometry (`body.add`, no named node), so they cannot be hidden without either dropping the `bandana:` spec or naming the boxes. Player-visible: a red blocky face-band clipping through the hanging hood mask on the most-fought humanoid enemy in the zone (all thugs + Garrick Padfoot).
   Reproduce: run the head, look at any Defias head from the front — the 0.13 m procedural box sits at y 1.6 inside the hood's mask volume.
   Fix (owner's to implement): when `bandanaHood` gear is in spec, omit `bandana:` from the buildHuman options (or name the boxes and hide them like the kobold cap).

2. [P2] `kitMaterials` lies about its contents — `src/entities/FormaCharacters.ts:156-157`
   Why: `kitMaterials.add(kit.body as THREE.BufferGeometry)` runs unconditionally although `kit.body` may be null (the lines above guard every other use: `if (kit.body) …`). The set is typed `Set<THREE.BufferGeometry>` and actually contains nulls; the only consumer today null-guards (`:251 for (const g of kitMaterials) if (g) n++`), so nothing breaks — but the type is a fiction the next editor will trip on when they add an unguarded `g.dispose()`.
   Reproduce: load a kit with a missing body glb (fail-open path), read `kitMaterials`.
   Fix (owner's to implement): `if (kit.body) kitMaterials.add(kit.body)` and drop the casts.

Verified-good (checked, no finding): the formaKit cache is keyed `url + recolor` so the two Defias scale variants share one geometry pair; `toNonIndexed` temp is disposed after conversion; recolor rebuilds keep materials per-kit (no per-instance materials leaked); hero gear (cape/shield/sword) mounts through the shared rig and fades with `rig.material` as one unit; `kitPending` collapses duplicate in-flight loads; the buildHeroCape UV-interleave bug is documented AND fixed in-file (with a comment explaining the old symptom); EnemySystem's three pooled kobold point-lights re-anchor to `flameAnchor` instead of allocating, and the old candle prop/flame blob are hidden via `hideOnLoad`/`onMount` (the correct pattern finding #1 lacks). `git grep` confirms zero new addEventListener/setInterval on the lane.

## Regression risk vs main
Touches `src/entities/Enemy.ts`, `src/entities/Npc.ts`, `src/entities/PlayerAvatar.ts`-adjacent gear files — Enemy.ts is also in combat-feel-abilities' diff (different hunks: theirs attack/tell, ours buildModel — textual overlap is small but merge both together and re-check Defias visually). `git merge-tree` vs main@9c9f845: CLEAN. The hero now boots through `loadKit` promise paths — if `public/assets/characters/*.glb` ever 404s the fail-open leaves the procedural body (checked), so CDN/path regressions cannot black-screen.

## Disposal / leak audit
| Resource | created-where | disposed-where | verdict |
|---|---|---|---|
| kit geometries (body/glow) | loadKit → GLTF parse, once per url+recolor | intentional permanent cache (bounded by asset count) | clean |
| toNonIndexed temp geometry | loadKit | disposed immediately after | clean |
| kit materials | loadKit (per kit) | permanent (shared by every mount) | clean |
| mounted gear nodes | equipHuman/equipKobold per rig | die with the rig/rig pool reset | clean |
| point lights | EnemySystem pool (3) | reused, re-anchored only | clean |
| listeners/timers | none added | — | clean |
