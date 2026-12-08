import type { ButtonHTMLAttributes, KeyboardEvent, ReactNode } from 'react';
import { cn } from '../cn';
import type { IconName } from '../icon-names';
import { Icon } from './icon';

export interface ToolbarProps {
  label: string;
  className?: string;
  children: ReactNode;
}

/** role="toolbar": arrow keys move between its buttons, Tab leaves it. */
export function Toolbar({ label, className, children }: ToolbarProps) {
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const items = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    e.preventDefault();
    items[(i + (e.key === 'ArrowRight' ? 1 : -1) + items.length) % items.length]?.focus();
  };
  return (
    <div role="toolbar" aria-label={label} className={cn('toolbar', className)} onKeyDown={onKeyDown}>
      {children}
    </div>
  );
}

export function ToolbarSeparator() {
  return <div className="toolbar__sep" role="separator" aria-orientation="vertical" />;
}

export function ToolbarSpacer() {
  return <div className="toolbar__spacer" />;
}

export interface ToolProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label' | 'children'> {
  icon: IconName;
  /** Name and shortcut, e.g. "Pen (P)". */
  label: string;
  pressed?: boolean;
  look?: 'outline' | 'fill';
}

/** A 32px toolbar tool. Never animates: tools are pressed hundreds of times a day. */
export function Tool({ icon, label, pressed, look, className, type = 'button', ...rest }: ToolProps) {
  return (
    <button {...rest} type={type} className={cn('tool', className)} aria-label={label} title={label} aria-pressed={pressed}>
      <Icon name={icon} look={look} />
    </button>
  );
}
