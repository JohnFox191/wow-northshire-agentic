/**
 * PlayerAvatar — the Level-1 human warrior (male body type: red tunic, brown boots and
 * belt, short dark hair, hammer in hand) plus the third-person spring camera.
 *
 * The body is a dozen flat-shaded parts parented at their joints, so the whole animation
 * set is just rotations: breath bob when idle, a leg swing walking cycle, a lean when
 * running, an overarm hammer swing on attack, and a collapse on death. No skins, no
 * morph targets — Classic's own trick at a fraction of the cost.
 */
import * as THREE from 'three';
import type { Game, System } from '../state/types';
import { PAL } from '../data/palette';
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
  private buildBody(): void {
    const L = (color: number, flat = true) => new THREE.MeshLambertMaterial({ color, flatShading: flat });
    const tunic = L(PAL.militiaRed), tunicDark = L(0x6d2626), skin = L(PAL.skin);
    const boot = L(PAL.woodDark), belt = L(0x3a2a18), hair = L(0x2a1d12);
    const mk = (g: THREE.BufferGeometry, m: THREE.Material, p: [number, number, number]): THREE.Mesh => {
      const mesh = new THREE.Mesh(g, m);
      mesh.position.set(p[0], p[1], p[2]);
      this.parts.push(mesh);
      return mesh;
    };
    const box = (w: number, h: number, d: number, m: THREE.Material, p: [number, number, number]) => mk(new THREE.BoxGeometry(w, h, d), m, p);
    const cyl = (rt: number, rb: number, h: number, seg: number, m: THREE.Material, p: [number, number, number]) => mk(new THREE.CylinderGeometry(rt, rb, h, seg), m, p);

    const root = this.object3d;
    root.name = 'player';

    // ---- legs: pivot at the hip
    const legOf = (sx: number): { g: THREE.Group; mesh: THREE.Mesh } => {
      const grp = new THREE.Group();
      grp.position.set(sx * 0.17, 0.86, 0);
      const thigh = cyl(0.13, 0.15, 0.52, 6, tunicDark, [0, -0.26, 0]);
      const shin = cyl(0.11, 0.12, 0.42, 6, boot, [0, -0.72, 0.01]);
      const foot = box(0.24, 0.14, 0.4, boot, [0, -0.96, 0.09]);
      grp.add(thigh, shin, foot);
      root.add(grp);
      return { g: grp, mesh: thigh };
    };
    const legL = legOf(-1), legR = legOf(1);

    // ---- torso + hips
    const torso = new THREE.Group();
    torso.position.set(0, 0.86, 0);
    root.add(torso);
    torso.add(box(0.52, 0.3, 0.32, belt, [0, 0.06, 0]));           // belt
    torso.add(box(0.56, 0.62, 0.34, tunic, [0, 0.52, 0]));          // chest
    torso.add(box(0.6, 0.16, 0.36, tunicDark, [0, 0.84, 0]));       // shoulder yoke
    torso.add(box(0.2, 0.5, 0.06, L(PAL.goldTrim), [0, 0.5, 0.19])); // tunic device
    const head = new THREE.Group();
    head.position.set(0, 0.95, 0);
    torso.add(head);
    head.add(box(0.14, 0.14, 0.14, skin, [0, 0.02, 0]));            // neck
    head.add(box(0.34, 0.36, 0.32, skin, [0, 0.27, 0]));            // face
    head.add(box(0.37, 0.16, 0.35, hair, [0, 0.44, -0.01]));         // short dark hair
    head.add(box(0.38, 0.1, 0.1, hair, [0, 0.4, -0.16]));
    head.add(box(0.1, 0.07, 0.06, L(0x241a12), [0.08, 0.28, 0.17])); // eyes
    head.add(box(0.1, 0.07, 0.06, L(0x241a12), [-0.08, 0.28, 0.17]));
    head.add(box(0.14, 0.05, 0.06, skin, [0, 0.2, 0.18]));           // nose/mouth block

    // ---- arms: pivot at the shoulder
    const armOf = (sx: number): THREE.Group => {
      const grp = new THREE.Group();
      grp.position.set(sx * 0.34, 0.78, 0);
      grp.add(cyl(0.11, 0.1, 0.44, 6, tunic, [0, -0.22, 0]));
      grp.add(cyl(0.09, 0.085, 0.38, 6, skin, [0, -0.62, 0]));
      grp.add(box(0.16, 0.16, 0.18, skin, [0, -0.85, 0.01]));        // gauntlet/fist
      torso.add(grp);
      return grp;
    };
    const armL = armOf(-1);
    const armR = armOf(1);

    // ---- war hammer in the right hand ( haft + head + steel collar )
    const hammer = new THREE.Group();
    hammer.position.set(0, -0.86, 0.04);
    armR.add(hammer);
    const haft = cyl(0.045, 0.05, 1.05, 6, L(PAL.bark), [0, 0.1, 0]);
    const head1 = box(0.3, 0.26, 0.26, L(PAL.stoneMid), [0, 0.62, 0]);
    const head2 = box(0.34, 0.2, 0.2, L(PAL.stoneLight), [0, 0.62, 0]);
    hammer.add(haft, head1, head2);

    // ---- cape from the shoulders (two tapered panels, animated by speed)
    const capeGeo = new THREE.PlaneGeometry(0.62, 1.1, 3, 5);
    const capeMat = new THREE.MeshLambertMaterial({ color: 0x8d2f2f, side: THREE.DoubleSide });
    const cape = new THREE.Mesh(capeGeo, capeMat);
    cape.position.set(0, 0.5, -0.2);
    cape.rotation.x = 0.1;
    torso.add(cape);

    this.rig = { root, torso, head, armL, armR, legL: legL.g, legR: legR.g, cape, hammer };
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
    this.camLook.lerp(new THREE.Vector3(this.position.x, this.position.y + EYE, this.position.z), 1 - Math.pow(0.0009, dt));
    game.camera.position.copy(this.camPos);
    game.camera.lookAt(this.camLook);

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

    // idle: breathing; walk/run: leg scissor + arm counter-swing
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
    const bob = walking ? Math.abs(Math.sin(cyc)) * 0.055 * runF : Math.sin(t * 1.5) * 0.016;
    r.torso.position.y = 0.86 + bob;
    r.torso.rotation.x = walking ? 0.12 * runF : Math.sin(t * 1.5) * 0.02;
    r.torso.rotation.z = walking ? Math.sin(cyc) * 0.05 : 0;
    r.head.rotation.x = -0.06 - (walking ? 0.05 : 0) + Math.sin(t * 0.7) * 0.03;
    r.head.rotation.y = walking ? Math.sin(cyc * 0.5) * 0.06 : Math.sin(t * 0.45) * 0.18;

    // arms: left swings with the legs, right holds the hammer out
    const armSwingL = walking ? -Math.sin(cyc) * 0.55 * runF : Math.sin(t * 1.4) * 0.04;
    r.armL.rotation.x = armSwingL;
    let armR = walking ? Math.sin(cyc) * 0.5 * runF : -0.16 + Math.sin(t * 1.2) * 0.03;
    let hammerRoll = 0;
    if (this.attackT >= 0) {
      const a = Math.min(1, this.attackT / 0.5);
      // wind up over the shoulder, then a fast overarm strike
      const swing = a < 0.32 ? -2.4 * (a / 0.32) : -2.4 + 3.9 * ((a - 0.32) / 0.68);
      armR = swing;
      hammerRoll = a < 0.32 ? -0.6 * (a / 0.32) : -0.6 + 1.5 * ((a - 0.32) / 0.68);
      r.torso.rotation.y = a < 0.32 ? -0.32 * (a / 0.32) : -0.32 + 0.62 * ((a - 0.32) / 0.68);
      r.torso.rotation.x = 0.1 + (a > 0.5 ? 0.28 : 0);
      this.attackT += dt;
      if (this.attackT > 0.5) { this.attackT = -1; r.torso.rotation.y = 0; }
    } else {
      r.torso.rotation.y *= 1 - Math.min(1, dt * 8);
    }
    r.armR.rotation.x = armR;
    r.hammer.rotation.z = hammerRoll;
    r.armL.rotation.z = -0.12;
    r.armR.rotation.z = 0.12;

    // cape streams with speed, settles when still
    const cap = r.cape.geometry.getAttribute('position') as THREE.BufferAttribute;
    const flow = this.moving ? (this.animState === 'run' ? 0.36 : 0.2) : 0.06;
    for (let i = 0; i < cap.count; i++) {
      const y = cap.getY(i);
      const down = (0.55 - y) / 1.1;             // 0 at the shoulders, 1 at the hem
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
