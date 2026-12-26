import { produceWithPatches, type Draft } from 'immer';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { migrateV1 } from '@/features/document/migrate';
import { fromProject } from '@/features/document/project-v2';
import { canReference, levels } from '@/features/document/order';
import type { DocumentV2, ShapeObject, StrokeItem } from '@/features/document/types';
import { circle, rect } from '../../../tests/fixtures/shapes/awkward';
import { createGeo } from '@/geo/geo.js';
import { createNodes } from '@/nodes/nodes.js';
import type { GraphDef } from '@/nodes/nodes';
import { fixed, keyed, shapeDoc, shapeObject, stroke } from '@/test/shape-docs';
import { createCheckpoint, Superseded } from './checkpoint';
import { Evaluator, hash32, printOf, shuffled } from './core';

/** Changes the document as the store would, and hands the patches to the evaluator. */
function change(e: Evaluator, recipe: (d: Draft<DocumentV2>) => void): void {
  const [, patches] = produceWithPatches(e.doc, recipe);
  e.applyPatches(patches);
}
const shapeIn = (d: Draft<DocumentV2>, id: string) => d.objects[id] as Draft<ShapeObject>;

describe('stage versions', () => {
  it('a style Param change reruns the style, never the geometry', async () => {
    const e = new Evaluator(shapeDoc([shapeObject('a', [circle(500, 500, 100)], [stroke(2)])]));
    await e.evaluate({ frame: 0 });
    const g = e.last('a', 'geometry')!;
    const before = { ...e.runs };
    change(e, d => {
      (shapeIn(d, 'a').style.items[0] as Draft<StrokeItem>).width.value = 6;
    });
    await e.evaluate({ frame: 0 });
    expect(e.runs.geometry).toBe(before.geometry);
    expect(e.runs.styled).toBe(before.styled + 1);
    expect(e.last('a', 'geometry')).toBe(g);
    // The wider stroke reaches further: the placed bounds follow.
    expect(e.last('a', 'placed')!.bounds![0]).toBeCloseTo(397);
  });

  it('a transform change reruns placement only; a frame change reruns nothing that is fixed', async () => {
    const e = new Evaluator(shapeDoc([shapeObject('a', [circle(500, 500, 100)], [stroke(2)])]));
    await e.evaluate({ frame: 0 });
    const before = { ...e.runs };
    change(e, d => {
      shapeIn(d, 'a').transform.x.value = 40;
    });
    await e.evaluate({ frame: 0 });
    await e.evaluate({ frame: 1 });
    await e.evaluate({ frame: 2 });
    expect(e.runs).toEqual({ geometry: before.geometry, styled: before.styled, placed: before.placed + 1 });
  });

  it('a recompute that gives the same result keeps its version, so later stages stay cached', async () => {
    const e = new Evaluator(shapeDoc([shapeObject('a', [rect(0, 0, 10, 10)], [stroke(2)])]));
    await e.evaluate({ frame: 0 });
    const g = e.last('a', 'geometry')!;
    const before = { ...e.runs };
    // The same path written again (a new object, equal contents): the source's version moves.
    change(e, d => {
      const src = (e.doc.objects.a as ShapeObject).source;
      if (src.kind === 'path') shapeIn(d, 'a').source = { kind: 'path', paths: structuredClone(src.paths) };
    });
    await e.evaluate({ frame: 0 });
    expect(e.runs.geometry).toBe(before.geometry + 1);
    expect(e.last('a', 'geometry')!.version).toBe(g.version);
    expect(e.runs.styled).toBe(before.styled);
    expect(e.runs.placed).toBe(before.placed);
  });

  it('an animated object out of view runs its geometry and skips its style', async () => {
    const far = shapeObject('far', [circle(5000, 5000, 50)], [stroke(keyed(1, 9))]);
    const e = new Evaluator(shapeDoc([shapeObject('near', [circle(500, 500, 50)]), far]));
    const first = await e.evaluate({ frame: 0 });
    expect(first.results.get('far')!.need).toBe('full'); // bounds not known yet
    const before = { ...e.runs };
    const next = await e.evaluate({ frame: 10 });
    expect(next.results.get('far')!.need).toBe('geometry');
    expect(next.results.get('far')!.styled).toBeUndefined();
    expect(e.runs.styled).toBe(before.styled);
    // An export draws everything, wherever the view is.
    const out = await e.evaluate({ frame: 10, export: true });
    expect(out.results.get('far')!.need).toBe('full');
    expect(e.runs.styled).toBe(before.styled + 1);
  });

  it('the scene index holds each object\'s bounds, moves them with the object, and drops deleted ones (2.5)', async () => {
    const e = new Evaluator(shapeDoc([shapeObject('a', [circle(500, 500, 100)], [stroke(2)]), shapeObject('far', [circle(5000, 5000, 50)])]));
    await e.evaluate({ frame: 0 });
    expect(e.index.searchPoint({ x: 500, y: 500 })).toEqual(['a']);
    expect(e.index.search({ x: 0, y: 0, w: 1080, h: 1080 })).toEqual(['a']);
    change(e, d => {
      shapeIn(d, 'a').transform.x = fixed(3000);
    });
    await e.evaluate({ frame: 0 });
    expect(e.index.searchPoint({ x: 500, y: 500 })).toEqual([]);
    expect(e.index.searchPoint({ x: 3500, y: 500 })).toEqual(['a']);
    change(e, d => {
      delete d.objects.far;
      d.root = d.root.filter(id => id !== 'far');
    });
    expect(e.index.has('far')).toBe(false);
  });

  it('a still object out of view is not computed; a hidden one only when another reads it', async () => {
    const off = shapeObject('off', [circle(5000, 5000, 50)]);
    const hidden = shapeObject('hidden', [circle(10, 10, 5)], undefined, { visible: false });
    const reader = shapeObject('reader', [circle(500, 500, 50)], undefined, { modifiers: [{ id: 'm', kind: 'boolean', on: true, params: {}, inputs: { with: { ref: 'hidden' } } }] });
    const e = new Evaluator(shapeDoc([off, hidden, reader]));
    await e.evaluate({ frame: 0 });
    const r = await e.evaluate({ frame: 1 });
    expect(r.results.has('off')).toBe(false);
    expect(r.results.get('hidden')!.need).toBe('geometry');
    expect(r.results.get('reader')!.need).toBe('full');
  });
});

