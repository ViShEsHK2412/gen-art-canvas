// Small v2 documents of shape objects, for the evaluator and style tests.
import type { DocumentV2, FillItem, Param, PathData, ShapeObject, StrokeItem } from '@/features/document/types';

export const fixed = <V extends Param['value']>(value: V): Param<V> => ({ value, main: { kind: 'fixed' }, extras: [] });
export const keyed = (a: number, b: number, frames = 60): Param<number> => ({
  value: a,
  main: { kind: 'keys' },
  keys: [
    { id: 'k1', frame: 0, value: a, ease: 'linear' },
    { id: 'k2', frame: frames, value: b, ease: 'linear' },
  ],
  extras: [],
});

const item = { on: true, opacity: fixed(1), blend: 'normal' as const, clip: 'none' as const, feather: fixed(0), offset: { x: fixed(0), y: fixed(0) } };

export const fill = (color = '#ffffff', id = 'f-1'): FillItem => ({ ...item, id, type: 'fill', paint: { kind: 'solid', color: fixed(color) } });

export const stroke = (width: number | Param<number> = 2, more: Partial<StrokeItem> = {}): StrokeItem => ({
  ...item,
  id: 's-1',
  type: 'stroke',
  paint: { kind: 'solid', color: fixed('#ffffff') },
  width: typeof width === 'number' ? fixed(width) : width,
  cap: 'butt',
  join: 'miter',
  miterLimit: 4,
  dash: null,
  profile: null,
  align: 'center',
  paintAlong: false,
  ...more,
});

export function shapeObject(id: string, paths: PathData[], items: ShapeObject['style']['items'] = [fill()], more: Partial<ShapeObject> = {}): ShapeObject {
  return {
    id,
    name: id,
    kind: 'shape',
    visible: true,
    computed: true,
    locked: false,
    opacity: fixed(1),
    blend: 'normal',
    transform: { x: fixed(0), y: fixed(0), scale: fixed(1), rotation: fixed(0), scaleX: fixed(1), scaleY: fixed(1), anchorX: 0.5, anchorY: 0.5 },
    mask: 'off',
    seed: 1,
    modifiers: [],
    source: { kind: 'path', paths },
    style: { items, fillRule: 'nonzero', opacity: fixed(1), blend: 'normal', effects: [] },
    ...more,
  };
}

export function shapeDoc(objects: ShapeObject[]): DocumentV2 {
  return {
    format: 'gen-art-canvas',
    version: 2,
    name: 'Shapes',
    artboard: { width: 1000, height: 1000 },
    duration: 120,
    loop: true,
    root: objects.map(o => o.id),
    objects: Object.fromEntries(objects.map(o => [o.id, o])),
    assets: {},
    markers: [],
    guides: [],
    layoutGrid: null,
  };
}
