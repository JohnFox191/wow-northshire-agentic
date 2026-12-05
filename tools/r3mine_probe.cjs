#!/usr/bin/env node
/**
 * r3mine_probe.cjs — STATIC (node-side) walkability/floor probe for Echo Ridge Mine.
 *
 * Bundles the SHIPPED src/world/{Mine,Terrain,World}.ts + src/data/layout.ts with the same
 * esbuild vite uses, bakes the REAL World nav grid (World.buildNav/cellWalkable) and calls
 * the REAL World.heightAt — no re-implementation of the shipped queries. Then prints the
 * four numbers the QA round-3 Echo Ridge bullet asks for:
 *   1. NAV     — every 2 m cell within 6 m of the drift centreline + every chamber cell:
 *                walkable or not, and whether an unbroken 4-connected chain exists from the
 *                portal-mouth cell to the chamber-centre cell.
 *   2. DESCENT — real arc-length s at the chamber doorway vs the descent ramp (tunFloorAtS,
 *                exported but unused by the shipped floor), and the floor STEP at the doorway.
 *   3. MOUTH   — heightAt continuity across the portal threshold, 0.25 m samples.
 *   4. LATERAL — measured half-width of the authoritative floor footprint, and what heightAt
 *                returns the moment past it (the 25-29 m surface = the teleport signature).
 * Plus the QA repro: a straight-line walk (8,-89) -> (8,-125) at 0.25 m with the y-jump
 * (>1.5 m) failure signature.
 * Usage: node tools/r3mine_probe.cjs [--json <out.json>]
 */
const path = require('path');
const fs = require('fs');
const os = require('os');
const esbuild = require('esbuild');

const ROOT = path.resolve(__dirname, '..');

async function bundleShippedWorld() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'r3mine-'));
  const entry = path.join(dir, 'entry.ts');
  fs.writeFileSync(entry, [
    `export { World } from '${path.join(ROOT, 'src/world/World')}';`,
    `export { HeightField, groundHeight } from '${path.join(ROOT, 'src/world/Terrain')}';`,
    `export * from '${path.join(ROOT, 'src/world/Mine')}';`,
    `export { LANDMARKS } from '${path.join(ROOT, 'src/data/layout')}';`,
  ].join('\n'));
  const outfile = path.join(dir, 'bundle.cjs');
  await esbuild.build({ entryPoints: [entry], bundle: true, platform: 'node', format: 'cjs', outfile, logLevel: 'warning' });
  global.window = global; global.location = { search: '' };
  return require(outfile);
}

/* TUN_PATH is module-private in Mine.ts; it is a pure function of LANDMARKS (Mine.ts:24-27),
   so it is reconstructed here for measurement. The reconstruction is CHECKED, not assumed:
   tunFloorAtS(s) (exported, built from the same path) is compared against tunnelFloor() at
   the corresponding points — see descent.pathCheck. */
function tunPath(M) {
  const e = M.LANDMARKS.mineEntrance, inn = M.LANDMARKS.mineInterior;
  return [[e.x, e.z - 1.2], [e.x - 0.8, e.z - 7], [e.x - 2.5, e.z - 13], [e.x + 1.5, inn.z + 6], [inn.x, inn.z + 5.6]];
}
function distToPath(p, x, z) {
  let best = Infinity;
  for (let i = 0; i < p.length - 1; i++) {
    const [ax, az] = p[i], [bx, bz] = p[i + 1];
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / l2));
    best = Math.min(best, Math.hypot(x - (ax + dx * t), z - (az + dz * t)));
  }
  return best;
}
function pointAtS(p, s) {
  let a = 0;
  for (let i = 0; i < p.length - 1; i++) {
    const [ax, az] = p[i], [bx, bz] = p[i + 1];
    const L = Math.hypot(bx - ax, bz - az);
    if (a + L >= s) {
      const t = (s - a) / L;
      const dx = (bx - ax) / L, dz = (bz - az) / L;
      return { x: ax + (bx - ax) * t, z: az + (bz - az) * t, nx: dz, nz: -dx };
    }
    a += L;
  }
  const last = p[p.length - 1];
  return { x: last[0], z: last[1], nx: 1, nz: 0 };
}
function sAtZ(p, zTarget) {
  let a = 0;
  for (let i = 0; i < p.length - 1; i++) {
    const [ax, az] = p[i], [bx, bz] = p[i + 1];
    if (az !== bz && (az - zTarget) * (bz - zTarget) <= 0) {
      const t = (az - zTarget) / (az - bz);
      return { s: a + Math.hypot(bx - ax, bz - az) * t, x: ax + (bx - ax) * t };
    }
    a += Math.hypot(bx - ax, bz - az);
  }
  return null;
}
const r2 = (n) => (n === null || n === undefined ? null : +n.toFixed(2));
const r3 = (n) => (n === null || n === undefined ? null : +n.toFixed(3));

