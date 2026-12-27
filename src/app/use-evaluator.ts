// Runs the evaluator worker for the open document (1.14). It starts only once the document holds a
// Shape object (sketches and generators stay on their sketch hosts in Phase 1, DECISION 1.C), asks for
// the frame on each change, and keeps the settled runs it answers with in the picture cache.
import { useEffect, useSyncExternalStore } from 'react';
import type { DocumentStore } from '@/features/document/store';
import type { DocumentV2 } from '@/features/document/types';
import type { Ask, EvaluatorClient } from '@/features/evaluator/client';

/** The same idle wait as the client's final request (client.ts), kept here so the client loads lazily. */
const FINAL_AFTER_MS = 150;
import { runId, type EvalResult, type Rect } from '@/features/evaluator/protocol';
import { placementMatrix } from '@/features/evaluator/matrix';
import type { Param } from '@/features/document/types';
import { pictureCache, runKey } from '@/features/canvas/picture-cache';
import type { Camera } from '@/features/canvas/camera';
import { display, visibleRect } from '@/features/canvas/display';
import { previewDensity, quality } from '@/features/canvas/crisp';
import type { RunView } from '@/features/canvas/settled-layer';
import type { LiveDraw } from '@/features/canvas/live-layer';
import { exposeForTests } from '@/lib/dev-hook';
import { evaluated } from '@/lib/perf';
import { sceneIndex } from '@/features/canvas/scene';
import { hitTest } from '@/features/tools/hit-test';

interface Clock {
  subscribe(fn: () => void): () => void;
  getState(): { frame: number; playing: boolean };
}

/**
 * Whether the document holds a Shape. Asked on every store change: a scan of L's 10,000 objects on each
 * drag frame cost 2 ms, so the last Shape found answers first, and the scan runs only when it is gone.
 */
let witness: string | undefined;
const hasShapes = (doc: DocumentV2) => {
  if (witness && doc.objects[witness]?.kind === 'shape') return true;
  witness = Object.keys(doc.objects).find(id => doc.objects[id]!.kind === 'shape');
  return witness !== undefined;
};

/** The latest answer's runs, as the settled layer reads them (1.15). */
export interface SettledRun {
  /** The run picture's identity (`runId`), sent back as `have` so the worker skips it. */
  id: string;
  cacheKey: string;
  below: string;
  above: string;
  rect: Rect;
  scale: number;
}

let settled: { frame: number; runs: SettledRun[]; views: RunView[]; live: LiveDraw[]; result: EvalResult | null } = { frame: 0, runs: [], views: [], live: [], result: null };
const listeners = new Set<() => void>();
export const settledRuns = {
  get: () => settled,
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => void listeners.delete(fn);
  },
};

/**
 * The Shapes' placed bounds from the latest answer go into the scene index (canvas/scene.ts); only boxes
 * that changed move. Sketch layers are the viewport's to index, so they are left alone here.
 */
let indexed = new Set<string>();
let lastBounds: { bounds: Float32Array; order: readonly string[] } | null = null;
const sameOrder = (a: readonly string[], b: readonly string[]) => a === b || (a.length === b.length && a.every((id, i) => id === b[i]));
function indexBounds(result: EvalResult, doc: DocumentV2): void {
  const b = result.bounds;
  const was = lastBounds;
  lastBounds = { bounds: b, order: result.order };
  // The same objects in the same order (a drag's answers): only the boxes that changed move, the
  // moving one at most. Otherwise every Shape is placed again and the gone ones leave.
  const sameEntries = (w: Float32Array) => {
    for (let i = 0; i < b.length; i += 5) if (b[i] !== w[i]) return false;
    return true;
  };
  if (was && was.bounds.length === b.length && sameOrder(was.order, result.order) && sameEntries(was.bounds)) {
    for (let i = 0; i < b.length; i += 5) {
      if (b[i + 1] === was.bounds[i + 1] && b[i + 2] === was.bounds[i + 2] && b[i + 3] === was.bounds[i + 3] && b[i + 4] === was.bounds[i + 4]) continue;
      const id = result.order[b[i]!]!;
      if (indexed.has(id)) sceneIndex.update(id, { x: b[i + 1]!, y: b[i + 2]!, w: b[i + 3]! - b[i + 1]!, h: b[i + 4]! - b[i + 2]! });
    }
    return;
  }
  const seen = new Set<string>();
  for (let i = 0; i < b.length; i += 5) {
    const id = result.order[b[i]!]!;
    if (doc.objects[id]?.kind !== 'shape') continue;
    seen.add(id);
    sceneIndex.update(id, { x: b[i + 1]!, y: b[i + 2]!, w: b[i + 3]! - b[i + 1]!, h: b[i + 4]! - b[i + 2]! });
  }
  for (const id of indexed) if (!seen.has(id)) sceneIndex.remove(id);
  indexed = seen;
}

