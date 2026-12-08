import { useEffect, useRef } from 'react';
import type { TickSource } from '@/lib/sketch-types';

/** mm:ss:ff, or h:mm:ss:ff past an hour. Frames are counted at `fps`. */
export function formatTimecode(frame: number, fps: number): string {
  const f = Math.max(0, Math.floor(frame));
  const ff = f % fps;
  const totalSeconds = Math.floor(f / fps);
  const ss = totalSeconds % 60;
  const mm = Math.floor(totalSeconds / 60) % 60;
  const hh = Math.floor(totalSeconds / 3600);
  const two = (n: number) => String(n).padStart(2, '0');
  return hh > 0 ? `${hh}:${two(mm)}:${two(ss)}:${two(ff)}` : `${two(mm)}:${two(ss)}:${two(ff)}`;
}

/**
 * The current frame as a timecode. Updated straight into the DOM on each frame, so playback
 * never re-renders React. `frame` sets the value when there is no live source (state pages).
 */
export function Timecode({ source, fps, frame = 0 }: { source: TickSource | null; fps: number; frame?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.textContent = formatTimecode(frame, fps);
    return source?.onTick(info => {
      if (ref.current) ref.current.textContent = formatTimecode(info.frame, fps);
    });
  }, [source, fps, frame]);
  return (
    <span ref={ref} className="timecode shrink-0" role="timer" aria-label="Current time" aria-live="off">
      {formatTimecode(frame, fps)}
    </span>
  );
}
