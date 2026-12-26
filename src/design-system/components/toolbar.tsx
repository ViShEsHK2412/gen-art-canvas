import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '../cn';

export interface ToolbarProps {
  label: string;
  className?: string;
  children: ReactNode;
}

const ITEMS = 'button:not(:disabled), input:not(:disabled), [role="button"]';

/**
 * role="toolbar" with one tab stop (APG): Tab enters at the last item used and leaves; arrow keys,
 * Home and End move between items. Items mounted later (a rename field) join the same roving order.
 */
export function Toolbar({ label, className, children }: ToolbarProps) {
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
    if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key)) return;
    if ((e.target as HTMLElement).closest('input, textarea')) return;
    const items = [...e.currentTarget.querySelectorAll<HTMLElement>(ITEMS)];
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (i < 0) return;
    e.preventDefault();
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : (i + (e.key === 'ArrowRight' ? 1 : -1) + items.length) % items.length;
    items[next]?.focus();
  };
  return (
    <div ref={ref} role="toolbar" aria-label={label} className={cn('toolbar', className)} onKeyDown={onKeyDown}>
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
