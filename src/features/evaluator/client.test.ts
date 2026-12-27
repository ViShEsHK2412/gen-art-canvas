import { describe, expect, it, vi } from 'vitest';
import { feedPatches, FINAL_AFTER_MS, Mailbox, type Ask } from './client';
import type { EvalRequest, EvalResult } from './protocol';

const ask = (frame = 0): Ask => ({ docVersion: 0, frame, view: { rect: { x: 0, y: 0, w: 100, h: 100 }, zoom: 1, dpr: 1, density: 1 }, live: [], previews: [] });

const answer = (r: EvalRequest, close = vi.fn()): EvalResult => ({
  gen: r.gen,
  docVersion: r.docVersion,
  frame: r.frame,
  runs: [{ key: 'a', below: 'a', above: 'a', rect: r.view.rect, scale: 1, bitmap: { close, width: 1, height: 1 } as unknown as ImageBitmap }],
  live: [],
  bounds: new Float32Array(0),
  order: [],
  culled: 0,
  timed: [],
  timings: new Float32Array(0),
  errors: {},
});

/** A worker whose evaluations take `ms` of fake time. */
function fakeApi(ms: number) {
  const evaluated: EvalRequest[] = [];
  const superseded: number[] = [];
  const closes: ReturnType<typeof vi.fn>[] = [];
  return {
    evaluated,
    superseded,
    closes,
    api: {
      evaluate: (r: EvalRequest) =>
        new Promise<EvalResult>(resolve => {
          evaluated.push(r);
          const close = vi.fn();
          closes.push(close);
          setTimeout(() => resolve(answer(r, close)), ms);
        }),
      supersede: (gen: number) => void superseded.push(gen),
    },
  };
}

const timers = { set: (fn: () => void, ms: number) => setTimeout(fn, ms) as unknown as number, clear: (id: number) => clearTimeout(id) };

describe('the latest-wins mailbox', () => {
  it('100 requests in 50 ms give at most 2 evaluations, and only the latest answer is applied', async () => {
    vi.useFakeTimers();
    const w = fakeApi(80);
    const applied: EvalResult[] = [];
    const box = new Mailbox(w.api, r => applied.push(r), timers);
    for (let i = 0; i < 100; i++) {
      box.request(ask(i));
      await vi.advanceTimersByTimeAsync(0.5);
    }
    await vi.advanceTimersByTimeAsync(500);
    expect(w.evaluated.length).toBeLessThanOrEqual(2);
    expect(applied).toHaveLength(1);
    expect(applied[0]!.frame).toBe(99);
    expect(applied[0]!.gen).toBe(box.latest);
    // The first answer was stale: dropped, its bitmap closed.
    expect(w.closes[0]).toHaveBeenCalledOnce();
    // A newer request tells the worker at once.
    expect(w.superseded.length).toBe(99);
    vi.useRealTimers();
  });

  it('drafts go at half density; one final request follows 150 ms after the last change', async () => {
    vi.useFakeTimers();
    const w = fakeApi(1);
    const applied: EvalResult[] = [];
    const box = new Mailbox(w.api, r => applied.push(r), timers);
    for (let i = 0; i < 5; i++) {
      box.request(ask(i), { draft: true });
      await vi.advanceTimersByTimeAsync(20);
    }
    expect(w.evaluated.every(r => r.quality === 'draft' && r.view.density === 0.5)).toBe(true);
    await vi.advanceTimersByTimeAsync(FINAL_AFTER_MS + 10);
    const last = w.evaluated.at(-1)!;
    expect(last.quality).toBe('final');
    expect(last.view.density).toBe(1);
    expect(last.frame).toBe(4);
    expect(w.evaluated.filter(r => r.quality === 'final')).toHaveLength(1);
    expect(applied.at(-1)!.gen).toBe(last.gen);
    vi.useRealTimers();
  });

  it('a drag (same frame and view, new document) lets the answer in flight land, then asks again', async () => {
    vi.useFakeTimers();
    const w = fakeApi(80);
    const applied: EvalResult[] = [];
    const box = new Mailbox(w.api, r => applied.push(r), timers);
    for (let i = 0; i < 20; i++) {
      box.request(ask(3));
      await vi.advanceTimersByTimeAsync(16);
    }
    await vi.advanceTimersByTimeAsync(500);
    expect(w.superseded).toHaveLength(0);
    // Answers land during the drag (every 80 ms), and the last one is for the newest request.
    expect(applied.length).toBeGreaterThanOrEqual(4);
    expect(applied.at(-1)!.gen).toBe(box.latest);
    vi.useRealTimers();
  });

  it('a superseded answer is dropped', async () => {
    const r = ask();
    const close = vi.fn();
    const applied: EvalResult[] = [];
    const box = new Mailbox({ evaluate: async q => ({ ...answer(q, close), superseded: true }), supersede: () => {} }, x => applied.push(x), timers);
    box.request(r);
    await new Promise(res => setTimeout(res, 5));
    expect(applied).toHaveLength(0);
    expect(close).toHaveBeenCalledOnce();
  });
});

describe('the patch feed', () => {
  it('sends the store’s patch events once per frame, in order', () => {
    let listener: ((e: { docVersion: number; patches: [] }) => void) | null = null;
    const frames: (() => void)[] = [];
    const sent: unknown[][] = [];
    const feed = feedPatches({ onPatches: fn => ((listener = fn as typeof listener), () => {}) }, e => sent.push(e), fn => frames.push(fn));
    for (let v = 1; v <= 3; v++) listener!({ docVersion: v, patches: [] });
    expect(frames).toHaveLength(1);
    frames[0]!();
    expect(sent).toEqual([[{ docVersion: 1, patches: [] }, { docVersion: 2, patches: [] }, { docVersion: 3, patches: [] }]]);
    // A flush before an evaluation sends what waits at once; the frame then has nothing left.
    listener!({ docVersion: 4, patches: [] });
    feed.flush();
    frames[1]!();
    expect(sent).toEqual([expect.any(Array), [{ docVersion: 4, patches: [] }]]);
  });
});
