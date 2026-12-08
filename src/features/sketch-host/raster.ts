/**
 * Where a sketch's 2D canvas draws: on the GPU (fast where Chrome uses Skia Graphite, 10–25× faster
 * than software for line-heavy sketches) or in software. Frames are identical within one mode, so the
 * preview and an export use the same mode; the modes differ from each other by a few pixel values.
 *
 * Some GPU paths (older Chrome, Graphite off) stroke slower than software, so a probe at startup
 * times both in a throwaway worker and keeps the faster. Sketches that read pixels back
 * (loadPixels, get, getImageData) stay in software: a GPU readback every frame costs more than it saves.
 */
export type Raster = 'gpu' | 'cpu';

let preferred: Raster = 'gpu';
const listeners = new Set<() => void>();

const READS_PIXELS = /\b(loadPixels|getImageData|pixels\s*\[)|\bget\s*\(\s*[^)]/;

/** The mode for a layer's code. */
export function rasterFor(code: string): Raster {
  return READS_PIXELS.test(code) ? 'cpu' : preferred;
}

export const preferredRaster = () => preferred;

/** Called when the probe changes the preferred mode, so running layers can restart in it. */
export function onRasterChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

const PROBE = `
onmessage = async () => {
  const time = async willReadFrequently => {
    const c = new OffscreenCanvas(1080, 1080);
    const x = c.getContext('2d', { willReadFrequently });
    const t0 = performance.now();
    for (let f = 0; f < 6; f++) {
      x.fillStyle = '#070707'; x.fillRect(0, 0, 1080, 1080);
      x.strokeStyle = '#f5f5f5'; x.lineWidth = 1.5;
      for (let i = 0; i < 60; i++) {
        x.globalAlpha = 0.25 + i / 80; x.beginPath();
        for (let px = 0; px <= 1080; px += 6) x.lineTo(px, 540 + Math.sin(px * 0.04 + i + f) * 260);
        x.stroke();
      }
      (await createImageBitmap(c)).close();
    }
    return performance.now() - t0;
  };
  await time(false); // warm up the GPU path
  postMessage({ gpu: await time(false), cpu: await time(true) });
};`;

let probed = false;
/** Times both modes once, off the main thread. GPU stays unless software is clearly faster. */
export function probeRaster(): void {
  if (probed || typeof Worker === 'undefined') return;
  probed = true;
  const url = URL.createObjectURL(new Blob([PROBE], { type: 'text/javascript' }));
  const w = new Worker(url);
  const done = () => {
    w.terminate();
    URL.revokeObjectURL(url);
  };
  w.onmessage = (e: MessageEvent<{ gpu: number; cpu: number }>) => {
    done();
    const next: Raster = e.data.gpu > e.data.cpu * 0.8 ? 'cpu' : 'gpu';
    if (next === preferred) return;
    preferred = next;
    for (const fn of listeners) fn();
  };
  w.onerror = done;
}
