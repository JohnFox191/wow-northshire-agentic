#!/usr/bin/env node
'use strict';
/*
 * grounding_sweep.cjs — one-shot valley-wide prop grounding audit (world-atmosphere-water).
 *
 * Asks the LIVE page, for every individually-transformed prop (every InstancedMesh instance
 * and every named prop object small enough to be one thing), how far the LOWEST point of its
 * world bounding box sits above the ground surface the player actually walks on
 * (game.world.heightAt, which already includes built floors and bridge decks).
 *
 * A prop is OFF-TERRAIN when that gap exceeds its category tolerance:
 *   ground-contact props (trunks, bushes, rocks, grass, crops, fences, camp props)  0.35 m
 *   tree crowns, which legitimately sit above their trunk: 3.6 × instance scale + 0.8 m
 * Anything whose XZ is outside the ±200 m heightfield is off-terrain by definition.
 *
 * Prints one honest number: OFF_TERRAIN_COUNT. Exits 1 when it is not 0.
 * usage: node tools/grounding_sweep.cjs <url> [--json out.json] [--dump]
 */
const fs = require('fs');
const { chromium } = require('playwright-core');

(async () => {
  const url = (process.argv[2] || 'http://127.0.0.1:4179/').replace(/\/$/, '') + '/';
  const jIdx = process.argv.indexOf('--json');
  const jsonOut = jIdx > 0 ? process.argv[jIdx + 1] : null;
  const dump = process.argv.includes('--dump');

  const browser = await chromium.launch({
    executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(url + '?nosave=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof window.__WOW_DEBUG__?.teleport === 'function', null, { timeout: 180000 });
  await page.waitForTimeout(3000);
  // async .glb props (ModelLibrary/FormaProps) stream in: pump frames for ~6 s so they exist
  for (let i = 0; i < 4; i++) { await page.evaluate(() => new Promise((r) => setTimeout(r, 1500))); }

  const out = await page.evaluate((wantDump) => {
    const game = window.__game;
    if (!game || !game.scene || !game.world) return { error: 'no __game.scene/world' };
    const root = game.scene;
    root.updateMatrixWorld(true);
    const ground = (x, z) => game.world.heightAt(x, z);
    const TOL_CONTACT = 0.35;
    const HALF = 200;

    // CROWN categories: a crown's lowest point is legitimately above the ground (it hangs
    // off a trunk), so it gets a scale-scaled tolerance instead of a contact test.
    const CROWN_MATS = new Set(['leafWind', 'pineCrown', 'foliage', 'pine']);
    const IGNORE_MATS = new Set(['skyDome', 'cloudCard', 'mist', 'foam', 'water', 'fallsVeil',
      'fallsTrickle', 'sun', 'cloud', 'glowWarm', 'glowCold', 'rose', 'lancet0', 'silhouette',
      'pond', 'terrain', 'sky']);

    const rows = [];
    const seenInst = new Set();
    let instChecked = 0, objChecked = 0, mergedSkipped = 0;

    // ---- helpers: decompose an instance matrix (translation + uniform-ish scale) ----
    const instScaleY = (e, i) => {
      const o = i * 16;
      const sy = Math.hypot(e[o + 1], e[o + 5], e[o + 9]);
      return sy;
    };
    const instXZ = (mesh, e, i, out) => {
      const o = i * 16;
      // local translation → world (mesh.matrixWorld is identity for scene children, but do it right)
      const lx = e[o + 12], ly = e[o + 13], lz = e[o + 14];
      const m = mesh.matrixWorld.elements;
      out.x = m[0] * lx + m[4] * ly + m[8] * lz + m[12];
      out.y = m[1] * lx + m[5] * ly + m[9] * lz + m[13];
      out.z = m[2] * lx + m[6] * ly + m[10] * lz + m[14];
    };

    const labelOf = (o) => o.name || (o.userData && (o.userData.tag || o.userData.name)) || o.type;

    root.traverse((o) => {
      if (o.isInstancedMesh && o.geometry && o.count > 0) {
        const mat = Array.isArray(o.material) ? o.material[0] : o.material;
        const mn = mat && mat.name ? mat.name : '';
        if (IGNORE_MATS.has(mn)) return;
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        const bb = o.geometry.boundingBox;
        if (!bb || !isFinite(bb.min.y)) return;
        const im = o.instanceMatrix.array;
        const isCrown = CROWN_MATS.has(mn);
        const key = labelOf(o) + '|' + mn + '|' + o.count;
        if (seenInst.has(key)) return;      // a tier-thinned duplicate of the same mesh
        seenInst.add(key);
        const outp = { x: 0, y: 0, z: 0 };
        for (let i = 0; i < o.count; i++) {
          const sy = instScaleY(im, i);
          instXZ(o, im, i, outp);
          instChecked++;
          const offMap = Math.abs(outp.x) > HALF || Math.abs(outp.z) > HALF;
          const g = ground(outp.x, outp.z);
          const baseY = outp.y + bb.min.y * sy;
          const gap = baseY - g;
          const tol = isCrown ? 3.6 * sy + 0.8 : TOL_CONTACT;
          if (offMap || gap > tol) {
            rows.push({ kind: isCrown ? 'crown' : 'prop', obj: labelOf(o), mat: mn, idx: i,
              x: +outp.x.toFixed(1), z: +outp.z.toFixed(1), scale: +sy.toFixed(2),
              base_y: +baseY.toFixed(2), ground_y: +g.toFixed(2), gap_m: +gap.toFixed(2), tol_m: +tol.toFixed(2),
              off_map: offMap });
          }
        }
      }
    });

    // ---- named prop objects (Forma .glb props, chests, merged-but-small Kit groups) ----
    root.traverse((o) => {
      if (o.isInstancedMesh || !o.isMesh || !o.geometry) return;
      const mat = Array.isArray(o.material) ? o.material[0] : o.material;
      const mn = mat && mat.name ? mat.name : '';
      if (IGNORE_MATS.has(mn)) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      const bb = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld);
      const h = bb.max.y - bb.min.y, fx = bb.max.x - bb.min.x, fz = bb.max.z - bb.min.z;
      const cx = (bb.min.x + bb.max.x) / 2, cz = (bb.min.z + bb.max.z) / 2;
      const merged = fx * fz > 2500 || h > 40;   // valley-scale merged bucket: no single base
      if (merged) { mergedSkipped++; return; }
      if (h < 0.3) return;                        // decals/flat quads: they lie on the ground
      objChecked++;
      const offMap = Math.abs(cx) > HALF || Math.abs(cz) > HALF;
      const g = ground(cx, cz);
      const gap = bb.min.y - g;
      if (offMap || gap > TOL_CONTACT) {
        rows.push({ kind: 'object', obj: labelOf(o), mat: mn, idx: -1,
          x: +cx.toFixed(1), z: +cz.toFixed(1), scale: +((fx + fz) / 2).toFixed(2),
          base_y: +bb.min.y.toFixed(2), ground_y: +g.toFixed(2), gap_m: +gap.toFixed(2),
          tol_m: TOL_CONTACT, off_map: offMap, size: [+fx.toFixed(1), +h.toFixed(1), +fz.toFixed(1)] });
      }
    });

    rows.sort((a, b) => b.gap_m - a.gap_m);
    const byObj = {};
    for (const r of rows) { const k = r.kind + ':' + r.obj + '/' + r.mat; (byObj[k] = byObj[k] || { n: 0, worst: -99, tol: r.tol_m }) && (byObj[k].n++, byObj[k].worst = Math.max(byObj[k].worst, r.gap_m)); }

    const player = (() => { const s = window.__WOW_DEBUG__.state().player; return { x: +s.x.toFixed(1), z: +s.z.toFixed(1) }; })();
    return {
      OFF_TERRAIN_COUNT: rows.length,
      instances_checked: instChecked, prop_objects_checked: objChecked, merged_meshes_skipped: mergedSkipped,
      player, by_object: byObj, offenders: wantDump ? rows : rows.slice(0, 40),
      build: (window.__northshire && window.__northshire.build) || 'unknown',
    };
  }, dump).catch((e) => ({ error: String(e) }));

  await browser.close();
  if (out.error) { console.error('SWEEP ERROR', out.error); process.exit(1); }
  if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(out, null, 1));

  console.log(`build=${out.build} instances_checked=${out.instances_checked} objects_checked=${out.prop_objects_checked} merged_skipped=${out.merged_meshes_skipped}`);
  console.log('per-object summary (kind:object/material  count  worst_gap_m  tol_m)');
  for (const [k, v] of Object.entries(out.by_object)) console.log(`  ${k}  n=${v.n}  worst=${v.worst.toFixed(2)}  tol=${v.tol}`);
  console.log('worst offenders:');
  for (const r of out.offenders) console.log(`  ${r.kind} ${r.obj}/${r.mat} @${r.x},${r.z} idx=${r.idx} gap=${r.gap_m}m (base ${r.base_y} vs ground ${r.ground_y}, tol ${r.tol_m}${r.off_map ? ', OFF-MAP' : ''})`);
  console.log(`OFF_TERRAIN_COUNT: ${out.OFF_TERRAIN_COUNT}`);
  if (errors.length) console.log('pageerrors: ' + errors.slice(0, 3).join(' | '));
  process.exitCode = out.OFF_TERRAIN_COUNT === 0 ? 0 : 1;
})().catch((e) => { console.error('SWEEP FAIL', e); process.exit(1); });
