/**
 * glb_hull.cjs — reads the POSITION accessor bounds + per-material mesh bounds out of a
 * shipped .glb, so the audits quote the asset's real hull (roof overhangs and roofline
 * included) rather than a remembered rectangle.
 *   node tools/glbfacts.cjs <file.glb>
 */
const fs = require('fs');

const file = process.argv[2];
if (!file) { console.error('usage: node glbfacts.cjs <file.glb>'); process.exit(2); }
const buf = fs.readFileSync(file);
if (buf.toString('ascii', 0, 4) !== 'glTF') { console.error('not a glb'); process.exit(2); }
const jsonLen = buf.readUInt32LE(12);
const json = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen));
let binOff = 20 + jsonLen + 8;
const bin = buf.slice(binOff, binOff + buf.readUInt32LE(binOff - 8));

const accBounds = (i) => {
  const a = json.accessors[i];
  return { min: a.min, max: a.max, count: a.count, type: a.type, comp: a.componentType };
};
const out = [];
for (const mesh of json.meshes || []) {
  for (const prim of mesh.primitives || []) {
    const p = accBounds(prim.attributes.POSITION);
    out.push({ mesh: mesh.name, mat: prim.material, min: p.min, max: p.max, count: p.count });
  }
}
const whole = { x: [Infinity, -Infinity], y: [Infinity, -Infinity], z: [Infinity, -Infinity] };
let tris = 0;
for (const o of out) {
  if (!o.min) continue;
  tris += o.count / 3;
  for (const ax of ['x', 'y', 'z']) {
    const i = { x: 0, y: 1, z: 2 }[ax];
    whole[ax][0] = Math.min(whole[ax][0], o.min[i]);
    whole[ax][1] = Math.max(whole[ax][1], o.max[i]);
  }
}
console.log(file);
console.log(`materials/meshes: ${(json.materials || []).length} mats, ${(json.meshes || []).length} meshes, ${out.length} primitives, ${tris.toFixed(0)} triangles`);
console.log(`bounds  X ${whole.x[0].toFixed(3)} .. ${whole.x[1].toFixed(3)} (w ${(whole.x[1] - whole.x[0]).toFixed(3)})`);
console.log(`        Y ${whole.y[0].toFixed(3)} .. ${whole.y[1].toFixed(3)} (h ${(whole.y[1] - whole.y[0]).toFixed(3)})`);
console.log(`        Z ${whole.z[0].toFixed(3)} .. ${whole.z[1].toFixed(3)} (d ${(whole.z[1] - whole.z[0]).toFixed(3)})`);
console.log('per-primitive (name | material | xmin..xmax | ymin..ymax | zmin..zmax):');
for (const o of out) {
  if (!o.min) { console.log('  (no position bounds)'); continue; }
  const m = json.materials[o.mat];
  const c = m && m.pbrMetallicRoughness && m.pbrMetallicRoughness.baseColorFactor
    ? '#' + m.pbrMetallicRoughness.baseColorFactor.slice(0, 3).map((v) => Math.round(255 * v).toString(16).padStart(2, '0')).join('') : '';
  console.log(`  ${(o.mesh || '?').padEnd(22)} ${(m ? m.name : '?').padEnd(16)}${c.padEnd(8)} `
    + `X ${o.min[0].toFixed(2)}..${o.max[0].toFixed(2)}  Y ${o.min[1].toFixed(2)}..${o.max[1].toFixed(2)}  Z ${o.min[2].toFixed(2)}..${o.max[2].toFixed(2)}`);
}
