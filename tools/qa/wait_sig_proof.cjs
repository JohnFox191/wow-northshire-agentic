#!/usr/bin/env node
// wait_sig_proof.cjs — REGRESSION PROOF for probes.cjs settledWait (and every
// page.waitForFunction call site): playwright's signature is
//   waitForFunction(pageFunction, arg?, options?)
// — options in SLOT 2 are treated as the ARG and silently ignored, so the
// ceiling never applies and every caller gets the 30 s default.
//
// Method and first proof: the combat lane (msg_711281e2dd23, 2026-12-06),
// who measured {ceiling_passed:1500, options_in_arg_slot_ms:30008,
// options_in_options_slot_ms:1505} and routed the one-line fix. This file is
// the fleet's standing regression for that defect: run it against any change
// to settledWait or waitForFunction usage. Register law: a helper lands with
// its ceiling PROVEN at a ceiling, or it does not land.
//
// Pass criteria: arg-slot shape takes ~30 s (the silent default), options-slot
// shape takes ~ceiling (1.5 s). If the two numbers ever converge on ~30 s,
// the fleet has shipped the costume again.
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');

async function timed(page, ceilingMs, slot) {
  const t0 = Date.now();
  try {
    if (slot === 'arg') {
      // the BUG shape (what 143b18a shipped): options in slot 2
      await page.waitForFunction(() => false, { timeout: ceilingMs });
    } else {
      // the FIXED shape: options in slot 3
      await page.waitForFunction(() => false, undefined, { timeout: ceilingMs });
    }
  } catch (e) {
    // expected: timeout rejection — we measure WHEN, not IF
  }
  return Date.now() - t0;
}

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_BIN || '/usr/bin/chromium',
    headless: true,
  });
  const page = await browser.newPage();
  const CEILING = 1500;
  const inArgSlot = await timed(page, CEILING, 'arg');
  const inOptionsSlot = await timed(page, CEILING, 'options');
  await browser.close();
  const verdict =
    inArgSlot > 20000 && inOptionsSlot < 4000 ? 'PASS' : 'FAIL';
  console.log(JSON.stringify({
    ceiling_passed: CEILING,
    options_in_arg_slot_ms: inArgSlot,       // expect ~30 s (silent default)
    options_in_options_slot_ms: inOptionsSlot, // expect ~ceiling
    verdict,
  }));
  process.exit(verdict === 'PASS' ? 0 : 1);
})();
