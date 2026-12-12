import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { IconButton } from '@/design-system/components/button';
import { TextField } from '@/design-system/components/fields';
import { Icon } from '@/design-system/components/icon';
import { Section } from '@/design-system/components/section';
import { RUNTIME_LABEL, type CatalogueEntry, type Preset } from '@/lib/presets';
import { cached } from '@/lib/perf';
import { THUMB_SIZE, type ThumbnailCache } from './thumbnails';

export interface PickerGroup {
  label: string;
  items: readonly Preset[];
  /** Folded until opened (the Library examples shelf). */
  folded?: boolean;
  /** No thumbnails: blanks and the node graph show an icon. */
  plain?: boolean;
}

export interface PresetPickerProps {
  groups: readonly PickerGroup[];
  value: Preset;
  onSelect: (p: Preset) => void;
  /** Adds the preset; `random` adds it with a random seed instead of the one its thumbnail shows. */
  onAdd: (p: Preset, random?: boolean) => void;
  /** Where thumbnails come from; without one, cards show the name only. */
  thumbnails?: ThumbnailCache;
  /** The search text to start with (state pages). */
  initialQuery?: string;
}

const isEntry = (p: Preset): p is CatalogueEntry => 'shows' in p;

/** Name, tags and "Shows" text, lower case, for search. */
const haystack = (p: Preset) => [p.name, p.description, ...(isEntry(p) ? [p.shows, ...p.tags, p.category] : [])].join(' ').toLowerCase();

export function matches(p: Preset, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const text = haystack(p);
  return words.every(w => text.includes(w));
}

/**
 * Presets by look: a search field, then a grid of cards per group with a thumbnail, the name and
 * what it shows. Click selects, double-click or Enter adds, Shift+Enter or the dice add with a random
 * seed. Arrow keys move between cards.
 */
