# UP1 — UI/Copy Polish Playtest Report (feat/ui-polish)

**Build:** `3399541` (branch tip at run time) · **Renderer:** ANGLE SwiftShader WebGL2 (headless Chromium, 1280×720)
**Verdict: 14/14 assertions PASS · 0 console errors · 0 page errors · 0 failed requests**

## Screenshots

| file | moment | what proves |
|---|---|---|
| `01_hud_tooltip.jpg` | combat, unit tooltip hovered | custom tooltip "Kobold Vermin / Level 2 Humanoid · Defensive / Attack…"; target-frame **"Rend 2 sec"** (new sec form); chat **"You receive 40 experience."**; purse **"0 Copper"**; tracker "slain: 0/8" colon form; ELWYNN FOREST small-caps; Buff chips incl. **Rend — 4 sec remaining** |
| `02_questlog_open.jpg` | quest log (L) open | Kobold Camp Cleanup: objective sentence, "Kobold Vermin slain: 0/8", Rewards "170 XP  25 Copper" (log keeps the vanilla "XP" abbreviation on the rewards row — correct) |
| `03_perf1_gcd_sweep.jpg` | `?perf=1` LOW tier mid-cooldown | slot-5 shows "6"-sec countdown + GCD conic sweep DOM-asserted at low tier: `conic-gradient(rgba(10,12,16,.45) …)` — tier drop does NOT hide cooldown sweeps |
| `04_ashley_pets.jpg` | Ashley Blank's post | two hunter pups visible; Wilson spawns via the identical data-driven `Npc.spawnPet` loop (see caveat) |

## Task 5 checks
- **Buff/debuff tooltips:** buff chips render titles `Bandage — 2 uses left.` and `Rend — 4 sec remaining on Kobold Vermin.` (DOM `title`, no `\d+s` abbreviations remain — asserted); disabled-slot tooltip swaps to the reason (`Bandage / Global Cooldown` captured live). Custom world-unit tooltip verified visible on hover.
- **GCD sweep at ?perf=1:** tier governor confirmed (`lowFx: true`, chat "Auto-quality: reduced (render scale 80%…"); polled `.slot-cd` during the post-Rend GCD → conic-gradient + countdown digits visible. **PASS.**
- Boot: clean (WebGL2 probe + boot card begin-click), tsc + vite build green pre-run.

## Caveats / notes
- `__WOW_DEBUG__` has no pets surface (`nearestList` excludes `Npc.pets`), so Wilson is verified by: NPC_PETS data row → `Npc.ts:56` loop (same path that renders Adele/Yelper, both visible) → 0 page errors; the wide-angle shot couldn't frame all three pups without fence/avatar occlusion. QA follow-up candidate if a pixel-count is wanted.
- Driver gotcha recorded: auto-attack is **default-on and Tab re-arms it** (`Combat.ts:79/:256`) — pressing `1` toggles it OFF. `tools/ui_polish_playtest.cjs` avoids that; other harness scripts should.
- No persistence/loot-window shot for the `Loot: ` header removal (string-only template edit, tsc-verified); loot-title visible check deferred to the next full playtest round.
