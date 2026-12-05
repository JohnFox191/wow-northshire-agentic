# L3 SPEC — forma-abbey-yard (lane world-landmarks-forma, round 3)

You are ONE worker inside lane `world-landmarks-forma`. READ FIRST (in your worktree):
`docs/LANDMARKS_FORMA_CONTRACT.md` (frozen ownership + asset + placement + dummy-seam
contract) and `src/world/landmarks/PropTable.ts` (shared placement engine, FROZEN —
never edit it). Base = lane branch `world-landmarks-forma` @ your worktree HEAD.
Run `npm ci` (takes seconds). `npx tsc --noEmit` and `npm run build` must stay green.

## Deliverables (only inside YOUR owned paths)

Owned: `src/world/landmarks/AbbeyYard.ts` · `src/world/landmarks/TrainingDummy.ts` ·
`public/models/landmarks/abbey-yard/*.glb` · `docs/references/forma/src/landmarks/abbey-yard/**` ·
`docs/references/forma/renders/landmarks/abbey-yard/**` ·
`tools/daytona/scenarios/landmarks_abbey_yard.cjs` · `playtests/round3/world-landmarks-forma/abbey-yard/**`.
Anything else (main.ts, PropTable.ts, index.ts, other families, world/ui/combat files) is
READ-ONLY. Do NOT spawn sub-workers.

### 1. Forma assets (binary `/usr/local/bin/forma`; `forma spec` is the language ref)
Build low-poly stylized Classic props, Z-up while modelling, exported Y-up:
- `lion_banner` — Stormwind blue/gold lion banner on a tall timber pole w/ crossbar (pair-placeable),
- `courtyard_lantern` — wrought-iron post lantern, glass pane `emissive=(1.0,0.78,0.45)` intensity ~2,
- `training_dummy` — wooden post + straw-sack torso + burlap head, base skirt (2 variants OK),
- `weapon_rack` — A-frame rack with 2-3 axes/swords/spear butts,
- `anvil_forge` — anvil on stump + hammer + quench tub.
Per model: `forma eval --scene --strict --critique --out <file>.glb --render <file>.png
--view quad --size 512 <file>.forma`. Budget **< 3000 drawn tris / < 150 KB / ≤ 8 materials**
(use the tris/KB check from `docs/references/forma/build.sh`). Watertight `WT=ok NM=0` or re-cut.
Datum = footprint centre at ground; front faces +Z (rotY 0). Commit the `.forma` sources AND
the quad render PNGs.

### 2. Placement table (fill `PROP_TABLE` in AbbeyYard.ts)
Anchors: `ABBEY.plaza (0,20)`, `ABBEY.gate (0,28)`, `ABBEY.llanePorch (10,-6)`, terrace top ~1.45.
Yard dressing beside the plaza paths and hall-of-arms porch — never in door paths, never
blocking the gate sightline from the spawn road, never duplicating existing rows in
`src/world/FormaProps.ts`. Every row `y:'ground'` (ctx.y honours the abbey terrace built
surface; probe `game.world.ctx.y` for any row you doubt — floaters are a QA P1 audit item).
Tier policy: lanterns/banner pairs mostly 'low'/'full'; keep ≤2 hero rows 'minimal'.

### 3. Attackable training dummies (the gameplay deliverable) — `TrainingDummy.ts`
Follow the CONTRACT'S "Training-dummy combat seam" section exactly: a full `Mob` record
(`defias_thug` kind, name 'Training Dummy', hp 42, dmg [0,0], swingTime 999, xp 0, no drops,
speeds 0, leash 999) pushed into `RT.enemy.mobs`, `registerPickable(root,'mob',id)`, wobble
via `bus.on('combat.hit')` impulse + a tiny registered System (registers after start():
init runs immediately, runs AFTER EnemySystem each frame) oscillating `root.rotation.z`
while alive. Spawn 2-3 dummies on the hall-of-arms porch yard using `game.world.ctx.y` for y.
Result you MUST verify: Tab/click targets it, auto-attack swings show white combat floaters,
the dummy wobbles per hit, at 0 hp it collapses, corpse persists ~25 s, respawns after ~12 s.
Known accepted warts: `+0 XP` floater, possible minimap dot. No quest progress (verify by
checking no quest counter fires — kind defias_thug has no kill counter).

### 4. Evidence (browser runs on Daytona — NOT local SwiftShader)
`source /root/.daytona_env && DAYTONA_API_KEY=$DAYTONA_KEY python3 tools/daytona/run_playtest.py
--name l3-abbey-yard-<n> --src . --scenario script --script tools/daytona/scenarios/landmarks_abbey_yard.cjs
--out playtests/round3/world-landmarks-forma/abbey-yard --budget 25m`
Write that scenario script (`node scenario.cjs <URL> <OUT>`, pattern-match
`tools/daytona/scenarios/forma_props.cjs` prelude: rAF frame-counted waits, bundle-name
provenance assert — your script must ALSO spawn `node /app/tools/gameplay_smoke.cjs <URL>` and
record its exit code). It must capture:
- before/after 1280x720 pair of the abbey yard sightline: same pose (`__WOW_DEBUG__.teleport`),
  one load with `?noland=1` (props off) one without → `abbey_yard_before.png` / `abbey_yard_after.png`;
- dummy video: teleport beside a dummy, click-target, swing until it dies + respawns;
  record ~20-30 s, encode `ffmpeg -c:v libx264 -crf 28 -pix_fmt yuv420p` to < 15 MB
  (`abbey_dummy.mp4`) — motion is the fix, this video is MANDATORY;
- fps at the abbey plaza sightline (teleport (0,22), the B2 hero pose) with family ON at
  boot tier + `?tier=low` for 15 s frame-delta sample → ≥10 fps required, record the number.
Commit the artifacts into `playtests/round3/world-landmarks-forma/abbey-yard/`.

### 5. Report
Commit on your branch, push it, `worker_done` with: branch name, sha, list of models + tris/KB,
falsifiable claims (exact command + expected output), e.g.
`npx tsc --noEmit` → exit 0 · `grep -c "minTier:" src/world/landmarks/AbbeyYard.ts` → ≥N ·
`node -e` GLB header readout · the Daytona scenario summary line (`pass: true`).
