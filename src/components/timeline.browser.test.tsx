// The timeline's keyboard path (WCAG 2.1.1 and 2.5.7): a key moves in time with the arrow keys as
// well as by dragging, and the ruler counts time without float noise.
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import type { Track } from '@/lib/animation';
import { Timeline, type TimelineLayer } from './timeline';

let root: Root | null = null;
let host: HTMLElement | null = null;
afterEach(async () => {
  await act(async () => root?.unmount());
  host?.remove();
});

const layer: TimelineLayer = { id: 'a', name: 'Orbit', params: [] };
const track: Track = { layerId: 'a', param: '@x', keys: [{ id: 'k1', frame: 30, value: 0, ease: 'smooth' }] };

async function mount(moves: number[], duration = 120) {
  host = document.createElement('div');
  host.style.width = '900px';
  host.style.height = '300px';
  host.style.display = 'grid';
  document.body.append(host);
  root = createRoot(host);
  const noop = () => {};
  await act(async () =>
    root!.render(
      <Timeline
        layers={[layer]}
        tracks={[track]}
        frame={0}
        duration={duration}
        fps={60}
        loop
        ticks={null}
        onSeek={noop}
        onMoveKey={(_l, _p, _k, f) => moves.push(f)}
        onRemoveKey={noop}
        onKeyEase={noop}
        onDuration={noop}
        onLoop={noop}
        onSelectLayer={noop}
      />,
    ),
  );
}

describe('Timeline', () => {
  it('moves a focused key one frame with an arrow key, ten with Shift', async () => {
    const moves: number[] = [];
    await mount(moves);
    host!.querySelector<HTMLButtonElement>('button.key')!.focus();
    await userEvent.keyboard('{ArrowRight}');
    await userEvent.keyboard('{Shift>}{ArrowLeft}{/Shift}');
    expect(moves).toEqual([31, 20]);
  });

  it('marks the selected key as current, not as a pressed toggle', async () => {
    await mount([]);
    const key = host!.querySelector<HTMLButtonElement>('button.key')!;
    key.focus();
    await act(async () => {});
    expect(key.getAttribute('aria-current')).toBe('true');
    expect(key.hasAttribute('aria-pressed')).toBe(false);
  });

  it('labels the ruler in clean steps, never 0.30000000000000004', async () => {
    await mount([], 30); // half a second: the ruler steps by 0.1 s
    // The ruler's width arrives from a ResizeObserver, after the first render.
    await act(async () => new Promise(r => setTimeout(r, 100)));
    const labels = [...host!.querySelectorAll('.timeline__tick')].map(t => t.textContent);
    expect(labels.length).toBeGreaterThan(2);
    for (const l of labels) expect(l).toMatch(/^\d+(\.\d{1,2})? s$/);
  });
});
