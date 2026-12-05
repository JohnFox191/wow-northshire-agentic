import { execSync } from 'node:child_process';
import { defineConfig } from 'vite';

// The commit that produced THIS bundle, baked into the artifact rather than asserted by whoever ran
// the tool. Motivation is a real incident (2026-12-05): a Director A/B measured a page served by a
// stranger's leftover server, while every tool in the repo was reporting `buildCommit` from its own
// git checkout — so the artifact self-reported an identity it did not have. A hand-edited version
// string ('0.1.0-ci1') cannot catch that; a build-time SHA can.
const buildSha = (() => {
  if (process.env.BUILD_SHA) return process.env.BUILD_SHA;
  try {
    return execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim() || 'unknown';
  } catch {
    return 'unknown';
  }
})();

export default defineConfig({
  define: {
    __BUILD_SHA__: JSON.stringify(buildSha),
  },
  base: './',
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: false,
    allowedHosts: true,
  },
  build: {
    outDir: 'dist',
    target: 'esnext',
    minify: 'esbuild',
    sourcemap: false,
    chunkSizeWarningLimit: 2000,
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
  },
});
