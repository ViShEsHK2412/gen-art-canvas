import { Popover as Base } from '@base-ui/react/popover';
import type { ReactElement, ReactNode } from 'react';
import { cn } from '../cn';
import { usePortalContainer } from './portal-container';

/**
 * A raised panel opened from a trigger. From a pointer it grows from the trigger side (the enter
 * preset); from the keyboard it appears at once. Focus moves in; Escape closes and returns focus.
 * Compose it as <Popover><Popover.Trigger …/><Popover.Content …>…</Popover.Content></Popover>.
 */
export function Popover({ children, open, onOpenChange }: { children: ReactNode; open?: boolean; onOpenChange?: (open: boolean) => void }) {
  return (
    <Base.Root open={open} onOpenChange={onOpenChange ? o => onOpenChange(o) : undefined}>
      {children}
    </Base.Root>
  );
}

/** The control that opens it. `render` is the element to use (a Button or IconButton). */
function PopoverTrigger({ render }: { render: ReactElement<Record<string, unknown>> }) {
  return <Base.Trigger render={render} />;
}

export interface PopoverContentProps {
  children: ReactNode;
  /** Its accessible name, when it has no visible title. */
  label?: string;
  side?: 'top' | 'bottom' | 'left' | 'right';
  align?: 'start' | 'center' | 'end';
  className?: string;
}

function PopoverContent({ children, label, side = 'bottom', align = 'start', className }: PopoverContentProps) {
  const container = usePortalContainer();
  // Keyboard-opened popovers appear at once: the enter animation is for pointer opens only.
  const via = lastInput;
  return (
    <Base.Portal container={container}>
      <Base.Positioner side={side} align={align} sideOffset={6} collisionPadding={8} className="popover-positioner">
        <Base.Popup className={cn('popover', className)} aria-label={label} data-via={via}>
          {children}
        </Base.Popup>
      </Base.Positioner>
    </Base.Portal>
  );
}

/** The last kind of input, so a popover knows how it was opened. */
let lastInput: 'keyboard' | 'pointer' = 'pointer';
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', () => (lastInput = 'keyboard'), { capture: true, passive: true });
  window.addEventListener('pointerdown', () => (lastInput = 'pointer'), { capture: true, passive: true });
}

Popover.Trigger = PopoverTrigger;
Popover.Content = PopoverContent;
Popover.Close = Base.Close;
