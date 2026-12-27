import { describe, expect, it } from 'vitest';
import type { DocumentState } from '@/lib/document';
import { PRESETS } from '@/lib/presets';
import { TEMPLATES } from '@/test/v1-arbitrary';
import { createAppStore } from './app-store';
import { fromLegacy } from './migrate';
import type { DocumentV2, ShapeObject } from './types';
import { sourceDocument } from './views';

// The store's behaviour is the actions' own (actions.test.ts checks them against v1); these tests
// cover what the store adds: loading, the identity of unchanged layers, and gestures.

/** A v1 state as the store opens it (migrated). */
const createLegacyStore = (s: DocumentState) => createAppStore(fromLegacy(s, ''));

describe('the app store', () => {
  it('loads a document whole, with an empty history', () => {
    const bridge = createLegacyStore({ layers: [], groups: [], selectedId: null, artboard: 'auto', tracks: [], duration: 600, loop: true });
    bridge.dispatch({ type: 'add', preset: PRESETS[0]!, seed: 1 });
    expect(bridge.getHistory().canUndo).toBe(true);
    const other: DocumentState = { layers: [], groups: [], selectedId: null, artboard: { width: 800, height: 600 }, tracks: [], duration: 120, loop: false };
    bridge.load(fromLegacy(other, ''));
    expect(bridge.getState()).toEqual({ ...other, selection: [] });
    expect(bridge.getHistory()).toMatchObject({ canUndo: false, canRedo: false });
  });

  it('writes only what changed: other layers keep their identity, and one param change is one small patch', () => {
    const start = v1StateSample();
    const bridge = createLegacyStore(start);
    const before = bridge.getState();
    const target = before.layers[0]!;
    const patches: unknown[] = [];
    bridge.doc.onPatches(e => 'patches' in e && patches.push(...e.patches));
    bridge.dispatch({ type: 'rename', id: target.id, name: 'Changed' });
    const after = bridge.getState();
    expect(after.layers[0]!.name).toBe('Changed');
    for (let i = 1; i < after.layers.length; i++) expect(after.layers[i]).toBe(before.layers[i]);
    expect(patches).toEqual([{ op: 'replace', path: ['objects', target.id, 'name'], value: 'Changed' }]);
  });

  it('a change to shapes alone keeps the rows and points the view at the new document', () => {
    const bridge = createLegacyStore(v1StateSample());
    // The view lists code objects only, so a stand-in shape is enough here.
    bridge.doc.apply(st => {
      const d = st.doc as DocumentV2;
      d.objects.r1 = { id: 'r1', kind: 'shape', name: 'Rect' } as unknown as ShapeObject;
      d.root.push('r1');
    });
    const before = bridge.getState();
    bridge.doc.apply(st => {
      ((st.doc as DocumentV2).objects.r1 as unknown as { name: string }).name = 'Moved';
    });
    const after = bridge.getState();
    expect(after).not.toBe(before);
    expect(after.layers).toBe(before.layers);
    expect(after.tracks).toBe(before.tracks);
    expect(sourceDocument(after)).toBe(bridge.doc.getState().doc);
    expect((sourceDocument(after)!.objects.r1 as unknown as { name: string }).name).toBe('Moved');
    // A code object changing builds the rows again.
    bridge.dispatch({ type: 'rename', id: after.layers[0]!.id, name: 'Changed' });
    expect(bridge.getState().layers).not.toBe(after.layers);
    expect(bridge.getState().layers[0]!.name).toBe('Changed');
  });
});

/** Three plain layers, made once. */
function v1StateSample(): DocumentState {
  const layers = TEMPLATES.filter(l => l.runtime === 'canvas').slice(0, 3).map((l, i) => ({ ...l, id: `s${i}` }));
  return { layers, groups: [], selectedId: null, artboard: 'auto', tracks: [], duration: 600, loop: true };
}

describe('gestures (1.17)', () => {
  const start = () =>
    createLegacyStore({
      layers: [{ id: 'a', name: 'A', runtime: 'p5', code: '', params: [], values: {}, visible: true, locked: false, seed: 1, transform: { x: 0, y: 0, scale: 1, rotation: 0 } } as never],
      groups: [],
      selectedId: 'a',
      artboard: 'auto',
      tracks: [],
      duration: 600,
      loop: true,
    } as never);
  const x = (b: ReturnType<typeof start>) => b.getState().layers[0]!.transform!.x;

  it('re-applies each update from the start and makes one undo step', () => {
    const b = start();
    const g = b.gesture('transform');
    for (let i = 1; i <= 300; i++) g.update({ type: 'transform', id: 'a', patch: { x: i } });
    expect(x(b)).toBe(300);
    g.commit();
    expect(b.doc.getHistory().entries).toHaveLength(1);
    b.undo();
    expect(x(b)).toBe(0);
    expect(b.getHistory().canUndo).toBe(false);
  });

  it('cancel restores the start with no undo step; back where it began makes no step', () => {
    const b = start();
    const g = b.gesture('transform');
    g.update({ type: 'transform', id: 'a', patch: { x: 40 } });
    g.cancel();
    expect(x(b)).toBe(0);
    const h = b.gesture('transform');
    h.update({ type: 'transform', id: 'a', patch: { x: 40 } });
    h.update({ type: 'transform', id: 'a', patch: { x: 0 } });
    h.commit();
    expect(b.doc.getHistory().entries).toHaveLength(0);
  });
});
