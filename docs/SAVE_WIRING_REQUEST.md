# SAVE WIRING REQUEST — lane B (SaveSystem port + SavePrompt)

**Worker:** task_0931be00da3d (L3 specialist, "HUD, VFX, Icons & Save/Contract UI Lead" lane B)
**Branch:** `ui-vfx-contract` (based on `origin/main` 38cf04b after the `97448a3` lanes merge)
**As of:** 2026-12-05

This document is the **integration contract** for the persistence feature. The save code is
written, self-tested and owned by this lane; **it is inert until main.ts constructs it.** Nothing
outside this lane's four files was touched — the patches below are *requests*, each one owned by
another lane (or by the coordinator during a contract pass).

---

## 0. TL;DR for the main.ts lane

Six statements + two imports, appended in the existing
`// ── 3a-extras / 3b-extras append point` block, immediately **before** `game.start()`:

```ts
import { SaveSystem, makeCombatSaveHost } from './state/save';   // (line 30 area, with the other imports)
import { SavePrompt } from './ui/SavePrompt';                    // (line 30 area)

// ── save (lane ui-vfx/B) — persistence + "resume this character?" card ──────────
const nosave = new URLSearchParams(location.search).get('nosave') === '1';
const save = new SaveSystem(game, { ignoreExisting: nosave });
save.injectCombat(makeCombatSaveHost(combat, loot));
save.injectQuests(quests);
game.registerSystem(save);
SavePrompt.init({ save, nosave });
```

`makeCombatSaveHost` exists precisely so that this block needs **no** knowledge of `Combat.ts`
internals (no `HP_PER_LEVEL` import, no `ITEMS` import, no `loot.bag` field poking). If you would
rather not import the factory, the hand-written adapter is in §5.1.

---

## 1. What this lane shipped

| File | Role |
| --- | --- |
| `src/state/save.ts` | The ported `SaveSystem` (from the stranded `feat/save-3f:src/core/SaveGame.ts`, 1128 lines) re-adapted to the **current** frozen contract, plus storage helpers, the host factory and the xp-curve math exports. |
| `src/ui/SavePrompt.ts` | Classic-styled "resume this character?" card, self-appends into `#ui-root`, no core edits. |
| `tools/save_selftest.cjs` | Headless-Chromium isolation proof: capture → persist → **real page reload** → restore, against fake hosts. No game boot. |
| `docs/SAVE_WIRING_REQUEST.md` | This file. |

### Public surface of `src/state/save.ts` (what main.ts / other lanes may import)

```ts
class SaveSystem implements System {
  constructor(game: Game, opts?: SaveOptions)
  init(game: Game): void; update(dt: number, now: number): void; dispose(): void;
  pending(): SaveData | null;      hasSave(): boolean;      current(): SaveData;
  injectCombat(host: CombatSaveHost | null): void;
  injectQuests(host: QuestSaveHost | null): void;
  applyNow(opts?: { teleport?: boolean; announce?: boolean; force?: boolean }): boolean;
  saveNow(source?: 'menu' | 'hotkey' | 'debug'): boolean;
  wipe(persist?: boolean): void;   exportJSON(): string;   peek(): SavePeek;
}
interface SaveOptions { key?; autosaveMs?; posMs?; debounceMs?; maxBytes?;
                        autoApply?; ignoreExisting?; debugHandle? }

function makeCombatSaveHost(combat: CombatHostLike, loot: LootHostLike,
                           opts?: { bagCapacity?: number }): CombatSaveHost
function readSaveHeader(): SaveData | null      // storage read, no Game needed (SavePrompt uses it)
function hasSaveBlob(): boolean
function deleteSaveBlob(): boolean
function hpMaxForLevel(level: number): number   // mirror of Combat's private HP_PER_LEVEL (see §6.2)
const SAVE_KEY = 'northshire.save.v1', SAVE_VERSION = 1, SAVE_HP_PER_LEVEL = 22
normalizeXp / shiftXpToLevel / xpNeedAt / LEVEL_CAP / XP_CAP / parseSaveData / validateSave
```

