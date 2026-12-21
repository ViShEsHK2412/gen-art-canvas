// Kernel checks that need a browser: Paper 0.12.18 (the last release, item-based) as a second
// opinion on rc.1's booleans, and `contains` against the canvas's own isPointInPath.
import paperLegacy from 'paper-legacy/dist/paper-core.js';
import { describe, expect, it } from 'vitest';
import { AWKWARD } from '../../../tests/fixtures/shapes/awkward';
import { kernel, type BooleanOp } from './kernel';
import { createPath, toPath2D, toSegmentValues, type NewPoint, type PathData } from './path';

type LegacyItem = { unite(o: LegacyItem): LegacyItem; subtract(o: LegacyItem): LegacyItem; intersect(o: LegacyItem): LegacyItem; exclude(o: LegacyItem): LegacyItem; children?: LegacyItem[]; segments?: LegacySegment[]; closed?: boolean; className: string };
type LegacySegment = { point: { x: number; y: number }; handleIn: { x: number; y: number }; handleOut: { x: number; y: number } };
type LegacyScope = {
  setup(size: unknown): void;
  Size: new (w: number, h: number) => unknown;
  CompoundPath: new (o: { children: unknown[]; fillRule: string; insert: boolean }) => LegacyItem;
  Path: new (o: { segments: unknown[]; closed: boolean; insert: boolean }) => LegacyItem;
};

const legacy = new (paperLegacy as unknown as { PaperScope: new () => LegacyScope }).PaperScope();
legacy.setup(new legacy.Size(1, 1));

const toLegacy = (paths: PathData[], fillRule: string) => new legacy.CompoundPath({ children: paths.map(p => new legacy.Path({ segments: toSegmentValues(p), closed: p.closed, insert: false })), fillRule, insert: false });

let made = 0;
function fromLegacy(item: LegacyItem): PathData[] {
  const list = item.children ?? [item];
  return list.flatMap(c =>
    c.segments
      ? [
          createPath(
            `l${made++}`,
            c.segments.map((s): NewPoint => ({ x: s.point.x, y: s.point.y, in: s.handleIn.x || s.handleIn.y ? [s.handleIn.x, s.handleIn.y] : null, out: s.handleOut.x || s.handleOut.y ? [s.handleOut.x, s.handleOut.y] : null, mode: 'corner' })),
            c.closed ?? true,
          ),
        ]
      : [],
  );
}

describe('Paper 1.0.0-rc.1 against 0.12.18', () => {
  it('boolean areas agree within 1e-3 on the awkward shapes; any disagreement is recorded for review', () => {
    const disagreements: string[] = [];
    for (const c of AWKWARD) {
      const scale = Math.max(kernel.area(c.a, c.fillRule), kernel.area(c.b, c.fillRule));
      for (const op of ['unite', 'subtract', 'intersect', 'exclude'] as BooleanOp[]) {
        const result = kernel.boolean(op, c.a, c.b, c.fillRule);
        const now = kernel.area(result.paths, result.fillRule);
        let before: number;
        try {
          const r = toLegacy(c.a, c.fillRule)[op](toLegacy(c.b, c.fillRule));
          before = kernel.area(fromLegacy(r));
        } catch (e) {
          disagreements.push(`${c.name} · ${op}: 0.12.18 threw (${(e as Error).message})`);
          continue;
        }
        const diff = Math.abs(now - before) / scale;
        if (!(diff <= 1e-3)) disagreements.push(`${c.name} · ${op}: rc.1 ${now.toPrecision(6)}, 0.12.18 ${before.toPrecision(6)}`);
      }
    }
    expect(disagreements).toMatchSnapshot();
  });
});

describe('contains', () => {
  it('agrees with the canvas’s isPointInPath on 10,000 random points, away from the outline', () => {
    const ctx = new OffscreenCanvas(1, 1).getContext('2d')!;
    let seed = 11;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let checked = 0;
    for (const c of AWKWARD) {
      const paths = [...c.a];
      const b = kernel.bounds(paths);
      const near = Math.max(b.w, b.h) * 1e-4;
      // The canvas works in float32 with fixed near-zero cut-offs, so each shape is scaled to ~1,000 px
      // across in its own coordinates (a transform is not enough: the point is mapped back instead).
      const k = 1000 / Math.max(b.w, b.h);
      const p2d = toPath2D(paths.map(p => scaled(p, k)));
      for (let i = 0; i < 500; i++) {
        const x = b.x - b.w * 0.1 + rand() * b.w * 1.2, y = b.y - b.h * 0.1 + rand() * b.h * 1.2;
        const want = ctx.isPointInPath(p2d, x * k, y * k, c.fillRule);
        const got = kernel.contains(paths, [x, y], c.fillRule);
        // On the outline both answers are right; the two flatten curves differently there.
        const onEdge = paths.some(p => kernel.nearest(p, [x, y]).d < near);
        if (!onEdge) expect(got, `${c.name} at ${x}, ${y}`).toBe(want);
        checked++;
      }
    }
    expect(checked).toBe(10_000);
  });
});

/** A path with every coordinate multiplied by k. */
function scaled(p: PathData, k: number): PathData {
  const m = (h: [number, number] | null): [number, number] | null => (h ? [h[0] * k, h[1] * k] : null);
  return { ...p, chunks: p.chunks.map(c => c.map(q => ({ ...q, x: q.x * k, y: q.y * k, in: m(q.in), out: m(q.out) }))) };
}
