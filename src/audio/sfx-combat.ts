/**
 * sfx-combat — OWNED EXCLUSIVELY by the L3 worker `sfx-combat`.
 * Combat earcons layered BESIDE the live bank (AudioContract's LIVE_BANK_CUES), never replacing
 * it: a metal crunch over the existing hit_flesh thud, a voiced growl under the existing wolf
 * bark, a real roar beside the bank's synth 'shout'. See src/audio/AudioContract.ts for the cue
 * list, the do-not-duplicate table and the rig contract. Do not edit any other file.
 *
 * WHY EVERY CUE SELF-RATE-LIMITS: this path bypasses AudioEngine.sfx()'s 80 ms same-name dedup
 * (it talks to rig.kit + rig.mark directly, not to the engine), so nothing else protects the
 * mix. `fire()` is the single choke point: mute gate → per-cue guard window → synth → mark.
 *
 * WHY THE HEROIC KEY IS OFF THE `sfx` BUS, NOT `combat.swing`: Combat.ts:627 emits `emitSfx
 * ('swing')` for the Heroic Strike CAST and NO `combat.swing`; a normal auto swing (Combat.ts
 * :475/476) emits BOTH, and the engine's own listeners run `combat.swing` before `sfx` inside
 * one synchronous burst where ctx.currentTime does not advance. So "a `swing` with no player
 * swing in the last 40 ms" is exactly the heroic cast — a real, distinct event, not a phantom.
 */
import type { AudioModule, AudioRig, CombatCue } from './AudioContract';

/** Combat's Intimidating Shout chat lines (Combat.ts:635) — the only shout signal on the bus. */
const SHOUT_RE = /^(You frighten \d+ enem(?:y|ies)\.|You shout, but no enemy cowers\.)$/;

/** Base f0 for a kind's vocal reaction: `role` picks which of the three voices we are pitching. */
function kindF0(kind: string, role: 'aggro' | 'hit' | 'death'): number {
  if (kind.startsWith('kobold')) return role === 'aggro' ? 430 : role === 'hit' ? 380 : 360;
  if (kind.includes('wolf')) return role === 'aggro' ? 180 : role === 'hit' ? 240 : 240;
  return role === 'aggro' ? 140 : role === 'hit' ? 150 : 160; // defias_thug / garrick_padfoot
}

interface TimedVoice { at: number; cue: CombatCue; run: () => void }

export class SfxCombat implements AudioModule {
  readonly name = 'sfx-combat';
  private rig: AudioRig | null = null;

  // ---- cue bookkeeping -------------------------------------------------------------
  private last = new Map<CombatCue, number>();   // per-cue last AUDIBLE fire (ctx seconds)
  private mobSwings = 0;                          // parity counter for cx_block_clang
  private clangSide = 1;                          // L/R alternation for the clang
  private lastPlayerSwingAt = -999;               // ctx time of the last combat.swing{player}
  private heroicArmedAt: number | null = null;    // ctx time of an awaiting heroic wind-up
  private prevRage = 0;                           // for rage.changed 50/100 threshold crossings
  private timed: TimedVoice[] = [];               // deferred voices (cx_charge_thud) fired in update

