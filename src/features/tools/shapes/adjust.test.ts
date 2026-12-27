import { describe, expect, it } from 'vitest';
import { createAdjuster, MAX_ADJUST_ROWS } from '@/features/document/adjust';
import { addObject, moveEach, select } from '@/features/document/ops';
import { sessionFor } from '@/features/document/session';
import { createDocumentStore } from '@/features/document/store';
import type { DocumentV2, ShapeObject } from '@/features/document/types';
import { fixed, shapeDoc, shapeObject } from '@/test/shape-docs';
import { rect } from '../../../../tests/fixtures/shapes/awkward';
import { distribute, evenGap, type Boxed } from '../arrange/align';
import { shapeFrame } from '../select/snap-targets';
import { startTranslate } from '../select/translate';
import { adjustShape } from './draw-shape';
import { newShape } from './new-shape';

const storeOf = (d: DocumentV2) => createDocumentStore({ doc: d, session: sessionFor(d) });
const param = (d: DocumentV2, id: string, key: string) => {
  const o = d.objects[id] as ShapeObject;
  return o.source.kind === 'path' ? undefined : o.source.params[key]?.value;
};
const placed = (id: string, x: number, w = 50) => {
  const o = shapeObject(id, [rect(0, 0, w, 50)]);
  return { ...o, transform: { ...o.transform, x: fixed(x), y: fixed(0) } };
};

/** A rectangle drawn the way the tool draws one, offered to a fresh adjuster. */
function drawn() {
  const d = shapeDoc([]);
  const store = storeOf(d);
  const adjuster = createAdjuster(store);
  const box = { x: 200, y: 150, w: 120, h: 80 };
  store.apply(addObject(newShape(d, 'r', 'rect', box)), { label: 'Draw rectangle' });
  adjuster.offer(adjustShape(d, 'r', 'rect', box));
  return { store, adjuster };
}

