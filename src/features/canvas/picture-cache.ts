// The picture cache (1.14): settled runs and crisp frames, kept by key until their bytes pass the cap.
// Least recently used goes first (a Map keeps insertion order; a read moves the key to the end).
// Pictures the frame on screen uses are pinned and never evicted. Evicted bitmaps are closed.
//   run:<key>:<version>:<scaleBucket>      crisp:<id>:<frame>:<density>

export const MB = 1024 * 1024;
export const CACHE_DEFAULT = 256 * MB;
export const CACHE_MIN = 128 * MB;
export const CACHE_MAX = 1024 * MB;
export const CACHE_SIZES = [128, 256, 512, 1024].map(n => n * MB);

export interface Picture {
  bitmap: ImageBitmap;
  /** Anything the reader needs to place it (the rect a run covers, its scale). */
  meta?: unknown;
}

interface Entry extends Picture {
  bytes: number;
}

/** Scales within a factor of √2 share a bucket, so a small zoom reuses the picture it has. */
export const scaleBucket = (scale: number) => Math.round(Math.log2(scale) * 2);

export const runKey = (key: string, scale: number) => `run:${key}:${scaleBucket(scale)}`;
export const crispKey = (id: string, frame: number, density: number) => `crisp:${id}:${frame}:${density}`;

export class PictureCache {
  private entries = new Map<string, Entry>();
  private pinned = new Set<string>();
  /** Pictures a sprite shows outside the evaluator's frame (a crisp layer, 1.16): kept until released. */
  private held = new Set<string>();
  private _bytes = 0;
  private _cap: number;
  private listeners = new Set<() => void>();

  constructor(cap = CACHE_DEFAULT) {
    this._cap = clampCap(cap);
  }

  get bytes(): number {
    return this._bytes;
  }

  get cap(): number {
    return this._cap;
  }

  set cap(bytes: number) {
    this._cap = clampCap(bytes);
    this.evict();
  }

  get size(): number {
    return this.entries.size;
  }

  has(key: string): boolean {
    return this.entries.has(key);
  }

  /** The picture, now the most recently used. */
  get(key: string): Picture | undefined {
    const e = this.entries.get(key);
    if (!e) return undefined;
    this.entries.delete(key);
    this.entries.set(key, e);
    return e;
  }

  /** Keeps a picture; one already under the key is closed. Then evicts down to the cap. */
  set(key: string, bitmap: ImageBitmap, meta?: unknown): void {
    this.delete(key);
    const bytes = bitmap.width * bitmap.height * 4;
    this.entries.set(key, { bitmap, meta, bytes });
    this._bytes += bytes;
    this.evict();
    this.changed();
  }

  delete(key: string): void {
    const e = this.entries.get(key);
    if (!e) return;
    this.entries.delete(key);
    this._bytes -= e.bytes;
    e.bitmap.close();
    this.changed();
  }

  /**
   * The keys the frame on screen uses: these stay, whatever the cap. `also` adds to the pinned keys
   * instead: an answer pins its keys before storing its pictures, so storing one never evicts another
   * of the same answer (51 full-screen runs of L are more than the default cap).
   */
  pin(keys: Iterable<string>, also = false): void {
    this.pinned = also ? new Set([...this.pinned, ...keys]) : new Set(keys);
    this.evict();
  }

  isPinned(key: string): boolean {
    return this.pinned.has(key) || this.held.has(key);
  }

  /** Keeps `key` whatever the cap until `release`: a sprite on screen borrows its bitmap. */
  hold(key: string): void {
    this.held.add(key);
  }

  release(key: string): void {
    if (this.held.delete(key)) this.evict();
  }

  clear(): void {
    for (const e of this.entries.values()) e.bitmap.close();
    this.entries.clear();
    this._bytes = 0;
    this.changed();
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private evict(): void {
    if (this._bytes <= this._cap) return;
    for (const [key, e] of this.entries) {
      if (this._bytes <= this._cap) break;
      if (this.pinned.has(key) || this.held.has(key)) continue;
      this.entries.delete(key);
      this._bytes -= e.bytes;
      e.bitmap.close();
    }
    this.changed();
  }

  private changed(): void {
    for (const fn of this.listeners) fn();
  }
}

function clampCap(bytes: number): number {
  return Math.min(CACHE_MAX, Math.max(CACHE_MIN, bytes));
}

const CAP_KEY = 'gac:picture-cache-mb';

/** The cap saved on this machine (a View menu setting, not part of any project). */
function savedCap(): number {
  try {
    const mb = Number(globalThis.localStorage?.getItem(CAP_KEY));
    return CACHE_SIZES.includes(mb * MB) ? mb * MB : CACHE_DEFAULT;
  } catch {
    return CACHE_DEFAULT;
  }
}

/** The app's one picture cache. */
export const pictureCache = new PictureCache(savedCap());

/** Sets and saves the cap (View menu: 128 MB to 1 GB). */
export function setCacheCap(bytes: number): void {
  pictureCache.cap = bytes;
  try {
    globalThis.localStorage?.setItem(CAP_KEY, String(pictureCache.cap / MB));
  } catch {
    // Private mode: the setting lasts for this session.
  }
}
