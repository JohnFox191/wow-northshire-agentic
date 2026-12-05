/**
 * PlayerAvatar — the Level-1 Northshire militia volunteer (Stormwind blue-and-gold tabard,
 * mail shoulders, leather bracers/boots, war hammer) plus the third-person spring camera.
 *
 * The body itself is built by `builders/Human.buildHero()` — the same merged, vertex-coloured,
 * chamfered-box house style as the kobolds and wolves (8 draw calls, one hero-local material),
 * which is what closed director finding B10 ("crude flat-red blocky figure"). The body is a
 * handful of parts parented at their joints, so the whole animation set is still just
 * rotations: a breathing/weapon-hold idle, a leg swing walking cycle, a lean when running, a
 * wind-up-and-strike hammer swing, and a collapse on death. No skins, no morph targets.
 */
import * as THREE from 'three';
import type { Game, System } from '../state/types';
import { buildHero, HERO_HIP_Y } from './builders/Human';
import { LANDMARKS } from '../data/layout';

type Anim = 'idle' | 'walk' | 'run' | 'attack' | 'dead';

const WALK_SPEED = 5.2;
const RUN_SPEED = 9.0;
const EYE = 1.55;

export class PlayerAvatar implements System {
  name = 'player';
  game!: Game;
  position = new THREE.Vector3(LANDMARKS.spawn.pos.x, 0, LANDMARKS.spawn.pos.z);
  yaw = LANDMARKS.spawn.yaw;
  moving = false;
  /** true while standing/wading in the river (D2) — 3B/VFX may read this for splashes */
  wading = false;
  animState: Anim = 'idle';
  object3d = new THREE.Group();

  // camera state (spring-damped)
  private camYaw = LANDMARKS.spawn.yaw;
  private camPitch = 0.2;
  private camDist = 7.4;
  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private velY = 0;
  private grounded = true;
  private t = 0;
  private attackT = -1;
  private deathT = -1;

  private rig!: {
    root: THREE.Group; torso: THREE.Group; head: THREE.Group;
    armL: THREE.Group; armR: THREE.Group; legL: THREE.Group; legR: THREE.Group;
    cape: THREE.Mesh; hammer: THREE.Group;
  };
  private parts: THREE.Mesh[] = [];

  init(game: Game): void {
    this.game = game;
    this.position.y = game.world ? game.world.heightAt(this.position.x, this.position.z) : 0;
    this.buildBody();
    game.scene.add(this.object3d);
    this.object3d.position.copy(this.position);
    this.object3d.rotation.y = this.yaw;
    // start the camera on the hero framing: abbey tower centred over the player's head
    const cp = Math.cos(this.camPitch), sp = Math.sin(this.camPitch);
    this.camPos.set(
      this.position.x - Math.sin(this.camYaw) * this.camDist * cp,
      this.position.y + EYE + this.camDist * sp,
      this.position.z - Math.cos(this.camYaw) * this.camDist * cp
    );
    this.camLook.copy(this.position).add(new THREE.Vector3(0, EYE, 0));
    game.camera.position.copy(this.camPos);
    game.camera.lookAt(this.camLook);
  }

  // ---------------------------------------------------------------- body
  /**
   * B10: the hero comes out of `buildHero()` (Human.ts) — merged vertex-coloured chamfered
   * boxes with the Stormwind cloth ladder, not a stack of raw cube parts. This method only
   * wires the rig handles the animation contract needs.
   */
  private buildBody(): void {
    const hero = buildHero();
    hero.root.name = 'hero';
    this.object3d.name = 'player';
    this.object3d.add(hero.root);
    this.parts = hero.meshes;
    const r = hero;
    this.rig = {
      root: this.object3d, torso: r.torso, head: r.head,
      armL: r.armL, armR: r.armR, legL: r.legL, legR: r.legR, cape: r.cape, hammer: r.hammer,
    };
  }

  // ---------------------------------------------------------------- public anim hooks
  /** called by Combat when the warrior swings */
  playAttackAnim(): void { if (this.animState !== 'dead') this.attackT = 0; }

