// The live layer (1.15): objects a gesture holds, drawn by Pixi from their packed geometry so a drag
// never waits for the worker. The worker leaves them out of the settled runs (no double draw). The
// curve smoothness follows the zoom. Each pointer frame sets the objects' matrices; a drawing is rebuilt
// only when the worker sends a new one (or the zoom changes its smoothness), within 4 ms. Paints and
// blends match the settled drawing (2.15): linear and radial gradients from paint.ts, and each run of
// items that blend alike on its own Graphics, an item that blends normally taking the object's blend.
import type { BLEND_MODES as PixiBlend, Container as PixiContainer, FillGradient as PixiFillGradient, Graphics as PixiGraphics, GraphicsContextSystem as PixiGCS, Matrix as PixiMatrix } from 'pixi.js';
import type { BlendMode } from '@/features/document/types';
import { unpack, type UnpackedPath } from '@/features/geometry/pack';
import type { CompiledItem, ResolvedPaint } from '@/features/style/compile';
import { gradientFrame, renderStops } from '@/features/style/paint';

export interface LiveDraw {
  id: string;
  items: readonly CompiledItem[];
  /** The object's placement: [a, b, c, d, tx, ty]. */
  matrix: readonly [number, number, number, number, number, number];
  opacity: number;
  /** The object's blend (normal when left out). */
  blend?: BlendMode;
}

interface PixiParts {
  Container: typeof PixiContainer;
  Graphics: typeof PixiGraphics;
  Matrix: typeof PixiMatrix;
  GraphicsContextSystem: typeof PixiGCS;
  FillGradient?: typeof PixiFillGradient;
}

/** Makes a Pixi gradient, when the live layer has the class (tests draw without one). */
export type MakeGradient = (paint: Exclude<ResolvedPaint, { kind: 'solid' }>) => PixiFillGradient | null;

/** What Pixi fills or strokes with: a colour, or a gradient in the shape's own units. A conic shows its first stop (the settled picture is exact). */
function fillOf(item: CompiledItem, gradient?: MakeGradient): string | PixiFillGradient {
  const p = item.paint;
  if (p.kind === 'solid') return p.color;
  return (p.kind !== 'conic' && gradient?.(p)) || (p.stops[0]?.color ?? '#ffffff');
}

/** Pixi's gradient for a linear or radial paint, in the Graphics' own units (`textureSpace: 'global'`). */
export const pixiGradient = (FillGradient: typeof PixiFillGradient): MakeGradient => p => {
  const colorStops = renderStops(p).map(s => ({ offset: s.offset, color: s.color }));
  if (colorStops.length < 1) return null;
  if (p.kind === 'linear') return new FillGradient({ type: 'linear', start: { x: p.from[0], y: p.from[1] }, end: { x: p.to[0], y: p.to[1] }, colorStops, textureSpace: 'global' });
  const f = gradientFrame(p);
  const c = { x: f.cx, y: f.cy };
  return new FillGradient({ type: 'radial', center: c, innerRadius: 0, outerCenter: c, outerRadius: f.r, colorStops, textureSpace: 'global', scale: f.aspect, rotation: f.angle });
};

/**
 * Pixi's bezier smoothness (0 to 1, default 0.5) for a zoom: 0.5 at 100%, smoother as the view
 * closes in (curves are split in world units, so a close view needs more pieces).
 */
export const smoothnessAt = (zoom: number) => Math.min(0.95, Math.max(0.2, 0.5 + 0.1 * Math.log2(Math.max(zoom, 1e-3))));

const trace = (g: PixiGraphics, u: UnpackedPath) => {
  g.moveTo(u.start[0], u.start[1]);
  for (const s of u.segments) g.bezierCurveTo(...s);
  if (u.closed) g.closePath();
};

/** A path as a polygon (each curve at quarter steps): enough to tell which paths lie inside which. */
function polygonOf(u: UnpackedPath): number[] {
  const xy = [u.start[0], u.start[1]];
  let x0 = u.start[0], y0 = u.start[1];
  for (const [c1x, c1y, c2x, c2y, x, y] of u.segments) {
    for (const t of [0.25, 0.5, 0.75, 1]) {
      const m = 1 - t;
      xy.push(m * m * m * x0 + 3 * m * m * t * c1x + 3 * m * t * t * c2x + t * t * t * x, m * m * m * y0 + 3 * m * m * t * c1y + 3 * m * t * t * c2y + t * t * t * y);
    }
    x0 = x;
    y0 = y;
  }
  return xy;
}
const signedArea = (xy: number[]) => {
  let a = 0;
  for (let i = 0; i < xy.length; i += 2) {
    const j = (i + 2) % xy.length;
    a += xy[i]! * xy[j + 1]! - xy[j]! * xy[i + 1]!;
  }
  return a / 2;
};
/** The winding of polygon `xy` round (px, py). */
function winding(xy: number[], px: number, py: number): number {
  let w = 0;
  for (let i = 0; i < xy.length; i += 2) {
    const j = (i + 2) % xy.length;
    const ax = xy[i]!, ay = xy[i + 1]!, bx = xy[j]!, by = xy[j + 1]!;
    const side = (bx - ax) * (py - ay) - (px - ax) * (by - ay);
    if (ay <= py) {
      if (by > py && side > 0) w++;
    } else if (by <= py && side < 0) w--;
  }
  return w;
}

/**
 * A fill whose paths can hold holes (a donut, a ring, an outlined stroke). Pixi fills each path as its
 * own solid shape, so each is sorted by the fill rule from what surrounds it: a filled outline is
 * filled, and the holes inside it are cut out of it.
 */
type FillStyle = { color: string; alpha: number } | { fill: PixiFillGradient; alpha: number };

