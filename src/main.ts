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
import { VfxSystem } from './vfx/VfxSystem';
// lore-quests-npcs (content round 3): lane content registry + the vendor/trainer windows.
import { installLoreContent } from './content/install';
import { TradeUi } from './ui/Trade';
import { EscapeRouter } from './ui/EscapeRouter';
import { FeelHost } from './feel/FeelHost';
// B13 save chain (Director-applied per docs/SAVE_WIRING_REQUEST.md §2 — main.ts is Director-owned).
import { SaveSystem, makeCombatSaveHost } from './state/save';
import { SavePrompt } from './ui/SavePrompt';
import { buildFormaProps } from './world/FormaProps';
import { buildLandmarkPacks } from './world/landmarks';
import { AudioRoot } from './audio/AudioRoot';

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
// The four windows that can swallow a key, named so the Escape owner below can hold them. Their
// registration ORDER is unchanged; only the router is new, and it goes first on purpose (it spends
// the Escape press before any of them can see it — see src/ui/EscapeRouter.ts).
const hud = new Hud(game);
const questLog = new QuestLog(game);
const dialogue = new Dialogue(game);
const bigMap = new BigMap(game);
const trade = new TradeUi(game);
game.registerSystem(new EscapeRouter(game, { hud, trade, dialogue, questLog, bigMap, loot }));
game.registerSystem(hud);
game.registerSystem(new Minimap(game));
game.registerSystem(new Nameplates(game));
game.registerSystem(questLog);
game.registerSystem(dialogue);
game.registerSystem(new Chat(game));
game.registerSystem(bigMap);
game.registerSystem(new LevelUpFx(game));
game.registerSystem(new BootCard(game));
game.registerSystem(new AudioEngine(game));

// ── 3a-extras / 3b-extras append point: new systems (Grass, Tooltip, Abilities, Guards, Save,
//    Vfx, …) register HERE, in one contiguous block, keeping world-first / audio-last.
//    (VfxSystem merge wiring per src/vfx/NOTES_INTEGRATION.md goes to the orchestrator.)

// lore-quests-npcs (content round 3): folds this lane's per-chain content files into the shared
// data arrays, then the trade windows. MUST stay before game.start() — QuestSystem.init() reads
// QUESTS, NpcSystem.init() reads NPCS, EnemySystem.init() reads SPAWNS, and all three run in start().
installLoreContent();
game.registerSystem(trade);   // constructed above for the Escape owner; registration point unchanged
// audio-soundscape lane (L2): mounts the lane's procedural modules (combat earcons, UI/quest
// earcons, surface footsteps, world ambience, music bed) into AudioEngine's existing context.
// Registered right after AudioEngine on purpose — it attaches only once RT.audio has opened a
// context on the first user gesture, and it owns zero audio nodes of its own.
game.registerSystem(new AudioRoot(game));

// ── B13 persistence (ui-vfx-contract, Director-applied): six statements in the append block.
//    ?nosave=1 makes the system ignore any existing save, never create #save-prompt, and never
//    read or write the SAVE_KEY entry — the fleet's fresh-boot proof (docs/QA_BOOT_HELPER.md).
const nosave = new URLSearchParams(location.search).get('nosave') === '1';
const save = new SaveSystem(game, { ignoreExisting: nosave });
save.injectCombat(makeCombatSaveHost(combat, loot));
save.injectQuests(quests);
game.registerSystem(save);
SavePrompt.init({ save, nosave });


// B37 / post-gate item 1 - VFX wiring, applied per src/vfx/NOTES_INTEGRATION.md section 1 and
// docs/references/hud_before_after/vfx_main_ts_patch_proposal.md (lane E could not touch main.ts).
// Registered LAST on purpose: VfxSystem.update() reads the already-moved player/mobs/camera and,
// with cameraShake, nudges the camera after PlayerAvatar positioned it.
const vfx = new VfxSystem(game, { cameraShake: true });
game.registerSystem(vfx);
// ── combat-feel lane (docs/QA_ROUND3_FEEDBACK.md): ONE line for the whole lane — the host owns
//    swing juice, wearable visuals and combat text. Registered AFTER VfxSystem on purpose: the
//    lane's camera punch post-multiplies the rotation PlayerAvatar wrote earlier in the same frame
//    (it never touches camera.position, which stays the camera lane's), and every layer reads mob
//    and player positions the other systems have already finished moving this frame.
const feel = new FeelHost(game);
game.registerSystem(feel); // LAST system
game.start();


// Set-dressing flames (gate x2, mine lantern x1, east river bridge x1) - ONE instanced draw call
// total; attachFlame* needs init() to have run, so this goes AFTER game.start() (same ordering
// rule that the forma-props P0 post-mortem established).
{
  const gy = (x: number, z: number): number => (game.world ? game.world.heightAt(x, z) : 0);
  const v3 = (x: number, y: number, z: number) => game.camera.position.clone().set(x, y, z);
  vfx.attachFlameAt(v3(-1.15, gy(-1.15, 28) + 2.05, 28), { scale: 0.95, phase: 0.12 });
  vfx.attachFlameAt(v3(1.15, gy(1.15, 28) + 2.05, 28), { scale: 0.95, phase: 0.61 });
  vfx.attachFlameAt(v3(9.25, gy(9.25, -94.6) + 2.0, -94.6), { scale: 1.05, phase: 0.37 });
  // 4th dressing flame: EAST RIVER BRIDGE (40,-6), a real landmark arch. The original
  // "bell-tower brazier (1.6,-1.2)" FAILED LIVE VERIFICATION: that point is the Abbey
  // cloister with no bowl and no tower - a phantom from the planning list (L4 round-3 catch).
  vfx.attachFlameAt(v3(40, gy(40, -4.6) + 0.95, -4.6), { scale: 0.9, phase: 0.83 });
}

// Forma-authored hero props (forma-forge), registered per docs/FORMA_PLACEMENT.md S1.
// DIRECTOR INTEGRATION FIX: this MUST sit after game.start() — World is a registered system and
// World.init() (which runs ctx.init(mats), creating the HeightField ctx.y reads) only runs inside
// start(). Called before start(), Ctx.y threw on this.hf.at() and took the whole boot down with
// it (window.__game never assigned, black screen). Found by post-merge verification, not by any
// lane test — no lane test boots the shipped bundle with this line in it.
const formaProps = buildFormaProps(game); if (formaProps) game.scene.add(formaProps);

// Round-3 landmark families (forma-forge lane): abbey-yard / vineyards / mine / road.
// Same post-start() rule as buildFormaProps — grounding reads ctx.y, which needs World.init.
const landmarkPacks = buildLandmarkPacks(game); if (landmarkPacks) game.scene.add(landmarkPacks);

// Playtest harness hooks (used by cdp-visual-evidence scripts):
declare const __BUILD_SHA__: string;
declare global { interface Window { __game: Game; __northshire: { version: string; build: string } } }
window.__game = game;
// vfx debug surface (NOTES section 1, optional one-liner): live draw-call/particle telemetry.
(window.__game as unknown as { __vfx?: unknown }).__vfx = vfx;
// `version` is a hand-edited product label and does NOT move with the build — the old comment here
// claimed it did, which is a comment describing its own past rather than its behaviour: two dists
// built from different commits showed the same '0.1.0-ci1'. `build` is different: vite substitutes
// the SHA of the checkout that produced the bundle, so a stale dist/ or a page served from the wrong
// artifact is detectable from inside the page. Harnesses must read identity from HERE, not from their
// own `git rev-parse`.
window.__northshire = { version: '0.1.0-ci1', build: __BUILD_SHA__ };
