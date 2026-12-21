import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { documentV2 } from '@/test/document-arbitrary';
import { freshId, newId } from './ids';
import { getParam, paramPath, paramsOf, selectTracks } from './paths';
import type { DocumentV2, Param, ShapeObject, StrokeItem } from './types';

const fixed = (value: number): Param<number> => ({ value, main: { kind: 'fixed' }, extras: [] });
const transform = { x: fixed(1), y: fixed(2), scale: fixed(1), rotation: fixed(0), scaleX: fixed(1), scaleY: fixed(1), anchorX: 0.5, anchorY: 0.5 };

const stroke: StrokeItem = {
  id: 's-1',
  type: 'stroke',
  on: true,
  paint: { kind: 'solid', color: { value: '#fff', main: { kind: 'fixed' }, extras: [] } },
  opacity: fixed(1),
  blend: 'normal',
  clip: 'none',
  feather: fixed(0),
  offset: { x: fixed(0), y: fixed(0) },
  width: { value: 2, main: { kind: 'keys' }, keys: [{ id: 'k1', frame: 0, value: 2, ease: 'linear' }], extras: [] },
  cap: 'round',
  join: 'round',
  miterLimit: 4,
  dash: { array: [4, 2], offset: fixed(0), alignToCorners: false },
  profile: null,
  align: 'center',
  paintAlong: false,
};

const shape: ShapeObject = {
  id: 'o1',
  name: 'Shape',
  kind: 'shape',
  visible: true,
  computed: true,
  locked: false,
  opacity: fixed(1),
  blend: 'normal',
  transform,
  mask: 'off',
  seed: 0,
  modifiers: [{ id: 'm-1', kind: 'repeat', on: true, params: { count: fixed(3) }, inputs: {} }],
  source: { kind: 'path', paths: [] },
  style: { items: [stroke], fillRule: 'nonzero', opacity: fixed(1), blend: 'normal', effects: [] },
};
const doc: Pick<DocumentV2, 'objects'> = { objects: { o1: shape } };

describe('param paths', () => {
  it('finds Params by path, with style items and modifiers entered by id', () => {
    expect(getParam(doc, 'o1/transform/x')?.value).toBe(1);
    expect(getParam(doc, 'o1/opacity')).toBe(shape.opacity);
    expect(getParam(doc, 'o1/style/s-1/width')).toBe(stroke.width);
    expect(getParam(doc, 'o1/style/s-1/dash/offset')).toBe(stroke.dash!.offset);
    expect(getParam(doc, 'o1/style/s-1/paint/color')?.value).toBe('#fff');
    expect(getParam(doc, 'o1/style/opacity')).toBe(shape.style.opacity);
    expect(getParam(doc, 'o1/modifiers/m-1/params/count')?.value).toBe(3);
  });

  it('gives undefined for what is not a Param or not there', () => {
    for (const p of ['o1', 'o1/transform', 'o1/transform/anchorX', 'o1/style/s-9/width', 'zz/opacity', 'o1/toString', 'o1/__proto__', 'exposed/a']) expect(getParam(doc, p), p).toBeUndefined();
  });

  it('lists every Param of an object, each at a path that finds it', { timeout: 30_000 }, () => {
    const paths = paramsOf(shape).map(([p]) => p);
    expect(paths).toContain('o1/style/s-1/width');
    expect(paths).toContain('o1/modifiers/m-1/params/count');
    expect(paths).toContain(paramPath('o1', 'transform', 'scaleY'));
    fc.assert(
      fc.property(documentV2, d => {
        for (const o of Object.values(d.objects)) for (const [path, param] of paramsOf(o)) expect(getParam(d, path)).toBe(param);
      }),
      { numRuns: 100 },
    );
  });

  it('derives timeline rows from the Params that have keys', () => {
    expect(selectTracks(doc)).toEqual([{ path: 'o1/style/s-1/width', objectId: 'o1', keys: stroke.width.keys, on: true }]);
    const off = { objects: { o1: { ...shape, opacity: { ...fixed(1), keys: [{ id: 'k2', frame: 5, value: 0.5, ease: 'hold' as const }] } } } };
    expect(selectTracks(off).find(r => r.path === 'o1/opacity')?.on).toBe(false);
  });
});

describe('ids', () => {
  it('are unique and say what they name', () => {
    const ids = Array.from({ length: 1000 }, () => newId('k', 1234));
    expect(new Set(ids).size).toBe(1000);
    expect(ids[0]).toMatch(/^k-ya-[0-9a-z]+$/);
    expect(newId()).toMatch(/^o-[0-9a-z]+-[0-9a-z]+$/);
  });

  it('avoid ids already taken', () => {
    const taken = new Set(Array.from({ length: 5 }, () => newId()));
    expect(taken.has(freshId(taken))).toBe(false);
  });
});