describe('Adjust last action (2.17)', () => {
  it('offers a new shape with W, H and its radius, folded into one history entry', () => {
    const { store, adjuster } = drawn();
    expect(adjuster.get()?.params.map(p => [p.key, p.value])).toEqual([['w', 120], ['h', 80], ['radius', 0]]);
    adjuster.set('w', 300);
    adjuster.set('radius', 12);
    const h = store.getHistory();
    expect(h.entries.map(e => e.label)).toEqual(['Draw rectangle']);
    expect(param(store.getState().doc, 'r', 'w')).toBe(300);
    expect(param(store.getState().doc, 'r', 'h')).toBe(80);
    expect(param(store.getState().doc, 'r', 'radius')).toBe(12);
    // The centre stays where the shape was drawn.
    expect(shapeFrame(store.getState().doc.objects.r as ShapeObject, 0).cx).toBeCloseTo(200, 9);
    store.undo();
    expect(store.getState().doc.objects.r).toBeUndefined();
  });

  it('clamps to the Param range and ignores values it cannot use', () => {
    const { store, adjuster } = drawn();
    adjuster.set('w', -40);
    expect(param(store.getState().doc, 'r', 'w')).toBe(0);
    adjuster.set('w', Number.NaN);
    adjuster.set('nope', 5);
    expect(param(store.getState().doc, 'r', 'w')).toBe(0);
    expect(store.getHistory().entries).toHaveLength(1);
  });

  it('ends the offer on another edit, an undo or a new selection, and keeps it through its own re-runs', () => {
    const a = drawn();
    a.adjuster.set('h', 90);
    expect(a.adjuster.get()).not.toBeNull();
    a.store.apply(s => void (s.doc.name = 'Other'), { label: 'Rename' });
    expect(a.adjuster.get()).toBeNull();

    const b = drawn();
    b.store.undo();
    expect(b.adjuster.get()).toBeNull();

    const c = drawn();
    c.store.apply(select([]), { history: false });
    expect(c.adjuster.get()).toBeNull();
  });

  it('a new offer gets a new id; field changes keep it', () => {
    const { adjuster } = drawn();
    const first = adjuster.get()!.id;
    adjuster.set('w', 10);
    expect(adjuster.get()!.id).toBe(first);
    adjuster.offer({ label: 'X', params: [], rerun: () => () => {} });
    expect(adjuster.get()!.id).not.toBe(first);
  });

  it(`shows at most ${MAX_ADJUST_ROWS} rows`, () => {
    const { adjuster } = drawn();
    const params = Array.from({ length: 8 }, (_, i) => ({ key: `k${i}`, label: `K${i}`, value: i, step: 1 }));
    adjuster.offer({ label: 'Many', params, rerun: () => () => {} });
    expect(adjuster.get()!.params).toHaveLength(MAX_ADJUST_ROWS);
  });

  it('polygons and stars offer sides; ellipses only W and H', () => {
    const d = shapeDoc([]);
    expect(adjustShape(d, 'p', 'polygon', { x: 0, y: 0, w: 10, h: 10 }).params.map(p => p.key)).toEqual(['w', 'h', 'sides', 'radius']);
    expect(adjustShape(d, 's', 'star', { x: 0, y: 0, w: 10, h: 10 }).params.find(p => p.key === 'sides')).toMatchObject({ value: 5, min: 3, max: 60 });
    expect(adjustShape(d, 'e', 'ellipse', { x: 0, y: 0, w: 10, h: 10 }).params.map(p => p.key)).toEqual(['w', 'h']);
  });

  it('distribute re-runs at a typed spacing, the first object staying', () => {
    const d = shapeDoc([placed('a', 0), placed('b', 70), placed('c', 300)]);
    const store = storeOf(d);
    const adjuster = createAdjuster(store);
    const items: Boxed[] = ['a', 'b', 'c'].map(id => ({ id, box: { x: (d.objects[id] as ShapeObject).transform.x.value, y: 0, w: 50, h: 50 } }));
    store.apply(moveEach(distribute(items, 'x'), 0), { label: 'Distribute horizontal spacing' });
    adjuster.offer({ label: 'Distribute horizontal spacing', params: [{ key: 'spacing', label: 'Spacing', value: evenGap(items, 'x'), step: 1 }], rerun: v => moveEach(distribute(items, 'x', v.spacing), 0) });
    adjuster.set('spacing', 10);
    const xs = ['a', 'b', 'c'].map(id => (store.getState().doc.objects[id] as ShapeObject).transform.x.value);
    expect(xs).toEqual([0, 60, 120]);
    expect(store.getHistory().entries).toHaveLength(1);
  });

  it('an Alt-drag duplicate offers its offset, labelled Duplicate', () => {
    const d = shapeDoc([placed('a', 0)]);
    const store = storeOf(d);
    store.apply(select(['a']), { history: false });
    const adjuster = createAdjuster(store);
    const t = startTranslate(store, store.getState().doc, ['a'], 0);
    t.update(40, 10, true);
    t.commit();
    adjuster.offer(t.adjustable()!);
    expect(store.getHistory().entries.map(e => e.label)).toEqual(['Duplicate']);
    adjuster.set('x', 100);
    const doc = store.getState().doc;
    expect(doc.root).toHaveLength(2);
    const copy = doc.objects[doc.root[1]!] as ShapeObject;
    expect([copy.transform.x.value, copy.transform.y.value]).toEqual([100, 10]);
    expect((doc.objects.a as ShapeObject).transform.x.value).toBe(0);
    expect(store.getHistory().entries).toHaveLength(1);
  });

  it('a plain drag offers nothing', () => {
    const d = shapeDoc([placed('a', 0)]);
    const store = storeOf(d);
    const t = startTranslate(store, d, ['a'], 0);
    t.update(40, 10, false);
    t.commit();
    expect(t.adjustable()).toBeNull();
    expect(store.getHistory().entries.map(e => e.label)).toEqual(['Move']);
  });
});
