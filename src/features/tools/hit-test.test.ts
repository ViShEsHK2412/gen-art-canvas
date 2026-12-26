import { describe, expect, it } from 'vitest';
import { shapePaths } from '@/features/geometry/primitives';
import { SceneIndex } from '@/features/geometry/scene-index';
import type { DocumentV2, GroupObject, ShapeObject } from '@/features/document/types';
import { fill, fixed, shapeDoc, shapeObject, stroke } from '@/test/shape-docs';
import { circle, rect } from '../../../tests/fixtures/shapes/awkward';
import { hitTest, type HitQuery } from './hit-test';

/** The index the main thread would hold: each shape's box grown by its stroke (generous is fine). */
function indexOf(doc: DocumentV2): SceneIndex {
  const index = new SceneIndex();
  for (const o of Object.values(doc.objects)) {
    if (o.kind !== 'shape') continue;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of shapePaths(o, 0)) for (const c of p.chunks) for (const q of c) {
      x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y);
    }
    const dx = o.transform.x.value, dy = o.transform.y.value;
    index.update(o.id, { x: x0 + dx - 50, y: y0 + dy - 50, w: x1 - x0 + 100, h: y1 - y0 + 100 });
  }
  return index;
}
const q = (x: number, y: number, more: Partial<HitQuery> = {}): HitQuery => ({ x, y, frame: 0, zoom: 1, viewport: { w: 1000, h: 1000 }, ...more });

describe('hitTest over a document (2.6)', () => {
  it('the topmost hit wins; locked, hidden and locked-group members are skipped', () => {
    const a = shapeObject('a', [rect(0, 0, 200, 200)]);
    const b = shapeObject('b', [rect(100, 100, 200, 200)]);
    const doc = shapeDoc([a, b]); // b is above a
    const index = indexOf(doc);
    expect(hitTest(doc, index, q(150, 150))).toBe('b');
    expect(hitTest(doc, index, q(50, 50))).toBe('a');
    const lockedB = { ...doc, objects: { ...doc.objects, b: { ...b, locked: true } } };
    expect(hitTest(lockedB, index, q(150, 150))).toBe('a');
    const hiddenB = { ...doc, objects: { ...doc.objects, b: { ...b, visible: false } } };
    expect(hitTest(hiddenB, index, q(150, 150))).toBe('a');
    const group: GroupObject = { ...a, id: 'g', name: 'g', kind: 'group', children: ['b'], isolate: false, locked: true } as unknown as GroupObject;
    const grouped: DocumentV2 = { ...doc, root: ['a', 'g'], objects: { a, b, g: group } };
    expect(hitTest(grouped, index, q(150, 150))).toBe('a');
  });

  it('follows the transform, and a stroke-only shape hits on its line, not inside', () => {
    const moved = shapeObject('m', [circle(0, 0, 50)], [stroke(10)], { transform: { ...shapeObject('x', []).transform, x: fixed(500), y: fixed(500) } } as Partial<ShapeObject>);
    const doc = shapeDoc([moved]);
    const index = indexOf(doc);
    expect(hitTest(doc, index, q(500 + 54, 500))).toBe('m'); // on the 10 px line
    expect(hitTest(doc, index, q(0, 0))).toBeNull();
    // Alone, its inside is the hollow fallback; with a filled shape under it, the filled one wins.
    const under = shapeObject('under', [rect(400, 400, 200, 200)], [fill()]);
    const doc2 = shapeDoc([under, moved]);
    expect(hitTest(doc2, indexOf(doc2), q(500, 500))).toBe('under');
  });

  it('a sketch layer hits through its mask', () => {
    const doc = shapeDoc([]);
    const sketch = { ...shapeObject('s', []), kind: 'sketch' } as unknown as DocumentV2['objects'][string];
    const withSketch: DocumentV2 = { ...doc, root: ['s'], objects: { s: sketch } };
    const index = new SceneIndex();
    index.update('s', { x: 0, y: 0, w: 1000, h: 1000 });
    const alpha = new Uint8Array(250 * 250);
    alpha[25 * 250 + 25] = 200;
    const mask = () => ({ id: 's', alpha, w: 250, h: 250, toMask: [0.25, 0, 0, 0.25, 0, 0] as const, scale: 0.25 });
    expect(hitTest(withSketch, index, q(101, 101, { mask }))).toBe('s');
    expect(hitTest(withSketch, index, q(600, 600, { mask }))).toBeNull();
  });

  it('hover over 10,000 shapes stays under 1 ms at p95', () => {
    const objects: ShapeObject[] = [];
    for (let i = 0; i < 10_000; i++) {
      const x = (i % 100) * 40, y = Math.floor(i / 100) * 40;
      objects.push(shapeObject(`o${i}`, [i % 2 ? circle(x + 15, y + 15, 15) : rect(x, y, 30, 30)], i % 3 ? [fill()] : [stroke(3)]));
    }
    const doc = shapeDoc(objects);
    const index = indexOf(doc);
    const times: number[] = [];
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 2000; i++) {
      const t0 = performance.now();
      hitTest(doc, index, q(rand() * 4000, rand() * 4000));
      times.push(performance.now() - t0);
    }
    times.sort((a, b) => a - b);
    const p95 = times[Math.floor(times.length * 0.95)]!;
    console.info(`[hit-test] hover over 10,000 shapes: p50 ${(times[1000]! * 1000).toFixed(0)} µs, p95 ${(p95 * 1000).toFixed(0)} µs`);
    expect(p95).toBeLessThan(1);
  });
});
