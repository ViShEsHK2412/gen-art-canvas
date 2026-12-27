// A new live shape (2.14): the object the shape tools add, with its default look (AD §8): a palette
// fill (the first accent no shape uses yet) and a 2 px stroke in the palette's ink, radius 0, 5 sides.
// The document has no palette of its own until Phase 5, so the defaults come from one bundled palette.
import type { DocumentV2, FillItem, Id, Param, ParamValue, PrimitiveKind, ShapeObject, StrokeItem } from '@/features/document/types';
import { primitiveSource, shapePaths } from '@/features/geometry/primitives';
import { pathsBox } from '../hit-test';
import { DEFAULT_PALETTES } from '@/lib/palettes';

// Not migrate's `fixed`: that module brings the whole v1 importer with it.
const fixed = <V extends ParamValue>(value: V): Param<V> => ({ value, main: { kind: 'fixed' }, extras: [] });

const PALETTE = DEFAULT_PALETTES.find(p => p.id === 'gac/bauhaus') ?? DEFAULT_PALETTES[0]!;

const NAMES: Record<PrimitiveKind, string> = { rect: 'Rectangle', ellipse: 'Ellipse', polygon: 'Polygon', star: 'Star' };

/** Every solid fill colour already used by a shape, lower case. */
function usedFills(doc: DocumentV2): Set<string> {
  const out = new Set<string>();
  for (const o of Object.values(doc.objects)) {
    if (o.kind !== 'shape') continue;
    for (const it of o.style.items) if (it.type === 'fill' && it.paint.kind === 'solid') out.add(it.paint.color.value.toLowerCase());
  }
  return out;
}

/** The fill a new shape gets: the palette's first accent not used yet, else the one after the count. */
export function nextFill(doc: DocumentV2): string {
  const used = usedFills(doc);
  const free = PALETTE.accents.find(c => !used.has(c.toLowerCase()));
  if (free) return free;
  const shapes = Object.values(doc.objects).filter(o => o.kind === 'shape').length;
  return PALETTE.accents[shapes % PALETTE.accents.length]!;
}

/** "Rectangle 3": the first number no object of that name uses. */
function freshName(doc: DocumentV2, kind: PrimitiveKind): string {
  const taken = new Set(Object.values(doc.objects).map(o => o.name));
  for (let i = 1; ; i++) if (!taken.has(`${NAMES[kind]} ${i}`)) return `${NAMES[kind]} ${i}`;
}

const itemBase = { on: true, opacity: fixed(1), blend: 'normal' as const, clip: 'none' as const, feather: fixed(0), offset: { x: fixed(0), y: fixed(0) } };

/** A live shape of `kind`, `w` × `h`, its centre at (x, y), in the default look; `values` sets other Params. */
export function newShape(doc: DocumentV2, id: Id, kind: PrimitiveKind, box: { x: number; y: number; w: number; h: number }, values: Readonly<Record<string, number>> = {}): ShapeObject {
  const fill: FillItem = { ...itemBase, id: 'fill', type: 'fill', paint: { kind: 'solid', color: fixed(nextFill(doc)) } };
  const stroke: StrokeItem = {
    ...itemBase,
    id: 'stroke',
    type: 'stroke',
    paint: { kind: 'solid', color: fixed(PALETTE.ink) },
    width: fixed(2),
    cap: 'butt',
    join: 'miter',
    miterLimit: 4,
    dash: null,
    profile: null,
    align: 'center',
    paintAlong: false,
  };
  const shape: ShapeObject = {
    id,
    name: freshName(doc, kind),
    kind: 'shape',
    visible: true,
    computed: true,
    locked: false,
    opacity: fixed(1),
    blend: 'normal',
    transform: { x: fixed(box.x), y: fixed(box.y), scale: fixed(1), rotation: fixed(0), scaleX: fixed(1), scaleY: fixed(1), anchorX: 0.5, anchorY: 0.5 },
    mask: 'off',
    seed: 0,
    modifiers: [],
    source: primitiveSource(kind, { ...values, w: box.w, h: box.h }),
    style: { items: [fill, stroke], fillRule: 'nonzero', opacity: fixed(1), blend: 'normal', effects: [] },
  };
  // (x, y) moves the outline's own coordinates (world = A + RK(l − A) + T): set it so the outline's box
  // is centred on the box asked for. A rectangle's outline runs 0..w, a polygon's sits off-centre.
  const b = pathsBox(shapePaths(shape, 0));
  shape.transform.x = fixed(box.x - (b.x + b.w / 2));
  shape.transform.y = fixed(box.y - (b.y + b.h / 2));
  return shape;
}

/** Height over width of a regular n-gon (or star) standing on its point, so Shift draws it unstretched. */
export function regularAspect(n: number): number {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    x0 = Math.min(x0, Math.cos(a));
    x1 = Math.max(x1, Math.cos(a));
    y0 = Math.min(y0, Math.sin(a));
    y1 = Math.max(y1, Math.sin(a));
  }
  return (y1 - y0) / (x1 - x0);
}

/**
 * The box a drag draws, world units: from the press `a` to the pointer `b`. Shift keeps the shape's
 * natural proportions (`aspect` = h / w: 1 for a square or circle); Alt draws out from `a` as the centre.
 */
export function dragBox(a: readonly [number, number], b: readonly [number, number], o: { shift: boolean; alt: boolean; aspect: number }): { x: number; y: number; w: number; h: number } {
  let dx = b[0] - a[0], dy = b[1] - a[1];
  if (o.shift) {
    // The larger side leads; the other follows the aspect, keeping the drag's direction.
    const w = Math.max(Math.abs(dx), Math.abs(dy) / o.aspect);
    dx = (Math.sign(dx) || 1) * w;
    dy = (Math.sign(dy) || 1) * w * o.aspect;
  }
  if (o.alt) return { x: a[0], y: a[1], w: Math.abs(dx) * 2, h: Math.abs(dy) * 2 };
  return { x: a[0] + dx / 2, y: a[1] + dy / 2, w: Math.abs(dx), h: Math.abs(dy) };
}
