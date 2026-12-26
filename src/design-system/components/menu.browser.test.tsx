import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { ContextMenu, Menu } from './menu';
import { Segmented } from './segmented';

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
const wait = (ms: number) => act(async () => new Promise(r => setTimeout(r, ms)));
const menu = () => document.querySelector('[role="menu"]');

describe('ContextMenu', () => {
  it('opens on right-click and on Shift+F10, runs an item, and Escape gives focus back', async () => {
    const ran: string[] = [];
    await mount(
      <ContextMenu>
        <ContextMenu.Area>
          <button type="button">Shape</button>
        </ContextMenu.Area>
        <ContextMenu.Content>
          <Menu.Item label="Duplicate" shortcut={['Ctrl', 'D']} onSelect={() => ran.push('duplicate')} />
          <Menu.Item label="Delete" />
        </ContextMenu.Content>
      </ContextMenu>,
    );
    const shape = document.querySelector('button')!;
    await userEvent.pointer({ keys: '[MouseRight]', target: shape });
    await wait(50);
    expect(menu()).not.toBeNull();
    await userEvent.click([...document.querySelectorAll('[role="menuitem"]')].find(i => i.textContent?.includes('Duplicate'))!);
    await wait(50);
    expect(ran).toEqual(['duplicate']);
    expect(menu()).toBeNull();

    shape.focus();
    await userEvent.keyboard('{Shift>}{F10}{/Shift}');
    await wait(50);
    expect(menu()).not.toBeNull();
    await userEvent.keyboard('{Escape}');
    await wait(50);
    expect(menu()).toBeNull();
    expect(document.activeElement).toBe(shape);
  });

  it('says so when it has no items', async () => {
    await mount(
      <ContextMenu>
        <ContextMenu.Area>
          <button type="button">Empty</button>
        </ContextMenu.Area>
        <ContextMenu.Content />
      </ContextMenu>,
    );
    await userEvent.pointer({ keys: '[MouseRight]', target: document.querySelector('button')! });
    await wait(50);
    expect(menu()?.textContent).toBe('No actions available');
  });
});

function Renderer({ seen }: { seen: string[] }) {
  const [v, setV] = useState<'2d' | 'webgl' | 'svg'>('2d');
  return (
    <Segmented
      label="Renderer"
      value={v}
      onChange={n => (seen.push(n), setV(n))}
      options={[
        { value: '2d', label: '2D' },
        { value: 'webgl', label: 'WebGL' },
        { value: 'svg', label: 'SVG', disabled: true },
      ]}
    />
  );
}

describe('Segmented', () => {
  it('is a radiogroup with one tab stop; arrow keys move and choose', async () => {
    const seen: string[] = [];
    await mount(<Renderer seen={seen} />);
    const group = document.querySelector('[role="radiogroup"]')!;
    expect(group.getAttribute('aria-label')).toBe('Renderer');
    const radios = [...group.querySelectorAll<HTMLElement>('[role="radio"]')];
    expect(radios.map(r => r.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false']);
    expect(radios.filter(r => r.tabIndex === 0)).toEqual([radios[0]]);
    radios[0]!.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(seen).toEqual(['webgl']);
    expect(document.activeElement).toBe(radios[1]);
    expect(radios[1]!.getAttribute('aria-checked')).toBe('true');
  });
});
