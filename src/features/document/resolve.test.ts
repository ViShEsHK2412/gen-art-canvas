import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { analyzeSketch, type ParamSpec } from '@/lib/params';
import { fromProjectFile } from '@/lib/project-file';
import { paramsAt, transformAt } from '@/test/v1-sample';
import { canKey } from './meta';
import { metaFromSpec, specOf } from './meta-registry';
import { migrateV1 } from './migrate';
import { contextAt, registerController, resolveObjectParams, resolveParam, resolveTransform } from './resolve';
import type { GeneratorObject, Param, SketchObject } from './types';
import { docView, layerParamsAt, layerTransformAt } from './views';

type CodeObject = SketchObject | GeneratorObject;

const DIR = 'tests/fixtures/projects';
const noFiles = () => Promise.reject(new Error('inline'));
function fixture(name: string): { raw: unknown; readCode: (path: string) => Promise<string> } {
  if (!name.startsWith('folder-')) return { raw: JSON.parse(readFileSync(`${DIR}/${name}.json`, 'utf8')), readCode: noFiles };
  return { raw: JSON.parse(readFileSync(`${DIR}/${name}/project.json`, 'utf8')), readCode: async path => readFileSync(`${DIR}/${name}/${path}`, 'utf8') };
}

describe('the shared resolver equals paramsAt and transformAt', () => {
  const names = JSON.parse(readFileSync(`${DIR}/index.json`, 'utf8')) as string[];
  for (const name of names) {
    it(`${name}: every layer, frames 0 to the end in steps of 7`, async () => {
      const { raw, readCode } = fixture(name);
      const { doc: v1 } = await fromProjectFile(raw, readCode);
      const { doc: v2, session } = await migrateV1(raw, readCode);
      let checked = 0;
      const view = docView(v2, session);
      for (const l of v1.layers) {
        const lv = view.layers.find(x => x.id === l.id)!;
        const tracks = v1.tracks.filter(t => t.layerId === l.id);
        const o = v2.objects[l.id] as CodeObject;
        const metas = Object.fromEntries((session.objects[l.id]?.specs ?? []).map(s => [s.key, metaFromSpec(s)]));
        for (let f = 0; f <= v1.duration; f += 7) {
          const want = paramsAt(l.params, l.values, tracks, f);
          // What the surfaces read: the view resolvers, through the layer's object.
          expect(layerParamsAt(lv, f)).toEqual(want);
          expect(layerTransformAt(lv, f)).toEqual(transformAt(l.transform, tracks, f));
          // A layer made outside a document (a preset, a state page): its tracks as keys.
          expect(layerParamsAt(l, f, tracks)).toEqual(want);
          expect(layerTransformAt(l, f, tracks)).toEqual(transformAt(l.transform, tracks, f));
          // The v2 document's own Params, through the same resolver.
          const own = resolveObjectParams(o.params, metas, contextAt(f, o.id, o.seed));
          for (const spec of l.params) if (!(o.kind === 'generator' && spec.key === 'graph')) expect(own[spec.key], `${l.name}.${spec.key} at ${f}`).toEqual(want[spec.key]);
          expect(resolveTransform(o.transform, contextAt(f, o.id))).toEqual(transformAt(l.transform, tracks, f));
          checked++;
        }
      }
      expect(checked).toBeGreaterThan(0);
    });
  }
});

