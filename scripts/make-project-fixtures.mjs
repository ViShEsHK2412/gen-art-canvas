// Rewrites tests/fixtures/projects (the saved projects and their golden renders) by running the
// old-projects test in update mode. Only run this on purpose, and give the reason in the commit.
import { spawnSync } from 'node:child_process';

const r = spawnSync('npx', ['vitest', 'run', '--project', 'golden'], {
  stdio: 'inherit',
  shell: true,
  env: { ...process.env, VITE_UPDATE_GOLDENS: '1' },
});
process.exit(r.status ?? 1);
