import { defineConfig } from '@playwright/test';
import { SWIFTSHADER_ARGS } from '../e2e/browser-args';

// Speed tests run against a production build with test hooks (`vite build --mode perf`), served by
// `vite preview`: the dev server's unbundled modules would make every load number meaningless.
// One worker, so measurements do not compete for the CPU.
export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.ts',
  workers: 1,
  timeout: 300_000,
  globalSetup: '../e2e/pixel/swiftshader-guard.ts',
  webServer: { command: 'npx vite build --mode perf --outDir dist-perf --emptyOutDir && npx vite preview --outDir dist-perf --port 4174 --strictPort', port: 4174, cwd: '..', reuseExistingServer: false, timeout: 300_000 },
  use: { baseURL: 'http://localhost:4174', browserName: 'chromium', deviceScaleFactor: 1, viewport: { width: 1600, height: 1000 }, launchOptions: { args: SWIFTSHADER_ARGS } },
  reporter: [['list']],
});
