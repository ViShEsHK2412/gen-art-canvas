import pixelmatch from 'pixelmatch';
import { describe, expect, it } from 'vitest';
import { commands } from 'vitest/browser';
import { fromProjectFile, toProjectFile, type ProjectFile } from '@/features/project-io/project-file';
import { renderFrames } from '@/features/sketch-host/render-frames';
import { BLEND_MODES, emptyDocument, layerFromPreset, type DocumentState, type Layer } from '@/lib/document';
import { BLANK, PRESETS, type Preset } from '@/lib/presets';
import { NODE_PRESET } from '@/nodes/node-layer';

/**
 * Old projects must keep rendering the same. Each fixture is a saved project (code inline, so later
 * preset rewrites never change it); its golden PNGs are frames 0 and 60 as rendered when it was made.
 * `npm run fixtures:update` (VITE_UPDATE_GOLDENS=1) rewrites the fixtures and goldens: give the reason
 * in the commit, and list accepted differences in approved-differences.json.
 */
const UPDATE = import.meta.env.VITE_UPDATE_GOLDENS === '1';
const DIR = 'tests/fixtures/projects'; // commands resolve paths from the project root
const FRAMES = [0, 60];
/** Goldens are rendered at half the artboard (at most 540 on the long side), to keep the repo small. */
const LONG_SIDE = 540;
const FALLBACK = { width: 1080, height: 1080 };

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function single(p: Preset): { name: string; doc: DocumentState } {
  const layer = layerFromPreset(p, [], 4127);
  return { name: `preset-${slug(p.id)}`, doc: { ...emptyDocument(), layers: [layer], selectedId: layer.id } };
}

function stack(names: string[], edit: (layers: Layer[]) => Layer[] = l => l): Layer[] {
  const out: Layer[] = [];
  for (const id of names) {
    // The stored fixtures are frozen: several of these presets left the catalogue in step 0.19, so the
    // writer can no longer rebuild them. Write a new fixture by hand instead.
    const preset = PRESETS.find(p => p.id === id);
    if (!preset) throw new Error(`Fixture writer: preset ${id} is no longer in the catalogue (step 0.19). The stored fixtures are frozen.`);
    out.push(layerFromPreset(preset, out, 4127 + out.length));
  }
  return edit(out);
}

/** The 31 fixtures: every preset and blank alone, then 6 projects that use the document's features. */
function makeFixtures(): Array<{ name: string; doc: DocumentState }> {
  const base = emptyDocument();
  const composites: Array<{ name: string; doc: DocumentState }> = [
    {
      name: 'composite-groups',
      doc: {
        ...base,
        layers: stack(['noise-grid', 'oklch-rings', 'orbits'], ls => ls.map((l, i) => (i > 0 ? { ...l, group: 'g1' } : l))),
        groups: [{ id: 'g1', name: 'Group', visible: true, locked: false, opacity: 0.6, collapsed: false }],
      },
    },
    { name: 'composite-masks', doc: { ...base, layers: stack(['noise-grid', 'oklch-rings', 'canvas-waves', 'geo-stipple'], ls => ls.map((l, i) => (i === 1 ? { ...l, mask: 'mask' } : i === 3 ? { ...l, mask: 'inverted' } : l))) } },
    {
      name: 'composite-blend-modes',
      doc: { ...base, layers: stack(['noise-grid', ...BLEND_MODES.map(() => 'oklch-rings')], ls => ls.map((l, i) => (i === 0 ? l : { ...l, blend: BLEND_MODES[i - 1]!.value, opacity: 0.8, transform: { ...l.transform, x: (i - 4) * 40, scale: 0.5 } }))) },
    },
    (() => {
      const layers = stack(['oklch-rings']);
      const l = layers[0]!;
      const num = l.params.find(p => p.kind === 'number')!;
      if (num.kind !== 'number') throw new Error('oklch-rings has no number param');
      return {
        name: 'composite-keyframes',
        doc: {
          ...base,
          layers,
          tracks: [
            { layerId: l.id, param: num.key, keys: [{ id: 'k1', frame: 0, value: num.min ?? 0, ease: 'smooth' as const }, { id: 'k2', frame: 60, value: num.max ?? 1, ease: 'linear' as const }] },
            { layerId: l.id, param: '@rotation', keys: [{ id: 'k3', frame: 0, value: 0, ease: 'linear' as const }, { id: 'k4', frame: 60, value: 45, ease: 'linear' as const }] },
          ],
        },
      };
    })(),
    { name: 'composite-node-layer', doc: { ...base, layers: [layerFromPreset(NODE_PRESET, [], 4127)] } },
    { name: 'composite-artboard-800', doc: { ...base, artboard: { width: 800, height: 800 }, layers: stack(['flow-field', 'geo-dashed-rings']) } },
  ];
  return [...PRESETS.map(single), ...Object.values(BLANK).map(single), ...composites];
}

