// The evaluator worker's work (1.14), apart from the worker itself so tests can run it in a page:
// keeps a replica of the document from the store's patches, evaluates what a frame needs, draws the
// settled runs, and returns live objects' geometry for the live layer to draw.
import type { DocumentV2, Id, PathData } from '@/features/document/types';
import type { PatchEvent } from '@/features/document/store';
import { pack } from '@/features/geometry/pack';
import type { CompiledItem } from '@/features/style/compile';
import { drawnObjects, type Box } from './demand';
import { Evaluator, isSuperseded, type ObjectResult } from './core';
import { runId, type EvalRequest, type EvalResult, type EvaluatorApi, type LiveObject, type Placement, type RunPicture } from './protocol';
import { drawRun, placementMatrix, runScale, runsOf, type RunMember } from './settled';

interface PlacedValue {
  transform: { x: number; y: number; scale: number; rotation: number; anchorX: number; anchorY: number; scaleX: number; scaleY: number };
  opacity: number;
  blend: DocumentV2['objects'][string]['blend'];
}

/** What the placed stage resolved, with its anchor in the object's units (as placeBounds reads it). */
export function placementOf(r: ObjectResult): Placement | null {
  const placed = r.placed?.value as PlacedValue | undefined;
  if (!placed) return null;
  const b = r.styled?.bounds ?? r.geometry.bounds ?? [0, 0, 0, 0];
  const t = placed.transform;
  return { x: t.x, y: t.y, scale: t.scale, scaleX: t.scaleX, scaleY: t.scaleY, rotation: t.rotation, anchor: [b[0] + (b[2] - b[0]) * t.anchorX, b[1] + (b[3] - b[1]) * t.anchorY], opacity: placed.opacity };
}

export class EvaluatorService implements EvaluatorApi {
  private evaluator: Evaluator | null = null;
  private docVersion = 0;
  private shuffle: number | undefined;

  async open(snap: DocumentV2, o: { docVersion: number; shuffle?: number }): Promise<void> {
    this.evaluator = new Evaluator(snap);
    this.docVersion = o.docVersion;
    this.shuffle = o.shuffle;
  }

  patch(events: PatchEvent[]): void {
    const ev = this.evaluator;
    if (!ev) return;
    for (const e of events) {
      if ('snapshot' in e) ev.load(e.snapshot);
      else ev.applyPatches(e.patches); // already relative to the document
      this.docVersion = e.docVersion;
    }
  }

  supersede(gen: number): void {
    this.evaluator?.note(gen);
  }

  async evaluate(r: EvalRequest): Promise<EvalResult> {
    const empty: EvalResult = { gen: r.gen, docVersion: this.docVersion, frame: r.frame, runs: [], live: [], bounds: new Float32Array(0), order: [], culled: 0, timed: [], timings: new Float32Array(0), errors: {} };
    const ev = this.evaluator;
    if (!ev) return empty;
    const { rect } = r.view;
    const view: Box = [rect.x, rect.y, rect.x + rect.w, rect.y + rect.h];
    let e;
    try {
      e = await ev.evaluate({ frame: r.frame, view, previews: r.previews, gen: r.gen, shuffle: this.shuffle });
    } catch (err) {
      if (isSuperseded(err)) return { ...empty, superseded: true };
      throw err;
    }
    const doc = ev.doc;
    const timed = [...e.results.keys()];
    const timings = new Float32Array(timed.length * 3);
    const slot = new Map<Id, number>();
    timed.forEach((id, i) => {
      const t = e.timings.get(id) ?? {};
      timings[i * 3] = t.geometry ?? 0;
      timings[i * 3 + 1] = (t.styled ?? 0) + (t.placed ?? 0);
      slot.set(id, i);
    });
    const errors: Record<Id, string> = {};
    const order = drawnObjects(doc, r.frame);
    const culled = order.reduce((n, id) => (e.results.get(id)?.need === 'full' ? n : n + 1), 0);
    const bounds = new Float32Array(order.length * 5);
    let n = 0;
    order.forEach((id, i) => {
      // A culled object keeps its last bounds, so the main thread's scene index can still find it (2.5).
      const b = e.results.get(id)?.placed?.bounds ?? (ev.last(id, 'placed') ?? ev.last(id, 'geometry'))?.bounds;
      if (!b) return;
      bounds.set([i, b[0], b[1], b[2], b[3]], n * 5);
      n++;
    });

    // Settled runs: every member computed in full, drawn over the visible rect.
    const live = new Set(r.live);
    const scale = runScale(rect, r.view.zoom * r.view.dpr * r.view.density);
    const runs: RunPicture[] = [];
    const have = new Set(r.have);
    for (const plan of runsOf(doc, order, live)) {
      const members: RunMember[] = [];
      const versions: string[] = [];
      for (const id of plan.ids) {
        const res = e.results.get(id);
        const placement = res && placementOf(res);
        if (!res || !placement) continue;
        members.push({ items: res.styled!.value as CompiledItem[], placement, blend: doc.objects[id]!.blend });
        versions.push(`${res.placed!.version}`);
      }
      if (!members.length) continue;
      const key = `${plan.key}:${versions.join('.')}`;
      const below = plan.ids[0]!, above = plan.ids.at(-1)!;
      // The client holds this picture already: nothing to draw or send.
      if (have.has(runId(key, rect, scale))) {
        runs.push({ key, below, above, rect, scale, bitmap: null });
        continue;
      }
      const t0 = performance.now();
      let bitmap: ImageBitmap;
      try {
        bitmap = drawRun(members, rect, scale).transferToImageBitmap();
      } catch (err) {
        for (const id of plan.ids) errors[id] = err instanceof Error ? err.message : String(err);
        continue;
      }
      const ms = (performance.now() - t0) / plan.ids.length;
      for (const id of plan.ids) {
        const i = slot.get(id);
        if (i !== undefined) timings[i * 3 + 2] = ms;
      }
      runs.push({ key, below, above, rect, scale, bitmap });
    }

    // Live objects: their geometry and compiled style, for the live layer to draw each pointer frame.
    const liveOut: LiveObject[] = [];
    for (const id of r.live) {
      const res = e.results.get(id);
      const placement = res && placementOf(res);
      if (!res || !placement || doc.objects[id]?.kind !== 'shape') continue;
      liveOut.push({ id, geometry: pack([res.geometry.value as PathData[]]), style: res.styled!.value as CompiledItem[], placement, matrix: placementMatrix(placement), blend: doc.objects[id]!.blend });
    }
    return { gen: r.gen, docVersion: this.docVersion, frame: r.frame, runs, live: liveOut, bounds: bounds.slice(0, n * 5), order, culled, timed, timings, errors };
  }
}

/** Everything in a result that can be transferred instead of copied. */
export function transferablesOf(r: EvalResult): Transferable[] {
  const out: Transferable[] = [r.bounds.buffer as ArrayBuffer];
  for (const run of r.runs) if (run.bitmap) out.push(run.bitmap);
  for (const l of r.live) out.push(l.geometry.cmd.buffer as ArrayBuffer, l.geometry.xy.buffer as ArrayBuffer, l.geometry.pathStart.buffer as ArrayBuffer, l.geometry.objectIndex.buffer as ArrayBuffer);
  return out;
}