`peek()` is the whole evidence surface: besides `has/applied/bytes/warnings`, it carries the QA
oracle trio `ignored: boolean` (⟺ `?nosave=1`), `reads`, `writes` (§4.1) and the restore report added
after the Director's pre-merge review — `lastRestore: { bagEntries, bagRestored, bagClampedTo,
droppedEntries, dropped[], capacitySource: 'host'|'ceiling', seams{xp,hp,money,bag,quests} } | null`
plus `sentinels: { ok, reason: 'seam-missing'|'seam-threw'|'handled', seam, fellBackTo?, ts }[]`
(B27-R ring, newest last, cap 50, a local copy of `Runtime.ts`'s `GmSentinel` shape — `save.ts` does
not import the UI layer). See §5.5 and drift rows 6.11–6.12.

`SaveSystem` installs the sanctioned debug lever `window.__northshireSave`
(`peek/wipe/export/save/apply/has/pending/setHosts`) and merges one `save` function into the
existing playtest surface `window.__WOW_DEBUG__` (that object documents itself as merge-friendly;
`tools/daytona/scenarios/*` scans it for `/^save/i`). Set `debugHandle: false` to suppress.

---

## 2. The exact main.ts patch, line by line

Placement matters more than the code. Current `src/main.ts` (75 lines) has exactly one legal zone
for this: the `// ── 3a-extras / 3b-extras append point` comment at **line 64**, i.e. after
`game.registerSystem(new AudioEngine(game));` (line 62) and before `game.start();` (line 68).

```ts
 62  game.registerSystem(new AudioEngine(game));
 63
 64  // ── 3a-extras / 3b-extras append point: …
 65                                   // ← INSERT THE BLOCK HERE (see below), then:
 66  game.start();
```

```ts
// ── save (lane ui-vfx/B) — persistence + "resume this character?" card ──────────
// Registered LAST on purpose: init() then runs after every host exists, and the
// resume prompt is built from state that is already live. ?nosave=1 → READ nothing, WRITE
// nothing, apply nothing, show no card (§4.1 — the QA fleet asserts on this).
const nosave = new URLSearchParams(location.search).get('nosave') === '1';
const save = new SaveSystem(game, { ignoreExisting: nosave });
save.injectCombat(makeCombatSaveHost(combat, loot));
save.injectQuests(quests);
game.registerSystem(save);
SavePrompt.init({ save, nosave });
```

| Line | Why it is exactly this |
| --- | --- |
| `const nosave = …?nosave=1` | Every existing playtest tool (`tools/gameplay_smoke.cjs`, `boot_check.cjs`, `tools/daytona/scenarios/*`) must keep booting deterministically. One query flag gives them a session that neither reads the stored character, nor is interrupted by a card, nor leaves a blob behind — see §4.1. |
| `new SaveSystem(game, { ignoreExisting: nosave })` | `autoApply` is deliberately **not** passed, so it stays `false`: restoring is an explicit decision made by the player on the SavePrompt card, not a side effect of boot. `ignoreExisting` skips the storage *read* entirely — no adopt, no chat echo, no card. |
| `save.injectCombat(makeCombatSaveHost(combat, loot))` | The save system never imports `CombatSystem`/`LootSystem` (zero-coupling rule). It gets a duck-typed host of *public* fields/methods instead — the same idiom `src/ui/Runtime.ts`'s `gm` setters use. The factory also filters bag ids through `ITEMS`, so a hand-edited blob cannot hand the bag painter garbage. |
| `save.injectQuests(quests)` | `QuestSystem` already structurally satisfies `QuestSaveHost` (`status`, `activeList` are public). The *write* seam (`forceStatus`/`seedProgress`) is missing on this branch — see gap §6.1. Passing the live object means the save system picks the setters up automatically the moment the quests lane adds them, with no change here. |
| `game.registerSystem(save)` | `Game.registerSystem` only inits immediately when the loop is already running (`core/Game.ts:51`); before `start()` it appends, so `save.init()` runs **last** in `Game.start()`'s init sweep — after World has built terrain (`heightAt`/`isWalkable` are valid for the restore teleport) and after Chat exists (so its notices are visible). |
| `SavePrompt.init({ save, nosave })` | One line, no arguments to invent. Passing `save` removes any dependency on the debug handle. The card is *deferred* internally until the BootCard is dismissed, so it can never steal the first gesture that gates audio. |

**Teardown.** `Game` has no `unregisterSystem`, and the real game never tears down — but
`save.dispose()` unsubscribes every bus listener, removes the four window lifecycle listeners
(`visibilitychange`, `pagehide`, `beforeunload`, `storage`) and deletes `window.__northshireSave`.
If a lane ever hot-restarts systems (a future "Reset character" flow or a scenario runner), call
`save.dispose()` and also `SavePrompt.dispose()`; the selftest exercises both.

**Ordering constraints, all satisfied by the block above:**
1. after `combat`/`loot`/`quests` exist (they are constructor arguments);
2. after `world`/`player` are on the facade (`applyNow` teleports through `game.world.heightAt` /
   `isWalkable` and `game.player.position`);
3. before `game.start()` so `update()` is in the loop from frame 1 and no autosave tick is missed.

---

## 3. What SavePrompt does with no core edits at all

`SavePrompt.init()` may even be called with **no arguments** — it then finds the system through
`window.__northshireSave` (installed by `SaveSystem` by default). Behaviour:

* Reads the blob with `readSaveHeader()` (pure `localStorage`, no `Game` needed). No blob, or
  `?nosave=1`, or a failed-validation blob → **it never touches the DOM at all**.
* Appends `#save-prompt` into `#ui-root` and injects its own tiny `<style id="save-prompt-css">`
  (it does **not** edit `src/ui.css` / `hud2.css` / `vfx.css` — those are sibling lanes); the frame
  itself is the shared language: `.panel` + `.pane-title` + `.stone-btn`, gold-on-brown, Georgia.
* Card content is real save data: `Level N Warrior · Northshire Volunteer`, quests completed,
  bag slots, purse (`fmtMoney` from `src/ui/Runtime.ts`, so "25 Silver 0 Copper" stays canon),
  and "Saved 3 minutes ago".
* **Resume** → `save.applyNow()` (teleport + host hydration), card hides, chat says
  `Progress restored — Level N, M quest(s) completed.`
* **Delete** → one Classic confirmation step, then `save.wipe()` + chat `Save data cleared…`.
* `Dispose`/`dispose()` removes the node, the style tag and the observers (used by the selftest).

z-index is 52 (above BootCard's 50 / endcard's 46) **and** it waits for `#boot-card.done`, so the
two cards never overlap on screen and the boot gesture keeps working.

---

## 4. Persistence semantics worth knowing before you review the diff

* **First-write-on-boot is intended**: a default-context session writes `northshire.save.v1`
  within ~15 s of `game.start()` **with no player action** — the 15 s autosave cadence is what
  makes tab-close-safe persistence real for a multi-minute quest chain. That write IS counted:
  `peek().writes` (and `reads`) are per-attempt counters, so the fleet's contamination surface
  is one measurable number, and `?nosave=1` drives it to exactly `reads:0, writes:0`
  (proven on the shipped build by `tools/director_save_wiring_proof.cjs`, and by selftest
  phase G in-lane). Treat a default-context boot as a WRITE, always.

* **Autosave**: 15 s full-state write, 300 ms trailing debounce for bursts, plus immediate flushes
  on level-up, quest turn-in, death (`health.changed` hp≤0 **and** `player.died`), `death.released`,
  `game.phase='endcard'`, tab hide and `pagehide`/`beforeunload`.
* **Anti-clobber**: when a blob is found it is *adopted* as the working snapshot without touching
  any system. So if the player ignores the prompt, the 15 s autosave cannot overwrite a Level 4
  save with the Level 1 state of the new session. Host state always wins when a host reports a
  *higher* level; hp/money/bag are taken verbatim (vendor spend and damage are legitimate drops).
* **Never blind-restore**: position is re-validated against `world.isWalkable` and falls back to
  `LANDMARKS.spawn`; Y is always re-derived from `world.heightAt` (height is not stored at all).
  A save restored through a host that lacks `setXpAndLevel` degrades to `addXp` and *says so*.
* **Corrupt blobs** are never applied: bad JSON is dropped, a foreign `v` is left alone for a
  future migrator, and either way the player gets exactly one chat notice and boots fresh.

### 4.1 The `?nosave=1` isolation contract (machine-assertable — the QA fleet depends on it)

A page that carries `?nosave=1` (i.e. `main.ts` passes `ignoreExisting: true`) is **fully isolated
from persistence**, not merely "restoring disabled":

1. `localStorage.getItem(SAVE_KEY)` is **never called** by the save system, and
   `localStorage.setItem(SAVE_KEY, …)` is **never called** either — `write()` short-circuits before
   it touches storage, so the run cannot leave a character behind for the next scenario.
   (`SavePrompt.init` bails out before its own storage read too.)
2. The `#save-prompt` node is **never created** — not hidden, not created-then-hidden. `init()`
   returns `null` before it builds any DOM.
3. Both facts are assertable without reading storage:

```ts
window.__northshireSave.peek().ignored            // true  ⟺ ?nosave=1 was in force (never undefined)
window.__northshireSave.peek().reads              // 0     under ?nosave=1, ≥1 otherwise
window.__northshireSave.peek().writes             // 0     under ?nosave=1
window.__WOW_DEBUG__.save.peek().ignored          // same boolean, on the playtest surface
window.__WOW_DEBUG__.saveIgnored                  // …and as a plain field, for `typeof === 'boolean'`
```

The fleet assertion the Director asked for works verbatim:

```js
await page.goto('http://…/?nosave=1');
await page.evaluate(() => window.__WOW_DEBUG__.save.peek().ignored === true
                       && !document.getElementById('save-prompt'));   // → true
```

* Precondition: the §2 block must be in `main.ts` — `__WOW_DEBUG__.save` is installed by
  `SaveSystem.init()`. Until then it is `undefined`, which means **"persistence is not wired"**, and
  a scenario should treat that as *not* proof of a fresh boot rather than as `ignored === false`.
* `saveNow()` under `?nosave=1` answers honestly — chat `Saving is switched off for this session
  (?nosave=1).` and returns `false` — instead of printing a fake `Save done.`
* `tools/save_selftest.cjs` phase **G** asserts all three claims in a fresh context under `?nosave=1`
  *versus* the default context, using a wrapper spied around `Storage.prototype.getItem/setItem`.
* One deliberate exception: `wipe()` (an explicit player/console lever) still removes the key even
  under `?nosave=1`, because deleting is the user asking for a deletion, not a session writing state.


---

## 5. Companion patches this lane needs from OTHER owners (verbatim, ready to apply)

### 5.1 `src/main.ts` — the hand-written host adapter (only if you skip `makeCombatSaveHost`)

This is what the factory does internally; it is here so the main.ts lane can see and audit it.
It is also the version that needs `HP_PER_LEVEL` exported from Combat (gap §6.2).

```ts
save.injectCombat({
  setXpAndLevel: (xp, level) => {
    combat.level = level; combat.xp = xp;
    combat.playerHpMax = hpMaxForLevel(level);          // or 100 + (level - 1) * HP_PER_LEVEL
    combat.playerHp = combat.playerHpMax;               // never restore into death
  },
  setHp: (hp) => {
    combat.playerHp = Math.max(1, Math.min(combat.playerHpMax, hp));
    game.bus.emit('health.changed', { hp: Math.round(combat.playerHp), max: combat.playerHpMax });
  },
  setMoney: (copper) => { loot.moneyCopper = Math.max(0, Math.round(copper)); },
  setBag: (bag) => { loot.bag = bag.filter((b) => !!ITEMS[b.item]).map((b) => ({ ...b })); },
  get level() { return combat.level; }, get xp() { return combat.xp; },
  get playerHp() { return combat.playerHp; },
  get moneyCopper() { return loot.moneyCopper; }, get bag() { return loot.bag; },
});
```

### 5.2 `src/quests/QuestSystem.ts` — the quest hydration seam (**APPLIED `9ed323b`; round-trip e2e-proven 21/21 with 0 errors — `docs/references/hud_before_after/panels_questhydration_restored.png`**)

Without it a restored session loses its quest book: the card still says "3 quests done", the XP
and position come back, but `status()` reports `locked`/`available` again. `save.ts` detects this,
warns (`peek().warnings`), tells the player once, and refuses to fake it: `accept()`/`turnIn()` are
*transactional* and would double-grant XP and rewards, so there is no legitimate zero-edit path.
These are the stranded branch's two methods (`git show feat/save-3f:src/quests/QuestSystem.ts`),
re-checked against this branch's private `states`/`progress` maps and `recompute()` — insert
directly above `turnIn()` (line ~167):

```ts
  // ---------------------------------------------------------------- save/restore hydration
  /** Plant a quest status (done → unlocks the next chain gate through recompute). */
  forceStatus(internal: string, status: QuestStatus): boolean {
    const q = QUEST_BY_ID[internal];
    if (!q) return false;
    if (status === 'active' || status === 'completable') {
      this.states.set(internal, status);
      if (!this.progress.has(internal)) this.progress.set(internal, {});
    } else if (status === 'done') {
      this.states.set(internal, 'done');
    } else { // 'available'
      this.states.set(internal, 'available');
      this.progress.set(internal, {});
    }
    this.recompute();
    return true;
  }

  /** Seed objective counters for an ACTIVE quest (tracker shows 6/8, not 0/8).
   *  Deliberately does NOT run checkCompletions: a save whose objectives were already
   *  met is restored as 'completable' by the SaveSystem, so nothing auto-completes here. */
  seedProgress(internal: string, progress: Record<string, number>): boolean {
    const q = QUEST_BY_ID[internal];
    if (!q) return false;
    const p = { ...(this.progress.get(internal) ?? {}) };
    for (const o of q.objectives) {
      const v = progress[o.counter];
      if (typeof v === 'number' && Number.isFinite(v)) p[o.counter] = Math.min(o.need, Math.max(0, Math.round(v)));
    }
    this.progress.set(internal, p);
    return true;
  }
