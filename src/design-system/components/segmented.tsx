import { Radio } from '@base-ui/react/radio';
import { RadioGroup } from '@base-ui/react/radio-group';
import { cn } from '../cn';
import type { IconName } from '../icon-names';
import { Icon } from './icon';

export interface SegmentedOption<V extends string> {
  value: V;
  label: string;
  icon?: IconName;
  disabled?: boolean;
}

export interface SegmentedProps<V extends string> {
  /** Names the group: "Renderer". */
  label: string;
  /** 2 to 4 options (DESIGN §6.3); more, or long labels, belong in a Select. */
  options: ReadonlyArray<SegmentedOption<V>>;
  value: V;
  onChange: (value: V) => void;
  disabled?: boolean;
  className?: string;
}

/**
 * A segmented control (DESIGN §6.3): a radiogroup of buttons on Base UI RadioGroup. Arrow keys move
 * and choose; only the chosen option is a tab stop.
 */
export function Segmented<V extends string>({ label, options, value, onChange, disabled, className }: SegmentedProps<V>) {
  return (
    <RadioGroup aria-label={label} value={value} onValueChange={v => onChange(v as V)} disabled={disabled} className={cn('segmented', className)}>
      {options.map(o => (
        <Radio.Root key={o.value} value={o.value} disabled={o.disabled} nativeButton render={<button type="button" title={o.label} />} className="segmented__item">
          {o.icon && <Icon name={o.icon} size="sm" />}
          <span className="truncate">{o.label}</span>
        </Radio.Root>
      ))}
    </RadioGroup>
  );
}
