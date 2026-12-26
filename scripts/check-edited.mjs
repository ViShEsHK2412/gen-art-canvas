// Checks one edited file against the design system, for an agent's post-edit hook.
// Reads the hook's JSON on stdin (tool_input.file_path). Exit 2 sends the problems back to the agent.
import { spawnSync } from 'node:child_process';
import { relative, resolve, sep } from 'node:path';

const root = resolve(import.meta.dirname, '..');
let input = '';
for await (const chunk of process.stdin) input += chunk;
let file;
try {
  file = JSON.parse(input).tool_input?.file_path;
} catch {
  process.exit(0);
}
if (!file) process.exit(0);
const rel = relative(root, resolve(file)).split(sep).join('/');
if (rel.startsWith('..')) process.exit(0);

const run = (cmd, args) => spawnSync(cmd, args, { cwd: root, encoding: 'utf8', shell: process.platform === 'win32' });
const runs = [];
if (/^src\/.*\.(ts|tsx)$/.test(rel) && !rel.startsWith('src/states/')) runs.push(run('npx', ['oxlint', '--deny-warnings', rel]));
if (/^design-system\/css\/(base|components)\.css$/.test(rel) || (/^src\/.*\.tsx$/.test(rel) && !rel.startsWith('src/states/'))) runs.push(run('node', ['design-system/scripts/check.mjs']));
if (rel === 'design-system/tokens/tokens.json') runs.push(run('node', ['design-system/scripts/build-tokens.mjs', '--check']));
if (rel.startsWith('src/design-system/components/') || rel === 'src/design-system/INDEX.md') runs.push(run('npx', ['oxlint', 'src/design-system']));

const failed = runs.filter(r => r.status !== 0);
if (!failed.length) process.exit(0);
process.stderr.write(`Design-system check failed for ${rel}:\n${failed.map(r => `${r.stdout}${r.stderr}`.trim()).join('\n')}\n`);
process.exit(2);
