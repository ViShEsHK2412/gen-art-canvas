import { useId, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '../cn';

export interface TabItem<V extends string> {
  value: V;
  label: string;
}

export interface TabsProps<V extends string> {
  label: string;
  items: ReadonlyArray<TabItem<V>>;
  value: V;
  onChange: (value: V) => void;
  /** A tab is pointed at or focused: a chance to load what it shows before it is chosen. */
  onPreview?: (value: V) => void;
  /** Give it when a TabPanel shows the chosen tab's content: the same id goes to the panel's `tabs`. */
  id?: string;
  className?: string;
}

/** APG tabs: arrow keys move and select, only the selected tab is a tab stop. Pair with TabPanel. */
export function Tabs<V extends string>({ label, items, value, onChange, onPreview, id, className }: TabsProps<V>) {
  const own = useId();
  const base = id ?? own;
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = items.findIndex(t => t.value === value);
    const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: items.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    const item = items[(next + items.length) % items.length];
    if (!item) return;
    onChange(item.value);
    e.currentTarget.querySelector<HTMLButtonElement>(`[data-value="${item.value}"]`)?.focus();
  };
  return (
    <div role="tablist" aria-label={label} className={cn('tabs', className)} onKeyDown={onKeyDown}>
      {items.map(t => (
        <button
          key={t.value}
          type="button"
          role="tab"
          id={`${base}-tab-${t.value}`}
          // Only the chosen tab's panel exists, and only when there is a TabPanel at all.
          aria-controls={id && t.value === value ? `${id}-panel-${t.value}` : undefined}
          aria-selected={t.value === value}
          tabIndex={t.value === value ? 0 : -1}
          data-value={t.value}
          className="tab"
          data-focus="inset"
          onClick={() => onChange(t.value)}
          onPointerEnter={onPreview && (() => onPreview(t.value))}
          onFocus={onPreview && (() => onPreview(t.value))}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

export interface TabPanelProps {
  /** The `id` given to its Tabs. */
  tabs: string;
  /** The tab this panel shows; it takes that tab's label as its name. */
  value: string;
  className?: string;
  children: ReactNode;
}

export function TabPanel({ tabs, value, className, children }: TabPanelProps) {
  return (
    <div role="tabpanel" id={`${tabs}-panel-${value}`} aria-labelledby={`${tabs}-tab-${value}`} className={cn('panel__body', className)}>
      {children}
    </div>
  );
}
