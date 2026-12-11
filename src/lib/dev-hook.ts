/** True in development, and in the speed-test build (`vite build --mode perf`, VITE_TEST_HOOKS=1). */
export const TEST_HOOKS = import.meta.env.DEV || import.meta.env.VITE_TEST_HOOKS === '1';

/**
 * Test hooks on `window.__gac`. Playwright reads the running app through them (the composite, the
 * store, the transport). In a normal production build every call compiles to nothing.
 */
export function exposeForTests(name: string, value: unknown): void {
  if (!TEST_HOOKS) return;
  const w = window as unknown as { __gac?: Record<string, unknown> };
  (w.__gac ??= {})[name] = value;
}