describe('param metadata from code', () => {
  const specsOf = (code: string): ParamSpec[] => {
    const a = analyzeSketch(code);
    if (!a.ok) throw new Error(a.problem.message);
    return a.params;
  };

  it('reads Godot-style hints: a soft range inside the hard one, unit, exp, group, description', () => {
    const [size] = specsOf(`export const params = { size: { value: 5, softMin: 0, softMax: 10, min: -100, max: 100, unit: 'length', exp: true, group: 'Shape', description: 'How big', varyPerCopy: true } };`);
    expect(size).toMatchObject({ kind: 'number', value: 5, min: -100, max: 100, softMin: 0, softMax: 10, unit: 'length', exp: true, group: 'Shape', description: 'How big', varyPerCopy: true });
    const meta = metaFromSpec(size!);
    expect(meta).toMatchObject({ range: [-100, 100], softRange: [0, 10], unit: 'length', exponential: true, group: 'Shape', description: 'How big', varyPerCopy: true, tier: 'core' });
  });

  it('a soft range defaults to the range, and is kept inside it', () => {
    const [a, b] = specsOf(`export const params = { a: { value: 1, min: 0, max: 4 }, b: { value: 1, min: 0, max: 4, softMin: -5, softMax: 9, unit: 'parsecs' } };`);
    expect(metaFromSpec(a!).softRange).toEqual([0, 4]);
    expect(b).toMatchObject({ softMin: 0, softMax: 4 });
    expect(b).not.toHaveProperty('unit'); // unknown units are ignored, not an error
  });

  it('more: true gives tier more; a spec without hints is unchanged', () => {
    const [a, b] = specsOf(`export const params = { a: { value: 1, more: true }, b: 3 };`);
    expect(metaFromSpec(a!).tier).toBe('more');
    expect(metaFromSpec(b!).tier).toBe('core');
    expect(b).toEqual({ kind: 'number', key: 'b', label: 'B', value: 3, step: 1 });
  });

  it('specOf gives back the spec a meta came from, missing bounds included', () => {
    for (const spec of specsOf(`export const params = { a: { value: 1, min: 0, step: 0.5 }, b: 2.5, c: 'x', d: '#ff0000', e: { value: 'u', options: ['u', 'v'] }, f: true };`)) {
      const back = specOf(metaFromSpec(spec));
      expect(back).toMatchObject({ kind: spec.kind, key: spec.key, value: spec.value });
      if (spec.kind === 'number' && back.kind === 'number') expect([back.min, back.max, back.step]).toEqual([spec.min, spec.max, spec.step]);
    }
  });
});

describe('palettes and controllers', () => {
  const paletteSpec = (): ParamSpec => {
    const a = analyzeSketch(`export const params = { palette: { palette: 'chromotome/tundra3' } };`);
    if (!a.ok) throw new Error('no');
    return a.params[0]!;
  };

  it('a palette resolves to its palette object and is never keyed', () => {
    const spec = paletteSpec();
    const meta = metaFromSpec(spec);
    expect(canKey(meta)).toBe(false);
    const saved = { ...(spec.value as object), id: 'wada/42', name: 'From a lazy library' } as Param['value'];
    const p: Param = { value: saved, main: { kind: 'keys' }, keys: [{ id: 'k', frame: 0, value: spec.value as Param['value'], ease: 'linear' }], extras: [] };
    expect(resolveParam(p, meta, contextAt(10))).toBe(saved);
  });

  it('a saved palette from a lazy library survives opening, as mergeValues keeps it', async () => {
    const spec = paletteSpec();
    const saved = { ...(spec.value as object), id: 'wada/42', name: 'From a lazy library', accents: ['#123456'], weights: [1] };
    const code = `export const params = { palette: { palette: 'chromotome/tundra3' } };\nexport function draw() {}`;
    const raw = { format: 'gen-art-canvas', version: 1, name: 'P', savedAt: '', artboard: 'auto', duration: 60, loop: true, tracks: [], layers: [{ id: 'a', name: 'A', runtime: 'canvas', p5: '2', code, seed: 1, visible: true, locked: false, opacity: 1, blend: 'normal', values: { palette: saved } }] };
    const { doc, session } = await migrateV1(raw, noFiles);
    const o = doc.objects.a as CodeObject;
    const metas = Object.fromEntries(session.objects.a!.specs.map(s => [s.key, metaFromSpec(s)]));
    expect(resolveObjectParams(o.params, metas, contextAt(0)).palette).toEqual(saved);
  });

  it('an unknown controller gives the fixed value and says it comes in Phase 5; a registered one runs', () => {
    const meta = metaFromSpec({ kind: 'number', key: 'n', label: 'N', value: 0, min: 0, max: 10, step: 1 });
    const told: string[] = [];
    const p: Param = { value: 4, main: { kind: 'formula', source: 't * 2' }, extras: [{ id: 'e', kind: 'noise', on: true, settings: {} }], keys: [], };
    expect(resolveParam(p, meta, { ...contextAt(0), report: m => told.push(m) })).toBe(4);
    expect(told.join(' ')).toMatch(/"formula" comes in Phase 5/);
    expect(told.join(' ')).toMatch(/"noise" comes in Phase 5/);
    registerController('test-double', (_p, _m, ctx) => ctx.frame * 3);
    // The range clamp comes last.
    expect(resolveParam({ ...p, main: { kind: 'test-double' } as unknown as Param['main'], extras: [] }, meta, contextAt(2))).toBe(6);
    expect(resolveParam({ ...p, main: { kind: 'test-double' } as unknown as Param['main'], extras: [] }, meta, contextAt(9))).toBe(10);
  });
});
