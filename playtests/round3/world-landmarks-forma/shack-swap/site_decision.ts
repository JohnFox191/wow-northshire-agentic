/**
 * site_decision.ts — WHERE the garrickShack site goes, answered with the committed scan
 * math rather than vibes (lane world-landmarks-forma, round 3, forma-shack-swap).
 *
 * The lore owner's ack gives two options: (1) move LANDMARKS.garrickShack onto the scan-winning
 * cell near the shipped (96,51) hut, or (2) keep the (112,60) anchor and make it placeable with
 * a terraced stone plinth. This file measures BOTH against the real heightfield / road / barn /
 * spawn math of THIS branch, because the choice is not free either way:
 *
 *   option 1 drags FOUR things that are not in the ack's dependency list, and three of them are
 *   in files this task may not edit (ROADS is orchestrator-owned but its LAST CHORD is what
 *   Vineyard.ts's roadYaw() turns into the vine-row direction; the pickets live in the lore
 *   lane's src/content/wolvesDefias.ts; the Defias lookout pack is a `G.x - 6.5, G.z + 4.5`
 *   row in src/world/FormaProps.ts);
 *   option 2 moves NOTHING (every dependent point already sits on the anchor) but has to solve
 *   the 1.49 m bank burial with geometry, and geometry does not move the heightfield that
 *   World.heightAt grounds mobs and the player on.
 *
 * CPU only, no browser. Run:
 *   EB=node_modules/.bin/esbuild
 *   $EB playtests/round3/world-landmarks-forma/shack-swap/site_decision.ts \
 *     --bundle --platform=node --format=cjs --outfile=/tmp/sd.cjs && node /tmp/sd.cjs
 */
import { groundHeight, nearestRoadInfo, riverDist, riverHalf, ROADS, LANDMARKS, SPAWNS } from './probe_entry';

/* ─────────────────────────────────────────────────────────── hulls (measured .glb accessors) */
/** from playtests/.../vineyards/placement_probe.ts — read out of the exported .glb, so the
 *  roof overhangs are inside the box (a centre rectangle hides them and "lied to me once"). */
const SHACK: [number, number, number, number] = [-2.478, 2.598, -3.784, 0.837];   // garrick_shack.glb
const PACK_BOX: [number, number, number, number] = [-1.88, 1.73, -1.26, 1.93];    // shipped defias_camp.glb
const ARBOR: [number, number, number, number] = [-3.710, 3.710, -1.313, 0.920];
const BARREL: [number, number, number, number] = [-0.975, 1.345, -0.727, 0.997];
const PRESS: [number, number, number, number] = [-1.525, 1.785, -0.820, 0.820];
const RAID: [number, number, number, number] = [-1.650, 1.710, -1.554, 0.601];

type Box = [number, number, number, number];
const fin = (n: number, where: string): number => {
  if (!Number.isFinite(n)) throw new Error('non-finite metric at ' + where);
  return n;
};
/** 3x3 grid of world corners over a rotated footprint (9 samples, overhangs included) */
const hull = (x: number, z: number, rot: number, b: Box): Array<[number, number]> => {
  const [x0, x1, z0, z1] = b; const c = Math.cos(rot), s = Math.sin(rot);
  const p: Array<[number, number]> = [];
  for (const lx of [x0, (x0 + x1) / 2, x1]) for (const lz of [z0, (z0 + z1) / 2, z1])
    p.push([x + lx * c + lz * s, z - lx * s + lz * c]);
  return p;
};
/** axis-aligned box of a rotated footprint (for rect-to-rect gaps) */
const rotRect = (x: number, z: number, rot: number, b: Box) => {
  const [x0, x1, z0, z1] = b; const c = Math.cos(rot), s = Math.sin(rot);
  const xs: number[] = [], zs: number[] = [];
  for (const lx of [x0, x1]) for (const lz of [z0, z1]) { xs.push(lx * c + lz * s); zs.push(-lx * s + lz * c); }
  return { x0: x + Math.min(...xs), x1: x + Math.max(...xs), z0: z + Math.min(...zs), z1: z + Math.max(...zs) };
};
type Rect = { x0: number; x1: number; z0: number; z1: number };
const gapPointRect = (px: number, pz: number, r: Rect): number =>
  Math.hypot(Math.max(r.x0 - px, px - r.x1, 0), Math.max(r.z0 - pz, pz - r.z1, 0));
