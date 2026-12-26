import type { ButtonHTMLAttributes, CSSProperties } from 'react';
import { cn } from '../cn';

export type KeyShape = 'smooth' | 'linear' | 'hold';

export interface TimelineKeyProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label' | 'children'> {
  /** Where it sits along its track, 0 to 1. */
  position: number;
  /** Diamond for smooth, square for linear, bar for hold (DESIGN.md §6.23). */
  shape: KeyShape;
  selected: boolean;
  /** "Key at 2.5 s, value 140". */
  label: string;
}

/** One keyframe on a timeline track: a focusable, draggable diamond. */
export function TimelineKey({ position, shape, selected, label, className, style, ...rest }: TimelineKeyProps) {
  return (
    <button
      {...rest}
      type="button"
      aria-label={label}
      title={label}
      // The selected key is the current one; clicking it again does not unselect it, so not a toggle.
      aria-current={selected || undefined}
      className={cn('key', className)}
      data-ease={shape === 'smooth' ? undefined : shape}
      data-selected={selected || undefined}
      style={{ ...style, left: `${position * 100}%` } as CSSProperties}
    />
  );
}
