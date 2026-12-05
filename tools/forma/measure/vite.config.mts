/**
 * L3G MEASUREMENT HARNESS — my own tiny vite config (the repo's vite.config.ts stays untouched).
 * Mirrors it exactly (target esnext, esbuild minify, no sourcemap, 2000 kB chunk warning limit)
 * with three harness-only deltas:
 *   root   = repo root (so /src/**, /public/** and /tools/** all resolve exactly like `npm run dev`)
 *   input  = tools/forma/measure/measure.html (the scratch page → entry.ts, never /src/main.ts)
 *   outDir = /tmp/opencode/forma-forge/measure/dist  and base '/' so the harness's own static
 *            server on 127.0.0.1:4314 can serve it from any URL depth.
 */
import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import nodePath from 'node:path';

const here = nodePath.dirname(fileURLToPath(import.meta.url));
const repoRoot = nodePath.resolve(here, '../../..');

export default defineConfig({
  root: repoRoot,
  base: '/',
  publicDir: nodePath.join(repoRoot, 'public'),
  build: {
    outDir: process.env.L3G_DIST || '/tmp/opencode/forma-forge/measure/dist',
    emptyOutDir: true,
    target: 'esnext',
    minify: 'esbuild',
    sourcemap: false,
    chunkSizeWarningLimit: 2000,
    rollupOptions: {
      input: nodePath.join(here, 'measure.html'),
    },
  },
});
