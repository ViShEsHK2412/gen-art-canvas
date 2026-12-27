import { defineConfig } from '@playwright/test';
import base from './playwright.config';

// The speed tests that are judged on a real GPU (1.15, README §3): headed Chrome on this machine's
// graphics card at DPR 1.25, against the same production build. SwiftShader numbers stay recorded only.
// Results carry an `@gpu` suffix, so they never overwrite the SwiftShader baselines.
//   npm run perf:gpu
process.env.PERF_GPU = '1';
process.env.PERF_DPR ??= '1.25';

export default defineConfig({
  ...base,
  testMatch: ['pan-zoom.spec.ts', 'drag-l.spec.ts', 'undo-m.spec.ts', 'command-search.spec.ts', 'export.spec.ts', 'open-project.spec.ts', 'preset-picker.spec.ts', 'slices.spec.ts', 'select-drag.spec.ts', 'hover.spec.ts', 'select-layer.spec.ts', 'scrub.spec.ts', 'undo.spec.ts'],
  // No SwiftShader guard: this run wants the GPU.
  globalSetup: undefined,
  use: { ...base.use, headless: false, deviceScaleFactor: Number(process.env.PERF_DPR), launchOptions: { args: ['--ignore-gpu-blocklist'] } },
});
