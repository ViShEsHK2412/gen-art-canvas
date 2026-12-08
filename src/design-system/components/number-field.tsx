import { useRef, useState, type PointerEvent } from 'react';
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
  // While editing, the typed text; otherwise the formatted value (derived, never copied from props).
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? fmt(value);
  const [scrubbing, setScrubbing] = useState(false);
  const scrub = useRef({ x: 0, base: 0 });
  const [invalid, setInvalid] = useState(false);
  const cancelled = useRef(false);


  const commit = () => {
    if (cancelled.current) {
      cancelled.current = false;
      setDraft(null);
      setInvalid(false);
      return;
    }
    const n = parseNumber(text);
    if (Number.isFinite(n)) onChange(snap(n, step, min, max));
    setDraft(null);
    setInvalid(false);
  };

  const onScrubDown = (e: PointerEvent<HTMLSpanElement>) => {
    if (disabled || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    scrub.current = { x: e.clientX, base: value };
    setScrubbing(true);
  };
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
          onPointerUp={() => setScrubbing(false)}
          onPointerCancel={() => setScrubbing(false)}
        >
          {letter}
        </span>
      )}
      <input
        id={id}
        className={cn('number__input', !letter && 'ps-2')}
        aria-label={label}
        aria-invalid={invalid || undefined}
        inputMode="decimal"
        disabled={disabled}
        value={text}
        onFocus={() => setDraft(fmt(value))}
        onChange={e => {
          setDraft(e.target.value);
          setInvalid(!Number.isFinite(parseNumber(e.target.value)));
        }}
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
            setDraft(fmt(next));
          }
        }}
      />
      {unit && <span className="number__unit">{unit}</span>}
    </div>
  );
}
