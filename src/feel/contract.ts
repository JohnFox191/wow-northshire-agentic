/**
 * combat-feel lane — the SHARED SEAM. Owned by the lane orchestrator (L2). Lane children import
 * from this file and NEVER edit it: it is the only place in the lane that augments the frozen
 * `BusEvents` map, which is what keeps three parallel workers from declaring the same row twice
 * (a duplicate interface member is a compile error, and a compile error in a merged lane is a
 * merge nobody can bisect).
 *
 * The augmentation uses the escape hatch `src/state/types.ts` documents (lowercase.dotted names,
 * declared in exactly one file). The frozen contract file itself is untouched.
 */
import type * as THREE from 'three';
import type { MobHandle } from '../state/types';

declare module '../state/types' {
  interface BusEvents {
    /** An ability actually fired (rage/GCD/validity all passed). VFX reads `id` + where. */
    'ability.cast': AbilityCastFx;
    /** Charge leap started: VFX lays the rush trail along from → to. */
    'charge.begin': ChargeBeginFx;
    /** A mob has BEGUN its wind-up: the hit lands `windup` seconds later. Pre-tell, not the hit. */
    'mob.telegraph': TelegraphFx;
    /** Request a rotation-only camera punch (DEGREES, clamped by the consumer to ±PUNCH_LIMIT_DEG). */
    'fx.punch': CameraPunchFx;
    /** Request a micro-slow-mo on the sim clock (the punch lands harder when the world stutters). */
    'fx.hitstop': HitStopFx;
    /** A wearable changed the hero's appearance and/or its combat wrappers. */
    'gear.equipped': GearEquippedFx;
    /** The warrior gained health out of band (bandage, food). The text layer colours it green. */
    'player.healed': { amount: number };
  }
}

export interface AbilityCastFx {
  id: string;
  name: string;
  /** world position of the caster's chest (a same-frame borrowed reference — clone before storing) */
  pos: THREE.Vector3;
  /** effect radius in metres (0 for single-target casts) */
  radius: number;
}

export interface ChargeBeginFx {
  from: THREE.Vector3;
  to: THREE.Vector3;
  mob: MobHandle;
}

export interface TelegraphFx {
  mob: MobHandle;
  /** seconds until the swing lands */
  windup: number;
}

export interface CameraPunchFx {
  /** degrees, +pitch looks up */
  pitch: number;
  /** degrees, +yaw looks left */
  yaw: number;
  /** degrees, screen roll */
  roll: number;
  /** seconds the punch takes to ease back out (default PUNCH_RECOVER_S) */
  recover?: number;
}

export interface HitStopFx {
  /** real seconds the sim clock stays slowed */
  seconds: number;
  /** multiplier applied to sim dt while slowed (0.12 ≈ a 2-3 frame freeze at 30-60 fps) */
  scale: number;
}

export interface GearEquippedFx {
  itemId: string;
  name: string;
  slot: string;
  /** what the visual layer actually attached: 'sword' | 'shield' | 'pauldron' | 'cloak' | ... */
  visual: string;
  damageBonus: number;
  /** 0..0.5 incoming-damage reduction */
  armor: number;
  /** swing damage after the change, for the equip floater/tooltip */
  swingDamage: number;
}

// ---------------------------------------------------------------- tuning

/** Hard ceiling on any single-axis camera punch, degrees. The camera-collision lane owns the
 *  POSITION of the camera; this lane may only rotate it, and only this little. */
export const PUNCH_LIMIT_DEG = 2;
/** seconds for a punch to ease back to level */
export const PUNCH_RECOVER_S = 0.16;

/** Real seconds of micro-slow-mo on a crit. */
export const HITSTOP_SECONDS = 0.075;
/** sim-dt multiplier during the hitstop. */
export const HITSTOP_SCALE = 0.12;
/** Never start a hitstop when the frame is already this long (seconds): on a 10 fps box a freeze
 *  is indistinguishable from the stutter that is already there, and it would only add latency. */
export const HITSTOP_MAX_FRAME = 0.055;

/** Wind-up the mob shows before its swing lands (sim seconds). */
export const MOB_WINDUP_S = 0.42;

// ---------------------------------------------------------------- url seams (evidence only)

export interface FeelFlags {
  /** 'off' disables hitstop entirely, 'force' ignores the long-frame guard (bench/evidence). */
  hitstop: 'default' | 'off' | 'force';
  /** 'off' disables the camera punch. */
  punch: 'default' | 'off';
  /** 'off' disables the VFX juice layer (A/B capture). */
  juice: 'default' | 'off';
  /** 'off' disables the wearable-visual + equip layer (A/B capture). */
  gear: 'default' | 'off';
  /** 'off' disables the combat-text layer (A/B capture). */
  text: 'default' | 'off';
}

const search = typeof location === 'undefined' ? '' : location.search;

export const FEEL: FeelFlags = (() => {
  const p = new URLSearchParams(search);
  const hs = (p.get('hitstop') || '').toLowerCase();
  const off = (k: string): boolean => p.get(k) !== null && p.get(k) !== '1' && p.get(k) !== 'on';
  return {
    hitstop: hs === 'off' ? 'off' : hs === 'force' ? 'force' : 'default',
    punch: (p.get('punch') || '').toLowerCase() === 'off' ? 'off' : 'default',
    // `?juice=off` / `?gear=off` / `?text=off` render the PRE-LANE look from the SAME artifact,
    // which is what makes an honest before/after pair out of one build instead of two checkouts.
    juice: off('juice') ? 'off' : 'default',
    gear: off('gear') ? 'off' : 'default',
    text: off('text') ? 'off' : 'default',
  };
})();

/** Clamps a requested punch to the lane's angular budget, axis by axis. */
export function clampPunchDeg(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  return deg > PUNCH_LIMIT_DEG ? PUNCH_LIMIT_DEG : deg < -PUNCH_LIMIT_DEG ? -PUNCH_LIMIT_DEG : deg;
}
