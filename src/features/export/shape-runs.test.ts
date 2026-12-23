import { describe, expect, it } from 'vitest';
import type { ComposeItem } from '@/lib/compose';
import { mergeRuns, type ShapeRun } from './shape-runs';

const item = (name: string) => ({ bitmap: { name } as unknown as ImageBitmap, opacity: 1, blend: 'normal' }) as ComposeItem;
const names = (items: ComposeItem[]) => items.map(i => (i.bitmap as unknown as { name: string }).name);
const run = (below: string): ShapeRun => ({ below, item: item(`run@${below}`) });

describe('mergeRuns', () => {
  it('places each run where its bottom object sits among the sketch layers', () => {
    const order = ['a', 's1', 'b', 'c', 's2', 'd'];
    expect(names(mergeRuns([item('s1'), item('s2')], ['s1', 's2'], [run('d'), run('a'), run('b')], order))).toEqual(['run@a', 's1', 'run@b', 's2', 'run@d']);
  });
  it('keeps the sketch pictures when there are no runs, and the runs when there are no sketches', () => {
    expect(names(mergeRuns([item('s1'), item('s2')], ['s1', 's2'], [], ['s1', 's2']))).toEqual(['s1', 's2']);
    expect(names(mergeRuns([], [], [run('b'), run('a')], ['a', 'x', 'b']))).toEqual(['run@a', 'run@b']);
  });
  it('a picture whose layer is not in the order stays just after the one below it', () => {
    expect(names(mergeRuns([item('s1'), item('ghost'), item('s2')], ['s1', 'ghost', 's2'], [run('b')], ['s1', 'b', 's2']))).toEqual(['s1', 'ghost', 'run@b', 's2']);
  });
});
