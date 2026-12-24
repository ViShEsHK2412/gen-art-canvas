import { Children, type ReactNode } from 'react';
import { cn } from '../cn';
import { Icon } from './icon';

export interface SectionProps {
  title: string;
  defaultOpen?: boolean;
  /** Trailing control in the header, such as a reset button. */
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** A collapsible inspector section: native details and summary, so Enter and Space toggle it. */
export function Section({ title, defaultOpen = true, action, className, children }: SectionProps) {
  return (
    <details className={cn('section', className)} open={defaultOpen}>
      <summary>
        <Icon name="chevron-right" size="sm" />
        <span className="min-w-0 flex-1 truncate">{title}</span>
        {action}
      </summary>
      <div className="section__body">{children}</div>
    </details>
  );
}

export interface PropertyRowProps {
  label: string;
  /** Id of the control, so the label names it. */
  htmlFor?: string;
  /** The 16px slot before the label: a driver mark in later phases. */
  lead?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** Driver slot, label, control: one inspector row. The label truncates; its title shows it in full. */
export function PropertyRow({ label, htmlFor, lead, className, children }: PropertyRowProps) {
  return (
    <div className={cn('prop', className)}>
      <span className="grid place-items-center">{lead}</span>
      {htmlFor ? (
        <label className="prop__label" htmlFor={htmlFor} title={label}>
          {label}
        </label>
      ) : (
        <span className="prop__label" title={label}>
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
}

/** Rows of a section with the ones past the first five folded under "More (n)": native details, so Enter and Space toggle it. */
export function MoreRows({ children, show = SECTION_ROWS }: MoreRowsProps) {
  const rows = Children.toArray(children);
  if (rows.length <= show) return <>{rows}</>;
  const rest = rows.slice(show);
  return (
    <>
      {rows.slice(0, show)}
      <details className="more">
        <summary>
          <Icon name="chevron-right" size="sm" />
          <span>More ({rest.length})</span>
        </summary>
        <div className="more__body">{rest}</div>
      </details>
    </>
  );
}
