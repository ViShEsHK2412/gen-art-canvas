// State-machine + break-ui workbench for step 2.3: ColorField's picker, GradientBar, XYPad, AngleDial.
import { useState } from 'react';
import { PaletteStrip } from '@/components/palette-field';
import { AngleDial } from '@/design-system/components/angle-dial';
import { ColorField } from '@/design-system/components/color-field';
import { GradientBar } from '@/design-system/components/gradient-bar';
import { PropertyRow } from '@/design-system/components/section';
import { XYPad } from '@/design-system/components/xy-pad';
import type { Stop } from '@/design-system/gradient';
import { DEFAULT_PALETTES } from '@/lib/palettes/defaults';
import { WorkbenchPage, type DataSet, type WorkbenchState } from './workbench';

// Colours are this page's test data.
const INK = '#e4572e';
const CLEAR = '#29335c00';
const hue = (i: number, n: number) => `hsl(${Math.round((360 * i) / n)} 80% 55%)`;

function Panel({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="w-[320px] border border-line-subtle px-3 py-3">
      <PropertyRow label={label}>{children}</PropertyRow>
    </div>
  );
}

function Gradient({ start }: { start: Stop[] }) {
  const [stops, setStops] = useState(start);
  return <GradientBar label="Fill" stops={stops} onChange={setStops} />;
}
const spread = (n: number): Stop[] => Array.from({ length: n }, (_, i) => ({ offset: i / (n - 1), color: toHex(hue(i, n)) }));
function toHex(css: string) {
  const c = document.createElement('canvas').getContext('2d')!;
  c.fillStyle = css;
  return c.fillStyle;
}

function Colour({ data, palette }: { data: DataSet; palette?: boolean }) {
  const [v, setV] = useState(data === 'worst' ? CLEAR : INK);
  return <ColorField label="Ink" value={v} onChange={setV} palette={palette ? <PaletteStrip palette={DEFAULT_PALETTES[0]!} className="h-4 w-full" /> : undefined} />;
}

function Pad({ start }: { start: [number, number] }) {
  const [v, setV] = useState(start);
  return <XYPad label="Pivot" value={v} x={[0, 1]} y={[0, 1]} step={0.01} onChange={setV} />;
}

function Dial({ start }: { start: number }) {
  const [v, setV] = useState(start);
  return <AngleDial label="Rotation" value={v} onChange={setV} />;
}

function states(data: DataSet): WorkbenchState[] {
  const worst = data === 'worst';
  return [
    { id: 'colour', label: 'Colour field (open the swatch)', group: 'Colour', render: () => <Panel label="Ink"><Colour data={data} /></Panel> },
    { id: 'colour-palette', label: 'With the palette slot', group: 'Colour', render: () => <Panel label="Ink"><Colour data={data} palette /></Panel> },
    { id: 'gradient-2', label: '2 stops', group: 'Gradient', render: () => <Panel label="Fill"><Gradient start={[{ offset: 0, color: INK }, { offset: 1, color: worst ? CLEAR : '#29335c' }]} /></Panel> },
    { id: 'gradient-12', label: '12 stops', group: 'Gradient', render: () => <Panel label="Fill"><Gradient start={spread(12)} /></Panel> },
    { id: 'gradient-64', label: '64 stops', group: 'Gradient', render: () => <Panel label="Fill"><Gradient start={spread(64)} /></Panel> },
    { id: 'gradient-same', label: 'Stops at the same place', group: 'Gradient', render: () => <Panel label="Fill"><Gradient start={[{ offset: 0.5, color: INK }, { offset: 0.5, color: '#29335c' }, { offset: 0.5, color: CLEAR }]} /></Panel> },
    { id: 'pad', label: 'XY pad', group: 'XY pad', render: () => <Panel label="Pivot"><Pad start={worst ? [1, 0] : [0.5, 0.5]} /></Panel> },
    { id: 'pad-corner', label: 'At the range limits', group: 'XY pad', render: () => <Panel label="Pivot"><Pad start={[0, 1]} /></Panel> },
    { id: 'dial', label: '0°', group: 'Angle dial', render: () => <Panel label="Rotation"><Dial start={0} /></Panel> },
    { id: 'dial-neg', label: '−720°', group: 'Angle dial', render: () => <Panel label="Rotation"><Dial start={-720} /></Panel> },
    { id: 'dial-almost', label: '359.9°', group: 'Angle dial', render: () => <Panel label="Rotation"><Dial start={359.9} /></Panel> },
  ];
}

export const WidgetsPage = () => <WorkbenchPage states={states} widths={[1200, 480, 320]} height={420} />;
