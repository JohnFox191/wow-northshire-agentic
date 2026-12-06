/**
 * probe_entry.ts — the single import seam for this directory's CPU-only audits.
 *
 * It re-exports the REAL world math and tables from THIS worktree (the vineyards lane's
 * twin file points at its own worktree by absolute path; mine points at my own, so the
 * numbers below are the ones my branch ships). Nothing is reimplemented here.
 */
export { groundHeight, riverDist, riverHalf, nearestRoadInfo } from '../../../../src/world/Terrain';
export { ROADS, LANDMARKS, OBJECTIVE_POINTS } from '../../../../src/data/layout';
export { SPAWNS, MOB_STATS } from '../../../../src/data/spawns';
