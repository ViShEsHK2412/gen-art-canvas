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
  options: ReadonlyArray<SelectOption<V>>;
  value: V;
  onChange: (value: V) => void;
  disabled?: boolean;
  className?: string;
}

/** A native select, restyled: the platform keeps its keyboard and picker. */
export function Select<V extends string>({ label, hideLabel, options, value, onChange, disabled, className }: SelectProps<V>) {
  const id = useId();
  return (
    <div className={cn('field', className)}>
      <label htmlFor={id} className={hideLabel ? 'visually-hidden' : 'field__label'}>
        {label}
      </label>
      <select id={id} className="select" value={value} disabled={disabled} onChange={e => onChange(e.target.value as V)}>
        {options.map(o => (
          <option key={o.value} value={o.value} disabled={o.disabled}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}
