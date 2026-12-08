import { useCallback, useInsertionEffect, useRef } from 'react';

/**
 * A function whose identity never changes but always calls the latest `fn`, so a memoized panel
 * does not re-render just because the editor made a new inline handler on its last render.
 * Only for event handlers: calling it during render reads the previous render's `fn`.
 */
export function useStableCallback<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  const ref = useRef(fn);
  useInsertionEffect(() => {
    ref.current = fn;
  });
  return useCallback((...args: A) => ref.current(...args), []);
}
