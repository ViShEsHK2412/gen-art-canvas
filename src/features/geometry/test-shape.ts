// "Add test shape" (DECISION 1.G): Shape objects exist in Phase 1 only through fixtures and this
// dev-build command, which production builds leave out. Phase 2's tools replace it.
import { newId } from '@/features/document/ids';
import type { DocumentV2, Param, ShapeObject } from '@/features/document/types';
import { createPath } from './path';

const fixed = <V extends Param['value']>(value: V): Param<V> => ({ value, main: { kind: 'fixed' }, extras: [] });
const item = { on: true, opacity: fixed(1), blend: 'normal' as const, clip: 'none' as const, feather: fixed(0), offset: { x: fixed(0), y: fixed(0) } };

/** A five-point star with a fill and a dashed stroke, centred on the artboard and sized to a third of it. */
export function testShape(doc: Pick<DocumentV2, 'artboard'>, n = 0): ShapeObject {
  const { width, height } = doc.artboard === 'auto' ? { width: 1080, height: 1080 } : doc.artboard;
  const r = Math.min(width, height) / 6;
  const cx = width / 2 + ((n * 37) % 5) * (r / 3) - r / 1.5, cy = height / 2 + ((n * 23) % 5) * (r / 3) - r / 1.5;
  const pts = Array.from({ length: 10 }, (_, i) => {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, k = i % 2 ? 0.45 : 1;
    return { x: cx + r * k * Math.cos(a), y: cy + r * k * Math.sin(a), in: null, out: null, mode: 'corner' as const };
  });
  const id = newId('o');
  const hue = (n * 47) % 360;
  return {
    id,
    name: `Test shape ${n + 1}`,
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
    source: { kind: 'path', paths: [createPath(newId('p'), pts, true)] },
    style: {
      items: [
        { ...item, id: newId('s'), type: 'fill', paint: { kind: 'solid', color: fixed(hsl(hue, 0.55, 0.55)) } },
        { ...item, id: newId('s'), type: 'stroke', paint: { kind: 'solid', color: fixed('#ffffff') }, width: fixed(Math.max(2, r / 25)), cap: 'round', join: 'round', miterLimit: 4, dash: { array: [r / 6, r / 10], offset: fixed(0), alignToCorners: false }, profile: null, align: 'center', paintAlong: false },
      ],
      fillRule: 'nonzero',
      opacity: fixed(1),
      blend: 'normal',
      effects: [],
    },
  };
}

function hsl(h: number, s: number, l: number): string {
  const f = (k: number) => {
    const n = (k + h / 30) % 12;
    const c = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(n - 3, 9 - n, 1));
    return Math.round(c * 255).toString(16).padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}
