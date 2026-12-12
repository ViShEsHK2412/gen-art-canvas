import { describe, expect, it } from 'vitest';
import { createGeo } from '@/geo/geo.js';

/** Flow lines (Jobard–Lefer): different streamlines never come closer than half the spacing. */
describe('flow lines spacing', () => {
  for (const [chaos, spacing] of [
    [0.3, 14],
    [1, 8],
    [0, 30],
  ] as const) {
    it(`chaos ${chaos}, spacing ${spacing}`, () => {
      const geo = createGeo(4127);
      const size = 600;
      const scale = 0.0012 + chaos * 0.006;
      const turn = (0.4 + chaos * 3) * Math.PI;
      const field = (x: number, y: number) => geo.noise(x * scale, y * scale) * turn;
      const lines = geo.withSeed(4127, () => geo.flowLines(field, geo.poisson(size, size, spacing), { step: 2, steps: 250, gap: spacing, box: [0, 0, size, size] }));
      expect(lines.length).toBeGreaterThan(10);

      // Every point in a grid of half-spacing cells; compare with points of other lines nearby.
      const cell = spacing / 2;
      const grid = new Map<string, Array<[number, number, number]>>();
      lines.forEach((line, li) => {
        for (const [x, y] of line) {
          const k = `${Math.floor(x / cell)},${Math.floor(y / cell)}`;
          if (!grid.has(k)) grid.set(k, []);
          grid.get(k)!.push([x, y, li]);
        }
      });
      let closest = Infinity;
      lines.forEach((line, li) => {
        for (const [x, y] of line) {
          const cx = Math.floor(x / cell), cy = Math.floor(y / cell);
          for (let dx = -1; dx <= 1; dx++)
            for (let dy = -1; dy <= 1; dy++)
              for (const [px, py, pl] of grid.get(`${cx + dx},${cy + dy}`) ?? []) if (pl !== li) closest = Math.min(closest, Math.hypot(px - x, py - y));
        }
      });
      expect(closest).toBeGreaterThanOrEqual(spacing * 0.5);
    });
  }
});
