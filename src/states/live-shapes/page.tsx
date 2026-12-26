// State-machine + break-ui workbench for the live shapes (2.13): each kind and the awkward cases, drawn
// from the real paths (geometry/primitives.ts) with their points marked, so a corner or arc that goes
// wrong shows at once.
import { useEffect, useRef } from 'react';
import type { ParamValue, PrimitiveKind } from '@/features/document/types';
import { cssColor } from '@/features/canvas/overlay';
import { toCubics } from '@/features/geometry/path';
import { primitivePaths } from '@/features/geometry/primitives';
import { WorkbenchPage, type WorkbenchState } from '../workbench';

const W = 360, H = 240;

function Stage({ kind, v, caption }: { kind: PrimitiveKind; v: Record<string, ParamValue>; caption: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const paths = primitivePaths(`state-${kind}`, kind, v);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = W * dpr;
    c.height = H * dpr;
    const g = c.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = cssColor('--color-surface-base');
    g.fillRect(0, 0, W, H);
    const w = Number(v.w ?? 100), h = Number(v.h ?? 100);
    // Fit the box with a margin.
    const k = Math.min((W - 60) / Math.max(w, 1), (H - 60) / Math.max(h, 1));
    const ox = (W - w * k) / 2, oy = (H - h * k) / 2;
    const ink = cssColor('--color-fg-primary'), dim = cssColor('--color-fg-tertiary');
    g.strokeStyle = dim;
    g.setLineDash([3, 3]);
    g.strokeRect(ox + 0.5, oy + 0.5, w * k, h * k);
    g.setLineDash([]);
    const p = new Path2D();
    for (const path of paths) {
      const cs = toCubics(path);
      if (!cs.length) continue;
      p.moveTo(ox + cs[0]![0] * k, oy + cs[0]![1] * k);
      for (const [, , a, b, c2, d, x, y] of cs) p.bezierCurveTo(ox + a * k, oy + b * k, ox + c2 * k, oy + d * k, ox + x * k, oy + y * k);
      p.closePath();
    }
    g.globalAlpha = 0.25;
    g.fillStyle = ink;
    g.fill(p, 'nonzero');
    g.globalAlpha = 1;
    g.strokeStyle = ink;
    g.lineWidth = 1;
    g.stroke(p);
    g.fillStyle = ink;
    for (const path of paths) for (const ch of path.chunks) for (const pt of ch) g.fillRect(ox + pt.x * k - 1.5, oy + pt.y * k - 1.5, 3, 3);
  }, [paths, v.w, v.h]);
  const n = paths.reduce((s, p) => s + p.chunks.flat().length, 0);
  return (
    <figure className="grid gap-1">
      <canvas ref={ref} aria-label="Live shape" style={{ width: W, height: H }} className="block border border-line-subtle" />
      <figcaption className="text-micro text-fg-tertiary tabular-nums">
        {caption} · {paths.length} path{paths.length === 1 ? '' : 's'}, {n} points
      </figcaption>
    </figure>
  );
}

const rect = (more: Record<string, ParamValue>) => ({ w: 200, h: 120, radius: 0, cornerKind: 'round', radiusLinked: true, ...more });
const states = (): WorkbenchState[] => [
  { id: 'rect', label: 'Rectangle, round corners', group: 'Rectangle', render: () => <Stage kind="rect" v={rect({ radius: 24 })} caption="radius 24" /> },
  { id: 'inverted', label: 'Inverted corners', group: 'Rectangle', render: () => <Stage kind="rect" v={rect({ radius: 30, cornerKind: 'inverted' })} caption="radius 30" /> },
  { id: 'chamfer', label: 'Chamfered corners', group: 'Rectangle', render: () => <Stage kind="rect" v={rect({ radius: 30, cornerKind: 'chamfer' })} caption="radius 30" /> },
  { id: 'mixed', label: 'Each corner its own', group: 'Rectangle', render: () => <Stage kind="rect" v={rect({ radiusLinked: false, radius_tl: 0, radius_tr: 40, radius_br: 20, radius_bl: 60, kind_tl: 'round', kind_tr: 'inverted', kind_br: 'chamfer', kind_bl: 'round' })} caption="0, 40 inverted, 20 chamfer, 60" /> },
  { id: 'huge', label: 'Radius bigger than the sides', group: 'Stress', render: () => <Stage kind="rect" v={rect({ radius: 5000 })} caption="radius 5000 fitted" /> },
  { id: 'zero', label: 'W = 0', group: 'Stress', render: () => <Stage kind="rect" v={rect({ w: 0, radius: 10 })} caption="a line" /> },
  { id: 'ellipse', label: 'Ellipse', group: 'Ellipse', render: () => <Stage kind="ellipse" v={{ w: 200, h: 120, start: 0, end: 360, inner: 0 }} caption="whole" /> },
  { id: 'pie', label: 'Pie, 30° to 300°', group: 'Ellipse', render: () => <Stage kind="ellipse" v={{ w: 160, h: 160, start: 30, end: 300, inner: 0 }} caption="270°" /> },
  { id: 'donut', label: 'Donut', group: 'Ellipse', render: () => <Stage kind="ellipse" v={{ w: 160, h: 160, start: 0, end: 360, inner: 0.6 }} caption="inner 0.6" /> },
  { id: 'ring', label: 'Ring segment past 0°', group: 'Ellipse', render: () => <Stage kind="ellipse" v={{ w: 160, h: 160, start: 300, end: 60, inner: 0.5 }} caption="300° to 60°" /> },
  { id: 'triangle', label: 'Polygon, 3 sides', group: 'Polygon', render: () => <Stage kind="polygon" v={{ w: 160, h: 140, sides: 3, radius: 0, cornerKind: 'round' }} caption="fills its box" /> },
  { id: 'hexround', label: 'Hexagon, round corners', group: 'Polygon', render: () => <Stage kind="polygon" v={{ w: 160, h: 140, sides: 6, radius: 16, cornerKind: 'round' }} caption="radius 16" /> },
  { id: 'sixty', label: '60 sides', group: 'Stress', render: () => <Stage kind="polygon" v={{ w: 160, h: 160, sides: 60, radius: 0, cornerKind: 'round' }} caption="sides 60" /> },
  { id: 'star', label: 'Star', group: 'Star', render: () => <Stage kind="star" v={{ w: 160, h: 160, sides: 5, inner: 0.4, radius: 0, cornerKind: 'round' }} caption="5 points, inner 0.4" /> },
  { id: 'starround', label: 'Star, round corners', group: 'Star', render: () => <Stage kind="star" v={{ w: 160, h: 160, sides: 8, inner: 0.6, radius: 6, cornerKind: 'round' }} caption="radius 6" /> },
  { id: 'spiky', label: 'Inner 0.05', group: 'Stress', render: () => <Stage kind="star" v={{ w: 160, h: 160, sides: 12, inner: 0.05, radius: 0, cornerKind: 'round' }} caption="12 points" /> },
  { id: 'inner1', label: 'Inner 1: a polygon of twice the points', group: 'Stress', render: () => <Stage kind="star" v={{ w: 160, h: 160, sides: 6, inner: 1, radius: 0, cornerKind: 'round' }} caption="12 corners" /> },
];

export const LiveShapesPage = () => <WorkbenchPage states={states} widths={[1200, 320]} height={300} />;
