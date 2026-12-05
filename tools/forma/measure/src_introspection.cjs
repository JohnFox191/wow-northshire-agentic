'use strict';
/*╲═══════════════════════════════════════════════════════════════════════════════════════╱
 *  L3G — pure readers for the game's OWN data, shared by the harness (scene_measure.cjs) and
 *  the offline artifact re-joiner (rejoin_audit.cjs) so a recorded run can always be re-graded
 *  with today's understanding of the placement table without re-running a browser.
 *
 *  Nothing here touches the network, a port, or a browser: it only reads src/*.ts as text.
 *  `node tools/forma/measure/scene_measure.cjs --selftest` exercises these functions.
 *╲═══════════════════════════════════════════════════════════════════════════════════════╯*/

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '../../..');
const FORMA_PROPS = path.join(ROOT, 'src/world/FormaProps.ts');
const LAYOUT = path.join(ROOT, 'src/data/layout.ts');

/** Numbers needed to reduce the placement table's x/z expressions (they are landmark arithmetic,
 *  not literals): `v(x, z)` pairs out of layout.ts, the local `const F = LANDMARKS.farmPlots`
 *  aliases and scalars like NAVE_FLOOR out of FormaProps.ts. */
function coordScope() {
  const scope = {};
  if (fs.existsSync(LAYOUT)) {
    for (const m of fs.readFileSync(LAYOUT, 'utf8').matchAll(/(\w+)\s*:\s*v\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*\)/g)) {
      scope[`${m[1]}.x`] = +m[2]; scope[`${m[1]}.z`] = +m[3];
    }
  }
  const props = fs.existsSync(FORMA_PROPS) ? fs.readFileSync(FORMA_PROPS, 'utf8') : '';
  for (const m of props.matchAll(/^const ([A-Za-z_][\w]*)\s*=\s*(-?[\d.]+);/gm)) scope[m[1]] = +m[2];
  for (const m of props.matchAll(/^const ([A-Za-z_][\w]*)\s*=\s*LANDMARKS\.(\w+);/gm)) {
    if (`${m[2]}.x` in scope) { scope[`${m[1]}.x`] = scope[`${m[2]}.x`]; scope[`${m[1]}.z`] = scope[`${m[2]}.z`]; }
  }
  scope['Math.PI'] = Math.PI;
  return scope;
}

/** Reduce a table coordinate expression to a number, or null (never a wrong number): identifiers
 *  are substituted longest-first, then the remainder must be pure arithmetic. */
function evalExpr(expr, scope) {
  if (expr == null) return null;
  if (typeof expr === 'number') return expr;
  let s = String(expr).trim().replace(/LANDMARKS\./g, '').replace(/'ground'/g, 'NaN');
  for (const k of Object.keys(scope).sort((a, b) => b.length - a.length)) s = s.split(k).join(String(scope[k]));
  if (!/^[-+*/(). \d]*$/.test(s) || /[a-zA-Z]/.test(s)) return null;
  try { const v = Function(`"use strict"; return (${s});`)(); return Number.isFinite(v) ? +v.toFixed(3) : null; } catch { return null; }
}

/** The placement table as data: url + minTier + tag + resolved world x/z/rotY/yOff, read straight
 *  out of src/world/FormaProps.ts (the harness never re-implements the table). */
