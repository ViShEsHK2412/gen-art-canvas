// Slice subscriptions (Phase 1, 1.5): a component reads only the part of the document it shows, and
// re-renders only when that part changes, compared with `isEqual`.
import { useSyncExternalStoreWithSelector } from 'use-sync-external-store/shim/with-selector';

export interface Source<S> {
  getState(): S;
  subscribe(fn: () => void): () => void;
}

/** The slice `select` picks from the store's state, kept while `isEqual` says it is the same. */
export function useDoc<S, T>(store: Source<S>, select: (s: S) => T, isEqual: (a: T, b: T) => boolean = Object.is): T {
  return useSyncExternalStoreWithSelector(store.subscribe, store.getState, store.getState, select, isEqual);
}

/** The same for any snapshot getter on a store (its history, say). */
export function useSlice<S, T>(subscribe: (fn: () => void) => () => void, get: () => S, select: (s: S) => T, isEqual: (a: T, b: T) => boolean = Object.is): T {
  return useSyncExternalStoreWithSelector(subscribe, get, get, select, isEqual);
}

/** Equal when both have the same keys and each value is the same (arrays: the same items in order). */
export function shallowEqual<T>(a: T, b: T): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  return ka.every(k => Object.hasOwn(b, k) && sameValue((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

/** One level deeper than identity for arrays: the same items in order. */
function sameValue(x: unknown, y: unknown): boolean {
  if (Object.is(x, y)) return true;
  return Array.isArray(x) && Array.isArray(y) && x.length === y.length && x.every((v, i) => Object.is(v, y[i]));
}
