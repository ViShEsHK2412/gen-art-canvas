import { expect, it } from 'vitest';
import { commands } from 'vitest/browser';
import { toProjectFile } from '@/features/project-io/project-file';
import { emptyDocument, layerFromPreset, type DocumentState, type Layer } from '@/lib/document';
import { PRESETS } from '@/lib/presets';

/**
 * The speed tests' reference documents (Phase 0 versions; Phase 1 regenerates them by object count):
 * S = 4 canvas/p5 layers at 1080²; M = 12 layers (8 canvas, 2 p5, 2 Pixi) at 1920×1080, 3 masked;
 * L = 50 layers at 3840×2160, one 100,000 px off the artboard. Seeded, so they never change by accident.
 * Run `npm run refdocs:update` to rewrite them.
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
  for (const [name, doc] of [['s', S], ['m', M], ['l', L]] as const) {
    const file = { ...toProjectFile(doc, `Reference ${name.toUpperCase()}`, true), savedAt: '2026-12-12T00:00:00.000Z' };
    await commands.writeFile(`tests/fixtures/reference-docs/${name}.json`, `${JSON.stringify(file, null, 2)}\n`);
  }
});