function readPlacementTable() {
  if (!fs.existsSync(FORMA_PROPS)) return null;
  const src = fs.readFileSync(FORMA_PROPS, 'utf8');
  const scope = coordScope();
  const rows = [];
  // rows are single-line object literals whose tags contain no braces → [^}]* is a safe row scope
  const re = /\{\s*url:\s*'([^']+)'([^}]*)\}/g;
  let m;
  while ((m = re.exec(src))) {
    const tail = m[2];
    const raw = (name) => { const f = new RegExp(`\\b${name}:\\s*([^,]+),`).exec(tail); return f ? f[1].trim() : null; };
    const tier = /minTier:\s*'(\w+)'/.exec(tail);
    const tag = /tag:\s*'([^']*)'/.exec(tail);
    if (!tier) continue;
    const xExpr = raw('x'), zExpr = raw('z');
    rows.push({
      url: m[1], minTier: tier[1], tag: tag ? tag[1] : '',
      x: evalExpr(xExpr, scope), z: evalExpr(zExpr, scope),
      rotY: evalExpr(raw('rotY'), scope), yOff: evalExpr(raw('yOff'), scope),
      // keep the unevaluated text so an unresolved row is visible rather than silently 0
      xExpr: xExpr === null ? null : String(xExpr).trim(), zExpr: zExpr === null ? null : String(zExpr).trim(),
    });
  }
  if (!rows.length) return null;
  const urls = [...new Set(rows.map((r) => r.url))].sort();
  const rank = { minimal: 0, low: 1, full: 2 };
  const instancesAt = (tier) => rows.filter((r) => rank[r.minTier] <= rank[tier]).length;
  return { rows, urls, instancesAt };
}

/** The world's solid wall bands, parsed out of World.ts so the collision test uses the game's own
 *  data rather than a copy that can drift. Label = trailing `//` on the tuple, else the nearest
 *  preceding section comment (so a hit reads "west transept", not "band"). */
function parseWallBands() {
  const src = fs.readFileSync(path.join(ROOT, 'src/world/World.ts'), 'utf8');
  const block = /const WALLS[^=]*=\s*\[([\s\S]*?)\n\];/.exec(src);
  if (!block) return [];
  const tuple = /\[\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\]/g;
  const out = [];
  let m;
  while ((m = tuple.exec(block[1]))) {
    const before = block[1].slice(0, m.index);
    const line = before.slice(before.lastIndexOf('\n') + 1) + m[0];
    const tail = (line.split('//')[1] || '').trim();
    const comments = before.match(/\/\/[^\n]*/g) || [];
    const section = comments.length ? comments[comments.length - 1].replace(/^\/+\s*/, '').trim() : '';
    // NOTE the explicit ternary: `tail || section ? … : …` would parse as `(tail||section) ? …` and
    // then fall through to the literal word 'band' whenever a tuple has no trailing comment.
    const named = tail && section ? `${tail} [${section}]` : (tail || section);
    out.push({
      x0: +m[1], x1: +m[2], z0: +m[3], z1: +m[4],
      label: named || `band ${m[1]},${m[2]},${m[3]},${m[4]}`,
    });
  }
  return out;
}

/** Grade the page-side Box3 audit: join each placed instance back to the placement table by its
 *  `tag` (the instance name), test its footprint against the wall bands, and turn the raw numbers
 *  into human flags. Thresholds come from the caller so the grading policy stays in one place.
 *
 *  Thresholds are deliberately asymmetric: a deliberate per-prop y-sink (the integrator's −0.25 m
 *  road-camber fix) must NOT read as a defect, so a prop may sit deep into the surface before it
 *  is called buried; standing proud of the ground is always wrong, so float stays tight. */
