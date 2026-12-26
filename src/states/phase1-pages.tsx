// State-machine + break-ui workbenches for the Phase 1 components. Each state feeds the real component
// through its props; handlers keep local state so selection, rename and toggles can be tried by hand.
import { VIEW_RESOLVE } from '@/features/document/views';
import { useState } from 'react';
import { CodePanel } from '@/components/code-panel';
import { Inspector } from '@/components/inspector/inspector';
import { LayerList } from '@/components/layer-list';
import { SketchViewport, type ViewLayer } from '@/features/canvas/sketch-viewport';
import { emptyDocument, tidyLayers, type DocumentState, type Layer, type LayerGroup } from '@/lib/document';
import type { DocAction } from '@/features/document/actions';
import { applyDocAction } from './doc-actions';
import { IDENTITY } from '@/lib/transform';
import { BLANK, PRESETS } from '@/lib/presets';
import type { SketchStatus } from '@/lib/sketch-types';
import { ERROR_STATUS, layer, layerWithCode, longFile, manyParamsCode, stack, WORST_ERROR_STATUS, WORST_PARAMS_CODE } from './fixtures';
import { mockFrames } from './sketch-viewport/fixtures';
import { WorkbenchPage, type DataSet, type WorkbenchState } from './workbench';

// ---- Layers panel ---------------------------------------------------------------------------
function LiveLayerList({ initial, statuses = {}, groups = [], costs }: { initial: Layer[]; statuses?: Record<string, SketchStatus>; groups?: LayerGroup[]; costs?: Record<string, number> }) {
  const [doc, setDoc] = useState<DocumentState>({ ...emptyDocument(), layers: tidyLayers(initial), groups, selectedId: initial.at(-1)?.id ?? null });
  const d = (a: DocAction) => setDoc(s => applyDocAction(s, a));
  return (
    <LayerList
      layers={doc.layers}
      groups={doc.groups}
      selectedId={doc.selectedId}
      statuses={statuses}
      costs={costs}
      onGroup={id => d({ type: 'group', ids: [id] })}
      onUngroup={group => d({ type: 'ungroup', group })}
      onGroupSet={(group, patch) => d({ type: 'setGroup', group, patch })}
      onSelect={id => d({ type: 'select', id })}
      onRename={(id, name) => d({ type: 'rename', id, name })}
      onMove={(id, to, group) => d({ type: 'move', id, to, group })}
      onToggle={(id, field) => d({ type: 'set', id, patch: { [field]: !doc.layers.find(l => l.id === id)![field] } })}
      onRemove={id => d({ type: 'remove', id })}
      onAdd={() => d({ type: 'add', preset: PRESETS[0]! })}
    />
  );
}

function layerListStates(data: DataSet): WorkbenchState[] {
  const s = stack(data);
  const withFlags = s.map((l, i) => ({ ...l, visible: i !== 1, locked: i === 2 }));
  const broken = Object.fromEntries([[s[0]!.id, ERROR_STATUS]]);
  const worst = data === 'worst';
  const groups: LayerGroup[] = [
    { id: 'g1', name: worst ? 'Background textures, grain, noise and every other experiment from last week' : 'Background', visible: !worst, locked: worst, opacity: 1, collapsed: false },
    { id: 'g2', name: worst ? 'Φ 文字 🌀 group' : 'Foreground', visible: true, locked: false, opacity: 0.6, collapsed: true },
  ];
  const grouped = s.map((l, i) => ({ ...l, group: i < 2 ? 'g1' : i < 4 ? 'g2' : null }));
  const per = worst ? 5 : 4;
  const many = stack(data, worst ? 200 : 24);
  const manyGroups: LayerGroup[] = Array.from({ length: many.length / per }, (_, i) => ({ id: `m${i}`, name: worst ? `Group ${i + 1} with a name that goes on and on` : `Group ${i + 1}`, visible: true, locked: false, opacity: 1, collapsed: i % 3 === 0 }));
  const manyGrouped = many.map((l, i) => ({ ...l, group: `m${Math.floor(i / per)}` }));
  return [
    { id: 'empty', label: 'No layers', group: 'Data', render: () => <LiveLayerList initial={[]} /> },
    { id: 'one', label: 'One layer', group: 'Data', render: () => <LiveLayerList initial={stack(data, 1)} /> },
    { id: 'typical', label: data === 'worst' ? 'Six awkward names' : 'Four layers', group: 'Data', render: () => <LiveLayerList initial={s} /> },
    { id: 'many', label: data === 'worst' ? '200 layers' : '24 layers', group: 'Data', render: () => <LiveLayerList initial={stack(data, data === 'worst' ? 200 : 24)} /> },
    { id: 'hidden-locked', label: 'Hidden and locked', group: 'Layer', render: () => <LiveLayerList initial={withFlags} /> },
    { id: 'problem', label: 'Layer with a problem', group: 'Layer', render: () => <LiveLayerList initial={s} statuses={broken} /> },
    {
      id: 'costs',
      label: worst ? 'Cost badges: 4-digit time, on a mask, on a problem' : 'Cost badges: 8 ms (none), 9 ms, 42 ms',
      group: 'Layer',
      // Worst: the slowest layer is also the broken one (the problem mark wins), a mask with a badge, a 4-digit time.
      render: () =>
        worst ? (
          <LiveLayerList initial={s.map((l, i) => ({ ...l, mask: i === 2 ? 'inverted' : 'off' }))} statuses={broken} costs={Object.fromEntries(s.map((l, i) => [l.id, [1200, 9, 64, 8000, 12, 3][i] ?? 0]))} />
        ) : (
          <LiveLayerList initial={s} costs={Object.fromEntries(s.map((l, i) => [l.id, [8, 9, 42, 2][i] ?? 0]))} />
        ),
    },
    { id: 'masks', label: 'Mask and inverted mask', group: 'Layer', render: () => <LiveLayerList initial={s.map((l, i) => ({ ...l, mask: i === 1 ? 'mask' : i === 3 ? 'inverted' : 'off' }))} /> },
    { id: 'groups', label: data === 'worst' ? 'Long group names, one locked and hidden' : 'Two groups, one folded', group: 'Groups', render: () => <LiveLayerList initial={grouped} groups={groups} /> },
    { id: 'nested-many', label: data === 'worst' ? '40 groups of 5' : '6 groups of 4', group: 'Groups', render: () => <LiveLayerList initial={manyGrouped} groups={manyGroups} /> },
  ];
}

