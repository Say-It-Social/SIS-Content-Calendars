import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The new app is served at /app/ next to the old pages until switch-over (Phase 4).
export default defineConfig({
  base: '/app/',
  plugins: [react()],
  build: { chunkSizeWarningLimit: 1200 },
});
