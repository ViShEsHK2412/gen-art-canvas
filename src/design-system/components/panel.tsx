import type { ReactNode } from 'react';
import { cn } from '../cn';

export interface PanelProps {
  label: string;
  className?: string;
  children: ReactNode;
}

/** A docked panel: a header above a scrolling body. Panels sit flush with 1px seams between them. */
export function Panel({ label, className, children }: PanelProps) {
  return (
    <section aria-label={label} className={cn('panel', className)}>
      {children}
    </section>
  );
}

export function PanelHeader({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn('panel__header', className)}>{children}</div>;
}

export function PanelTitle({ children }: { children: ReactNode }) {
  return <h2 className="panel__title">{children}</h2>;
}

export function PanelActions({ children }: { children: ReactNode }) {
  return <div className="panel__actions">{children}</div>;
}

export function PanelBody({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn('panel__body', className)}>{children}</div>;
}
