// State-machine + break-ui workbench for step 2.2: NumberField, VecField and ParamSlider.
import { useState } from 'react';
import { NumberField, type NumberFieldProps } from '@/design-system/components/number-field';
import { ParamSlider } from '@/design-system/components/param-slider';
import { PropertyRow } from '@/design-system/components/section';
import { VecField } from '@/design-system/components/vec-field';
import { WorkbenchPage, type DataSet, type WorkbenchState } from './workbench';

function Field(props: Omit<NumberFieldProps, 'onChange' | 'value'> & { start: number }) {
  const [v, setV] = useState(props.start);
  return <NumberField {...props} value={v} onChange={setV} />;
}

function Vec({ data }: { data: DataSet }) {
  const [v, setV] = useState(data === 'worst' ? [-123456.7, 98765432.1] : [120, 80]);
  return <VecField label="Position" parts={[{ label: 'X', letter: 'X', percentOf: 1920 }, { label: 'Y', letter: 'Y', percentOf: 1080 }]} value={v} step={data === 'worst' ? 0.1 : 1} onChange={(i, n) => setV(p => p.map((x, j) => (j === i ? n : x)))} />;
}

function Slider({ data }: { data: DataSet }) {
  const [v, setV] = useState(data === 'worst' ? 999999 : 40);
  return <ParamSlider label="Size" value={v} min={0} max={data === 'worst' ? 1_000_000 : 100} step={1} unit={data === 'worst' ? ' px per frame' : undefined} onChange={setV} />;
}

/** The inspector's column: a 320 px panel with a label beside each control. */
function Panel({ children, label = 'Value' }: { children: React.ReactNode; label?: string }) {
  return (
    <div className="w-[320px] border border-line-subtle px-3 py-2">
      <PropertyRow label={label}>{children}</PropertyRow>
    </div>
  );
}

function states(data: DataSet): WorkbenchState[] {
  const worst = data === 'worst';
  const long = worst ? 'Distance between repeated copies along the path' : 'Width';
  return [
    { id: 'integer', label: 'Integer', group: 'NumberField', render: () => <Panel label={long}><Field label={long} letter="W" start={worst ? 1e9 : 240} step={1} /></Panel> },
    { id: 'tenth', label: '0.1 step', group: 'NumberField', render: () => <Panel><Field label="Value" letter="#" start={worst ? -0 : 2.5} step={0.1} /></Panel> },
    { id: 'unit', label: 'With a unit', group: 'NumberField', render: () => <Panel label="Rotation"><Field label="Rotation" letter="°" start={worst ? -720 : 45} step={1} unit={worst ? 'degrees' : '°'} /></Panel> },
    { id: 'percent', label: 'X (50% = half the artboard)', group: 'NumberField', render: () => <Panel label="X"><Field label="X" letter="X" start={0} step={1} percentOf={1920} /></Panel> },
    { id: 'fixed', label: 'min = max', group: 'NumberField', render: () => <Panel><Field label="Value" letter="#" start={5} step={1} min={5} max={5} disabled /></Panel> },
    { id: 'disabled', label: 'Disabled', group: 'NumberField', render: () => <Panel><Field label="Value" letter="#" start={12} step={1} disabled /></Panel> },
    { id: 'seed', label: 'Seed (plain digits)', group: 'NumberField', render: () => <Panel label="Seed"><Field label="Seed" letter="#" start={worst ? 4294967295 : 1234} step={1} plain /></Panel> },
    { id: 'vec', label: 'VecField', group: 'VecField', render: () => <Panel label="Position"><Vec data={data} /></Panel> },
    { id: 'slider', label: 'ParamSlider', group: 'ParamSlider', render: () => <Panel label="Size"><Slider data={data} /></Panel> },
  ];
}

export const NumberFieldPage = () => <WorkbenchPage states={states} widths={[1200, 480, 320]} height={240} />;
