"use strict";
/*
 * probe_floating_props.cjs — are those props actually off the ground, or is that perspective?
 *
 * A still in the Round-2 contact sheet (the B34 probe pose) shows two tower-like props with a clear
 * gap of grass underneath them and a grey slab sitting in mid-air over the hillside. A thumbnail
 * cannot settle that: the honest question is the scene graph's. So traverse the live build, take each
 * Forma prop's WORLD bounding box (geometry bbox x matrixWorld — getWorldPosition() returns the origin
 * for merged meshes, which burned me earlier this round), and report anything whose lowest point is
 * above the ground by more than a threshold. Nothing here is a verdict about whether it LOOKS wrong;
 * it is a list of heights and names for whoever owns placement.
 */
const { chromium } = require('playwright-core');
const THRESH = parseFloat(process.argv[3] || '1.0');

(async () => {
  const b = await chromium.launch({
    executablePath: '/usr/bin/chromium',
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
  });
  const page = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(process.argv[2] + '?nosave=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.__WOW_DEBUG__, null, { timeout: 120000 }).catch(() => {});
  for (let i = 0; i < 60; i++) await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r()))).catch(() => {});

  const out = await page.evaluate((thr) => {
    const THREE = window.__THREE__ || null;
    const root = (window.__game && (window.__game.scene || (window.__game.world && window.__game.world.scene))) || null;
    if (!root) return { error: 'no scene root reachable (window.__game keys: ' + Object.keys(window.__game || {}).join(',') + ')' };
    root.updateMatrixWorld(true);
    const BoxCtor = (root.children[0] && root.children[0].geometry && window.__BOX3__) || null;
    const groups = [];
    const nameOf = (o) => o.name || (o.userData && (o.userData.tag || o.userData.name)) || '';
    // world-space min-Y per named group, using every mesh's own bbox baked into matrixWorld
    const visit = (o, acc) => {
      if (o.isMesh && o.geometry) {
        try {
          if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
          const bb = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld);
          acc.minY = Math.min(acc.minY === null ? Infinity : acc.minY, bb.min.y);
          acc.maxY = Math.max(acc.maxY === null ? -Infinity : acc.maxY, bb.max.y);
          acc.minX = Math.min(acc.minX === null ? Infinity : acc.minX, bb.min.x);
          acc.maxX = Math.max(acc.maxX === null ? -Infinity : acc.maxX, bb.max.x);
          acc.minZ = Math.min(acc.minZ === null ? Infinity : acc.minZ, bb.min.z);
          acc.maxZ = Math.max(acc.maxZ === null ? -Infinity : acc.maxZ, bb.max.z);
          acc.meshes++;
          const c = o.material && o.material.color;
          if (c) acc.colors = (acc.colors || new Set()).add('#' + c.getHexString());
        } catch (e) { acc.errors = (acc.errors || 0) + 1; }
      }
      for (const k of o.children || []) visit(k, acc);
    };
    const scan = (o, pathName, depth) => {
      const label = nameOf(o);
      if (label && depth <= 3) {
        // the accumulator MUST initialise the bounds keys: `acc.minY === null` is false for an
        // absent key, so Math.min(undefined, y) gave NaN, and NaN fails both the floating and the
        // grounded comparison — which produced a reassuring "0 floating, 0 grounded" from a probe
        // that had measured nothing. Exactly the class of bug this round is about.
        const acc = { path: pathName + '/' + label, meshes: 0,
                      minY: null, maxY: null, minX: null, maxX: null, minZ: null};
        visit(o, acc);
        if (acc.meshes) {
          acc.minY = acc.minY === Infinity ? null : +acc.minY.toFixed(2);
          acc.maxY = acc.maxY === -Infinity ? null : +acc.maxY.toFixed(2);
          acc.centre_xz = (acc.minX != null) ? [ +((acc.minX + acc.maxX) / 2).toFixed(1), +((acc.minZ + acc.maxZ) / 2).toFixed(1) ] : null;
          acc.size = (acc.minX != null) ? [ +(acc.maxX - acc.minX).toFixed(1), +(acc.maxY - acc.minY).toFixed(1), +(acc.maxZ - acc.minZ).toFixed(1) ] : null;
          acc.colors = acc.colors ? Array.from(acc.colors).slice(0, 4) : null;
          delete acc.minX; delete acc.maxX; delete acc.minZ; delete acc.maxZ;
          groups.push(acc);
        }
      }
      if (depth > 3) return;
      for (const k of o.children || []) scan(k, pathName, depth + 1);
    };
    for (const c of root.children || []) scan(c, 'scene', 0);
    const floating = groups.filter((g) => g.minY != null && g.minY > thr)
      .sort((a, b) => (b.minY || 0) - (a.minY || 0)).slice(0, 25);
    const player = (() => { try { const s = window.__WOW_DEBUG__.state().player; return { x: +s.x.toFixed(1), y: s.y, z: +s.z.toFixed(1) }; } catch (e) { return null; } })();
    return { threshold_m: thr, named_groups_scanned: groups.length, player,
             floating_above_threshold: floating,
             highest_sitting_on_ground: groups.filter((g) => g.minY != null && g.minY <= thr).length,
             scene_root_children: (root.children || []).map((c) => ({ name: nameOf(c) || c.type, kids: (c.children || []).length })).slice(0, 14) };
  }, THRESH).catch((e) => ({ error: String(e) }));

  console.log(JSON.stringify({ out, errors: errors.slice(0, 3) }, null, 1));
  await b.close();
})();
