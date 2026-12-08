#!/usr/bin/env node
// Copies guest libraries, unmodified, from node_modules into public/vendor/<name>@<version>/
// so they load as separate, replaceable files (p5 is LGPL-2.1: never bundled into our code).
import { copyFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const GUESTS = [{ name: 'p5', files: ['lib/p5.min.js', 'license.txt'] }];
for (const { name, files } of GUESTS) {
  const dir = join('node_modules', name);
  const { version } = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  const out = join('public', 'vendor', `${name}@${version}`);
  mkdirSync(out, { recursive: true });
  for (const f of files) {
    const src = join(dir, f);
    if (!existsSync(src)) { console.error(`vendor: ${src} is missing. Run npm install.`); process.exit(1); }
    copyFileSync(src, join(out, f.split('/').pop()));
  }
  console.log(`vendor: ${name}@${version} -> ${out}`);
}
