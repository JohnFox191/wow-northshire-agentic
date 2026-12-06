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
// CANARY-2026-12-06T0220: sentinel for the attribute-preserving-restorer investigation (Director data-call). This uncommitted line exists to be REVERTED; if you (human/agent) see it, the restorer struck again — capture stat first, per protocol. Delete once the actor is identified.

// Row-shape guards (loot lane's self-caughts, Director routing 2026-12-06).
// (i) A rate that embeds its own audit trail: a sampler passed an 8 s WINDOW
// as its INTERVAL, printed 0.12/s from TWO samples. rateRow() refuses to
// emit a bare number: samples, interval and window ride IN the row, so a
// rate that isn't one cannot be quoted out of context.
function rateRow(samples, intervalMs, windowMs) {
  const n = Array.isArray(samples) ? samples.length : samples;
  const row = { samples: n, intervalMs: +intervalMs, windowMs: +windowMs };
  if (n < 2 || !intervalMs) {
    row.ratePerS = null;
    row.rateNote = 'REFUSED: fewer than two samples or no interval -- '
                 + 'a rate from this row is not a rate';
  } else {
    row.ratePerS = +(((n - 1) * 1000) / intervalMs).toFixed(3);
    row.rateNote = `computed over ${n - 1} intervals of ${intervalMs} ms `
                 + `inside a ${windowMs} ms window`;
  }
  return row;
}
// (ii) A probe may only call what EXISTS: it records the real predicate
// (typeof) into the row BEFORE attempting the call, so a number printed by a
// mechanism that never existed announces itself. Call with the page, the
// dotted path from window (e.g. 'combat.useAbility'), and an optional
// arguments array.
async function methodProbe(page, dottedPath, args = []) {
  return await page.evaluate(([p, a]) => {
    const parts = p.split('.');
    let host = window;
    for (const k of parts.slice(0, -1)) host = host == null ? undefined : host[k];
    const fn = host == null ? undefined : host[parts.at(-1)];
    const exists = typeof fn === 'function';
    const row = { method: p, predicate_type: typeof fn, predicate_exists: exists };
    if (exists) {
      try { row.result = fn.apply(host, a); } catch (e) { row.error = String(e); }
    } else {
      row.result = null;
      row.error = 'REFUSED: predicate does not exist -- any number attributed '
                + 'to this method came from a mechanism that was never there';
    }
    return row;
  }, [dottedPath, args]);
}
module.exports = { ...module.exports, rateRow, methodProbe };
