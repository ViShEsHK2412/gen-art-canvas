// The display (1.15): what the canvas shows in three layers. Settled art (sketch pictures and vector
// runs, interleaved in document order), live objects (drawn from geometry each pointer frame while a
// gesture holds them) and the overlay (handles, in screen space). This module holds the facts the
// evaluator requests need: the canvas size in CSS pixels and which objects are live.
import type { Container } from 'pixi.js';
import type { CameraState } from './camera';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

type Listener = () => void;

/** A sketch layer's quarter-resolution alpha, placed in world space, for hit testing (2.6). */
export interface AlphaMask {
  id: string;
  alpha: Uint8Array;
  w: number;
  h: number;
  /** World point → mask pixel: [a, b, c, d, tx, ty]. */
  toMask: readonly [number, number, number, number, number, number];
  /** Mask pixels per world unit. */
  scale: number;
}

let viewport = { w: 0, h: 0 };
const masks = new Map<string, AlphaMask>();
let live: readonly string[] = [];
const listeners = new Set<Listener>();
const changed = () => {
  for (const fn of listeners) fn();
};

export const display = {
  /** Tools (Phase 2 on) call only this: the ids go into the next request's `live` list and the live layer. `[]` settles them again. */
  setLive(ids: readonly string[]): void {
    if (ids.length === live.length && ids.every((id, i) => id === live[i])) return;
    live = [...ids];
    changed();
  },
  get live(): readonly string[] {
    return live;
  },
  /** The canvas element's size, CSS pixels; the viewport reports it when it resizes. */
  setViewport(w: number, h: number): void {
    if (w === viewport.w && h === viewport.h) return;
    viewport = { w, h };
    changed();
  },
  get viewport(): { w: number; h: number } {
    return viewport;
  },
  /** The viewport keeps each sketch layer's mask current: after a settled picture, and every 250 ms while playing. */
  setMask(id: string, mask: AlphaMask | null): void {
    if (mask) masks.set(id, mask);
    else masks.delete(id);
  },
  mask(id: string): AlphaMask | undefined {
    return masks.get(id);
  },
  subscribe(fn: Listener): () => void {
    listeners.add(fn);
    return () => void listeners.delete(fn);
  },
};

/** The world rect on screen for a camera over a canvas of `w` × `h` CSS pixels. */
export function visibleRect(t: CameraState, w: number, h: number): Rect {
  return { x: -t.x / t.k, y: -t.y / t.k, w: w / t.k, h: h / t.k };
}

/**
 * The camera's container: the layers, checkerboard and artboard sit in it in artboard units, and the
 * camera moves and scales it. Not a render group: made one (2.5), the board's screen-space mask and the
 * snapshot split drew in the wrong place (e2e display and snapshots), because a render group's children
 * are placed by its GPU transform while those masks are laid out in screen space. The overlay is the
 * render group (overlay.ts).
 */
export function createCameraWorld(pixi: { Container: typeof Container }): Container {
  return new pixi.Container({ label: 'camera' });
}
