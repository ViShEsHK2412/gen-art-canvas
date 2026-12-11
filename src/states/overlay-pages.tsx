// State-machine + break-ui workbench for the Base UI overlays: Menu, Popover and Tooltip.
import { useState, type ReactNode } from 'react';
import { Button, IconButton } from '@/design-system/components/button';
import { Menu } from '@/design-system/components/menu';
import { Popover } from '@/design-system/components/popover';
import { Tooltip, TooltipProvider } from '@/design-system/components/tooltip';
import { WorkbenchPage, type DataSet, type WorkbenchState } from './workbench';

const LONG = 'Duplicate this layer with every keyframe, mask, blend mode and library it uses, then place the copy directly above it';
const noop = () => {};

/** Places a trigger: top-left, or in a corner so the popup has to flip. */
function Stage({ at = 'start', children }: { at?: 'start' | 'corner' | 'small'; children: ReactNode }) {
  if (at === 'small') return <div className="m-4 grid h-[200px] w-[320px] place-items-center border border-line-subtle">{children}</div>;
  return <div className={at === 'corner' ? 'flex items-end justify-end p-2' : 'p-4'}>{children}</div>;
}

function LayerMenu({ data, open, count, extra }: { data: DataSet; open?: boolean; count?: number; extra?: ReactNode }) {
  const worst = data === 'worst';
  const [snap, setSnap] = useState(true);
  const [mode, setMode] = useState('fit');
  if (count !== undefined) {
    return (
      <Menu open={open} onOpenChange={open === undefined ? undefined : noop}>
        <Menu.Trigger render={<Button>Layer</Button>} />
        <Menu.Content>
          {Array.from({ length: count }, (_, i) => (
            <Menu.Item key={i} label={worst && i % 3 === 0 ? `${LONG} ${i}` : i % 4 === 1 ? `نسخ الطبقة ${i} 🎨` : `Item ${i + 1}`} shortcut={worst && i % 5 === 0 ? ['Ctrl', 'Alt', 'Shift', 'F12'] : undefined} />
          ))}
        </Menu.Content>
      </Menu>
    );
  }
  return (
    <Menu open={open} onOpenChange={open === undefined ? undefined : noop}>
      <Menu.Trigger render={<Button>Layer</Button>} />
      <Menu.Content>
        <Menu.Item icon="plus" label={worst ? LONG : 'Duplicate'} shortcut={worst ? ['Ctrl', 'Alt', 'Shift', 'D'] : ['Ctrl', 'D']} />
        <Menu.Item icon="group" label={worst ? 'تجميع الطبقات المحددة 🎨✨' : 'Group selection'} shortcut={['Ctrl', 'G']} />
        <Menu.Item icon="frame" label="Bake to image" disabled hint="Sketch only" />
        <Menu.Separator />
        <Menu.Group label="View">
          <Menu.CheckboxItem label="Snap to pixels" checked={snap} onCheckedChange={setSnap} />
          <Menu.RadioGroup value={mode} onValueChange={setMode}>
            <Menu.RadioItem value="fit" label="Fit" shortcut={['Shift', '1']} />
            <Menu.RadioItem value="actual" label="100%" shortcut={['Ctrl', '1']} />
          </Menu.RadioGroup>
        </Menu.Group>
        {extra}
        <Menu.Separator />
        <Menu.Item icon="delete" label="Delete layer" shortcut={['Del']} />
      </Menu.Content>
    </Menu>
  );
}

