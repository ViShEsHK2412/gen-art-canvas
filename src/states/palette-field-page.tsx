// State-machine + break-ui workbench for the palette setting: the field, the picker's tabs and the seed dice.
import { VIEW_RESOLVE } from '@/features/document/views';
import { useState } from 'react';
import { PaletteField } from '@/components/palette-field';
import { Inspector } from '@/components/inspector/inspector';
import { layerFromPreset, type Layer } from '@/lib/document';
import { applyDocAction } from './doc-actions';
import { DEFAULT_PALETTES, type Palette } from '@/lib/palettes';
import { SCHEMES, type Scheme } from '@/lib/palettes/generate';
import { PRESETS } from '@/lib/presets';
import { seedHistories } from '@/lib/seed-history';
import { WorkbenchPage, type DataSet, type WorkbenchState } from './workbench';

const BASE = DEFAULT_PALETTES[0]!;
const TWELVE: Palette = {
  ...BASE,
  id: 'demo/twelve',
  name: 'Twelve colours',
  accents: ['#e63946', '#f1a208', '#ffd166', '#06d6a0', '#118ab2', '#073b4c', '#8338ec', '#ff006e', '#fb5607', '#3a86ff', '#8ac926', '#6a4c93'],
  weights: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0.4],
};
const LONG: Palette = { ...BASE, id: 'demo/long', name: `${'Very long palette name that keeps on going '.repeat(3)}end`.slice(0, 120) };
// 200 palettes with names of every length, for the list's scrolling and truncation.
const MANY: Palette[] = Array.from({ length: 200 }, (_, i) => ({ ...DEFAULT_PALETTES[i % DEFAULT_PALETTES.length]!, id: `demo/${i}`, name: `${i + 1} · ${'Name '.repeat(1 + (i % 9))}`.trim() }));

/** The field in an inspector-wide row, live, so picks can be tried. */
function Field({ start, ...rest }: { start: Palette } & Omit<Parameters<typeof PaletteField>[0], 'value' | 'onChange' | 'label'>) {
  const [value, setValue] = useState(start);
  return (
    <div className="grid grid-cols-[88px_minmax(0,1fr)] items-center gap-2 p-3">
      <span className="text-caption text-fg-secondary">Palette</span>
      <PaletteField label="Palette" value={value} onChange={setValue} {...rest} />
    </div>
  );
}

/** A whole inspector for a layer with a palette param, with the dice history at its start or end. */
function InInspector({ at }: { at: 'none' | 'start' | 'end' }) {
  const [layer, setLayer] = useState<Layer>(() => {
    const l = layerFromPreset(PRESETS[0]!, [], 4127);
    const code = `export const params = { palette: { palette: 'chromotome/tundra3' }, count: { value: 40, min: 1, max: 100 } };\nfunction draw() {}`;
    const state = applyDocAction({ layers: [l], groups: [], tracks: [], selectedId: l.id, artboard: 'auto', duration: 600, loop: true }, { type: 'draft', id: l.id, draft: code });
    const ran = applyDocAction(state, { type: 'run', id: l.id });
    const out = { ...ran.layers[0]!, id: `dice-${at}` };
    if (at !== 'none') seedHistories.set(out.id, { seeds: [11, 22, 33, 4127], at: at === 'start' ? 0 : 3 });
    if (at === 'start') out.seed = 11;
    return out;
  });
  return (
    <Inspector resolve={VIEW_RESOLVE}
      layer={layer}
      tracks={[]}
      frame={0}
      fps={60}
      onToggleKey={() => {}}
      onParam={(key, value) => setLayer(l => ({ ...l, values: { ...l.values, [key]: value } }))}
      onSet={patch => setLayer(l => ({ ...l, ...patch }))}
      onTransform={() => {}}
      onResetTransform={() => {}}
      onResetParams={() => {}}
      onNewSeed={given => {
        const seed = given ?? 1000 + Math.floor(Math.random() * 9000);
        setLayer(l => ({ ...l, seed }));
        return seed;
      }}
      onDelete={() => {}}
    />
  );
}

function states(data: DataSet): WorkbenchState[] {
  const worst = data === 'worst';
  const start = worst ? LONG : BASE;
  const s = (id: string, label: string, group: string, render: () => React.ReactNode): WorkbenchState => ({ id, label, group, render });
  return [
    s('closed', 'Closed', 'Field', () => <Field start={start} />),
    s('twelve', 'A 12-colour palette', 'Field', () => <Field start={TWELVE} />),
    s('long', 'A 120-character name', 'Field', () => <Field start={LONG} />),
    s('disabled', 'Locked layer', 'Field', () => <Field start={start} disabled />),
    s('tab-chromotome', 'Chromotome tab', 'Picker', () => <Field start={start} defaultOpen initialTab="chromotome" />),
    s('tab-wada', 'Wada tab', 'Picker', () => <Field start={start} defaultOpen initialTab="wada" />),
    s('tab-riso', 'Riso tab', 'Picker', () => <Field start={start} defaultOpen initialTab="riso" />),
    s('tab-ours', 'Ours tab', 'Picker', () => <Field start={start} defaultOpen initialTab="gac" />),
    s('empty', '0 palettes', 'Picker', () => <Field start={start} defaultOpen initialTab="chromotome" demoLibrary={[]} />),
    s('many', '200 palettes, mixed names', 'Picker', () => <Field start={start} defaultOpen initialTab="chromotome" demoLibrary={worst ? [LONG, TWELVE, ...MANY] : MANY} />),
    ...SCHEMES.map(sc => s(`gen-${sc.value}`, `Generate: ${sc.label}`, 'Generate', () => <Field start={start} defaultOpen initialTab="generate" initialScheme={sc.value as Scheme} />)),
    s('dice-none', 'Dice, no history yet', 'Seed dice', () => <InInspector at="none" />),
    s('dice-start', 'Dice at the start of its history', 'Seed dice', () => <InInspector at="start" />),
    s('dice-end', 'Dice at the end of its history', 'Seed dice', () => <InInspector at="end" />),
  ];
}

export function PaletteFieldPage() {
  return <WorkbenchPage states={states} widths={[240, 320]} height={560} />;
}
