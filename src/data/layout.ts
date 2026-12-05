import type { Vec2 } from '../state/types';

/**
 * THE COORDINATE BIBLE — derived from docs/LORE_AND_REFERENCES.md §2 (official valley map +
 * wiki zone coords), compressed to Classic's tiny play space: everything gameplay-relevant
 * within ~160 m of the Abbey steps (lore: "total walking ≤ 250 m in every direction").
 * Metres. Origin (0,0) = Abbey centre. +X = east, +Z = south, facing 0 rad = south (+Z).
 * OWNED BY ORCHESTRATOR — both implementer tracks read, never edit.
 */

export const VALLEY = {
  /** terrain extent (metres, square) */
  extent: 400,
  /** ridge wall ring radius (bowl rim) */
  rim: { w: -165, e: 150, n: -150, s: 135 },
  bounds: { minX: -190, maxX: 185, minZ: -175, maxZ: 200 },
} as const;

export const ABBEY = {
  center: v(0, 0),
  naveLength: 40, naveWidth: 14, naveHeight: 11,
  transeptWidth: 30,
  tower: v(0, -2), towerHeight: 25,
  northDoor: v(0, -14),
  gate: v(0, 28),           // wooden post-rail gateway, Willem stands here
  plaza: v(0, 20),          // cobble
  bellTowerBase: v(4, -4),  // exterior stair landing where Neals' turn-in happens
  graveyard: v(12, 13),
} as const;

export const LANDMARKS = {
  /** Player spawn: cobble road SW of gate, facing Abbey (yaw = π faces north). */
  spawn: { pos: v(-12, 52), yaw: Math.PI } as { pos: Vec2; yaw: number },
  eagan: v(-12, -26),            // N side of abbey, pelt rack
  millyWagon: v(20, -18),        // NE near horse pickets
  vendorsW: v(-16, 6),           // W courtyard wagon row (Dermot/Janos/Godric/Danil)
  llanePorch: v(10, -6),         // hall-of-arms porch (E wing)
  falkhaan: v(-34, 74),          // rest bench on S road
  riverBridgeE: v(40, -6),       // stone arch, E road over river
  eastBlockade: v(118, -6),      // felled logs — Eastvale road closed
  vineyard: v(78, 52),           // 5 trellis rows + red barn (SE, across river)
  garrickShack: v(112, 60),      // ramshackle hut E of vineyards
  mineEntrance: v(8, -95),       // Echo Ridge Mine timbered portal
  mineInterior: v(8, -125),
  koboldCampA: v(-14, -72),
  koboldCampB: v(30, -78),
  wolfSpot1: v(-44, -55),
  wolfSpot2: v(38, -42),
  farmPlots: v(-72, 42),
  wRoad: v(-130, 30),            // toward Westbrook Garrison (distant tower prop at -200,55)
  sRoadSouthBridge: v(16, 86),   // river crossing on the Goldshire road
  southGate: v(2, 104),          // guarded pass gate → Report to Goldshire trigger
  westbrookTower: v(-205, 55),   // silhouette prop outside the west wall
} as const;

/** Northshire River polyline (x,z metres), N→S; width tapers 10→12 m. */
export const RIVER_PATH: ReadonlyArray<readonly [number, number]> = [
  [30, -140], [33, -110], [36, -75], [40, -40], [42, -12], [45, 18], [50, 44],
  [44, 66], [30, 80], [16, 90], [8, 120], [6, 160],
];
export const RIVER_WIDTH = 9;
export const WATERFALL = v(31, -128);

/** Cobble/dirt road splines for terrain painting + prop placement (main visual roads). */
export const ROADS: { name: string; pts: ReadonlyArray<readonly [number, number]>; width: number; cobble: boolean }[] = [
  { name: 'mainS', pts: [[0, 28], [0, 48], [-2, 64], [4, 78], [14, 86], [2, 104], [0, 130]], width: 7, cobble: true },
  { name: 'abbeyPlaza', pts: [[-8, 22], [0, 24], [8, 22]], width: 16, cobble: true },
  { name: 'east', pts: [[6, 10], [22, 4], [40, -6], [70, -6], [118, -6]], width: 6, cobble: false },
  { name: 'farmW', pts: [[-8, 24], [-30, 30], [-58, 38], [-72, 42], [-100, 36], [-130, 30]], width: 5, cobble: false },
  { name: 'mineN', pts: [[0, -14], [-2, -36], [2, -58], [8, -90]], width: 5, cobble: false },
  { name: 'vineyard', pts: [[50, 44], [64, 48], [78, 52], [96, 56], [112, 60]], width: 5, cobble: false },
];

/** Quest objective ping positions for tracker arrows. */
export const OBJECTIVE_POINTS = {
  koboldVermin: v(2, -50),
  echoRidge: v(8, -95),
  wolves: v(-30, -48),
  defias: v(70, 46),
  garrick: v(112, 60),
  vineyardCrates: v(78, 52),
  nealsStair: v(4, -4),
  goldshireGate: v(2, 104),
} as const;

function v(x: number, z: number): Vec2 { return { x, z }; }
