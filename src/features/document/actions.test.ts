import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Action } from '@/test/v1-reduce';
import { v1State } from '@/test/v1-arbitrary';
import { canonical, idsOf, keyIdsOf, randomStep, renameIds, renameKeys, seeded, shown, v1Store } from '@/test/v1-oracle';
import { isFoldOnly, mergeKeyOf, recipeFor } from './actions';
import { docView as toLegacy } from './views';
import { fromLegacy } from './migrate';
import { createDocumentStore, type StoreState } from './store';

/** The actions on a plain v2 store, as the app runs them. */
function nativeStore(initial: StoreState, clock: { now(): number }) {
  const store = createDocumentStore(initial, clock);
  return {
    store,
    dispatch(a: Action) {
      if (a.type === 'load') throw new Error('not an action');
      const recipe = recipeFor(store.getState(), a);
      if (recipe) store.apply(recipe, { mergeKey: mergeKeyOf(a), history: !isFoldOnly(a), label: a.type });
    },
    view: () => toLegacy(store.getState().doc, store.getState().session),
  };
}

/** As saved: JSON has no -0 (and Immer writes no change from -0 to 0). */
const plain = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

describe('document actions on v2', () => {
  it('give v1 states, saved documents and undo/redo availability, for random action sequences', { timeout: 300_000 }, () => {
    fc.assert(sameAsV1, { numRuns: Number(process.env.ACTION_RUNS ?? 150) });
  });

  // Found at the Phase 2 gate: clearing a node layer's animated graph puts back the graph of its first key.
  it('clears an animated graph back to its first key', { timeout: 60_000 }, () => {
    fc.assert(sameAsV1, { seed: 1124919073, path: '712', endOnFailure: true });
  });
});

const sameAsV1 = fc.property(v1State, fc.integer(), (start, seed) => {
  const r = seeded(seed);
  let t = 0;
  const clock = { now: () => t };
  const s0 = fromLegacy(start, 'Test');
  const initial = toLegacy(s0.doc, s0.session);
  const native = nativeStore(fromLegacy(initial, 'Test'), clock);
  const oracle = v1Store(initial, clock);
  const log: string[] = [];
  for (let i = 0; i < 60; i++) {
    const step = randomStep(oracle.state, r);
    log.push(step.kind === 'action' ? JSON.stringify(step.action).slice(0, 200) : step.kind);
    if (step.kind === 'tick') t += step.ms;
    else if (step.kind === 'undo') {
      oracle.undo();
      native.store.undo();
    } else if (step.kind === 'redo') {
      oracle.redo();
      native.store.redo();
    } else {
      const ids = new Set(idsOf(oracle.state));
      const nativeIds = new Set(idsOf(native.view()));
      const keys = new Set(keyIdsOf(oracle.state));
      const nativeKeys = new Set(keyIdsOf(native.view()));
      oracle.dispatch(step.action);
      native.dispatch(step.action);
      const fresh = idsOf(oracle.state).filter(x => !ids.has(x));
      const freshNative = idsOf(native.view()).filter(x => !nativeIds.has(x));
      oracle.state = renameIds(oracle.state, new Map(fresh.map((x, k) => [x, freshNative[k]!])));
      const freshKeys = keyIdsOf(oracle.state).filter(x => !keys.has(x));
      const freshNativeKeys = keyIdsOf(native.view()).filter(x => !nativeKeys.has(x));
      oracle.state = renameKeys(oracle.state, new Map(freshKeys.map((x, k) => [x, freshNativeKeys[k]!])));
    }
    const where = `after ${log.length} steps:\n${log.join('\n')}`;
    expect(plain(canonical(native.view())), where).toEqual(plain(canonical(shown(oracle.state))));
    // The saved document and session are what v1's reader makes of v1's state.
    const expected = fromLegacy(shown(oracle.state), 'Test');
    expect(plain(native.store.getState().doc), where).toEqual(plain(expected.doc));
    expect(plain(native.store.getState().session), where).toEqual(plain(expected.session));
    const h = native.store.getHistory();
    expect([h.canUndo, h.canRedo], where).toEqual([oracle.canUndo(), oracle.canRedo()]);
  }
});
