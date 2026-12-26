import { describe, expect, it } from 'vitest';
import { flatten } from './flatten';
import { createPath } from './path';
import { containsPoint, distanceToOutline, hitMargin, maskHit, pickAt, type HitCandidate, type HitMask } from './hit';
import type { PathData } from '@/features/document/types';

const K = 0.5523; // cubic circle handle factor
const circlePath = (cx: number, cy: number, r: number, reverse = false): PathData => {
  const k = r * K;
  const pts = [
    { x: cx + r, y: cy, in: [0, -k] as [number, number], out: [0, k] as [number, number] },
    { x: cx, y: cy + r, in: [k, 0] as [number, number], out: [-k, 0] as [number, number] },
    { x: cx - r, y: cy, in: [0, k] as [number, number], out: [0, -k] as [number, number] },
    { x: cx, y: cy - r, in: [-k, 0] as [number, number], out: [k, 0] as [number, number] },
  ].map(p => ({ ...p, mode: 'smooth' as const }));
  const list = reverse ? [...pts].reverse().map(p => ({ ...p, in: p.out, out: p.in })) : pts;
  return createPath('c', list, true);
};
const line = (x0: number, y0: number, x1: number, y1: number): PathData =>
  createPath('l', [{ x: x0, y: y0, in: null, out: null, mode: 'corner' }, { x: x1, y: y1, in: null, out: null, mode: 'corner' }], false);

function shape(id: string, paths: PathData[], o: { filled?: boolean; stroke?: number; rule?: 'nonzero' | 'evenodd' } = {}): HitCandidate {
  const lines = flatten(paths, 0.1);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const { xy } of lines)
    for (let i = 0; i < xy.length; i += 2) {
      x0 = Math.min(x0, xy[i]!); x1 = Math.max(x1, xy[i]!);
      y0 = Math.min(y0, xy[i + 1]!); y1 = Math.max(y1, xy[i + 1]!);
    }
  return { kind: 'shape', id, lines, filled: o.filled ?? false, fillRule: o.rule ?? 'nonzero', strokeWidth: o.stroke ?? 0, bbox: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } };
}
const at = (zoom: number) => ({ margin: hitMargin(zoom), viewportArea: (1000 / zoom) ** 2 });

describe('hit testing (2.6, 16 §2.5)', () => {
  it('a filled shape hits inside; an unfilled one only on its outline, unless nothing else holds the point', () => {
    const filled = shape('filled', [circlePath(0, 0, 100)], { filled: true });
    const hollow = shape('hollow', [circlePath(0, 0, 100)]);
    expect(pickAt([filled], 0, 0, at(1))).toBe('filled');
    expect(pickAt([hollow], 0, 0, at(1))).toBe('hollow'); // alone, the hollow shape is the fallback
    expect(pickAt([hollow, filled], 0, 0, at(1))).toBe('filled'); // what shows through it wins
    expect(pickAt([hollow], 104, 0, at(1))).toBe('hollow'); // within 4.5 px of the outline
    expect(pickAt([hollow], 106, 0, at(1))).toBeNull();
  });

  it('nested hollow circles: the smallest holding the point wins, whatever the order', () => {
    const big = shape('big', [circlePath(0, 0, 300)]);
    const mid = shape('mid', [circlePath(0, 0, 200)]);
    const small = shape('small', [circlePath(0, 0, 100)]);
    expect(pickAt([big, mid, small], 0, 0, at(1))).toBe('small');
    expect(pickAt([small, mid, big], 0, 0, at(1))).toBe('small');
    expect(pickAt([small, mid, big], 150, 0, at(1))).toBe('mid');
  });

  it('a hollow shape larger than the viewport is skipped', () => {
    const huge = shape('huge', [circlePath(0, 0, 5000)]);
    expect(pickAt([huge], 0, 0, at(1))).toBeNull();
    expect(pickAt([huge], 0, 0, at(0.05))).toBe('huge'); // zoomed out, it fits the view
  });

  it('even-odd: the hole of a ring does not hit, nonzero with the same winding does', () => {
    const paths = [circlePath(0, 0, 200), circlePath(0, 0, 100)];
    expect(pickAt([shape('ring', paths, { filled: true, rule: 'evenodd' })], 0, 0, at(1))).toBeNull();
    expect(pickAt([shape('ring', paths, { filled: true, rule: 'evenodd' })], 150, 0, at(1))).toBe('ring');
    expect(pickAt([shape('solid', paths, { filled: true, rule: 'nonzero' })], 0, 0, at(1))).toBe('solid');
    // Nonzero with the inner path wound the other way makes a hole too.
    expect(containsPoint(flatten([circlePath(0, 0, 200), circlePath(0, 0, 100, true)], 0.1), 0, 0, 'nonzero')).toBe(false);
  });

  it('a 40 px stroke hits 20 px + the margin out from its line', () => {
    const l = shape('wide', [line(0, 0, 100, 0)], { stroke: 40 });
    expect(pickAt([l], 50, 24, at(1))).toBe('wide');
    expect(pickAt([l], 50, 25, at(1))).toBeNull();
  });

  it('the margin follows the zoom: 4.5 screen px at 1% and at 6,400%', () => {
    const l = shape('l', [line(0, 0, 100, 0)]);
    expect(pickAt([l], 50, 449, at(0.01))).toBe('l');
    expect(pickAt([l], 50, 451, at(0.01))).toBeNull();
    expect(pickAt([l], 50, 4.4 / 64, at(64))).toBe('l');
    expect(pickAt([l], 50, 4.6 / 64, at(64))).toBeNull();
    expect(hitMargin(1, true)).toBe(4);
  });

  it('a line of zero height still hits (its box has no height)', () => {
    const flat = shape('flat', [line(0, 10, 200, 10)]);
    expect(flat.kind === 'shape' && flat.bbox.h).toBe(0);
    expect(pickAt([flat], 100, 12, at(1))).toBe('flat');
    if (flat.kind === 'shape') expect(distanceToOutline(flat.lines, 100, 10)).toBe(0);
  });

  it('a sketch mask hits where its alpha is above 8/255, within the margin', () => {
    const alpha = new Uint8Array(10 * 10);
    alpha[5 * 10 + 5] = 255;
    alpha[0] = 8; // at the threshold: not a hit
    const m: HitMask = { id: 'sketch', alpha, w: 10, h: 10, toMask: [0.25, 0, 0, 0.25, 0, 0], scale: 0.25 };
    expect(maskHit(m, 22, 22, 0)).toBe(true);
    expect(maskHit(m, 1, 1, 0)).toBe(false);
    expect(maskHit(m, 22 - 8, 22, 4.5)).toBe(true);
    expect(pickAt([{ kind: 'mask', ...m }], 22, 22, at(1))).toBe('sketch');
  });
});
