// State-machine + break-ui workbench for the snap guides and distance pills (2.11). Each state runs the
// real snapping session (or, for the stress cases, a made-up draw) and paints it with the real overlay,
// copied into a 2D canvas as the select-overlay page does; the pills are the real DOM pills.
import { useEffect, useRef } from 'react';
import type { Application } from 'pixi.js';
import { createOverlay, cssColor, type Overlay } from '@/features/canvas/overlay';
import { NO_SELECTION, type ScreenLine } from '@/features/canvas/overlays/selection';
import type { SnapDraw } from '@/features/canvas/overlays/snap-guides';
import { createDistancePills } from '@/features/canvas/overlays/distance-pills';
import type { Bounds } from '@/features/geometry/ports/excalidraw-snapping';
import { createSnapSession, measureBetween, snapBox } from '@/features/tools/snap/session';
import { toSnapDraw } from '@/features/tools/select/snap-targets';
import { WorkbenchPage, type WorkbenchState } from '../workbench';

const W = 360, H = 240;

let shared: Promise<{ app: Application; overlay: Overlay }> | null = null;
let queue = Promise.resolve();
async function renderer() {
  shared ??= import('pixi.js').then(async ({ Application, Container, Graphics }) => {
    const app = new Application();
    await app.init({ width: W, height: H, background: 0x111111, antialias: true, preference: 'webgl', autoStart: false, preserveDrawingBuffer: true });
    const overlay = createOverlay({ Container, Graphics });
    app.stage.addChild(overlay.container);
    return { app, overlay };
  });
  return shared;
}

/** World units with a camera: world p shows at p·k + (tx, ty). */
interface Scene {
  k: number;
  tx: number;
  ty: number;
  dpr: number;
  /** Boxes drawn as outlines for context (the targets, and the moving box where it landed). */
  boxes: Bounds[];
  draw: SnapDraw | null;
  caption: string;
}

const cam = { k: 1, tx: 20, ty: 20 };
const outline = (b: Bounds, s: Scene): ScreenLine => {
  const [x0, y0, x1, y1] = b.map((v, i) => (i % 2 ? v * s.k + s.ty : v * s.k + s.tx)) as unknown as Bounds;
  return { xy: [x0, y0, x1, y0, x1, y1, x0, y1], closed: true };
};

/** Runs a real session: `moving` dragged by `drag` (slowly, so it may catch) against `targets`. */
function snapped(moving: Bounds, targets: Bounds[], drag: { x: number; y: number }, c = cam, dpr = 1): Scene {
  const s = createSnapSession(snapBox(moving), targets.map(snapBox));
  const r = s.update(drag, { zoom: c.k, enabled: true, pointer: { x: 0, y: 0 }, now: 16 });
  const dx = drag.x + r.offset.x, dy = drag.y + r.offset.y;
  const landed: Bounds = [moving[0] + dx, moving[1] + dy, moving[2] + dx, moving[3] + dy];
  const n = r.lines.length;
  return { ...c, dpr, boxes: [...targets, landed], draw: toSnapDraw(r.lines, r.distances, { k: c.k, x: c.tx, y: c.ty }), caption: `${n} guide${n === 1 ? '' : 's'} · offset ${r.offset.x.toFixed(2)}, ${r.offset.y.toFixed(2)}` };
}

function Stage({ scene }: { scene: Scene }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const target = ref.current, host = wrap.current;
    if (!target || !host) return;
    const pills = createDistancePills(host);
    pills.show(scene.draw?.distances ?? []);
    queue = queue.then(async () => {
      const { app, overlay } = await renderer();
      app.renderer.resize(W, H, scene.dpr);
      const colors = { ink: cssColor('--color-fg-primary'), fill: cssColor('--color-surface-base') };
      overlay.show(null, colors);
      overlay.showSelection({ ...NO_SELECTION, selected: scene.boxes.map(b => outline(b, scene)) }, scene.dpr, colors);
      overlay.showSnap(scene.draw, scene.dpr, colors);
      app.render();
      target.width = app.canvas.width;
      target.height = app.canvas.height;
      target.getContext('2d')!.drawImage(app.canvas, 0, 0);
    });
    return () => pills.destroy();
  }, [scene]);
  return (
    <figure className="grid gap-1">
      <div ref={wrap} className="relative overflow-hidden" style={{ width: W, height: H }}>
        <canvas ref={ref} aria-label="Snap guides" style={{ width: W, height: H }} className="block border border-line-subtle" />
      </div>
      <figcaption className="text-micro text-fg-tertiary tabular-nums">DPR {scene.dpr} · {scene.caption}</figcaption>
    </figure>
  );
}

