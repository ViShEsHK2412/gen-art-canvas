// Editing a shape's style stack (2.15): recipes the Style section applies, each one undo step.
import type { Draft } from 'immer';
import { newId } from '@/features/document/ids';
import type { Recipe } from '@/features/document/store';
import type { DocumentV2, FillItem, Id, Paint, Param, ParamValue, StrokeItem, StyleItem, StyleStack } from '@/features/document/types';

const fixed = <V extends ParamValue>(value: V): Param<V> => ({ value, main: { kind: 'fixed' }, extras: [] });
const base = { on: true, opacity: fixed(1), blend: 'normal' as const, clip: 'none' as const, feather: fixed(0), offset: { x: fixed(0), y: fixed(0) } };

export const newFill = (color: string, id = newId('s')): FillItem => ({ ...base, id, type: 'fill', paint: { kind: 'solid', color: fixed(color) } });
export const newStroke = (color: string, width = 2, id = newId('s')): StrokeItem => ({
  ...base,
  id,
  type: 'stroke',
  paint: { kind: 'solid', color: fixed(color) },
  width: fixed(width),
  cap: 'butt',
  join: 'miter',
  miterLimit: 4,
  dash: null,
  profile: null,
  align: 'center',
  paintAlong: false,
});

const styleOf = (s: Draft<{ doc: DocumentV2 }>, id: Id): Draft<StyleStack> | null => {
  const o = s.doc.objects[id];
  return o?.kind === 'shape' ? o.style : null;
};

/** Adds an item on top of the stack. */
export const addStyleItem = (id: Id, item: StyleItem): Recipe => s => {
  styleOf(s, id)?.items.push(item as Draft<StyleItem>);
};

export const removeStyleItem = (id: Id, itemId: string): Recipe => s => {
  const st = styleOf(s, id);
  if (st) st.items = st.items.filter(i => i.id !== itemId);
};

/** Moves an item to `to` (an index in the stack after it is taken out). */
export const moveStyleItem = (id: Id, itemId: string, to: number): Recipe => s => {
  const st = styleOf(s, id);
  if (!st) return;
  const from = st.items.findIndex(i => i.id === itemId);
  if (from < 0) return;
  const [it] = st.items.splice(from, 1);
  st.items.splice(Math.max(0, Math.min(st.items.length, to)), 0, it!);
};

/** Changes one item in place. */
export const editStyleItem = (id: Id, itemId: string, edit: (item: Draft<StyleItem>) => void): Recipe => s => {
  const it = styleOf(s, id)?.items.find(i => i.id === itemId);
  if (it) edit(it);
};

export const editStyle = (id: Id, edit: (style: Draft<StyleStack>) => void): Recipe => s => {
  const st = styleOf(s, id);
  if (st) edit(st);
};

/** The shape's box in its own units, for placing a new gradient across it. */
export type Box = { x: number; y: number; w: number; h: number };

/**
 * A paint of another kind that keeps what it can: a gradient from a solid runs from that colour to
 * itself at half strength, across the box (left to right, or out from the centre); a solid from a
 * gradient takes its first stop.
 */
export function convertPaint(p: Paint, kind: 'solid' | 'linear' | 'radial', box: Box): Paint {
  if (p.kind === kind) return p;
  const first = p.kind === 'solid' ? p.color.value : (p.stops[0]?.color ?? '#ffffff');
  if (kind === 'solid') return { kind: 'solid', color: fixed(first) };
  const stops = p.kind === 'solid' ? [{ offset: 0, color: first }, { offset: 1, color: `${first.slice(0, 7)}80` }] : p.stops;
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
  const [from, to]: [[number, number], [number, number]] =
    kind === 'linear' ? [[box.x, cy], [box.x + box.w, cy]] : [[cx, cy], [box.x + box.w, cy]];
  return { kind, stops, from, to, spread: 'pad', space: 'srgb', aspect: kind === 'radial' && box.w > 0 ? box.h / box.w : 1 };
}
