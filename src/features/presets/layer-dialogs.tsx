import { detectLibraries, libraryBlocker, libraryById } from '@/lib/libraries';
import { useId, useMemo, useState } from 'react';
import { Button } from '@/design-system/components/button';
import { Dialog } from '@/design-system/components/dialog';
import { Message } from '@/design-system/components/feedback';
import { TextArea } from '@/design-system/components/fields';
import { Select } from '@/design-system/components/select';
import { TabPanel, Tabs } from '@/design-system/components/tabs';
import { analyzeSketch } from '@/lib/params';
import { NODE_PRESET } from '@/nodes/node-layer';
import { BLANK, galleryGroups, libraryShelf, pastedPreset, PRESET_SEED, type P5Major, type Preset } from '@/lib/presets';
import { PresetPicker, type PickerGroup } from './preset-picker';
import type { ThumbnailCache } from './thumbnails';

/** The presets by look (the catalogue's categories), then a node graph, blanks, and the Library examples, folded. */
const GROUPS: readonly PickerGroup[] = [
  ...galleryGroups().map(g => ({ label: g.category, items: g.items })),
  { label: 'Nodes', items: [NODE_PRESET], plain: true },
  { label: 'Blank', items: [BLANK.p5, BLANK.canvas, BLANK.pixi], plain: true },
  { label: 'Library examples', items: libraryShelf(), folded: true },
];
const CHOICES: readonly Preset[] = GROUPS.flatMap(g => g.items);
type Mode = 'presets' | 'paste';
type PasteLibrary = 'p5-1' | 'p5-2' | 'q5';

/**
 * Pick a starting point: a preset (no code needed), a blank sketch, or code pasted from the p5 editor
 * or OpenProcessing, which becomes the layer's code as it is, with nothing of a template mixed in.
 */
export interface AddLayerDialogProps {
  open: boolean;
  onClose: () => void;
  /** Adds a layer from the preset, at `seed` (default: a random one). */
  onAdd: (preset: Preset, seed?: number) => void;
  /** Code pasted onto the app (Ctrl+V outside a text field): opens on the Paste tab, filled in. */
  pastedCode?: string;
  /** Preset thumbnails; without it, cards show names only. */
  thumbnails?: ThumbnailCache;
}

