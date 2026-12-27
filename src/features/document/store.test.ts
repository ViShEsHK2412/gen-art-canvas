import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { documentV2 } from '@/test/document-arbitrary';
import { MAX_ENTRIES } from './history';
import { addObject, moveKey, moveObject, removeKey, removeObject, select, setCollapsed, setDocument, setKey, setObject, setParamValue } from './ops';
import { paramsOf } from './paths';
import { createDocumentStore, type DocumentStore, type PatchEvent, type Recipe, type StoreState } from './store';
import type { DocumentV2, GroupObject, Param, SketchObject } from './types';

const fixed = (value: number): Param<number> => ({ value, main: { kind: 'fixed' }, extras: [] });
const sketch = (id: string): SketchObject => ({
  id,
  name: id,
  kind: 'sketch',
  visible: true,
  computed: true,
  locked: false,
  opacity: fixed(1),
  blend: 'normal',
  transform: { x: fixed(0), y: fixed(0), scale: fixed(1), rotation: fixed(0), scaleX: fixed(1), scaleY: fixed(1), anchorX: 0.5, anchorY: 0.5 },
  mask: 'off',
  seed: 1,
  modifiers: [],
  runtime: 'canvas',
  p5: '2',
  libraries: [],
  code: '',
  params: { n: fixed(5) },
});
const group = (id: string, children: string[]): GroupObject => {
  const { runtime: _r, p5: _p, libraries: _l, code: _c, params: _pa, ...base } = sketch(id);
  return { ...base, kind: 'group', children, isolate: false, ui: { collapsed: false } };
};
const docOf = (objects: DocumentV2['objects'], root: string[]): DocumentV2 => ({ format: 'gen-art-canvas', version: 2, name: 'Test', artboard: 'auto', duration: 600, loop: true, root, objects, assets: {}, markers: [], guides: [], layoutGrid: null });

/** Sketch a's param n. */
const nOf = (store: DocumentStore) => (store.getState().doc.objects.a as SketchObject).params.n!.value;

function setup() {
  let t = 0;
  const clock = { now: () => t };
  const initial: StoreState = { doc: docOf({ a: sketch('a'), b: sketch('b'), g: group('g', []) }, ['a', 'b', 'g']), session: { selection: ['a'], objects: {} } };
  const store = createDocumentStore(initial, clock);
  return { store, initial, tick: (ms: number) => (t += ms) };
}

describe('gestures', () => {
  it('make one undo step from 100 frames, and undo restores the exact start', () => {
    const { store, initial } = setup();
    const g = store.gesture('drag');
    for (let i = 1; i <= 100; i++) g.update(setParamValue('a/transform/x', i));
    expect(store.getState().doc.objects.a!.transform.x.value).toBe(100);
    g.commit();
    expect(store.getHistory().entries).toHaveLength(1);
    store.undo();
    expect(store.getState().doc).toEqual(initial.doc);
    expect(store.getState().doc.objects.b).toBe(initial.doc.objects.b); // untouched objects are not copied
  });

  it('keep the same history snapshot while they update, so readers do not re-render each frame', () => {
    const { store } = setup();
    const before = store.getHistory();
    const g = store.gesture('drag');
    for (let i = 1; i <= 5; i++) {
      g.update(setParamValue('a/transform/x', i));
      expect(store.getHistory()).toBe(before);
    }
    g.commit();
    expect(store.getHistory()).not.toBe(before);
    expect(store.getHistory().entries).toHaveLength(1);
  });

  it('leave no step when cancelled, or when nothing moved', () => {
    const { store, initial } = setup();
    const g = store.gesture('drag');
    g.update(setParamValue('a/transform/x', 40));
    g.cancel();
    expect(store.getState()).toBe(initial);
    const still = store.gesture('drag');
    still.update(setParamValue('a/transform/x', 40));
    still.update(setParamValue('a/transform/x', 0));
    still.commit();
    expect(store.getHistory()).toMatchObject({ entries: [], canUndo: false });
  });

  it('tell listeners each frame as a change from the frame before', () => {
    const { store } = setup();
    const events: PatchEvent[] = [];
    store.onPatches(e => events.push(e));
    const g = store.gesture('drag');
    g.update(setParamValue('a/opacity', 0.5));
    g.update(setParamValue('a/opacity', 0.2));
    g.cancel();
    const values = events.map(e => ('patches' in e ? e.patches.at(-1)?.value : null));
    expect(values).toEqual([0.5, 0.2, 1]);
    expect(events.map(e => e.docVersion)).toEqual([1, 2, 3]);
  });

  it('end when another change comes in, and are cancelled by undo', () => {
    const { store } = setup();
    const g = store.gesture('drag');
    g.update(setParamValue('a/opacity', 0.5));
    store.apply(setObject('b', { name: 'B' }));
    expect(store.getHistory().entries).toHaveLength(2);
    const h = store.gesture('drag');
    h.update(setParamValue('a/opacity', 0.1));
    store.undo();
    expect(store.getState().doc.objects.a!.opacity.value).toBe(0.5);
    expect(store.getHistory().entries).toHaveLength(2);
  });
});

