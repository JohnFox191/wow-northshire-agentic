/**
 * FROZEN WIRING — both implementer tracks keep this file as-is; wiring changes go through the orchestrator.
 */
import './ui.css';
import { Game } from './core/Game';
import { World } from './world/World';
import { PlayerAvatar } from './entities/PlayerAvatar';
import { NpcSystem } from './entities/Npc';
import { EnemySystem } from './entities/Enemy';
import { CombatSystem } from './combat/Combat';
import { LootSystem } from './combat/Loot';
import { FloatingText } from './combat/FloatingText';
import { QuestSystem } from './quests/QuestSystem';
import { Hud } from './ui/Hud';
import { Minimap } from './ui/Minimap';
import { Nameplates } from './ui/Nameplates';
import { QuestLog } from './ui/QuestLog';
import { Dialogue } from './ui/Dialogue';
import { Chat } from './ui/Chat';
import { BigMap } from './ui/BigMap';
import { LevelUpFx } from './ui/LevelUpFx';
import { BootCard } from './ui/BootCard';
import { AudioEngine } from './audio/AudioEngine';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const game = new Game();
game.boot(canvas);

const world = new World();
const player = new PlayerAvatar();
game.world = world;
game.player = player;

game.registerSystem(world);
game.registerSystem(player);
game.registerSystem(new NpcSystem(game));
game.registerSystem(new EnemySystem(game));
game.registerSystem(new CombatSystem(game));
game.registerSystem(new LootSystem(game));
game.registerSystem(new FloatingText(game));
game.registerSystem(new QuestSystem(game));
game.registerSystem(new Hud(game));
game.registerSystem(new Minimap(game));
game.registerSystem(new Nameplates(game));
game.registerSystem(new QuestLog(game));
game.registerSystem(new Dialogue(game));
game.registerSystem(new Chat(game));
game.registerSystem(new BigMap(game));
game.registerSystem(new LevelUpFx(game));
game.registerSystem(new BootCard(game));
game.registerSystem(new AudioEngine(game));

game.start();

// Playtest harness hooks (used by cdp-visual-evidence scripts):
declare global { interface Window { __game: Game; __northshire: { version: string } } }
window.__game = game;
window.__northshire = { version: '0.1.0-skeleton' };
