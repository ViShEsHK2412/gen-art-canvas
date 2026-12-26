import { CONTEXT_BUDGET } from '@/lib/perf';
/** What the HUD shows, gathered four times a second. */
export interface HudInput {
  /** Frames per second while playing; 0 when paused. */
  fps: number;
  playing: boolean;
  /** The layer that takes longest per frame, while playing. */
  slowest: { name: string; ms: number } | null;
  /** The canvas render call's time, ms (mean of recent frames). */
  compositeMs: number;
  /** Preview density: 1 is full. */
  density: number;
  /** The cursor in artboard pixels, or null when it is off the canvas. */
  cursor: { x: number; y: number } | null;
  /** The layers' colour under the cursor (0–255, unpremultiplied), or null. */
  rgba: readonly number[] | null;
  contexts: number;
  /** The evaluator's slowest object in its last answer, or null with no vector objects. */
  evaluator?: { name: string; ms: number } | null;
  /** Vector objects drawn this frame and those culled off-screen (2.5), or null with none. */
  culling?: { drawn: number; culled: number } | null;
  bitmapBytes: number;
  cacheBytes: number;
}

export interface HudLine {
  label: string;
  value: string;
  /** Over a limit: shown in the warning colour. */
  warn?: boolean;
}

const MB = 1024 * 1024;
/** The HUD warns above the context budget (src/lib/perf.ts). */
export const CONTEXT_WARN = CONTEXT_BUDGET;

export const formatMs = (ms: number) => (ms >= 100 ? `${Math.round(ms)} ms` : `${ms.toFixed(1)} ms`);
export const formatMb = (bytes: number) => {
  const mb = bytes / MB;
  return mb >= 100 ? `${Math.round(mb).toLocaleString('en')} MB` : `${mb.toFixed(1)} MB`;
};
export const formatFps = (fps: number, playing: boolean) => (playing ? `${Math.round(fps)} fps` : 'Paused');
export const formatDensity = (d: number) => (d >= 1 ? `Full ${d}×` : `${Math.round(d * 100)}%`);
/** Whole art pixels; a cursor far off the artboard is still shown as it is. */
export const formatCursor = (c: HudInput['cursor']) => (c ? `${Math.floor(c.x).toLocaleString('en')}, ${Math.floor(c.y).toLocaleString('en')}` : '—');
export const formatRgba = (p: HudInput['rgba']) => (p ? `${p[0]} ${p[1]} ${p[2]} ${p[3]}` : '—');

export function hudLines(h: HudInput): HudLine[] {
  return [
    { label: 'Speed', value: formatFps(h.fps, h.playing) },
    { label: 'Slowest', value: h.slowest ? `${formatMs(h.slowest.ms)} · ${h.slowest.name}` : '—' }, // time first: a long name truncates, the time stays
    { label: 'Composite', value: formatMs(h.compositeMs) },
    { label: 'Density', value: formatDensity(h.density) },
    { label: 'Cursor', value: formatCursor(h.cursor) },
    { label: 'RGBA', value: formatRgba(h.rgba) },
    { label: 'Evaluator', value: h.evaluator ? `${formatMs(h.evaluator.ms)} · ${h.evaluator.name}` : '—' },
    { label: 'Drawn', value: h.culling ? `${h.culling.drawn.toLocaleString('en')} · ${h.culling.culled.toLocaleString('en')} culled` : '—' },
    { label: 'Contexts', value: String(h.contexts), warn: h.contexts > CONTEXT_WARN },
    { label: 'Bitmaps', value: formatMb(h.bitmapBytes) },
    { label: 'Cache', value: formatMb(h.cacheBytes) },
  ];
}
