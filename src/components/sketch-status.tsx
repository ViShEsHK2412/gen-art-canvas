import { Status, type StatusState } from '@/design-system/components/feedback';
import type { SketchStatus } from '@/lib/sketch-types';

const LABEL: Record<SketchStatus['kind'], (s: SketchStatus) => string> = {
  empty: () => 'No sketch',
  booting: () => 'Starting',
  running: s => (s.kind === 'running' && s.fps > 0 ? `Playing, ${s.fps} fps` : 'Playing'),
  paused: () => 'Paused',
  error: s => (s.kind === 'error' ? `${s.name}${s.line ? `, line ${s.line}` : ''}` : 'Error'),
  hung: () => 'Stopped responding',
};

const STATE: Record<SketchStatus['kind'], StatusState> = {
  empty: 'idle',
  booting: 'running',
  running: 'running',
  paused: 'ok',
  error: 'error',
  hung: 'error',
};

/** The sketch's state in words, for the status bar. Errors are spelled out, never colour-coded. */
export function SketchStatusLabel({ status, className }: { status: SketchStatus; className?: string }) {
  return (
    <Status state={STATE[status.kind]} className={className}>
      {LABEL[status.kind](status)}
    </Status>
  );
}