const sameRect = (a: Rect, b: Rect) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
const sameViews = (a: readonly RunView[], b: readonly RunView[]) => a.length === b.length && a.every((v, i) => v.cacheKey === b[i]!.cacheKey && v.after === b[i]!.after && sameRect(v.rect, b[i]!.rect));
const sameRuns = (a: readonly SettledRun[], b: readonly SettledRun[]) =>
  a.length === b.length && a.every((r, i) => r.id === b[i]!.id && r.cacheKey === b[i]!.cacheKey && r.below === b[i]!.below && r.above === b[i]!.above && r.scale === b[i]!.scale && sameRect(r.rect, b[i]!.rect));

/** Returns false when a picture the worker skipped is no longer cached (the next ask must send `have` again). */
function take(result: EvalResult, doc: DocumentV2): boolean {
  const runs: SettledRun[] = [];
  let whole = true;
  // The cache key covers the rect: a run seen over another rect is another picture.
  const keyOf = (run: EvalResult['runs'][number]) => `${runKey(run.key, run.scale)}@${run.rect.x},${run.rect.y},${run.rect.w},${run.rect.h}`;
  // Pinned before storing, so storing one picture never evicts another of this answer.
  pictureCache.pin(result.runs.map(keyOf), true);
  for (const run of result.runs) {
    const id = runId(run.key, run.rect, run.scale);
    const cacheKey = keyOf(run);
    if (run.bitmap) {
      // The same picture again: keep the one on screen (a sprite holds it), drop the copy.
      if (pictureCache.has(cacheKey)) run.bitmap.close();
      else pictureCache.set(cacheKey, run.bitmap, { rect: run.rect, scale: run.scale });
    } else if (!pictureCache.has(cacheKey)) whole = false;
    runs.push({ id, cacheKey, below: run.below, above: run.above, rect: run.rect, scale: run.scale });
  }
  pictureCache.pin(runs.map(r => r.cacheKey));
  // Each run sits directly above the nearest drawn object below it that is not a Shape (a sketch layer).
  const views: RunView[] = result.runs.map((run, i) => {
    let after: string | null = null;
    for (let k = result.order.indexOf(run.below) - 1; k >= 0; k--) {
      const id = result.order[k]!;
      if (doc.objects[id]?.kind !== 'shape') {
        after = id;
        break;
      }
    }
    return { cacheKey: runs[i]!.cacheKey, after, rect: run.rect };
  });
  // The slowest object by id first, its name once: 2,000 entries per answer arrive during a drag.
  let slowId: string | null = null, slowMs = -1;
  const t = result.timings;
  for (let i = 0; i < result.timed.length; i++) {
    const ms = t[i * 3]! + t[i * 3 + 1]! + t[i * 3 + 2]!;
    if (ms > slowMs) {
      slowId = result.timed[i]!;
      slowMs = ms;
    }
  }
  evaluated.slowest = slowId === null ? null : { name: doc.objects[slowId]?.name ?? slowId, ms: slowMs };
  evaluated.objects = result.timed.length;
  evaluated.culled = result.culled;
  evaluated.drawn = result.order.length - result.culled;
  indexBounds(result, doc);
  const live: LiveDraw[] = result.live.map(l => ({ id: l.id, items: l.style, matrix: l.matrix, opacity: l.placement.opacity, blend: l.blend }));
  // The same runs as shown keep their arrays: the viewport re-renders and re-orders its sprites only
  // when they change, not on every answer of a drag (whose settled art stays put).
  const keepViews = sameViews(settled.views, views);
  settled = { frame: result.frame, runs: keepViews && sameRuns(settled.runs, runs) ? settled.runs : runs, views: keepViews ? settled.views : views, live, result };
  // The answer is for the document as it was asked about; a drag has moved on since. Its live objects
  // are placed where the document has them now, never a frame back.
  moveLive(doc);
  for (const fn of listeners) fn();
  return whole;
}

const plain = (p: Param<number>) => p.main.kind === 'fixed' && p.extras.length === 0;

/**
 * A live object follows its transform on the main thread, in the frame it changes: a move, turn or
 * resize changes only its matrix, so the drawing the worker last sent is placed again here. Waiting for
 * the worker instead, a drag on L showed nothing until release: each frame's request superseded the
 * last before it was answered. A transform with keys, links or extras keeps the worker's placement.
 */
