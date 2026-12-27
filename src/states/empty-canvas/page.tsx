// State-machine + break-ui workbench for the empty artboard (2.19) and the ? shortcut sheet: the hint on
// a default artboard, a 1×1 artboard in a 320×200 viewport at 1 %, a 240-wide strip, and the sheet with
// the real sections, long labels and many keys.
import { useMemo, useState } from 'react';
import { Button } from '@/design-system/components/button';
import { centredAt, createCamera } from '@/features/canvas/camera';
import { SketchViewport } from '@/features/canvas/sketch-viewport';
import { createCommandRegistry, type Command } from '@/features/input/commands';
import { ShortcutList, ShortcutSheet } from '@/features/input/shortcut-sheet';
import { createToolState } from '@/features/input/tool-state';
import { ToolStrip } from '@/features/tools/tool-strip';
import { WorkbenchPage, type WorkbenchState } from '../workbench';

const LONG = 'Distribute the selected objects so the spaces between their bounding boxes are equal horizontally';

function Empty({ artboard, w, h, zoom }: { artboard: { width: number; height: number }; w: number; h: number; zoom?: number }) {
  const [examples, setExamples] = useState(0);
  const camera = useMemo(() => {
    const c = createCamera();
    if (zoom) c.set(centredAt({ x: 0, y: 0, ...artboard }, { width: w, height: h }, zoom));
    return c;
  }, [artboard, w, h, zoom]);
  const tools = useMemo(() => createToolState(), []);
  return (
    <div className="grid content-start gap-2">
      <div className="grid max-w-full border border-line-subtle bg-surface-base" style={{ width: w, height: h }}>
        <SketchViewport camera={camera} artboard={artboard} selectedId={null} layers={[]} tools={<ToolStrip state={tools} />} onNewLayer={() => setExamples(n => n + 1)} />
      </div>
      <p className="text-caption text-fg-tertiary" data-testid="examples-opened">
        Start from an example pressed: {examples}
      </p>
    </div>
  );
}

const registry = (commands: Command[]) => {
  const r = createCommandRegistry();
  r.register(commands);
  return r;
};
const cmd = (id: string, label: string, group: string, keys: string[]): Command => ({ id, label, group, keys, run: () => {} });
const REAL = registry([
  cmd('tool.select', 'Select tool', 'Tools', ['KeyV']),
  cmd('tool.rect', 'Rectangle tool', 'Tools', ['KeyR']),
  cmd('file.save', 'Save', 'File', ['$mod+KeyS']),
  cmd('edit.undo', 'Undo', 'Edit', ['$mod+KeyZ']),
  cmd('edit.redo', 'Redo', 'Edit', ['$mod+Shift+KeyZ', '$mod+KeyY']),
  cmd('edit.adjust-last', 'Adjust last action', 'Edit', ['F9']),
  { id: 'playback.toggle', label: 'Play / pause', group: 'Playback', shownKeys: ['Space'], run: () => {} },
  cmd('help.shortcuts', 'Keyboard shortcuts', 'Help', ['Shift+Slash']),
  cmd('search.open', 'Search commands', 'Help', ['$mod+KeyK', 'F3']),
]);
const STRESS = registry([
  cmd('long', LONG, 'Arrange', ['$mod+Alt+Shift+KeyH']),
  cmd('many', 'Zoom in', 'View', ['$mod+Equal', 'Equal', 'NumpadAdd', '$mod+NumpadAdd']),
  ...Array.from({ length: 40 }, (_, i) => cmd(`n${i}`, `Command ${i + 1}`, `Section ${Math.floor(i / 8) + 1}`, [`$mod+Digit${i % 10}`])),
]);

function Sheet() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>Open the sheet</Button>
      <ShortcutSheet open={open} onClose={() => setOpen(false)} registry={REAL} />
    </>
  );
}

const states = (): WorkbenchState[] => [
  { id: 'default', label: 'Empty 1080² artboard', group: 'Empty canvas', render: () => <Empty artboard={{ width: 1080, height: 1080 }} w={720} h={420} /> },
  { id: 'tiny', label: '1×1 artboard, 320×200, zoom 1 %', group: 'Empty canvas', render: () => <Empty artboard={{ width: 1, height: 1 }} w={320} h={200} zoom={0.01} /> },
  { id: 'narrow', label: '240×200 viewport', group: 'Stress', render: () => <Empty artboard={{ width: 1080, height: 1920 }} w={240} h={200} /> },
  { id: 'sheet', label: 'Shortcut list (sections)', group: 'Shortcut sheet', render: () => <ShortcutList registry={REAL} /> },
  { id: 'sheet-dialog', label: 'The sheet as a dialog', group: 'Shortcut sheet', render: () => <Sheet /> },
  { id: 'sheet-stress', label: 'Long labels, long keys, 40 rows', group: 'Stress', render: () => <ShortcutList registry={STRESS} /> },
];

export const EmptyCanvasPage = () => <WorkbenchPage states={states} widths={[760, 360, 240]} height={520} />;
