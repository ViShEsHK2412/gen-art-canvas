import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '../cn';
import { Tooltip } from './tooltip';
import type { IconName } from '../icon-names';
import { Icon } from './icon';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost';
export type ButtonSize = 'sm' | 'md' | 'lg';
export type ButtonState = 'idle' | 'pending';

type NativeButton = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'aria-busy' | 'aria-disabled'>;

export interface ButtonProps extends NativeButton {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** `pending`: the label stays, a spinner takes its box, aria-busy is set and clicks are ignored. */
  state?: ButtonState;
  icon?: IconName;
  children: ReactNode;
}

/** Runs an action. One primary per view; secondary is the default; ghost lives in panels and rows. */
export function Button({ variant = 'secondary', size = 'md', state = 'idle', icon, className, onClick, children, type = 'button', ...rest }: ButtonProps) {
  const pending = state === 'pending';
  return (
    <button
      {...rest}
      type={type}
      className={cn('button', className)}
      data-variant={variant === 'secondary' ? undefined : variant}
      data-size={size === 'md' ? undefined : size}
      aria-busy={pending || undefined}
      aria-disabled={pending || undefined}
      onClick={pending ? undefined : onClick}
    >
      {icon && <Icon name={icon} size={size === 'sm' ? 'sm' : 'md'} />}
      <span className="button__label">{children}</span>
    </button>
  );
}

export interface IconButtonProps extends Omit<NativeButton, 'aria-label' | 'title'> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon: IconName;
  /** Required: names the action ("Hide layer"), never the glyph. Used as aria-label and tooltip. */
  label: string;
  /** For toggles: on, off. Leave undefined for plain actions. */
  pressed?: boolean;
  look?: 'outline' | 'fill';
  /** Keys shown in the tooltip: ['Ctrl', 'Z']. */
  shortcut?: readonly string[];
  /**
   * false: no tooltip. Only for a glyph everyone reads (a dialog's ×), where a tooltip opening on
   * keyboard focus would also take the first Escape away from the dialog.
   */
  tooltip?: boolean;
}

/**
 * A square button with only an icon. The label is required so it always has an accessible name; it
 * also shows as a tooltip, with the shortcut when given. A disabled button gets no tooltip (it cannot
 * be hovered or focused); say why elsewhere.
 */
export function IconButton({ variant = 'secondary', size = 'md', icon, label, shortcut, pressed, look, tooltip = true, className, type = 'button', ...rest }: IconButtonProps) {
  const button = (
    <button
      {...rest}
      type={type}
      className={cn('button', className)}
      data-variant={variant === 'secondary' ? undefined : variant}
      data-size={size === 'md' ? undefined : size}
      data-icon-only=""
      aria-label={label}
      aria-pressed={pressed}
    >
      <Icon name={icon} look={look} />
    </button>
  );
  if (rest.disabled || !tooltip) return button;
  return (
    <Tooltip label={label} shortcut={shortcut}>
      {button}
    </Tooltip>
  );
}
