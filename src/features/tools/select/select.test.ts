import { describe, expect, it } from 'vitest';
import { SceneIndex } from '@/features/geometry/scene-index';
import type { DocumentV2, GroupObject } from '@/features/document/types';
import { fill, shapeDoc, shapeObject, stroke } from '@/test/shape-docs';
import { circle, rect } from '../../../../tests/fixtures/shapes/awkward';
import { outlineOf } from '../hit-test';
import { atLevel, parentOf, pick } from './levels';
import { marqueeIds, marqueeMode, outlineTouches } from './marquee';

const group = (id: string, children: string[], more: Partial<GroupObject> = {}): GroupObject =>
  ({ ...shapeObject('x', []), id, name: id, kind: 'group', children, isolate: false, ...more }) as unknown as GroupObject;

/** a, b at the top; g holds c and the group h, which holds d. */
function nested(): DocumentV2 {
  const a = shapeObject('a', [rect(0, 0, 100, 100)], [fill()]);
  const b = shapeObject('b', [rect(200, 0, 100, 100)], [fill()]);
  const c = shapeObject('c', [rect(0, 200, 100, 100)], [fill()]);
  const d = shapeObject('d', [rect(200, 200, 100, 100)], [fill()]);
  const doc = shapeDoc([a, b, c, d]);
  return { ...doc, root: ['a', 'b', 'g'], objects: { a, b, c, d, g: group('g', ['c', 'h']), h: group('h', ['d']) } };
}
const indexOf = (doc: DocumentV2) => {
  const index = new SceneIndex();
  for (const o of Object.values(doc.objects)) if (o.kind === 'shape') index.update(o.id, outlineOf(doc, o.id, { frame: 0, zoom: 1 })!.bbox);
  return index;
};
const outline = (doc: DocumentV2) => (id: string) => outlineOf(doc, id, { frame: 0, zoom: 1 });

describe('levels (2.8)', () => {
  it('a hit picks the outermost group at the top level, and one level deeper per entered group', () => {
    const doc = nested();
    expect(parentOf(doc, 'd')).toBe('h');
    expect(atLevel(doc, 'd', null)).toBe('g');
    expect(atLevel(doc, 'd', 'g')).toBe('h');
    expect(atLevel(doc, 'd', 'h')).toBe('d');
    expect(atLevel(doc, 'a', 'g')).toBeNull();
  });

  it('a click outside the entered group leaves it for the level that holds the hit', () => {
    const doc = nested();
    expect(pick(doc, 'a', 'h')).toEqual({ id: 'a', entered: null });
    expect(pick(doc, 'c', 'h')).toEqual({ id: 'c', entered: 'g' });
    expect(pick(doc, 'd', 'h')).toEqual({ id: 'd', entered: 'h' });
  });
});

describe('the marquee (2.8)', () => {
  it('locks its direction once 15 px wide', () => {
    expect(marqueeMode(10, null)).toEqual({ mode: 'enclose', locked: null });
    expect(marqueeMode(-10, null)).toEqual({ mode: 'touch', locked: null });
    const locked = marqueeMode(20, null).locked;
    expect(locked).toBe('enclose');
    expect(marqueeMode(-40, locked).mode).toBe('enclose');
  });

  it('enclose takes what is wholly inside; touch takes what it meets; groups go whole', () => {
    const doc = nested();
    const index = indexOf(doc);
    // Over a, half of b and all of c (but not d): enclose a only; c's group g is not whole.
    const r = { x: -10, y: -10, w: 260, h: 320 };
    expect(marqueeIds(doc, index, r, 'enclose', null, outline(doc))).toEqual(['a']);
    expect(marqueeIds(doc, index, r, 'touch', null, outline(doc))).toEqual(['a', 'b', 'g']);
    // Inside g, c alone is enclosed.
    expect(marqueeIds(doc, index, r, 'enclose', 'g', outline(doc))).toEqual(['c']);
  });

  it('skips locked and hidden objects', () => {
    const doc = nested();
    const locked: DocumentV2 = { ...doc, objects: { ...doc.objects, a: { ...doc.objects.a!, locked: true }, b: { ...doc.objects.b!, visible: false } } };
    expect(marqueeIds(locked, indexOf(doc), { x: -10, y: -10, w: 400, h: 120 }, 'touch', null, outline(locked))).toEqual([]);
  });

  it('touch: a stroke-only ring is touched by its line, not by a rectangle inside its hole', () => {
    const ring = shapeObject('r', [circle(0, 0, 100)], [stroke(2)]);
    const doc = shapeDoc([ring]);
    const o = outlineOf(doc, 'r', { frame: 0, zoom: 1 })!;
    expect(outlineTouches(o, { x: -10, y: -10, w: 20, h: 20 })).toBe(false);
    expect(outlineTouches(o, { x: 95, y: -5, w: 10, h: 10 })).toBe(true);
    const disc = outlineOf(shapeDoc([shapeObject('d', [circle(0, 0, 100)], [fill()])]), 'd', { frame: 0, zoom: 1 })!;
    expect(outlineTouches(disc, { x: -10, y: -10, w: 20, h: 20 })).toBe(true);
  });
});
