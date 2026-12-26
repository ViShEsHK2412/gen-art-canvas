import { useEffect, useRef, type ReactNode } from 'react';
import { cn } from '../cn';
import type { IconName } from '../icon-names';
import { Icon } from './icon';

export type StatusState = 'idle' | 'running' | 'ok' | 'warning' | 'error';

/** A status mark plus its label. The mark's shape carries the meaning, never colour. `hideLabel` keeps the label for screen readers only (a mark in a dense row). */
export function Status({ state, hideLabel = false, children, className }: { state: StatusState; hideLabel?: boolean; children: ReactNode; className?: string }) {
  return (
    <span className={cn('status', className)} data-state={state}>
      <span className="status__mark" aria-hidden="true" />
      <span className={hideLabel ? 'visually-hidden' : 'truncate'}>{children}</span>
    </span>
  );
}

export type BadgeTone = 'neutral' | 'strong' | 'inverse';

/** `solid`: an opaque ground, for badges over artwork (the canvas). */
export function Badge({ tone = 'neutral', icon, solid = false, children, className }: { tone?: BadgeTone; icon?: IconName; solid?: boolean; children: ReactNode; className?: string }) {
  return (
    <span className={cn('badge', className)} data-tone={tone === 'neutral' ? undefined : tone} data-solid={solid || undefined}>
      {icon && <Icon name={icon} size="sm" />}
      {children}
    </span>
  );
}

/** A determinate progress bar with a required label. Leave `value` out while the amount is unknown. */
export function Progress({ label, value, className }: { label: string; value?: number; className?: string }) {
  const known = value !== undefined;
  const v = known ? Math.max(0, Math.min(1, value)) : 0;
  return (
    <div
      className={cn('progress', className)}
      role="progressbar"
      aria-label={label}
      aria-valuemin={known ? 0 : undefined}
      aria-valuemax={known ? 100 : undefined}
      aria-valuenow={known ? Math.round(v * 100) : undefined}
      data-indeterminate={known ? undefined : ''}
      style={{ '--value': v } as React.CSSProperties}
    >
      <span className="progress__bar" />
    </div>
  );
}

/** Beside visible text ("Starting sketch"), leave `label` out: the text names it. Alone, `label` names it. */
export function Spinner({ label, className }: { label?: string; className?: string }) {
  return <span className={cn('spinner', className)} {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })} />;
}

/** A flat block standing in for content still loading, at the content's size (DESIGN §6.20). */
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('skeleton', className)} aria-hidden="true" />;
}

export type MessageTone = 'info' | 'error';

export interface MessageProps {
  tone: MessageTone;
  title: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  /** Trailing control, usually a dismiss IconButton. */
  dismiss?: ReactNode;
  /** Read out when it appears: `status` politely, `alert` only for an urgent failure (a layer that stopped responding). */
  announce?: 'alert' | 'status' | 'none';
  className?: string;
}

/** An inline banner inside a panel. The error tone names the fix in its body. */
export function Message({ tone, title, children, actions, dismiss, announce = 'none', className }: MessageProps) {
  // A live region that arrives already holding its text is often not read out. The region mounts empty
  // and takes the message's text one commit later, so screen readers hear every message that appears.
  const text = useRef<HTMLDivElement>(null);
  const region = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    // Title and body only: the action buttons are reached by Tab, not read out with the message.
    const parts = text.current?.querySelectorAll('.message__title, .message__body') ?? [];
    const said = [...parts].map(p => (p as HTMLElement).innerText).join(' ').replace(/\s+/g, ' ').trim();
    if (region.current && region.current.textContent !== said) region.current.textContent = said;
  });
  return (
    <div className={cn('message', className)} data-tone={tone === 'info' ? undefined : tone}>
      <Icon name={tone === 'error' ? 'alert' : 'info'} />
      {announce !== 'none' && <span ref={region} role={announce} className="visually-hidden" />}
      <div ref={text} className="min-w-0">
        <div className="message__title">{title}</div>
        {children && <div className="message__body">{children}</div>}
        {actions && <div className="message__actions">{actions}</div>}
      </div>
      {dismiss ?? <span />}
    </div>
  );
}

export function EmptyState({ title, children, action, className }: { title: string; children?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn('empty', className)}>
      <div className="empty__title">{title}</div>
      {children && <p className="empty__body">{children}</p>}
      {action}
    </div>
  );
}

export function Kbd({ keys, className }: { keys: readonly string[]; className?: string }) {
  return (
    <span className={cn('kbd', className)}>
      {keys.map(k => (
        <kbd key={k}>{k}</kbd>
      ))}
    </span>
  );
}
