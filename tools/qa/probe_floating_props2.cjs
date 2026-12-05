"use strict";
/*
 * probe_floating_props2.cjs — terrain-relative gaps, because "above y=0" is not "floating".
 *
 * The first version of this probe ranked props by minY above the WORLD ORIGIN and produced a
 * satisfying list of 25 "floating" objects. That number is worthless: Elwynn's hills climb to 20+ m,
 * so a cottage on a slope is 9 m above the origin and is not floating. The only honest version asks
 * how far each prop's lowest point sits above the GROUND UNDER IT. Ground is found by taking the
 * scene's widest flat-ish mesh (the terrain) and reading its own vertices in world space — no new
 * engine API, no assumptions about a heightAt() that may not exist.
 *
 * Output is a table of gaps. It is not a verdict: a 3 m gap on a cliff face is a stilts problem or
 * it is correct, and that is the level designer's call. What this row owns is the arithmetic.
 */
const { chromium } = require('playwright-core');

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

  const out = await page.evaluate(() => {
    const root = (window.__game && (window.__game.scene || (window.__game.world && window.__game.world.scene))) || null;
    if (!root) return { error: 'no scene root' };
    root.updateMatrixWorld(true);
    const nameOf = (o) => o.name || (o.userData && (o.userData.tag || o.userData.name)) || '';

    // 1. find the ground: the mesh with the largest XZ footprint whose Y spread is small
    let ground = null;
    const walk = (o) => {
      if (o.isMesh && o.geometry && o.geometry.attributes && o.geometry.attributes.position) {
        try {
          if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
          const bb = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld);
          const fx = bb.max.x - bb.min.x, fz = bb.max.z - bb.min.z, fy = bb.max.y - bb.min.y;
          if (fx * fz > 4000 && fy < 60 && (!ground || fx * fz > ground.area)) {
            ground = { name: nameOf(o) || o.type, area: fx * fz, fx: +fx.toFixed(0), fy: +fy.toFixed(0), fz: +fz.toFixed(0), obj: o, bb };
          }
        } catch (e) {}
      }
      for (const k of o.children || []) walk(k);
    };
    walk(root);
    if (!ground) return { error: 'no candidate ground mesh found' };

    // 2. ground height at (x,z) by nearest vertex of that mesh, in world space
    const g = ground.obj, pos = g.geometry.attributes.position, m = g.matrixWorld;
    const vx = new Float64Array(pos.count), vz = new Float64Array(pos.count), vy = new Float64Array(pos.count);
    const tmp = { x: 0, y: 0, z: 0 };
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i);
      // applyMatrix4 without needing THREE: do it by hand for a standard 4x4 (column-major)
      const e = m.elements;
      const w = e[3] * px + e[7] * py + e[11] * pz + e[15] || 1;
      tmp.x = (e[0] * px + e[4] * py + e[8] * pz + e[12]) / w;
      tmp.y = (e[1] * px + e[5] * py + e[9] * pz + e[13]) / w;
      tmp.z = (e[2] * px + e[6] * py + e[10] * pz + e[14]) / w;
      vx[i] = tmp.x; vy[i] = tmp.y; vz[i] = tmp.z;
    }
    const groundYAt = (x, z) => {
      let best = Infinity, bestD = Infinity, n = 0;
      for (let i = 0; i < pos.count; i++) {
        const dx = vx[i] - x, dz = vz[i] - z, d = dx * dx + dz * dz;
        if (d < bestD) { bestD = d; best = vy[i]; }
        if (d < 100) { n++; }
      }
      return { y: +best.toFixed(2), nearest_vertex_dist_m: +Math.sqrt(bestD).toFixed(1), vertices_within_10m: n };
    };

    // 3. every named group: lowest world point, then the gap to the ground under its centre
    const groups = [];
    const visit = (o, acc) => {
      if (o.isMesh && o.geometry) {
        try {
          if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
          const bb = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld);
          if (isFinite(bb.min.y) && isFinite(bb.min.x) && isFinite(bb.min.z)) {
            acc.minY = acc.minY == null ? bb.min.y : Math.min(acc.minY, bb.min.y);
            acc.maxY = acc.maxY == null ? bb.max.y : Math.max(acc.maxY, bb.max.y);
            acc.cx = acc.cx == null ? (bb.min.x + bb.max.x) / 2 : (acc.cx + (bb.min.x + bb.max.x) / 2) / 2;
            acc.cz = acc.cz == null ? (bb.min.z + bb.max.z) / 2 : (acc.cz + (bb.min.z + bb.max.z) / 2) / 2;
            acc.meshes++;
          } else { acc.nonfinite = (acc.nonfinite || 0) + 1; }
        } catch (e) { acc.errors = (acc.errors || 0) + 1; }
      }
      for (const k of o.children || []) visit(k, acc);
    };
    const seen = new Set();
    const scan = (o, depth) => {
      const label = nameOf(o);
      if (label && depth <= 3 && !seen.has(label)) {
        seen.add(label);
        const acc = { label, meshes: 0, minY: null, maxY: null, cx: null, cz: null };
        visit(o, acc);
        if (acc.meshes && acc.cx != null) {
          const gy = groundYAt(acc.cx, acc.cz);
          groups.push({ label: label.slice(0, 60), meshes: acc.meshes,
            min_y_m: +acc.minY.toFixed(2), centre_xz: [+acc.cx.toFixed(1), +acc.cz.toFixed(1)],
            ground_y_at_centre: gy.y, ground_sample_dist_m: gy.nearest_vertex_dist_m,
            gap_above_ground_m: +(acc.minY - gy.y).toFixed(2),
            nonfinite_meshes: acc.nonfinite || 0 });
        }
      }
      if (depth > 3) return;
      for (const k of o.children || []) scan(k, depth + 1);
    };
    for (const c of root.children || []) scan(c, 0);

    const suspicious = groups.filter((x) => x.gap_above_ground_m > 1.0 && x.ground_sample_dist_m < 8)
      .sort((a, b) => b.gap_above_ground_m - a.gap_above_ground_m).slice(0, 20);
    return {
      ground_mesh: { name: ground.name, size_m: [ground.fx, ground.fy, ground.fz], vertex_count: pos.count },
      groups_measured: groups.length,
      gap_gt_1m_with_a_reliable_ground_sample: suspicious.length,
      worst_gaps: suspicious,
      caveat: 'gap = prop lowest point minus the ground mesh vertex nearest the prop centre. On a cliff '
        + 'or slope the nearest vertex is not necessarily the surface the prop was meant to sit on, so a '
        + 'large gap is a question for the level designer, not a verdict.',
    };
  }).catch((e) => ({ error: String(e) }));

  console.log(JSON.stringify({ out, errors: errors.slice(0, 3) }, null, 1));
  await b.close();
})();
