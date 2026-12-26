import { useEffect, useState, type CSSProperties } from 'react';
import { Button, IconButton } from '@/design-system/components/button';
import { Switch } from '@/design-system/components/fields';
import { List } from '@/design-system/components/list';
import { ParamSlider } from '@/design-system/components/param-slider';
import { Popover } from '@/design-system/components/popover';
import { Select } from '@/design-system/components/select';
import { Tabs } from '@/design-system/components/tabs';
import { PALETTE_LIBRARIES, loadLibrary, type Palette, type PaletteSource } from '@/lib/palettes';
import { SCHEMES, generatePalette, type Scheme } from '@/lib/palettes/generate';

type Tab = PaletteSource | 'generate';

const TABS: readonly { value: Tab; label: string }[] = [...PALETTE_LIBRARIES.map(l => ({ value: l.source as Tab, label: l.name })), { value: 'generate', label: 'Generate' }];

/** A library shows at most this many rows; the vendored ones are all smaller. */
export const PALETTE_ROWS = 400;

/** The palette as a strip: background, then the accents sized by weight, then the ink. */
export function PaletteStrip({ palette, className }: { palette: Palette; className?: string }) {
  const total = palette.weights.reduce((a, w) => a + w, 0) || 1;
  return (
    <span className={className ? `palette-strip ${className}` : 'palette-strip'} aria-hidden="true">
      <span style={{ background: palette.background, flexGrow: 0.6 } as CSSProperties} />
      {palette.accents.map((c, i) => (
        <span key={i} style={{ background: c, flexGrow: ((palette.weights[i] ?? 0) / total) * palette.accents.length } as CSSProperties} />
      ))}
      <span style={{ background: palette.ink, flexGrow: 0.4 } as CSSProperties} />
    </span>
  );
}

export interface PaletteFieldProps {
  label: string;
  /** Lands on the trigger button, for a PropertyRow's `htmlFor`. */
  id?: string;
  value: Palette;
  disabled?: boolean;
  onChange: (palette: Palette) => void;
  /** Opens with this tab (state pages). */
  initialTab?: Tab;
  /** Starts open (state pages). */
  defaultOpen?: boolean;
  /** Palettes to show in place of a library (state pages: empty, huge). */
  demoLibrary?: readonly Palette[];
  /** The Generate tab's first scheme (state pages). */
  initialScheme?: Scheme;
}

/** A palette setting: the strip and name, opening a picker with the libraries and a generator. */
export function PaletteField({ label, id, value, disabled, onChange, initialTab, defaultOpen, demoLibrary, initialScheme }: PaletteFieldProps) {
  const [open, setOpen] = useState(!!defaultOpen);
  const [tab, setTab] = useState<Tab>(initialTab ?? (value.source === 'gac' && value.id.startsWith('gac/generated') ? 'generate' : value.source));
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        render={
          <Button id={id} size="sm" className="w-full min-w-0 justify-start" disabled={disabled} aria-label={`${label}: ${value.name}. Change palette`}>
            <span className="flex min-w-0 flex-1 items-center gap-2">
              <PaletteStrip palette={value} />
              <span className="min-w-0 flex-1 truncate text-start">{value.name}</span>
            </span>
          </Button>
        }
      />
      <Popover.Content label={`${label} palettes`} side="left" align="start">
        <div className="palette-picker">
          <Tabs label="Palette library" items={TABS} value={tab} onChange={setTab} />
          {tab === 'generate' ? <GenerateTab value={value} onChange={onChange} initialScheme={initialScheme} /> : <LibraryTab source={tab} value={value} onChange={onChange} demo={demoLibrary} />}
        </div>
      </Popover.Content>
    </Popover>
  );
}

