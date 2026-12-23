// Types for geo.js (kept as plain JavaScript so the same source runs in workers and exported pages).
export type Point = [number, number];
export type Path = Point[];
export type Box = [number, number, number, number];
type Target = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | { drawingContext: unknown } | undefined;

export interface Cell {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Geo {
  /** The layer's seed, for withSeed: work seeded from it repeats exactly at any frame. */
  readonly seed: number;
  /**
   * Says a long draw is still working. Call it inside a loop that can run for seconds in one draw,
   * such as stepping a simulation to the frame shown after a setting changed, so it is not stopped as
   * stuck. Cheap to call every step.
   */
  working(): void;
  TAU: number;
  rand(a?: number, b?: number): number;
  withSeed<T>(n: number, fn: () => T): T;
  /** One of items, chosen with rand; weights (default all 1) make some rarer, such as a palette's accent. */
  pick<T>(items: readonly T[], weights?: readonly number[]): T;
  /** One generation on a wrapping grid: rule 'B3/S23'-style (states 0/1) or 'brain' (0 off, 1 on, 2 dying). */
  cellular(cells: Uint8Array, cols: number, rows: number, rule: string): Uint8Array;
  dist(a: Point, b: Point): number;
  length(path: Path, closed?: boolean): number;
  area(poly: Path): number;
  centroid(poly: Path): Point;
  bounds(points: Path | Path[]): Box;
  circle(cx: number, cy: number, r: number, n?: number): Path;
  polygon(cx: number, cy: number, r: number, sides?: number, rotation?: number): Path;
  rect(x: number, y: number, w: number, h: number): Path;
  grid(cols: number, rows: number, width: number, height: number): Array<Cell & { col: number; row: number; center: Point }>;
  map(path: Path, f: (p: Point, i: number) => Point): Path;
  translate(path: Path, dx: number, dy: number): Path;
  scale(path: Path, sx: number, sy?: number, origin?: Point): Path;
  rotate(path: Path, angle: number, origin?: Point): Path;
  simplify(path: Path, tolerance?: number): Path;
  smooth(path: Path, passes?: number, closed?: boolean): Path;
  resample(path: Path, spacing: number, closed?: boolean): Path;
  dash(path: Path, on: number, off: number, closed?: boolean): Path[];
  inset(poly: Path, d: number): Path | null;
  rough(path: Path, o?: { roughness?: number; passes?: number; closed?: boolean; bow?: number }): Path[];
  poisson(width: number, height: number, radius: number, o?: { k?: number; limit?: number }): Path;
  subdivide(x: number, y: number, w: number, h: number, o?: { depth?: number; min?: number; chance?: number; jitter?: number }): Array<Cell & { depth: number }>;
  delaunay(points: Path): Path[];
  voronoi(points: Path, box: Box): Path[];
  relax(points: Path, box: Box, passes?: number): Path;
  union(a: Path | Path[], b?: Path | Path[]): Path[];
  difference(a: Path | Path[], b: Path | Path[]): Path[];
  intersection(a: Path | Path[], b: Path | Path[]): Path[];
  xor(a: Path | Path[], b: Path | Path[]): Path[];
  offset(shapes: Path | Path[], d: number, o?: { join?: 'round' | 'miter' | 'square'; miterLimit?: number }): Path[];
  outline(paths: Path | Path[], width: number, o?: { join?: 'round' | 'miter' | 'square'; end?: 'round' | 'butt' | 'square'; miterLimit?: number }): Path[];
  flowLines(field: (x: number, y: number) => number, seeds: Path, o?: { step?: number; steps?: number; gap?: number; box?: Box | null; both?: boolean }): Path[];
  lsystem(axiom: string, rules: Record<string, string>, n: number): string;
  turtle(commands: string, o?: { x?: number; y?: number; heading?: number; angle?: number; step?: number; shrink?: number; jitter?: number }): Path[];
  hatch(poly: Path, spacing: number, angle?: number): Path[];
  contours(field: (x: number, y: number) => number, width: number, height: number, cell: number, levels: number | number[]): Path[];
  join(segments: Path[]): Path[];
  noise(x: number, y?: number, z?: number): number;
  noiseSeed(n?: number): void;
  /** A FastNoiseLite generator (OpenSimplex2, frequency 1), seeded with `n` (default: the layer's seed). */
  fnl(n?: number): import('fastnoise-lite').default;
  trace(target: Target, shapes: Path | Path[], closed?: boolean): void;
  draw(target: Target, shapes: Path | Path[], o?: { stroke?: string | null; fill?: string | null; width?: number; closed?: boolean }): void;
}

/** `loadNoise`: returns the FastNoiseLite class, for geo.fnl where it is not defined beside geo. */
export function createGeo(seed?: number, o?: { loadNoise?: () => unknown }): Geo;
