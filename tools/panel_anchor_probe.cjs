#!/usr/bin/env node
/* Panel-anchor probe — register rule: a centred panel must actually be on screen.
 *
 * Why this exists. `src/ui/hud2.css:167` gives `.panel` its centring with NO geometry of its own:
 *     .panel { position:absolute; top:50%; left:50%; transform:translate(-50%,-50%); }
 * `top/left: 50%` resolves against the panel's CONTAINING BLOCK (the nearest positioned ancestor),
 * and `translate(-50%,-50%)` against the panel's own size — so the same three declarations centre
 * one panel perfectly and shove another half off screen, depending entirely on where it was mounted
 * and how big it turned out. The vendor/trainer lane hit this and had to make their pane own its
 * geometry under `#ui-root #trade-window`. Nobody can see that from the CSS rule, and nothing in any
 * suite failed when it happened, so this file makes it a row instead of a trap.
 *
 * What it measures, against the SERVED bundle (asserted first, like every lane driver):
 *   1. every `.panel` in the live DOM, in three real states (options open, map open, sheet open):
 *      its rect, its computed position/top/left/transform, and who its containing block is;
 *   2. a synthetic geometry-less `.panel` mounted where a new panel would most likely be mounted —
 *      directly under #ui-root, and nested inside an existing panel — because the question the lane
 *      owner asks is "what happens to the NEXT panel I add", and that is not answerable by looking
 *      at the panels that already shipped with hand-tuned geometry;
 *   3. the verdict: no panel may be off-viewport or more than 25 % clipped, and the synthetic ones
 *      must land inside too — which is what turns "documented trap" into "guarded invariant".
 *
 * Usage:  PORT=<free> node tools/panel_anchor_probe.cjs [out-dir]
 */
const fs = require('fs');
const path = require('path');
const { chromium } = (() => {
  for (const m of ['playwright-core', '/usr/local/lib/node_modules/playwright-core', '/app/node_modules/playwright-core']) {
    try { return require(m); } catch (e) { /* next */ }
  }
  throw new Error('playwright-core not resolvable');
})();

const ROOT = path.resolve(__dirname, '..');
const PORT = parseInt(process.env.PORT || '4183', 10);
const OUT = path.resolve(ROOT, process.argv[2] || 'playtests/round3/ui-hud-map-polish/panel-anchor');
const URL = `http://127.0.0.1:${PORT}/?nosave=1`;
const VW = 1280, VH = 720;

