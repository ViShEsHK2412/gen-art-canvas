import fc from 'fast-check';
import FastNoiseLite from 'fastnoise-lite';
import { describe, expect, it } from 'vitest';
import { createGeo } from '@/geo/geo.js';
import { FNL_SCRIPT, FNL_URL } from '@/geo/fnl-source';
import { GEO_SCRIPT } from '@/geo/source';
import pkg from '../../../package.json';
import { createNodes } from '@/nodes/nodes.js';
import { NODE_PRESET, nodeLayerCode, noiseOf, STARTER_GRAPH } from '@/nodes/node-layer';
import type { GraphDef } from '@/nodes/nodes';
import { createNoise, loopNoise } from './noise';

const xy = fc.double({ min: -1000, max: 1000, noNaN: true });

describe('noise v2 (FastNoiseLite)', () => {
  it('is the same for the same seed, and differs between seeds', () => {
    fc.assert(
      fc.property(fc.integer(), xy, xy, xy, (seed, x, y, z) => {
        const a = createNoise(seed), b = createNoise(seed);
        expect(a.noise2(x, y)).toBe(b.noise2(x, y));
        expect(a.noise3(x, y, z)).toBe(b.noise3(x, y, z));
        expect(a.fractal({ octaves: 5 })(x, y)).toBe(b.fractal({ octaves: 5 })(x, y));
        expect(a.cellular()(x, y, z)).toBe(b.cellular()(x, y, z));
        expect(a.warp({ amp: 20 })(x, y)).toEqual(b.warp({ amp: 20 })(x, y));
      }),
      { numRuns: 300 },
    );
    const at = (seed: number) => Array.from({ length: 50 }, (_, i) => createNoise(seed).noise2(i * 0.37, i * 0.11));
    expect(at(1)).not.toEqual(at(2));
  });

  it('stays in −1…1 and is smooth', () => {
    const n = createNoise(7);
    for (let i = 0; i < 2000; i++) {
      const x = i * 0.013, y = Math.sin(i) * 9;
      const v = n.noise3(x, y, 0.5);
      expect(Math.abs(v)).toBeLessThanOrEqual(1);
      expect(Math.abs(n.noise3(x + 1e-4, y, 0.5) - v)).toBeLessThan(0.01);
    }
  });

  it('a 2D read is not a 3D read at z = 0 called with two arguments by mistake', () => {
    const n = createNoise(3);
    expect(n.noise3(0.3, 0.7)).toBe(n.noise2(0.3, 0.7));
  });
});

describe('looping noise', () => {
  it('the value at t + period is exactly the value at t, for frame numbers', () => {
    fc.assert(
      fc.property(fc.integer(), xy, xy, fc.integer({ min: -100_000, max: 100_000 }), fc.integer({ min: 1, max: 10_000 }), (seed, x, y, t, period) => {
        const loop = loopNoise(seed);
        expect(loop(x, y, t + period, period)).toBe(loop(x, y, t, period));
        expect(loop(x, y, t + 3 * period, period, 2.5)).toBe(loop(x, y, t, period, 2.5));
      }),
      { numRuns: 500 },
    );
  });

  it('moves smoothly through the loop, and repeats per seed', () => {
    const a = loopNoise(11), b = loopNoise(11);
    let prev = a(1, 2, 0, 600);
    for (let t = 1; t <= 600; t++) {
      const v = a(1, 2, t, 600);
      expect(v).toBe(b(1, 2, t, 600));
      expect(Math.abs(v - prev)).toBeLessThan(0.05);
      prev = v;
    }
  });
});