describe('references', () => {
  const ref = (id: string, to: string) => shapeObject(id, [rect(0, 0, 1, 1)], undefined, { modifiers: [{ id: 'm', kind: 'boolean', on: true, params: {}, inputs: { with: { ref: to } } }] });
  it('refuses a connection that would make a loop', () => {
    const doc = shapeDoc([ref('a', 'b'), ref('b', 'c'), shapeObject('c', [rect(0, 0, 1, 1)]), shapeObject('d', [rect(0, 0, 1, 1)])]);
    expect(canReference(doc, 'c', 'a')).toBe(false); // a reads b reads c
    expect(canReference(doc, 'b', 'a')).toBe(false);
    expect(canReference(doc, 'a', 'a')).toBe(false);
    expect(canReference(doc, 'a', 'd')).toBe(true);
    expect(canReference(doc, 'd', 'a')).toBe(true);
    expect(levels(doc, ['a', 'b', 'c', 'd'])).toEqual([['c', 'd'], ['b'], ['a']]);
  });

  it('a Param linked to another object reads it first; a loop in a hand-edited file still finishes', async () => {
    const link = { value: 0, main: { kind: 'link' as const, from: 'b/transform/x' }, extras: [] };
    const a = shapeObject('a', [rect(0, 0, 1, 1)]);
    a.transform = { ...a.transform, x: link };
    expect(levels(shapeDoc([a, shapeObject('b', [rect(0, 0, 1, 1)])]), ['a', 'b'])).toEqual([['b'], ['a']]);
    const loop = shapeDoc([ref('a', 'b'), ref('b', 'a')]);
    const r = await new Evaluator(loop).evaluate({ frame: 0 });
    expect([...r.results.keys()].sort()).toEqual(['a', 'b']);
  });
});

describe('cancellation', () => {
  it('a newer request stops the older one at its next checkpoint, keeping finished stages', async () => {
    const e = new Evaluator(shapeDoc([shapeObject('a', [circle(100, 100, 50)]), shapeObject('b', [circle(300, 300, 50)])]));
    const old = e.evaluate({ frame: 0, gen: 1 });
    e.note(2);
    await expect(old).rejects.toBeInstanceOf(Superseded);
    expect(e.last('a', 'geometry')).toBeDefined(); // finished before the checkpoint that stopped it
    expect(e.last('a', 'styled')).toBeUndefined();
    const before = e.runs.geometry;
    const now = await e.evaluate({ frame: 0, gen: 2 });
    expect(now.results.size).toBe(2);
    expect(e.runs.geometry).toBe(before + 1); // only b's geometry was left to do
  });

  it('yields once a slice has run 8 ms', async () => {
    let t = 0, yields = 0;
    const check = createCheckpoint(() => false, { now: () => t, yieldTo: async () => void yields++ });
    await check();
    t = 7;
    await check();
    expect(yields).toBe(0);
    t = 8;
    await check();
    expect(yields).toBe(1);
  });

  it('records milliseconds per object per stage', async () => {
    const e = new Evaluator(shapeDoc([shapeObject('a', [circle(100, 100, 50)])]));
    const r = await e.evaluate({ frame: 0 });
    expect(Object.keys(r.timings.get('a')!).sort()).toEqual(['geometry', 'placed', 'styled']);
  });
});

describe('shuffle', () => {
  it('really reorders (so the order check checks something), and repeats per seed', () => {
    const list = Array.from({ length: 12 }, (_, i) => i);
    const orders = new Set(Array.from({ length: 20 }, (_, s) => shuffled(list, s + 1).join(',')));
    expect(orders.size).toBeGreaterThan(15);
    expect(shuffled(list, 4)).toEqual(shuffled(list, 4));
    expect([...shuffled(list, 4)].sort((a, b) => a - b)).toEqual(list);
    expect(shuffled(list, undefined)).toEqual(list);
  });
});

