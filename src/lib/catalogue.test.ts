import { describe, expect, it } from 'vitest';
import { analyzeSketch } from './params';
import { CATEGORIES, PRESETS, galleryGroups, libraryShelf } from './presets';

const core = (code: string) => {
  const a = analyzeSketch(code);
  if (!a.ok) throw new Error(a.problem.message);
  return a.params.filter(p => !p.more);
};

describe('preset catalogue', () => {
  it('has no duplicate ids', () => {
    const ids = PRESETS.map(p => p.id);
    expect(ids.length - new Set(ids).size).toBe(0);
  });

  it('every preset has a category, tags, a "Shows" line and a "Try this next" line', () => {
    for (const p of PRESETS) {
      expect(CATEGORIES, p.id).toContain(p.category);
      expect(p.tags.length, p.id).toBeGreaterThan(0);
      expect(p.shows.trim(), p.id).not.toBe('');
      expect(p.next.trim(), p.id).not.toBe('');
    }
  });

  it('every preset has 3 to 6 core settings', () => {
    const off = PRESETS.map(p => [p.id, core(p.code).length] as const).filter(([, n]) => n < 3 || n > 6);
    expect(off).toEqual([]);
  });

  it('the gallery groups by look, in category order, without the Library examples shelf', () => {
    const groups = galleryGroups();
    expect(groups.map(g => g.category)).toEqual(CATEGORIES.filter(c => groups.some(g => g.category === c)));
    const shown = groups.flatMap(g => g.items);
    expect(shown.some(p => p.shelf)).toBe(false);
    expect(libraryShelf().every(p => p.shelf === 'library')).toBe(true);
    expect(shown.length + libraryShelf().length).toBe(PRESETS.length);
  });

  it('matches the catalogue: merged and dropped presets are gone, the library examples are on the shelf', () => {
    const ids = new Set(PRESETS.map(p => p.id));
    for (const gone of ['flow-field', 'voronoi-drift', 'geo-sketchy', 'colour-bands', 'canvas-waves', 'orbits', 'geo-dashed-rings', 'oklch-rings']) expect(ids.has(gone), gone).toBe(false);
    expect(libraryShelf().map(p => p.id).sort()).toEqual(['falling-bodies', 'pixi-swarm', 'swinging-chains']);
    expect(PRESETS[0]!.id).toBe('geo-flow-lines');
  });
});
