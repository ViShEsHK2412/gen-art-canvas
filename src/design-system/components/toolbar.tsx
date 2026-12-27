import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '../cn';
import type { IconName } from '../icon-names';
import { keyshortcuts } from './button';
import { Icon } from './icon';
import { Menu } from './menu';
import { Tooltip } from './tooltip';

export interface ToolbarProps {
  label: string;
  /** Vertical: a tool strip; arrows Up and Down move instead of Left and Right. */
  orientation?: 'horizontal' | 'vertical';
  className?: string;
  children: ReactNode;
}

const ITEMS = 'button:not(:disabled), input:not(:disabled), [role="button"]';

/**
 * role="toolbar" with one tab stop (APG): Tab enters at the last item used and leaves; arrow keys,
 * Home and End move between items. Items mounted later (a rename field) join the same roving order.
 */
export function Toolbar({ label, orientation = 'horizontal', className, children }: ToolbarProps) {
  const ref = useRef<HTMLDivElement>(null);
  const current = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const rove = () => {
      const items = [...root.querySelectorAll<HTMLElement>(ITEMS)];
      const stop = current.current && items.includes(current.current) ? current.current : items[0];
      for (const el of items) el.tabIndex = el === stop ? 0 : -1;
    };
    const onFocus = (e: FocusEvent) => {
      if (e.target instanceof HTMLElement && e.target.matches(ITEMS)) {
        current.current = e.target;
        rove();
      }
    };
    rove();
    const watch = new MutationObserver(rove);
    watch.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled'] });
    root.addEventListener('focusin', onFocus);
    return () => {
      watch.disconnect();
      root.removeEventListener('focusin', onFocus);
    };
  }, []);
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const [back, forward] = orientation === 'vertical' ? ['ArrowUp', 'ArrowDown'] : ['ArrowLeft', 'ArrowRight'];
    if (![back, forward, 'Home', 'End'].includes(e.key)) return;
    if ((e.target as HTMLElement).closest('input, textarea')) return;
    const items = [...e.currentTarget.querySelectorAll<HTMLElement>(ITEMS)];
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (i < 0) return;
    e.preventDefault();
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : (i + (e.key === forward ? 1 : -1) + items.length) % items.length;
    items[next]?.focus();
  };
  return (
    <div ref={ref} role="toolbar" aria-label={label} aria-orientation={orientation} data-orientation={orientation === 'vertical' ? 'vertical' : undefined} className={cn('toolbar', className)} onKeyDown={onKeyDown}>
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

export interface ToolButtonProps {
  icon: IconName;
  /** The tool's name ("Hand"): the accessible name and the tooltip. */
  label: string;
  /** The key that picks it: ['H']. Shown in the tooltip and given to screen readers. */
  shortcut?: readonly string[];
  pressed: boolean;
  disabled?: boolean;
  onClick: () => void;
}

/** One tool in a tool strip: a square toggle, solid while it is the active tool. */
export function ToolButton({ icon, label, shortcut, pressed, disabled, onClick }: ToolButtonProps) {
  const button = (
    <button type="button" className="tool" aria-label={label} aria-pressed={pressed} aria-keyshortcuts={keyshortcuts(shortcut)} disabled={disabled} onClick={onClick}>
      <Icon name={icon} />
    </button>
  );
  if (disabled) return button;
  return (
    <Tooltip label={label} shortcut={shortcut} side="right">
      {button}
    </Tooltip>
  );
}

export interface ToolMenuItem {
  id: string;
  icon: IconName;
  label: string;
  shortcut?: readonly string[];
}

export interface ToolMenuButtonProps {
  /** The choices, one of which the button shows. */
  items: readonly ToolMenuItem[];
  /** The id the button shows and picks on a click: the last one chosen. */
  current: string;
  /** The family's name ("Shapes"): the menu trigger is "More shapes" from it. */
  label: string;
  pressed: boolean;
  onPick: (id: string) => void;
}

/**
 * A family of tools as one block (Figma's shape tools): the button picks the last one chosen; the strip
 * under it opens a menu of the rest, to the right of a vertical tool strip.
 */
export function ToolMenuButton({ items, current, label, pressed, onPick }: ToolMenuButtonProps) {
  const shown = items.find(i => i.id === current) ?? items[0]!;
  return (
    <div className="tool-split">
      <ToolButton icon={shown.icon} label={shown.label} shortcut={shown.shortcut} pressed={pressed} onClick={() => onPick(shown.id)} />
      <Menu>
        <Menu.Trigger
          render={
            <button type="button" className="tool-split__more" aria-label={`More ${label.toLowerCase()}`}>
              <Icon name="chevron-down" size="sm" />
            </button>
          }
        />
        <Menu.Content side="right" align="start">
          {items.map(i => (
            <Menu.Item key={i.id} icon={i.icon} label={i.label} shortcut={i.shortcut} onSelect={() => onPick(i.id)} />
          ))}
        </Menu.Content>
      </Menu>
    </div>
  );
}
