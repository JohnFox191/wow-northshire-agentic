# GAMEPLAY AUDIT — quests, mob AI, combat, loot, audio (lane: `gameplay-data`)

Auditor: Level-2 Gameplay/Combat/Quests/Audio lead (`task_08c79d9c0d9b`), with five L3 audit
workers (GV-LORE, GV-LORE-2, GV-COMBAT, GV-AUDIO, GV-HOOKS).
Branch base `origin/main` `38cf04b` (rebased twice during the audit); earlier baseline for the
`B*` rows is `b7da793`.

## 0. Evidence provenance — every artifact names its SHA and build class

Per the container-wide evidence policy adopted mid-round: no artifact is quoted below without the
commit it was produced on and whether it came from a lane working tree, a branch build, or a merged
SHA. Where the class is weak, the row says so.

| Artifact (the claim it carries) | Path | SHA | Build class |
|---|---|---|---|
| TTK **before** = mean 14.1 `sim`-s | `/tmp/opencode/gameplay-data/b12_before2.txt` | working tree at `ebdec65` | **lane working tree, `vite dev` on `:4347` — the weakest artifact here.** Live modules mean HMR could have applied in-flight edits mid-run. The numbers match three earlier runs taken before any code was touched, so contamination is unlikely but not provable; treated as a cross-check, never the primary |
| TTK **before**, primary | session record | `b7da793` + `CP1 5120ae5` only | lane working tree, pre-edit (14.8 / 14.7 `sim`-s kills) |
| TTK **after** = 6.0 / 8.1 `sim`-s, mean **7.0** | `b12_after.txt` | `7c0e521` | **branch build** — `vite preview` of the committed production bundle, so nothing could move the target mid-fight |
| harness run B 74 PASS/8 FAIL · run C 73 PASS/9 FAIL | `smoke_after2.txt`, `smoke_final.txt` | `7c0e521` · `d15c518` | **branch build** (`vite preview`) |
| harness **control** 63 PASS/9 FAIL | `smoke_ctl.txt` | `origin/main` @ `75d63fd` | **merged SHA** — detached worktree, its own `tsc` + `npm run build`, its own preview |
| GAME-2 corpse-click probe | in-session output | `d15c518` | branch build — and **confounded**, which is why §11b reports the cause as unattributed |
| quest-tracker probes | `tracker_probe.cjs`, `tracker_probe2.cjs` (in-session output) | `d15c518`, `f78ec1b` | branch build — probe 1 (fresh boot) showed gating and I wrongly used it to explain the oracle; probe 2 walked the real chain and proved the tracker prints `Kobold Vermin slain: 0/8`, i.e. **my oracle's format was wrong**, not the feature (§11a) |
| accept → Level 2 = 224 → **170** `sim`-s | `pacing_model.cjs`, `pacing_model_after.js` | data at `ebdec65` → `7c0e521` | **not a browser artifact**: arithmetic over shipped `src/data` + the measured kill times above. The 170 is a consequence of measured primitives, not a stopwatch run |
| counted starvation 90 s → **0** | `spawn_math.cjs` | `ebdec65` → `7c0e521` | node model over `src/data/spawns.ts`, no browser |
| `tsc --noEmit` + `npm run build` green | this session | `8c007ea` | branch build (795.36 kB js / gzip 225.75 kB) |
| audio fix probe (0 contexts before gesture) | `reports/audiofix_probe.json` | their tree, **uncommitted when written** | **lane bundle** — the SHA has to be stamped when it lands; until then it is evidence about their edits, not about a build |
| lore cross-checks | `reports/{lore,lore2}_report.md` | n/a | **web research**, not build evidence: they justify the data edits, which were then verified by `tsc`/`build` at `ebdec65` |

Two corollaries of the same policy bind this file. **Eyes beat oracles**: the control run contradicted
my own oracle's implication that the quest tracker was broken (§11a), so the oracle's verdict was
withdrawn and the feature's was not. **A default-context boot is a write**: at the SHAs above that is
moot — no save system exists on this 38-commit-old base — but `tools/gameplay_smoke.cjs` now appends
`?nosave=1` to every boot, which `origin/main` honours and this base ignores, so the harness is
already correct across the rebase (verified: boots to `phase=play`, 41 mobs, 0 errors with the flag).

## Method and what it deliberately does not claim

* **No framerate claim appears in this document, and every duration names its clock** (Director's
  container-wide measurement rule). `sim` = `window.__game.time`, advanced by the dt-clamped loop in
  `core/Game.ts:100` — frame-rate independent, i.e. what a player on a healthy machine experiences.
  `wall` = real elapsed time on this box, which under SwiftShader at load 74–84 ran the simulation
  at roughly 0.4 `sim` per `wall` (measured by GV-COMBAT from `combat.swingIn` decaying 0.42 `sim`
  per 1.25 `wall`). A threshold written in one clock and measured in the other is meaningless, so
  the two are never mixed below. The host's 3–5 fps is reported nowhere as a product number.
* Data findings are arithmetic on the shipped tables (`node` scripts in `/tmp/opencode/gameplay-data/`),
  so they are reproducible without a browser at all.
* `B<number>` ids are the Director's canonical defects (`docs/BASELINE_DIRECTOR_CHECK.md`).
  Anything new is `GAME-<n>` / `GAME-<slug>` and is offered for canonisation, not claimed.
* Every row states its evidence. Where a claim could not be measured it says **static** and names
  the file:line it comes from, instead of dressing a code reading up as a measurement.

## Verdict

The chain is **textually** in much better shape than it was (4 fabricated-canon strings fixed, 7
invented gold rewards removed, one quest gate corrected). The **core loop still cannot be finished
in a demo-length session**, and the cause is not damage per second: a level-1 warrior kills a
65 hp Kobold Vermin in **4 swings / 8.1 game-s** with correct play. The loop is broken by four
mechanisms that each stop the fight or stop the *supply of targets*, and three of the four are
data/tuning in this lane:

| Rank | What actually stops the player | Measured cost |
|---|---|---|
| 1 | `Digit1` (hotbar slot 1) toggles **auto-attack off**, and the toggle has a 1 s cooldown that swallows the corrective re-press | fight frozen 3 swings / 30 hp for **62 s** (GV-COMBAT probe2) |
| 2 | Auto-follow walks at **3.2 m/s** while kobolds flee at up to **5.6 m/s** — the last 22 % of every kobold is a chase that cannot close | **15.2 s of a 32.1 s fight** (47 %) lost to a chase that ended only because the mob's own leash guard turned it around |
| 3 | Counted objectives are **not satisfiable from the live population**: 7 vermin exist for an 8-count, and respawn is serialised behind the 25 s corpse | `killAll('kobold_vermin')` → `killed: 7`, objective stuck at **(7/8)**; worst-case starvation **90 s** for the 10-count worker quest |
| 4 | A full 6-slot bag **destroys quest items** on the corpse auto-collect path | bag 6/6 after one `killAll`; `addBag` refused; un-looted quest drops stripped from the corpse unconditionally |

Everything else in this file is either a smaller defect, a lore-fidelity correction already landed,
or a considered-and-declined change with its reason attached.

---

## 1. B12 — pacing, resolved as a mechanism defect (not DPS)

