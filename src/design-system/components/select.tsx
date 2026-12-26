import { useId } from 'react';
import { cn } from '../cn';

export interface SelectOption<V extends string> {
  value: V;
  label: string;
  /** Shown but not choosable, for an option that does not apply right now. */
  disabled?: boolean;
}

export interface SelectProps<V extends string> {
  /** Always required. Visible unless `hideLabel`, when it stays as the accessible name. */
  label: string;
  hideLabel?: boolean;
  /** For a PropertyRow's `htmlFor`, so its label opens the select. */
  id?: string;
  options: ReadonlyArray<SelectOption<V>>;
  value: V;
  onChange: (value: V) => void;
  disabled?: boolean;
  className?: string;
}

/** A native select, restyled: the platform keeps its keyboard and picker. */
export function Select<V extends string>({ label, hideLabel, id: given, options, value, onChange, disabled, className }: SelectProps<V>) {
  const own = useId();
  const id = given ?? own;
  return (
    <div className={cn('field', className)}>
      {!hideLabel && (
        <label htmlFor={id} className="field__label">
          {label}
        </label>
      )}
      <select id={id} aria-label={hideLabel ? label : undefined} className="select" value={value} disabled={disabled} onChange={e => onChange(e.target.value as V)}>
        {options.map(o => (
          <option key={o.value} value={o.value} disabled={o.disabled}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}
