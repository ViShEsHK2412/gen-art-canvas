import { describe, expect, it, vi } from 'vitest';
import { CACHE_DEFAULT, CACHE_MAX, CACHE_MIN, MB, PictureCache, runKey, scaleBucket } from './picture-cache';

const bitmap = (w: number, h: number) => ({ width: w, height: h, close: vi.fn() }) as unknown as ImageBitmap & { close: ReturnType<typeof vi.fn> };
/** A picture of exactly `mb` megabytes. */
const ofMb = (mb: number) => bitmap(1024, 256 * mb);

describe('the picture cache', () => {
  it('evicts the least recently used past its cap, closing what it drops', () => {
    const c = new PictureCache(128 * MB);
    const a = ofMb(50), b = ofMb(50), d = ofMb(50);
    c.set('a', a);
    c.set('b', b);
    c.get('a'); // a is now the most recent
    c.set('d', d);
    expect(c.has('b')).toBe(false);
    expect(b.close).toHaveBeenCalledOnce();
    expect(c.has('a') && c.has('d')).toBe(true);
    expect(c.bytes).toBe(100 * MB);
  });

  it('never evicts pinned pictures, and comes back under the cap once they are unpinned', () => {
    const c = new PictureCache(128 * MB);
    c.set('a', ofMb(100));
    c.pin(['a']);
    c.set('b', ofMb(100));
    expect(c.has('a')).toBe(true);
    expect(c.has('b')).toBe(false); // over the cap: the unpinned newcomer goes
    c.pin([]);
    c.set('c', ofMb(10));
    expect(c.bytes).toBeLessThanOrEqual(128 * MB);
  });

  it('never exceeds 256 MB in an L-doc scenario (50 runs a frame, 300 frames of panning)', () => {
    const c = new PictureCache();
    let peak = 0;
    for (let f = 0; f < 300; f++) {
      const keys: string[] = [];
      for (let r = 0; r < 50; r++) {
        const key = runKey(`run${r}:${f}`, 1 + (f % 7) / 10);
        c.set(key, bitmap(400 + r, 300));
        keys.push(key);
      }
      c.pin(keys);
      peak = Math.max(peak, c.bytes);
    }
    expect(peak).toBeLessThanOrEqual(CACHE_DEFAULT);
  });

  it('replaces a picture under the same key, and clamps its cap to 128 MB–1 GB', () => {
    const c = new PictureCache();
    const old = ofMb(1);
    c.set('k', old);
    c.set('k', ofMb(2));
    expect(old.close).toHaveBeenCalledOnce();
    expect(c.bytes).toBe(2 * MB);
    c.cap = 1;
    expect(c.cap).toBe(CACHE_MIN);
    c.cap = 1e12;
    expect(c.cap).toBe(CACHE_MAX);
  });

  it('keeps a held picture over the cap until released (1.16), and an answer pins its keys before storing', () => {
    const c = new PictureCache(CACHE_MIN);
    const crisp = ofMb(100);
    c.set('crisp', crisp);
    c.hold('crisp');
    // The evaluator's next frame pins other keys: the held one stays.
    c.pin(['a']);
    c.set('a', ofMb(100));
    c.set('b', ofMb(100));
    expect(c.has('crisp')).toBe(true);
    expect(crisp.close).not.toHaveBeenCalled();
    c.release('crisp');
    expect(c.has('crisp')).toBe(false);
    expect(crisp.close).toHaveBeenCalledOnce();
    // pin(keys, true) adds to the pinned keys instead of replacing them.
    c.pin(['x'], true);
    expect(c.isPinned('a') && c.isPinned('x')).toBe(true);
  });

  it('scales within √2 share a bucket', () => {
    expect(scaleBucket(1)).toBe(scaleBucket(1.1));
    expect(scaleBucket(1)).not.toBe(scaleBucket(2));
  });
});
