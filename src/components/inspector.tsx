import { useId, type ReactNode } from 'react';
import { DriverMark, type DriverState } from '@/design-system/components/driver-mark';
import { keyAt, paramsAt, type Track } from '@/lib/animation';
import { Button, IconButton } from '@/design-system/components/button';
import { EmptyState, Message } from '@/design-system/components/feedback';
import { ColorField, Switch, TextField } from '@/design-system/components/fields';
import { NumberField } from '@/design-system/components/number-field';
import { Panel, PanelBody, PanelHeader, PanelTitle } from '@/design-system/components/panel';
import { ParamSlider } from '@/design-system/components/param-slider';
import { PropertyRow, Section } from '@/design-system/components/section';
import { Select } from '@/design-system/components/select';
import { BLEND_MODES, type BlendMode, type Layer } from '@/lib/document';
import type { ParamSpec, ParamValue } from '@/lib/params';
import { detectLibraries, LIBRARIES, libraryBlocker, libraryById, type Library } from '@/lib/libraries';
import type { P5Major } from '@/lib/presets';

/** Version labels for the p5 choice, injected at build time. */
const P5_LABELS: Record<P5Major, string> = { '2': `p5 ${__P5_VERSION__}`, '1': `p5 ${__P5_V1_VERSION__}`, q5: `q5 ${__Q5_VERSION__} (faster)` };

export interface InspectorProps {
  layer: Layer | null;
  /** The selected layer's keyframe tracks, and the frame the playhead is on. */
  tracks: readonly Track[];
  frame: number;
  fps: number;
  onToggleKey: (key: string) => void;
  onParam: (key: string, value: ParamValue) => void;
  onSet: (patch: Partial<Pick<Layer, 'visible' | 'locked' | 'opacity' | 'blend' | 'seed' | 'p5' | 'libraries'>>) => void;
  onResetParams: () => void;
  onNewSeed: () => void;
  onDelete: () => void;
  /** For a node layer: the node section shown instead of the code's parameters. */
  nodes?: ReactNode;
  className?: string;
}

const MAX_SEED = 999_999_999;

/** The selected layer's settings and the parameters its code declares. */
export function Inspector({ layer, tracks, frame, fps, onToggleKey, onParam, onSet, onResetParams, onNewSeed, onDelete, nodes, className }: InspectorProps) {
  return (
    <Panel label="Inspector" className={className}>
      <PanelHeader>
        <PanelTitle>Inspector</PanelTitle>
      </PanelHeader>
      <PanelBody>
        {!layer ? (
          <EmptyState title="Nothing selected">Select a layer to see its settings and parameters.</EmptyState>
        ) : (
          <LayerSettings key={layer.id} layer={layer} tracks={tracks} frame={frame} fps={fps} onToggleKey={onToggleKey} onParam={onParam} onSet={onSet} onResetParams={onResetParams} onNewSeed={onNewSeed} onDelete={onDelete} nodes={nodes} />
        )}
      </PanelBody>
    </Panel>
  );
}

