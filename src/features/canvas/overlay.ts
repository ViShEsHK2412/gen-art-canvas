// The overlay (1.15): a second render group in screen space, above the camera's world, drawing the
// transform handles from `handles.ts` with every line on device pixels. Axis-aligned lines are filled
// rectangles exactly one device pixel thick (nothing for antialiasing to smear); turned lines use Pixi's
// `pixelLine` strokes, which are one device pixel at any scale.
import type { Container as PixiContainer, Graphics as PixiGraphics } from 'pixi.js';
import { CROSS, type HandleLayout } from './handles';

export { cssColor } from './css-color';

interface PixiParts {
  Container: typeof PixiContainer;
  Graphics: typeof PixiGraphics;
}

export interface OverlayColors {
  ink: string;
  fill: string;
}

const AXIS = 1e-6;


/** A line one device pixel thick from a to b (snapped points: whole device pixels plus half). */
export function line(g: PixiGraphics, a: readonly [number, number], b: readonly [number, number], dpr: number, color: string, alpha = 1): void {
  const px = 1 / dpr;
  if (Math.abs(a[1] - b[1]) < AXIS) {
    g.rect(Math.min(a[0], b[0]) - px / 2, a[1] - px / 2, Math.abs(b[0] - a[0]) + px, px).fill({ color, alpha });
  } else if (Math.abs(a[0] - b[0]) < AXIS) {
    g.rect(a[0] - px / 2, Math.min(a[1], b[1]) - px / 2, px, Math.abs(b[1] - a[1]) + px).fill({ color, alpha });
  } else {
    g.moveTo(a[0], a[1]).lineTo(b[0], b[1]).stroke({ color, alpha, width: 1, pixelLine: true });
  }
}

/** A square's outline, one device pixel inside its edge, over its fill. */
function square(g: PixiGraphics, x: number, y: number, size: number, dpr: number, c: OverlayColors): void {
  const px = 1 / dpr;
  g.rect(x, y, size, size).fill(c.fill);
  g.rect(x, y, size, px).fill(c.ink);
  g.rect(x, y + size - px, size, px).fill(c.ink);
  g.rect(x, y, px, size).fill(c.ink);
  g.rect(x + size - px, y, px, size).fill(c.ink);
}

/** Draws the handles into `g` (cleared first). Locked: the box alone, dashed, no handles. */
export function drawHandles(g: PixiGraphics, l: HandleLayout, c: OverlayColors): void {
  g.clear();
  const { dpr } = l;
  const box = l.box;
  for (let i = 0; i < box.length; i++) {
    const a = box[i]!, b = box[(i + 1) % box.length]!;
    if (l.locked) dashed(g, a, b, dpr, c.ink);
    else line(g, a, b, dpr, c.ink);
  }
  if (l.locked) return;
  line(g, l.stem.from, l.stem.to, dpr, c.ink);
  g.circle(l.knob.x, l.knob.y, l.knob.r).fill(c.fill).stroke({ color: c.ink, width: 1, pixelLine: true });
  for (const s of l.corners) square(g, s.x, s.y, s.size, dpr, c);
  const [ax, ay] = l.anchor;
  line(g, [ax - CROSS, ay], [ax + CROSS, ay], dpr, c.ink, 0.6);
  line(g, [ax, ay - CROSS], [ax, ay + CROSS], dpr, c.ink, 0.6);
}

/** 3 px on, 3 px off, as the SVG box did when locked. */
function dashed(g: PixiGraphics, a: readonly [number, number], b: readonly [number, number], dpr: number, color: string): void {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (len < 1e-9) return;
  const ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len;
  for (let s = 0; s < len; s += 6) {
    const e = Math.min(len, s + 3);
    const p: [number, number] = [a[0] + ux * s, a[1] + uy * s], q: [number, number] = [a[0] + ux * e, a[1] + uy * e];
    // Keep axis-aligned dashes on the snapped line.
    if (Math.abs(a[1] - b[1]) < AXIS) p[1] = q[1] = a[1];
    if (Math.abs(a[0] - b[0]) < AXIS) p[0] = q[0] = a[0];
    line(g, p, q, dpr, color);
  }
}

export interface Overlay {
  readonly container: PixiContainer;
  /** Shows the handles for `layout`, or nothing for null. */
  show(layout: HandleLayout | null, colors: OverlayColors): void;
  destroy(): void;
}

export function createOverlay(pixi: PixiParts): Overlay {
  // Screen space, its own render group: the camera never moves or scales it.
  const container = new pixi.Container({ label: 'overlay', isRenderGroup: true });
  const g = new pixi.Graphics({ label: 'handles', roundPixels: false });
  container.addChild(g);
  return {
    container,
    show(layout, colors) {
      if (!layout) {
        g.clear();
        return;
      }
      drawHandles(g, layout, colors);
    },
    destroy() {
      container.destroy({ children: true });
    },
  };
}
