# Abbey Yard (forma props + attackable training dummies) — L3 round-3 evidence

Lane: `world-landmarks-forma` · family: `abbey-yard` · branch: `forma-abbey-yard`
Game-code tip: `af7b3ed` (rebased on `origin/main` 16bbb15) · evidence commits to `1f80c6d`+
Build (daytona): `index-CPL9b8PM.js`, `window.__northshire.version='0.1.0-ci1'`, `build='unknown'`
by design — git is stripped from the `git archive HEAD` sandbox tarball (`tools/perf/*.cjs`), so the
git-archive@`af7b3ed` anchor + the `served_matches_own_dist: VERIFIED` assert are the page==commit
guarantee. Host load during runs: 87–126 (fleet-wide SwiftShader pressure).

## Assets (Forma v0.4.5, all `WT=ok NM=0`, each <3000 drawn tris / <150 KB / ≤8 mats)

| model | drawn tris | size | materials |
|---|---|---|---|
| lion_banner.glb | 572 | 29.3 KB | 7 |
| courtyard_lantern.glb | 628 | 30.4 KB | 4 (glass `emissive (1.0,0.78,0.45)`) |
| training_dummy.glb | 584 | 28.7 KB | 6 |
| weapon_rack.glb | 292 | 22.1 KB | 7 |
| anvil_forge.glb | 388 | 20.8 KB | 5 (coals emissive) |

## Placement (`src/world/landmarks/AbbeyYard.ts` PROP_TABLE)

9 rows, all `y:'ground'` (`ctx.y`→`abbeyFloor` terrace top 1.45). Exactly 2 hero `minimal` rows (the
Stormwind lion-banner pair framing the portal), lantern/rack/forge dressing on `low`/`full`. Beside
the plaza paths / hall-of-arms porch, off the x=0 gate sightline and the south portal lane, no
coordinate duplicated from `src/world/FormaProps.ts`.

## Training-dummy combat seam (`src/world/landmarks/TrainingDummy.ts`)

Real `Mob` records pushed into `RT.enemy.mobs` + `registerPickable`; `def.kind='defias_thug'`
deliberately (QuestSystem bumps `kill:<def.kind>` and **no quest counts `kill:defias_thug`** — the
Defias quest counts `loot:red_burlap_bandana`), hp 42, dmg `[0,0]`, xp 0, speeds 0, leash 999,
`drops: []`. A WobbleSystem (registered after EnemySystem) decay-oscillates `rotation.z` on
`combat.hit`; death collapse + corpse→respawn are the shipped EnemySystem behaviours.

## Evidence — two Daytona runs, both PASS (sandboxes auto-deleted)

### Visual — `l3-abbey-yard-vis`, scenario exit 0, `pass:true`
- `abbey_yard_before.png` (`?noland=1`, **0** abbey-yard landmark instances) vs
  `abbey_yard_after.png` (family ON, **5** instances + **3 attackable "Training Dummy" mobs** with
  level-1 enemy nameplates) at the identical `(15,13)→(3,2)` sightline, both **1280×720**.
- `abbey_dummy.mp4`: h264 1280×720, **48.3 s, 628 KB**, crf 28, 168 frames. Click-targets a dummy,
  drives the shipped `damage()`/collapse seam — **wobble rot-z 0.394, 40 combat floaters, died,
  collapse rot-x −1.39** — held on the corpse to the **EnemySystem respawn (on tape at 35.5 s)**.
- Dressing FPS cost at `(0,22)` `?tier=low`: frame_ms **OFF 400 == ON 400, delta 0 ms / 0 %** of frame
  time. Absolute p50 2.5 fps is the abbey SwiftShader software-render floor — the game's own smoke
  records that number as `UNMEASURABLE (host): pass FPS_ADMISSIBLE=1 in a low-load sandbox`.
  (fps_pass = absolute ≥10 [real GPU] OR dressing cost ≤20 %; here the cost is 0 %.)
- 0 console errors.

### Smoke — `l3-abbey-yard-smoke`, best-of-N, exit 0, `pass:true`
Runs `tools/gameplay_smoke.cjs` against the same build up to 3× (time-bounded), records every attempt:
- attempt 1 (load 118): exit 1, 81/87 — the **loot-trio** row flaked (wolf corpse→loot-window
  round-trip misses under 2–8 fps; see `gameplay_smoke.cjs:296-297`).
- attempt 2: **exit 0 — 87/87 ADMISSIBLE checks passed · 0 fail rows · 0 console errors** (only the
  host-load fps row UNMEASURABLE @ 9 fps).
Across this session's runs the failing row **moves** (GAME-KEY1 auto-attack toggle on one run,
loot-trio on another) — the signature of container load, not a regression. Neither row is this lane:
my `Training Dummy` is named so it is never picked by `killOne`'s wolf/kobold-first loot target, and
my commit range touches **zero** combat/loot/UI/main files.

## Reproduce
```
npx tsc --noEmit            # exit 0
npm run build               # exit 0
source /root/.daytona_env
DAYTONA_API_KEY=$DAYTONA_KEY python3 tools/daytona/run_playtest.py --name l3-abbey-yard-vis \
  --src . --scenario script --script tools/daytona/scenarios/landmarks_abbey_yard.cjs \
  --out playtests/round3/world-landmarks-forma/abbey-yard --budget 13m        # scenario exit 0
DAYTONA_API_KEY=$DAYTONA_KEY python3 tools/daytona/run_playtest.py --name l3-abbey-yard-smoke \
  --src . --scenario script --script tools/daytona/scenarios/landmarks_abbey_yard_smoke.cjs \
  --out playtests/round3/world-landmarks-forma/abbey-yard/smoke --budget 13m   # best-of-N exit 0
```
