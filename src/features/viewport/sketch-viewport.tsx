import { Application, Container, Graphics, ImageSource, Sprite, Texture } from 'pixi.js';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { cn } from '@/design-system/cn';
import { Button } from '@/design-system/components/button';
import { Badge, EmptyState, Message, Spinner } from '@/design-system/components/feedback';
import type { FrameSource, SketchStatus } from '@/lib/sketch-types';

export interface SketchViewportProps {
  status: SketchStatus;
  /** Pictures from the sketch. Null when nothing runs. */
  frames: FrameSource | null;
  /** The layer's name, shown above the artboard. */
  name: string;
  onRestart?: () => void;
  onNewSketch?: () => void;
  className?: string;
}

interface Layout {
  x: number;
  y: number;
  w: number;
  h: number;
  zoom: number;
  artW: number;
  artH: number;
  /** Room for the name label: at least LABEL_MIN wide, so a tiny artboard keeps its name. */
  labelW: number;
}

const PAD = 48;
const MAX_ZOOM = 8;
const LABEL_MIN = 240;

/** 46%, 6.3%, 0.4%: whole numbers from 10% up, one decimal below, never a misleading 0%. */
export function formatZoom(zoom: number): string {
  const pct = zoom * 100;
  if (pct >= 10) return `${Math.round(pct)}%`;
  return `${Math.max(0.1, Math.round(pct * 10) / 10)}%`;
}
const cssVar = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** The canvas area: the artboard fitted to the panel, the sketch's frames on it, and status overlays. */
export function SketchViewport({ status, frames, name, onRestart, onNewSketch, className }: SketchViewportProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<Layout | null>(null);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    let disposed = false;
    let app: Application | null = null;
    let off: (() => void) | undefined;
    let ro: ResizeObserver | undefined;
    const art = { w: 0, h: 0 };
    let sprite: Sprite | null = null;
    const stage = new Container();
    const outline = new Graphics();

    const relayout = () => {
      if (!app || !art.w) return;
      const W = el.clientWidth;
      const H = el.clientHeight;
      // Fit inside the panel with a margin. Small artboards scale up too (to 800%), drawn with nearest
      // sampling past 100% so enlarged pixels stay crisp squares rather than blur.
      const zoom = Math.max(0.0001, Math.min(MAX_ZOOM, (W - PAD * 2) / art.w, (H - PAD * 2) / art.h));
      const w = Math.max(1, Math.round(art.w * zoom));
      const h = Math.max(1, Math.round(art.h * zoom));
      const x = Math.round((W - w) / 2);
      const y = Math.round((H - h) / 2);
      if (sprite) {
        sprite.position.set(x, y);
        sprite.width = w;
        sprite.height = h;
        const mode = zoom > 1 ? 'nearest' : 'linear';
        if (sprite.texture.source.scaleMode !== mode) sprite.texture.source.scaleMode = mode;
      }
      outline.clear().rect(x - 0.5, y - 0.5, w + 1, h + 1).stroke({ width: 1, color: cssVar('--color-line-subtle') });
      const labelW = Math.max(0, Math.min(Math.max(w, LABEL_MIN), W - x - 16));
      setLayout({ x, y, w, h, zoom, artW: art.w, artH: art.h, labelW });
      app.render();
    };

    void (async () => {
      const a = new Application();
      await a.init({
        width: Math.max(1, el.clientWidth),
        height: Math.max(1, el.clientHeight),
        background: cssVar('--color-canvas-ground'),
        resolution: window.devicePixelRatio || 1,
        autoDensity: true,
        autoStart: false,
        antialias: false,
        preference: 'webgl',
      });
      if (disposed) {
        a.destroy(true);
        return;
      }
      app = a;
      a.canvas.setAttribute('aria-hidden', 'true');
      a.canvas.classList.add('block', 'size-full');
      el.prepend(a.canvas);
      a.stage.addChild(stage, outline);

      ro = new ResizeObserver(() => {
        if (!app) return;
        app.renderer.resize(Math.max(1, el.clientWidth), Math.max(1, el.clientHeight));
        relayout();
      });
      ro.observe(el);

      off = frames?.subscribe((bitmap, info) => {
        if (!app) {
          bitmap.close();
          return;
        }
        if (!sprite || info.width !== art.w || info.height !== art.h) {
          sprite?.texture.destroy(true);
          sprite?.destroy();
          sprite = new Sprite(new Texture({ source: new ImageSource({ resource: bitmap, scaleMode: 'linear' }) }));
          stage.addChild(sprite);
          art.w = info.width;
          art.h = info.height;
          relayout();
          return;
        }
        const source = sprite.texture.source;
        const old = source.resource as ImageBitmap;
        source.resource = bitmap;
        source.update();
        old.close();
        app.render();
      });
    })();

    return () => {
      disposed = true;
      off?.();
      ro?.disconnect();
      if (app) {
        (sprite?.texture.source.resource as ImageBitmap | undefined)?.close();
        app.destroy(true, { children: true, texture: true });
      }
    };
  }, [frames]);

  const problem = status.kind === 'error' || status.kind === 'hung' ? status : null;
  return (
    <div className={cn('grid min-h-0 min-w-0 grid-rows-[auto_minmax(0,1fr)] bg-canvas-ground', className)}>
      {/* The problem docks above the canvas instead of floating over it, so it never hides the art. */}
      {problem && (
        <div className="border-b border-line-subtle p-3">
          <SketchProblem status={problem} onRestart={onRestart} />
        </div>
      )}
      <div ref={hostRef} className="relative row-start-2 min-h-0 min-w-0 overflow-hidden">
        {layout && status.kind !== 'empty' && (
          <span
            className="absolute start-(--x) top-(--y) flex w-(--w) -translate-y-full gap-2 pb-2 text-caption text-fg-tertiary"
            style={{ '--x': `${layout.x}px`, '--y': `${layout.y}px`, '--w': `${layout.labelW}px` } as CSSProperties}
          >
            <span className="truncate" title={name}>
              {name}
            </span>
            <span className="shrink-0 tabular-nums">
              {layout.artW} × {layout.artH}
            </span>
          </span>
        )}

        {layout && <Badge className="absolute end-4 bottom-4">{formatZoom(layout.zoom)}</Badge>}

        {status.kind === 'empty' && (
          <div className="absolute inset-0 grid place-items-center">
            <EmptyState
              title="No sketch on the artboard"
              action={
                onNewSketch && (
                  <Button variant="primary" icon="plus" onClick={onNewSketch}>
                    New sketch
                  </Button>
                )
              }
            >
              Paste p5 or canvas code into a new sketch and it runs here.
            </EmptyState>
          </div>
        )}

        {status.kind === 'booting' && (
          <div className="absolute inset-0 grid place-items-center">
            <span className="flex items-center gap-3 text-ui text-fg-secondary">
              <Spinner label="Starting sketch" />
              Starting sketch
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

const NEXT: Record<'load' | 'setup' | 'draw', string> = {
  load: 'Fix the code, then restart the sketch.',
  setup: 'Nothing was drawn. Fix the code, then restart the sketch.',
  draw: 'The last good frame stays on the artboard. Fix the code, then restart the sketch.',
};

function SketchProblem({ status, onRestart }: { status: Extract<SketchStatus, { kind: 'error' | 'hung' }>; onRestart?: () => void }) {
  const restart = onRestart && (
    <Button size="sm" icon="loop" onClick={onRestart}>
      Restart sketch
    </Button>
  );
  const seconds = status.kind === 'hung' ? Math.round(status.afterMs / 1000) : 0;
  if (status.kind === 'hung') {
    return (
      <Message tone="error" announce="alert" title="The sketch stopped responding" actions={restart}>
        {status.phase === 'setup'
          ? `setup() ran for ${seconds} s without finishing, so it was stopped. Look for a loop that never ends, then restart the sketch.`
          : `A frame took longer than ${seconds} s, so the sketch was stopped. The last good frame stays on the artboard. Look for a loop that never ends, then restart the sketch.`}
      </Message>
    );
  }
  const where = status.phase === 'load' ? 'while loading' : `in ${status.phase}()`;
  const line = status.line ? ` on line ${status.line}` : '';
  // Engines append stack lines to some messages; the first line is the error, the line number is above.
  const first = status.message.split(/\r?\n/)[0]?.trim() || status.name;
  return (
    <Message tone="error" announce="alert" title={`${status.name} ${where}${line}`} actions={restart}>
      <code className="block text-fg-primary wrap-anywhere">{first}</code>
      <span className="mt-1 block">{NEXT[status.phase]}</span>
    </Message>
  );
}
