import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  // Babylon.js is one ~1.3 MB chunk (about 320 KB gzipped): expected for a 3D engine, so don't warn.
  build: { chunkSizeWarningLimit: 2000 },
  // Havok finds its .wasm next to its own module; pre-bundling it in dev would break that path.
  optimizeDeps: { exclude: ['@babylonjs/havok'] }
})
