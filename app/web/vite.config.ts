import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Live-Demo: Änderungen erst beim Neuladen zeigen (kein HMR), damit angefangene Eingaben nicht verschwinden.
// Polling, weil Datei-Ereignisse aus Windows-Ordnern nicht im Container ankommen.
const live = process.env.LIVE === '1' ? { hmr: false as const, watch: { usePolling: true, interval: 1000 } } : {};

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': new URL('./src', import.meta.url).pathname } },
  server: { ...live, port: 5180, proxy: { '/api': 'http://127.0.0.1:3001' } },
  preview: { port: 5180, proxy: { '/api': 'http://127.0.0.1:3001' } },
});
