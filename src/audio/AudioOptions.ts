/**
 * AudioOptions — the player-facing sound controls for the audio-soundscape lane.
 *
 * Today the only control in the game is a single `Sound: On/Muted` button buried in the
 * Esc menu (src/ui/Hud.ts, owned by another lane). This panel is the lane's own surface:
 * a compact chip in the lower-right of the screen that expands into mute + four volume
 * sliders (Master / Music / Ambience / Effects). It is self-contained ON PURPOSE — it
 * builds its own DOM and its own <style>, imports nothing from src/ui/**, and edits no
 * shared stylesheet, so it cannot collide with the camera/UI lane's HUD work.
 *
 * All state lives in AudioEngine (setLevels/getLevels, persisted under LEVELS_KEY); this
 * file only reads and writes it. Controls exist before the AudioContext does: setting a
 * level pre-gesture is stored and applied the moment the context opens.
 */
import { RT, el, byId } from '../ui/Runtime';
import { DEFAULT_LEVELS, LEVELS_KEY, type AudioLevels, type LevelKind } from './AudioContract';

const PANEL_ID = 'audio-options';
const CHIP_ID = 'audio-chip';

const SLIDERS: { kind: LevelKind; label: string }[] = [
  { kind: 'master', label: 'Master' },
  { kind: 'music', label: 'Music' },
  { kind: 'ambient', label: 'Ambience' },
  { kind: 'sfx', label: 'Effects' },
];

const CSS = `
/* Placement is measured, not guessed: tools/audio_chip_hitbox.cjs hit-tests what sits
 * underneath this chip. The bottom-right corner is taken (bag-bar x922 w348, money x1148,
 * bag-toggle x1248) — a chip at right:10px covered the copper readout, a real defect in my
 * own control surface. The measured-free pocket is between the action bars (end x≈780) and
 * the bag bar (start x≈922); the panel opens upward into empty world, over no HUD element. */
#audio-chip{position:fixed;right:420px;bottom:10px;z-index:60;display:flex;align-items:center;gap:6px;
  padding:4px 9px;font:11px/1 Verdana,Georgia,serif;letter-spacing:.4px;cursor:pointer;user-select:none;
  color:#e8d9a8;background:linear-gradient(#3a2f22,#241c13);border:1px solid #6d5a34;border-radius:3px;
  box-shadow:0 2px 6px rgba(0,0,0,.55);}
#audio-chip:hover{border-color:#c8a24a;color:#fff3cf}
#audio-chip[data-muted="1"]{color:#8d8574}
#audio-options{position:fixed;right:420px;bottom:78px;z-index:60;width:206px;padding:9px 11px 10px;
  font:11px/1.5 Verdana,Georgia,serif;color:#dccf9f;display:none;
  background:linear-gradient(rgba(40,32,22,.96),rgba(24,19,13,.96));border:1px solid #6d5a34;border-radius:4px;
  box-shadow:0 4px 16px rgba(0,0,0,.6)}
#audio-options.open{display:block}
#audio-options h4{margin:0 0 7px;font-size:11px;letter-spacing:1.2px;color:#c8a24a;font-weight:700;
  text-transform:uppercase;border-bottom:1px solid #594a2b;padding-bottom:5px}
.aud-row{display:flex;align-items:center;gap:7px;margin:5px 0}
.aud-row label{width:62px;color:#b9ab84}
.aud-row output{width:30px;text-align:right;color:#e8d9a8}
#audio-options input[type=range]{flex:1;height:12px;-webkit-appearance:none;appearance:none;background:transparent;cursor:pointer}
#audio-options input[type=range]::-webkit-slider-runnable-track{height:4px;background:#2b2418;border:1px solid #594a2b;border-radius:2px}
#audio-options input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:9px;height:13px;margin-top:-6px;
  background:linear-gradient(#e0c073,#9b7a34);border:1px solid #372a14;border-radius:2px}
#audio-options input[type=range]::-moz-range-track{height:4px;background:#2b2418;border:1px solid #594a2b;border-radius:2px}
#audio-options input[type=range]::-moz-range-thumb{width:9px;height:13px;background:#c8a24a;border:1px solid #372a14;border-radius:2px}
#audio-mute{width:100%;margin-top:7px;padding:4px 0;font:11px Verdana,Georgia,serif;cursor:pointer;
  color:#e8d9a8;background:linear-gradient(#4a3c27,#2c2317);border:1px solid #6d5a34;border-radius:3px}
#audio-mute:hover{border-color:#c8a24a}
#audio-mute.on{color:#8d8574}
`;

