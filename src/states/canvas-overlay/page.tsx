// State-machine + break-ui workbench for the canvas overlay (1.15): the Pixi transform handles that
// replace the SVG ones. Every state is drawn by one shared Pixi renderer and copied into its own 2D
// canvas, so the page never holds more than one WebGL context. Each stage also works by hand: hover
// shows what the pointer would grab, dragging moves, scales or rotates, arrows nudge.
import { useEffect, useRef, useState } from 'react';
import type { Application } from 'pixi.js';
import { dragTo, hitTest, layout, nudge, startDrag, type Drag, type Grip } from '@/features/canvas/handles';
import { createOverlay, cssColor, type Overlay } from '@/features/canvas/overlay';
import { applyMatrix, placement, type LayerTransform } from '@/lib/transform';
import { WorkbenchPage, type DataSet, type WorkbenchState } from '../workbench';

interface Scene {
  /** Layer picture size and artboard, in artboard px. */
  size: { w: number; h: number };
  artboard: { width: number; height: number };
  transform: LayerTransform;
  locked?: boolean;
  /** Camera zoom and the artboard point at the stage's centre. */
  zoom: number;
  centre?: [number, number];
  dpr: number;
  /** Shown as if the pointer were over this grip (hover) or dragging it. */
  pointer?: { grip: Grip; dragging?: boolean };
}

const W = 360, H = 240;

// ---- One shared renderer ----------------------------------------------------------------------------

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


/** Screen points for the scene: the layer's box corners and anchor, in stage CSS px. */
function project(s: Scene) {
  const m = placement(s.size.w, s.size.h, s.artboard.width, s.artboard.height, s.transform);
  const [cx, cy] = s.centre ?? [s.artboard.width / 2, s.artboard.height / 2];
  const toScreen = (x: number, y: number): [number, number] => {
    const [ax, ay] = applyMatrix(m, x, y);
    return [(ax - cx) * s.zoom + W / 2, (ay - cy) * s.zoom + H / 2];
  };
  const toArt = (sx: number, sy: number): [number, number] => [(sx - W / 2) / s.zoom + cx, (sy - H / 2) / s.zoom + cy];
  const corners = [toScreen(0, 0), toScreen(s.size.w, 0), toScreen(s.size.w, s.size.h), toScreen(0, s.size.h)];
  const anchorArt = applyMatrix(m, s.transform.anchorX * s.size.w, s.transform.anchorY * s.size.h);
  const anchor = toScreen(s.transform.anchorX * s.size.w, s.transform.anchorY * s.size.h);
  return { corners, anchor, anchorArt, toArt };
}

function draw(target: HTMLCanvasElement, s: Scene) {
  queue = queue.then(async () => {
    const { app, overlay } = await renderer();
    app.renderer.resize(W, H, s.dpr);
    const p = project(s);
    overlay.show(layout(p.corners, p.anchor, s.dpr, s.locked), { ink: cssColor('--color-fg-primary'), fill: cssColor('--color-surface-base') });
    app.render();
    target.width = app.canvas.width;
    target.height = app.canvas.height;
    target.getContext('2d')!.drawImage(app.canvas, 0, 0);
  });
}

const CURSOR: Record<Grip, string> = { move: 'move', scale: 'nwse-resize', rotate: 'grab' };

