import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { analyzeSketch, clampNumber, labelFromKey, mergeValues, type ParamSpec } from './params';
import { DEFAULT_PALETTES } from './palettes';

const specsOf = (code: string) => {
  const a = analyzeSketch(code);
  if (!a.ok) throw new Error(a.problem.message);
  return a.params;
};

describe('analyzeSketch', () => {
  it('reads every kind of parameter', () => {
    const params = specsOf(`export const params = {
      count: 500,
      speed: 0.5,
      trails: true,
      ink: '#ff4400',
      title: 'Hello',
      size: { value: 2, min: 0, max: 10, step: 0.5, label: 'Dot size' },
      mode: { value: 'lines', options: ['dots', 'lines'] },
    };
    function draw() {}`);
    expect(params).toEqual([
      { kind: 'number', key: 'count', label: 'Count', value: 500, step: 1 },
      { kind: 'number', key: 'speed', label: 'Speed', value: 0.5, step: 0.01 },
      { kind: 'boolean', key: 'trails', label: 'Trails', value: true },
      { kind: 'color', key: 'ink', label: 'Ink', value: '#ff4400' },
      { kind: 'text', key: 'title', label: 'Title', value: 'Hello' },
      { kind: 'number', key: 'size', label: 'Dot size', value: 2, min: 0, max: 10, step: 0.5 },
      { kind: 'select', key: 'mode', label: 'Mode', value: 'lines', options: ['dots', 'lines'] },
    ]);
  });

  it('removes export but keeps line numbers', () => {
    const code = 'export const params = { a: 1 };\nexport function draw() {}\n';
    const a = analyzeSketch(code);
    expect(a.ok).toBe(true);
    if (!a.ok) return;
    expect(a.runnable).not.toContain('export');
    expect(a.runnable.split('\n').length).toBe(code.split('\n').length);
    expect(a.runnable.length).toBe(code.length);
  });

  it('reports syntax errors with their position', () => {
    const a = analyzeSketch('function draw() {\n  let x = ;\n}');
    expect(a.ok).toBe(false);
    if (a.ok) return;
    expect(a.problem.line).toBe(2);
    expect(a.problem.column).toBeGreaterThan(0);
  });

  it.each([
    ['export default function draw() {}', 'named exports only'],
    ["import x from 'y';", 'cannot use import'],
    ['export const params = { a: 1, a: 2 };', 'a twice'],
    ['export const params = { a: { value: 1, min: 5, max: 0 } };', 'Swap them'],
    ['export const params = { a: { value: "x", options: [] } };', 'is empty'],
    ['export const params = { a: 1 + 2 };', 'plain value'],
  ])('rejects %s with a clear message', (code, message) => {
    const a = analyzeSketch(code);
    expect(a.ok).toBe(false);
    if (!a.ok) expect(a.problem.message).toContain(message);
  });
});

describe('labelFromKey', () => {
  it.each([
    ['noiseScale', 'Noise scale'],
    ['trail_length', 'Trail length'],
    ['x', 'X'],
  ])('%s becomes %s', (key, label) => expect(labelFromKey(key)).toBe(label));
});

describe('mergeValues', () => {
  const specs = specsOf(`export const params = {
    n: { value: 5, min: 0, max: 10 }, on: true, ink: '#000000', mode: { value: 'a', options: ['a', 'b'] }, t: 'x',
  };`);

  it('keeps valid user values and replaces invalid ones with defaults', () => {
    expect(mergeValues(specs, { n: 99, on: false, ink: 'red', mode: 'b', t: 3 })).toEqual({ n: 10, on: false, ink: '#000000', mode: 'b', t: 'x' });
  });

  it('drops values the sketch no longer has', () => {
    expect(mergeValues(specs, { gone: 1 })).not.toHaveProperty('gone');
  });
});

describe('clampNumber', () => {
  it('always returns a number inside the range', () => {
    fc.assert(
      fc.property(fc.double(), fc.double({ min: -1e6, max: 1e6, noNaN: true }), fc.double({ min: 0, max: 1e6, noNaN: true }), (v, min, span) => {
        const spec: Extract<ParamSpec, { kind: 'number' }> = { kind: 'number', key: 'k', label: 'K', value: min, min, max: min + span, step: 1 };
        const out = clampNumber(spec, v);
        return Number.isFinite(out) && out >= min && out <= min + span;
      }),
    );
  });
});

describe('palette params', () => {
  it('reads any bundled palette by id, and keeps it through mergeValues', () => {
    fc.assert(
      fc.property(fc.constantFrom(...DEFAULT_PALETTES), fc.constantFrom('palette', 'colours', 'ink_set'), (p, key) => {
        const a = analyzeSketch(`export const params = { ${key}: { palette: ${JSON.stringify(p.id)} } };\nfunction draw() {}`);
        expect(a.ok).toBe(true);
        if (!a.ok) return;
        expect(a.params).toEqual([{ kind: 'palette', key, label: labelFromKey(key), value: p }]);
        expect(mergeValues(a.params, {})[key]).toEqual(p);
      }),
    );
  });

  it('a label is kept', () => {
    const a = analyzeSketch(`export const params = { p: { palette: 'gac/bauhaus', label: 'Colours' } };`);
    expect(a.ok && a.params[0]).toMatchObject({ kind: 'palette', label: 'Colours' });
  });

  it('an unknown id is an error at its position', () => {
    const a = analyzeSketch(`// colours\nexport const params = {\n  palette: { palette: 'chromotome/nope' },\n};`);
    expect(a.ok).toBe(false);
    if (a.ok) return;
    expect(a.problem.message).toContain('chromotome/nope');
    expect(a.problem.line).toBe(3);
  });

  it('mergeValues keeps a valid saved palette, even one not bundled, and drops a broken one', () => {
    const a = analyzeSketch(`export const params = { palette: { palette: 'chromotome/tundra3' } };`);
    if (!a.ok) throw new Error('parse');
    const saved = { ...DEFAULT_PALETTES[3]!, id: 'wada/12', name: 'Saved' };
    expect(mergeValues(a.params, { palette: saved }).palette).toEqual(saved);
    for (const broken of ['chromotome/tundra3', 4, { ...saved, ink: 'black' }, { ...saved, weights: [] }])
      expect(mergeValues(a.params, { palette: broken as never }).palette).toEqual(a.params[0]!.value);
  });
});
