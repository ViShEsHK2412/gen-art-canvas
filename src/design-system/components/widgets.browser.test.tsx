import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import type { Stop } from '../gradient';
import { AngleDial } from './angle-dial';
import { ColorField } from './color-field';
import { GradientBar } from './gradient-bar';
import { XYPad } from './xy-pad';

let root: Root | null = null;
let host: HTMLElement | null = null;
async function mount(node: React.ReactNode) {
  host = document.createElement('div');
  host.style.width = '300px';
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(node));
}
afterEach(async () => {
  await act(async () => root?.unmount());
  host?.remove();
});
const wait = (ms: number) => act(async () => new Promise(r => setTimeout(r, ms)));

/** A pointer event at a point, as a mouse with its button held (except on release). */
const fire = (el: Element, type: string, x: number, y: number, shiftKey = false) =>
  act(async () => {
    el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, pointerType: 'mouse', button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: x, clientY: y, shiftKey }));
  });
const centre = (el: Element) => {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, r };
};

// Colours as data, not styling.
const BLACK = '#000000';
const WHITE = '#ffffff';
const RED = '#ff0000';

function Gradient({ start, seen }: { start: Stop[]; seen: Stop[][] }) {
  const [stops, setStops] = useState(start);
  return <GradientBar label="Fill" stops={stops} onChange={s => (seen.push(s), setStops(s))} />;
}

