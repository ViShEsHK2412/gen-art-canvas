// Rewrites tests/fixtures/reference-docs/{s,m,l}.json (seeded, so the result is the same each time).
import { spawnSync } from 'node:child_process';

const r = spawnSync('npx', ['vitest', 'run', '--project', 'generate'], { stdio: 'inherit', shell: true });
process.exit(r.status ?? 1);
