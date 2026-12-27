import pixelmatch from 'pixelmatch';
import { describe, expect, it } from 'vitest';
import { commands } from 'vitest/browser';
import type { ExportFormat } from '@/features/export/encode';
import { runExport } from '@/features/export/export-client';
import { fromProjectFile, type ProjectFile } from '@/features/project-io/project-file';
import { toProjectFile } from '@/test/v1-writer';
import { renderFrames } from '@/features/sketch-host/render-frames';
import { renderSvg } from '@/features/sketch-host/render-svg';
import { writeDocumentSvg as write } from '@/features/svg/svg-client';
import { emptyDocument, layerFromPreset, type DocumentState } from '@/lib/document';
import { reduce } from '@/test/v1-reduce';
import { loadLibrary } from '@/lib/palettes';
import { PRESETS } from '@/lib/presets';
import { NODE_PRESET } from '@/nodes/node-layer';
import type { GraphDef } from '@/nodes/nodes';

/**
 * Old projects must keep rendering the same: the gate for Phase 1, which rebuilds the document, the
 * evaluator and the export path underneath them. Each fixture is a saved v1 project (code inline, so
 * later preset rewrites never change it). For each one this checks, against what the pre-Phase-1 code
 * rendered:
 * - PNG frames 0, 30, 60 and 119 (half size, pixelmatch threshold 0);
 * - the GIF's bytes, the MP4's and WebM's decoded frames, and the SVG's text (hashes in exports.json).
 * The web page export is checked by `e2e/pixel/old-projects-html.spec.ts` (it needs a screenshot).
 *
 * `npm run fixtures:update` (VITE_UPDATE_GOLDENS=1) only ADDS what is missing: a new fixture's file,
 * a golden frame or an export hash. It never rewrites one that exists. Give the reason in the commit,
 * and list accepted differences in approved-differences.json.
 */
const UPDATE = import.meta.env.VITE_UPDATE_GOLDENS === '1';
const DIR = 'tests/fixtures/projects'; // commands resolve paths from the project root
const FRAMES = [0, 30, 60, 119];
/** Goldens are rendered at half the artboard (at most 540 on the long side), to keep the repo small. */
const LONG_SIDE = 540;
const FALLBACK = { width: 1080, height: 1080 };
const FORMATS = ['gif', 'mp4', 'webm', 'svg'] as const;
type ExportHashes = Record<string, Partial<Record<(typeof FORMATS)[number], string>>>;
/** Problems a fixture is expected to report on load (it tests a repair); every other fixture has none. */
const EXPECTED_PROBLEMS: Record<string, string[]> = {
  'folder-missing-code': ['Rings: its code file sketches/rings-missing.js is missing. The layer is empty.'],
};

const signal = () => new AbortController().signal;
const artboardOf = (doc: DocumentState) => (doc.artboard === 'auto' ? FALLBACK : doc.artboard);
const outputOf = (a: { width: number; height: number }) => {
  const k = LONG_SIDE / Math.max(a.width, a.height);
  return { width: Math.round(a.width * k), height: Math.round(a.height * k) };
};
const drawsSomething = (doc: DocumentState) => doc.layers.some(l => l.runnable && l.visible);

// ---- reading fixtures -----------------------------------------------------------------------------

/** A folder save (`<name>/project.json` plus `sketches/`) or a single file (`<name>.json`). */
const isFolder = (name: string) => name.startsWith('folder-');

async function readFixture(name: string): Promise<{ file: ProjectFile; readCode: (path: string) => Promise<string> }> {
  if (!isFolder(name)) return { file: JSON.parse(await commands.readFile(`${DIR}/${name}.json`)) as ProjectFile, readCode: () => Promise.reject(new Error('inline')) };
  return { file: JSON.parse(await commands.readFile(`${DIR}/${name}/project.json`)) as ProjectFile, readCode: path => commands.readFile(`${DIR}/${name}/${path}`) };
}

async function exists(path: string): Promise<boolean> {
  return commands.readFile(path).then(
    () => true,
    () => false,
  );
}

// ---- rendering ------------------------------------------------------------------------------------

