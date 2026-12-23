import { describe, expect, it } from 'vitest';
import { layerFromPreset } from '@/lib/document';
import { analyzeSketch } from '@/lib/params';
import { FPS } from '@/lib/sketch-types';
import { SketchHost } from './host';
import { guestUrl } from './host-pool';

/** A canvas sketch whose redraw after a setting change busy-waits `ms`, calling geo.working() or not. */
function slowRedraw(ms: number, beat: boolean) {
  const code = `export const params = { n: { value: 1, min: 1, max: 2 } };
export const size = [64, 64];
function draw({ ctx, width, height, params }) {
  if (params.n === 2) {
    // Date.now is the host's clock in a sketch; new Date() still reads the real one.
    let x = 0;
    const t0 = new Date().getTime();
    while (new Date().getTime() - t0 < ${ms}) { x += Math.sqrt(x + 1); ${beat ? 'geo.working();' : ''} }
  }
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);
}`;
  const a = analyzeSketch(code);
  if (!a.ok) throw new Error(a.problem.message);
  return { ...layerFromPreset({ id: 't', name: 'Slow', runtime: 'canvas', description: '', code }, [], 1), runnable: a.runnable };
}

/** Starts a host with a short watchdog, then redraws with n = 2: resolves 'drawn' or 'hung'. */
async function redrawWith(layer: ReturnType<typeof slowRedraw>, watchdogMs: number): Promise<'drawn' | 'hung'> {
  let done: ((r: 'drawn' | 'hung') => void) | null = null;
  let started = false;
  const host = new SketchHost({
    runtime: 'canvas',
    code: layer.runnable,
    params: () => ({ n: 1 }),
    seed: 1,
    libraryUrl: guestUrl(layer),
    frameMs: 1000 / FPS,
    watchdogMs,
    bootMs: 30_000,
    onFrame: () => {
      if (!started) return;
      done?.('drawn');
    },
  });
  try {
    await new Promise<void>((resolve, reject) => {
      const off = host.subscribeStatus(() => {
        const s = host.getStatus();
        if (s.kind === 'ready') resolve();
        if (s.kind === 'error' || s.kind === 'hung') reject(new Error(JSON.stringify(s)));
      });
      host.start();
      void off;
    });
    return await new Promise<'drawn' | 'hung'>(resolve => {
      done = resolve;
      host.subscribeStatus(() => host.getStatus().kind === 'hung' && resolve('hung'));
      started = true;
      host.redraw({ n: 2 });
    });
  } finally {
    host.dispose();
  }
}

describe('geo.working (a long draw is work, not a hang)', () => {
  it('a draw that takes three times the watchdog finishes when it calls geo.working()', { timeout: 30_000 }, async () => {
    expect(await redrawWith(slowRedraw(1500, true), 500)).toBe('drawn');
  });

  it('the same draw without it is still stopped', { timeout: 30_000 }, async () => {
    expect(await redrawWith(slowRedraw(1500, false), 500)).toBe('hung');
  });
});
