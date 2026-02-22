import { defineConfig } from 'vite';

export default defineConfig({
  // ── Build ──────────────────────────────────────────────
  build: {
    outDir: 'dist',
    // Découpe le JS en chunks optimaux pour le cache navigateur
    rollupOptions: {
      output: {
        manualChunks: {
          // engine.js séparé = mis en cache indépendamment de l'UI
          engine: ['./src/engine/engine.js'],
        },
      },
    },
    // Avertissement si un chunk dépasse 500kb
    chunkSizeWarningLimit: 500,
  },

  // ── Dev server ──────────────────────────────────────────
  server: {
    port: 3000,
    open: true,
  },

  // ── Tests (Vitest hérite de cette config) ───────────────
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      include: ['src/**/*.js'],
    },
  },
});
