/// <reference types="vitest/config" />
import { fileURLToPath, URL } from 'node:url';
import { playwright } from '@vitest/browser-playwright';
import { visualizer } from 'rollup-plugin-visualizer';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';

const versionOf = (dir: string) => (JSON.parse(readFileSync(`node_modules/${dir}/package.json`, 'utf8')) as { version: string }).version;
const p5Version = versionOf('p5');
const p5V1Version = versionOf('p5-v1');
const pixiVersion = versionOf('pixi.js');
const q5Version = versionOf('q5');
// Add-on library versions, so their vendored URLs (/vendor/<package>@<version>/) are known at build time.
const libraries = (JSON.parse(readFileSync('src/lib/libraries.json', 'utf8')) as { libraries: { package: string; version?: string }[] }).libraries;
const libraryVersions = Object.fromEntries(libraries.map(l => [l.package, l.version ?? versionOf(l.package)]));

/**
 * Preloads the upright Inter (the UI font) from index.html, so text never waits on CSS to ask for
 * it. Only the upright one: the italic is fetched on first use (code strings), so it stays off the
 * first download.
 */
const preloadFont = (): Plugin => ({
  name: 'gac:preload-font',
  apply: 'build',
  transformIndexHtml(_html, ctx) {
    const font = Object.values(ctx.bundle ?? {}).find(f => /(^|\/)InterVariable-(?!Italic)[^/]*\.woff2$/.test(f.fileName));
    if (!font) return [];
    return [{ tag: 'link', attrs: { rel: 'preload', as: 'font', type: 'font/woff2', crossorigin: '', href: `/${font.fileName}` }, injectTo: 'head-prepend' }];
  },
});

/** A package folder under node_modules, as a chunk test. */
const pkg = (names: string) => new RegExp(`[\\/]node_modules[\\/](${names})[\\/]`);

// SwiftShader gives WebGL without a GPU, so pixel results are the same on every machine.
const inBrowser = {
  enabled: true,
  headless: true,
  provider: playwright({ launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } }),
  instances: [{ browser: 'chromium' as const }],
};

export default defineConfig({
  plugins: [...(process.env.ANALYZE ? [visualizer({ filename: 'dist/stats.html', gzipSize: true, template: 'treemap' })] : []), react(), tailwindcss(), preloadFont()],
  build: {
    manifest: true, // dist/.vite/manifest.json, read by the first-load size check (scripts/check-bundle.mjs)
    rolldownOptions: {
      output: {
        // React and Base UI change rarely, so they cache apart from our code. CodeMirror and mediabunny
        // get named chunks; they load only with their panels (src/app/lazy-panels.tsx). xyflow has no
        // group: a group takes its modules' dependencies too, and xyflow's d3-zoom is also the canvas
        // camera's, needed at startup. Left alone it goes with the node editor's chunk.
        codeSplitting: {
          groups: [
            { name: 'vendor-react', test: pkg('react|react-dom|scheduler|@base-ui|@base-ui-components|@floating-ui') },
            { name: 'vendor-codemirror', test: pkg('@codemirror|@lezer|codemirror|crelt|style-mod|w3c-keyname|@marijn') },
            { name: 'vendor-mediabunny', test: pkg('mediabunny') },
          ],
        },
      },
    },
  },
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