async function main() {
  const args = process.argv.slice(2);
  const jsonOut = args.includes('--json') ? args[args.indexOf('--json') + 1] : null;
  const M = await bundleShippedWorld();
  const e = M.LANDMARKS.mineEntrance, inn = M.LANDMARKS.mineInterior;
  const w = new M.World();
  w.hf = new M.HeightField();
  w.buildNav();                          // the REAL nav bake through the REAL cellWalkable
  const walk = (x, z) => w.isWalkable(x, z);
  const hAt = (x, z) => w.heightAt(x, z);
  const P = tunPath(M), TUN_LEN = P.slice(0, -1).reduce((a, s, i) => a + Math.hypot(P[i + 1][0] - s[0], P[i + 1][1] - s[1]), 0);
  const MOUTH_FLOOR = M.tunnelFloor(P[0][0], P[0][1]);
  const END_FLOOR = M.tunnelFloor(inn.x, inn.z);

  const out = {};
  out.geom = { mineEntrance: [e.x, e.z], mineInterior: [inn.x, inn.z], portalZ: e.z - 1.2,
    tunLen: r2(TUN_LEN), mouthFloor: r3(MOUTH_FLOOR), endFloor: r3(END_FLOOR),
    descentTotal: r3(MOUTH_FLOOR - END_FLOOR), tunCeil: M.TUN_CEIL };

  // ---- QA repro: straight-line walk (8,-89) -> (8,-125) ----------------------------------
  const trace = []; let maxYJump = 0, firstBad = null, firstBlocked = null, prevY = null;
  for (let s = 0; s <= 36.0001; s += 0.25) {
    const x = 8, z = -89 - s, y = hAt(x, z), t = M.tunnelFloor(x, z);
    const rec = { s: r2(s), z: r2(z), ground: r3(M.groundHeight(x, z)), tunnelFloor: r3(t),
      heightAt: r3(y), walkable: walk(x, z), kind: w.interiorKindAt(x, y + 1.6, z), dy: null };
    if (prevY !== null) {
      const dy = Math.abs(y - prevY); rec.dy = r3(dy);
      if (dy > maxYJump) maxYJump = dy;
      if (dy > 1.5 && !firstBad) firstBad = rec;
    }
    if (!rec.walkable && firstBlocked === null && s > 2) firstBlocked = r2(s);
    trace.push(rec); prevY = y;
  }
  out.straightWalk = { maxYJump: r3(maxYJump), firstBadStep: firstBad, firstBlockedAtS: firstBlocked,
    endWalkable: walk(8, -125), endHeight: r3(hAt(8, -125)),
    endKind: w.interiorKindAt(8, hAt(8, -125) + 1.6, -125), trace };

  // ---- (1) NAV CENSUS -----------------------------------------------------------------
  const cells = [];
  for (let z = -132; z <= -88; z += 2) for (let x = -6; x <= 22; x += 2) {
    const d = distToPath(P, x, z);
    const inChamber = Math.abs(x - inn.x) < 6.5 && Math.abs(z - inn.z) < 6.0;
    if (d > 6 && !inChamber) continue;
    cells.push({ x, z, d: r2(d), inChamber, walkable: walk(x, z), tunnel: M.tunnelFloor(x, z) !== null, height: r2(hAt(x, z)) });
  }
  const key = (x, z) => `${x},${z}`;
  const map = new Map(cells.map((c) => [key(c.x, c.z), c]));
  // NOTE: the nav lattice is baked at EVEN coordinates (World: x_i = -extent/2-NAV_STEP+2i), so
  // the chamber CENTRE (8,-125) is not itself a cell — the nearest lattice cell is used.
  const mouth = { x: e.x, z: -96 }, centre = { x: inn.x, z: -124 };
  let reached = false;
  const seen = new Set();
  if (walk(mouth.x, mouth.z)) {
    const q = [mouth]; seen.add(key(mouth.x, mouth.z));
    while (q.length) {
      const c = q.shift();
      if (c.x === centre.x && c.z === centre.z) { reached = true; break; }
      for (const [dx, dz] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) {
        const nk = key(c.x + dx, c.z + dz), n = map.get(nk);
        if (!n || seen.has(nk) || !n.walkable) continue;
        seen.add(nk); q.push(n);
      }
    }
  }
  const blockedInterior = cells.filter((c) => !c.walkable && (c.tunnel || c.d < 2.6 || c.inChamber));
  // The invariant that actually decides "the mine is walkable": a walkable nav cell must stand
  // on ONE floor across its whole 2 m patch. If any corner of a REACHABLE walkable cell answers
  // with the raw hill surface (> 1.5 m off), a player standing there is launched off it.
  const reachSet = new Set(seen);
  const patchJumps = [];
  for (const c of cells) {
    if (!c.walkable || !reachSet.has(key(c.x, c.z))) continue;
    const base = hAt(c.x, c.z);
    let worst = 0, worstAt = null;
    // corners INSIDE the patch: isWalkable() answers for the whole cell, so a player can stand
    // anywhere in [b.x,b.x+2)×[b.z,b.z+2) — but NOT at b.x+2, which is the next cell's business.
    for (const [dx, dz] of [[0, 0], [1.9, 0], [0, 1.9], [1.9, 1.9]]) {
      const y = hAt(c.x + dx, c.z + dz), dy = Math.abs(y - base);
      if (dy > worst) { worst = dy; worstAt = [c.x + dx, c.z + dz, +y.toFixed(2)]; }
    }
    if (worst > 1.5) patchJumps.push({ cell: `${c.x},${c.z}`, floorAtCell: r3(base), maxPatchJump: r3(worst), at: worstAt });
  }
  // …but only count the ones that are actually CAVE floor at their bake point: a walkable
  // hillside cell whose corner runs 8 m up the slope is the mountain, not the mine.
  const patchJumpsInterior = patchJumps.filter((p) => {
    const [cx, cz] = p.cell.split(',').map(Number);
    return M.tunnelFloor(cx, cz) !== null;
  });
  out.nav = { allCells: cells, reachedFromMouth: [...seen], patchJumpCells: patchJumps,
    patchJumpCellsInterior: patchJumpsInterior, cellsConsidered: cells.length, chainMouthToChamberCentre: reached,
    mouthCellWalkable: walk(mouth.x, mouth.z), chamberCentreWalkable: walk(centre.x, centre.z),
    blockedCellsTouchingTheRoute: blockedInterior, blockedCount: blockedInterior.length };

  // ---- (2) DESCENT / doorway step -----------------------------------------------------
  const door = sAtZ(P, inn.z + 5.7), cent = sAtZ(P, inn.z);
  const doorPt = door ? pointAtS(P, door.s) : null;
  const pathCheck = [4, 12, 20, 24, 30].map((s) => {
    const pt = pointAtS(P, s);
    return { s, tunnelFloor: r3(M.tunnelFloor(pt.x, pt.z)), tunFloorAtS: r3(M.tunFloorAtS(s)) };
  });
  // where does each floor line actually bottom out?
  const bottomsAt = (f) => { for (let s = 0; s <= TUN_LEN + 1; s += 0.1) if (Math.abs(f(s) - END_FLOOR) < 0.005) return +s.toFixed(1); return null; };
  out.descent = { doorwayS: r2(door && door.s), chamberCentreS: r2(cent && cent.s),
    corridorFloorAtDoorway: r3(doorPt && M.tunnelFloor(doorPt.x, inn.z + 5.8)),
    chamberFloor: r3(END_FLOOR),
    floorStepAtDoorway: r3(doorPt ? (M.tunnelFloor(doorPt.x, inn.z + 5.8) ?? NaN) - END_FLOOR : null),
    corridorFloorUnderChamber: r3(M.tunnelFloor(inn.x, inn.z + 3)),
    exportedDescentBottomsOutAtS: bottomsAt(M.tunFloorAtS),
    shippedFloorBottomsOutAtS: (() => { const pt = (s) => { const p2 = pointAtS(P, s); return M.tunnelFloor(p2.x, p2.z); }; for (let s = 0; s <= TUN_LEN; s += 0.1) if (pt(s) !== null && Math.abs(pt(s) - END_FLOOR) < 0.005) return +s.toFixed(1); return null; })(),
    tunFloorAtSIsUsedByShippedFloor: pathCheck, exportedDescSComment: 'Mine.ts claims s~24' };

  // ---- (3) MOUTH THRESHOLD ------------------------------------------------------------
  const mouthSamples = [];
  for (let z = e.z + 2.0; z >= e.z - 2.5; z -= 0.25) {
    mouthSamples.push({ z: r2(z), ground: r3(M.groundHeight(8, z)), heightAt: r3(hAt(8, z)),
      tunnel: M.tunnelFloor(8, z) !== null, walkable: walk(8, z) });
  }
  let mJump = 0, mJumpAt = null;
  for (let i = 1; i < mouthSamples.length; i++) {
    const dy = Math.abs(mouthSamples[i].heightAt - mouthSamples[i - 1].heightAt);
    if (dy > mJump) { mJump = dy; mJumpAt = mouthSamples[i].z; }
  }
  out.mouth = { maxStepHeightIn0m25: r3(mJump), atZ: mJumpAt, samples: mouthSamples };

  // ---- (4) LATERAL EDGE ---------------------------------------------------------------
  // How far from the centreline you can stand and still be on cave floor, and at what offset
  // heightAt starts answering with the hill (the launch).
  const lateral = [];
  for (const sProbe of [3, 6, 10, 14, 18, 22]) {
    const pt = pointAtS(P, sProbe);
    const row = { s: sProbe, x: r2(pt.x), z: r2(pt.z), offsets: [] };
    for (const off of [0, 1, 1.6, 2, 2.1, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6]) {
      const x = pt.x + pt.nx * off, z = pt.z + pt.nz * off;
      const t = M.tunnelFloor(x, z);
      row.offsets.push({ off, tunnelFloor: r3(t), heightAt: r3(hAt(x, z)), ground: r3(M.groundHeight(x, z)), walkable: walk(x, z) });
    }
    const f0 = row.offsets[0].heightAt;
    row.caveFloorToOffset = row.offsets.filter((o) => Math.abs(o.heightAt - f0) <= 0.5).map((o) => o.off).pop() ?? null;
    row.launchOffset = (row.offsets.find((o) => Math.abs(o.heightAt - f0) > 1.5) || {}).off ?? null;
    row.launchHeight = (row.offsets.find((o) => Math.abs(o.heightAt - f0) > 1.5) || {}).heightAt ?? null;
    row.maxOffsetHeight = Math.max(...row.offsets.map((o) => o.heightAt));
    lateral.push(row);
  }
  out.lateral = lateral;

  const brief = {
    geom: out.geom,
    straightWalk: { ...out.straightWalk, trace: undefined },
    nav: { cellsConsidered: out.nav.cellsConsidered, chainMouthToChamberCentre: out.nav.chainMouthToChamberCentre,
      patchJumpCellsInterior: out.nav.patchJumpCellsInterior.map((p) => `${p.cell} +${p.maxPatchJump}m`),
      patchJumpCellsAll: out.nav.patchJumpCells.length,
      blockedCellsTouchingTheRoute: out.nav.blockedCellsTouchingTheRoute.map((c) => `${c.x},${c.z}`) },
    descent: out.descent,
    mouth: { maxStepHeightIn0m25: out.mouth.maxStepHeightIn0m25, atZ: out.mouth.atZ },
    lateral: lateral.map((r) => ({ s: r.s, x: r.x, z: r.z, caveFloorToOffset: r.caveFloorToOffset, launchOffset: r.launchOffset, launchHeight: r.launchHeight }))
  };
  console.log(JSON.stringify(brief, null, 2));
  if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(out, null, 2));
}

main().then(() => process.exit(0)).catch((err) => { console.error(err); process.exit(1); });
