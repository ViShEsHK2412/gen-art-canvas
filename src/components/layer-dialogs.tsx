import { useMemo, useState } from 'react';
import { Button } from '@/design-system/components/button';
import { Dialog } from '@/design-system/components/dialog';
import { Message } from '@/design-system/components/feedback';
import { TextArea } from '@/design-system/components/fields';
import { List, ListRow } from '@/design-system/components/list';
import { Select } from '@/design-system/components/select';
import { TabPanel, Tabs } from '@/design-system/components/tabs';
import { analyzeSketch } from '@/lib/params';
import { BLANK, pastedPreset, PRESETS, type P5Major, type Preset } from '@/lib/presets';

const CHOICES: readonly Preset[] = [...PRESETS, BLANK.p5, BLANK.canvas];
type Mode = 'presets' | 'paste';
type PasteLibrary = 'p5-1' | 'p5-2';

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
  const [library, setLibrary] = useState<PasteLibrary>('p5-1');
  const preset = useMemo(() => pastedPreset(pasted, library === 'p5-2' ? '2' : ('1' as P5Major)), [pasted, library]);
  const check = useMemo(() => (pasted.trim() ? analyzeSketch(pasted) : null), [pasted]);

  const close = () => {
    onClose();
    setPasted('');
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
          <p>Presets work without code: add one and shape it with sliders. Blank sketches start from a few lines of p5 or Canvas 2D.</p>
          <div className="border border-line-subtle">
            <List label="Starting points">
              {CHOICES.map(p => (
                <ListRow
                  key={p.id}
                  selected={p.id === choice.id}
                  icon={p.id.startsWith('blank') ? 'code' : 'sketch'}
                  title={p.description}
                  name={p.name}
                  meta={p.runtime === 'p5' ? 'p5' : 'canvas'}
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
              ]}
              value={library}
              onChange={setLibrary}
            />
          ) : (
            <p className="text-caption text-fg-tertiary">Detected a Canvas 2D sketch: it exports draw({'{ ctx }'}).</p>
          )}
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
