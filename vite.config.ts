import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    target: 'es2022',
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/maplibre-gl')) return 'maplibre';
          if (id.includes('node_modules/react')) return 'react';
          if (
            id.includes('node_modules/topojson') ||
            id.includes('world-atlas') ||
            id.includes('geojson-antimeridian-cut')
          ) {
            return 'geo';
          }
        },
      },
    },
  },
  server: {
    host: true,
    port: 5173,
    watch: {
      ignored: ['**/video-edit/**', '**/docs/**', '**/dist/**', '**/public/data/**'],
      usePolling: true,
      interval: 800,
    },
  },
});
