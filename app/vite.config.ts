import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Sign-in: on when VITE_REQUIRE_SIGNIN=true, and on every Vercel preview build, so the test
// version asks for Google sign-in while the live site stays open until switch-over (Phase 4).
const requireSignIn = process.env.VITE_REQUIRE_SIGNIN === 'true' || process.env.VERCEL_ENV === 'preview';

// The new app is served at /app/ next to the old pages until switch-over (Phase 4).
export default defineConfig({
  base: '/app/',
  plugins: [react()],
  define: { 'import.meta.env.VITE_REQUIRE_SIGNIN': JSON.stringify(requireSignIn ? 'true' : 'false') },
  build: { chunkSizeWarningLimit: 1200 },
});
