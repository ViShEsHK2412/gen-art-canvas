/// <reference types="vitest/config" />
import { fileURLToPath, URL } from 'node:url';
import { playwright } from '@vitest/browser-playwright';
import { visualizer } from 'rollup-plugin-visualizer';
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

// SwiftShader gives WebGL without a GPU, so pixel results are the same on every machine.
const inBrowser = {
  enabled: true,
  headless: true,
  provider: playwright({ launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } }),
  instances: [{ browser: 'chromium' as const }],
};

export default defineConfig({
  plugins: [...(process.env.ANALYZE ? [visualizer({ filename: 'dist/stats.html', gzipSize: true, template: 'treemap' })] : []), react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // The sketch worker is a classic worker: p5 and user sketches load with importScripts in
  // sloppy global scope, which module workers cannot do.
  worker: { format: 'iife' },
  server: { port: 5173, strictPort: true },
  // The vendored p5 lives at /vendor/p5@<version>/ (scripts/vendor.mjs); its version comes from node_modules.
  test: {
    projects: [
      { extends: true, test: { name: 'unit', environment: 'node', include: ['src/**/*.test.ts', 'tests/unit/**/*.test.ts'], exclude: ['src/**/*.browser.test.{ts,tsx}'] } },
      // One file at a time: files run side by side in one browser, and a parallel file can hold the page's
      // focus, so the menu and popover keyboard tests (overlays.browser.test.tsx) fail by timing alone.
      { extends: true, test: { name: 'browser', include: ['src/**/*.browser.test.{ts,tsx}', 'tests/browser/**/*.browser.test.ts'], exclude: ['src/**/*.slow.browser.test.ts'], browser: inBrowser, fileParallelism: false } },
      // Slow (minutes): old projects against their golden renders, and the repeat check of every preset. Runs in `npm run gate`, not `check`.
      // Writes generated fixtures (reference documents). Run on purpose only.
      { extends: true, test: { name: 'generate', include: ['tests/generate/**/*.browser.test.ts'], browser: inBrowser } },
      { extends: true, test: { name: 'golden', include: ['tests/golden/**/*.browser.test.ts', 'src/**/*.slow.browser.test.ts'], browser: inBrowser, testTimeout: 120_000 } },
    ],
  },
  define: { __P5_VERSION__: JSON.stringify(p5Version), __P5_V1_VERSION__: JSON.stringify(p5V1Version), __PIXI_VERSION__: JSON.stringify(pixiVersion), __Q5_VERSION__: JSON.stringify(q5Version), __LIBRARY_VERSIONS__: JSON.stringify(libraryVersions) },
});
