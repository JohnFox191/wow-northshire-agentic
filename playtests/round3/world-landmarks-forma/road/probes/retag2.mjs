// Regenerates every `tag:` measurement clause in RoadMarkers.ts from audit.json.
// ---------------------------------------------------------------------------
// Two of this lane's tag numbers were wrong because they were typed by hand from a probe
// reading (the "0.06 m butt joint" that was really a 0.05 m overlap, and the "20 cm" that was
// 2 cm). From here the numbers in the file are GENERATED from the same audit that produces the
// verdict, so a tag cannot disagree with the measurement it claims to quote.
// The descriptive half of each tag (everything before the first em-dash) is the row's INTENT
// and is preserved verbatim; the measurement half is rebuilt. Four rows keep a hand-written
// provenance note because their position is the interesting part of their history.
import { readFileSync, writeFileSync } from 'fs';
const ROOT = '/root/orca/workspaces/wow-northshire-agentic/forma-road-markers';
const FILE = ROOT + '/src/world/landmarks/RoadMarkers.ts';
const A = JSON.parse(readFileSync('/tmp/opencode/roadprobe/audit.json', 'utf8'));

const NOTES = {
  4: 'position history: 0.40 m off the lane by the corner audit, then 0.79 m further south by the LIVE-SURFACE audit, because ctx.y carries the footbridge deck here and the board straddled its edge (live 1.45 on the deck vs 0.19 on the ground = 1.274 m of relief across a 1.02 x 1.16 m footprint, where the offline heightfield said 0.02)',
  7: 'position history: slid 0.15 m west so its end box clears the middle segment; the earlier tag said "butt-jointed at 0.06 m apart", which was a centreline number - box-to-box the two walls actually OVERLAPPED by 0.05 m',
  12: 'position history: slid 0.89 m north along its own bearing until its near end cleared the field-edge fence box-to-box; the earlier tag called this a "0.20 m T-joint", also a centreline number, and the true gap was -0.77 m',
  14: 'position history: moved twice in one merge cycle. The vineyards family RE-placed its pack (f2856af) and the new garrick_shack/wine_press cluster took this shoulder (-3.46 m); the first replacement site this solver offered (92.4,44.43) was refused because its west end sat inside the vineyard barn collider (BARN_RECT, pushed into WALLS by World.ts:172), and the second (89.15,46.93) was refused at -0.58 m against the shipped defias_camp, because the solver had a weaker FormaProps loader than the audit. Both tools now share one rule implementation, and this site passed it with slack',
  15: 'position history: moved 4.39 m after the vineyards family re-placed its barrels onto the original site (-1.89 m); that is the second time this row has lost its berth to that family, which is exactly why rule 4 re-audits every sibling table on every rebase instead of trusting a one-time check',
};
const signed = (v) => (v >= 0 ? '+' : '') + v;

let src = readFileSync(FILE, 'utf8');
const rowRe = /(\{ url: '([^']+)', x: -?[\d.]+, z: -?[\d.]+, rotY: -?[\d.]+, y: 'ground', minTier: '\w+',\n\s*tag: )'([^']*)'( \},?)/g;
let i = 0, changed = 0;
src = src.replace(rowRe, (whole, head, url, oldTag, tail) => {
  i++;
  const r = A.rows[i - 1];
  if (!r || r.url !== url) throw new Error(`audit row ${i} is ${r && r.url} but the file row is ${url} - refusing to retag out of order`);
  const intent = oldTag.split(' — ')[0].trim();
  const meas = `CLR ${signed(r.road)} m at every corner of the measured footprint box (limiting road ${r.roadWho}), `
    + `REL ${r.relief}/${r.lim} m on live ctx.y, structure lift ${r.lift} m, water ${signed(r.water)} m, `
    + `occupancy ${signed(r.occ)} m (${r.occWho}), sibling gap ${signed(r.sib)} m (${r.sibWho}), y ${r.y}`;
  const parts = [intent, meas];
  if (NOTES[i]) parts.push(NOTES[i]);
  changed++;
  return head + "'" + parts.join(' — ') + "'" + tail;
});
if (i !== A.rows.length) throw new Error(`retagged ${i} rows but the audit has ${A.rows.length}`);
writeFileSync(FILE, src);
console.log(`retagged ${i} rows from audit.json (worst road ${signed(A.worstRoad)} m past the bar, water ${signed(A.worstWater)} m, occupancy ${signed(A.worstOcc)} m, sibling gap ${signed(A.worstSib)} m, live relief ${A.worstRelief} m, failures ${A.failures})`);
