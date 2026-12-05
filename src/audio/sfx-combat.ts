/**
 * sfx-combat — OWNED EXCLUSIVELY by the L3 worker `sfx-combat`.
 * Combat earcons on top of the live bank. See src/audio/AudioContract.ts for the cue list,
 * the live-already table (do not duplicate) and the rig contract. Do not edit any other file.
 */
import type { AudioModule, AudioRig } from './AudioContract';

export class SfxCombat implements AudioModule {
  readonly name = 'sfx-combat';
  private rig: AudioRig | null = null;

  attach(rig: AudioRig): void {
    this.rig = rig;
  }

  update(_dt: number, _now: number): void {
    void this.rig;
  }
}
