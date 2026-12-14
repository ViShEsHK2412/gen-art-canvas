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
