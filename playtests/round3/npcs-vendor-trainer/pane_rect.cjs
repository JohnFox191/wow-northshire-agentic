/* pane_rect.cjs — one row the panel-anchor register rule does NOT cover.
 *
 * tools/panel_anchor_probe.cjs asserts that every visible .panel is fully inside 1280x720 and
 * clipped by no more than 25%, and it measures that in three states: options open, map open,
 * character sheet open. A merchant/training window is never one of them, so #trade-window —
 * which IS a .panel (src/ui/Trade.ts:152 el('div', 'panel trade-window hidden', root)) and is the
 * pane whose geometry this lane had to hand-tune because hud2.css:167 gives .panel only a centring
 * transform — sits outside the rule's own coverage. This script opens it the way a player does
 * (walk to Danil, real mouse click on his world position) and prints the rect, the class list,
 * and the page's own build stamp, so the claim is measured and not read off the CSS.
 *
 *   cd <a dist built from the tree you mean> && python3 -m http.server 4288 &
 *   node pane_rect.cjs http://127.0.0.1:4288/?nosave=1
 *
 * Measured on main 04154c8 (bundle index-BDKSoJXx.js, page reports build "04154c8"):
 *   {"cls":"panel trade-window","rect":[16,82,372,408],"position":"absolute","transform":"none",
 *    "inside":true,"clipped_area_vs_panel_area_pct":0,"isPanel":true}
 */
/* One question, one measurement: is #trade-window a .panel, and is it fully inside 1280x720?
   Register rule under test: tools/panel_anchor_probe.cjs — "no .panel may be off-viewport or more
   than 25% clipped". That probe opens options/map/sheet, never a merchant window, so this lane's
   own pane has to be measured by this lane. */
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--enable-webgl','--ignore-gpu-blocklist','--mute-audio'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  await p.goto(process.argv[2], { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => !!(window.__game && window.__WOW_DEBUG__), null, { timeout: 90000 });
  for (let i = 0; i < 8; i++) { const s = await p.evaluate(() => window.__WOW_DEBUG__.state().phase); if (s === 'play') break; await p.locator('#boot-card .boot-go').first().click().catch(()=>{}); await p.waitForTimeout(400); }
  // walk to Danil and click him the way a player does
  const sp = await p.evaluate(() => { const g = window.__WOW_DEBUG__; const n = (g.state().npcs || []).find(x => x.id === 'danil'); if (n) g.teleport(n.x + 2.2, n.z + 2.2); return null; });
  await p.waitForTimeout(1200);
  const pos = await p.evaluate(() => { const g = window.__WOW_DEBUG__; const s = g.state(); const n = (s.npcs || []).find(x => x.id === 'danil'); return n ? g.npcScreenPos(n.id) : null; });
  if (pos && pos.inFront) await p.mouse.click(Math.round(pos.x), Math.round(pos.y));
  await p.waitForTimeout(900);
  const r = await p.evaluate(() => { const e = document.getElementById('trade-window'); if (!e) return null;
    const b = e.getBoundingClientRect(); const cs = getComputedStyle(e);
    const vw = 1280, vh = 720;
    const clipped = Math.max(0, -b.left) + Math.max(0, b.right - vw) + Math.max(0, -b.top) + Math.max(0, b.bottom - vh);
    return { cls: e.className, rect: [b.left, b.top, b.width, b.height].map(x => Math.round(x)),
      position: cs.position, transform: cs.transform, inside: b.left >= 0 && b.top >= 0 && b.right <= vw && b.bottom <= vh,
      clipped_area_vs_panel_area_pct: +(100 * clipped * Math.max(b.width, b.height) / Math.max(1, b.width * b.height)).toFixed(1),
      isPanel: e.classList.contains('panel'), build: (window.__northshire || {}).build }; });
  console.log(JSON.stringify(r));
  await b.close();
})().catch(e => { console.log(JSON.stringify({ error: String(e).slice(0, 200) })); process.exit(1); });
