import type { HostToWorker } from './protocol';

/**
 * Spare sketch workers, started ahead of time with their guest library already loaded, so a restart
 * (a re-run, a seek back, a loop, a parameter replay) does not wait for a worker to start and p5 to
 * load: about 25 ms instead of 200. One spare per library; taking it starts the next one when idle.
 *
 * Only for the preview, at density 1: p5 reads devicePixelRatio when it loads, so a worker for an
 * export at 2× or 4× must load p5 after init sets it.
 */
const spares = new Map<string, Worker>();
const pending = new Set<string>();

function create(libraryUrl: string, preload: boolean): Worker {
  const w = new Worker(new URL('./sketch.worker.ts', import.meta.url), { type: 'classic', name: 'sketch' });
  if (preload && libraryUrl) w.postMessage({ type: 'preload', libraryUrl } satisfies HostToWorker);
  return w;
}

const whenIdle = (fn: () => void) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(fn, { timeout: 500 }) : setTimeout(fn, 50));

function refill(libraryUrl: string) {
  if (spares.has(libraryUrl) || pending.has(libraryUrl)) return;
  pending.add(libraryUrl);
  // Not at once: the worker that was just taken is booting, and should get the CPU first.
  whenIdle(() => {
    pending.delete(libraryUrl);
    if (!spares.has(libraryUrl)) spares.set(libraryUrl, create(libraryUrl, true));
  });
}

/** A worker for this library ('' for the canvas runtime): a warm spare when `spare` is set and one is ready. */
export function takeWorker(libraryUrl: string, spare: boolean): Worker {
  if (!spare) return create(libraryUrl, false);
  const w = spares.get(libraryUrl);
  spares.delete(libraryUrl);
  refill(libraryUrl);
  return w ?? create(libraryUrl, true);
}

