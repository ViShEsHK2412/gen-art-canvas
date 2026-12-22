// Runs the evaluator worker for the open document (1.14). It starts only once the document holds a
// Shape object (sketches and generators stay on their sketch hosts in Phase 1, DECISION 1.C), asks for
// the frame on each change, and keeps the settled runs it answers with in the picture cache.
import { useEffect, useSyncExternalStore } from 'react';
import type { DocumentStore } from '@/features/document/store';
import type { DocumentV2 } from '@/features/document/types';
import type { Ask, EvaluatorClient } from '@/features/evaluator/client';
import type { EvalResult, Rect } from '@/features/evaluator/protocol';
import { pictureCache, runKey } from '@/features/canvas/picture-cache';
import { exposeForTests } from '@/lib/dev-hook';
import { evaluated } from '@/lib/perf';

interface Clock {
  subscribe(fn: () => void): () => void;
  getState(): { frame: number; playing: boolean };
}

const hasShapes = (doc: DocumentV2) => Object.values(doc.objects).some(o => o.kind === 'shape');

/** The latest answer's runs, as the settled layer reads them (1.15). */
export interface SettledRun {
  cacheKey: string;
  below: string;
  above: string;
  rect: Rect;
  scale: number;
}

let settled: { frame: number; runs: SettledRun[]; result: EvalResult | null } = { frame: 0, runs: [], result: null };
const listeners = new Set<() => void>();
export const settledRuns = {
  get: () => settled,
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => void listeners.delete(fn);
  },
};

function take(result: EvalResult, doc: DocumentV2) {
  const runs: SettledRun[] = [];
  for (const run of result.runs) {
    const cacheKey = runKey(run.key, run.scale);
    pictureCache.set(cacheKey, run.bitmap, { rect: run.rect, scale: run.scale });
    runs.push({ cacheKey, below: run.below, above: run.above, rect: run.rect, scale: run.scale });
  }
  pictureCache.pin(runs.map(r => r.cacheKey));
  let slowest: { name: string; ms: number } | null = null;
  for (const [id, t] of Object.entries(result.timings)) {
    const ms = t.geometry + t.style + t.raster;
    if (!slowest || ms > slowest.ms) slowest = { name: doc.objects[id]?.name ?? id, ms };
  }
  evaluated.slowest = slowest;
  evaluated.objects = Object.keys(result.timings).length;
  settled = { frame: result.frame, runs, result };
  for (const fn of listeners) fn();
}

/**
 * The world rect the evaluator draws: the whole artboard, at the zoom that fits it in the window, until
 * 1.15 passes the camera's own view. Drawing a 4K artboard at 100% would put each run near 33 MB.
 */
function askFor(doc: DocumentV2, frame: number): Ask {
  const { width, height } = doc.artboard === 'auto' ? { width: 1080, height: 1080 } : doc.artboard;
  const zoom = Math.min(1, (globalThis.innerWidth || width) / width, (globalThis.innerHeight || height) / height);
  return { docVersion: 0, frame, view: { rect: { x: 0, y: 0, w: width, h: height }, zoom, dpr: globalThis.devicePixelRatio || 1, density: 1 }, live: [], previews: [] };
}

export function useEvaluator(store: Pick<DocumentStore, 'getState' | 'subscribe' | 'onPatches'>, clock: Clock): void {
  const active = useSyncExternalStore(store.subscribe, () => hasShapes(store.getState().doc));
  useEffect(() => {
    if (!active) return;
    // The client (and comlink) load with the first Shape: documents without one never fetch them.
    let client: EvaluatorClient | null = null;
    let gone = false;
    void import('@/features/evaluator/client').then(m => {
      if (gone) return;
      client = m.createEvaluatorClient(store, r => take(r, store.getState().doc));
      ask();
    });
    const ask = (draft = false) => client?.request(askFor(store.getState().doc, clock.getState().frame), { draft });
    let frame = clock.getState().frame;
    const offClock = clock.subscribe(() => {
      const s = clock.getState();
      if (s.frame === frame) return;
      frame = s.frame;
      // A scrub (paused) is a draft until it rests; playing asks for each frame in full.
      ask(!s.playing);
    });
    const offDoc = store.onPatches(() => ask());
    ask();
    exposeForTests('evaluator', { ask, settled: settledRuns.get, cache: pictureCache });
    return () => {
      gone = true;
      offClock();
      offDoc();
      client?.dispose();
      client = null;
      evaluated.slowest = null;
      evaluated.objects = 0;
    };
  }, [active, store, clock]);
}
