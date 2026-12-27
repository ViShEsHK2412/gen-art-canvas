import { fromLegacy } from '@/features/document/migrate';
import { emptyDocument } from '@/lib/document';
import { layerParamsAt, layerTransformAt, paramsAnimated, sourceDocument } from '@/features/document/views';
import { isTransformKey } from '@/lib/transform';
import { libraryUrls } from '@/lib/libraries';
import { CSS_BLEND } from '@/lib/compose';
import { RenderCancelled, RenderError, renderLayers, renderStack, type RenderDocument, type SvgRender, type SvgRenderOptions, type WriteSvgDocument } from '@/lib/render-types';
import { placement } from '@/lib/transform';
import { FPS, type HostStatus } from '@/lib/sketch-types';
import { SketchHost } from './host';
import { renderFrames } from './render-frames';
import { guestUrl } from './host-pool';

/** Shapes in recorded SVG: each subpath (an M in path data) and each text run. */
const countShapes = (svg: string) => {
  let n = (svg.match(/<text /g) ?? []).length;
  for (const [, d] of svg.matchAll(/ d="([^"]*)"/g)) n += (d!.match(/M/g) ?? []).length;
  return n;
};

/** Steps a fresh, recording copy of one layer to `frame` and returns its drawing as SVG. */
function recordLayer(host: SketchHost, name: string, frame: number, signal: AbortSignal): Promise<{ svg: string | null; notes: string[]; truncated: boolean }> {
  return new Promise((resolve, reject) => {
    const done = () => {
      offFrame();
      offStatus();
      signal.removeEventListener('abort', cancel);
    };
    const cancel = () => {
      done();
      reject(new RenderCancelled());
    };
    signal.addEventListener('abort', cancel);
    const offStatus = host.subscribeStatus(() => {
      const s: HostStatus = host.getStatus();
      if (s.kind !== 'hung' && s.kind !== 'error') return;
      done();
      reject(new RenderError(s.kind === 'hung' ? `${name} stopped responding (over ${Math.round(s.afterMs / 1000)} s for one step).` : `${name} failed: ${s.message}${s.line ? ` (line ${s.line})` : ''}`));
    });
    const step = () => {
      if (host.frame < frame) return host.advanceTo(frame, 600);
      done();
      void host.svg().then(resolve);
    };
    const offFrame = host.subscribe(bitmap => {
      bitmap.close();
      step();
    });
    host.start();
  });
}