const artboardOf = (doc: DocumentState) => (doc.artboard === 'auto' ? FALLBACK : doc.artboard);
const outputOf = (a: { width: number; height: number }) => {
  const k = LONG_SIDE / Math.max(a.width, a.height);
  return { width: Math.round(a.width * k), height: Math.round(a.height * k) };
};

async function render(doc: DocumentState): Promise<ImageData[]> {
  const artboard = artboardOf(doc);
  const out = outputOf(artboard);
  const frames: ImageData[] = [];
  if (!doc.layers.some(l => l.runnable && l.visible)) return FRAMES.map(() => new ImageData(out.width, out.height));
  await renderFrames({ doc, ...out, artboard, density: 1, background: 'black', frames: FRAMES, signal: new AbortController().signal, onFrame: c => void frames.push(c.getContext('2d')!.getImageData(0, 0, out.width, out.height)) });
  return frames;
}

async function toPngBase64(img: ImageData): Promise<string> {
  const c = new OffscreenCanvas(img.width, img.height);
  c.getContext('2d')!.putImageData(img, 0, 0);
  const bytes = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

async function fromPngBase64(b64: string): Promise<ImageData> {
  const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: 'image/png' }));
  const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bitmap, 0, 0);
  return ctx.getImageData(0, 0, bitmap.width, bitmap.height);
}

if (UPDATE) {
  it('writes the fixtures and goldens', { timeout: 600_000 }, async () => {
    const fixtures = makeFixtures();
    expect(fixtures).toHaveLength(31);
    const index: string[] = [];
    for (const f of fixtures) {
      const file = toProjectFile(f.doc, f.name, true);
      await commands.writeFile(`${DIR}/${f.name}.json`, `${JSON.stringify({ ...file, savedAt: '2026-12-12T00:00:00.000Z' }, null, 2)}\n`);
      const frames = await render((await fromProjectFile(file, () => Promise.reject(new Error('inline')))).doc);
      for (let i = 0; i < FRAMES.length; i++) await commands.writeFile(`${DIR}/golden/${f.name}.f${FRAMES[i]}.png`, await toPngBase64(frames[i]!), 'base64');
      index.push(f.name);
    }
    await commands.writeFile(`${DIR}/index.json`, `${JSON.stringify(index, null, 2)}\n`);
  });
} else {
  describe('old projects render exactly as before', async () => {
    const names = JSON.parse(await commands.readFile(`${DIR}/index.json`)) as string[];
    const approved = JSON.parse(await commands.readFile(`${DIR}/approved-differences.json`)) as Array<{ fixture: string; frame: number; reason: string; step: string }>;
    it('has all 31 fixtures', () => expect(names).toHaveLength(31));
    for (const name of names) {
      it(name, { timeout: 180_000 }, async () => {
        const file = JSON.parse(await commands.readFile(`${DIR}/${name}.json`)) as ProjectFile;
        const { doc, problems } = await fromProjectFile(file, () => Promise.reject(new Error('inline')));
        expect(problems).toEqual([]);
        const frames = await render(doc);
        for (let i = 0; i < FRAMES.length; i++) {
          if (approved.some(a => a.fixture === name && a.frame === FRAMES[i])) continue;
          const golden = await fromPngBase64(await commands.readFile(`${DIR}/golden/${name}.f${FRAMES[i]}.png`, 'base64'));
          const now = frames[i]!;
          expect([now.width, now.height]).toEqual([golden.width, golden.height]);
          expect(pixelmatch(now.data, golden.data, undefined, now.width, now.height, { threshold: 0 }), `${name} frame ${FRAMES[i]}`).toBe(0);
        }
      });
    }
  });
}
