import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { cn } from '../cn';

export type SplitterOrientation = 'vertical' | 'horizontal';

export interface SplitterProps {
  /** Names the panel it resizes: "Resize layers panel". */
  label: string;
  /** vertical: a column seam, drag left and right. horizontal: a row seam, drag up and down. */
  orientation: SplitterOrientation;
  /** Current size of the panel this seam controls, in px. 0 means collapsed. */
  value: number;
  min: number;
  max: number;
  /** The panel grows when the pointer moves left (vertical) or up (horizontal): right and bottom panels. */
  grows?: 'forward' | 'backward';
  onChange: (size: number) => void;
  /** Double-click: back to the default size. */
  onReset: () => void;
  className?: string;
}

const STEP = 8;
const BIG_STEP = 32;

/**
 * A resizable seam between panels, like an IDE's: drag 1:1 with pointer capture, drag past half the
 * minimum to collapse, double-click to reset, arrows to resize, Enter to collapse or restore.
 */
export function Splitter({ label, orientation, value, min, max, grows = 'forward', onChange, onReset, className }: SplitterProps) {
  const drag = useRef<{ start: number; size: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  // The size to come back to after a collapse.
  const restore = useRef(value || min);
  useEffect(() => {
    if (value > 0) restore.current = value;
  }, [value]);
  // Unmounted mid-drag (the panel closed by a shortcut): the page must not stay unselectable.
  useEffect(() => () => void delete document.documentElement.dataset.resizing, []);

  const pos = (e: PointerEvent) => (orientation === 'vertical' ? e.clientX : e.clientY);
  const resolve = (raw: number) => (raw < min / 2 ? 0 : Math.round(Math.min(max, Math.max(min, raw))));

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { start: pos(e), size: value };
    setDragging(true);
    // While dragging, the whole page shows the resize cursor and nothing gets text-selected.
    document.documentElement.dataset.resizing = orientation;
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const delta = (pos(e) - d.start) * (grows === 'forward' ? 1 : -1);
    const next = resolve(d.size + delta);
    if (next !== value) onChange(next);
  };
  const end = () => {
    drag.current = null;
    setDragging(false);
    delete document.documentElement.dataset.resizing;
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const k = e.shiftKey ? BIG_STEP : STEP;
    const sign = grows === 'forward' ? 1 : -1;
    const grow: Record<string, number> = orientation === 'vertical' ? { ArrowRight: k * sign, ArrowLeft: -k * sign } : { ArrowDown: k * sign, ArrowUp: -k * sign };
    const d = grow[e.key];
    if (d !== undefined) {
      e.preventDefault();
      onChange(value === 0 ? (d > 0 ? min : 0) : resolve(value + d));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      onChange(value === 0 ? restore.current : 0);
    } else if (e.key === 'Home') {
      e.preventDefault();
      onChange(min);
    } else if (e.key === 'End') {
      e.preventDefault();
      onChange(max);
    }
  };

  return (
    <div
      role="separator"
      tabIndex={0}
      aria-label={label}
      aria-orientation={orientation === 'vertical' ? 'vertical' : 'horizontal'}
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuetext={value === 0 ? 'Collapsed' : `${value} pixels`}
      title={`${label}. Drag to resize, double-click to reset.`}
      className={cn('splitter', className)}
      data-dragging={dragging || undefined}
      data-collapsed={value === 0 || undefined}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
      onDoubleClick={onReset}
      onKeyDown={onKeyDown}
    />
  );
}
