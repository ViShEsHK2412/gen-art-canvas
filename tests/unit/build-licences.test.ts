import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const run = (root: string) => spawnSync(process.execPath, ['scripts/build-licences.mjs', '--check', `--root=${root}`], { encoding: 'utf8' });

function fixture(deps: Record<string, string>, entries: object[]): string {
  const root = mkdtempSync(join(tmpdir(), 'licences-'));
  mkdirSync(join(root, 'src/lib'), { recursive: true });
  writeFileSync(join(root, 'package.json'), JSON.stringify({ dependencies: deps }));
  writeFileSync(join(root, 'src/lib/licences.json'), JSON.stringify({ entries }));
  return root;
}

describe('build-licences --check', () => {
  it('passes when every runtime dependency has an entry', () => {
    expect(run(fixture({ react: '1' }, [{ package: 'react', name: 'React', shipped: 'bundle' }])).status).toBe(0);
  });

  it('fails and names a runtime dependency with no entry', () => {
    const r = run(fixture({ react: '1', 'left-pad': '1' }, [{ package: 'react', name: 'React', shipped: 'bundle' }]));
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('left-pad');
  });

  it('passes the real project', () => {
    expect(run('.').status).toBe(0);
  });
});