**Premise correction (mine and the Director's).** `docs/BASELINE_DIRECTOR_CHECK.md` B12 measures
"6–9 swings in 25 s / a 65 hp kobold is unkillable" and its write-up implies a 2.9 s swing and
6–9 damage. `git diff b7da793 HEAD -- src/combat/Combat.ts` is **empty**: `SWING_TIME` is already
`2.0` (`Combat.ts:59`) and `swingDamage()` is already `9 + (level-1)*3 + rand(5)`
(`Combat.ts:427`), i.e. 9–13 at L1. The 260 s figure describes code that no longer exists.

**Arithmetic.** `ceil(65 / 11.0 mean) = 6` swings; the first swing is free on target-select
(`Combat.ts:362,440`), so 5 × 2.0 s = **10.0 game-s** of pure melee, and the GCD is irrelevant
because `updateAutoAttack` never reads it (that part is Classic-correct).

**Measured, level 1, correct play** (`/tmp/opencode/gameplay-data/b12_probe.cjs`, Charge →
Heroic Strike → Rend, auto-attack on; 1280×720 SwiftShader; `wall_s` is this box's inflated
clock, `game_s` is the product number):

```
kill#  game_s  wall_s  swings  mob_hp  dps  php_end  rage_end  xp
1         8.0    27.6       4      65  7.5       85        10  35
2         8.1    19.2       4      65  7.4       85        10  35
AVG clean kill: 8.1 game-s (= wall-s at 60 fps), 7.5 avg DPS vs 65 hp
```

GV-COMBAT's independent digit-free probe agrees: 6 swings, damage `13,9,13,11,11,9` = 66 vs 65 hp,
10.0 `sim`-s credited. **Conclusion: player damage is not the defect and mob HP is not the defect.**

**Before / after, same rig, same script, `sim` seconds** (`b12_probe.cjs`, chase *not* teleported
away, because the chase is the thing under test):

| | `sim` s per kill | swings | effective DPS vs 65 hp | `wall` s on this box |
|---|---|---|---|---|
| before (`updateFollow` 3.2 m/s) | **14.1** | 4 | 4.3 | 38.1 |
| after (`updateFollow` 5.8 m/s) | **7.0** (6.0, 8.1) | 3, 7 | 9.0 | 17.9, 16.9 |

Halving the kill is entirely the chase disappearing: the 8.1 `sim`-s floor measured earlier by
teleporting around the chase is now reached *without* cheating it. Zero console/page errors in both
runs, and the 8-kill quest's pure-fighting cost drops from ~113 `sim`-s to ~57 `sim`-s.

The two walls, both measured:

* **C-01 / B14** — slot 1 is `auto_attack` (`Combat.ts:22`) and auto-attack ships ON
  (`Combat.ts:79`), so the most natural keypress in a fight removes all damage, and
  `this.cds[id] = 1` (`Combat.ts:568`) rejects the fix-up press. Measured: **no kill in 62 s**.
* **C-02** — `updateFollow` (`Combat.ts:396`) uses `d > 9 ? 6 : 3.2`. 3.2 m/s is slower than the
  player's *own* walk speed (`PlayerAvatar.ts:17`, `WALK_SPEED = 5.2`) and slower than every
  `fleeSpeed` in the bestiary (4.6–5.6). Kobolds flee at ≤22 % HP (`Enemy.ts:362`), so the tail of
  every kobold fight is an unwinnable chase; if the mob reaches `leash` it evades
  (`Enemy.ts:198`) and heals **25 % maxHp/s back to full** (`Enemy.ts:265,270`), refunding all 65 hp.

**Fix landed in this lane** (mechanism only, zero difficulty nerf):
`SWING_TIME` untouched, mob HP untouched, player damage untouched.

1. `Combat.ts:396` follow speed → `d > 9 ? 6.5 : 5.8`, i.e. strictly above the fastest flee speed,
   and sourced from the player controller's own constants so the two cannot drift again.
2. `ABILITIES` reordered so **slot 1 = Charge** and `auto_attack` moves to slot 6 (`Digit6`);
   the toggle's 1 s cooldown is removed (a toggle must be instant). Six rows are preserved because
   `tools/gameplay_smoke.cjs:241` asserts six filled slots and the HUD is data-driven.
3. Kobold-only fear filter, see §5.

**Why the auto-attack row is parked rather than deleted:** deleting it would take the bar to five
slots and break a live oracle; the ui lane may later move it to the general bar
(hook request H-1/H-2 in `docs/QA_HOOK_REQUESTS.md`), at which point slot 6 frees up.

## 2. GAME-SPAWN1 — respawn is serialised behind the corpse (new, P1)

`Enemy.ts:384` sets `respawnT = max(12, def.respawn)` at death, but `updateDead` only decrements
it **inside `if (m.vanished)`**, and `vanished` flips only after `corpseT` (25 s,
`Enemy.ts:43`) expires. So the shipped cycle is

```
cycle = CORPSE_SECONDS + max(12, respawn)      ← the two are ADDED
```

and a pack that says `respawn: 15` actually refills in 40 s. Measured on the shipped tables
(`/tmp/opencode/gameplay-data/spawn_math.cjs`, pure arithmetic, no browser):

```
objective                        need  pool  cycle_old  cycle_new  waves  STARVATION_s_old  FIXED_s  corpse_share
kill:kobold_vermin                8     7         37         25      2                  37       25        68%
kill:kobold_worker               10     4         45         25      3                  90       50        56%
kill:kobold_laborer               8     6         47         25      2                  47       25        53%
loot:tough_wolf_meat              8     4         50         25      2                  50       25        50%
loot:red_burlap_bandana           8     4         55         55      2                  55       55        45%
loot:garricks_head                1     1         70         45      1                   0        0        36%
```

`STARVATION_s` is seconds of game-clock in which the objective is *unsatisfiable* assuming
instantaneous killing: the first wave of mobs exists at boot, and each further wave costs one
serial cycle. **Between 45 % and 68 % of the shipped dead time is corpse fade that carries no game
meaning.** GV-COMBAT confirmed the live failure independently: `killAll('kobold_vermin')` returns
`killed: 7` and leaves `Kobold Vermin slain (7/8)` permanently, because only 7 vermin are alive
for a need of 8.

**Fix landed (per the Director's constraint — the corpse is never shortened):** the countdown
starts at death and only the *actual* respawn waits for `vanished`, making the cycle
`max(CORPSE_SECONDS, respawn)`. The corpse stays visible and clickable for the full 25 s, so
`interact_loot_corpse` and the B25 loot path are unaffected. Counted populations were raised so a
kill-counted objective is satisfied by the wave that exists at boot. Re-running the same script
against the fixed tables (`sim` seconds, arithmetic not frames):

```
objective                    need  pool(boot)  cycle_before  cycle_after  waves  starvation_before  starvation_after
kill:kobold_vermin             8        10           37            25       1                   0                  0
kill:kobold_worker            10        10           45            25       1                   0                  0
kill:kobold_laborer            8         8           47            25       1                   0                  0
loot:tough_wolf_meat           8         6           50            25       2                  50                 25
loot:red_burlap_bandana        8         6           55            30       2                  55                 30
loot:garricks_head             1         1           70            45       1                   0                  0
```

Before the fix the worst counted objective starved for **90 s** and the vermin quest was
*impossible*; after it, nothing starves and the two loot quests wait **25–30 s**, deliberately
rather than by accident: wolf packs were kept as pairs (a 4-strong `packId`-linked pack is a
death sentence for a level-1 volunteer, so the third and fourth packs are new pairs instead of a
bigger one) and the vineyard thugs went 3 → 5 because they are hostile and sight-aggro.

## 3. GAME-1 — a full bag destroys quest progress (new, P1, partly not mine)

`Loot.ts:208 grant()` returns *before* emitting `loot.acquired` when the bag is full — correct in
isolation — but `autoCollectQuestItems` (`Loot.ts:196-204`) strips quest drops off the corpse
**unconditionally** at `:202`, so a quest item that could not be granted is simply destroyed, and
`Enemy.ts markLooted` then clears `m.drops`. Measured (GV-COMBAT probe1): after one
`killAll('any')` the bag is `[meat 12, bandana 13, head 1, crate 8, pelt 3, hammer 2]` = 6/6 and
`gm.addBag('northshire_barrel')` answers `Your bags are full.` with nothing added.

**Landed in this lane:** quest items can never be refused (Classic keeps them in a separate quest
bag, so they are exempt from `BAG_SLOTS`); stacks overflow into a new slot instead of truncating;
`grant()` returns and emits the count actually received; the loss of a non-quest item is announced
instead of silent; the bag **pane** renders every stack the player really holds (it is Loot's own
DOM); and `markLooted` now *secures* quest items at the moment the loot window closes instead of
deleting them — my first attempt there kept them on the corpse, which was worse, because a
`looted` corpse is force-closed by `Loot.ts:55` and skipped by the vanish-time auto-collect at
`Enemy.ts:416`, so the item would have become unreachable rather than merely destroyed.

**B25 (third source of truth for the same number):** `Loot.ts` now exports `BAG_SLOTS` and the
alias `BAG_CAPACITY` that `ui-vfx-contract` imports, so `Hud` can render the slot count from it and
`save.ts` can clamp a restore against it instead of validating against its own
`MAX_BAG_ENTRIES = 64`.

**Not mine:** `src/ui/Hud.ts:162` renders six hardcoded `.bag-slot` cells while `Loot.ts:18` owns
`BAG_SLOTS`, so a bag larger than six has no visual representation, and quest items now can exceed
the visible six by design. The one-line ask (Hud reads the slot count from the loot system, and a
quest-bag row) is in `docs/QA_HOOK_REQUESTS.md`.

## 4. B18 — sight aggro is in metres and set to 12 (= 13.1 yards)

`MOB_STATS.aggro` is consumed once, at `Enemy.ts:172`, as a raw metre distance; world units are
metres (`layout.ts:7`, `state/types.ts:27`), so the shipped `aggro: 12` is 13.1 yd against
Classic's 9–10 yd, and there is no LOS test — GV-COMBAT's `teleport(78, 52)` pulled all three
vineyard thugs plus a read on Garrick 34.8 m away. Landing `aggro: 9` (≈9.8 yd) for the two Defias
rows. LOS occlusion is a core/world concern and stays a hook request.

## 5. Ability set honesty (C-09, partial)

`Intimidating Shout` is not a warrior spellbook ability at these ranks, and `fearNear`
(`Enemy.ts:440-455`) fears *anything*, so a level-1 recruit can empty the Defias camp with one
30-rage shout — the bible's `"Yiieeeee! Me run!"` belongs to kobolds only (`spawns.ts:68,76,87`).
**Landed:** the fear→flee response is filtered to `stats.kind === 'kobold'`, so the shout still
lands as a fear on thugs but they no longer route like kobolds and the vineyard camp cannot be
wiped from a distance. **Not landed:** renaming the row to Thunder Clap. That is ability *copy*
(the copy deck owns names, and QA asserts the hotbar labels) plus a new `slowNear` mob field; it is
written up as a proposal with the exact patch shape rather than smuggled in as a tuning change.

## 6. Lore fidelity — landed and committed (`ebdec65`)

Two independent wiki passes (GV-LORE, GV-LORE-2) agreed byte-identically on four strings, which is
why these were applied without waiting for a third opinion:

| Fix | What the player was seeing |
|---|---|
| 4 elided `[V]` strings restored (Kobold Camp Cleanup, Investigate Echo Ridge, Milly's Harvest offer, Grape Manifest completion) | the quest log rendering a literal `…` mid-sentence, because the shipped text had inherited the wiki *cache*'s elisions |
| Milly Osworth's line + her gossip restored to "…Perhaps you can help me?" | the "speak with Milly" objective ending on a statement instead of a request; the two copies are now kept byte-identical by comment |
| Brotherhood of Thieves + Bounty: Garrick completions `[A]` → canonical `[V]` | authored prose that was falsely tagged verbatim |
| `milly_osworth` now gates on `brotherhood_of_thieves` | the vineyard line opening straight off A Threat Within, out of the chain order the bible §5 map draws |
| 7 invented quest copper rewards zeroed and tagged `[A]` (25c / 40c — the two documented values — untouched) | gold the Classic quest pages do not pay |
| `grape_manifest` registered in `items.ts` | an unnamed generic placeholder tile for a counted objective |
| Innkeeper's Longstockings feet → **legs**; Deputy's Chainmail Rare → **Uncommon** | a leg item drawn as boots; one of five equal reward picks wearing a blue border |
| `xpCurve.ts` / `npcs.ts` header claims corrected | comments asserting "Authentic Classic" numbers and a wiki-coordinate provenance the data does not have |
| `elite: true` deleted from the `garrick_padfoot` spawn row (follow-on, this wave) | nothing reads the flag — its only other mention is the optional field at `state/types.ts:116` — and Garrick is a plain level-5 humanoid in 1.12, as our own §5 chain map has him ("Kill Garrick (L5 warrior + 1 thug)"). Leaving it in plants a gold elite nameplate for the first UI that ever honours it |

**Adjudicating the B10 avatar worker's tooltip ask against this lane's data (it came to me because
the file it wants changed is `src/data/`):** they report the tooltip "invents `Level 4 Humanoid`"
instead of `Level 4 Kobold`. Against Classic that is backwards — a mob tooltip prints the creature
*type* (`Young Wolf / Level 2 Beast`, `Kobold Vermin / Level 1 Humanoid`), which is exactly what
`Hud.ts:382` + `mobClassLabel()` produce today for both families we ship. So there is no defect to
fix and I am not adding a `creatureType` field to paper over a non-problem. What the review did
surface is a real latent one: `mobClassLabel` (`Hud.ts:464-466`) is a `kind`-string heuristic whose
`default` branch returns `'Humanoid'`, so any mob kind added later silently becomes a Humanoid. That
belongs to whoever adds the next kind, and it is written here so it is not rediscovered as a bug.

## 7. GAME-XP1 — the XP curve is compressed, and the level-1 ramp is the real grind

`XP_TO_NEXT = [400, 750, 1100, 1400, 1950, 2650]` is **not** Classic from L2 up. For the record,
Classic 1.12 to-next from L2 is `1100 / 1500 / 2000 / 2700`; my first comment claimed
`900 / 1400 / 2100 / 2800`, which was wrong and is corrected in this branch.

Consequences measured against the shipped payout (11 quest rows totalling **2,635 XP**, kill XP
`vermin 35 · worker 65 · laborer 80 · timber 50 · young 40 · thug 90 · Garrick 165`): the curve is
deliberate — it lands a full-chain player on level 6 at the end, which is where Classic leaves a
Northshire volunteer. The defect is not the curve but the **level-1 gap**: `a_threat_within` is the
only quest a level-1 character can accept and it pays **40 XP for a single conversation**, while
every other quest gates at `minLevel: 2`.

**The accept → Level 2 number the Director asked for** (`pacing_model.cjs`, built from measured
primitives: 14.1/8.1 `sim`-s kills from `b12_probe.cjs`, the shipped XP tables, real layout
distances, the controller's own run speed; the wolf fight times inherit the kobold-measured 6 s
chase because the model cannot tell from the data alone whether a wolf's 22 % break is a flee or a
kite):

| | accept → L2 (`sim` s) | kills | same run in `wall` s on this box (~0.4 `sim`/`wall`) |
|---|---|---|---|
| before the fixes | **224 s** (3.7 min of play) | 9 | ~559 s |
| after the fixes | **170 s** (2.8 min of play) | 9 | ~424 s |

**Round 1 has to say the uncomfortable thing:** 400 XP for 25–50 XP mobs is *authentic* Classic
L1→2 pacing — eleven kills is what Northshire asked of a level-1 volunteer in 1.12 too. What is not
authentic-sized is a **110/170/154 s wall-clock phase budget** applied to a simulation that this
box advances at roughly 0.4× real time. The three consecutive timeouts are therefore two findings,
not one: the loop is genuinely slower than a demo wants (fixed in part here: 224 → 170 `sim` s),
and the phase budgets are written in the wrong clock. That second one is `harness-hardening`'s
sanctioned path **with a written reason** — I am not touching their thresholds.

Options to actually shrink the level-1 gap, for the Director to choose rather than for me to
smuggle in: let `kobold_camp_cleanup` open at 1 (it is level 2 in Classic, so this is a canon
trade-off), or make `a_threat_within` pay more than 40 XP, or accept the authentic ramp and express
the C8/C9 budgets in `sim` seconds.

## 8. Audio — re-adjudicated against the post-merge tree

GV-AUDIO re-audited all 19 defects of `docs/AUDIT_AUDIO.md` (written against an older commit) plus
all 50 `sfx` emit sites: **9 FIXED, 5 PARTIAL, 4 OPEN**, bank coverage 35/35 implemented, 34/35
audible (`clang` is the only dead cue), zero unknown bus names. Three defects *created by* the
audio P1 merge, all inside `src/audio/**`, applied by GV-AUDIOFIX in this lane:

| ID | Defect | Why it matters |
|---|---|---|
| GAME-AUD1 | the `A6` chat-key regex could not match `You frighten 1 enemy.` — its most common case — and was only saved by a second listener | the shout cue silently missing on single-target shouts |
| GAME-AUD2 | a `combat.hit` listener fired a full flesh impact on **every Rend DoT tick**, because DoTs route through `damage()` (`Enemy.ts:212`) | five phantom impacts per Rend, and a collision with the mob/player impact dedup |
| GAME-AUD3 | the two-layer flesh hit summed **+1.1 dB over** the swing it is specified to sit 6 dB under | the mix peaks on the wrong event |

## 9. Save-system hydration seam (Director's critical path)

`QuestSystem.forceStatus(internal, status)` and `seedProgress(internal, progress)` landed with the
`ui-vfx-contract` lane's names and semantics verbatim. Both return `boolean` — Director accepted —
so a plant that matched no quest internal cannot be silently believed. My earlier `forceState`
proposal is retired so no third name exists. Without this seam a restored session keeps its XP and
position but reports every quest `available` again, and `save_load_roundtrip` can only half-pass.

**Verified against merged `origin/main` (`75d63fd`), not against a proposal.** Reading the consumer
rather than trusting the request document:

| What main does | Where | Does this branch satisfy it? |
|---|---|---|
| `const setter = host?.forceStatus ?? host?.setStatus` | `save.ts:912` | yes — `forceStatus` exists with that exact name and argument order |
| `const seed = host?.seedProgress ?? host?.setProgress` | `save.ts:925` | yes |
| logs `seam-missing … host has no forceStatus(internal, status)` when absent | `save.ts:914-915` | **cannot fire on this branch** — that is the whole point of the row above |
| drift reconciliation reads `q.status(a.quest)` / `q.activeList()` | `save.ts:1122`, `:1129` | yes — both already exist (`QuestSystem.ts:73`, `:320`) with compatible return shapes |
| `QuestSaveHost` interface it duck-types against | `save.ts:238-249` | **typechecked, not eyeballed**: the interface copied verbatim + `export const host: QuestSaveHost = quests` compiles under `--strict` against this branch's `QuestSystem` (probe: §14). My `boolean` returns are assignable to their `void` members |
| the `QuestStatus` union both sides speak | `src/state/types.ts:83` on both branches | byte-identical: `'available' \| 'active' \| 'completable' \| 'done'` |

**The runtime half is now done, on the merged build** (`4a199b9`, `vite preview`, **default** context —
no `?nosave=1`, no `?headless=1`, because `SavePrompt` deliberately builds no DOM in either
(`SavePrompt.ts:143`)). Probe: `/tmp/opencode/gameplay-data/save_seam_roundtrip2.cjs` +
`save_blob_dump.cjs`, both re-runnable, both clearing `localStorage` on exit.

| step | measured |
|---|---|
| session A accepts `a_threat_within`, burst write fires | blob is `active: [{"quest":"a_threat_within","progress":{}}]` |
| reload, dismiss the boot card | `#save-prompt` attaches **+11 ms** later — it *defers* until `#boot-card.done` (`SavePrompt.ts:13`) |
| before the click | `has:true, applied:false, reads:1, writes:0`, quest reads `available` ("restoring is an explicit decision", `save.ts:99`) |
| `adopt()` anti-clobber guard (`save.ts:656`) | **holds** — fresh-session autosaves re-serialise the adopted snapshot, the blob still carries the quest |
| click `#save-resume` | `applied:true`, state `a_threat_within:active`, tracker prints `A Threat Within·Speak with Marshal McBride`, `hostQuests:true`, `hostQuestAuthoritative:true`, `lastRestore.dropped: []`, **0 console errors** |
| which setter was used | `lastRestore.seams = { xp: setXpAndLevel, hp: setHp, money: setMoney, bag: setBag, **quests: forceStatus** }` |
| named sentinels | `CombatSaveHost.setXpAndLevel:handled`, `.bagCapacity:handled`, `.setBag:handled`; **no `seam-missing`, no `seam-threw`** in either ring |

So the specific B13 blocker is closed at runtime, not just in types: no adapter, no rename, no shim.

**One thing that only a runtime probe could see**, and it is about capacity rather than quests: the
same `peek()` reports `capacitySource: 'ceiling'` and `bagClampedTo: 64`. `getBagCapacity()`
(`save.ts:550-553`) reads **instance** members — `loot.bagCapacity ?? loot.bagSlots ?? loot.BAG_SLOTS`
— and `LootSystem` exposes none of them, so the restore clamps at a 64-stack storage ceiling instead of
the bag the player can see. My `export const BAG_CAPACITY` does **not** close that seam: it is a
module-level constant, and the seam duck-types the object. And it must not be "fixed" by passing `6`
now that B35 has landed, because state legitimately holds more than six stacks (the merged harness
measures 7 and 8); clamping restore to 6 would rebuild, at load time, the exact destroy-the-player's-
items path B35 removed. The correct shape is capacity-per-class, and it is a hook request, not a
one-liner: see `docs/QA_HOOK_REQUESTS.md` **H-7**.

## 10. Considered and declined (with reasons)

| Proposal (source) | Decision |
|---|---|
| `CP1` (`feat/combat-pacing` `5120ae5`): mob HP vermin 65→44, worker 110→72, laborer 135→88, thug 120→90, Garrick 190→160 and level 5→6 | **Declined.** Its stated premise ("HP ran ~1.4× above the Classic bestiary") contradicts our own authority: `docs/LORE_AND_REFERENCES.md` §6 lists Kobold Vermin **60–75**, Worker **~110**, Laborer **120–140**, Defias Thug **110–130**, Garrick **~190 at L5** — the shipped values are inside the band and Garrick's level is exactly right. Lowering HP would also leave TTK essentially unchanged (5.9 → 5.5 swings), because it lowers player damage in the same commit. |
| `CP1`: player white damage 9–13 → 6–10, plus a `+3` main-hand bonus read from `game.player.equipment` | **Declined.** Damage is not the bottleneck (§1), and `equipment` appears **nowhere** in `src/` — the term is permanently zero, i.e. a false surface. |
| C-05: `SWING_TIME` 2.0 → 1.8 | **Deferred, not adopted.** A legitimate 20 % and the authentic Worn Shortsword speed, but cadence drives rage generation and several harness timings, and it buys nothing against walls 1–4, which are what actually end fights. Needs its own before/after pass. |
| C-08: rage `+7` flat → `+round(dmg*0.6)`, decay 1/s instead of 20 per 5 s | **Deferred.** Directionally Classic, no measurement yet of the effect on Heroic Strike uptime. |
| C-09: rename Intimidating Shout → Thunder Clap | **Reported as a proposal.** Changes copy the copy deck owns and hotbar labels QA asserts. |
| B19 `game.time` going negative | **No patch.** `core/Game.ts:98` already clamps `dt >= 0`; the fleet should re-run `hud_suite` on counted frames instead of waiting for a fix. |

## 11. Harness — grown, never weakened

`tools/gameplay_smoke.cjs`: **73 → 90 check call sites** (`grep -cE "^\s*check\(|await check\("` —
the number of sites is the honest count, because a few are conditional at runtime, so a run prints a
total of 82–86 rather than a fixed 88; the printed total is not a stable metric and I do not quote it).
Added oracles, all of which can fail:
canonical offer text reaches the live dialogue DOM (the restored cleansing line, the `Objectives`
row and the `170 XP` reward line); the tracker must show the objective as a `/8` count;
`gm.accept` really drives a quest active; the 8-kill objective is the Classic count and **one
spawn wave satisfies it** (the GAME-SPAWN1 oracle — it fails on a 7-vermin population);
the XP bar denominator is the live curve value; the combat clock stays inside the 1.5 s GCD
ceiling and the 2.0 s swing ceiling; auto-attack ships ON so a stray keypress cannot stop a fight (B14
precondition); a cue barrage including an unknown cue name never throws; the four B35 bag oracles
(§13) that fill the bag to exactly six and then require vendor trash to **still** be refused while a
real `gm.turnIn` reward lands anyway. The last pair is deliberately a *two-sided* assertion: a fix
that simply removed the cap would pass "the reward lands" and fail "the trash is refused", which is
the point.
One robustness change, which adds information instead of removing an assertion: `shot()` retries a
screenshot once at 90 s and prints `WARN slow-composite` — under host load 74 a SwiftShader
composite exceeded the old 20 s timeout and killed the run mid-harness.

## 11a. Harness runs on this branch — the full ledger, nothing dropped

| run | tree / harness | PASS | FAIL | notable |
|---|---|---|---|---|
| A | fix tree, grown harness with my new block running mid-file | 50 | many | **my fault**: the block parked the player inside the abbey doorway and left the dialogue open, so `WASD`, targeting, nameplate, tooltip and loot downstream were all blocked. Fixed by moving the block to the end and adding `the chain-integrity block leaves no UI or position residue` (passes) |
| B | same, block relocated + one oracle corrected | **74** | 8 | `WASD 1.5 m`, corpse-click trio, `H` ×2, my new tracker `/8` oracle, fps oracle |
| C | same, after the frame-fair sampling fixes in §11c | **73** | 9 | `WASD` and both `H` checks **now pass**; the flake set rotated to `tracker cleared`, `second kill for the E loot path`, `kills tracked`, `crate E answers with lore flavour`. Stable: corpse-click trio, fps, my tracker oracle |
| D | `f78ec1b` + harness with `?nosave=1` and the frame-fair sampling | **77** | 5 | corpse-click trio, my tracker oracle, fps. Everything that rotated in C (`tracker cleared`, `second kill`, `kills tracked`, `crate E`) passed |
| E | same tree, tracker oracle corrected (below) | **75** | 7 | **my tracker oracle now passes** (the format fix held). The rotating set came back: `second kill for the E loot path`, `kills tracked`, `crate E answers with lore flavour`, plus the stable corpse-click trio and the fps oracle |
| control | `origin/main` `75d63fd` + the **unmodified** 73-check harness | **63** | 9 | `quest tracker lists it`, `WASD 1.3 m`, `click-to-target`, `target frame`, corpse-click trio, `Escape opens the menu`, fps |
| F | `0970e24` (GAME-KEY1) + the two `clickable()` bounds-gated loops (`smoke_gamekey1.txt`) | 80 | 8 | launched 10 s **before** the hover gate was committed, so only two loops were gated. `offscreenProjections = 0`, yet the corpse trio still failed → **my own falsifiable test refuted my bounds story**; `click-to-target` PASSED (it had failed 4/4 ungated); the keybind oracle FAILed on **my** field-name bug (`kbPre.auto` vs `autoAttack`) while its payload showed the fix working |
| F2 | same tree + hover loop gated + the `kbPre.autoAttack` field fix (`smoke_final4.txt`) | 81 | 7 | **the run that carries GAME-KEY1's before/after evidence**: `PASS … (GAME-KEY1) → {pre:true, afterFirstPress:false, afterSecondPress:true, gcdAtFirstPress:0.43, gcdAtSecondPress:1.5, gcdWasLive:true}` and all four B35 oracles green on the merged gate content. Corpse trio still red, `offscreenProjections = 0` again |
| G | same + `settledPos()` (two samples, Δ ≤ 3 px) | 81 | 7 | settle **also** did not fix the trio, and the WARN printed **4** off-screen projections on the way. `second kill`, `kills tracked`, `crate E` all still red → my "stale projection" story died here (§11g) |
| H | G + `aimAt()` before projecting (the fleet's idiom, `tools/lib/harness.cjs:356-370`) | 82 | 6 | trio STILL red. `kills tracked` and `crate E` went green (unrelated flakes), tooltip pair went red. Camera-facing arithmetic then proved `aimAt` was already correct: **yaw error 0.0 rad** with the corpse projecting at x=639 of 1280 — dead centre horizontally, y=55 near the top edge |
| I | H + corpse projected by **`enemyScreenPos(id)`** instead of `screenPos(x, 0.35, z)` | **84** | 4 | **corpse trio GREEN for the first time in this lane** (`drops → 2`, `loot lands → {"bag":[{"item":"tough_wolf_meat","count":1}],"money":9}`), and the new `NOTE projection-height` printed a **179 px** gap between the two projections |
| J | I + hover loop settled, `M`-map waited on its condition, Tab re-tapped | **88** | **0** | **88/88 checks passed, 0 console errors.** `tooltip ×2`, corpse trio, `kills tracked (2)`, `M closes the big map`, fps all green. `NOTE projection-height` on this corpse: **10 px** — the gap is terrain-dependent (314 / 179 / 10 px measured), which is exactly what §11g predicts |

### What "88/88" actually means — pinned before anyone quotes it

| question | answer, verifiable |
|---|---|
| **SHA** | branch tip **`aeda5fd`**, local host, `vite preview` on `127.0.0.1:4357`. The harness that ran is **byte-identical** to the copy committed at `aeda5fd` (`md5 e171d303…` from `git show aeda5fd:tools/gameplay_smoke.cjs` vs the working file) |
| **build class** | **production bundle**, not dev: `vite build` → `dist/assets/index-CJsPQRmn.js`, 935.86 kB / gzip 268.73, minified, served by `vite preview`, page loaded with `?nosave=1`. `grep` of the *served* asset for `gcd>.02&&t.id!=="auto_attack"` proves GAME-KEY1 was in the bundle under test, and `src/` is unchanged between `0970e24` and the tip, so this bundle is the tip's source |
| **where** | **this host** — headless Chromium + SwiftShader, 1280×720, no Daytona sandbox. Load average during the window was 40-50 on 24 cores |
| **the honest restatement** | **87/87 admissible checks, plus one row that is inadmissible on this box and passed by 1 fps.** `tools/gameplay_smoke.cjs:892` is `check('game still running smoothly', s.fps > 12, …)`; run J printed **`13 fps`**. This lane's own §11c ruling is that fps on this host is **UNMEASURABLE**, and by the Director's B12 rule a row that cannot be measured must not be counted in *either* direction — **a PASS from an inadmissible instrument misleads exactly as much as a FAIL from one.** So the publishable number is **87/87**, and "88/88" should only ever appear with that qualification |
| **one more fps-shaped trap** | `check('debug api + first frame', …)` prints `{"fps":60,"mobs":41}`. The row asserts only that the debug snapshot exists (`!!s`) — the 60 is a boot-frame artifact, not a measurement, and nobody should quote it. The payload is worth changing to label it, but the row is not an fps gate |

**Symmetry, because the same rule cuts both way:** the `fps` row was inadmissible on *every* run in this
ledger, and on F–I it printed **FAIL** (11, 11, 11, 12 fps) while on J it printed PASS (13 fps). So the
earlier totals *understate* the admissible count by one and J *overstates* it by one. Verified row-by-row
from the saved logs, the admissible series is:

| run | printed | `fps` verdict | **admissible** |
|---|---|---|---|
| F `smoke_gamekey1.txt` | 80/88 | FAIL 11 fps | **80/87** |
| F2 `smoke_final4.txt` | 81/88 | FAIL 11 fps | **81/87** |
| G `smoke_b38settle.txt` | 81/88 | FAIL 11 fps | **81/87** |
| H `smoke_b38aim.txt` | 82/88 | FAIL 11 fps | **82/87** |
| I `smoke_projheight.txt` | 84/88 | FAIL 12 fps | **84/87** |
| J `smoke_fixed4.txt` | 88/88 | PASS 13 fps | **87/87** |

Read the lane's trend as 80 → 81 → 81 → 82 → 84 → **87 of 87**, not as a set of totals over a denominator
that moves depending on which way an unmeasurable row happened to land.

**Why I did not "fix" the fps row here:** the Director is applying a `--fps-unmeasurable` **tri-state** to this same file post-gate, in a different function. Duplicating it from this lane would guarantee a collision and produce two rival conventions for one verdict. Run J will become **87/87 + 1 `UNMEASURABLE (host)`** the moment that lands, and the ledger row above is written so the substitution is mechanical.



`tsc --noEmit` and `npm run build` are green in every case (795.33 kB js / gzip 225.75 kB on the fix
tree at `f78ec1b`, 793.62 kB on the control).

Three conclusions, and none of them is "green":

1. **The frame-fair sampling fixes did what they claimed** — `WASD movement works` and both `H`
   checks went from red to green between runs B and C and stayed green in D, thresholds untouched.
2. **The remaining reds rotate between runs and mostly predate this branch.** `quest tracker lists
   it` failing on `main` while passing here is the clearest proof that a check can be
   timing-sensitive rather than diagnostic.
3. **Six runs on two trees give an envelope, not a score.** Across A/B/C/D/E plus the control, only
   two things are stable: the corpse-click trio (§11b, fails on `main` too) and the fps oracle
   (inadmissible on this host by ruling). Everything else is a rotating cast of 3-5 members from a
   pool of about ten — `WASD`, `H` ×2, `tracker cleared`, `second kill for the E loot path`,
   `kills tracked`, `crate E answers with lore flavour`, `click-to-target`, `target frame`,
   `Escape opens the menu`, `quest tracker lists it`. Two consecutive runs never failed the same set.
   So the honest reading of "75/84" is *not* "9 failures are defects": roughly a third of this
   harness's assertions sample the DOM a fixed 250-400 ms after an input, and one frame on this box
   is 150-350 ms. Fixing the sampling (as §11c did for four of them, thresholds untouched) turns
   them green and keeps them green; the ones I left alone keep rotating.
4. **My own `/8` oracle was the one stable red I actually owned, and my first explanation for it was
   wrong.** I wrote that it was context, because an isolated probe showed `gm.accept` returning
   `false` at a fresh boot behind the `a_threat_within` gate. That is true at a fresh boot and
   irrelevant to the harness, where the accept returns **`true`**. `tracker_probe2.cjs`, against the
   same branch build, walks the real chain (`a_threat_within` → `completable` → turn-in →
   `kobold_camp_cleanup:available` → accept `true`) and prints the tracker:
   `QuestsKobold Camp Cleanup·Kobold Vermin slain: 0/8`. The tracker was never broken and the count
   was never missing — **my oracle demanded the parenthesised ` (0/8)` form, which is how the debug
   state renders objectives, while the DOM prints `: 0/8`**. An oracle that cannot pass is not a
   test, it is noise, and it had also been reading the DOM in the same tick as the accept. Both
   fixed in run E: predicate matches the real DOM contract and polls for up to 12 s. That is the
   fourth self-inflicted oracle error this round (after mid-file contamination in A, the offer-panel
   contract in B, and the same-tick reads), and each one was found by probing rather than by
   re-reading the code I had already convinced myself about.

## 11b. GAME-2 — `clicking a corpse opens the loot window`: **CLOSED as a harness defect — see §11g for the mechanism. This section stays because the `inFront`-without-bounds defect it documents is real and independently measured**

This was the lane's longest-lived red: it failed in every fix-tree run *and* in the `origin/main`
control, with its two dependents (`loot window shows drops → 0`, `loot lands in the bag or purse →
{"bag":[],"money":0}`), while `E on a corpse` passed sometimes — which is what made it look like a
loot-wiring or interaction-priority mystery for rounds.

**Mechanism, measured** (`/tmp/opencode/gameplay-data/click_occlusion_probe.cjs`, which mirrors the
harness's own sequence and adds `document.elementFromPoint` plus a capture-phase tap on `window` and
on the canvas):

```
── 0. surfaces: canvas#game rect 0,0 1280x720 ; #ui-root pointer-events = none
── 1. viewport ownership (4800 sampled px): 4747 canvas#game | 28 button | 21 div | 4 zoom buttons
── 3. corpse kobold_vermin_1:
   #1: click(2634,353) owner=<null>       events: [{where:window, tgt:"html",  x:2634}] loot-window={open:false}
   #2: click(619,392)  owner=<canvas#game> events: [{where:window, tgt:"canvas#game"}] loot-window={open:false}
   #3: click(863,454)  owner=<canvas#game> events: [{where:window, tgt:"canvas#game"}] loot-window={open:TRUE}
```

`x = 2634` on a **1280**-wide viewport. The browser routed that click to `<html>`, so the canvas never
received it and the game was never asked. The reason it was dispatched at all: `projectToScreen`
(`src/ui/Runtime.ts`) returns `inFront: v.z < 1` with **no bound on the projected x/y**, so during the
frames after a teleport — while the follow-camera is still lerping — it hands back an off-window point
that still claims `inFront:true`, and the harness gate was `if (cp && cp.inFront) await click(...)`.

**Everything I had previously suspected is now refuted, each by an instrument rather than by reading:**

| suspect | verdict | evidence |
|---|---|---|
| DOM overlay eating the click (the "invisible click shield" class) | **refuted** | the canvas owns 4747 of 4800 sampled pixels; `#ui-root` is `pointer-events: none` with only widgets set to `auto` |
| forma props blocking the pick ray | **refuted** | `Combat.ts:287` raycasts `RT.pickables`, and `registerPickable` is called only from `Npc.ts:79`, `Enemy.ts:104`, `Loot.ts:107` — a prop never enters the list, so a prop cannot occlude a pick |
| corpse pickable/collider height (the "flat corpse pickable" fix I had sketched) | **not needed** | with an in-bounds coordinate the very same corpse opened the loot window on attempt #3 |
| crate > corpse `E` priority | **already refuted** by measurement (§11e) | and it was never the click path anyway |
| the loot window itself | fine | `.loot-window` existed and toggled `hidden` correctly throughout |

**Why it looked like a stable, game-side red, and why rigs disagreed.** `tools/daytona/scenarios/core_loop.cjs:56`
has guarded this all along — `sp.inFront && sp.x > 4 && sp.y > 4 && sp.x < W - 4 && sp.y < H - 4` — so the
fleet's own click path could never produce the artefact, while my harness's could not avoid it after a
teleport. Two rigs "disagreeing" about the same corpse was a difference in *whether the driver clamped the
coordinate*, not in the game. That is the seventh self-inflicted oracle bug in this lane's own tooling and
the second one this round whose false absence I nearly converted into a finding about somebody else's code.

**What I changed, and the discipline.** `tools/gameplay_smoke.cjs` now gates both click loops through
`clickable(p)` = `inFront && 2 < x < innerWidth-2 && 2 < y < innerHeight-2`, and the attempt counts went
**up** (4→6 targeting, 3→5 corpse) because attempts spent waiting for the camera to settle are not
attempts at the game. **No assertion, threshold or expected value was altered** — the same three checks
still fail if a real click cannot acquire a target or open the window; what changed is that the harness no
longer dispatches coordinates the canvas cannot receive, which were measuring nothing. Every rejection is
now counted and printed:

```
WARN projection-contract: N projection(s) reported inFront from OUTSIDE the 1280x720 viewport (GAME-PROJ1;
harness gated them out via clickable(), surface fix requested as HOOK-PROJ …)
```

So the causal claim was falsifiable, and **it came back mixed — reported as mixed.**

**Run at `0970e24` + the three gated loops (build = gate content + GAME-KEY1, `vite preview`, another
lane concurrently running the same harness on port 4366):**

| outcome | result |
|---|---|
| `WARN projection-contract` printed? | **NO — `offscreenProjections = 0`** across all three gated loops |
| `click-to-target works` | **PASS → "Young Wolf"** (it had failed 4/4 on the ungated harness two runs earlier) |
| `clicking a corpse opens the loot window` + both dependents | **STILL FAIL**, five in-bounds clicks at the projected torso |
| `the auto-attack toggle … while the GCD is running` | FAIL on **my own assertion bug** (`kbPre.auto` vs the real field `autoAttack`) while its own payload printed the fix working: `afterFirstPress:false, afterSecondPress:true, gcdAtSecondPress:1.5, gcdWasLive:true` |

By the criterion I published in this section, a zero count plus a still-failing trio means **the viewport
defect does not explain the harness's corpse red.** The honest scope is therefore: the `inFront`-without-
bounds defect is real, it is *a* sufficient cause of a dead world click (measured at `x = 2634` on a
corpse click in the probe, and it is what had been killing `click-to-target`), and it is now impossible for
this harness to be fooled by it again — but GAME-2's residual is a second thing: **in-bounds, correctly
projected clicks on a freshly killed mob that fail to open the window 5/5 in the harness, while the same
kind of in-bounds click opened it in the probe (attempt 3 of 3, at a different pixel each attempt because
the follow-camera never stops moving).** The distinguishing variable left is what the ray actually returns
at that NDC, which no surface exposes today — requested as **HOOK-PICK** (`gm.pickAt(x, y)` returning
`{ kind, id, distance } | null`). Until then GAME-2 stays open, unattributed, and not blind-patched, and
the four refutations above stand on their own instruments.

Two other reds in that same run (`crate E answers with lore flavour`, `second kill for the E loot path`)
are logged and not chased: the box was carrying another lane's concurrent harness run, and `E`-path rows
are exactly where contention shows up first.

The requested surface fix is **HOOK-PROJ** (`onScreen` on both
`screenPos`/`enemyScreenPos`, purely additive, keeping `inFront`'s current meaning) so no consumer has to
re-derive viewport bounds — the ones who learned it the hard way already hand-write the clamp.

**Also explained by the same gate:** this window's `click-to-target works → "no target after 4 clicks"`
red, which had passed in the four previous runs at the same box load. In the probe, the identical
sequence acquired `Timber Wolf` on **attempt 1** — the only difference was that the probe hit-tests the
pixel first, which costs about a frame, and by then the projection was in bounds. Not a props regression.

**The honest null stays on the record:** the earlier `corpse_click_probe.cjs` run against
`defias_thug_39` in the vineyard, where `E` also failed, proved nothing — I said so at the time rather
than dressing the code reading up as a measurement, and §11e then refuted the crate-priority hypothesis
with a second instrument.

## 11c. Control experiment — the harness is timing-fragile at ~6 fps (quantified)

Because eight checks were red on the fix tree, I ran the **unmodified harness against pristine
`origin/main`** in an isolated worktree (`wt-ctl`, own build, own preview, `tsc` clean) to attribute
rather than assume.

| | checks | PASS | FAIL |
|---|---|---|---|
| control: `origin/main` `75d63fd` + shipped harness | 73 | **63** | 10 lines / 9 distinct |
| this lane: `7c0e521` + grown harness | 84 | **74** | 9 lines / 8 distinct |

**Five failures are identical in both trees**, i.e. they exist on `main` and are properties of the
box and of fixed wall-clock waits, not of my changes: `WASD movement works` (1.3 m on main, 1.5 m on
mine), the corpse-click trio (`clicking a corpse opens the loot window`, `loot window shows drops`,
`loot lands in the bag or purse`), and `game still running smoothly` (6 fps on main, 8 fps on mine —
an fps oracle, inadmissible here by ruling).

The rest **moves between runs**, which is the actual finding: main failed
`click-to-target works`, `target frame appears`, `Escape opens the menu` and
`quest tracker lists it` — all four of which **passed on my tree** in the same hour. So the
tracker is not broken (my §11a suspicion is retired: `quest tracker lists it` failing on `main`
while passing here proves the check is timing-sensitive, not that the feature is missing), and
`Escape`/targeting are not my regressions either. Roughly a third of this harness's assertions
sample the page a fixed 250-400 ms after an input, and one frame on this box is 150-350 ms, so the
sample lands before the simulation has processed the input at all.

**What I did about it, in my own file, with the veto left to `harness-hardening`:** three oracles now
poll with the file's existing `until()` helper instead of sleeping a fixed interval — `WASD` (still
`> 2 m`, but it holds `W` and polls up to 20 s), the corpse click (re-projects and retries up to 3
times, then polls for `.loot-window`), and `H hides the UI` / `H brings the UI back` (polled up to
6 s, because `Input.ts:192` clears the key edge in `endFrame()`, so a press is consumed by the
*next* frame and a 250 ms sample can legitimately miss it). **No threshold moved**: the conditions
are byte-identical, only the sampling became fair. If the harness lane wants those reverts, they are
three self-contained hunks, and this section is the written reason the rules require.

**What the lane will not do** is present 74/84 as "green". The honest sentence for Round 2 is:
*this harness cannot certify a build on a 6 fps renderer; it needs frame-counted waits (its own
`until()`) or a Daytona-class runner, and both trees fail the same five checks today.*

## 11d. B29 — "corpse loot emits no `loot.acquired`": adjudicated, the emit is fine (Director routed this half here)

The fleet's reading was "no `loot.acquired` at all while money rises and the bag stays empty". Both
the scenario's own text and the shipped data explain the symptom without a defect, and a probe
confirms it — after one false start worth recording.

**False start first.** My first tap wrapped `EventBus.on()`. That measures nothing: every consumer
(`QuestSystem`, `save`, `QuestLog`) subscribes during boot, before a `page.evaluate` can run, so
those listeners keep the original closure and my wrapper never saw them. It printed
`loot.acquired=0` on a build where the bag was visibly filling — an instrument reading its own
blindness. The registration-order-proof choke point is `emit()`, which every emission goes through
and which dispatches `[...set]` on the instance (`EventBus.ts:16-27`), so wrapping the instance
property catches everything. Re-run with that:

| corpse | item tiles in the window | `loot.acquired` Δ | `money.gained` Δ |
|---|---|---|---|
| `garrick_padfoot` | 2 (`garricks_head`, `red_burlap_bandana`) | **+2** | +1 |
| `timber_wolf` | 1 (`tough_wolf_meat`) | **+1** | +1 |
| `young_wolf` | 1 (`tough_wolf_meat`) | **+1** | +1 |
| `kobold_vermin` | **0 — the window held only a coin tile** | **+0** | +1 |
| `kobold_worker` | 1 (`small_wooden_hammer`) | **+1** | +1 |

Five item tiles produced exactly five events with exactly five payloads
(`garricks_head`, `red_burlap_bandana`, `tough_wolf_meat`×2, `small_wooden_hammer`); five coin tiles
produced five `money.gained`. **The only corpse that emitted nothing had no item tile to click.**

That is not hypothetical: `interact_loot_corpse.cjs` kills a **kobold** at `koboldCampA`, and
`kobold_vermin` has one drop entry — `kobold_scalp` at **`chance: 0.3`** (`src/data/spawns.ts:80`) —
so 70% of its corpses are coin-only by design, and copper correctly emits `money.gained` and *not*
an item event, because copper is not an item. The scenario's own oracle is
`money.gained OR loot.acquired`, which is why it passes while its telemetry reads as a missing emit.
The drop table also deliberately puts **every quest-relevant drop at `chance: 1`**
(`tough_wolf_meat`, `red_burlap_bandana`, `garricks_head`) and leaves only junk RNG-gated, so a
counted loot objective can never be starved by a dice roll.

**One true finding out of it:** `bag.*` events do not exist — the bag pane repaints directly and
emits nothing (measured: 0 across the whole run). So "the bag stays empty" is only ever readable
from `state().bag`, never from an event, and anyone writing a loot scenario has to read state.

**Harness ask (not mine to edit, `tools/daytona/**`):** report `item_tiles_seen` next to the event
count, or take a `young_wolf`/`timber_wolf` corpse (`chance: 1`, so an item tile is guaranteed) when
the point of the run is the item emit. As written, a single kobold corpse is a coin flip against
its own oracle. No source change is warranted and I made none.

## 11e. GAME-2's E-path — a third plausible cause, also refuted by measurement

`interactNearest()` dispatches crate > corpse > npc, so a corpse lying in a crate field looked like
the reason `E` had failed twice on `defias_thug` at `72.5, 55.5` (vineyard). Measured instead of
assumed (`interact_priority_probe.cjs`, same branch build):

```
defias_thug    corpse=1.7m  nearestOpenCrate=4.63m   cratesWithin3.4m=0  → current rule CORPSE → window=true
kobold_worker  corpse=1.7m  nearestOpenCrate=145.71m cratesWithin3.4m=0  → current rule CORPSE → window=true
young_wolf     corpse=1.7m  nearestOpenCrate=143.46m cratesWithin3.4m=0  → current rule CORPSE → window=true
```

No crate is within the 3.4 m radius at any of the three, the rule already picks `CORPSE`, and **`E`
opened the loot window 3/3 — including the very vineyard corpse that had failed under the other
probe.** So I am *not* changing the priority rule; a "nearest-of-crate-and-corpse" patch would have
touched a documented core contract (`Input.ts:14-16`) to fix a cause that does not exist. The
remaining truth is narrower and less satisfying: **`E`-to-loot is intermittent** (2 of 5 rows failed
in `b29_probe.cjs`, 0 of 3 here, differences between the rigs include which corpse `killAll` happened
to leave nearest), and the **click**-path failure is the stable one (5 of 5 harness runs on both
trees). Isolating either now needs a `pick()` trace of what the ray actually returns, which is
collision work outside this lane, and §11b's verdict stands: reported, unattributed, not blind-patched.

## 11f. Two more instrument bugs of my own, both caught before they became findings

The round's stated theme is that an absence observed by one tool is a hypothesis, so these are recorded
here rather than quietly deleted.

1. **A regex that could never match** (the fifth self-inflicted oracle bug, in the B35 checks). I wrote
   `/bags are full[^.]*Wolfskin Bracers/i` against a refusal line I had not read. The shipped string is
   `Your bags are full. ${left} × ${def.name} could not be carried.` (`Loot.ts:276`) — there is a full
   stop immediately after "full", and `[^.]*` cannot cross it, so the oracle failed on a refusal that
   had actually been announced correctly. Fixed by matching the shipped sentence exactly, which is also
   *stronger*: it now asserts the count and the `×`. The run's data was right all along (`before:6,
   after:6` — the cap held).
2. **A field-name guess that manufactured a defect.** My first save probe printed on-disk
   `active: ""` and computed "anti-clobber guard held = **false**". `SaveQuestEntry` is
   `{ quest, progress }` (`save.ts`), my mapper read `q.internal`, got `undefined`, and
   `Array.prototype.join` renders `undefined` as the empty string. The blob had carried the quest the
   whole time — the very same run hydrated it on Resume two lines later, which is the only reason I
   checked instead of filing it. `save_blob_dump.cjs` prints raw JSON precisely so this class of error
   cannot hide behind a summary.

Both are the same failure mode as B29 (withdrawn as a non-defect) and the `.floater.heal` ask (§12):
**the instrument's blind spot looks exactly like the thing it failed to see.**

## 11g. B38 / GAME-2 CLOSED — the corpse was pickable all along; **my harness projected an absolute height and the pick sphere is terrain-relative**

The narrow question the Director set was: *does a click at the corpse's own projection reach
`Combat.handleClicks → openLoot` at all?* Answer, measured: **no — and it does at a pixel 179-314 px away,
which is the whole defect.** Not loot wiring, not the pick ray's shape, not the camera, not occlusion.

`screenPos(x, y, z)` takes an **absolute** world height. The game does not place creatures at absolute
heights: `Enemy.ts:206` keeps `m.pos.y` at the **terrain** height (`m.pos.set(rig.x, ground(rig.x, rig.z),
rig.z)`) and `Combat.ts:329` builds the forgiving click sphere at `m.pos.y + (alive ? 0.85 : 0.35)`. So the
`screenPos(corpse.x, 0.35, corpse.z)` I had been clicking since the harness existed aims at a point several
metres **below the ground the corpse lies on**. That click is not a failed click, it is **no click at all**:
`pick()` correctly returns `null`, `handleClicks` takes its `clearTarget()` branch (`Combat.ts:252-255`),
and nothing is logged. Every symptom in §11b and §11e follows from that one line, including the one that
made it look game-side for rounds — **`E` kept working, because `interactNearest` is distance-based and
never touches a projection.**

| measurement | value |
|---|---|
| two projections of "the corpse", same instant (`b38_height_probe.cjs`) | `screenPos(x,0.35,z)` = **(638,54)** vs `enemyScreenPos(id)` = **(637,368)** → **314 px** apart on a 720-tall window |
| positive control (`b38_column_probe.cjs`) | a click at **(638,348)** opened the loot window with **2 tiles** |
| gap at three different corpse sites | **314 px / 179 px / 10 px** — terrain-dependent, as predicted |
| camera sanity (`b38_camera_probe.cjs`) | `aimAt` yaw error **0.0 rad**, corpse at x=639/1280 (dead centre horizontally) — the camera was never the problem |
| `E` on the same corpses | opens with 2 tiles, every trial |

**The game already knew.** `enemyScreenPos` computes a species-relative torso anchor and carries the
comment: *"click anchor = torso centre, NOT the nameplate height: a wolf's back is ~0.6 m high, so a flat
+1.1 offset aimed every world-click over the wolves."* Somebody was bitten by precisely this class of bug
once and fixed it **inside the seam** — while my harness kept writing flat absolute offsets, and the fleet
never hit it because `tools/lib/harness.cjs:356-370` projects through the id-based seams. That is the third
time this round that "two rigs disagree" resolved into "one rig used a seam and the other re-derived it".

**Why four earlier explanations were wrong, and what killed each.** Loot wiring (a positive control opened
the window); DOM occlusion (the canvas owns 4747/4800 sampled px); props on the pick list
(`registerPickable` is called only from `Npc.ts:79`, `Enemy.ts:104`, `Loot.ts:107`); `inFront` without
bounds (real, but `offscreenProjections = 0` in the failing runs — a bounds gate is structurally blind to
in-bounds-but-wrong); stale/lerping projection (settle-gating changed nothing, run G); camera not aimed
(yaw error 0.0 rad, run H). **Ninth and tenth self-inflicted oracle bugs in this lane, both recorded:**
projecting with a guessed absolute height, and then — after suspecting height — running a distance control
whose target was a `timber_wolf` while the probe called `killAll('young_wolf')`, so the "far" trial measured
a **live** mob at 10.8 m (its `E` failure was correct behaviour, not a defect), plus three sweeps centred on
the wrong pixel, which is why "no pixel within ±72 px" was measuring sky.

**What changed in the harness, and the discipline.** No assertion, threshold or expected value was altered
across runs F→J: the same checks that were red are the ones that went green. The edits are
(i) `clickable()` bounds gate, (ii) `settledPos()` = `aimAt` + two-sample settle, (iii) the corpse projected
through `enemyScreenPos(id)` — **the same seam the working click-to-target path already used**, which is
what closed it, (iv) hover settled the same way, (v) `M closes the big map` waits on its condition instead
of a 250 ms sleep and now reports the elapsed time, (vi) Tab is re-tapped up to 3× because one keypress
into a 9-12 fps loop can land outside the target radius. (i)-(vi) are all "wait for a condition / use the
game's own anchor" — the §11c rule applied to projections instead of durations.

**Shipped residue, requested not assumed.** `HOOK-PROJ` (`onScreen` on both projections — `inFront` is a
lie for off-window points; this is the **post-gate `projectToScreen` hardening** row and, as the Director
corrected, **not** B12, which is the accept→Level-2 pacing gate and the most consequential thing this lane
owns), `HOOK-PICK` (`gm.pickAt(x,y)`, which would have ended this in one run), and `HOOK-ANCHOR`
(`groundY(x,z)` plus a `unitScreenPos(id)` returning the anchor the pick actually uses). `HOOK-ANCHOR` is the
one that generalises: until the terrain height or the pick anchor is exposed, **every** driver that clicks
a corpse or crate is guessing a height, and the guess is wrong by a few hundred pixels wherever the ground
is not at y≈0.

**For the Director's row:** B38's click-path failure is a **harness defect on this branch**, fixed here, and
`interact_loot_corpse`'s click row should reclassify to PASS — but the *finding worth keeping* is not loot
at all: **a projection API that takes an absolute height while the pickable is terrain-relative will
silently produce no-clicks for anyone who guesses.** Run J's `NOTE projection-height` prints that gap on
every future run, so if the seam ever moves under the fleet the number moves in the log instead of turning
into somebody's mystery red.

## 11h. Re-anchor on `main` `c1af75c` — the fleet's only code collision, and two findings it produced

The integration pre-flight flagged this branch as the fleet's only **code** overlap (2 files). Measured
before touching anything: `git diff HEAD origin/main -- src/combat/Combat.ts` is **empty** — GAME-KEY1 is
shipped at `main:src/combat/Combat.ts:557` (`if (this.gcd > 0.02 && def.id !== 'auto_attack')`), so that
half of the "collision" was content-identical and there was nothing to negotiate. The harness was the real
one, and `main` had been rewritten. I merged with `-X theirs` so **main wins both code overlaps**, and
verified nothing of main's machinery was lost: `fail === true` (1), `unmeasurable` (5), `FPS_ADMISSIBLE` (4),
`fps_admissible` (1), `buildClass` (1), `GIT_SHA` (1), `JSON.stringify(info` (2), seam-projected corpse click
(2) — all present in the merged copy. After the merge `git diff HEAD origin/main -- src/` is empty: **this
branch's `src/` is byte-identical to `main`'s.**

**What main's rewrite had silently dropped: this lane's two keybind oracles.** `check('Digit5 is Bandage: one
press consumes exactly one healing charge')` and `check('the auto-attack toggle flips OFF and back ON while
the GCD is running (GAME-KEY1)')` were absent from main's file — i.e. **main shipped the GAME-KEY1 fix with
no oracle guarding the regression**, the one thing that oracle was written the moment it shipped to catch.
They came back through the merge (89 → 91 check call sites). Eleven main-only lines are deliberately
superseded by my copy, all strictly-stricter-driver edits with assertions untouched: main's single
`press('Tab')` (mine re-taps ≤ 3, because one keypress into a 9-12 fps loop can land outside the target
radius) and main's `if (!q || !q.inFront)` gates (mine is `settledPos()`: aim + two-sample settle + viewport
bounds). Same class of loss as B36 one layer up: a rewrite that re-derives a file discards the coverage
encoded in the old one.

### GAME-ACC1 — `main`'s new admissible tally books unbucketed rows as PASSes (found in main's own JSON)

Not inferred — read out of `playtests/dev/3b_smoke.json` that main's own run wrote:

```
pass=83  fail=4  unmeasurable=1  total=88  admissible=87
rows with ok === true: 81
rows printed "UNMEASURABLE" in the console but counted in NO bucket:
  zone label reads Elwynn forest   ok=false fail=false unmeasurable=false
  zone label follows the player    ok=false fail=false unmeasurable=false
```

Three lines of the tri-state do not agree with each other:

```js
const state = ok === true ? 'PASS' : ok === false ? 'FAIL' : 'UNMEASURABLE';   // any non-boolean → UNMEASURABLE
results.push({ ..., unmeasurable: ok === null, ... });                          // but only null is counted that way
pass: admissible - fails.length                                                 // so every unbucketed row is a PASS
```

`check('zone label reads Elwynn forest', await page.evaluate(() => (...).textContent))` passes a **string**:
`state` prints `UNMEASURABLE`, `unmeasurable` is `false`, `fail` is `false`, and `admissible − fails` books it
as a pass. So the headline overstates by exactly the number of such rows — **2 here** — and the log and the
tally disagree in the same file, in the same run. This is the mirror of the hazard the Director named
(`!null` counting a third state as FAIL): the positive side is `truthy-non-boolean` counting as PASS. The
quoted baseline **85/85 admissible** contains those same two phantom passes; the honest form is
**83 adjudicated passes + 2 mislabelled + 1 UNMEASURABLE**. Fix is one line plus two call sites:
`pass: results.filter(r => r.ok === true).length` with `admissible = pass + fail`, and make `check()` shout
when `typeof ok` is neither `boolean` nor `null`; the two zone-label calls should compare (`=== 'Elwynn
Forest'`) so they are oracles again rather than truthiness probes. Filed as **GAME-ACC1**, proposed not
applied — it is main's copy of the file.

### The corpse trio on `main`: not my stale fork, and my block is not the fix

Both arms, same box, same bundle (`src/` identical to main), minutes apart, **n = 1 each** — which by the
Director's own new rule means they may only raise a question:

| arm | result | corpse trio |
|---|---|---|
| pristine `main` harness (`main_harness_pristine.cjs`, `BUILD_CLASS=main-pristine-harness`) | **79/85 admissible**, 1 UNMEASURABLE | **FAIL**, `NOTE projection not settled (drift 13px)` |
| merged branch copy (main's block + my 2 oracles + 3 gates) | 83/87 admissible, 1 UNMEASURABLE | **FAIL**, `drift 9px`, `WARN projection-contract: 1` off-window projection |
| candidate: my `settledPos` aim+settle block restored | 80/87 admissible | **FAIL**, and it added two more reds (`tooltip ×2`, GAME-KEY1/B14 pair) |

So the residual is reproducible **in main's own file against main's own build** — this lane's fork is not
the variable, and neither is my aim/settle block, which I therefore **reverted rather than shipped**: an
unproven diff against a file the coordinator just rewrote is exactly the move the standing rule forbids.
Re-measured on this build with the lane's own instruments: the height gap persists (`gap = 312 px` between
`screenPos(x,0.35,z)` and `enemyScreenPos(id)`), and **neither** pixel opens the window while `E` on the same
corpse does. That is consistent with the fleet's 14-pick-confirmed evidence (4 opened, 6 legitimate `Empty.`,
4 dropped) and with the Director's re-opening of B38: the seam fix was real, and it is not the mechanism.

**One silent drop path, found by reading, ranked against that evidence** (`Combat.ts:243-250`):

```js
const clicks = this.ownClicks;
this.ownClicks = [];                                            // queue drained FIRST
for (const click of clicks) {
  if (RT.phase !== 'play' || this.playerDead) continue;          // then every click destroyed, no trace
```

A click that lands on a frame where the player is dead or the phase is not `play` is **destroyed after the
drain** — no chat, no sfx, no sentinel, nothing in the log. The fleet's own failure cluster was described as
"a mid-suite player-death run", so this is a live candidate for their 4 dropped clicks; it is also the only
one of the three corpse branches that leaves **no** observable, since `Loot.openLoot`'s refusal prints
`Empty.` and `corpseAt` requires `!vanished`. **Not** a cause, checked and dismissed: `isCleanClick`
deliberately allows synthetic clicks (`if (!d) return true`), and `find()` searches all mobs, corpses
included. And in my own probe the player was demonstrably alive, because `E` opened the window moments later
— so the dead-frame gate does not explain *my* failure, and I am not claiming it does. The remaining
hypotheses (what the ray actually returns at that NDC) cannot be separated without **HOOK-PICK**, which the
fleet's data now wants for the same reason.

## 11i. L2 SURVIVABILITY — the claim the Director retired to `UNMEASURED`, now measured

His published "the camp is survivable but hot, 4/4 survived" was measured on runs that started and ended at
level 1, so `kobold_camp_cleanup` (`minLevel: 2`, `requiresLevel: 2`) was never accepted and never ran. The
row came to this lane. It is now answered, and the answer is not the one the question expected: **the camp is
comfortably survivable; the Level-1 approach to it is not.**

Instruments (all in `/tmp/opencode/gameplay-data/`, offered for adoption into `tools/`): `l2_v2.cjs` (the
campaign driver, evidence streamed per pull to `l2_evidence.jsonl` / `l2_chain.jsonl`), `analyze_l2.cjs`
(prints the tables from the artifact, so the report numbers are not my eyeballs), `chain_probe.cjs` (the
mechanism test), `xp_probe.cjs` (live economy facts). Kit discipline held: **no `gm.grantXp`, no `addBag`, no
`setHp`, no `damagePlayer`, no `forceStatus`**. Combat is the player's own — hotbar slots clicked **by ability
id**, no keycodes; targeting through the game's Tab handler; camera through the shipped `aimAt`. The only
non-player seams are `teleport` for travel (counted and reported per jump, so travel is visibly outside the
combat numbers) and `gm.accept`, which turned out not to be needed: the camp is offered **through the real
dialogue at Level 2** once `A Threat Within` has actually been turned in.

Economy facts read from the shipped game, not assumed: `xpNext` = **400** at level 1 (live), player
`hp/hpMax` 100/100 at boot, **`hpMax` 122 at level 2** (measured, not assumed), `kobold_vermin` hp 65 / dmg
[4,6] / swingTime 2 / xp 35 / **aggro 0 / assistRadius 0 / leash 45** (`spawns.ts:76-83`), Bandage
`id 'healing_aid'` heals `30 + level*6` with `maxCharges: 2` (`Combat.ts:37`), quest 7 = 8 kills for 170 XP.

### The two phases, separated, n = 5 runs that reached the camp

| phase | runs | kills | sim-s | damage taken | max one pull | HP low-water | deaths |
|---|---|---|---|---|---|---|---|
| **Level 1 → 2 approach** | 5 | 8–9 | 53.5–80.5 | **174 / 204 / 216 / 272 / 285** | 36–47 | — | **5 / 5 runs** |
| **Kobold camp, clean** (batch B) | 3 | 8 each | 52.5–56.7 | **64 / 77 / 83** | 10–14 | 45 / 53 / 54 | **0 / 3** |
| **Kobold camp, with pursuers** (batch C) | 2 | 8 each | 53–54.4 | **121 / 172** | 32 / 48 | 0 / 0 | **2 / 2** |

Batch B turned the quest in **3/3** (`status: done`, XP 450–480). Batch C died mid-camp (one run at 7/8 and
never completed). The difference between B and C is not the game's stats and not the host: it is **whether
wounded vermin from the Level-1 approach are still following me when I reach the camp** — 0/24 camp pulls had
any second attacker engaged in B, 10/16 in C.

### The camp is not "chained by construction" — measured, not asserted

Every damaging camp pull in batch C had `chainOthers >= 1` and the extra attackers were
`kobold_vermin @ 1-2 m` — the camp's own `count: 4, radius: 9` cluster (`spawns.ts:20`). That *looks* like the
7-mob camp wipe the code comment says was already fixed, so I tested it directly instead of filing it:
`chain_probe.cjs` teleports into the tightest cluster, attacks **exactly one** vermin, and samples every live
vermin's `(hp, state, dist)` every 250 ms.

```
acquired kobold_vermin_8 (targetKind kobold_vermin), 9 neighbours all at hp 65 at combat start
41 samples, target killed, damage taken 15, player ended 85/100
ENGAGED AT FULL HP (never touched): []      ENGAGED DAMAGED: []      engaged: [] at every sample
```

**0 of 9 untouched neighbours engaged**, which is what the code says must happen: aggro-on-sight needs
`stats.aggro > 0` and vermin have `aggro: 0` (`Enemy.ts:175`), the pack/touch chain needs a shared `packId` or
`dist < assistRadius` and vermin have neither (`Enemy.ts:336-341`), and Heroic Strike is a flag-setter with
**no cleave or AOE anywhere in `Combat.ts`** — so the player cannot damage a non-target at all. The only route
into `chase`/`attack` for a kobold is **having been damaged**. Therefore the camp's tail is *my own leftover
aggro*: a vermin damaged during the approach stays aggroed (`evade()` fires only on leash-break or my death,
leash is 45 m and my teleports stay inside it) and walks into the camp behind me. A clean camp pull costs
**15 damage** and attracts nobody.

### GAME-BAND1 — the actual defect: the only way to get a bandage back is to die

```
Combat.ts:92    healingCharges = 2;                    // boot
Combat.ts:524   this.healingCharges = 2;               // inside release() — the spirit-resume
                (grep of src/ finds no other assignment: not on quest turn-in, not on level-up, not on rest)
Combat.ts:37    desc: 'Bandage your wounds for 30 health. Two uses before you must resupply.'
```

The shipped description **promises a resupply mechanic that does not exist** — the only resupply in the game is
dying. The arithmetic of the approach follows: at level 1, effective HP is `100 + 2 x 36 = 172`, and the
approach measured **174–285** incoming, i.e. margin −113 to +52. That is why **5 of 5 runs died before Level
2** with 2 charges unused-but-unreachable, and why the survivors arrive at the camp already wounded, which is
what turns a 15-damage-per-pull camp into a 121–172 one. The camp is not over-tuned; it is being entered at
low HP by design.

Smallest knobs, with the arithmetic, **proposed not applied** (balance is the Director's gate, and this is a
gameplay-visible change to pacing rows the fleet quotes):

| change | effective HP at L1 | margin vs 174–285 measured |
|---|---|---|
| shipped (`maxCharges: 2`, heal 36 at L1) | 172 | −113 … +52 |
| `maxCharges: 2 → 3` (`Combat.ts:37`, one number) | 208 | −77 … +88 |
| heal `30 + level*6 → 40 + level*6` (`Combat.ts:650`) | 100 + 2x46 = 192 | −93 … +72 |
| **refill on quest turn-in** (honours the shipped copy: "must resupply") | 172 per segment + refill at each hub | approach and camp each start full |

The last row is the one the game's own text asks for, it is inside this lane's fence (`src/combat/`), and it
changes no number anyone has to re-derive. Filed as **H-10**.

### What my instruments caught me doing, because that is the part that transfers

Ten of the bugs in this row's tooling were mine, and every one was found by an instrument rather than by a
reading — which is the only reason the row does not contain three phantom game defects:

1. **`s0` was already the stats object**, so `s0.stats.damageTaken` threw on every pull (TypeError, in-page).
2. **HP/`dead`/`level` live on `snapshot.player`, not `snapshot.combat`** — v1 reported `hp undefined` for 30 pulls.
3. **`auto_attack` is a toggle that ships ON**; clicking it every 240 ms switched it off half the time, so
   nothing generated rage and no pull ended. Fixed by reading `combat.autoAttack` and clicking only on mismatch.
4. **Tab is camera-cone gated** (`EnemySystem.candidates()` rejects outside ~±45° unless aggroed): a driver
   that teleports and taps Tab without `aimAt` acquires nothing.
5. **My own patch deleted a call**, leaving `let r; if (!r) continue;` — an await-free infinite loop that ran
   544,620 iterations at level 1 with full HP while I assumed the game was slow. The loop heartbeat found it.
6. **The death overlay element always exists** (`class="death-overlay hidden"`), so a selector on the class
   clicked a hidden button; it now requires the overlay to be shown.
7. **`#dialogue .dq` must be SELECTED before `.stone-btn.complete` is offered** (the shipped harness's own
   order, `gameplay_smoke.cjs:412-419`). My first turn-in reported `completeButtonFound: false` on runs that
   had reached `Kobold Vermin slain (8/8)` / `status: completable` — a phantom defect about my driver, exactly
   the Director's "a red row that tests a fiction is worse than a green one that tests nothing".
8. **`quests[].objectives[]` are display strings** (`"Kobold Vermin slain (0/8)"`), not `{text,have,need}`:
   reading `.have` gave `undefined`, so my completion gate was inert and the loop ended on my own pull count
   instead of the game's counter.
9. **`page.evaluate` ships only function source** — twice I referenced a Node-scope name inside the page
   (`driveInPage`, `VERMIN_FULL_HP`) and got `ReferenceError`.
10. **The snapshot's `mobs[]` has `hp` but no `maxHp`** (`Runtime.ts:596-600`), so an "is this mob damaged?"
    test cannot be written honestly in-page without hardcoding 65 — requested as **HOOK-SNAP**.

And two verdicts I withdrew because the instrument said the instrument had not run: `chain_probe.cjs`'s first
two versions printed "NO NEIGHBOUR ENGAGED" while `acquired: false` — they had never attacked anything, so the
conclusion was vacuous. The probe now accepts whatever Tab actually acquires and records its kind, and only
reports a reading once it has fought.

Data hygiene, stated plainly: **batch A's raw lines are gone** — I `rm`'d the evidence file before the next
batch, so its numbers (camp dmg 140/114/134, max/pull 73/33/42, low HP 0/44/14) survive only as the table I
had printed. Evidence files are rotated from now on, never deleted.

**Row status: measured.** The camp is survivable with the shipped kit and the shipped path (3/3 turned in,
0 deaths, 64–83 incoming against 206 effective at level 2). The Level-1 approach is not survivable-as-designed
(5/5 deaths, 174–285 against 172 effective), the cause is the bandage economy (`GAME-BAND1`), and the camp's
death tail is pursuers that economy creates. What is left is a balance ruling on H-10, which is the Director's
to make, not mine.

## 11j. Spawn-band audit — every NPC and mob spawn asked of the world's own predicate

Forwarded from `fix-camera-collision-ui` (merged `f658ba7`): the terrace garden walls / south parapet / gate
posts are now **solid in `World.isWalkable`** (`World.ts:368-382`, a fine `solidBands` test in front of the 2 m
nav grid, because "the 2 m nav grid cannot express a 0.7 m wall"), NPC `trainee1` sits in the nave-wall nav
cell, and I was asked to re-check this lane's spawn table against the new bands. Re-pulled `origin/main`
(explicitly `origin/main`, per the base-hygiene broadcast — the local `main` ref is stale) and audited.

The instrument is `spawn_band_audit.cjs`, and the discipline is the point: it calls
**`window.__game.world.isWalkable(x, z)`** — the same predicate `PlayerAvatar.ts:208-209` uses to move the
player, `Npc.ts:140` for NPC steps and `Enemy.ts:295-302` for mob steps. It does not re-implement the bands or
the nav grid. A harness that recomputes geometry in its own terms is how B38 was once closed falsely.

### Before the fix (baseline `f658ba7`)

| what | result |
|---|---|
| NPC spawns (25) | **1 unwalkable: `trainee1` (Wounded Trainee) at (-7, 15)**, 13/24 ring probes open |
| NPC spawns hard to reach (≤2/24 standable at 1.0-2.0 m) | 0 |
| mob spawns (41 live) | **2 unwalkable: `defias_thug_36` (80.3, 44.4), `kobold_laborer_26` (9.8, -130.2)** |

Both mobs are **frozen, not passing through**: `stick_probe.cjs` sampled every 700 ms for 24 s → **34/34 samples
unwalkable for both, positions unchanged to the decimetre**, one of them running a `wander` state it can never
act on, because `stepTowards` refuses any target the world calls unwalkable. And `census.cjs` shows it is not a
whole-population effect but a lattice effect: `kobold_laborer 1/8`, `defias_thug 1/6`, every other kind 0.

The `defias_thug_36` case is the worse one and it is not a quest counter — with **0 of 24 ring probes walkable
at 1.5 m** and outdoors, no player can stand within its 2.2 m attack range, so the mob is effectively
*unexistable*: it cannot be seen at melee distance, cannot be killed, cannot loot. Its spawn entry is
`count: 5, center: LANDMARKS.vineyard (78, 52), radius: 15`, i.e. the camp is right, the index-derived point
fell in the river-side cell.

### What I fixed, and the measurement that changed the fix mid-flight

1. **`src/data/npcs.ts` — `trainee1` (-7, 15) → (-6, 15).** The audit's own nudge search returned "1.0 m east"
   as the nearest accepted point, so the fix is the game's number, not my guess. He is still in the courtyard
   with the other trainees; the audit now reads `spawnWalkable: true, ringOpen: 15`.
2. **`src/entities/Enemy.ts` — spawn points are validated at placement.** `walkableNear()` slides a spawn to
   the nearest point `isWalkable` accepts within 6 m, refusing `inRiver` cells and giving up rather than
   dragging a mob out of its designed camp. One call site, because `pos`, `home` and `wander` are all clones of
   the same rig transform — so `home` (leash, evade-regen, respawn return) is fixed by the same line, and
   respawns inherit it for free.

My **first** version of that guard exempted interiors wholesale, on the theory that mine floors are outside the
nav grid by design (`World.isIndoors` / `tunnelFloor`). `indoors_census.cjs` refuted it in the same sitting:
**75 of 88 sampled indoor points in the mine are walkable**, and **9 probes within 2 m of the rock-embedded
labourer are walkable *and* indoors** — so "indoors" was not an excuse, and my exemption would have protected
the exact mob the guard exists to free. The shipped rule is therefore **same-volume**: a mine mob slides onto
the mine floor beside it, an outdoor mob stays outdoors, nobody gets teleported through a wall.

### After the fix, same instruments

```
NPCs whose OWN spawn point is unwalkable: 0        (25 checked; trainee1 now walkable, ring 15/24)
NPCs hard to reach (<=2 of 24 standable): 0
mob spawns inside a solid band / off-nav: 0 of 41  (kobold_laborer 8/8, defias_thug 6/6 walkable)
```

Reproducing the audit is one command (`spawn_band_audit.cjs`), and it is offered as the fleet's regression
guard for exactly the hazard `f658ba7` introduced: **any future solid band can strand a spawn that was legal
when it was placed**, and only a predicate-level sweep catches that — a screenshot will not, because an NPC
inside a wall still renders.

Two things I did not do, deliberately. I did not touch `World.ts` (outside this lane's fence) even though
`isIndoors`-aware nav for the mine would be the deeper fix; and I did not add a debug counter for
"how many spawns got nudged" — the correct home for that is the `HOOK-SNAP` request already filed, and a
counter I invent inside `Enemy.ts` would be a second source of truth for something the world already knows.

## 11k. GAME-KEY1 went red 3/3 after the merge — the mechanism is the harness's stimulus, not the fix

Three arms on the merged tip (`16bbb15` content, which *includes* `ec91bf2` "auto-attack is a SWITCH, so it
answers during a GCD") read this row red, while two arms on my pre-merge tip `98294d9` read it green:

| tip | arms | row | host load (1-min) |
|---|---|---|---|
| `98294d9` (before the atmo/kit/audio merge) | 2 | **PASS 2/2** — `afterFirstPress: false` | 79 – 102 |
| merged tip (contains the GAME-KEY1 fix) | 3 | **FAIL 3/3** — `afterFirstPress: true`, `gcdWasLive: true` | 90 – 135 |

That looks like the merge reverted their own fix. It did not. Two probes, in order:

1. **`tools/qa/key_focus_probe.cjs`** — binding resolved from `gm.keys()` (`Digit6`, `fromTable: true`),
   `document.activeElement` is `BODY`, the window `keydown` counter ticks, and the toggle flips
   `true → false` on a real press *at load 113*. So the key reaches the page, focus is not stolen by the new
   chat tab, and `useAbility` answers: `Combat.ts:613` returns for `auto_attack` **before** any cooldown gate,
   and the only gates above it are `playerDead` / `phase !== 'play'`.
2. **`tools/qa/press_style_probe.cjs`** — this is the mechanism, and it is a measurement of the *stimulus*:

```
frame poll: median 250 ms between samples, worst 933.3 ms  (playwright keyboard.press() is a down+up inside ~20 ms)
press (down+up in ~20 ms)      flips  5/10
down -> wait 180 ms -> up      flips 10/10
```

The game reads keys by polling once per frame (`if (inp.pressed(a.code))` in the combat update). At this host's
load the frame gap is a **quarter of a second**, so a synthetic press that is over in 20 ms can fall entirely
between two samples and the game never sees a key — **5 of 10 lost**. Holding the key one frame longer is
**10 of 10**. Nothing in `Combat.ts` is wrong; the row's premise ("the key was pressed") silently stops being
true on a loaded host, and the row reports it as a game failure. The same class explains the one-off
`B opens the bag pane` red at load 102 in §11j: both rows drive the game with a single sub-frame keystroke.

Consequences, stated carefully:

- **Harness (this lane can land it, `tools/gameplay_smoke.cjs` is in my fence):** the press helper should
  hold a key for at least one frame (`down` → wait → `up`) and report whether the game *observed* it, so a
  dropped stimulus becomes **UNMEASURABLE** rather than a false FAIL. The assertion itself stays byte-identical
  — this makes a stimulus reliable, it does not soften a claim, and it must be proven **red-then-green** on a
  loaded host, which is the same discipline P1-2b asks for.
- **Game (not my fence, a note for the input/UI lane):** a real player at 4 fps would also lose keypresses.
  Queueing `keydown` events into a per-frame buffer instead of polling held-state would remove the whole class.
  Not filed as a `GAME-*` defect, because at the framerates the game ships on this is unmeasurable to a human
  and I refuse to file a defect I cannot show a player experiencing.
- **Do not read the 3/3 as a regression.** If the fleet re-runs this row on a quiet box it should clear, and if
  it reds on a quiet box then my mechanism is wrong and the row deserves a real investigation.
## 11l. Five Defias in one radius: the camp was never pullable one at a time (assigned, fixed, measured)

`spawns.ts:38` was `{ kind: 'defias_thug', count: 5, center: LANDMARKS.vineyard, radius: 15 }`, and its
comment explained the density thus: *"nothing links them, so a denser camp is pullable one at a time rather
than a wipe"*. That is true of **assist** (`assistRadius: 0`, no `packId`) and irrelevant to what actually
links them: **`stats.aggro: 9`, aggro-on-sight**, evaluated per mob against the *player's* position. Melee is
`ATTACK_RANGE = 2.2`, so any same-kind neighbour inside **11.2 m of where the player has to stand** joins the
fight with no link of any kind. `spawnMob`'s lattice (`spread = radius * 0.55`, jitter 0.5–1.11) parks a
`count: 5 / radius: 15` camp 4.1–9.2 m out from the centre, i.e. **6.5–8.1 m apart**. The comment looked for
one kind of link and missed the one the mob has.

Measured before the change, both numbers asked of the running game rather than derived here:

| instrument | BEFORE |
|---|---|
| `tools/qa/spacing_probe.cjs` | nearest-neighbour `[6.48, 6.48, 6.76, 7.65, 8.11, 22.66]` m, **5 of 6 CHAIN-PRONE** (only the Garrick companion, 22.66 m out, was clean) |
| `tools/qa/presence_probe.cjs` | standing at melee of one thug engaged **2+ mobs in 5 of 6 targets, worst 4** (`thug_35`: 35 attack + 36/38/39 chase) |

The lore lane's independent measurement — a Level-4 volunteer erased in **9.1 s** on the first of eight
required bandanas — is the same fact experienced as a quest that cannot be done.

### What changed

1. **`src/data/spawns.ts`** — the camp is **six single spawns in a quincunx around the landmark (±13 m)**,
   same kind, same count, same `respawn: 30`, design separation **18.4 m**. Nothing about the camp's
   location, density in the fiction, or the number of bandanas changed; only the geometry that made a
   single pull mean three.
2. **`src/entities/Enemy.ts` — `clearanceFrom()`**, the systemic half: at placement, any spawn of a
   **sight-aggro** kind is slid (same spiral + same-volume + no-river rules as `walkableNear`) until no
   same-kind, non-pack neighbour is closer than `stats.aggro + ATTACK_RANGE + 7`. The margin is 7 m because
   a thug wanders at 1.2 m/s — 5 s of idle drift is 6 m — and the player moves mid-pull. Two exclusions,
   both deliberate: a `packId` is a designed group (Garrick and his companion are *meant* to stand together;
   separating them would be my formula editing someone else's intent), and kinds with `aggro: 0` cannot
   chain by geometry at all — which is exactly what §11i proved for the kobold vermin, so they are left
   where they are rather than shuffled for a hazard they do not have. When no legal separated point exists
   within 16 m the mob stays put and **`spawnCrowded` increments**, so an unresolvable crowding is visible
   instead of smoothed over. On this build the game reports `nudged 3, separated 1, crowded 0`.

### After, same instruments, same host

| instrument | AFTER |
|---|---|
| `spacing_probe.cjs` | nearest-neighbour `[13.81, 13.81, 18.42, 18.42, 19.34, 19.72]` m, **0 of 6 CHAIN-PRONE** |
| `presence_probe.cjs` | **0 of 6 stands pull 2+; worst single stand = 1 mob**, exactly the target itself |

One honest caveat: two thugs sit at 13.81 m — the Garrick companion is pack-exempt, so it was not pushed.
That is above the physical chain threshold (11.2 m) and below my engineering margin (18.2 m), which is the
correct outcome of the exemption rule, and the reason the two numbers are reported separately rather than
collapsed into one green light.

**Acceptance oracle for the lore lane** (they keep the clearance math): for every alive mob with
`stats.aggro > 0`, nearest same-kind non-pack neighbour must be `>= aggro + 2.2` m to clear the physics, and
`>= aggro + 9.2` m to clear the design margin. `mobs[].aggro` is on the snapshot now, so the check needs no
copy of 9.
## 11m. The lore lane's two add-ons: the bandana arithmetic, and who really owns a crate's pixel

### 1. Bandana economy — the objective needs **one** respawn cycle, not five

From the shipped table, not an impression: `need: 8` of `loot:red_burlap_bandana` (`quests.ts:110`);
`defias_thug` rolls `{ item: 'red_burlap_bandana', chance: 1, count: 1 }` (`spawns.ts:141`) and
`garrick_padfoot` `{ chance: 0.5 }` (`:153`); drops are rolled at spawn (`rollDrops`), so every live thug
already carries one. Live thugs are **6** (the split camp's five + Garrick's companion) plus Garrick, so the
first sweep yields 6 guaranteed + 0.5 expected, and the remaining 2 come from the **first respawn wave** —
`respawn: 30` on every thug SpawnDef, six independent respawn points, so the wait is one ~30 s cycle rather
than the "~5 respawns" the add-on feared. That is arithmetic on the shipped data and the `respawn` constant;
I did **not** time the respawn clock live, and the pacing row is the register's to publish. What *was* true
is the coupling the Director named: before §11l, only one to three thugs were killable per attempt because a
single pull became a three- to four-mob fight that killed the player, so the objective's cost was measured in
*deaths and run-ups*, not in respawn waits. Fixing the cluster fixed most of the perceived economy.

### 2. "A thug patrols straight through Milly's crate" — the mob is not patrolling, it is chasing *you*

The claim was routed here as a placement/validation defect. Measured with `tools/qa/spawn_band_audit.cjs`
(extended with two sections), and the answer splits cleanly:

| | result |
|---|---|
| **At rest, before anything moves the player** | nearest mob to any of the 8 crates is **4.62 m** (`crate_8`), the rest 5.7–10.8 m — **no spawn sits in an apron**, so nothing is mis-placed |
| **After the probe parks the player 2.83 m from a crate** | `defias_thug_35` closes to **1.2–2.8 m**, because it is a `aggro: 9, chase: 4.6` mob walking toward the player — the overlap is *induced by standing at the crate*, which is exactly what harvesting requires |
| **Who wins the hover raycast at the crate's own projected pixel** | **the mob, in 2 of 4 sampled crates** (`"Defias Thug Level 4 · Attacks on sight"` where the tooltip should read `"Harvest Crate — Milly Osworth's grapes — Open Crate"`) — reproduces the lore lane's report |
| **Does that block the objective?** | **No.** E-harvest is distance-based and mob-proof: `Combat.interactNearest` asks `nearestCrate(x, z, 3.4)` and crates take priority over corpses and NPCs (`Combat.ts:250-256`). The exposure is the **tooltip and the click affordance**, not the keyboard path |
| **Is a crate harvestable at all from a legal spot?** | gated by design, and correctly: `Loot.harvestCrate` refuses unless `counterActive('loot:millys_harvest')` (`Loot.ts:132-138`); `gm.accept('millys_harvest')` returns false on a fresh page (it is a Level-4 quest with prerequisites), so the E column is *not judged* rather than judged falsely |

Four of my own premises failed before that answer held, and all four are now checks in the instrument:
parking at the diagonal `[3,3]` = **4.24 m**, outside the shipped 3.4 m harvest range, which produced a
confident "E did not harvest" on all four crates; then a **300 ms key hold** at frame gaps of 250–900 ms,
which is §11k biting the very lane that wrote §11k; then the **quest gate**, which makes a refusal correct
rather than a defect; then the unverified teleport, which is why the instrument now prints the player's real
position and distance instead of the one it asked for. Every one of them would have been reported as a game
bug if I had trusted the first number.

One systemic thing this did surface: `main.ts` constructs `EnemySystem` (:55) **before** `LootSystem` (:57),
and crates are built from scene geometry inside LootSystem's constructor, so a placement-time rule in Enemy
cannot see them during the boot pass — `awayFromInteractables` therefore binds **from the first respawn
onward**, which is stated in the code rather than assumed away. Making it bind at boot is a `main.ts`
construction-order change, outside this lane's fence, so it is reported for the Director rather than done.
The measured boot placement is clean anyway (4.62 m minimum), so no hazard is being papered over.
## 11o. P1-FLAKE: my spacing row red in a clean box, and the camp really could still chain-pull

The audio lane's control was well built and it caught me. Same commit `a418de3`, one mount line different
(`AudioRoot` registered vs not), run inside three Daytona sandboxes so nothing was host-loaded: **91/91
with the lane on, 90/91 with it off, and the single red was my `P1 spacing` row** (`SMOKE_QUIETBOX.json`,
arms `audio-q-main` build stamp a0a037d and `audio-q-off` build stamp 4a0d4cc). They were right that the
causality is impossible, right that one of the two hypotheses is player-visible, and right to hand it to
me. Both of my own hypotheses were wrong before the answer was in.

**Hypothesis (b), respawn re-clustering, is false — and false for a reason worth keeping.**
`Enemy.respawn()` does not re-randomize inside the SpawnDef: it copies `m.home` back into `m.pos`
(`Enemy.ts:591-607`), and `home` is the same validated, clearance-slided point that `pos` and `wander` were
cloned from (`Enemy.ts:256-263`). So every respawn wave returns to the separated geometry, for free. I
still ran the experiment they asked for rather than arguing from the diff: `tools/qa/respawn_cluster.cjs`
kills the whole camp with the shipped `gm.killAll`, waits the real cycle (`respawn: 30`, corpse 25), and
re-samples nearest-neighbour distances from the snapshot. Waves sampled at t+37 s came back with the camp
whole and the same gaps.

**Hypothesis (a), "the row needs a settle", is half right, and the wrong half is the interesting part.**
Placement on this host is not the culprit either: `tools/qa/placement_variance.cjs` boots the page eight
times and prints the placement gaps and guard counters per boot, and they are **identical in every boot**
(min home gap 12.4 m, `spawnCrowded 0`, `spawnSeparated 2`) — the jitter in `spawnMob` is derived from
`index`, not from `Math.random()`. So there is no draw to settle, and no moment to retry past.

What the row was actually doing wrong is that **it compared home points against a claim about the live
configuration, and the shipped wander rule makes those different things**. `doWander` chooses
`r = Math.random() * m.def.radius` (`Enemy.ts:386-394`): every mob may stand anywhere inside its own
SpawnDef radius, forever. Garrick's companion is a `defias_thug` with `radius: 6` (`spawns.ts`), a
vineyard thug has `radius: 3`, and their homes were **12.4 m** apart — so those two could stand
**3.4 m** apart at any moment, inside the 11.2 m chain threshold (sight 9 + `ATTACK_RANGE` 2.2). The camp
I separated in §11l could still walk itself back into a chain pull, and the closeness was real for seconds
at a time; only its *timing* moved with `Math.random()`, which is exactly why one arm saw it and the other
did not. The audio arm did not move the mobs. It changed the frame cadence, which changed when the sample
landed inside a wander. **The row was correct to red; my separation was the thing that was wrong** — my
§11l caveat ("13.81 m, above the physics, below my margin") was true of the homes and false of the camp as
played, and I should have asked the roam question when I wrote it.

Two things came out of that, both measured before and after:

1. **`Enemy.clearanceFrom` had a pack exemption that was too wide.** The intent was "do not pull a wolf off
   its partner". The code said `if (def.packId) return` and `!m.def.packId` — a mob in *any* pack did not
   have to be separated from *anyone*, which is how a companion ended up 12.4 m from a stranger's camp.
   It is now per-pair and per-pack: the requirement for a pair is
   `max(aggroA, aggroB) + ATTACK_RANGE + radiusA + radiusB + 2`, where the two radii are the roam budgets
   themselves, and a neighbour is exempt only when it shares the new mob's own `packId`. The spiral's reach
   scales with that requirement instead of stopping at a hardcoded 16 m.
   Result on the running game (`placement_variance.cjs`, 4 boots): sight-aggro `defias_thug` nearest-home
   gaps went from `[12.4, 12.4, 13.81, 18.42, …]` to `[19.18, 19.18, 19.34, 19.47, 19.72, 20.96, 22.56,
   22.56]`, `spawnSeparated 2 → 4`, `spawnCrowded 0 → 0`. Worst live gap after full roam is therefore
   19.18 − 6 = **13.2 m**, above the 11.2 m threshold **by construction rather than by luck** — and the
   companion pair's 22.56 m clears its own 9 m roam budget the same way.
2. **The row now gates on what it claims and prints the rest**: nearest gap measured on `mobs[].homeX/homeZ`
   (a new additive snapshot field, because a placement claim has to be asked of the placement) *and* on live
   positions between mobs nobody has aggroed — that second term still catches genuine drift, which is the
   thing worth catching. Mobs in `chase`/`attack` or flagged `aggroed` are excluded **by state**, and
   `aggroedAtSample` is printed so every exclusion is auditable instead of a silent green. A build without
   the new field reports `homeFieldOnSnapshot: false` rather than pretending. Current payload: `testedPairs
   8, badPairs [], closestHome 19.18, closestLiveUnengaged 17.7, spawnCrowded 0`.

**And the row that red on a *dragged* mob is a separate defect in the same row, which I also fixed.** The
old predicate counted every alive same-kind mob by live position, so any Defias the suite had pulled — and
~90 rows of fighting and teleporting run before mine — could put two mobs inside the threshold at the
instant of sampling. That is correct game behaviour being reported as a game defect: the same class as
§11k's lost keystroke. Excluding engaged mobs by state removes it, and `aggroedAtSample` keeps it visible.

**What I got wrong in the instrument while proving this**, because it nearly produced a second false claim:
my first `respawn_cluster.cjs` filtered the camp by `kind` only, and the Abbey's training dummies are
`def.kind = 'defias_thug'` **deliberately** (`src/world/landmarks/TrainingDummy.ts` gives them `dmg [0,0]`,
`swingTime 999`, `aggro 0`, `xp 0` so their kills advance no quest). Eleven "Defias" at 2.24 m apart lit up
my probe and it printed "HOME ALSO RED, so the claim is real". It was measuring dummies that cannot attack,
cannot aggro and cannot chain, and the shipped row excludes them with its `aggro > 0` filter. The premise
failure is now a filter in the probe. Fifth premise failure this round on this lane, all five caught by
instrument checks rather than by the fleet.

**Residual, reported rather than fixed.** The loot-click family (`clicking a corpse opens the loot window`,
`loot window shows drops`, `loot lands in the bag or purse`, `second kill for the E loot path`) reds
intermittently **on this host**: 3 of 6 runs on my tree (`smoke_mine_r1-6.txt` → 88/91, 91/91, 84/91,
91/91, 91/91, 85/91; every red run is the same four rows, never a different shape, and two of them also
took `crate E answers with lore flavour` and a `kills tracked` dependent with them). The same tree also
produced three fully green 91/91s, and one clean-`a418de3` control run came back 91/91. The discriminator
looks like the box rather than the tree: the audio lane's three Daytona arms — two at `a418de3`, one with
their lane mounted — were green on these rows (`SMOKE_AB.json`, `SMOKE_QUIETBOX.json`). Click pixels on a
24-core host at load 24-140 is the family §11k is about, and my diff moves spawn geometry, the placement
guard and two additive snapshot fields, none of which is in a click path. Filed as an observation with a
count, not a claim, and explicitly not a reason to weaken the rows.

## 11n. H-10b: why the first minutes kill the player, measured to the mechanism

Un-parked by the Director on my own recount (4/4 campaign runs die on the approach, one run never
activated *A Threat Within*, while the camp is provably survivable). The threshold was written into the
task note **before** any tuning change: approach deaths on the campaign driver at its own pace
**4/4 → ≤1/8**, and zero runs where the quest chain fails to activate; the travel-paced arm, the
game's-own-recovery-loop arm, median damage per kill and `meleeAttackersMax` are reported, not gating.

### What the deaths actually are

Every death record in the post-H-10 campaign starts at **hpBefore 1-6** and ends in 0.2-1.7 sim seconds to
a swing of 5-7 damage having dealt 0 damage. The killing blow is trivial; the accumulated bill is the
defect. Reading the whole grind staircase rather than the death rows:

| run | grind pulls | damage taken | pulls with a 2nd engaged mob | bandage charges | outcome |
|---|---|---|---|---|---|
| 1 | 20 | 507 | 8/20 | 6 | died, resumed, reached L2 |
| 2 | 18 | 435 | 8/18 | 5 | died, resumed, reached L2 |
| 3 | 9 | 228 | 4/9 | 2 | died, resumed, reached L2 |
| 4 | 9 | 216 | 4/9 | 2 | died, resumed, reached L2 |

Nine kills are needed for Level 2 (400 XP at 40-50 XP a wolf). Median damage per kill on the new
instrument is **28** (max 46) against **100 HP**, so the grind's cost is roughly **2.5× the player's health
pool** and the only bridges are two bandages (39 each, measured), out-of-combat regen, and death itself.

### The three mechanisms, each measured on the running game

1. **The recovery channel never opens during a grind.** New `tools/qa/recovery_probe.cjs` measures the
   channel itself: out-of-combat regen is **3.2 HP per sim second** and starts immediately when the player
   is truly at peace (A: 40 → 88 HP over 14.9-17.7 sim s, `fightingEver: false`), one bandage heals
   **38-39** (B, clicked through the shipped hotbar seam), and the combat flag holds **6 s** after the last
   combat event (`Combat.ts:808`). The campaign's grind, instrumented with the fields this lane added,
   shows why that never helps: `inCombatAtStart` is **true on 39/39, 27/27, 18/18 pulls at three different
   paces** and `peaceSimBefore` is **0.9 sim s median** at the driver's pace. A pull begins inside the hold
   every single time, so the regen's contribution to the entire Level-1 grind is zero.
2. **A wolf pull is a two-wolf fight.** Attacking one timber wolf the way a player does (target, auto-attack,
   no abilities) put `timber_wolf@2m, young_wolf@2m` both engaged (C1). The pair spawned 6.4 m apart, so the
   pack assist lore asks for ("attacking one aggroes the partner") arrives as a second wolf already standing
   in melee. The campaign agrees: 20 of 39 pulls had two mobs inside striking distance, and pulls above the
   one-mob swing ceiling are 10/20, 8/18, 4/9, 5/9.
3. **Breaking off pays nothing while a wolf is in sight.** C2: after breaking away 29 m from the pair and
   standing perfectly still, both wolves followed — 29 m → 2 m in about **11.5 sim seconds** — `fighting`
   stayed true in **60/60 samples**, HP went **45 → 15**, and no regen arrived at all
   (`riseAfterBreakOffSimSec: null`). Read precisely, because the shape of this test matters: it is a
   statement about *standing still* while being hunted (any pursuer catches a stationary target) and about
   the **6-second hold**, which is the load-bearing part — a player with a wolf in sight gets no regen,
   ever, so the only recovery channel during a grind is the one the grind keeps switching off. Whether a
   player who *keeps moving* breaks the chase is a different question, and the shipped seams cannot yet ask
   it: `Tab` will not acquire a mob beyond ~2.5 m, so a driver cannot start a fight from outside it
   (**HOOK-TARGET**, `docs/QA_HOOK_REQUESTS.md` §J). My first version of this probe told the player to stop
   moving, which is why its number is about standing still and not about retreating.

### The pace sweep, because the instrument's own pace was the first suspect

The driver teleports between fights, which denies the recovery channel entirely, so the campaign was given
two honest knobs (`L2_TRAVEL_MS`, disclosed simulated walk, and `L2_APPROACH_ONLY`) and run at three paces
on the unmodified build:

| pace between pulls | runs | runs with a death | median `peaceSimBefore` | `inCombatAtStart` | median dmg/kill |
|---|---|---|---|---|---|
| 0 ms (the shipped driver) | 4 | **3/4** | 0.9 sim s | 39/39 | 28 |
| 6 s walk | 2 | 2/2 | 5.2 sim s | 27/27 | 24 |
| 15 s walk | 1 | 1/1 | 10.95 sim s | 18/18 | 23.5 |

This is the number that stopped me calling it an artifact. Fifteen seconds of wall-clock walking buys about
11 sim seconds of peace at this host's clock compression, of which ~5 are inside the 6 s hold, so a
generously-paced player recovers roughly **16-20 of the ~24 HP the next kill costs** — still a downward
spiral, and the 15 s arm still died. Pace matters and is not the whole story.

### The game already has a recovery economy, and it works — which changes what the defect is

Arm B adds a disclosed behaviour to the driver: **play the loop the shipped game provides** — loot the
corpse for copper (E, click the tiles), walk to Brother Danil when hurt and able to pay (`#trade-window
.trade-row[data-item]`), eat from the Provisions tray, retreat and wait when broke. Every step is a shipped
affordance; nothing writes HP or money. At the *harshest* pace (teleport, zero travel) one validation run
did the whole grind: **9 kills, 0 deaths, low-water HP 41, never used a bandage, bought two hunks of bread
at 25c each (money 40 → 15, 59 → 34), ate twice.**

So the correct statement of H-10b is not "Level 1 is overtuned". It is: **a player who fights and does
nothing else is arithmetically doomed (≈250 damage needed, ≈172 available), and the economy that closes the
gap is discovered only by pressing the eat key with an empty bag** — at which point the game says *"You
have no provisions. Brother Danil sells bread by the hunk."* (And Danil's own gossip line,
`src/data/npcs.ts:134`, advertises his food as "free for the taking" while `vendorTrainer.ts` prices the
bread at 25 copper. That contradiction is in another lane's fence and is a proposal, not my edit.)

### Levers measured, the one the data offers, and the one dropped

**The pair's geometry (`src/data/spawns.ts`) — measured, and the A/B for it is the last number in this
section.** Lever chosen by the size of the
measured term, not by taste: mechanism 2. No stat on any animal was touched; the pack link, the
assist-at-any-distance lore rule, the count of wolves and their standing as a camp all remain. What changed
is that the partners now stand ~18 m apart instead of 6.4 m, so the called partner needs ~3.5 s at chase
speed to arrive — about the time a Level-1 player takes to kill the wolf they actually attacked. A pair
still converges, still punishes standing in the middle of it, and stops being a guaranteed two-on-one the
moment a player swings. Effect on the instrument built for exactly this (`meleeAtStart`: how many mobs are
inside striking distance *at the instant the fight starts*, which `meleeAttackersMax` could not see because
it is a maximum over the whole pull): **mobs-in-melee-at-pull-start went from 2 on 20 of 39 shipped pulls
to 2 on 3 of 36** on the new tree, and median damage per pull 28 → 25.

**Dropped, because it measured nothing: chase speed below the player's walk.** The arithmetic looked
compelling — `chaseSpeed` 5.4/5.1 vs `WALK_SPEED` 5.2 means a walking player is *losing* ground to a
pursuer, so retreat is not a move and every fight the player cannot win is terminal instead of
recoverable. I implemented 4.45/4.35 and re-ran the four-run gate: **3/4 runs died either way**. Two
reasons it did not help, and both are worth keeping in writing. First, the deaths are not caused by being
unable to escape a losing fight; they are caused by a nine-fight bill with no bridge (§11n above), and a
player who cannot see that they are losing cannot decide to flee. Second, `chaseSpeed` is combat-feel's
fence, and the Director's standing instruction for this lane is that numbers arrive once with the numbers
layer. The change is reverted; the branch's diff keeps the geometry only.

**Not measurable through the shipped seams: whether a *fleeing* player breaks a fight off.** My first
answer to that question was wrong in shape — `recovery_probe.cjs` C2 told the player to "break off and
stand still", and a stationary target is caught by any pursuer, so its `-30 HP / 11.5 sim s, regen never
started` is a true statement about standing still and no statement at all about retreating. The corrected
instrument (`tools/qa/retreat_probe.cjs`) aims away from the nearest hunter and holds the shipped forward
key, but it cannot *start* the fight honestly: `Tab` will not acquire a wolf at 16 m even dead-centre on
screen, so a driver has to be inside ~2.5 m to target, which means the escape attempt begins inside melee.
That is **HOOK-TARGET** in `docs/QA_HOOK_REQUESTS.md`. What C2 does establish, and what no counter-argument
has touched, is that **the 6-second hold means a player being chased gets no regen at all** — `fighting`
true in 60/60 samples while two wolves closed 29 m.

## 11p. GAME-CAMPSCALE — three findings, one class: placement interactions at camp scale

The Director asked for one head over H-10b, P1-FLAKE and GATE-j, because they are the same mistake seen
from three places. **Every camp claim in this lane is about which bodies can reach the same swing, and the
thing being measured kept being a different object than the thing being claimed**: the *moment* instead of
the *placement* (§11o), the *stat* instead of the *arrival* (§11n), and the *separation* instead of the
*destination* (GATE-j below). The invariant this branch now encodes, in code and in rows:

> a spacing claim is asked of placement; a placement fix may not create the hazard it removes; and a row
> may not sample a state it did not control.

### GATE-j — my guard cured a chain pull by building a worse one (their bisect, my ownership)

The landmark lane bisected it on identical scenario files and the Director confirmed it against me
(`msg_10649adc2546`, hash correction `msg_7c04101ca9f8`): on `8cc615c` my vineyard quincunx row at
(91, 39) stands **11.51 m** from the lore lane's bridge-approach picket, authored at
`LANDMARKS.garrickShack − (14, 13)` in `src/content/wolvesDefias.ts` as *"first body a player meets coming
from the bridge, pullable alone"*. That is under the guard's own 18.2 m requirement, so
`Enemy.clearanceFrom` slid whichever def was placed **last** — chain spawns are appended after `SPAWNS`, so
the quest-critical picket always loses the argument — and it slid **to (105.7, 51.5), 8.1 m from Garrick
Padfoot**, whose sight is also 9 m and whose pack answers at any distance. Consequence they measured:
*The bounty on Garrick Padfoot*, designed as a duel, became a four-body pull; a Level-6 volunteer on 210 HP
died twice at the camp with Garrick left on 51 HP (36 swings, 75 s). Their before-arm at `1c3c752` shows
the picket unmoved with a 24.07 m minimum outsider edge, which is both their exoneration and the shape my
fix has to land in.

Two things make this worse than bad luck, and I want them in the record rather than smoothed over:

1. **My §11l comment promised 18.4 m of design separation and my data delivered 11.5 m to a body that
   comment never enumerated.** I checked the camp against itself and not against its neighbours.
2. **My P1-FLAKE fix would have amplified the same complaint.** The blanket `if (def.packId) return` I
   narrowed in §11o was also, without anyone intending it, the reason a picket did not have to separate
   from a *pack* neighbour: the old `tooClose` skipped any neighbour carrying a `packId`, so the picket's
   17.5 m from Garrick's door guard was legal. With the exemption narrowed to same-pack-only, that pair's
   requirement became 9 + 2.2 + 3 + 6 + 2 = **22.2 m**, so this branch was going to slide the same picket
   further than the version that killed the volunteer. A guard's exemption that has no stated reason is a
   hazard in either direction; the reason turns out to have been *designed camps*, and the correct rule is
   the one now in the file — exempt by **shared** `packId`, and never slide into a camp.

### The fix, in two halves, and what each half is for

- **Engine (`src/entities/Enemy.ts`).** Every candidate point in the separation spiral is now also asked
  `hostileCamp`: is it inside a *different-kind* sight-aggro camp's neighbourhood — that camp's sight, plus
  `ATTACK_RANGE`, plus **both** roam budgets, plus margin? If the only points satisfying same-kind
  separation are inside somebody else's camp, the guard does not improvise: it keeps the authored home and
  increments `spawnCrowded`, which the `P1 spacing` row already gates at zero. Separation that lands the mob
  in the next camp is the same defect with better paperwork; two designed camps that cannot both stand where
  they were authored is a data conflict for the owning lanes, loudly, not a load-time relocation of a quest
  body.
- **Data (`src/data/spawns.ts`).** The vineyard's five bodies moved to a layout that satisfies its own
  comment: minimum pair **18.0 m** against the **17.2 m** the guard requires of two radius-2 neighbours,
  every one of them **20.6 m+** from the lane picket (needs 18.4) and **28.8 m+** from Garrick's door guard.
  The door guard itself moved 7,3 → 5.5,5.5 with its roam radius 6 → 3: still 6.9 m from Garrick's own home
  (one arm's length, the pack rule intact, still "west of the door"), now **20.4 m** from the lane picket
  instead of 17.5 m. Nothing in the bounty camp needs rescuing now, which is the point — `spawnSeparated`
  for this kind is expected to read near zero because an authored camp that needs no rescue cannot be
  rescued into somebody else's fight.

Measured on the running game (`tools/qa/placement_variance.cjs`, 4 boots, load 38-40): sight-aggro
`defias_thug` nearest-home gaps `[18, 18, 18, 18, 18, 20.82, 20.82, 25.43]` — up from the §11o arm's
`[19.18, …]` and, unlike it, with **no pair under the requirement it is supposed to meet**; `spawnCrowded 0`
in every boot, `spawnSeparated 1`, `spawnNudged 2`, identical across boots.

### The durable oracle (and the red-then-green pair that proves it bites)

`tools/gameplay_smoke.cjs` gains one row: **"no mob outside a pack camp's own pack stands inside that camp's
sight + melee ring (GATE-j)"**. It takes every alive mob that has both a `packId` and a sight radius (Garrick's
shack, the wolf pairs), builds the physical ring `aggro + ATTACK_RANGE`, and asks whether any *other* pack's
body — or any unpacked stranger — stands inside it, on **both** home and live positions. It is mechanism-agnostic:
it does not care whether the intruder got there through the slide, through wander, through a respawn or through
somebody's spreadsheet, which is what a regression oracle for a *class* has to be. Vacuity-guarded the way the
rest of the suite is: no `garrick_padfoot` on the board, or no `packId` field on the snapshot, reports
`null`, never green. It required one additive snapshot field, `mobs[].packId` (the `P1 spacing` row's own
comment has been asking for it since §11l), and it prints `garrickHome`, the nearest approach found and the
full neighbour list so a green is auditable.

The pair that proves it bites, both arms run through the same row on the same bundle port with the same
tool, differing only in whether this branch's two halves are applied (`git stash` of `spawns.ts` +
`Enemy.ts` builds the shipped arm — `smoke_gatej_REDarm.txt`, `smoke_gatej_GREENarm.txt`):

- **Shipped arm (`a418de3`, i.e. the `8cc615c`-era data and guard): 89/91, and the only two reds are the
  two rows that name the two hazards.** GATE-j's payload: `campsChecked ["garrick","garrick"]`,
  `violations` = `defias_thug_52` at **home 11.1 m / live 10.74 m** inside Garrick's 11.2 m ring, and
  `defias_thug_39` at **home 13.81 m / live 10.85 m** inside the door guard's ring. The second one is the
  13.81 m pair the Director asked to keep visible — a row now names it as an encroachment of Garrick's
  camp and points at the slide that put it there. The landmark lane measured 8.1 m for the same body by a
  different measurement (live distance at the roam edge); my row measures home-to-home and live-to-live,
  and both arms of mine agree with their bisect on which body moved and which camp it landed in.
- **This branch: 89/92 ADMISSIBLE, 1 UNMEASURABLE (the host-gated FPS row), 0 reds**, GATE-j `violations:
  []`, `closestApproach 18.61 m`, and `P1 spacing` green with `closestHome 18`, `closestLiveUnengaged
  16.91`, `spawnCrowded 0`, `spawnSeparated 1`, `spawnNudged 2`.

### The class, said once

| finding | object claimed | object measured | cost of the gap |
|---|---|---|---|
| §11o P1-FLAKE | placement | a live instant, wander included | the row was right, my separation was wrong |
| §11n H-10b | Level-1 survivability | per-fight damage | the bridge is an economy, not a stat |
| GATE-j | separation | distance to own kind only | a bounty duel became a four-body pull |

## 12. Open, outside this lane

Two rows in this table were **my own mis-specifications**, corrected here rather than left for
someone to implement blind. `.floater.heal` does not exist on this base: `src/ui.css` has no `heal`
selector at all (only `--health` and `.bar.hp`), so that ask cannot be applied as written and has to
be re-derived from whatever class the floater emitter actually assigns. And my `Digit1` warning was
overstated — the press is guarded by `if (!aaOn)` against `state().combat.autoAttack`
(`round1_playtest.cjs:657`), so it is a **latent** break in the rare state where auto-attack was
switched off, not an always-wrong keypress.

| Item | Owner |
|---|---|
| Bag slot count + quest-bag row read from the exported `BAG_CAPACITY` (`Hud.ts:162` is still a literal `for (let i = 0; i < 6; i++)`, re-verified on the rebased base) | ui-vfx |
| **Equip sink or a vendor-sold bag** — the canonical answer to "bag full". Deferred by the Director on purpose; recorded as a named known gap so the next phase does not rediscover it from a tooltip that offers an action the game cannot perform (§13) | core / ui-vfx |
| Heal-floater colour (the Bandage floater printed a hardcoded `+30` while healing `30 + level*6`). **Re-derive the selector first: no `.floater.heal` class exists in `src/ui.css`** | ui-vfx |
| Hotbar label from `ab.key` instead of row index; general-bar auto-attack button | ui-vfx |
| `KEYS.attack` (`'Digit1'`, `tools/lib/layout.cjs:119`) is Charge on this tree; the guarded recovery press at `round1_playtest.cjs:657` should move to `Digit6` or to `[data-ability]` clicking. **Latent, not always-hit**: it is behind `if (!aaOn)` | harness-hardening |
| LOS test for sight aggro | core/world |
| `?quality=` + governor hysteresis (B22/B17), day/night driver (B20), Save wiring + `types.ts` row (B13), KeyC character panel (B21) | core / world / ui-vfx |
| Phase budgets for C7/C8/C9 are wall-clock numbers applied to a `sim`-clock loop (one authentic level is ~170 `sim`-s ≈ 424 `wall`-s here) — re-express in `sim` seconds or raise them, **with a written reason**, which is the only sanctioned path | harness-hardening |

## 13. B25 retired, B35 found underneath it — the bag capacity question

The Director asked a fair question after merging: `BAG_CAPACITY = BAG_SLOTS` is 6, B25 said three
concurrent 8-count quest stacks plus reward gear cannot fit, so **is 6 wrong, or was the finding
wrong?** Answered with a replay of the shipped `grant()` rule rather than opinion
(`/tmp/opencode/gameplay-data/bag_capacity_math.cjs`, which reads `items.ts`, `quests.ts`, `spawns.ts`
and the constant out of `Loot.ts`, so it cannot drift from the code it describes).

| case | arrivals | stacks occupied of 6 | lost to the cap |
|---|---|---|---|
| **D** | the three 8-count stacks B25 named (`tough_wolf_meat`, `red_burlap_bandana`, `millys_harvest`) | **0/6** | none |
| **A** | the six choose-one chain rewards, **no loot picked up at all** | **6/6** | none — yet |
| **B** | A + one of every junk drop the zone can give | 6/6 | 4 units (pelts, hammers) |
| **C** | A + a moderate haul (3 stacks each) | 6/6 | 20 units |

**So: keep 6, and the original finding is void — but for a reason neither of us had found.** 6 is the
canon anchor: vanilla's general inventory is six slots and extra capacity in Classic comes from
purchasable bags this build does not model. Case D kills the stated example, because
`tough_wolf_meat`, `red_burlap_bandana` and `millys_harvest` are all `questItem: true` and after this
lane's `grant()` exemption they consume **zero** general slots.

Case A is the actual story, and it is worse than what was filed. **`equip` exists only in the
tooltip** (`Hud.ts:395-396`) — there is no equip path anywhere in the codebase, so a chosen reward is
*kept, not worn*. Six choose-one quests (`outfitters_belt`, `soft_fur_lined_shoes`, `militia_dagger`,
`tapered_pants`, `latched_belt`, `pikeman_shield`) therefore fill the bag to 6/6 with no loot at all,
which puts the seventh item into the announced-then-destroyed path — and that seventh item is
frequently a **reward**: `QUEST_AUTO_EXTRA`'s `northshire_barrel` carries no `questItem` flag
(`items.ts:38`). A player could pay for a quest and not receive what they chose in the dialog. The
filed-as-B35 framing is right: the tooltip is a **false surface**, offering an action the game cannot
perform.

**Landed (fix (a), approved):** `grant(itemId, count, { reward: true })` exempts a turn-in reward the
way a quest item is exempt, set at all three places a reward is delivered — `grantRewards`' chosen
item, its `QUEST_AUTO_EXTRA` loop, and the end-card picker, which is a second selection surface that
would otherwise still delete what it just offered. Loot, crates, corpse tiles and `gm.addBag` cannot
claim the exemption, and vendor trash stays honestly capped at six so the bag still means something
(`spawns.ts` pelts and hammers overflow exactly as before). Four new harness checks drive a real
`gm.grantXp` → `gm.accept` → `gm.addBag(×8 bandanas)` → `gm.turnIn(…, 'militia_shortsword')` into a
deliberately full bag and assert the weapon lands, the truthful `You receive loot:` line prints, and
`wolfskin_bracers` is **still** refused with its announcement.

**Deferred on purpose (fix (b)):** an equip sink or a vendor-sold bag. That is the canonical answer
and nobody should have to discover it from a lying tooltip, which is why it is written here as well as
in the handoff. This commit stops the losing behaviour; it does not pretend the feature exists.

## 14. GAME-KEY1 — the auto-attack toggle was inside the GCD gate, so B14's corrective re-press was still swallowed

The keybind oracle this lane added (§11f) failed on the run **immediately after it shipped**, with
`{pre: true, afterFirstPress: false, afterSecondPress: false}` and the neighbouring NOTE printing
`gcd=0.97`. A toggle that flips off and cannot be flipped back for the next 1.5 s.

`Combat.abilityStates()` computes one `usable` flag for every slot, and its first clause was
`if (this.gcd > 0.02) → 'Global Cooldown'`. `useAbility()` honours that flag for every id, including
`auto_attack`, so a toggle press during the GCD was rejected with an error sfx and **no state change**.
`Hud.ts:260` greys the slot from the same flag, so the button also looked disabled — for a preference
switch that spends nothing.

This is precisely the failure B14 was filed for. B14's fix removed the per-ability cooldown
(`cds['auto_attack'] = 1`) and the comment even names the mechanism — *"the old `cds[id] = 1` swallowed
the corrective re-press, which is how a QA run ends up with zero damage for the rest of a fight"* — but
the **global** cooldown kept doing the same thing through another door, and no oracle existed to notice.
That is the reason the oracle exists.

**Fix (in this lane's fence, `src/combat/Combat.ts`):** the GCD gates ability *spends*, so it does not
apply to the toggle — `if (this.gcd > 0.02 && def.id !== 'auto_attack')`. Rage, per-ability cooldown,
"No target in range" and "No uses left" still gate the six real abilities exactly as before; the toggle
has no cost, no swing and no cd, so nothing else can legitimately block it. The hotbar tooltip stops
saying "Global Cooldown" on the auto-attack button as a side effect of sharing the flag.

**The oracle was hardened from the same measurement** rather than left incidental: it now *forces* the
condition (`until(gcd > 0.05)`, target acquired first) and requires `true → false → true` with two
presses 140 ms apart, reporting `gcdAtFirstPress`/`gcdAtSecondPress` and `gcdWasLive`; if no live swing
can be arranged it prints `NOTE GAME-KEY1 oracle ran WITHOUT a forced GCD` instead of pretending. The
Bandage oracle learned the same lesson: it polls for a clear-GCD window (`until(gcd < 0.05)`) instead of
sampling once and skipping — my first draft printed an honest SKIP on `gcd=0.97`, which was correct but
threw the result away.

**Freeze note:** this is shipped-behaviour code changed during the Round 2 freeze. It is on this branch
only, reported to the Director for a merge decision, and the reason to accept it is narrow: it can only
widen the window in which a toggle press *works*, and after the fleet's tactical patch removes its
`press('Digit1')` "recovery" this is the only way a driver can restore auto-attack at all if a script
ever toggles it off — which H-8 shows two of them do. The durable answer is still the named seam
(`gm.setAutoAttack(true)`, Part B), not a keypress whose meaning has already changed once.

## 15. Reproduction

```
node /tmp/opencode/gameplay-data/spawn_math.cjs      # starvation arithmetic on the shipped tables
node /tmp/opencode/gameplay-data/bag_capacity_math.cjs  # B25/B35: replays grant()'s rule on the shipped data (§13)
node /tmp/opencode/gameplay-data/save_seam_roundtrip2.cjs <url>  # runtime quest save/restore + seam map (§9) -- v1's timeout was my own bug
node /tmp/opencode/gameplay-data/save_blob_dump.cjs <url>  # raw SaveData.active + lastRestore.seams, no summary in the way (§9)
node /tmp/opencode/gameplay-data/click_occlusion_probe.cjs <url>  # GAME-2 attribution: elementFromPoint + capture-phase click log (§11b)
node /tmp/opencode/gameplay-data/pacing_model.cjs    # accept -> Level 2, before and after
node /tmp/opencode/gameplay-data/b12_probe.cjs <url> kobold_vermin 2 40   # live TTK in sim seconds
npx vite preview --port <43xx> --host 127.0.0.1 --strictPort
node tools/gameplay_smoke.cjs http://127.0.0.1:<port>/
```

The §9 seam proof, from a scratch directory with `node_modules` symlinked in (the file is
`/tmp/opencode/gameplay-data/seam_assignability.ts`, and its `QuestSaveHost` block is a verbatim
copy of `git show origin/main:src/state/save.ts | sed -n '238,249p'`):

```
ln -sfn <worktree>/node_modules node_modules
npx --prefix <worktree> tsc --noEmit --skipLibCheck --strict --target ES2020 \
    --module esnext --moduleResolution bundler seam_assignability.ts   # -> exit 0
```

