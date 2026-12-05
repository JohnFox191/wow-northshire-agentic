import * as THREE from 'three';
import type { Game, System } from '../state/types';
import { LANDMARKS } from '../data/layout';

/**
 * STUB (implementer 3a implements fully): third-person warrior avatar + follow camera.
 * Public API (frozen): position, yaw, moving, animState.
 */
export class PlayerAvatar implements System {
  name = 'player';
  game!: Game;
  position = new THREE.Vector3(LANDMARKS.spawn.pos.x, 0, LANDMARKS.spawn.pos.z);
  yaw = LANDMARKS.spawn.yaw;
  moving = false;
  animState: 'idle' | 'walk' | 'run' | 'attack' | 'dead' = 'idle';
  object3d = new THREE.Group();

  private camYaw = LANDMARKS.spawn.yaw;
  private camPitch = 0.26;
  private camDist = 6.5;

  init(game: Game): void {
    this.game = game;
    game.scene.add(this.object3d);
    // placeholder body (3a: low-poly warrior w/ parts animation)
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.45, 1.0, 3, 8), new THREE.MeshLambertMaterial({ color: 0x8c2f2f }));
    body.position.y = 1.0;
    this.object3d.add(body);
  }

  update(dt: number, _now: number): void {
    const { game } = this;
    const inp = game.input;
    // stub movement: WASD relative to camera yaw
    const m = new THREE.Vector3();
    if (inp.isDown('KeyW')) m.z += 1;
    if (inp.isDown('KeyS')) m.z -= 1;
    if (inp.isDown('KeyA')) m.x -= 1;
    if (inp.isDown('KeyD')) m.x += 1;
    this.moving = m.lengthSq() > 0;
    if (this.moving && game.world) {
      m.normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), this.camYaw);
      const speed = inp.isDown('ShiftLeft') || inp.isDown('ShiftRight') ? 9 : 6;
      const next = this.position.clone().addScaledVector(m, speed * dt);
      if (game.world.isWalkable(next.x, next.z)) this.position.copy(next);
      this.yaw = Math.atan2(m.x, m.z);
      this.position.y = game.world.heightAt(this.position.x, this.position.z);
    }
    this.object3d.position.copy(this.position);
    this.object3d.rotation.y = this.yaw;

    // camera: RMB orbit + wheel zoom (3a replaces with spring-cam + collision)
    const d = inp.consumeMouseDelta();
    if (inp.rmbHeld) {
      this.camYaw -= d.dx * 0.0035;
      this.camPitch = THREE.MathUtils.clamp(this.camPitch + d.dy * 0.0025, 0.02, 1.1);
    }
    this.camDist = THREE.MathUtils.clamp(this.camDist + inp.consumeWheel() * 0.004, 3, 12);
    const cp = Math.cos(this.camPitch), sp = Math.sin(this.camPitch);
    const off = new THREE.Vector3(
      -Math.sin(this.camYaw) * this.camDist * cp,
      this.camDist * sp + 0.6,
      -Math.cos(this.camYaw) * this.camDist * cp,
    );
    const camPos = this.position.clone().add(off);
    if (game.world) camPos.y = Math.max(camPos.y, game.world.heightAt(camPos.x, camPos.z) + 0.6);
    game.camera.position.lerp(camPos, 1 - Math.pow(0.0001, dt));
    game.camera.lookAt(this.position.clone().add(new THREE.Vector3(0, 1.4, 0)));

    game.bus.emit('player.moved', { pos: this.position, yaw: this.yaw, moving: this.moving });
  }
}
