import { libraryUrls } from '@/lib/libraries';
import type { LayerView as Layer } from '@/features/document/views';
import type { ParamValues } from '@/lib/params';
import { FPS } from '@/lib/sketch-types';
import { SketchHost } from './host';
import { guestUrl } from './host-pool';

/**
 * Test-only: checks that a layer's picture is a function of (code, params, seed, frame) and nothing
 * else. Each frame is drawn several ways, and every way must give the same pixels:
 * - sequential: one worker stepping one frame at a time (playing);
 * - seek: one worker jumping ahead in big batches (the preview after a seek, and export);
 * - fresh: a new worker for this frame alone;
 * - changeBack: at the frame, redraw with other values and then the original ones (catches state a
 *   sketch keeps between draws, such as a flock built once from a count).
 */
export interface RepeatRow {
  frame: number;
  sequential: number;
  seek: number;
  fresh: number;
  /** Redraw with the original values, before and after a redraw with changed values. */
  redraw: number;
  changeBack: number;
}

const FNV = (data: Uint8ClampedArray) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < data.length; i++) h = Math.imul(h ^ data[i]!, 0x01000193);
  return h >>> 0;
};

function hashBitmap(b: ImageBitmap): number {
  const ctx = new OffscreenCanvas(b.width, b.height).getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(b, 0, 0);
  return FNV(ctx.getImageData(0, 0, b.width, b.height).data);
}

/**
 * A host for the layer. `next()` resolves when the host finishes its next step or redraw (onFrame),
 * with the hash of the latest picture: steps on the way to a target send no picture at all.
 */
function open(layer: Layer) {
  let waiting: { resolve: (h: number) => void; reject: (e: Error) => void } | null = null;
  let last = -1;
  const host = new SketchHost({
    runtime: layer.runtime,
    code: layer.runnable,
    params: () => layer.values,
    seed: layer.seed,
    libraryUrl: guestUrl(layer),
    addonUrls: libraryUrls(layer.libraries, layer.runtime, layer.p5),
    frameMs: 1000 / FPS,
    density: 1,
    watchdogMs: 30_000,
    bootMs: 30_000,
    onFrame: () => {
      const w = waiting;
      waiting = null;
      w?.resolve(last);
    },
  });
  host.subscribe(bitmap => {
    last = hashBitmap(bitmap);
    bitmap.close();
  });
  host.subscribeStatus(() => {
    const s = host.getStatus();
    if (s.kind === 'error' || s.kind === 'hung') {
      const w = waiting;
      waiting = null;
      w?.reject(new Error(`${layer.name}: ${s.kind === 'error' ? s.message : `stopped responding during ${s.phase} (over ${Math.round(s.afterMs / 1000)} s)`}`));
    }
  });
  const next = () => new Promise<number>((resolve, reject) => (waiting = { resolve, reject }));
  return {
    host,
    start: () => {
      const p = next();
      host.start();
      return p;
    },
    /** Moves to `target`, `batch` frames per message, and resolves with the target's picture. */
    advance: async (target: number, batch: number) => {
      let h = -1;
      while (host.frame < target) {
        const p = next();
        host.advanceTo(target, batch);
        h = await p;
      }
      return h;
    },
    redraw: (values: ParamValues) => {
      const p = next();
      host.redraw(values);
      return p;
    },
  };
}

/** Values that differ from the layer's own: every number moved within its range, booleans flipped. */
function changed(layer: Layer): ParamValues {
  const out: ParamValues = { ...layer.values };
  for (const p of layer.params) {
    if (p.kind === 'number') {
      const lo = p.min ?? 0;
      const hi = p.max ?? lo + 1;
      out[p.key] = p.value === hi ? lo : hi;
    } else if (p.kind === 'boolean') out[p.key] = !layer.values[p.key];
  }
  return out;
}

export async function repeatCheck(layer: Layer, frames: readonly number[] = [0, 1, 30, 90]): Promise<RepeatRow[]> {
  const rows: RepeatRow[] = [];
  const seq = open(layer);
  const seek = open(layer);
  const rd = open(layer);
  try {
    let s = await seq.start();
    let k = await seek.start();
    await rd.start();
    for (const f of frames) {
      if (f > 0) {
        s = await seq.advance(f, 1);
        k = await seek.advance(f, 600);
      }
      const fresh = open(layer);
      let fr: number;
      try {
        fr = await fresh.start();
        if (f > 0) fr = await fresh.advance(f, f);
      } finally {
        fresh.host.dispose();
      }
      if (f > 0) await rd.advance(f, 600);
      const redraw = await rd.redraw(layer.values);
      await rd.redraw(changed(layer));
      const changeBack = await rd.redraw(layer.values);
      rows.push({ frame: f, sequential: s, seek: k, fresh: fr, redraw, changeBack });
    }
  } finally {
    seq.host.dispose();
    seek.host.dispose();
    rd.host.dispose();
  }
  return rows;
}

/** Test-only: the picture's hash at each frame (ascending), stepping one worker there in batches. */
export async function frameHashes(layer: Layer, frames: readonly number[]): Promise<number[]> {
  const w = open(layer);
  try {
    const out: number[] = [];
    let h = await w.start();
    for (const f of frames) {
      if (f > w.host.frame) h = await w.advance(f, Math.max(1, f - w.host.frame));
      out.push(h);
    }
    return out;
  } finally {
    w.host.dispose();
  }
}

/**
 * Test-only: how long a redraw at frame 0 takes, in ms, after the first picture, with `values` (pick
 * values that invalidate the sketch's caches, so it measures a full first frame). The median of 3.
 */
export async function redrawMs(layer: Layer, values: readonly ParamValues[]): Promise<number> {
  const w = open(layer);
  try {
    await w.start();
    const times: number[] = [];
    for (const v of values) {
      const t0 = performance.now();
      await w.redraw(v);
      times.push(performance.now() - t0);
    }
    times.sort((a, b) => a - b);
    return times[Math.floor(times.length / 2)]!;
  } finally {
    w.host.dispose();
  }
}
