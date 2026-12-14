import { createStore, get, set, type UseStore } from 'idb-keyval';
import type { Preset } from '@/lib/presets';

/** Thumbnails are this many pixels square. */
export const THUMB_SIZE = 256;
/** At most this many thumbnails render at once. */
export const THUMB_CONCURRENCY = 2;

/** Renders one preset's frame 0 as an image (injected: the app uses its offline renderer). */
export type RenderThumbnail = (preset: Preset, signal: AbortSignal) => Promise<Blob>;

/** FNV-1a, 32-bit, as hex: enough to tell one version of a preset's code from another. */
export function hashCode(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** The cache key: editing a preset's code makes a new key, so its old thumbnail is never shown. */
export const thumbKey = (p: Pick<Preset, 'id' | 'code'>) => `thumb:${p.id}:${hashCode(p.code)}`;

export interface ThumbnailStore {
  get(key: string): Promise<Blob | undefined>;
  set(key: string, value: Blob): Promise<void>;
}

/** The app's store: its own IndexedDB database, so clearing it never touches anything else. */
export function idbThumbnailStore(): ThumbnailStore {
  let store: UseStore | null = null;
  const db = () => (store ??= createStore('gac-thumbnails', 'thumbs'));
  return { get: key => get<Blob>(key, db()), set: (key, value) => set(key, value, db()) };
}

export interface ThumbnailCache {
  /** The thumbnail from the cache, or rendered (queued, at most 2 at once) and then cached. */
  load(preset: Preset, signal: AbortSignal): Promise<Blob>;
  /** How many were rendered and how many came from the cache, since creation. */
  stats: { renders: number; hits: number };
}

type Job = { preset: Preset; signal: AbortSignal; resolve: (b: Blob) => void; reject: (e: unknown) => void };

const idle = (fn: () => void) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(fn, { timeout: 500 }) : setTimeout(fn, 0));

/**
 * Loads preset thumbnails: from the store when the code hasn't changed, otherwise rendered in idle
 * time, first requested first (cards ask when they scroll into view, so visible ones go first).
 */
export function createThumbnailCache(render: RenderThumbnail, store: ThumbnailStore = idbThumbnailStore()): ThumbnailCache {
  const queue: Job[] = [];
  let running = 0;
  const stats = { renders: 0, hits: 0 };
  // This session's thumbnails (small WebP files), so reopening the picker skips the database read.
  const memory = new Map<string, Blob>();

  const pump = () => {
    while (running < THUMB_CONCURRENCY && queue.length) {
      const job = queue.shift()!;
      if (job.signal.aborted) {
        job.reject(job.signal.reason);
        continue;
      }
      running++;
      idle(() => {
        stats.renders++;
        render(job.preset, job.signal)
          .then(async blob => {
            memory.set(thumbKey(job.preset), blob);
            await store.set(thumbKey(job.preset), blob).catch(() => {}); // a full or blocked store only costs a re-render
            job.resolve(blob);
          }, job.reject)
          .finally(() => {
            running--;
            pump();
          });
      });
    }
  };

  return {
    stats,
    async load(preset, signal) {
      const key = thumbKey(preset);
      const cached = memory.get(key) ?? (await store.get(key).catch(() => undefined));
      if (cached) {
        memory.set(key, cached);
        stats.hits++;
        return cached;
      }
      if (signal.aborted) throw signal.reason;
      return new Promise<Blob>((resolve, reject) => {
        const job: Job = { preset, signal, resolve, reject };
        queue.push(job);
        // A card that leaves before its turn drops out of the queue.
        signal.addEventListener(
          'abort',
          () => {
            const i = queue.indexOf(job);
            if (i >= 0) {
              queue.splice(i, 1);
              reject(signal.reason);
            }
          },
          { once: true },
        );
        pump();
      });
    },
  };
}

let encoder: Worker | null = null;
let nextId = 0;
const pending = new Map<number, { resolve: (b: Blob) => void; reject: (e: Error) => void }>();

/**
 * Puts a sketch's picture on black, scaled to `size` px square, and encodes it as WebP, all in a
 * worker (one, made on first use); it takes ownership of the bitmap.
 */
export function encodeThumbnail(bitmap: ImageBitmap, size: number): Promise<Blob> {
  if (!encoder) {
    encoder = new Worker(new URL('./encode.worker.ts', import.meta.url), { type: 'module', name: 'thumbnail encoder' });
    encoder.onmessage = (e: MessageEvent<{ id: number; blob?: Blob; error?: string }>) => {
      const p = pending.get(e.data.id);
      pending.delete(e.data.id);
      if (e.data.blob) p?.resolve(e.data.blob);
      else p?.reject(new Error(e.data.error ?? 'The thumbnail could not be encoded.'));
    };
    // A worker that fails to load (or crashes) answers nothing: without this its thumbnails would stay
    // "loading" for good (found at the Phase 0 gate). Every waiting one fails, and the next starts afresh.
    encoder.onerror = () => {
      for (const p of pending.values()) p.reject(new Error('The thumbnail encoder stopped.'));
      pending.clear();
      encoder?.terminate();
      encoder = null;
    };
  }
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    encoder!.postMessage({ id, bitmap, size }, [bitmap]);
  });
}