// ---- Inspector --------------------------------------------------------------------------------
export function LiveInspector({ initial, canMask = true, group }: { initial: Layer | null; canMask?: boolean; group?: LayerGroup }) {
  const [l, setL] = useState(initial);
  const [g, setG] = useState(group);
  const d = (a: DocAction) => setL(cur => (cur ? (applyDocAction({ layers: [cur], groups: [], selectedId: cur.id, artboard: 'auto', tracks: [], duration: 600, loop: true }, a).layers[0] ?? cur) : cur));
  return (
    <Inspector resolve={VIEW_RESOLVE}
      layer={l}
      tracks={[]}
      frame={0}
      fps={60}
      onToggleKey={() => {}}
      onParam={(key, value) => l && d({ type: 'param', id: l.id, key, value })}
      onSet={patch => l && d({ type: 'set', id: l.id, patch })}
      onTransform={patch => l && d({ type: 'transform', id: l.id, patch })}
      onResetTransform={() => l && d({ type: 'resetTransform', id: l.id })}
      canMask={canMask}
      group={g}
      groupLocked={!!g?.locked}
      onGroupSet={patch => setG(x => (x ? { ...x, ...patch } : x))}
      onUngroup={() => setG(undefined)}
      onResetParams={() => l && d({ type: 'resetParams', id: l.id })}
      onNewSeed={(given?: number) => {
        if (!l) return;
        const seed = given ?? 1000 + Math.floor(Math.random() * 9000);
        d({ type: 'seeds', seeds: { [l.id]: seed } });
        return seed;
      }}
      onDelete={() => setL(null)}
    />
  );
}

