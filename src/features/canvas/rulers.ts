// The rulers (2.12, X §3.5): 20 px strips along the canvas's top and left edges, in art px with 0 at the
// artboard's top-left. Marks and labels come from Graphite's ruler (geometry/ports/graphite-ruler); the
// strips are 2D canvases at device resolution, drawn again on every pan, zoom, pointer move and
// selection change. They mark the pointer, shade the selection's extent, and show each guide; a press
// on one starts a new guide (the guides controller listens through `onDown`).
import { MAJOR_MARK_THICKNESS, RULER_THICKNESS, rulerLabels, rulerMarks, rulerSpacing } from '@/features/geometry/ports/graphite-ruler';
import type { Guide } from '@/features/document/types';
import { cssColor } from './css-color';

export interface RulerState {
  /** World point p shows at p·k + (x, y), canvas px. */
  cam: { k: number; x: number; y: number };
  viewport: { w: number; h: number };
  dpr: number;
  /** The pointer, canvas px, or null when it is off the canvas. */
  cursor: { x: number; y: number } | null;
  /** The selection's extent, canvas px, or null. */
  extent: { x0: number; y0: number; x1: number; y1: number } | null;
  guides: readonly Guide[];
}

export interface Rulers {
  draw(s: RulerState): void;
  setShown(on: boolean): void;
  readonly shown: boolean;
  /** A press on a ruler: 'top' makes a horizontal guide (y), 'left' a vertical one (x). */
  onDown(fn: ((which: 'top' | 'left', e: PointerEvent) => void) | null): void;
  destroy(): void;
}

export function createRulers(host: HTMLElement): Rulers {
  const make = (which: 'top' | 'left') => {
    const c = document.createElement('canvas');
    c.className = `canvas-ruler canvas-ruler--${which}`;
    c.dataset.ruler = which;
    c.setAttribute('aria-hidden', 'true');
    host.appendChild(c);
    return c;
  };
  const top = make('top'), left = make('left');
  const corner = document.createElement('div');
  corner.className = 'canvas-ruler-corner';
  corner.setAttribute('aria-hidden', 'true');
  host.appendChild(corner);
  let shown = true;
  let down: ((which: 'top' | 'left', e: PointerEvent) => void) | null = null;
  // A press on a ruler is the ruler's: the canvas's tools (a marquee) never see it.
  const onTop = (e: PointerEvent) => {
    e.stopPropagation();
    down?.('top', e);
  };
  const onLeft = (e: PointerEvent) => {
    e.stopPropagation();
    down?.('left', e);
  };
  top.addEventListener('pointerdown', onTop);
  left.addEventListener('pointerdown', onLeft);
  let colors: { bg: string; line: string; mark: string; ink: string } | null = null;
  let font = '';

  const strip = (c: HTMLCanvasElement, along: 'x' | 'y', s: RulerState) => {
    const T = RULER_THICKNESS, dpr = s.dpr;
    const len = Math.max(0, (along === 'x' ? s.viewport.w : s.viewport.h) - T);
    const cw = along === 'x' ? len : T, ch = along === 'x' ? T : len;
    if (c.width !== Math.round(cw * dpr) || c.height !== Math.round(ch * dpr)) {
      c.width = Math.round(cw * dpr);
      c.height = Math.round(ch * dpr);
      c.style.width = `${cw}px`;
      c.style.height = `${ch}px`;
    }
    const g = c.getContext('2d');
    if (!g || !colors) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = colors.bg;
    g.fillRect(0, 0, cw, ch);
    const k = s.cam.k;
    // Along this strip, CSS px from its start: the strip starts T px in from the canvas edge.
    const origin = (along === 'x' ? s.cam.x : s.cam.y) - T;
    const { interval, spacing } = rulerSpacing(k);
    const px = 1 / dpr;
    const across = (at: number, from: number, to: number, color: string) => {
      g.fillStyle = color;
      if (along === 'x') g.fillRect(at, from, px, to - from);
      else g.fillRect(from, at, to - from, px);
    };
    // The selection's extent, shaded.
    if (s.extent) {
      const a = (along === 'x' ? s.extent.x0 : s.extent.y0) - T, b = (along === 'x' ? s.extent.x1 : s.extent.y1) - T;
      g.globalAlpha = 0.12;
      g.fillStyle = colors.ink;
      if (along === 'x') g.fillRect(a, 0, b - a, T);
      else g.fillRect(0, a, T, b - a);
      g.globalAlpha = 1;
    }
    for (const m of rulerMarks(origin, spacing, len, dpr)) across(m.at, T - m.length, T, colors.mark);
    g.fillStyle = colors.mark;
    g.font = font;
    g.textBaseline = 'alphabetic';
    for (const l of rulerLabels(origin, spacing, interval, len, dpr)) {
      if (along === 'x') g.fillText(l.text, l.at + 2, 9);
      else {
        g.save();
        g.translate(9, l.at - 2);
        g.rotate(-Math.PI / 2);
        g.fillText(l.text, 0, 0);
        g.restore();
      }
    }
    for (const gd of s.guides) {
      if (gd.axis !== along) continue;
      const at = Math.round((gd.at * k + origin) * dpr) / dpr;
      across(at, 0, T, colors.ink);
    }
    if (s.cursor) {
      const at = Math.round(((along === 'x' ? s.cursor.x : s.cursor.y) - T) * dpr) / dpr;
      across(at, T - MAJOR_MARK_THICKNESS, T, colors.ink);
    }
    // The edge against the canvas.
    g.fillStyle = colors.line;
    if (along === 'x') g.fillRect(0, T - px, cw, px);
    else g.fillRect(T - px, 0, px, ch);
  };

  return {
    draw(s) {
      if (!shown) return;
      if (!colors) {
        const frame = host.closest('.canvas-frame') ?? undefined;
        colors = { bg: cssColor('--color-surface-base', frame), line: cssColor('--color-line-subtle', frame), mark: cssColor('--color-fg-tertiary', frame), ink: cssColor('--color-fg-primary', frame) };
        const cs = getComputedStyle(host);
        font = `${cs.getPropertyValue('--font-size-micro').trim() || '10px'} ${cs.fontFamily || 'Inter'}`;
      }
      strip(top, 'x', s);
      strip(left, 'y', s);
    },
    setShown(on) {
      shown = on;
      top.hidden = left.hidden = corner.hidden = !on;
    },
    get shown() {
      return shown;
    },
    onDown(fn) {
      down = fn;
    },
    destroy() {
      top.removeEventListener('pointerdown', onTop);
      left.removeEventListener('pointerdown', onLeft);
      top.remove();
      left.remove();
      corner.remove();
    },
  };
}
