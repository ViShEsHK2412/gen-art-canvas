import { cn } from '../cn';
import { Tooltip } from './tooltip';

/** none: not animated. animated: has keys, the playhead is between them. key: the playhead is on a key. */
export type DriverState = 'none' | 'animated' | 'key';

export interface DriverMarkProps {
  state: DriverState;
  /** Says the state and the action: "Speed is animated. Add a key at 2.5 s". */
  label: string;
  onToggle: () => void;
  disabled?: boolean;
  className?: string;
}

/**
 * The diamond before an animatable parameter (DESIGN.md §6.7): hollow and quiet when constant, hollow
 * and bright when animated, filled when the playhead is on a key. Click adds or removes the key there.
 */
export function DriverMark({ state, label, onToggle, disabled, className }: DriverMarkProps) {
  // The label already says the state and what a click does, so it is a plain button: aria-pressed
  // would say "pressed" while the name says "Remove it", two answers to one question.
  const button = (
    <button
      type="button"
      className={cn('driver', className)}
      data-driver={state === 'none' ? undefined : 'keys'}
      data-at-key={state === 'key' || undefined}
      aria-label={label}
      disabled={disabled}
      onClick={onToggle}
    />
  );
  return disabled ? button : <Tooltip label={label}>{button}</Tooltip>;
}