  attach(rig: AudioRig): void {
    this.rig = rig;
    const bus = rig.game.bus;

    // combat.swing — Combat.ts:475 (player) / Enemy.ts:259 (mob). One handler fans the
    // clang / crit crunch / heroic impact apart by source+crit and the heroic bookkeeping.
    bus.on('combat.swing', (p) => this.onSwing(p));
    // combat.hit — Enemy.ts:362 (the MOB took damage; Rend ticks route here too, hence the
    // tight 180 ms guard so a DoT burst cannot machine-gun the yelp).
    bus.on('combat.hit', (p) => this.onHit(p));
    // combat.playerHit — Enemy.ts:260, once per mob blow, beside the bank's hit_taken thunk.
    bus.on('combat.playerHit', () => this.onPlayerHit());
    // mob.aggro — Enemy.ts:320; the kind decides which growl layers under the bank's aggroSfx.
    bus.on('mob.aggro', (p) => this.onAggro(p.kind));
    // mob.died — Enemy.ts:390; the falling death-cry beside mob_death / wolf_yelp.
    bus.on('mob.died', (p) => this.onDied(p.kind));
    // rage.changed — Combat.ts:737; cx_rage_swell fires only on an UPWARD 50/100 crossing.
    bus.on('rage.changed', (p) => this.onRage(p.rage));
    // chat — Combat.ts:635 shout lines (the bus 'sfx' name 'shout' is a dead secondary path).
    bus.on('chat', (p) => {
      if (p && p.channel === 'combat' && SHOUT_RE.test(p.text)) this.fire('cx_battle_shout', 0.7, () => this.battleShout());
    });
    // sfx — Combat.emitSfx (Combat.ts:745). 'charge' (Combat.ts:620) and the heroic 'swing'
    // (Combat.ts:627) are LIVE here; the bank 'swing'/'swing_crit'/'charge' sounds also ride the
    // bus, which is exactly why the heroic wind-up needs the "no paired combat.swing" test.
    bus.on('sfx', (p) => this.onSfx(p.name));
  }

  update(_dt: number, _now: number): void {
    const rig = this.rig;
    if (!rig || this.timed.length === 0) return;
    const t = rig.kit.now();
    // Fire every deferred voice whose ctx deadline has arrived, in schedule order, then drop it.
    const due = this.timed.filter((v) => v.at <= t);
    if (due.length) this.timed = this.timed.filter((v) => v.at > t);
    for (const v of due) if (!rig.muted()) { v.run(); rig.mark(v.cue); }
  }

  // ---- one live mob-melee cycle proves clang + player_hurt; the GM seams drive the rest ----

  private onSwing(p: { source: 'player' | 'mob'; hit: boolean; crit: boolean }): void {
    const rig = this.rig;
    if (!rig) return;
    if (p.source === 'mob') {
      // No parry/miss event exists (VERIFIED SIGNALS), so key the clang off a parity counter:
      // every SECOND mob blow clangs, which guarantees one within two hits for QA to assert.
      if ((++this.mobSwings % 2) === 0) {
        const side = this.clangSide; this.clangSide = -side;
        this.fire('cx_block_clang', 0.12, () => this.blockClang(side));
      }
      return;
    }
    // player swing
    const now = rig.kit.now();
    this.lastPlayerSwingAt = now;
    if (this.heroicArmedAt !== null) {
      if (now - this.heroicArmedAt <= 2.5) {
        this.heroicArmedAt = null;
        // the empowered hit that a wind-up was waiting for; replaces the plain crit crunch here
        this.fire('cx_heroic_impact', 0.25, () => this.heroicImpact());
        return;
      }
      this.heroicArmedAt = null;   // wind-up lapsed: this is just a normal swing
    }
    if (p.crit) this.fire('cx_crit_crunch', 0.06, () => this.critCrunch());
  }

  private onSfx(name: string): void {
    const rig = this.rig;
    if (!rig) return;
    if (name === 'swing') {
      // Heroic Strike cast (Combat.ts:627): a 'swing' with NO combat.swing{player} in the last
      // 40 ms. A real swing set lastPlayerSwingAt in this same synchronous burst (Δ≈0), so a
      // large gap is unambiguous. 40 ms (not ±) is enough: emit order guarantees combat.swing
      // precedes sfx in the same tick, so a swing can never look "heroic" by arriving early.
      if (rig.kit.now() - this.lastPlayerSwingAt > 0.04) {
        this.heroicArmedAt = rig.kit.now();
        this.fire('cx_heroic_windup', 0.25, () => this.heroicWindup());
      }
    } else if (name === 'charge') {
      // Combat.ts:620. charge.done never fires, so the landing thud is a 0.5 s timer off the roar.
      this.fire('cx_charge_roar', 0.4, () => {
        this.chargeRoar();
        this.timed.push({ at: rig.kit.now() + 0.5, cue: 'cx_charge_thud', run: () => this.chargeThud() });
      });
    } else if (name === 'shout') {
      this.fire('cx_battle_shout', 0.7, () => this.battleShout());
    }
  }

