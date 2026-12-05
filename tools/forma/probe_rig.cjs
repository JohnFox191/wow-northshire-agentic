/**
 * probe_rig.cjs — rig inspector for the Forma character lane.
 *
 * The screenshots tell me a hero looks wrong; they cannot tell me WHY (is the head asset missing
 * from the server, is its mount group empty, is the geometry there but buried inside the torso
 * collar?). This drives the live build over CDP and prints, for a named rig, every node's
 * visibility, world-space y span and triangle count — the three facts that separate "asset never
 * arrived", "asset arrived but is hidden", and "asset is fine but the mount number is wrong".
 *
 *   usage: node tools/forma/probe_rig.cjs <url> [hero|npc|kobold]
 */
const { chromium } = require('/usr/local/lib/node_modules/playwright-core');

const URL = process.argv[2] || 'http://127.0.0.1:4617/';
const WHICH = process.argv[3] || 'hero';

(async () => {
  const browser = await chromium.launch({
    executablePath: '/usr/bin/chromium',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--disable-gpu-sandbox'],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE ERROR:', m.text().slice(0, 200)); });
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForFunction(() => !!(window.__WOW_DEBUG__ && window.__game && window.__game.player), null, { timeout: 60000 });
  await page.waitForTimeout(4000);   // let the async .glb loads land

  const out = await page.evaluate((which) => {
    const g = window.__game;
    const THREEBOX = () => null;
    const dump = (obj, tag) => {
      const rows = [];
      const root = obj;
      const walk = (o, depth, path) => {
        const p = o.name ? `${path}/${o.name}` : path;
        let tris = 0;
        if (o.isMesh && o.geometry) {
          const idx = o.geometry.index;
          const pos = o.geometry.getAttribute('position');
          tris = (idx ? idx.count : pos ? pos.count : 0) / 3;
        }
        let box = null;
        if (o.isMesh && o.geometry) {
          o.geometry.computeBoundingBox();
          const b = o.geometry.boundingBox;
          // world-space y span of the mesh
          const v = o.parent ? o.parent.localToWorld : null;
          const pts = [[b.min.x, b.min.y, b.min.z], [b.max.x, b.max.y, b.max.z]];
          const wp = pts.map(([x, y, z]) => { const V = new o.position.constructor(x, y, z); return o.localToWorld(V); });
          box = [Math.min(...wp.map((w) => w.y)), Math.max(...wp.map((w) => w.y))];
          void v; void THREEBOX;
        }
        rows.push({
          depth, node: p, visible: o.visible, children: o.children.length,
          tris: Math.round(tris),
          y: box ? [box[0].toFixed(3), box[1].toFixed(3)] : null,
          scale: [o.scale.x.toFixed(3), o.scale.y.toFixed(3), o.scale.z.toFixed(3)].join(','),
          pos: [o.position.x.toFixed(2), o.position.y.toFixed(2), o.position.z.toFixed(2)].join(','),
        });
        for (const c of o.children) walk(c, depth + 1, p);
      };
      walk(root, 0, tag);
      return rows;
    };

    let root = null;
    let label = '';
    if (which === 'hero') {
      const av = g.player;
      root = av.object3d || av.mesh || av.root;
      label = 'hero';
    } else {
      const list = (g.npcs || g.npcSystem?.npcs || g.enemies || g.enemySystem?.mobs || []);
      const want = which === 'kobold' ? /kobold/ : /willem|mcbride/i;
      for (const e of list) {
        const id = e.def?.id || e.kind || e.def?.model || '';
        const nm = e.object3d?.name || '';
        if (want.test(id) || want.test(nm)) { root = e.object3d; label = `${which}:${id}`; break; }
      }
      if (!root && list.length) { root = list[0].object3d; label = `${which}:${list[0].def?.id || '?'}(first)`; }
    }
    if (!root) return { error: `no root for ${which}`, keys: Object.keys(g) };
    const rows = dump(root, label);
    // ground sanity: the lowest triangle in the rig vs whatever the runtime thinks the player's
    // feet y is. A hero whose feet sink 30 cm into the plaza is a silhouette bug like any other.
    let lowest = 1e9;
    root.traverse((o) => {
      if (!o.isMesh || !o.visible || !o.geometry) return;
      o.geometry.computeBoundingBox();
      const b = o.geometry.boundingBox;
      for (const y of [b.min.y, b.max.y]) {
        const V = new o.position.constructor(b.min.x, y, b.min.z);
        lowest = Math.min(lowest, o.localToWorld(V).y);
      }
    });
    return { label, rows, lowest, playerPos: g.player.position ? [g.player.position.x, g.player.position.y, g.player.position.z] : null,
      state: (() => { try { return window.__WOW_DEBUG__ ? window.__WOW_DEBUG__.state() : null; } catch { return null; } })() };
  }, WHICH);

  if (out.error) { console.log(JSON.stringify(out)); }
  else {
    console.log(`== ${out.label}  lowestMeshY=${out.lowest?.toFixed(3)} playerPos=${JSON.stringify(out.playerPos)}`);
    if (out.state) console.log(`   state=${JSON.stringify(out.state).slice(0, 400)}`);
    for (const r of out.rows) {
      console.log(`${'  '.repeat(r.depth)}${r.node}  vis=${r.visible ? 1 : 0} kids=${r.children} tris=${r.tris}` +
        (r.y ? ` y=[${r.y.join('..')}]` : '') + ` s=${r.scale} p=${r.pos}`);
    }
  }
  await browser.close();
})();
