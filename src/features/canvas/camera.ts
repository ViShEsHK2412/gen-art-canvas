/**
 * The canvas camera: screen = world × k + (x, y), where world units are artboard pixels. It lives
 * outside React state, so panning and zooming never re-render the editor; whatever draws subscribes.
 */
export interface CameraState {
  x: number;
  y: number;
  k: number;
}

export const MIN_K = 0.01;
export const MAX_K = 64;

/** Zoom presets in percent: the steps Ctrl+wheel (mouse), Ctrl+= and Ctrl+− move between. */
export const PRESETS_PCT = [1, 2, 3, 5, 6.25, 8.33, 12.5, 16.7, 25, 33.3, 50, 66.7, 100, 150, 200, 300, 400, 600, 800, 1200, 1600, 2400, 3200, 4800, 6400] as const;

export const clampK = (k: number) => Math.min(MAX_K, Math.max(MIN_K, k));

/** Zoom to k2 keeping the screen point (px, py) over the same world point. */
export function zoomAt(t: CameraState, k2: number, px: number, py: number): CameraState {
  const k = clampK(k2);
  const wx = (px - t.x) / t.k;
  const wy = (py - t.y) / t.k;
  return { k, x: px - wx * k, y: py - wy * k };
}

/** The next preset above (dir 1) or below (dir −1) the current zoom, clamped at 1% and 6400%. */
export function nextPreset(k: number, dir: 1 | -1): number {
  const pct = k * 100;
  // A small tolerance, so 100.0001% steps to 150% rather than to 100%.
  const eps = 1e-6 * pct;
  if (dir > 0) return (PRESETS_PCT.find(p => p > pct + eps) ?? PRESETS_PCT.at(-1)!) / 100;
  return ([...PRESETS_PCT].reverse().find(p => p < pct - eps) ?? PRESETS_PCT[0]) / 100;
}

/** The camera that shows `rect` (world units) centred in a viewport, with `pad` screen px around it. */
export function fit(rect: { x: number; y: number; width: number; height: number }, viewport: { width: number; height: number }, pad: number, maxK = MAX_K): CameraState {
  const k = clampK(Math.min(maxK, (viewport.width - pad * 2) / Math.max(1e-9, rect.width), (viewport.height - pad * 2) / Math.max(1e-9, rect.height)));
  return { k, x: viewport.width / 2 - (rect.x + rect.width / 2) * k, y: viewport.height / 2 - (rect.y + rect.height / 2) * k };
}

/** The camera at zoom k with `rect` centred; whole-pixel offsets at 100%, so pixels land exactly. */
export function centredAt(rect: { x: number; y: number; width: number; height: number }, viewport: { width: number; height: number }, k: number): CameraState {
  const c = { k: clampK(k), x: viewport.width / 2 - (rect.x + rect.width / 2) * k, y: viewport.height / 2 - (rect.y + rect.height / 2) * k };
  return Number.isInteger(k) ? { ...c, x: Math.round(c.x), y: Math.round(c.y) } : c;
}

export const toWorld = (t: CameraState, sx: number, sy: number): [number, number] => [(sx - t.x) / t.k, (sy - t.y) / t.k];
export const toScreen = (t: CameraState, wx: number, wy: number): [number, number] => [wx * t.k + t.x, wy * t.k + t.y];

export interface Camera {
  get(): CameraState;
  set(t: CameraState): void;
  /** Called at most once per display frame with the latest camera. */
  subscribe(fn: (t: CameraState) => void): () => void;
  /** Whether a camera has been set yet (restored or fitted). */
  readonly placed: boolean;
}

export function createCamera(initial?: CameraState): Camera {
  let state: CameraState = initial ?? { x: 0, y: 0, k: 1 };
  let placed = !!initial;
  let raf = 0;
  const listeners = new Set<(t: CameraState) => void>();
  const flush = () => {
    raf = 0;
    for (const fn of listeners) fn(state);
  };
  return {
    get: () => state,
    set(t) {
      if (!Number.isFinite(t.x) || !Number.isFinite(t.y) || !Number.isFinite(t.k)) return;
      const next = { x: t.x, y: t.y, k: clampK(t.k) };
      placed = true;
      if (next.x === state.x && next.y === state.y && next.k === state.k) return;
      state = next;
      if (!raf) raf = requestAnimationFrame(flush);
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    get placed() {
      return placed;
    },
  };
}
