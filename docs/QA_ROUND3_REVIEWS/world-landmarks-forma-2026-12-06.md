# world-landmarks-forma — reviewed-clean-by-merge-verification, 2026-12-06
Range reviewed: merged at `aa2bf95` (lane head 3371d50 + Director wiring; `git log --oneline origin/main..world-landmarks-forma` → 0).
Build check: aa2bf95 verified by me this pass — `npx tsc --noEmit` -> (no output, exit 0); `npm run build` green (baseline row in SUMMARY).

## Verification performed
1. The merged skeleton is what the contract promises: shared tier-gated `PropTable` (FormaProps twin semantics: `ctx.y` grounding, `quality.tier` lazy-unlock, `userData.landmark` perf tags) + 4 family packs + main.ts aggregator wiring + `?noland=1` before/after seam + `docs/LANDMARKS_FORMA_CONTRACT.md`.
2. **The four PROP_TABLEs are EMPTY** (verified in the merge): until the four L3 family workers land, this lane changes NOTHING a player can see — correct by design ("skeleton so L3s have a stable table"), but it means the landmarks claims cannot be graded from main yet, and any L2 that quotes "landmarks in" from the merge message alone is wrong.
3. `absUrl` override (4ac630e) is additive and solves the mine_cart reuse case cleanly (verified type + usage site).
4. Tier listeners: boot-time only, guarded by `done[i]` so a lazy-unlock can't double-build; no per-frame work in the aggregator path. No leak class found.

## Findings
No findings on the merged contract itself. [P2 — coordination, not code] The moved ui-hud-map-polish head 7a51712 adds `src/world/landmarks/{PropTable,RoadMarkers,Vineyards,index}.ts` — the same directory namespace this lane froze as its own L3 ownership. One of the two lanes is editing the other's file. Reproduce: `git ls-tree 7a51712 src/world/landmarks/` vs `docs/LANDMARKS_FORMA_CONTRACT.md` ownership table. Fix: coordinator must decide owner (I'd keep it with the landmarks L3s and bounce the uhmp delta back to its contract skeleton) BEFORE either merges.

## Regression risk vs main
None remaining (it IS main). `?noland=1` is the standing A-B seam every later landmark drop must measure with — noted for the next QA pass.

## Disposal / leak audit
Inherited + verified on the skeleton: geometries/materials lazy-create on tier-UNLOCK (`PropTable.ts:87 done[i]` guard — once built, props are permanent; there is NO downgrade-dispose path at all: `git grep dispose origin/main -- src/world/landmarks/ src/world/FormaProps.ts` → empty). That is a deliberate one-way ladder (main's governor does drop render tiers mid-session — props then stay at the higher asset set, costing memory but never flickering). Boot probe (0 pageerrors) in the merge message. No leak class found; if the governor ever learns to downgrade, THIS is the file that needs the symmetric dispose.
