import { fileURLToPath, URL } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

const p5Version = (JSON.parse(readFileSync('node_modules/p5/package.json', 'utf8')) as { version: string }).version;

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // The sketch worker is a classic worker: p5 and user sketches load with importScripts in
  // sloppy global scope, which module workers cannot do.
  worker: { format: 'iife' },
  server: { port: 5173, strictPort: true },
  // The vendored p5 lives at /vendor/p5@<version>/ (scripts/vendor.mjs); its version comes from node_modules.
  define: { __P5_VERSION__: JSON.stringify(p5Version) },
});
