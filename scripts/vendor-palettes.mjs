// Vendors the palette data the presets use into src/lib/palettes/: chromotome (Kjetil Golid),
// Sanzo Wada's Dictionary of Colour Combinations (Matt DesLauriers' dataset) and riso-colors
// (Matt DesLauriers), all MIT. It packs the pinned npm versions into a temporary folder, converts
// each to our Palette shape, and copies the licence texts. Run it by hand when a version changes:
//   node scripts/vendor-palettes.mjs
// The output is committed; nothing runs this in a build.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const PACKAGES = { chromotome: '1.21.4', 'dictionary-of-colour-combinations': '1.0.2', 'riso-colors': '1.0.1' };
const OUT = 'src/lib/palettes';

// Our own few palettes, for looks the libraries don't have as one entry.
const OWN = [
  { id: 'gac/bauhaus', name: 'Bauhaus primaries', background: '#f2ede4', ink: '#151515', accents: ['#d62828', '#f2b705', '#1d4e9e'], weights: [1, 1, 1] },
  { id: 'gac/ink-on-paper', name: 'Ink on paper', background: '#f4efe6', ink: '#1a1a1a', accents: ['#1a1a1a'], weights: [1] },
  { id: 'gac/riso-two-ink', name: 'Riso blue and pink', background: '#fffdf6', ink: '#0078bf', accents: ['#0078bf', '#ff48b0'], weights: [1, 0.4] },
].map(p => ({ ...p, source: 'gac', licence: 'MIT' }));

// The palettes the presets name: bundled in defaults.ts so the first load needs no library.
const DEFAULT_IDS = [
  'chromotome/tundra3', 'chromotome/roygbiv-warm', 'chromotome/rag-taj', 'chromotome/hilda02', 'chromotome/dale-night',
  'chromotome/cako2', 'chromotome/system-03', 'chromotome/spatial02', 'chromotome/kov-06', 'chromotome/ducci-b',
  'chromotome/iiso-zeitung', 'chromotome/tsu-akasaka', 'chromotome/slicks', 'chromotome/retro', 'chromotome/revolucion',
  'wada/278', 'wada/243', 'wada/291', 'wada/288',
  'riso/blue',
  'gac/bauhaus', 'gac/ink-on-paper', 'gac/riso-two-ink',
];

