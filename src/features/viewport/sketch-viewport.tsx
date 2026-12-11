import 'pixi.js/advanced-blend-modes';
import { Application, Container, Graphics, ImageSource, Matrix, Sprite, Texture } from 'pixi.js';
import { memo, useEffect, useRef, useState, type CSSProperties } from 'react';
import { cn } from '@/design-system/cn';
import { Button } from '@/design-system/components/button';
import { Badge, EmptyState, Message, Spinner } from '@/design-system/components/feedback';
import type { BlendMode } from '@/lib/document';
import type { FrameSource, SketchProblem, SketchStatus } from '@/lib/sketch-types';
import { exposeForTests } from '@/lib/dev-hook';
import { contexts, frameDeltas, owned } from '@/lib/perf';
import { applyMatrix, IDENTITY, placement, type LayerTransform } from '@/lib/transform';

export interface ViewLayer {
  id: string;
  name: string;
  visible: boolean;
  opacity: number;
  blend: BlendMode;
  status: SketchStatus;
  frames: FrameSource | null;
  /** Where it sits on the artboard, at the frame showing. */
  transform?: LayerTransform;
  /** The layer above that masks this one. */
  maskedBy?: { id: string; inverted: boolean } | null;
  /** A mask: not drawn itself; used by the layer below. */
  isMask?: boolean;
}

export interface SketchViewportProps {
  /** Bottom to top. */
  layers: readonly ViewLayer[];
  artboard: { width: number; height: number };
  /** The layer whose problem is shown when several have one. */
  selectedId: string | null;
  onRestart?: (id: string) => void;
  onNewLayer?: () => void;
  /** A layer shows a quick redraw while its exact frame is replayed in the background. */
  refining?: boolean;
  /** Draws move, scale and rotate handles on the selected layer and reports drags. */
  onTransform?: (id: string, patch: Partial<LayerTransform>) => void;
  /** The selected layer cannot be moved (locked, or in a locked group). */
  selectedLocked?: boolean;
  className?: string;
}

interface Layout {
  x: number;
  y: number;
  w: number;
  h: number;
  zoom: number;
  labelW: number;
}

interface Slot {
  sprite: Sprite | null;
  w: number;
  h: number;
  off: () => void;
  frames: FrameSource | null;
  transform: LayerTransform;
}

interface Scene {
  app: Application;
  board: Container;
  slots: Map<string, Slot>;
  relayout: () => void;
  fit: (slot: Slot) => void;
  /** Render on the next display frame; several pictures arriving in one frame cost one render. */
  requestRender: () => void;
}

const PAD = 48;
const MAX_ZOOM = 8;
const LABEL_MIN = 240;
/** A token as a hex colour for Pixi: tokens are authored in OKLCH, so let the browser resolve them. */
const cssVar = (name: string): string => {
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const c = new OffscreenCanvas(1, 1).getContext('2d');
  if (!c || !raw) return '#000000';
  c.fillStyle = raw;
  c.fillRect(0, 0, 1, 1);
  const [r, g, b] = c.getImageData(0, 0, 1, 1).data;
  return `#${[r, g, b].map(v => v!.toString(16).padStart(2, '0')).join('')}`;
};

/** 46%, 6.3%, 0.4%: whole numbers from 10% up, one decimal below, never a misleading 0%. */
export function formatZoom(zoom: number): string {
  const pct = zoom * 100;
  if (pct >= 10) return `${Math.round(pct)}%`;
  return `${Math.max(0.1, Math.round(pct * 10) / 10)}%`;
}

function closeSprite(slot: Slot) {
  if (!slot.sprite) return;
  (slot.sprite.texture.source.resource as ImageBitmap | undefined)?.close();
  owned.remove(slot.w, slot.h);
  slot.sprite.texture.destroy(true);
  slot.sprite.destroy();
  slot.sprite = null;
}

/** The canvas: the artboard fitted to the panel, every visible layer composited on it, and status overlays. */
/** Memoized: it re-renders when its layers, size or problems change, not on every editor render. */
export const SketchViewport = memo(SketchViewportView);

