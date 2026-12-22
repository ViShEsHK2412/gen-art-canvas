// Cancellation (1.12): long work calls ctx.checkpoint(), which gives the thread back every 8 ms and
// stops the work when a newer request has arrived. Stage results already finished are kept.

export class Superseded extends Error {
  constructor() {
    super('A newer evaluation replaced this one.');
    this.name = 'Superseded';
  }
}

export const SLICE_MS = 8;

type Yield = () => Promise<void>;

/** scheduler.yield where the browser has it, otherwise a MessageChannel post (a task, not a 4 ms timer). */
export const yieldToThread: Yield = (() => {
  const s = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
  if (typeof s?.yield === 'function') return () => s.yield!();
  return () =>
    new Promise<void>(resolve => {
      const ch = new MessageChannel();
      ch.port1.onmessage = () => {
        ch.port1.close();
        resolve();
      };
      ch.port2.postMessage(0);
    });
})();

/**
 * A checkpoint for one evaluation: `stale()` says a newer one was asked for. Yields when the current
 * slice has run SLICE_MS, then throws Superseded if stale.
 */
export function createCheckpoint(stale: () => boolean, o: { now?: () => number; yieldTo?: Yield; sliceMs?: number } = {}): () => Promise<void> {
  const now = o.now ?? (() => performance.now());
  const yieldTo = o.yieldTo ?? yieldToThread;
  const slice = o.sliceMs ?? SLICE_MS;
  let since = now();
  return async () => {
    if (now() - since >= slice) {
      await yieldTo();
      since = now();
    }
    if (stale()) throw new Superseded();
  };
}