function fillPaths(g: PixiGraphics, paths: UnpackedPath[], rule: CompiledItem['fillRule'], style: FillStyle) {
  if (paths.length < 2) {
    for (const u of paths) trace(g, u);
    g.fill(style);
    return;
  }
  const polys = paths.map(polygonOf);
  const signs = polys.map(p => Math.sign(signedArea(p)) || 1);
  // Each polygon's box: a point outside it is outside without walking the edges.
  const boxes = polys.map(p => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < p.length; i += 2) {
      x0 = Math.min(x0, p[i]!);
      x1 = Math.max(x1, p[i]!);
      y0 = Math.min(y0, p[i + 1]!);
      y1 = Math.max(y1, p[i + 1]!);
    }
    return [x0, y0, x1, y1] as const;
  });
  const inside = (j: number, x: number, y: number) => {
    const b = boxes[j]!;
    return x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3] && winding(polys[j]!, x, y) !== 0;
  };
  // What surrounds each path, tested at its first point: the winding (nonzero) or the count (evenodd).
  const around = paths.map((u, i) => {
    let w = 0, n = 0;
    polys.forEach((p, j) => {
      if (j === i || !p) return;
      if (inside(j, u.start[0], u.start[1])) {
        n++;
        w += signs[j]!;
      }
    });
    return { w, n };
  });
  const role = around.map(({ w, n }, i) => (rule === 'evenodd' ? (n % 2 ? 'hole' : 'fill') : w === 0 ? 'fill' : w + signs[i]! === 0 ? 'hole' : 'inside'));
  paths.forEach((u, i) => {
    if (role[i] !== 'fill') return;
    trace(g, u);
    g.fill(style);
    paths.forEach((h, j) => {
      if (role[j] !== 'hole' || !inside(i, h.start[0], h.start[1])) return;
      trace(g, h);
      g.cut();
    });
  });
}

export function drawLive(g: PixiGraphics, items: readonly CompiledItem[], gradient?: MakeGradient): void {
  for (const item of items) {
    const paths = unpack(item.paths);
    const paint = fillOf(item, gradient);
    const style: FillStyle = typeof paint === 'string' ? { color: paint, alpha: item.opacity } : { fill: paint, alpha: item.opacity };
    if (item.stroke) {
      for (const u of paths) trace(g, u);
      g.stroke({ ...(typeof paint === 'string' ? { color: paint } : { fill: paint }), alpha: item.opacity, width: item.stroke.width, cap: item.stroke.cap, join: item.stroke.join, miterLimit: item.stroke.miterLimit });
    } else fillPaths(g, paths, item.fillRule, style);
  }
}

/** The items in runs that blend alike, bottom to top: an item that blends normally takes the object's blend. */
export function blendRuns(items: readonly CompiledItem[], objectBlend: BlendMode = 'normal'): { blend: BlendMode; items: CompiledItem[] }[] {
  const runs: { blend: BlendMode; items: CompiledItem[] }[] = [];
  for (const item of items) {
    const blend = item.blend === 'normal' ? objectBlend : item.blend;
    const last = runs.at(-1);
    if (last && last.blend === blend) last.items.push(item);
    else runs.push({ blend, items: [item] });
  }
  return runs;
}

export interface LiveLayer {
  readonly container: PixiContainer;
  /** Redraws the live objects; returns the time it took, ms. */
  sync(objects: readonly LiveDraw[], zoom: number): number;
  destroy(): void;
}

export function createLiveLayer(pixi: PixiParts): LiveLayer {
  const container = new pixi.Container({ label: 'live layer' });
  const gradient = pixi.FillGradient ? pixiGradient(pixi.FillGradient) : undefined;
  type Drawn = { g: PixiContainer; items: readonly CompiledItem[]; blend: BlendMode; smooth: number };
  /** Each live object's drawing, kept while it is the same: a move only sets its matrix. */
  let drawn = new Map<string, Drawn>();
  return {
    container,
    sync(objects, zoom) {
      const t0 = performance.now();
      const smooth = smoothnessAt(zoom);
      const next = new Map<string, Drawn>();
      container.removeChildren();
      for (const o of objects) {
        const blend = o.blend ?? 'normal';
        let d = drawn.get(o.id);
        drawn.delete(o.id);
        if (!d || d.items !== o.items || d.smooth !== smooth || d.blend !== blend) {
          d?.g.destroy({ children: true });
          // A renderer-wide setting in Pixi 8; only the live layer draws curves through Graphics.
          pixi.GraphicsContextSystem.defaultOptions.bezierSmoothness = smooth;
          const runs = blendRuns(o.items, blend);
          let g: PixiContainer;
          if (runs.length <= 1) {
            const one = new pixi.Graphics({ label: `live ${o.id}`, roundPixels: false });
            drawLive(one, o.items, gradient);
            if (runs[0] && runs[0].blend !== 'normal') one.blendMode = runs[0].blend as PixiBlend;
            g = one;
          } else {
            g = new pixi.Container({ label: `live ${o.id}` });
            for (const r of runs) {
              const part = new pixi.Graphics({ roundPixels: false });
              drawLive(part, r.items, gradient);
              part.blendMode = r.blend as PixiBlend;
              g.addChild(part);
            }
          }
          d = { g, items: o.items, blend, smooth };
        }
        d.g.setFromMatrix(new pixi.Matrix(...o.matrix));
        d.g.alpha = o.opacity;
        container.addChild(d.g);
        next.set(o.id, d);
      }
      for (const d of drawn.values()) d.g.destroy({ children: true });
      drawn = next;
      return performance.now() - t0;
    },
    destroy() {
      drawn.clear();
      container.destroy({ children: true });
    },
  };
}