const gapRectRect = (a: Rect, b: Rect): number =>
  Math.max(Math.max(a.x0 - b.x1, b.x0 - a.x1), Math.max(a.z0 - b.z1, b.z0 - a.z1), 0);
const gapHullRect = (pts: Array<[number, number]>, r: Rect): number =>
  Math.min(...pts.map(([px, pz]) => gapPointRect(px, pz, r)));
const gapHullHull = (p: Array<[number, number]>, q: Array<[number, number]>): number =>
  Math.min(...p.map(([ax, az]) => Math.min(...q.map(([bx, bz]) => Math.hypot(ax - bx, az - bz)))));

/* the ten shipped vineyards rows (src/world/landmarks/Vineyards.ts PROP_TABLE) */
const SHIP: Array<[string, Box, number, number, number]> = [
  ['arbor#1', ARBOR, 98.6, 65.9, 0.2311],
  ['arbor#2', ARBOR, 100.8, 71.2, 0.2311],
  ['press', PRESS, 96.5, 42.0, 2.9229],
  ['barrels#1', BARREL, 100.5, 45.5, -0.2187],
  ['barrels#2', BARREL, 98.0, 38.0, -0.2187],
  ['barrels#3', BARREL, 100.5, 34.5, -0.2187],
  ['barrels#4', BARREL, 96.3, 61.0, 2.8966],
  ['raid_camp', RAID, 104.0, 51.5, -0.245],
  ['barrels#5', BARREL, 107.8, 48.4, -0.245],
  ['shack', SHACK, 96.0, 51.0, -Math.PI / 2],
];

/* ─────────────────────────────────────────────────────── the real vineyard row block */
const ROWS = 5, ROW_LEN = 34, ROW_PITCH = 2.3, ROW_OFF = 9.6;
const vpt = LANDMARKS.vineyard;
const road = ROADS.find((q) => q.name === 'vineyard')!;
/** Vineyard.ts roadYaw(): the row direction comes from the road's (len-3)->(len-1) chord. */
const yawOf = (pts: ReadonlyArray<readonly [number, number]>): number => {
  const a = pts[Math.max(0, pts.length - 3)], b = pts[pts.length - 1];
  return Math.atan2(b[1] - a[1], b[0] - a[0]);
};
type Rows = { yaw: number; vx: number; vz: number; c: number; s: number };
const rowsFor = (pts: ReadonlyArray<readonly [number, number]>): Rows => {
  const yaw = yawOf(pts), c = Math.cos(yaw), s = Math.sin(yaw);
  return { yaw, vx: vpt.x - s * ROW_OFF, vz: vpt.z + c * ROW_OFF, c, s };
};
/** row-block local coordinates (a = along the rows, r = across), exactly Vineyard.ts's at() */
const localAR = (R: Rows, x: number, z: number): [number, number] => {
  const dx = x - R.vx, dz = z - R.vz;
  return [dx * R.c + dz * R.s, -dx * R.s + dz * R.c];
};
/** nearest distance to a trellis row LINE (segment-clamped, so past an end it is the end post) */
const rowLineDist = (R: Rows, x: number, z: number): number => {
  const [a, r] = localAR(R, x, z);
  let d = Infinity;
  for (let i = 0; i < ROWS; i++) {
    const r0 = (i - 2) * ROW_PITCH;
    d = Math.min(d, Math.abs(a) <= ROW_LEN / 2 ? Math.abs(r - r0) : Math.hypot(a - (a > 0 ? ROW_LEN / 2 : -ROW_LEN / 2), r - r0));
  }
  return d;
};