function gradeAudit(audit, table, walls, th) {
  if (!audit) return null;
  const byTag = new Map((table ? table.rows : []).map((r) => [r.tag, r]));
  return audit.map((a) => {
    const row = byTag.get(a.name) || {};
    const cx = +((a.bboxMin[0] + a.bboxMax[0]) / 2).toFixed(2);
    const cz = +((a.bboxMin[2] + a.bboxMax[2]) / 2).toFixed(2);
    const hits = walls.filter((w) => a.bboxMax[0] > w.x0 && a.bboxMin[0] < w.x1 && a.bboxMax[2] > w.z0 && a.bboxMin[2] < w.z1).map((w) => w.label);
    // A flat-based prop on sloping ground has FOUR possible failures, and the two that actually
    // happen are the ones a naive "is it floating?" test cannot see. With base = box.min.y and the
    // ground sampled under the whole footprint [gmin, gmax]:
    //   floatCm = base − gmax > 0 → the WHOLE prop stands proud of its ground   (rare)
    //   sinkCm  = gmin − base > 0 → the WHOLE prop is buried in a hollow         (rare)
    //   baseBuriedCm = max(0, −floatCm) → the UPHILL ground stands above the base plane: the prop
    //                                      is buried on one side and reads as a stub
    //   footAirGapCm = max(0, −sinkCm)  → the DOWNHILL feet hang in the air
    // A uniform yOff cannot fix the last pair: sinking buries the uphill side deeper and widens
    // the gap under the downhill feet. Only per-foot grounding or a flatter site does.
    const baseBuriedCm = Math.max(0, -(a.floatCm | 0));
    const footAirGapCm = Math.max(0, -(a.sinkCm | 0));
    const flags = [];
    if (a.floatCm > th.floatCm) flags.push(`FLOATS ${a.floatCm} cm above the ground under its footprint`);
    if (a.sinkCm > th.sinkCm) flags.push(`SINKS ${a.sinkCm} cm below the ground under its footprint`);
    if (baseBuriedCm > th.buryCm) flags.push(`BURIED ON ITS UPHILL SIDE: the ground there stands ${baseBuriedCm} cm above the prop's own base plane`);
    if (footAirGapCm > th.buryCm) flags.push(`FEET IN THE AIR ON ITS DOWNHILL SIDE: the ground there drops ${footAirGapCm} cm below the base plane`);
    if (a.groundSpreadCm > th.slopeSpreadCm) flags.push(`footprint spans ${a.groundSpreadCm} cm of slope (flat base → uphill side buries, downhill side gapes)`);
    if (hits.length) flags.push(`DRIVEN THROUGH WALL BAND: ${hits.join(' | ')}`);
    return {
      tag: a.name, url: row.url || (a.name || '').replace(/\d+$/, '') || '?', minTier: row.minTier || '?',
      x: row.x ?? null, z: row.z ?? null,
      /** bbox centre — always present, and the number that tells the placer WHERE to move the row
       *  even when the table's x/z expression could not be reduced to a literal. */
      center: [cx, cz], yOff: row.yOff ?? null,
      /** How far the placed bbox centre sits from the table's (x,z). In a live run this is a
       *  self-check on this very parser (it should be ≲ 0.5 m: the bbox centre of an off-centre
       *  model is not the anchor). When re-grading an OLD artifact against a MOVED table it is the
       *  staleness detector — see rejoin_audit.cjs. */
      join_drift_m: (row.x == null || row.z == null) ? null : +Math.hypot(cx - row.x, cz - row.z).toFixed(2),
      join_stale: (row.x == null || row.z == null) || Math.hypot(cx - row.x, cz - row.z) > 0.6,
      bboxMin: a.bboxMin, bboxMax: a.bboxMax, groundUnderFootprint: a.groundUnderFootprint,
      /** how the ground was sampled, so two artifacts can never be silently compared: 'obb-9pt'
       *  (or later) is the oriented footprint, an artifact without it used AABB corners, which
       *  inflates relief for long props placed at rotY ≠ 0. */
      footprintMode: a.footprintMode || 'aabb-5pt (inflated for rotated props)',
      footprintSize: a.footprintSize || null, footprintSamples: a.footprintSamples || null,
      floatCm: a.floatCm, sinkCm: a.sinkCm, groundSpreadCm: a.groundSpreadCm,
      baseBuriedCm, footAirGapCm,
      meshes: a.meshes, triangles: a.triangles,
      wallBandsIntersected: hits, flags,
    };
  });
}

module.exports = { ROOT, FORMA_PROPS, LAYOUT, coordScope, evalExpr, readPlacementTable, parseWallBands, gradeAudit };
