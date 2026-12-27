import { describe, expect, it } from 'vitest';
import { copyIds, duplicateObjects, moveObjects, movedBy } from '@/features/document/ops';
import { createDocumentStore } from '@/features/document/store';
import { sessionFor } from '@/features/document/session';
import type { DocumentV2, GroupObject } from '@/features/document/types';
import { fill, shapeDoc, shapeObject } from '@/test/shape-docs';
import { rect } from '../../../../tests/fixtures/shapes/awkward';
import { createNudgeMerge, nudgeDelta } from './nudge';
import { lockAxis, startTranslate } from './translate';

const group = (id: string, children: string[]): GroupObject =>
  ({ ...shapeObject('x', []), id, name: id, kind: 'group', children, isolate: false }) as unknown as GroupObject;

/** a at the top; g holds b and c. */
function doc(): DocumentV2 {
  const a = shapeObject('a', [rect(0, 0, 10, 10)], [fill()]);
  const b = shapeObject('b', [rect(20, 0, 10, 10)], [fill()]);
  const c = shapeObject('c', [rect(40, 0, 10, 10)], [fill()]);
  const d = shapeDoc([a, b, c]);
  return { ...d, root: ['a', 'g'], objects: { a, b, c, g: group('g', ['b', 'c']) } };
}
const storeOf = (d: DocumentV2, now = { t: 0 }) => createDocumentStore({ doc: d, session: sessionFor(d) }, { now: () => now.t });
const x = (d: DocumentV2, id: string) => d.objects[id]!.transform.x.value;

describe('moving (2.9)', () => {
  it('a group moves what it holds; locked objects stay', () => {
    const d = doc();
    d.objects.c!.locked = true;
    expect(movedBy(d, ['a', 'g'])).toEqual(['a', 'b']);
    const s = storeOf(d);
    s.apply(moveObjects(['g'], 5, 0));
    expect(x(s.getState().doc, 'b')).toBe(5);
    expect(x(s.getState().doc, 'c')).toBe(0);
    expect(x(s.getState().doc, 'g')).toBe(0);
  });

  it('a locked group keeps what it holds, and regrouping is seen at once', () => {
    const d = doc();
    expect(movedBy(d, ['b'])).toEqual(['b']);
    const locked = { ...d, objects: { ...d.objects, g: { ...d.objects.g!, locked: true } } };
    expect(movedBy(locked, ['b'])).toEqual([]);
    // b out of the locked group: a new objects table, so the cached parents are not reused.
    const out = { ...locked, root: ['a', 'b', 'g'], objects: { ...locked.objects, g: { ...(locked.objects.g as GroupObject), children: ['c'] } } };
    expect(movedBy(out, ['b'])).toEqual(['b']);
  });

  it('an animated position gets a key at the playhead', () => {
    const d = doc();
    d.objects.a!.transform.x = { value: 0, main: { kind: 'keys' }, extras: [], keys: [{ id: 'k1', frame: 0, value: 0, ease: 'linear' }, { id: 'k2', frame: 10, value: 100, ease: 'linear' }] };
    const s = storeOf(d);
    s.apply(moveObjects(['a'], 7, 0, 5));
    const keys = s.getState().doc.objects.a!.transform.x.keys!;
    expect(keys.map(k => [k.frame, k.value])).toEqual([[0, 0], [5, 57], [10, 100]]);
  });

  it('a drag is one undo step; Esc and a drag back to the start leave none', () => {
    const s = storeOf(doc());
    const before = s.getState().doc;
    let t = startTranslate(s, before, ['a'], 0);
    t.update(3, 0, false);
    t.update(9, 4, false);
    t.commit();
    expect(x(s.getState().doc, 'a')).toBe(9);
    s.undo();
    expect(s.getState().doc).toEqual(before);
    t = startTranslate(s, s.getState().doc, ['a'], 0);
    t.update(5, 5, false);
    t.cancel();
    expect(s.getState().doc).toEqual(before);
    t = startTranslate(s, s.getState().doc, ['a'], 0);
    t.update(5, 5, false);
    t.update(0, 0, false);
    t.commit();
    s.undo();
    expect(s.getState().doc).toEqual(before); // nothing to undo but the first drag, already undone
  });

  it('Alt puts copies in and takes them out on the frame it changes (S9)', () => {
    const s = storeOf(doc());
    const base = s.getState().doc;
    const t = startTranslate(s, base, ['a', 'g'], 0);
    t.update(4, 0, true);
    let now = s.getState();
    expect(Object.keys(now.doc.objects)).toHaveLength(8);
    expect(x(now.doc, 'a')).toBe(0);
    const [ca, cg] = now.session.selection;
    expect(now.doc.root).toEqual(['a', ca, 'g', cg]);
    expect(x(now.doc, ca!)).toBe(4);
    t.update(6, 0, false);
    now = s.getState();
    expect(Object.keys(now.doc.objects)).toHaveLength(4);
    expect(x(now.doc, 'a')).toBe(6);
    t.update(8, 0, true);
    expect(s.getState().session.selection).toEqual([ca, cg]); // the same copies every frame
    t.commit();
  });

  it('copies keep ids unique and a selected child inside a selected group is copied once', () => {
    const d = doc();
    const ids = copyIds(d, ['g', 'b']);
    expect(new Set(ids.values()).size).toBe(ids.size);
    const s = storeOf(d);
    s.apply(duplicateObjects(['g', 'b'], ids));
    expect(s.getState().session.selection).toEqual([ids.get('g')]);
    expect((s.getState().doc.objects[ids.get('g')!] as GroupObject).children).toEqual([ids.get('b'), ids.get('c')]);
  });

  it('Shift locks the drag to the nearest of 0°, 45° and 90°', () => {
    expect(lockAxis(10, 2)).toEqual([10, 0]);
    expect(lockAxis(1, -10)).toEqual([0, -10]);
    expect(lockAxis(10, 8)).toEqual([9, 9]);
  });
});

describe('nudges (2.9)', () => {
  it('arrows move 1, Shift 10', () => {
    expect(nudgeDelta('ArrowLeft', false)).toEqual([-1, 0]);
    expect(nudgeDelta('ArrowDown', true)).toEqual([0, 10]);
    expect(nudgeDelta('KeyA', false)).toBeNull();
  });

  it('held repeats make one undo step; a new press after 250 ms up makes another', () => {
    const now = { t: 0 };
    const s = storeOf(doc(), now);
    const merge = createNudgeMerge(() => now.t);
    const nudge = () => s.apply(moveObjects(['a'], 1, 0), { mergeKey: merge.key(['a']), mergeWindowMs: 1000 });
    for (let i = 0; i < 60; i++) {
      now.t += 33;
      nudge();
    }
    merge.keyUp();
    now.t += 400;
    nudge();
    expect(x(s.getState().doc, 'a')).toBe(61);
    s.undo();
    expect(x(s.getState().doc, 'a')).toBe(60);
    s.undo();
    expect(x(s.getState().doc, 'a')).toBe(0);
  });
});
