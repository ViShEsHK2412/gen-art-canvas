// State switcher and break-ui data toggle. Deliberately outside the design system (own CSS,
// system font, no tokens) so it never reads as part of the component under review.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import './switcher.css';

export interface SwitchState {
  id: string;
  label: string;
  group: string;
}

const readParam = (k: string) => new URLSearchParams(location.search).get(k);
function writeParam(k: string, v: string) {
  const u = new URL(location.href);
  u.searchParams.set(k, v);
  history.replaceState(null, '', u);
}

export function useParam<T extends string>(key: string, fallback: T): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(() => (readParam(key) as T | null) ?? fallback);
  const set = (v: T) => {
    writeParam(key, v);
    setValue(v);
  };
  return [value, set];
}

const Arrow = () => (
  <svg aria-hidden="true" viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 3v4a3 3 0 0 0 3 3h7" />
    <path d="m10 7 3 3-3 3" />
  </svg>
);

export function StateWorkbench({
  states,
  active,
  onChange,
  width,
  toggles,
  children,
}: {
  states: SwitchState[];
  active: string;
  onChange: (id: string) => void;
  /** Production width of the component's container. */
  width: number;
  toggles: ReactNode;
  children: ReactNode;
}) {
  const [hidden, setHidden] = useState(false);
  const groups = useMemo(() => {
    const m = new Map<string, SwitchState[]>();
    for (const s of states) m.set(s.group, [...(m.get(s.group) ?? []), s]);
    return [...m];
  }, [states]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if ((e.target as HTMLElement).closest('input, textarea, select, [contenteditable="true"]')) return;
      if (e.key === 'h' || e.key === 'H') {
        setHidden(h => !h);
        return;
      }
      const dir = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0;
      if (!dir) return;
      e.preventDefault();
      const i = states.findIndex(s => s.id === active);
      const next = states[(i + dir + states.length) % states.length];
      if (next) onChange(next.id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [states, active, onChange]);

  useEffect(() => {
    document.querySelector(`.state-switcher [data-state="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  return (
    <div className="state-page" style={{ '--stage': `${width}px` } as React.CSSProperties}>
      <div className="state-layout" data-hidden={hidden || undefined}>
        <nav className="state-switcher" aria-label="States">
          {groups.map(([group, items]) => (
            <div key={group} className="state-switcher-group" role="group" aria-labelledby={`states-${group}`}>
              <span className="state-switcher-heading" id={`states-${group}`}>
                <Arrow />
                {group}
              </span>
              {items.map(s => (
                <button key={s.id} type="button" data-state={s.id} aria-pressed={s.id === active} onClick={() => onChange(s.id)}>
                  {s.label}
                </button>
              ))}
            </div>
          ))}
        </nav>
        <div className="state-switcher-select">
          <select aria-label="State" value={active} onChange={e => onChange(e.target.value)}>
            {groups.map(([group, items]) => (
              <optgroup key={group} label={group}>
                {items.map(s => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>
        <div className="state-stage">{children}</div>
      </div>
      <div className="state-toggles" data-hidden={hidden || undefined}>
        {toggles}
      </div>
    </div>
  );
}

/** Bottom-center segmented toggle (break-ui): plain chrome, instant switching. */
export function Segment<T extends string>({ label, options, value, onChange }: { label: string; options: ReadonlyArray<[T, string]>; value: T; onChange: (v: T) => void }) {
  return (
    <div className="state-segment" role="radiogroup" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} type="button" role="radio" aria-checked={v === value} onClick={() => onChange(v)}>
          {text}
        </button>
      ))}
    </div>
  );
}
