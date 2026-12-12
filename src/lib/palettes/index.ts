import { DEFAULT_PALETTES } from './defaults';
import type { Palette, PaletteSource } from './types';

export type { Palette, PaletteSource } from './types';
export { DEFAULT_PALETTES } from './defaults';

/** The libraries, in the order the palette picker shows them, with the credit each needs. */
export const PALETTE_LIBRARIES: readonly { source: PaletteSource; name: string; credit: string }[] = [
  { source: 'chromotome', name: 'Chromotome', credit: 'Palettes by Kjetil Golid (chromotome, MIT).' },
  { source: 'wada', name: 'Wada', credit: "Sanzo Wada, A Dictionary of Colour Combinations (1933–34); dataset by Matt DesLauriers (MIT)." },
  { source: 'riso', name: 'Riso', credit: 'Risograph inks from riso-colors by Matt DesLauriers (MIT).' },
  { source: 'gac', name: 'Ours', credit: 'Made for this app.' },
];

// Each library is its own chunk, loaded the first time it is asked for.
const LOADERS: Record<PaletteSource, () => Promise<{ default: Palette[] }>> = {
  chromotome: () => import('./chromotome.json') as Promise<{ default: Palette[] }>,
  wada: () => import('./wada.json') as Promise<{ default: Palette[] }>,
  riso: () => import('./riso.json') as Promise<{ default: Palette[] }>,
  gac: () => import('./own.json') as Promise<{ default: Palette[] }>,
};
const loaded = new Map<PaletteSource, Promise<readonly Palette[]>>();

/** Every palette in one library. Loaded once, then shared. */
export function loadLibrary(source: PaletteSource): Promise<readonly Palette[]> {
  let p = loaded.get(source);
  if (!p) {
    p = LOADERS[source]().then(m => m.default);
    loaded.set(source, p);
  }
  return p;
}

const byId = new Map(DEFAULT_PALETTES.map(p => [p.id, p]));

/** A bundled palette by id, without loading a library; undefined for any other id. */
export function defaultPalette(id: string): Palette | undefined {
  return byId.get(id);
}

const HEX = /^#[0-9a-f]{6}$/;

/** Whether a value is a whole, usable palette (a saved project's value is checked before it is used). */
export function isPalette(v: unknown): v is Palette {
  if (!v || typeof v !== 'object') return false;
  const p = v as Partial<Palette>;
  return (
    typeof p.id === 'string' &&
    typeof p.name === 'string' &&
    typeof p.background === 'string' &&
    HEX.test(p.background) &&
    typeof p.ink === 'string' &&
    HEX.test(p.ink) &&
    Array.isArray(p.accents) &&
    p.accents.length > 0 &&
    p.accents.every(c => typeof c === 'string' && HEX.test(c)) &&
    Array.isArray(p.weights) &&
    p.weights.length === p.accents.length &&
    p.weights.every(w => typeof w === 'number' && Number.isFinite(w) && w >= 0) &&
    p.weights.some(w => w > 0) &&
    typeof p.source === 'string' &&
    typeof p.licence === 'string'
  );
}
