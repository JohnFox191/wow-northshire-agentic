# WoW First Zone (Northshire Valley / Elwynn Forest) — Autonomous Agentic Project

This repository is built, playtested, recorded, reviewed, and refined autonomously by **Qwen3.8-Flash-Next-NVFP4** (running on 1× NVIDIA B300) using **OpenCode 2** and **Chrome DevTools MCP** inside an isolated Docker sandbox on the Nebius B300 host.

## Agent Team
- **`orchestrator`** (Primary): Coordinates exploration, planning, implementation, playtesting/recordings, review, and refinement cycles.
- **`explorer`** (Subagent): Researches WoW Classic Northshire Valley / Elwynn Forest lore, wiki, quests, NPCs, enemies, and visual references (`docs/LORE_AND_REFERENCES.md` + `docs/references/`).
- **`implementer`** (Subagent): Builds and refines the playable browser game.
- **`reviewer`** (Subagent): Launches the game in headless Chromium (WebGL2 SwiftShader), plays through it via `chrome-devtools` MCP, captures screenshots + gameplay video recordings (`playtests/roundN/`), inspects visuals/console/FPS, and writes critique reports (`docs/REVIEW_ROUND_N.md`).

## Environment Notes (Isolated Sandbox)
- Node.js v22, npm, Python 3, `ffmpeg`, `imagemagick`, `ripgrep`, `jq`, `chromium` (`/usr/bin/chromium`, WebGL2 SwiftShader verified), `playwright-core` (global at `/usr/local/lib/node_modules/playwright-core`).
- `chrome-devtools` MCP server is preconfigured in `opencode.json` with `--headless`, `--viewport 1280x720`, `--workspace /workspace/wow-northshire-agentic`, `--experimentalVision`, `--screencastFps 10`, and SwiftShader WebGL2 flags.
- Always commit and push verified milestones to `origin main`. Keep individual video files under 15 MB (`ffmpeg -c:v libx264 -crf 28 -pix_fmt yuv420p`).