/* ───────────────────────────────────────── barn solver, replayed (Vineyard.ts:68-94) */
function solveBarn(R: Rows, garrick: { x: number; z: number }): { x: number; z: number; rect: Rect } {
  const W = 15, D = 10;
  const at = (row: number, along: number): [number, number] => {
    const lx = along, lz = (row - (ROWS - 1) / 2) * ROW_PITCH;
    return [R.vx + lx * R.c - lz * R.s, R.vz + lx * R.s + lz * R.c];
  };
  const xs: number[] = [], zs: number[] = [];
  for (const r of [0, 1, 2, 3, 4]) for (const a of [-ROW_LEN / 2, ROW_LEN / 2]) {
    const [x, z] = at(r, a); xs.push(x); zs.push(z);
  }
  const rowBlock = { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
  const dTo = (p: { x: number; z: number }) => Math.hypot(p.x - (rowBlock.x0 + rowBlock.x1) / 2, p.z - (rowBlock.z0 + rowBlock.z1) / 2);
  let best: { x: number; z: number } | null = null;
  for (let x = 84; x <= 112; x += 1) {
    for (let z = 26; z <= 48; z += 1) {
      let riverClear = Infinity, roadClear = Infinity;
      for (let i = 0; i <= 6; i++) for (let j = 0; j <= 6; j++) {
        const px = x - W / 2 + (i / 6) * W, pz = z - D / 2 + (j / 6) * D;
        riverClear = Math.min(riverClear, riverDist(px, pz) - riverHalf(pz));
        const r = nearestRoadInfo(px, pz);
        roadClear = Math.min(roadClear, r.dist - r.width * 0.5);
      }
      if (riverClear < 8 || roadClear < 4.5) continue;
      if (x + W / 2 + 3 > rowBlock.x0 && x - W / 2 - 3 < rowBlock.x1 && z + D / 2 + 3 > rowBlock.z0 && z - D / 2 - 3 < rowBlock.z1) continue;
      if (Math.hypot(x - garrick.x, z - garrick.z) < 15) continue;
      const cand = { x, z };
      if (!best || dTo(cand) < dTo(best)) best = cand;
    }
  }
  const b = best ?? { x: 96, z: 38 };
  // BARN_RECT pads the shell by 0.25 m and World.ts turns THAT into the collider
  return { x: b.x, z: b.z, rect: { x0: b.x - W / 2 - 0.25, x1: b.x + W / 2 + 0.25, z0: b.z - D / 2 - 0.25, z1: b.z + D / 2 + 0.25 } };
}

/* ─────────────────────────────────────────── Enemy.spawnMob home (Enemy.ts:96-99, copied) */
type Row = { kind: string; center: { x: number; z: number }; radius: number; count: number; packId?: string };
const home = (row: Row): { x: number; z: number } => {
  const a = (0 / Math.max(1, row.count)) * Math.PI * 2 + row.center.x * 0.13;
  const spread = row.count > 1 ? row.radius * 0.55 : 2;
  return {
    x: row.center.x + Math.cos(a) * spread * (0.5 + ((0 * 37) % 11) / 18),
    z: row.center.z + Math.sin(a) * spread * (0.5 + ((0 * 53) % 9) / 16),
  };
};
/** the two bounty pickets, verbatim from the lore lane's src/content/wolvesDefias.ts:110/112
 *  (branch quest-wolves-defias) — read, never edited here; they are ANCHOR-RELATIVE. */
const PICKET_A = (g: { x: number; z: number }): Row => ({ kind: 'defias_thug', center: { x: g.x - 14, z: g.z - 13 }, radius: 3, count: 1 });
const PICKET_B = (g: { x: number; z: number }): Row => ({ kind: 'defias_thug', center: { x: g.x + 14, z: g.z + 12 }, radius: 3, count: 1 });
const garrickRow = (g: { x: number; z: number }): Row => ({ kind: 'garrick_padfoot', center: g, radius: 7, count: 1, packId: 'garrick' });
const linkedThugRow = (g: { x: number; z: number }): Row => ({ kind: 'defias_thug', center: { x: g.x - 7, z: g.z + 3 }, radius: 6, count: 1, packId: 'garrick' });

/* ────────────────────────────────────────────────────────────────────────── helpers */
const fmt = (n: number, d = 2) => fin(n, 'fmt').toFixed(d);
const ok = (b: boolean) => (b ? 'PASS' : 'FAIL');
const line = (s: string): void => { console.log(s); };

/* ═════════════════════════════════════════ 1 · what the ground at the anchor IS */
line('══ 1 · the (112,60) bank, measured (groundHeight, 0.5 m grid) ══');
const A = LANDMARKS.garrickShack;
line(`anchor (${A.x},${A.z}) groundHeight = ${fmt(groundHeight(A.x, A.z), 3)} m`);
{
  let min = Infinity, max = -Infinity, minAt = [0, 0], maxAt = [0, 0];
  for (let x = A.x - 4; x <= A.x + 8; x += 0.5) for (let z = A.z - 5; z <= A.z + 5; z += 0.5) {
    const h = groundHeight(x, z);
    if (h < min) { min = h; minAt = [x, z]; }
    if (h > max) { max = h; maxAt = [x, z]; }
  }
  line(`x ${A.x - 4}..${A.x + 8} × z ${A.z - 5}..${A.z + 5}: min ${fmt(min, 3)} @(${minAt[0]},${minAt[1]}) · max ${fmt(max, 3)} @(${maxAt[0]},${maxAt[1]}) · spread ${fmt(max - min, 3)} m`);
  line(`east rise per metre: ${fmt((groundHeight(A.x + 4, A.z) - groundHeight(A.x - 2, A.z)) / 6, 3)} m/m over x -2..+4 at z=${A.z}`);
}
const hullAnchor = hull(A.x, A.z, -Math.PI / 2, SHACK);
const hullHeights = hullAnchor.map(([x, z]) => groundHeight(x, z));
const yA = groundHeight(A.x, A.z);
line(`hull at the anchor rotY -PI/2: x ${fmt(Math.min(...hullAnchor.map((p) => p[0])))}..${fmt(Math.max(...hullAnchor.map((p) => p[0])))} `
  + `z ${fmt(Math.min(...hullAnchor.map((p) => p[1])))}..${fmt(Math.max(...hullAnchor.map((p) => p[1])))} `
  + `(${fmt(Math.max(...hullAnchor.map((p) => p[0])) - Math.min(...hullAnchor.map((p) => p[0])))} × `
  + `${fmt(Math.max(...hullAnchor.map((p) => p[1])) - Math.min(...hullAnchor.map((p) => p[1])))} m)`);
line(`  datum ${fmt(yA, 3)} · ground under hull ${fmt(Math.min(...hullHeights), 3)}..${fmt(Math.max(...hullHeights), 3)} `
  + `→ BURY ${fmt(Math.max(...hullHeights) - yA, 3)} m, SINK ${fmt(yA - Math.min(...hullHeights), 3)} m (scan gates: bury<=0.14, sink<=0.08)`);
/** the door plane: the asset's datum is the door-plane centre and the door faces -X at rotY -PI/2 */
const doorX = A.x - 0.837, hullEast = A.x + 3.784;
line(`  door plane x=${fmt(doorX, 3)} (ground ${fmt(groundHeight(doorX, A.z), 3)}) · east wall x=${fmt(hullEast, 3)} (ground ${fmt(groundHeight(hullEast, A.z), 3)})`);

/* ═════════════════════════════ 2 · the committed scan, before and after retirement */
line('\n══ 2 · the vineyards admissibility scan (header_audit.ts gates), camp IN and camp RETIRED ══');
const PROC: Rect = { x0: 108.04, x1: 115.96, z0: 56.27, z1: 63.73 };   // Vineyard.ts procedural camp
const packA = rotRect(90, 44, -0.6, PACK_BOX);                          // FormaProps.ts defias_camp row
const scan = (opts: { withProc: boolean; packB: Rect; label: string }): void => {
  const admit: Array<{ x: number; z: number; d: number; bury: number; sink: number; road: number; own: number; proc: number; pack: number; fail: string }> = [];
  for (let x = 88; x <= 112; x += 0.5) for (let z = 42; z <= 68; z += 0.5) {
    const pts = hull(x, z, -Math.PI / 2, SHACK);
    const hs = pts.map(([px, pz]) => groundHeight(px, pz));
    const y0 = groundHeight(x, z);
    const rr = nearestRoadInfo(x, z);
    const own = Math.min(...SHIP.filter((r) => r[0] !== 'shack')
      .map(([, b2, x2, z2, r2]) => gapHullHull(pts, hull(x2, z2, r2, b2))));
    const proc = gapHullRect(pts, PROC);
    const pack = Math.min(gapHullRect(pts, opts.packB), gapHullRect(pts, packA));
    const bury = fin(Math.max(...hs) - y0, 'scan bury'), sink = fin(y0 - Math.min(...hs), 'scan sink');
    const f: string[] = [];
    if (bury > 0.14) f.push('bury');
    if (sink > 0.08) f.push('sink');
    if (opts.withProc && proc < 1.0) f.push('proc');
    if (pack < 1.5) f.push('pack');
    if (own < 2.5) f.push('own');
    if (fin(rr.dist - rr.width * 0.5, 'scan road') < 0.6) f.push('road');
    admit.push({ x, z, d: Math.hypot(x - A.x, z - A.z), bury, sink, road: rr.dist - rr.width * 0.5, own, proc, pack, fail: f.join('+') });
  }
  const good = admit.filter((c) => !c.fail).sort((p, q) => p.d - q.d);
  const near = admit.filter((c) => c.d < 17);
  const tally: Record<string, number> = {};
  for (const c of near) { const k = c.fail || 'ADMITTED'; tally[k] = (tally[k] || 0) + 1; }
  line(`${opts.label}: ${good.length} admissible cells; closest to the anchor ${good.length ? fmt(good[0].d, 1) : 'n/a'} m at `
    + `(${good[0]?.x},${good[0]?.z}); cells within 17 m: ${near.length}, mix ${JSON.stringify(tally)}`);
  const atAnchor = admit.find((c) => c.x === A.x && c.z === A.z)!;
  line(`  the anchor cell itself: bury=${fmt(atAnchor.bury)} sink=${fmt(atAnchor.sink)} road=${fmt(atAnchor.road)} `
    + `pack=${fmt(atAnchor.pack)} own=${fmt(atAnchor.own)} → ${atAnchor.fail || 'ADMITTED'}`);
};
scan({ withProc: true, packB: rotRect(105.5, 64.5, 2.6, PACK_BOX), label: 'camp standing (as committed)' });
scan({ withProc: false, packB: rotRect(105.5, 64.5, 2.6, PACK_BOX), label: 'camp RETIRED, anchor unmoved' });
line('  → retiring the camp does NOT make the anchor placeable: the bank buries the door-datum hull by '
  + `${fmt(Math.max(...hullHeights) - yA)} m on its own.`);

/* ═════════════════════════════════ 3 · what option 1 (move the anchor) really drags */
line('\n══ 3 · OPTION 1 collateral — anchor → the scan-winning cell near the shipped (96,51) hut ══');
const NEW = { x: 96, z: 51 };
/** (b) of the ack: the road terminus moves with the hut. Vineyard.ts derives the ROW YAW from
 *  the same spline's last chord, so the terminus is load-bearing for the whole vineyard. */
const baseRows = rowsFor(road.pts);
const movedPts = road.pts.map((p, i) => (i === road.pts.length - 1 ? ([NEW.x, NEW.z] as [number, number]) : p)) as Array<[number, number]>;
const movedRows = rowsFor(movedPts);
line(`3a row yaw from ROADS.vineyard chord: today ${fmt(baseRows.yaw, 4)} rad (${fmt(baseRows.yaw * 57.2958, 1)}°) `
  + `→ terminus (96,51): ${fmt(movedRows.yaw, 4)} rad (${fmt(movedRows.yaw * 57.2958, 1)}°) `
  + `= ${(fmt((movedRows.yaw - baseRows.yaw) * 57.2958, 1))}° off. 5 trellis rows + canopy + wire + fence all rotate.`);
{
  const rot = 0.2311;   // the shipped grape_arbor rotY (Vineyards.ts: "THE ARBOR rotY IS THE ROW YAW")
  for (const [nm, R] of [['today', baseRows], ['terminus moved', movedRows]] as Array<[string, Rows]>) {
    let e = rot - R.yaw; while (e > Math.PI / 2) e -= Math.PI; while (e < -Math.PI / 2) e += Math.PI;
    const [a1, r1] = localAR(R, 98.6, 65.9), [a2, r2] = localAR(R, 100.8, 71.2), [a4, r4] = localAR(R, 96.3, 61.0);
    line(`  ${nm.padEnd(15)} arbor rotY 0.2311 is ${fmt(e * 57.3, 1)}° off the row direction · arbor#1 local a=${fmt(a1, 1)} r=${fmt(r1, 1)} `
      + `(${a1 <= 21 ? 'INSIDE' : 'outside'} the fenced ±21) · arbor#2 a=${fmt(a2, 1)} r=${fmt(r2, 1)} (${a2 <= 21 ? 'INSIDE' : 'outside'}) · barrels#4 a=${fmt(a4, 1)} r=${fmt(r4, 1)}`);
  }
}
{
  const bBase = solveBarn(baseRows, A), bNew = solveBarn(movedRows, NEW);
  line(`3b Vineyard.ts's own barn solver replay: anchor (112,60) → barn (${bBase.x},${bBase.z}) collider `
    + `${fmt(bBase.rect.x0, 2)}..${fmt(bBase.rect.x1, 2)} × ${fmt(bBase.rect.z0, 2)}..${fmt(bBase.rect.z1, 2)} · `
    + `anchor (96,51) → barn (${bNew.x},${bNew.z}) collider ${fmt(bNew.rect.x0, 2)}..${fmt(bNew.rect.x1, 2)} × ${fmt(bNew.rect.z0, 2)}..${fmt(bNew.rect.z1, 2)}`);
  const press = hull(96.5, 42.0, 2.9229, PRESS);
  line(`   the press cluster's shipped clearance is quoted against the (84,39) barn (press 3.08 m): against the moved barn it is `
    + `${fmt(gapHullRect(press, bNew.rect), 2)} m — every barn= number in the vineyards pack's audited table is void if the anchor moves.`);
  /* the pickets are anchor-relative in the LORE LANE's file — this is the one that breaks the chain */
  const pA = home(PICKET_A(NEW)), pB = home(PICKET_B(NEW));
  const inBarnNew = gapPointRect(pA.x, pA.z, bNew.rect), inBarnBase = gapPointRect(home(PICKET_A(A)).x, home(PICKET_A(A)).z, bBase.rect);
  line(`   lane picket home today ${fmt(home(PICKET_A(A)).x, 1)},${fmt(home(PICKET_A(A)).z, 1)} = ${fmt(inBarnBase, 1)} m from the barn collider `
    + `→ after the move (${fmt(pA.x, 1)},${fmt(pA.z, 1)}) = ${inBarnNew <= 0 ? 'INSIDE the barn collider (' + fmt(-inBarnNew, 1) + ' m in)' : fmt(inBarnNew, 1) + ' m off'}; `
    + `east picket → (${fmt(pB.x, 1)},${fmt(pB.z, 1)})`);
  const pAr = rowLineDist(movedRows, pA.x, pA.z);
  line(`   that moved picket stands ${fmt(pAr, 2)} m from a trellis row line (a thug waist-deep in the vines), and ${
      fmt(gapHullRect(hull(pA.x, pA.z, 0, PACK_BOX), PROC), 2)} m from the retired camp ground`);
}
{
  /* the Defias lookout pack is a `G.x - 6.5, G.z + 4.5` row in FormaProps.ts — it follows too */
  const pBase = rotRect(A.x - 6.5, A.z + 4.5, 2.6, PACK_BOX);
  const pNew = rotRect(NEW.x - 6.5, NEW.z + 4.5, 2.6, PACK_BOX);
  const cornersNew: Array<[number, number]> = [[pNew.x0, pNew.z0], [pNew.x1, pNew.z0], [pNew.x0, pNew.z1], [pNew.x1, pNew.z1],
    [(pNew.x0 + pNew.x1) / 2, (pNew.z0 + pNew.z1) / 2]];
  const dRows = Math.min(...cornersNew.map(([x, z]) => rowLineDist(movedRows, x, z)));
  const dOwn = Math.min(...SHIP.filter((r) => r[0] !== 'shack')
    .map(([, b2, x2, z2, r2]) => gapRectRect(pNew, rotRect(x2, z2, r2, b2))));
  line(`3c FormaProps.ts 'Defias lookout pack by Garrick's shack' = G+(-6.5,+4.5): today (${A.x - 6.5},${A.z + 4.5}) `
    + `→ after the move (${NEW.x - 6.5},${NEW.z + 4.5}): ${fmt(dRows, 2)} m from a trellis row line, `
    + `${fmt(dOwn, 2)} m from the shipped vineyard props (its audited box-to-box gap was 0.95 m to arbor#1).`);
  void pBase;
}
{
  /* and the two bounty bodies the ack DID list: they follow, but onto what ground? */
  const g = home(garrickRow(NEW)), t = home(linkedThugRow(NEW));
  line(`3d Garrick home after the move (${fmt(g.x, 1)},${fmt(g.z, 1)}) · linked thug (${fmt(t.x, 1)},${fmt(t.z, 1)}) — both `
    + `${fmt(rowLineDist(movedRows, g.x, g.z), 1)} m / ${fmt(rowLineDist(movedRows, t.x, t.z), 1)} m from a trellis row line; `
    + `the vineyard's own 5-thug pile (spawns.ts:38) centres on (${vpt.x},${vpt.z}) r15`);
}

/* ═════════════════════════════ 4 · what option 2 (plinth at the anchor) has to solve */
line('\n══ 4 · OPTION 2 spec — a terraced stone plinth that makes the anchor placeable ══');
const top = fin(Math.max(...hullHeights) + 0.02, 'top');      // hut never buried: top clears the hill
line(`4a required terrace top = max ground under the hull + 2 cm = ${fmt(top, 3)} m (datum at the door plane today: ${fmt(yA, 3)})`);
{
  const apron = 1.15;                                          // terrace projects past the hull
  const hx0 = doorX - apron, hx1 = hullEast + 0.45;
  const hz0 = Math.min(...hullAnchor.map((p) => p[1])) - apron, hz1 = Math.max(...hullAnchor.map((p) => p[1])) + apron;
  line(`   terrace footprint x ${fmt(hx0)}..${fmt(hx1)} × z ${fmt(hz0)}..${fmt(hz1)} (${fmt(hx1 - hx0)} × ${fmt(hz1 - hz0)} m)`);
  let maxFace = 0, minFace = Infinity, faceAt = [0, 0];
  for (let x = hx0; x <= hx1; x += 0.25) for (const z of [hz0, hz1]) {
    const f = top - groundHeight(x, z);
    if (f > maxFace) { maxFace = f; faceAt = [x, z]; }
    if (f < minFace) minFace = f;
  }
  for (let z = hz0; z <= hz1; z += 0.25) for (const x of [hx0, hx1]) {
    const f = top - groundHeight(x, z);
    if (f > maxFace) { maxFace = f; faceAt = [x, z]; }
    if (f < minFace) minFace = f;
  }
  line(`   exposed face height around that outline: ${fmt(minFace, 2)}..${fmt(maxFace, 2)} m (tallest @(${fmt(faceAt[0], 1)},${fmt(faceAt[1], 1)}))`);
  line(`   door-threshold step above the lane ground at the road terminus: ${fmt(top - groundHeight(doorX - 2.6, A.z), 2)} m`);
  const rr = nearestRoadInfo(A.x, A.z);
  line(`   the anchor IS the road terminus: nearestRoadInfo = ${fmt(rr.dist, 2)} m from a ${fmt(rr.width, 1)} m lane `
    + `(the scan's ≥0.6 m off-metalled rule cannot be met here by design — the lane exists to arrive at this door)`);
  const packB = rotRect(A.x - 6.5, A.z + 4.5, 2.6, PACK_BOX);
  line(`   terrace vs the shipped lookout pack rect: ${fmt(gapRectRect({ x0: hx0, x1: hx1, z0: hz0, z1: hz1 }, packB), 2)} m `
    + `· vs the nearest trellis row line ${fmt(rowLineDist(baseRows, hx0, A.z), 2)} m · vs the (96,51) hut hull `
    + `${fmt(gapHullHull(hull(96, 51, -Math.PI / 2, SHACK), [[hx0, hz0], [hx1, hz1]]), 2)} m`);
  line(`   Dressing.ts keepout is a ${fmt(11)} m ring on the anchor: the terrace's farthest corner is `
    + `${fmt(Math.hypot(Math.max(Math.abs(hx0 - A.x), Math.abs(hx1 - A.x)), Math.max(Math.abs(hz0 - A.z), Math.abs(hz1 - A.z))), 2)} m out → grass/trees stay off it`);
}
{
  /* the hard constraint no prose in the ack mentions: geometry does not move the heightfield */
  const g = home(garrickRow(A)), t = home(linkedThugRow(A));
  const gh = groundHeight(g.x, g.z), th = groundHeight(t.x, t.z);
  const inHull = (p: { x: number; z: number }): boolean =>
    p.x >= Math.min(...hullAnchor.map((q) => q[0])) && p.x <= Math.max(...hullAnchor.map((q) => q[0]))
    && p.z >= Math.min(...hullAnchor.map((q) => q[1])) && p.z <= Math.max(...hullAnchor.map((q) => q[1]));
  line(`4b grounding reality: World.heightAt knows the abbey terrace and bridge decks ONLY (World.ts:375-386), so a`);
  line(`   plinth top of ${fmt(top, 2)} m would stand ${(fmt(top - gh, 2))} m OVER Garrick's own spawn home `
    + `(${fmt(g.x, 1)},${fmt(g.z, 1)}, ground ${fmt(gh, 2)}) — he is inside the hull footprint: ${ok(inHull(g))} `
    + `(that overlap exists TODAY with the plank camp, so it is not new, but a 1.5 m terrace would bury him to the waist).`);
  line(`   linked thug home (${fmt(t.x, 1)},${fmt(t.z, 1)}) ground ${fmt(th, 2)} · lane picket A home `
    + `(${fmt(home(PICKET_A(A)).x, 1)},${fmt(home(PICKET_A(A)).z, 1)}) · east picket B (${fmt(home(PICKET_B(A)).x, 1)},${fmt(home(PICKET_B(A)).z, 1)})`);
  line(`   → the plinth must therefore be a LOW terrace whose top the heightfield is allowed to reach, OR the`);
  line(`     hut's own datum has to ride the hill (accept the back being banked in) with a kerb only where the`);
  line(`     door apron needs it. Printed candidates:`);
  for (const dy of [0, 0.25, 0.5, 0.75, 1.0, 1.25, 1.5]) {
    const t2 = yA + dy;
    const bury = Math.max(...hullHeights) - t2, sink = t2 - Math.min(...hullHeights);
    line(`     top = datum + ${fmt(dy, 2)} = ${fmt(t2, 2)} m → hull bury ${fmt(Math.max(0, bury), 2)} m, kerb above the low ground ${fmt(Math.max(0, sink), 2)} m`);
  }
}

/* ═══════════════════════════════════════════════════════════════════ 5 · the verdict */
line('\n══ 5 · verdict ══');
line(`option 1: the hut can move to (${NEW.x},${NEW.z}) (${fmt(Math.hypot(NEW.x - A.x, NEW.z - A.z), 1)} m west of the anchor) but the`);
line('  terminus edit that (b) demands rotates the vineyard '
  + `${fmt((baseRows.yaw - movedRows.yaw) * 57.2958, 1)}°, moves Vineyard.ts's barn solver, voids every`);
line('  barn=/row=/fence= number the vineyards lane certified, drops the G-relative Defias lookout pack among the trellis');
line('  rows and buries the lore lane\'s lane picket INSIDE the barn collider — four edits this task is forbidden to make.');
line('option 2: the anchor stands where every dependent point already is (road terminus, objective ping,');
line('  minimap label, spawn centre, pickets, campfire glow, dressing ring, ambience, footsteps), and the only');
line('  new thing is stone under the hut. CHOSEN: option 2, with the plinth height set by 4b\'s grounding ceiling.');