  /** 3B calls this on death-release: back to the spawn point, body restored */
  respawn(): void {
    this.deathT = -1;
    this.animState = 'idle';
    this.yaw = LANDMARKS.spawn.yaw;
    this.position.set(LANDMARKS.spawn.pos.x, 0, LANDMARKS.spawn.pos.z);
    if (this.game.world) this.position.y = this.game.world.heightAt(this.position.x, this.position.z);
    this.object3d.rotation.y = this.yaw;
    this.object3d.scale.setScalar(1);
    this.rig.root.rotation.set(0, this.yaw, 0);
    this.rig.root.position.copy(this.position);
    for (const m of this.parts) {
      const mat = m.material as THREE.MeshLambertMaterial;
      mat.opacity = 1; mat.transparent = false;
    }
    this.object3d.visible = true;
    // snap the camera behind the player so nothing flies across the screen
    this.camYaw = this.yaw;
  }

  // ---------------------------------------------------------------- obstruction fade (QA R3 §2 A)
  /**
   * Thin sign boards ("NORTHSHIRE" gate board, dressing waymarks) that sit BETWEEN the
   * follow camera and the player — or press right up against the camera — fade to a ghost
   * instead of filling the screen with blurry letters and hiding the person behind them.
   * Boards are discovered by shape (unlit, texture-mapped, wide/short/thin boxes = the
   * road-sign recipe), so no world-build file needed registering them; boards farther than
   * the player along the sight axis are never touched — you can still walk up and READ a
   * waymark. Opacity eases, so crossing a board reads as glass, not a pop.
   */
  private boards: Array<{ mat: THREE.Material; c: THREE.Vector3; op: number }> = [];
  private boardScansLeft = 4;
  private nextBoardScan = 0;   // first scan on the FIRST update — the abbey/dressing are built synchronously before systems run
  private boardTick = 0;

