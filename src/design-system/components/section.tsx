import { Children, useState, type ReactNode } from 'react';
import { cn } from '../cn';
import { Icon } from './icon';

export interface SectionProps {
  title: string;
  defaultOpen?: boolean;
  /**
   * A control at the header's end, such as Reset. It sits beside the summary, not inside it: a button
   * inside a summary is a control inside a control, and a closed section would hide it.
   */
  action?: ReactNode;
  /**
   * Remember open or closed under this key ("layer:transform"), across selections and reloads. The
   * key names the kind of object and the section, never the object: every layer opens alike.
   */
  remember?: string;
  /** Held open while set (a search or filter is showing what is inside), without changing what is remembered. */
  forceOpen?: boolean;
  className?: string;
  children: ReactNode;
}

const STORE = 'gac.section.';
function recall(key: string | undefined, fallback: boolean) {
  if (!key) return fallback;
  try {
    const v = localStorage.getItem(STORE + key);
    return v === null ? fallback : v === '1';
  } catch {
    return fallback; // storage blocked (private mode): fall back without remembering
  }
}

/**
 * A collapsible inspector section: native details and summary, so Enter and Space toggle it. A closed
 * section unmounts its body, so its controls cost nothing until opened.
 */
export function Section({ title, defaultOpen = true, action, remember, forceOpen, className, children }: SectionProps) {
  const [chosen, setOpen] = useState(() => recall(remember, defaultOpen));
  const open = chosen || !!forceOpen;
  const details = (
    <details
      className={cn('section', className)}
      open={open}
      onToggle={e => {
        const now = e.currentTarget.open;
        if (now === open) return;
        setOpen(now);
        if (remember) {
          try {
            localStorage.setItem(STORE + remember, now ? '1' : '0');
          } catch {
            // storage blocked: the section still toggles, it is only not remembered
          }
        }
      }}
    >
      {/* Held open: a click would close the details behind React's back, so it does nothing. */}
      <summary onClick={forceOpen ? e => e.preventDefault() : undefined}>
        <Icon name="chevron-right" size="sm" />
        <span className="min-w-0 flex-1 truncate" title={title}>
          {title}
        </span>
      </summary>
      {open && <div className="section__body">{children}</div>}
    </details>
  );
  if (!action) return details;
  return (
    <div className="section-host">
      {details}
      <div className="section__action">{action}</div>
    </div>
  );
}

export interface PropertyRowProps {
  label: string;
  /** Id of a native control (input, select, button): the label names it, and clicking it acts on it. */
  htmlFor?: string;
  /** Id of a custom control a label cannot point at (ParamSlider): clicking the label focuses it. */
  focuses?: string;
  /** The 16px slot before the label: a driver mark in later phases. */
  lead?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** Driver slot, label, control: one inspector row. The label truncates; its title shows it in full. */
export function PropertyRow({ label, htmlFor, focuses, lead, className, children }: PropertyRowProps) {
  return (
    <div className={cn('prop', className)}>
      <span className="grid place-items-center">{lead}</span>
      {htmlFor ? (
        <label className="prop__label" htmlFor={htmlFor} title={label}>
          {label}
        </label>
      ) : (
        <span className="prop__label" title={label} onClick={focuses ? () => document.getElementById(focuses)?.focus() : undefined}>
          {label}
        </span>
      )}
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** A section shows at most this many rows; the rest fold under More (AC §9: Param tiers). */
export const SECTION_ROWS = 5;

export interface MoreRowsProps {
  /** Rows in order: the first `SECTION_ROWS` show, the rest fold under More. */
  children: ReactNode;
  /** How many show before the fold (default SECTION_ROWS). */
  show?: number;
  /** Held open while set (a search found a row inside). */
  open?: boolean;
  /** Added to the summary after the count, such as "2 changed above". */
  note?: string;
}

/** Rows of a section with the ones past the first five folded under "More (n)": native details, so Enter and Space toggle it. */
export function MoreRows({ children, show = SECTION_ROWS, open, note }: MoreRowsProps) {
  const rows = Children.toArray(children);
  if (rows.length <= show) return <>{rows}</>;
  const rest = rows.slice(show);
  return (
    <>
      {rows.slice(0, show)}
      <details className="more" open={open || undefined}>
        <summary>
          <Icon name="chevron-right" size="sm" />
          <span>
            More ({rest.length}){note ? ` · ${note}` : ''}
          </span>
        </summary>
        <div className="more__body">{rest}</div>
      </details>
    </>
  );
}
