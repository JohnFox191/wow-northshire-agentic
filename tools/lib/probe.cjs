'use strict';
/**
 * probe.cjs — read-only in-page inspection library, injected with page.addInitScript so it
 * survives reloads. It NEVER writes game state (no teleports, no stat pokes); it only reads
 * `window.__game` / `window.__WOW_DEBUG__`, the scene/camera matrices (for projection) and the
 * HUD DOM, and it subscribes to the game's own EventBus to count real gameplay events.
 *
 * The library source is generated from probeLibrary() below via Function.toString() so there is
 * exactly one copy of the page-side code.
 */

function probeLibrary() {
  const API = {};

  const num = (v, d = null) => (typeof v === 'number' && Number.isFinite(v) ? +v.toFixed(3) : d);

  /** JSON-safe clone that keeps THREE vectors/objects small instead of exploding. */
  function strip(v, depth) {
    depth = depth || 0;
    try {
      return JSON.parse(
        JSON.stringify(v, (k, val) => {
          if (val && typeof val === 'object') {
            if (val.isVector3) return { x: +val.x.toFixed(2), y: +val.y.toFixed(2), z: +val.z.toFixed(2) };
            if (val.isVector2) return { x: +val.x.toFixed(2), y: +val.y.toFixed(2) };
            if (val.isEuler) return { x: +val.x.toFixed(2), y: +val.y.toFixed(2), z: +val.z.toFixed(2) };
            if (val.isColor) return '#' + val.getHexString();
            if (val.isObject3D) return `[obj3d:${val.name || val.type}]`;
            if (val.isMatrix4) return '[mat4]';
            if (depth > 5) return '[deep]';
          }
          if (typeof val === 'function') return undefined;
          return val;
        }),
      );
    } catch (e) {
      return String(v);
    }
  }

  /** Manual projection with the live camera (column-major mat4 maths, no THREE import). */
  function proj(cam, x, y, z) {
    try {
      if (!cam || !cam.matrixWorldInverse || !cam.projectionMatrix) return null;
      const mv = cam.matrixWorldInverse.elements;
      const p = cam.projectionMatrix.elements;
      const ex = mv[0] * x + mv[4] * y + mv[8] * z + mv[12];
      const ey = mv[1] * x + mv[5] * y + mv[9] * z + mv[13];
      const ez = mv[2] * x + mv[6] * y + mv[10] * z + mv[14];
      const ew = mv[3] * x + mv[7] * y + mv[11] * z + mv[15];
      const cx = p[0] * ex + p[4] * ey + p[8] * ez + p[12] * ew;
      const cy = p[1] * ex + p[5] * ey + p[9] * ez + p[13] * ew;
      const cw = p[3] * ex + p[7] * ey + p[11] * ez + p[15] * ew;
      if (Math.abs(cw) < 1e-6) return null;
      const ndcX = cx / cw;
      const ndcY = cy / cw;
      const w = window.innerWidth;
      const h = window.innerHeight;
      const sx = (ndcX * 0.5 + 0.5) * w;
      const sy = (1 - (ndcY * 0.5 + 0.5)) * h;
      return {
        x: Math.round(sx),
        y: Math.round(sy),
        // cw is clip-space w == camera-plane distance for a perspective matrix (ez/cw was a
        // constant −1 and made onScreen structurally always false — fixed 2026-12-05, B2 work).
        onScreen: sx >= 0 && sy >= 0 && sx <= w && sy <= h && cw > 0,
        depth: +cw.toFixed(2),
      };
    } catch (e) {
      return null;
    }
  }

  function game() {
    return window.__game || null;
  }
  function debug() {
    return window.__WOW_DEBUG__ || null;
  }

  /**
   * The game's authoritative playtest snapshot. The merged v0.1 build exposes
   * `window.__WOW_DEBUG__.state()` (per src/ui/Runtime.ts), which returns a full DebugSnapshot:
   * player{h p,level,rage,xp,xpNext,dead} · combat{fighting,charges,rageMax,gcd,heroic,range,swingIn} ·
   * target · quests[] · npcs[] · mobs[] · markers[] · bag · crates · money · stats · fps · phase.
   * Older/stub builds used `snapshot()`; try both. This is the single source of truth for every
   * gameplay oracle — the best-effort scene-graph scan below is only a fallback.
   */
  function gameState() {
    const d = debug();
    try {
      if (d && typeof d.state === 'function') return d.state();
      if (d && typeof d.snapshot === 'function') return d.snapshot();
    } catch (e) {}
    return null;
  }

  /** Best-effort system lookup: getSystem() > systems[] > own props > debug.system(name). */
  function findSystem(name) {
    const g = game();
    const d = debug();
    try {
      if (d && typeof d.system === 'function') {
        const s = d.system(name);
        if (s) return s;
      }
    } catch (e) {}
    try {
      if (g) {
        if (typeof g.getSystem === 'function') {
          const s = g.getSystem(name);
          if (s) return s;
        }
        if (Array.isArray(g.systems)) {
          const s = g.systems.find((x) => x && x.name === name);
          if (s) return s;
        }
        if (g.systems && typeof g.systems === 'object') {
          for (const k of Object.keys(g.systems)) {
            const s = g.systems[k];
            if (s && s.name === name) return s;
          }
        }
        if (g.systemsByName && g.systemsByName[name]) return g.systemsByName[name];
        for (const k of Object.keys(g)) {
          const v = g[k];
          if (v && typeof v === 'object' && v.name === name) return v;
        }
        if (g.systems_ && Array.isArray(g.systems_)) {
          const s = g.systems_.find((x) => x && x.name === name);
          if (s) return s;
        }
      }
    } catch (e) {}
    return null;
  }

  function vecOf(o) {
    if (!o) return null;
    if (o.isVector3) return { x: +o.x.toFixed(2), y: +o.y.toFixed(2), z: +o.z.toFixed(2) };
    if (typeof o.x === 'number' && typeof o.z === 'number') return { x: +o.x.toFixed(2), y: num(o.y, 0), z: +o.z.toFixed(2) };
    if (o.position) return vecOf(o.position);
    return null;
  }

  function visible(el) {
    if (!el) return false;
    try {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) return false;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return false;
      if (el.offsetParent === null && cs.position !== 'fixed') {
        const rr = el.getClientRects();
        if (!rr.length) return false;
      }
      return true;
    } catch (e) {
      return false;
    }
  }

  function textOf(el, cap) {
    try {
      return (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, cap || 260);
    } catch (e) {
      return '';
    }
  }

  // ------------------------------------------------------------------ snapshot
  API.snapshot = function (opts) {
    opts = opts || {};
    const out = { ok: true, probeErrors: [], hasGame: false, hasDebug: false, hasBus: false, ts: Date.now() };
    const g = game();
    const d = debug();
    out.hasGame = !!g;
    out.hasDebug = !!d;
    try {
      out.debugKeys = d ? Object.keys(d).slice(0, 40) : [];
    } catch (e) {}

    // 1) the game's own authoritative debug snapshot (state()), if it exposes one (per contract)
    try {
      const gs = gameState();
      if (gs) out.debugSnapshot = strip(gs);
    } catch (e) {
      out.probeErrors.push('debug.state: ' + e.message);
    }

    if (!g) {
      out.probeErrors.push('window.__game missing');
      out.dom = API.domState();
      return out;
    }
    try {
      out.hasBus = !!(g.bus && typeof g.bus.on === 'function');
      out.time = num(g.time);
      out.quality = strip(g.quality);
      out.version = (window.__northshire && window.__northshire.version) || null;
    } catch (e) {
      out.probeErrors.push('game basics: ' + e.message);
    }

    // 2) player + camera
    try {
      const p = g.player;
      if (p) {
        const pv = vecOf(p.position || p.object3d);
        out.player = {
          x: pv ? pv.x : null,
          y: pv ? pv.y : null,
          z: pv ? pv.z : null,
          yaw: num(p.yaw),
          moving: !!p.moving,
          animState: p.animState || null,
          hp: num(p.hp),
          teleport: typeof p.teleport === 'function' || typeof p.setPosition === 'function' || typeof p.warp === 'function',
        };
      }
    } catch (e) {
      out.probeErrors.push('player: ' + e.message);
    }
    try {
      const c = g.camera;
      const cv = vecOf(c && c.position);
      let camYaw = null;
      if (c && cv && out.player && out.player.x !== null) {
        const fx = out.player.x - cv.x;
        const fz = out.player.z - cv.z;
        const len = Math.hypot(fx, fz);
        if (len > 0.2) camYaw = +Math.atan2(fx / len, fz / len).toFixed(4);
      }
      out.camera = cv
        ? { x: cv.x, y: cv.y, z: cv.z, fov: num(c.fov), camYaw, dist: num(Math.hypot(cv.x - (out.player && out.player.x), cv.z - (out.player && out.player.z))) }
        : null;
      out.viewport = { w: window.innerWidth, h: window.innerHeight };
    } catch (e) {
      out.probeErrors.push('camera: ' + e.message);
    }

    // 3) renderer budget / scene stats (design §1 compliance)
    try {
      const info = g.renderer && g.renderer.info;
      if (info) {
        out.renderer = {
          calls: info.render.calls,
          triangles: info.render.triangles,
          lines: info.render.lines,
          geometries: info.memory.geometries,
          textures: info.memory.textures,
          programs: (info.programs && info.programs.length) || null,
        };
      }
      if (g.scene) {
        let meshes = 0;
        let visited = 0;
        g.scene.traverse((o) => {
          if (++visited > 20000) return;
          if (o.isMesh) meshes++;
        });
        out.sceneStats = { rootChildren: g.scene.children.length, meshes, visited };
      }
    } catch (e) {
      out.probeErrors.push('renderer: ' + e.message);
    }

    // 4) progression (combat system holds hp/rage/level/xp in the frozen contract)
    try {
      const cs = findSystem('combat');
      if (cs) {
        out.combat = {
          hp: num(cs.playerHp, num(cs.hp)),
          hpMax: num(cs.playerHpMax, num(cs.hpMax)),
          rage: num(cs.playerRage, num(cs.rage)),
          rageMax: num(cs.rageMax),
          level: num(cs.level),
          xp: num(cs.xp),
          xpMax: num(cs.xpMax ?? cs.xpNext ?? cs.xpToNext),
          inCombat: typeof cs.inCombat === 'boolean' ? cs.inCombat : null,
          dead: typeof cs.dead === 'boolean' ? cs.dead : (cs.isDead === true || cs.animState === 'dead' || null),
        };
        const t = cs.target;
        if (t && typeof t === 'object') {
          const tv = vecOf(t.pos || t.object3d);
          out.target = {
            id: t.id || null,
            kind: t.kind || null,
            name: t.name || null,
            level: num(t.level),
            hp: num(t.hp),
            hpMax: num(t.maxHp),
            alive: t.alive,
            x: tv ? tv.x : null,
            z: tv ? tv.z : null,
            screen: tv && g.camera ? proj(g.camera, tv.x, (tv.y || 0) + 1.6, tv.z) : null,
          };
        }
      }
    } catch (e) {
      out.probeErrors.push('combat: ' + e.message);
    }
    // merge from __WOW_DEBUG__ where the game chose to expose the truth
    try {
      const ds = out.debugSnapshot || {};
      out.combat = out.combat || {};
      if (ds.level !== undefined && out.combat.level === undefined) out.combat.level = num(ds.level);
      if (ds.xp !== undefined && out.combat.xp === undefined) out.combat.xp = num(ds.xp);
      if (ds.hp !== undefined && out.combat.hp === undefined) out.combat.hp = num(ds.hp);
      if (ds.hpMax !== undefined && out.combat.hpMax === undefined) out.combat.hpMax = num(ds.hpMax);
      if (ds.rage !== undefined && out.combat.rage === undefined) out.combat.rage = num(ds.rage);
      if (ds.fps !== undefined) out.debugFps = num(ds.fps);
      if (ds.player && !out.player) out.player = strip(ds.player);
    } catch (e) {}

    // 5) quests
    try {
      const qs = findSystem('quests');
      out.quests = { systemFound: !!qs, active: [], status: {}, logText: null };
      if (qs) {
        if (typeof qs.activeList === 'function') {
          out.quests.active = strip(qs.activeList()) || [];
        } else if (Array.isArray(qs.active)) {
          out.quests.active = strip(qs.active);
        }
        if (typeof qs.status === 'function' && Array.isArray(opts.questIds)) {
          for (const id of opts.questIds) {
            try {
              out.quests.status[id] = String(qs.status(id));
            } catch (e) {
              out.probeErrors.push('quest status ' + id + ': ' + e.message);
            }
          }
        }
        if (Array.isArray(qs.list)) out.quests.active = out.quests.active.concat(strip(qs.list));
      }
      const ds = out.debugSnapshot || {};
      if (ds.quests && !out.quests.active.length) out.quests.active = strip(ds.quests);
      const trk = document.getElementById('quest-tracker');
      out.quests.trackerText = trk ? textOf(trk, 500) : null;
    } catch (e) {
      out.probeErrors.push('quests: ' + e.message);
    }

    // 6) NPCs (positions + projected screen pos)
    try {
      const ns = findSystem('npcs');
      const raw = ns ? (Array.isArray(ns.npcs) ? ns.npcs : Array.isArray(ns.entities) ? ns.entities : []) : [];
      const cam = g.camera;
      out.npcs = raw
        .slice(0, opts.maxNpcs || 60)
        .map((n) => {
          const v = vecOf(n.pos || n.position || n.object3d);
          const px = v ? v.x : null;
          const pz = v ? v.z : null;
          const pl = out.player;
          return {
            id: n.id || (n.def && n.def.id) || null,
            name: (n.def && n.def.name) || n.name || null,
            role: (n.def && n.def.role) || null,
            x: px,
            z: pz,
            dist: pl && px !== null ? +Math.hypot(px - pl.x, pz - pl.z).toFixed(1) : null,
            screen: v && cam ? proj(cam, px, (v.y || 0) + 2.3, pz) : null,
            quests: (n.def && n.def.quests) || null,
            turnIns: (n.def && n.def.turnIns) || null,
          };
        })
        .filter((n) => n.id || n.name);
      if (!ns) out.probeErrors.push('npc system not found');
    } catch (e) {
      out.probeErrors.push('npcs: ' + e.message);
    }
    try {
      const ds = out.debugSnapshot || {};
      if (Array.isArray(ds.npcs) && (!out.npcs || !out.npcs.length)) {
        out.npcs = strip(ds.npcs).map((n) => ({ id: n.id, name: n.name || n.id, x: num(n.x), z: num(n.z ?? n.zPos), dist: null, screen: null }));
      }
    } catch (e) {}

    // 7) Mobs
    try {
      const es = findSystem('enemies') || findSystem('mobs');
      const raw = es ? (Array.isArray(es.mobs) ? es.mobs : Array.isArray(es.enemies) ? es.enemies : []) : [];
      const cam = g.camera;
      const pl = out.player;
      out.mobs = raw
        .slice(0, opts.maxMobs || 120)
        .map((m) => {
          const v = vecOf(m.pos || m.position || m.object3d);
          const px = v ? v.x : null;
          const pz = v ? v.z : null;
          return {
            id: m.id || null,
            kind: m.kind || null,
            name: m.name || null,
            level: num(m.level),
            hp: num(m.hp),
            hpMax: num(m.maxHp),
            alive: m.alive !== false,
            targetable: m.targetable !== false,
            x: px,
            z: pz,
            dist: pl && px !== null ? +Math.hypot(px - pl.x, pz - pl.z).toFixed(1) : null,
            screen: v && cam ? proj(cam, px, (v.y || 0) + 1.2, pz) : null,
          };
        });
      if (!es) out.probeErrors.push('enemy system not found');
    } catch (e) {
      out.probeErrors.push('mobs: ' + e.message);
    }

    // 8) loot / bag
    try {
      const ls = findSystem('loot');
      if (ls) {
        out.bag = {
          items: Array.isArray(ls.bag) ? strip(ls.bag) : null,
          count: Array.isArray(ls.bag) ? ls.bag.length : null,
          copper: num(ls.moneyCopper, num(ls.copper)),
        };
      }
      const corpses = findSystem('corpses');
      if (corpses && Array.isArray(corpses.list)) out.corpses = strip(corpses.list).slice(0, 20);
    } catch (e) {
      out.probeErrors.push('loot: ' + e.message);
    }

    // 9) AUTHORITATIVE game snapshot. window.__WOW_DEBUG__.state() is the playtest contract the
    //    merged build maintains (src/ui/Runtime.ts), so it wins over the best-effort scene scan
    //    above for EVERY gameplay field, and we add real camera-projected screen positions so the
    //    driver can click/target units (a scene scan that found no combat/npc system leaves these
    //    empty — which used to make target/npc/mob/combat oracles read blank and false-FAIL).
    try {
      const ds = out.debugSnapshot;
      if (ds && (ds.player || ds.combat || ds.target !== undefined || ds.quests || ds.npcs || ds.mobs)) {
        const cam = g.camera;
        const pl = out.player || (ds.player ? { x: num(ds.player.x), z: num(ds.player.z) } : null);
        const d2 = (x, z) => (pl && x != null ? +Math.hypot(x - pl.x, z - pl.z).toFixed(1) : null);
        if (ds.player && out.player) {
          const dp = ds.player;
          out.player.hp = num(dp.hp, out.player.hp);
          out.player.hpMax = num(dp.hpMax, out.player.hpMax);
          out.player.rage = num(dp.rage, out.player.rage);
          out.player.level = num(dp.level, out.player.level);
          out.player.xp = num(dp.xp, out.player.xp);
          out.player.xpNext = num(dp.xpNext, out.player.xpNext);
          out.player.dead = dp.dead === true;
          out.player.moving = dp.moving === true || !!out.player.moving;
          out.player.animState = dp.anim || out.player.animState || null;
        }
        out.combat = out.combat || {};
        if (ds.combat) {
          const dc = ds.combat;
          out.combat.inCombat = dc.fighting === true;
          out.combat.autoAttack = dc.autoAttack;
          out.combat.gcd = num(dc.gcd);
          out.combat.charges = num(dc.charges);
          out.combat.heroic = dc.heroic;
          out.combat.rageMax = num(dc.rageMax, out.combat.rageMax);
          out.combat.swingIn = num(dc.swingIn);
          out.combat.range = num(dc.range);
        }
        if (ds.player) {
          const dp = ds.player;
          out.combat.hp = num(dp.hp, out.combat.hp);
          out.combat.hpMax = num(dp.hpMax, out.combat.hpMax);
          out.combat.rage = num(dp.rage, out.combat.rage);
          out.combat.level = num(dp.level, out.combat.level);
          out.combat.xp = num(dp.xp, out.combat.xp);
          out.combat.xpMax = num(dp.xpNext, out.combat.xpMax);
          out.combat.dead = dp.dead === true;
        }
        // target — authoritative null when nothing is targeted (do not let a stale scan linger)
        out.target = ds.target
          ? {
              id: ds.target.id || null,
              kind: ds.target.kind || null,
              name: ds.target.name || null,
              level: num(ds.target.level),
              hp: num(ds.target.hp),
              hpMax: num(ds.target.maxHp, num(ds.target.hp)),
              alive: true,
              x: num(ds.target.x),
              z: num(ds.target.z),
              dist: d2(num(ds.target.x), num(ds.target.z)),
              screen: cam && num(ds.target.x) != null ? proj(cam, num(ds.target.x), num(ds.target.y, 0) + 1.4, num(ds.target.z)) : null,
            }
          : null;
        if (Array.isArray(ds.quests)) {
          out.quests = out.quests || { active: [], status: {} };
          out.quests.active = ds.quests.map((q) => ({ internal: q.internal, id: q.id || q.internal, title: q.title, status: q.status, objectives: q.objectives || [] }));
          out.quests.systemFound = true;
        }
        if (Array.isArray(ds.npcs)) {
          out.npcs = ds.npcs.map((n) => {
            const x = num(n.x), z = num(n.z);
            return { id: n.id, name: n.name || n.id, x, z, dist: n.dist != null ? num(n.dist) : d2(x, z), screen: cam && x != null ? proj(cam, x, 1.6, z) : null };
          });
        }
        if (Array.isArray(ds.mobs)) {
          out.mobs = ds.mobs.map((m) => {
            const x = num(m.x), z = num(m.z);
            return { id: m.id, kind: m.kind || null, name: m.name || null, level: num(m.level), hp: num(m.hp), hpMax: num(m.maxHp, num(m.hp)), alive: m.alive !== false, state: m.state || null, x, z, dist: m.dist != null ? num(m.dist) : d2(x, z), screen: cam && x != null ? proj(cam, x, 1.2, z) : null };
          });
        }
        if (ds.bag) out.bag = { items: ds.bag, count: Array.isArray(ds.bag) ? ds.bag.length : null, copper: num(ds.money, out.bag && out.bag.copper) };
        if (Array.isArray(ds.crates)) out.crates = strip(ds.crates);
        if (ds.money !== undefined) out.money = num(ds.money);
        if (ds.stats) out.stats = strip(ds.stats);
        if (ds.phase) out.phase = ds.phase;
        if (ds.fps !== undefined) out.debugFps = num(ds.fps);
        if (Array.isArray(ds.markers) && (!out.markers || !out.markers.length)) out.markers = strip(ds.markers);
        out.usingGameDebugSurface = true;
      }
    } catch (e) {
      out.probeErrors.push('game debug merge: ' + e.message);
    }

    out.dom = API.domState();
    out.markers = API.markerDom();
    return out;
  };

  /** Cheap per-poll read for tight loops: player + target + hp/level + nearest hostiles. */
  API.light = function () {
    const out = { ok: true };
    const g = game();
    out.player = API.playerPos();
    const ds = gameState();
    const hasDs = !!(ds && (ds.combat || ds.player || ds.target !== undefined));
    if (hasDs) {
      // AUTHORITATIVE path: the game's own combat/target/mobs snapshot (Runtime.ts state()).
      try {
        const dc = ds.combat || {};
        const dp = ds.player || {};
        out.combat = {
          hp: num(dp.hp), hpMax: num(dp.hpMax), rage: num(dp.rage), rageMax: num(dc.rageMax),
          level: num(dp.level), xp: num(dp.xp),
          inCombat: dc.fighting === true, dead: dp.dead === true,
          charges: num(dc.charges), gcd: num(dc.gcd), heroic: dc.heroic, range: num(dc.range), swingIn: num(dc.swingIn),
        };
        const t = ds.target;
        out.target = t
          ? {
              id: t.id || null, kind: t.kind || null, name: t.name || null, level: num(t.level),
              hp: num(t.hp), hpMax: num(t.maxHp, num(t.hp)), alive: true,
              x: num(t.x), z: num(t.z),
              dist: out.player && num(t.x) != null ? +Math.hypot(num(t.x) - out.player.x, num(t.z) - out.player.z).toFixed(1) : null,
              screen: g && g.camera && num(t.x) != null ? proj(g.camera, num(t.x), num(t.y, 0) + 1.4, num(t.z)) : null,
            }
          : null;
        out.usingGameDebugSurface = true;
      } catch (e) {
        out.error = String(e && e.message);
      }
    } else {
      // fallback: best-effort scene-graph scan (stub builds that expose no __WOW_DEBUG__.state)
      try {
        const cs = findSystem('combat');
        if (cs) {
          const t = cs.target;
          const tv = t ? vecOf(t.pos || t.object3d) : null;
          out.combat = {
            hp: num(cs.playerHp, num(cs.hp)),
            hpMax: num(cs.playerHpMax, num(cs.hpMax)),
            rage: num(cs.playerRage, num(cs.rage)),
            level: num(cs.level),
            xp: num(cs.xp),
            inCombat: typeof cs.inCombat === 'boolean' ? cs.inCombat : null,
            dead: typeof cs.dead === 'boolean' ? cs.dead : null,
          };
          out.target = t
            ? {
                id: t.id || null, kind: t.kind || null, name: t.name || null, level: num(t.level),
                hp: num(t.hp), hpMax: num(t.maxHp), alive: t.alive !== false,
                x: tv ? tv.x : null, z: tv ? tv.z : null,
                dist: out.player && tv ? +Math.hypot(tv.x - out.player.x, tv.z - out.player.z).toFixed(1) : null,
                screen: tv && g && g.camera ? proj(g.camera, tv.x, (tv.y || 0) + 1.4, tv.z) : null,
              }
            : null;
        }
      } catch (e) {
        out.error = String(e && e.message);
      }
    }
    try {
      const pl = out.player;
      const near = [];
      let corpses = 0;
      if (hasDs && Array.isArray(ds.mobs)) {
        for (const m of ds.mobs) {
          if (m.alive === false) { corpses++; continue; }
          const x = num(m.x), z = num(m.z);
          const dist = pl && x != null ? Math.hypot(x - pl.x, z - pl.z) : 999;
          near.push({ id: m.id, kind: m.kind, name: m.name, hp: num(m.hp), maxHp: num(m.maxHp, num(m.hp)), x, z, dist: +dist.toFixed(1), screen: g && g.camera && x != null ? proj(g.camera, x, 1.2, z) : null });
        }
      } else {
        const es = findSystem('enemies') || findSystem('mobs');
        const raw = es ? (Array.isArray(es.mobs) ? es.mobs : Array.isArray(es.enemies) ? es.enemies : []) : [];
        for (const m of raw) {
          const v = vecOf(m.pos || m.object3d);
          if (!v) continue;
          if (m.alive === false) { corpses++; continue; }
          const dist = pl ? Math.hypot(v.x - pl.x, v.z - pl.z) : 999;
          near.push({ id: m.id, kind: m.kind, name: m.name, hp: num(m.hp), maxHp: num(m.maxHp), x: v.x, z: v.z, dist: +dist.toFixed(1), screen: g && g.camera ? proj(g.camera, v.x, (v.y || 0) + 1.2, v.z) : null });
        }
      }
      near.sort((a, b) => a.dist - b.dist);
      out.nearest = near.slice(0, 8);
      out.mobCountAlive = near.length;
      out.corpses = corpses;
    } catch (e) {}
    try {
      out.floaters = document.querySelectorAll('.floater').length;
      out.markers = document.querySelectorAll('.qmarker, .quest-marker, [data-marker]').length;
    } catch (e) {}
    try {
      const bus = window.__hfpbus;
      out.busCounts = bus ? bus.counts : null;
    } catch (e) {}
    return out;
  };

  // ------------------------------------------------------------------ DOM state
  const PANELS = {
    dialogue: ['#dialogue', '#npc-dialogue', '[data-panel="dialogue"]', '#gossip'],
    questlog: ['#quest-log', '#questlog', '#quest-pane'],
    bigmap: ['#bigmap', '#world-map', '#big-map', '#map'],
    tooltip: ['#tooltip', '#game-tooltip'],
    levelup: ['#levelup-fx', '#level-up', '#levelup'],
    boot: ['#boot-card', '#bootcard', '#loading-card'],
    tracker: ['#quest-tracker', '#tracker'],
    chat: ['#chat-log', '#chat'],
    actionbars: ['#action-bars', '#actionbar'],
    xpbar: ['#xp-bar', '#experience-bar'],
    playerframe: ['#player-frame', '#player-frame .portrait'],
    targetframe: ['#target-frame'],
    minimapWrap: ['#minimap-wrap', '#minimap'],
    bagbar: ['#bag-bar'],
    bagPane: ['#bag-pane', '#bag', '#bag-panel', '#inventory'],
    lootWindow: ['#loot-window', '#loot', '#loot-window-panel'],
    endCard: ['#end-card', '#endcard', '#zone-complete', '#endcard-panel'],
    deathPane: ['#death-pane', '#death', '#respawn-pane'],
    uiRoot: ['#ui-root'],
    hud: ['#hud'],
  };

  function pick(sels) {
    for (const s of sels) {
      try {
        const el = document.querySelector(s);
        if (el) return el;
      } catch (e) {}
    }
    return null;
  }

  API.domState = function () {
    const out = { panels: {}, counts: {}, ui: {} };
    for (const key of Object.keys(PANELS)) {
      const el = pick(PANELS[key]);
      if (!el) {
        out.panels[key] = { exists: false };
        continue;
      }
      const r = el.getBoundingClientRect();
      out.panels[key] = {
        exists: true,
        visible: visible(el),
        sel: (function () {
          for (const s of PANELS[key]) {
            try {
              if (document.querySelector(s) === el) return s;
            } catch (e) {}
          }
          return null;
        })(),
        cls: (el.className || '').toString().slice(0, 80),
        text: textOf(el, 320),
        textLen: (el.innerText || '').replace(/\s+/g, ' ').trim().length,
        children: el.children.length,
        rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
        pointerEvents: getComputedStyle(el).pointerEvents,
      };
    }
    for (const cls of ['qmarker', 'floater', 'nameplate', 'hotkey', 'action-slot', 'slot', 'btn', 'quest-item', 'chat-line']) {
      try {
        out.counts[cls] = document.querySelectorAll('.' + cls).length;
      } catch (e) {}
    }
    try {
      const ui = document.getElementById('ui-root');
      out.ui.uiRootChildren = ui ? ui.children.length : 0;
      const hud = document.getElementById('hud');
      const cs = hud ? getComputedStyle(hud) : null;
      out.ui.hudDisplay = cs ? cs.display : null;
      out.ui.hudOpacity = cs ? cs.opacity : null;
      out.ui.hudVisibility = cs ? cs.visibility : null;
      let hiddenCount = 0;
      if (hud) for (const c of hud.children) if (!visible(c)) hiddenCount++;
      out.ui.hudHiddenChildren = hiddenCount;
      out.ui.hudTotalChildren = hud ? hud.children.length : 0;
      out.ui.anyPanelVisible = !!(out.panels.dialogue.visible || out.panels.questlog.visible || out.panels.bigmap.visible || out.panels.bagPane.visible);
    } catch (e) {
      out.ui.error = String(e && e.message);
    }
    try {
      const chat = pick(PANELS.chat);
      out.chatTail = chat ? textOf(chat, 900) : null;
      out.chatLines = chat ? (chat.innerText || '').split('\n').map((s) => s.trim()).filter(Boolean).slice(-14) : [];
    } catch (e) {}
    try {
      const tr = pick(PANELS.tracker);
      out.trackerText = tr ? textOf(tr, 500) : null;
    } catch (e) {}
    try {
      const xp = pick(PANELS.xpbar);
      if (xp) {
        const inner = xp.querySelector('div,span,i');
        const w = xp.getBoundingClientRect().width;
        const iw = inner ? inner.getBoundingClientRect().width : 0;
        out.xpBar = { width: Math.round(w), fill: Math.round(iw), ratio: w > 4 ? +(iw / w).toFixed(3) : null, text: textOf(xp, 80) };
      }
    } catch (e) {}
    try {
      const ab = pick(PANELS.actionbars);
      if (ab) {
        const slots = ab.querySelectorAll('div,button,span');
        out.actionBar = { slots: slots.length, text: textOf(ab, 240), keys: Array.prototype.slice.call(slots, 0, 12).map((s) => textOf(s, 24)).filter(Boolean) };
      }
    } catch (e) {}
    try {
      const mm = document.getElementById('minimap') || pick(PANELS.minimapWrap);
      out.minimap = mm ? { tag: mm.tagName, w: mm.getBoundingClientRect().width, h: mm.getBoundingClientRect().height } : null;
      out.minimapControls = document.querySelectorAll('#minimap-wrap button, #minimap-wrap .zoom, [data-minimap-zoom]').length;
    } catch (e) {}
    return out;
  };

  API.markerDom = function () {
    const out = [];
    try {
      const els = document.querySelectorAll('.qmarker, .quest-marker, [data-marker]');
      for (const el of els) {
        const r = el.getBoundingClientRect();
        out.push({
          text: textOf(el, 8),
          cls: (el.className || '').toString().slice(0, 60),
          npcId: el.getAttribute('data-npc') || el.getAttribute('data-npcid') || null,
          visible: visible(el),
          x: Math.round(r.x + r.width / 2),
          y: Math.round(r.y + r.height / 2),
          fontSize: getComputedStyle(el).fontSize,
          color: (function () { try { return getComputedStyle(el).color; } catch (e) { return null; } })(),
        });
      }
    } catch (e) {
      out.push({ error: String(e && e.message) });
    }
    return out;
  };

  /** Buttons / clickable text candidates for a regex (innermost matches first). */
  API.findText = function (opts) {
    const res = [];
    try {
      const rx = new RegExp(opts.pattern, opts.flags || 'i');
      const scope = opts.within ? document.querySelectorAll(opts.within) : [document];
      const seen = new Set();
      const nodes = [];
      const sel = 'button, a, [role="button"], .btn, .clickable, li, span, div, label, input[type="button"], input[type="submit"], td, h1, h2, h3, h4, p, b, u';
      for (const root of scope) {
        for (const el of root.querySelectorAll(sel)) {
          if (seen.has(el)) continue;
          seen.add(el);
          const t = textOf(el, 200);
          if (!t || t.length > 160) continue;
          if (!rx.test(t)) continue;
          if (!visible(el)) continue;
          const own = Array.prototype.some.call(el.children, (c) => rx.test(textOf(c, 200)) && visible(c));
          if (own) continue; // keep the innermost clickable text only
          const r = el.getBoundingClientRect();
          let pe = 'auto';
          try {
            pe = getComputedStyle(el).pointerEvents;
          } catch (e) {}
          res.push({
            tag: el.tagName,
            cls: (el.className || '').toString().slice(0, 60),
            id: el.id || null,
            text: t.slice(0, 120),
            x: Math.round(r.x + r.width / 2),
            y: Math.round(r.y + r.height / 2),
            w: Math.round(r.width),
            h: Math.round(r.height),
            pointerEvents: pe,
            disabled: !!el.disabled,
          });
        }
      }
      res.sort((a, b) => a.w * a.h - b.w * b.h);
    } catch (e) {
      res.push({ error: String(e && e.message) });
    }
    return res.slice(0, opts.max || 12);
  };

  // ------------------------------------------------------------------ EventBus probe
  API.busInstall = function (names) {
    const g = game();
    if (!g || !g.bus || typeof g.bus.on !== 'function') return false;
    if (window.__hfpbus && window.__hfpbus.installed) return true;
    const st = { installed: true, counts: {}, events: [], t0: performance.now() };
    window.__hfpbus = st;
    const scalars = ['kind', 'npcId', 'quest', 'counter', 'have', 'need', 'amount', 'total', 'level', 'inCombat', 'hit', 'crit', 'channel', 'text', 'phase', 'count', 'copper', 'hp', 'max', 'overkill', 'item'];
    for (const name of names) {
      try {
        g.bus.on(name, (p) => {
          try {
            st.counts[name] = (st.counts[name] || 0) + 1;
            const rec = { t: Math.round(performance.now() - st.t0), name };
            if (p && typeof p === 'object') {
              for (const k of scalars) {
                const v = p[k];
                if (typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean') rec[k] = v;
              }
              if (p.item && typeof p.item === 'object' && p.item.name) rec.item = p.item.name;
              if (p.mob && typeof p.mob === 'object') {
                rec.mobKind = p.mob.kind;
                rec.mobName = p.mob.name;
              }
              if (p.pos && typeof p.pos === 'object' && typeof p.pos.x === 'number') rec.pos = [Math.round(p.pos.x), Math.round(p.pos.z)];
            }
            if (st.events.length < 3000) st.events.push(rec);
          } catch (e) {}
        });
      } catch (e) {
        if (!st.errors) st.errors = [];
        st.errors.push(name + ': ' + e.message);
      }
    }
    return true;
  };

  API.busRead = function (reset) {
    const st = window.__hfpbus;
    if (!st) return null;
    const out = { counts: st.counts, events: st.events.slice(0, 1200), errors: st.errors || null, elapsed: Math.round(performance.now() - st.t0) };
    if (reset) st.events = [];
    return out;
  };

  // ------------------------------------------------------------------ misc probes
  /** Cheap content hash of the minimap canvas (detects zoom/redraw). */
  API.minimapStats = function () {
    try {
      const c = document.getElementById('minimap');
      if (!c) return null;
      const ctx = c.getContext('2d');
      if (!ctx) return { tag: 'no2d', w: c.width, h: c.height };
      const d = ctx.getImageData(0, 0, c.width, c.height).data;
      let sum = 0;
      let nonBlack = 0;
      for (let i = 0; i < d.length; i += 4 * 17) {
        const v = d[i] + d[i + 1] + d[i + 2];
        sum = (sum * 31 + v) >>> 0;
        if (v > 30) nonBlack++;
      }
      return { hash: sum, nonBlack, w: c.width, h: c.height, cssW: Math.round(c.getBoundingClientRect().width) };
    } catch (e) {
      return { error: String(e && e.message) };
    }
  };

  /** Player position only (cheap, used by the walking steering loop). */
  API.playerPos = function () {
    const g = game();
    try {
      if (g && g.player) {
        const v = vecOf(g.player.position || g.player.object3d);
        if (v) {
          const out = { x: v.x, y: v.y, z: v.z, yaw: num(g.player.yaw), moving: !!g.player.moving };
          const c = g.camera;
          if (c && c.position) {
            const fx = v.x - c.position.x;
            const fz = v.z - c.position.z;
            const len = Math.hypot(fx, fz);
            if (len > 0.2) out.camYaw = +Math.atan2(fx / len, fz / len).toFixed(4);
          }
          return out;
        }
      }
      const d = debug();
      if (d && typeof d.playerPos === 'function') return strip(d.playerPos());
      if (d && typeof d.snapshot === 'function') {
        const s = d.snapshot();
        if (s && s.player) return strip(s.player);
      }
    } catch (e) {}
    return null;
  };

  /** Used by --teleport only: single explicit, logged warp. */
  API.teleport = function (x, z) {
    const g = game();
    const d = debug();
    try {
      if (d && typeof d.teleport === 'function') {
        d.teleport(x, z);
        return 'debug.teleport';
      }
      if (g && g.player) {
        for (const fn of ['teleport', 'setPosition', 'warp']) {
          if (typeof g.player[fn] === 'function') {
            g.player[fn](x, 0, z);
            return 'player.' + fn;
          }
        }
        if (g.player.position && typeof g.player.position.set === 'function') {
          g.player.position.set(x, 0, z);
          return 'player.position.set';
        }
      }
    } catch (e) {
      return 'error: ' + e.message;
    }
    return null;
  };

  // ------------------------------------------------------------------ HUD fidelity (§F oracles)
  /** getBoundingClientRect + style for every contract HUD id (TEST_PLAN T-F1/T-F2). */
  API.hudRects = function () {
    const ids = ['player-frame', 'target-frame', 'buff-row', 'minimap-wrap', 'minimap', 'zone-label',
      'quest-tracker', 'chat-log', 'action-bars', 'xp-bar', 'bag-bar', 'floaters', 'markers',
      'nameplates', 'hud', 'ui-root'];
    const out = { viewport: { w: window.innerWidth, h: window.innerHeight }, rects: {} };
    for (const id of ids) {
      const el = document.getElementById(id);
      if (!el) { out.rects[id] = { exists: false }; continue; }
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      out.rects[id] = {
        exists: true, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height),
        right: Math.round(r.right), bottom: Math.round(r.bottom),
        display: cs.display, visibility: cs.visibility, opacity: cs.opacity, zIndex: cs.zIndex,
        fontFamily: (cs.fontFamily || '').slice(0, 80),
      };
    }
    return out;
  };

  /** XP text exactly per TEST_PLAN T-F3 oracle. */
  API.xpText = function () {
    try {
      const bar = document.getElementById('xp-bar');
      if (!bar) return { exists: false };
      const texts = [bar, ...bar.querySelectorAll('*')].map((e) => e.textContent || '');
      const hit = texts.find((t) => /XP:\s*\d+\/\d+/.test(t)) || null;
      const rx = hit ? /XP:\s*(\d+)\/(\d+)/.exec(hit) : null;
      const inner = bar.querySelector('div,span,i');
      const w = bar.getBoundingClientRect().width;
      const iw = inner ? inner.getBoundingClientRect().width : 0;
      return {
        exists: true,
        text: (bar.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 120),
        match: hit ? hit.replace(/\s+/g, ' ').trim().slice(0, 120) : null,
        have: rx ? Number(rx[1]) : null,
        need: rx ? Number(rx[2]) : null,
        fillRatio: w > 4 ? +(iw / w).toFixed(3) : null,
      };
    } catch (e) {
      return { error: String(e && e.message) };
    }
  };

  API.zoneLabel = function () {
    const el = document.getElementById('zone-label');
    return el ? { exists: true, text: el.textContent || '' } : { exists: false, text: '' };
  };

  /** Floating combat text children with computed colours (T-D3). */
  API.floaters = function () {
    const out = [];
    try {
      const host = document.getElementById('floaters');
      if (!host) return { exists: false, childCount: 0, children: out };
      for (const el of host.children) {
        if (out.length >= 24) break;
        const cs = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        out.push({
          text: (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 24),
          cls: (el.className || '').toString().slice(0, 40),
          color: cs.color, opacity: cs.opacity, x: Math.round(r.x), y: Math.round(r.y),
          visible: r.width > 0 && r.height > 0 && cs.opacity !== '0' && cs.display !== 'none',
        });
      }
      return { exists: true, childCount: host.children.length, children: out };
    } catch (e) {
      return { exists: !!document.getElementById('floaters'), error: String(e && e.message), childCount: 0, children: out };
    }
  };

  /** Hostile nameplates with computed colour + text (T-F6). */
  API.nameplates = function () {
    const out = [];
    try {
      const host = document.getElementById('nameplates');
      if (!host) return { exists: false, childCount: 0, children: out };
      for (const el of host.children) {
        if (out.length >= 12) break;
        out.push({ text: textOf(el, 60), cls: (el.className || '').toString().slice(0, 40), color: getComputedStyle(el).color, visible: visible(el) });
      }
      return { exists: true, childCount: host.children.length, children: out };
    } catch (e) {
      return { exists: !!document.getElementById('nameplates'), error: String(e && e.message), childCount: 0, children: out };
    }
  };

  /** Chat lines with the computed channel colour (T-F8). */
  API.chatLines = function () {
    const out = [];
    try {
      const host = document.getElementById('chat-log');
      if (!host) return { exists: false, lines: out, rawLines: [] };
      const walk = (el) => {
        for (const c of el.children) {
          if (out.length >= 40) return;
          if (c.children.length) walk(c);
          else {
            const t = (c.textContent || '').replace(/\s+/g, ' ').trim();
            if (t) out.push({ text: t.slice(0, 160), color: getComputedStyle(c).color, cls: (c.className || '').toString().slice(0, 30) });
          }
        }
      };
      walk(host);
      const raw = (host.innerText || '').split('\n').map((s) => s.trim()).filter(Boolean).slice(-20);
      return { exists: true, lines: out, rawLines: raw };
    } catch (e) {
      return { exists: !!document.getElementById('chat-log'), error: String(e && e.message), lines: out, rawLines: [] };
    }
  };

  /** Tooltip palette proxy (T-F9 machine half). */
  API.tooltipStyle = function () {
    try {
      const el = document.getElementById('tooltip') || document.querySelector('.tooltip');
      if (!el) return { exists: false };
      const cs = getComputedStyle(el);
      return { exists: true, visible: visible(el), bg: cs.backgroundColor, border: cs.borderColor, color: cs.color, text: textOf(el, 120) };
    } catch (e) {
      return { exists: false, error: String(e && e.message) };
    }
  };

  /** Font substitution telemetry (Appendix 2 proxy). */
  API.fontReport = function () {
    const out = { checks: {}, hudFont: null, status: null };
    try {
      out.status = document.fonts ? String(document.fonts.status) : null;
      for (const fam of ['"FRIZ"', 'Cinzel', '"EB Garamond"', 'MedievalSharp', 'Georgia', 'serif']) {
        try { out.checks[fam] = document.fonts ? document.fonts.check('12px ' + fam) : null; } catch (e) { out.checks[fam] = 'err'; }
      }
      const hud = document.getElementById('hud') || document.getElementById('ui-root');
      out.hudFont = hud ? getComputedStyle(hud).fontFamily.slice(0, 90) : null;
    } catch (e) {
      out.error = String(e && e.message);
    }
    return out;
  };

  /** JS heap drift (T-G2). */
  API.memory = function () {
    try {
      const m = performance.memory || null;
      return { available: !!m, usedJSHeapSize: m ? m.usedJSHeapSize : null, totalJSHeapSize: m ? m.totalJSHeapSize : null, now: Math.round(performance.now()) };
    } catch (e) {
      return { available: false, error: String(e && e.message) };
    }
  };

  /** Audio proxy (Appendix 2): counts AudioContexts the game creates via the init-script hook. */
  API.audioState = function () {
    try {
      const a = window.__hfaudio || null;
      if (!a) return { available: false };
      const states = a.instances.map((i) => i.state);
      return { available: true, created: a.created, states, running: states.filter((s) => s === 'running').length, suspended: states.filter((s) => s === 'suspended').length };
    } catch (e) {
      return { available: false, error: String(e && e.message) };
    }
  };

  /**
   * Scene-region census for world-content tests with no system API yet (vineyard crates, Defias
   * camps, Garrick shack): walks the live scene graph, reports meshes inside a world radius
   * clustered into 2 m cells with their material colours. Read-only.
   */
  API.regionCensus = function (opts) {
    const g = game();
    const out = { ok: false, x: opts.x, z: opts.z, radius: opts.radius, meshes: 0, clusters: [], clusterCount: 0, names: {} };
    try {
      if (!g || !g.scene) return out;
      const R = opts.radius || 20;
      const cells = new Map();
      let visited = 0;
      const tmp = new g.camera.position.constructor();
      g.scene.traverse((o) => {
        if (++visited > 40000) return;
        if (!(o.isMesh || o.isSprite || o.isPoints)) return;
        try { o.getWorldPosition(tmp); } catch (e) { return; }
        if (Math.hypot(tmp.x - opts.x, tmp.z - opts.z) > R) return;
        out.meshes++;
        const key = Math.round(tmp.x / 2) + ':' + Math.round(tmp.z / 2);
        const c = cells.get(key) || { x: +tmp.x.toFixed(1), z: +tmp.z.toFixed(1), n: 0, colors: {}, names: {} };
        c.n++;
        try {
          for (const m of [].concat(o.material || [])) {
            if (m && m.color && m.color.getHexString) {
              const hx = '#' + m.color.getHexString();
              c.colors[hx] = (c.colors[hx] || 0) + 1;
            }
          }
        } catch (e) {}
        const nm = o.name || o.type;
        c.names[nm] = (c.names[nm] || 0) + 1;
        out.names[nm] = (out.names[nm] || 0) + 1;
        cells.set(key, c);
      });
      out.clusters = Array.from(cells.values()).sort((a, b) => b.n - a.n).slice(0, 40);
      out.clusterCount = cells.size;
      out.ok = true;
      return out;
    } catch (e) {
      out.error = String(e && e.message);
      return out;
    }
  };

  /** Named-object audit of the scene graph (world-content debugging, read-only). */
  API.sceneNames = function () {
    const g = game();
    const out = { ok: false, named: [], rootChildren: 0 };
    try {
      if (!g || !g.scene) return out;
      out.rootChildren = g.scene.children.length;
      let i = 0;
      g.scene.traverse((o) => {
        if (i++ > 20000) return;
        if (o.name) out.named.push({ name: o.name, type: o.type, children: o.children.length });
      });
      out.named = out.named.slice(0, 200);
      out.ok = true;
      return out;
    } catch (e) {
      out.error = String(e && e.message);
      return out;
    }
  };

  /**
   * B2 geometry probe (Director ruling 2026-12-05): the lettered NORTHSHIRE gate sign is a real
   * box mesh whose MATERIAL is built by Mats.sign(['NORTHSHIRE']) and therefore named
   * 'signNORTHSHIRE...' (Mats.ts uni() naming). Std/σ can never see lettering (letters drive σ UP),
   * so flatness-based B2 checks are structurally blind. This probe instead measures GEOMETRY at a
   * verified pose: locate every mesh with a sign material, project its world bounding box through
   * the live camera, and report screen-area fraction, lower-third occupancy, camera distance, and
   * whether it sits in front of the abbey tower (the exact B2 failure mode: the third-person camera
   * sits behind the player at the plaza, so the gate sign looms between camera and tower).
   * Read-only: no state mutation, no game APIs called.
   */
  // HARNESS-15: the UI state a graded capture must be checked against BEFORE the shutter.
  // #death-overlay dims the world ON PURPOSE (Hud.ts:191-196) — an exposure oracle that eats a
  // death screen scores correct game behaviour as a renderer defect (this laundered two T-V1
  // FAILs in harness_b2). Reads the same public debug snapshot the HUD state derives from.
  API.uiState = function () {
    const out = { ok: false, hp: null, hpMax: null, dead: null, overlays: {}, deathState: false, camera: null, player: null, camDist: null, gamePhase: null, error: null };
    try {
      const g = game();
      if (g && g.camera && g.camera.position) out.camera = { x: +g.camera.position.x.toFixed(2), y: +g.camera.position.y.toFixed(2), z: +g.camera.position.z.toFixed(2) };
      if (g && g.player && g.player.position) out.player = { x: +g.player.position.x.toFixed(2), y: +g.player.position.y.toFixed(2), z: +g.player.position.z.toFixed(2) };
      if (out.camera && out.player) {
        out.camDist = +Math.hypot(out.camera.x - out.player.x, out.camera.y - out.player.y, out.camera.z - out.player.z).toFixed(2);
        // Camera pitch, measured (deg below horizon of the camera->player look vector). Director
        // 2026-12-05: teleport({seat:true}) changes pitch to ~20.6 deg and STAYS for the session
        // (never given back), while resting pitch is ~14.1. Pose cards must show their own pitch
        // so a silently-seated session cannot masquerade as the resting framing it names.
        const horiz = Math.hypot(out.camera.x - out.player.x, out.camera.z - out.player.z);
        out.camPitchDeg = +((Math.atan2(out.camera.y - out.player.y, horiz) * 180) / Math.PI).toFixed(2);
        // SPRING CONVERGENCE, measured: the camera chases player.camDist through a spring, so a
        // read right after a warp describes a TRANSIT (measured 18-21 m vs resting ~8). The gate
        // waits for the camera's ACTUAL distance to agree with the player's WANTED distance —
        // a settle that measures what it names (Director 2026-12-05) instead of counting frames.
        // NOTE (live-measured): actual camDist NEVER equals player.camDist at rest — the eye
        // offset adds a constant (~0.6 m), so agreement-with-wanted is fiction as a settle
        // criterion. Harness-side springSettle uses a VELOCITY criterion instead (transit is
        // over when the camera stops moving), which is what the name actually claims.
        const wanted = g && g.player && typeof g.player.camDist === 'number' ? g.player.camDist : null;
        if (wanted != null) out.wantedCamDist = +wanted.toFixed(2);
      }
      // BOOT/POSING FACTS (Director census 2026-12-05): the governor merge skips instances ABOVE
      // the current tier AT PLACEMENT and never reloads — what a still contains is a property of
      // the build+tier it was graded on (adaptive-default shipped = 80 meshes; a pre-governor
      // branch build booted full = 98). Every graded card carries tier + live forma census so a
      // frame can never be mistaken for a different tree's framing.
      try {
        out.urlTier = new URLSearchParams(window.location.search).get('tier') || null;
        if (g && g.quality) out.tier = g.quality.tier || null;
        if (g && g.scene) {
          let root = null;
          for (const c of g.scene.children) if (c && c.name === 'formaProps') { root = c; break; }
          if (root) {
            let meshes = 0, visible = 0, visibleNaive = 0, trisPlaced = 0, trisVisible = 0;
            root.traverse((o) => {
              if (!o.isMesh) return;
              meshes++;
              if (o.visible === true) visibleNaive++; // mesh's OWN flag only — the control reading
              let v = o.visible, q = o.parent;
              while (v && q) { v = q.visible; q = q.parent; }
              const geo = o.geometry;
              const n = geo ? (geo.index ? geo.index.count : (geo.attributes && geo.attributes.position ? geo.attributes.position.count : 0)) : 0;
              const inst = o.isInstancedMesh ? o.count : 1;
              const t = Math.floor(n / 3) * inst;
              trisPlaced += t;
              if (v) { visible++; trisVisible += t; }
            });
            // THREE readings, each earning its keep (measured main@0071eab, tier_census.cjs):
            //  · locked ?tier=X: placed==visible==visibleNaive==effective (53/53/53, 80/80/80).
            //  · adaptive after the governor steps: visible(ANCESTOR-WALKED)==effective 53 while
            //    naive==98 — FormaProps toggles .visible on the PACK ROOT (a Group), so 11 named
            //    groups read hidden while every mesh flag stays true. visibleNaive==visible only
            //    when no group hides anything; their gap IS the group-toggle, artifact-visible.
            //  framingCheck compares `visible` (the EFFECTIVE count) — deliberately: it is what
            //    the player sees. trisPlaced vs trisVisible keep the placement-vs-toggle class split.
            out.forma = { placed: meshes, visible, visibleNaive, trisPlaced, trisVisible };
          }
        }
      } catch (e) { /* facts are card sugar; never block the state read */ }
      if (g && typeof g.phase === 'string') out.gamePhase = g.phase;
      const d = debug();
      if (d && typeof d.snapshot === 'function') {
        const s = d.snapshot();
        if (s && s.combat) { out.hp = s.combat.hp; out.hpMax = s.combat.hpMax; out.dead = !!s.combat.dead; }
      }
      for (const id of ['death-overlay', 'esc-menu', 'hit-vignette']) {
        const el = document.getElementById(id);
        let vis = false;
        if (el) {
          const cs = window.getComputedStyle(el);
          vis = !el.classList.contains('hidden') && cs.display !== 'none' && cs.opacity !== '0' && cs.visibility !== 'hidden';
        }
        out.overlays[id] = vis;
      }
      out.deathState = !!out.dead || !!out.overlays['death-overlay'];
      out.menuOpen = !!out.overlays['esc-menu'];
      out.ok = true;
      return out;
    } catch (e) { out.error = String(e && e.message); return out; }
  };
  API.signPlane = function (opts) {
    const g = game();
    const out = { ok: false, planes: [], tower: null, camera: null, player: null, camDist: null, scanned: 0, error: null };
    try {
      if (!g || !g.scene || !g.camera) return (out.error = 'scene/camera missing'), out;
      const cam = g.camera;
      const W = window.innerWidth;
      const H = window.innerHeight;
      const towerW = (opts && opts.towerWorld) || { x: 0, y: 12, z: -2 };
      const towerP = proj(cam, towerW.x, towerW.y, towerW.z);
      out.tower = towerP ? { ...towerP, world: towerW } : null;
      out.camera = { x: +cam.position.x.toFixed(2), y: +cam.position.y.toFixed(2), z: +cam.position.z.toFixed(2) };
      // B40 (Director): the PLAYER is not the CAMERA — PlayerAvatar.ts:37 camDist=7.4 parks the
      // camera 7.4 m behind the player. Every observation carries both, so no reader can confuse
      // "where the player stands" with "what the camera sees" (that confusion cost B2 three rounds).
      const ply = API.playerPos();
      if (ply) {
        out.player = { x: +ply.x.toFixed(2), y: +(ply.y || 0).toFixed(2), z: +ply.z.toFixed(2) };
        out.camDist = +Math.hypot(out.camera.x - ply.x, out.camera.y - (ply.y || out.camera.y), out.camera.z - ply.z).toFixed(2);
      }
      let visited = 0;
      g.scene.traverse((o) => {
        if (++visited > 40000) return;
        if (!o.isMesh || !o.visible || !o.geometry) return;
        let hit = null;
        try {
          for (const m of [].concat(o.material || [])) {
            if (!m) continue;
            if (m.name && /^sign/i.test(m.name)) { hit = 'material:' + m.name; break; }
            // Live-verified 2026-12-05: Mats.uni()/lam() do NOT assign material.name at runtime.
            // The signature of a lettered sign slab is MeshBasicMaterial carrying the 256×128
            // signTexture canvas (ProceduralTextures.signTexture makeCanvas(256,128)). Require both.
            const img = m.map && m.map.image;
            if (m.type === 'MeshBasicMaterial' && img && img.width === 256 && img.height === 128) hit = 'tex256x128@MeshBasicMaterial';
          }
        } catch (e) {}
        if (!hit) return;
        try {
          o.updateWorldMatrix(true, false);
          if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
          const bb = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld);
          const w0 = bb.max.x - bb.min.x, h0 = bb.max.y - bb.min.y, d0 = bb.max.z - bb.min.z;
          // thin lettered-sign slab only (the gate NORTHSHIRE is 3.6×1.5×0.12): a 256×128 Basic
          // texture on anything fat or huge is not the B2 plane and must not be measured as it.
          if (!(w0 >= 2.2 && w0 <= 6 && h0 >= 0.6 && h0 <= 3 && d0 <= 0.5)) return;
          const xs = [bb.min.x, bb.max.x];
          const ys = [bb.min.y, bb.max.y];
          const zs = [bb.min.z, bb.max.z];
          let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, depthSum = 0, depthN = 0, anyFront = false;
          for (const x of xs) for (const y of ys) for (const z of zs) {
            const p = proj(cam, x, y, z);
            if (!p || p.depth <= 0) continue;
            anyFront = true;
            minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
            minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
            depthSum += p.depth; depthN++;
          }
          if (!depthN || !anyFront) return;
          const wpx = bb.max.x - bb.min.x, hpx = bb.max.y - bb.min.y;
          const rw = Math.max(0, Math.min(maxX, W) - Math.max(minX, 0));
          const rh = Math.max(0, Math.min(maxY, H) - Math.max(minY, 0));
          const screenAreaFrac = +((rw * rh) / (W * H)).toFixed(3);
          // lower third occupancy: rect area inside y > 2H/3 (the B2 symptom is "fills the lower third")
          const ltY = Math.max(minY, (2 * H) / 3);
          const lowerThirdFrac = +((rw * Math.max(0, Math.min(maxY, H) - ltY)) / (W * (H / 3))).toFixed(3);
          const depth = +(depthSum / depthN).toFixed(3);
          const ctr = { x: (bb.min.x + bb.max.x) / 2, y: (bb.min.y + bb.max.y) / 2, z: (bb.min.z + bb.max.z) / 2 };
          const dist = Math.hypot(out.camera.x - ctr.x, out.camera.y - ctr.y, out.camera.z - ctr.z);
          // Derived worst-band (Director ask #1 / B40): where the PLAYER must stand for the follow
          // camera to cross this slab — the sentence the game fix is written against ("player at
          // z ≈ 20–22"). band = slab z-extent ±0.5 m translated by the measured camera->player vector.
          let playerBand = null;
          if (ply && out.camDist) {
            const ux = ply.x - out.camera.x, uy = (ply.y || out.camera.y) - out.camera.y, uz = ply.z - out.camera.z;
            const ul = Math.hypot(ux, uy, uz);
            if (ul > 0.5) {
              const k = out.camDist / ul;
              playerBand = {
                playerAt: [+(out.camera.x + ux * k).toFixed(1), +(out.camera.y + uy * k).toFixed(1), +(out.camera.z + uz * k).toFixed(1)],
                playerZwhereCameraCrossesSlab: [
                  +((bb.min.z - 0.5 + uz * k) <= (bb.max.z + 0.5 + uz * k) ? bb.min.z - 0.5 + uz * k : bb.max.z + 0.5 + uz * k).toFixed(1),
                  +((bb.min.z - 0.5 + uz * k) <= (bb.max.z + 0.5 + uz * k) ? bb.max.z + 0.5 + uz * k : bb.min.z - 0.5 + uz * k).toFixed(1),
                ],
              };
            }
          }
          out.planes.push({
            // Identity (Director ask #3): mesh name if the scene graph has one + the material
            // signature; world center makes each plane attributable to a call site in src/world/.
            id: (o.name ? o.name + '/' : 'unnamed/') + hit,
            worldW: +wpx.toFixed(2), worldH: +hpx.toFixed(2), dist: +dist.toFixed(2),
            center: [+ctr.x.toFixed(1), +ctr.y.toFixed(1), +ctr.z.toFixed(1)],
            screenAreaFrac, lowerThirdFrac, depth, playerBand,
            onScreen: rw > 2 && rh > 2,
            inFrontOfTower: !!(out.tower && out.tower.depth != null && depth < out.tower.depth),
          });
        } catch (e) {}
      });
      out.scanned = visited;
      out.ok = true;
      return out;
    } catch (e) {
      out.error = String(e && e.message);
      return out;
    }
  };

  return API;
}

