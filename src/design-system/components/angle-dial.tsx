import { useEffect, useLayoutEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { cn } from '../cn';
import { formatNumber, snap } from '../number';
import { NumberField } from './number-field';

export interface AngleDialProps {
  /** Accessible name, such as "Rotation". */
  label: string;
  /** Degrees, clockwise from pointing right (as on the canvas). Not wrapped: -720 stays -720. */
  value: number;
  /** The smallest change; 0.1 by default. */
  step?: number;
  onChange: (degrees: number) => void;
  disabled?: boolean;
  className?: string;
}

const SNAP = 15;
const deg = (rad: number) => (rad * 180) / Math.PI;
/** A difference of angles brought into -180..180, so a drag across 0° keeps counting turns. */
const wrap = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;

/**
 * An angle set by dragging around the dial's centre (Z §4): the value keeps whole turns, Shift snaps
 * to 15°. Focused, arrows turn 1° (Shift 15°); the wheel turns 1°. The field beside it takes typed
 * values and sums.
 */
export function AngleDial({ label, value, step = 0.1, onChange, disabled, className }: AngleDialProps) {
  const dial = useRef<HTMLDivElement>(null);
  const drag = useRef<{ cx: number; cy: number; last: number; raw: number } | null>(null);
  const put = (v: number, snapTo?: boolean) => {
    const next = snapTo ? Math.round(v / SNAP) * SNAP : snap(v, step);
    if (next !== value) onChange(next);
  };
  const pointerAngle = (e: PointerEvent<HTMLDivElement>) => deg(Math.atan2(e.clientY - drag.current!.cy, e.clientX - drag.current!.cx));

  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    if (disabled || e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.focus();
    e.currentTarget.setPointerCapture(e.pointerId);
    const r = e.currentTarget.getBoundingClientRect();
    drag.current = { cx: r.left + r.width / 2, cy: r.top + r.height / 2, last: 0, raw: value };
    const a = pointerAngle(e);
    // Pressing points the dial at the pointer, by the shorter way round.
    drag.current.raw = value + wrap(a - value);
    drag.current.last = a;
    put(drag.current.raw, e.shiftKey);
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const a = pointerAngle(e);
    d.raw += wrap(a - d.last);
    d.last = a;
    put(d.raw, e.shiftKey);
  };

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    const k = e.shiftKey ? SNAP : 1;
    const by = { ArrowRight: k, ArrowUp: k, ArrowLeft: -k, ArrowDown: -k, PageUp: SNAP, PageDown: -SNAP }[e.key];
    if (by === undefined) return;
    e.preventDefault();
    put(value + by);
  };

  // The wheel turns the dial instead of scrolling the panel: React's wheel listener is passive, so
  // it could not stop the scroll.
  const latest = useRef({ value, put, disabled });
  useLayoutEffect(() => {
    latest.current = { value, put, disabled };
  });
  useEffect(() => {
    const el = dial.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (latest.current.disabled || e.deltaY === 0) return;
      e.preventDefault();
      latest.current.put(latest.current.value + (e.deltaY < 0 ? 1 : -1));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  return (
    <div role="group" aria-label={label} className={cn('angle-dial', className)} aria-disabled={disabled || undefined}>
      <div
        ref={dial}
        className="angle-dial__face"
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label={`${label} dial`}
        aria-valuenow={value}
        aria-valuetext={`${formatNumber(value, step)} degrees`}
        aria-disabled={disabled || undefined}
        style={{ '--_angle': `${value}deg` } as React.CSSProperties}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
        onKeyDown={onKey}
      >
        <span className="angle-dial__hand" aria-hidden="true" />
      </div>
      <NumberField className="min-w-0 flex-1" label={label} letter="°" value={value} step={step} disabled={disabled} onChange={onChange} />
    </div>
  );
}
