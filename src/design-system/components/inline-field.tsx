import { cn } from '../cn';

export interface InlineFieldProps {
  /** Required accessible name ("Layer name"). There is no visible label: the field replaces the text it edits. */
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Enter or leaving the field. */
  onCommit: () => void;
  /** Escape. */
  onCancel: () => void;
  maxLength?: number;
  /** `row` fits inside a 28px list row; `toolbar` matches a small toolbar button. */
  size?: 'row' | 'toolbar';
  /** Layout only (width, margin). */
  className?: string;
}

/**
 * Edits a name in place: it takes the spot of the text it renames, opens with the text selected,
 * commits on Enter or blur and cancels on Escape. Keys and clicks stay inside it, so a row's own
 * shortcuts (Delete, arrows) and selection do not fire while typing.
 */
export function InlineField({ label, value, onChange, onCommit, onCancel, maxLength = 120, size = 'row', className }: InlineFieldProps) {
  return (
    <input
      className={cn('inline-field', className)}
      data-size={size}
      aria-label={label}
      autoFocus
      maxLength={maxLength}
      value={value}
      onChange={e => onChange(e.target.value)}
      onFocus={e => e.currentTarget.select()}
      onBlur={onCommit}
      onClick={e => e.stopPropagation()}
      onKeyDown={e => {
        e.stopPropagation();
        if (e.key === 'Enter') onCommit();
        if (e.key === 'Escape') onCancel();
      }}
    />
  );
}
