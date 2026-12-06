#!/usr/bin/env node
'use strict';
/*
 * canopy_ladder.cjs — "the distant oak canopy disappears, the trunks stay": which mechanism?
 * Investigation only; it changes nothing that ships (the one alphaTest poke is reverted in-page).
 *
 * Method: stand on one bearing to one copse at 10/20/30/45/60 m and, inside a single page
 * evaluate (so no animation between frames), render the live scene four times and read the
 * canvas back (the game creates its WebGLRenderer with preserveDrawingBuffer: true):
 *   ON   everything drawn                      → baseline pixels + renderer.info triangles
 *   OFF  oak-crown InstancedMesh hidden        → what the canopy is responsible for
 *   TRUNK trunks hidden                        → control: the report says trunks stay visible
 *   NOALPHA crown material alphaTest = 0       → if pixels that were OFF come back, the alpha
 *                                                discard (mip chain averaging alpha under the
 *                                                threshold as cards shrink on screen) was eating
 *                                                them. This is the alphaTest/mip hypothesis test.
 * For each step it also records the union projected screen box of the copse's crowns, the
 * height in px of the pixels actually painted, and one leaf texel's screen footprint:
 *   px_per_texel = (card world width / texture width) * canvasH / (2 tan(fov/2) * distance)
 * The mip-collapse story needs px_per_texel well under 1 at 60 m; the draw-culling story needs
 * crown_tris_drawn to go to 0; the tier-thinning story needs crown count < 150.
 *
 * usage: node tools/qa/canopy_ladder.cjs <url> <outDir> [distances=10,20,30,45,60]
 */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright-core');

const SETTLE_MS = 4200;

