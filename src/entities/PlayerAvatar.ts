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
    cape: THREE.Mesh; hammer: THREE.Group; shield: THREE.Object3D | null;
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
      shield: r.shield,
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
    if (!dead && inp.pressed('Space', 'avatar') && this.grounded) { this.velY = 5.2; this.grounded = false; }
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
    const camPitch = kind === 2 ? Math.min(this.camPitch, 0.12) : kind === 1 ? Math.min(this.camPitch, 0.3) : this.camPitch;
    const cp = Math.cos(camPitch), sp = Math.sin(camPitch);
    let camDist = kind === 2 ? 3.9 : kind === 1 ? 5.2 : this.camDist;
    // QA R3 mine threshold (fix-loot-quests evidence after_03): a FIXED interior arm parks
    // the camera outside the door it faces — 3.9 m at the drift mouth sat the eye on the
    // spoil apron behind the player, framed on porch timber, for the whole walk-in. Shorten
    // the arm to the interior's actual air along the arm direction so the camera always fits
    // inside the room the player stands in (open air and big rooms keep their normal arm).
    if (game.world && kind !== 0) {
      const lim = game.world.interiorArmLimit(this.position.x, this.position.y + EYE, this.position.z,
        -Math.sin(this.camYaw) * cp, sp, -Math.cos(this.camYaw) * cp);
      if (lim < camDist) camDist = lim;
    }
    const target = new THREE.Vector3(
      this.position.x - Math.sin(this.camYaw) * camDist * cp,
      // the +0.35 overhead bias buys bird's-eye framing outdoors; inside a low room every
      // centimetre of it is a centimetre of arm lost to the ceiling
      this.position.y + EYE + (kind === 0 ? 0.35 : 0.08) + camDist * sp,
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
    let k = 1 - Math.pow(0.0015, Math.max(0, dt));
    // QA R3 mine threshold: when the camera and the player are not in the SAME room (the
    // crossing frame itself, or a teleport), OR the eye is more than one arm-length behind
    // where the arm wants to be (trailing at a doorway — the porch reports the same room kind
    // as the drift, so room-mismatch alone misses it), damp ~3x faster. The normal
    // half-second spring dragged the eye through the porch timber behind the player, which
    // IS the bury window.
    const fast = !!game.world && (game.world.interiorKindAt(this.camPos.x, this.camPos.y, this.camPos.z) !== kind ||
      this.camPos.distanceTo(this.position) > camDist + 1.2);
    if (fast) k = Math.min(1, k * 3);
    this.camPos.lerp(target, k);
    // QA R3 §2 (A): if a teleport or the damped lerp left the camera INSIDE a sign-board /
    // wall stop volume, walk it back along the arm to the first free point.
    if (game.world) {
      const esc = game.world.camEscape(this.camPos.x, this.camPos.y, this.camPos.z,
        this.position.x, this.position.y, this.position.z);
      this.camPos.set(esc.x, esc.y, esc.z);
      // QA R3 mine threshold: keep the eye under the air ceiling of the interior it is in —
      // the mine's roof is the rock shell, not a camStop volume, and a 5.9 m camera inside a
      // 2.65 m drift is 3 m of hill over the lens. Never raise, only bring down into the air.
      const air = game.world.interiorAirCeil(this.camPos.x, this.camPos.y, this.camPos.z);
      if (air !== null && this.camPos.y > air) this.camPos.y = air;
    }
    // QA R3 mine threshold: in a LOW room the eye must also stay near hero-head height —
    // an 1.8 m-high camera under a 2.2 m ceiling looks down its own floor and the hero falls
    // off the bottom of frame while crossing the door.
    if (kind === 2) {
      const eyeMax = this.position.y + 1.75;
      if (this.camPos.y > eyeMax) this.camPos.y = eyeMax;
    }
    // QA R3 mine threshold: during a fast doorway convergence the aim must not lag behind
    // the eye — the slow look-lerp kept pointing at the apron the camera had just left, and
    // the hero fell off the top of the frame for the rest of the crossing. Snap while fast.
    const eyeNow = new THREE.Vector3(this.position.x, this.position.y + EYE, this.position.z);
    if (fast) this.camLook.copy(eyeNow);
    else this.camLook.lerp(eyeNow, 1 - Math.pow(0.0009, dt));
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
  /**
   * QA round 3 #4: "improve idle/walk/swing animation to suit the new silhouette". The hero now
   * carries a Stormwind shield on the left arm and a sword in the right hand, and both change
   * what a credible pose is:
   *  · IDLE — the shield arm stays UP (elbow in, shield forward over the chest) instead of
   *    hanging and counter-swinging; the shield group counter-rotates against the shoulder so
   *    the face stays upright instead of tipping with the arm. The sword arm holds the blade at
   *    the ready, tip out and up, with a slow live pulse so the weapon is never dead weight.
   *  · WALK/RUN — the legs take the stride, the torso counter-rotates and bobs, the shield rides
   *    steady (±8 %, not ±30°) and only the sword arm swings a reduced arc: nobody sprints with a
   *    shield arm flailing.
   *  · ATTACK — a real sword cleave rather than the old hammer poke: coil back over the right
   *    shoulder with the shield pulled across the chin, accelerate through a diagonal down-slash
   *    with the torso unwinding and a step-lunge, then follow through back to the ready hold.
   *  · DEATH — unchanged collapse, plus the shield arm goes slack.
   */
  private animate(dt: number): void {
    const r = this.rig;
    if (!r) return;
    const t = this.t;
    const walking = this.animState === 'walk' || this.animState === 'run';
    const runF = this.animState === 'run' ? 1.5 : 1;
    const cyc = t * (this.animState === 'run' ? 9.4 : 6.4);
    // 0.21 Hz chest breath: the idle is never a frozen statue
    const breath = Math.sin(t * 1.35);

    // ---------------- legs: scissor on the move, a relaxed stance when still
    const legAmp = walking ? 0.66 * runF : 0.03;
    const legS = Math.sin(cyc) * legAmp;
    r.legL.rotation.x = legS;
    r.legR.rotation.x = -legS;
    if (walking) {
      r.legL.rotation.z = 0.05 * Math.sin(cyc);
      r.legR.rotation.z = -0.05 * Math.sin(cyc);
    } else {
      r.legL.rotation.z = 0.035;
      r.legR.rotation.z = -0.035;
    }

    // ---------------- torso: bob / breath, lean into the run, unwind through a swing
    const bob = walking ? Math.abs(Math.sin(cyc)) * 0.062 * runF : breath * 0.015;
    r.torso.position.y = HERO_HIP_Y + bob;
    r.torso.rotation.x = walking ? 0.11 * runF : 0.02 + breath * 0.02;
    r.torso.rotation.z = walking ? Math.sin(cyc) * 0.055 : breath * 0.013;
    let torsoYaw = walking ? Math.sin(cyc) * 0.07 : 0, lunge = 0, headYaw = 0;

    // ---------------- head: sights the target when swinging, looks around when idle
    r.head.rotation.x = -0.05 - (walking ? 0.06 : 0) + Math.sin(t * 0.7) * 0.03 + breath * 0.012;
    r.head.rotation.y = walking ? Math.sin(cyc * 0.5) * 0.05 : Math.sin(t * 0.45) * 0.16;

    // ---------------- SHIELD ARM (left): carried up front, not swinging
    let armL = -0.66 + breath * 0.035 + (walking ? Math.sin(cyc) * 0.08 : 0);
    let armLRoll = -0.34 - breath * 0.02;
    // ---------------- SWORD ARM (right): live ready hold
    let armR = -0.4 - breath * 0.05 + (walking ? Math.sin(cyc) * 0.2 * runF : 0);
    let armRRoll = 0.26 + breath * 0.02;
    let swordRoll = -0.34 + Math.sin(t * 0.9) * 0.06;
    let swordPitch = -0.18 + Math.sin(t * 1.1) * 0.05;

    if (this.attackT >= 0) {
      // Three beats inside the 0.5 s window: coil over the shoulder, accelerate through the
      // cleave, follow through. Eased so the impact frame is readable even at 4 fps.
      const a = Math.min(1, this.attackT / 0.5);
      const W = 0.36, S = 0.62;
      if (a < W) {
        const u = a / W, e = 1 - (1 - u) * (1 - u);             // ease-out into the coil
        armR = -0.4 - 2.25 * e;                                 // blade back over the shoulder
        armRRoll = 0.26 + 0.34 * e;
        swordRoll = -0.34 + 1.3 * e;                            // tip laid back behind the head
        swordPitch = -0.18 - 0.5 * e;
        torsoYaw = -0.52 * e;
        r.torso.rotation.x = 0.02 - 0.14 * e;
        lunge = -0.05 * e;
        armL = -0.66 - 0.5 * e;                                 // shield up to the chin
        armLRoll = -0.34 - 0.26 * e;
        headYaw = 0.18 * e;
      } else if (a < S) {
        const u = (a - W) / (S - W), e = u * u;                 // ease-in: it accelerates into the hit
        armR = -2.65 + 3.95 * e;                                // overhead → past horizontal
        armRRoll = 0.6 - 0.75 * e;
        swordRoll = 0.96 - 1.5 * e;                             // diagonal cleave across the body
        swordPitch = -0.68 + 1.15 * e;
        torsoYaw = -0.52 + 0.88 * e;                            // the unwind is where the power is
        r.torso.rotation.x = -0.12 + 0.5 * e;
        lunge = -0.05 + 0.16 * e;
        armL = -1.16 + 0.3 * e;
        armLRoll = -0.6;
        headYaw = 0.18 - 0.34 * e;
      } else {
        const e = (a - S) / (1 - S);                             // follow-through settles to the ready
        armR = 1.3 - 1.7 * e;
        armRRoll = -0.15 + 0.41 * e;
        swordRoll = -0.54 + 0.2 * e;
        swordPitch = 0.47 - 0.65 * e;
        torsoYaw = 0.36 - 0.36 * e;
        r.torso.rotation.x = 0.38 - 0.36 * e;
        lunge = 0.11 * (1 - e);
        armL = -0.86 + 0.2 * e;
        armLRoll = -0.6 + 0.26 * e;
        headYaw = -0.16 * (1 - e);
      }
      r.head.rotation.y = headYaw;
      r.torso.position.z = lunge;
      this.attackT += dt;
      if (this.attackT > 0.5) { this.attackT = -1; r.torso.position.z = 0; }
    } else {
      r.torso.position.z *= 1 - Math.min(1, dt * 8);
    }
    r.torso.rotation.y = torsoYaw;
    r.armL.rotation.x = armL;
    r.armL.rotation.z = armLRoll;
    r.armR.rotation.x = armR;
    r.armR.rotation.z = armRRoll;
    r.hammer.rotation.z = swordRoll;
    r.hammer.rotation.x = swordPitch;
    // the shield face stays close to upright instead of tipping with the shoulder it rides on
    if (r.shield) r.shield.rotation.x = -armL * 0.85 + 0.1;

    // ---------------- cloak: streams off the bow it was built with (userData.baseZ)
    const cap = r.cape.geometry.getAttribute('position') as THREE.BufferAttribute;
    const base = (r.cape.geometry.userData.baseZ as Float32Array | undefined)
      ?? new Float32Array(cap.count);
    const flow = this.moving ? (this.animState === 'run' ? 0.4 : 0.22) : 0.07;
    const swing = this.attackT >= 0 ? -0.16 * Math.sin(Math.min(1, this.attackT / 0.5) * Math.PI) : 0;
    for (let i = 0; i < cap.count; i++) {
      const y = cap.getY(i);
      const down = Math.max(0, (0.52 - y) / 1.07);        // 0 at the shoulders, 1 at the hem
      const ripple = Math.sin(t * 6 + y * 5 + cap.getX(i) * 3) * 0.032 * down * (this.moving ? 1.6 : 0.5);
      cap.setZ(i, base[i] - down * flow + ripple + swing * down * down);
    }
    cap.needsUpdate = true;
    r.cape.geometry.computeBoundingSphere();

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
