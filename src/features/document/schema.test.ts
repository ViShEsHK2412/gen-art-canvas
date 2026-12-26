import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { documentV2 } from '@/test/document-arbitrary';
import { MAX_NAME, MAX_OBJECTS, MAX_STRING, parseDocument, treeProblems } from './schema';
import type { DocumentV2, Param, SketchObject } from './types';

const fixed = <V extends Param['value']>(value: V): Param<V> => ({ value, main: { kind: 'fixed' }, extras: [] });

function sketch(id: string, more: Partial<SketchObject> = {}): SketchObject {
  return {
    id,
    name: 'Sketch',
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
    params: {},
    ...more,
  };
}

const docOf = (objects: DocumentV2['objects'], root = Object.keys(objects)): DocumentV2 => ({
  format: 'gen-art-canvas',
  version: 2,
  name: 'Test',
  artboard: 'auto',
  duration: 600,
  loop: true,
  root,
  objects,
  assets: {},
  markers: [],
  guides: [],
  layoutGrid: null,
});

const problemsOf = (input: unknown) => {
  const r = parseDocument(input);
  return r.ok ? [] : r.problems;
};

describe('document v2 schema', () => {
  // Random documents are big: give the property time on a busy machine.
  it('parses every valid document back to itself, also through JSON', { timeout: 30_000 }, () => {
    fc.assert(
      fc.property(documentV2, doc => {
        const r = parseDocument(doc);
        if (!r.ok) throw new Error(r.problems.join('\n'));
        expect(r.doc).toEqual(doc);
        const viaJson = parseDocument(JSON.parse(JSON.stringify(doc)));
        expect(viaJson.ok && viaJson.doc).toEqual(doc);
      }),
      { numRuns: 200 },
    );
  });

  it(`refuses more than ${MAX_OBJECTS.toLocaleString('en')} objects, before parsing them`, () => {
    const one = sketch('a');
    const objects = Object.fromEntries(Array.from({ length: MAX_OBJECTS + 1 }, (_, i) => [`o${i}`, one]));
    const t0 = performance.now();
    expect(problemsOf(docOf(objects, []))).toEqual([`objects: A document holds at most 200,000 objects.`]);
    expect(performance.now() - t0).toBeLessThan(1000);
  });

  it('refuses more than 3 extras on a Param', () => {
    const extra = (n: number) => ({ id: `x${n}`, kind: 'noise' as const, on: true, settings: {} });
    const three = sketch('a', { params: { n: { ...fixed(1), extras: [extra(1), extra(2), extra(3)] } } });
    const four = sketch('a', { params: { n: { ...fixed(1), extras: [extra(1), extra(2), extra(3), extra(4)] } } });
    expect(problemsOf(docOf({ a: three }))).toEqual([]);
    expect(problemsOf(docOf({ a: four }))[0]).toMatch(/^objects\.a\.params\.n\.extras:/);
  });

  it('refuses numbers that are not finite', () => {
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(problemsOf(docOf({ a: sketch('a', { opacity: fixed(bad) }) }))[0]).toMatch(/^objects\.a\.opacity\.value:/);
    }
  });

  it('caps names at 120 characters and strings at 1 MB', () => {
    expect(problemsOf(docOf({ a: sketch('a', { name: 'n'.repeat(MAX_NAME) }) }))).toEqual([]);
    expect(problemsOf(docOf({ a: sketch('a', { name: 'n'.repeat(MAX_NAME + 1) }) }))[0]).toMatch(/^objects\.a\.name:/);
    expect(problemsOf(docOf({ a: sketch('a', { code: 'x'.repeat(MAX_STRING) }) }))).toEqual([]);
    expect(problemsOf(docOf({ a: sketch('a', { code: 'x'.repeat(MAX_STRING + 1) }) }))[0]).toMatch(/^objects\.a\.code:/);
  });

  it('refuses ids with a slash (they would break Param paths)', () => {
    expect(problemsOf(docOf({ 'a/b': sketch('a/b') })).length).toBeGreaterThan(0);
  });

  it('refuses two modifiers with one id (a Param path could reach only the first)', () => {
    const modifier = { id: 'm-1', kind: 'repeat', on: true, params: {}, inputs: {} };
    expect(problemsOf(docOf({ a: sketch('a', { modifiers: [modifier] }) }))).toEqual([]);
    expect(problemsOf(docOf({ a: sketch('a', { modifiers: [modifier, modifier] }) }))).toEqual(['objects.a.modifiers: Two entries share an id.']);
  });

  it('refuses markers until Phase 5 defines them', () => {
    expect(problemsOf({ ...docOf({}), markers: [{ frame: 1 }] })[0]).toMatch(/^markers\.0:/);
  });

  it('drops fields it does not know', () => {
    const r = parseDocument({ ...docOf({ a: sketch('a') }), extra: 1 });
    expect(r.ok && 'extra' in r.doc).toBe(false);
  });
});

describe('the object tree', () => {
  const strip = ({ runtime: _r, p5: _p, libraries: _l, code: _c, params: _pa, ...rest }: SketchObject) => rest;
  const groupOf = (id: string, children: string[]) => ({ ...strip(sketch(id)), kind: 'group' as const, children, isolate: false });

  it('accepts nested groups', () => {
    expect(problemsOf(docOf({ g: groupOf('g', ['a', 'h']), h: groupOf('h', ['b']), a: sketch('a'), b: sketch('b') }, ['g']))).toEqual([]);
  });

  it('finds an id filed under another key', () => {
    expect(treeProblems(docOf({ a: sketch('b') }, ['a']))).toEqual(['Object a says its id is b.']);
  });

  it('finds a dangling id, an object listed twice, an orphan and a cycle', () => {
    expect(treeProblems(docOf({ a: sketch('a') }, ['a', 'zz']))).toEqual(['The top level lists zz, which is not in the document.']);
    expect(treeProblems(docOf({ g: groupOf('g', ['a']), a: sketch('a') }, ['g', 'a']))).toEqual(['a appears more than once in the tree.']);
    expect(treeProblems(docOf({ a: sketch('a'), b: sketch('b') }, ['a']))).toEqual(['b is not in the tree.']);
    expect(treeProblems(docOf({ g: groupOf('g', ['h']), h: groupOf('h', ['g']) }, []))).toEqual(['g is not in the tree.', 'h is not in the tree.']);
  });

  it('reports tree problems through the schema', () => {
    expect(problemsOf(docOf({ a: sketch('a') }, ['a', 'zz']))).toEqual(['The top level lists zz, which is not in the document.']);
  });
});
