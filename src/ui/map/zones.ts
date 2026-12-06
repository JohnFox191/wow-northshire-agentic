/**
 * Named sub-areas of Northshire Valley. ONE list feeds both the minimap zone banner and
 * the big-map lettering, so the banner text and the map labels can never disagree.
 * Coordinates come from data/layout.ts only.
 */
import { ABBEY, LANDMARKS } from '../../data/layout';

/** [label, x, z, radius] in world metres — banner picks the tightest ring containing you. */
export const ZONES: [string, number, number, number][] = (() => {
  const L = LANDMARKS;
  return [
    ['Northshire Abbey', ABBEY.center.x, ABBEY.center.z - 4, 26],
    ['The Abbey Courtyard', ABBEY.plaza.x, ABBEY.plaza.z, 17],
    ['Echo Ridge', L.mineEntrance.x, L.mineEntrance.z, 34],
    ['Northshire Vineyards', L.vineyard.x, L.vineyard.z, 34],
    ["Garrick's Shack", L.garrickShack.x, L.garrickShack.z, 15],
    ['The Northshire River', 0, 4, 13],
    ['Westbrook Farmstead', L.farmPlots.x, L.farmPlots.z, 24],
    ['The Eastvale Border', L.eastBlockade.x, L.eastBlockade.z, 20],
    ['The South Gate', L.southGate.x, L.southGate.z, 20],
  ];
})();

/** Classic shows the most specific area you are standing in, lowercase-lead style. */
export function zoneName(x: number, z: number): string {
  let best = 'Elwynn forest', bd = 30;
  for (const [name, px, pz, r] of ZONES) {
    const d = Math.hypot(x - px, z - pz);
    if (d < r && d < bd) { bd = d; best = name; }
  }
  return best;
}

/** A lettered place on the zone map. `prio` is the drop order: lowest is kept first. */
export interface MapLabel {
  text: string;
  x: number; z: number;
  prio: number;
  /** cap height in map-pixels at the default view (scaled by zoom by the caller) */
  size: number;
  /** radians of baseline rotation (the river label follows the water) */
  angle?: number;
  /** true = the name of a settlement drawn larger than a field note */
  major?: boolean;
}

/**
 * Classic-style lettering anchors, all derived from the layout bible. Sizes are relative
 * (a major hold is ~1.6× a field note); `prio` decides who wins a collision. The anchors
 * are deliberately spread across different bands of the valley: at 1 px = 0.71 m a name is
 * ~90 m wide, so two names on the same row would elide each other.
 */
export const MAP_LABELS: MapLabel[] = (() => {
  const L = LANDMARKS;
  return [
    // The abbey name sits just outside its north wall: dead-centre on the courtyard it loses
    // every declutter contest to the quest glyphs that live there.
    { text: 'Northshire Abbey', x: -10, z: 82, prio: 0, size: 1.26, major: true },
    { text: 'Echo Ridge', x: L.mineEntrance.x, z: L.mineEntrance.z - 21, prio: 1, size: 1.24, major: true },
    { text: 'Northshire Vineyards', x: L.vineyard.x - 4, z: L.vineyard.z + 26, prio: 2, size: 1.04, major: true },
    { text: 'Westbrook Farmstead', x: L.farmPlots.x - 2, z: L.farmPlots.z + 22, prio: 3, size: 1.02, major: true },
    { text: 'Echo Ridge Mine', x: L.mineEntrance.x + 16, z: L.mineEntrance.z + 2, prio: 5, size: 0.84 },
    { text: 'The South Gate', x: L.southGate.x, z: L.southGate.z + 15, prio: 6, size: 0.98, major: true },
    { text: "Garrick's Shack", x: L.garrickShack.x + 2, z: L.garrickShack.z + 4, prio: 7, size: 0.9 },
    { text: 'The Eastvale Border', x: L.eastBlockade.x - 2, z: L.eastBlockade.z - 14, prio: 8, size: 0.96 },
    { text: 'The Northshire River', x: 27, z: -46, prio: 9, size: 0.8, angle: 1.5 },
    { text: 'The Westbrook Road', x: L.wRoad.x + 12, z: L.wRoad.z - 13, prio: 10, size: 0.84 },
    { text: 'Kobold Camps', x: L.koboldCampA.x - 4, z: L.koboldCampA.z + 16, prio: 11, size: 0.8 },
  ];
})();