export function AddLayerDialog({ open, onClose, onAdd, pastedCode, thumbnails }: AddLayerDialogProps) {
  const [mode, setMode] = useState<Mode>(pastedCode ? 'paste' : 'presets');
  const tabsId = useId();
  const [choice, setChoice] = useState<Preset>(CHOICES[0]!);
  const [pasted, setPasted] = useState(pastedCode ?? '');
  // Until the person picks a version: 1.x (most OpenProcessing sketches), or 2.x when the code uses a
  // library that only runs there (p5.brush).
  const [picked, setLibrary] = useState<PasteLibrary | null>(null);
  const needs2 = useMemo(() => detectLibraries(pasted).some(id => libraryById(id)!.p5?.every(m => m === '2')), [pasted]);
  const library: PasteLibrary = picked ?? (needs2 ? 'p5-2' : 'p5-1');
  const preset = useMemo(() => pastedPreset(pasted, library === 'p5-2' ? '2' : library === 'q5' ? 'q5' : ('1' as P5Major)), [pasted, library]);
  const check = useMemo(() => (pasted.trim() ? analyzeSketch(pasted) : null), [pasted]);

  const close = () => {
    onClose();
    setPasted('');
    setLibrary(null);
  };
  // A preset added as picked uses the seed its thumbnail shows; the dice pick a random one. Pasted
  // code and blanks keep a random seed, as before.
  const add = (p: Preset, random = false) => {
    onAdd(p, random || p === preset ? undefined : PRESET_SEED);
    close();
  };

  return (
    <Dialog
      open={open}
      onClose={close}
      title="Add layer"
      size="md"
      footer={
        <>
          <Button onClick={close}>Cancel</Button>
          {mode === 'presets' ? (
            <Button variant="primary" icon="plus" onClick={() => add(choice)}>
              Add {choice.name}
            </Button>
          ) : (
            <Button variant="primary" icon="paste" disabled={!pasted.trim()} onClick={() => add(preset)}>
              Add pasted sketch
            </Button>
          )}
        </>
      }
    >
      <div className="-mt-3 border-b border-line-subtle">
      <Tabs
        id={tabsId}
        label="How to start"
        items={[
          { value: 'presets', label: 'Presets' },
          { value: 'paste', label: 'Paste code' },
        ]}
        value={mode}
        onChange={setMode}
      />
      </div>
      {mode === 'presets' ? (
        <TabPanel tabs={tabsId} value="presets" className="grid gap-4">
          <p>Presets work without code: add one and shape it with sliders. Double-click or press Enter to add one; the dice add it with a random seed.</p>
          <PresetPicker groups={GROUPS} value={choice} onSelect={setChoice} onAdd={add} thumbnails={thumbnails} />
        </TabPanel>
      ) : (
        <TabPanel tabs={tabsId} value="paste" className="grid gap-4">
          <TextArea
            label="Sketch code"
            code
            autoFocus
            rows={10}
            value={pasted}
            onChange={setPasted}
            placeholder={'function setup() {\n  createCanvas(400, 400);\n}\n\nfunction draw() {\n  background(0);\n}'}
            help="Paste a whole sketch from the p5 editor or OpenProcessing. It becomes the layer's code exactly as pasted."
          />
          {preset.runtime === 'p5' ? (
            <Select
              label="p5 version"
              options={[
                { value: 'p5-1', label: 'p5 1.x (most OpenProcessing sketches)' },
                { value: 'p5-2', label: 'p5 2.x (current)' },
                { value: 'q5', label: 'q5 (faster, a few details differ)' },
              ]}
              value={library}
              onChange={setLibrary}
            />
          ) : (
            <p className="text-caption text-fg-tertiary">{preset.runtime === 'pixi' ? <>Detected a PixiJS sketch: it exports draw({'{ app }'}).</> : <>Detected a Canvas 2D sketch: it exports draw({'{ ctx }'}).</>}</p>
          )}
          <PastedLibraries code={pasted} preset={preset} />
          {check && !check.ok && (
            <Message tone="info" title={`The code has a problem${check.problem.line ? ` on line ${check.problem.line}` : ''}`}>
              <code className="block text-fg-primary wrap-anywhere">{check.problem.message}</code>
              <span className="mt-1 block">You can still add it and fix it in the code panel. It runs once it parses.</span>
            </Message>
          )}
        </TabPanel>
      )}
    </Dialog>
  );
}

/** Deleting cannot be undone yet (undo arrives with saving), so it asks first. */
export function DeleteLayerDialog({ name, onCancel, onConfirm }: { name: string | null; onCancel: () => void; onConfirm: () => void }) {
  return (
    <Dialog
      open={name !== null}
      onClose={onCancel}
      title={`Delete "${name ?? ''}"?`}
      footer={
        <>
          <Button onClick={onCancel} autoFocus>
            Cancel
          </Button>
          <Button variant="primary" onClick={onConfirm}>
            Delete layer
          </Button>
        </>
      }
    >
      <p className="wrap-anywhere">The layer, its code and its parameter values are removed. This cannot be undone yet.</p>
    </Dialog>
  );
}

/** Which add-on libraries came with the pasted code, and any the chosen p5 can't load. */
function PastedLibraries({ code, preset }: { code: string; preset: Preset }) {
  const found = detectLibraries(code).map(id => libraryById(id)!);
  if (!found.length) return null;
  const on = found.filter(l => preset.libraries?.includes(l.id));
  const off = found.filter(l => !preset.libraries?.includes(l.id));
  return (
    <p className="text-caption text-fg-tertiary" aria-live="polite">
      {on.length > 0 && `Also loads ${new Intl.ListFormat('en', { type: 'conjunction' }).format(on.map(l => l.name))}, found in the code. `}
      {off.map(l => `${l.name} is in the code too. ${libraryBlocker(l, preset.runtime, preset.p5 ?? '2')}`).join(' ')}
    </p>
  );
}
