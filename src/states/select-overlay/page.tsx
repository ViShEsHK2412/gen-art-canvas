// State-machine + break-ui workbench for the selection overlay (2.8): the hover outline, selected
// outlines, the box around several, the marquee in both directions and what it would select. Drawn by
// one shared Pixi renderer and copied into a 2D canvas per state, as the canvas-overlay page does.
import { useEffect, useRef } from 'react';
import type { Application } from 'pixi.js';
import { createOverlay, cssColor, type Overlay } from '@/features/canvas/overlay';
import { NO_SELECTION, type ScreenLine, type SelectionDraw } from '@/features/canvas/overlays/selection';
import { cornersOf, type Frame } from '@/features/geometry/resize';
import { layoutHandles } from '@/features/tools/select/handles';
import { WorkbenchPage, type WorkbenchState } from '../workbench';

const W = 360, H = 240;
type R = { x: number; y: number; w: number; h: number };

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

/** A scene in world units with a camera: world point p shows at p·k + (tx, ty). */
interface Scene {
  k: number;
  tx: number;
  ty: number;
  dpr: number;
  artboard: R;
  hover?: R;
  selected?: R[];
  /** Turned outline (degrees about its centre), for a rotated selection. */
  turn?: number;
  marquee?: R & { touch: boolean };
  preview?: R[];
  /** The select tool's handles around a frame, world units (2.10); `even` hides the sides. */
  handles?: { frame: Frame; even?: boolean };
  /** A selected outline drawn as given, world units (a turned or flipped shape). */
  outline?: [number, number][];
}

function lineOf(r: R, s: Scene, turn = 0): ScreenLine {
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2, a = (turn * Math.PI) / 180;
  const pts = [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]].map(([x, y]) => {
    const dx = x! - cx, dy = y! - cy;
    return [(cx + dx * Math.cos(a) - dy * Math.sin(a)) * s.k + s.tx, (cy + dx * Math.sin(a) + dy * Math.cos(a)) * s.k + s.ty];
  });
  return { xy: pts.flat(), closed: true };
}
const screen = (r: R, s: Scene): R => ({ x: r.x * s.k + s.tx, y: r.y * s.k + s.ty, w: r.w * s.k, h: r.h * s.k });

function drawOf(s: Scene): SelectionDraw {
  const sel = s.selected ?? [];
  const x0 = Math.min(...sel.map(r => r.x)), y0 = Math.min(...sel.map(r => r.y));
  const bounds = sel.length >= 2 ? screen({ x: x0, y: y0, w: Math.max(...sel.map(r => r.x + r.w)) - x0, h: Math.max(...sel.map(r => r.y + r.h)) - y0 }, s) : null;
  return {
    ...NO_SELECTION,
    hover: s.hover ? [lineOf(s.hover, s)] : [],
    selected: sel.map(r => lineOf(r, s, s.turn)),
    bounds,
    preview: (s.preview ?? []).map(r => lineOf(r, s)),
    marquee: s.marquee ? { ...screen(s.marquee, s), touch: s.marquee.touch } : null,
    artboard: screen(s.artboard, s),
    ...(s.outline ? { selected: [{ xy: s.outline.flatMap(([x, y]) => [x * s.k + s.tx, y * s.k + s.ty]), closed: true }] } : {}),
    handles: s.handles ? handlesOf(s) : null,
  };
}

function handlesOf(s: Scene) {
  const f = s.handles!.frame;
  const sf: Frame = { cx: f.cx * s.k + s.tx, cy: f.cy * s.k + s.ty, w: f.w * s.k, h: f.h * s.k, rotation: f.rotation };
  const l = layoutHandles(sf, !!s.handles!.even, [sf.cx, sf.cy]);
  return { corners: cornersOf(sf), squares: l.squares, pivot: l.pivot };
}

function Stage({ scene }: { scene: Scene }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const target = ref.current;
    if (!target) return;
    queue = queue.then(async () => {
      const { app, overlay } = await renderer();
      app.renderer.resize(W, H, scene.dpr);
      overlay.show(null, { ink: '', fill: '' });
      overlay.showSelection(drawOf(scene), scene.dpr, { ink: cssColor('--color-fg-primary'), fill: cssColor('--color-surface-base') });
      app.render();
      target.width = app.canvas.width;
      target.height = app.canvas.height;
      target.getContext('2d')!.drawImage(app.canvas, 0, 0);
    });
  }, [scene]);
  const off = (scene.selected ?? []).every(r => { const q = screen(r, scene); return q.x > W || q.y > H || q.x + q.w < 0 || q.y + q.h < 0; });
  return (
    <figure className="grid gap-1">
      <canvas ref={ref} aria-label="Selection overlay" style={{ width: W, height: H }} className="block border border-line-subtle" />
      <figcaption className="text-micro text-fg-tertiary tabular-nums">
        DPR {scene.dpr} · {(scene.selected ?? []).length} selected{off && (scene.selected ?? []).length ? ' · the selection is off this view' : ''}
      </figcaption>
    </figure>
  );
}

const ART: R = { x: 0, y: 0, w: 300, h: 200 };
const base = (more: Partial<Scene> = {}): Scene => ({ k: 1, tx: 30, ty: 20, dpr: 1, artboard: ART, ...more });
const fifty = Array.from({ length: 50 }, (_, i) => ({ x: 10 + (i % 10) * 28, y: 10 + Math.floor(i / 10) * 36, w: 20, h: 24 }));

