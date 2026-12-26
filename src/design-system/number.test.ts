import { describe, expect, it } from 'vitest';
import { evalExpression, formatNumber, isPartialExpression } from './number';

describe('evalExpression', () => {
  it.each([
    ['120+40', 160],
    ['2*(3+4)', 14],
    [' 10 / 4 ', 2.5],
    ['-5+2', -3],
    ['--3', 3],
    ['2*-3', -6],
    ['1,5*2', 3],
    ['1e3', 1000],
    ['100-20-30', 50],
    ['8/2/2', 2],
    ['2+3*4', 14],
    ['42', 42],
  ])('%s = %d', (text, value) => {
    expect(evalExpression(text)).toBeCloseTo(value, 10);
  });

  it('reads % against its context, and refuses it without one', () => {
    expect(evalExpression('50%', { percentOf: 1920 })).toBe(960);
    expect(evalExpression('25%+10', { percentOf: 200 })).toBe(60);
    expect(evalExpression('50%')).toBeNaN();
  });

  it.each(['1/0', 'abc', '', '2+', '(1+2', '1+2)', '2**3', 'alert(1)', '1..2', '%'])('rejects %j', text => {
    expect(evalExpression(text, { percentOf: 100 })).toBeNaN();
  });

  it('tells typing in progress from an error', () => {
    for (const t of ['-', '12+', '2*(3', '.']) expect(isPartialExpression(t), t).toBe(true);
    for (const t of ['abc', '1+2)', '12']) expect(isPartialExpression(t), t).toBe(false);
  });
});

describe('formatNumber', () => {
  it('never shows -0', () => {
    expect(formatNumber(-0, 0.1)).toBe('0');
    expect(formatNumber(-0.01, 0.1)).toBe('0');
    expect(formatNumber(-0.1, 0.1)).toBe('-0.1');
  });
});