```

`save.ts` calls them duck-typed (`host.forceStatus ?? host.setStatus`,
`host.seedProgress ?? host.setProgress`), needs no cast, and turns on drift reconciliation only
after a setter has actually succeeded — so this patch can land before or after main.ts's block
without either side breaking.

### 5.3 `src/ui/Hud.ts` — the Esc-menu "Save Game" button (6 lines, from the stranded branch)

`save.ts` already listens for `'save.request'`, so the button needs no handle to the save system;
its reply is the ordinary `'chat'` echo `Save done.` Insert before the `Hide UI (H)` button in the
esc-menu builder:

```ts
    // Lane save/B hook: asks the SaveSystem to write NOW through the sanctioned
    // 'save.request' bus row (declared in state/save.ts); the reply is the 'Save done.'
    // chat echo, so this button needs no handle to the save system.
    const saveBtn = el('button', 'stone-btn clickable', this.menu, 'Save Game');
    saveBtn.id = 'menu-save';
    saveBtn.addEventListener('click', () => this.game.bus.emit('save.request', { source: 'menu' }));
```

### 5.4 `src/state/types.ts` — fold the extension row into the contract (coordinator)

`save.ts` currently uses the **sanctioned escape hatch** (types.ts header, lines 19-23) to declare
its one row. It is declared in exactly one file, lowercase.dotted, and is flagged here:

```ts
declare module './types' { interface BusEvents { 'save.request': { source: 'menu' | 'hotkey' | 'debug' } } }
```

At the next contract pass, move that row into `BusEvents` (next to `'sfx'`) and delete the
augmentation from `save.ts`. Nothing else in the codebase declares or emits it yet.

---
### 5.5 `src/combat/Loot.ts` — publish the bag capacity (one line, B25-class defect)

**The bag's size belongs to the bag.** Today `src/combat/Loot.ts:18` holds
`const BAG_SLOTS = 6;` as a private constant: `grant()` refuses the 7th stack and `refreshBag()`
renders exactly six cells, but *nothing public exposes the number*, so no other system can respect
it. The save system therefore cannot ask "how much bag is there?" and — before this fix — restored
bags against `MAX_BAG_ENTRIES = 64`, its own serialized-blob safety ceiling. A 9-stack save would
have been handed over whole, silently: Loot shows six, keeps six, and three stacks exist only in the
save file, re-dropping themselves on every subsequent write. That is the same class of defect the
QA fleet files as B25 (state a system reports but cannot hold). The rule now enforced here is:
**`Loot.ts` exporting `BAG_CAPACITY` is the single source of truth for how many stacks a character
carries; `save.ts` clamps the restored bag against the capacity the HOST reports; `MAX_BAG_ENTRIES`
is a storage safety ceiling and nothing else** — a ceiling that stops a pathological loot storm from
blowing the localStorage quota, never a bag size. Until the line below lands, `save.ts` clamps at
the ceiling and records `peek().lastRestore.capacitySource === 'ceiling'` plus a named sentinel
naming the missing publication, so the fallback is visible to a reviewer instead of being a number
that happens to look like a policy. When a clamp does bite, the player hears it
(`Your bags hold 6 stacks — 3 items from your save could not fit and were left behind.`), the
warning is `bag restored: 9 entries clamped to 6 (capacity) — dropped 3: …`, the choice of what to
drop is quest-items-first (a lost `Garrick's Head` costs a whole bounty chain, a lost tunic costs
nothing), and `peek().lastRestore.{bagClampedTo, droppedEntries, dropped, capacitySource}` makes the
whole outcome assertable. Requested change (owned by the gameplay-data/combat lane — this lane will
not touch `Loot.ts`):

