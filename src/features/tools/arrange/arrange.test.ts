import { describe, expect, it } from 'vitest';
import { moveEach } from '@/features/document/ops';
import { sessionFor } from '@/features/document/session';
import { createDocumentStore } from '@/features/document/store';
import type { DocumentV2, ShapeObject } from '@/features/document/types';
import { fixed, shapeDoc, shapeObject } from '@/test/shape-docs';
import { rect } from '../../../../tests/fixtures/shapes/awkward';
import { outlineOf } from '../hit-test';
import { align, distribute, readingRows, tidy, unionOf, type AlignOp, type Boxed, type Move } from './align';

/** A w × h square of paths placed at (x, y), turned by `deg`. */
const shape = (id: string, x: number, y: number, w: number, h: number, deg = 0, more: Partial<ShapeObject> = {}) => {
  const o = shapeObject(id, [rect(0, 0, w, h)], undefined, more);
  return { ...o, transform: { ...o.transform, x: fixed(x), y: fixed(y), rotation: fixed(deg) } };
};
const box = (d: DocumentV2, id: string) => outlineOf(d, id, { frame: 0, zoom: 1 })!.bbox;
const boxed = (d: DocumentV2, ids: string[]): Boxed[] => ids.map(id => ({ id, box: box(d, id) }));

/** Applies `moves` through the store as one entry; returns the store. */
function applied(d: DocumentV2, moves: Move[]) {
  const store = createDocumentStore({ doc: d, session: sessionFor(d) });
  store.apply(moveEach(moves, 0), { label: 'Arrange' });
  return store;
}

describe('align (2.16)', () => {
  // A plain rect and a square turned 45°: the turned one is measured by the box around what it draws.
  const d = shapeDoc([shape('a', 100, 100, 100, 50), shape('b', 400, 300, 100, 100, 45)]);
  const items = boxed(d, ['a', 'b']);
  const ref = unionOf(items.map(i => i.box))!;

  it.each<[AlignOp, (r: { x: number; y: number; w: number; h: number }) => number, number]>([
    ['left', r => r.x, ref.x],
    ['right', r => r.x + r.w, ref.x + ref.w],
    ['center', r => r.x + r.w / 2, ref.x + ref.w / 2],
    ['top', r => r.y, ref.y],
    ['bottom', r => r.y + r.h, ref.y + ref.h],
    ['middle', r => r.y + r.h / 2, ref.y + ref.h / 2],
  ])('%s lines up the visible boxes, a turned object included, in one undo step', (op, edge, want) => {
    const store = applied(d, align(items, op, ref));
    const after = store.getState().doc;
    for (const id of ['a', 'b']) expect(edge(box(after, id))).toBeCloseTo(want, 6);
    // The turned square's box is wider than its side.
    expect(box(after, 'b').w).toBeCloseTo(100 * Math.SQRT2, 6);
    expect(store.getHistory().entries.length).toBe(1);
    store.undo();
    expect(box(store.getState().doc, 'b')).toEqual(box(d, 'b'));
  });

  it('one object aligns to the artboard', () => {
    const one = boxed(d, ['b']);
    const store = applied(d, align(one, 'center', { x: 0, y: 0, w: 1000, h: 1000 }));
    const b = box(store.getState().doc, 'b');
    expect(b.x + b.w / 2).toBeCloseTo(500, 6);
  });

  it('moves nothing already in line, and leaves a locked object alone', () => {
    expect(align(items, 'left', { ...ref, x: ref.x }).map(m => m[0])).toEqual(['b']);
    const locked = shapeDoc([shape('a', 100, 100, 100, 50), shape('b', 400, 300, 100, 100, 0, { locked: true })]);
    const store = applied(locked, align(boxed(locked, ['a', 'b']), 'left', { x: 0, y: 0, w: 10, h: 10 }));
    expect(box(store.getState().doc, 'b')).toEqual(box(locked, 'b'));
    expect(box(store.getState().doc, 'a').x).toBeCloseTo(0, 6);
  });
});

describe('distribute (2.16)', () => {
  const d = shapeDoc([shape('a', 100, 100, 40, 40), shape('b', 180, 200, 60, 60, 30), shape('c', 500, 50, 80, 20)]);
  const items = boxed(d, ['c', 'a', 'b']);

  it('gives equal gaps between visible boxes; the first and last stay', () => {
    const after = applied(d, distribute(items, 'x')).getState().doc;
    const [a, b, c] = ['a', 'b', 'c'].map(id => box(after, id));
    const gap1 = b!.x - (a!.x + a!.w), gap2 = c!.x - (b!.x + b!.w);
    expect(gap1).toBeCloseTo(gap2, 6);
    expect(a).toEqual(box(d, 'a'));
    expect(c).toEqual(box(d, 'c'));
    // Only x moves.
    expect(b!.y).toBeCloseTo(box(d, 'b').y, 6);
  });

  it('a set spacing (for Adjust last action) runs from the first box', () => {
    const after = applied(d, distribute(items, 'y', 10)).getState().doc;
    const sorted = ['c', 'a', 'b'].map(id => box(after, id)).sort((p, q) => p.y - q.y);
    for (let i = 1; i < sorted.length; i++) expect(sorted[i]!.y - (sorted[i - 1]!.y + sorted[i - 1]!.h)).toBeCloseTo(10, 6);
  });

  it('needs three objects without a spacing', () => {
    expect(distribute(items.slice(0, 2), 'x')).toEqual([]);
  });
});

describe('tidy (2.16)', () => {
  // Two loose rows: a, b on top; c, d below, out of order and uneven.
  const d = shapeDoc([shape('a', 100, 100, 40, 40), shape('b', 230, 115, 40, 30, 20), shape('d', 290, 250, 50, 40), shape('c', 90, 240, 30, 30)]);
  const items = boxed(d, ['d', 'b', 'c', 'a']);

  it('finds the rows in reading order', () => {
    expect(readingRows(items).map(r => r.map(i => i.id))).toEqual([['a', 'b'], ['c', 'd']]);
  });

  it('spaces every gap the same, rows on their top edges, from the selection box corner', () => {
    const start = unionOf(items.map(i => i.box))!;
    const after = applied(d, tidy(items)).getState().doc;
    const [a, b, c, dd] = ['a', 'b', 'c', 'd'].map(id => box(after, id));
    expect(a!.x).toBeCloseTo(start.x, 6);
    expect(a!.y).toBeCloseTo(start.y, 6);
    expect(b!.y).toBeCloseTo(a!.y, 6);
    const gap = b!.x - (a!.x + a!.w);
    expect(dd!.x - (c!.x + c!.w)).toBeCloseTo(gap, 6);
    expect(c!.y - Math.max(a!.y + a!.h, b!.y + b!.h)).toBeCloseTo(gap, 6);
    expect(gap).toBeGreaterThanOrEqual(0);
  });
});