async function render(doc: DocumentState, frames = FRAMES): Promise<ImageData[]> {
  const artboard = artboardOf(doc);
  const out = outputOf(artboard);
  if (!drawsSomething(doc)) return frames.map(() => new ImageData(out.width, out.height));
  const shots: ImageData[] = [];
  await renderFrames({ doc, ...out, artboard, density: 1, background: 'black', frames, signal: signal(), onFrame: c => void shots.push(c.getContext('2d')!.getImageData(0, 0, out.width, out.height)) });
  return shots;
}

async function sha(data: BufferSource): Promise<string> {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))].map(b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * A hash of one export of the fixture: a GIF's bytes, a video's decoded frames (its container carries
 * a creation time, so its bytes differ on every run although its frames do not), or an SVG's text.
 * Frames 0–15 (GIF at 10 fps, video at 30 fps), at the golden size.
 */
async function exportHash(doc: DocumentState, format: (typeof FORMATS)[number]): Promise<string> {
  if (!drawsSomething(doc)) return 'nothing to export';
  const artboard = artboardOf(doc);
  if (format === 'svg') {
    try {
      const { svg } = await renderSvg({ doc, write, width: artboard.width, height: artboard.height, background: 'black', frame: 0, signal: signal() });
      return sha(new TextEncoder().encode(svg));
    } catch (e) {
      return `refused: ${(e as Error).message}`; // a PixiJS layer has no shapes to save
    }
  }
  const root = await navigator.storage.getDirectory();
  const handle = await root.getFileHandle(`golden.${format}`, { create: true });
  await runExport(renderFrames, doc, { format: format as ExportFormat, ...outputOf(artboard), artboard, density: 1, background: 'black', from: 0, to: 15, fps: format === 'gif' ? 10 : 30, quality: 'medium' }, { kind: 'file', handle }, signal(), () => {});
  const file = await handle.getFile();
  if (format === 'gif') return sha(await file.arrayBuffer());
  const { Input, BlobSource, ALL_FORMATS, CanvasSink } = await import('mediabunny');
  const track = (await new Input({ source: new BlobSource(file), formats: ALL_FORMATS }).getPrimaryVideoTrack())!;
  const frames: string[] = [];
  for await (const { canvas } of new CanvasSink(track, { poolSize: 0 }).canvases()) {
    const ctx = (canvas as OffscreenCanvas).getContext('2d', { willReadFrequently: true }) as OffscreenCanvasRenderingContext2D;
    frames.push(await sha(ctx.getImageData(0, 0, canvas.width, canvas.height).data));
  }
  return sha(new TextEncoder().encode(`${frames.length}:${frames.join(',')}`));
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

// ---- fixtures added in step 1.0 -------------------------------------------------------------------

const preset = (id: string) => {
  const p = PRESETS.find(x => x.id === id);
  if (!p) throw new Error(`Fixture writer: no preset ${id}`);
  return p;
};
const savedAt = '2026-12-21T00:00:00.000Z';
const fileOf = (doc: DocumentState, name: string): ProjectFile => ({ ...toProjectFile(doc, name, true), savedAt });

/** A node layer whose graph uses the Clipper nodes: a circle minus a turning star, then inset. */
function nodeClipper(): DocumentState {
  const doc = { ...emptyDocument(), layers: [layerFromPreset(NODE_PRESET, [], 4127)] };
  const graph: GraphDef = {
    nodes: [
      { id: 'disc', type: 'circle', x: 0, y: 0, values: { radius: 330 } },
      { id: 'star', type: 'star', x: 0, y: 200, values: { outer: 300, inner: 120, points: 7 } },
      { id: 'time', type: 'time', x: 0, y: 400, values: { speed: 20 } },
      { id: 'cut', type: 'boolean', x: 260, y: 100, values: { operation: 'difference' } },
      { id: 'inset', type: 'offset', x: 520, y: 100, values: { distance: -14, join: 'round' } },
      { id: 'out', type: 'output', x: 780, y: 100, values: {} },
    ],
    edges: [
      { id: 'e1', from: 'disc', fromPort: 'shapes', to: 'cut', toPort: 'a' },
      { id: 'e2', from: 'star', fromPort: 'shapes', to: 'cut', toPort: 'b' },
      { id: 'e3', from: 'time', fromPort: 'value', to: 'star', toPort: 'rotation' },
      { id: 'e4', from: 'cut', fromPort: 'shapes', to: 'inset', toPort: 'shapes' },
      { id: 'e5', from: 'inset', fromPort: 'shapes', to: 'out', toPort: 'shapes' },
    ],
  };
  return reduce(doc, { type: 'graph', id: doc.layers[0]!.id, graph });
}

/** Keys on every transform property (`@x`, `@y`, `@scale`, `@rotation`) plus a keyed parameter. */
function keyframesXy(): DocumentState {
  const l = layerFromPreset(preset('geo-subdivision'), [], 4127);
  const key = (id: string, frame: number, value: number, ease: 'linear' | 'smooth' | 'hold') => ({ id, frame, value, ease });
  return {
    ...emptyDocument(),
    layers: [l],
    tracks: [
      { layerId: l.id, param: '@x', keys: [key('x0', 0, -200, 'smooth'), key('x1', 119, 200, 'smooth')] },
      { layerId: l.id, param: '@y', keys: [key('y0', 0, 120, 'linear'), key('y1', 60, -120, 'hold')] },
      { layerId: l.id, param: '@scale', keys: [key('s0', 0, 0.5, 'linear'), key('s1', 119, 0.9, 'linear')] },
      { layerId: l.id, param: '@rotation', keys: [key('r0', 30, 0, 'smooth'), key('r1', 90, 30, 'smooth')] },
      { layerId: l.id, param: 'gutter', keys: [key('g0', 0, 0, 'linear'), key('g1', 119, 24, 'linear')] },
    ],
  };
}

/** Phase 0's palette Param (a palette from a lazy library, not the default) and a More Param. */
async function paletteMore(): Promise<DocumentState> {
  const wada = await loadLibrary('wada');
  const flow = layerFromPreset(preset('geo-flow-lines'), [], 4127);
  const joy = layerFromPreset(preset('geo-joy'), [flow], 4128);
  return {
    ...emptyDocument(),
    layers: [
      { ...flow, values: { ...flow.values, palette: wada[100]!, margin: 0.14 } },
      { ...joy, opacity: 0.85, blend: 'screen', values: { ...joy.values, margin: 0.18 } },
    ],
  };
}

/**
 * A file from before groups and add-on libraries, with every optional field missing: no `groups`
 * (one layer still names a group), no `libraries`, `transform`, `mask`, `blend`, `opacity`, `p5`,
 * `visible` or `locked`, no seed on the second layer, and no artboard or loop.
 */
async function legacyMissingFields(): Promise<ProjectFile> {
  const grid = (JSON.parse(await commands.readFile(`${DIR}/preset-noise-grid.json`)) as ProjectFile).layers[0]!;
  const waves = (JSON.parse(await commands.readFile(`${DIR}/preset-canvas-waves.json`)) as ProjectFile).layers[0]!;
  const strip = ({ id, name, runtime, code, seed, values }: ProjectFile['layers'][number]) => ({ id, name, runtime, code, seed, values });
  const { seed: _seed, ...wavesNoSeed } = strip(waves);
  return { format: 'gen-art-canvas', version: 1, name: 'legacy-missing-fields', savedAt, duration: 600, layers: [strip(grid), { ...wavesNoSeed, group: 'old-group' }], tracks: [] } as unknown as ProjectFile;
}

/** A folder save whose second layer's code file is missing. */
async function folderMissingCode(): Promise<{ project: ProjectFile; files: Record<string, string> }> {
  const grid = (JSON.parse(await commands.readFile(`${DIR}/preset-noise-grid.json`)) as ProjectFile).layers[0]!;
  const rings = (JSON.parse(await commands.readFile(`${DIR}/preset-geo-offset-rings.json`)) as ProjectFile).layers[0]!;
  const { code: gridCode, ...gridRest } = grid;
  const { code: _ringsCode, ...ringsRest } = rings;
  const project = { format: 'gen-art-canvas', version: 1, name: 'folder-missing-code', savedAt, duration: 600, loop: true, artboard: 'auto', layers: [{ ...gridRest, file: 'sketches/grid.js' }, { ...ringsRest, name: 'Rings', file: 'sketches/rings-missing.js' }], tracks: [] } as unknown as ProjectFile;
  return { project, files: { 'sketches/grid.js': gridCode! } };
}

/** Writes a fixture added in 1.0 if it is not there yet; returns its name. */
async function addFixture(name: string): Promise<string> {
  if (isFolder(name)) {
    if (await exists(`${DIR}/${name}/project.json`)) return name;
    const { project, files } = await folderMissingCode();
    await commands.writeFile(`${DIR}/${name}/project.json`, `${JSON.stringify(project, null, 2)}\n`);
    for (const [path, code] of Object.entries(files)) await commands.writeFile(`${DIR}/${name}/${path}`, code);
    return name;
  }
  if (await exists(`${DIR}/${name}.json`)) return name;
  const file = name === 'composite-node-clipper' ? fileOf(nodeClipper(), name) : name === 'composite-keyframes-xy' ? fileOf(keyframesXy(), name) : name === 'composite-palette-more' ? fileOf(await paletteMore(), name) : await legacyMissingFields();
  await commands.writeFile(`${DIR}/${name}.json`, `${JSON.stringify(file, null, 2)}\n`);
  return name;
}
const ADDED = ['composite-node-clipper', 'composite-keyframes-xy', 'composite-palette-more', 'legacy-missing-fields', 'folder-missing-code'];

// ---- the tests ------------------------------------------------------------------------------------

if (UPDATE) {
  it('adds the missing fixtures, golden frames and export hashes (never rewrites one)', { timeout: 3_600_000 }, async () => {
    const index = JSON.parse(await commands.readFile(`${DIR}/index.json`)) as string[];
    for (const name of ADDED) if (!index.includes(await addFixture(name))) index.push(name);
    await commands.writeFile(`${DIR}/index.json`, `${JSON.stringify(index, null, 2)}\n`);
    const hashes = JSON.parse((await exists(`${DIR}/golden/exports.json`)) ? await commands.readFile(`${DIR}/golden/exports.json`) : '{}') as ExportHashes;
    for (const name of index) {
      const { file, readCode } = await readFixture(name);
      const { doc } = await fromProjectFile(file, readCode);
      const missing: number[] = [];
      for (const f of FRAMES) if (!(await exists(`${DIR}/golden/${name}.f${f}.png`))) missing.push(f);
      if (missing.length) {
        const shots = await render(doc, missing);
        for (let i = 0; i < missing.length; i++) await commands.writeFile(`${DIR}/golden/${name}.f${missing[i]}.png`, await toPngBase64(shots[i]!), 'base64');
      }
      hashes[name] ??= {};
      for (const format of FORMATS) hashes[name][format] ??= await exportHash(doc, format);
      await commands.writeFile(`${DIR}/golden/exports.json`, `${JSON.stringify(hashes, null, 2)}\n`);
    }
  });
} else {
  describe('old projects render exactly as before', async () => {
    const names = JSON.parse(await commands.readFile(`${DIR}/index.json`)) as string[];
    const approved = JSON.parse(await commands.readFile(`${DIR}/approved-differences.json`)) as Array<{ fixture: string; frame?: number; format?: string; reason: string; step: string }>;
    const hashes = JSON.parse(await commands.readFile(`${DIR}/golden/exports.json`)) as ExportHashes;
    it('has all 36 fixtures, each with every golden', () => {
      expect(names).toHaveLength(36);
      for (const name of names) expect(Object.keys(hashes[name] ?? {}).sort(), name).toEqual([...FORMATS].sort());
    });
    for (const name of names) {
      it(name, { timeout: 300_000 }, async () => {
        const { file, readCode } = await readFixture(name);
        const { doc, problems } = await fromProjectFile(file, readCode);
        expect(problems).toEqual(EXPECTED_PROBLEMS[name] ?? []);
        const frames = await render(doc);
        for (let i = 0; i < FRAMES.length; i++) {
          if (approved.some(a => a.fixture === name && a.frame === FRAMES[i])) continue;
          const golden = await fromPngBase64(await commands.readFile(`${DIR}/golden/${name}.f${FRAMES[i]}.png`, 'base64'));
          const now = frames[i]!;
          expect([now.width, now.height]).toEqual([golden.width, golden.height]);
          expect(pixelmatch(now.data, golden.data, undefined, now.width, now.height, { threshold: 0, includeAA: true }), `${name} frame ${FRAMES[i]}`).toBe(0);
        }
        for (const format of FORMATS) {
          if (approved.some(a => a.fixture === name && a.format === format)) continue;
          expect(await exportHash(doc, format), `${name} ${format}`).toBe(hashes[name]![format]);
        }
      });
    }
  });
}
