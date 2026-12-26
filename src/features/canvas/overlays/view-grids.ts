// The view overlays under the selection (2.12): the layout grid, the safe areas, the pixel grid and
// the ruler guides, in canvas px on one Graphics. Each draws from the camera alone, so they redraw on
// every pan and zoom; every line is one device pixel on the device pixel grid.
import type { Graphics as PixiGraphics } from 'pixi.js';
import type { Guide, LayoutGrid } from '@/features/document/types';
import type { OverlayColors } from '../overlay';
import { drawGuides } from './guides';
import { drawLayoutGrid } from './layout-grid';
import { drawPixelGrid } from './pixel-grid';
import { drawSafeAreas } from './safe-areas';

/** World point p shows at p·k + (x, y). */
export interface Cam {
  k: number;
  x: number;
  y: number;
}

export interface GridsDraw {
  cam: Cam;
  /** The canvas, CSS px. */
  viewport: { w: number; h: number };
  artboard: { width: number; height: number };
  pixelGrid: boolean;
  layoutGrid: LayoutGrid | null;
  safeAreas: boolean;
  guides: readonly Guide[];
  /** The guide being dragged or under the pointer: drawn at full strength. */
  hot: string | null;
}

export function drawGrids(g: PixiGraphics, d: GridsDraw, dpr: number, c: OverlayColors): void {
  g.clear();
  if (d.layoutGrid) drawLayoutGrid(g, d, d.layoutGrid, dpr, c);
  if (d.safeAreas) drawSafeAreas(g, d, dpr, c);
  if (d.pixelGrid) drawPixelGrid(g, d, dpr, c);
  drawGuides(g, d, dpr, c);
}
