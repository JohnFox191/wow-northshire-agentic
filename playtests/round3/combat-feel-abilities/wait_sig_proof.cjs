// Isolate the claim: does waitForFunction(fn, { timeout }) apply the timeout, or is that the ARG slot?
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true, args: ['--no-sandbox'] });
  const p = await b.newPage();
  await p.goto('about:blank');
  const never = () => false;
  const t1 = Date.now();
  try { await p.waitForFunction(never, { timeout: 1500 }); } catch (e) { /* expected */ }
  const wrongSlotMs = Date.now() - t1;
  const t2 = Date.now();
  try { await p.waitForFunction(never, undefined, { timeout: 1500 }); } catch (e) { /* expected */ }
  const rightSlotMs = Date.now() - t2;
  console.log(JSON.stringify({ playwright_default_timeout_ms: 30000, ceiling_passed: 1500,
    options_in_arg_slot_ms: wrongSlotMs, options_in_options_slot_ms: rightSlotMs }));
  await b.close();
})();
