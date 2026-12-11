import { describe, expect, it } from 'vitest';
import { paceNote } from './status-bar';

describe('paceNote', () => {
  it('says nothing at full speed or without a slow layer', () => {
    expect(paceNote(60, null)).toBeNull();
    expect(paceNote(60, { name: 'Flow', ms: 11.9, p5: false })).toBeNull();
  });

  it('names the slow layer, its cost and the playback speed', () => {
    expect(paceNote(30, { name: 'Flow', ms: 33.2, p5: false })).toBe(
      'Flow needs 33 ms a frame, so playback runs at 0.5× (60 fps needs under 16 ms). Exports still get every frame.',
    );
  });

  it('suggests q5 for p5 layers and shows two decimals below 0.1×', () => {
    const note = paceNote(3, { name: 'Brush', ms: 400, p5: true });
    expect(note).toContain('0.05×');
    expect(note).toContain('q5 (Inspector, Version)');
  });
});
