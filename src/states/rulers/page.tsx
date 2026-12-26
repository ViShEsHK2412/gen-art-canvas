// State-machine + break-ui workbench for the rulers and view grids (2.12). Each state draws the real
// rulers (2D canvases) and the real grids overlay (Pixi, copied into a 2D canvas as the snap-guides page
// does) for one camera, artboard and set of guides.
import { useEffect, useRef } from 'react';
import type { Application } from 'pixi.js';
import { createOverlay, cssColor, type Overlay } from '@/features/canvas/overlay';
import type { GridsDraw } from '@/features/canvas/overlays/view-grids';
import { createRulers } from '@/features/canvas/rulers';
import type { Guide, LayoutGrid } from '@/features/document/types';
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

interface Scene {
  cam: { k: number; x: number; y: number };
  artboard: { width: number; height: number };
  guides?: Guide[];
  layoutGrid?: LayoutGrid | null;
  pixelGrid?: boolean;
  safeAreas?: boolean;
  extent?: { x0: number; y0: number; x1: number; y1: number } | null;
  cursor?: { x: number; y: number } | null;
  dpr?: number;
  caption: string;
}

function Stage({ scene }: { scene: Scene }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const target = ref.current, host = wrap.current;
    if (!target || !host) return;
    const dpr = scene.dpr ?? 1;
    const rulers = createRulers(host);
    rulers.draw({ cam: scene.cam, viewport: { w: W, h: H }, dpr, cursor: scene.cursor ?? null, extent: scene.extent ?? null, guides: scene.guides ?? [] });
    queue = queue.then(async () => {
      const { app, overlay } = await renderer();
      app.renderer.resize(W, H, dpr);
      const colors = { ink: cssColor('--color-fg-primary'), fill: cssColor('--color-surface-base') };
      overlay.show(null, colors);
      overlay.showSelection(null, dpr, colors);
      overlay.showSnap(null, dpr, colors);
      const d: GridsDraw = { cam: scene.cam, viewport: { w: W, h: H }, artboard: scene.artboard, pixelGrid: !!scene.pixelGrid, layoutGrid: scene.layoutGrid ?? null, safeAreas: !!scene.safeAreas, guides: scene.guides ?? [], hot: null };
      overlay.showGrids(d, dpr, colors);
      app.render();
      target.width = app.canvas.width;
      target.height = app.canvas.height;
      const g = target.getContext('2d')!;
      g.drawImage(app.canvas, 0, 0);
      // The artboard's edge, for context.
      g.strokeStyle = colors.ink;
      g.globalAlpha = 0.3;
      g.strokeRect((scene.cam.x + 0.5) * dpr, (scene.cam.y + 0.5) * dpr, scene.artboard.width * scene.cam.k * dpr, scene.artboard.height * scene.cam.k * dpr);
    });
    return () => rulers.destroy();
  }, [scene]);
  return (
    <figure className="grid gap-1">
      <div ref={wrap} className="relative overflow-hidden" style={{ width: W, height: H }}>
        <canvas ref={ref} aria-label="Rulers and grids" style={{ width: W, height: H }} className="block border border-line-subtle" />
      </div>
      <figcaption className="text-micro text-fg-tertiary tabular-nums">DPR {scene.dpr ?? 1} · {scene.caption}</figcaption>
    </figure>
  );
}

const guide = (axis: 'x' | 'y', at: number, i = 0): Guide => ({ id: `m-${axis}${i}`, axis, at });
const many = (): Guide[] => Array.from({ length: 200 }, (_, i) => guide(i % 2 ? 'x' : 'y', (i >> 1) * 3, i));

const states = (): WorkbenchState[] => [
  { id: 'plain', label: 'At 100%: rulers, a cursor and a selection extent', group: 'Rulers', render: () => <Stage scene={{ cam: { k: 1, x: 60, y: 50 }, artboard: { width: 240, height: 160 }, cursor: { x: 200, y: 120 }, extent: { x0: 100, y0: 80, x1: 180, y1: 140 }, caption: 'interval 100 px' }} /> },
  { id: 'negative', label: 'Negative coordinates left of and above the artboard', group: 'Rulers', render: () => <Stage scene={{ cam: { k: 1, x: 250, y: 180 }, artboard: { width: 100, height: 100 }, caption: 'origin at 250, 180' }} /> },
  { id: 'zoom1', label: 'At 1%: a 16,384² artboard', group: 'Zoom', render: () => <Stage scene={{ cam: { k: 0.01, x: 60, y: 40 }, artboard: { width: 16384, height: 16384 }, caption: 'interval 10,000 px' }} /> },
  { id: 'zoom6400', label: 'At 6,400%: a 1 × 1 artboard and the pixel grid', group: 'Zoom', render: () => <Stage scene={{ cam: { k: 64, x: 120, y: 80 }, artboard: { width: 1, height: 1 }, pixelGrid: true, caption: 'interval 2 px' }} /> },
  { id: 'pixel', label: 'Pixel grid at 800%', group: 'Grids', render: () => <Stage scene={{ cam: { k: 8, x: 40, y: 40 }, artboard: { width: 32, height: 24 }, pixelGrid: true, caption: 'a line per art pixel' }} /> },
  { id: 'pixelLow', label: 'Pixel grid asked for at 300%: not drawn', group: 'Grids', render: () => <Stage scene={{ cam: { k: 3, x: 40, y: 40 }, artboard: { width: 90, height: 60 }, pixelGrid: true, caption: 'below 400%' }} /> },
  { id: 'columns', label: '12 columns with margin and gutter', group: 'Grids', render: () => <Stage scene={{ cam: { k: 0.25, x: 40, y: 40 }, artboard: { width: 1080, height: 720 }, layoutGrid: { columns: 12, rows: 0, margin: 48, gutter: 24, thirds: false, centre: false }, caption: '12 columns' }} /> },
  { id: 'thirds', label: 'Rule of thirds and the centre cross', group: 'Grids', render: () => <Stage scene={{ cam: { k: 0.25, x: 40, y: 40 }, artboard: { width: 1080, height: 720 }, layoutGrid: { columns: 0, rows: 0, margin: 0, gutter: 0, thirds: true, centre: true }, caption: 'thirds + centre' }} /> },
  { id: 'safe', label: 'Safe areas on 9:16: 90%, 80%, the 4:5 and 1:1 crops', group: 'Grids', render: () => <Stage scene={{ cam: { k: 0.1, x: 130, y: 25 }, artboard: { width: 1080, height: 1920 }, safeAreas: true, caption: '4 boxes' }} /> },
  { id: 'guides', label: 'Two guides', group: 'Guides', render: () => <Stage scene={{ cam: { k: 1, x: 60, y: 50 }, artboard: { width: 240, height: 160 }, guides: [guide('x', 120), guide('y', 80, 1)], caption: 'x 120, y 80' }} /> },
  { id: 'guides200', label: '200 guides', group: 'Stress', render: () => <Stage scene={{ cam: { k: 1, x: 30, y: 30 }, artboard: { width: 300, height: 200 }, guides: many(), caption: '200 guides' }} /> },
  { id: 'dpr3', label: 'Rulers and the pixel grid at DPR 3', group: 'Density', render: () => <Stage scene={{ cam: { k: 8, x: 40, y: 40 }, artboard: { width: 32, height: 24 }, pixelGrid: true, dpr: 3, caption: 'one device pixel lines' }} /> },
];

export const RulersPage = () => <WorkbenchPage states={states} widths={[1200, 320]} height={300} />;
