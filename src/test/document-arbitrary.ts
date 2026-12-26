// fast-check arbitraries for Document v2: random documents that are valid by construction (every
// object in the tree exactly once, ids without `/`), for schema, path and (1.2) migration properties.
import fc from 'fast-check';
import type {
  Controller,
  DocObject,
  DocumentV2,
  Extra,
  GroupObject,
  Key,
  ObjectBase,
  Paint,
  Param,
  ParamValue,
  PathData,
  StyleItem,
} from '@/features/document/types';

/** Finite numbers without -0 (JSON writes -0 as 0, which would spoil round trips). */
const num = fc.double({ noNaN: true, noDefaultInfinity: true }).map(n => (n === 0 ? 0 : n));
const int = (max = 10_000) => fc.integer({ min: 0, max });
const vec2 = fc.tuple(num, num);
const shortText = fc.string({ maxLength: 12 });
const ident = fc.stringMatching(/^[a-z][a-zA-Z0-9]{0,8}$/);
const id = fc.stringMatching(/^[a-z][a-z0-9-]{0,10}$/);
const blend = fc.constantFrom('normal', 'add', 'screen', 'multiply', 'overlay', 'difference', 'lighten', 'darken', 'color-dodge', 'color-burn', 'hard-light', 'soft-light', 'exclusion' as const);
const ease = fc.constantFrom('linear', 'smooth', 'hold' as const);

const palette = fc.record({
  id: shortText,
  name: shortText,
  background: shortText,
  ink: shortText,
  accents: fc.array(shortText, { maxLength: 3 }),
  weights: fc.array(num, { maxLength: 3 }),
  source: fc.constantFrom('chromotome', 'wada', 'riso', 'gac' as const),
  licence: shortText,
});
const paramValue: fc.Arbitrary<ParamValue> = fc.oneof(num, fc.boolean(), shortText, vec2, palette);

const controller: fc.Arbitrary<Controller> = fc.oneof(
  fc.constant({ kind: 'fixed' as const }),
  fc.constant({ kind: 'keys' as const }),
  fc.record(
    { kind: fc.constant('link' as const), from: shortText, map: fc.record({ in: vec2, out: vec2 }), fallback: num },
    { requiredKeys: ['kind', 'from'] },
  ),
  fc.record({ kind: fc.constant('behaviour' as const), type: shortText, settings: fc.dictionary(ident, paramValue, { maxKeys: 2 }) }),
  fc.record({ kind: fc.constant('formula' as const), source: shortText }),
  fc.record({ kind: fc.constant('code' as const), source: shortText }),
);

const extra: fc.Arbitrary<Extra> = fc.record({
  id,
  kind: fc.constantFrom('noise', 'loop', 'steps', 'limit' as const),
  on: fc.boolean(),
  settings: fc.dictionary(ident, paramValue, { maxKeys: 2 }),
});

export function paramOf<V extends ParamValue>(value: fc.Arbitrary<V>): fc.Arbitrary<Param<V>> {
  const key: fc.Arbitrary<Key<V>> = fc.record({ id, frame: int(), value, ease });
  return fc.record(
    { value, main: controller, keys: fc.array(key, { maxLength: 3 }), extras: fc.array(extra, { maxLength: 3 }) },
    { requiredKeys: ['value', 'main', 'extras'] },
  );
}
const numParam = paramOf(num);
const params = fc.dictionary(ident, paramOf(paramValue), { maxKeys: 3 });