describe('merging', () => {
  it('joins changes with one key less than 600 ms apart (counted from the last), and not further apart', () => {
    const { store, tick } = setup();
    store.apply(setParamValue('a/params/n', 6), { mergeKey: 'param:a/params/n' });
    tick(500);
    store.apply(setParamValue('a/params/n', 7), { mergeKey: 'param:a/params/n' });
    tick(500);
    store.apply(setParamValue('a/params/n', 8), { mergeKey: 'param:a/params/n' });
    expect(store.getHistory().entries).toHaveLength(1);
    tick(700);
    store.apply(setParamValue('a/params/n', 9), { mergeKey: 'param:a/params/n' });
    expect(store.getHistory().entries).toHaveLength(2);
    store.undo();
    store.undo();
    expect(nOf(store)).toBe(5);
  });

  it('keeps the first inverse and the last forward, one patch per path', () => {
    const { store, tick } = setup();
    for (let i = 0; i < 20; i++) {
      store.apply(setParamValue('a/params/n', i), { mergeKey: 'k' });
      tick(10);
    }
    store.undo();
    expect(nOf(store)).toBe(5);
    store.redo();
    expect(nOf(store)).toBe(19);
  });

  it('does not merge different keys, a key after another step, or with its own window', () => {
    const { store, tick } = setup();
    store.apply(setParamValue('a/params/n', 1), { mergeKey: 'x' });
    store.apply(setParamValue('b/params/n', 1), { mergeKey: 'y' });
    store.apply(setParamValue('a/params/n', 2), { mergeKey: 'x' });
    expect(store.getHistory().entries).toHaveLength(3);
    tick(150);
    store.apply(setParamValue('a/params/n', 3), { mergeKey: 'x', mergeWindowMs: 100 });
    expect(store.getHistory().entries).toHaveLength(4);
  });
});

describe('what is and is not history', () => {
  it('keeps the selection out of history, and restores it only when the selected object is gone', () => {
    const { store } = setup();
    store.apply(select(['b']));
    expect(store.getHistory().entries).toHaveLength(0);
    store.apply(addObject(sketch('c')));
    expect(store.getState().session.selection).toEqual(['c']);
    store.undo(); // c is gone: back to what was selected before it was added
    expect(store.getState().session.selection).toEqual(['b']);
    store.redo();
    store.apply(select(['a']));
    store.undo(); // a still exists: it stays selected
    expect(store.getState().session.selection).toEqual(['a']);
  });

  it('folds groups without an undo step, but marks the project changed', () => {
    const { store } = setup();
    const before = store.getHistory().revision;
    store.apply(setCollapsed('g', true), { history: false });
    expect(store.getHistory()).toMatchObject({ entries: [], revision: before + 1 });
    store.apply(select(['b']));
    expect(store.getHistory().revision).toBe(before + 1);
  });

  it('clears history on load and sends a snapshot', () => {
    const { store, initial } = setup();
    store.apply(setDocument({ duration: 300 }));
    const events: PatchEvent[] = [];
    store.onPatches(e => events.push(e));
    store.load(initial);
    expect(store.getHistory()).toMatchObject({ entries: [], canUndo: false, canRedo: false });
    expect(events).toEqual([{ docVersion: 2, snapshot: initial.doc }]);
  });

  it('labels entries and jumps to one in a single change', () => {
    const { store } = setup();
    for (let i = 0; i < 5; i++) store.apply(setParamValue('a/params/n', i * 10), { label: `Step ${i}` });
    const events: PatchEvent[] = [];
    store.onPatches(e => events.push(e));
    store.jumpTo(1);
    expect(nOf(store)).toBe(0);
    expect(store.getHistory()).toMatchObject({ index: 1, canUndo: true, canRedo: true });
    expect(store.getHistory().entries.map(e => e.label)).toEqual(['Step 0', 'Step 1', 'Step 2', 'Step 3', 'Step 4']);
    expect(events).toHaveLength(1);
    store.jumpTo(5);
    expect(nOf(store)).toBe(40);
  });
});

