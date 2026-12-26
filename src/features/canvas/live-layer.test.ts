import { describe, expect, it } from 'vitest';
import type { Graphics } from 'pixi.js';
import { pack } from '@/features/geometry/pack';
import { primitivePaths } from '@/features/geometry/primitives';
import { createPath } from '@/features/geometry/path';
import type { CompiledItem } from '@/features/style/compile';
import { drawLive } from './live-layer';

/** Records the calls Pixi gets: each traced path's start, then fill / cut / stroke. */
function recorder() {
  const calls: string[] = [];
  const g = {
    moveTo: (x: number, y: number) => (calls.push(`move ${Math.round(x)},${Math.round(y)}`), g),
    bezierCurveTo: () => g,
    closePath: () => g,
    fill: () => (calls.push('fill'), g),
    cut: () => (calls.push('cut'), g),
    stroke: () => (calls.push('stroke'), g),
  } as unknown as Graphics;
  return { g, calls };
}
const fillItem = (paths: Parameters<typeof pack>[0][number], fillRule: 'nonzero' | 'evenodd' = 'nonzero'): CompiledItem =>
  ({ itemId: 'f', kind: 'fill', paths: pack([paths]), paint: { kind: 'solid', color: '#fff' }, opacity: 1, blend: 'normal', fillRule, clip: 'none', feather: 0, offset: [0, 0] }) as CompiledItem;
const square = (id: string, x0: number, x1: number, reverse = false) => {
  const pts = [[x0, x0], [x1, x0], [x1, x1], [x0, x1]];
  if (reverse) pts.reverse();
  return createPath(id, pts.map(([x, y]) => ({ x: x!, y: y!, in: null, out: null, mode: 'corner' as const })), true);
};

describe('the live layer cuts holes (2.13)', () => {
  it('a donut: the outer ellipse filled, the inner one cut out of it', () => {
    const { g, calls } = recorder();
    drawLive(g, [fillItem(primitivePaths('d', 'ellipse', { w: 100, h: 100, start: 0, end: 360, inner: 0.5 }))]);
    expect(calls.filter(c => c === 'fill' || c === 'cut')).toEqual(['fill', 'cut']);
  });

  it('nonzero: a hole runs the other way; the same way round it is just more fill', () => {
    let r = recorder();
    drawLive(r.g, [fillItem([square('a', 0, 100), square('b', 25, 75, true)])]);
    expect(r.calls.filter(c => c === 'fill' || c === 'cut')).toEqual(['fill', 'cut']);
    r = recorder();
    drawLive(r.g, [fillItem([square('a', 0, 100), square('b', 25, 75)])]);
    expect(r.calls.filter(c => c === 'fill' || c === 'cut')).toEqual(['fill']);
  });

  it('evenodd: nested paths alternate, an island inside a hole is filled again', () => {
    const { g, calls } = recorder();
    drawLive(g, [fillItem([square('a', 0, 100), square('b', 20, 80), square('c', 40, 60)], 'evenodd')]);
    expect(calls.filter(c => c === 'fill' || c === 'cut')).toEqual(['fill', 'cut', 'fill']);
  });

  it('separate shapes side by side are each filled', () => {
    const { g, calls } = recorder();
    drawLive(g, [fillItem([square('a', 0, 10), square('b', 20, 30)])]);
    expect(calls.filter(c => c === 'fill' || c === 'cut')).toEqual(['fill', 'fill']);
  });
});
