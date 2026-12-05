# B10 — player avatar fidelity rebuild + nameplate/name CONTENT audit

Worker: GV-AVATAR (`task_0b69936b1a1c`), Level-3, lane **gameplay-data** (`src/entities/**`).
Baseline finding: `docs/BASELINE_DIRECTOR_CHECK.md` **B10 (P2)** — "Player avatar is a crude
flat-red blocky figure (no tabard detail, hard cube limbs) and looks lower fidelity than the
world around it." Style authority: `docs/LORE_AND_REFERENCES.md` §7 (palette) + §8 (the recruit is
a Stormwind militia volunteer — blue and gold, `#c9a13c` trim).

`tsc --noEmit`: **clean (exit 0)**. No files outside `src/entities/PlayerAvatar.ts`,
`src/entities/builders/Human.ts`, `src/entities/builders/geo.ts` were touched (`Props.ts` needed
no change). Nothing committed or pushed.

## What changed

### `src/entities/builders/geo.ts` — additive only (+31 lines, −0)
New house primitive, **no existing export signature or default behaviour changed**:

```ts
prim.taper(wt, dt, wb, db, h, cut = 0.045)   // 16 tris (a box is 12)
```

An 8-sided prism: chamfered corners plus a different top rect than bottom rect, open ends (they
always land inside a neighbouring joint), per-face normals from `computeVertexNormals()` on the
non-indexed buffer. This is the answer to "hard cube limbs": a limb now catches three lit facets
instead of one flat cube face. `Npc.ts`/`Enemy.ts`/`Props.ts` output is unaffected.

### `src/entities/builders/Human.ts` — new `buildHero()` (+~185 lines, `buildHuman`/`humanStyle` untouched)
Adds `export const HERO_HIP_Y = 0.9` and `export function buildHero(): HeroRig`. The hero is now
authored exactly the way `Kobold.ts`/`Wolf.ts` are — merged vertex-coloured parts, not a pile of
`new THREE.Mesh(new BoxGeometry())` — with **one hero-local material** (`charMaterial().clone()`,
`name: 'hero'`) plus one double-sided Lambert for the cloak.

* **Silhouette/content (lore §7/§8):** blue militia tunic (`0x2f4e9c`) → bright
  `PAL.stormwindBlue` **tabard** with `PAL.goldTrim` side trim + cross bar + a `PAL.stormwindGold`
  lozenge device and a skirt panel below the belt → leather belt with a brass buckle → mail
  shoulder yoke → steel **pauldrons with gold rims** → leather **bracers** + gauntlet fists →
  knee-high leather boots with a darker toe → **scabbard** hanging off the left hip → deep-blue
  cloak (`0x24407f`) → head with a chamfered jaw (narrow at the chin), nose, two eyes, brow-shadow
  fringe, hair cap and nape. Colour ladder runs dark hose → mid blue → bright tabard → gold → skin,
  so the figure reads at 30 m without textures.
* **Proportion bug found and fixed on the way:** the old hero stood **2.35 m above the feet**
  (2.53 m bounding box) while every NPC built by `buildHuman` is 1.85 m and the camera's own eye
  anchor is 1.55 m. The rebuilt rig is **1.92 m**. Half of "looks crude" was the hero being half a
  head taller than the whole valley.
* **Measured cost** (census taken from the live rig, `avatar_stats_*.json` in this folder):

  | | before | after |
  |---|---|---|
  | triangles | 450 | **568** |
  | draw calls (meshes) | 27 | **8** |
  | materials | 13 | **2** |
  | BufferGeometries | 27 | 8 |
  | height above feet | 2.35 m | 1.92 m |

  568 tris is inside the stated ~600 budget, and the frame got *cheaper*, not dearer: draw calls
  fell 27 → 8 and material switches 13 → 2, which is what actually costs on SwiftShader.

### `src/entities/PlayerAvatar.ts` — same public surface, new body + better poses
`name`, `position`, `yaw`, `moving`, `wading`, `animState`, `object3d`, `init()`, `update()`,
`playAttackAnim()`, `respawn()`, `die()` and the rig contract (`torso/head/armL/armR/legL/legR/
cape/hammer`) are unchanged, so `Combat.ts`, the spring camera, VFX's `combat.swing` arc and the
debug harness all keep working untouched.

* `buildBody()` delegates to `buildHero()`; `parts` (the death-fade list) is the builder's mesh list.
* **Idle is no longer a statue:** a 0.21 Hz chest breath now moves the torso, both shoulders, the
  head and the hammer; the right arm holds the weapon live and the hammer head tips on a slower
  clock (`-0.12 + sin(0.9t)·0.055`).
* **The swing reads:** three eased beats inside the same 0.5 s window — coil over the shoulder
  (arm −2.7 rad, torso −0.44 rad, off-arm counter-balance, head sights the target) → an
  **accelerating** strike (ease-in, so the impact frame is findable at 4 fps: arm +1.15 rad, torso
  unwinds to +0.30 rad, 9 cm step-in lunge) → follow-through settle. Attack duration is unchanged
  so no timing contract moved.