const AUDIO_HOOK = `(() => {
  // read-only instrumentation: count AudioContexts the game creates (Appendix 2 audio proxy)
  try {
    if (window.__hfaudio) return;
    const st = (window.__hfaudio = { created: 0, instances: [] });
    const patch = (Name) => {
      const Orig = window[Name];
      if (typeof Orig !== 'function') return;
      const Wrapped = function (...a) {
        const inst = new Orig(...a);
        st.created++;
        st.instances.push({ name: Name, get state() { try { return inst.state; } catch (e) { return 'unknown'; } } });
        return inst;
      };
      Wrapped.prototype = Orig.prototype;
      window[Name] = Wrapped;
    };
    patch('AudioContext');
    patch('webkitAudioContext');
  } catch (e) {}
})();`;

const PROBE_SOURCE = `window.__hfp = (${probeLibrary.toString()})();
${AUDIO_HOOK}`;

// ---------------------------------------------------------------- node-side wrappers
/** Evaluate a page fn, never throw; records a finding on failure. */
async function safeEval(ctx, label, fn, arg) {
  try {
    const value = await ctx.page.evaluate(fn, arg);
    return { ok: true, value };
  } catch (e) {
    const msg = String((e && e.message) || e).split('\n')[0].slice(0, 300);
    ctx.findings.add('P2', `probe-failed-${label}`, `Probe ${label} threw`, msg, { label });
    return { ok: false, value: null, error: msg };
  }
}

