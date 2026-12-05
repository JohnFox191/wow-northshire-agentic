/**
 * FROZEN WIRING — both implementer tracks keep this file as-is; wiring changes go through the orchestrator.
 * MERGE GEOMETRY (AUDIT P1-2) — only two zones may ever differ between the tracks:
 *  1. the handle block below: `const x = new X(game); game.x = x; game.registerSystem(x);`
 *     (3A owns the World/Player row, 3B owns npcs→quests; P0-1 wiring applied by CI1);
 *  2. brand-new systems, appended in ONE contiguous `// ── 3b-extras` / `// ── 3a-extras` block
 *     AFTER the AudioEngine line. Anything edited outside those two zones is a red flag.
 * System ORDER stays as-is: world → player → npcs → enemies → combat → loot → floaters →
 * quests → HUD/UI → boot → audio (AUDIT P2-5).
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
// B13 save chain (Director-applied per docs/SAVE_WIRING_REQUEST.md §2 — main.ts is Director-owned).
import { SaveSystem, makeCombatSaveHost } from './state/save';
import { SavePrompt } from './ui/SavePrompt';
import { buildFormaProps } from './world/FormaProps';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const game = new Game();
game.boot(canvas);

const world = new World();
const player = new PlayerAvatar();
game.world = world;
game.player = player;

game.registerSystem(world);
game.registerSystem(player);

// P0-1 handle wiring (CI1) — one line per system, same pattern and same ORDER in both tracks.
// Handles are typed as the structural views in state/types.ts; the merged 3b UI keeps using
// its own RT service locator — both point at the SAME instances.
const npcs = new NpcSystem(game); game.npcs = npcs; game.registerSystem(npcs);
const enemies = new EnemySystem(game); game.enemies = enemies; game.registerSystem(enemies);
const combat = new CombatSystem(game); game.combat = combat; game.registerSystem(combat);
const loot = new LootSystem(game); game.loot = loot; game.registerSystem(loot);
const floaters = new FloatingText(game); game.floaters = floaters; game.registerSystem(floaters);
const quests = new QuestSystem(game); game.quests = quests; game.registerSystem(quests);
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

// ── 3a-extras / 3b-extras append point: new systems (Grass, Tooltip, Abilities, Guards, Save,
//    Vfx, …) register HERE, in one contiguous block, keeping world-first / audio-last.
//    (VfxSystem merge wiring per src/vfx/NOTES_INTEGRATION.md goes to the orchestrator.)

// ── B13 persistence (ui-vfx-contract, Director-applied): six statements in the append block.
//    ?nosave=1 makes the system ignore any existing save, never create #save-prompt, and never
//    read or write the SAVE_KEY entry — the fleet's fresh-boot proof (docs/QA_BOOT_HELPER.md).
const nosave = new URLSearchParams(location.search).get('nosave') === '1';
const save = new SaveSystem(game, { ignoreExisting: nosave });
save.injectCombat(makeCombatSaveHost(combat, loot));
save.injectQuests(quests);
game.registerSystem(save);
SavePrompt.init({ save, nosave });


game.start();

// Forma-authored hero props (forma-forge), registered per docs/FORMA_PLACEMENT.md S1.
// DIRECTOR INTEGRATION FIX: this MUST sit after game.start() — World is a registered system and
// World.init() (which runs ctx.init(mats), creating the HeightField ctx.y reads) only runs inside
// start(). Called before start(), Ctx.y threw on this.hf.at() and took the whole boot down with
// it (window.__game never assigned, black screen). Found by post-merge verification, not by any
// lane test — no lane test boots the shipped bundle with this line in it.
const formaProps = buildFormaProps(game); if (formaProps) game.scene.add(formaProps);

// Playtest harness hooks (used by cdp-visual-evidence scripts):
declare global { interface Window { __game: Game; __northshire: { version: string } } }
window.__game = game;
// version moves with the build — a stale dist/ being previewed shows up immediately in
// boot_check (AUDIT boot_check-fragility #2). Merged v0.1 + contract-integration pass = 0.1.0-ci1.
window.__northshire = { version: '0.1.0-ci1' };
