/**
 * Every marker the two map surfaces hang off live game state:
 *   · objectiveTargets() — active quest objectives resolved to world points (THE single
 *     source; Minimap re-exports it so nothing grows a second copy),
 *   · questPins() — the gold `!` / gold `?` / silver `?` over quest NPCs,
 *   · servicePins() — vendor + trainer glyphs, hidden until tracking is on,
 *   · the arrow-to-objective ring marker both the disc and the zone map draw.
 */
import { OBJECTIVE_POINTS, LANDMARKS } from '../../data/layout';
import { RT } from '../Runtime';

export interface ObjectiveTarget { x: number; z: number; label: string }

/** Resolves active quest objectives to world points for the map arrows. */
export function objectiveTargets(): ObjectiveTarget[] {
  const out: ObjectiveTarget[] = [];
  const seen = new Set<string>();
  const push = (x: number, z: number, label: string): void => {
    const k = `${Math.round(x)},${Math.round(z)}`;
    if (seen.has(k)) return;
    seen.add(k);
    out.push({ x, z, label });
  };
  const quests = RT.quests;
  if (!quests) return out;
  for (const t of quests.activeList()) {
    const def = quests.def(t.internal);
    if (!def) continue;
    for (const o of def.objectives) {
      if (o.counter.startsWith('kill:kobold_vermin')) push(OBJECTIVE_POINTS.koboldVermin.x, OBJECTIVE_POINTS.koboldVermin.z, def.title);
      else if (o.counter.startsWith('kill:kobold_worker') || o.counter.startsWith('kill:kobold_laborer')) push(OBJECTIVE_POINTS.echoRidge.x, OBJECTIVE_POINTS.echoRidge.z, def.title);
      else if (o.counter.startsWith('loot:tough_wolf_meat')) push(OBJECTIVE_POINTS.wolves.x, OBJECTIVE_POINTS.wolves.z, def.title);
      else if (o.counter.startsWith('loot:red_burlap_bandana')) push(OBJECTIVE_POINTS.defias.x, OBJECTIVE_POINTS.defias.z, def.title);
      else if (o.counter.startsWith('loot:garricks_head')) push(OBJECTIVE_POINTS.garrick.x, OBJECTIVE_POINTS.garrick.z, def.title);
      else if (o.counter.startsWith('loot:millys_harvest')) push(OBJECTIVE_POINTS.vineyardCrates.x, OBJECTIVE_POINTS.vineyardCrates.z, def.title);
      else if (o.counter.startsWith('deliver:')) { const n = RT.npc?.byId('neals'); if (n) push(n.pos.x, n.pos.z, def.title); }
      else if (o.counter.startsWith('travel:south_gate')) push(LANDMARKS.southGate.x, LANDMARKS.southGate.z, def.title);
      else if (o.counter.startsWith('interact:')) {
        const id = o.counter.split(':')[1];
        const n = RT.npc?.byId(id);
        if (n) push(n.pos.x, n.pos.z, def.title);
      }
    }
  }
  return out;
}

export type PinKind = 'offer' | 'ready' | 'progress';

export interface QuestPin { x: number; z: number; kind: PinKind }

/** The `!`/`?` set, straight off QuestSystem's marker list (same list the nameplates use). */
export function questPins(): QuestPin[] {
  const out: QuestPin[] = [];
  for (const mk of RT.quests?.markerList() ?? []) {
    const n = RT.npc?.byId(mk.npcId);
    if (!n) continue;
    out.push({
      x: n.pos.x, z: n.pos.z,
      kind: mk.kind === 'offer' ? 'offer' : mk.ready ? 'ready' : 'progress',
    });
  }
  return out;
}

export interface ServicePin { x: number; z: number; kind: 'vendor' | 'trainer' }

/** Vendors and class trainers — Classic keeps these behind the tracking buttons. */
export function servicePins(): ServicePin[] {
  const out: ServicePin[] = [];
  for (const n of RT.npc?.npcs ?? []) {
    const role = n.def.role;
    if (role === 'vendor') out.push({ x: n.pos.x, z: n.pos.z, kind: 'vendor' });
    else if (role.startsWith('trainer_')) out.push({ x: n.pos.x, z: n.pos.z, kind: 'trainer' });
  }
  return out;
}

/**
 * Classic's ring arrow: a chevron pinned to the edge of the disc/map pointing at an
 * objective, blue-grey face on a gold casing.
 */
export function paintRingArrow(g: CanvasRenderingContext2D, x: number, y: number, angle: number, scale = 1): void {
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  g.scale(scale, scale);
  g.lineJoin = 'round';
  g.beginPath(); g.moveTo(5.4, 0); g.lineTo(-4.6, -5.2); g.lineTo(-4.6, 5.2); g.closePath();
  g.fillStyle = '#8fc4e8';
  g.strokeStyle = '#c9a13c';
  g.lineWidth = 1.4;
  g.fill();
  g.stroke();
  g.restore();
}