function inspectorStates(data: DataSet): WorkbenchState[] {
  const worst = data === 'worst';
  const all = worst ? layerWithCode('flow-field-study-final-final-v12-with-trails-and-glow-approved', WORST_PARAMS_CODE, { seed: 999_999_999 }) : layer(PRESETS[2]!);
  const changed = { ...layer(PRESETS[0]!), values: { ...layer(PRESETS[0]!).values, count: 6000, speed: 0.2 } };
  return [
    { id: 'none', label: 'Nothing selected', group: 'Selection', render: () => <LiveInspector initial={null} /> },
    { id: 'no-params', label: 'No parameters', group: 'Parameters', render: () => <LiveInspector initial={layerWithCode('Bare', 'function draw() {}')} /> },
    { id: 'all-kinds', label: worst ? 'Edge-case parameters' : 'Every control type', group: 'Parameters', render: () => <LiveInspector initial={all} /> },
    { id: 'changed', label: 'Changed from defaults', group: 'Parameters', render: () => <LiveInspector initial={changed} /> },
    { id: 'many', label: worst ? '120 parameters' : '30 parameters', group: 'Parameters', render: () => <LiveInspector initial={layerWithCode('Many', manyParamsCode(worst ? 120 : 30))} /> },
    { id: 'locked', label: 'Locked layer', group: 'Layer', render: () => <LiveInspector initial={{ ...all, locked: true }} /> },
    { id: 'hidden', label: 'Hidden, half opacity, Overlay', group: 'Layer', render: () => <LiveInspector initial={{ ...all, visible: false, opacity: 0.5, blend: 'overlay' }} /> },
    { id: 'transformed', label: worst ? 'Extreme transform, custom anchor' : 'Moved, scaled and rotated', group: 'Transform', render: () => <LiveInspector initial={{ ...all, transform: worst ? { x: -9999.5, y: 10000, scale: 0.01, rotation: -3599.9, anchorX: 0.13, anchorY: 0.87 } : { ...IDENTITY, x: 120, y: -40, scale: 1.5, rotation: 15 } }} /> },
    { id: 'mask', label: 'Mask', group: 'Transform', render: () => <LiveInspector initial={{ ...all, mask: 'inverted' }} /> },
    { id: 'mask-nothing', label: 'Mask with nothing below', group: 'Transform', render: () => <LiveInspector initial={{ ...all, mask: 'mask' }} canMask={false} /> },
    { id: 'bottom', label: 'Bottom layer: cannot mask', group: 'Transform', render: () => <LiveInspector initial={all} canMask={false} /> },
    { id: 'grouped', label: worst ? 'In a locked group with a long name' : 'In a group', group: 'Groups', render: () => <LiveInspector initial={all} group={{ id: 'g', name: worst ? 'Background textures, grain, noise and every other experiment from last week' : 'Background', visible: true, locked: worst, opacity: 0.6, collapsed: false }} /> },
  ];
}

// ---- Code panel -------------------------------------------------------------------------------
function LiveCodePanel({ initial, status = null }: { initial: Layer | null; status?: SketchStatus | null }) {
  const [l, setL] = useState(initial);
  const d = (a: DocAction) => setL(cur => (cur ? (applyDocAction({ layers: [cur], groups: [], selectedId: cur.id, artboard: 'auto', tracks: [], duration: 600, loop: true }, a).layers[0] ?? cur) : cur));
  return (
    <CodePanel
      layer={l}
      status={status}
      onDraft={draft => l && d({ type: 'draft', id: l.id, draft })}
      onRun={() => l && d({ type: 'run', id: l.id })}
      onRevert={() => l && d({ type: 'draft', id: l.id, draft: l.code })}
    />
  );
}

function codePanelStates(data: DataSet): WorkbenchState[] {
  const worst = data === 'worst';
  const base = layer(PRESETS[0]!, worst ? { name: 'flow-field-study-final-final-v12-with-trails-and-glow-approved-by-me-and-the-team' } : {});
  const edited = { ...base, draft: `${base.code}\n// tweak` };
  const syntax = applyDocAction({ layers: [{ ...base, draft: `${base.code}\nfunction broken( {` }], groups: [], selectedId: base.id, artboard: 'auto', tracks: [], duration: 600, loop: true }, { type: 'run', id: base.id }).layers[0]!;
  const worstSyntax = applyDocAction({ layers: [{ ...base, draft: `${base.code}\n${'x'.repeat(400)} = = 1;` }], groups: [], selectedId: base.id, artboard: 'auto', tracks: [], duration: 600, loop: true }, { type: 'run', id: base.id }).layers[0]!;
  return [
    { id: 'none', label: 'No layer selected', group: 'Code', render: () => <LiveCodePanel initial={null} /> },
    { id: 'clean', label: 'Running, no edits', group: 'Code', render: () => <LiveCodePanel initial={base} /> },
    { id: 'edited', label: 'Edited, not running', group: 'Code', render: () => <LiveCodePanel initial={edited} /> },
    { id: 'long', label: worst ? '3,000-line file' : '200-line file', group: 'Code', render: () => <LiveCodePanel initial={layerWithCode(base.name, longFile(worst ? 3000 : 200))} /> },
    { id: 'syntax', label: 'Syntax error, not run', group: 'Problems', render: () => <LiveCodePanel initial={worst ? worstSyntax : syntax} /> },
    { id: 'runtime', label: 'Runtime error line', group: 'Problems', render: () => <LiveCodePanel initial={base} status={worst ? WORST_ERROR_STATUS : ERROR_STATUS} /> },
    { id: 'locked', label: 'Locked layer', group: 'Layer', render: () => <LiveCodePanel initial={{ ...edited, locked: true }} /> },
    { id: 'canvas', label: 'Canvas 2D sketch', group: 'Layer', render: () => <LiveCodePanel initial={layer(BLANK.canvas)} /> },
  ];
}

