/**
 * sfx-ui — OWNED EXCLUSIVELY by the L3 worker `sfx-ui-world`.
 * UI / quest / loot earcons. See src/audio/AudioContract.ts. Do not edit any other file.
 */
import type { AudioModule, AudioRig } from './AudioContract';

export class SfxUi implements AudioModule {
  readonly name = 'sfx-ui';
  private rig: AudioRig | null = null;

  attach(rig: AudioRig): void {
    this.rig = rig;
  }

  update(_dt: number, _now: number): void {
    void this.rig;
  }
}