async function installProbe(ctx) {
  try {
    await ctx.page.addInitScript({ content: PROBE_SOURCE });
    return true;
  } catch (e) {
    ctx.findings.add('P1', 'probe-init-script-failed', 'Harness probe library could not be injected', String(e && e.message));
    return false;
  }
}

/** After navigation the init script has run, but verify the probe object really exists. */
async function ensureProbe(ctx) {
  const r = await safeEval(ctx, 'probe-present', () => !!window.__hfp);
  if (r.ok && r.value) return true;
  // fallback: inject as a real <script> tag post-navigation
  try {
    await ctx.page.addScriptTag({ content: PROBE_SOURCE });
    const r2 = await ctx.page.evaluate(() => !!window.__hfp);
    if (r2) {
      ctx.log('probe: injected via addScriptTag fallback (init script did not take)');
      return true;
    }
  } catch {}
  ctx.findings.add('P1', 'probe-missing', 'Harness probe library is not present in the page', 'window.__hfp is undefined after injection — DOM/scene snapshots degrade to screenshot-only evidence.');
  return false;
}

async function snapshot(ctx, opts = {}) {
  const r = await safeEval(ctx, 'snapshot', (o) => (window.__hfp ? window.__hfp.snapshot(o) : { ok: false, probeMissing: true }), opts);
  return r.value;
}

