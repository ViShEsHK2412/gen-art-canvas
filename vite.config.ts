/// <reference types="vitest/config" />
import { fileURLToPath, URL } from 'node:url';
import { playwright } from '@vitest/browser-playwright';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

const versionOf = (dir: string) => (JSON.parse(readFileSync(`node_modules/${dir}/package.json`, 'utf8')) as { version: string }).version;
const p5Version = versionOf('p5');
const p5V1Version = versionOf('p5-v1');
const pixiVersion = versionOf('pixi.js');
const q5Version = versionOf('q5');
// Add-on library versions, so their vendored URLs (/vendor/<package>@<version>/) are known at build time.
const libraries = (JSON.parse(readFileSync('src/lib/libraries.json', 'utf8')) as { libraries: { package: string }[] }).libraries;
const libraryVersions = Object.fromEntries(libraries.map(l => [l.package, versionOf(l.package)]));

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // The sketch worker is a classic worker: p5 and user sketches load with importScripts in
  // sloppy global scope, which module workers cannot do.
  worker: { format: 'iife' },
  server: { port: 5173, strictPort: true },
  // The vendored p5 lives at /vendor/p5@<version>/ (scripts/vendor.mjs); its version comes from node_modules.
  test: {
    projects: [
      { extends: true, test: { name: 'unit', environment: 'node', include: ['src/**/*.test.ts'], exclude: ['src/**/*.browser.test.ts'] } },
      {
        extends: true,
        test: {
          name: 'browser',
          include: ['src/**/*.browser.test.ts', 'tests/browser/**/*.browser.test.ts'],
          browser: {
            enabled: true,
            headless: true,
            // SwiftShader gives WebGL without a GPU, so pixel results are the same on every machine.
            provider: playwright({ launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } }),
            instances: [{ browser: 'chromium' }],
          },
        },
      },
    ],
  },
  define: { __P5_VERSION__: JSON.stringify(p5Version), __P5_V1_VERSION__: JSON.stringify(p5V1Version), __PIXI_VERSION__: JSON.stringify(pixiVersion), __Q5_VERSION__: JSON.stringify(q5Version), __LIBRARY_VERSIONS__: JSON.stringify(libraryVersions) },
});