const rows = [];
function check(name, ok, info) { rows.push({ name, ok: !!ok, info: info === undefined ? '' : String(info) }); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const built = fs.readdirSync(path.join(ROOT, 'dist/assets')).filter((f) => /^index-.*\.js$/.test(f)).join(',');
  const html = await (await fetch(URL)).text();
  const served = (/assets\/(index-[A-Za-z0-9_-]+\.js)/.exec(html) || [])[1] || null;
  if (!served || !built.includes(served)) {
    console.log(`REFUSING TO MEASURE: built=${built} served=${served}`);
    process.exit(6);
  }
  const loadavg = () => fs.readFileSync('/proc/loadavg', 'utf8').trim().split(' ').slice(0, 3).join(' ');
  console.log(`STAMP bundle=${served} loadavg=${loadavg()} utc=${new Date().toISOString()}`);

  const browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--window-size=1280,720',
      '--autoplay-policy=no-user-gesture-required', '--disable-dev-shm-usage'],
  });
  const errors = [];
  let page;
  try {
    const ctx = await browser.newContext({ viewport: { width: VW, height: VH } });
    page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 160)); });
    page.on('pageerror', (e) => errors.push(String(e).slice(0, 160)));
    await page.goto(URL, { waitUntil: 'load' });
    await page.waitForFunction('!!window.__WOW_DEBUG__', null, { timeout: 40000 });
    await sleep(1500);

    // the geometry reader: rect + the three declarations that decide it + who owns the containing block
    const readPanels = () => page.evaluate(() => {
      const vp = { w: innerWidth, h: innerHeight };
      const cbOf = (el) => {
        // walk up to the nearest positioned ancestor: THAT box is what top/left:50% means
        let n = el.parentElement;
        while (n) {
          const cs = getComputedStyle(n);
          if (cs.position !== 'static' || cs.transform !== 'none' || cs.filter !== 'none') break;
          n = n.parentElement;
        }
        if (!n) return { tag: 'initial containing block', id: '', w: innerWidth, h: innerHeight };
        const r = n.getBoundingClientRect();
        return {
          tag: n.tagName.toLowerCase(), id: n.id || '', cls: (n.className || '').toString().slice(0, 40),
          w: Math.round(r.width), h: Math.round(r.height), pos: getComputedStyle(n).position,
          transformed: getComputedStyle(n).transform !== 'none',
        };
      };
      const of = (el) => {
        const cs = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        const w = r.width, h = r.height;
        const off = r.right < 0 || r.bottom < 0 || r.left > innerWidth || r.top > innerHeight;
        const vis = Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0))
          * Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0));
        return {
          id: el.id || '(no id)', cls: (el.className || '').toString().slice(0, 40),
          rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(w), h: Math.round(h) },
          css: { pos: cs.position, top: cs.top, left: cs.left, transform: cs.transform.slice(0, 28) },
          ownSize: { w: el.style.width || '(none)', h: el.style.height || '(none)' },
          containingBlock: cbOf(el), fullyInside: r.x >= -1 && r.y >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1,
          offScreen: off, visibleFrac: w && h ? Math.round((vis / (w * h)) * 100) / 100 : 0,
        };
      };
      return [...document.querySelectorAll('.panel')].map(of);
    });

    const openAndRead = async (label, fn) => {
      await fn();
      await sleep(700);
      const list = await readPanels();
      const named = list.filter((p) => !p.id.startsWith('__probe'));
      check(`${label}: every live .panel is fully inside ${VW}x${VH}`,
        named.length > 0 && named.every((p) => p.fullyInside),
        named.map((p) => `${p.id} ${p.rect.w}x${p.rect.h}@${p.rect.x},${p.rect.y}${p.fullyInside ? '' : ' OFF'}`).join(' · '));
      return list;
    };

    const base = await openAndRead('boot (panels present, mostly hidden)', async () => {});
    await page.keyboard.press('Escape');
    const esc = await openAndRead('Escape opens the Options window', async () => {});
    await page.keyboard.press('Escape');
    await sleep(400);
    await page.keyboard.press('m');
    const map = await openAndRead('M opens the world map', async () => {});
    await page.keyboard.press('m');
    await sleep(400);
    await page.keyboard.press('c');
    await openAndRead('C opens the character sheet', async () => {});
    await page.keyboard.press('c');
    await sleep(400);

    // ---- the question the CSS rule cannot answer: what happens to the NEXT panel, the one nobody
    // has hand-tuned yet? Mount two throwaways, measure, remove them.
    const synth = await page.evaluate(() => {
      // same walk as readPanels(): find the positioned / transformed ancestor that owns top:50%.
      // Duplicated rather than shared because each runs in its own page.evaluate scope.
      const cbOf = (el) => {
        let n = el.parentElement;
        while (n) {
          const cs = getComputedStyle(n);
          if (cs.position !== 'static' || cs.transform !== 'none' || cs.filter !== 'none') break;
          n = n.parentElement;
        }
        if (!n) return { tag: 'initial containing block', id: '', pos: '', transformed: false };
        const cs = getComputedStyle(n);
        return { tag: n.tagName.toLowerCase(), id: n.id || '', pos: cs.position, transformed: cs.transform !== 'none' };
      };
      const mk = (host, id) => {
        const d = document.createElement('div');
        d.className = 'panel';
        d.id = id;
        d.textContent = 'probe panel';
        host.appendChild(d);
        const r = d.getBoundingClientRect();
        const cs = getComputedStyle(d);
        const cb = cbOf(d);
        const out = {
          id, host: host.id || host.tagName.toLowerCase(),
          rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
          css: { pos: cs.position, top: cs.top, left: cs.left },
          centre: { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) },
          capturedBy: cb.transformed ? `${cb.tag}${cb.id ? '#' + cb.id : ''} (transformed ancestor — it re-captures even a fixed descendant)` : `${cb.tag}${cb.id ? '#' + cb.id : ''}${cb.pos ? ' [' + cb.pos + ']' : ''}`,
          fullyInside: r.x >= -1 && r.y >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1,
        };
        d.remove();
        return out;
      };
      const root = document.getElementById('ui-root');
      const nestedHost = [...document.querySelectorAll('.panel')].find((p) => p.getBoundingClientRect().width > 0) || root;
      // The hostile host, and the only one where `top:50%; left:50%` stops meaning "middle of the
      // screen": a SMALL, EDGE-ANCHORED positioned element. `top:50%` resolves against the
      // containing block's padding box, so 50 % of a 22px corner control is 11px, and the panel's
      // own translate(-50%,-50%) then hangs it half off the edge. Mounting a window inside a HUD
      // corner is exactly what a lane does when it wants its pane to live next to its button, and
      // no CSS rule tells you it went wrong — this is the case the vendor/trainer lane hit.
      let edgeHost = null;
      for (const el of document.querySelectorAll('#ui-root *')) {
        const cs = getComputedStyle(el);
        if (cs.position === 'static') continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        const anchored = parseFloat(cs.top) > 0 || parseFloat(cs.bottom) > 0 || parseFloat(cs.left) > 0 || parseFloat(cs.right) > 0;
        if (!anchored) continue;
        if (r.width > 380 || r.height > 160) continue;            // small = the trap; big = a real window
        if (el.classList.contains('panel')) continue;
        edgeHost = el; break;
      }
      const out = {
        rootMount: mk(root, '__probe_root'),
        nestedMount: mk(nestedHost, '__probe_nested'),
        nestedHost: nestedHost.id || 'ui-root',
      };
      // A host we create, because whether the shipped HUD happens to have a small positioned corner
      // element is luck, and a check that depends on luck is not a guard. This is the mount a lane
      // makes when it wants its window "next to my button": bottom-right anchored, 20x20.
      const corner = document.createElement('div');
      corner.id = '__probe_corner_host';
      corner.style.cssText = 'position:absolute; right:0; bottom:0; width:20px; height:20px;';
      root.appendChild(corner);
      out.cornerMount = mk(corner, '__probe_corner');
      corner.remove();
      // and the same mount one screen-in from the edge, so the row cannot be dismissed as
      // "the probe put it outside the viewport on purpose"
      const inset = document.createElement('div');
      inset.id = '__probe_inset_host';
      inset.style.cssText = 'position:absolute; right:220px; bottom:140px; width:20px; height:20px;';
      root.appendChild(inset);
      out.insetMount = mk(inset, '__probe_inset');
      inset.remove();
      if (edgeHost) {
        const hr = edgeHost.getBoundingClientRect();
        out.edgeHost = { id: edgeHost.id || '', cls: (edgeHost.className || '').toString().slice(0, 40),
          rect: { x: Math.round(hr.x), y: Math.round(hr.y), w: Math.round(hr.width), h: Math.round(hr.height) } };
        out.edgeMount = mk(edgeHost, '__probe_edge');
      }
      return out;
    });
    check('a geometry-less .panel mounted under #ui-root lands on screen',
      synth.rootMount.fullyInside,
      `${synth.rootMount.rect.w}x${synth.rootMount.rect.h} @ ${synth.rootMount.rect.x},${synth.rootMount.rect.y} (top=${synth.rootMount.css.top} left=${synth.rootMount.css.left})`);
    check(`a geometry-less .panel nested inside another panel (#${synth.nestedHost}) lands on screen`,
      synth.nestedMount.fullyInside,
      `${synth.nestedMount.rect.w}x${synth.nestedMount.rect.h} @ ${synth.nestedMount.rect.x},${synth.nestedMount.rect.y} (top=${synth.nestedMount.css.top} left=${synth.nestedMount.css.left})`);

    // The guarantee `position: fixed` actually buys, stated so it is RED before the rule and GREEN
    // after: a geometry-less .panel centres on the viewport from any mount whose ancestors are not
    // transformed. Before the rule the corner mount centred at (1270, 710) — 21 px past the right
    // edge, 20 past the bottom — and an inset host at (1050, 570), nowhere near the screen.
    const mounts = [
      ['under #ui-root', synth.rootMount],
      ['in an inset 20x20 host', synth.insetMount],
      ['in a 20x20 bottom-right host', synth.cornerMount],
      synth.edgeMount ? [`in the shipped #${(synth.edgeHost && synth.edgeHost.id) || 'edge'} corner control`, synth.edgeMount] : null,
    ].filter(Boolean);
    const plain = mounts.filter(([, m]) => m && !/transformed/.test(m.capturedBy || ''));
    const mis = plain.filter(([, m]) => Math.abs(m.centre.x - VW / 2) > 2 || Math.abs(m.centre.y - VH / 2) > 2);
    check('a geometry-less .panel centres on the viewport from any NON-transformed mount',
      mis.length === 0 && plain.length >= 3,
      mis.length ? mis.map(([n, m]) => `${n}: centre ${m.centre.x},${m.centre.y} of ${VW / 2},${VH / 2}`).join(' | ')
        : plain.map(([n, m]) => `${n} -> ${m.centre.x},${m.centre.y}`).join(' | '));

    // The exception, pinned instead of hoped away. A TRANSFORMED ancestor re-captures even a fixed
    // descendant, so a panel mounted inside an animated HUD control stays with that control. That is
    // not a bug to fix here — it is the rule a lane must know before mounting one — so it is asserted
    // as behaviour with the capturing element named, and this row goes red if either the exception
    // disappears (good: the comment can go) or the tree loses the case entirely (also worth knowing).
    const captured = mounts.filter(([, m]) => m && /transformed/.test(m.capturedBy || ''));
    check('a .panel inside a transformed ancestor is captured by it (documented in hud2.css)',
      captured.length > 0 && captured.every(([, m]) => !!m.capturedBy && m.capturedBy.length > 4),
      captured.length ? captured.map(([n, m]) => `${n}: ${m.capturedBy}, centre ${m.centre.x},${m.centre.y}`)
        .join(' | ') : 'no transformed host was mounted — update the .panel comment if this changed');

    // The invariant worth shipping. Every .panel this game ships IS viewport-centred (measured:
    // esc-menu 470x451@405,135 and bigmap 584x631@348,45 both centre on 640,360.5). So "a visible
    // .panel is centred on the viewport" is a true statement about the tree TODAY and the row fails
    // the day someone mounts one somewhere else and it silently drifts — which is the failure mode
    // nobody sees in a screenshot they did not think to take.
    const drift = (list) => list.filter((p) => p.rect.w > 0 && !p.id.startsWith('__probe'))
      .map((p) => ({
        id: p.id,
        dx: Math.round(p.rect.x + p.rect.w / 2 - VW / 2),
        dy: Math.round(p.rect.y + p.rect.h / 2 - VH / 2),
      }))
      .filter((p) => Math.abs(p.dx) > 2 || Math.abs(p.dy) > 2);
    const off = drift(esc).concat(drift(map));
    check('every visible .panel is centred on the viewport (else it must own its geometry)',
      off.length === 0,
      off.length ? off.map((p) => `${p.id} off-centre by ${p.dx},${p.dy}px`).join(' · ')
        : 'esc-menu and bigmap both centre on 640,360');

    if (synth.edgeMount) {
      check(`a geometry-less .panel mounted in a small edge-anchored host (#${synth.edgeHost.id || synth.edgeHost.cls} `
        + `${synth.edgeHost.rect.w}x${synth.edgeHost.rect.h} @ ${synth.edgeHost.rect.x},${synth.edgeHost.rect.y}) lands on screen`,
        synth.edgeMount.fullyInside,
        `${synth.edgeMount.rect.w}x${synth.edgeMount.rect.h} @ ${synth.edgeMount.rect.x},${synth.edgeMount.rect.y} `
        + `(top=${synth.edgeMount.css.top} left=${synth.edgeMount.css.left}) — top/left:50% resolves against THIS box`);
    } else {
      check('a small edge-anchored host exists to test', false, 'no such element found on this build');
    }
    // Which shipped windows does the fixed default actually protect? The geometry change is only
    // neutral where absolute and fixed share a containing block — true for a direct child of
    // #ui-root, which is position:fixed/inset:0 with no transform. Every .panel in this tree is
    // supposed to satisfy that; a panel mounted elsewhere (inside a transformed control, or inside
    // another window) is the one that changes behaviour when the rule changes, and this row names it
    // instead of leaving it to whoever's screenshot looks wrong.
    const mounted = await page.evaluate(() => [...document.querySelectorAll('.panel')].map((p) => ({
      id: p.id || '(no id)',
      directChildOfUiRoot: p.parentElement && p.parentElement.id === 'ui-root',
    })));
    const stray = mounted.filter((p) => !p.directChildOfUiRoot);
    check(`every shipped .panel is a direct child of #ui-root (so absolute and fixed share its containing block)`,
      mounted.length > 0 && stray.length === 0,
      stray.length ? stray.map((p) => p.id).join(', ')
        : `${mounted.length} panels, all mounted on #ui-root: ${mounted.map((p) => p.id).join(', ')}`);

    check('no console/page errors', errors.length === 0, errors.slice(0, 3).join(' | '));

    const machine = {
      bundle: served, url: URL, viewport: { VW, VH }, host_loadavg: loadavg(),
      stamped_utc: new Date().toISOString(), livePanels: { boot: base, escMenu: esc, map },
      synthetic: synth, results: rows, consoleErrors: errors,
    };
    fs.writeFileSync(path.join(OUT, 'evidence.json'), JSON.stringify(machine, null, 2));
    await page.screenshot({ path: path.join(OUT, 'panels_esc_open.png') });
  } finally {
    if (page) await page.close().catch(() => {});
    await browser.close().catch(() => {});
  }

  for (const r of rows) console.log(`${r.ok ? 'PASS' : 'FAIL'}      ${r.name} :: ${r.info}`);
  const fails = rows.filter((r) => !r.ok).length;
  console.log(`STAMP bundle=${served} loadavg=${fs.readFileSync('/proc/loadavg', 'utf8').trim().split(' ').slice(0, 3).join(' ')}`);
  console.log(`SUMMARY bundle=${served} PASS=${rows.length - fails} FAIL=${fails} of ${rows.length}`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('probe failed:', e); process.exit(1); });
