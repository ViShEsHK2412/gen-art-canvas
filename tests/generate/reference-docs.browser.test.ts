import { expect, it } from 'vitest';
import { commands } from 'vitest/browser';
import { fromLegacy } from '@/features/document/migrate';
import { toProjectV2 } from '@/features/document/project-v2';
import type { DocumentV2, Param, ShapeObject } from '@/features/document/types';
import { createPath } from '@/features/geometry/path';
import { emptyDocument, layerFromPreset, type DocumentState, type Layer } from '@/lib/document';
import { PRESETS } from '@/lib/presets';

/**
 * The speed tests' reference documents, as v2 files with AB's object counts (1.14):
 * S = 50 objects: 4 canvas/p5 sketches and 46 Shapes, at 1080²;
 * M = 1,000 objects: 12 sketches (8 canvas, 2 p5, 2 Pixi, 3 masked) and 988 Shapes, at 1920×1080;
 * L = 10,000 objects: 50 sketches (one 100,000 px off the artboard) and 9,950 Shapes, at 3840×2160.
 * AB's modifiers, effects and the 100,000-copy Repeat join when those exist (Phases 4 and 6).
 * Seeded, so they never change by accident. Run `npm run refdocs:update` to rewrite them.
 */
let state = 20261212;
const rand = () => {
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rand() * xs.length)]!;
const byRuntime = (r: string) => PRESETS.filter(p => p.runtime === r);
const fixed = <V extends Param['value']>(value: V): Param<V> => ({ value, main: { kind: 'fixed' }, extras: [] });
const hex = () => `#${Math.floor(rand() * 0xffffff).toString(16).padStart(6, '0')}`;

/** A small polygon (3 to 6 corners) with a solid fill, somewhere on the artboard. */
function shape(i: number, artboard: { width: number; height: number }): ShapeObject {
  const n = 3 + Math.floor(rand() * 4), r = 8 + rand() * 40;
  const cx = Math.round(rand() * artboard.width), cy = Math.round(rand() * artboard.height);
  const pts = Array.from({ length: n }, (_, k) => {
    const a = (k / n) * Math.PI * 2;
    return { x: Math.round(cx + r * Math.cos(a)), y: Math.round(cy + r * Math.sin(a)), in: null, out: null, mode: 'corner' as const };
  });
  const item = { on: true, opacity: fixed(1), blend: 'normal' as const, clip: 'none' as const, feather: fixed(0), offset: { x: fixed(0), y: fixed(0) } };
  return {
    id: `shape-${i}`,
    name: `Shape ${i + 1}`,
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
    source: { kind: 'path', paths: [createPath(`p-${i}`, pts, true)] },
    style: { items: [{ ...item, id: `f-${i}`, type: 'fill', paint: { kind: 'solid', color: fixed(hex()) } }], fillRule: 'nonzero', opacity: fixed(1), blend: 'normal', effects: [] },
  };
}

/** The v1 document migrated, with Shapes added in runs between its sketches up to `total` objects. */
function withShapes(v1: DocumentState, name: string, total: number): DocumentV2 {
  const { doc } = fromLegacy(v1, name);
  const artboard = doc.artboard === 'auto' ? { width: 1080, height: 1080 } : doc.artboard;
  const count = total - Object.keys(doc.objects).length;
  const root: string[] = [];
  const gaps = doc.root.length + 1;
  let made = 0;
  doc.root.forEach((id, g) => {
    const until = Math.round((count * (g + 1)) / gaps);
    for (; made < until; made++) {
      const s = shape(made, artboard);
      doc.objects[s.id] = s;
      root.push(s.id);
    }
    root.push(id);
  });
  for (; made < count; made++) {
    const s = shape(made, artboard);
    doc.objects[s.id] = s;
    root.push(s.id);
  }
  return { ...doc, root };
}

function build(runtimes: string[], artboard: { width: number; height: number }, edit: (ls: Layer[]) => Layer[] = l => l): DocumentState {
  const layers: Layer[] = [];
  for (const r of runtimes) {
    const l = layerFromPreset(pick(byRuntime(r)), layers, Math.floor(rand() * 100_000));
    layers.push({ ...l, transform: { ...l.transform, x: Math.round((rand() - 0.5) * artboard.width * 0.5), y: Math.round((rand() - 0.5) * artboard.height * 0.5), scale: 0.4 + rand() * 0.6 }, opacity: 0.6 + rand() * 0.4 });
  }
  return { ...emptyDocument(), artboard, layers: edit(layers), selectedId: layers.at(-1)!.id };
}

it('writes the reference documents', async () => {
  const S = build(['canvas', 'p5', 'canvas', 'canvas'], { width: 1080, height: 1080 });
  const M = build([...Array(8).fill('canvas'), 'p5', 'p5', 'pixi', 'pixi'], { width: 1920, height: 1080 }, ls => ls.map((l, i) => ([2, 5, 8].includes(i) ? { ...l, mask: i === 5 ? 'inverted' : 'mask' } : l)));
  const L = build([...Array(42).fill('canvas'), ...Array(6).fill('p5'), 'pixi', 'pixi'], { width: 3840, height: 2160 }, ls => ls.map((l, i) => (i === 10 ? { ...l, transform: { ...l.transform, x: 100_000 } } : l)));
  expect([S.layers.length, M.layers.length, L.layers.length]).toEqual([4, 12, 50]);
  const totals = { s: 50, m: 1000, l: 10_000 };
  for (const [name, v1] of [['s', S], ['m', M], ['l', L]] as const) {
    const doc = withShapes(v1, `Reference ${name.toUpperCase()}`, totals[name]);
    expect(Object.keys(doc.objects)).toHaveLength(totals[name]);
    const { project } = toProjectV2(doc, { inline: true });
    // One line: L is 10,000 objects, and nobody reads these by eye.
    await commands.writeFile(`tests/fixtures/reference-docs/${name}.json`, `${JSON.stringify(project)}\n`);
  }
});
