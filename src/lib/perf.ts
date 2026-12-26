/**
 * Speed measurements the app keeps about itself: named marks, frame timing, live GPU contexts and
 * bitmap memory. The HUD (0.12) and the Playwright speed tests read them; they cost a few numbers.
 */

const PREFIX = 'gac:';

export function mark(name: string): void {
  performance.mark(PREFIX + name);
}

/** Milliseconds since `start` (a mark name), recorded as a measure. */
export function measure(name: string, start: string): number {
  return performance.measure(PREFIX + name, PREFIX + start).duration;
}

/** A fixed-size ring of numbers with mean and percentiles. */
export class Ring {
  private values: Float64Array;
  private next = 0;
  private count = 0;

  constructor(readonly size: number) {
    this.values = new Float64Array(size);
  }

  push(v: number): void {
    this.values[this.next] = v;
    this.next = (this.next + 1) % this.size;
    this.count = Math.min(this.count + 1, this.size);
  }

  get length(): number {
    return this.count;
  }

  mean(): number {
    if (!this.count) return 0;
    let s = 0;
    for (let i = 0; i < this.count; i++) s += this.values[i]!;
    return s / this.count;
  }

  /** The p-th percentile (0–100), nearest rank. 0 when empty. */
  percentile(p: number): number {
    if (!this.count) return 0;
    const sorted = Array.from(this.values.subarray(0, this.count)).sort((a, b) => a - b);
    const rank = Math.ceil((Math.min(100, Math.max(0, p)) / 100) * this.count);
    return sorted[Math.max(0, rank - 1)]!;
  }

  clear(): void {
    this.next = 0;
    this.count = 0;
  }
}

/** Time between the frames the canvas draws: the last 120, with fps and p95. */
export const frameDeltas = new Ring(120);
/** Main-thread time spent drawing each of those frames (the canvas render call), in ms. */
export const frameWork = new Ring(120);

export interface FrameStats {
  fps: number;
  p95: number;
}

export function frameStats(): FrameStats {
  const mean = frameDeltas.mean();
  return { fps: mean > 0 ? 1000 / mean : 0, p95: frameDeltas.percentile(95) };
}

export type ContextKind = 'viewport' | 'pixi-layer';

/**
 * The live WebGL contexts the app aims to stay within (DECISION 1.E): the canvas and three PixiJS
 * layers. Browsers drop the oldest context past about 16, and every context costs GPU memory.
 */
export const CONTEXT_BUDGET = 4;

/** Live WebGL contexts by owner. Browsers allow about 16 per page before dropping the oldest. */
class ContextCounter {
  private counts = new Map<ContextKind, number>();
  private highest = 0;

  acquire(kind: ContextKind): void {
    this.counts.set(kind, (this.counts.get(kind) ?? 0) + 1);
    this.highest = Math.max(this.highest, this.live());
  }

  private losses = 0;

  /** A context was lost (and is being rebuilt). */
  lost(_kind: ContextKind): void {
    this.losses++;
  }

  /** Contexts lost since the page loaded. */
  lostCount(): number {
    return this.losses;
  }

  /** The most contexts alive at once since the page loaded. */
  peak(): number {
    return this.highest;
  }

  /** Never goes below zero, so a double release cannot hide a later leak. */
  release(kind: ContextKind): void {
    this.counts.set(kind, Math.max(0, (this.counts.get(kind) ?? 0) - 1));
  }

  /** More contexts alive than the budget: the HUD warns. */
  overBudget(): boolean {
    return this.live() > CONTEXT_BUDGET;
  }

  live(kind?: ContextKind): number {
    if (kind) return this.counts.get(kind) ?? 0;
    let n = 0;
    for (const v of this.counts.values()) n += v;
    return n;
  }
}

export const contexts = new ContextCounter();

/** Bytes of ImageBitmaps the main thread currently holds (width × height × 4 each). */
export const owned = {
  bytes: 0,
  add(width: number, height: number): void {
    this.bytes += width * height * 4;
  },
  remove(width: number, height: number): void {
    this.bytes = Math.max(0, this.bytes - width * height * 4);
  },
};

/** Pictures held for the interface, in bytes once decoded: the HUD's cache line adds them to the snapshot ring. */
export const cached = { thumbnails: 0, pictures: 0 };

/** The evaluator's slowest object in its last answer (geometry, style and raster), for the HUD. */
/** The evaluator's last answer: its slowest object, objects computed, and drawn objects shown or culled off-screen (2.5). */
export const evaluated: { slowest: { name: string; ms: number } | null; objects: number; drawn: number; culled: number } = { slowest: null, objects: 0, drawn: 0, culled: 0 };

/** React commits per panel, counted by a dev-only <Profiler>, for "no commit during a gesture" checks. */
export const commits: Record<string, number> = {};

/**
 * Interface work per applied scrub frame (ms): the once-a-frame dispatch, the store's listeners and
 * React's render of what changed (1.5). The canvas pipeline after that is measured on its own.
 */
export const scrubWork = new Ring(240);
