// State-machine + break-ui workbench for the live-setting dots (2.14): each kind's dots where the select
// tool draws them (live-handles.ts), over the shape's real outline, plus the cases that hide them.
import { useEffect, useRef } from 'react';
import type { DocumentV2, ParamValue, PrimitiveKind, ShapeObject } from '@/features/document/types';
import { cssColor } from '@/features/canvas/overlay';
import { toCubics } from '@/features/geometry/path';
import { shapePaths } from '@/features/geometry/primitives';
import { shapePlacement } from '@/features/tools/hit-test';
import { liveHandles, localToWorld } from '@/features/tools/shapes/live-handles';
import { newShape } from '@/features/tools/shapes/new-shape';
import { WorkbenchPage, type WorkbenchState } from '../workbench';

const W = 360, H = 260;
const EMPTY = { objects: {}, root: [] } as unknown as DocumentV2;

/** A shape centred on the stage, `w` × `h`, with `v` set on its Params. */
function make(kind: PrimitiveKind, w: number, h: number, v: Record<string, ParamValue> = {}, more: { rotation?: number; driven?: string; locked?: boolean } = {}): ShapeObject {
  const o = newShape(EMPTY, `state-${kind}`, kind, { x: W / 2, y: H / 2, w, h });
  if (o.source.kind === 'path') return o;
  for (const [k, x] of Object.entries(v)) if (o.source.params[k]) o.source.params[k]!.value = x;
  if (more.rotation) o.transform.rotation.value = more.rotation;
  if (more.driven && o.source.params[more.driven]) o.source.params[more.driven]!.main = { kind: 'formula', text: 'sin(t)' } as never;
  if (more.locked) o.locked = true;
  return o;
}

function Stage({ shape, zoom = 1, caption }: { shape: ShapeObject; zoom?: number; caption: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const dots = liveHandles(shape, 0, zoom);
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
    const ink = cssColor('--color-fg-primary');
    // The outline, placed in the world as the canvas places it.
    const m = localToWorld(shapePlacement(shape, 0));
    g.save();
    g.transform(m[0], m[1], m[2], m[3], m[4], m[5]);
    const p = new Path2D();
    for (const path of shapePaths(shape, 0)) {
      const cs = toCubics(path);
      if (!cs.length) continue;
      p.moveTo(cs[0]![0], cs[0]![1]);
      for (const [, , a, b, c2, d, x, y] of cs) p.bezierCurveTo(a, b, c2, d, x, y);
      p.closePath();
    }
    g.globalAlpha = 0.25;
    g.fillStyle = ink;
    g.fill(p, 'nonzero');
    g.restore();
    g.globalAlpha = 1;
    g.strokeStyle = ink;
    g.lineWidth = 1;
    g.save();
    g.transform(m[0], m[1], m[2], m[3], m[4], m[5]);
    g.lineWidth = 1 / Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]) || 1);
    g.stroke(p);
    g.restore();
    // The dots as the overlay draws them: 8 px, surface fill, one-pixel ink ring.
    for (const d of dots) {
      g.beginPath();
      g.arc(d.at[0], d.at[1], 4, 0, Math.PI * 2);
      g.fillStyle = cssColor('--color-surface-base');
      g.fill();
      g.strokeStyle = ink;
      g.stroke();
    }
  }, [shape, dots]);
  return (
    <figure className="grid gap-1">
      <canvas ref={ref} aria-label="Shape with its dots" style={{ width: W, height: H }} className="block border border-line-subtle" />
      <figcaption className="text-micro text-fg-tertiary tabular-nums">
        {caption} · {dots.length ? dots.map(d => d.id).join(', ') : 'no dots'}
      </figcaption>
    </figure>
  );
}

const states = (): WorkbenchState[] => [
  { id: 'rect', label: 'Rectangle, radius 0', group: 'Rectangle', render: () => <Stage shape={make('rect', 220, 140)} caption="dots 12 px in from each corner" /> },
  { id: 'rect-r', label: 'Rectangle, radius 40', group: 'Rectangle', render: () => <Stage shape={make('rect', 220, 140, { radius: 40 })} caption="dots at the radius" /> },
  { id: 'rect-split', label: 'Corners unlinked (Alt)', group: 'Rectangle', render: () => <Stage shape={make('rect', 220, 140, { radiusLinked: false, radius_tl: 0, radius_tr: 50, radius_br: 20, radius_bl: 60 })} caption="each corner its own" /> },
  { id: 'ellipse', label: 'Ellipse', group: 'Ellipse', render: () => <Stage shape={make('ellipse', 200, 140)} caption="start and end meet at 0°" /> },
  { id: 'pie', label: 'Pie, 30° to 300°', group: 'Ellipse', render: () => <Stage shape={make('ellipse', 180, 180, { start: 30, end: 300 })} caption="ends on the rim" /> },
  { id: 'donut', label: 'Donut segment', group: 'Ellipse', render: () => <Stage shape={make('ellipse', 180, 180, { start: -60, end: 200, inner: 0.55 })} caption="inner dot halfway round" /> },
  { id: 'polygon', label: 'Pentagon', group: 'Polygon', render: () => <Stage shape={make('polygon', 180, 171)} caption="sides dot by angle" /> },
  { id: 'star', label: 'Star', group: 'Star', render: () => <Stage shape={make('star', 180, 171, { inner: 0.4 })} caption="points and inner" /> },
  { id: 'rotated', label: 'Turned 30°', group: 'Transform', render: () => <Stage shape={make('rect', 200, 120, { radius: 20 }, { rotation: 30 })} caption="dots turn with it" /> },
  { id: 'tiny', label: 'Under 12 px a side', group: 'Stress', render: () => <Stage shape={make('rect', 10, 10)} caption="too small to aim at" /> },
  { id: 'zoomed-out', label: '100 px at 10% zoom', group: 'Stress', render: () => <Stage shape={make('star', 100, 95)} zoom={0.1} caption="10 screen px" /> },
  { id: 'driven', label: 'Radius driven by a formula', group: 'Stress', render: () => <Stage shape={make('rect', 220, 140, {}, { driven: 'radius' })} caption="driven Params keep their dots hidden" /> },
  { id: 'locked', label: 'Locked', group: 'Stress', render: () => <Stage shape={make('ellipse', 200, 140, {}, { locked: true })} caption="locked shapes show none" /> },
  { id: 'sixty', label: '60 points: crowded dots', group: 'Stress', render: () => <Stage shape={make('star', 200, 200, { sides: 60, inner: 0.8 })} caption="the dots crowd at the top; the nearer one wins" /> },
];

export const ShapeHandlesPage = () => <WorkbenchPage states={states} widths={[1200, 320]} height={320} />;
