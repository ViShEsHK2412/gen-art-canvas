/**
 * Test hooks on `window.__gac`, in development builds only. Playwright reads the running app through
 * them (the composite, the store, the transport). A production build compiles every call to nothing.
 */
export function exposeForTests(name: string, value: unknown): void {
  if (!import.meta.env.DEV) return;
  const w = window as unknown as { __gac?: Record<string, unknown> };
  (w.__gac ??= {})[name] = value;
}
