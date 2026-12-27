// Adjust last action (2.17, D7): bottom-left on the canvas, the op just done with its inputs. Folded
// to its title until clicked or F9; editing a field re-runs the op in place of its history step.
import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { Button } from '@/design-system/components/button';
import { NumberField } from '@/design-system/components/number-field';
import { PropertyRow } from '@/design-system/components/section';
import type { Adjuster, AdjustView } from '@/features/document/adjust';

export interface AdjustLastProps {
  view: AdjustView;
  expanded: boolean;
  onExpand: (expanded: boolean) => void;
  onSet: (key: string, value: number) => void;
  /** Bumped by F9: the first field takes focus. */
  focusTick: number;
}

export function AdjustLast({ view, expanded, onExpand, onSet, focusTick }: AdjustLastProps) {
  const id = useId();
  const rows = useRef<HTMLDivElement>(null);
  // Only a bump after mounting asks for focus.
  const handled = useRef(focusTick);
  useEffect(() => {
    if (focusTick === handled.current) return;
    handled.current = focusTick;
    rows.current?.querySelector('input')?.focus();
  }, [focusTick]);
  return (
    <section className="adjust-last" aria-label={`Adjust ${view.label}`}>
      <Button variant="ghost" size="sm" icon={expanded ? 'chevron-down' : 'chevron-right'} className="w-full min-w-0 justify-start" aria-expanded={expanded} aria-controls={`${id}-rows`} tooltip="Change what the last action did" shortcut={['F9']} onClick={() => onExpand(!expanded)}>
        <span className="truncate">{view.label}</span>
      </Button>
      <div ref={rows} id={`${id}-rows`} hidden={!expanded} className="adjust-last__rows">
        {view.params.map(p => (
          <PropertyRow key={p.key} label={p.label} focuses={`${id}-${p.key}`}>
            <NumberField id={`${id}-${p.key}`} label={p.label} value={p.value} step={p.step} min={p.min} max={p.max} onChange={v => onSet(p.key, v)} />
          </PropertyRow>
        ))}
      </div>
    </section>
  );
}

/**
 * The panel for the adjuster's current offer, or nothing. `openRef` is set to what F9 runs: open the
 * panel and focus its first field (false when there is nothing to adjust).
 */
export function AdjustLastHost({ adjuster, openRef }: { adjuster: Adjuster; openRef: { current: (() => boolean) | null } }) {
  const view = useSyncExternalStore(adjuster.subscribe, adjuster.get);
  // Which offer is unfolded: a new offer starts folded.
  const [openFor, setOpenFor] = useState<number | null>(null);
  const [focusTick, setFocusTick] = useState(0);
  useEffect(() => {
    openRef.current = () => {
      const v = adjuster.get();
      if (!v) return false;
      setOpenFor(v.id);
      setFocusTick(t => t + 1);
      return true;
    };
    return () => {
      openRef.current = null;
    };
  }, [adjuster, openRef]);
  if (!view) return null;
  return <AdjustLast view={view} expanded={openFor === view.id} onExpand={on => setOpenFor(on ? view.id : null)} onSet={adjuster.set} focusTick={focusTick} />;
}