const tmp = mkdtempSync(join(tmpdir(), 'gac-palettes-'));
const dir = {};
try {
  for (const [name, version] of Object.entries(PACKAGES)) {
    const tgz = execFileSync('npm', ['pack', `${name}@${version}`, '--silent', '--pack-destination', tmp], { encoding: 'utf8', shell: process.platform === 'win32' }).trim().split('\n').pop();
    const into = join(tmp, name);
    mkdirSync(into);
    // Relative paths from inside the folder: GNU tar reads "C:" in a path as a remote host.
    execFileSync('tar', ['-xzf', tgz, '-C', name], { cwd: tmp });
    dir[name] = join(into, 'package');
  }

  // ---- colour helpers (sRGB relative luminance, WCAG contrast) ----
  const lum = hex => {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a, b) => {
    const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
    return (x + 0.05) / (y + 0.05);
  };
  const hex = h => {
    const s = h.trim().toLowerCase();
    return s.length === 4 ? `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}` : s;
  };
  const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const title = s => s.replace(/[-_]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
  /** The colour with the most contrast against the background: the ink when none is given. */
  const inkFor = (background, colours) => colours.reduce((best, c) => (contrast(c, background) > contrast(best, background) ? c : best), colours[0]);

  // ---- chromotome: {name, colors, stroke?, background?} ----
  const chromo = (await import(pathToFileURL(join(dir.chromotome, 'dist/index.esm.js')).href)).getAll();
  const chromotome = chromo.map(p => {
    const colours = p.colors.map(hex);
    // A palette without a background uses its lightest colour as the paper.
    const background = p.background ? hex(p.background) : colours.reduce((a, c) => (lum(c) > lum(a) ? c : a));
    const accents = p.background || colours.length < 3 ? colours : colours.filter(c => c !== background);
    const ink = p.stroke ? hex(p.stroke) : inkFor(background, accents);
    // Equal weights, except the last colour, which is rarer.
    const weights = accents.map((_, i) => (i === accents.length - 1 && accents.length > 1 ? 0.4 : 1));
    return { id: `chromotome/${slug(p.name)}`, name: title(p.name), background, ink, accents, weights, source: 'chromotome', licence: 'MIT' };
  });

  // ---- Wada: colours, each listing the combinations it belongs to ----
  const wadaColours = JSON.parse(readFileSync(join(dir['dictionary-of-colour-combinations'], 'colors.json'), 'utf8'));
  const byCombo = new Map();
  for (const c of wadaColours) for (const n of c.combinations) byCombo.set(n, [...(byCombo.get(n) ?? []), c]);
  const wada = [...byCombo.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([n, members]) => {
      const colours = members.map(c => hex(c.hex));
      // The first colour is the background; the darkest of the rest is the ink; the others are accents.
      const background = colours[0];
      const rest = colours.slice(1);
      const ink = rest.reduce((a, c) => (lum(c) < lum(a) ? c : a));
      const others = rest.filter(c => c !== ink);
      const accents = others.length ? others : [ink];
      return { id: `wada/${n}`, name: `${n} · ${members.map(m => m.name).join(', ')}`, background, ink, accents, weights: accents.map(() => 1), source: 'wada', licence: 'MIT' };
    });

  // ---- riso: one ink per swatch, printed on white paper ----
  const risoInks = JSON.parse(readFileSync(join(dir['riso-colors'], 'riso-colors.json'), 'utf8'));
  const riso = risoInks.map(i => ({ id: `riso/${slug(i.name)}`, name: i.name, background: '#ffffff', ink: hex(i.hex), accents: [hex(i.hex)], weights: [1], source: 'riso', licence: 'MIT' }));

  // chromotome lists a few names twice: the later one gets a number.
  const unique = list => {
    const seen = new Map();
    return list.map(p => {
      const n = (seen.get(p.id) ?? 0) + 1;
      seen.set(p.id, n);
      return n === 1 ? p : { ...p, id: `${p.id}-${n}`, name: `${p.name} ${n}` };
    });
  };
  const libraries = { chromotome: unique(chromotome), wada: unique(wada), riso: unique(riso), own: OWN };

  // One palette per line: the files stay readable and diff by palette.
  const lines = list => `[\n${list.map(p => `  ${JSON.stringify(p)}`).join(',\n')}\n]`;
  mkdirSync(join(OUT, 'LICENSES'), { recursive: true });
  for (const [file, list] of Object.entries(libraries)) writeFileSync(join(OUT, `${file}.json`), `${lines(list)}\n`);
  const all = new Map(Object.values(libraries).flat().map(p => [p.id, p]));
  const missing = DEFAULT_IDS.filter(id => !all.has(id));
  if (missing.length) throw new Error(`defaults: no palette ${missing.join(', ')}`);
  writeFileSync(
    join(OUT, 'defaults.ts'),
    `// Generated by scripts/vendor-palettes.mjs: the palettes the presets name, bundled so the first load\n// needs no library. Edit DEFAULT_IDS there, not this file.\nimport type { Palette } from './types';\n\nexport const DEFAULT_PALETTES: readonly Palette[] = ${lines(DEFAULT_IDS.map(id => all.get(id)))};\n`,
  );
  copyFileSync(join(dir.chromotome, 'LICENSE'), join(OUT, 'LICENSES/chromotome.txt'));
  copyFileSync(join(dir['dictionary-of-colour-combinations'], 'LICENSE.md'), join(OUT, 'LICENSES/dictionary-of-colour-combinations.txt'));
  copyFileSync(join(dir['riso-colors'], 'LICENSE.md'), join(OUT, 'LICENSES/riso-colors.txt'));
  console.log(`palettes: ${Object.entries(libraries).map(([k, v]) => `${k} ${v.length}`).join(', ')}; defaults ${DEFAULT_IDS.length}`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
