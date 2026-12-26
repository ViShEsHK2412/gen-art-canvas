import { createContext, useContext, useLayoutEffect, useRef, type HTMLAttributes, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '../cn';
import type { IconName } from '../icon-names';
import { Icon } from './icon';

export interface ListProps {
  label: string;
  className?: string;
  /** Scroll inside a capped height (about twelve rows) instead of growing. */
  scroll?: boolean;
  /** Rows nest (depth) and some fold: a tree of treeitems with levels instead of a listbox. */
  tree?: boolean;
  children: ReactNode;
}

const ROWS = '[role="option"], [role="treeitem"]';
const InTree = createContext(false);

/**
 * A single-select listbox: Up and Down move focus between rows and select the row they land on.
 * The selected row is the one tab stop; with nothing selected, the first row is.
 */
export function List({ label, className, scroll, tree = false, children }: ListProps) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const rows = [...(ref.current?.querySelectorAll<HTMLElement>(ROWS) ?? [])];
    const stop = rows.find(r => r.getAttribute('aria-selected') === 'true') ?? rows[0];
    for (const r of rows) r.tabIndex = r === stop ? 0 : -1;
  });
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.altKey || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End')) return;
    if ((e.target as HTMLElement).closest('input, textarea')) return;
    const rows = [...e.currentTarget.querySelectorAll<HTMLElement>(ROWS)];
    const i = rows.indexOf(document.activeElement as HTMLElement);
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? rows.length - 1 : i + (e.key === 'ArrowDown' ? 1 : -1);
    const row = rows[Math.max(0, Math.min(rows.length - 1, next))];
    if (!row) return;
    e.preventDefault();
    row.focus();
    // Selection follows focus, but a row that folds (a group header) only takes focus: arrows never act.
    if (!row.hasAttribute('aria-expanded')) row.click();
  };
  return (
    <div ref={ref} role={tree ? 'tree' : 'listbox'} aria-label={label} className={cn('tree', className)} data-scroll={scroll || undefined} onKeyDown={onKeyDown}>
      <InTree.Provider value={tree}>{children}</InTree.Provider>
    </div>
  );
}

/** A labelled run of rows inside a List. Arrow keys move across groups as one list. */
export function ListGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="tree__group">
      <div className="tree__group-label" aria-hidden="true">
        {label}
      </div>
      {children}
    </div>
  );
}

export type DropEdge = 'before' | 'after' | null;

export interface ListRowProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children' | 'title'> {
  selected: boolean;
  icon: IconName;
  /** The visible name, or an input while renaming. */
  name: ReactNode;
  /** Full name for the tooltip when it truncates. */
  title: string;
  meta?: ReactNode;
  /** Hidden or otherwise inactive: name and icon dimmed. */
  dimmed?: boolean;
  /** Trailing actions; hidden until hover, focus or selection unless pressed. */
  actions?: ReactNode;
  drop?: DropEdge;
  depth?: number;
}

/** One row of a list or tree: icon, name, meta and trailing actions. */
export function ListRow({ selected, icon, name, title, meta, dimmed, actions, drop, depth = 0, className, ...rest }: ListRowProps) {
  // aria-expanded is valid on a treeitem, not on an option: a row that folds needs the tree.
  const tree = useContext(InTree);
  return (
    <div
      {...rest}
      role={tree ? 'treeitem' : 'option'}
      aria-level={tree ? depth + 1 : undefined}
      aria-selected={selected}
      tabIndex={selected ? 0 : -1}
      title={title}
      className={cn('row', className)}
      data-hidden={dimmed || undefined}
      data-drop={drop ?? undefined}
      data-focus="inset"
      style={{ '--depth': depth } as React.CSSProperties}
    >
      <span className="row__kind grid">
        <Icon name={icon} />
      </span>
      <span className="row__name">
        <bdi>{name}</bdi>
      </span>
      {meta && <span className="row__meta">{meta}</span>}
      {actions && <span className="row__actions">{actions}</span>}
    </div>
  );
}
