import { describe, expect, it } from 'vitest';
import { grabAt, HANDLE_PX, HIT_PX, layoutHandles } from './handles';

// Frames are in screen px here (the machine maps the selection to the screen first).
const frame = (w: number, h: number, rotation = 0) => ({ cx: 500, cy: 500, w, h, rotation });

describe('select handles (S7)', () => {
  it('a corner grabs 4.5 px past its 8 px square, outward, and not beyond', () => {
    const l = layoutHandles(frame(200, 100), false, null);
    const edge = HANDLE_PX / 2 + HIT_PX; // 8.5 px from the corner
    expect(grabAt(l, 600 + edge, 550 + edge, false)).toMatchObject({ kind: 'resize', name: 'se' });
    // Just past the margin, diagonally outside: the rotate zone takes over, 10 px wide.
    expect(grabAt(l, 600 + edge + 0.6, 550 + edge + 0.6, false)).toMatchObject({ kind: 'rotate' });
    expect(grabAt(l, 600 + edge + 10, 550 + edge + 10, false)).toMatchObject({ kind: 'rotate' });
    expect(grabAt(l, 600 + edge + 10.5, 550 + edge + 10.5, false)).toBeNull();
  });

  it('inside the frame a handle takes only its square, so a small selection moves by its middle', () => {
    const l = layoutHandles(frame(14, 14), true, null);
    expect(grabAt(l, 500, 500, false)).toBeNull();
    expect(grabAt(l, 507 - 3, 507 - 3, false)).toMatchObject({ kind: 'resize', name: 'se' });
  });

  it('where squares overlap, the nearest wins', () => {
    const l = layoutHandles(frame(24, 24), false, null);
    // Outside the top edge, 5 px left of the middle handle and 7 px right of the corner.
    expect(grabAt(l, 495, 486, false)).toMatchObject({ name: 'n' });
    expect(grabAt(l, 491, 486, false)).toMatchObject({ name: 'nw' });
  });

  it('holds the same screen size on a turned frame', () => {
    const l = layoutHandles(frame(200, 100, 90), false, null);
    // Turned 90°, the "se" corner sits at (450, 600) on screen.
    const s = l.squares.find(q => q.name === 'se')!;
    expect(grabAt(l, s.x - 8, s.y + 8, false)).toMatchObject({ kind: 'resize', name: 'se' });
  });

  it('thins out on tiny selections: corners from 12 px, sides from 20 px, none below', () => {
    const names = (w: number, h: number) => layoutHandles(frame(w, h), false, null).squares.map(q => q.name).sort();
    expect(names(40, 40)).toHaveLength(8);
    expect(names(16, 40)).toEqual(['ne', 'nw', 'se', 'sw']);
    expect(names(10, 40)).toEqual([]);
  });
});