async function playerPos(ctx) {
  const r = await safeEval(ctx, 'player-pos', () => (window.__hfp ? window.__hfp.playerPos() : null));
  return r.value;
}

async function domState(ctx) {
  const r = await safeEval(ctx, 'dom-state', () => (window.__hfp ? window.__hfp.domState() : null));
  return r.value;
}

/** Cheap loop-friendly read (player, target, hp, nearest mobs, floater/marker counts, bus counts). */
async function light(ctx) {
  const r = await safeEval(ctx, 'light', () => (window.__hfp ? window.__hfp.light() : null));
  return r.value;
}

async function findText(ctx, pattern, { flags = 'i', within = null, max = 12 } = {}) {
  const r = await safeEval(ctx, `find-text-${pattern}`, (o) => (window.__hfp ? window.__hfp.findText(o) : []), { pattern, flags, within, max });
  return (r.value || []).filter((x) => !x.error);
}

async function markers(ctx) {
  const r = await safeEval(ctx, 'marker-dom', () => (window.__hfp ? window.__hfp.markerDom() : []));
  return r.value || [];
}

async function installBusProbe(ctx, names) {
  const r = await safeEval(ctx, 'bus-install', (n) => (window.__hfp ? window.__hfp.busInstall(n) : false), names);
  return !!r.value;
}

