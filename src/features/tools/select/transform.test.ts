import { describe, expect, it } from 'vitest';
import { primitiveSource, shapePaths } from '@/features/geometry/primitives';
import { createDocumentStore } from '@/features/document/store';
import { sessionFor } from '@/features/document/session';
import type { DocumentV2, ShapeObject } from '@/features/document/types';
import { ALT_SCALE_CAP, apply, resize, snapAngle, type Frame } from '@/features/geometry/resize';
import { fill, shapeDoc, shapeObject, stroke } from '@/test/shape-docs';
import { rect } from '../../../../tests/fixtures/shapes/awkward';
import { outlineOf } from '../hit-test';
import { resizeObjects, rotateObjects } from './transform-ops';

const F: Frame = { cx: 50, cy: 50, w: 100, h: 100, rotation: 0 };
const ctx = { frame: 0, sketchAnchor: () => null };
const storeOf = (d: DocumentV2) => createDocumentStore({ doc: d, session: sessionFor(d) });
const box = (d: DocumentV2, id: string) => outlineOf(d, id, { frame: 0, zoom: 1 })!.bbox;
const near = (r: { x: number; y: number; w: number; h: number }, e: [number, number, number, number]) => [r.x, r.y, r.w, r.h].forEach((v, i) => expect(v).toBeCloseTo(e[i]!, 6));

describe('resize maths (2.10)', () => {
  it('drags a corner from the opposite one, flips past it, and never goes under 1 unit', () => {
    const se = { hx: 1, hy: 1 } as const;
    let r = resize(F, se, { x: 200, y: 150 }, { proportional: false, fromCentre: false });
    expect([r.sx, r.sy]).toEqual([2, 1.5]);
    expect(apply(r.map, 0, 0)).toEqual([0, 0]);
    r = resize(F, se, { x: -50, y: 100 }, { proportional: false, fromCentre: false });
    expect(r.sx).toBe(-0.5); // past the opposite edge: flipped
    r = resize(F, se, { x: 0, y: 100 }, { proportional: false, fromCentre: false });
    expect(r.sx).toBe(0.01); // 1 unit of 100
  });

  it('Shift keeps proportions (the axis that moved further), Alt scales about the centre and stops at 25×', () => {
    const se = { hx: 1, hy: 1 } as const;
    let r = resize(F, se, { x: 300, y: 120 }, { proportional: true, fromCentre: false });
    expect([r.sx, r.sy]).toEqual([3, 3]);
    r = resize(F, se, { x: 300, y: -120 }, { proportional: true, fromCentre: false });
    expect([r.sx, r.sy]).toEqual([3, -3]); // each keeps its sign
    r = resize(F, se, { x: 150, y: 150 }, { proportional: false, fromCentre: true });
    expect(apply(r.map, 50, 50)).toEqual([50, 50]);
    expect(r.sx).toBe(2);
    r = resize(F, se, { x: 1e6, y: 100 }, { proportional: false, fromCentre: true });
    expect(r.sx).toBe(ALT_SCALE_CAP);
  });

  it('a turned frame resizes along its own axes', () => {
    const f: Frame = { cx: 0, cy: 0, w: 100, h: 50, rotation: 90 };
    // Its east handle is at world (0, 50): pull it to (0, 100).
    const r = resize(f, { hx: 1, hy: 0 }, { x: 0, y: 100 }, { proportional: false, fromCentre: false });
    expect(r.sx).toBeCloseTo(1.5, 9);
    const [x, y] = apply(r.map, 0, -50); // the west edge stays
    expect(x).toBeCloseTo(0, 9);
    expect(y).toBeCloseTo(-50, 9);
  });

  it('angles snap to the nearest 15° with Shift, whole degrees without', () => {
    expect(snapAngle(22.4, true)).toBe(15);
    expect(snapAngle(22.6, true)).toBe(30);
    expect(snapAngle(-7.6, true)).toBe(-15);
    expect(snapAngle(33.4, false)).toBe(33);
  });
});

