// Generic workbench page: every state of one component (state-machine), each under Demo or Worst-case
// data (break-ui), at the component's production width and the widths break-ui checks.
import { useMemo, type ReactNode } from 'react';
import { Segment, StateWorkbench, useParam } from './switcher';

export type DataSet = 'demo' | 'worst';

export interface WorkbenchState {
  id: string;
  label: string;
  group: string;
  render: () => ReactNode;
}

export function WorkbenchPage({ states, widths, height }: { states: (data: DataSet) => WorkbenchState[]; widths: readonly number[]; height: number }) {
  const [data, setData] = useParam<DataSet>('data', 'demo');
  const [width, setWidth] = useParam<string>('w', String(widths[0]));
  const list = useMemo(() => states(data), [states, data]);
  const [active, setActive] = useParam<string>('__state', list[0]?.id ?? '');
  const state = list.find(s => s.id === active) ?? list[0]!;
  return (
    <StateWorkbench
      states={list}
      active={state.id}
      onChange={setActive}
      width={Number(width)}
      toggles={
        <>
          <Segment label="Data" options={[['demo', 'Demo data'], ['worst', 'Worst case']]} value={data} onChange={setData} />
          <Segment label="Width" options={widths.map(w => [String(w), `${w} px`] as [string, string])} value={width} onChange={setWidth} />
        </>
      }
    >
      <div key={`${state.id}-${data}`} className="grid border border-line-subtle bg-surface-base" style={{ height }}>
        {state.render()}
      </div>
    </StateWorkbench>
  );
}