function LayerSettings({ layer, tracks, frame, fps, onToggleKey, onParam, onSet, onResetParams, onNewSeed, onDelete, nodes }: Omit<InspectorProps, 'layer' | 'className'> & { layer: Layer }) {
  const id = useId();
  const locked = layer.locked;
  // What the artwork shows now: animated parameters at the playhead, the rest as set.
  const shown = paramsAt(layer.params, layer.values, tracks, frame);
  const at = `${Math.round((frame / fps) * 10) / 10} s`;
  // A node layer's graph is edited in the Nodes tab; its other parameters are the inputs it exposes.
  const params = nodes ? layer.params.filter(p => p.key !== 'graph') : layer.params;
  const changed = params.some(p => layer.values[p.key] !== p.value) || tracks.some(t => t.keys.length > 0);
  return (
    <>
      {locked && <p className="border-b border-line-subtle px-3 py-2 text-caption text-fg-tertiary">{layer.name} is locked. Unlock it to change its settings.</p>}
      <Section title="Layer">
        <PropertyRow label="Visible">
          <Switch label="Visible" hideLabel checked={layer.visible} onChange={v => onSet({ visible: v })} />
        </PropertyRow>
        <PropertyRow label="Locked">
          <Switch label="Locked" hideLabel checked={layer.locked} onChange={v => onSet({ locked: v })} />
        </PropertyRow>
        <PropertyRow label="Opacity" htmlFor={`${id}-opacity`}>
          <ParamSlider id={`${id}-opacity`} label="Opacity" value={Math.round(layer.opacity * 100)} min={0} max={100} step={1} unit="%" disabled={locked} onChange={v => onSet({ opacity: v / 100 })} />
        </PropertyRow>
        <PropertyRow label="Blend">
          <Select label="Blend mode" hideLabel options={BLEND_MODES} value={layer.blend} disabled={locked} onChange={(v: BlendMode) => onSet({ blend: v })} />
        </PropertyRow>
        {layer.runtime === 'p5' && (
          <PropertyRow label="Version">
            <Select
              label="p5 version"
              hideLabel
              options={[
                { value: '2', label: P5_LABELS['2'] },
                { value: '1', label: P5_LABELS['1'] },
                { value: 'q5', label: P5_LABELS.q5 },
              ]}
              value={layer.p5}
              disabled={locked}
              onChange={(v: P5Major) => onSet({ p5: v })}
            />
          </PropertyRow>
        )}
        <PropertyRow label="Seed" htmlFor={`${id}-seed`}>
          <div className="flex gap-1">
            <NumberField id={`${id}-seed`} className="flex-1" label="Seed" letter="#" plain value={layer.seed} step={1} min={0} max={MAX_SEED} disabled={locked} onChange={v => onSet({ seed: v })} />
            <IconButton size="sm" icon="seed" label="New seed" disabled={locked} onClick={onNewSeed} />
          </div>
        </PropertyRow>
      </Section>
      {nodes}
      {(!nodes || params.length > 0) && (
      <Section
        title="Parameters"
        action={
          changed && !locked ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={e => {
                e.preventDefault(); // inside <summary>: do not toggle the section
                onResetParams();
              }}
            >
              Reset
            </Button>
          ) : undefined
        }
      >
        {params.length === 0 ? (
          <p className="text-caption text-fg-tertiary">
            This sketch has no parameters. Add <code className="text-fg-secondary">export const params = {'{ size: 200 }'}</code> to its code to get a slider.
          </p>
        ) : (
          params.map(spec => {
            const track = tracks.find(t => t.param === spec.key && t.keys.length > 0);
            const state: DriverState = !track ? 'none' : keyAt(track, frame) ? 'key' : 'animated';
            const label =
              state === 'none'
                ? `${spec.label} is not animated. Add a key at ${at}`
                : state === 'key'
                  ? `${spec.label} has a key at ${at}. Remove it`
                  : `${spec.label} is animated. Add a key at ${at}`;
            return (
              <ParamControl
                key={spec.key}
                id={`${id}-${spec.key}`}
                spec={spec}
                value={shown[spec.key] ?? spec.value}
                disabled={locked}
                onChange={v => onParam(spec.key, v)}
                lead={<DriverMark state={state} label={label} disabled={locked} onToggle={() => onToggleKey(spec.key)} />}
              />
            );
          })
        )}
      </Section>
      )}
      <LibrarySettings layer={layer} onSet={onSet} />
      <div className="p-3">
        <Button variant="ghost" size="sm" icon="delete" disabled={locked} onClick={onDelete}>
          Delete layer
        </Button>
      </div>
    </>
  );
}

function ParamControl({ id, spec, value, disabled, onChange, lead }: { id: string; spec: ParamSpec; value: ParamValue; disabled: boolean; onChange: (v: ParamValue) => void; lead: React.ReactNode }) {
  switch (spec.kind) {
    case 'number': {
      const v = typeof value === 'number' ? value : spec.value;
      const ranged = spec.min !== undefined && spec.max !== undefined && spec.max > spec.min;
      return (
        <PropertyRow label={spec.label} htmlFor={id} lead={lead}>
          {ranged ? (
            <ParamSlider id={id} label={spec.label} value={v} min={spec.min!} max={spec.max!} step={spec.step} disabled={disabled} onChange={onChange} />
          ) : (
            <NumberField id={id} label={spec.label} letter={[...spec.label][0]?.toUpperCase() ?? '#'} value={v} step={spec.step} min={spec.min} max={spec.max} disabled={disabled || (spec.min !== undefined && spec.min === spec.max)} onChange={onChange} />
          )}
        </PropertyRow>
      );
    }
    case 'boolean':
      return (
        <PropertyRow label={spec.label} lead={lead}>
          <Switch label={spec.label} hideLabel checked={value === true} disabled={disabled} onChange={onChange} />
        </PropertyRow>
      );
    case 'color':
      return (
        <PropertyRow label={spec.label} lead={lead}>
          <ColorField label={spec.label} value={typeof value === 'string' ? value : spec.value} disabled={disabled} onChange={onChange} />
        </PropertyRow>
      );
    case 'select':
      return (
        <PropertyRow label={spec.label} lead={lead}>
          <Select label={spec.label} hideLabel options={spec.options.map(o => ({ value: o, label: o }))} value={typeof value === 'string' ? value : spec.value} disabled={disabled} onChange={onChange} />
        </PropertyRow>
      );
    case 'text':
      return (
        <PropertyRow label={spec.label} lead={lead}>
          <TextField label={spec.label} hideLabel value={typeof value === 'string' ? value : spec.value} disabled={disabled} onChange={onChange} />
        </PropertyRow>
      );
  }
}

