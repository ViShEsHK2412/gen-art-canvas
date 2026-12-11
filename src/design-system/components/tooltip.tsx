import { Tooltip as Base } from '@base-ui/react/tooltip';
import type { ReactElement, ReactNode } from 'react';
import { Kbd } from './feedback';
import { usePortalContainer } from './portal-container';

/** One per app: tooltips open after 500 ms; once one is open, neighbours open at once. */
export function TooltipProvider({ children }: { children: ReactNode }) {
  return (
    <Base.Provider delay={500} closeDelay={0} timeout={600}>
      {children}
    </Base.Provider>
  );
}

export interface TooltipProps {
  /** What the control does. Never information that is not available elsewhere. */
  label: string;
  /** Keys, shown after the label: ['Ctrl', 'Z']. */
  shortcut?: readonly string[];
  side?: 'top' | 'bottom' | 'left' | 'right';
  /** The element it describes. It must stay focusable (use aria-disabled, never disabled). */
  children: ReactElement<Record<string, unknown>>;
}

/** An inverse caption beside a control. Opens on hover after the delay, or at once on keyboard focus. */
export function Tooltip({ label, shortcut, side = 'bottom', children }: TooltipProps) {
  return (
    <Base.Root>
      <Base.Trigger render={children} />
      <TooltipPopup label={label} shortcut={shortcut} side={side} />
    </Base.Root>
  );
}

export function TooltipPopup({ label, shortcut, side = 'bottom' }: Omit<TooltipProps, 'children'>) {
  const container = usePortalContainer();
  return (
    <Base.Portal container={container}>
      <Base.Positioner side={side} sideOffset={6} collisionPadding={8} className="tooltip-positioner">
        <Base.Popup className="tooltip">
          {label}
          {shortcut?.length ? <Kbd keys={shortcut} /> : null}
        </Base.Popup>
      </Base.Positioner>
    </Base.Portal>
  );
}

export { Base as TooltipParts };
