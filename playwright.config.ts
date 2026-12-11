import { defineConfig } from '@playwright/test';
import { SWIFTSHADER_ARGS } from './e2e/browser-args';

// App-level tests: e2e behaviour, pixel comparisons and speed budgets. Unit and component tests run in vitest.
// SwiftShader gives WebGL without a GPU, so pixel results match on every machine.
const chromium = { browserName: 'chromium' as const, deviceScaleFactor: 1, launchOptions: { args: SWIFTSHADER_ARGS } };

export default defineConfig({
  globalSetup: './e2e/pixel/swiftshader-guard.ts',
  webServer: { command: 'npm run dev', port: 5173, reuseExistingServer: true, timeout: 120_000 },
  use: { baseURL: 'http://localhost:5173' },
  reporter: [['list'], ['./e2e/pixel/no-skip-reporter.ts']],
  projects: [
    { name: 'e2e', testDir: 'e2e', testIgnore: ['pixel/**'], use: chromium, timeout: 60_000 },
    { name: 'pixel', testDir: 'e2e/pixel', use: chromium, timeout: 120_000 },
    { name: 'perf', testDir: 'perf', use: chromium },
  ],
});
