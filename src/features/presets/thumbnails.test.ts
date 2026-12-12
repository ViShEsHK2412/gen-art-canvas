import { describe, expect, it } from 'vitest';
import { createThumbnailCache, hashCode, thumbKey, type ThumbnailStore } from './thumbnails';
import type { Preset } from '@/lib/presets';

const preset = (id: string, code = `// ${id}`): Preset => ({ id, name: id, runtime: 'canvas', description: '', code });
const memory = (): ThumbnailStore & { map: Map<string, Blob> } => {
  const map = new Map<string, Blob>();
  return { map, get: async k => map.get(k), set: async (k, v) => void map.set(k, v) };
};

describe('thumbnail cache', () => {
  it('keys by id and a hash of the code', () => {
    expect(thumbKey(preset('a', 'x'))).toBe(`thumb:a:${hashCode('x')}`);
    expect(hashCode('x')).not.toBe(hashCode('y'));
    expect(hashCode('')).toMatch(/^[0-9a-f]{8}$/);
  });

  it('renders once, then serves the cache; changed code renders again', async () => {
    const store = memory();
    let renders = 0;
    const cache = createThumbnailCache(async p => (renders++, new Blob([p.code])), store);
    const signal = new AbortController().signal;
    await cache.load(preset('a'), signal);
    await cache.load(preset('a'), signal);
    expect(renders).toBe(1);
    expect(cache.stats).toEqual({ renders: 1, hits: 1 });
    await cache.load(preset('a', '// edited'), signal);
    expect(renders).toBe(2);
  });

  it('never renders more than two at once, in the order asked', async () => {
    let live = 0;
    let peak = 0;
    const order: string[] = [];
    const cache = createThumbnailCache(async p => {
      live++;
      peak = Math.max(peak, live);
      order.push(p.id);
      await new Promise(r => setTimeout(r, 10));
      live--;
      return new Blob([p.id]);
    }, memory());
    const signal = new AbortController().signal;
    await Promise.all(['a', 'b', 'c', 'd', 'e'].map(id => cache.load(preset(id), signal)));
    expect(peak).toBe(2);
    expect(order).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('a request aborted while queued is dropped and never rendered', async () => {
    const rendered: string[] = [];
    const cache = createThumbnailCache(async p => {
      rendered.push(p.id);
      await new Promise(r => setTimeout(r, 10));
      return new Blob([p.id]);
    }, memory());
    const keep = new AbortController().signal;
    const gone = new AbortController();
    const all = [cache.load(preset('a'), keep), cache.load(preset('b'), keep), cache.load(preset('c'), gone.signal).catch(() => 'aborted'), cache.load(preset('d'), keep)];
    gone.abort();
    expect(await all[2]).toBe('aborted');
    await Promise.all([all[0], all[1], all[3]]);
    expect(rendered).toEqual(['a', 'b', 'd']);
  });
});