function SketchViewportView({ layers, artboard, selectedId, onRestart, onNewLayer, refining = false, onTransform, selectedLocked = false, className }: SketchViewportProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const scene = useRef<Scene | null>(null);
  const [layout, setLayout] = useState<Layout | null>(null);
  /** Each layer's picture size, for the handles. */
  const [sizes, setSizes] = useState<Record<string, { w: number; h: number }>>({});
  const [ready, setReady] = useState(false);
  const art = useRef(artboard);
  useEffect(() => {
    art.current = artboard;
  }, [artboard]);

  // The Pixi scene, created once per mount. Renders on demand: a new frame, a resize, a layer change.
  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    let disposed = false;
    let ro: ResizeObserver | undefined;
    let current: Layout | null = null;
    const board = new Container();
    const mask = new Graphics();
    const outline = new Graphics();
    const slots = new Map<string, Slot>();

    const fit = (slot: Slot) => {
      const L = current;
      if (!slot.sprite || !slot.w || !L) return;
      const { width: AW, height: AH } = art.current;
      // Each layer is fitted inside the artboard (contain) and centred, then moved, scaled and rotated.
      const m = placement(slot.w, slot.h, AW, AH, slot.transform);
      const z = L.zoom;
      slot.sprite.setFromMatrix(new Matrix(m[0] * z, m[1] * z, m[2] * z, m[3] * z, m[4] * z + L.x, m[5] * z + L.y));
      // Smooth scaling: a 400 × 400 sketch on a 1080 artboard should look like artwork, not pixel art.
      if (slot.sprite.texture.source.scaleMode !== 'linear') slot.sprite.texture.source.scaleMode = 'linear';
    };

    const relayout = () => {
      const sc = scene.current;
      if (!sc) return;
      const W = el.clientWidth;
      const H = el.clientHeight;
      const { width: AW, height: AH } = art.current;
      const zoom = Math.max(0.0001, Math.min(MAX_ZOOM, (W - PAD * 2) / AW, (H - PAD * 2) / AH));
      const w = Math.max(1, Math.round(AW * zoom));
      const h = Math.max(1, Math.round(AH * zoom));
      const x = Math.round((W - w) / 2);
      const y = Math.round((H - h) / 2);
      current = { x, y, w, h, zoom, labelW: Math.max(0, Math.min(Math.max(w, LABEL_MIN), W - x - 16)) };
      mask.clear().rect(x, y, w, h).fill(0xffffff);
      outline.clear().rect(x - 0.5, y - 0.5, w + 1, h + 1).stroke({ width: 1, color: cssVar('--color-line-subtle') });
      for (const slot of slots.values()) fit(slot);
      setLayout(current);
      sc.app.render();
    };

    void (async () => {
      const app = new Application();
      await app.init({
        width: Math.max(1, el.clientWidth),
        height: Math.max(1, el.clientHeight),
        background: cssVar('--color-canvas-ground'),
        resolution: window.devicePixelRatio || 1,
        autoDensity: true,
        autoStart: false,
        antialias: false,
        useBackBuffer: true, // the advanced blend modes (overlay, difference, lighten, darken) read the back buffer
        preference: 'webgl',
      });
      if (disposed) {
        app.destroy(true);
        return;
      }
      contexts.acquire('viewport');
      app.canvas.setAttribute('aria-hidden', 'true');
      app.canvas.classList.add('block', 'size-full');
      el.prepend(app.canvas);
      board.mask = mask;
      app.stage.addChild(board, mask, outline);
      let raf = 0;
      let lastFrame = 0;
      const requestRender = () => {
        if (raf) return;
        raf = requestAnimationFrame(now => {
          raf = 0;
          if (scene.current?.app !== app) return;
          app.render();
          // Frame timing for the HUD and speed tests: gaps over 250 ms are pauses, not slow frames.
          if (lastFrame && now - lastFrame < 250) frameDeltas.push(now - lastFrame);
          lastFrame = now;
        });
      };
      scene.current = { app, board, slots, relayout, fit, requestRender };
      // Tests read the artboard as shown: drawn now, then copied in the same task, before the buffer clears.
      exposeForTests('readComposite', () => {
        const L = current;
        if (!L) return null;
        app.render();
        const r = app.renderer.resolution;
        const out = document.createElement('canvas');
        out.width = Math.round(L.w * r);
        out.height = Math.round(L.h * r);
        out.getContext('2d')!.drawImage(app.canvas, L.x * r, L.y * r, out.width, out.height, 0, 0, out.width, out.height);
        return { png: out.toDataURL('image/png'), zoom: L.zoom, width: out.width, height: out.height, artboard: art.current };
      });
      ro = new ResizeObserver(() => {
        app.renderer.resize(Math.max(1, el.clientWidth), Math.max(1, el.clientHeight));
        relayout();
      });
      ro.observe(el);
      setReady(true);
    })();

    return () => {
      disposed = true;
      ro?.disconnect();
      for (const slot of slots.values()) {
        slot.off();
        closeSprite(slot);
      }
      slots.clear();
      if (scene.current) {
        scene.current.app.destroy(true, { children: true, texture: true });
        contexts.release('viewport');
      }
      scene.current = null;
      setReady(false);
    };
  }, []);

  useEffect(() => {
    scene.current?.relayout();
  }, [artboard.width, artboard.height, ready]);

  // One slot per layer: frames in, then order, visibility, opacity and blend applied to the board.
  useEffect(() => {
    const sc = scene.current;
    if (!sc || !ready) return;
    const applyOrder = () => {
      sc.board.removeChildren();
      for (const layer of layers) {
        const slot = sc.slots.get(layer.id);
        const sp = slot?.sprite;
        if (!slot || !sp) continue;
        const t = layer.transform ?? IDENTITY;
        if (slot.transform !== t) {
          slot.transform = t;
          sc.fit(slot);
        }
        sp.visible = layer.visible || !!layer.isMask;
        sp.alpha = layer.isMask ? 1 : layer.opacity;
        sp.blendMode = layer.isMask ? 'normal' : layer.blend;
        sc.board.addChild(sp);
      }
      // Masks: white shows, black hides (red × alpha); a sprite used as a mask is not drawn itself.
      for (const layer of layers) {
        const sp = sc.slots.get(layer.id)?.sprite;
        if (!sp) continue;
        const by = layer.maskedBy ? sc.slots.get(layer.maskedBy.id)?.sprite : null;
        if (by) sp.setMask({ mask: by, inverse: layer.maskedBy!.inverted });
        else if (sp.mask) sp.mask = null;
        if (layer.isMask && !layers.some(l => l.maskedBy?.id === layer.id && sc.slots.get(l.id)?.sprite)) sp.visible = false;
      }
      sc.app.render();
    };
    const subscribe = (slot: Slot, frames: FrameSource | null): (() => void) => {
      if (!frames) return () => {};
      return frames.subscribe((bitmap, info) => {
        if (scene.current !== sc) {
          bitmap.close();
          return;
        }
        if (!slot.sprite || info.width !== slot.w || info.height !== slot.h) {
          closeSprite(slot);
          owned.add(info.width, info.height);
          slot.sprite = new Sprite(new Texture({ source: new ImageSource({ resource: bitmap, scaleMode: 'linear' }) }));
          slot.w = info.width;
          slot.h = info.height;
          const id = [...sc.slots].find(([, x]) => x === slot)?.[0];
          if (id) setSizes(s => (s[id]?.w === info.width && s[id]?.h === info.height ? s : { ...s, [id]: { w: info.width, h: info.height } }));
          sc.fit(slot);
          applyOrder();
          return;
        }
        const src = slot.sprite.texture.source;
        const old = src.resource as ImageBitmap;
        src.resource = bitmap;
        src.update();
        old.close();
        sc.requestRender();
      });
    };

    const ids = new Set(layers.map(l => l.id));
    for (const [id, slot] of sc.slots) {
      if (ids.has(id)) continue;
      slot.off();
      closeSprite(slot);
      sc.slots.delete(id);
    }
    for (const layer of layers) {
      const slot = sc.slots.get(layer.id);
      if (!slot) {
        const fresh: Slot = { sprite: null, w: 0, h: 0, off: () => {}, frames: layer.frames, transform: layer.transform ?? IDENTITY };
        fresh.off = subscribe(fresh, layer.frames);
        sc.slots.set(layer.id, fresh);
      } else if (slot.frames !== layer.frames) {
        // A restarted layer keeps showing its last picture until the new run sends one.
        slot.off();
        slot.frames = layer.frames;
        slot.off = subscribe(slot, layer.frames);
      }
    }
    applyOrder();
  }, [layers, ready]);

  const problemLayer = layers.find(l => l.id === selectedId && isProblem(l.status)) ?? layers.find(l => isProblem(l.status));
  const problem = problemLayer && isProblem(problemLayer.status) ? problemLayer.status : null;
  const failing = layers.filter(l => isProblem(l.status)).length;
  const booting = layers.length > 0 && layers.every(l => l.status.kind === 'booting');

  return (
    <div className={cn('grid min-h-0 min-w-0 grid-rows-[auto_minmax(0,1fr)] bg-canvas-ground', className)}>
      {/* A problem docks above the canvas instead of floating over it, so it never hides the art. */}
      {problem && problemLayer && (
        <div className="border-b border-line-subtle p-3">
          <SketchProblemMessage layerName={problemLayer.name} status={problem} others={failing - 1} onRestart={onRestart && (() => onRestart(problemLayer.id))} />
        </div>
      )}
      <div ref={hostRef} className="relative row-start-2 min-h-0 min-w-0 overflow-hidden">
        {layout && layers.length > 0 && (
          <span
            className="absolute start-(--x) top-(--y) flex w-(--w) -translate-y-full gap-2 pb-2 text-caption text-fg-tertiary"
            style={{ '--x': `${layout.x}px`, '--y': `${layout.y}px`, '--w': `${layout.labelW}px` } as CSSProperties}
          >
            <span className="truncate">Artboard</span>
            <span className="shrink-0 tabular-nums">
              {artboard.width} × {artboard.height}
            </span>
          </span>
        )}

        {layout && onTransform && (() => {
          const sel = layers.find(l => l.id === selectedId);
          const size = sel && sizes[sel.id];
          if (!sel || !size || !(sel.visible || sel.isMask)) return null;
          return <TransformHandles key={sel.id} name={sel.name} size={size} artboard={artboard} layout={layout} transform={sel.transform ?? IDENTITY} locked={selectedLocked} onChange={patch => onTransform(sel.id, patch)} />;
        })()}

        {layout && (
          <div className="absolute end-4 bottom-4 flex gap-2">
            {refining && (
              <Badge>
                Refining<span className="visually-hidden">: showing a quick redraw while the exact frame is replayed</span>
              </Badge>
            )}
            <Badge>{formatZoom(layout.zoom)}</Badge>
          </div>
        )}

        {layers.length === 0 && (
          <div className="absolute inset-0 grid place-items-center">
            <EmptyState
              title="The artboard is empty"
              action={
                onNewLayer && (
                  <Button variant="primary" icon="plus" onClick={onNewLayer}>
                    Add layer
                  </Button>
                )
              }
            >
              Add a layer from a preset and shape it with sliders, or start from a blank p5 or canvas sketch.
            </EmptyState>
          </div>
        )}

        {layers.length > 0 && layers.every(l => !l.visible) && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center">
            <span className="text-ui text-fg-secondary">
              {layers.length === 1 ? 'The only layer is hidden.' : `All ${layers.length} layers are hidden.`} Show one in the Layers panel.
            </span>
          </div>
        )}

        {booting && (
          <div className="absolute inset-0 grid place-items-center">
            <span className="flex items-center gap-3 text-ui text-fg-secondary">
              <Spinner label="Starting sketch" />
              Starting {layers.length === 1 ? 'sketch' : `${layers.length} sketches`}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

type Drag =
  | { kind: 'move'; x0: number; y0: number; t0: LayerTransform }
  | { kind: 'scale'; ax: number; ay: number; d0: number; t0: LayerTransform }
  | { kind: 'rotate'; ax: number; ay: number; a0: number; t0: LayerTransform };

/**
 * The selected layer's box on the artboard: drag inside to move, a corner to scale around the anchor,
 * the round handle to rotate (Shift: 15° steps). Arrows nudge by 1 (Shift: 10) when focused.
 */
function TransformHandles({ name, size, artboard, layout, transform, locked, onChange }: { name: string; size: { w: number; h: number }; artboard: { width: number; height: number }; layout: Layout; transform: LayerTransform; locked: boolean; onChange: (patch: Partial<LayerTransform>) => void }) {
  const drag = useRef<Drag | null>(null);
  const m = placement(size.w, size.h, artboard.width, artboard.height, transform);
  const toScreen = (x: number, y: number): [number, number] => {
    const [ax, ay] = applyMatrix(m, x, y);
    return [layout.x + ax * layout.zoom, layout.y + ay * layout.zoom];
  };
  const corners = [toScreen(0, 0), toScreen(size.w, 0), toScreen(size.w, size.h), toScreen(0, size.h)];
  const anchor = toScreen(transform.anchorX * size.w, transform.anchorY * size.h);
  const topMid = toScreen(size.w / 2, 0);
  // The rotate handle sits 24px out from the top edge, along the layer's own "up".
  const bottomMid = toScreen(size.w / 2, size.h);
  const upX = topMid[0] - bottomMid[0], upY = topMid[1] - bottomMid[1];
  const len = Math.hypot(upX, upY) || 1;
  const rot: [number, number] = [topMid[0] + (upX / len) * 24, topMid[1] + (upY / len) * 24];
  const local = (e: React.PointerEvent) => {
    const r = (e.currentTarget as Element).closest('svg')!.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top] as const;
  };
  const start = (kind: Drag['kind']) => (e: React.PointerEvent) => {
    if (locked || e.button !== 0) return;
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    const [px, py] = local(e);
    const t0 = transform;
    drag.current =
      kind === 'move'
        ? { kind, x0: px, y0: py, t0 }
        : kind === 'scale'
          ? { kind, ax: anchor[0], ay: anchor[1], d0: Math.max(1, Math.hypot(px - anchor[0], py - anchor[1])), t0 }
          : { kind, ax: anchor[0], ay: anchor[1], a0: Math.atan2(py - anchor[1], px - anchor[0]), t0 };
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const [px, py] = local(e);
    if (d.kind === 'move') {
      let dx = (px - d.x0) / layout.zoom, dy = (py - d.y0) / layout.zoom;
      if (e.shiftKey) {
        // Along one axis.
        if (Math.abs(dx) > Math.abs(dy)) dy = 0;
        else dx = 0;
      }
      onChange({ x: Math.round(d.t0.x + dx), y: Math.round(d.t0.y + dy) });
    } else if (d.kind === 'scale') {
      const k = Math.hypot(px - d.ax, py - d.ay) / d.d0;
      onChange({ scale: Math.round(Math.max(0.01, d.t0.scale * k) * 1000) / 1000 });
    } else {
      let deg = d.t0.rotation + ((Math.atan2(py - d.ay, px - d.ax) - d.a0) * 180) / Math.PI;
      deg = e.shiftKey ? Math.round(deg / 15) * 15 : Math.round(deg * 10) / 10;
      onChange({ rotation: deg });
    }
  };
  const end = () => {
    drag.current = null;
  };
  const key = (e: React.KeyboardEvent) => {
    if (locked) return;
    const step = e.shiftKey ? 10 : 1;
    const dir: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const d = dir[e.key];
    if (!d) return;
    e.preventDefault();
    onChange({ x: transform.x + d[0], y: transform.y + d[1] });
  };
  const pts = corners.map(p => p.join(',')).join(' ');
  return (
    <svg
      className="transform-handles"
      data-locked={locked || undefined}
      tabIndex={0}
      role="application"
      aria-label={`${name} on the artboard: X ${Math.round(transform.x)}, Y ${Math.round(transform.y)}, scale ${Math.round(transform.scale * 100)}%, rotation ${Math.round(transform.rotation)}°.${locked ? ' Locked.' : ' Arrow keys move it; Shift moves 10.'}`}
      onKeyDown={key}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
    >
      <polygon className="transform-handles__box" points={pts} onPointerDown={start('move')} />
      {!locked && (
        <>
          <line className="transform-handles__stem" x1={topMid[0]} y1={topMid[1]} x2={rot[0]} y2={rot[1]} />
          <circle className="transform-handles__rotate" cx={rot[0]} cy={rot[1]} r={4.5} onPointerDown={start('rotate')}>
            <title>Rotate (Shift: 15° steps)</title>
          </circle>
          {corners.map(([x, y], i) => (
            <rect key={i} className="transform-handles__corner" x={x - 3.5} y={y - 3.5} width={7} height={7} onPointerDown={start('scale')}>
              <title>Scale</title>
            </rect>
          ))}
          <path className="transform-handles__anchor" d={`M${anchor[0] - 5} ${anchor[1]}h10M${anchor[0]} ${anchor[1] - 5}v10`} />
        </>
      )}
    </svg>
  );
}

/** The failing layer's name, on one line: long names never stretch the banner. */
function LayerName({ name }: { name: string }) {
  return (
    <span className="block truncate text-fg-tertiary" title={name}>
      Layer <bdi className="text-fg-secondary">{name}</bdi>
    </span>
  );
}

function isProblem(s: SketchStatus): s is SketchProblem {
  return s.kind === 'error' || s.kind === 'hung';
}

const NEXT: Record<'load' | 'setup' | 'draw', string> = {
  load: 'Fix the code, then run it again.',
  setup: 'Nothing was drawn. Fix the code, then run it again.',
  draw: 'The last good frame stays on the artboard. Fix the code, then run it again.',
};

export function SketchProblemMessage({ layerName, status, others = 0, onRestart }: { layerName: string; status: SketchProblem; others?: number; onRestart?: () => void }) {
  const restart = onRestart && (
    <Button size="sm" icon="loop" onClick={onRestart}>
      Restart layer
    </Button>
  );
  const more = others > 0 ? ` ${others === 1 ? 'One other layer also has' : `${others} other layers also have`} a problem.` : '';
  if (status.kind === 'hung') {
    const seconds = Math.round(status.afterMs / 1000);
    return (
      <Message tone="error" announce="alert" title="Stopped responding" actions={restart}>
        <LayerName name={layerName} />
        {status.phase === 'setup'
          ? `setup() ran for ${seconds} s without finishing, so it was stopped. Look for a loop that never ends, then restart the layer.`
          : `A frame took longer than ${seconds} s, so the layer was stopped. The last good frame stays on the artboard. Look for a loop that never ends, then restart the layer.`}
        {more}
      </Message>
    );
  }
  const where = status.phase === 'load' ? 'while loading' : `in ${status.phase}()`;
  const line = status.line ? ` on line ${status.line}` : '';
  const first = status.message.split(/\r?\n/)[0]?.trim() || status.name;
  return (
    <Message tone="error" announce="alert" title={`${status.name} ${where}${line}`} actions={restart}>
      <LayerName name={layerName} />
      <code className="block text-fg-primary wrap-anywhere">{first}</code>
      <span className="mt-1 block">
        {NEXT[status.phase]}
        {more}
      </span>
    </Message>
  );
}
