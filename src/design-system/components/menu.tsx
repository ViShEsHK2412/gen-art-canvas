import { ContextMenu as BaseContext } from '@base-ui/react/context-menu';
import { Menu as Base } from '@base-ui/react/menu';
import { Children, type ReactElement, type ReactNode } from 'react';
import type { IconName } from '../icon-names';
import { Kbd } from './feedback';
import { Icon } from './icon';
import { usePortalContainer } from './portal-container';

/**
 * A list of actions opened from a trigger (DESIGN §6.16). It opens instantly; arrows move, Home and End
 * jump, typing jumps to a match, Enter runs, Escape and Tab close and return focus to the trigger.
 * Compose it as <Menu><Menu.Trigger …/><Menu.Content>…items…</Menu.Content></Menu>.
 */
export function Menu({ children, open, onOpenChange }: { children: ReactNode; open?: boolean; onOpenChange?: (open: boolean) => void }) {
  return (
    <Base.Root open={open} onOpenChange={onOpenChange ? o => onOpenChange(o) : undefined}>
      {children}
    </Base.Root>
  );
}

/** The control that opens it. `render` is the element to use (a Button or IconButton). */
function MenuTrigger({ render }: { render: ReactElement<Record<string, unknown>> }) {
  return <Base.Trigger render={render} />;
}

export interface MenuContentProps {
  children?: ReactNode;
  side?: 'top' | 'bottom' | 'left' | 'right';
  align?: 'start' | 'center' | 'end';
  /** Shown when there are no items. */
  empty?: string;
}

const popupBody = (children: ReactNode, empty: string) => (Children.toArray(children).length === 0 ? <p className="menu__empty">{empty}</p> : children);

function MenuContent({ children, side = 'bottom', align = 'start', empty = 'No actions available' }: MenuContentProps) {
  const container = usePortalContainer();
  return (
    <Base.Portal container={container}>
      <Base.Positioner side={side} align={align} sideOffset={4} collisionPadding={8} className="menu-positioner">
        <Base.Popup className="menu">{popupBody(children, empty)}</Base.Popup>
      </Base.Positioner>
    </Base.Portal>
  );
}

interface ItemContent {
  icon?: IconName;
  label: string;
  /** Keys: ['Ctrl', 'D']. */
  shortcut?: readonly string[];
  /** Why it is unavailable, or a short note; shown where the shortcut goes. */
  hint?: string;
  disabled?: boolean;
}

const end = (shortcut?: readonly string[], hint?: string) => (hint ? <span className="kbd">{hint}</span> : shortcut?.length ? <Kbd keys={shortcut} /> : <span />);

function MenuItem({ icon, label, shortcut, hint, disabled, onSelect }: ItemContent & { onSelect?: () => void }) {
  return (
    <Base.Item className="menu__item" disabled={disabled} onClick={onSelect} label={label}>
      {icon ? <Icon name={icon} /> : <span />}
      <span className="menu__text">{label}</span>
      {end(shortcut, hint)}
    </Base.Item>
  );
}

function MenuCheckboxItem({ label, shortcut, hint, disabled, checked, onCheckedChange }: Omit<ItemContent, 'icon'> & { checked: boolean; onCheckedChange: (checked: boolean) => void }) {
  return (
    <Base.CheckboxItem className="menu__item" disabled={disabled} checked={checked} onCheckedChange={c => onCheckedChange(c)} label={label} closeOnClick={false}>
      <span className="menu__check">{checked ? <Icon name="check" /> : null}</span>
      <span className="menu__text">{label}</span>
      {end(shortcut, hint)}
    </Base.CheckboxItem>
  );
}

function MenuRadioGroup({ value, onValueChange, children }: { value: string; onValueChange: (value: string) => void; children: ReactNode }) {
  return (
    <Base.RadioGroup value={value} onValueChange={v => onValueChange(v as string)}>
      {children}
    </Base.RadioGroup>
  );
}

function MenuRadioItem({ value, label, shortcut, hint, disabled }: Omit<ItemContent, 'icon'> & { value: string }) {
  return (
    <Base.RadioItem className="menu__item" value={value} disabled={disabled} label={label} closeOnClick={false}>
      <span className="menu__check">
        <Base.RadioItemIndicator>
          <Icon name="check" />
        </Base.RadioItemIndicator>
      </span>
      <span className="menu__text">{label}</span>
      {end(shortcut, hint)}
    </Base.RadioItem>
  );
}

function MenuSeparator() {
  return <Base.Separator className="menu__sep" />;
}

/** A labelled group of items. */
function MenuGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Base.Group>
      <Base.GroupLabel className="menu__label">{label}</Base.GroupLabel>
      {children}
    </Base.Group>
  );
}

/** An item that opens a nested menu to the side. */
/** A submenu's `hint` is a sentence about its choices; it opens at the top of the submenu, never beside the label. */
function MenuSubmenu({ icon, label, disabled, hint, children }: Omit<ItemContent, 'shortcut'> & { children: ReactNode }) {
  const container = usePortalContainer();
  return (
    <Base.SubmenuRoot>
      <Base.SubmenuTrigger className="menu__item" disabled={disabled} label={label}>
        {icon ? <Icon name={icon} /> : <span />}
        <span className="menu__text">{label}</span>
        <Icon name="chevron-right" size="sm" />
      </Base.SubmenuTrigger>
      <Base.Portal container={container}>
        <Base.Positioner side="right" align="start" alignOffset={-4} collisionPadding={8} className="menu-positioner">
          <Base.Popup className="menu">
            {hint && <p className="menu__note">{hint}</p>}
            {children}
          </Base.Popup>
        </Base.Positioner>
      </Base.Portal>
    </Base.SubmenuRoot>
  );
}

Menu.Trigger = MenuTrigger;
Menu.Content = MenuContent;
Menu.Item = MenuItem;
Menu.CheckboxItem = MenuCheckboxItem;
Menu.RadioGroup = MenuRadioGroup;
Menu.RadioItem = MenuRadioItem;
Menu.Separator = MenuSeparator;
Menu.Group = MenuGroup;
Menu.Submenu = MenuSubmenu;

/**
 * The same menu, opened by right-click or the keyboard's menu key (Shift+F10) anywhere over its area
 * (DESIGN §6.16). Every action in it must also be reachable another way (a toolbar, Ctrl+K): a context
 * menu is a shortcut, never the only path. Compose it as
 * <ContextMenu><ContextMenu.Area>…</ContextMenu.Area><ContextMenu.Content>…Menu items…</ContextMenu.Content></ContextMenu>.
 */
export function ContextMenu({ children, onOpenChange }: { children: ReactNode; onOpenChange?: (open: boolean) => void }) {
  return <BaseContext.Root onOpenChange={onOpenChange ? o => onOpenChange(o) : undefined}>{children}</BaseContext.Root>;
}

/** The region that opens the menu; it renders a div around its children. */
function ContextMenuArea({ className, children }: { className?: string; children: ReactNode }) {
  return <BaseContext.Trigger className={className}>{children}</BaseContext.Trigger>;
}

function ContextMenuContent({ children, empty = 'No actions available' }: { children?: ReactNode; empty?: string }) {
  const container = usePortalContainer();
  return (
    <BaseContext.Portal container={container}>
      <BaseContext.Positioner collisionPadding={8} className="menu-positioner">
        <BaseContext.Popup className="menu">{popupBody(children, empty)}</BaseContext.Popup>
      </BaseContext.Positioner>
    </BaseContext.Portal>
  );
}

ContextMenu.Area = ContextMenuArea;
ContextMenu.Content = ContextMenuContent;
