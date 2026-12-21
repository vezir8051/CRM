import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': new URL('./src', import.meta.url).pathname } },
  server: { port: 5180, proxy: { '/api': 'http://127.0.0.1:3001' } },
  preview: { port: 5180, proxy: { '/api': 'http://127.0.0.1:3001' } },
});
