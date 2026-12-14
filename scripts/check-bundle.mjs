// The first-load size check (0.26): the JS a first visit must download before the app runs, gzipped,
// against perf/bundle-budget.json. First load is the entry chunk plus everything it imports statically,
// as the build manifest (dist/.vite/manifest.json) lists them; dynamic imports load later, on demand.
// Run after a build: npm run check:bundle. --root=<dir> checks another project (the unit test's fixtures).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';

/** The manifest keys of the first-load chunks: each entry, then its static imports, depth first. */
export function firstLoadChunks(manifest) {
  const seen = new Set();
  const visit = key => {
    if (seen.has(key) || !manifest[key]) return;
    seen.add(key);
    for (const dep of manifest[key].imports ?? []) visit(dep);
  };
  for (const [key, chunk] of Object.entries(manifest)) if (chunk.isEntry) visit(key);
  return [...seen];
}

/** Each first-load JS file with its gzipped size (level 9) in bytes, largest first, and the total. */
export function measure(manifest, readFile) {
  const files = firstLoadChunks(manifest)
    .map(key => manifest[key].file)
    .filter(file => file.endsWith('.js'))
    .map(file => ({ file, gzip: gzipSync(readFile(file), { level: 9 }).length }))
    .sort((a, b) => b.gzip - a.gzip);
  return { files, total: files.reduce((sum, f) => sum + f.gzip, 0) };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const rootArg = process.argv.find(a => a.startsWith('--root='));
  const root = rootArg ? resolve(rootArg.slice('--root='.length)) : resolve(import.meta.dirname, '..');
  const dist = resolve(root, 'dist');
  const manifest = JSON.parse(readFileSync(resolve(dist, '.vite/manifest.json'), 'utf8'));
  const { firstLoadGzipKB } = JSON.parse(readFileSync(resolve(root, 'perf/bundle-budget.json'), 'utf8'));
  const { files, total } = measure(manifest, file => readFileSync(resolve(dist, file)));
  const kb = n => (n / 1024).toFixed(1);
  for (const f of files) console.log(`${kb(f.gzip).padStart(8)} KB  ${f.file}`);
  console.log(`${kb(total).padStart(8)} KB  first load, gzip (budget ${firstLoadGzipKB} KB)`);
  if (total > firstLoadGzipKB * 1024) {
    console.error(`First load is ${kb(total)} KB gzip, over the ${firstLoadGzipKB} KB budget.`);
    process.exit(1);
  }
}