```ts
export const BAG_CAPACITY = BAG_SLOTS;   // src/combat/Loot.ts, next to line 18
```

and then, in the main.ts block, either of these (both are already supported by `save.ts`, no
further work here):

```ts
save.injectCombat(makeCombatSaveHost(combat, loot, { bagCapacity: BAG_CAPACITY }));  // explicit
save.injectCombat(makeCombatSaveHost(combat, loot));                               // if LootSystem
                                                                                   // gains a public
                                                                                   // bagCapacity field
```

`makeCombatSaveHost` reads, in order: `opts.bagCapacity` → `loot.bagCapacity` → `loot.bagSlots` →
`loot.BAG_SLOTS`, and the host seam `CombatSaveHost.bagCapacity` / `getBagCapacity()` is honoured
for any adapter that wants to supply it directly.


## 6. Contract drift report — stranded `feat/save-3f` vs `ui-vfx-contract` (what changed and how it was absorbed)

The stranded file predates two contract waves (3H re-apply + the UP1/QA harvest merge). Findings,
worst first, each with the workaround that is **already in `src/state/save.ts`**:

| # | Drift found | Effect if ported verbatim | Resolution in `save.ts` |
| --- | --- | --- | --- |
| 6.1 | `QuestSystem.forceStatus` / `seedProgress` do **not** exist on this branch (they were added by commits `d5ffe59`/`99c05b7` on the stranded branch and never merged). | Port is type-clean (all host members optional) but quests silently never restore. | Graceful degrade + loud, once-per-session chat notice + `peek().warnings`; no fake restoration. Ready patch requested in §5.2. The selftest covers **both** shapes (host with and without the setters) so the lane's CI goes green the moment quests land the seam. |
| 6.2 | `HP_PER_LEVEL = 22` is a private `const` in `src/combat/Combat.ts:58` (the stranded branch exported it; that diff never landed). | The stranded main.ts wiring (`import { CombatSystem, HP_PER_LEVEL }`) does not typecheck here. | `save.ts` exports `hpMaxForLevel()` + `SAVE_HP_PER_LEVEL` and the host factory uses them, so **main.ts needs no Combat import at all**. One-word alternative: `export const HP_PER_LEVEL` (then the adapter may use the real constant). If 3b ever changes the constant, update `SAVE_HP_PER_LEVEL`; the selftest asserts the mirror against `hpMaxForLevel(1..6)`. |
| 6.3 | `'save.request'` is not in the frozen `BusEvents` (it was declared in the stranded file too — same trick, wrong path: `'../state/types'`). | `tsc` error: relative module augmentation path breaks when the file moves to `src/state/`. | Declared once as `declare module './types'` in `save.ts`; §5.4 asks for the fold-in. |
| 6.4 | `'player.died'` / `'player.alive'` rows exist in the contract but **`CombatSystem` still does not emit them** (verified: only `death.released`, `health.changed`, `xp.gained`, `levelup` are emitted). | Death saves would never happen if keyed off `player.died` alone. | Kept both paths, exactly as the stranded file argued: primary key is `health.changed` with `hp ≤ 0`, `player.died` stays as the forward-compatible hook, `death.released`/`player.alive` re-home the stored position. Double-write is idempotent. |
| 6.5 | `src/core/SaveGame.ts` (the old owned path) no longer exists, and this branch's contract puts shared runtime state under `src/state/` (`types.ts` only). | Import paths + ownership would be wrong. | Landed as `src/state/save.ts`; `types.ts` untouched; `src/core/**` untouched (the selftest imports the real `EventBus` read-only). |
| 6.6 | `xpCurve.ts` (`XP_TO_NEXT = [400,750,1100,1400,1950,2650]`, `MAX_LEVEL = 6`) and `layout.ts` (`VALLEY.bounds`, `LANDMARKS.spawn`) are **unchanged** — `LEVEL_CAP`, `XP_CAP`, `normalizeXp`, `shiftXpToLevel` and the position clamps carried over verbatim. | — | Re-asserted by the selftest's curve table rather than trusted. |
| 6.7 | `QUESTS` gained copy edits (`completionText` for Report to Goldshire) and `QUEST_BY_ID` exists; `fmtMoney`/`fmtSilver` moved to long-form canon ("25 Silver 0 Copper"). | Cosmetic only. | `deriveStatus` now reads `QUEST_BY_ID` (O(1)) instead of `QUESTS.find`; `SavePrompt` imports `fmtMoney` from `src/ui/Runtime.ts` so money copy stays owned by the UI-polish canon and cannot drift. |
| 6.11 | **Director pre-merge finding (B25-class), fixed here**: restore sliced/replaced the bag at `MAX_BAG_ENTRIES = 64` while `Loot.ts` enforces a private `BAG_SLOTS = 6` — no owner for the number, and the slice was silent. | A 9-stack save "restored" 9 stacks into a 6-cell bag: 3 stacks invisible in the UI, refused by `grant()`, and re-dropped on every later write. | Bag is clamped to the host-reported capacity (`CombatSaveHost.bagCapacity` / `getBagCapacity()` / the factory's duck-typed read), quest items kept first, loud `warn` + chat notice + `peek().lastRestore.{bagClampedTo,droppedEntries,dropped,capacitySource}`. §5.5 requests the one-line `BAG_CAPACITY` export. Asserted by `save_selftest` **H1–H9**. |
| 6.12 | **Director pre-merge finding, fixed here**: `applyCombat` warned when `setBag` **threw** but said nothing when `setBag` did **not exist** — the B27 lesson in the other direction. | A host without the seam looked exactly like a successful restore (`{}`-host and correct-host were indistinguishable from outside). | B27-R named sentinels on the save lever (local `SaveSentinel` copy of `GmSentinel`, no `ui/Runtime` import): `seam-missing` / `seam-threw` / `handled` with `seam: 'CombatSaveHost.setBag'` etc., readable as `peek().sentinels`; every seam also names itself in `peek().lastRestore.seams`. Asserted by **H10–H13**. |
| 6.8 | No bus row announces "a save was restored" (only `'chat'`). | A lane that wants to re-sync on restore has nothing to listen to. | `applyNow()` emits only two frozen rows (`quest.marker.refresh`, and `quest.accepted` **opt-in** via `{announce:true}`); `SavePrompt` exposes `onResume`/`onDelete` callbacks for whoever wires it. Requested row for a future contract pass: `'save.restored': { level: number; quests: number }`. |
| 6.9 | **Bug found in the stranded source, fixed here**: `update()` computed `Math.round(playtime + dt * 10) / 10` — the rounding brackets cover the whole expression, so the sum is rounded *before* the divide. | 2.5 s ticks went 0 → 2.5 → 2.8 → 2.8: `SaveData.playtime` saturated at ~3 seconds forever and every save stamp after that lied. | Rewritten to `Math.round((playtime + dt) * 10) / 10` (one decimal of the sum). Asserted by `save_selftest` **A9** (kills 3 wolves / playtime 8 s after three 2.5 s ticks). |
| 6.10 | **Bug found in the stranded source, fixed here**: `applyPosition()` teleported the player but then `samplePosition(true)` re-copied from `lastMove`, which a freshly restored session has not fed yet (`player.moved` only resumes next frame). | Any write inside the first frame after a restore — a `pagehide` right after clicking Resume, or the autosave tick — wrote the **spawn position** back over the position it had just restored, silently teleporting the character home on the *next* load. | `applyPosition` now seeds `lastMove` + `lastMoveSeen` from the applied coordinates before sampling. Asserted by **B19** (post-restore write round-trips `pos = -45.25 / 88.5 / 1.234`, not the spawn). |

---

## 7. How `tools/save_selftest.cjs` proves it in isolation (no game boot, no WebGL)

1. `esbuild` (already in `node_modules` as a Vite dep) bundles
   `/tmp/opencode/ui-vfx/save/entry.ts` — a scratch harness that imports the real
   `src/state/save.ts` and the real `src/core/EventBus.ts` — into one `.mjs`. Type-only imports
   (`three`, `state/types`) are erased, so **nothing WebGL-related is loaded at all**.
2. An in-process `http` server serves that scratch directory on **127.0.0.1:4363** (lane-allowed
   port; `?port=` overrides). localStorage needs a real origin, so a static server, not `file://`.
3. Chromium (`/usr/bin/chromium`, the same SwiftShader flags as `tools/gameplay_smoke.cjs`) loads
   `selftest.html`. A fake `Game` facade (real `EventBus` + stub `player`/`world`) is built in-page.
4. **Phase A**: emit a realistic event storm (`xp.gained`/`levelup`/`quest.*`/`loot.acquired`/
   `money.gained`/`mob.died`/`player.moved`) → assert the debounced + explicit write lands in
   `localStorage`, and assert the SavePrompt card auto-appended with the right copy.
5. **Phase B = `page.reload()`** — a genuine fresh module instance reading the same
   `localStorage`. Assert `pending()` matches the pre-reload snapshot, click **Resume** in the DOM,
   and assert XP/level/hp/money/bag/quest state/position actually hydrated into *new* host objects.
6. **Phase C**: reload again, click **Delete**, assert the blob is gone and a fresh session starts
   at Level 1 in memory. Phase D exercises the degraded host (no quest setters, no `setXpAndLevel`)
   and asserts it warns instead of throwing.
7. Prints a PASS/FAIL table, writes `/tmp/opencode/ui-vfx/save/save_prompt.png` (visual evidence of
   the card) and `save_selftest.json`, exits non-zero on any failed assertion.

### 7.1 Measured result (this branch, 2026-12-05)

```
node tools/save_selftest.cjs        →  88/88 assertions passed      (exit 0)
npx tsc --noEmit                    →  clean for src/state/save.ts + src/ui/SavePrompt.ts
```

| Phase | What it pins down |
| --- | --- |
| **build** | esbuild bundles the two lane files **plus the real `core/EventBus.ts`** (393 KB, ~180 ms) |
| **A** (10) | capture→persist: xp-curve conversion, quest done/active split, throttled position sampling, bag/purse/kills/playtime, blob re-validates |
| **B** (19) | real `page.reload()` → resume card self-appends into `#ui-root` with correct copy → DOM click on **Resume** hydrates level/xp/hp+hpMax/money/bag/quest states/objective counters/position+yaw into *new* hosts → card leaves the DOM → write round-trips |
| **C** (5) | anti-clobber across three boots; Delete is confirm-twice; "Keep" does not wipe |
| **D** (7) | today's QuestSystem (no `forceStatus`) and a setter-less combat host: warns, tells the player once, keeps the saved quest book intact, never throws |
| **E** (7) | hostile data: damaged JSON dropped + reported, foreign `v` left alone + reported, missing position → Abbey spawn, unwalkable position → spawn + warning |
| **F** (11) | pure math (xp curve/steps/`normalizeXp`/`shiftXpToLevel`/hp mirror/`validateSave` repair), BootCard gate, `dispose()` teardown + clean re-install |
| **G** (11) | the §4.1 `?nosave=1` isolation contract, with a `Storage.prototype` spy as the independent second oracle |
| **H** (14) | §5.5 bag capacity: ceiling-vs-host clamp, the exact warn wording, quest-items-first keep order, the player notice, and a host **without** `setBag` producing a `seam-missing` sentinel instead of silence (B25/B27-R) |

Evidence written per run: `save_selftest.json`, `save_prompt.png`, `save_prompt_confirm.png`
(default `/tmp/opencode/ui-vfx/save/`, which is this lane's scratch dir).
`--keep` leaves the regenerated `entry.mjs` / `selftest.mjs` bundle behind; `--port=` moves the
server inside the lane's 4363-4365 window; the run always closes its one chromium instance.
Stills and DOM oracles only — this tool measures nothing about frame rate, and per the Director's
host ruling no fps number appears in its output or in this document.
