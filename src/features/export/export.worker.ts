/// <reference lib="webworker" />
// The export worker (1.19): composes each frame and writes it (encode-core.ts). Created on the first
// export and kept for the next.
import { RenderCancelled, RenderError } from '@/lib/render-types';
import { createSink, type FrameSink } from './encode-core';
import type { FromWorker, ToWorker } from './export-protocol';
import { mergeRuns, ShapeRuns } from './shape-runs';

const post = (m: FromWorker, transfer: Transferable[] = []) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m, transfer);
const release = (items: ToWorker & { type: 'frame' }) => {
  for (const it of items.items) {
    it.bitmap.close();
    it.mask?.bitmap.close();
  }
};

interface Job {
  id: number;
  sink: Promise<FrameSink>;
  /** Frames are written one after another, in the order they arrive. */
  queue: Promise<unknown>;
  abort: AbortController;
  failed: boolean;
  /** Draws the document's Shapes per frame; null when it has none. */
  shapes: ShapeRuns | null;
  /** The artboard in world units, and the output's pixels per unit. */
  artboard: { width: number; height: number };
  scale: number;
}
let job: Job | null = null;

function fail(j: Job, err: unknown) {
  if (j.failed) return;
  j.failed = true;
  j.abort.abort();
  const kind = err instanceof RenderCancelled ? 'cancelled' : err instanceof RenderError ? 'render' : 'other';
  void j.sink.then(s => s.cancel(), () => {}).finally(() => post({ type: 'error', job: j.id, kind, message: err instanceof Error ? err.message : String(err) }));
  if (job === j) job = null;
}

/** Runs `step` after the job's earlier steps; a failure ends the job. */
function then(j: Job, step: (s: FrameSink) => Promise<void>) {
  j.queue = j.queue.then(async () => {
    if (j.failed) return;
    try {
      await step(await j.sink);
    } catch (err) {
      fail(j, err);
    }
  });
}

self.onmessage = (e: MessageEvent<ToWorker>) => {
  const m = e.data;
  if (m.type === 'start') {
    const abort = new AbortController();
    const artboard = m.settings.artboard ?? { width: m.settings.width, height: m.settings.height };
    const j: Job = { id: m.job, abort, failed: false, shapes: m.shapes ? new ShapeRuns(m.shapes) : null, artboard, scale: m.settings.width / artboard.width, queue: Promise.resolve(), sink: createSink(m.settings, m.dest, m.total, m.name, abort.signal, progress => post({ type: 'progress', job: m.job, progress })) };
    job = j;
    then(j, async () => post({ type: 'started', job: j.id }));
    return;
  }
  const j = job;
  if (!j || j.id !== m.job) {
    // A late frame from an export that ended: let its pictures go.
    if (m.type === 'frame') release(m);
    if (m.type === 'cancel') post({ type: 'cancelled', job: m.job });
    return;
  }
  if (m.type === 'frame') {
    if (j.failed) return release(m);
    then(j, async s => {
      let items = m.items;
      if (j.shapes) {
        const { runs, order } = await j.shapes.at(m.frame, j.artboard, j.scale);
        items = mergeRuns(m.items, m.ids, runs, order);
      }
      await s.frame(items, m.index);
      post({ type: 'ack', job: j.id, index: m.index });
    });
  } else if (m.type === 'end')
    then(j, async s => {
      const result = await s.finish();
      job = null;
      post({ type: 'done', job: j.id, result });
    });
  else if (m.type === 'cancel') {
    j.failed = true;
    j.abort.abort();
    job = null;
    // After any frame being written, so the file is not touched once it is removed.
    void j.queue.then(() => j.sink.then(s => s.cancel(), () => {})).finally(() => post({ type: 'cancelled', job: j.id }));
  }
};