function Stage({ initial }: { initial: Scene }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [scene, setScene] = useState(initial);
  const [grip, setGrip] = useState<Grip | null>(initial.pointer?.grip ?? null);
  const drag = useRef<Drag | null>(null);
  useEffect(() => {
    if (ref.current) draw(ref.current, scene);
  }, [scene]);
  const local = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top] as const;
  };
  const lay = () => {
    const p = project(scene);
    return { p, l: layout(p.corners, p.anchor, scene.dpr, scene.locked) };
  };
  const { p } = lay();
  const far = p.corners.every(([x, y]) => x < -50 || y < -50 || x > W + 50 || y > H + 50);
  return (
    <figure className="grid gap-1">
      <canvas
        ref={ref}
        tabIndex={0}
        aria-label="Transform handles"
        style={{ width: W, height: H, cursor: grip ? CURSOR[grip] : 'default' }}
        className="block border border-line-subtle outline-none focus-visible:outline-2 focus-visible:outline-focus"
        onPointerMove={e => {
          const [x, y] = local(e);
          const d = drag.current;
          if (d) {
            const patch = dragTo(d, p.toArt(x, y), e.shiftKey);
            setScene(s => ({ ...s, transform: { ...s.transform, ...patch } }));
          } else setGrip(hitTest(lay().l, x, y));
        }}
        onPointerDown={e => {
          const [x, y] = local(e);
          const g = hitTest(lay().l, x, y);
          if (!g) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = startDrag(g, p.toArt(x, y), p.anchorArt, scene.transform);
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
        onKeyDown={e => {
          if (scene.locked) return;
          const patch = nudge(e.key, e.shiftKey, scene.transform);
          if (!patch) return;
          e.preventDefault();
          setScene(s => ({ ...s, transform: { ...s.transform, ...patch } }));
        }}
      />
      <figcaption className="text-micro text-fg-tertiary tabular-nums">
        DPR {scene.dpr} · {formatZoom(scene.zoom)} · x {Math.round(scene.transform.x)} y {Math.round(scene.transform.y)} · {Math.round(scene.transform.scale * 100)}% · {Math.round(scene.transform.rotation)}° · {scene.locked ? 'locked' : (grip ?? 'nothing under the pointer')}
        {far && ' · the layer is off this view'}
      </figcaption>
    </figure>
  );
}

const formatZoom = (k: number) => (k >= 1 ? `${Math.round(k * 100)}%` : `${Number((k * 100).toPrecision(2))}%`);

const T = (t: Partial<LayerTransform> = {}): LayerTransform => ({ x: 0, y: 0, scale: 0.5, rotation: 0, anchorX: 0.5, anchorY: 0.5, ...t });

function states(data: DataSet): WorkbenchState[] {
  const worst = data === 'worst';
  // Worst data: a tiny layer, an odd artboard, fractional everything.
  const base: Scene = worst
    ? { size: { w: 3, h: 1 }, artboard: { width: 7, height: 3 }, transform: T({ scale: 1, x: 0.37 }), zoom: 37.3, dpr: 1.25 }
    : { size: { w: 400, h: 300 }, artboard: { width: 800, height: 600 }, transform: T(), zoom: 0.5, dpr: 1 };
  const s = (id: string, label: string, group: string, over: Partial<Scene>): WorkbenchState => ({ id, label, group, render: () => <Stage initial={{ ...base, ...over }} /> });
  return [
    s('idle', 'Idle', 'State', {}),
    s('hover-move', 'Hover: inside the box (move)', 'State', { pointer: { grip: 'move' } }),
    s('hover-scale', 'Hover: a corner (scale)', 'State', { pointer: { grip: 'scale' } }),
    s('hover-rotate', 'Hover: the knob (rotate)', 'State', { pointer: { grip: 'rotate' } }),
    s('drag-move', 'Dragging: moved 120, −40', 'State', { transform: { ...base.transform, x: 120, y: -40 }, pointer: { grip: 'move', dragging: true } }),
    s('drag-scale', 'Dragging: scaled to 85%', 'State', { transform: { ...base.transform, scale: 0.85 }, pointer: { grip: 'scale', dragging: true } }),
    s('drag-rotate', 'Dragging: rotated 30° (Shift: 15° steps)', 'State', { transform: { ...base.transform, rotation: 30 }, pointer: { grip: 'rotate', dragging: true } }),
    s('locked', 'Locked: dashed box, no handles', 'State', { locked: true }),
    s('rotated', 'A rotated layer (37.5°)', 'Layer', { transform: { ...base.transform, rotation: 37.5 } }),
    s('far', 'A layer 100,000 px away (the camera on it)', 'Layer', { transform: { ...base.transform, x: 100_000, y: -100_000 }, centre: [base.artboard.width / 2 + 100_000, base.artboard.height / 2 - 100_000] }),
    ...[1, 1.25, 1.5, 2, 3].map(dpr => s(`dpr-${dpr}`, `DPR ${dpr}`, 'Screen density', { dpr, transform: { ...base.transform, rotation: dpr === 1.5 ? 12 : 0 } })),
    s('zoom-1', 'Zoom 1%', 'Zoom', { zoom: 0.01, transform: { ...base.transform, scale: 1 } }),
    s('zoom-100', 'Zoom 100%', 'Zoom', { zoom: 1, transform: { ...base.transform, scale: 0.4 } }),
    s('zoom-6400', 'Zoom 6400% (a corner in view)', 'Zoom', { zoom: 64, centre: [base.artboard.width * 0.25 + 1, base.artboard.height * 0.25 + 1] }),
  ];
}

export const CanvasOverlayPage = () => <WorkbenchPage states={states} widths={[420]} height={300} />;
