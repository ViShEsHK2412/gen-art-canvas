import { formatHex, formatHex8, oklch, parse } from '../culori';
import { useId, useState, type ReactNode } from 'react';
import { HexAlphaColorPicker } from 'react-colorful';
import { cn } from '../cn';
import { Popover } from './popover';

const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

/** "abc", "#AABBCC" or "#AABBCC80" (with alpha) to lower-case 6 or 8 digits; anything else null. */
export function normalizeHex(text: string): string | null {
  const m = HEX.exec(text.trim());
  if (!m) return null;
  const h = m[1]!.toLowerCase();
  return `#${h.length <= 4 ? [...h].map(c => c + c).join('') : h}`;
}

/** Any CSS colour culori reads (`oklch(…)`, `rgb(…)`, a name, hex) to 6 or 8 hex digits; anything else null. */
export function toHex(text: string): string | null {
  const c = parse(text.trim());
  if (!c) return null;
  return c.alpha !== undefined && c.alpha < 1 ? formatHex8(c) : formatHex(c);
}

/** The value as OKLCH text, rounded the way DESIGN's colour notes write it. */
export function toOklchText(hex: string): string {
  const c = oklch(hex);
  if (!c) return '';
  const r = (n: number | undefined, d: number) => Number((n ?? 0).toFixed(d));
  const a = c.alpha !== undefined && c.alpha < 1 ? ` / ${r(c.alpha, 2)}` : '';
  return `oklch(${r(c.l, 3)} ${r(c.c, 3)} ${r(c.h, 1)}${a})`;
}

export interface ColorFieldProps {
  label: string;
  /** Lands on the hex input, for a PropertyRow's `htmlFor`. */
  id?: string;
  value: string;
  onChange: (hex: string) => void;
  /** Shown under the picker, such as the document palette's swatches (the design system draws none of its own). */
  palette?: ReactNode;
  disabled?: boolean;
  className?: string;
}

/** A text box that commits on Enter or blur, only when the text changed and reads as a colour. */
function ColorText({ id, label, shown, read, onCommit, className, maxLength }: { id?: string; label: string; shown: string; read: (t: string) => string | null; onCommit: (hex: string) => void; className: string; maxLength?: number }) {
  const [draft, setDraft] = useState<string | null>(null);
  const invalid = draft !== null && draft.trim() !== '' && read(draft) === null;
  const commit = () => {
    const h = draft === null || draft === shown ? null : read(draft);
    if (h) onCommit(h);
    setDraft(null);
  };
  return (
    <input
      id={id}
      className={className}
      aria-label={label}
      value={draft ?? shown}
      maxLength={maxLength}
      spellCheck={false}
      aria-invalid={invalid || undefined}
      onChange={e => setDraft(e.target.value)}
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
  );
}

/**
 * A swatch (user content: the one place hue appears) beside the hex value, which can be typed (3, 4,
 * 6 or 8 digits). The swatch opens a picker: saturation, hue and alpha areas, the value as OKLCH text
 * (any CSS colour can be typed there), and an optional palette. Text that is not a colour is never
 * committed.
 */
export function ColorField({ label, id: hexId, value, onChange, palette, disabled, className }: ColorFieldProps) {
  const id = useId();
  const commit = (h: string) => h !== value.toLowerCase() && onChange(h);
  return (
    <div className={cn('color-field', className)} aria-disabled={disabled || undefined}>
      <Popover>
        <Popover.Trigger
          render={
            <button type="button" className="color-field__swatch" aria-label={`${label}, ${value.toUpperCase()}. Open picker`} disabled={disabled}>
              <span className="swatch" style={{ '--swatch': value } as React.CSSProperties} />
            </button>
          }
        />
        <Popover.Content label={`${label} picker`}>
          <div className="color-picker">
            <HexAlphaColorPicker color={value} onChange={c => commit(c.toLowerCase())} />
            <ColorText label={`${label} as OKLCH or any CSS colour`} className="input color-picker__text" shown={toOklchText(value)} read={toHex} onCommit={commit} />
            {palette}
          </div>
        </Popover.Content>
      </Popover>
      <ColorText id={hexId ?? `${id}-hex`} label={`${label} hex`} className="color-field__hex min-w-0 border-0 bg-transparent" shown={value.replace('#', '').toUpperCase()} read={normalizeHex} onCommit={commit} maxLength={9} />
    </div>
  );
}