describe('how each kind resizes (2.10)', () => {
  it('a path moves its points (ids kept) and its stroke width stays', () => {
    const a = shapeObject('a', [rect(0, 0, 100, 50)], [fill(), stroke()]);
    const d = shapeDoc([a]);
    const s = storeOf(d);
    const before = a.style.items.find(i => i.type === 'stroke');
    const r = resize({ cx: 50, cy: 25, w: 100, h: 50, rotation: 0 }, { hx: 1, hy: 1 }, { x: 200, y: 100 }, { proportional: false, fromCentre: false });
    s.apply(resizeObjects(d, ['a'], r.map, ctx));
    const got = s.getState().doc.objects.a as ShapeObject;
    expect(shapePaths(got, 0)[0]!.chunks[0]!.map(p => p.id)).toEqual(shapePaths(a, 0)[0]!.chunks[0]!.map(p => p.id));
    expect(got.style.items.find(i => i.type === 'stroke')).toEqual(before);
    expect(got.transform.scale.value).toBe(1);
  });

  it('a turned, scaled shape lands exactly where the map sends its outline', () => {
    const a = shapeObject('a', [rect(10, 10, 40, 20)]);
    a.transform.rotation.value = 30;
    a.transform.scale.value = 1.5;
    a.transform.x.value = 7;
    const d = shapeDoc([a]);
    const s = storeOf(d);
    const b0 = box(d, 'a');
    // Twice as wide about the box's left edge, in world space (axis-aligned map).
    const map = [2, 0, 0, 1, -b0.x, 0] as const;
    s.apply(resizeObjects(d, ['a'], map, ctx));
    near(box(s.getState().doc, 'a'), [b0.x, b0.y, b0.w * 2, b0.h]);
  });

  it('rotating about a pivot carries the shape round it; Individual Origins turns it in place', () => {
    const a = shapeObject('a', [rect(100, 0, 20, 20)]);
    const d = shapeDoc([a]);
    let s = storeOf(d);
    s.apply(rotateObjects(d, ['a'], 90, [0, 0], false, ctx));
    near(box(s.getState().doc, 'a'), [-20, 100, 20, 20]);
    s = storeOf(d);
    s.apply(rotateObjects(d, ['a'], 90, [0, 0], true, ctx));
    near(box(s.getState().doc, 'a'), [100, 0, 20, 20]);
    expect(s.getState().doc.objects.a!.transform.rotation.value).toBe(90);
  });
});

describe('how live shapes resize (2.13)', () => {
  const live = (rotation = 0) => {
    const a = shapeObject('a', [], [fill()], { source: primitiveSource('rect', { w: 100, h: 50, radius: 10 }) });
    a.transform.rotation.value = rotation;
    return a;
  };
  const params = (o: ShapeObject) => (o.source.kind === 'path' ? null : { w: o.source.params.w!.value, h: o.source.params.h!.value, r: o.source.params.radius!.value });

  it('a stretch along its sides changes W and H (the radius stays) and lands where the points would', () => {
    const d = shapeDoc([live()]);
    const before = box(d, 'a');
    const s = storeOf(d);
    const f: Frame = { cx: before.x + before.w / 2, cy: before.y + before.h / 2, w: before.w, h: before.h, rotation: 0 };
    const r = resize(f, { hx: 1, hy: 1 }, { x: before.x + 200, y: before.y + 150 }, { proportional: false, fromCentre: false });
    s.apply(resizeObjects(d, ['a'], r.map, ctx));
    const got = s.getState().doc.objects.a as ShapeObject;
    expect(params(got)).toEqual({ w: 200, h: 150, r: 10 });
    // The top-left corner stayed put.
    near(box(s.getState().doc, 'a'), [before.x, before.y, 200, 150]);
  });

  it('a turned live shape stretched along its own axes stays live', () => {
    const d = shapeDoc([live(90)]);
    const s = storeOf(d);
    const f: Frame = { cx: 50, cy: 25, w: 100, h: 50, rotation: 90 };
    const r = resize(f, { hx: 1, hy: 0 }, { x: 50, y: 25 + 100 }, { proportional: false, fromCentre: false });
    s.apply(resizeObjects(d, ['a'], r.map, ctx));
    const got = s.getState().doc.objects.a as ShapeObject;
    expect(got.source.kind).toBe('rect');
    expect(params(got)!.w).toBeCloseTo(150, 6);
  });

  it('a stretch that would skew it turns it into a path, drawn the same', () => {
    const d = shapeDoc([live(30)]);
    const s = storeOf(d);
    // A world-axis stretch of a shape turned 30° skews it in its own axes.
    const map = [2, 0, 0, 1, 0, 0] as const;
    s.apply(resizeObjects(d, ['a'], [...map], ctx));
    const got = s.getState().doc.objects.a as ShapeObject;
    expect(got.source.kind).toBe('path');
    expect(shapePaths(got, 0)[0]!.chunks.flat().length).toBe(8);
  });
});
