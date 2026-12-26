// Align, distribute and tidy (2.16), as Figma does them: each works on the objects' visible boxes (a
// turned object by the box around what it draws), and returns how far each object moves. The caller
// applies the moves as one undo step.
import type { Rect } from '@/features/geometry/scene-index';

export type AlignOp = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';
export type Axis = 'x' | 'y';
export interface Boxed {
  id: string;
  box: Rect;
}
export type Move = readonly [id: string, dx: number, dy: number];

/** The box around every box, or null for none. */
export function unionOf(boxes: readonly Rect[]): Rect | null {
  if (!boxes.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const b of boxes) {
    x0 = Math.min(x0, b.x);
    y0 = Math.min(y0, b.y);
    x1 = Math.max(x1, b.x + b.w);
    y1 = Math.max(y1, b.y + b.h);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

const moved = (moves: Move[]) => moves.filter(([, dx, dy]) => Math.abs(dx) > 1e-9 || Math.abs(dy) > 1e-9);

/** Lines each box up on an edge or centre of `ref`: the selection's box, or the artboard for one object. */
export function align(items: readonly Boxed[], op: AlignOp, ref: Rect): Move[] {
  return moved(
    items.map(({ id, box: b }): Move => {
      switch (op) {
        case 'left':
          return [id, ref.x - b.x, 0];
        case 'center':
          return [id, ref.x + ref.w / 2 - (b.x + b.w / 2), 0];
        case 'right':
          return [id, ref.x + ref.w - (b.x + b.w), 0];
        case 'top':
          return [id, 0, ref.y - b.y];
        case 'middle':
          return [id, 0, ref.y + ref.h / 2 - (b.y + b.h / 2)];
        case 'bottom':
          return [id, 0, ref.y + ref.h - (b.y + b.h)];
      }
    }),
  );
}

const lo = (b: Rect, a: Axis) => (a === 'x' ? b.x : b.y);
const size = (b: Rect, a: Axis) => (a === 'x' ? b.w : b.h);
const at = (a: Axis, d: number): [number, number] => (a === 'x' ? [d, 0] : [0, d]);

/** The gap that spreads the boxes evenly between the first and the last along `axis` (may be negative). */
export function evenGap(items: readonly Boxed[], axis: Axis): number {
  if (items.length < 2) return 0;
  const sorted = [...items].sort((p, q) => lo(p.box, axis) - lo(q.box, axis));
  const first = sorted[0]!.box, last = sorted.at(-1)!.box;
  const span = lo(last, axis) + size(last, axis) - lo(first, axis);
  return (span - sorted.reduce((s, i) => s + size(i.box, axis), 0)) / (sorted.length - 1);
}

/**
 * Equal gaps along `axis`, in the boxes' current order. Without `spacing` the first and last stay put
 * (Figma); with it (Adjust last action, 2.17) the first stays and the rest follow at that gap.
 */
export function distribute(items: readonly Boxed[], axis: Axis, spacing?: number): Move[] {
  if (items.length < (spacing === undefined ? 3 : 2)) return [];
  const sorted = [...items].sort((p, q) => lo(p.box, axis) - lo(q.box, axis) || (axis === 'x' ? p.box.y - q.box.y : p.box.x - q.box.x));
  const gap = spacing ?? evenGap(items, axis);
  let cursor = lo(sorted[0]!.box, axis);
  return moved(
    sorted.map(({ id, box }) => {
      const d = cursor - lo(box, axis);
      cursor += size(box, axis) + gap;
      return [id, ...at(axis, d)] as Move;
    }),
  );
}

/**
 * Rows in reading order: a box joins a row when at least half the shorter of the two heights overlaps
 * the row's band so far (a box sitting a little lower than its neighbour is still in its row).
 */
export function readingRows(items: readonly Boxed[]): Boxed[][] {
  const byTop = [...items].sort((p, q) => p.box.y + p.box.h / 2 - (q.box.y + q.box.h / 2));
  const rows: { y0: number; y1: number; items: Boxed[] }[] = [];
  for (const it of byTop) {
    const { y, h } = it.box;
    const row = rows.find(r => Math.min(y + h, r.y1) - Math.max(y, r.y0) >= Math.min(h, r.y1 - r.y0) / 2);
    if (row) {
      row.items.push(it);
      row.y0 = Math.min(row.y0, it.box.y);
      row.y1 = Math.max(row.y1, it.box.y + it.box.h);
    } else rows.push({ y0: it.box.y, y1: it.box.y + it.box.h, items: [it] });
  }
  return rows.sort((p, q) => p.y0 - q.y0).map(r => r.items.sort((p, q) => p.box.x - q.box.x));
}

/**
 * Tidy: the objects into rows in reading order, every gap the same. The gap is the average of the
 * gaps there are now (never below 0), the rows keep their counts, and the block starts where the
 * selection's box starts. Each row's objects sit on its top edge.
 */
export function tidy(items: readonly Boxed[], spacing?: number): Move[] {
  if (items.length < 2) return [];
  const rows = readingRows(items);
  const start = unionOf(items.map(i => i.box))!;
  let gap = spacing;
  if (gap === undefined) {
    const gaps: number[] = [];
    for (const r of rows) for (let i = 1; i < r.length; i++) gaps.push(r[i]!.box.x - (r[i - 1]!.box.x + r[i - 1]!.box.w));
    for (let i = 1; i < rows.length; i++) gaps.push(Math.min(...rows[i]!.map(b => b.box.y)) - Math.max(...rows[i - 1]!.map(b => b.box.y + b.box.h)));
    gap = Math.max(0, gaps.reduce((s, g) => s + g, 0) / gaps.length);
  }
  const out: Move[] = [];
  let y = start.y;
  for (const row of rows) {
    let x = start.x;
    for (const { id, box } of row) {
      out.push([id, x - box.x, y - box.y]);
      x += box.w + gap;
    }
    y += Math.max(...row.map(b => b.box.h)) + gap;
  }
  return moved(out);
}
