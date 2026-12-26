import { describe, expect, it, vi } from 'vitest';
import { contextAt } from '@/features/document/resolve';
import type { PathData, StyleStack } from '@/features/document/types';
import { kernel } from '@/features/geometry/kernel';
import { unpack, type PackedGeometry } from '@/features/geometry/pack';
import { createPath } from '@/features/geometry/path';
import { fill, fixed, keyed, stroke } from '@/test/shape-docs';
import { circle, rect } from '../../../tests/fixtures/shapes/awkward';
import { ALONG_SLICES, colorAt, compileStyle, sliceAlong } from './compile';

const stack = (items: StyleStack['items'], fillRule: StyleStack['fillRule'] = 'nonzero'): StyleStack => ({ items, fillRule, opacity: fixed(1), blend: 'normal', effects: [] });
const ctx = contextAt(0, 'o');

/** Packed paths back as PathData (the packed cubics, at float32). */
function pathsOf(g: PackedGeometry): PathData[] {
  return unpack(g).map((u, i) => {
    type P = { x: number; y: number; in: [number, number] | null; out: [number, number] | null; mode: 'corner' };
    const pts: P[] = [{ x: u.start[0], y: u.start[1], in: null, out: null, mode: 'corner' }];
    for (const [c1x, c1y, c2x, c2y, x, y] of u.segments) {
      const prev = pts.at(-1)!;
      prev.out = [c1x - prev.x, c1y - prev.y];
      pts.push({ x, y, in: [c2x - x, c2y - y], out: null, mode: 'corner' });
    }
    // A closed path's last segment comes back to its start.
    if (u.closed && pts.length > 1) pts[0]!.in = pts.pop()!.in;
    return { id: `p${i}`, closed: u.closed, nextId: pts.length, chunks: [pts.map((p, id) => ({ ...p, id }))] };
  });
}
const areaOf = (g: PackedGeometry, rule: 'nonzero' | 'evenodd') => kernel.area(pathsOf(g), rule);

