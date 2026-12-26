import { memo, useId, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { DriverMark, type DriverState } from '@/design-system/components/driver-mark';
import { keyAt, type Track } from '@/lib/animation';
import { Button, IconButton } from '@/design-system/components/button';
import { EmptyState, Message } from '@/design-system/components/feedback';
import { ColorField } from '@/design-system/components/color-field';
import { Switch, TextField } from '@/design-system/components/fields';
import { NumberField } from '@/design-system/components/number-field';
import { Panel, PanelBody, PanelHeader, PanelTitle } from '@/design-system/components/panel';
import { ParamSlider } from '@/design-system/components/param-slider';
import { MoreRows, PropertyRow, Section, SECTION_ROWS } from '@/design-system/components/section';
import { Select } from '@/design-system/components/select';
import { BLEND_MODES, type BlendMode } from '@/lib/document';
import type { GroupView as LayerGroup, LayerView as Layer } from '@/lib/doc-view';
import type { ParamSpec, ParamValue, ParamValues } from '@/lib/params';
import { detectLibraries, LIBRARIES, libraryBlocker, libraryById, type Library } from '@/lib/libraries';
import type { P5Major } from '@/lib/presets';
import { isPalette } from '@/lib/palettes';
import { rolled, seedHistories, stepped } from '@/lib/seed-history';
import { PaletteField } from '../palette-field';
import { FilterProvider, Row, useFiltering } from './filter';
import { splitRows } from './section-rows';
import { isTransformKey, MASK_MODES, TRANSFORM_SPECS, type LayerTransform, type MaskMode } from '@/lib/transform';

/** Version labels for the p5 choice, injected at build time. */
const P5_LABELS: Record<P5Major, string> = { '2': `p5 ${__P5_VERSION__}`, '1': `p5 ${__P5_V1_VERSION__}`, q5: `q5 ${__Q5_VERSION__} (faster)` };

/** How values are read at a frame: the shared resolver (src/features/document/resolve.ts), passed in. */
export interface InspectorResolve {
  /** The layer's values at a frame; `tracks` is read only for a layer made outside a document. */
  params: (layer: Layer, frame: number, tracks?: readonly Track[]) => ParamValues;
  transform: (layer: Layer, frame: number, tracks?: readonly Track[]) => LayerTransform;
}

export interface InspectorProps {
  layer: Layer | null;
  resolve: InspectorResolve;
  /** The selected layer's keyframe tracks, and the frame the playhead is on. */
  tracks: readonly Track[];
  frame: number;
  fps: number;
  onToggleKey: (key: string) => void;
  onParam: (key: string, value: ParamValue) => void;
  onSet: (patch: Partial<Pick<Layer, 'visible' | 'locked' | 'opacity' | 'blend' | 'seed' | 'p5' | 'libraries' | 'mask'>>) => void;
  /** Values that are never keyframed: the anchor, or several at once (Reset). */
  onTransform?: (patch: Partial<LayerTransform>) => void;
  /** Back to fitted and centred, with no transform keys. */
  onResetTransform?: () => void;
  /** Whether a layer is below this one in its group, so it can be a mask. */
  canMask?: boolean;
  /** Set when the layer is in a locked group: shown as locked. */
  groupLocked?: boolean;
  /** The layer's group, with its own opacity and an Ungroup button. */
  group?: LayerGroup;
  onGroupSet?: (patch: Partial<Omit<LayerGroup, 'id'>>) => void;
  onUngroup?: () => void;
  onResetParams: () => void;
  /** Sets the layer's seed to `seed`, or a new random one, as its own undo step; returns the seed. */
  onNewSeed: (seed?: number) => number | void;
  onDelete: () => void;
  /** Shown when nothing is selected: the artboard's settings. */
  empty?: ReactNode;
  /** A selected object with no layer (a live shape, 2.14): its rows, in place of the empty state. */
  object?: ReactNode;
  /** The align row (2.16), above everything else while anything movable is selected. */
  arrange?: ReactNode;
  /** The artboard in pixels: a typed "50%" in X or Y is half of it (D-2b). */
  artboardSize?: { width: number; height: number };
  /** For a node layer: the node section shown instead of the code's parameters. */
  nodes?: ReactNode;
  className?: string;
}

const MAX_SEED = 999_999_999;

/**
 * The selected layer's settings and the parameters its code declares (AD §1–2). Each section shows at
 * most five rows and one More fold; a changed More row is lifted above the fold, so a change is never
 * hidden. The filter bar narrows every section to changed rows (Changed only) or to rows whose label
 * or description matches the search, opening the sections and folds that hold them.
 */
export function Inspector({ layer, resolve, tracks, frame, fps, onToggleKey, onParam, onSet, onTransform, onResetTransform, canMask = false, groupLocked = false, group, onGroupSet, onUngroup, onResetParams, onNewSeed, onDelete, nodes, empty, object, arrange, artboardSize, className }: InspectorProps) {
  const [changedOnly, setChangedOnly] = useState(false);
  const [query, setQuery] = useState('');
  const filtering = changedOnly || query.trim() !== '';
  // One object until a filter changes: a new one each render would re-render every memoized section on a scrub.
  const filter = useMemo(() => ({ changedOnly, query }), [changedOnly, query]);
  // Layer, Transform and Libraries always; Group, Nodes and Parameters when present. Search earns its
  // place once there are more than three.
  const sections = 3 + (group ? 1 : 0) + (nodes ? 1 : 0) + (!nodes || (layer?.params.some(p => p.key !== 'graph') ?? false) ? 1 : 0);
  return (
    <Panel label="Inspector" className={className}>
      <PanelHeader>
        <PanelTitle>Inspector</PanelTitle>
      </PanelHeader>
      <PanelBody>
        {arrange}
        {!layer && object ? (
          object
        ) : !layer ? (
          <>
            {empty ?? <EmptyState title="Nothing selected">Select a layer to see its settings and parameters.</EmptyState>}
            {empty && <p className="px-3 py-2 text-caption text-fg-tertiary">Select a layer in the Layers panel to edit it.</p>}
          </>
        ) : (
          <FilterProvider value={filter}>
            <div className="inspector-filter">
              {sections > 3 && <TextField className="min-w-0 flex-1" label="Search settings" hideLabel type="search" placeholder="Search settings" value={query} onChange={setQuery} />}
              <Button size="sm" variant="ghost" aria-pressed={changedOnly} onClick={() => setChangedOnly(v => !v)}>
                Changed only
              </Button>
            </div>
            <div className="inspector-body" data-filtering={filtering || undefined}>
              <LayerSettings key={layer.id} layer={layer} resolve={resolve} tracks={tracks} frame={frame} fps={fps} onToggleKey={onToggleKey} onParam={onParam} onSet={onSet} onTransform={onTransform} onResetTransform={onResetTransform} canMask={canMask} groupLocked={groupLocked} group={group} onGroupSet={onGroupSet} onUngroup={onUngroup} onResetParams={onResetParams} onNewSeed={onNewSeed} onDelete={onDelete} nodes={nodes} artboardSize={artboardSize} />
              {/* Shown by CSS only while filtering leaves no row at all. */}
              <div className="inspector-filter-empty">
                {query.trim() !== '' ? (
                  <EmptyState title="No settings match" action={<Button size="sm" onClick={() => setQuery('')}>Clear search</Button>}>
                    Nothing in {layer.name} has “{query.trim()}” in its name or description{changedOnly ? ' among its changed settings' : ''}.
                  </EmptyState>
                ) : (
                  <EmptyState title="No changes" action={<Button size="sm" onClick={() => setChangedOnly(false)}>Show all</Button>}>
                    Every setting of {layer.name} is at its default.
                  </EmptyState>
                )}
              </div>
            </div>
          </FilterProvider>
        )}
      </PanelBody>
    </Panel>
  );
}

function LayerSettings({ layer, resolve, tracks, frame, fps, onToggleKey, onParam, onSet, onTransform, onResetTransform, canMask, groupLocked, group, onGroupSet, onUngroup, onResetParams, onNewSeed, onDelete, nodes, artboardSize }: Omit<InspectorProps, 'layer' | 'className' | 'empty' | 'object' | 'arrange'> & { layer: Layer }) {
  const id = useId();
  const locked = layer.locked || !!groupLocked;
  // What the artwork shows now: animated parameters at the playhead, the rest as set.
  const shown = resolve.params(layer, frame, tracks);
  const at = `${Math.round((frame / fps) * 10) / 10} s`;
  // A node layer's graph is edited in the Nodes tab; its other parameters are the inputs it exposes.
  const params = nodes ? layer.params.filter(p => p.key !== 'graph') : layer.params;
  const changed = params.some(p => layer.values[p.key] !== p.value) || tracks.some(t => t.keys.length > 0 && !isTransformKey(t.param));
  const filtering = useFiltering();
  const rows = splitRows(
    params.map(spec => ({ spec, more: !!spec.more, changed: paramChanged(layer, spec) || driverState(tracks, spec.key, frame) !== 'none' })),
    SECTION_ROWS,
  );
  return (
    <>
      {locked && <p className="border-b border-line-subtle px-3 py-2 text-caption text-fg-tertiary">{groupLocked && !layer.locked ? `${layer.name} is in a locked group. Unlock the group to change it.` : `${layer.name} is locked. Unlock it to change its settings.`}</p>}
      <LayerSection layer={layer} locked={locked} onSet={onSet} onNewSeed={onNewSeed} />
      {group && (
        <Section title={`Group: ${group.name}`} forceOpen={filtering}>
          <Row label="Group opacity" changed={group.opacity !== 1}>
            <PropertyRow label="Opacity" focuses={`${id}-group-opacity`}>
              <ParamSlider id={`${id}-group-opacity`} label="Group opacity" value={Math.round(group.opacity * 100)} min={0} max={100} step={1} unit="%" disabled={group.locked} onChange={v => onGroupSet?.({ opacity: v / 100 })} />
            </PropertyRow>
          </Row>
          <p className="text-caption text-fg-tertiary">Hiding, locking or fading the group applies to all its layers. Fold, rename and hide it in the Layers panel.</p>
          <div className="pt-1">
            <Button variant="ghost" size="sm" icon="layers" disabled={group.locked} onClick={onUngroup}>
              Ungroup
            </Button>
          </div>
        </Section>
      )}
      <TransformSettings layer={layer} resolve={resolve} tracks={tracks} frame={frame} at={at} locked={locked} canMask={!!canMask} onToggleKey={onToggleKey} onParam={onParam} onTransform={onTransform} onResetTransform={onResetTransform} onSet={onSet} artboardSize={artboardSize} />
      {nodes}
      {(!nodes || params.length > 0) && (
      <Section
        remember="layer:parameters"
        title="Parameters"
        forceOpen={filtering}
        action={
          changed && !locked ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onResetParams()}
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
          // Core settings first (at most five), then changed More rows, then the rest under More.
          <MoreRows show={rows.shown.length} open={filtering} note={rows.lifted ? `${rows.lifted} changed above` : undefined}>
            {[...rows.shown, ...rows.folded].map(({ spec, changed }) => (
              <Row key={spec.key} label={spec.label} description={spec.description} changed={changed}>
                <ParamRow id={`${id}-${spec.key}`} spec={spec} value={shown[spec.key] ?? spec.value} disabled={locked} driver={spec.kind === 'palette' ? null : driverState(tracks, spec.key, frame)} at={at} onParam={onParam} onToggleKey={onToggleKey} />
              </Row>
            ))}
          </MoreRows>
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

const ANCHORS: readonly { value: string; label: string; x: number; y: number }[] = [
  { value: 'c', label: 'Centre', x: 0.5, y: 0.5 },
  { value: 'tl', label: 'Top left', x: 0, y: 0 },
  { value: 't', label: 'Top', x: 0.5, y: 0 },
  { value: 'tr', label: 'Top right', x: 1, y: 0 },
  { value: 'l', label: 'Left', x: 0, y: 0.5 },
  { value: 'r', label: 'Right', x: 1, y: 0.5 },
  { value: 'bl', label: 'Bottom left', x: 0, y: 1 },
  { value: 'b', label: 'Bottom', x: 0.5, y: 1 },
  { value: 'br', label: 'Bottom right', x: 1, y: 1 },
];

/** Position, scale, rotation (keyframeable), anchor and mask. */
interface TransformSettingsProps {
  layer: Layer;
  resolve: InspectorResolve;
  tracks: readonly Track[];
  frame: number;
  at: string;
  locked: boolean;
  canMask: boolean;
  onToggleKey: InspectorProps['onToggleKey'];
  onParam: InspectorProps['onParam'];
  onTransform: InspectorProps['onTransform'];
  onResetTransform: InspectorProps['onResetTransform'];
  onSet: InspectorProps['onSet'];
  artboardSize?: InspectorProps['artboardSize'];
}

/** Memoized on the layer fields it shows: a parameter scrub changes the layer, not its transform. */
const TransformSettings = memo(TransformSettingsView, (a, b) =>
  (Object.keys(a) as (keyof TransformSettingsProps)[]).every(k =>
    k === 'artboardSize' ? a.artboardSize?.width === b.artboardSize?.width && a.artboardSize?.height === b.artboardSize?.height : k === 'layer' ? a.layer.id === b.layer.id && a.layer.mask === b.layer.mask && sameFields(a.layer.transform, b.layer.transform) : Object.is(a[k], b[k]),
  ),
);

function TransformSettingsView({ layer, resolve, tracks, frame, at, locked, canMask, onToggleKey, onParam, onTransform, onResetTransform, onSet, artboardSize }: TransformSettingsProps) {
  const id = useId();
  const driver = (key: string, label: string) => <DriverMark state={driverState(tracks, key, frame)} label={driverLabel(driverState(tracks, key, frame), label, at)} disabled={locked} onToggle={() => onToggleKey(key)} />;
  const t = resolve.transform(layer, frame, tracks);
  const moved = t.x !== 0 || t.y !== 0 || t.scale !== 1 || t.rotation !== 0 || tracks.some(k => isTransformKey(k.param) && k.keys.length);
  // Open at first when in use; after that the person decides (Reset must not fold it under the pointer).
  const [startOpen] = useState(() => moved || layer.mask !== 'off');
  const anchor = ANCHORS.find(a => a.x === layer.transform.anchorX && a.y === layer.transform.anchorY)?.value ?? 'custom';
  const [sx, sy, ss, sr] = TRANSFORM_SPECS;
  const filtering = useFiltering();
  const keyed = (key: string) => tracks.some(k => k.param === key && k.keys.length > 0);
  const rows = splitRows(
    [
      {
        label: 'X',
        more: false,
        changed: t.x !== 0 || keyed(sx!.key),
        node: (
          <PropertyRow label="X" htmlFor={`${id}-x`} lead={driver(sx!.key, 'X')}>
            <NumberField id={`${id}-x`} label="X" letter="X" value={Math.round(t.x * 10) / 10} step={1} min={sx!.min} max={sx!.max} percentOf={artboardSize?.width} disabled={locked} onChange={v => onParam(sx!.key, v)} />
          </PropertyRow>
        ),
      },
      {
        label: 'Y',
        more: false,
        changed: t.y !== 0 || keyed(sy!.key),
        node: (
          <PropertyRow label="Y" htmlFor={`${id}-y`} lead={driver(sy!.key, 'Y')}>
            <NumberField id={`${id}-y`} label="Y" letter="Y" value={Math.round(t.y * 10) / 10} step={1} min={sy!.min} max={sy!.max} percentOf={artboardSize?.height} disabled={locked} onChange={v => onParam(sy!.key, v)} />
          </PropertyRow>
        ),
      },
      {
        label: 'Scale',
        more: false,
        changed: t.scale !== 1 || keyed(ss!.key),
        node: (
          <PropertyRow label="Scale" htmlFor={`${id}-s`} lead={driver(ss!.key, 'Scale')}>
            <NumberField id={`${id}-s`} label="Scale" letter="%" value={Math.round(t.scale * 1000) / 10} step={1} min={ss!.min! * 100} max={ss!.max! * 100} disabled={locked} onChange={v => onParam(ss!.key, v / 100)} />
          </PropertyRow>
        ),
      },
      {
        label: 'Rotation',
        more: false,
        changed: t.rotation !== 0 || keyed(sr!.key),
        node: (
          <PropertyRow label="Rotation" htmlFor={`${id}-r`} lead={driver(sr!.key, 'Rotation')}>
            <NumberField id={`${id}-r`} label="Rotation" letter="°" value={Math.round(t.rotation * 10) / 10} step={1} min={sr!.min} max={sr!.max} disabled={locked} onChange={v => onParam(sr!.key, v)} />
          </PropertyRow>
        ),
      },
      {
        label: 'Mask',
        more: false,
        changed: layer.mask !== 'off',
        node: (
          <PropertyRow label="Mask" htmlFor={`${id}-mask`}>
            <Select id={`${id}-mask`} label="Mask" hideLabel options={MASK_MODES} value={layer.mask} disabled={locked || (!canMask && layer.mask === 'off')} onChange={(v: MaskMode) => onSet({ mask: v })} />
          </PropertyRow>
        ),
      },
      {
        label: 'Anchor',
        more: true,
        changed: anchor !== 'c',
        node: (
          <PropertyRow label="Anchor" htmlFor={`${id}-anchor`}>
            <Select
              id={`${id}-anchor`}
              label="Anchor"
              hideLabel
              options={anchor === 'custom' ? [...ANCHORS, { value: 'custom', label: 'Custom' }] : ANCHORS}
              value={anchor}
              disabled={locked}
              onChange={(v: string) => {
                const a = ANCHORS.find(x => x.value === v);
                if (a) onTransform?.({ anchorX: a.x, anchorY: a.y });
              }}
            />
          </PropertyRow>
        ),
      },
    ],
    SECTION_ROWS,
  );
  return (
    <Section
      remember="layer:transform"
      title="Transform"
      forceOpen={filtering}
      defaultOpen={startOpen}
      action={
        moved && !locked ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onResetTransform?.()}
          >
            Reset
          </Button>
        ) : undefined
      }
    >
      {/* At most five rows, the rest under More (AC §9): the anchor is set rarely, and lifted once set. */}
      <MoreRows show={rows.shown.length} open={filtering} note={rows.lifted ? `${rows.lifted} changed above` : undefined}>
        {[...rows.shown, ...rows.folded].map(r => (
          <Row key={r.label} label={r.label} changed={r.changed}>
            {r.node}
          </Row>
        ))}
      </MoreRows>
      {layer.mask !== 'off' ? (
        <p className="text-caption text-fg-tertiary">{canMask ? `This layer is not drawn. Where it is ${layer.mask === 'inverted' ? 'dark' : 'light'}, the layer below shows; where it is ${layer.mask === 'inverted' ? 'light' : 'dark'}, it is hidden.` : 'There is no layer below this one in its group, so it masks nothing.'}</p>
      ) : !canMask ? (
        <p className="text-caption text-fg-tertiary">A layer can mask the layer directly below it. This one has none below it in its group.</p>
      ) : null}
    </Section>
  );
}

/** Whether the layer holds a value for this Param that differs from the code's default. */
function paramChanged(layer: Layer, spec: ParamSpec): boolean {
  if (!Object.hasOwn(layer.values, spec.key)) return false;
  const v = layer.values[spec.key];
  return typeof v === 'object' && v !== null ? JSON.stringify(v) !== JSON.stringify(spec.value) : v !== spec.value;
}

const sameFields = <T extends object>(a: T, b: T) => a === b || (Object.keys(a) as (keyof T)[]).every(k => Object.is(a[k], b[k]));

function driverState(tracks: readonly Track[], key: string, frame: number): DriverState {
  const track = tracks.find(t => t.param === key && t.keys.length > 0);
  return !track ? 'none' : keyAt(track, frame) ? 'key' : 'animated';
}

function driverLabel(state: DriverState, label: string, at: string): string {
  return state === 'none' ? `${label} is not animated. Add a key at ${at}` : state === 'key' ? `${label} has a key at ${at}. Remove it` : `${label} is animated. Add a key at ${at}`;
}

type LayerSectionProps = { layer: Layer; locked: boolean; onSet: InspectorProps['onSet']; onNewSeed: InspectorProps['onNewSeed'] };
const LAYER_FIELDS = ['id', 'visible', 'locked', 'opacity', 'blend', 'runtime', 'p5', 'seed'] as const satisfies readonly (keyof Layer)[];

/** The Layer section, memoized on the fields it shows. */
const LayerSection = memo(
  function LayerSection({ layer, locked, onSet, onNewSeed }: LayerSectionProps) {
    const id = useId();
    const filtering = useFiltering();
    const rows = splitRows(
      [
        {
          label: 'Visible',
          more: false,
          changed: !layer.visible,
          node: (
            <PropertyRow label="Visible" htmlFor={`${id}-visible`}>
              <Switch id={`${id}-visible`} label="Visible" hideLabel checked={layer.visible} onChange={v => onSet({ visible: v })} />
            </PropertyRow>
          ),
        },
        {
          label: 'Locked',
          more: false,
          changed: layer.locked,
          node: (
            <PropertyRow label="Locked" htmlFor={`${id}-locked`}>
              <Switch id={`${id}-locked`} label="Locked" hideLabel checked={layer.locked} onChange={v => onSet({ locked: v })} />
            </PropertyRow>
          ),
        },
        {
          label: 'Opacity',
          more: false,
          changed: layer.opacity !== 1,
          node: (
            <PropertyRow label="Opacity" focuses={`${id}-opacity`}>
              <ParamSlider id={`${id}-opacity`} label="Opacity" value={Math.round(layer.opacity * 100)} min={0} max={100} step={1} unit="%" disabled={locked} onChange={v => onSet({ opacity: v / 100 })} />
            </PropertyRow>
          ),
        },
        {
          label: 'Blend',
          more: false,
          changed: layer.blend !== 'normal',
          node: (
            <PropertyRow label="Blend" htmlFor={`${id}-blend`}>
              <Select id={`${id}-blend`} label="Blend mode" hideLabel options={BLEND_MODES} value={layer.blend} disabled={locked} onChange={(v: BlendMode) => onSet({ blend: v })} />
            </PropertyRow>
          ),
        },
        // Every layer has a seed and none is the default, so it never counts as changed.
        {
          label: 'Seed',
          more: false,
          changed: false,
          node: (
            <PropertyRow label="Seed" htmlFor={`${id}-seed`}>
              <SeedDice id={id} layerId={layer.id} seed={layer.seed} locked={locked} onSet={onSet} onNewSeed={onNewSeed} />
            </PropertyRow>
          ),
        },
        ...(layer.runtime === 'p5'
          ? [
              {
                label: 'Version',
                more: true,
                changed: layer.p5 !== '2',
                node: (
                  <PropertyRow label="Version" htmlFor={`${id}-p5`}>
                    <Select
                      id={`${id}-p5`}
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
                ),
              },
            ]
          : []),
      ],
      SECTION_ROWS,
    );
    return (
      <Section title="Layer" remember="layer:layer" forceOpen={filtering}>
        <MoreRows show={rows.shown.length} open={filtering} note={rows.lifted ? `${rows.lifted} changed above` : undefined}>
          {[...rows.shown, ...rows.folded].map(r => (
            <Row key={r.label} label={r.label} changed={r.changed}>
              {r.node}
            </Row>
          ))}
        </MoreRows>
      </Section>
    );
  },
  (a, b) => a.locked === b.locked && a.onSet === b.onSet && a.onNewSeed === b.onNewSeed && LAYER_FIELDS.every(k => a.layer[k] === b.layer[k]),
);

type ParamRowProps = { id: string; spec: ParamSpec; value: ParamValue; disabled: boolean; driver: DriverState | null; at: string; onParam: InspectorProps['onParam']; onToggleKey: InspectorProps['onToggleKey'] };

/** One parameter. Memoized: a scrub re-renders the row whose value moves, not its neighbours. */
const ParamRow = memo(function ParamRow({ id, spec, value, disabled, driver, at, onParam, onToggleKey }: ParamRowProps) {
  const lead = driver === null ? null : <DriverMark state={driver} label={driverLabel(driver, spec.label, at)} disabled={disabled} onToggle={() => onToggleKey(spec.key)} />;
  return <ParamControl id={id} spec={spec} value={value} disabled={disabled} onChange={v => onParam(spec.key, v)} lead={lead} />;
});

export function ParamControl({ id, spec, value, disabled, onChange, lead }: { id: string; spec: ParamSpec; value: ParamValue; disabled: boolean; onChange: (v: ParamValue) => void; lead: React.ReactNode }) {
  switch (spec.kind) {
    case 'number': {
      const v = typeof value === 'number' ? value : spec.value;
      const ranged = spec.min !== undefined && spec.max !== undefined && spec.max > spec.min;
      return (
        <PropertyRow label={spec.label} htmlFor={ranged ? undefined : id} focuses={ranged ? id : undefined} lead={lead}>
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
        <PropertyRow label={spec.label} htmlFor={id} lead={lead}>
          <Switch id={id} label={spec.label} hideLabel checked={value === true} disabled={disabled} onChange={onChange} />
        </PropertyRow>
      );
    case 'color':
      return (
        <PropertyRow label={spec.label} htmlFor={id} lead={lead}>
          <ColorField id={id} label={spec.label} value={typeof value === 'string' ? value : spec.value} disabled={disabled} onChange={onChange} />
        </PropertyRow>
      );
    case 'select':
      return (
        <PropertyRow label={spec.label} htmlFor={id} lead={lead}>
          <Select id={id} label={spec.label} hideLabel options={spec.options.map(o => ({ value: o, label: o }))} value={typeof value === 'string' ? value : spec.value} disabled={disabled} onChange={onChange} />
        </PropertyRow>
      );
    case 'text':
      return (
        <PropertyRow label={spec.label} htmlFor={id} lead={lead}>
          <TextField id={id} label={spec.label} hideLabel value={typeof value === 'string' ? value : spec.value} disabled={disabled} onChange={onChange} />
        </PropertyRow>
      );
    case 'palette':
      return (
        <PropertyRow label={spec.label} htmlFor={id} lead={lead}>
          <PaletteField id={id} label={spec.label} value={isPalette(value) ? value : spec.value} disabled={disabled} onChange={onChange} />
        </PropertyRow>
      );
  }
}

/**
 * The seed: its number, the dice for a new one, and back and forward through the seeds the dice gave
 * this session (20 per layer, not saved). Each roll or step is one undo entry, like typing a seed.
 */
function SeedDice({ id, layerId, seed, locked, onSet, onNewSeed }: { id: string; layerId: string; seed: number; locked: boolean; onSet: InspectorProps['onSet']; onNewSeed: InspectorProps['onNewSeed'] }) {
  const history = useSyncExternalStore(seedHistories.subscribe, () => seedHistories.get(layerId));
  // In step: the seed shown is where the history stands. A seed typed in since the last roll is not:
  // then Previous goes back to the last rolled seed, and Next waits for a roll or a step.
  const synced = !!history && history.seeds[history.at] === seed;
  const go = (by: -1 | 1) => {
    if (!history) return;
    if (!synced) {
      if (by === -1) onNewSeed(history.seeds[history.at]!);
      return;
    }
    const next = stepped(history, by);
    if (!next) return;
    seedHistories.set(layerId, next);
    onNewSeed(next.seeds[next.at]!);
  };
  const roll = () => {
    const next = onNewSeed();
    if (typeof next === 'number') seedHistories.set(layerId, rolled(history, seed, next));
  };
  const canBack = !!history && (!synced || history.at > 0);
  const canForward = synced && history.at < history.seeds.length - 1;
  return (
    // The number keeps room for six digits; in a narrow inspector the buttons wrap below it.
    <div className="flex flex-wrap gap-1">
      <NumberField id={`${id}-seed`} className="min-w-22 flex-1" label="Seed" letter="#" plain value={seed} step={1} min={0} max={MAX_SEED} disabled={locked} onChange={v => onSet({ seed: v })} />
      <IconButton size="sm" icon="chevron-left" label="Previous seed" disabled={locked || !canBack} onClick={() => go(-1)} />
      <IconButton size="sm" icon="dices" label="Roll a new seed" disabled={locked} onClick={roll} />
      <IconButton size="sm" icon="chevron-right" label="Next seed" disabled={locked || !canForward} onClick={() => go(1)} />
    </div>
  );
}

const names = (libs: readonly Library[]) => new Intl.ListFormat('en', { type: 'conjunction' }).format(libs.map(l => l.name));

/**
 * Add-on libraries for the layer: one switch each, with the global it defines. A library the layer
 * can't load stays listed, switched off, with the reason. When the running code calls a library that
 * is off, a message offers it; one that needs another p5 offers the switch.
 */
const LIBRARY_FIELDS = ['runtime', 'p5', 'locked', 'libraries', 'code'] as const satisfies readonly (keyof Layer)[];

/** Memoized on the fields it reads: it scans the code for libraries, which a scrub does not change. */
const LibrarySettings = memo(LibrarySettingsView, (a, b) => a.onSet === b.onSet && LIBRARY_FIELDS.every(k => sameFields({ v: a.layer[k] }, { v: b.layer[k] }) || (Array.isArray(a.layer[k]) && sameFields(a.layer[k] as string[], b.layer[k] as string[]))));

function LibrarySettingsView({ layer, onSet }: { layer: Layer; onSet: InspectorProps['onSet'] }) {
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
  const filtering = useFiltering();
  return (
    <Section title={on.size ? `Libraries (${on.size})` : 'Libraries'} defaultOpen={on.size > 0 || missing.length > 0} forceOpen={filtering}>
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
      {/* The ones switched on first (they count as changed); past five, the rest fold under More. */}
      <MoreRows open={filtering}>
      {[...LIBRARIES.filter(l => on.has(l.id)), ...LIBRARIES.filter(l => !on.has(l.id))].map(l => {
        const blocker = blockerOf(l);
        return (
          <Row key={l.id} label={l.name} description={l.description} changed={on.has(l.id)}>
          <PropertyRow label={l.name}>
            <div className="flex items-center gap-2">
              <Switch label={`${l.name}: ${l.description}`} hideLabel checked={on.has(l.id)} disabled={locked || !!blocker} onChange={v => toggle(l.id, v)} />
              <code className="min-w-0 truncate text-caption text-fg-tertiary" title={`${l.name} defines the global ${l.global}`}>
                {l.global}
              </code>
            </div>
          </PropertyRow>
          </Row>
        );
      })}
      </MoreRows>
      {quietBlocked.length > 0 && <p className="pt-1 text-caption text-fg-tertiary">{quietBlocked.map(l => `${l.name}: ${blockerOf(l)}`).join(' ')}</p>}
      <p className="pt-1 text-caption text-fg-tertiary">Each loads before the code, under the global shown. Turning one on or off restarts the layer.</p>
    </Section>
  );
}
