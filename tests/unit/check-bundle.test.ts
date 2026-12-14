import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const run = (root: string) => spawnSync(process.execPath, ['scripts/check-bundle.mjs', `--root=${root}`], { encoding: 'utf8' });

/** Random bytes do not compress: a file of n KB is about n KB gzipped. */
const incompressible = (kb: number) => randomBytes(kb * 1024).toString('base64').slice(0, kb * 1024);

/** A built project: an entry importing `shared` statically and `lazy` dynamically, plus its CSS. */
function fixture(kb: { entry: number; shared: number; lazy: number }, budget: number): string {
  const root = mkdtempSync(join(tmpdir(), 'bundle-'));
  mkdirSync(join(root, 'dist/.vite'), { recursive: true });
  mkdirSync(join(root, 'dist/assets'), { recursive: true });
  mkdirSync(join(root, 'perf'));
  for (const [name, size] of Object.entries(kb)) writeFileSync(join(root, `dist/assets/${name}.js`), incompressible(size));
  writeFileSync(join(root, 'dist/assets/index.css'), incompressible(100));
  const manifest = {
    'index.html': { file: 'assets/entry.js', isEntry: true, imports: ['_shared.js'], dynamicImports: ['src/lazy.ts'], css: ['assets/index.css'] },
    '_shared.js': { file: 'assets/shared.js', imports: ['index.html'] },
    'src/lazy.ts': { file: 'assets/lazy.js', isDynamicEntry: true, imports: ['_shared.js'] },
  };
  writeFileSync(join(root, 'dist/.vite/manifest.json'), JSON.stringify(manifest));
  writeFileSync(join(root, 'perf/bundle-budget.json'), JSON.stringify({ firstLoadGzipKB: budget }));
  return root;
}

describe('check-bundle', () => {
  it('counts the entry and its static imports, not dynamic imports or CSS', () => {
    const r = run(fixture({ entry: 40, shared: 30, lazy: 200 }, 100));
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain('assets/entry.js');
    expect(r.stdout).toContain('assets/shared.js');
    expect(r.stdout).not.toContain('lazy.js');
    expect(r.stdout).not.toContain('index.css');
    // 70 KB of incompressible text, base64 is about 75% entropy: between 50 and 75 KB gzipped.
    const total = Number(/([\d.]+) KB {2}first load/.exec(r.stdout)![1]);
    expect(total).toBeGreaterThan(50);
    expect(total).toBeLessThan(75);
  });

  it('fails over budget and says by how much', () => {
    const r = run(fixture({ entry: 80, shared: 60, lazy: 1 }, 50));
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/First load is [\d.]+ KB gzip, over the 50 KB budget/);
  });
});
