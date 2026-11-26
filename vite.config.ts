import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  test: { include: ['tests/unit/**/*.test.ts'] },
  build: {
    chunkSizeWarningLimit: 2600,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three/build/')) return 'three';
          if (id.includes('node_modules/@dimforge')) return 'rapier';
        }
      }
    }
  }
});
