// Adds what is missing in tests/fixtures/projects (a new fixture, a golden frame, an export hash) by
// running the old-projects test in update mode. It never rewrites one that exists. Give the reason in
// the commit.
import { spawnSync } from 'node:child_process';

const r = spawnSync('npx', ['vitest', 'run', '--project', 'golden'], {
  stdio: 'inherit',
  shell: true,
  env: { ...process.env, VITE_UPDATE_GOLDENS: '1' },
});
process.exit(r.status ?? 1);
