/**
 * Hero rig sockets — the ONE place the combat-feel lane reaches into the player model.
 *
 * WHY THIS EXISTS HERE: the hero body belongs to the art lane (`src/entities/builders/Human.ts`,
 * and the Forma `.glb` hero that is replacing it), and two lane layers need the same handful of
 * attachment points — the gear layer hangs swords/shields/pauldrons off them, the VFX layer needs
 * the weapon pivot to draw a slash trail that follows the actual blade instead of a decal pinned
 * to the chest. Duplicating the search in both files is how a lane ends up with two resolvers that
 * disagree the week the art lane renames a node, so the lane orchestrator owns this one.
 *
 * HOW IT FINDS THINGS, in order:
 *  1. a NAMED socket — `socket:handR` (or plain `handR`) anywhere under the hero root. The art
 *     lane is being asked to publish exactly these names; the day they exist, this picks them up
 *     with no change here and the authored fallback below stops being used.
 *  2. otherwise the CURRENT procedural rig's structure (`buildHero()`: root 'hero' → torso Group at
 *     y = HERO_HIP_Y whose Group children are the two arms at |x| = 0.28, each with the weapon
 *     pivot Group in the fist). Sockets that do not exist as objects — the off-hand pivot — are
 *     CREATED at the authored offset and parented to the arm, so a shield follows the swing the
 *     same way the sword does.
 *
 * Nothing here mutates the body: it reads transforms and adds empty Groups as attachment points.
 * Results are cached per hero root (a WeakMap keyed by the root object, so a rebuilt avatar
 * re-resolves instead of holding the dead rig alive).
 */
import * as THREE from 'three';

export interface HeroSockets {
  root: THREE.Object3D;
  torso: THREE.Object3D;
  head: THREE.Object3D;
  armL: THREE.Object3D;
  armR: THREE.Object3D;
  /** weapon pivot (right fist) — the slash trail's anchor */
  handR: THREE.Object3D;
  /** off-hand pivot (left fist) — created here when the rig has no shield node */
  handL: THREE.Object3D;
  /** pauldron/shoulder anchors (the arm pivots themselves) */
  shoulderL: THREE.Object3D;
  shoulderR: THREE.Object3D;
  /** chest + back anchors (the torso pivot; use `chestLocal`/`backLocal` for the offset) */
  chest: THREE.Object3D;
  back: THREE.Object3D;
  /** authored offsets (metres, in the anchor's own space) for the things with no node of their own */
  chestLocal: THREE.Vector3;
  backLocal: THREE.Vector3;
  headLocal: THREE.Vector3;
  /** true when at least one anchor came from the geometric fallback rather than a published name */
  authored: boolean;
}

const HERO_NAME = 'hero';
const CACHE = new WeakMap<THREE.Object3D, HeroSockets>();

const isGroup = (o: THREE.Object3D): boolean => (o as THREE.Group).isGroup === true;

/** Named-socket lookup, tolerant of the art lane's two plausible conventions. */
function named(root: THREE.Object3D, key: string): THREE.Object3D | null {
  return root.getObjectByName(`socket:${key}`) ?? root.getObjectByName(key) ?? null;
}

const near = (v: number, target: number, tol: number): boolean => Math.abs(v - target) <= tol;

/**
 * Resolves the hero's attachment points. Returns null before the avatar exists (the very first
 * frames) — callers must treat null as "not yet", never as an error, and re-try next frame.
 */
export function findHeroSockets(playerObject: THREE.Object3D | null | undefined): HeroSockets | null {
  const outer = playerObject ?? null;
  if (!outer) return null;
  const root = outer.getObjectByName(HERO_NAME) ?? (outer.name === HERO_NAME ? outer : null);
  if (!root) return null;
  const hit = CACHE.get(root);
  if (hit) return hit;

  const built = resolve(root);
  if (built) CACHE.set(root, built);
  return built;
}

function resolve(root: THREE.Object3D): HeroSockets | null {
  let authored = false;

  // ---- named sockets win outright
  const nTorso = named(root, 'torso');
  const nArmR = named(root, 'armR');
  const nArmL = named(root, 'armL');
  const nHead = named(root, 'head');
  const nHandR = named(root, 'handR');
  const nHandL = named(root, 'handL');

  // ---- structural fallback for `buildHero()` (see the file header for the shape it assumes)
  const groups = root.children.filter(isGroup);
  const torso = nTorso
    ?? groups.filter((g) => near(g.position.y, 0.9, 0.3)).sort((a, b) => b.children.length - a.children.length)[0]
    ?? null;
  if (!torso) return null;                                   // not a rig we understand: retry later

  const arms = torso.children.filter((c) => isGroup(c) && near(Math.abs(c.position.x), 0.28, 0.14));
  let armR = nArmR ?? arms.find((a) => a.position.x > 0) ?? null;
  let armL = nArmL ?? arms.find((a) => a.position.x < 0) ?? null;
  if (!armR && arms[0]) armR = arms[0];
  if (!armL && arms[1]) armL = arms[1];
  if (!armR || !armL) return null;

  const head = nHead ?? torso.children.filter(isGroup).find((g) => near(g.position.y, 0.62, 0.25)) ?? torso;
  if (!nHead) authored = true;

  // right-hand pivot: the rig's own weapon Group (authored at z ≈ 0.13 in the fist), else create one
  let handR = nHandR ?? armR.children.filter(isGroup).find((g) => g.position.z > 0.04) ?? null;
  if (!handR) {
    handR = new THREE.Group();
    handR.position.set(0.06, -0.66, 0.13);
    handR.name = 'feel:handR';
    armR.add(handR);
    authored = true;
  }
  // left-hand pivot: nothing in the shipped rig holds a shield, so this one is always authored
  let handL = nHandL ?? armL.children.filter(isGroup).find((g) => g.name === 'feel:handL') ?? null;
  if (!handL) {
    handL = new THREE.Group();
    handL.position.set(-0.06, -0.66, 0.13);
    handL.name = 'feel:handL';
    armL.add(handL);
    authored = true;
  }

  return {
    root, torso, head, armL, armR, handR, handL,
    shoulderL: armL, shoulderR: armR, chest: torso, back: torso,
    // torso-local: chest centre is the tabard plane (z ≈ 0.17), the cloak hem sits behind it
    chestLocal: new THREE.Vector3(0, 0.47, 0.17),
    backLocal: new THREE.Vector3(0, 0.42, -0.19),
    headLocal: new THREE.Vector3(0, 0.2, 0),
    authored,
  };
}

/** World position of a socket (or of a local offset on it) — allocation-free scratch reuse. */
const _v = new THREE.Vector3();
export function socketWorld(
  socket: THREE.Object3D, local?: THREE.Vector3, out: THREE.Vector3 = _v,
): THREE.Vector3 {
  out.copy(local ?? _zero);
  socket.updateWorldMatrix(true, false);
  return socket.localToWorld(out);
}
const _zero = new THREE.Vector3(0, 0, 0);

/** Names this lane is asking the art lane to publish (docs request; see lane report). */
export const REQUESTED_SOCKET_NAMES = [
  'socket:torso', 'socket:head', 'socket:armL', 'socket:armR', 'socket:handL', 'socket:handR',
] as const;
