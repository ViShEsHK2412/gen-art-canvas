import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { cn } from '../cn';
import { formatNumber, parseNumber, snap } from '../number';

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
  /** An identifier such as a seed: digits only, no thousands separators. */
  plain?: boolean;
  onChange: (value: number) => void;
  disabled?: boolean;
  className?: string;
}

/**
 * A compact number: drag the letter to scrub (1 step per pixel, Shift x10), type and press Enter,
 * arrows step. Text it cannot read is never committed: the field shows the last good value again.
 */
export function NumberField({ label, id, letter, value, step, min, max, unit, plain, onChange, disabled, className }: NumberFieldProps) {
  const fmt = (v: number) => formatNumber(v, step, !plain);
  // The text to edit never groups thousands: "12,345" would read back as 12.345 in parseNumber.
  const editText = (v: number) => formatNumber(v, step, false);
  // While editing, the typed text; otherwise the formatted value (derived, never copied from props).
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? fmt(value);
  const [scrubbing, setScrubbing] = useState(false);
  const scrub = useRef({ x: 0, base: 0 });
  const cancelled = useRef(false);
  // What the field held when focus arrived: leaving without typing commits nothing.
  const startText = useRef('');
  // Partial input ("-", ".") is not an error yet; anything else that does not read as a number is.
  const invalid = draft !== null && draft.trim() !== '' && !/^[-+]?[.,]?$/.test(draft.trim()) && !Number.isFinite(parseNumber(draft));

  const commit = () => {
    const typed = draft !== null && draft !== startText.current;
    if (!cancelled.current && typed) {
      const n = parseNumber(draft);
      if (Number.isFinite(n)) onChange(snap(n, step, min, max));
    }
    cancelled.current = false;
    setDraft(null);
  };

  const onScrubDown = (e: PointerEvent<HTMLSpanElement>) => {
    if (disabled || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    scrub.current = { x: e.clientX, base: value };
    setScrubbing(true);
  };
  // Escape while scrubbing puts the value back where the drag started.
  const onScrubKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    onChange(scrub.current.base);
    setScrubbing(false);
  };
  useEffect(() => {
    if (!scrubbing) return;
    window.addEventListener('keydown', onScrubKey);
    return () => window.removeEventListener('keydown', onScrubKey);
  });
  const onScrubMove = (e: PointerEvent<HTMLSpanElement>) => {
    if (!scrubbing) return;
    const dx = e.clientX - scrub.current.x;
    const next = snap(scrub.current.base + dx * step * (e.shiftKey ? 10 : 1), step, min, max);
    if (next !== value) onChange(next);
  };

  return (
    <div className={cn('number', className)} data-scrubbing={scrubbing || undefined} aria-disabled={disabled || undefined}>
      {letter && (
        <span
          className="number__scrub"
          aria-hidden="true"
          onPointerDown={onScrubDown}
          onPointerMove={onScrubMove}
          onLostPointerCapture={() => setScrubbing(false)}
          onPointerUp={() => setScrubbing(false)}
          onPointerCancel={() => setScrubbing(false)}
        >
          {letter}
        </span>
      )}
      <input
        id={id}
        className={cn('number__input', !letter && 'ps-2')}
        role="spinbutton"
        aria-label={label}
        aria-valuenow={value}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuetext={`${fmt(value)}${unit ? ` ${unit}` : ''}`}
        aria-invalid={invalid || undefined}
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
            const next = snap(value + (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1), step, min, max);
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
