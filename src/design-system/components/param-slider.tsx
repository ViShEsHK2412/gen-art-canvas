import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { cn } from '../cn';
import { evalExpression, formatNumber, isPartialExpression, snap } from '../number';

export interface ParamSliderProps {
  /** Accessible name; the visible label sits in the PropertyRow. */
  label: string;
  id?: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  onChange: (value: number) => void;
  disabled?: boolean;
  className?: string;
}

/**
 * A filled bar with the value inside. Pointer-down jumps to the pointer and drags 1:1; arrows step,
 * Shift steps ten times, Home and End go to the ends; double-click or Enter types a value or a sum.
 */
export function ParamSlider({ label, id, value, min, max, step, unit, onChange, disabled, className }: ParamSliderProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const [typing, setTyping] = useState<string | null>(null);
  const span = max - min;
  const ratio = span > 0 ? Math.min(1, Math.max(0, (value - min) / span)) : 1;
  const text = `${formatNumber(value, step)}${unit ?? ''}`;
  // The text to type into never groups thousands: "12,345" would read back as 12.345.
  const editText = () => formatNumber(value, step, false);
  // Measured once per drag, not on every pointer move; `base` is where Escape puts the value back.
  const drag = useRef<{ rect: DOMRect | null; base: number }>({ rect: null, base: value });
  // Enter and Escape in the typing box hand focus back to the slider once it is mounted again.
  const refocus = useRef(false);
  useLayoutEffect(() => {
    if (typing === null && refocus.current) {
      refocus.current = false;
      ref.current?.focus();
    }
  }, [typing]);
  useEffect(() => {
    if (!dragging) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      onChange(drag.current.base);
      setDragging(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dragging, onChange]);

  const fromPointer = (clientX: number) => {
    const r = drag.current.rect;
    if (!r || r.width === 0 || span <= 0) return;
    const next = snap(min + ((clientX - r.left) / r.width) * span, step, min, max);
    if (next !== value) onChange(next);
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (disabled || e.button !== 0 || e.detail > 1) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { rect: e.currentTarget.getBoundingClientRect(), base: value };
    setDragging(true);
    fromPointer(e.clientX);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    const k = e.shiftKey ? 10 : 1;
    const next = { ArrowRight: value + step * k, ArrowUp: value + step * k, ArrowLeft: value - step * k, ArrowDown: value - step * k, PageUp: value + step * 10, PageDown: value - step * 10, Home: min, End: max }[e.key];
    if (next !== undefined) {
      e.preventDefault();
      onChange(snap(next, step, min, max));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      setTyping(editText());
    }
  };

  const commit = (raw: string) => {
    // Typed maths, with `50%` meaning half of the slider's maximum (D-2b).
    const n = evalExpression(raw, { percentOf: max });
    if (Number.isFinite(n) && raw !== editText()) onChange(snap(n, step, min, max));
    setTyping(null);
  };

  if (typing !== null) {
    return (
      <div className={cn('number', className)}>
        <input
          className="number__input ps-2"
          aria-label={label}
          aria-invalid={!isPartialExpression(typing) && !Number.isFinite(evalExpression(typing, { percentOf: max })) ? true : undefined}
          autoFocus
          value={typing}
          onChange={e => setTyping(e.target.value)}
          onBlur={e => commit(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              refocus.current = true;
              commit(e.currentTarget.value);
            }
            if (e.key === 'Escape') {
              refocus.current = true;
              setTyping(null);
            }
          }}
        />
      </div>
    );
  }

  return (
    <div
      ref={ref}
      id={id}
      className={cn('slider', className)}
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={text}
      aria-disabled={disabled || undefined}
      data-dragging={dragging || undefined}
      style={{ '--value': ratio } as React.CSSProperties}
      onPointerDown={onPointerDown}
      onPointerMove={e => dragging && fromPointer(e.clientX)}
      onPointerUp={() => setDragging(false)}
      onPointerCancel={() => setDragging(false)}
      onDoubleClick={() => !disabled && setTyping(editText())}
      onKeyDown={onKeyDown}
    >
      <div className="slider__fill" />
      <span className="slider__value">{text}</span>
    </div>
  );
}