describe('compileStyle', () => {
  const ring = [circle(500, 500, 100)];

  it('passes a solid fill and a plain stroke through', () => {
    const out = compileStyle(ring, stack([fill('#ff0000'), stroke(3, { cap: 'round', join: 'round' })]), ctx);
    expect(out.map(i => i.kind)).toEqual(['fill', 'stroke']);
    expect(out[0]!.paint).toEqual({ kind: 'solid', color: '#ff0000' });
    expect(out[1]!.stroke).toEqual({ width: 3, cap: 'round', join: 'round', miterLimit: 4 });
    expect(unpack(out[1]!.paths)).toHaveLength(1);
  });

  it('turns a dashed circle into fills covering dash × perimeter × width (±1%)', () => {
    const r = 100, width = 4, period = (2 * Math.PI * r) / 40; // the pattern fits the circle exactly
    const out = compileStyle([circle(500, 500, r)], stack([stroke(width, { dash: { array: [(period * 2) / 3, period / 3], offset: fixed(0), alignToCorners: false } })]), ctx);
    expect(out).toHaveLength(1);
    expect(out[0]!.kind).toBe('fill');
    expect(out[0]!.stroke).toBeUndefined();
    const want = (2 / 3) * 2 * Math.PI * r * width;
    expect(Math.abs(areaOf(out[0]!.paths, out[0]!.fillRule) - want) / want).toBeLessThan(0.01);
    expect(unpack(out[0]!.paths).length).toBeGreaterThanOrEqual(39); // forty dashes (one may wrap)
  });

  it('turns a variable width into a fill', () => {
    const line = [createPath('l', [{ x: 0, y: 0, in: null, out: null, mode: 'corner' }, { x: 200, y: 0, in: null, out: null, mode: 'corner' }])];
    const out = compileStyle(line, stack([stroke(10, { profile: [{ t: 0, left: 1, right: 1 }, { t: 1, left: 10, right: 10 }] })]), ctx);
    expect(out.map(i => i.kind)).toEqual(['fill']);
    expect(areaOf(out[0]!.paths, out[0]!.fillRule)).toBeGreaterThan(0);
  });

  it('turns a gradient along the stroke into 64 slices, each its colour', () => {
    const along = stroke(6, { paintAlong: true, paint: { kind: 'linear', stops: [{ offset: 0, color: '#000000' }, { offset: 1, color: '#ffffff' }], from: [0, 0], to: [1, 0], spread: 'pad', space: 'srgb', aspect: 1 } });
    const out = compileStyle(ring, stack([along]), ctx);
    expect(out).toHaveLength(ALONG_SLICES);
    expect(out.every(i => i.kind === 'fill' && i.paint.kind === 'solid')).toBe(true);
    expect(out[0]!.paint).toEqual({ kind: 'solid', color: colorAt(along.paint.kind === 'solid' ? [] : along.paint.stops, 0.5 / 64, 'srgb') });
    expect((out[0]!.paint as { color: string }).color < (out[63]!.paint as { color: string }).color).toBe(true);
    // Together the slices cover the whole stroke.
    const total = out.reduce((a, i) => a + areaOf(i.paths, i.fillRule), 0);
    const want = 2 * Math.PI * 100 * 6;
    expect(Math.abs(total - want) / want).toBeLessThan(0.01);
  });

  it('keeps a round radial stroke a stroke, and turns an oval radial stroke into an outline (2.15)', () => {
    const radial = (aspect: number) => ({ kind: 'radial' as const, stops: [{ offset: 0, color: '#ffffff' }, { offset: 1, color: '#000000' }], from: [500, 500] as [number, number], to: [600, 500] as [number, number], spread: 'pad' as const, space: 'srgb' as const, aspect });
    expect(compileStyle(ring, stack([stroke(4, { paint: radial(1) })]), ctx)[0]!.stroke).toBeDefined();
    const oval = compileStyle(ring, stack([stroke(4, { paint: radial(2) })]), ctx)[0]!;
    expect(oval.stroke).toBeUndefined();
    expect(oval.kind).toBe('fill');
    expect(oval.paint).toMatchObject({ kind: 'radial', aspect: 2 });
  });

  it('aligns a stroke inside or outside the shape', () => {
    const square = [rect(0, 0, 100, 100)];
    const inside = compileStyle(square, stack([stroke(10, { align: 'inside' })]), ctx)[0]!;
    const outside = compileStyle(square, stack([stroke(10, { align: 'outside', join: 'miter' })]), ctx)[0]!;
    expect(areaOf(inside.paths, inside.fillRule)).toBeCloseTo(100 * 100 - 80 * 80, 0);
    expect(areaOf(outside.paths, outside.fillRule)).toBeCloseTo(120 * 120 - 100 * 100, 0);
  });

  it('never pulls an item that is off, and skips a stroke of no width', () => {
    const outline = vi.spyOn(kernel, 'outline');
    const off = { ...stroke(4, { dash: { array: [5, 5], offset: fixed(0), alignToCorners: false } }), on: false };
    expect(compileStyle(ring, stack([off, stroke(0)]), ctx)).toEqual([]);
    expect(outline).not.toHaveBeenCalled();
    outline.mockRestore();
  });

  it('reads animated values at the frame, and carries clip, feather and offset', () => {
    const s = { ...stroke(keyed(2, 12, 10)), clip: 'inside' as const, feather: fixed(3), offset: { x: fixed(4), y: fixed(-5) } };
    const at = (f: number) => compileStyle(ring, stack([s]), contextAt(f, 'o'))[0]!;
    expect(at(0).stroke!.width).toBe(2);
    expect(at(5).stroke!.width).toBe(7);
    expect(at(5)).toMatchObject({ clip: 'inside', feather: 3, offset: [4, -5] });
  });
});

describe('helpers', () => {
  it('mixes colours in sRGB or OKLab, clamped at the ends', () => {
    const stops = [{ offset: 0.2, color: '#ff0000' }, { offset: 0.8, color: '#0000ff' }];
    expect(colorAt(stops, 0, 'srgb')).toBe('#ff0000ff');
    expect(colorAt(stops, 1, 'oklab')).toBe('#0000ffff');
    expect(colorAt(stops, 0.5, 'srgb')).toMatch(/^#(7f|80)00(7f|80)ff$/); // halfway, to a rounding
    expect(colorAt(stops, 0.5, 'oklab')).not.toBe(colorAt(stops, 0.5, 'srgb'));
  });

  it('cuts a path into equal lengths', () => {
    const line = createPath('l', [{ x: 0, y: 0, in: null, out: null, mode: 'corner' }, { x: 64, y: 0, in: null, out: null, mode: 'corner' }]);
    const slices = sliceAlong([line], 4, 0.1);
    expect(slices.map(s => s[0]!.chunks[0]!.map(p => p.x))).toEqual([[0, 16], [16, 32], [32, 48], [48, 64]]);
  });
});
