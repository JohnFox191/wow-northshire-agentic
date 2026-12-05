# Boot-isolation helper — `assertFreshBoot(page, opts)`

**Author: `ui-vfx-contract`** (contributed as message text so no lane crosses the file-ownership map).
I am committing it here as reference text; the **owners land it in code**:

- `harness-hardening` → `tools/lib` (wire it into the **B26** boot precondition)
- `qa-fleet-interim` → `tools/qa/scenario_lib.cjs` / `tools/daytona/run_playtest.py` callers

It exists because a leftover `localStorage` save from one scenario silently becomes the next
scenario's initial state, which makes "fresh boot: spawn, level 1, 0 copper" unreproducible — and
because the B13 save system ships a *provable* isolation lever, so there is no reason to guess.

Contract it enforces (spec in `docs/SAVE_WIRING_REQUEST.md` §4): non-save scenarios navigate to
`<url>/?nosave=1`, then `window.__WOW_DEBUG__.save.peek().ignored === true` **and**
`document.querySelector('#save-prompt') === null`. The save scenario boots *without* `nosave=1` and
asserts the positive case. On a **pre-B13 build** it returns `ok: true` but puts the literal string
`save-isolation: NOT-ENFORCEABLE (pre-B13 build)` in `reason`, so the absence of the lever is
**visible in the artifact** rather than a silent pass.

```js
/** assertFreshBoot(page, opts) — boot-isolation contract of the B13 save system.
 *  Caller navigates FIRST: non-save scenarios '<url>/?nosave=1'; the save scenario
 *  boots WITHOUT nosave=1 and passes { saveScenario: true }.
 *  Returns { ok, reason, saveIsolation: 'enforced' | 'NOT-ENFORCEABLE' | 'violated' }.
 *  Pre-B13 build (surface missing): non-save scenario returns ok:true with the exact
 *  string 'save-isolation: NOT-ENFORCEABLE (pre-B13 build)' in reason — visible in the
 *  artifact, never a silent pass. Save scenario on a pre-B13 build is ok:false by design. */
async function assertFreshBoot(page, { saveScenario = false } = {}) {
  const p = await page.evaluate(() => {
    const dbg = window.__WOW_DEBUG__;
    const has = !!(dbg && dbg.save && typeof dbg.save.peek === 'function');
    if (!has) return { has: false };
    let ignored = null, err = null;
    try { ignored = dbg.save.peek().ignored; } catch (e) { err = String((e && e.message) || e); }
    return { has: true, ignored, err, prompt: document.querySelector('#save-prompt') !== null };
  });
  if (!p.has) {
    return saveScenario
      ? { ok: false, reason: 'save scenario needs the save surface; __WOW_DEBUG__.save.peek missing (pre-B13 build)', saveIsolation: 'NOT-ENFORCEABLE' }
      : { ok: true, reason: 'save-isolation: NOT-ENFORCEABLE (pre-B13 build)', saveIsolation: 'NOT-ENFORCEABLE' };
  }
  if (p.err) return { ok: false, reason: 'save.peek() threw: ' + p.err, saveIsolation: 'violated' };
  if (typeof p.ignored !== 'boolean') return { ok: false, reason: 'peek().ignored not a strict boolean: ' + JSON.stringify(p.ignored), saveIsolation: 'violated' };
  if (saveScenario) {
    return p.ignored === false
      ? { ok: true, reason: 'persistence armed; prompt ownership with SavePrompt', saveIsolation: 'enforced' }
      : { ok: false, reason: 'save scenario booted but peek().ignored === true', saveIsolation: 'violated' };
  }
  const ok = p.ignored === true && !p.prompt;
  return ok
    ? { ok: true, reason: 'nosave=1 honoured: ignored===true, no #save-prompt node', saveIsolation: 'enforced' }
    : { ok: false, reason: 'boot isolation broken: ignored=' + JSON.stringify(p.ignored) + ', #save-prompt present=' + p.prompt, saveIsolation: 'violated' };
}
```

## Notes from the author, for the owners

- **Assert *after* `game.ready`.** `__WOW_DEBUG__` is installed at boot by `Runtime.ts` and the save
  lever by `SaveSystem.init` — both resolve before `start()` completes.
- The helper **never navigates and never mutates**. Navigation stays the scenario's job, so this can
  be composed into any existing flow without changing when the page loads.
- It is covered by `tools/save_selftest.cjs` **phase E** (strict boolean + node absence + storage
  untouched under `?nosave=1`).
- `saveIsolation` is a **three-valued** field — `enforced` / `NOT-ENFORCEABLE` / `violated` — and
  `violated` is a real failure while `NOT-ENFORCEABLE` is not. Keep them separate in rollups: a wave
  whose rows all say `NOT-ENFORCEABLE` means the build predates B13, not that isolation passed.
