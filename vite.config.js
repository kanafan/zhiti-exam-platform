import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
  plugins: [react()],
  server: {
    fs: {
      deny: [
        '.env',
        '.env.*',
        '**/.git/**',
        '**/data/**',
        '**/backups/**',
        '**/server/**',
        '**/research/**',
        '**/题库样例/**',
        '**/.local-access.txt',
      ],
    },
  },
  build: { chunkSizeWarningLimit: 700 },
});
