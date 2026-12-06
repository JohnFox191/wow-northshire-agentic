import './hud2.css'; // side panels & windows skin (split from ui.css; loaded after it)
import type { Game, System, BusEvents } from '../state/types';
import { PLAYER_NAME, RT, byId, el } from './Runtime';

type Channel = BusEvents['chat']['channel'];
/** 'info' is a RENDER-side channel only (QA R3 §6): engine/governor notices — "Auto-quality:
 *  reduced (render scale …)" and friends — keep their bus channel but are filtered out of
 *  the roleplay log into a quiet Info tab, the way Classic parked system spam out of General. */
type Line = { channel: Channel | 'info'; text: string };

/** System lines that are machine notices, not roleplay — routed to Info. */
const NOTICE = /^(Auto-quality|Auto-attack|\[)/;

const TABS: { id: string; label: string; show: (Channel | 'info')[] }[] = [
  { id: 'all', label: 'All', show: ['system', 'combat', 'quest', 'loot', 'say', 'mob'] },
  { id: 'general', label: 'General', show: ['system', 'quest', 'say', 'mob'] },
  { id: 'combat', label: 'Combat', show: ['combat', 'mob'] },
  { id: 'loot', label: 'Loot', show: ['loot'] },
  { id: 'info', label: 'Info', show: ['info'] },
];
const MAX_LINES = 80;
const EMOTES: Record<string, string> = {
  wave: 'waves', flex: 'flexes', dance: 'dances', salute: 'salutes', point: 'points',
};

/**
 * Chat — Classic bottom-left log: tabbed (All/General/Combat/Loot), channel colours,
 * 80-line cap, autoscroll. Fed entirely by the bus `chat` event.
 */
export class Chat implements System {
  name = 'chat';
  game!: Game;
  constructor(game: Game) { this.game = game; }

  private lines: Line[] = [];
  private tab = 'all';
  private infoUnread = 0;
  private tabBtns = new Map<string, HTMLElement>();
  private body!: HTMLElement;
  private host!: HTMLElement;
  private inputEl!: HTMLDivElement;
  private clock = 0;

  init(game: Game): void {
    this.game = game;
    const host = byId('chat-log');
    if (!host) return;
    this.host = host;
    host.innerHTML = '';
    const tabs = el('div', 'chat-tabs', host);
    for (const t of TABS) {
      const b = el('button', `chat-tab clickable${t.id === 'all' ? ' active' : ''}`, tabs, t.label);
      b.dataset.tab = t.id;
      this.tabBtns.set(t.id, b);
      b.addEventListener('click', () => this.setTab(t.id));
    }
    this.body = el('div', 'chat-body', host);

    // Classic's chat entry line. Its keydown handler stops propagation so typing never
    // leaks into the movement/ability bindings that listen on window.
    const row = el('div', 'chat-input-row', host);
    el('span', 'chat-prefix', row, 'Say:');
    this.inputEl = el('div', 'chat-input clickable', row) as HTMLDivElement;
    this.inputEl.setAttribute('contenteditable', 'plaintext-only');
    this.inputEl.setAttribute('spellcheck', 'false');
    this.inputEl.setAttribute('role', 'textbox');
    this.inputEl.setAttribute('aria-label', 'Chat entry');
    this.inputEl.tabIndex = -1;
    this.inputEl.addEventListener('keydown', (e) => this.onKey(e));
    this.inputEl.addEventListener('focus', () => { RT.textFocus = true; });
    this.inputEl.addEventListener('blur', () => { RT.textFocus = false; this.inputEl.textContent = ''; });
    this.inputEl.addEventListener('mousedown', (e) => e.stopPropagation());

    this.lines = [];
    this.push('system', 'Northshire Valley — Elwynn Forest. Type /help for commands, or just walk west into adventure.');
    this.push('system', 'L: quest log · M: map · B: bags · Tab: target · 1-6: abilities · E: interact · Esc: menu');

    game.bus.on('chat', (p) => this.push(p.channel, p.text));
  }

  update(dt: number): void {
    this.clock += dt;
    if (RT.textFocus) return;
    if (this.game.input.pressed('Enter', 'chat')) {
      this.inputEl?.focus();
      this.game.bus.emit('sfx', { name: 'page_turn' });
    }
  }

  private onKey(e: KeyboardEvent): void {
    // keep the keystroke out of the global bindings (but let the caret type normally)
    e.stopPropagation();
    if (e.key === 'Enter') {
      e.preventDefault();
      const text = (this.inputEl.textContent ?? '').trim();
      this.inputEl.textContent = '';
      if (text) this.submit(text);
      this.inputEl.blur();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      this.inputEl.textContent = '';
      this.inputEl.blur();
    } else if (e.key !== 'Backspace' && e.key.length > 1 && e.key !== 'Delete') {
      e.preventDefault();     // no tabbing/arrowing away mid-sentence
    }
  }

  /** Say something, or poke the game with a couple of Classic slash commands. */
  private submit(raw: string): void {
    const game = this.game;
    if (!raw.startsWith('/')) {
      game.bus.emit('chat', { channel: 'say', text: `${PLAYER_NAME}: ${raw}` });
      game.bus.emit('sfx', { name: 'page_turn' });
      return;
    }
    const [cmd, ...rest] = raw.slice(1).toLowerCase().split(/\s+/);
    const arg = rest.join(' ');
    switch (cmd) {
      case 'help':
        game.bus.emit('chat', { channel: 'system', text: 'Commands: /help /played /position /wave /flex /dance' });
        game.bus.emit('chat', { channel: 'system', text: 'Keys: WASD move · Shift run · Tab target · 1-6 abilities · E talk/loot' });
        game.bus.emit('chat', { channel: 'system', text: 'L quest log · M map · B bags · H hide UI · Esc menu' });
        break;
      case 'played': {
        const t = this.clock;
        const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, sec = Math.floor(t % 60);
        game.bus.emit('chat', { channel: 'system', text: `You have played for ${h}h ${m}m ${sec}s (mostly in Northshire, we hope).` });
        break;
      }
      case 'position': case 'pos': {
        const p = game.player?.position;
        game.bus.emit('chat', { channel: 'system', text: p ? `X: ${p.x.toFixed(1)} Y: ${p.y.toFixed(1)} Z: ${p.z.toFixed(1)}` : 'No position yet.' });
        break;
      }
      case 'wave': case 'flex': case 'dance': case 'salute': case 'point':
        game.bus.emit('chat', { channel: 'say', text: `${PLAYER_NAME} ${EMOTES[cmd] ?? cmd}s.` });
        game.bus.emit('sfx', { name: cmd === 'flex' ? 'target_lock' : 'page_turn' });
        break;
      case 'who':
        game.bus.emit('chat', { channel: 'system', text: '1 player: ' + PLAYER_NAME + ' (Warrior), and the whole valley is watching.' });
        break;
      default:
        game.bus.emit('chat', { channel: 'system', text: `You type "/${cmd}${arg ? ' ' + arg : ''}" into the ether. Nothing happens.` });
        break;
    }
  }

  private setTab(id: string): void {
    this.tab = id;
    if (id === 'info') {
      this.infoUnread = 0;
      const ib = this.tabBtns.get('info');
      if (ib) ib.textContent = 'Info';
    }
    for (const b of Array.from(this.host.querySelectorAll('.chat-tab'))) {
      b.classList.toggle('active', (b as HTMLElement).dataset.tab === id);
    }
    this.render();
    this.game.bus.emit('sfx', { name: 'window_open' });
  }

  /** Extra emphasis class for a chat line: crits jump off the scroll (lore §8 "crits
   *  emphasised"); a plain "You hit X for N." line stays readable as-is. */
  private lineClass(channel: Channel | 'info', text: string): string {
    let cls = `chat-line ch-${channel}`;
    if (/\bcrit/i.test(text)) cls += ' crit';
    return cls;
  }

  private push(channel: Channel, text: string): void {
    const last = this.lines[this.lines.length - 1];
    if (last && last.channel === channel && last.text === text) return;   // no "Me run!" spam
    // QA R3 §6: governor/diagnostics notices keep the bus but leave the RP scroll — they
    // live on the quiet Info tab (which dots itself when a notice lands off-tab).
    const ch: Channel | 'info' = channel === 'system' && NOTICE.test(text) ? 'info' : channel;
    this.lines.push({ channel: ch, text });
    if (this.lines.length > MAX_LINES) this.lines.shift();
    if (ch === 'info' && this.tab !== 'info') {
      this.infoUnread++;
      const btn = this.tabBtns.get('info');
      if (btn) btn.textContent = `Info ·${this.infoUnread}`;
    }
    const def = TABS.find((t) => t.id === this.tab)!;
    if (def.show.includes(ch)) {
      el('div', this.lineClass(ch, text), this.body, text);
      while (this.body.children.length > MAX_LINES) this.body.removeChild(this.body.firstChild!);
      this.body.scrollTop = this.body.scrollHeight;
    }
  }

  private render(): void {
    if (!this.body) return;
    this.body.innerHTML = '';
    const def = TABS.find((t) => t.id === this.tab)!;
    for (const l of this.lines) {
      if (!def.show.includes(l.channel)) continue;
      el('div', this.lineClass(l.channel, l.text), this.body, l.text);
    }
    this.body.scrollTop = this.body.scrollHeight;
  }

  /** hidden-state safety: the log keeps buffering while the UI is toggled off */
  set visible(v: boolean) { if (this.host) this.host.style.visibility = v ? 'visible' : 'hidden'; }
  get visible(): boolean { return this.host?.style.visibility !== 'hidden'; }
}