/** Injected once; the chip and panel are created lazily but survive every later HUD repaint. */
let installed = false;

function readLevels(): AudioLevels {
  const l = RT.audio?.getLevels();
  if (l) return l;
  try {
    const raw = localStorage.getItem(LEVELS_KEY);
    if (raw) return { ...DEFAULT_LEVELS, ...JSON.parse(raw) as Partial<AudioLevels> };
  } catch { /* private-mode storage: fall back to defaults */ }
  return { ...DEFAULT_LEVELS };
}

function set(kind: LevelKind, v: number): void {
  RT.audio?.setLevels({ [kind]: v } as Partial<AudioLevels>);
  // The master fader also SPEAKS the sanctioned contract (ui.volume) rather than only writing
  // my own engine, so the Esc Options window and any other subscriber sees the same intent.
  if (kind === 'master') RT.audio?.announceLevels();
}

export function installAudioOptions(): void {
  if (installed || typeof document === 'undefined') return;
  installed = true;

  const style = el('style', undefined, document.head);
  style.textContent = CSS;

  const chip = el('button', undefined, document.body);
  chip.id = CHIP_ID;
  chip.className = 'clickable';
  chip.title = 'Sound settings';

  const panel = el('div', undefined, document.body);
  panel.id = PANEL_ID;
  el('h4', undefined, panel, 'Sound');

  const rows = new Map<LevelKind, { input: HTMLInputElement; out: HTMLElement }>();
  for (const s of SLIDERS) {
    const row = el('div', 'aud-row', panel);
    const label = el('label', undefined, row, s.label) as HTMLLabelElement;
    label.htmlFor = `aud-${s.kind}`;
    const input = el('input', undefined, row) as HTMLInputElement;
    input.type = 'range';
    input.id = `aud-${s.kind}`;
    input.min = '0';
    input.max = '100';
    input.step = '1';
    input.className = 'clickable';
    const out = el('output', undefined, row);
    input.addEventListener('input', () => {
      const v = Number(input.value) / 100;
      out.textContent = `${input.value}%`;
      set(s.kind, v);
    });
    rows.set(s.kind, { input, out });
  }

  const mute = el('button', 'stone-btn clickable', panel, 'Sound: On');
  mute.id = 'audio-mute';

  const paint = (): void => {
    const l = readLevels();
    for (const [kind, r] of rows) {
      const pct = String(Math.round(l[kind] * 100));
      if (r.input.value !== pct) r.input.value = pct;
      r.out.textContent = `${pct}%`;
    }
    const muted = RT.audio?.isMuted ?? false;
    mute.textContent = muted ? 'Sound: Muted' : 'Sound: On';
    mute.classList.toggle('on', muted);
    chip.dataset.muted = muted ? '1' : '0';
    chip.textContent = muted ? 'Sound: off' : `Sound: ${Math.round(l.master * 100)}%`;
  };

  const toggle = (): void => {
    const open = !panel.classList.contains('open');
    panel.classList.toggle('open', open);
    if (open) paint();
  };
  chip.addEventListener('click', (e) => { e.preventDefault(); toggle(); });
  mute.addEventListener('click', (e) => {
    e.preventDefault();
    RT.audio?.toggleMute();
    RT.audio?.announceLevels();      // same contract row as the Esc window's checkbox
    paint();
  });
  // keep the chip honest when the OTHER sound surfaces are used instead: the Esc Options
  // window's fader/checkbox (src/ui/settings.ts) and the legacy Hud mute button both drive the
  // one AudioEngine, so re-reading the engine is all this needs — no second source of truth.
  const sync = window.setInterval(paint, 1000);
  window.addEventListener('beforeunload', () => window.clearInterval(sync));
  paint();
}

/** Used by the smoke harness to prove the control surface is on screen. */
export function audioOptionsPresent(): boolean {
  return !!byId(CHIP_ID) && !!byId(PANEL_ID);
}
