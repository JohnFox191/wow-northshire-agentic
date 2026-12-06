// Contract: node tools/qa/placement_variance.cjs <URL> [boots] [kind] -> how much the spawn PLACEMENT moves
// from one fresh page to the next, and how often the placement guards report a crowding they could not
// resolve. P1-FLAKE asked whether one harness row's verdict depends on the moment it samples; this answers
// whether it depends on the DRAW, which is the same question from the other side.
// From the gameplay-data lane (P1-FLAKE / 11o). Home positions are the shipped placement truth (Enemy.ts
// sets home from the clearance-slided point and respawn returns to it), and the guard counters are
// incremented inside the guards themselves -- neither is recomputed here.
let __browser = null;
let pw = null;
try { pw = require('playwright-core'); }
catch (e) { pw = require('/usr/local/lib/node_modules/playwright-core'); }
const { chromium } = pw;
const ARGS = ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'];
const RAW = process.argv[2] || 'http://127.0.0.1:4358/';
const URL0 = RAW + (RAW.includes('?') ? '&' : '?') + 'nosave=1';
const BOOTS = Number(process.argv[3] || 6);
const KIND = process.argv[4] || 'defias_thug';

(async () => {
  const browser = __browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ARGS });
  const rows = [];
  for (let i = 0; i < BOOTS; i++) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    let r = null;
    try {
      await page.goto(URL0, { waitUntil: 'load' });
      await page.waitForFunction(() => window.__WOW_DEBUG__ && window.__game, null, { timeout: 90000 });
      r = await page.evaluate((kind) => {
        const s = window.__WOW_DEBUG__.state();
        // every mob of this kind, plus a parallel look at the sight-aggro set the harness row actually uses
        const ms = s.mobs.filter((m) => m.alive && m.kind === kind);
        const nn = (list, key) => list.map((m) => {
          let best = null;
          for (const o of list) { if (o.id === m.id) continue;
            const d = Math.hypot((o[key + 'X'] ?? o.x) - (m[key + 'X'] ?? m.x), (o[key + 'Z'] ?? o.z) - (m[key + 'Z'] ?? m.z));
            if (!best || d < best.d) best = { d, id: o.id }; }
          return best ? +best.d.toFixed(2) : null;
        }).filter((d) => d !== null).sort((a, b) => a - b);
        const sight = s.mobs.filter((m) => m.alive && m.aggro > 0);
        const byKind = {};
        for (const m of sight) (byKind[m.kind] = byKind[m.kind] || []).push(m);
        const sightReport = Object.entries(byKind).map(([k, list]) => ({
          kind: k, n: list.length,
          nnHome: nn(list, 'home'),
          // the row's own physical threshold, asked of world truth rather than a copied constant
          need: list.length ? +(list[0].aggro + 2.2).toFixed(2) : null,
        }));
        const st = s.stats || {};
        return {
          kindN: ms.length, kindNnHome: nn(ms, 'home'), kindNnLive: nn(ms, ''),
          sightReport, crowded: st.spawnCrowded ?? null, separated: st.spawnSeparated ?? null,
          nudged: st.spawnNudged ?? null, hasHomeField: typeof (ms[0] || {}).homeX === 'number',
        };
      }, KIND);
    } catch (e) { r = { error: String(e).slice(0, 120) }; }
    rows.push(r);
    console.log(`boot ${i + 1}: ` + JSON.stringify(r));
    await ctx.close();
  }
  const ok = rows.filter((r) => !r.error);
  const crowds = ok.map((r) => r.crowded);
  const mins = ok.map((r) => (r.kindNnHome && r.kindNnHome[0]) ?? null).filter((d) => d !== null);
  console.log(`\n${ok.length}/${BOOTS} boots read cleanly. kind ${KIND}: min home-gap per boot ${JSON.stringify(mins)}`);
  console.log(`spawnCrowded across boots: ${JSON.stringify(crowds)}  (a value that MOVES is a design-margin problem, not a sampling problem)`);
  console.log(`spawnSeparated: ${JSON.stringify(ok.map((r) => r.separated))}  spawnNudged: ${JSON.stringify(ok.map((r) => r.nudged))}`);
  console.log('load: ' + require('fs').readFileSync('/proc/loadavg', 'utf8').trim());
})().catch((e) => { console.log('PROBE ERROR ' + e.message); process.exitCode = 1; })
  .finally(async () => { try { if (__browser) await __browser.close(); } catch (e) {} });