function LibraryTab({ source, value, onChange, demo }: { source: PaletteSource; value: Palette; onChange: (p: Palette) => void; demo?: readonly Palette[] }) {
  const [loaded, setLoaded] = useState<{ source: PaletteSource; list: readonly Palette[] } | null>(null);
  useEffect(() => {
    if (demo) return;
    let live = true;
    void loadLibrary(source).then(list => live && setLoaded({ source, list }));
    return () => {
      live = false;
    };
  }, [source, demo]);
  const list = demo ?? (loaded?.source === source ? loaded.list : null);
  const name = TABS.find(t => t.value === source)!.label;
  const credit = PALETTE_LIBRARIES.find(l => l.source === source)?.credit;
  // Shuffling is an edit, not render state, so any random source will do.
  const shuffle = () => list?.length && onChange(list[Math.floor(Math.random() * list.length)]!);
  const shown = list?.slice(0, PALETTE_ROWS) ?? [];
  return (
    <div role="tabpanel" aria-label={name} className="grid grid-cols-[minmax(0,1fr)] gap-2">
      <div className="flex items-center gap-2 pt-2">
        <span className="min-w-0 flex-1 truncate text-caption text-fg-tertiary">{list === null ? 'Loading…' : list.length === 1 ? '1 palette' : `${list.length} palettes`}</span>
        <IconButton size="sm" icon="shuffle" label={`Shuffle: a random ${name} palette`} disabled={!list?.length} onClick={shuffle} />
      </div>
      {list !== null && list.length === 0 ? (
        <p className="py-4 text-caption text-fg-tertiary">This library has no palettes.</p>
      ) : (
        <List label={`${name} palettes`} scroll>
          {shown.map(p => (
            <div
              key={p.id}
              role="option"
              aria-selected={p.id === value.id}
              tabIndex={p.id === value.id || (!shown.some(x => x.id === value.id) && p === shown[0]) ? 0 : -1}
              title={p.name}
              className="palette-row"
              data-focus="inset"
              onClick={() => p.id !== value.id && onChange(p)}
              onKeyDown={e => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  if (p.id !== value.id) onChange(p);
                }
              }}
            >
              <PaletteStrip palette={p} />
              <span className="palette-row__name">
                <bdi>{p.name}</bdi>
              </span>
            </div>
          ))}
        </List>
      )}
      {credit && <p className="text-caption text-fg-tertiary">{credit}</p>}
    </div>
  );
}

function GenerateTab({ value, onChange, initialScheme = 'analogous' }: { value: Palette; onChange: (p: Palette) => void; initialScheme?: Scheme }) {
  const [scheme, setScheme] = useState<Scheme>(initialScheme);
  const [hue, setHue] = useState(200);
  const [dark, setDark] = useState(false);
  const made = generatePalette(scheme, hue, dark);
  const using = made.id === value.id;
  return (
    <div role="tabpanel" aria-label="Generate" className="grid gap-3 pt-3">
      <div className="grid grid-cols-[72px_minmax(0,1fr)] items-center gap-x-2 gap-y-2">
        <span className="text-caption text-fg-secondary">Scheme</span>
        <Select label="Scheme" hideLabel options={SCHEMES} value={scheme} onChange={(v: Scheme) => setScheme(v)} />
        <span className="text-caption text-fg-secondary">Hue</span>
        <ParamSlider id="palette-hue" label="Hue" value={Math.round(hue)} min={0} max={359} step={1} unit="°" onChange={setHue} />
        <span className="text-caption text-fg-secondary">Dark</span>
        <Switch label="Dark background" hideLabel checked={dark} onChange={setDark} />
      </div>
      <PaletteStrip palette={made} className="palette-strip--large" />
      <div className="flex gap-2">
        <IconButton size="sm" icon="shuffle" label="Shuffle: a random hue" onClick={() => setHue(Math.floor(Math.random() * 360))} />
        <Button size="sm" variant={using ? 'secondary' : 'primary'} disabled={using} onClick={() => onChange(made)}>
          {using ? 'In use' : 'Use this palette'}
        </Button>
      </div>
    </div>
  );
}