describe('caps', () => {
  it(`keeps the newest ${MAX_ENTRIES} entries`, () => {
    const { store } = setup();
    for (let i = 0; i <= MAX_ENTRIES; i++) store.apply(setParamValue('a/params/n', i));
    expect(store.getHistory().entries).toHaveLength(MAX_ENTRIES);
    for (let i = 0; i < MAX_ENTRIES; i++) store.undo();
    expect(nOf(store)).toBe(0); // the first change fell off
  });

  it('drops the oldest entries past 64 MB', () => {
    const { store } = setup();
    // Each step replaces a 2 M-character text with another: about 8 MB of patches (UTF-16, both ways).
    const big = 'x'.repeat(2 * 1024 * 1024);
    for (let i = 0; i < 9; i++) store.apply(setParamValue('a/params/n', `${i}${big}`)); // about 70 MB in all
    const kept = store.getHistory().entries.length;
    expect(kept).toBeLessThan(9);
    expect(kept).toBeGreaterThanOrEqual(7);
    while (store.getHistory().canUndo) store.undo();
    expect(nOf(store)).not.toBe(5); // the oldest steps are gone
  });
});

// ---- random op sequences ------------------------------------------------------------------------

/** A random op that makes sense in `doc` now (built from what is there). */
function randomOp(doc: DocumentV2, r: () => number): Recipe | null {
  const ids = Object.keys(doc.objects);
  const pick = <T>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)]!;
  // A random id can repeat (the randoms cycle): adding a taken id is refused by design, so skip it.
  const add = () => {
    const id = `n${Math.floor(r() * 1e9)}`;
    return Object.hasOwn(doc.objects, id) ? null : addObject(sketch(id));
  };
  const choice = Math.floor(r() * 8);
  if (!ids.length) return choice < 4 ? add() : setDocument({ duration: 1 + Math.floor(r() * 1000) });
  const o = doc.objects[pick(ids)]!;
  const params = paramsOf(o);
  switch (choice) {
    case 0:
      return params.length ? setParamValue(pick(params)[0], r() * 100) : null;
    case 1:
      return params.length ? setKey(pick(params)[0], Math.floor(r() * 600), r(), 'linear', `k${Math.floor(r() * 1e9)}`) : null;
    case 2: {
      const keyed = params.filter(([, p]) => p.keys?.length);
      if (!keyed.length) return null;
      const [path, p] = pick(keyed);
      return r() < 0.5 ? removeKey(path, pick(p.keys!).id) : moveKey(path, pick(p.keys!).id, Math.floor(r() * 600));
    }
    case 3:
      return setObject(o.id, { name: `n${Math.floor(r() * 100)}`, visible: r() < 0.5 });
    case 4: {
      const groups = ids.filter(x => doc.objects[x]!.kind === 'group');
      return moveObject(o.id, groups.length && r() < 0.5 ? pick(groups) : null, Math.floor(r() * 5));
    }
    case 5:
      return removeObject(o.id);
    case 6:
      return add();
    default:
      return setDocument({ loop: r() < 0.5, duration: 1 + Math.floor(r() * 1000) });
  }
}

describe('random op sequences', () => {
  it('undo all gives back the start, and redo all the end', { timeout: 60_000 }, () => {
    fc.assert(
      fc.property(documentV2, fc.array(fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true }), { minLength: 20, maxLength: 120 }), (doc, randoms) => {
        let n = 0;
        const r = () => randoms[n++ % randoms.length]!;
        const store = createDocumentStore({ doc, session: { selection: [], objects: {} } });
        for (let i = 0; i < 15; i++) {
          const op = randomOp(store.getState().doc, r);
          if (op) store.apply(op);
        }
        const end = store.getState().doc;
        while (store.getHistory().canUndo) store.undo();
        expect(store.getState().doc).toEqual(doc);
        while (store.getHistory().canRedo) store.redo();
        expect(store.getState().doc).toEqual(end);
      }),
      { numRuns: 100 },
    );
  });
});
