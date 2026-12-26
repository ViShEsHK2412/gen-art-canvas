// State-machine + break-ui workbenches for Phase 2: timeline, project bar, keyframe diamonds.
import { VIEW_RESOLVE } from '@/features/document/views';
import { useState } from 'react';
import { Inspector } from '@/components/inspector/inspector';
import { ProjectBar } from '@/components/project-bar';
import { Timeline } from '@/components/timeline';
import { setKey, type Track } from '@/lib/animation';
import { emptyDocument, type DocumentState, type Layer } from '@/lib/document';
import type { DocAction } from '@/features/document/actions';
import { applyDocAction } from './doc-actions';
import { PRESETS } from '@/lib/presets';
import { layer, layerWithCode, manyParamsCode, NAMES } from './fixtures';
import { WorkbenchPage, type DataSet, type WorkbenchState } from './workbench';

function track(l: Layer, param: string, keys: [number, number | string | boolean, ('smooth' | 'linear' | 'hold')?][]): Track {
  let t: Track = { layerId: l.id, param, keys: [] };
  for (const [f, v, e] of keys) t = setKey(t, f, v, e ?? 'smooth');
  return t;
}

function LiveTimeline({ initial, frame = 90 }: { initial: DocumentState; frame?: number }) {
  const [doc, setDoc] = useState(initial);
  const [at, setAt] = useState(frame);
  const d = (a: DocAction) => setDoc(s => applyDocAction(s, a));
  return (
    <Timeline
      layers={doc.layers}
      tracks={doc.tracks}
      frame={at}
      duration={doc.duration}
      fps={60}
      loop={doc.loop}
      ticks={null}
      onSeek={setAt}
      onMoveKey={(id, key, keyId, f) => d({ type: 'moveKey', id, key, keyId, frame: f })}
      onRemoveKey={(id, key, keyId) => d({ type: 'removeKey', id, key, keyId })}
      onKeyEase={(id, key, keyId, ease) => d({ type: 'keyEase', id, key, keyId, ease })}
      onDuration={frames => d({ type: 'duration', frames })}
      onLoop={loop => d({ type: 'loop', loop })}
      onSelectLayer={id => d({ type: 'select', id })}
    />
  );
}

function timelineStates(data: DataSet): WorkbenchState[] {
  const worst = data === 'worst';
  const flow = layer(PRESETS[0]!, worst ? { name: NAMES.worst[0]! } : {});
  const orbit = layer(PRESETS[1]!, worst ? { name: NAMES.worst[3]! } : {});
  const base = { ...emptyDocument(), layers: [flow, orbit] };
  const typical: DocumentState = { ...base, tracks: [track(flow, 'count', [[0, 1800], [120, 100], [300, 4000]]), track(orbit, 'speed', [[60, 1], [240, 3]])] };
  const eases: DocumentState = { ...base, tracks: [track(flow, 'count', [[0, 1800, 'smooth'], [150, 100, 'linear'], [300, 4000, 'hold'], [450, 900]])] };
  const many = layerWithCode(worst ? 'Parameters with very long names that keep going and going' : 'Many', manyParamsCode(worst ? 40 : 12));
  const manyDoc: DocumentState = { ...emptyDocument(), layers: [many], tracks: many.params.map((p, i) => track(many, p.key, [[i * 10, 0], [i * 10 + 200, i]])) };
  const long: DocumentState = { ...base, duration: 36000, tracks: [track(flow, 'count', [[0, 100], [35999, 6000]]), track(orbit, 'speed', [[18000, 2]])] };
  const edges: DocumentState = { ...base, duration: 600, tracks: [track(flow, 'count', [[0, 100], [1, 200], [2, 300], [598, 400], [599, 500]])] };
  return [
    { id: 'empty', label: 'Nothing animated', group: 'Tracks', render: () => <LiveTimeline initial={base} /> },
    { id: 'typical', label: 'Two animated parameters', group: 'Tracks', render: () => <LiveTimeline initial={typical} /> },
    { id: 'eases', label: 'Smooth, linear and hold keys', group: 'Tracks', render: () => <LiveTimeline initial={eases} /> },
    { id: 'many', label: worst ? '40 tracks, long names' : '12 tracks', group: 'Tracks', render: () => <LiveTimeline initial={manyDoc} /> },
    { id: 'long', label: '10-minute timeline', group: 'Time', render: () => <LiveTimeline initial={long} frame={18000} /> },
    { id: 'edges', label: 'Keys crowded at both ends', group: 'Time', render: () => <LiveTimeline initial={edges} frame={0} /> },
  ];
}

function projectStates(data: DataSet): WorkbenchState[] {
  const name = data === 'worst' ? 'Generative study for the spring exhibition, final final v12 (approved)' : 'Flow study';
  const bar = (p: Partial<Parameters<typeof ProjectBar>[0]>) => () => (
    <div className="flex items-center px-2">
      <ProjectBar name={name} folder={null} dirty={false} canUseFolders onRename={() => {}} onNew={() => {}} onOpen={() => {}} onSave={() => {}} onSaveAs={() => {}} {...p} />
    </div>
  );
  return [
    { id: 'untitled', label: 'Not saved to a folder', group: 'Project', render: bar({ name: 'Untitled project' }) },
    { id: 'saved', label: 'Saved', group: 'Project', render: bar({ folder: data === 'worst' ? 'spring-exhibition-generative-studies-2026-final' : 'flow-study' }) },
    { id: 'dirty', label: 'Unsaved changes', group: 'Project', render: bar({ folder: 'flow-study', dirty: true }) },
    { id: 'no-folders', label: 'Browser without folder access', group: 'Browser', render: bar({ canUseFolders: false }) },
  ];
}

function driverStates(data: DataSet): WorkbenchState[] {
  const l = data === 'worst' ? layerWithCode('Many', manyParamsCode(30)) : layer(PRESETS[0]!);
  const first = l.params[0]!.key;
  const second = l.params[1]!.key;
  const tracks = [track(l, first, [[0, 1], [120, 2]]), track(l, second, [[60, 1], [240, 3]])];
  const insp = (frame: number, locked = false) => () => <Inspector resolve={VIEW_RESOLVE} layer={{ ...l, locked }} tracks={tracks} frame={frame} fps={60} onToggleKey={() => {}} onParam={() => {}} onSet={() => {}} onResetParams={() => {}} onNewSeed={() => {}} onDelete={() => {}} />;
  return [
    { id: 'on-key', label: 'Playhead on a key', group: 'Keyframes', render: insp(0) },
    { id: 'between', label: 'Between keys', group: 'Keyframes', render: insp(90) },
    { id: 'locked', label: 'Locked layer', group: 'Keyframes', render: insp(90, true) },
  ];
}

export const TimelinePage = () => <WorkbenchPage states={timelineStates} widths={[1200, 640, 320]} height={300} />;
export const ProjectBarPage = () => <WorkbenchPage states={projectStates} widths={[1200, 640, 320]} height={48} />;
export const DriverPage = () => <WorkbenchPage states={driverStates} widths={[280, 400]} height={640} />;
