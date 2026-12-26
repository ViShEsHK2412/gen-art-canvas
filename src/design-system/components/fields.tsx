import { useId, useState, type InputHTMLAttributes } from 'react';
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

const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

/** "abc", "#AABBCC" or "#AABBCC80" (with alpha) to lower-case 6 or 8 digits; anything else null. */
export function normalizeHex(text: string): string | null {
  const m = HEX.exec(text.trim());
  if (!m) return null;
  const h = m[1]!.toLowerCase();
  return `#${h.length <= 4 ? [...h].map(c => c + c).join('') : h}`;
}

export interface ColorFieldProps {
  label: string;
  /** Lands on the hex input, for a PropertyRow's `htmlFor`. */
  id?: string;
  value: string;
  onChange: (hex: string) => void;
  disabled?: boolean;
  className?: string;
}

/**
 * A swatch (user content: the one place hue appears) that opens the platform colour picker, beside the
 * hex value, which can be typed. Text that is not a colour is never committed.
 */
export function ColorField({ label, id: hexId, value, onChange, disabled, className }: ColorFieldProps) {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? value.replace('#', '').toUpperCase();
  const hex8 = /^#[0-9a-f]{8}$/i.test(value);
  const solid = hex8 ? value.slice(0, 7) : value;
  // The platform picker has no alpha: a colour picked there keeps the value's alpha.
  const alpha = hex8 ? value.slice(7) : '';
  const invalid = draft !== null && draft !== '' && normalizeHex(draft) === null;
  const commit = () => {
    const h = draft === null ? null : normalizeHex(draft);
    if (h && h !== value.toLowerCase()) onChange(h);
    setDraft(null);
  };
  return (
    <div className={cn('color-field', className)} aria-disabled={disabled || undefined}>
      <label className="relative grid shrink-0 place-items-center" htmlFor={id}>
        <span className="swatch" style={{ '--swatch': value } as React.CSSProperties} />
        <input id={id} type="color" className="absolute inset-0 opacity-0" aria-label={`${label}, ${value.toUpperCase()}. Open picker`} value={solid} disabled={disabled} onChange={e => onChange(e.target.value + alpha)} />
      </label>
      <input
        id={hexId ?? `${id}-hex`}
        className="color-field__hex min-w-0 border-0 bg-transparent"
        aria-label={`${label} hex`}
        value={text}
        maxLength={9}
        spellCheck={false}
        disabled={disabled}
        aria-invalid={invalid || undefined}
        onChange={e => setDraft(e.target.value.replace('#', '').toUpperCase())}
        onBlur={commit}
        onKeyDown={e => {
          if (e.key === 'Enter') e.currentTarget.blur();
          if (e.key === 'Escape' && draft !== null) {
            // Escape puts the colour back; the next Escape is free to close whatever holds the field.
            e.stopPropagation();
            setDraft(null);
          }
        }}
      />
    </div>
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
