/**
 * Runs `fn` when the browser is idle (requestIdleCallback), or after 1 s where that is missing.
 * Returns a function that cancels it.
 */
export function whenIdle(fn: () => void): () => void {
  if (typeof requestIdleCallback === 'function') {
    const id = requestIdleCallback(() => fn());
    return () => cancelIdleCallback(id);
  }
  const id = setTimeout(fn, 1000);
  return () => clearTimeout(id);
}

/**
 * Gives the browser a turn (input, paint) in the middle of a long main-thread loop: `scheduler.yield`
 * where there is one, otherwise a MessageChannel message (unlike setTimeout, never clamped to 4 ms).
 * Long loops call it at least every 8 ms; `yieldEvery` does the counting.
 */
export function yieldToMain(): Promise<void> {
  const s = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
  if (typeof s?.yield === 'function') return s.yield();
  return new Promise(resolve => {
    const c = new MessageChannel();
    c.port1.onmessage = () => {
      c.port1.close();
      resolve();
    };
    c.port2.postMessage(null);
  });
}

/** A check for long loops: resolves at once while under `ms` since the last yield, otherwise yields. */
export function yieldEvery(ms = 8, now: () => number = () => performance.now()): () => Promise<void> | undefined {
  let since = now();
  return () => {
    if (now() - since < ms) return undefined;
    return yieldToMain().then(() => {
      since = now();
    });
  };
}