describe('GradientBar', () => {
  it('adds a stop where the bar is clicked, with the colour already there', async () => {
    const seen: Stop[][] = [];
    await mount(<Gradient start={[{ offset: 0, color: BLACK }, { offset: 1, color: WHITE }]} seen={seen} />);
    const track = document.querySelector('.gradient-bar__track')!;
    const { y, r } = centre(track);
    await fire(track, 'pointerdown', r.left + r.width / 2, y);
    expect(seen.at(-1)!.length).toBe(3);
    expect(seen.at(-1)![2]!.offset).toBeCloseTo(0.5, 1);
    expect(seen.at(-1)![2]!.color).toMatch(/^#(7f7f7f|808080)$/);
    expect(document.querySelectorAll('[role="slider"][aria-label^="Stop"]').length).toBe(3);
  });

  it('removes a stop dragged more than 24 px off the bar, but never one of the last two', async () => {
    const seen: Stop[][] = [];
    await mount(<Gradient start={[{ offset: 0, color: BLACK }, { offset: 0.5, color: RED }, { offset: 1, color: WHITE }]} seen={seen} />);
    const drop = async (index: number) => {
      const stop = document.querySelectorAll('.gradient-bar__stop')[index]!;
      const { x, y } = centre(stop);
      await fire(stop, 'pointerdown', x, y);
      await fire(stop, 'pointermove', x, y + 60);
      expect(stop.hasAttribute('data-removing')).toBe(document.querySelectorAll('.gradient-bar__stop').length > 2);
      await fire(stop, 'pointerup', x, y + 60);
    };
    await drop(1);
    expect(document.querySelectorAll('.gradient-bar__stop').length).toBe(2);
    expect(seen.at(-1)!.map(s => s.color)).toEqual([BLACK, WHITE]);
    await drop(0);
    expect(document.querySelectorAll('.gradient-bar__stop').length).toBe(2);
    expect(document.querySelector<HTMLButtonElement>('button[aria-label="A gradient keeps at least two stops"]')!.disabled).toBe(true);
  });

  it('moves a stop with the arrows and removes it with Delete', async () => {
    const seen: Stop[][] = [];
    await mount(<Gradient start={[{ offset: 0, color: BLACK }, { offset: 0.5, color: RED }, { offset: 1, color: WHITE }]} seen={seen} />);
    const stop = document.querySelectorAll<HTMLElement>('.gradient-bar__stop')[1]!;
    stop.focus();
    await userEvent.keyboard('{Shift>}{ArrowRight}{/Shift}{ArrowLeft}');
    expect(seen.at(-1)![1]!.offset).toBeCloseTo(0.59, 5);
    await userEvent.keyboard('{Delete}');
    expect(seen.at(-1)!.length).toBe(2);
  });
});

function Dial({ seen }: { seen: number[] }) {
  const [v, setV] = useState(0);
  return <AngleDial label="Rotation" value={v} onChange={n => (seen.push(n), setV(n))} />;
}

describe('AngleDial', () => {
  it('points at the pointer, keeps counting past a full turn, and Shift snaps to 15°', async () => {
    const seen: number[] = [];
    await mount(<Dial seen={seen} />);
    const face = document.querySelector('.angle-dial__face')!;
    const { x, y } = centre(face);
    const at = (deg: number, r = 40) => [x + r * Math.cos((deg * Math.PI) / 180), y + r * Math.sin((deg * Math.PI) / 180)] as const;
    await fire(face, 'pointerdown', ...at(10));
    expect(seen.at(-1)).toBeCloseTo(10, 0);
    for (const d of [100, 190, 280, 370]) await fire(face, 'pointermove', ...at(d));
    expect(seen.at(-1)).toBeCloseTo(370, 0);
    // 370 + 27 = 397°, and the nearest multiple of 15 is 390.
    await fire(face, 'pointermove', ...at(37), true);
    expect(seen.at(-1)).toBe(390);
    await fire(face, 'pointerup', ...at(37));
  });

  it('turns 1° per arrow and 15° with Shift', async () => {
    const seen: number[] = [];
    await mount(<Dial seen={seen} />);
    document.querySelector<HTMLElement>('.angle-dial__face')!.focus();
    await userEvent.keyboard('{ArrowRight}{Shift>}{ArrowLeft}{/Shift}');
    expect(seen).toEqual([1, -14]);
  });
});

function Pad({ seen }: { seen: [number, number][] }) {
  const [v, setV] = useState<[number, number]>([0.5, 0.5]);
  return <XYPad label="Pivot" value={v} x={[0, 1]} y={[0, 1]} step={0.01} onChange={n => (seen.push(n), setV(n))} />;
}

describe('XYPad', () => {
  it('follows the pointer, Shift locks to the axis moved most, and arrows step', async () => {
    const seen: [number, number][] = [];
    await mount(<Pad seen={seen} />);
    const area = document.querySelector<HTMLElement>('.xy-pad__area')!;
    // Browser tests load no stylesheet, so the pad gets its square size here.
    area.style.width = area.style.height = '72px';
    const { r } = centre(area);
    await fire(area, 'pointerdown', r.left + r.width * 0.25, r.top + r.height * 0.75);
    expect(seen.at(-1)).toEqual([0.25, 0.75]);
    await fire(area, 'pointermove', r.left + r.width * 0.9, r.top + r.height * 0.8, true);
    expect(seen.at(-1)).toEqual([0.9, 0.5]);
    await fire(area, 'pointerup', r.left + r.width * 0.9, r.top + r.height * 0.8);
    area.focus();
    await userEvent.keyboard('{ArrowUp}');
    expect(seen.at(-1)).toEqual([0.9, 0.49]);
  });
});

function Colour({ seen }: { seen: string[] }) {
  const [v, setV] = useState(RED);
  return <ColorField label="Ink" value={v} onChange={c => (seen.push(c), setV(c))} />;
}

describe('ColorField picker', () => {
  it('opens from the swatch and takes any CSS colour typed as OKLCH text', async () => {
    const seen: string[] = [];
    await mount(<Colour seen={seen} />);
    await userEvent.click(document.querySelector('.color-field__swatch')!);
    await wait(100);
    const text = document.querySelector<HTMLInputElement>('input[aria-label="Ink as OKLCH or any CSS colour"]')!;
    expect(text.value).toBe('oklch(0.628 0.258 29.2)');
    expect(document.querySelectorAll('.react-colorful [role="slider"]').length).toBe(3);
    await userEvent.clear(text);
    await userEvent.type(text, 'oklch(1 0 0 / 0.5){Enter}');
    expect(seen).toEqual(['#ffffff80']);
  });
});
