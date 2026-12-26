import { useId, type InputHTMLAttributes } from 'react';
import { cn } from '../cn';
import { Icon } from './icon';

/**
 * A visible label above a control that already carries the same accessible name (a NumberField with
 * its letter handle). The text is hidden from screen readers so the name is not read twice.
 */
export function Field({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn('field', className)}>
      <span className="field__label" aria-hidden="true">
        {label}
      </span>
      {children}
    </div>
  );
}

export interface SwitchProps {
  /** Describes the ON state: "Show trails". Visible unless hideLabel, then the accessible name. */
  label: string;
  hideLabel?: boolean;
  /** For a PropertyRow's `htmlFor`, so its label toggles the switch. */
  id?: string;
  /** A key that toggles it elsewhere (a node's B for bypass), for screen readers: aria-keyshortcuts. */
  shortcut?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  className?: string;
}

export function Switch({ label, hideLabel, id, shortcut, checked, onChange, disabled, className }: SwitchProps) {
  const own = useId();
  return (
    <label className={cn('check switch', className)}>
      <input id={id ?? own} type="checkbox" role="switch" aria-label={hideLabel ? label : undefined} aria-keyshortcuts={shortcut} checked={checked} disabled={disabled} onChange={e => onChange(e.target.checked)} />
      {!hideLabel && <span>{label}</span>}
    </label>
  );
}

export interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value' | 'size'> {
  label: string;
  hideLabel?: boolean;
  value: string;
  onChange: (value: string) => void;
  help?: string;
  error?: string;
}

/** A labelled text input with optional help or error text. */
export function TextField({ label, hideLabel, value, onChange, help, error, className, id: given, ...rest }: TextFieldProps) {
  const own = useId();
  const id = given ?? own;
  return (
    <div className={cn('field', className)}>
      {!hideLabel && (
        <label htmlFor={id} className="field__label">
          {label}
        </label>
      )}
      <input
        {...rest}
        id={id}
        aria-label={hideLabel ? label : undefined}
        className="input"
        value={value}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || help ? `${id}-note` : undefined}
        onChange={e => onChange(e.target.value)}
      />
      {error ? (
        <span className="field__error" id={`${id}-note`}>
          <Icon name="alert" size="sm" />
          {error}
        </span>
      ) : help ? (
        <span className="field__help" id={`${id}-note`}>
          {help}
        </span>
      ) : null}
    </div>
  );
}

export interface TextAreaProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  /** Visible rows before it scrolls. */
  rows?: number;
  help?: string;
  /** Code: Inter with the code features, no spellcheck. */
  code?: boolean;
  autoFocus?: boolean;
  className?: string;
}

/** A labelled multi-line text box. */
export function TextArea({ label, value, onChange, placeholder, rows = 6, help, code, autoFocus, className }: TextAreaProps) {
  const id = useId();
  return (
    <div className={cn('field', className)}>
      <label htmlFor={id} className="field__label">
        {label}
      </label>
      <textarea
        id={id}
        className={cn('input', code && 'textarea--code')}
        rows={rows}
        value={value}
        placeholder={placeholder}
        spellCheck={!code}
        autoFocus={autoFocus}
        aria-describedby={help ? `${id}-help` : undefined}
        onChange={e => onChange(e.target.value)}
      />
      {help && (
        <span className="field__help" id={`${id}-help`}>
          {help}
        </span>
      )}
    </div>
  );
}
