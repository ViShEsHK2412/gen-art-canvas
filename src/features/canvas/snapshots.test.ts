import { describe, expect, it } from 'vitest';
import type { Texture } from 'pixi.js';
import { createSnapshotRing, snapshotFit, snapshotLabel } from './snapshots';

const fake = () => {
  const t = { destroyed: false, destroy() { t.destroyed = true; } };
  return t;
};
const snap = (t: ReturnType<typeof fake>) => ({ texture: t as unknown as Texture, w: 10, h: 10, artboard: { width: 10, height: 10 }, takenAt: 0, layers: [] });

describe('snapshot ring', () => {
  it('keeps 8 and destroys the oldest texture on the ninth', () => {
    const ring = createSnapshotRing();
    const ts = Array.from({ length: 9 }, fake);
    ts.forEach(t => ring.add(snap(t)));
    expect(ring.list()).toHaveLength(8);
    expect(ts[0]!.destroyed).toBe(true);
    expect(ts.slice(1).every(t => !t.destroyed)).toBe(true);
    expect(ring.bytes()).toBe(8 * 400);
  });

  it('destroys on delete and on clear, and tells its listeners', () => {
    const ring = createSnapshotRing();
    const ts = [fake(), fake(), fake()];
    const ids = ts.map(t => ring.add(snap(t)).id);
    let calls = 0;
    ring.subscribe(() => calls++);
    ring.remove(ids[1]!);
    expect(ts[1]!.destroyed).toBe(true);
    ring.clear();
    expect(ts.every(t => t.destroyed)).toBe(true);
    expect(ring.list()).toHaveLength(0);
    expect(calls).toBe(2);
  });

  it('labels and fits', () => {
    const t = new Date(2026, 11, 12, 12, 4, 31).getTime();
    expect(snapshotLabel({ takenAt: t, layers: [{ id: 'a', seed: 4127, values: {} }] })).toBe('12:04:31 · seed 4127');
    expect(snapshotLabel({ takenAt: t, layers: [{ id: 'a', seed: 1, values: {} }, { id: 'b', seed: 2, values: {} }] })).toBe('12:04:31 · 2 layers');
    expect(snapshotFit({ artboard: { width: 1920, height: 1080 } }, { width: 1080, height: 1080 })).toEqual({ x: 0, y: 236.25, w: 1080, h: 607.5, same: false });
  });
});
