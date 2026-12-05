# perf-abbey-lod — peer code review, 2026-12-06
Range reviewed: `git log --oneline f658ba7..74a7761` (1 commit, 74a7761)
Build check on the branch: `npx tsc --noEmit` -> (no output, exit 0); `npm run build` -> `✓ 72 modules transformed. ✓ built in 2.71s`

## Findings

1. [P2] The lane's justification comment is stale-lore and directly contradicts the code it justifies — `src/world/Kit.ts:411` vs `src/world/Dressing.ts:120-131`
   Why: `twoSided()` duplication is removed on the strength of Kit.ts:411 — "MeshLambertMaterial shades per-vertex, so `side: DoubleSide` cannot save a card" — but this project pins `three ^0.169`, where Lambert is per-fragment and DoubleSide DOES flip the shading normal per fragment; and the card materials are ALREADY `side: THREE.DoubleSide` (`Dressing.ts:120,128,130` for grass/leaf/bush). So the removal is SAFE, but for the reason the comment says is impossible — a future editor trusting Kit.ts:411 could re-add the two-sided triangle duplication ("the only way cards work") and silently double foliage tris.
   Reproduce: build the head, view grass/bush cards from behind at grazing light — lit correctly with zero `twoSided()` callers; read the two files against each other.
   Fix (owner's to implement): rewrite the Kit.ts:411 comment to the true reason (r169 per-fragment Lambert + DoubleSide already set), or delete `twoSided()` outright since main's Abbey.ts:350/626 callers are the remaining ones.

2. [P2] `terrain` changes public type Mesh → Object3D with one downstream consumer — `src/world/World.ts` (terrain field) vs `tools/perf/probe_cost.cjs`
   Why: the field is retyped to hold a group; the only repo consumer reads `.visible` (works on Object3D) and Combat raycasts target `RT.pickables`, not the terrain object — verified both. Player-facing risk zero today; flagged because "anything typed `terrain: THREE.Mesh` outside src/" is an unbounded assumption. The lane's own docs don't mention the type change.
   Reproduce: `git grep -n "terrain" perf-abbey-lod -- tools/ src/ | grep -v "//"` — probe_cost.cjs is it.
   Fix (owner's to implement): note the retype in the commit trail for the perf lanes (`perf-render`/`perf-2c-overdraw` siblings) that may read the field.

Verified-good (checked, no finding): `chunkInstanced` shares source geometry + material into the grid-cell InstancedMeshes (`DrawBudget.ts:224,227` — no new shader program, no re-upload), then `src.dispose()` (:256) frees ONLY the instance buffers — comment matches three's actual dispose semantics; `chunkMesh` copies every attribute (normalized flag preserved) into fresh geometry and disposes the source (`:331`); the far-LOD path reuses `src.material`. Budget bookkeeping is per-group. No tier-swap dispose-without-recreate hazard (chunking happens once at build).

## Regression risk vs main
World/Abbey/Dressing/Kit are exactly the files the other perf-* branches (perf-render, perf-2c-overdraw, perf-riversky, perf-vinmine) and world-atmosphere-water touch. merge-tree vs main@9c9f845: CLEAN for THIS lane, but the four perf siblings will collide with it in Kit.ts/Dressing.ts — merge order: this lane FIRST (it deletes shared helpers), then the siblings re-anchored on top.

## Disposal / leak audit
| Resource | created-where | disposed-where | verdict |
|---|---|---|---|
| chunk InstancedMeshes | chunkInstanced (build-time) | permanent world objects | clean |
| source InstancedMesh buffers | before chunking | `src.dispose()` at :256 | clean |
| chunkMesh fresh geometries | chunkMesh (build-time) | permanent; source disposed :331 | clean |
| far-LOD geometry (loGeo) | chunkInstanced | permanent (shared material) | clean |
| removed twoSided() duplicates | — | net −N triangles at boot, nothing to dispose | clean |
| listeners/timers | none | — | clean |
