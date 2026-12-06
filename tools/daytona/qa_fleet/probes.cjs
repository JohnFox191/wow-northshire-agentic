// qa_fleet/probes.cjs — copy-in shared probe helpers (NOT require-able at runtime:
// scenarios upload as a SINGLE /app/scenario.cjs file, sibling requires cannot
// resolve — Director constraint-C). Paste the functions you need into your
// scenario and delete the rest. Lane: qa-review-daytona-fleet.
//
// TRAP (Director trap-D, 2026-12-06, landmarks close-out): per-mesh visibility
// checks over-report. PropTable (src/world/landmarks/PropTable.ts) and any
// quality-tier group hide by setting the ROOT object's .visible=false — three.js
// then renders nothing, yet EVERY child mesh still answers `visible === true`
// and `isVisible()` happily. A probe that counts meshes is measuring intent,
// not pixels. The only honest CPU-side check is ancestor-effective: a mesh is
// on screen iff IT and ITS WHOLE PARENT CHAIN are visible (and in frustum, if
// you go that far).

// --- paste into your scenario (runs in page context) ------------------------
function visibleAncestors(object3D) {           // THREE.Object3D -> boolean
  for (let o = object3D; o; o = o.parent) {
    if (o.visible === false) return false;      // a hidden ancestor hides all
  }
  return true;
}

// Count/collect meshes by ancestor-effective visibility under a root, e.g. all
// landmark props: scene.traverse-based, returns {visible, hidden, meshes}.
function censusVisible(root) {                  // THREE.Object3D -> summary
  const r = { visible: 0, hidden: 0, hidden_by_root: 0, meshes: [] };
  root.traverse((m) => {
    if (!m.isMesh) return;
    r.meshes.push(m.name || m.uuid.slice(0, 8));
    if (visibleAncestors(m)) r.visible++;
    else {
      r.hidden++;
      // name WHO hid it — a zero explained by a root is a different fact than
      // a zero from missing geometry (rule 13: assert the effect, name it).
      for (let o = m.parent; o; o = o.parent) {
        if (o.visible === false) { r.hidden_by_root++; break; }
      }
    }
  });
  return r;
}
// --- end paste --------------------------------------------------------------

// Positive-control discipline (rule 13): whenever a census prints 0 visible,
// report the ROOT state beside it in the same row. `0 meshes because the root
// group is toggled off` and `0 meshes because none exist` are different worlds,
// and only the ancestor walk can tell them apart.
module.exports = { visibleAncestors, censusVisible }; // for HOST-side tests only

// dt-clamp law (combat lane, Game.ts:198 dt=Math.min(0.1,raw); Director
// citation 2026-12-06): on this instrument 2.3 s of GAME time measured 5274 ms
// of WALL time. A wall-clock settle is a wrong-UNIT guess. The settle is a
// predicate on the object's own state, with a generous ceiling AND a report of
// what it settled on — 'the scene never settled' is an ANSWER (rows that
// cannot say it are the silent-mislabel class in a timing costume).
async function settledWait(page, name, predicateFn, ceilingMs = 30000) {
  const t0 = Date.now();
  try {
    // options MUST ride argument slot 3 — slot 2 is playwright's ARG slot
    // (combat lane proved at msg_711281e2dd23: options-in-slot-2 silently ships
    // the 30 s default; regression: tools/qa/wait_sig_proof.cjs).
    await page.waitForFunction(predicateFn, undefined, { timeout: ceilingMs });
    return { settledByPredicate: name, settled: true,
             settleWallMs: Date.now() - t0 };
  } catch {
    return { settledByPredicate: name, settled: false,
             settleWallMs: Date.now() - t0,
             reason: 'scene-never-settled-within-ceiling' };
  }
}
module.exports = { ...module.exports, settledWait };
