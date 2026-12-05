/**
 * ambient — OWNED EXCLUSIVELY by the L3 worker `ambient-music`.
 * Diegetic world ambience: birdsong, dawn chorus, Abbey hour bell, river sparkle, leaves,
 * crickets. See src/audio/AudioContract.ts. Do not edit any other file.
 */
import type { AudioModule, AudioRig } from './AudioContract';

export class AmbientWorld implements AudioModule {
  readonly name = 'ambient';
  private rig: AudioRig | null = null;

  attach(rig: AudioRig): void {
    this.rig = rig;
  }

  update(_dt: number, _now: number): void {
    void this.rig;
  }
}
