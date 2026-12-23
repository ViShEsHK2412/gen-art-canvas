import { beforeEach, describe, expect, it } from 'vitest';
import { GestureMachine, resetClicks, type FrameScheduler, type GesturePoint, type GestureTool } from './gesture';
import { createModifierTracker, type ModifierKeys } from './modifiers-keys';

const NO: ModifierKeys = { shift: false, alt: false, ctrl: false };
const SHIFT: ModifierKeys = { shift: true, alt: false, ctrl: false };

/** Frames that run only when the test says so. */
function frames() {
  let queue: (() => void)[] = [];
  const s: FrameScheduler & { tick(): void } = {
    request: fn => queue.push(fn),
    cancel: h => {
      queue[h - 1] = () => {};
    },
    tick() {
      const q = queue;
      queue = [];
      for (const fn of q) fn();
    },
  };
  return s;
}

function tool() {
  const log: string[] = [];
  const t: GestureTool = {
    start: (p: GesturePoint) => log.push(`start ${p.x},${p.y}`),
    update: (p: GesturePoint, k: ModifierKeys) => log.push(`update ${p.x},${p.y}${k.shift ? ' shift' : ''}`),
    commit: () => log.push('commit'),
    cancel: () => log.push('cancel'),
    click: (_p: GesturePoint, _k: ModifierKeys, n: number) => log.push(`click ${n}`),
  };
  return { t, log };
}

describe('GestureMachine', () => {
  beforeEach(resetClicks);

  it('becomes a drag only past 4 px (6 on touch), starting from the press point', () => {
    const f = frames(), { t, log } = tool();
    const m = new GestureMachine(t, f);
    m.down({ x: 10, y: 10 }, NO);
    m.move({ x: 13, y: 10 }, NO);
    expect(m.state).toBe('pointing');
    m.move({ x: 14, y: 10 }, NO);
    expect(m.state).toBe('dragging');
    expect(log).toEqual(['start 10,10']);
    const touch = new GestureMachine(tool().t, f);
    touch.down({ x: 0, y: 0 }, NO, 'touch');
    touch.move({ x: 5, y: 0 }, NO);
    expect(touch.state).toBe('pointing');
  });

  it('updates once a frame with the latest point, and once more at release, then commits', () => {
    const f = frames(), { t, log } = tool();
    const m = new GestureMachine(t, f);
    m.down({ x: 0, y: 0 }, NO);
    for (let x = 5; x <= 50; x += 5) m.move({ x, y: 0 }, NO);
    f.tick();
    m.move({ x: 60, y: 0 }, NO);
    m.up({ x: 61, y: 0 }, NO);
    f.tick();
    expect(log).toEqual(['start 0,0', 'update 50,0', 'update 61,0', 'commit']);
    expect(m.state).toBe('done');
  });

  it('runs again at once when a modifier changes (S9)', () => {
    const f = frames(), { t, log } = tool();
    const m = new GestureMachine(t, f);
    m.down({ x: 0, y: 0 }, NO);
    m.move({ x: 20, y: 0 }, NO);
    m.keysChanged(SHIFT);
    expect(log).toEqual(['start 0,0', 'update 20,0 shift']);
  });

  it('a wobble under the slop is a click, and a second click soon after is a double-click', () => {
    let now = 0;
    const { t, log } = tool();
    const m1 = new GestureMachine(t, frames(), () => now);
    m1.down({ x: 0, y: 0 }, NO);
    m1.move({ x: 3, y: 0 }, NO);
    m1.up({ x: 3, y: 0 }, NO);
    now = 200;
    const m2 = new GestureMachine(t, frames(), () => now);
    m2.down({ x: 3, y: 0 }, NO);
    m2.up({ x: 3, y: 0 }, NO);
    expect(log).toEqual(['click 1', 'click 2']);
  });

  it('cancel goes back without a commit, and drops the waiting update', () => {
    const f = frames(), { t, log } = tool();
    const m = new GestureMachine(t, f);
    m.down({ x: 0, y: 0 }, NO);
    m.move({ x: 30, y: 0 }, NO);
    m.cancel();
    f.tick();
    m.up({ x: 30, y: 0 }, NO);
    expect(log).toEqual(['start 0,0', 'cancel']);
    expect(m.state).toBe('cancelled');
  });
});

describe('modifier tracker', () => {
  it('follows the keys themselves, and forgets them when the window loses focus', () => {
    const target = new EventTarget() as unknown as Window;
    const k = createModifierTracker(target);
    const seen: boolean[] = [];
    k.subscribe(x => seen.push(x.shift));
    const key = (type: string, code: string) => target.dispatchEvent(Object.assign(new Event(type), { code }));
    key('keydown', 'ShiftLeft');
    key('keydown', 'ShiftRight');
    key('keyup', 'ShiftLeft');
    expect(k.get().shift).toBe(true);
    key('keyup', 'ShiftRight');
    key('keydown', 'MetaLeft');
    expect(k.get()).toEqual({ shift: false, alt: false, ctrl: true });
    target.dispatchEvent(new Event('blur'));
    expect(k.get().ctrl).toBe(false);
    // Shift down, Shift up (only once both are up), Ctrl down, the blur.
    expect(seen).toEqual([true, false, false, false]);
    k.sync({ shiftKey: true, altKey: false, ctrlKey: false, metaKey: false });
    expect(k.get().shift).toBe(true);
    k.dispose();
  });
});
