import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const api = process.env.LUDO_API ?? 'http://localhost:4000';

/** `standalone` mode builds an offline, server-less bundle with relative URLs and in-memory routing. */
export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss()],
  base: mode === 'standalone' ? './' : '/',
  define: { __STANDALONE__: JSON.stringify(mode === 'standalone') },
  build: { outDir: mode === 'standalone' ? 'dist-standalone' : 'dist', target: 'es2022' },
  server: {
    port: Number(process.env.PORT ?? 5173),
    host: true,
    proxy: { '/api': api, '/socket.io': { target: api, ws: true } },
  },
}));
