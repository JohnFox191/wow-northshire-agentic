import * as THREE from 'three';
import type { Game, System, NpcHandle } from '../state/types';
import { NPCS } from '../data/npcs';

/**
 * STUB (implementer 3b implements fully): spawns NpcDefs as interactable humanoids with
 * idle anim, names, markers (!/?), dialogue hooks. Exposes npcs list for marker projection.
 */
export class NpcSystem implements System {
  name = 'npcs';
  game!: Game;  constructor(game: Game) { this.game = game; }

  npcs: NpcHandle[] = [];

  init(game: Game): void {
    this.game = game;
    for (const def of NPCS) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.45, 1.0, 3, 8), new THREE.MeshLambertMaterial({ color: 0x6e6a5f }));
      body.position.y = 1.0;
      g.add(body);
      g.position.set(def.pos.x, 0, def.pos.z);
      if (def.facing !== undefined) g.rotation.y = def.facing;
      game.scene.add(g);
      this.npcs.push({ id: def.id, def, pos: g.position.clone(), object3d: g });
    }
  }

  update(_dt: number, _now: number): void { /* 3b: idles, interactions, click selection */ }

  byId(id: string): NpcHandle | undefined { return this.npcs.find((n) => n.id === id); }
}
