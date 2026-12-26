import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { Button } from './button';
import { Dialog } from './dialog';
import { Splitter } from './splitter';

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

function Harness({ closes }: { closes: string[] }) {
  const [open, setOpen] = useState(true);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open
      </button>
      <Dialog
        open={open}
        title="Export"
        onClose={() => {
          closes.push('close');
          setOpen(false);
        }}
        footer={<Button onClick={() => setOpen(false)}>Cancel</Button>}
      >
        <label>
          Name <input />
        </label>
      </Dialog>
    </>
  );
}

describe('Dialog', () => {
  it('opens with focus on the first control of its body, not the close button', async () => {
    await mount(<Harness closes={[]} />);
    expect(document.activeElement?.tagName).toBe('INPUT');
  });

  it('reports each close once: by Escape, by the close button, and never when the parent closed it', async () => {
    const closes: string[] = [];
    await mount(<Harness closes={closes} />);
    await userEvent.keyboard('{Escape}');
    await wait(50);
    expect(closes).toEqual(['close']);
    await userEvent.click(document.querySelector<HTMLElement>('button')!);
    await userEvent.click(document.querySelector<HTMLElement>('[aria-label="Close dialog"]')!);
    await wait(50);
    expect(closes).toEqual(['close', 'close']);
    await userEvent.click(document.querySelector<HTMLElement>('button')!);
    await userEvent.click([...document.querySelectorAll<HTMLElement>('.dialog__footer button')][0]!);
    await wait(50);
    expect(closes).toEqual(['close', 'close']);
    expect(document.querySelector('dialog')!.open).toBe(false);
  });
});

describe('Splitter', () => {
  it('leaves the page selectable when it unmounts in the middle of a drag', async () => {
    await mount(<Splitter label="Resize layers panel" orientation="vertical" value={200} min={100} max={400} onChange={() => {}} onReset={() => {}} />);
    document.documentElement.dataset.resizing = 'vertical';
    await act(async () => root!.render(<></>));
    expect(document.documentElement.dataset.resizing).toBeUndefined();
  });
});
