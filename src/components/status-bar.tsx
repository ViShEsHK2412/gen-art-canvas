import type { SketchStatus } from '@/lib/sketch-types';
import { SketchStatusLabel } from './sketch-status';

export interface StatusBarProps {
  status: SketchStatus;
  /** While playing below 60 fps: which layer sets the pace, and how slow it is. */
  pace?: string | null;
  note?: { tone: 'info' | 'error'; text: string } | null;
  artboard: { width: number; height: number };
  layerCount: number;
}

/** The editor's bottom line: playback status, a pacing note, the last project message, artboard and layer count. */
export function StatusBar({ status, pace, note, artboard, layerCount }: StatusBarProps) {
  return (
    <footer className="@container flex h-6 min-w-0 items-center gap-4 border-t border-line-subtle px-3 text-caption text-fg-tertiary">
      <SketchStatusLabel status={status} className="shrink-0" />
      {pace && (
        <span className="min-w-24 shrink truncate tabular-nums" title={pace}>
          {pace}
        </span>
      )}
      <span className={note?.tone === 'error' ? 'me-auto min-w-0 truncate font-medium text-fg-primary' : 'me-auto min-w-0 truncate'} role="status" title={note?.text}>
        {note?.text}
      </span>
      <span className="hidden shrink-0 tabular-nums @2xl:inline">
        Artboard {artboard.width} × {artboard.height}
      </span>
      <span className="hidden shrink-0 tabular-nums @lg:inline">
        {layerCount} {layerCount === 1 ? 'layer' : 'layers'}
      </span>
      <a className="shrink-0 underline decoration-line-strong underline-offset-2 hover:text-fg-secondary hover:decoration-current focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-fg-primary" href="/licences.html" target="_blank" rel="noreferrer">
        Licences
      </a>
    </footer>
  );
}

/** The pacing note, or null at full speed. `slowest` is the layer with the highest cost per frame. */
export function paceNote(fps: number, slowest: { name: string; ms: number; p5: boolean } | null): string | null {
  if (!slowest || slowest.ms < 12) return null;
  const speed = Math.max(0.01, Math.min(1, fps / 60));
  return `${slowest.name} needs ${Math.round(slowest.ms)} ms a frame, so playback runs at ${speed.toFixed(speed < 0.1 ? 2 : 1)}× (60 fps needs under 16 ms).${slowest.p5 ? ' q5 (Inspector, Version) draws p5 code faster.' : ''} Exports still get every frame.`;
}
