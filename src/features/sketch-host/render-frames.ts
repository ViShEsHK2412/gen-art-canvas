import { resolveLegacyParams, resolveLegacyTransform } from '@/features/document/resolve';
import { isTransformKey } from '@/lib/transform';
import { libraryUrls } from '@/lib/libraries';
import { compose } from '@/lib/compose';
import type { Layer } from '@/lib/document';
import { RenderCancelled, RenderError, renderLayers, renderStack, type RenderOptions } from '@/lib/render-types';
import { FPS, type HostStatus } from '@/lib/sketch-types';
import { SketchHost } from './host';
import { guestUrl } from './host-pool';

function describe(status: HostStatus, name: string): string {
  if (status.kind === 'hung') return `${name} stopped responding during ${status.phase === 'setup' ? 'setup' : 'drawing'} (over ${Math.round(status.afterMs / 1000)} s for one step).`;
  if (status.kind === 'error') return `${name} failed: ${status.message}${status.line ? ` (line ${status.line})` : ''}`;
  return `${name} could not run.`;
}

interface Running {
  layer: Layer;
  host: SketchHost;
  bitmap: ImageBitmap | null;
  /** Settles when the next picture arrives or the sketch fails. */
  next: { resolve: () => void; reject: (e: Error) => void } | null;
  off: () => void;
}

/**
 * Renders frames for export with fresh copies of each layer's sketch, separate from the preview.
 * Every layer steps on the same fixed clock with the same seed, so frame N is the frame the preview
 * shows at N, whatever size or frame rate is exported.
 */
export async function renderFrames(opts: RenderOptions): Promise<void> {
  const { doc, width, height, density, background, frames, signal } = opts;
  const layers = renderLayers(doc);
  const stack = renderStack(doc);
  if (!stack.length) throw new RenderError('Nothing to export: every layer is hidden or has no code that runs.');
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new RenderError(`This browser could not make a ${width} × ${height} canvas. Try a smaller size.`);
  const running: Running[] = [];

  const waitNext = (r: Running) =>
    new Promise<void>((resolve, reject) => {
      r.next = { resolve, reject };
    });

  const abort = () => {
    for (const r of running) r.next?.reject(new RenderCancelled());
  };
  signal.addEventListener('abort', abort);

  try {
    for (const layer of layers) {
      const tracks = doc.tracks.filter(t => t.layerId === layer.id && t.keys.length > 0 && !isTransformKey(t.param));
      const host = new SketchHost({
        runtime: layer.runtime,
        code: layer.runnable,
        params: () => layer.values,
        seed: layer.seed,
        libraryUrl: guestUrl(layer),
        addonUrls: libraryUrls(layer.libraries, layer.runtime, layer.p5),
        frameMs: 1000 / FPS,
        density,
        // Rendering is not live, so a slow frame is allowed far longer than in the preview.
        watchdogMs: 30_000,
        bootMs: 30_000,
        paramsAt: tracks.length ? f => resolveLegacyParams(layer.params, layer.values, tracks, f) : undefined,
      });
      const r: Running = { layer, host, bitmap: null, next: null, off: () => {} };
      const offFrame = host.subscribe(bitmap => {
        r.bitmap?.close();
        r.bitmap = bitmap;
        const n = r.next;
        r.next = null;
        n?.resolve();
      });
      const offStatus = host.subscribeStatus(() => {
        const s = host.getStatus();
        if (s.kind === 'hung' || s.kind === 'error') {
          const n = r.next;
          r.next = null;
          n?.reject(new RenderError(describe(s, layer.name)));
        }
      });
      r.off = () => {
        offFrame();
        offStatus();
      };
      running.push(r);
    }
    // Start every sketch; each sends its frame 0 picture when setup has run.
    await Promise.all(
      running.map(r => {
        const p = waitNext(r);
        r.host.start();
        return p;
      }),
    );
    for (let i = 0; i < frames.length; i++) {
      if (signal.aborted) throw new RenderCancelled();
      const target = frames[i]!;
      await Promise.all(
        running.map(r => {
          if (r.host.frame >= target) return undefined;
          const p = waitNext(r);
          r.host.advanceTo(target, target - r.host.frame);
          return p;
        }),
      );
      const byId = new Map(running.map(r => [r.layer.id, r]));
      const at = (l: Layer) => resolveLegacyTransform(l.transform, doc.tracks.filter(t => t.layerId === l.id), target);
      compose(
        ctx,
        stack.map(s => ({
          bitmap: byId.get(s.layer.id)!.bitmap!,
          opacity: s.opacity,
          blend: s.layer.blend,
          transform: at(s.layer),
          mask: s.mask ? { bitmap: byId.get(s.mask.layer.id)!.bitmap!, transform: at(s.mask.layer), inverted: s.mask.inverted } : null,
        })),
        background,
        opts.artboard,
      );
      await opts.onFrame(canvas, i);
    }
  } finally {
    signal.removeEventListener('abort', abort);
    for (const r of running) {
      r.off();
      r.host.dispose();
      r.bitmap?.close();
    }
  }
}