  private onHit(p: { target: { kind: string } | null }): void {
    const kind = p && p.target ? p.target.kind : '';
    if (!kind) return;
    // beside hit_flesh: the mob VOCALISING as it takes the blow. 180 ms guard also absorbs the
    // 5 phantom combat.hits a single Rend cast routes through Enemy.damage (see AudioEngine A1 note).
    this.fire('cx_growl_hit', 0.18, () => {
      const f0 = kindF0(kind, 'hit') * this.jit(0.08);
      this.rig!.kit.growl(f0, 0.12, 0.11, { grit: 0.5, f1: f0 * 1.3 });   // short rising yelp
    });
  }

  private onPlayerHit(): void {
    // Enemy.ts:260, one per mob blow. ±8 % pitch so a held fight never sounds like one loop.
    this.fire('cx_player_hurt', 0.12, () => {
      const f0 = 132 * this.jit(0.08);
      this.rig!.kit.growl(f0, 0.16, 0.13, { grit: 0.5, f1: f0 * 0.72 });   // a grunted "ugh"
      this.rig!.kit.noiseBurst({ dur: 0.12, peak: 0.07, filter: 'low', f0: 520, f1: 150 });
    });
  }

  private onAggro(kind: string): void {
    // A new pull always re-grows the mob, so this cue is naturally rare; keep a short guard for
    // the wolf-pack assist burst (Enemy.ts:333) which aggroes several mob.aggro in one tick.
    if (kind.startsWith('kobold')) {
      this.fire('cx_growl_aggro_kobold', 0.16, () =>
        this.rig!.kit.growl(430 * this.jit(0.08), 0.2, 0.13, { grit: 0.8, f1: 300 }));
    } else if (kind.includes('wolf')) {
      this.fire('cx_growl_aggro_wolf', 0.2, () =>
        this.rig!.kit.growl(180 * this.jit(0.08), 0.32, 0.15, { grit: 0.5, f1: 120, q: 4 }));
    } else {
      this.fire('cx_growl_aggro_defias', 0.2, () =>
        this.rig!.kit.growl(140 * this.jit(0.08), 0.26, 0.15, { grit: 0.6, f1: 104 }));
    }
  }

  private onDied(kind: string): void {
    // falling death-cry: pitch swept down ~40 % (growl glides f0 → f0*0.6 over its 0.45 s).
    this.fire('cx_growl_death', 0.25, () => {
      const f0 = kindF0(kind, 'death') * this.jit(0.08);
      this.rig!.kit.growl(f0, 0.45, 0.16, { grit: 0.55, f1: f0 * 0.6 });
    });
  }

  private onRage(rage: number): void {
    const prev = this.prevRage;
    this.prevRage = rage;
    // an UPWARD crossing of 50 or 100 (rageMax = Combat.RAGE_MAX) — a resource earcon, not a shout.
    if ((prev < 50 && rage >= 50) || (prev < 100 && rage >= 100)) {
      this.fire('cx_rage_swell', 0.5, () => {
        this.rig!.kit.tone({ type: 'sawtooth', f0: 64, f1: 96, dur: 0.5, peak: 0.05, attack: 0.14, rev: 0.2 });
        this.rig!.kit.tone({ type: 'triangle', f0: 128, f1: 192, dur: 0.5, peak: 0.03, attack: 0.18 });
      });
    }
  }

  // ---- voices (peaks kept 0.05–0.20; the compressor sits at −16 dB on a shared sfx bus) ----

  private blockClang(side: number): void {
    // bright inharmonic steel-on-steel, ~1.1–1.6 kHz fundamental, short, L/R alternating, tiny rev.
    this.rig!.kit.metal(1320 * this.jit(0.09), 0.16, 0.13, { pan: 0.4 * side, rev: 0.18 });
  }