* Cloak flow rescaled for the new panel; hip constant moved to `HERO_HIP_Y`.
* **Fade-safety win, measured:** the fade now writes ONE cloned material. In-engine the death fade
  touched exactly **1 of the 70** vertex-coloured materials in the scene — the hero's. Had the
  merged bulk simply reused the shared `charMaterial()` (the obvious way to do 8-in-1), dying would
  have faded every NPC and mob in the valley. `respawn()` leaves no residual opacity.

## Evidence (all paths relative to the worktree root)

**Method / honesty note.** Port 4345 was used first and worked, but this worktree is shared: while
I was capturing, sibling workers saved `src/combat/**`, `src/entities/Enemy.ts`, `src/audio/**`
and Vite **full-reloaded the live page mid-shot** (`Execution context was destroyed`). Both sides
were therefore re-shot from two frozen copies of the tree served by `vite dev` on
`127.0.0.1:4348` (my `src/`) and `127.0.0.1:4349` (HEAD's `PlayerAvatar.ts` + `Human.ts` +
`geo.ts`, every other file identical) — so the pair differs only by my diff. Same Chromium
`/usr/bin/chromium` + SwiftShader flags as `tools/gameplay_smoke.cjs`, 1280×720, real click on
`#boot-card .boot-go`, `__WOW_DEBUG__.teleport(0, 34)` + `aimAt(0, 0)`, every shot settled on
**counted rAF frames** (house rule B23), 0 console/page errors on both sides. Harness:
`/tmp/opencode/gameplay-data/avatar/b10_shoot.cjs`. My three dev-server PIDs were killed by PID;
sibling servers on other ports were left running.

| Shot | What to look at |
|---|---|
| `b10_before.jpg` / `b10_after_closeup.jpg` | 4.4 m front, same camera: flat-red cube stack (gold necktie strip, 2.35 m tall) vs the blue-and-gold tabard recruit at 1.92 m |
| `b10_after_bust.jpg` | 2.4 m detail: tabard gold trim + lozenge, mail yoke, pauldron gold rims, bracer, chamfered jaw/nose/eyes/hair mass — no raw cubes in the limbs |
| `b10_after_side.jpg` | 90° profile: cloak behind, scabbard off the left hip, hammer clear of the arm, nose+hair silhouette |
| `b10_after_vista.jpg` | **the director's own framing** (`teleport(0,34)`+`aimAt(0,0)`, 7.4 m chase cam): from behind he reads as a Stormwind soldier and no longer looks cruder than Deputy Willem / the Stormwind Infantry next to him |
| `b10_after_walk.jpg` | sprint mid-stride: leg scissor, cloak flow, hammer in hand |
| `b10_after_swing_coil.jpg`, `b10_after_swing.jpg`, `b10_after_swing_follow.jpg` | the three beats of the swing. A 0.5 s swing at 4–8 fps is ~2 frames, so the harness advances the avatar's own attack clock to a named point of the curve and renders that pose — same code path, deterministic |
| `b10_after_death.jpg` | collapse + fade; `avatar_stats_b10_after.json → fade.materialsTouchedByDeath == ["hero:1→0.606 [HERO]"]` is the regression proof |
| `b10_pair_closeup.jpg`, `b10_pair_bust.jpg`, `b10_pair_vista.jpg`, `b10_pair_swing.jpg` | side-by-side crops for the Round-2 before/after comparison |
| `avatar_stats_b10_before.json`, `avatar_stats_b10_after.json` | triangle / draw-call / material census, fps, quality tier, console errors |

## tsc tail

```
$ npx tsc --noEmit
(no output)
exit=0
```

## Nameplate / NPC-label CONTENT audit (report only — `src/ui/**` was not edited)

Code read: `src/ui/Nameplates.ts` (`.np-lvl` + `.np-txt`, hp ticks, 19 m hostile cull / 14 m label
cull), `src/ui/Runtime.ts:177 mobLevelPrefix()`, `src/ui/Hud.ts:239` (target-frame badge) and
`:379-385` (cursor tooltip), `src/ui.css:331-355`, and our data `src/data/spawns.ts` + `src/data/npcs.ts`.

