import { describe, expect, it } from 'vitest';
import { DEFAULT_PALETTES, PALETTE_LIBRARIES, defaultPalette, isPalette, loadLibrary } from '.';

const all = async () => (await Promise.all(PALETTE_LIBRARIES.map(l => loadLibrary(l.source)))).flat();

describe('vendored palettes', () => {
  it('every palette parses, with valid hex colours and weights that sum above 0', async () => {
    const list = await all();
    expect(list.length).toBeGreaterThan(550);
    const bad = list.filter(p => !isPalette(p as unknown)).map(p => (p as { id: string }).id);
    expect(bad).toEqual([]);
  });

  it('each library holds only its own source, in the expected numbers', async () => {
    const counts = Object.fromEntries(await Promise.all(PALETTE_LIBRARIES.map(async l => [l.source, (await loadLibrary(l.source)).filter(p => p.source === l.source).length])));
    expect(counts.chromotome).toBeGreaterThanOrEqual(170);
    expect(counts.wada).toBe(348);
    expect(counts.riso).toBeGreaterThanOrEqual(70);
    for (const l of PALETTE_LIBRARIES) expect((await loadLibrary(l.source)).every(p => p.source === l.source)).toBe(true);
  });

  it('ids are unique across every library', async () => {
    const ids = (await all()).map(p => p.id);
    expect(ids.length - new Set(ids).size).toBe(0);
  });

  it('every bundled default exists in its library, unchanged', async () => {
    const byId = new Map((await all()).map(p => [p.id, p]));
    for (const p of DEFAULT_PALETTES) expect(byId.get(p.id)).toEqual(p);
    expect(DEFAULT_PALETTES.length).toBeGreaterThanOrEqual(15);
    expect(defaultPalette('chromotome/tundra3')?.name).toBe('Tundra3');
    expect(defaultPalette('nope/missing')).toBeUndefined();
  });

  it('isPalette refuses broken values', () => {
    const good = DEFAULT_PALETTES[0]!;
    expect(isPalette(good)).toBe(true);
    for (const broken of [null, 3, 'tundra', { ...good, background: 'red' }, { ...good, accents: [] }, { ...good, weights: [0, 0, 0, 0] }, { ...good, weights: [1] }, { ...good, ink: '#fff' }])
      expect(isPalette(broken)).toBe(false);
  });

  it('a library loads once and is shared', async () => {
    expect(loadLibrary('riso')).toBe(loadLibrary('riso'));
  });
});
