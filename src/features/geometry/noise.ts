// Noise for the evaluator and new generators (decision 1-A): FastNoiseLite for 2D and 3D noise,
// fractals and cellular noise, and simplex-noise in 4D for noise that loops in time. geo.noise, the
// sketch API older documents draw with, is not this: it stays exactly as it was (src/geo/geo.js).

import FastNoiseLite from 'fastnoise-lite';
import { createNoise4D } from 'simplex-noise';

export type Noise2 = (x: number, y: number) => number;
export type Noise3 = (x: number, y: number, z?: number) => number;

export interface FractalOptions {
  type?: 'fbm' | 'ridged' | 'pingpong';
  octaves?: number;
  lacunarity?: number;
  gain?: number;
}

export interface CellularOptions {
  distance?: 'euclidean' | 'euclidean-squared' | 'manhattan' | 'hybrid';
  /** What each point reads: its cell's value, or the distance to the nearest point(s). */
  returns?: 'cell' | 'distance' | 'distance2' | 'distance2-add' | 'distance2-sub' | 'distance2-mul' | 'distance2-div';
  /** 0: points on a grid; 1: the usual scatter. */
  jitter?: number;
}

export interface WarpOptions {
  /** How far a point moves at most. */
  amp?: number;
  /** The size of the warp's features (frequency, as in noise2). */
  frequency?: number;
}

export interface Noise {
  /** OpenSimplex2 at frequency 1, in −1…1. */
  noise2: Noise2;
  noise3: Noise3;
  fractal(o?: FractalOptions): Noise3;
  cellular(o?: CellularOptions): Noise3;
  /** Moves a point by noise (domain warp): feed the result to another noise for marbled shapes. */
  warp(o?: WarpOptions): (x: number, y: number) => [number, number];
}

const FRACTAL = { fbm: 'FBm', ridged: 'Ridged', pingpong: 'PingPong' } as const;
const DISTANCE = { euclidean: 'Euclidean', 'euclidean-squared': 'EuclideanSq', manhattan: 'Manhattan', hybrid: 'Hybrid' } as const;
const RETURNS = {
  cell: 'CellValue',
  distance: 'Distance',
  distance2: 'Distance2',
  'distance2-add': 'Distance2Add',
  'distance2-sub': 'Distance2Sub',
  'distance2-mul': 'Distance2Mul',
  'distance2-div': 'Distance2Div',
} as const;

function make(seed: number, type: string): FastNoiseLite {
  const f = new FastNoiseLite(seed | 0);
  f.SetNoiseType(type);
  f.SetFrequency(1);
  return f;
}

/** GetNoise picks 2D or 3D by its argument count, so the 2D form must be called with two. */
const read = (f: FastNoiseLite): Noise3 => (x, y, z) => (z === undefined ? f.GetNoise(x, y) : f.GetNoise(x, y, z));

/** Noise seeded with `seed`: the same seed gives the same values on every run and machine. */
export function createNoise(seed: number): Noise {
  const base = make(seed, FastNoiseLite.NoiseType.OpenSimplex2);
  return {
    noise2: (x, y) => base.GetNoise(x, y),
    noise3: read(base),
    fractal({ type = 'fbm', octaves = 4, lacunarity = 2, gain = 0.5 } = {}) {
      const f = make(seed, FastNoiseLite.NoiseType.OpenSimplex2);
      f.SetFractalType(FRACTAL[type]);
      f.SetFractalOctaves(Math.max(1, Math.min(12, Math.round(octaves))));
      f.SetFractalLacunarity(lacunarity);
      f.SetFractalGain(gain);
      return read(f);
    },
    cellular({ distance = 'euclidean', returns = 'distance', jitter = 1 } = {}) {
      const f = make(seed, FastNoiseLite.NoiseType.Cellular);
      f.SetCellularDistanceFunction(DISTANCE[distance]);
      f.SetCellularReturnType(RETURNS[returns]);
      f.SetCellularJitter(jitter);
      return read(f);
    },
    // FastNoiseLite 1.1.1's own DomainWrap only accepts its Vector2 class, which the package does not
    // export, so the warp is the usual pair of noise reads, the second far from the first.
    warp({ amp = 1, frequency = 1 } = {}) {
      const a = make(seed ^ 0x5bd1e995, FastNoiseLite.NoiseType.OpenSimplex2);
      const b = make(seed ^ 0x27d4eb2f, FastNoiseLite.NoiseType.OpenSimplex2);
      a.SetFrequency(frequency);
      b.SetFrequency(frequency);
      return (x, y) => [x + a.GetNoise(x, y) * amp, y + b.GetNoise(x + 113.5, y - 71.25) * amp];
    },
  };
}

/** mulberry32, as the sketch worker seeds Math.random: a repeatable stream in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Noise that loops: `loop(x, y, t, period)` is 4D simplex noise at (x, y) and at the point of a
 * circle that `t` goes once round every `period`, so the value at t + period is the value at t.
 * Exactly so for whole numbers (frames); for fractions as far as `t % period` is exact.
 * `radius`: the circle's size in noise space; larger changes faster through the loop.
 */
export function loopNoise(seed: number): (x: number, y: number, t: number, period: number, radius?: number) => number {
  const n4 = createNoise4D(mulberry32(seed));
  return (x, y, t, period, radius = 1) => {
    if (!(period > 0)) return n4(x, y, 0, 0);
    const phase = (((t % period) + period) % period) / period;
    const a = phase * 2 * Math.PI;
    return n4(x, y, Math.cos(a) * radius, Math.sin(a) * radius);
  };
}