describe('copy context', () => {
  it('seeds each copy from the document seed, object, copy and frame', () => {
    expect(hash32(1, 'a', '0', 5)).toBe(hash32(1, 'a', '0', 5));
    const seeds = new Set([hash32(1, 'a', '0', 5), hash32(2, 'a', '0', 5), hash32(1, 'b', '0', 5), hash32(1, 'a', '1', 5), hash32(1, 'a', '0', 6)]);
    expect(seeds.size).toBe(5);
  });
});

describe('the node runner', () => {
  const graph: GraphDef = {
    nodes: [
      { id: 'c', type: 'circle', x: 0, y: 0, values: { radius: 100 } },
      { id: 'p', type: 'polygon', x: 0, y: 0, values: {} },
      { id: 'u', type: 'merge', x: 0, y: 0, values: {} },
      { id: 'out', type: 'output', x: 0, y: 0, values: {} },
    ],
    edges: [
      { id: 'e1', from: 'c', fromPort: 'shapes', to: 'u', toPort: 'a' },
      { id: 'e2', from: 'p', fromPort: 'shapes', to: 'u', toPort: 'b' },
      { id: 'e3', from: 'u', fromPort: 'shapes', to: 'out', toPort: 'shapes' },
    ],
  };
  const env = { t: 0, frame: 0, width: 1080, height: 1080, params: {} };

  it('reruns only what changed, by node versions; equal contents keep theirs', () => {
    const nodes = createNodes(createGeo(1));
    expect(nodes.typeOf(graph.nodes[2]!)?.inputs.map(i => i.key)).toEqual(expect.arrayContaining(['a', 'b']));
    const r = nodes.runner();
    expect(r.run(JSON.stringify(graph), env).ran).toBe(4);
    expect(r.run(JSON.stringify(graph), env).ran).toBe(0); // the same text
    expect(r.run(JSON.stringify(structuredClone(graph)), env).ran).toBe(0); // new text, same contents
    const edited = structuredClone(graph);
    edited.nodes[0]!.values.radius = 120;
    expect(r.run(edited, env).ran).toBe(3); // the circle, the merge and the output
    expect(r.run({ ...edited }, env).ran).toBe(0); // the same node objects in a new graph
  });

  it('gives the same output whatever order inputs are evaluated in', () => {
    const plain = createNodes(createGeo(3)).runner().run(graph, env).output;
    for (let s = 1; s <= 10; s++) expect(createNodes(createGeo(3)).runner({ shuffle: s }).run(graph, env).output).toEqual(plain);
  });
});

describe('order check', () => {
  const DIR = 'tests/fixtures/projects';
  const names = JSON.parse(readFileSync(`${DIR}/index.json`, 'utf8')) as string[];
  const load = (name: string) =>
    name.startsWith('folder-')
      ? migrateV1(JSON.parse(readFileSync(`${DIR}/${name}/project.json`, 'utf8')), async p => readFileSync(`${DIR}/${name}/${p}`, 'utf8'))
      : migrateV1(JSON.parse(readFileSync(`${DIR}/${name}.json`, 'utf8')), () => Promise.reject(new Error('inline')));
  const reference = (n: string) => fromProject(JSON.parse(readFileSync(`tests/fixtures/reference-docs/${n}.json`, 'utf8')), () => Promise.reject(new Error('inline')));
  const refs = (id: string, to: string, x: number) => shapeObject(id, [circle(x, 300, 40)], [stroke(keyed(1, 4))], { modifiers: [{ id: 'm', kind: 'boolean', on: true, params: {}, inputs: { with: { ref: to } } }] });
  const shapes = shapeDoc([refs('a', 'b', 100), refs('b', 'c', 200), shapeObject('c', [circle(300, 300, 40)]), shapeObject('d', [rect(10, 10, 50, 50)], [stroke(3, { dash: { array: [4, 2], offset: fixed(0), alignToCorners: false } })])]);

  it('20 shuffled orders give byte-identical results on every fixture, S, M and a shape document', { timeout: 300_000 }, async () => {
    const docs: [string, DocumentV2][] = [...(await Promise.all(names.map(async n => [n, (await load(n)).doc] as [string, DocumentV2]))), ['S', (await reference('s')).doc], ['M', (await reference('m')).doc], ['shapes', shapes]];
    expect(docs.length).toBe(names.length + 3);
    for (const [name, doc] of docs) {
      for (const frame of [0, 37]) {
        const base = printOf(await new Evaluator(doc, { docSeed: 7 }).evaluate({ frame, export: true }));
        expect(base.length, name).toBeGreaterThan(0);
        for (let seed = 1; seed <= 20; seed++) expect(printOf(await new Evaluator(doc, { docSeed: 7 }).evaluate({ frame, export: true, shuffle: seed })), `${name} frame ${frame} shuffle ${seed}`).toBe(base);
      }
    }
  });
});
