import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { List, ListRow } from './list';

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

describe('List', () => {
  it('has one tab stop even with nothing selected, and arrows never click a row that folds', async () => {
    const clicks: string[] = [];
    await mount(
      <>
        <button type="button">before</button>
        <List label="Layers" tree>
          <ListRow selected={false} icon="group" title="Group" name="Group" aria-expanded onClick={() => clicks.push('group')} />
          <ListRow selected={false} icon="code" title="A" name="A" depth={1} onClick={() => clicks.push('a')} />
          <ListRow selected={false} icon="code" title="B" name="B" onClick={() => clicks.push('b')} />
        </List>
      </>,
    );
    // A row that folds makes it a tree: treeitems with levels (aria-expanded is not valid on an option).
    expect(document.querySelector('[role="tree"]')).not.toBeNull();
    const rows = [...document.querySelectorAll<HTMLElement>('[role="treeitem"]')];
    expect(rows.map(r => r.getAttribute('aria-level'))).toEqual(['1', '2', '1']);
    expect(rows.map(r => r.tabIndex)).toEqual([0, -1, -1]);
    (document.querySelector('button') as HTMLElement).focus();
    await userEvent.tab();
    expect(document.activeElement).toBe(rows[0]);
    await userEvent.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(rows[1]);
    await userEvent.keyboard('{ArrowUp}');
    expect(document.activeElement).toBe(rows[0]);
    expect(clicks).toEqual(['a']);
  });
});