async function readBus(ctx, reset = false) {
  const r = await safeEval(ctx, 'bus-read', (resetArg) => (window.__hfp ? window.__hfp.busRead(resetArg) : null), reset);
  return r.value;
}

async function minimapStats(ctx) {
  const r = await safeEval(ctx, 'minimap-stats', () => (window.__hfp ? window.__hfp.minimapStats() : null));
  return r.value;
}

/** One-shot HUD/DOM oracle bundle for the §F tests (never throws). */
async function hudRects(ctx) {
  const r = await safeEval(ctx, 'hud-rects', () => (window.__hfp ? window.__hfp.hudRects() : null));
  return r.value;
}
async function xpText(ctx) {
  const r = await safeEval(ctx, 'xp-text', () => (window.__hfp ? window.__hfp.xpText() : null));
  return r.value;
}
async function zoneLabel(ctx) {
  const r = await safeEval(ctx, 'zone-label', () => (window.__hfp ? window.__hfp.zoneLabel() : null));
  return r.value;
}
async function floaters(ctx) {
  const r = await safeEval(ctx, 'floaters', () => (window.__hfp ? window.__hfp.floaters() : null));
  return r.value;
}
async function nameplates(ctx) {
  const r = await safeEval(ctx, 'nameplates', () => (window.__hfp ? window.__hfp.nameplates() : null));
  return r.value;
}
async function chatLines(ctx) {
  const r = await safeEval(ctx, 'chat-lines', () => (window.__hfp ? window.__hfp.chatLines() : null));
  return r.value;
}
async function tooltipStyle(ctx) {
  const r = await safeEval(ctx, 'tooltip-style', () => (window.__hfp ? window.__hfp.tooltipStyle() : null));
  return r.value;
}
async function fontReport(ctx) {
  const r = await safeEval(ctx, 'font-report', () => (window.__hfp ? window.__hfp.fontReport() : null));
  return r.value;
}
async function memory(ctx) {
  const r = await safeEval(ctx, 'memory', () => (window.__hfp ? window.__hfp.memory() : null));
  return r.value;
}
async function audioState(ctx) {
  const r = await safeEval(ctx, 'audio-state', () => (window.__hfp ? window.__hfp.audioState() : null));
  return r.value;
}
async function regionCensus(ctx, x, z, radius = 20) {
  const r = await safeEval(ctx, 'region-census', (o) => (window.__hfp ? window.__hfp.regionCensus(o) : null), { x, z, radius });
  return r.value;
}
async function sceneNames(ctx) {
  const r = await safeEval(ctx, 'scene-names', () => (window.__hfp ? window.__hfp.sceneNames() : null));
  return r.value;
}
async function signPlane(ctx, opts = {}) {
  const r = await safeEval(ctx, 'sign-plane', (o) => (window.__hfp ? window.__hfp.signPlane(o) : null), opts);
  return r.value;
}

