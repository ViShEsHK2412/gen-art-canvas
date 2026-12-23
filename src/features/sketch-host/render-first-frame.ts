import { libraryUrls } from '@/lib/libraries';
import type { LayerView as Layer } from '@/features/document/views';
import { RenderCancelled, RenderError } from '@/lib/render-types';
import { FPS } from '@/lib/sketch-types';
import { SketchHost } from './host';
import { guestUrl } from './host-pool';

/**
 * One layer's frame 0, as the bitmap its worker sent. Nothing reads its pixels on the page: preset
 * thumbnails hand it to a worker, because reading a sketch's picture here waits for the GPU.
 */
export function renderFirstFrame(layer: Layer, signal: AbortSignal): Promise<ImageBitmap> {
  return new Promise((resolve, reject) => {
    const host = new SketchHost({
      runtime: layer.runtime,
      code: layer.runnable,
      params: () => layer.values,
      seed: layer.seed,
      libraryUrl: guestUrl(layer),
      addonUrls: libraryUrls(layer.libraries, layer.runtime, layer.p5),
      frameMs: 1000 / FPS,
      density: 1,
      watchdogMs: 30_000,
      bootMs: 30_000,
    });
    const done = () => {
      offFrame();
      offStatus();
      signal.removeEventListener('abort', abort);
      host.dispose();
    };
    const abort = () => {
      done();
      reject(new RenderCancelled());
    };
    const offFrame = host.subscribe(bitmap => {
      done();
      resolve(bitmap);
    });
    const offStatus = host.subscribeStatus(() => {
      const s = host.getStatus();
      if (s.kind === 'hung' || s.kind === 'error') {
        done();
        reject(new RenderError(`${layer.name} could not draw its first frame.`));
      }
    });
    signal.addEventListener('abort', abort, { once: true });
    host.start();
  });
}