(async () => {
  const rawUrl = (process.argv[2] || 'http://127.0.0.1:4188/').replace(/\/$/, '') + '/';
  const url = rawUrl + (rawUrl.includes('?') ? '&' : '?') + 'nosave=1&tier=full';
  const outDir = path.resolve(process.argv[3] || '/tmp/opencode/canopy_ladder');
  const dists = (process.argv[4] || '10,20,30,45,60').split(',').map(Number).filter((n) => isFinite(n));
  fs.mkdirSync(outDir, { recursive: true });

  // prove the server serves THIS checkout's bundle before measuring anything
  const wantJs = (fs.readFileSync(path.join(process.cwd(), 'dist/index.html'), 'utf8')
    .match(/assets\/index-[A-Za-z0-9_-]+\.js/) || [null])[0];
  const servedJs = ((await (await fetch(url)).text()).match(/assets\/index-[A-Za-z0-9_-]+\.js/) || [null])[0];
  if (!wantJs || servedJs !== wantJs) {
    console.error(`ARTIFACT MISMATCH: serving ${url} → ${servedJs}, dist/index.html says ${wantJs}`);
    process.exit(1);
  }
  console.log(`served bundle = ${servedJs} (matches dist/index.html)`);

  const browser = await chromium.launch({
    executablePath: '/usr/bin/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  // OPS (round 3 host hygiene): never leak a browser - if anything below throws, the chromium
  // process tree still goes down with this process instead of haunting the host.
  const __killBrowser = () => { try { browser.process()?.kill('SIGKILL'); } catch { /* already gone */ } };
  process.on('exit', __killBrowser); process.on('SIGINT', __killBrowser); process.on('SIGTERM', __killBrowser);
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof window.__WOW_DEBUG__?.teleport === 'function', null, { timeout: 180000 });
  await page.waitForTimeout(3000);

  // ---- pick the densest oak copse and the bearing from which it is least terrain-blocked
  const plan = await page.evaluate(() => {
    const g = window.__game; g.scene.updateMatrixWorld(true);
    const find = () => {
      let canopy = null, trunks = null;
      g.scene.traverse((o) => {
        if (!o.isInstancedMesh || !o.count || !o.geometry.attributes.position) return;
        let up = o, dressing = false;
        while (up) { if (up.name === 'dressing') dressing = true; up = up.parent; }
        if (!dressing) return;
        const bb = o.geometry.boundingBox || (o.geometry.computeBoundingBox(), o.geometry.boundingBox);
        const w = bb.max.x - bb.min.x, h = bb.max.y - bb.min.y;
        const mat = Array.isArray(o.material) ? o.material[0] : o.material;
        // Oak crown = the alpha-tested card cluster ~5.2 m wide (mesh census geo_xz 5.2x5.2,
        // alphaTest 0.42). Bush (2.4 w) and crop (1.15 w) cards are smaller; the pine crown is
        // opaque. Oak trunk = opaque, w 1.21, 3.6 m tall centred on origin (min.y -1.8).
        if ((mat.alphaTest || 0) > 0.3 && w > 4 && w < 7) canopy = canopy || o;
        if ((mat.alphaTest || 0) === 0 && w > 0.9 && w < 1.6 && h > 3 && bb.min.y < -1) trunks = trunks || o;
      });
      return { canopy, trunks };
    };
    const { canopy, trunks } = find();
    if (!canopy || !trunks) return { error: 'oak crown/trunk instanced meshes not found' };
    const insts = (mesh) => {
      const a = mesh.instanceMatrix.array, m = mesh.matrixWorld.elements, out = [];
      for (let i = 0; i < mesh.count; i++) {
        const j = i * 16, lx = a[j + 12], ly = a[j + 13], lz = a[j + 14];
        const sy = Math.hypot(a[j + 1], a[j + 5], a[j + 9]);
        out.push({ x: m[0] * lx + m[4] * ly + m[8] * lz + m[12], y: m[1] * lx + m[5] * ly + m[9] * lz + m[13], z: m[2] * lx + m[6] * ly + m[10] * lz + m[14], sy });
      }
      return out;
    };
    const tp = insts(trunks);
    let bi = 0, best = -1;
    tp.forEach((p, i) => {
      let n = 0;
      tp.forEach((q) => { if (q !== p && Math.hypot(p.x - q.x, p.z - q.z) < 10) n++; });
      if (n > best) { best = n; bi = i; }
    });
    const near = tp.filter((q) => Math.hypot(q.x - tp[bi].x, q.z - tp[bi].z) < 10);
    const cx = near.reduce((s, q) => s + q.x, 0) / near.length;
    const cz = near.reduce((s, q) => s + q.z, 0) / near.length;
    const hf = g.world.hf;
    const cb = canopy.geometry.boundingBox;
    // bearing whose 60 m sightline is least blocked by ground (ground intrusion into sightline)
    let bestB = 0, bestIntr = 1e9;
    for (let s = 0; s < 16; s++) {
      const b = (s / 16) * Math.PI * 2, dx = Math.sin(b), dz = Math.cos(b);
      const px = cx - dx * 60, pz = cz - dz * 60;
      if (Math.abs(px) > 180 || Math.abs(pz) > 180) continue;
      const eyeY = hf.at(px, pz) + 1.7;
      const topY = hf.at(cx, cz) + cb.max.y;   // approx crown top of the copse
      let intr = -1e9;
      for (let t = 0.08; t <= 0.95; t += 0.04) {
        const x = px + (cx - px) * t, z = pz + (cz - pz) * t;
        const sightY = eyeY + (topY - eyeY) * t;
        intr = Math.max(intr, hf.at(x, z) - sightY);
      }
      if (intr < bestIntr) { bestIntr = intr; bestB = b; }
    }
    const mat = Array.isArray(canopy.material) ? canopy.material[0] : canopy.material;
    return {
      copse: [+cx.toFixed(2), +cz.toFixed(2)], trunksInCopse: near.length, bearing: +bestB.toFixed(4),
      sightline_ground_intrusion_m: +bestIntr.toFixed(2),
      crown: { count: canopy.count, alphaTest: +(mat.alphaTest || 0).toFixed(3),
        geo_w: +(cb.max.x - cb.min.x).toFixed(2), geo_y: [+cb.min.y.toFixed(2), +cb.max.y.toFixed(2)],
        map: mat.map ? { w: mat.map.image.width, h: mat.map.image.height,
          mipmaps: mat.map.generateMipmaps !== false, minFilter: mat.map.minFilter,
          magFilter: mat.map.magFilter, aniso: mat.map.anisotropy } : null },
      trunk: { count: trunks.count },
      camera: { fov: g.camera.fov, far: g.camera.far },
      canvas: { w: g.renderer.domElement.width, h: g.renderer.domElement.height },
      maxAniso: g.renderer.capabilities.getMaxAnisotropy(),
      tier: g.quality && g.quality.tier, dressLevel: g.dressLevel,
    };
  });
  if (plan.error) { console.error(plan.error); await browser.close(); process.exit(1); }
  const cm = plan.crown.map || {};
  console.log(`copse @${plan.copse.join(',')} (${plan.trunksInCopse} trunks), bearing ${plan.bearing} rad, sightline ground intrusion ${plan.sightline_ground_intrusion_m} m (negative = clear)`);
  console.log(`crowns: count=${plan.crown.count} alphaTest=${plan.crown.alphaTest} card=${plan.crown.geo_w} m wide, map ${cm.w}x${cm.h} mipmaps=${cm.mipmaps} minFilter=${cm.minFilter} aniso=${cm.aniso}/${plan.maxAniso}`);
  console.log(`tier=${plan.tier} dressLevel=${plan.dressLevel} fov=${plan.camera.fov} far=${plan.camera.far} canvas=${plan.canvas.w}x${plan.canvas.h}`);

  const rows = [];
  for (const d of dists) {
    const dx = Math.sin(plan.bearing), dz = Math.cos(plan.bearing);
    const px = plan.copse[0] - dx * d, pz = plan.copse[1] - dz * d;
    await page.evaluate(([px, pz, fx, fz]) => {
      window.__WOW_DEBUG__.gm.setTimeOfDay(12);
      window.__WOW_DEBUG__.teleport(px, pz, { face: [fx, fz] });
      const p = window.__game.player;
      p.camYaw = Math.atan2(fx - px, fz - pz);
      p.camPitch = 0.20;
      p.camDist = 8.0;
    }, [px, pz, plan.copse[0], plan.copse[1]]);
    await page.waitForTimeout(SETTLE_MS);

    const m = await page.evaluate(([copseX, copseZ, cardW, texW]) => {
      const g = window.__game, scene = g.scene, cam = g.camera, r = g.renderer;
      scene.updateMatrixWorld(true);
      let canopy = null, trunks = null;
      scene.traverse((o) => {
        if (!o.isInstancedMesh || !o.count || !o.geometry.attributes.position) return;
        let up = o, dressing = false;
        while (up) { if (up.name === 'dressing') dressing = true; up = up.parent; }
        if (!dressing) return;
        const bb = o.geometry.boundingBox || (o.geometry.computeBoundingBox(), o.geometry.boundingBox);
        const w = bb.max.x - bb.min.x, h = bb.max.y - bb.min.y;
        const mat = Array.isArray(o.material) ? o.material[0] : o.material;
        if ((mat.alphaTest || 0) > 0.3 && w > 4 && w < 7) canopy = canopy || o;
        if ((mat.alphaTest || 0) === 0 && w > 0.9 && w < 1.6 && h > 3 && bb.min.y < -1) trunks = trunks || o;
      });
      if (!canopy || !trunks) return { error: 'meshes not found in pass' };
      const cb = canopy.geometry.boundingBox, tb = trunks.geometry.boundingBox;
      const W = r.domElement.width, H = r.domElement.height;
      const V = cam.position.constructor;
      const project = (x, y, z) => {
        const v = new V(x, y, z).project(cam);
        return { x: (v.x * 0.5 + 0.5) * W, y: (-v.y * 0.5 + 0.5) * H, z: v.z };
      };
      const insts = (mesh) => {
        const a = mesh.instanceMatrix.array, m = mesh.matrixWorld.elements, out = [];
        for (let i = 0; i < mesh.count; i++) {
          const j = i * 16, lx = a[j + 12], ly = a[j + 13], lz = a[j + 14];
          const sy = Math.hypot(a[j + 1], a[j + 5], a[j + 9]);
          out.push({ x: m[0] * lx + m[4] * ly + m[8] * lz + m[12], y: m[1] * lx + m[5] * ly + m[9] * lz + m[13], z: m[2] * lx + m[6] * ly + m[10] * lz + m[14], sy });
        }
        return out;
      };
      const inCopse = (p) => Math.hypot(p.x - copseX, p.z - copseZ) < 12;
      // expected screen box: union of the copse crowns' (and trunks') projected boxes
      const union = (list, bb) => {
        let box = null;
        for (const p of list) {
          if (!inCopse(p)) continue;
          let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, front = false;
          for (const sxn of [-1, 1]) for (const szn of [-1, 1]) for (const yy of [bb.min.y, bb.max.y]) {
            const s = project(p.x + sxn * (bb.max.x - bb.min.x) * 0.5 * p.sy, p.y + yy * p.sy, p.z + szn * (bb.max.z - bb.min.z) * 0.5 * p.sy);
            if (s.z > 1) continue;
            front = true;
            x0 = Math.min(x0, s.x); y0 = Math.min(y0, s.y); x1 = Math.max(x1, s.x); y1 = Math.max(y1, s.y);
          }
          if (!front) continue;
          if (!box) box = { x0, y0, x1, y1 };
          else { box.x0 = Math.min(box.x0, x0); box.y0 = Math.min(box.y0, y0); box.x1 = Math.max(box.x1, x1); box.y1 = Math.max(box.y1, y1); }
        }
        return box;
      };
      const ci = insts(canopy), ti = insts(trunks);
      const nCrown = ci.filter(inCopse).length, nTrunk = ti.filter(inCopse).length;
      let cbox = union(ci, cb), tbox = union(ti, tb);
      if (!cbox) return { error: 'no crown projects on screen' };
      const near = ci.filter(inCopse).map((p) => Math.hypot(p.x - cam.position.x, p.y - cam.position.y, p.z - cam.position.z)).sort((a, b) => a - b);
      const pad = (b) => ({ x0: Math.max(0, Math.floor(b.x0) - 6), y0: Math.max(0, Math.floor(b.y0) - 6),
        x1: Math.min(W, Math.ceil(b.x1) + 6), y1: Math.min(H, Math.ceil(b.y1) + 6) });
      const croi = pad(cbox), troi = tbox ? pad(tbox) : null;

      const scratch = document.createElement('canvas'); scratch.width = W; scratch.height = H;
      const sctx = scratch.getContext('2d', { willReadFrequently: true });
      const grab = (roi) => { sctx.clearRect(0, 0, W, H); sctx.drawImage(r.domElement, 0, 0); return sctx.getImageData(roi.x0, roi.y0, roi.x1 - roi.x0, roi.y1 - roi.y0); };
      const diff = (A, B, roi) => {
        let n = 0, ys = 1e9, ye = -1e9, xs = 1e9, xe = -1e9;
        const wpx = roi.x1 - roi.x0;
        for (let i = 0; i < A.data.length; i += 4) {
          const dd = Math.abs(A.data[i] - B.data[i]) + Math.abs(A.data[i + 1] - B.data[i + 1]) + Math.abs(A.data[i + 2] - B.data[i + 2]);
          if (dd > 36) {
            n++;
            const p = (i / 4) | 0, x = p % wpx, y = (p / wpx) | 0;
            if (x < xs) xs = x; if (x > xe) xe = x; if (y < ys) ys = y; if (y > ye) ye = y;
          }
        }
        return { n, h: ye > ys ? ye - ys + 1 : 0, w: xe > xs ? xe - xs + 1 : 0 };
      };
      const draw = (fn) => { if (fn) fn(); r.render(scene, cam); r.render(scene, cam); };   // 2× to defeat any single-frame artifact
      // A/B: canopy on vs off
      draw(null); const onC = grab(croi); const trisOn = r.info.render.triangles;
      draw(() => { canopy.visible = false; }); const offC = grab(croi); const trisOff = r.info.render.triangles;
      draw(() => { canopy.visible = true; });
      // trunk control
      draw(() => { trunks.visible = false; }); const offT = troi ? grab(troi) : null; const trisTOff = r.info.render.triangles;
      draw(() => { trunks.visible = true; }); const onT = troi ? grab(troi) : null;
      // alphaTest diagnostic — revert immediately after
      const mat = Array.isArray(canopy.material) ? canopy.material[0] : canopy.material;
      const keep = mat.alphaTest;
      mat.alphaTest = 0; mat.needsUpdate = true;
      draw(null); const noA = grab(croi); const trisNoA = r.info.render.triangles;
      mat.alphaTest = keep; mat.needsUpdate = true;
      const cDiff = diff(onC, offC, croi);            // pixels the canopy paints today
      const nDiff = diff(noA, offC, croi);            // pixels it WOULD paint with alphaTest off
      const tDiff = troi ? diff(onT, offT, troi) : null;
      // where do the alphaTest-off pixels come from: pixels that come back = nDiff − cDiff
      const pxPerTexel = (cardW / texW) * (H / (2 * Math.tan((cam.fov * Math.PI) / 360) * near[0]));
      // line-of-sight ground intrusion eye→nearest crown top
      const hf = g.world.hf;
      const top = ci.filter(inCopse)[0];
      let intr = -1e9;
      {
        const ex = cam.position.x, ez = cam.position.z, ey = cam.position.y;
        const tx = top.x, tz = top.z, ty = top.y + cb.max.y * top.sy;
        for (let t = 0.05; t <= 0.95; t += 0.05) {
          const x = ex + (tx - ex) * t, z = ez + (tz - ez) * t;
          intr = Math.max(intr, hf.at(x, z) - (ey + (ty - ey) * t));
        }
      }
      return {
        crowns_in_copse: nCrown, trunks_in_copse: nTrunk,
        nearest_crown_m: +near[0].toFixed(1),
        crown_screen_h_px_expected: Math.round(cbox.y1 - cbox.y0),
        crown_screen_w_px_expected: Math.round(cbox.x1 - cbox.x0),
        crown_tris_drawn: trisOn - trisOff,
        crown_px_painted: cDiff.n, crown_px_painted_h: cDiff.h,
        crown_px_with_alphaTest0: nDiff.n,
        px_recovered_by_alphaTest0: nDiff.n - cDiff.n,
        trunk_tris_drawn: troi ? r.info.render.triangles - trisTOff : 0,
        trunk_px_painted: tDiff ? tDiff.n : 0, trunk_px_painted_h: tDiff ? tDiff.h : 0,
        trunk_screen_h_px_expected: tbox ? Math.round(tbox.y1 - tbox.y0) : 0,
        px_per_texel_at_nearest_crown: +pxPerTexel.toFixed(3),
        los_ground_intrusion_m: +intr.toFixed(2),
        tris_total_on: trisOn,
      };
    }, [plan.copse[0], plan.copse[1], plan.crown.geo_w, cm.w]).catch((e) => ({ error: String(e) }));

    if (m && !m.error) {
      await page.screenshot({ path: path.join(outDir, `ladder_${d}m.png`) });
    }
    rows.push({ distance_m: d, ...m });
    console.log(`--- ${d} m ` + (m.error ? `ERROR ${m.error}` :
      `crown ${m.crown_tris_drawn} tris, paints ${m.crown_px_painted} px (h ${m.crown_px_painted_h}) of expected ${m.crown_screen_h_px_expected} px tall · ` +
      `alphaTest=0 would add ${m.px_recovered_by_alphaTest0} px · trunk paints ${m.trunk_px_painted} px (h ${m.trunk_px_painted_h}) · ` +
      `px/texel ${m.px_per_texel_at_nearest_crown} · los intrusion ${m.los_ground_intrusion_m} m @${m.nearest_crown_m} m`));
  }

  await browser.close();
  fs.writeFileSync(path.join(outDir, 'canopy_ladder.json'), JSON.stringify({ plan, rows }, null, 1));
  if (errors.length) console.log('pageerrors: ' + errors.slice(0, 3).join(' | '));
})().catch((e) => { console.error('LADDER FAIL', e); process.exit(1); });