  private critCrunch(): void {
    // lands WITH the swing (at 0, the same ctx instant the bank swing_crit starts). A low metallic
    // crunch BODY under the bright bank whoosh + a short highpass transient slap on the attack.
    const f = 170 * this.jit(0.06);
    this.rig!.kit.metal(f, 0.22, 0.16, { pan: 0 });
    this.rig!.kit.noiseBurst({ dur: 0.045, peak: 0.12, filter: 'high', f0: 3000, f1: 1600, pan: 0 });
  }

  private heroicWindup(): void {
    // heavy two-handed wind-up, 0.35 s, deliberately unlike a 0.16 s normal swing: a low air
    // sweep plus a faint high steel creak so it reads as "winding up", not "swinging".
    this.rig!.kit.whoosh(0.35, 0.11, { f0: 180, f1: 950, q: 1.1 });
    this.rig!.kit.tone({ type: 'sine', f0: 1600 * this.jit(0.05), f1: 1760, dur: 0.3, peak: 0.03, attack: 0.06, rev: 0.2 });
  }

  private heroicImpact(): void {
    // the empowered hit: a heavier, LONGER version of the crit crunch — lower f0, longer body,
    // and a low body noise under it for the extra weight.
    this.rig!.kit.metal(130 * this.jit(0.05), 0.32, 0.2, { pan: 0 });
    this.rig!.kit.noiseBurst({ dur: 0.18, peak: 0.1, filter: 'low', f0: 420, f1: 120 });
  }

  private chargeRoar(): void {
    // warrior effort shout (low growl) + boot-impact rumble. The thud is deferred by 0.5 s.
    this.rig!.kit.growl(112 * this.jit(0.06), 0.36, 0.16, { grit: 0.6, f1: 78 });
    this.rig!.kit.rumble(0.4, 0.1, { f0: 90, f1: 45 });
  }

  private chargeThud(): void {
    // landing: a dust thud dead-centre plus three pebble-scatter ticks fanned a little.
    this.rig!.kit.noiseBurst({ dur: 0.22, peak: 0.15, filter: 'low', f0: 180, f1: 70, pan: 0 });
    for (let i = 0; i < 3; i++) {
      this.rig!.kit.noiseBurst({ dur: 0.05, peak: 0.05, filter: 'high', f0: 3000, f1: 2000, at: 0.04 + i * 0.05, pan: (i - 1) * 0.4 });
    }
  }

  private battleShout(): void {
    // a real battlefield roar: a gritty growl + a gated band-noise bell + a 0.6 s low tail, kept
    // ~2 dB under the mix peak so it sits just under a swing_crit landing without masking it.
    this.rig!.kit.growl(96 * this.jit(0.05), 0.5, 0.15, { grit: 0.7, f1: 72 });
    this.rig!.kit.noiseBurst({ dur: 0.6, peak: 0.09, filter: 'band', f0: 620, f1: 180, q: 1.2 });
    this.rig!.kit.noiseBurst({ dur: 0.6, peak: 0.05, filter: 'low', f0: 300, f1: 120 });
  }

  // ---- helpers ---------------------------------------------------------------------

  /** ±`pct` pitch roll so repeated cues never phase into a machine-gun loop. */
  private jit(pct: number): number { return 1 + (Math.random() * 2 - 1) * pct; }

  /** The single fire path: skip if muted (do NOT mark), skip inside the cue's guard window,
   *  else synthesise and mark exactly once. All cx_* cues route through here. */
  private fire(cue: CombatCue, window: number, make: () => void): void {
    const rig = this.rig;
    if (!rig || rig.muted()) return;
    const now = rig.kit.now();
    const prev = this.last.get(cue);
    if (prev !== undefined && now - prev < window) return;
    this.last.set(cue, now);
    make();
    rig.mark(cue);
  }
}