const base = (objectId: string): fc.Arbitrary<Omit<ObjectBase, 'kind'>> =>
  fc.record(
    {
      id: fc.constant(objectId),
      name: shortText,
      visible: fc.boolean(),
      computed: fc.boolean(),
      locked: fc.boolean(),
      opacity: numParam,
      blend,
      transform: fc.record({ x: numParam, y: numParam, scale: numParam, rotation: numParam, scaleX: numParam, scaleY: numParam, anchorX: num, anchorY: num }),
      mask: fc.constantFrom('off', 'mask', 'inverted' as const),
      seed: int(1e9),
      modifiers: fc.uniqueArray(
        fc.record({ id, kind: shortText, on: fc.boolean(), params, inputs: fc.dictionary(ident, fc.option(fc.record({ ref: id }), { nil: null }), { maxKeys: 2 }) }),
        { maxLength: 2, selector: m => m.id },
      ),
      ui: fc.record({ collapsed: fc.boolean() }, { requiredKeys: [] }),
    },
    { requiredKeys: ['id', 'name', 'visible', 'computed', 'locked', 'opacity', 'blend', 'transform', 'mask', 'seed', 'modifiers'] },
  );

const pathData: fc.Arbitrary<PathData> = fc.record({
  id,
  closed: fc.boolean(),
  nextId: int(),
  chunks: fc.array(
    fc.array(
      fc.record({
        id: int(),
        x: num,
        y: num,
        in: fc.option(vec2, { nil: null }),
        out: fc.option(vec2, { nil: null }),
        mode: fc.constantFrom('corner', 'smooth', 'symmetric', 'auto' as const),
      }),
      { maxLength: 3 },
    ),
    { maxLength: 2 },
  ),
});

const paint: fc.Arbitrary<Paint> = fc.oneof(
  fc.record({ kind: fc.constant('solid' as const), color: paramOf(shortText) }),
  fc.record({
    kind: fc.constantFrom('linear', 'radial', 'conic' as const),
    stops: fc.array(fc.record({ offset: num, color: shortText }), { maxLength: 3 }),
    from: vec2,
    to: vec2,
    spread: fc.constantFrom('pad', 'repeat', 'reflect' as const),
    space: fc.constantFrom('srgb', 'oklab' as const),
    aspect: num,
  }),
);

const itemBase = {
  id,
  on: fc.boolean(),
  paint,
  opacity: numParam,
  blend,
  clip: fc.constantFrom('none', 'inside', 'outside' as const),
  feather: numParam,
  offset: fc.record({ x: numParam, y: numParam }),
};
const styleItem: fc.Arbitrary<StyleItem> = fc.oneof(
  fc.record({ ...itemBase, type: fc.constant('fill' as const) }),
  fc.record({
    ...itemBase,
    type: fc.constant('stroke' as const),
    width: numParam,
    cap: fc.constantFrom('butt', 'round', 'square' as const),
    join: fc.constantFrom('miter', 'round', 'bevel' as const),
    miterLimit: num,
    dash: fc.option(fc.record({ array: fc.array(num, { maxLength: 4 }), offset: numParam, alignToCorners: fc.boolean() }), { nil: null }),
    profile: fc.option(fc.array(fc.record({ t: num, left: num, right: num }), { maxLength: 3 }), { nil: null }),
    align: fc.constantFrom('center', 'inside', 'outside' as const),
    paintAlong: fc.boolean(),
  }),
);

const graph = fc.record(
  {
    nodes: fc.array(
      fc.record(
        { id, type: shortText, x: num, y: num, values: fc.dictionary(ident, fc.oneof(num, shortText, fc.boolean()), { maxKeys: 3 }), label: shortText, bypass: fc.boolean() },
        { requiredKeys: ['id', 'type', 'x', 'y', 'values'] },
      ),
      { maxLength: 3 },
    ),
    edges: fc.array(fc.record({ id, from: id, fromPort: ident, to: id, toPort: ident }), { maxLength: 3 }),
    exposed: fc.array(fc.record({ key: ident, node: id, input: ident }), { minLength: 1, maxLength: 2 }),
  },
  { requiredKeys: ['nodes', 'edges'] },
);

