// Crisp replay and preview quality (1.16). When the canvas is paused and the zoom has rested 150 ms,
// each sketch layer shown more than 1.25 screen pixels per canvas pixel is run again, on a cold worker,
// at a density that gives about one picture pixel per screen pixel: art is sharp again at any zoom.
// Draft quality runs the preview at half density (exports never change).

/** The zoom rests this long before a crisp replay starts. */
export const CRISP_AFTER_MS = 150;
/** A crisp picture is at most this many pixels: 16 MP (a 4K layer stays at 1×, a 1080² one reaches 3×). */
export const CRISP_MAX_PIXELS = 16e6;
/** Above this many screen pixels per canvas pixel, a layer is replayed crisp. */
export const CRISP_FROM = 1.25;

/**
 * The density to replay a w × h layer at, for zoom `k` on a `dpr` screen: ceil(k × dpr) from 1 to 4,
 * lowered until the picture is within 16 MP. 1 means no crisp replay is needed.
 */
export function crispDensity(k: number, dpr: number, w: number, h: number): number {
  const want = k * dpr;
  if (!(want > CRISP_FROM) || w <= 0 || h <= 0) return 1;
  let d = Math.min(4, Math.ceil(want));
  while (d > 1 && w * h * d * d > CRISP_MAX_PIXELS) d--;
  return d;
}

export type Quality = 'full' | 'draft';

/** The preview's density for a quality: Draft halves the backing size. */
export const previewDensity = (q: Quality) => (q === 'draft' ? 0.5 : 1);

const QUALITY_KEY = 'gac:preview-quality';

function savedQuality(): Quality {
  try {
    return globalThis.localStorage?.getItem(QUALITY_KEY) === 'draft' ? 'draft' : 'full';
  } catch {
    return 'full';
  }
}

/** The preview quality, a View menu setting saved on this computer (not part of any project). */
export const quality = (() => {
  let value = savedQuality();
  const listeners = new Set<() => void>();
  return {
    get: (): Quality => value,
    set(q: Quality) {
      if (q === value) return;
      value = q;
      try {
        globalThis.localStorage?.setItem(QUALITY_KEY, q);
      } catch {
        // Private mode: the setting lasts for this session.
      }
      for (const fn of listeners) fn();
    },
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => void listeners.delete(fn);
    },
  };
})();
