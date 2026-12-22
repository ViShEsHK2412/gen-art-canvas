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
  // A library with `build` ships only as an ES module; sketch workers load classic scripts, so its
  // entry is built into one (an IIFE that sets the global) instead of copied. Only its licence is copied.
  ...JSON.parse(readFileSync('src/lib/libraries.json', 'utf8')).libraries.map(l => ({ dir: l.package, name: l.package, source: l.source, version: l.version, files: l.build ? [l.licenseFile] : [l.file, l.licenseFile], rename: l.as ? { [l.file]: l.as } : {}, build: l.build && { ...l.build, file: l.file } })),
];
for (const { dir: pkg, name, files, rename = {}, build, source, version: kept } of GUESTS) {
  // A library kept in this repo (`source`, with its version) instead of node_modules: Clipper 6, decision 1-B.
  const dir = source ?? join('node_modules', pkg);
  const version = kept ?? JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).version;
  const out = join('public', 'vendor', `${name}@${version}`);
  mkdirSync(out, { recursive: true });
  // Built once per version: the output's folder carries the version, so an existing file is current.
  if (build && !existsSync(join(out, build.file))) {
    const { build: viteBuild } = await import('vite');
    await viteBuild({
      configFile: false,
      logLevel: 'warn',
      build: {
        outDir: out,
        emptyOutDir: false,
        copyPublicDir: false,
        minify: true,
        lib: { entry: join(dir, build.entry), name: build.global, formats: ['iife'], fileName: () => build.file },
      },
    });
  }
  for (const f of files) {
    const src = join(dir, f);
    if (!existsSync(src)) { console.error(`vendor: ${src} is missing. Run npm install.`); process.exit(1); }
    copyFileSync(src, join(out, rename[f] ?? f.split('/').pop()));
  }
  console.log(`vendor: ${name}@${version} -> ${out}`);
}
