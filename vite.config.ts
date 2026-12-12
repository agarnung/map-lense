import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1800,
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
