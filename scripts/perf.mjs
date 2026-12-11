// npm run perf [-- --update-baseline]: the speed tests (perf/), against a production build with test hooks.
import { spawnSync } from 'node:child_process';

const update = process.argv.includes('--update-baseline');
const rest = process.argv.slice(2).filter(a => a !== '--update-baseline');
const r = spawnSync('npx', ['playwright', 'test', '-c', 'perf/playwright.config.ts', ...rest], {
  stdio: 'inherit',
  shell: true,
  env: { ...process.env, ...(update ? { PERF_UPDATE: '1' } : {}) },
});
process.exit(r.status ?? 1);
