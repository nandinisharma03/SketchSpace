import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// In development, Vite (port 5173) forwards API and WebSocket traffic to the Node server (port 3000).
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:3000',
      '/socket.io': { target: 'http://localhost:3000', ws: true },
    },
  },
  build: { outDir: 'dist' },
});
