import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { Button } from './button';
import { Toolbar } from './toolbar';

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
const name = () => document.activeElement?.textContent;

describe('Toolbar', () => {
  it('is one tab stop: arrows, Home and End move inside, Tab comes back to the last one used', async () => {
    await mount(
      <>
        <Toolbar label="Project">
          <Button>One</Button>
          <Button>Two</Button>
          <Button>Three</Button>
        </Toolbar>
        <button type="button">After</button>
      </>,
    );
    await userEvent.tab();
    expect(name()).toBe('One');
    await userEvent.tab();
    expect(name()).toBe('After');
    await userEvent.tab({ shift: true });
    expect(name()).toBe('One');
    await userEvent.keyboard('{ArrowRight}');
    expect(name()).toBe('Two');
    await userEvent.keyboard('{End}');
    expect(name()).toBe('Three');
    await userEvent.keyboard('{Home}');
    expect(name()).toBe('One');
    await userEvent.keyboard('{ArrowLeft}');
    expect(name()).toBe('Three');
    await userEvent.tab();
    await userEvent.tab({ shift: true });
    expect(name()).toBe('Three');
  });
});
