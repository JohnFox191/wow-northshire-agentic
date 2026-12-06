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
    await sleep(1200);
    // Enter the world before measuring it. This probe used to press its keys straight away, and the
    // game happily opened windows OVER THE BOOT CARD — phase stays 'boot' until the card is clicked,
    // because that click is what starts the world (src/ui/BootCard.ts:50). Panel geometry measured
    // that way is still geometry, but anything needing a live world is silently impossible: the NPC
    // click state failed here for exactly that reason, and the tell was two different NPCs
    // projecting to the same screen point. The vendor lane's instrument had the correct protocol;
    // it is theirs and it is lifted.
    for (let i = 0; i < 8; i++) {
      const ph = await page.evaluate(() => window.__WOW_DEBUG__.state().phase);
      if (ph === 'play') break;
      await page.locator('#boot-card .boot-go').first().click().catch(() => {});
      await sleep(400);
    }
    const phase = await page.evaluate(() => window.__WOW_DEBUG__.state().phase);
    check('the probe is measuring the live world, not the boot card', phase === 'play', `phase=${phase}`);
    await sleep(800);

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
        // Which rules PLACE this window, and which merely size it? Read the stylesheets; do not
        // infer it from a rect or from a file. `.panel{position,top,left}` is the shared centring, so
        // a window whose only placement comes from it rides that centring and must sit on the screen
        // centre. A window that restates placement elsewhere has chosen its own spot — the second,
        // equally legal answer to the same rule, and the one #trade-window takes because a merchant
        // frame belongs beside the gossip frame.
        const geomRules = [];
        const placesItself = [];
        for (const sheet of document.styleSheets) {
          let rules = null;
          try { rules = sheet.cssRules; } catch (e) { continue; }   // cross-origin: skip, cannot read
          for (const r of rules) {
            if (!r.selectorText || !r.style) continue;
            let m = false;
            try { m = el.matches(r.selectorText); } catch (e) { continue; }
            if (!m) continue;
            const place = ['position', 'top', 'left', 'right', 'bottom', 'inset']
              .filter((k) => r.style.getPropertyValue(k));
            const size = ['width', 'height'].filter((k) => r.style.getPropertyValue(k));
            if (place.length + size.length) geomRules.push(r.selectorText + '{' + place.concat(size).join(',') + '}');
            // PLACEMENT is what the anchor rule is about; SIZE is not. Every shipped panel declares
            // its own width/height, and counting that as "owns its geometry" would have made this row
            // vacuous — measured: all seven looked "owned" until size was separated from placement.
            // #bigmap, #quest-log and #dialogue declare only a size and are positioned entirely by
            // .panel's centring trio, so THEY are the panels this rule governs. Only a rule that
            // restates position/top/left/right/bottom/inset — and is not `.panel` itself — moves a
            // window off the centre, which is what bag-pane (docked bottom-right) and #trade-window
            // (placed beside the gossip frame) legitimately do.
            if (place.length && r.selectorText !== '.panel') placesItself.push(r.selectorText + '{' + place.join(',') + '}');
          }
        }
        return {
          id: el.id || '(no id)', cls: (el.className || '').toString().slice(0, 40),
          geometryFrom: geomRules, placesItself, ownsGeometry: placesItself.length > 0,
          rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(w), h: Math.round(h) },
          css: { pos: cs.position, top: cs.top, left: cs.left, transform: cs.transform.slice(0, 28) },
          ownSize: { w: el.style.width || '(none)', h: el.style.height || '(none)' },
          containingBlock: cbOf(el), fullyInside: r.x >= -1 && r.y >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1,
          offScreen: off, visibleFrac: w && h ? Math.round((vis / (w * h)) * 100) / 100 : 0,
        };
      };
      return [...document.querySelectorAll('.panel')].map(of);
    });

    const states = [];
    // `expect`: the panel id this state must make visible, or null when the state legitimately has
    // no .panel open — which is itself asserted two ways: boot must open NOTHING (a window leaking
    // open at boot is a real bug), and the character sheet is measured to not be a .panel at all.
    const openAndRead = async (label, fn, expect) => {
      await fn();
      await sleep(700);
      const list = await readPanels();
      const named = list.filter((p) => !p.id.startsWith('__probe'));
      const vis = named.filter((p) => p.rect.w > 0);
      const rects = (arr) => arr.map((p) => `${p.id} ${p.rect.w}x${p.rect.h}@${p.rect.x},${p.rect.y}`).join(' · ');
      check(`${label}: every VISIBLE .panel is fully inside ${VW}x${VH}`,
        vis.every((p) => p.fullyInside) && (expect ? vis.some((p) => p.id === expect) : true),
        (expect && !vis.some((p) => p.id === expect) ? `${expect} DID NOT OPEN — visible: ${rects(vis) || '(none)'}`
          : `${vis.length} visible: ${rects(vis) || '(none — nothing is open, by design)'}`));
      const geom = vis.map((p) => {
        const dx = Math.round(p.rect.x + p.rect.w / 2 - VW / 2);
        const dy = Math.round(p.rect.y + p.rect.h / 2 - VH / 2);
        return { p, dx, dy, offCentre: Math.abs(dx) > 2 || Math.abs(dy) > 2 };
      });
      const floating = geom.filter((g) => !g.p.ownsGeometry);
      const stray = floating.filter((g) => g.offCentre);
      check(`${label}: a .panel that does not own its geometry sits on the viewport centre`,
        stray.length === 0,
        (floating.length === 0 ? 'no floating panel visible in this state'
          : `${floating.length} floating (${floating.map((g) => g.p.id).join(', ')}), all at ${VW / 2},${VH / 2}`)
        + (stray.length ? ' — OFF-CENTRE: ' + stray.map((g) => `${g.p.id} by ${g.dx},${g.dy}`).join(' · ') : '')
        + ' || owned: ' + (geom.filter((g) => g.p.ownsGeometry)
          .map((g) => `${g.p.id}@${g.p.rect.x},${g.p.rect.y}${g.offCentre ? ' (deliberate)' : ''}`).join(' · ') || 'none'));
      states.push({ label, expect: expect || null, panels: named });
      return list;
    };

    const base = await openAndRead('boot: nothing is open (a window leaking open here is a bug)',
      async () => {}, null);
    await page.keyboard.press('Escape');
    const esc = await openAndRead('Escape opens the Options window', async () => {}, 'esc-menu');
    await page.keyboard.press('Escape');
    await sleep(400);
    await page.keyboard.press('m');
    const map = await openAndRead('M opens the world map', async () => {}, 'bigmap');
    await page.keyboard.press('m');
    await sleep(400);
    await page.keyboard.press('c');
    // The character sheet is NOT a .panel (measured: pressing C leaves every .panel hidden), so this
    // state contributes "opening the sheet did not drag any panel open with it". Stated rather than
    // quietly counted as coverage of a window this rule does not govern.
    await openAndRead('C opens the character sheet (which is not a .panel)', async () => {}, null);
    await page.keyboard.press('c');
    await sleep(400);
    await page.keyboard.press('l');
    await openAndRead('L opens the quest log', async () => {}, 'quest-log');
    await page.keyboard.press('l');
    await sleep(400);
    await page.keyboard.press('b');
    await openAndRead('B opens the bag pane', async () => {}, 'bag-pane');
    await page.keyboard.press('b');
    await sleep(400);

    // ---- states 5 and 6: the merchant and the trainer pane, opened the way a player opens them.
    // These were missing, and the gap was found from the other side: the vendor/trainer lane had to
    // write their own one-row instrument (playtests/round3/npcs-vendor-trainer/pane_rect.cjs) because
    // #trade-window IS a .panel (src/ui/Trade.ts:152) and no state here ever opened it. A probe's list
    // of states is a COVERAGE CLAIM, so it has to enumerate the classes of window the game can open —
    // a modal, an overlay, a sheet, and a trade pane — not the four keys that were convenient. The
    // gesture is theirs, lifted: teleport beside the NPC, project to screen, real mouse click.
    const openNpcPane = async (npcId) => {
      await page.evaluate((id) => {
        const g = window.__WOW_DEBUG__;
        const n = (g.state().npcs || []).find((x) => x.id === id);
        if (n) g.teleport(n.x + 2.2, n.z + 2.2);
      }, npcId);
      await sleep(1200);
      const pos = await page.evaluate((id) => {
        const g = window.__WOW_DEBUG__;
        const n = (g.state().npcs || []).find((x) => x.id === id);
        return n ? g.npcScreenPos(n.id) : null;
      }, npcId);
      if (pos && pos.inFront) await page.mouse.click(Math.round(pos.x), Math.round(pos.y));
      await sleep(900);
      return pos;
    };
    const paneOpen = () => page.evaluate(() => {
      const e = document.getElementById('trade-window');
      if (!e) return null;
      const r = e.getBoundingClientRect();
      return { open: !e.classList.contains('hidden') && r.width > 0, w: Math.round(r.width) };
    });

    let escapePinned = null;
    for (const [who, label] of [['danil', 'Clicking the merchant (Danil) opens the trade pane'],
                               ['llane', 'Clicking the warrior trainer (Llane) opens the training pane']]) {
      const pos = await openNpcPane(who);
      const st = await openAndRead(label, async () => {}, 'trade-window');
      const pane = st.find((p) => p.id === 'trade-window');
      check(`${who}: the pane reports which rule places it`,
        !!(pane && pane.geometryFrom && pane.geometryFrom.length > 0),
        pane ? `${pane.css.pos}, geometry from ${pane.geometryFrom.join(' + ')}` : 'no trade-window in the tree');

      if (who === 'danil') {
        // FIXED BEHAVIOUR, asserted as behaviour. This row used to pin the OPPOSITE: one Escape with a
        // merchant pane open opened the Options window and left the pane (and the dialogue) behind,
        // because `Input.pressed(code)` with no owner tag is destructive ("the first reader wins and
        // everyone else starves", src/core/Input.ts) and Hud.update read Escape that way, so
        // Trade.ts's correctly-tagged `pressed('Escape','trade')` never saw the key. The named
        // follow-up in that contract is now done: every `pressed()` call site carries an owner tag and
        // Escape has exactly ONE decision-making owner, src/ui/EscapeRouter.ts, which closes the
        // topmost open window and only falls back to the Options menu when nothing is open. If this
        // goes red, Escape has gone back to racing between windows.
        await page.keyboard.press('Escape');
        await sleep(900);
        escapePinned = await page.evaluate(() => {
          const f = (id) => { const e = document.getElementById(id); if (!e) return 'absent';
            const r = e.getBoundingClientRect(); return r.width > 0 ? 'open' : 'closed'; };
          return { trade: f('trade-window'), esc: f('esc-menu'), dialogue: f('dialogue') };
        });
        check('Escape closes the open merchant pane and does NOT open Options (one owner, topmost first)',
          escapePinned.trade === 'closed' && escapePinned.esc === 'closed',
          `one Escape with the pane open -> trade=${escapePinned.trade} esc-menu=${escapePinned.esc} `
          + `dialogue=${escapePinned.dialogue}; the dialogue staying open is correct — the key closes `
          + 'the topmost window, not every window at once');
      }

      // Sweep-multipane teardown still goes through the wired ✕ (src/ui/Trade.ts `x.addEventListener
      // ('click', () => this.close())`), because one Escape closes ONE window by design and this loop
      // has to clear two or three at a time. Single-window dismissal by key is asserted above.
      const closed = await page.evaluate(() => {
        const out = [];
        for (const id of ['trade-window', 'dialogue', 'esc-menu']) {
          const e = document.getElementById(id);
          if (!e || e.getBoundingClientRect().width === 0) continue;
          const btn = e.querySelector('.pane-close, .panel-close, button');
          if (btn) { btn.click(); out.push(`${id}:clicked ${btn.className}`); }
          else out.push(`${id}: NO CLOSE BUTTON TO CLICK`);
        }
        return out;
      });
      await sleep(700);
      const still = await page.evaluate(() => ['trade-window', 'dialogue', 'esc-menu']
        .map((id) => { const e = document.getElementById(id); return e && e.getBoundingClientRect().width > 0 ? id : null; })
        .filter(Boolean));
      check(`${who}: the pane is closed again before the next state (so no state inherits an open modal)`,
        still.length === 0, `closed via ${closed.join(', ') || '(nothing was open)'}; still open: ${still.join(', ') || 'none'}`);
      // a modal left open would make the NEXT state's click a no-op (Input.ts modal guard), which is
      // how one unclosed window turned into two unrelated reds on the first run of this state
      const pos2 = await page.evaluate((id) => { const g = window.__WOW_DEBUG__; const n = (g.state().npcs || []).find((x) => x.id === id); return n ? g.npcScreenPos(n.id) : null; }, who);
      check(`${who}: the world is interactive again (no modal guard in force)`,
        !!(pos2 && pos2.inFront), `npcScreenPos -> ${JSON.stringify(pos2)}`);
    }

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

    // (A single "every visible .panel is centred on the viewport" row used to live here, computed
    // from two states. It was replaced by the per-state row inside openAndRead, which is both wider
    // — it now runs for all six states, not two — and narrower in the way that matters: it only
    // demands centring of a panel that does not own its geometry. Asserted as written it would have
    // failed the day #trade-window was deliberately placed beside the gossip frame, and the honest
    // fix at that point would have been to delete the row.)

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

    // The generalization the vendor lane earned and this probe now enforces: enumerate state CLASSES.
    // Every .panel that exists must have been VISIBLE in at least one state above, or the probe is
    // asserting a rule over a window it never opened. Add an eighth panel without adding its state
    // and this row goes red with the missing id named — which is the only way a coverage claim stays
    // true as the UI grows.
    // The generalization the vendor lane earned: a probe's state list is a COVERAGE CLAIM, so it has
    // to enumerate state CLASSES. Every .panel in the tree must be visible in some state above, or
    // appear below with a reason naming where it is covered instead. Add an eighth panel and this
    // row goes red naming the id — silently unmeasured is not an option that stays available.
    const COVERED_ELSEWHERE = {
      // Opening the loot window needs a KILL, and this is a geometry probe: the proven recipe lives
      // in tools/gameplay_smoke.cjs (killOne: target, auto-attack, abilities, chase, retries), and
      // the cheap way in is closed — measured on this build, __WOW_DEBUG__.killAll() leaves NO
      // corpse to loot (state.mobs has no dead entry afterwards), so there is nothing to press E on.
      'loot-window': 'needs a real kill; covered by tools/gameplay_smoke.cjs rows "clicking a corpse '
        + 'opens the loot window" / "E on a corpse opens the loot window" (killAll() leaves no corpse, measured)',
    };
    const allIds = [...new Set(states.flatMap((st) => st.panels.map((p) => p.id)))];
    const seen = new Set(states.flatMap((st) => st.panels.filter((p) => p.rect.w > 0).map((p) => p.id)));
    const neverOpened = allIds.filter((id) => !seen.has(id) && !COVERED_ELSEWHERE[id]);
    check(`every .panel was opened by one of the ${states.length} states, or is excused with a reason`,
      allIds.length > 0 && neverOpened.length === 0,
      (neverOpened.length ? 'NEVER OPENED: ' + neverOpened.join(', ')
        : `opened in-state: ${[...seen].join(', ')}`)
      + (Object.keys(COVERED_ELSEWHERE).length
        ? ' || excused: ' + Object.entries(COVERED_ELSEWHERE).map(([k, v]) => `${k} (${v})`).join(' ; ')
        : ''));

    check('no console/page errors', errors.length === 0, errors.slice(0, 3).join(' | '));

    const machine = {
      bundle: served, url: URL, viewport: { VW, VH }, host_loadavg: loadavg(),
      stamped_utc: new Date().toISOString(),
      // every state, with every .panel's rect — the per-state rows are readable only if the
      // rects that produced them ship with the run
      states: states.map((st) => ({ label: st.label, panels: st.panels.map((q) => ({
        id: q.id, rect: q.rect, inside: q.fullyInside, visibleFrac: q.visibleFrac,
        pos: q.css.pos, ownsGeometry: q.ownsGeometry, geometryFrom: q.geometryFrom,
        centre: { x: q.rect.x + Math.round(q.rect.w / 2), y: q.rect.y + Math.round(q.rect.h / 2) },
      })) })),
      livePanels: { boot: base, escMenu: esc, map },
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
