# L3 SPEC — forma-shack-swap (lane world-landmarks-forma, round 3)

LORE-ACKED, DIRECTOR-APPROVED atomic swap: retire the procedural Defias camp at
LANDMARKS.garrickShack in src/world/Vineyard.ts and let the shipped Forma
`garrick_shack.glb` (+ its dressing) become the garrickShack SITE, moving every
dependent point ATOMICALLY. READ FIRST: `docs/LANDMARKS_FORMA_CONTRACT.md`, the
vineyards scan + disposition (`playtests/round3/world-landmarks-forma/vineyards/README.md`
+ its probes/auditors), and the dependency sets (a)-(e) below verbatim from the
owner's ack. Base: lane branch `world-landmarks-forma` tip (contains the shack asset
at public/models/landmarks/vineyards/ and the 10-row Vineyards pack). Run `npm ci`.
Do NOT spawn sub-workers.

## The site question (answer with the scan, not vibes)

The (112,60) anchor is UNPLACEABLE for the door-datum hull (buries 1.49 m, 0/103
admissible cells within 17 m — vineyards scan). Options, in order of preference:
(1) move LANDMARKS.garrickShack to the scan-winning centre near the shipped
(96,51) shack; (2) model a terraced stone plinth (ONE new forma asset, budget per
contract) that makes (112,60) placeable. Pick with the committed scan tooling;
document why. Everything below moves with your choice — nothing may be left at the
old point.

## ATOMIC DEPENDENCY SETS (from the lore content-owner ack — each silently
disagrees with a moved hut if left behind)

(a) `src/data/layout.ts:80` `OBJECTIVE_POINTS.garrick` is a SECOND (112,60)
    literal; `src/ui/Minimap.ts:47` pins the bounty arrow to it while `:17` labels
    move separately.
(b) `src/data/layout.ts:71` `ROADS.vineyard` ENDS at [112,60] — the road terminus
    moves with the hut or dead-ends in a field.
(c) Oracle files `tools/lib/layout.cjs:31` and
    `tools/daytona/scenarios/quest-wolves-defias/placement_math.cjs:99` hard-code
    the constant — THE LORE LANE OWNS BOTH and refreshes them on their branch;
    do NOT edit them. Their pickets (-14,-13 / +14,+12 via wolvesDefias.ts:110/112)
    follow the point automatically but CLEARANCE must be re-proven >=14 m
    singly-pullable (currently 18.6/17.2 m) on your new ground: replicate that
    math in YOUR committed auditor and print the numbers.
(d) FIVE SILENT CONSUMERS (they misbehave, they do not throw):
    `src/world/CampGlow.ts:36` campfire at point+(-3.2,+3.4) — move or delete with
    the camp; `src/audio/footsteps.ts:86` 'wood' surface within 14 m;
    `src/audio/AudioEngine.ts:383` camp ambience distance; `src/world/Dressing.ts:26`
    11 m dressing ring; `src/world/Vineyard.ts:88` skips vine rows within 15 m of
    the old point — MUST gain an exclusion for the SHACK footprint or vines grow
    through the walls.
(e) CARRY-ACROSS: `src/world/Vineyard.ts:366-370` 'batteredChest' — the only chest
    in the world, quest-handle comment, no external consumer — re-place it beside
    the shack (same relative story beat: lootable chest by the hut).

Ownership exception for this task: layout.ts is orchestrator-owned — you edit ONLY
the two literals (a)+(b) above; `Vineyard.ts` camp construction (the procedural
camp block) + vine-row skip + chest: yours; CampGlow/footsteps/AudioEngine/Dressing/
Minimap: distance/position literals ONLY, one-line each, no structural edits.
Everything else outside your read set stays untouched; your own files: a new
`playtests/round3/world-landmarks-forma/shack-swap/**` evidence dir + your auditors.

## ACCEPTANCE (the lore owner's, nothing more, nothing less)

1. Garrick + his linked thug walkable AND interactable at the new site (Daytona:
   walk/teleport adjacent, E-interact Garrick → dialogue opens; capture console +
   screenshot).
2. Bounty chain still passing: kill Garrick → loot garrick's head → turn-in at
   Willem (drive it in the same Daytona scenario; smoke's own quest rows as
   corroboration).
3. Your picket-clearance auditor prints >=14 m singly-pullable on the new ground.
4. One Daytona screenshot of the REPLACED site (camp gone, shack present, chest
   present, no vines through walls — the Vineyard.ts:88 exclusion proven visually).
5. Abbey A/B stays neutral (you are far from it — quote the vineyards ratio 1.03
   baseline and your new measurement).
6. `npx tsc --noEmit` + `npm run build` green; one same-pose before/after pair of
   the OLD (112,60) site (camp) and the NEW site (shack), 1280x720.

## Evidence + report (lane standard)

Daytona ONLY (run_playtest.py, sandbox names l3-shack-swap-*, delete in finally,
--scenario-env is DEAD — bake knobs into the scenario file itself; single-file
scenario uploads — self-contained or require from /app/tools/...). Host load-stamp.
Commit evidence; push your branch (git push -u origin <your-branch> — NEVER the
lane, NEVER main). worker_done WITH --task-id/--dispatch-id (Orca rejects without):
sha, site choice + scan numbers, the five silent consumers each shown moved
(grep-able one-liners), picket numbers, chain-pass line, replaced-site PNG.
