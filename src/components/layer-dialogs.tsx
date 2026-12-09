import { detectLibraries, libraryBlocker, libraryById } from '@/lib/libraries';
import { useMemo, useState } from 'react';
import { Button } from '@/design-system/components/button';
import { Dialog } from '@/design-system/components/dialog';
import { Message } from '@/design-system/components/feedback';
import { TextArea } from '@/design-system/components/fields';
import { List, ListGroup, ListRow } from '@/design-system/components/list';
import { Select } from '@/design-system/components/select';
import { TabPanel, Tabs } from '@/design-system/components/tabs';
import { analyzeSketch } from '@/lib/params';
import { GEO_PRESETS } from '@/lib/geo-presets';
import { NODE_PRESET } from '@/nodes/node-layer';
import { BLANK, pastedPreset, PRESETS, RUNTIME_LABEL, type P5Major, type Preset } from '@/lib/presets';

const GEO_IDS = new Set(GEO_PRESETS.map(p => p.id));
/** The preset list, grouped: sketches, drawing with geo, a node graph, sketches with add-on libraries, blanks. */
const GROUPS: ReadonlyArray<{ label: string; items: readonly Preset[] }> = [
  { label: 'Sketches', items: PRESETS.filter(p => !GEO_IDS.has(p.id) && !p.libraries?.length) },
  { label: 'Geometry', items: GEO_PRESETS },
  { label: 'Nodes', items: [NODE_PRESET] },
  { label: 'With libraries', items: PRESETS.filter(p => !GEO_IDS.has(p.id) && !!p.libraries?.length) },
  { label: 'Blank', items: [BLANK.p5, BLANK.canvas, BLANK.pixi] },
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
  onAdd: (preset: Preset) => void;
  /** Code pasted onto the app (Ctrl+V outside a text field): opens on the Paste tab, filled in. */
  pastedCode?: string;
}

export function AddLayerDialog({ open, onClose, onAdd, pastedCode }: AddLayerDialogProps) {
  const [mode, setMode] = useState<Mode>(pastedCode ? 'paste' : 'presets');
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
  const add = (p: Preset) => {
    onAdd(p);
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
        <TabPanel label="Presets" className="grid gap-4">
          <p>Presets work without code: add one and shape it with sliders. Blank sketches start from a few lines of p5, Canvas 2D or PixiJS.</p>
          <div className="border border-line-subtle">
            <List label="Starting points" scroll>
              {GROUPS.map(g => (
                <ListGroup key={g.label} label={g.label}>
                  {g.items.map(p => (
                    <ListRow
                      key={p.id}
                      selected={p.id === choice.id}
                      icon={p.id.startsWith('blank') ? 'code' : p.id === NODE_PRESET.id ? 'graph' : 'sketch'}
                      title={p.description}
                      name={p.name}
                      meta={[p.runtime === 'canvas' ? 'canvas' : RUNTIME_LABEL[p.runtime], ...(p.libraries ?? []).map(id => libraryById(id)?.name)].filter(Boolean).join(' · ')}
                      onClick={() => setChoice(p)}
                      onDoubleClick={() => add(p)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          add(choice);
                        }
                      }}
                    />
                  ))}
                </ListGroup>
              ))}
            </List>
          </div>
          <p className="text-caption text-fg-tertiary" aria-live="polite">
            {choice.description}
          </p>
        </TabPanel>
      ) : (
        <TabPanel label="Paste code" className="grid gap-4">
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
