import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { Button, IconButton } from './button';
import { Menu } from './menu';
import { Popover } from './popover';
import { TooltipProvider } from './tooltip';

let root: Root | null = null;
let host: HTMLElement | null = null;
async function mount(node: React.ReactNode) {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(node));
}
afterEach(async () => {
  await act(async () => root?.unmount());
  host?.remove();
});
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const focused = () => (document.activeElement as HTMLElement | null)?.textContent ?? '';
const press = async (key: string) => {
  await userEvent.keyboard(key);
  await wait(30);
};

function TestMenu({ onRun }: { onRun?: (label: string) => void }) {
  return (
    <Menu>
      <Menu.Trigger render={<Button>Layer</Button>} />
      <Menu.Content>
        <Menu.Item label="Duplicate" onSelect={() => onRun?.('Duplicate')} />
        <Menu.Item label="Group" onSelect={() => onRun?.('Group')} />
        <Menu.Item label="Bake" disabled hint="Sketch only" />
        <Menu.Item label="Delete" onSelect={() => onRun?.('Delete')} />
      </Menu.Content>
    </Menu>
  );
}

describe('Menu keyboard (DESIGN §6.16)', () => {
  it('Enter, Space and Down open on the first item; Up opens on the last', async () => {
    await mount(<TestMenu />);
    const trigger = document.querySelector('button')!;
    for (const key of ['{Enter}', ' ', '{ArrowDown}']) {
      trigger.focus();
      await press(key);
      await wait(50);
      expect(focused(), key).toBe('Duplicate');
      await press('{Escape}');
      expect(document.activeElement).toBe(trigger);
    }
    trigger.focus();
    await press('{ArrowUp}');
    await wait(50);
    expect(focused()).toBe('Delete');
  });

  it('arrows, Home, End and typeahead move; Enter runs and closes', async () => {
    const ran: string[] = [];
    await mount(<TestMenu onRun={l => ran.push(l)} />);
    const trigger = document.querySelector('button')!;
    trigger.focus();
    await press('{ArrowDown}');
    await wait(50);
    await press('{ArrowDown}');
    expect(focused()).toBe('Group');
    await press('{End}');
    expect(focused()).toBe('Delete');
    await press('{Home}');
    expect(focused()).toBe('Duplicate');
    await press('g');
    expect(focused()).toBe('Group');
    await press('{Enter}');
    await wait(50);
    expect(ran).toEqual(['Group']);
    expect(document.querySelector('[role="menu"]')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('Tab closes the menu', async () => {
    await mount(<TestMenu />);
    document.querySelector('button')!.focus();
    await press('{ArrowDown}');
    await wait(50);
    await press('{Tab}');
    await wait(50);
    expect(document.querySelector('[role="menu"]')).toBeNull();
  });
});

describe('Popover', () => {
  it('moves focus in, and Escape returns it to the trigger', async () => {
    await mount(
      <Popover>
        <Popover.Trigger render={<Button>Palette</Button>} />
        <Popover.Content label="Palette">
          <Button>Apply</Button>
        </Popover.Content>
      </Popover>,
    );
    const trigger = document.querySelector('button')!;
    trigger.focus();
    await press('{Enter}');
    await wait(100);
    const popup = document.querySelector('.popover')!;
    expect(popup).not.toBeNull();
    expect(popup.contains(document.activeElement)).toBe(true);
    expect(popup.getAttribute('data-via')).toBe('keyboard');
    await press('{Escape}');
    await wait(50);
    expect(document.querySelector('.popover')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});

describe('Tooltip', () => {
  function Row() {
    const [n] = useState(0);
    return (
      <TooltipProvider>
        <div className="flex gap-2 p-8" data-n={n}>
          <IconButton icon="undo" label="Undo" shortcut={['Ctrl', 'Z']} />
          <IconButton icon="redo" label="Redo" />
        </div>
      </TooltipProvider>
    );
  }

  it('opens after 500 ms, then instantly on the neighbour', async () => {
    await mount(<Row />);
    const [undo, redo] = [...document.querySelectorAll('button')];
    await userEvent.hover(undo!);
    await wait(300);
    expect(document.querySelector('.tooltip')).toBeNull();
    await wait(400);
    expect(document.querySelector('.tooltip')?.textContent).toContain('Undo');
    expect(document.querySelector('.tooltip kbd')).not.toBeNull();
    await userEvent.hover(redo!);
    await wait(60);
    expect(document.querySelector('.tooltip')?.textContent).toContain('Redo');
  });
});
