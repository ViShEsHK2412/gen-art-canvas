import { describe, expect, it } from 'vitest';
import type { DocumentV2, ShapeObject } from '@/features/document/types';
import { produce } from 'immer';
import type { StoreState } from '@/features/document/store';
import { shapePlacement } from '../hit-test';
import { dragValues, liveHandles, setLiveValues } from './live-handles';
import { dragBox, newShape, nextFill, regularAspect } from './new-shape';

const empty = { objects: {}, root: [] } as unknown as DocumentV2;
const shape = (kind: 'rect' | 'ellipse' | 'polygon' | 'star', w = 200, h = 200) => newShape(empty, 's', kind, { x: 300, y: 200, w, h });

describe('dragBox', () => {
  it('runs corner to corner in any direction', () => {
    expect(dragBox([10, 20], [110, 70], { shift: false, alt: false, aspect: 1 })).toEqual({ x: 60, y: 45, w: 100, h: 50 });
    expect(dragBox([110, 70], [10, 20], { shift: false, alt: false, aspect: 1 })).toEqual({ x: 60, y: 45, w: 100, h: 50 });
  });
  it('Shift keeps the aspect, led by the larger side; Alt draws from the centre', () => {
    expect(dragBox([0, 0], [100, 40], { shift: true, alt: false, aspect: 1 })).toEqual({ x: 50, y: 50, w: 100, h: 100 });
    expect(dragBox([0, 0], [-30, 80], { shift: true, alt: false, aspect: 1 })).toEqual({ x: -40, y: 40, w: 80, h: 80 });
    expect(dragBox([50, 50], [80, 60], { shift: false, alt: true, aspect: 1 })).toEqual({ x: 50, y: 50, w: 60, h: 20 });
  });
  it('a regular pentagon is shorter than it is wide', () => {
    expect(regularAspect(4)).toBeCloseTo(1);
    expect(regularAspect(5)).toBeCloseTo(0.951, 3);
  });
});

describe('newShape', () => {
  it('takes the first palette accent no shape uses yet, and a 2 px ink stroke', () => {
    const a = shape('rect');
    const doc = { objects: { s: a }, root: ['s'] } as unknown as DocumentV2;
    expect(nextFill(doc)).not.toBe(nextFill(empty));
    const stroke = a.style.items.find(i => i.type === 'stroke');
    expect(stroke && 'width' in stroke ? stroke.width.value : null).toBe(2);
    expect(a.name).toBe('Rectangle 1');
  });
});

describe('live dots', () => {
  it('hide on a shape under 12 screen px, and on a driven Param', () => {
    expect(liveHandles(shape('rect', 10, 10), 0, 1)).toEqual([]);
    const o = shape('rect');
    expect(liveHandles(o, 0, 1).map(h => h.id)).toEqual(['radius:tl', 'radius:tr', 'radius:br', 'radius:bl']);
    if (o.source.kind !== 'path') o.source.params.radius!.main = { kind: 'formula', text: '1' } as never;
    expect(liveHandles(o, 0, 1)).toEqual([]);
  });
  it('a radius drag along the diagonal sets the radius; Alt unlinks one corner', () => {
    const o = shape('rect');
    // Top-left corner at (200, 100); 30 in along both axes.
    expect(dragValues(o, 'radius:tl', 230, 130, 0, { alt: false, shift: false })).toEqual({ radius: 30 });
    const alt = dragValues(o, 'radius:tr', 370, 130, 0, { alt: true, shift: false })!;
    expect(alt.radiusLinked).toBe(false);
    expect([alt.radius_tr, alt.radius_tl]).toEqual([30, 0]);
  });
  it('ellipse ends follow the angle, clockwise from the start', () => {
    const o = shape('ellipse');
    // Straight down from the centre (300, 200) is 90°.
    expect(dragValues(o, 'end', 300, 290, 0, { alt: false, shift: false })).toEqual({ end: 90 });
    expect(dragValues(o, 'inner', 350, 200, 0, { alt: false, shift: false })).toEqual({ inner: 0.5 });
    // A quarter pie: the shape's own frame stays where it was, so the dots keep their places.
    const state = { doc: { objects: { s: o }, root: ['s'] } } as unknown as StoreState;
    const pie = produce(state, setLiveValues(o, { end: 90 }, 0)).doc.objects.s as ShapeObject;
    // Unturned, the outline's own coordinates do not move: (x, y) is still the full ellipse's corner.
    const p = shapePlacement(pie, 0);
    expect(p.x).toBeCloseTo(200);
    expect(p.y).toBeCloseTo(100);
    expect(dragValues(pie, 'start', 300, 110, 0, { alt: false, shift: false })).toEqual({ start: -90 });
  });
  it('the sides dot sets the count by its angle from the top', () => {
    const o = shape('polygon');
    // A quarter turn clockwise from the top: 4 sides.
    expect(dragValues(o, 'sides', 400, 200, 0, { alt: false, shift: false })).toEqual({ sides: 4 });
  });
});