const names = (libs: readonly Library[]) => new Intl.ListFormat('en', { type: 'conjunction' }).format(libs.map(l => l.name));

/**
 * Add-on libraries for the layer: one switch each, with the global it defines. A library the layer
 * can't load stays listed, switched off, with the reason. When the running code calls a library that
 * is off, a message offers it; one that needs another p5 offers the switch.
 */
function LibrarySettings({ layer, onSet }: { layer: Layer; onSet: InspectorProps['onSet'] }) {
  const { runtime, p5, locked } = layer;
  const blockerOf = (l: Library) => libraryBlocker(l, runtime, p5);
  const on = new Set(layer.libraries.filter(id => !blockerOf(libraryById(id)!)));
  const toggle = (id: string, value: boolean) => onSet({ libraries: value ? [...layer.libraries, id] : layer.libraries.filter(x => x !== id) });
  const missing = detectLibraries(layer.code)
    .filter(id => !on.has(id))
    .map(id => libraryById(id)!);
  const offerable = missing.filter(l => !blockerOf(l));
  // Only a p5 version can be switched from here; a library that needs another runtime just says so.
  const needsP5 = missing.filter(l => blockerOf(l) && runtime === 'p5' && l.runtimes.includes('p5'));
  const mentioned = new Set(missing.map(l => l.id));
  const quietBlocked = LIBRARIES.filter(l => blockerOf(l) && !mentioned.has(l.id));
  return (
    <Section title={on.size ? `Libraries (${on.size})` : 'Libraries'} defaultOpen={on.size > 0 || missing.length > 0}>
      {offerable.length > 0 && (
        <Message
          tone="info"
          className="mb-2"
          title={`This code uses ${names(offerable)}`}
          actions={
            <Button size="sm" disabled={locked} onClick={() => onSet({ libraries: [...layer.libraries, ...offerable.map(l => l.id)] })}>
              Turn on
            </Button>
          }
        >
          {offerable.length === 1 ? 'It is off for this layer, so the sketch cannot find it.' : 'They are off for this layer, so the sketch cannot find them.'}
        </Message>
      )}
      {needsP5.map(l => {
        const major = l.p5![0]!;
        return (
          <Message
            key={l.id}
            tone="info"
            className="mb-2"
            title={`This code uses ${l.name}`}
            actions={
              <Button size="sm" disabled={locked} onClick={() => onSet({ p5: major, libraries: [...layer.libraries, l.id] })}>
                Use p5 {major}.x
              </Button>
            }
          >
            {blockerOf(l)} The rest of the code may need changes for p5 {major}.x.
          </Message>
        );
      })}
      {LIBRARIES.map(l => {
        const blocker = blockerOf(l);
        return (
          <PropertyRow key={l.id} label={l.name}>
            <div className="flex items-center gap-2">
              <Switch label={`${l.name}: ${l.description}`} hideLabel checked={on.has(l.id)} disabled={locked || !!blocker} onChange={v => toggle(l.id, v)} />
              <code className="min-w-0 truncate text-caption text-fg-tertiary" title={`${l.name} defines the global ${l.global}`}>
                {l.global}
              </code>
            </div>
          </PropertyRow>
        );
      })}
      {quietBlocked.length > 0 && <p className="pt-1 text-caption text-fg-tertiary">{quietBlocked.map(l => `${l.name}: ${blockerOf(l)}`).join(' ')}</p>}
      <p className="pt-1 text-caption text-fg-tertiary">Each loads before the code, under the global shown. Turning one on or off restarts the layer.</p>
    </Section>
  );
}
