import { useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { cn } from '../cn';
import { formatNumber, snap } from '../number';
import { NumberField } from './number-field';

export interface XYPadProps {
  /** Accessible name, such as "Pivot". */
  label: string;
  value: readonly [number, number];
  /** [min, max] of each axis. */
  x: readonly [number, number];
  y: readonly [number, number];
  step: number;
  onChange: (value: [number, number]) => void;
  disabled?: boolean;
  className?: string;
}

/**
 * A point on a square pad (Z §4), y growing downward as on the canvas. Drag anywhere on it; Shift
 * locks the drag to the axis it moved most along. Focused, arrows step (Shift x10). The X and Y
 * fields beside it take typed values and sums.
 */
export function XYPad({ label, value, x, y, step, onChange, disabled, className }: XYPadProps) {
  const drag = useRef<{ rect: DOMRect; start: [number, number]; from: [number, number] } | null>(null);
  const [vx, vy] = value;
  const at = (v: number, [lo, hi]: readonly [number, number]) => (hi > lo ? (v - lo) / (hi - lo) : 0.5);
  const fit = (u: number, [lo, hi]: readonly [number, number]) => snap(lo + Math.min(1, Math.max(0, u)) * (hi - lo), step, lo, hi);

  const fromPointer = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current!;
    if (d.rect.width === 0 || d.rect.height === 0) return;
    const next: [number, number] = [fit((e.clientX - d.rect.left) / d.rect.width, x), fit((e.clientY - d.rect.top) / d.rect.height, y)];
    // Shift: the axis the pointer has moved further along keeps moving; the other stays where it started.
    if (e.shiftKey) {
      if (Math.abs(e.clientX - d.from[0]) >= Math.abs(e.clientY - d.from[1])) next[1] = d.start[1];
      else next[0] = d.start[0];
    }
    if (next[0] !== vx || next[1] !== vy) onChange(next);
  };

  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    if (disabled || e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.focus();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { rect: e.currentTarget.getBoundingClientRect(), start: [vx, vy], from: [e.clientX, e.clientY] };
    fromPointer(e);
  };

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    const k = step * (e.shiftKey ? 10 : 1);
    const d = { ArrowLeft: [-k, 0], ArrowRight: [k, 0], ArrowUp: [0, -k], ArrowDown: [0, k] }[e.key];
    if (!d) return;
    e.preventDefault();
    onChange([snap(vx + d[0]!, step, x[0], x[1]), snap(vy + d[1]!, step, y[0], y[1])]);
  };

  return (
    <div role="group" aria-label={label} className={cn('xy-pad', className)} aria-disabled={disabled || undefined}>
      <div
        className="xy-pad__area"
        role="slider"
        aria-roledescription="2D pad"
        tabIndex={disabled ? -1 : 0}
        aria-label={`${label} position`}
        aria-valuetext={`X ${formatNumber(vx, step)}, Y ${formatNumber(vy, step)}`}
        aria-disabled={disabled || undefined}
        style={{ '--_x': at(vx, x), '--_y': at(vy, y) } as React.CSSProperties}
        onPointerDown={onDown}
        onPointerMove={e => drag.current && fromPointer(e)}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
        onKeyDown={onKey}
      >
        <span className="xy-pad__dot" aria-hidden="true" />
      </div>
      <div className="xy-pad__fields">
        <NumberField label={`${label} X`} letter="X" value={vx} step={step} min={x[0]} max={x[1]} disabled={disabled} onChange={v => onChange([v, vy])} />
        <NumberField label={`${label} Y`} letter="Y" value={vy} step={step} min={y[0]} max={y[1]} disabled={disabled} onChange={v => onChange([vx, v])} />
      </div>
    </div>
  );
}
