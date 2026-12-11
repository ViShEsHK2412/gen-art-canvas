import { describe, expect, it } from 'vitest';
import { formatZoom } from './sketch-viewport';

describe('formatZoom', () => {
  it.each([
    [0.01, '1%'],
    [0.046, '4.6%'],
    [0.0004, '0.1%'],
    [0.1, '10%'],
    [0.463, '46%'],
    [1, '100%'],
    [64, '6400%'],
  ])('%s shows as %s', (zoom, text) => {
    expect(formatZoom(zoom)).toBe(text);
  });

  it('never shows 0%', () => {
    expect(formatZoom(0)).toBe('0.1%');
  });
});