function menuStates(data: DataSet): WorkbenchState[] {
  const sub = (
    <Menu.Submenu icon="layers" label="Move to group">
      <Menu.Item label="Background" />
      <Menu.Item label={data === 'worst' ? LONG : 'Foreground'} />
    </Menu.Submenu>
  );
  return [
    { id: 'closed', label: 'Closed', group: 'Menu', render: () => <Stage><LayerMenu data={data} /></Stage> },
    { id: 'open', label: 'Open', group: 'Menu', render: () => <Stage><LayerMenu data={data} open /></Stage> },
    { id: 'keyboard', label: 'Keyboard (focus the trigger, press Enter or Down)', group: 'Menu', render: () => <Stage><LayerMenu data={data} /></Stage> },
    { id: 'submenu', label: 'With a submenu', group: 'Menu', render: () => <Stage><LayerMenu data={data} open extra={sub} /></Stage> },
    { id: 'edge', label: 'At the corner (flips)', group: 'Placement', render: () => <Stage at="corner"><LayerMenu data={data} open /></Stage> },
    { id: 'small', label: 'Inside 320 × 200', group: 'Placement', render: () => <Stage at="small"><LayerMenu data={data} open /></Stage> },
    { id: 'many', label: '40 items', group: 'Break', render: () => <Stage><LayerMenu data={data} open count={40} /></Stage> },
    { id: 'none', label: 'No items', group: 'Break', render: () => <Stage><LayerMenu data={data} open count={0} /></Stage> },
  ];
}

function PalettePopover({ data, open, at }: { data: DataSet; open?: boolean; at?: 'start' | 'corner' | 'small' }) {
  return (
    <Stage at={at}>
      <Popover open={open} onOpenChange={open === undefined ? undefined : noop}>
        <Popover.Trigger render={<Button icon="palette">Palette</Button>} />
        <Popover.Content label="Palette">
          <div className="grid gap-3">
            <p className="text-caption text-fg-tertiary">{data === 'worst' ? `${LONG}. ${LONG}.` : 'Pick a palette for this layer.'}</p>
            <Button>{data === 'worst' ? 'لوحة ألوان 🎨 طويلة جداً' : 'Apply'}</Button>
          </div>
        </Popover.Content>
      </Popover>
    </Stage>
  );
}

function popoverStates(data: DataSet): WorkbenchState[] {
  return [
    { id: 'closed', label: 'Closed (click: grows in; Enter: instant)', group: 'Popover', render: () => <PalettePopover data={data} /> },
    { id: 'open', label: 'Open', group: 'Popover', render: () => <PalettePopover data={data} open /> },
    { id: 'edge', label: 'At the corner (flips)', group: 'Placement', render: () => <PalettePopover data={data} open at="corner" /> },
    { id: 'small', label: 'Inside 320 × 200', group: 'Placement', render: () => <PalettePopover data={data} open at="small" /> },
  ];
}

function tooltipStates(data: DataSet): WorkbenchState[] {
  const worst = data === 'worst';
  const row = (
    <div className="flex gap-1">
      <IconButton icon="undo" label={worst ? LONG : 'Undo'} shortcut={worst ? ['Ctrl', 'Alt', 'Shift', 'Z'] : ['Ctrl', 'Z']} />
      <IconButton icon="redo" label={worst ? 'إعادة 🎨' : 'Redo'} shortcut={['Ctrl', 'Shift', 'Z']} />
      <IconButton icon="seed" label="New seed" />
      <IconButton icon="export" label="Export (disabled: no tooltip)" disabled />
    </div>
  );
  return [
    { id: 'icons', label: 'Icon buttons (hover 500 ms, then neighbours at once)', group: 'Tooltip', render: () => <Stage>{row}</Stage> },
    { id: 'corner', label: 'At the corner', group: 'Placement', render: () => <Stage at="corner">{row}</Stage> },
    {
      id: 'custom',
      label: 'On a text button',
      group: 'Tooltip',
      render: () => (
        <Stage>
          <Tooltip label={worst ? LONG : 'Shows the artboard at 100%'} shortcut={['Ctrl', '1']}>
            <Button>100%</Button>
          </Tooltip>
        </Stage>
      ),
    },
  ];
}

export const MenuPage = () => <WorkbenchPage states={menuStates} widths={[1200, 480, 320]} height={560} />;
export const PopoverPage = () => <WorkbenchPage states={popoverStates} widths={[1200, 480, 320]} height={400} />;
export const TooltipPage = () => (
  <TooltipProvider>
    <WorkbenchPage states={tooltipStates} widths={[1200, 480, 320]} height={200} />
  </TooltipProvider>
);