const A: Bounds = [20, 40, 100, 120], B: Bounds = [160, 40, 220, 100];

/** 20 vertical and 20 horizontal guides, each through four points: the drawing stress case. */
function forty(): Scene {
  const points: [number, number][][] = [];
  for (let i = 0; i < 20; i++) {
    const x = 10 + i * 17, y = 10 + i * 10.5;
    points.push([[x, 10], [x, 70], [x, 140], [x, 200]], [[10, y], [120, y], [230, y], [330, y]]);
  }
  return { k: 1, tx: 0, ty: 0, dpr: 1, boxes: [], draw: { points, gaps: [], distances: [] }, caption: '40 guides' };
}

const states = (): WorkbenchState[] => [
  { id: 'none', label: 'Too far to catch: no guides', group: 'Guides', render: () => <Stage scene={snapped([0, 150, 50, 200], [A, B], { x: 260, y: 0 })} /> },
  { id: 'one', label: 'One guide: the centre line, caught 4 px short', group: 'Guides', render: () => <Stage scene={snapped([0, 150, 60, 190], [A], { x: 34, y: 0 })} /> },
  { id: 'edges', label: 'An edge and a centre at once', group: 'Guides', render: () => <Stage scene={snapped([240, 140, 300, 200], [A, B], { x: -83, y: -97 })} /> },
  { id: 'gap', label: 'Equal gaps: a third box spaced like the first two', group: 'Gaps', render: () => <Stage scene={snapped([260, 50, 300, 90], [[20, 50, 80, 90], [140, 50, 200, 90]], { x: 3, y: 0 })} /> },
  { id: 'forty', label: '40 guides at once', group: 'Stress', render: () => <Stage scene={forty()} /> },
  { id: 'pill7', label: 'A pill with a 7-digit value (at 0.001%)', group: 'Stress', render: () => {
    const c = { k: 0.0001, tx: 20, ty: 120 };
    const ms = measureBetween([0, 0, 200_000, 200_000], [1_434_567, 0, 1_600_000, 200_000]);
    return <Stage scene={{ ...c, dpr: 1, boxes: [[0, 0, 200_000, 200_000], [1_434_567, 0, 1_600_000, 200_000]], draw: toSnapDraw([], ms, { k: c.k, x: c.tx, y: c.ty }), caption: `distance ${ms[0]?.value}` }} />;
  } },
  { id: 'measure', label: 'Alt over a box that holds the selection: four distances', group: 'Measure', render: () => {
    const ms = measureBetween([120, 70, 180, 130], [20, 20, 320, 200]);
    return <Stage scene={{ ...cam, dpr: 1, boxes: [[120, 70, 180, 130], [20, 20, 320, 200]], draw: toSnapDraw([], ms, { k: 1, x: 20, y: 20 }), caption: `${ms.length} distances` }} />;
  } },
  { id: 'zoom1', label: 'At 1%: one edge caught', group: 'Zoom', render: () => <Stage scene={snapped([0, 15000, 6000, 19000], [[2000, 4000, 10000, 12000]], { x: 3500, y: 0 }, { k: 0.01, tx: 20, ty: 20 })} /> },
  { id: 'zoom6400', label: 'At 6,400%: one edge caught', group: 'Zoom', render: () => <Stage scene={snapped([0, 2.5, 1, 3], [[2, 0.5, 3, 1.5]], { x: 0.92, y: 0 }, { k: 64, tx: 20, ty: 20 })} /> },
  { id: 'dpr3', label: 'Equal gaps at DPR 3', group: 'Density', render: () => <Stage scene={snapped([260, 50, 300, 90], [[20, 50, 80, 90], [140, 50, 200, 90]], { x: 3, y: 0 }, cam, 3)} /> },
];

export const SnapGuidesPage = () => <WorkbenchPage states={states} widths={[1200, 320]} height={300} />;
