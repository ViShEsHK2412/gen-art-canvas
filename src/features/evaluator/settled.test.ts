import { describe, expect, it } from 'vitest';
import type { DocumentV2, GroupObject } from '@/features/document/types';
import { fill, shapeDoc, shapeObject } from '@/test/shape-docs';
import { circle } from '../../../tests/fixtures/shapes/awkward';
import { placementMatrix, runScale, runsOf } from './settled';

const shape = (id: string, more = {}) => shapeObject(id, [circle(100, 100, 50)], [fill()], more);

function withSketch(doc: DocumentV2, id: string, at: number): DocumentV2 {
  const base = doc.objects[doc.root[0]!]!;
  const sketch = { ...base, id, kind: 'sketch', code: '', runtime: 'canvas', params: {} } as unknown as DocumentV2['objects'][string];
  const root = [...doc.root];
  root.splice(at, 0, id);
  return { ...doc, root, objects: { ...doc.objects, [id]: sketch } };
}

describe('runs of settled art', () => {
  it('consecutive shapes make one run; a sketch between them splits it', () => {
    const doc = shapeDoc([shape('a'), shape('b'), shape('c')]);
    expect(runsOf(doc, doc.root).map(r => r.ids)).toEqual([['a', 'b', 'c']]);
    const split = withSketch(doc, 'k', 2);
    expect(runsOf(split, split.root).map(r => r.ids)).toEqual([['a', 'b'], ['c']]);
  });

  it('a mask pair is drawn on its own', () => {
    const doc = shapeDoc([shape('a'), shape('b'), shape('m', { mask: 'mask' }), shape('c')]);
    expect(runsOf(doc, doc.root).map(r => r.ids)).toEqual([['a'], ['c']]);
  });

  it('a group that blends other than normal is a boundary', () => {
    const doc = shapeDoc([shape('a'), shape('b'), shape('c')]);
    const g: GroupObject = { ...(doc.objects.a as object), id: 'g', kind: 'group', children: ['b'], isolate: false, blend: 'multiply' } as unknown as GroupObject;
    const grouped: DocumentV2 = { ...doc, root: ['a', 'g', 'c'], objects: { ...doc.objects, g } };
    expect(runsOf(grouped, ['a', 'b', 'c']).map(r => r.ids)).toEqual([['a'], ['b'], ['c']]);
    const normal: DocumentV2 = { ...grouped, objects: { ...grouped.objects, g: { ...g, blend: 'normal' } } };
    expect(runsOf(normal, ['a', 'b', 'c']).map(r => r.ids)).toEqual([['a', 'b', 'c']]);
  });

  it('live objects are left out (no double draw)', () => {
    const doc = shapeDoc([shape('a'), shape('b'), shape('c')]);
    expect(runsOf(doc, doc.root, new Set(['b'])).map(r => r.ids)).toEqual([['a', 'c']]);
  });

  it('a run is capped at 16 MP', () => {
    const s = runScale({ x: 0, y: 0, w: 10000, h: 10000 }, 2);
    expect(10000 * s * 10000 * s).toBeCloseTo(16e6, -3);
    expect(runScale({ x: 0, y: 0, w: 100, h: 100 }, 2)).toBe(2);
  });

  it('the placement matrix turns about the anchor', () => {
    const m = placementMatrix({ x: 10, y: 0, scale: 2, scaleX: 1, scaleY: 1, rotation: 90, anchor: [100, 100], opacity: 1 });
    const at = (x: number, y: number) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
    expect(at(100, 100).map(v => Math.round(v))).toEqual([110, 100]);
    expect(at(110, 100).map(v => Math.round(v))).toEqual([110, 120]);
  });
});
