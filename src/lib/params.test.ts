import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { analyzeSketch, clampNumber, labelFromKey, mergeValues, type ParamSpec } from './params';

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
