import { describe, expect, it } from 'vitest';
import { formatCursor, formatDensity, formatFps, formatMb, formatMs, formatRgba, hudLines } from './hud-format';

describe('HUD formatters', () => {
  it('formats times, sizes, speed and density', () => {
    expect(formatMs(0.42)).toBe('0.4 ms');
    expect(formatMs(212.6)).toBe('213 ms');
    expect(formatMb(1.5 * 1024 * 1024)).toBe('1.5 MB');
    expect(formatMb(9999 * 1024 * 1024)).toBe('9,999 MB');
    expect(formatFps(59.6, true)).toBe('60 fps');
    expect(formatFps(0, true)).toBe('0 fps');
    expect(formatFps(999, true)).toBe('999 fps');
    expect(formatFps(30, false)).toBe('Paused');
    expect(formatDensity(1)).toBe('Full 1×');
    expect(formatDensity(0.5)).toBe('50%');
  });

  it('formats the cursor and colour, including far off the artboard', () => {
    expect(formatCursor({ x: -100000.4, y: -100000.9 })).toBe('-100,001, -100,001');
    expect(formatCursor({ x: 12.7, y: 0.2 })).toBe('12, 0');
    expect(formatCursor(null)).toBe('—');
    expect(formatRgba([255, 0, 7, 128])).toBe('255 0 7 128');
    expect(formatRgba(null)).toBe('—');
  });

  it('warns above 4 contexts', () => {
    const base = { fps: 60, playing: true, slowest: null, compositeMs: 1, density: 1, cursor: null, rgba: null, bitmapBytes: 0, cacheBytes: 0 };
    expect(hudLines({ ...base, contexts: 4 }).find(l => l.label === 'Contexts')!.warn).toBe(false);
    expect(hudLines({ ...base, contexts: 16 }).find(l => l.label === 'Contexts')!.warn).toBe(true);
  });
});