const states = (): WorkbenchState[] => [
  { id: 'one', label: 'One selected, another hovered', group: 'Selection', render: () => <Stage scene={base({ selected: [{ x: 40, y: 40, w: 100, h: 80 }], hover: { x: 170, y: 60, w: 90, h: 90 } })} /> },
  { id: 'fifty', label: '50 selected: their box', group: 'Selection', render: () => <Stage scene={base({ selected: fifty })} /> },
  { id: 'tiny', label: 'A 2 px shape selected', group: 'Selection', render: () => <Stage scene={base({ selected: [{ x: 149, y: 99, w: 2, h: 2 }] })} /> },
  { id: 'far', label: 'Selected, 100,000 px away', group: 'Selection', render: () => <Stage scene={base({ selected: [{ x: 100_000, y: 100_000, w: 50, h: 50 }] })} /> },
  { id: 'turned', label: 'A selection turned 37°', group: 'Selection', render: () => <Stage scene={base({ selected: [{ x: 90, y: 50, w: 120, h: 80 }], turn: 37 })} /> },
  { id: 'entered', label: 'Inside a group: the child, the group hovered', group: 'Groups', render: () => <Stage scene={base({ selected: [{ x: 60, y: 60, w: 70, h: 60 }], hover: { x: 40, y: 40, w: 220, h: 120 } })} /> },
  { id: 'artboard', label: 'A selection the size of the artboard (drawn 1 px inside)', group: 'Selection', render: () => <Stage scene={base({ selected: [ART] })} /> },
  { id: 'enclose', label: 'Marquee left to right: encloses (solid)', group: 'Marquee', render: () => <Stage scene={base({ marquee: { x: 20, y: 20, w: 160, h: 120, touch: false }, preview: [{ x: 40, y: 40, w: 100, h: 80 }] })} /> },
  { id: 'touch', label: 'Marquee right to left: touches (dashed)', group: 'Marquee', render: () => <Stage scene={base({ marquee: { x: 100, y: 20, w: 160, h: 120, touch: true }, preview: [{ x: 40, y: 40, w: 100, h: 80 }, { x: 170, y: 60, w: 90, h: 90 }] })} /> },
  { id: 'dpr15', label: 'One selected at DPR 1.5', group: 'Density', render: () => <Stage scene={base({ dpr: 1.5, selected: [{ x: 40.3, y: 40.7, w: 100, h: 80 }], hover: { x: 170, y: 60, w: 90, h: 90 } })} /> },
  { id: 'dpr3', label: 'One selected at DPR 3', group: 'Density', render: () => <Stage scene={base({ dpr: 3, selected: [{ x: 40, y: 40, w: 100, h: 80 }], marquee: { x: 20, y: 20, w: 160, h: 120, touch: true } })} /> },
];

export const SelectOverlayPage = () => <WorkbenchPage states={states} widths={[1200, 320]} height={300} />;

const handleStates = (): WorkbenchState[] => [
  { id: 'one', label: 'One shape', group: 'Handles', render: () => <Stage scene={base({ handles: { frame: { cx: 150, cy: 100, w: 140, h: 90, rotation: 0 } } })} /> },
  { id: 'tiny', label: 'Tiny (10×10): corners only', group: 'Thinning', render: () => <Stage scene={base({ handles: { frame: { cx: 150, cy: 100, w: 15, h: 15, rotation: 0 } } })} /> },
  { id: 'speck', label: 'Under 12 px: no squares, the edges still resize', group: 'Thinning', render: () => <Stage scene={base({ handles: { frame: { cx: 150, cy: 100, w: 8, h: 8, rotation: 0 } } })} /> },
  { id: 'thin', label: 'Thin (1×400 at 40%)', group: 'Thinning', render: () => <Stage scene={base({ k: 0.4, tx: 175, ty: 20, handles: { frame: { cx: 0, cy: 250, w: 1, h: 400, rotation: 0 } } })} /> },
  { id: 'turned', label: 'Turned 37°', group: 'Handles', render: () => <Stage scene={base({ handles: { frame: { cx: 150, cy: 100, w: 140, h: 80, rotation: 37 } } })} /> },
  { id: 'flipped', label: 'Flipped (the frame stays upright)', group: 'Handles', render: () => <Stage scene={base({ outline: [[220, 60], [80, 60], [80, 140], [220, 140]], handles: { frame: { cx: 150, cy: 100, w: 140, h: 80, rotation: 0 } } })} /> },
  { id: 'group', label: 'A group with a turned child: its box, upright', group: 'Handles', render: () => <Stage scene={base({ selected: [{ x: 60, y: 40, w: 180, h: 120 }], turn: 0, handles: { frame: { cx: 150, cy: 100, w: 180, h: 120, rotation: 0 } } })} /> },
  { id: 'even', label: 'With a sketch layer: no side handles', group: 'Handles', render: () => <Stage scene={base({ handles: { frame: { cx: 150, cy: 100, w: 160, h: 100, rotation: 0 }, even: true } })} /> },
  { id: 'locked', label: 'Locked: the outline, no handles', group: 'Handles', render: () => <Stage scene={base({ selected: [{ x: 80, y: 60, w: 140, h: 80 }] })} /> },
  { id: 'dpr3', label: 'Turned 37° at DPR 3', group: 'Density', render: () => <Stage scene={base({ dpr: 3, handles: { frame: { cx: 150, cy: 100, w: 140, h: 80, rotation: 37 } } })} /> },
];

export const TransformHandlesPage = () => <WorkbenchPage states={handleStates} widths={[1200, 320]} height={300} />;