function moveLive(doc: DocumentV2): void {
  const result = settled.result;
  if (!result || !settled.live.length) return;
  let changed = false;
  const live = settled.live.map(l => {
    const src = result.live.find(x => x.id === l.id);
    const o = doc.objects[l.id];
    if (!src || o?.kind !== 'shape') return l;
    const t = o.transform;
    const at = (p: Param<number>, was: number) => (plain(p) ? p.value : was);
    const p = src.placement;
    const matrix = placementMatrix({ ...p, x: at(t.x, p.x), y: at(t.y, p.y), scale: at(t.scale, p.scale), rotation: at(t.rotation, p.rotation), scaleX: at(t.scaleX, p.scaleX), scaleY: at(t.scaleY, p.scaleY) });
    if (matrix.every((v, i) => v === l.matrix[i])) return l;
    changed = true;
    return { ...l, matrix };
  });
  if (!changed) return;
  settled = { ...settled, live };
  for (const fn of listeners) fn();
}

/**
 * What to ask for: the world rect on screen at the camera's zoom (1.15), or, before the canvas has a
 * size, the whole artboard at the zoom that fits it in the window. The live ids come from the display.
 */
function askFor(doc: DocumentV2, frame: number, camera?: Pick<Camera, 'get'>, full = false): Ask {
  const { width, height } = doc.artboard === 'auto' ? { width: 1080, height: 1080 } : doc.artboard;
  const dpr = globalThis.devicePixelRatio || 1;
  const { w, h } = display.viewport;
  const base = { docVersion: 0, frame, live: [...display.live], previews: [], have: full ? [] : settled.runs.map(r => r.id) };
  if (camera && w > 0 && h > 0) {
    const t = camera.get();
    // Draft quality draws vector runs at half density too.
    return { ...base, view: { rect: visibleRect(t, w, h), zoom: t.k, dpr, density: previewDensity(quality.get()) } };
  }
  const zoom = Math.min(1, (globalThis.innerWidth || width) / width, (globalThis.innerHeight || height) / height);
  return { ...base, view: { rect: { x: 0, y: 0, w: width, h: height }, zoom, dpr, density: previewDensity(quality.get()) } };
}

export function useEvaluator(store: Pick<DocumentStore, 'getState' | 'subscribe' | 'onPatches'>, clock: Clock, camera?: Pick<Camera, 'get' | 'subscribe'>): void {
  const active = useSyncExternalStore(store.subscribe, () => hasShapes(store.getState().doc));
  useEffect(() => {
    if (!active) return;
    // The client (and comlink) load with the first Shape: documents without one never fetch them.
    let client: EvaluatorClient | null = null;
    let gone = false;
    void import('@/features/evaluator/client').then(m => {
      if (gone) return;
      client = m.createEvaluatorClient(store, r => {
        // A skipped picture was evicted meanwhile: ask again for every picture.
        if (!take(r, store.getState().doc)) ask(false, true);
      });
      ask();
    });
    const ask = (draft = false, full = false) => client?.request(askFor(store.getState().doc, clock.getState().frame, camera, full), { draft });
    let frame = clock.getState().frame;
    const offClock = clock.subscribe(() => {
      const s = clock.getState();
      if (s.frame === frame) return;
      frame = s.frame;
      // A scrub (paused) is a draft until it rests; playing asks for each frame in full.
      ask(!s.playing);
    });
    const offDoc = store.onPatches(() => {
      moveLive(store.getState().doc);
      ask();
    });
    // Panning and zooming move the run sprites already shown (the GPU scales them); the worker is asked
    // once the camera has rested 150 ms. Asking on every camera frame kept the worker re-drawing all of
    // L's runs while the canvas fitted itself on open, and starved sketch layers booting beside it.
    let cameraTimer = 0;
    const offCameraSub = camera?.subscribe(() => {
      clearTimeout(cameraTimer);
      cameraTimer = window.setTimeout(() => ask(), FINAL_AFTER_MS);
    });
    const offCamera = () => {
      clearTimeout(cameraTimer);
      offCameraSub?.();
    };
    const offDisplay = display.subscribe(() => ask());
    const offQuality = quality.subscribe(() => ask());
    ask();
    // The object under a world point (2.6), as the Select tool (2.8) will ask on hover.
    const hitAt = (x: number, y: number) => hitTest(store.getState().doc, sceneIndex, { x, y, frame: clock.getState().frame, zoom: camera?.get().k ?? 1, viewport: display.viewport, mask: id => display.mask(id) });
    exposeForTests('evaluator', { ask, settled: settledRuns.get, cache: pictureCache, display, sceneIndex, hitAt });
    return () => {
      gone = true;
      offClock();
      offDoc();
      offCamera();
      offDisplay();
      offQuality();
      client?.dispose();
      client = null;
      evaluated.slowest = null;
      evaluated.objects = 0;
      settled = { frame: 0, runs: [], views: [], live: [], result: null };
      lastBounds = null;
      for (const fn of listeners) fn();
    };
  }, [active, store, clock, camera]);
}