/** A layer picture as a PNG data URL. */
async function pngUrl(bitmap: ImageBitmap): Promise<string> {
  const c = new OffscreenCanvas(bitmap.width, bitmap.height);
  c.getContext('2d')!.drawImage(bitmap, 0, 0);
  const bytes = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:image/png;base64,${btoa(bin)}`;
}

/** The pictures of `ids` at `frame`, one artboard pixel per unit (D-2h: sketches with no vectors). */
async function rasterize(doc: RenderDocument, ids: readonly string[], width: number, height: number, frame: number, signal: AbortSignal): Promise<Map<string, { body: string; w: number; h: number }>> {
  const out = new Map<string, { body: string; w: number; h: number }>();
  const only = new Set(ids);
  await renderFrames({
    doc: { ...doc, layers: doc.layers.filter(l => only.has(l.id)) },
    width,
    height,
    artboard: { width, height },
    density: 1,
    background: 'transparent',
    frames: [frame],
    signal,
    onLayers: async (items, _i, layerIds) => {
      for (let k = 0; k < items.length; k++) {
        const { bitmap, mask } = items[k]!;
        mask?.bitmap.close();
        const id = layerIds[k]!;
        if (only.has(id) && !out.has(id)) out.set(id, { body: `<image width="${bitmap.width}" height="${bitmap.height}" href="${await pngUrl(bitmap)}"/>`, w: bitmap.width, h: bitmap.height });
        bitmap.close();
      }
    },
  });
  return out;
}

/**
 * Writes the artboard at one frame as an SVG (2.18). Each visible sketch layer runs again from frame 0
 * with its drawing recorded and is placed the way the viewport places it, with its opacity, blend and
 * mask; one with nothing to record (a PixiJS layer, or drawing the recorder cannot follow) is written
 * as a picture instead (D-2h). Shapes, and the order of everything, come from the document writer.
 */
export const renderSvg = async ({ doc, write, width, height, background, frame, signal }: SvgRenderOptions & { write: WriteSvgDocument }): Promise<SvgRender> => {
  // A view from the store carries its v2 document; a bare v1 document (old tests, golden fixtures) is migrated.
  const v2 = sourceDocument(doc) ?? fromLegacy({ ...emptyDocument(), ...doc }, 'Untitled').doc;
  const layers = renderLayers(doc);
  if (!layers.length && !Object.values(v2.objects).some(o => o.kind === 'shape' && o.visible)) throw new RenderError('Nothing to export: every layer is hidden or has no code that runs.');
  const notes: string[] = [];
  let shapes = 0;
  /** Each layer's drawing (inner SVG markup) and its own size. */
  const recorded = new Map<string, { body: string; w: number; h: number }>();
  const pictures: string[] = [];
  for (const layer of layers) {
    if (signal.aborted) throw new RenderCancelled();
    if (layer.runtime === 'pixi') {
      pictures.push(layer.id);
      continue;
    }
    const tracks = doc.tracks.filter(t => t.layerId === layer.id && t.keys.length > 0 && !isTransformKey(t.param));
    const host = new SketchHost({
      runtime: layer.runtime,
      code: layer.runnable,
      params: () => layer.values,
      seed: layer.seed,
      libraryUrl: guestUrl(layer),
      addonUrls: libraryUrls(layer.libraries, layer.runtime, layer.p5),
      frameMs: 1000 / FPS,
      watchdogMs: 30_000,
      bootMs: 30_000,
      record: true,
      paramsAt: paramsAnimated(layer, tracks) ? f => layerParamsAt(layer, f, tracks) : undefined,
    });
    try {
      const r = await recordLayer(host, layer.name, frame, signal);
      if (!r.svg) {
        pictures.push(layer.id);
        continue;
      }
      if (r.truncated) notes.push(`${layer.name}: stopped at 400,000 shapes, so later shapes are missing`);
      if (r.notes.length) notes.push(`${layer.name}: ${r.notes.join(', ')} could not be saved as vectors`);
      shapes += countShapes(r.svg);
      // The layer's own <svg> keeps its viewBox at its own size; the group around it places it.
      const box = /^<svg [^>]*viewBox="([^"]*)"/.exec(r.svg)?.[1] ?? `0 0 ${width} ${height}`;
      const [, , w = width, h = height] = box.split(/[s,]+/).map(Number);
      const body = r.svg.replace(/^<svg [^>]*>/, `<svg width="${w}" height="${h}" viewBox="${box}" overflow="hidden">`);
      recorded.set(layer.id, { body, w, h });
    } finally {
      host.dispose();
    }
  }
  if (pictures.length) {
    for (const [id, p] of await rasterize(doc, pictures, width, height, frame, signal)) recorded.set(id, p);
    notes.push(`${pictures.length} sketch ${pictures.length === 1 ? 'layer' : 'layers'} exported as ${pictures.length === 1 ? 'an image' : 'images'}`);
  }
  const place = (l: (typeof layers)[number]) => {
    const r = recorded.get(l.id)!;
    const m = placement(r.w, r.h, width, height, layerTransformAt(l, frame, doc.tracks));
    return `<g transform="matrix(${m.map(v => +v.toFixed(6)).join(' ')})">${r.body}</g>`;
  };
  const defs: string[] = [];
  const sketches: Record<string, string> = {};
  for (const item of renderStack(doc)) {
    const layer = item.layer;
    if (!recorded.has(layer.id)) continue;
    const blend = CSS_BLEND[layer.blend];
    let maskAttr = '';
    if (item.mask && recorded.has(item.mask.layer.id)) {
      const id = `mask-${layer.id}`;
      // White shows, black hides (luminance). Inverted: white everywhere, the mask drawn inverted on top.
      const inner = item.mask.inverted
        ? `<rect width="${width}" height="${height}" fill="#fff"/><g filter="url(#invert)">${place(item.mask.layer)}</g>`
        : place(item.mask.layer);
      if (item.mask.inverted && !defs.some(d => d.startsWith('<filter id="invert"'))) defs.push('<filter id="invert" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="-1 0 0 0 1 0 -1 0 0 1 0 0 -1 0 1 0 0 0 1 0"/></filter>');
      defs.push(`<mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="${width}" height="${height}">${inner}</mask>`);
      maskAttr = ` mask="url(#${id})"`;
    } else if (item.mask) notes.push(`${layer.name}: its mask could not be saved as shapes, so it is unmasked`);
    const attrs = `${item.opacity < 1 ? ` opacity="${+item.opacity.toFixed(4)}"` : ''}${blend ? ` style="mix-blend-mode:${blend}"` : ''}${maskAttr}`;
    sketches[layer.id] = `<g${attrs}>${place(layer)}</g>`;
  }
  try {
    const r = await write({ doc: v2, frame, width, height, background, sketches, defs }, signal);
    return { svg: r.svg, shapes: shapes + r.elements, notes: [...notes, ...r.notes] };
  } catch (err) {
    if (signal.aborted) throw new RenderCancelled();
    throw new RenderError(`The SVG could not be written: ${err instanceof Error ? err.message : String(err)}`);
  }
};
