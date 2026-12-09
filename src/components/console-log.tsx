import { useEffect, useRef } from 'react';
import { Button } from '@/design-system/components/button';
import { Icon } from '@/design-system/components/icon';

export interface ConsoleLine {
  level: 'log' | 'warn' | 'error';
  text: string;
  /** The Code node that printed it, when one did. */
  source?: string;
  frame: number;
}

export interface ConsoleLogProps {
  lines: readonly ConsoleLine[];
  /** Lines the sketch printed past the limit per second, left out. */
  dropped: number;
  onClear: () => void;
}

/**
 * What a layer printed with console.log, info, warn and error, newest at the bottom. Collapsed to its
 * title until something is printed; scrolls to the newest line unless you have scrolled up to read.
 */
export function ConsoleLog({ lines, dropped, onClear }: ConsoleLogProps) {
  const list = useRef<HTMLOListElement>(null);
  const pinned = useRef(true);
  useEffect(() => {
    const el = list.current;
    if (el && pinned.current) el.scrollTop = el.scrollHeight;
  }, [lines]);
  const count = lines.length;
  return (
    <details className="console" open={count > 0 || undefined}>
      <summary className="console__bar">
        <span className="console__chevron">
          <Icon name="chevron-right" size="sm" />
        </span>
        <span>Console</span>
        {count > 0 && <span className="font-normal text-fg-tertiary">{count === 1 ? '1 line' : `${count.toLocaleString('en-US')} lines`}</span>}
        {dropped > 0 && <span className="min-w-0 truncate font-normal text-fg-tertiary">({dropped.toLocaleString('en-US')} left out: over 200 a second)</span>}
        {count > 0 && (
          <Button
            variant="ghost"
            size="sm"
            className="ms-auto"
            onClick={e => {
              e.preventDefault(); // inside <summary>: do not toggle
              onClear();
            }}
          >
            Clear
          </Button>
        )}
      </summary>
      {count === 0 ? (
        <p className="console__empty">Nothing printed yet. console.log in a sketch or a Code node shows here.</p>
      ) : (
        <ol
          ref={list}
          className="console__lines"
          aria-label="Console output"
          onScroll={e => {
            const el = e.currentTarget;
            pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 8;
          }}
        >
          {lines.map((l, i) => (
            // Lines are append-only and capped, so the position is a stable key within one list.
            // oxlint-disable-next-line react/no-array-index-key
            <li key={i} className="console__line" data-level={l.level === 'log' ? undefined : l.level}>
              <span className="console__mark">{l.level === 'log' ? null : <Icon name={l.level === 'error' ? 'alert' : 'info'} size="sm" />}</span>
              <code className="console__text">
                {l.source && <span className="text-fg-tertiary">{l.source}: </span>}
                {l.text}
              </code>
              <span className="console__frame">f{l.frame}</span>
            </li>
          ))}
        </ol>
      )}
    </details>
  );
}
