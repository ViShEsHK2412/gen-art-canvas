import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { NumberField } from './number-field';
import { ParamSlider } from './param-slider';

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

function Number({ start, step, changes }: { start: number; step: number; changes: number[] }) {
  const [v, setV] = useState(start);
  return (
    <>
      <NumberField label="X" letter="X" value={v} step={step} onChange={n => (changes.push(n), setV(n))} />
      <button type="button">after</button>
    </>
  );
}

describe('NumberField', () => {
  it('keeps a value of 10,000 or more when focused and left', async () => {
    const changes: number[] = [];
    await mount(<Number start={12345} step={1} changes={changes} />);
    const input = document.querySelector<HTMLInputElement>('[role="spinbutton"]')!;
    await userEvent.click(input);
    expect(input.value).toBe('12345');
    await userEvent.keyboard('{Enter}');
    expect(changes).toEqual([]);
    expect(input.getAttribute('aria-valuenow')).toBe('12345');
  });

  it('commits nothing when tabbed through without typing, even if the value is between steps', async () => {
    const changes: number[] = [];
    await mount(<Number start={3.14} step={1} changes={changes} />);
    const input = document.querySelector<HTMLInputElement>('[role="spinbutton"]')!;
    input.focus();
    await userEvent.tab();
    expect(changes).toEqual([]);
  });

  it('commits typed text on Enter and ignores text it cannot read', async () => {
    const changes: number[] = [];
    await mount(<Number start={5} step={1} changes={changes} />);
    const input = document.querySelector<HTMLInputElement>('[role="spinbutton"]')!;
    await userEvent.click(input);
    await userEvent.clear(input);
    await userEvent.type(input, '42{Enter}');
    expect(changes).toEqual([42]);
    await userEvent.click(input);
    await userEvent.clear(input);
    await userEvent.type(input, 'abc');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    await userEvent.keyboard('{Enter}');
    expect(changes).toEqual([42]);
  });

  it('works out typed maths, and keeps a half-typed sum from showing as an error', async () => {
    const changes: number[] = [];
    await mount(<Number start={5} step={1} changes={changes} />);
    const input = document.querySelector<HTMLInputElement>('[role="spinbutton"]')!;
    await userEvent.click(input);
    await userEvent.clear(input);
    await userEvent.type(input, '120+');
    expect(input.getAttribute('aria-invalid')).toBeNull();
    await userEvent.type(input, '40{Enter}');
    await userEvent.click(input);
    await userEvent.clear(input);
    await userEvent.type(input, '2*(3+4){Enter}');
    expect(changes).toEqual([160, 14]);
  });

  it('scrubs one step per pixel: a 200 px drag is 200 steps, Shift is ten, Escape puts it back', async () => {
    const changes: number[] = [];
    await mount(<Number start={0} step={1} changes={changes} />);
    const handle = document.querySelector<HTMLElement>('.number__scrub')!;
    const input = document.querySelector<HTMLInputElement>('[role="spinbutton"]')!;
    // Each event carries both its position and its movement: the field reads movement while the pointer is locked.
    let last = 0;
    const at = (type: string, x: number, shiftKey = false) =>
      act(async () => {
        const movementX = type === 'pointerdown' ? 0 : x - last;
        last = x;
        handle.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, pointerType: 'mouse', button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: x, clientY: 10, movementX, shiftKey }));
      });
    await at('pointerdown', 100);
    for (let x = 110; x <= 300; x += 10) await at('pointermove', x);
    expect(changes.at(-1)).toBe(200);
    // The text is written straight away, without waiting for a render.
    expect(input.value).toBe('200');
    await at('pointermove', 302, true);
    expect(changes.at(-1)).toBe(220);
    await userEvent.keyboard('{Escape}');
    expect(changes.at(-1)).toBe(0);
    await at('pointerup', 302);
  });
});

function Slider({ changes }: { changes: number[] }) {
  const [v, setV] = useState(15000);
  return <ParamSlider label="Count" value={v} min={0} max={20000} step={1} onChange={n => (changes.push(n), setV(n))} />;
}

describe('ParamSlider', () => {
  it('types a large value without losing it, and focus comes back to the slider', async () => {
    const changes: number[] = [];
    await mount(<Slider changes={changes} />);
    const slider = document.querySelector<HTMLElement>('[role="slider"]')!;
    slider.focus();
    await userEvent.keyboard('{Enter}');
    const input = document.querySelector<HTMLInputElement>('input')!;
    expect(input.value).toBe('15000');
    await userEvent.keyboard('{Enter}');
    expect(changes).toEqual([]);
    expect(document.activeElement?.getAttribute('role')).toBe('slider');
  });

  it('reads a typed percentage as a share of its maximum', async () => {
    const changes: number[] = [];
    await mount(<Slider changes={changes} />);
    const slider = document.querySelector<HTMLElement>('[role="slider"]')!;
    slider.focus();
    await userEvent.keyboard('{Enter}');
    const input = document.querySelector<HTMLInputElement>('input')!;
    await userEvent.clear(input);
    await userEvent.type(input, '50%{Enter}');
    expect(changes).toEqual([10000]);
  });
});