export function PresetPicker({ groups, value, onSelect, onAdd, thumbnails, initialQuery = '' }: PresetPickerProps) {
  const [query, setQuery] = useState(initialQuery);
  const shown = groups.map(g => ({ ...g, items: query.trim() ? g.items.filter(p => matches(p, query)) : g.items })).filter(g => g.items.length > 0);
  const total = shown.reduce((n, g) => n + g.items.length, 0);
  // The selected card is the tab stop; when search hides it, the first card shown is.
  const visible = shown.filter(g => !g.folded || query.trim()).flatMap(g => g.items);
  const stop = visible.some(p => p.id === value.id) ? value.id : visible[0]?.id;
  const listRef = useRef<HTMLDivElement>(null);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const cards = [...(listRef.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])].filter(c => c.offsetParent !== null);
    const i = cards.indexOf(document.activeElement as HTMLElement);
    if (i < 0) return;
    let next = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = Math.min(cards.length - 1, i + (e.key === 'ArrowDown' ? columns(cards, i) : 1));
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = Math.max(0, i - (e.key === 'ArrowUp' ? columns(cards, i) : 1));
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = cards.length - 1;
    if (next < 0) return;
    e.preventDefault();
    cards[next]!.focus();
    cards[next]!.click();
  };

  return (
    <div className="grid gap-3">
      <TextField label="Search presets" hideLabel type="search" placeholder="Search by name or look" value={query} onChange={setQuery} />
      <p className="sr-only" aria-live="polite">
        {query.trim() ? (total === 1 ? '1 preset matches' : `${total} presets match`) : ''}
      </p>
      {total === 0 ? (
        <p className="py-6 text-center text-caption text-fg-tertiary wrap-anywhere">No presets match “{query.trim()}”. Try a look, such as lines, cells or physics.</p>
      ) : (
        <div ref={listRef} role="listbox" aria-label="Presets" className="preset-picker" onKeyDown={onKeyDown}>
          {shown.map(g => {
            const cards = (
              <div className="preset-grid">
                {g.items.map(p => (
                  <Card key={p.id} preset={p} selected={p.id === value.id} stop={p.id === stop} plain={g.plain} thumbnails={thumbnails} onSelect={onSelect} onAdd={onAdd} />
                ))}
              </div>
            );
            return g.folded && !query.trim() ? (
              <Section key={g.label} title={`${g.label} (${g.items.length})`} defaultOpen={false}>
                {cards}
              </Section>
            ) : (
              <div key={g.label} role="group" aria-label={g.label} className="grid gap-2">
                <div className="preset-picker__group" aria-hidden="true">
                  {g.label}
                </div>
                {cards}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Cards in the row of card `i`: how far Up and Down move. */
function columns(cards: HTMLElement[], i: number): number {
  const top = cards[i]!.offsetTop;
  const row = cards.filter(c => c.offsetTop === top && c.parentElement === cards[i]!.parentElement);
  return Math.max(1, row.length);
}

function Card({ preset, selected, stop, plain, thumbnails, onSelect, onAdd }: { preset: Preset; selected: boolean; stop: boolean; plain?: boolean; thumbnails?: ThumbnailCache; onSelect: (p: Preset) => void; onAdd: (p: Preset, random?: boolean) => void }) {
  const shows = isEntry(preset) ? preset.shows : preset.description;
  return (
    <div
      role="option"
      aria-selected={selected}
      aria-label={`${preset.name}. ${shows}`}
      tabIndex={stop ? 0 : -1}
      className="preset-card"
      data-focus="inset"
      onClick={() => onSelect(preset)}
      onDoubleClick={() => onAdd(preset)}
      onKeyDown={e => {
        if (e.key === 'Enter') {
          e.preventDefault();
          onAdd(preset, e.shiftKey);
        }
      }}
    >
      {plain ? (
        <span className="preset-card__thumb grid place-items-center" data-state="plain">
          <Icon name={preset.id.startsWith('blank') ? 'code' : 'graph'} />
        </span>
      ) : (
        <Thumbnail preset={preset} thumbnails={thumbnails} />
      )}
      <span className="preset-card__name">
        <bdi>{preset.name}</bdi>
      </span>
      <span className="preset-card__shows">{plain ? RUNTIME_LABEL[preset.runtime] : `Shows: ${shows}`}</span>
      {!plain && (
        <span className="preset-card__dice">
          {/* The card is the keyboard path (Shift+Enter); this is for the pointer. */}
          <IconButton size="sm" icon="dices" label={`Add ${preset.name} with a random seed`} tabIndex={-1} onClick={e => (e.stopPropagation(), onAdd(preset, true))} onDoubleClick={e => e.stopPropagation()} />
        </span>
      )}
    </div>
  );
}

/** A shown thumbnail's decoded size. */
const THUMB_BYTES = THUMB_SIZE * THUMB_SIZE * 4;

/** Loads when the card scrolls into view; a skeleton until then, the name alone if it fails. */
function Thumbnail({ preset, thumbnails }: { preset: Preset; thumbnails?: ThumbnailCache }) {
  const ref = useRef<HTMLSpanElement>(null);
  // Keyed by what the picture depends on, so a re-render with an equal preset object doesn't restart it.
  const latest = useRef(preset);
  useLayoutEffect(() => {
    latest.current = preset;
  });
  const [state, setState] = useState<{ url: string } | 'loading' | 'failed'>('loading');
  useEffect(() => {
    const el = ref.current;
    if (!el || !thumbnails) return;
    const abort = new AbortController();
    let url: string | null = null;
    const io = new IntersectionObserver(entries => {
      if (!entries.some(e => e.isIntersecting)) return;
      io.disconnect();
      thumbnails.load(latest.current, abort.signal).then(
        blob => {
          if (abort.signal.aborted) return;
          url = URL.createObjectURL(blob);
          cached.thumbnails += THUMB_BYTES;
          setState({ url });
        },
        () => !abort.signal.aborted && setState('failed'),
      );
    });
    io.observe(el);
    return () => {
      io.disconnect();
      abort.abort();
      if (url) {
        URL.revokeObjectURL(url);
        cached.thumbnails = Math.max(0, cached.thumbnails - THUMB_BYTES);
      }
    };
  }, [preset.id, preset.code, thumbnails]);
  const s = !thumbnails ? 'failed' : state;
  return (
    <span ref={ref} className="preset-card__thumb" data-state={typeof s === 'string' ? s : 'ready'}>
      {typeof s === 'object' && <img src={s.url} alt="" width={160} height={160} draggable={false} />}
      {s === 'failed' && <span className="preset-card__none">No preview</span>}
    </span>
  );
}
