import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { cn } from '../cn';
import { evalExpression, formatNumber, isPartialExpression, snap } from '../number';

export interface NumberFieldProps {
  /** Accessible name. */
  label: string;
  id?: string;
  /** One character drawn as the scrub handle, such as X or #. */
  letter?: string;
  value: number;
  step: number;
  min?: number;
  max?: number;
  unit?: string;
  /** What `50%` is half of when typed: the artboard's size for X, Y, W and H. Defaults to `max`. */
  percentOf?: number;
  /** An identifier such as a seed: digits only, no thousands separators. */
  plain?: boolean;
  onChange: (value: number) => void;
  disabled?: boolean;
  className?: string;
}

/** The step a value is shown at: the field's own, or a tenth of it after a fine (Alt) scrub left it between steps. */
const shownStep = (v: number, step: number) => (Math.abs(snap(v, step) - v) > 1e-9 ? step / 10 : step);

/**
 * A compact number: drag the letter to scrub (1 step per pixel, Shift x10, Alt x0.1; with a mouse the
 * pointer is locked, so the drag never runs out of screen), type a value or a sum such as `120+40`
 * and press Enter, arrows step. Text it cannot read is never committed: the field shows the last good
 * value again. During a scrub the text is written straight to the input; the value reaches React
 * through `onChange`, which callers send through the frame dispatch (one change a frame).
 */
export function NumberField({ label, id, letter, value, step, min, max, unit, percentOf, plain, onChange, disabled, className }: NumberFieldProps) {
  const fmt = (v: number) => formatNumber(v, shownStep(v, step), !plain);
  // The text to edit never groups thousands: "12,345" would read back as 12.345.
  const editText = (v: number) => formatNumber(v, shownStep(v, step), false);
  const ctx = { percentOf: percentOf ?? max };
  // While editing, the typed text; otherwise the formatted value (derived, never copied from props).
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? fmt(value);
  const [scrubbing, setScrubbing] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  // `moved` is the pointer travel so far, in steps (Shift and Alt weigh each move as it happens).
  const scrub = useRef({ last: 0, moved: 0, base: 0, current: 0 });
  const cancelled = useRef(false);
  // What the field held when focus arrived: leaving without typing commits nothing.
  const startText = useRef('');
  const invalid = draft !== null && !isPartialExpression(draft) && !Number.isFinite(evalExpression(draft, ctx));

  const commit = () => {
    const typed = draft !== null && draft !== startText.current;
    if (!cancelled.current && typed) {
      const n = evalExpression(draft, ctx);
      if (Number.isFinite(n)) onChange(snap(n, step, min, max));
    }
    cancelled.current = false;
    setDraft(null);
  };

  const endScrub = () => {
    if (document.pointerLockElement) document.exitPointerLock();
    setScrubbing(false);
  };
  const onScrubDown = (e: PointerEvent<HTMLSpanElement>) => {
    if (disabled || e.button !== 0) return;
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    // Pointer lock hides the cursor and reports raw movement, so the drag is endless. Touch and pens
    // have no lock; their drag ends at the screen's edge. Taking the lock releases pointer capture, so
    // the drag ends on release or cancel only, never on lost capture.
    if (e.pointerType === 'mouse') Promise.resolve(el.requestPointerLock?.()).catch(() => {});
    scrub.current = { last: e.clientX, moved: 0, base: value, current: value };
    setScrubbing(true);
  };
  const onScrubMove = (e: PointerEvent<HTMLSpanElement>) => {
    if (!scrubbing) return;
    const s = scrub.current;
    const dx = document.pointerLockElement === e.currentTarget ? e.movementX : e.clientX - s.last;
    s.last = e.clientX;
    s.moved += dx * (e.shiftKey ? 10 : e.altKey ? 0.1 : 1);
    const fine = e.altKey ? step / 10 : step;
    const next = snap(s.base + s.moved * step, fine, min, max);
    if (next === s.current) return;
    s.current = next;
    if (input.current) input.current.value = fmt(next);
    onChange(next);
  };
  // Escape while scrubbing puts the value back where the drag started.
  useEffect(() => {
    if (!scrubbing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      onChange(scrub.current.base);
      endScrub();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [scrubbing, onChange]);

  return (
    <div className={cn('number', className)} data-scrubbing={scrubbing || undefined} aria-disabled={disabled || undefined}>
      {letter && (
        <span
          className="number__scrub"
          aria-hidden="true"
          onPointerDown={onScrubDown}
          onPointerMove={onScrubMove}
          onPointerUp={endScrub}
          onPointerCancel={endScrub}
        >
          {letter}
        </span>
      )}
      <input
        ref={input}
        id={id}
        className={cn('number__input', !letter && 'ps-2')}
        role="spinbutton"
        aria-label={label}
        aria-valuenow={value}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuetext={`${fmt(value)}${unit ? ` ${unit}` : ''}`}
        aria-invalid={invalid || undefined}
        // A narrow field (half a VecField) can cut a long value off: hovering shows all of it.
        title={draft === null ? `${fmt(value)}${unit ? ` ${unit}` : ''}` : undefined}
        inputMode="decimal"
        disabled={disabled}
        value={text}
        onFocus={() => {
          startText.current = editText(value);
          setDraft(startText.current);
        }}
        onChange={e => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={e => {
          if (e.key === 'Enter') e.currentTarget.blur();
          if (e.key === 'Escape') {
            cancelled.current = true;
            e.currentTarget.blur();
          }
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            const next = snap(value + (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : e.altKey ? 0.1 : 1), e.altKey ? step / 10 : step, min, max);
            onChange(next);
            startText.current = editText(next);
            setDraft(startText.current);
          }
        }}
      />
      {unit && <span className="number__unit">{unit}</span>}
    </div>
  );
}
