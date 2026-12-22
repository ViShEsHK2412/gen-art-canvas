// The live layer (1.15): objects a gesture holds, drawn by Pixi from their packed geometry so a drag
// never waits for the worker. The worker leaves them out of the settled runs (no double draw). The
// curve smoothness follows the zoom. Each pointer frame sets the objects' matrices; a drawing is rebuilt
// only when the worker sends a new one (or the zoom changes its smoothness), within 4 ms.
import type { Container as PixiContainer, Graphics as PixiGraphics, GraphicsContextSystem as PixiGCS, Matrix as PixiMatrix } from 'pixi.js';
import { unpack } from '@/features/geometry/pack';
import type { CompiledItem } from '@/features/style/compile';

export interface LiveDraw {
  id: string;
  items: readonly CompiledItem[];
  /** The object's placement: [a, b, c, d, tx, ty]. */
  matrix: readonly [number, number, number, number, number, number];
  opacity: number;
}

interface PixiParts {
  Container: typeof PixiContainer;
  Graphics: typeof PixiGraphics;
  Matrix: typeof PixiMatrix;
  GraphicsContextSystem: typeof PixiGCS;
}

/** A paint as one colour: gradients show their first stop while live (the settled picture is exact). */
function colorOf(item: CompiledItem): string {
  return item.paint.kind === 'solid' ? item.paint.color : (item.paint.stops[0]?.color ?? '#ffffff');
}

/**
 * Pixi's bezier smoothness (0 to 1, default 0.5) for a zoom: 0.5 at 100%, smoother as the view
 * closes in (curves are split in world units, so a close view needs more pieces).
 */
export const smoothnessAt = (zoom: number) => Math.min(0.95, Math.max(0.2, 0.5 + 0.1 * Math.log2(Math.max(zoom, 1e-3))));

export function drawLive(g: PixiGraphics, items: readonly CompiledItem[]): void {
  for (const item of items) {
    for (const u of unpack(item.paths)) {
      g.moveTo(u.start[0], u.start[1]);
      for (const s of u.segments) g.bezierCurveTo(...s);
      if (u.closed) g.closePath();
    }
    if (item.stroke) g.stroke({ color: colorOf(item), alpha: item.opacity, width: item.stroke.width, cap: item.stroke.cap, join: item.stroke.join, miterLimit: item.stroke.miterLimit });
    else g.fill({ color: colorOf(item), alpha: item.opacity });
  }
}

export interface LiveLayer {
  readonly container: PixiContainer;
  /** Redraws the live objects; returns the time it took, ms. */
  sync(objects: readonly LiveDraw[], zoom: number): number;
  destroy(): void;
}

export function createLiveLayer(pixi: PixiParts): LiveLayer {
  const container = new pixi.Container({ label: 'live layer' });
  /** Each live object's Graphics, kept while its drawing is the same: a move only sets its matrix. */
  let drawn = new Map<string, { g: PixiGraphics; items: readonly CompiledItem[]; smooth: number }>();
  return {
    container,
    sync(objects, zoom) {
      const t0 = performance.now();
      const smooth = smoothnessAt(zoom);
      const next = new Map<string, { g: PixiGraphics; items: readonly CompiledItem[]; smooth: number }>();
      container.removeChildren();
      for (const o of objects) {
        let d = drawn.get(o.id);
        drawn.delete(o.id);
        if (!d || d.items !== o.items || d.smooth !== smooth) {
          d?.g.destroy();
          // A renderer-wide setting in Pixi 8; only the live layer draws curves through Graphics.
          pixi.GraphicsContextSystem.defaultOptions.bezierSmoothness = smooth;
          const g = new pixi.Graphics({ label: `live ${o.id}`, roundPixels: false });
          drawLive(g, o.items);
          d = { g, items: o.items, smooth };
        }
        d.g.setFromMatrix(new pixi.Matrix(...o.matrix));
        d.g.alpha = o.opacity;
        container.addChild(d.g);
        next.set(o.id, d);
      }
      for (const d of drawn.values()) d.g.destroy();
      drawn = next;
      return performance.now() - t0;
    },
    destroy() {
      drawn.clear();
      container.destroy({ children: true });
    },
  };
}
