import { describe, expect, it } from 'vitest';
import { splitRows } from './section-rows';

const row = (name: string, more = false, changed = false) => ({ name, more, changed });
const names = (rows: { name: string }[]) => rows.map(r => r.name);

describe('splitRows', () => {
  it('shows at most five core rows and folds the rest with the More rows', () => {
    const rows = [row('a'), row('b'), row('c'), row('d'), row('e'), row('f'), row('m', true)];
    const out = splitRows(rows, 5);
    expect(names(out.shown)).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(names(out.folded)).toEqual(['f', 'm']);
    expect(out.lifted).toBe(0);
  });

  it('lifts changed or driven rows above the fold, in their order, after the core rows', () => {
    const rows = [row('m1', true, true), row('a'), row('m2', true), row('b', false, true), row('c'), row('d'), row('e'), row('f', false, true)];
    const out = splitRows(rows, 5);
    expect(names(out.shown)).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'm1']);
    expect(names(out.folded)).toEqual(['m2']);
    expect(out.lifted).toBe(2);
  });

  it('folds nothing when nothing is over the cap or marked More', () => {
    const out = splitRows([row('a'), row('b')], 5);
    expect(out.folded).toEqual([]);
  });
});