| # | What we render today (exact) | Classic 1.12 | Verdict | Fix (owner applies) |
|---|---|---|---|---|
| N1 | `lvl='??'` **and** `txt='?? '+name` for any mob ≥ player+3 → the plate prints **"?? ?? Defias Thug"** (`Nameplates.ts:81-83`). `mobLevelPrefix()` (`Runtime.ts:177`, `> playerLevel+2`) is the only rank concept in the build; the `elite: true` flag on the Garrick row of `SPAWNS` is read by nothing. | one `??` where the level goes; `Elite`/`Rare` prefixes exist for elite/rare units | **the one real content defect**: a doubled `??` on exactly the two mobs a level-1 recruit meets (Defias Thug 4, Garrick 5), plus dead elite data | data half in this report's follow-up §1 (`rank?: 'Rare'｜'Elite'｜'Rare Elite'` on `MobStats`); UI half in follow-up §2 (stop printing `??` twice, prefix the rank). Garrick Padfoot is **not** elite in 1.12 → delete the dead `elite: true` rather than honour it |
| N2 | tooltip `Level ${lvl} ${mobClassLabel(m.kind)}`, and `mobClassLabel` (`Hud.ts:463`) collapses everything that is not a wolf to `'Humanoid'` | `Level 4 Kobold` — the kobold **family**, not Humanoid | real content defect, and the string is invented in the UI layer instead of living in data | `creatureType: 'Kobold'｜'Humanoid'｜'Beast'` as a `MobStats` field (follow-up §1) and print it (follow-up §3). Per your ruling: **data**, not a hardcoded ui map |
| N3 | friendly NPC label = `def.name` only, gold `#ffd94a` (`Nameplates.ts:104-105`, `ui.css:350`) | vanilla prints **no** friendly names in world (inter-friendly-names was off); what it does have is the mouseover tooltip `Name, Level N` + the yellow quest line | **accepted as-is** — our label is a deliberate legibility courtesy, so it gets **no `??` and no level**; the tooltip already carries `Talk to …` + the quest line | none (recorded so nobody "fixes" it later) |
| N4 | plate colour: hostile red `var(--hostile)` always, warm `#ff5b3c` when `mob.aggroed` | red hostile / yellow friendly / green players, but on nameplates vanilla only ever draws hostile units | matches: everything we plate **is** hostile, and the aggro shift is a real gameplay cue | none — **do not** add neutral/friend tiers |
| N5 | `MOB_MAX = 19 m` | spec §8 "~19 m" | correct | none |
| N6 | one continuous hp bar under the name | 1–3 health ticks | rendering, not content | B9 lane (`ui-vfx-contract`) |

## Follow-up requests (exact patches, outside this worker's file ownership)

**1. `src/data/spawns.ts`** — rank + creature family as data (my half of N1/N2, you apply):

```diff
 export interface MobStats {
   name: string;
   level: number;
+  /** Classic nameplate rank prefix. 1.12 Northshire has no elite unit, so this stays
+   *  undefined everywhere except a genuinely elite mob — see lore §6. */
+  rank?: '' | 'Rare' | 'Elite' | 'Rare Elite';
+  /** Classic creature family shown in the tooltip line (kobold is its OWN family). */
+  creatureType?: 'Kobold' | 'Humanoid' | 'Beast';
   hp: number;
```

then one field per bestiary row: `creatureType: 'Kobold'` on `kobold_vermin` / `kobold_worker` /
`kobold_laborer`, `'Beast'` on `timber_wolf` / `young_wolf`, `'Humanoid'` on `defias_thug` /
`garrick_padfoot`; and delete `elite: true,` from the Garrick row of `SPAWNS` (read by nothing,
and wrong for 1.12).

**2. `src/ui/Nameplates.ts:81-83`** — kill the doubled `??`, honour the rank:

```diff
-      const prefix = mobLevelPrefix(mob.level, level);
-      lvl.textContent = prefix ? '??' : String(mob.level);
-      txt.textContent = prefix ? `${prefix.trim()} ${mob.name}` : mob.name;
+      const outscaled = mobLevelPrefix(mob.level, level) !== '';   // '??' lives in the level field only
+      lvl.textContent = outscaled ? '??' : String(mob.level);
+      const rank = mob.stats.rank ?? '';
+      txt.textContent = rank ? `${rank} ${mob.name}` : mob.name;
+      slot.el.classList.toggle('ranked', rank !== '');
```

with `src/ui.css`: `.np.ranked .np-name { color: var(--gold); }` if you want Classic's gold
elite/rare name. (Or delete the `rank?` field entirely and N1 shrinks to "remove the doubled ??".)

**3. `src/ui/Hud.ts:382`** — family from data:

```diff
-        <div class="tt-sub">Level ${lvl} ${mobClassLabel(m.kind)}${…}</div>
+        <div class="tt-sub">Level ${lvl} ${m.stats.creatureType ?? mobClassLabel(m.kind)}${…}</div>
```

**4. Not needed by this lane.** No hook, contract or world change was required for the avatar; the
rig API is byte-compatible with what `Combat.ts` / `VfxSystem.ts` / the harness already call.

## Known-good things NOT touched
`Enemy.ts`, `Npc.ts`, `combat/**`, `data/**`, `quests/**`, `audio/**`, `core/**`, `main.ts`,
`state/types.ts`, `ui/**`, `world/**`, `vfx/**`, `tools/**`. `git diff --name-only` for this worker
is exactly: `src/entities/PlayerAvatar.ts`, `src/entities/builders/Human.ts`,
`src/entities/builders/geo.ts` (other entries in that command's output belong to sibling workers
running in the same worktree).