describe('the engine', () => {
  it('geo.noise is unchanged (the values older documents were drawn with)', () => {
    const g = createGeo(1);
    // Taken before FastNoiseLite came in: any change here would move every old picture.
    expect([g.noise(0.5, 1.25, 2), g.noise(-3.1, 7.7), g.noise(10)].map(v => v.toFixed(12))).toMatchSnapshot();
  });

  it('geo.fnl is FastNoiseLite at the scale of geo.noise, seeded by the layer', () => {
    (globalThis as { FastNoiseLite?: unknown }).FastNoiseLite = FastNoiseLite;
    try {
      const f = createGeo(5).fnl(), same = createGeo(5).fnl(5), other = createGeo(6).fnl();
      expect(f.GetNoise(0.3, 0.4, 0.5)).toBe(same.GetNoise(0.3, 0.4, 0.5));
      expect(f.GetNoise(0.3, 0.4, 0.5)).not.toBe(other.GetNoise(0.3, 0.4, 0.5));
      expect(f.GetNoise(0.3, 0.4, 0.5)).toBe(createNoise(5).noise3(0.3, 0.4, 0.5));
    } finally {
      delete (globalThis as { FastNoiseLite?: unknown }).FastNoiseLite;
    }
  });

  it('exported pages carry FastNoiseLite inside the layer script, and workers load it on first use', () => {
    // As html-page.ts writes it: FastNoiseLite, then geo, in one function.
    const [geo] = new Function(`${FNL_SCRIPT}\n${GEO_SCRIPT}\nreturn [createGeo(9)];`)() as [ReturnType<typeof createGeo>];
    expect(geo.fnl().GetNoise(1.5, 2.5, 3.5)).toBe(createNoise(9).noise3(1.5, 2.5, 3.5));
    expect('FastNoiseLite' in globalThis).toBe(false);
    // As the worker does: GEO_SCRIPT alone (the first-load text), FastNoiseLite from loadNoise, once.
    let loads = 0;
    const [create] = new Function(`${GEO_SCRIPT}\nreturn [createGeo];`)() as [typeof createGeo];
    const lazy = create(9, { loadNoise: () => (loads++, FastNoiseLite) });
    expect(loads).toBe(0);
    expect(lazy.fnl().GetNoise(1.5, 2.5, 3.5)).toBe(createNoise(9).noise3(1.5, 2.5, 3.5));
    expect(GEO_SCRIPT).not.toContain('class FastNoiseLite');
    expect(FNL_URL).toBe(`/vendor/fastnoise-lite@${pkg.dependencies['fastnoise-lite']}/FastNoiseLite.js`);
  });

  it('node layers made before keep geo.noise; new ones use FastNoiseLite', () => {
    expect(nodeLayerCode(STARTER_GRAPH)).toContain('nodes.runner();');
    expect(noiseOf(nodeLayerCode(STARTER_GRAPH))).toBe(1);
    expect(noiseOf(NODE_PRESET.code)).toBe(2);

    const [geo] = new Function(`${FNL_SCRIPT}\n${GEO_SCRIPT}\nreturn [createGeo(4)];`)() as [ReturnType<typeof createGeo>];
    const nodes = createNodes(geo);
    // A circle whose radius is the noise value, so the Output needs the Noise node.
    const graph: GraphDef = {
      nodes: [
        { id: 'n', type: 'noise-value', x: 0, y: 0, values: { x: 0.25, y: 0.5, z: 0.75, amount: 1 } },
        { id: 'c', type: 'circle', x: 0, y: 0, values: {} },
        { id: 'out', type: 'output', x: 0, y: 0, values: {} },
      ],
      edges: [
        { id: 'e1', from: 'n', fromPort: 'value', to: 'c', toPort: 'radius' },
        { id: 'e2', from: 'c', fromPort: 'shapes', to: 'out', toPort: 'shapes' },
      ],
    };
    const value = (noise?: 1 | 2) => {
      const r = (noise ? nodes.runner({ noise }) : nodes.runner()).run(graph, { t: 0, frame: 0, width: 1080, height: 1080, params: {} });
      return r.info.n?.value;
    };
    expect(value()).toBe(geo.noise(0.25, 0.5, 0.75));
    expect(value(1)).toBe(geo.noise(0.25, 0.5, 0.75));
    expect(value(2)).toBe(createNoise(4).noise3(0.25, 0.5, 0.75));
    expect(value(2)).not.toBe(value(1));
  });
});
