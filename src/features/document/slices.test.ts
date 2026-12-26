import { describe, expect, it } from 'vitest';
import { layerFromPreset, type DocumentState } from '@/lib/document';
import { yieldEvery } from '@/lib/idle';
import { PRESETS } from '@/lib/presets';
import { NODE_PRESET } from '@/nodes/node-layer';
import { createFrameDispatch } from './frame-dispatch';
import { createShells, selectedSlice } from './slices';
import { shallowEqual } from './use-doc';

describe('frame dispatch', () => {
  const fakeFrames = () => {
    const queue = new Map<number, () => void>();
    let next = 1;
    return {
      raf: (fn: () => void) => (queue.set(next, fn), next++),
      caf: (id: number) => void queue.delete(id),
      tick: () => {
        const fns = [...queue.values()];
        queue.clear();
        for (const fn of fns) fn();
      },
      get waiting() {
        return queue.size;
      },
    };
  };

  it('runs only the latest change per key, once, on the next frame', () => {
    const f = fakeFrames();
    const d = createFrameDispatch(f.raf, f.caf);
    const ran: string[] = [];
    for (let i = 0; i < 5; i++) d.schedule('a', () => ran.push(`a${i}`));
    d.schedule('b', () => ran.push('b'));
    expect(ran).toEqual([]);
    expect(f.waiting).toBe(1); // one frame request for everything
    f.tick();
    expect(ran).toEqual(['a4', 'b']);
    f.tick();
    expect(ran).toEqual(['a4', 'b']);
  });

  it('flush runs what waits now and drops the frame request; cancel drops it all', () => {
    const f = fakeFrames();
    const d = createFrameDispatch(f.raf, f.caf);
    const ran: string[] = [];
    d.schedule('a', () => ran.push('a'));
    d.flush();
    expect(ran).toEqual(['a']);
    expect(f.waiting).toBe(0);
    d.schedule('b', () => ran.push('b'));
    d.cancel();
    f.tick();
    expect(ran).toEqual(['a']);
    expect(d.pending).toBe(0);
  });
});

describe('layer shells', () => {
  const doc = (): DocumentState & { selection: string[] } => {
    const a = layerFromPreset(PRESETS.find(p => p.runtime === 'canvas')!, [], 1);
    const b = layerFromPreset(NODE_PRESET, [a], 2);
    return { layers: [a, b], groups: [], selectedId: a.id, selection: [a.id], artboard: 'auto', tracks: [], duration: 600, loop: true };
  };

  it('keep their identity while only values, code or draft change', () => {
    const shells = createShells();
    const d = doc();
    const first = shells(d.layers);
    const a = d.layers[0]!;
    const scrubbed = [{ ...a, values: { ...a.values, x: 1 }, draft: `${a.draft}\n`, code: `${a.code} `, transform: { ...a.transform } }, d.layers[1]!];
    const second = shells(scrubbed);
    expect(second[0]).toBe(first[0]);
    expect(second[1]).toBe(first[1]);
    expect(shallowEqual(first, second)).toBe(true);
    expect(first[1]!.node).toBe(true);
    expect('values' in first[0]!).toBe(false);
  });

  it('change when a field rows or pictures show changes', () => {
    const shells = createShells();
    const d = doc();
    const first = shells(d.layers);
    const second = shells([{ ...d.layers[0]!, name: 'Renamed' }, d.layers[1]!]);
    expect(second[0]).not.toBe(first[0]);
    expect(second[0]!.name).toBe('Renamed');
    expect(second[1]).toBe(first[1]);
  });

  it('the selected slice is equal across changes to other layers', () => {
    const d = doc();
    const one = selectedSlice(d);
    const b = d.layers[1]!;
    const two = selectedSlice({ ...d, layers: [d.layers[0]!, { ...b, values: { ...b.values, other: 1 } }], tracks: [] });
    expect(shallowEqual(one, two)).toBe(true);
    expect(one.layer).toBe(d.layers[0]);
    expect(one.canMask).toBe(false);
  });
});

describe('shallowEqual', () => {
  it('compares values one level down, arrays item by item', () => {
    const o = {};
    expect(shallowEqual({ a: 1, b: [o, 2] }, { a: 1, b: [o, 2] })).toBe(true);
    expect(shallowEqual({ a: 1, b: [{}] }, { a: 1, b: [{}] })).toBe(false);
    expect(shallowEqual({ a: 1 }, { a: 1, b: undefined })).toBe(false);
    expect(shallowEqual([1, 2], [1, 2])).toBe(true);
    expect(shallowEqual(null, {})).toBe(false);
  });
});

describe('yieldEvery', () => {
  it('yields only once the budget since the last yield is used', async () => {
    let t = 0;
    const check = yieldEvery(8, () => t);
    t = 5;
    expect(check()).toBeUndefined();
    t = 9;
    const p = check();
    expect(p).toBeInstanceOf(Promise);
    await p;
    t = 12;
    expect(check()).toBeUndefined();
  });
});