/** A leaf object of any kind but group. */
function leaf(objectId: string): fc.Arbitrary<DocObject> {
  return fc.oneof(
    fc.record({
      b: base(objectId),
      runtime: fc.constantFrom('p5', 'canvas', 'pixi' as const),
      p5: fc.constantFrom('1', '2', 'q5' as const),
      libraries: fc.array(ident, { maxLength: 2 }),
      code: shortText,
      params,
    }).map(({ b, ...rest }) => ({ ...b, kind: 'sketch' as const, ...rest })),
    fc.record({ b: base(objectId), graph, noise: fc.constantFrom(1, 2 as const), libraries: fc.array(ident, { maxLength: 2 }), params })
      .map(({ b, ...rest }) => ({ ...b, kind: 'generator' as const, ...rest })),
    fc.record({
      b: base(objectId),
      // A drawn path, or a live shape's Params (2.13).
      source: fc.oneof(
        fc.uniqueArray(pathData, { maxLength: 2, selector: p => p.id }).map(paths => ({ kind: 'path' as const, paths })),
        fc.record({ kind: fc.constantFrom('rect', 'ellipse', 'polygon', 'star' as const), params }),
      ),
      items: fc.uniqueArray(styleItem, { maxLength: 2, selector: i => i.id }),
      fillRule: fc.constantFrom('nonzero', 'evenodd' as const),
      opacity: numParam,
      blend,
    }).map(({ b, source, items, fillRule, opacity, blend: bl }) => ({
      ...b,
      kind: 'shape' as const,
      source,
      style: { items, fillRule, opacity, blend: bl, effects: [] as [] },
    })),
  );
}

/** A tree shape: a number is a leaf, an array is a group of subtrees. */
type Tree = number | Tree[];
/** A numbered place in the tree: a group when it has kids. */
interface Place {
  id: string;
  kids?: Place[];
}
const tree: fc.Arbitrary<Tree[]> = fc.letrec<{ node: Tree; nodes: Tree[] }>(tie => ({
  node: fc.oneof({ depthSize: 'small', withCrossShrink: true }, fc.constant(0), tie('nodes')),
  nodes: fc.array(tie('node'), { maxLength: 4 }),
})).nodes;

/** A valid document (ids unique within each list that Param paths enter by id): random objects of every kind, nested in groups, each in the tree exactly once. */
export const documentV2: fc.Arbitrary<DocumentV2> = tree.chain(shape => {
  // Number the tree's places, then make one object per place.
  let next = 0;
  const build = (t: Tree): Place => {
    const objectId = `o${next++}`;
    return Array.isArray(t) ? { id: objectId, kids: t.map(build) } : { id: objectId };
  };
  const top = shape.map(build);
  const all: Place[] = [];
  const collect = (n: Place) => {
    all.push(n);
    n.kids?.forEach(collect);
  };
  top.forEach(collect);
  const objectArbs = all.map(n =>
    n.kids
      ? fc.record({ b: base(n.id), isolate: fc.boolean() }).map(({ b, isolate }): GroupObject => ({ ...b, kind: 'group', children: n.kids!.map(k => k.id), isolate }))
      : leaf(n.id),
  );
  return fc.record({
    name: shortText,
    artboard: fc.oneof(fc.constant('auto' as const), fc.record({ width: fc.integer({ min: 1, max: 8000 }), height: fc.integer({ min: 1, max: 8000 }) })),
    duration: fc.integer({ min: 1, max: 36_000 }),
    loop: fc.boolean(),
    objects: fc.tuple(...objectArbs),
    assets: fc.dictionary(fc.stringMatching(/^[0-9a-f]{64}$/), fc.record({ hash: shortText, name: shortText, mime: shortText, bytes: int(1e9) }), { maxKeys: 2 }),
  }).map(({ objects, ...rest }): DocumentV2 => ({
    format: 'gen-art-canvas',
    version: 2,
    ...rest,
    root: top.map(n => n.id),
    objects: Object.fromEntries(objects.map(o => [o.id, o])),
    markers: [],
    guides: [],
    layoutGrid: null,
  }));
});
