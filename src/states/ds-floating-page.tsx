// State-machine + break-ui workbench for step 2.1: ContextMenu, Segmented and remembered Sections.
import { useState, type ReactNode } from 'react';
import { Button } from '@/design-system/components/button';
import { ContextMenu, Menu } from '@/design-system/components/menu';
import { PropertyRow, Section } from '@/design-system/components/section';
import { Segmented, type SegmentedOption } from '@/design-system/components/segmented';
import { WorkbenchPage, type DataSet, type WorkbenchState } from './workbench';

const LONG = 'Duplicate this shape with every style, modifier and keyframe it has, then place the copy above it';

/** A right-clickable area; `at` pushes it against an edge so the menu has to flip. */
function Area({ data, at = 'start', count, label = 'Right-click or focus and press Shift+F10' }: { data: DataSet; at?: 'start' | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'; count?: number; label?: string }) {
  const worst = data === 'worst';
  const place = { start: 'p-4', 'top-left': 'flex justify-start items-start', 'top-right': 'flex justify-end items-start', 'bottom-left': 'flex justify-start items-end h-full', 'bottom-right': 'flex justify-end items-end h-full' }[at];
  const items =
    count !== undefined
      ? Array.from({ length: count }, (_, i) => <Menu.Item key={i} label={worst && i % 3 === 0 ? `${LONG} ${i}` : i % 4 === 1 ? `نسخ الشكل ${i} 🎨` : `Item ${i + 1}`} />)
      : [
          <Menu.Item key="d" icon="plus" label={worst ? LONG : 'Duplicate'} shortcut={['Ctrl', 'D']} />,
          <Menu.Item key="g" icon="group" label={worst ? 'تجميع الأشكال المحددة 🎨' : 'Group selection'} shortcut={['Ctrl', 'G']} />,
          <Menu.Item key="b" icon="frame" label="Flatten to path" disabled hint="Shapes only" />,
          <Menu.Separator key="s" />,
          <Menu.Item key="x" icon="delete" label="Delete" shortcut={['Del']} />,
        ];
  return (
    <div className={`${place} h-full`}>
      <ContextMenu>
        <ContextMenu.Area className="grid h-24 w-56 place-items-center border border-dashed border-line-strong text-caption text-fg-tertiary">
          <button type="button" className="px-2 text-center">
            {label}
          </button>
        </ContextMenu.Area>
        <ContextMenu.Content>{items}</ContextMenu.Content>
      </ContextMenu>
    </div>
  );
}

function Choice({ options, data }: { options: number; data: DataSet }) {
  const worst = data === 'worst';
  const all: SegmentedOption<string>[] = [
    { value: 'a', label: worst ? 'Canvas 2D with every filter' : '2D', icon: 'frame' },
    { value: 'b', label: worst ? 'وبجي إل' : 'WebGL' },
    { value: 'c', label: 'SVG', disabled: true },
    { value: 'd', label: worst ? 'WebGPU (experimental, slow)' : 'WebGPU' },
    { value: 'e', label: 'Five' },
    { value: 'f', label: 'Six' },
  ];
  const [v, setV] = useState('a');
  return <Segmented label="Renderer" options={all.slice(0, options)} value={v} onChange={setV} />;
}

function Narrow({ children }: { children: ReactNode }) {
  return <div className="w-60 p-4">{children}</div>;
}

function Sections({ data, action }: { data: DataSet; action?: boolean }) {
  const worst = data === 'worst';
  return (
    <div className="w-[280px] border border-line-subtle">
      <Section title={worst ? 'Transform and every other setting this shape has' : 'Transform'} remember="workbench:transform" action={action ? <Button size="sm" variant="ghost">Reset</Button> : undefined}>
        <PropertyRow label="X">
          <span className="text-caption">120</span>
        </PropertyRow>
      </Section>
      <Section title="Closed by default" defaultOpen={false} remember="workbench:closed">
        <PropertyRow label="Hidden until opened">
          <span className="text-caption">mounted only when open</span>
        </PropertyRow>
      </Section>
    </div>
  );
}

function states(data: DataSet): WorkbenchState[] {
  return [
    { id: 'context', label: 'Context menu', group: 'Context menu', render: () => <Area data={data} /> },
    { id: 'context-many', label: '40 items', group: 'Context menu', render: () => <Area data={data} count={40} /> },
    { id: 'context-none', label: 'No items', group: 'Context menu', render: () => <Area data={data} count={0} /> },
    { id: 'edge-tl', label: 'Top-left edge', group: 'Edges', render: () => <Area data={data} at="top-left" /> },
    { id: 'edge-tr', label: 'Top-right edge', group: 'Edges', render: () => <Area data={data} at="top-right" /> },
    { id: 'edge-bl', label: 'Bottom-left edge', group: 'Edges', render: () => <Area data={data} at="bottom-left" /> },
    { id: 'edge-br', label: 'Bottom-right edge', group: 'Edges', render: () => <Area data={data} at="bottom-right" /> },
    { id: 'seg-2', label: '2 options', group: 'Segmented', render: () => <Narrow><Choice options={2} data={data} /></Narrow> },
    { id: 'seg-4', label: '4 options (one disabled)', group: 'Segmented', render: () => <Narrow><Choice options={4} data={data} /></Narrow> },
    { id: 'seg-6', label: '6 options in 240px (should be a Select)', group: 'Segmented', render: () => <Narrow><Choice options={6} data={data} /></Narrow> },
    { id: 'sections', label: 'Open and closed', group: 'Section', render: () => <Sections data={data} /> },
    { id: 'sections-action', label: 'With an action', group: 'Section', render: () => <Sections data={data} action /> },
  ];
}

export const DsFloatingPage = () => <WorkbenchPage states={states} widths={[1200, 480, 320]} height={420} />;
