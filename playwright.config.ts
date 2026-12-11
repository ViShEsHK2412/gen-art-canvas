import { defineConfig } from '@playwright/test';

// App-level tests: e2e behaviour, pixel comparisons and speed budgets. Unit and component tests run in vitest.
// SwiftShader gives WebGL without a GPU, so pixel results match on every machine.
const chromium = { browserName: 'chromium' as const, deviceScaleFactor: 1, launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } };

export default defineConfig({
  webServer: { command: 'npm run dev', port: 5173, reuseExistingServer: true, timeout: 120_000 },
  use: { baseURL: 'http://localhost:5173' },
  projects: [
    { name: 'e2e', testDir: 'e2e', testIgnore: ['pixel/**'], use: chromium },
    { name: 'pixel', testDir: 'e2e/pixel', use: chromium },
    { name: 'perf', testDir: 'perf', use: chromium },
  ],
});