// ---- Viewport, several layers -----------------------------------------------------------------
/** The viewport with working handles: drags change the selected layer. */
function LiveTransformViewport({ layers: initial }: { layers: ViewLayer[] }) {
  const [layers, setLayers] = useState(initial);
  const sel = layers.at(-1)!.id;
  return <SketchViewport layers={layers} artboard={{ width: 1080, height: 1080 }} selectedId={sel} onRestart={() => {}} onNewLayer={() => {}} onTransform={(id, patch) => setLayers(ls => ls.map(l => (l.id === id ? { ...l, transform: { ...(l.transform ?? IDENTITY), ...patch } } : l)))} />;
}

const paused: SketchStatus = { kind: 'paused' };
function view(l: Layer, status: SketchStatus = paused, size = { w: 1080, h: 1080 }): ViewLayer {
  return { id: l.id, name: l.name, visible: l.visible, opacity: l.opacity, blend: l.blend, status, frames: status.kind === 'booting' ? null : mockFrames(size.w, size.h), transform: l.transform };
}

function viewportStates(data: DataSet): WorkbenchState[] {
  const s = stack(data);
  const vp = (layers: ViewLayer[], selectedId?: string) => () => <SketchViewport layers={layers} artboard={{ width: 1080, height: 1080 }} selectedId={selectedId ?? layers.at(-1)?.id ?? null} onRestart={() => {}} onNewLayer={() => {}} onTransform={() => {}} />;
  const blends = s.map((l, i) => view({ ...l, blend: (['normal', 'add', 'screen', 'difference', 'overlay', 'multiply'] as const)[i % 6] ?? 'normal', opacity: 0.7 }));
  return [
    { id: 'empty', label: 'No layers', group: 'Layers', render: vp([]) },
    { id: 'booting', label: 'All starting', group: 'Layers', render: vp(s.map(l => view(l, { kind: 'booting' }))) },
    { id: 'blends', label: 'Stacked with blends', group: 'Layers', render: vp(blends) },
    { id: 'all-hidden', label: 'All hidden', group: 'Layers', render: vp(s.map(l => view({ ...l, visible: false }))) },
    { id: 'mixed-sizes', label: data === 'worst' ? 'Sizes 1×1 to 8192×256' : 'Portrait and wide layers', group: 'Layers', render: vp(data === 'worst' ? [view(s[0]!, paused, { w: 1, h: 1 }), view(s[1]!, paused, { w: 8192, h: 256 }), view(s[2]!, paused, { w: 256, h: 8192 })] : [view(s[0]!, paused, { w: 1080, h: 1920 }), view(s[1]!, paused, { w: 1920, h: 1080 })]) },
    { id: 'one-failing', label: 'One failing, others run', group: 'Problems', render: vp([view(s[0]!), view(s[1]!, data === 'worst' ? WORST_ERROR_STATUS : ERROR_STATUS), view(s[2]!)]) },
    { id: 'transformed', label: data === 'worst' ? 'Far off the artboard, tiny and huge' : 'Moved, scaled, rotated', group: 'Transform', render: () => <LiveTransformViewport layers={data === 'worst' ? [view({ ...s[0]!, transform: { ...IDENTITY, x: 5000, scale: 0.01 } }), view({ ...s[1]!, transform: { ...IDENTITY, scale: 20, rotation: 45 } })] : [view(s[0]!), view({ ...s[1]!, transform: { ...IDENTITY, x: 200, y: -100, scale: 0.5, rotation: 30 } })]} /> },
    { id: 'masked', label: 'Masked layer', group: 'Transform', render: vp([{ ...view(s[0]!), maskedBy: { id: s[1]!.id, inverted: false } }, { ...view({ ...s[1]!, transform: { ...IDENTITY, scale: 0.5 } }), visible: false, isMask: true }]) },
    { id: 'locked-handles', label: 'Selected layer locked', group: 'Transform', render: () => <SketchViewport layers={[view({ ...s[0]!, transform: { ...IDENTITY, rotation: 10, scale: 0.8 } })]} artboard={{ width: 1080, height: 1080 }} selectedId={s[0]!.id} onRestart={() => {}} onNewLayer={() => {}} onTransform={() => {}} selectedLocked /> },
    { id: 'several-failing', label: 'Several failing', group: 'Problems', render: vp(s.map((l, i) => view(l, i % 2 ? ERROR_STATUS : { kind: 'hung', phase: 'draw', afterMs: 3000 }))) },
  ];
}

export const LayerListPage = () => <WorkbenchPage states={layerListStates} widths={[248, 400, 320]} height={520} />;
export const InspectorPage = () => <WorkbenchPage states={inspectorStates} widths={[280, 400, 320]} height={640} />;
export const CodePanelPage = () => <WorkbenchPage states={codePanelStates} widths={[1200, 640, 320]} height={420} />;
export const ViewportLayersPage = () => <WorkbenchPage states={viewportStates} widths={[960, 640, 320]} height={600} />;
