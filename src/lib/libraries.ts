import registry from './libraries.json';
import { RUNTIME_LABEL, type P5Major, type Runtime } from './presets';

/** An add-on library a sketch layer can load: vendored, pinned, loaded before the sketch's code. */
export interface Library {
  id: string;
  name: string;
  package: string;
  file: string;
  /** Name the unmodified copy is served under, when the file's own extension is not .js. */
  as?: string;
  license: string;
  licenseFile: string;
  /** The global the library defines (`Matter`, `d3`, `brush`). */
  global: string;
  description: string;
  /** Regular expression source that finds the library's use in a sketch. */
  detect: string;
  runtimes: Runtime[];
  /** For a library kept in this repo rather than installed (Clipper 6, decision 1-B): its folder and version. */
  source?: string;
  version?: string;
  /** Built from the package's ES module entry into a classic script (scripts/vendor.mjs), not copied. */
  build?: { entry: string; global: string };
  /** p5 majors it works with; all when absent. */
  p5?: P5Major[];
}

export const LIBRARIES: readonly Library[] = (registry as { libraries: Library[] }).libraries;

const byId = new Map(LIBRARIES.map(l => [l.id, l]));
export const libraryById = (id: string) => byId.get(id);

/** Version of each library package, injected at build time from node_modules. */
export const libraryVersion = (lib: Library) => __LIBRARY_VERSIONS__[lib.package] ?? '';

/** Served path of the unmodified file, copied by scripts/vendor.mjs. */
export const libraryUrl = (lib: Library) => `/vendor/${lib.package}@${libraryVersion(lib)}/${lib.as ?? lib.file.split('/').pop()}`;
export const libraryLicenseUrl = (lib: Library) => `/vendor/${lib.package}@${libraryVersion(lib)}/${lib.licenseFile}`;

/** Whether a layer with this runtime (and p5 major) can load the library. */
export const libraryFits = (lib: Library, runtime: Runtime, p5: P5Major) => lib.runtimes.includes(runtime) && (runtime !== 'p5' || !lib.p5 || lib.p5.includes(p5));

/** Why a library can't load on this layer, in words, or null when it can. */
export function libraryBlocker(lib: Library, runtime: Runtime, p5: P5Major): string | null {
  if (!lib.runtimes.includes(runtime)) return `Needs a ${lib.runtimes.map(r => RUNTIME_LABEL[r]).join(' or ')} layer.`;
  if (runtime === 'p5' && lib.p5 && !lib.p5.includes(p5)) return `Needs p5 ${lib.p5.join(' or ')}.x.`;
  return null;
}

/** Keeps known ids only, without repeats, in registry order, so the load order is stable. */
export function normalizeLibraries(ids: readonly unknown[] | undefined): string[] {
  const set = new Set((ids ?? []).filter((x): x is string => typeof x === 'string'));
  return LIBRARIES.filter(l => set.has(l.id)).map(l => l.id);
}

/** URLs to load for a layer, in registry order. Libraries that don't fit the layer are skipped. */
export function libraryUrls(ids: readonly string[], runtime: Runtime, p5: P5Major): string[] {
  return normalizeLibraries(ids)
    .map(id => byId.get(id)!)
    .filter(l => libraryFits(l, runtime, p5))
    .map(libraryUrl);
}

/** Comments and strings would give false matches ("// uses Matter.js later"), so they are blanked first. */
function codeOnly(code: string): string {
  return code
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ')
    .replace(/(["'`])(?:\\.|(?!\1)[^\\\n])*\1/g, '""');
}

/** Libraries the code uses, judged by the names it calls (`Matter.Engine`, `d3.Delaunay`). */
export function detectLibraries(code: string): string[] {
  const src = codeOnly(code);
  return LIBRARIES.filter(l => new RegExp(l.detect).test(src)).map(l => l.id);
}
