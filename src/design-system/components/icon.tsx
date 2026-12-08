import spriteUrl from '../../../design-system/icons/sprite.svg?url';
import { cn } from '../cn';
import type { IconName } from '../icon-names';

export type IconSize = 'sm' | 'md' | 'lg';
export type IconStyle = 'outline' | 'fill';

export interface IconProps {
  name: IconName;
  size?: IconSize;
  /** `fill` only for play and pause; everything else is outline. */
  look?: IconStyle;
  className?: string;
}

/** A Lucide icon from the generated sprite. Always decorative: the control around it carries the name. */
export function Icon({ name, size = 'md', look = 'outline', className }: IconProps) {
  return (
    <svg
      className={cn('icon', className)}
      data-size={size === 'md' ? undefined : size}
      data-fill={look === 'fill' ? '' : undefined}
      aria-hidden="true"
      focusable="false"
    >
      <use href={`${spriteUrl}#i-${name}`} />
    </svg>
  );
}
