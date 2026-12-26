import { cn } from '../cn';
import { NumberField } from './number-field';

export interface VecPart {
  /** Accessible name, such as "Pivot X". */
  label: string;
  /** The scrub letter, such as X. */
  letter: string;
  min?: number;
  max?: number;
  percentOf?: number;
}

export interface VecFieldProps {
  /** Accessible name of the whole group, such as "Pivot". */
  label: string;
  /** One entry per component: two for a point, three for a vector. */
  parts: readonly VecPart[];
  value: readonly number[];
  step: number;
  unit?: string;
  /** The index that changed and its new value; the other components stay as they are. */
  onChange: (index: number, value: number) => void;
  disabled?: boolean;
  className?: string;
}

/** Two or three NumberFields side by side, each scrubbed and typed on its own (DESIGN §6.5). */
export function VecField({ label, parts, value, step, unit, onChange, disabled, className }: VecFieldProps) {
  return (
    <div role="group" aria-label={label} className={cn('vec', className)}>
      {parts.map((p, i) => (
        <NumberField key={p.label} className="min-w-0 flex-1" label={p.label} letter={p.letter} value={value[i] ?? 0} step={step} min={p.min} max={p.max} percentOf={p.percentOf} unit={unit} disabled={disabled} onChange={v => onChange(i, v)} />
      ))}
    </div>
  );
}