  private collectBoards(): void {
    const box = new THREE.Box3(); const sz = new THREE.Vector3();
    this.game.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!(m as unknown as { isMesh?: boolean }).isMesh) return;
      const mat = m.material as THREE.MeshBasicMaterial;
      if (!mat || !mat.isMeshBasicMaterial || !mat.map) return;   // unlit + textured only
      box.setFromObject(m); box.getSize(sz);
      if (sz.z > 0.4 || sz.x < 2.2 || sz.x > 4.2 || sz.y < 0.8 || sz.y > 2.1) return;
      if (this.boards.some((b) => b.mat === mat)) return;   // scans repeat; register once
      this.boards.push({ mat, c: box.getCenter(new THREE.Vector3()), op: 1 });
    });
  }

  private updateBoardFade(dt: number): void {
    if (this.boardScansLeft > 0 && this.t >= this.nextBoardScan) {
      this.boardScansLeft--; this.nextBoardScan = this.t + 3;
      this.collectBoards();
    }
    if (!this.boards.length) return;
    this.boardTick += dt;
    const rate = this.boardTick >= 0.1 ? this.boardTick : 0;
    if (!rate) return;
    this.boardTick = 0;
    const fwd = new THREE.Vector3(); this.game.camera.getWorldDirection(fwd);
    const eye = new THREE.Vector3(this.position.x, this.position.y + EYE, this.position.z);
    const eyeD = eye.distanceTo(this.game.camera.position);
    for (const b of this.boards) {
      const v = b.c.clone().sub(this.game.camera.position);
      const d = v.length();
      const cos = v.dot(fwd) / Math.max(d, 1e-4);
      const target = d < 2.3 || (cos > 0.965 && d < eyeD * 0.85) ? 0.08 : 1;
      b.op += (target - b.op) * Math.min(1, rate * 6);
      const mat = b.mat as THREE.MeshBasicMaterial;
      mat.opacity = b.op;
      mat.transparent = b.op < 0.985;
      mat.depthWrite = b.op > 0.6;
    }
  }

  // ---------------------------------------------------------------- per frame
  update(dt: number, now: number): void {
    const { game } = this;
    const inp = game.input;
    this.t = now;
    const dead = this.animState === 'dead';

    // ---------------- orientation from the camera, movement from WASD
    const d = inp.consumeMouseDelta();
    if (inp.rmbHeld) {
      this.camYaw -= d.dx * 0.0038;
      this.camPitch = THREE.MathUtils.clamp(this.camPitch + d.dy * 0.0026, 0.03, 1.15);
    } else if (d.dx !== 0) {
      this.camYaw -= d.dx * 0.0012; // light track-turn even without the button
    }
    this.camDist = THREE.MathUtils.clamp(this.camDist + inp.consumeWheel() * 0.0045, 3, 12);

    const m = new THREE.Vector3();
    if (!dead) {
      if (inp.isDown('KeyW') || inp.isDown('ArrowUp')) m.z += 1;
      if (inp.isDown('KeyS') || inp.isDown('ArrowDown')) m.z -= 1;
      if (inp.isDown('KeyA') || inp.isDown('ArrowLeft')) m.x -= 1;
      if (inp.isDown('KeyD') || inp.isDown('ArrowRight')) m.x += 1;
    }
    const sprint = inp.isDown('ShiftLeft') || inp.isDown('ShiftRight');
    const wantMove = m.lengthSq() > 0;
    this.moving = wantMove;
    if (!wantMove) this.wading = !!game.world && game.world.inRiver(this.position.x, this.position.z);
    if (wantMove) {
      m.normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), this.camYaw);
      let speed = sprint ? RUN_SPEED : WALK_SPEED;
      // D2: chest-deep water halves your stride — the river slows everyone, heroes included.
      const ahead = this.position.clone().addScaledVector(m, Math.max(speed * dt, 0.4));
      this.wading = !!game.world && game.world.inRiver(ahead.x, ahead.z);
      if (this.wading) speed *= 0.55;
      const next = this.position.clone().addScaledVector(m, speed * dt);
      // axis-separated probing so you slide along walls instead of sticking
      if (game.world) {
        if (game.world.isWalkable(next.x, this.position.z)) this.position.x = next.x;
        if (game.world.isWalkable(this.position.x, next.z)) this.position.z = next.z;
        this.yaw = Math.atan2(m.x, m.z);
      } else {
        this.position.copy(next);
        this.yaw = Math.atan2(m.x, m.z);
      }
    }

    // ---------------- gravity + ground snap
    const groundY = game.world ? game.world.heightAt(this.position.x, this.position.z) : 0;
    if (!dead && inp.pressed('Space') && this.grounded) { this.velY = 5.2; this.grounded = false; }
    this.velY -= 16 * dt;
    this.position.y += this.velY * dt;
    if (this.position.y <= groundY) { this.position.y = groundY; this.velY = 0; this.grounded = true; }
    else this.grounded = false;

    // ---------------- state
    if (!dead) {
      if (this.attackT >= 0) this.animState = 'attack';
      else if (wantMove) this.animState = sprint ? 'run' : 'walk';
      else this.animState = 'idle';
    }

    // ---------------- pose
    this.animate(dt);

    this.object3d.position.copy(this.position);
    this.object3d.rotation.y = this.yaw;

    // ---------------- spring camera
    // W1b: indoors the 7 m / 20-degree arm rams the low ceilings (the containment march then
    // crams the view against the player's back). The arm shortens + flattens inside rooms.
    const kind = game.world ? game.world.interiorKindAt(this.position.x, this.position.y + EYE, this.position.z) : 0;
    const camDist = kind === 2 ? 3.9 : kind === 1 ? 5.2 : this.camDist;
    const camPitch = kind === 2 ? Math.min(this.camPitch, 0.12) : kind === 1 ? Math.min(this.camPitch, 0.3) : this.camPitch;
    const cp = Math.cos(camPitch), sp = Math.sin(camPitch);
    const target = new THREE.Vector3(
      this.position.x - Math.sin(this.camYaw) * camDist * cp,
      this.position.y + EYE + 0.35 + camDist * sp,
      this.position.z - Math.cos(this.camYaw) * camDist * cp
    );
    if (game.world) {
      // W1b: pull the 7 m spring arm up when it would cross a building wall or the mine shell,
      // so interiors (nave, mine drift/chamber) stay visible instead of the camera popping out
      // through the hill or a wall. Outdoors this returns the plain anchor unchanged.
      const a = game.world.camAnchorFor(this.position.x, this.position.y, this.position.z, target.x, target.y, target.z);
      target.set(a.x, a.y, a.z);
      // never let the ground eat the camera
      const h = game.world.heightAt(target.x, target.z) + 0.55;
      if (target.y < h) target.y = h;
    }
    // critically damped follow (frame-rate independent)
    const k = 1 - Math.pow(0.0015, Math.max(0, dt));
    this.camPos.lerp(target, k);
    // QA R3 §2 (A): if a teleport or the damped lerp left the camera INSIDE a sign-board /
    // wall stop volume, walk it back along the arm to the first free point.
    if (game.world) {
      const esc = game.world.camEscape(this.camPos.x, this.camPos.y, this.camPos.z,
        this.position.x, this.position.y, this.position.z);
      this.camPos.set(esc.x, esc.y, esc.z);
    }
    this.camLook.lerp(new THREE.Vector3(this.position.x, this.position.y + EYE, this.position.z), 1 - Math.pow(0.0009, dt));
    game.camera.position.copy(this.camPos);
    game.camera.lookAt(this.camLook);
    this.updateBoardFade(dt);

    game.bus.emit('player.moved', { pos: this.position, yaw: this.yaw, moving: this.moving });
    void now;
  }

  /** mark the avatar dead (Combat calls this; the body collapses and fades) */
  die(): void {
    this.animState = 'dead';
    this.deathT = 0;
    this.moving = false;
  }

  // ---------------------------------------------------------------- pose machinery
  private animate(dt: number): void {
    const r = this.rig;
    if (!r) return;
    const t = this.t;
    const walking = this.animState === 'walk' || this.animState === 'run';
    const runF = this.animState === 'run' ? 1.55 : 1;
    const cyc = t * (this.animState === 'run' ? 9.4 : 6.4);
    // 0.21 Hz chest breath + a slow weight shift: the idle is never a frozen statue
    const breath = Math.sin(t * 1.35);

    // ---------------- legs: scissor on the move, a relaxed stance when still
    const legAmp = walking ? 0.62 * runF : 0.02;
    const legS = Math.sin(cyc) * legAmp;
    r.legL.rotation.x = legS;
    r.legR.rotation.x = -legS;
    if (walking) {
      r.legL.rotation.z = 0.04 * Math.sin(cyc);
      r.legR.rotation.z = -0.04 * Math.sin(cyc);
    } else {
      r.legL.rotation.z = 0.03;
      r.legR.rotation.z = -0.03;
    }

    // ---------------- torso: bob / breath, lean into the run, unwind through a swing
    const bob = walking ? Math.abs(Math.sin(cyc)) * 0.055 * runF : breath * 0.014;
    r.torso.position.y = HERO_HIP_Y + bob;
    r.torso.rotation.x = walking ? 0.12 * runF : 0.02 + breath * 0.02;
    r.torso.rotation.z = walking ? Math.sin(cyc) * 0.05 : breath * 0.012;
    let torsoYaw = 0, lunge = 0, headYaw = 0, armLExtra = 0;

    // ---------------- head: looks around when idle, sights the target when swinging
    r.head.rotation.x = -0.06 - (walking ? 0.05 : 0) + Math.sin(t * 0.7) * 0.03 + breath * 0.012;
    r.head.rotation.y = walking ? Math.sin(cyc * 0.5) * 0.06 : Math.sin(t * 0.45) * 0.18;

    // ---------------- arms: left counter-swings, right keeps a live weapon-hold
    r.armL.rotation.x = (walking ? -Math.sin(cyc) * 0.55 * runF : Math.sin(t * 1.4) * 0.04 - breath * 0.025) + armLExtra;
    let armR = walking ? Math.sin(cyc) * 0.5 * runF : -0.2 - breath * 0.04;
    let hammerRoll = 0;
    // the hammer head tips gently while he holds it at the ready
    let hammerPitch = -0.12 + Math.sin(t * 0.9) * 0.055;
    r.armL.rotation.z = -0.12 - breath * 0.02;
    r.armR.rotation.z = 0.12 + breath * 0.02;

    if (this.attackT >= 0) {
      // Three beats inside the 0.5 s window: coil over the shoulder, accelerate through
      // the strike, follow through. Eased so the impact frame is readable at 4 fps.
      const a = Math.min(1, this.attackT / 0.5);
      const W = 0.36, S = 0.64;
      if (a < W) {
        const u = a / W, e = 1 - (1 - u) * (1 - u);           // ease-out into the coil
        armR = -0.2 - 2.5 * e;
        hammerRoll = -0.95 * e;
        hammerPitch = -0.12 - 0.5 * e;
        torsoYaw = -0.44 * e;
        r.torso.rotation.x = 0.02 - 0.12 * e;
        lunge = -0.04 * e;
        armLExtra = -0.55 * e;
        headYaw = 0.16 * e;
        r.armR.rotation.z = 0.12 + 0.3 * e;
      } else if (a < S) {
        const u = (a - W) / (S - W), e = u * u;                // ease-in: it accelerates into the hit
        armR = -2.7 + 3.85 * e;
        hammerRoll = -0.95 + 1.75 * e;
        hammerPitch = -0.62 + 0.95 * e;
        torsoYaw = -0.44 + 0.74 * e;
        r.torso.rotation.x = -0.1 + 0.46 * e;
        lunge = -0.04 + 0.13 * e;
        armLExtra = -0.55 + 0.4 * e;
        headYaw = 0.16 - 0.28 * e;
        r.armR.rotation.z = 0.42 - 0.4 * e;
      } else {
        const e = (a - S) / (1 - S);                            // follow-through settles back
        armR = 1.15 - 0.85 * e;
        hammerRoll = 0.8 - 0.72 * e;
        hammerPitch = 0.33 - 0.45 * e;
        torsoYaw = 0.3 - 0.3 * e;
        r.torso.rotation.x = 0.36 - 0.34 * e;
        lunge = 0.09 * (1 - e);
        armLExtra = -0.15 * (1 - e);
        headYaw = -0.12 * (1 - e);
      }
      r.armL.rotation.x += armLExtra;
      r.head.rotation.y = headYaw;
      r.torso.rotation.y = torsoYaw;
      r.torso.position.z = lunge;
      this.attackT += dt;
      if (this.attackT > 0.5) { this.attackT = -1; r.torso.rotation.y = 0; r.torso.position.z = 0; }
    } else {
      r.torso.rotation.y *= 1 - Math.min(1, dt * 8);
      r.torso.position.z *= 1 - Math.min(1, dt * 8);
    }
    r.armR.rotation.x = armR;
    r.hammer.rotation.z = hammerRoll;
    r.hammer.rotation.x = hammerPitch;

    // ---------------- cloak streams with speed, settles when still
    const cap = r.cape.geometry.getAttribute('position') as THREE.BufferAttribute;
    const flow = this.moving ? (this.animState === 'run' ? 0.36 : 0.2) : 0.06;
    for (let i = 0; i < cap.count; i++) {
      const y = cap.getY(i);
      const down = (0.56 - y) / 0.92;                 // 0 at the shoulders, 1 at the hem
      cap.setZ(i, -down * flow - Math.sin(t * 6 + y * 5 + cap.getX(i) * 3) * 0.03 * down * (this.moving ? 1.6 : 0.5));
    }
    cap.needsUpdate = true;

    // death: fold to the ground and fade out
    if (this.animState === 'dead') {
      this.deathT = Math.max(0, this.deathT + dt);
      const f = Math.min(1, this.deathT / 1.1);
      r.torso.rotation.x = -1.45 * f;
      r.legL.rotation.x = 0.5 * f; r.legR.rotation.x = -0.35 * f;
      r.armL.rotation.x = 1.2 * f; r.armR.rotation.x = 1.5 * f;
      this.object3d.position.y = this.position.y - 0.35 * f;
      const fade = f > 0.55 ? 1 - (f - 0.55) / 0.45 : 1;
      for (const m of this.parts) {
        const mat = m.material as THREE.MeshLambertMaterial;
        if (fade < 1) { mat.transparent = true; mat.opacity = Math.max(0, fade); }
      }
      if (f >= 1) this.object3d.visible = false;
    }
  }
}
