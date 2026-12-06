import { groundHeight } from './probe_entry';
const S = { x: 112, z: 60 };
const f = (n: number) => n.toFixed(2).padStart(5);
console.log('ground grid over the door apron plan (rows = world x, cols = world z)');
const zs = [57.4, 58.0, 58.95, 59.6, 60.24, 60.9, 61.48, 62.2, 62.75];
console.log('x\\z   ' + zs.map((z) => f(z)).join(''));
for (let x = 110.6; x <= 113.2; x += 0.25) {
  console.log(f(x) + '  ' + zs.map((z) => f(groundHeight(x, z))).join(''));
}
