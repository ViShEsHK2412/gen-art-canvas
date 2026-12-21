#!/usr/bin/env node
// Copies guest libraries, unmodified, from node_modules into public/vendor/<name>@<version>/
// so they load as separate, replaceable files (p5 is LGPL-2.1: never bundled into our code).
import { copyFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

// `dir` is the folder in node_modules; `name` is what the files are served as. p5 1.x is installed
// under the alias p5-v1 so both major versions can be offered (many OpenProcessing sketches use 1.x).
const GUESTS = [
  { dir: 'p5', name: 'p5', files: ['lib/p5.min.js', 'license.txt'] },
  { dir: 'p5-v1', name: 'p5', files: ['lib/p5.min.js', 'license.txt'] },
  // q5: a faster, mostly p5-compatible library, offered as a third choice beside p5 2.x and 1.x.
  { dir: 'q5', name: 'q5', files: ['q5.js', 'LICENSE.md'] },
  // The Pixi sketch runtime loads Pixi's own browser build in the worker (the app bundles Pixi separately).
  { dir: 'pixi.js', name: 'pixi.js', files: ['dist/pixi.min.js', 'LICENSE'] },
  // FastNoiseLite for geo.fnl and new node layers' noise: a sketch worker fetches it the first time a
  // sketch asks for it, so it stays out of the app's first load.
  { dir: 'fastnoise-lite', name: 'fastnoise-lite', files: ['FastNoiseLite.js'] },
  // Add-on libraries a layer can switch on (src/lib/libraries.json), each with its licence beside it.
  ...JSON.parse(readFileSync('src/lib/libraries.json', 'utf8')).libraries.map(l => ({ dir: l.package, name: l.package, files: [l.file, l.licenseFile], rename: l.as ? { [l.file]: l.as } : {} })),
];
for (const { dir: pkg, name, files, rename = {} } of GUESTS) {
  const dir = join('node_modules', pkg);
  const { version } = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  const out = join('public', 'vendor', `${name}@${version}`);
  mkdirSync(out, { recursive: true });
  for (const f of files) {
    const src = join(dir, f);
    if (!existsSync(src)) { console.error(`vendor: ${src} is missing. Run npm install.`); process.exit(1); }
    copyFileSync(src, join(out, rename[f] ?? f.split('/').pop()));
  }
  console.log(`vendor: ${name}@${version} -> ${out}`);
}
