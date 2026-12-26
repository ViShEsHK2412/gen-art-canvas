// v2 documents of plain Shape objects for e2e tests (2.8 on).
export const fixed = (value: unknown) => ({ value, main: { kind: 'fixed' }, extras: [] });

const base = (id: string, kind: string) => ({
  id,
  name: id,
  kind,
  visible: true,
  computed: true,
  locked: false,
  opacity: fixed(1),
  blend: 'normal',
  transform: { x: fixed(0), y: fixed(0), scale: fixed(1), rotation: fixed(0), scaleX: fixed(1), scaleY: fixed(1), anchorX: 0.5, anchorY: 0.5 },
  mask: 'off',
  seed: 1,
  modifiers: [],
});

/** A filled axis-aligned rectangle from (x0, y0) to (x1, y1), as a path. */
export const rectShape = (id: string, x0: number, y0: number, x1: number, y1: number, color = '#ffffff') => ({
  ...base(id, 'shape'),
  source: {
    kind: 'path',
    paths: [{ id: `p-${id}`, closed: true, nextId: 4, chunks: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y], i) => ({ id: i, x, y, in: null, out: null, mode: 'corner' }))] }],
  },
  style: { items: [{ id: `f-${id}`, type: 'fill', on: true, opacity: fixed(1), blend: 'normal', clip: 'none', feather: fixed(0), offset: { x: fixed(0), y: fixed(0) }, paint: { kind: 'solid', color: fixed(color) } }], fillRule: 'nonzero', opacity: fixed(1), blend: 'normal', effects: [] },
});

export const groupObject = (id: string, children: string[]) => ({ ...base(id, 'group'), children, isolate: false });

export const shapeDocument = (root: string[], objects: Record<string, unknown>, artboard = { width: 1000, height: 600 }) => ({
  format: 'gen-art-canvas',
  version: 2,
  name: 'Shapes',
  artboard,
  duration: 120,
  loop: true,
  root,
  objects,
  assets: {},
  markers: [],
});
