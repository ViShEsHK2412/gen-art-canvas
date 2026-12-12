// Workbench for SketchViewport: every state (state-machine) under Demo / Worst case data (break-ui),
// at production width or at the narrow widths break-ui checks.
import { useMemo } from 'react';
import { centredAt, createCamera } from '@/features/canvas/camera';
import { SketchViewport, type ViewLayer } from '@/features/canvas/sketch-viewport';
import { IDENTITY } from '@/lib/transform';
import { Segment, StateWorkbench, useParam } from '../switcher';
import { mockFrames, states, type DataSet } from './fixtures';

type Width = '960' | '640' | '320';
const WIDTHS: ReadonlyArray<[Width, string]> = [['960', '960 px'], ['640', '640 px'], ['320', '320 px']];
/** At 320 px the canvas is also only 200 px tall: the break-ui viewport. */
const HEIGHT: Record<Width, string> = { '960': 'h-[600px]', '640': 'h-[600px]', '320': 'h-[200px]' };

export function SketchViewportStates() {
  const [data, setData] = useParam<DataSet>('data', 'demo');
  const [width, setWidth] = useParam<Width>('w', '960');
  const list = useMemo(() => states(data), [data]);
  const [active, setActive] = useParam<string>('__state', list[0]?.id ?? 'empty');
  const state = list.find(s => s.id === active) ?? list[0]!;
  // One frame source per state, size and dataset: switching states never re-renders a stale picture.
  const frames = useMemo(() => (state.frame ? mockFrames(state.frame.w, state.frame.h, state.pattern) : null), [state]);

  const artboard = state.artboard ?? { width: 1080, height: 1080 };
  // A camera at the state's zoom, centred on a 960 × 600 canvas (the 320 px width re-centres on resize).
  const camera = useMemo(() => {
    if (state.view) {
      const all = JSON.parse(localStorage.getItem('gen-art-canvas.view.v1') ?? '{}') as Record<string, unknown>;
      localStorage.setItem('gen-art-canvas.view.v1', JSON.stringify({ ...all, [`states-${state.id}`]: { ...state.view, at: Date.now() } }));
    }
    if (state.viewKey === 'states-corrupt') localStorage.setItem('gen-art-canvas.view.v1', JSON.stringify({ 'states-corrupt': { camera: { x: 'broken', y: null, k: -1 }, at: 1 } }));
    const c = createCamera();
    if (state.zoom) c.set(centredAt({ x: 0, y: 0, ...artboard }, { width: Number(width), height: 600 }, state.zoom));
    return c;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, data, width]);
  const layers = useMemo((): ViewLayer[] => {
    if (state.status.kind === 'empty') return [];
    return Array.from({ length: state.layers ?? 1 }, (_, i) => ({
      id: i === 0 ? 'one' : `l${i}`,
      name: state.layers ? `${state.name} ${i + 1}` : state.name,
      visible: true,
      opacity: state.layers ? 0.2 : 1,
      blend: 'normal',
      status: state.status,
      frames,
      transform: state.offsetX ? { ...IDENTITY, x: state.offsetX } : state.layers ? { ...IDENTITY, x: (i % 10) * 40 - 180, y: Math.floor(i / 10) * 40 - 80, scale: 0.5 } : undefined,
    }));
  }, [state, frames]);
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
      <div className={`grid ${HEIGHT[width]} border border-line-subtle bg-surface-base`}>
        <SketchViewport key={`${state.id}-${data}-${width}`} camera={camera} viewKey={state.view ? `states-${state.id}` : state.viewKey} refining={state.refining} artboard={artboard} selectedId="one" layers={layers} onRestart={() => {}} onNewLayer={() => {}} onTransform={() => {}} presentDemo={state.present} compareDemo={state.compare} artboardName={state.projectName} onTogglePlay={state.present ? () => {} : undefined} onReseed={state.present ? () => {} : undefined} />
      </div>
    </StateWorkbench>
  );
}