async function uiState(ctx) {
  const r = await safeEval(ctx, 'ui-state', () => (window.__hfp ? window.__hfp.uiState() : null));
  return r.value;
}

async function teleport(ctx, x, z) {
  const r = await safeEval(ctx, 'teleport', (a) => (window.__hfp ? window.__hfp.teleport(a.x, a.z) : null), { x, z });
  return r.value;
}

/**
 * HUD text-legibility probe at the live viewport (Director B9: names/namesplates/chat/action-bar
 * text illegible at 1280×720; target frame shows no readable name/level). Self-contained page eval
 * (no __hfp dependency). For every critical HUD node it finds the SMALLEST font actually used by a
 * text-bearing leaf, its colour and the effective background luminance, and reports the contrast.
 * Also inspects nameplates and whether the target frame currently carries a readable name + level.
 * Read-only; never throws (safeEval records a P2 and returns null).
 */
async function hudLegibility(ctx) {
  const r = await safeEval(ctx, 'hud-legibility', () => {
    const parseRGB = (s) => {
      const m = /rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\s*\)/.exec(s || '');
      return m ? { r: +m[1], g: +m[2], b: +m[3], a: m[4] == null ? 1 : +m[4] } : null;
    };
    const lum = (c) => (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b);
    // effective background = first opaque ancestor colour (skips fully/partially transparent ones)
    const bgLum = (el) => {
      let e = el;
      for (let i = 0; i < 8 && e; i++) {
        const c = parseRGB(getComputedStyle(e).backgroundColor);
        if (c && c.a > 0.5) return lum(c);
        e = e.parentElement;
      }
      return 0;
    };
    const fontSizePx = (el) => {
      const fs = getComputedStyle(el).fontSize;
      const n = parseFloat(fs);
      if (/px$/.test(fs) || !isNaN(n)) return n;
      if (/em$/.test(fs)) return n * 16;
      return isNaN(n) ? null : n;
    };
    // smallest font across text-bearing descendants of a node (the text you actually have to read).
    // CHEAP: capped descendant scan, no per-element layout (getClientRects) — safe to call even
    // mid-combat on a CPU-starved SwiftShader page without hanging the renderer.
    const inspect = (el) => {
      const cs = getComputedStyle(el);
      let minFont = fontSizePx(el);
      let leaf = el;
      const kids = Array.from(el.querySelectorAll('*'));
      const cap = kids.length > 40 ? kids.slice(0, 40) : kids;
      for (const lf of cap) {
        const t = (lf.textContent || '').trim();
        if (!t) continue;
        const f = fontSizePx(lf);
        if (f != null && (minFont == null || f < minFont)) {
          minFont = f;
          leaf = lf;
        }
      }
      const textColor = parseRGB(getComputedStyle(leaf).color);
      const bg = bgLum(el);
      const tL = textColor ? lum(textColor) : 0;
      return {
        fontSizePx: minFont != null ? +minFont.toFixed(1) : null,
        color: getComputedStyle(leaf).color,
        bgLum: +bg.toFixed(1),
        textLum: +tL.toFixed(1),
        contrast: textColor ? +Math.abs(tL - bg).toFixed(1) : null,
        text: (el.textContent || '').trim().slice(0, 60),
        textLen: (el.textContent || '').trim().length,
        visible: cs.display !== 'none' && cs.visibility !== 'hidden' && +cs.opacity > 0.05 && el.offsetHeight > 0 && el.offsetWidth > 0,
      };
    };
    const ids = ['player-frame', 'target-frame', 'chat-log', 'action-bars', 'xp-bar', 'zone-label', 'quest-tracker', 'bag-bar'];
    const nodes = {};
    const presentIds = [];
    for (const id of ids) {
      const el = document.getElementById(id);
      if (!el) {
        nodes[id] = { exists: false };
        continue;
      }
      presentIds.push(id);
      nodes[id] = { exists: true, ...inspect(el) };
    }
    // nameplates: mob/NPC name labels rendered above heads
    const npEls = Array.from(document.querySelectorAll('#nameplates > *, .nameplate'));
    const np = { count: npEls.length, fonts: [], texts: [], contrast: [] };
    for (const el of npEls.slice(0, 12)) {
      const info = inspect(el);
      if (info.fontSizePx != null) np.fonts.push(info.fontSizePx);
      np.texts.push(info.text);
      if (info.contrast != null) np.contrast.push(info.contrast);
    }
    // target frame: does it carry a readable name AND a level number while something is targeted?
    const tf = document.getElementById('target-frame');
    const target = { exists: !!tf, hasName: false, hasLevel: false, text: '' };
    if (tf) {
      target.text = (tf.textContent || '').trim().slice(0, 80);
      target.hasLevel = /\b(\d{1,2})\b/.test(target.text);
      target.hasName = target.text.replace(/\d+/g, '').replace(/[^a-zA-Z]/g, '').length >= 3;
    }
    return {
      viewport: { w: window.innerWidth, h: window.innerHeight },
      nodes,
      presentIds,
      nameplate: {
        count: np.count,
        minFont: np.fonts.length ? Math.min(...np.fonts) : null,
        maxFont: np.fonts.length ? Math.max(...np.fonts) : null,
        minContrast: np.contrast.length ? Math.min(...np.contrast) : null,
        sample: np.texts.filter(Boolean).slice(0, 4),
      },
      target,
    };
  });
  return r.value;
}

module.exports = {
  PROBE_SOURCE,
  hudRects,
  hudLegibility,
  xpText,
  zoneLabel,
  floaters,
  nameplates,
  chatLines,
  tooltipStyle,
  fontReport,
  memory,
  audioState,
  regionCensus,
  sceneNames,
  signPlane,
  uiState,
  installProbe,
  ensureProbe,
  safeEval,
  snapshot,
  light,
  playerPos,
  domState,
  findText,
  markers,
  installBusProbe,
  readBus,
  minimapStats,
  teleport,
};
