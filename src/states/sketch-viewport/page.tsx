// Workbench for SketchViewport: every state (state-machine) under Demo / Worst case data (break-ui),
// at production width or at the narrow widths break-ui checks.
import { useMemo } from 'react';
import { SketchViewport } from '@/features/viewport/sketch-viewport';
import { Segment, StateWorkbench, useParam } from '../switcher';
import { mockFrames, states, type DataSet } from './fixtures';

type Width = '960' | '640' | '320';
const WIDTHS: ReadonlyArray<[Width, string]> = [['960', '960 px'], ['640', '640 px'], ['320', '320 px']];

export function SketchViewportStates() {
  const [data, setData] = useParam<DataSet>('data', 'demo');
  const [width, setWidth] = useParam<Width>('w', '960');
  const list = useMemo(() => states(data), [data]);
  const [active, setActive] = useParam<string>('__state', list[0]?.id ?? 'empty');
  const state = list.find(s => s.id === active) ?? list[0]!;
  // One frame source per state, size and dataset: switching states never re-renders a stale picture.
  const frames = useMemo(() => (state.frame ? mockFrames(state.frame.w, state.frame.h) : null), [state]);

  return (
    <StateWorkbench
      states={list}
      active={state.id}
      onChange={setActive}
      width={Number(width)}
      toggles={
        <>
          <Segment label="Data" options={[['demo', 'Demo data'], ['worst', 'Worst case']]} value={data} onChange={setData} />
          <Segment label="Width" options={WIDTHS} value={width} onChange={setWidth} />
        </>
      }
    >
      <div className="grid h-[600px] border border-line-subtle bg-surface-base">
        <SketchViewport key={`${state.id}-${data}`} refining={state.refining} artboard={{ width: 1080, height: 1080 }} selectedId="one" layers={state.status.kind === 'empty' ? [] : [{ id: 'one', name: state.name, visible: true, opacity: 1, blend: 'normal', status: state.status, frames }]} onRestart={() => {}} onNewLayer={() => {}} />
      </div>
    </StateWorkbench>
  );
}
