// The awkward shapes (1.9, 16 §8): the cases geometry libraries get wrong. Every boolean, offset and
// outline runs on each, and must pass the guard or come back approximated, never throw.
import { createPath, type NewPoint, type PathData } from '@/features/geometry/path';

export interface AwkwardCase {
  name: string;
  a: PathData[];
  b: PathData[];
  fillRule: 'nonzero' | 'evenodd';
}

const corner = (x: number, y: number): NewPoint => ({ x, y, in: null, out: null, mode: 'corner' });
let n = 0;
const id = () => `s${n++}`;

export const polygon = (pts: readonly [number, number][], closed = true) => createPath(id(), pts.map(([x, y]) => corner(x, y)), closed);
export const rect = (x: number, y: number, w: number, h: number) => polygon([[x, y], [x + w, y], [x + w, y + h], [x, y + h]]);

/** A circle of four cubics (the usual 0.5523 handle length). */
export function circle(cx: number, cy: number, r: number, reverse = false): PathData {
  const k = 0.5522847498 * r;
  const pts: NewPoint[] = [
    { x: cx + r, y: cy, in: [0, -k], out: [0, k], mode: 'symmetric' },
    { x: cx, y: cy + r, in: [k, 0], out: [-k, 0], mode: 'symmetric' },
    { x: cx - r, y: cy, in: [0, k], out: [0, -k], mode: 'symmetric' },
    { x: cx, y: cy - r, in: [-k, 0], out: [k, 0], mode: 'symmetric' },
  ];
  if (reverse) {
    pts.reverse();
    for (const p of pts) [p.in, p.out] = [p.out, p.in];
  }
  return createPath(id(), pts, true);
}

/** A self-crossing star: every second corner of a regular polygon. */
export function star(cx: number, cy: number, r: number, corners = 5): PathData {
  const pts: [number, number][] = [];
  for (let i = 0; i < corners; i++) {
    const a = -Math.PI / 2 + (i * 2 * (2 * Math.PI)) / corners;
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return polygon(pts);
}

/** A glyph-like "B": one outline with two bowls, and two holes, all with curves. */
function glyphB(x: number, y: number, s: number): PathData[] {
  const c = (px: number, py: number, hin: [number, number] | null, hout: [number, number] | null): NewPoint => ({ x: x + px * s, y: y + py * s, in: hin && [hin[0] * s, hin[1] * s], out: hout && [hout[0] * s, hout[1] * s], mode: 'corner' });
  const outer = createPath(id(), [c(0, 0, null, null), c(0.5, 0, null, [0.3, 0]), c(0.55, 0.48, [0.3, 0], [0.35, 0.02]), c(0.6, 1, [0, -0.3], null), c(0, 1, null, null)], true);
  const holeTop = createPath(id(), [c(0.15, 0.12, null, null), c(0.15, 0.4, null, null), c(0.45, 0.4, null, [0.12, -0.14]), c(0.45, 0.12, [0.12, 0.14], null)], true);
  const holeBottom = createPath(id(), [c(0.15, 0.55, null, null), c(0.15, 0.88, null, null), c(0.45, 0.88, null, [0.14, -0.165]), c(0.45, 0.55, [0.14, 0.165], null)], true);
  return [outer, holeTop, holeBottom];
}

/** A jittery pencil stroke, closed: many points along a wobbly loop (seeded, so it never changes). */
function pencil(cx: number, cy: number, r: number, count = 120): PathData {
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) - 0.5;
  const pts: [number, number][] = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * 2 * Math.PI;
    const rr = r * (1 + 0.06 * rand());
    pts.push([cx + rr * Math.cos(a) + rand() * 1.5, cy + rr * Math.sin(a) + rand() * 1.5]);
  }
  return polygon(pts);
}

export const AWKWARD: AwkwardCase[] = [
  { name: 'overlapping circles', a: [circle(0, 0, 50)], b: [circle(40, 10, 50)], fillRule: 'nonzero' },
  { name: 'the same circle twice', a: [circle(0, 0, 50)], b: [circle(0, 0, 50)], fillRule: 'nonzero' },
  { name: 'identical squares', a: [rect(0, 0, 100, 100)], b: [rect(0, 0, 100, 100)], fillRule: 'nonzero' },
  { name: 'squares sharing an edge', a: [rect(0, 0, 100, 100)], b: [rect(100, 0, 100, 100)], fillRule: 'nonzero' },
  { name: 'squares sharing part of an edge', a: [rect(0, 0, 100, 100)], b: [rect(100, 50, 100, 100)], fillRule: 'nonzero' },
  { name: 'squares touching at a corner', a: [rect(0, 0, 100, 100)], b: [rect(100, 100, 100, 100)], fillRule: 'nonzero' },
  { name: 'one square inside another', a: [rect(0, 0, 100, 100)], b: [rect(25, 25, 50, 50)], fillRule: 'nonzero' },
  { name: 'apart', a: [rect(0, 0, 50, 50)], b: [rect(100, 100, 50, 50)], fillRule: 'nonzero' },
  { name: 'circles touching at one point', a: [circle(0, 0, 50)], b: [circle(100, 0, 50)], fillRule: 'nonzero' },
  { name: 'a circle on a square’s edge', a: [rect(0, 0, 100, 100)], b: [circle(50, 150, 50)], fillRule: 'nonzero' },
  { name: 'a self-crossing star and a circle (nonzero)', a: [star(0, 0, 100)], b: [circle(0, 0, 45)], fillRule: 'nonzero' },
  { name: 'a self-crossing star and a square (evenodd)', a: [star(0, 0, 100)], b: [rect(-30, -30, 60, 60)], fillRule: 'evenodd' },
  { name: 'a ring with a hole across a bar', a: [circle(0, 0, 100), circle(0, 0, 60, true)], b: [rect(-150, -20, 300, 40)], fillRule: 'nonzero' },
  { name: 'a near-degenerate sliver', a: [polygon([[0, 0], [1000, 0.001], [1000, 0]])], b: [rect(400, -50, 100, 100)], fillRule: 'nonzero' },
  { name: 'a glyph “B” and a bar', a: glyphB(0, 0, 200), b: [rect(-20, 80, 200, 40)], fillRule: 'nonzero' },
  { name: 'a jittery pencil loop and a circle', a: [pencil(0, 0, 80)], b: [circle(60, 0, 50)], fillRule: 'nonzero' },
  { name: 'a repeated point', a: [polygon([[0, 0], [100, 0], [100, 0], [100, 100], [0, 100]])], b: [rect(50, 50, 100, 100)], fillRule: 'nonzero' },
  { name: 'tiny (0.001 across)', a: [circle(0, 0, 0.0005)], b: [circle(0.0004, 0, 0.0005)], fillRule: 'nonzero' },
  { name: 'huge (100,000 across)', a: [circle(0, 0, 50_000)], b: [rect(0, 0, 80_000, 80_000)], fillRule: 'nonzero' },
  { name: 'a plus of thin bars', a: [rect(-100, -0.5, 200, 1)], b: [rect(-0.5, -100, 1, 200)], fillRule: 'nonzero' },
];
