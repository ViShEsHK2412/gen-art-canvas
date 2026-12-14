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
  className?: string;
}

/** APG tabs: arrow keys move and select, only the selected tab is a tab stop. Pair with TabPanel. */
export function Tabs<V extends string>({ label, items, value, onChange, onPreview, className }: TabsProps<V>) {
  const base = useId();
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
          aria-controls={`${base}-panel-${t.value}`}
          aria-selected={t.value === value}
          tabIndex={t.value === value ? 0 : -1}
          data-value={t.value}
          className="tab"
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
  /** The visible label of the tab this panel belongs to. */
  label: string;
  className?: string;
  children: ReactNode;
}

export function TabPanel({ label, className, children }: TabPanelProps) {
  return (
    <div role="tabpanel" aria-label={label} className={cn('panel__body', className)}>
      {children}
    </div>
  );
}
