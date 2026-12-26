import { describe, expect, it } from 'vitest';
import { colorAt } from './gradient';

// Colours as data, not styling.
const BLACK = '#000000';
const WHITE = '#ffffff';
const RED = '#ff0000';
const CLEAR_RED = '#ff000000';

describe('colorAt (the colour a new stop takes)', () => {
  it('mixes the stops on either side in sRGB', () => {
    expect(colorAt([{ offset: 0, color: BLACK }, { offset: 1, color: WHITE }], 0.5)).toBe('#808080');
    expect(colorAt([{ offset: 0.5, color: WHITE }, { offset: 0, color: BLACK }], 0.25)).toBe('#808080');
  });
  it('takes the end colour outside the stops, and the first of two stops at one place', () => {
    const stops = [{ offset: 0.2, color: RED }, { offset: 0.8, color: WHITE }];
    expect(colorAt(stops, 0)).toBe(RED);
    expect(colorAt(stops, 1)).toBe(WHITE);
    expect(colorAt([{ offset: 0.5, color: RED }, { offset: 0.5, color: WHITE }], 0.5)).toBe(RED);
  });
  it('keeps alpha when it is below 1', () => {
    expect(colorAt([{ offset: 0, color: RED }, { offset: 1, color: CLEAR_RED }], 0.5)).toBe('#ff000080');
  });
});
