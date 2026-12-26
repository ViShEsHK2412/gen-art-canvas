import { produce } from 'immer';
import { describe, expect, it } from 'vitest';
import type { StoreState } from '@/features/document/store';
import type { ShapeObject } from '@/features/document/types';
import type { ResolvedPaint } from './compile';
import { gradientFrame, isOval, ovalMatrix, renderStops } from './paint';
import { addStyleItem, convertPaint, editStyleItem, moveStyleItem, newFill, newStroke, removeStyleItem } from './style-ops';

const radial = (aspect: number): Exclude<ResolvedPaint, { kind: 'solid' }> => ({ kind: 'radial', stops: [{ offset: 1.5, color: '#000000' }, { offset: -1, color: '#ffffff' }], from: [10, 20], to: [10, 30], spread: 'pad', space: 'srgb', aspect });
const apply = (o: ShapeObject, ...recipes: ((s: never) => void)[]) =>
  recipes.reduce((st, r) => produce(st, r as never), { doc: { objects: { [o.id]: o }, root: [o.id] } } as unknown as StoreState).doc.objects[o.id] as ShapeObject;

describe('paint', () => {
  it('a radial frame: centre, radius, turn and aspect; only a stretched one is an oval', () => {
    expect(gradientFrame(radial(2))).toMatchObject({ cx: 10, cy: 20, r: 10, aspect: 2 });
    expect(gradientFrame(radial(2)).angle).toBeCloseTo(Math.PI / 2);
    expect(isOval(radial(1))).toBe(false);
    expect(isOval(radial(0.5))).toBe(true);
  });
  it('the oval matrix maps the unit circle to the oval: radius along the turn, radius × aspect across', () => {
    const [a, b, c, d, e, f] = ovalMatrix(radial(2));
    const at = (x: number, y: number) => [a * x + c * y + e, b * x + d * y + f];
    expect(at(0, 0)).toEqual([10, 20]);
    expect(at(1, 0)[0]).toBeCloseTo(10);
    expect(at(1, 0)[1]).toBeCloseTo(30);
    expect(at(0, 1)[0]).toBeCloseTo(-10);
  });
  it('stops are clamped and sorted; OKLab is sampled into 17 sRGB stops', () => {
    expect(renderStops(radial(1))).toEqual([{ offset: 0, color: '#ffffff' }, { offset: 1, color: '#000000' }]);
    expect(renderStops({ ...radial(1), space: 'oklab' })).toHaveLength(17);
  });
});

describe('style ops', () => {
  // Only its id, kind and style matter to the ops.
  const shape = () => ({ id: 's', kind: 'shape', style: { items: [newFill('#d62828', 'fill'), newStroke('#151515', 2, 'stroke')], fillRule: 'nonzero', effects: [] } }) as unknown as ShapeObject;
  it('add, move, edit and remove, each on the one stack', () => {
    let o = apply(shape(), addStyleItem('s', newStroke('#000000', 4, 'top')), addStyleItem('s', newFill('#ff0000', 'red')));
    expect(o.style.items.map(i => i.id)).toEqual(['fill', 'stroke', 'top', 'red']);
    o = apply(o, moveStyleItem('s', 'red', 0));
    expect(o.style.items.map(i => i.id)).toEqual(['red', 'fill', 'stroke', 'top']);
    o = apply(o, editStyleItem('s', 'top', it => void (it.blend = 'multiply')), removeStyleItem('s', 'fill'));
    expect(o.style.items.map(i => `${i.id}:${i.blend}`)).toEqual(['red:normal', 'stroke:normal', 'top:multiply']);
  });
  it('a solid becomes a gradient across the box from its colour, and back to its first stop', () => {
    const solid = { kind: 'solid' as const, color: { value: '#d62828', main: { kind: 'fixed' as const }, extras: [] } };
    const lin = convertPaint(solid, 'linear', { x: 0, y: 0, w: 100, h: 50 });
    expect(lin).toMatchObject({ kind: 'linear', from: [0, 25], to: [100, 25], stops: [{ offset: 0, color: '#d62828' }, { offset: 1, color: '#d6282880' }] });
    const rad = convertPaint(lin, 'radial', { x: 0, y: 0, w: 100, h: 50 });
    expect(rad).toMatchObject({ kind: 'radial', from: [50, 25], to: [100, 25], aspect: 0.5 });
    expect(convertPaint(rad, 'solid', { x: 0, y: 0, w: 1, h: 1 })).toMatchObject({ kind: 'solid', color: { value: '#d62828' } });
  });
});
