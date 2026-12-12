// State-machine + break-ui workbench for the preset picker (cards, thumbnails, search) inside its dialog.
import { useEffect, useRef, useState } from 'react';
import { PresetPicker, type PickerGroup } from '@/features/presets/preset-picker';
import type { ThumbnailCache } from '@/features/presets/thumbnails';
import { BLANK, galleryGroups, libraryShelf, type CatalogueEntry, type Preset } from '@/lib/presets';
import { NODE_PRESET } from '@/nodes/node-layer';
import { WorkbenchPage, type DataSet, type WorkbenchState } from './workbench';

const REAL: readonly PickerGroup[] = [
  ...galleryGroups().map(g => ({ label: g.category, items: g.items })),
  { label: 'Nodes', items: [NODE_PRESET], plain: true },
  { label: 'Blank', items: [BLANK.p5, BLANK.canvas, BLANK.pixi], plain: true },
  { label: 'Library examples', items: libraryShelf(), folded: true },
];

/** A made-up picture per preset: bands in a grey from its id, so cards differ. */
async function fakePicture(p: Preset): Promise<Blob> {
  const c = new OffscreenCanvas(64, 64);
  const g = c.getContext('2d')!;
  let h = 0;
  for (const ch of p.id) h = (h * 31 + ch.charCodeAt(0)) % 997;
  for (let i = 0; i < 8; i++) {
    g.fillStyle = `hsl(${(h + i * 40) % 360} 35% ${20 + i * 8}%)`;
    g.fillRect(0, i * 8, 64, 8);
  }
  return c.convertToBlob({ type: 'image/png' });
}

type Mode = 'loaded' | 'loading' | 'failed' | 'mixed';
const makeCache = (mode: Mode): ThumbnailCache => ({
  stats: { renders: 0, hits: 0 },
  load: (p, signal) => {
    const m = mode === 'mixed' ? (['loaded', 'loading', 'failed'] as const)[p.id.length % 3]! : mode;
    if (m === 'loaded') return fakePicture(p);
    if (m === 'failed') return Promise.reject(new Error('render failed'));
    return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
  },
});

/** Made once: a new cache object would restart every thumbnail. */
const CACHES = { loaded: makeCache('loaded'), loading: makeCache('loading'), failed: makeCache('failed'), mixed: makeCache('mixed') };
const cache = (mode: Mode) => CACHES[mode];

const LONG_NAME = 'A preset whose name is far longer than any card could ever show in one line of text, on purpose, to test it';
const many = (worst: boolean): PickerGroup[] => {
  const base = galleryGroups().flatMap(g => g.items);
  const items: CatalogueEntry[] = Array.from({ length: 200 }, (_, i) => ({ ...base[i % base.length]!, id: `demo-${i}`, name: worst && i % 7 === 0 ? LONG_NAME.slice(0, 120) : `${base[i % base.length]!.name} ${i + 1}` }));
  return [{ label: 'Flow', items: items.slice(0, 120) }, { label: 'Geometry', items: items.slice(120) }];
};

function Stage({ groups, thumbs, width, query, focus }: { groups: readonly PickerGroup[]; thumbs: ThumbnailCache; width?: number; query?: string; focus?: boolean }) {
  const first = groups.flatMap(g => g.items)[0]!;
  const [value, setValue] = useState<Preset>(first);
  const [added, setAdded] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  // Keyboard focus on the selected card, as after Tab from the search field.
  useEffect(() => {
    if (focus) ref.current?.querySelector<HTMLElement>('[role="option"][tabindex="0"]')?.focus({ focusVisible: true } as FocusOptions);
  }, [focus]);
  return (
    <div ref={ref} className="grid content-start gap-2 p-3" style={{ width }}>
      <PresetPicker groups={groups} value={value} onSelect={setValue} onAdd={(p, random) => setAdded(`Added ${p.name}${random ? ' with a random seed' : ''}`)} thumbnails={thumbs} initialQuery={query} />
      <p className="text-caption text-fg-tertiary" aria-live="polite">
        {added || `Selected: ${value.name}`}
      </p>
    </div>
  );
}

function states(data: DataSet): WorkbenchState[] {
  const worst = data === 'worst';
  const s = (id: string, label: string, group: string, render: () => React.ReactNode): WorkbenchState => ({ id, label, group, render });
  const longFirst: PickerGroup[] = worst ? [{ label: 'Flow', items: [{ ...REAL[0]!.items[0]!, name: LONG_NAME.slice(0, 120) }, ...REAL[0]!.items.slice(1)] }, ...REAL.slice(1)] : [...REAL];
  return [
    s('loaded', 'Thumbnails loaded', 'Thumbnails', () => <Stage groups={longFirst} thumbs={cache('loaded')} />),
    s('loading', 'Thumbnails loading (skeletons)', 'Thumbnails', () => <Stage groups={longFirst} thumbs={cache('loading')} />),
    s('failed', 'Thumbnails failed (names only)', 'Thumbnails', () => <Stage groups={longFirst} thumbs={cache('failed')} />),
    s('mixed', 'Loaded, loading and failed together', 'Thumbnails', () => <Stage groups={longFirst} thumbs={cache('mixed')} />),
    s('empty', 'Search with no results', 'Search', () => <Stage groups={longFirst} thumbs={cache('loaded')} query={worst ? 'ꙮ'.repeat(40) + 'averyveryverylongunbrokensearchwordthatnevermatches' : 'zzz'} />),
    s('found', 'Search for “flow”', 'Search', () => <Stage groups={longFirst} thumbs={cache('loaded')} query="flow" />),
    s('focus', 'Keyboard focus on a card', 'Search', () => <Stage groups={longFirst} thumbs={cache('loaded')} focus />),
    s('long', 'A 120-character name', 'Content', () => <Stage groups={[{ label: 'Flow', items: [{ ...REAL[0]!.items[0]!, name: LONG_NAME.slice(0, 120) }, ...REAL[0]!.items.slice(1)] }]} thumbs={cache('loaded')} />),
    s('many', '200 presets', 'Content', () => <Stage groups={many(worst)} thumbs={cache('mixed')} />),
    s('narrow', 'In a 240 px wide dialog', 'Sizes', () => <Stage groups={longFirst} thumbs={cache('loaded')} width={240} />),
  ];
}

export function PresetPickerPage() {
  return <WorkbenchPage states={states} widths={[560, 320]} height={620} />;
}
