// The page's side of an export (1.19): the sketch hosts are stepped here (render-frames.ts) and each
// frame's layer pictures are handed to the export worker, which composes and writes them. At most two
// frames are in flight: the next is rendered while the worker writes the last.
import { sourceDocument } from '@/features/document/views';
import type { ComposeItem } from '@/lib/compose';
import { RenderCancelled, RenderError, type RenderDocument, type RenderFrames } from '@/lib/render-types';
import { save, sampleFrames, type Destination, type ExportProgress, type ExportResult, type ExportSettings } from './encode';
import type { CoreDestination, CoreResult } from './encode-core';
import { transfersOf, type FromWorker, type ToWorker } from './export-protocol';

/** Frames handed over before waiting for the worker to write one. */
export const IN_FLIGHT = 2;

let worker: Worker | null = null;
let jobs = 0;
/** Tests: how many export workers were made. */
export const exportWorkers = { created: 0 };

function exportWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL('./export.worker.ts', import.meta.url), { type: 'module', name: 'export' });
    exportWorkers.created++;
  }
  return worker;
}

const coreDestination = (d: Destination): CoreDestination => (d.kind === 'download' ? { kind: 'download' } : d);

/** Renders and encodes one export. Rejects with RenderCancelled when the signal aborts. */
export async function runExport(renderFrames: RenderFrames, doc: RenderDocument, s: ExportSettings, dest: Destination, signal: AbortSignal, onProgress: (p: ExportProgress) => void): Promise<ExportResult> {
  const frames = s.format === 'png' ? [s.from] : sampleFrames(s.from, s.to, s.fps);
  const total = frames.length;
  const w = exportWorker();
  const job = ++jobs;
  const send = (m: ToWorker, transfer: Transferable[] = []) => w.postMessage(m, transfer);

  // Rendering stops when the user cancels or the worker fails.
  const stop = new AbortController();
  const onAbort = () => stop.abort();
  signal.addEventListener('abort', onAbort);

  let written = 0;
  let failure: Error | null = null;
  let waiting: (() => void) | null = null;
  let finished: { resolve: (r: CoreResult) => void; reject: (e: Error) => void } | null = null;
  let cancelled: (() => void) | null = null;
  const wake = () => {
    const w = waiting;
    waiting = null;
    w?.();
  };
  const onMessage = (e: MessageEvent<FromWorker>) => {
    const m = e.data;
    if (m.job !== job) return;
    if (m.type === 'ack') {
      written = m.index + 1;
      onProgress({ done: written, total });
      wake();
    } else if (m.type === 'progress') onProgress(m.progress);
    else if (m.type === 'done') finished?.resolve(m.result);
    else if (m.type === 'cancelled') cancelled?.();
    else if (m.type === 'error') {
      failure = m.kind === 'cancelled' ? new RenderCancelled() : m.kind === 'render' ? new RenderError(m.message) : new Error(m.message);
      stop.abort();
      wake();
      finished?.reject(failure);
      cancelled?.();
    }
  };
  w.addEventListener('message', onMessage);

  onProgress({ done: 0, total });
  // The document's Shapes are drawn by the worker itself, at the export's scale.
  const v2 = sourceDocument(doc);
  const shapes = v2 && Object.values(v2.objects).some(o => o.kind === 'shape') ? v2 : null;
  send({ type: 'start', job, settings: s, dest: coreDestination(dest), total, name: dest.kind === 'download' ? dest.name : '', shapes });
  let sent = 0;
  try {
    await renderFrames({
      doc,
      width: s.width,
      height: s.height,
      artboard: s.artboard,
      density: s.density,
      background: s.background,
      frames,
      signal: stop.signal,
      shapes: !!shapes,
      onLayers: async (items: ComposeItem[], index: number, ids: string[]) => {
        if (failure) throw failure;
        send({ type: 'frame', job, index, frame: frames[index]!, items, ids }, transfersOf(items));
        sent = index + 1;
        while (!failure && sent - written >= IN_FLIGHT) await new Promise<void>(resolve => (waiting = resolve));
        if (failure) throw failure;
      },
    });
    const result = await new Promise<CoreResult>((resolve, reject) => {
      finished = { resolve, reject };
      if (failure) reject(failure);
      else send({ type: 'end', job });
    });
    if (result.blob && dest.kind === 'download') await save(dest, result.blob);
    return { name: result.name, bytes: result.bytes, frames: result.frames };
  } catch (err) {
    // The worker's own failure, or the render's (a sketch failed, or the user cancelled): the worker
    // stops and removes what it had written before this rejects, as the export did on one thread.
    const reason = failure ?? (signal.aborted ? new RenderCancelled() : err);
    if (!failure) {
      await new Promise<void>(resolve => {
        cancelled = resolve;
        send({ type: 'cancel', job });
      });
    }
    throw reason;
  } finally {
    signal.removeEventListener('abort', onAbort);
    w.removeEventListener('message', onMessage);
  }
}
