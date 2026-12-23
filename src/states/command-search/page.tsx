// State-machine + break-ui workbench for command search (1.18): the list as the dialog holds it, on a
// registry of its own, so choosing a command here only reports it.
import { useMemo, useState } from 'react';
import { CommandList } from '@/features/input/command-search';
import { createCommandRegistry, type Command } from '@/features/input/commands';
import { WorkbenchPage, type DataSet, type WorkbenchState } from '../workbench';

/** The commands at launch, as the app registers them (labels, groups, keywords, keys), with nothing behind them. */
const LAUNCH: Omit<Command, 'run'>[] = [
  { id: 'file.save', label: 'Save', group: 'File', keys: ['$mod+KeyS'] },
  { id: 'file.save-as', label: 'Save as…', group: 'File', keys: ['$mod+Shift+KeyS'] },
  { id: 'file.open', label: 'Open…', group: 'File', keys: ['$mod+KeyO'] },
  { id: 'file.export', label: 'Export…', group: 'File', keys: ['$mod+Shift+KeyE'] },
  { id: 'edit.undo', label: 'Undo', group: 'Edit', keys: ['$mod+KeyZ'] },
  { id: 'edit.redo', label: 'Redo', group: 'Edit', keys: ['$mod+Shift+KeyZ'], when: () => false },
  { id: 'layer.add', label: 'Add from preset…', group: 'Layer' },
  { id: 'layer.restart', label: 'Restart layer', group: 'Layer' },
  { id: 'layer.new-seed', label: 'New seed', group: 'Layer' },
  { id: 'playback.toggle', label: 'Play / pause', group: 'Playback', shownKeys: ['Space'] },
  { id: 'view.zoom-in', label: 'Zoom in', group: 'View', keys: ['$mod+Equal'] },
  { id: 'view.zoom-out', label: 'Zoom out', group: 'View', keys: ['$mod+Minus'] },
  { id: 'view.actual', label: 'Zoom to 100%', group: 'View', keywords: ['actual size', 'one to one'], keys: ['Shift+Digit0'] },
  { id: 'view.fit-artboard', label: 'Fit artboard', group: 'View', keys: ['Shift+Digit1'] },
  { id: 'view.fit-selection', label: 'Fit selection', group: 'View', keys: ['Shift+Digit2'] },
  { id: 'view.hud', label: 'HUD', group: 'View', keys: ['Alt+KeyH'], checked: () => true },
  { id: 'view.checkerboard', label: 'Checkerboard', group: 'View', checked: () => true },
  { id: 'view.ground-dark', label: 'Canvas ground: Dark', group: 'View', checked: () => true },
  { id: 'view.ground-light', label: 'Canvas ground: Light', group: 'View', checked: () => false },
  { id: 'view.draft', label: 'Draft quality', group: 'View', checked: () => false },
  { id: 'view.present', label: 'Present', group: 'View', keywords: ['fullscreen', 'show', 'presentation'], keys: ['KeyF'] },
  { id: 'view.focus', label: 'Focus mode', group: 'View', keywords: ['hide panels', 'fullscreen'], keys: ['$mod+Backslash'] },
  { id: 'view.snapshot', label: 'Take snapshot', group: 'Compare', keys: ['Shift+F5'] },
  { id: 'search.open', label: 'Search commands', group: 'Help', keys: ['$mod+KeyK', 'F3'] },
];

const LONG = 'Restart every layer from frame zero and keep the seeds and values they have now'; // 80 characters
const WORLD = ['Écran plein', 'Zoom auf 100 %', '画布背景：深色', 'تكبير إلى ١٠٠٪', 'Масштаб по выделению', 'ズームイン'];

function many(worst: boolean): Omit<Command, 'run'>[] {
  const groups = ['File', 'Edit', 'Layer', 'View', 'Compare', 'Playback', 'Help', 'Nodes', 'Timeline', 'Export'];
  return Array.from({ length: 300 }, (_, i) => ({
    id: `demo.${i}`,
    label: worst && i % 9 === 0 ? `${LONG} ${i}` : worst && i % 5 === 0 ? `${WORLD[i % WORLD.length]} ${i}` : `${LAUNCH[i % LAUNCH.length]!.label} ${i + 1}`,
    group: groups[i % groups.length]!,
    keys: i % 3 === 0 ? [worst ? '$mod+Alt+Shift+F12' : LAUNCH[i % LAUNCH.length]!.keys?.[0] ?? 'KeyQ'] : undefined,
    checked: i % 11 === 0 ? () => true : undefined,
  }));
}

function Stage({ list, query, disabled }: { list: Omit<Command, 'run'>[]; query?: string; disabled?: boolean }) {
  const [chosen, setChosen] = useState('');
  const registry = useMemo(() => {
    const r = createCommandRegistry();
    r.register(list.map(c => ({ ...c, when: disabled ? () => false : c.when, run: () => setChosen(`Ran “${c.label}”`) })));
    return r;
  }, [list, disabled]);
  return (
    // As in the dialog: its width and body padding.
    <div className="grid content-start gap-2 p-6">
      <div className="bg-surface-raised p-6">
        <CommandList registry={registry} initialQuery={query} />
      </div>
      <p className="text-caption text-fg-tertiary" aria-live="polite">
        {chosen || 'Choose a command: it is only reported here.'}
      </p>
    </div>
  );
}

function states(data: DataSet): WorkbenchState[] {
  const worst = data === 'worst';
  const s = (id: string, label: string, group: string, render: () => React.ReactNode): WorkbenchState => ({ id, label, group, render });
  const launch = worst ? [...LAUNCH, { id: 'demo.long', label: LONG, group: 'Layer', keys: ['$mod+Alt+Shift+F12'] }, ...WORLD.map((l, i) => ({ id: `demo.w${i}`, label: l, group: 'View' }))] : LAUNCH;
  return [
    s('empty', 'Empty query: every command', 'Query', () => <Stage list={launch} />),
    s('found', 'Search for “zoom”', 'Query', () => <Stage list={launch} query="zoom" />),
    s('keyword', 'Search by a keyword (“fullscreen”)', 'Query', () => <Stage list={launch} query="fullscreen" />),
    s('none', 'No results', 'Query', () => <Stage list={launch} query={worst ? 'ꙮ'.repeat(30) + 'averyveryverylongunbrokensearchwordthatnevermatches' : 'zzz'} />),
    s('many', '300 commands', 'Content', () => <Stage list={many(worst)} />),
    s('long', 'An 80-character label', 'Content', () => <Stage list={[{ id: 'long', label: LONG, group: 'Layer', keys: ['$mod+Shift+KeyR'] }, ...LAUNCH]} />),
    s('disabled', 'Every row disabled', 'Content', () => <Stage list={launch} disabled />),
  ];
}

export function CommandSearchPage() {
  return <WorkbenchPage states={states} widths={[560, 320]} height={620} />;
}
