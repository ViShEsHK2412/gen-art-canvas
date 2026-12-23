import fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import { createAppStore } from '@/features/document/app-store';
import { fromLegacy } from '@/features/document/migrate';
import { emptyDocument } from '@/lib/document';
import { createCamera, fit, MAX_K, MIN_K, nextPreset, PRESETS_PCT, toScreen, toWorld, zoomAt } from './camera';
import { readView, writeView } from './view-store';

const cam = fc.record({ x: fc.double({ min: -1e5, max: 1e5, noNaN: true }), y: fc.double({ min: -1e5, max: 1e5, noNaN: true }), k: fc.double({ min: MIN_K, max: MAX_K, noNaN: true }) });

describe('zoomAt', () => {
  it('keeps the point under the cursor fixed for any zoom in range', () => {
    fc.assert(
      fc.property(cam, fc.double({ min: MIN_K, max: MAX_K, noNaN: true }), fc.double({ min: 0, max: 4000, noNaN: true }), fc.double({ min: 0, max: 3000, noNaN: true }), (t, k2, px, py) => {
        const before = toWorld(t, px, py);
        const after = toWorld(zoomAt(t, k2, px, py), px, py);
        // Relative to the world scale, so huge offsets at tiny zooms are judged fairly.
        const tol = 1e-9 * Math.max(1, Math.abs(before[0]), Math.abs(before[1]));
        return Math.abs(after[0] - before[0]) <= tol && Math.abs(after[1] - before[1]) <= tol;
      }),
    );
  });

  it('round-trips toWorld and toScreen', () => {
    const t = { x: 13, y: -7, k: 2.5 };
    const [wx, wy] = toWorld(t, 100, 200);
    const [sx, sy] = toScreen(t, wx, wy);
    expect(sx).toBeCloseTo(100, 9);
    expect(sy).toBeCloseTo(200, 9);
  });
});

describe('nextPreset', () => {
  it('steps through the presets and clamps at 1% and 6400%', () => {
    expect(nextPreset(1, 1)).toBe(1.5);
    expect(nextPreset(1, -1)).toBeCloseTo(0.667, 9);
    expect(nextPreset(64, 1)).toBe(64);
    expect(nextPreset(0.01, -1)).toBe(0.01);
    expect(nextPreset(0.9, 1)).toBe(1);
  });

  it('is monotonic', () => {
    fc.assert(
      fc.property(fc.double({ min: MIN_K, max: MAX_K, noNaN: true }), k => nextPreset(k, 1) >= k && nextPreset(k, -1) <= k),
    );
  });

  it('walks every preset from 1% to 6400%', () => {
    const seen = [0.01];
    while (seen.at(-1)! < 64) seen.push(nextPreset(seen.at(-1)!, 1));
    expect(seen.map(k => Math.round(k * 10000) / 100)).toEqual([...PRESETS_PCT]);
  });
});

describe('fit', () => {
  it('centres the rect with the padding', () => {
    const t = fit({ x: 0, y: 0, width: 1000, height: 500 }, { width: 1200, height: 800 }, 100);
    expect(t.k).toBe(1);
    expect(toScreen(t, 500, 250)).toEqual([600, 400]);
  });
});

describe('view-store', () => {
  const memory = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  };

  it('round-trips a camera per project', () => {
    const s = memory();
    writeView('A', { camera: { x: 1, y: 2, k: 3 } }, s);
    writeView('B', { camera: { x: 4, y: 5, k: 6 } }, s);
    expect(readView('A', s).camera).toEqual({ x: 1, y: 2, k: 3 });
    expect(readView('B', s).camera).toEqual({ x: 4, y: 5, k: 6 });
  });

  it('drops a corrupt camera (the canvas then fits) and survives broken JSON', () => {
    const s = memory();
    s.setItem('gen-art-canvas.view.v1', JSON.stringify({ A: { camera: { x: 'nope', y: 0, k: 1 }, at: 1 } }));
    expect(readView('A', s).camera).toBeUndefined();
    s.setItem('gen-art-canvas.view.v1', '{not json');
    expect(readView('A', s)).toEqual({});
  });

  it('keeps the 50 most recent projects', () => {
    const s = memory();
    for (let i = 0; i < 60; i++) writeView(`P${i}`, { camera: { x: i, y: 0, k: 1 } }, s);
    expect(Object.keys(JSON.parse(s.getItem('gen-art-canvas.view.v1')!) as object)).toHaveLength(50);
  });
});

describe('the camera and the document (V9)', () => {
  it('moving the camera never changes the document or its undo history', async () => {
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => setTimeout(() => cb(performance.now()), 0));
    const store = createAppStore(fromLegacy(emptyDocument(), ''));
    const before = { state: store.getState(), history: store.getHistory() };
    let notified = 0;
    store.subscribe(() => notified++);
    const camera = createCamera();
    const seen: number[] = [];
    camera.subscribe(t => seen.push(t.k));
    for (let i = 1; i <= 20; i++) camera.set({ x: i, y: -i, k: i / 10 });
    await new Promise(r => setTimeout(r, 10));
    expect(store.getState()).toBe(before.state);
    expect(store.getHistory()).toBe(before.history);
    expect(notified).toBe(0);
    // Twenty moves in one frame reach listeners once, with the latest camera.
    expect(seen).toEqual([2]);
    vi.unstubAllGlobals();
  });
});
