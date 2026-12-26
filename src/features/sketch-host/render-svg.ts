import { layerParamsAt, layerTransformAt, paramsAnimated } from '@/features/document/views';
import { isTransformKey } from '@/lib/transform';
import { libraryUrls } from '@/lib/libraries';
import { RenderCancelled, RenderError, renderLayers, renderStack, type RenderSvg } from '@/lib/render-types';
import { placement } from '@/lib/transform';
import { FPS, type HostStatus } from '@/lib/sketch-types';
import { SketchHost } from './host';
import { guestUrl } from './host-pool';

const CSS_BLEND = { normal: '', add: 'plus-lighter', screen: 'screen', multiply: 'multiply', overlay: 'overlay', difference: 'difference', lighten: 'lighten', darken: 'darken', 'color-dodge': 'color-dodge', 'color-burn': 'color-burn', 'hard-light': 'hard-light', 'soft-light': 'soft-light', exclusion: 'exclusion' } as const;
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

/**
 * Records the artboard at one frame as an SVG. Each visible layer runs again from frame 0 with its
 * drawing recorded, then is placed the way the viewport places it (fitted and centred), with its
 * opacity and blend mode. PixiJS layers draw with WebGL and have no vector form.
 */
export const renderSvg: RenderSvg = async ({ doc, width, height, background, frame, signal }) => {
  const layers = renderLayers(doc);
  if (!layers.length) throw new RenderError('Nothing to export: every layer is hidden or has no code that runs.');
  const pixi = layers.filter(l => l.runtime === 'pixi');
  if (pixi.length) throw new RenderError(`${pixi.map(l => l.name).join(', ')} ${pixi.length === 1 ? 'is a PixiJS layer' : 'are PixiJS layers'}, drawn with WebGL, so there are no shapes to save. Hide ${pixi.length === 1 ? 'it' : 'them'} to export the rest.`);
  const groups: string[] = [];
  const notes: string[] = [];
  let shapes = 0;
  /** Each recorded layer: its drawing (inner SVG markup) and its own size. */
  const recorded = new Map<string, { body: string; w: number; h: number }>();
  for (const layer of layers) {
    if (signal.aborted) throw new RenderCancelled();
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
        notes.push(`${layer.name}: left out, ${r.notes.join(', ')}`);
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
  const esc = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
  const place = (l: (typeof layers)[number]) => {
    const r = recorded.get(l.id)!;
    const m = placement(r.w, r.h, width, height, layerTransformAt(l, frame, doc.tracks));
    return `<g transform="matrix(${m.map(v => +v.toFixed(6)).join(' ')})">${r.body}</g>`;
  };
  const defs: string[] = [];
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
    groups.push(`<g id="${layer.id}" data-name="${esc(layer.name)}"${attrs}>${place(layer)}</g>`);
  }
  if (!groups.length) throw new RenderError(`Nothing could be saved as shapes. ${notes.join('. ')}.`);
  const bg = background === 'black' ? `<rect width="${width}" height="${height}" fill="#000"/>` : '';
  const svg = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"${groups.length > 1 || bg ? ' style="isolation:isolate"' : ''}>\n<!-- Frame ${frame}, recorded by gen-art-canvas. -->\n${defs.length ? `<defs>${defs.join('')}</defs>\n` : ''}${bg}${groups.join('\n')}\n</svg>\n`;
  return { svg, shapes, notes };
};
