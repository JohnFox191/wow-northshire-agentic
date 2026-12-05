#!/usr/bin/env node
// who_group.cjs — one-shot: list game.scene top-level children and the world group's
// direct children (name, isGroup, mesh-count-in-subtree) so we can name the anonymous
// "world/Group" draw bucket. Light: single page, no fps/screenshot.
const { chromium, VP } = require('./lib.cjs');
(async () => {
  const b = await (require('./lib.cjs').launch)();
  const ctx = await b.newContext({ viewport: { width: VP.width, height: VP.height } });
  const p = await ctx.newPage();
  await p.goto('http://127.0.0.1:4380/?tier=full&lock=1', { waitUntil: 'networkidle', timeout: 60000 });
  await p.waitForTimeout(3000); await p.mouse.click(640, 360); await p.waitForTimeout(800);
  await p.evaluate(() => window.__WOW_DEBUG__.teleport(0, 34));
  await p.waitForTimeout(1500);
  const r = await p.evaluate(() => {
    const g = window.__game.scene;
    const meshIn = (o) => { let n = 0; o.traverse((x) => { if (x.isMesh || x.isInstancedMesh) n++; }); return n; };
    const top = g.children.map((c) => ({ name: c.name || '(anon)', type: c.type, meshes: meshIn(c) }));
    const world = g.children.find((c) => c.type === 'Group' && meshIn(c) > 40);
    const kids = world ? world.children.map((c) => ({ name: c.name || '(anon)', type: c.type, nchild: c.children.length, meshes: meshIn(c) })) : null;
    return { top, worldName: world ? world.name || '(anon)' : null, kids };
  });
  console.log(JSON.stringify(r, null, 2));
  await b.close();
})().catch((e) => { console.error(String(e && e.stack || e)); process.exit(1); });
