// The overlay (1.15): a second render group in screen space, above the camera's world, drawing the
// transform handles from `handles.ts` with every line on device pixels. Axis-aligned lines are filled
// rectangles exactly one device pixel thick (nothing for antialiasing to smear); turned lines use Pixi's
// `pixelLine` strokes, which are one device pixel at any scale.
import type { Container as PixiContainer, Graphics as PixiGraphics } from 'pixi.js';
import { CROSS, type HandleLayout } from './handles';
import { dashed, line } from './overlays/lines';
import { drawSelection, type SelectionDraw } from './overlays/selection';
import { drawSnapGuides, type SnapDraw } from './overlays/snap-guides';
import { drawGrids, type GridsDraw } from './overlays/view-grids';

export { dashed, line } from './overlays/lines';

export { cssColor } from './css-color';

interface PixiParts {
  Container: typeof PixiContainer;
  Graphics: typeof PixiGraphics;
}

export interface OverlayColors {
  ink: string;
  fill: string;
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

export interface Overlay {
  readonly container: PixiContainer;
  /** Shows the handles for `layout`, or nothing for null. */
  show(layout: HandleLayout | null, colors: OverlayColors): void;
  /** Shows the hover outline, the selection and the marquee (2.8), or nothing for null. */
  showSelection(draw: SelectionDraw | null, dpr: number, colors: OverlayColors): void;
  /** Shows the snap guides and distance lines (2.11), or nothing for null. */
  showSnap(draw: SnapDraw | null, dpr: number, colors: OverlayColors): void;
  /** Shows the guides, the pixel and layout grids and the safe areas (2.12), or nothing for null. */
  showGrids(draw: GridsDraw | null, dpr: number, colors: OverlayColors): void;
  destroy(): void;
}

export function createOverlay(pixi: PixiParts): Overlay {
  // Screen space, its own render group: the camera never moves or scales it.
  const container = new pixi.Container({ label: 'overlay', isRenderGroup: true });
  const g = new pixi.Graphics({ label: 'handles', roundPixels: false });
  // Under the handles: they stay on top of the outlines they share edges with.
  const sel = new pixi.Graphics({ label: 'selection', roundPixels: false });
  const guides = new pixi.Graphics({ label: 'snap', roundPixels: false });
  // Under everything: the view grids and ruler guides.
  const grids = new pixi.Graphics({ label: 'grids', roundPixels: false });
  container.addChild(grids, sel, guides, g);
  return {
    container,
    show(layout, colors) {
      if (!layout) {
        g.clear();
        return;
      }
      drawHandles(g, layout, colors);
    },
    showSelection(draw, dpr, colors) {
      if (!draw) sel.clear();
      else drawSelection(sel, draw, dpr, colors);
    },
    showGrids(draw, dpr, colors) {
      if (!draw) grids.clear();
      else drawGrids(grids, draw, dpr, colors);
    },
    showSnap(draw, dpr, colors) {
      if (!draw) guides.clear();
      else drawSnapGuides(guides, draw, dpr, colors);
    },
    destroy() {
      container.destroy({ children: true });
    },
  };
}
