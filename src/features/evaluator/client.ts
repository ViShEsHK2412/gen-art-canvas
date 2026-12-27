// The main thread's side of the evaluator (1.14): a latest-wins mailbox. One request is in flight; one
// pending slot is overwritten by newer requests. A request for another frame or view supersedes the one
// in flight, and an answer for a frame or view no longer asked for is dropped, its bitmaps closed. A
// request that differs only by the document (a drag) lets the one in flight finish, and its answer is
// shown: superseding on every drag frame meant no answer ever landed while the worker took longer than
// a frame (2.20: a 2,000-shape poster on SwiftShader showed nothing new until release). During a gesture or scrub requests are drafts (half density); one final request
// follows 150 ms after the last change, the same idle wait the crisp replay uses (1.16).
import type { DocumentStore, PatchEvent } from '@/features/document/store';
import type { EvalRequest, EvalResult, EvaluatorApi } from './protocol';

/** Wait after the last change before the final (full quality) request. */
export const FINAL_AFTER_MS = 150;
/** A draft's density, as a share of the request's. */
export const DRAFT_DENSITY = 0.5;

export type Ask = Omit<EvalRequest, 'gen' | 'quality'>;

interface Timers {
  set(fn: () => void, ms: number): number;
  clear(id: number): void;
}
const realTimers: Timers = { set: (fn, ms) => window.setTimeout(fn, ms), clear: id => window.clearTimeout(id) };

export function closeResult(r: EvalResult): void {
  for (const run of r.runs) run.bitmap?.close();
}

/** What an answer is for, apart from the document: the frame and the view. */
const sightOf = (r: Pick<EvalRequest, 'frame' | 'view'>) => `${r.frame}|${r.view.rect.x},${r.view.rect.y},${r.view.rect.w},${r.view.rect.h}|${r.view.zoom}|${r.view.dpr}`;

export class Mailbox {
  private gen = 0;
  /** The newest request's sight: an older answer with the same one is still worth showing. */
  private sight = '';
  private flying = '';
  private inFlight: Promise<void> | null = null;
  private pending: EvalRequest | null = null;
  private finalTimer = 0;
  /** Evaluations sent to the worker, for tests and the HUD. */
  sent = 0;

  constructor(
    private readonly api: Pick<EvaluatorApi, 'evaluate' | 'supersede'>,
    private readonly apply: (r: EvalResult) => void,
    private readonly timers: Timers = realTimers,
    private readonly onError: (err: unknown) => void = err => console.error(err),
  ) {}

  /** The newest generation asked for. */
  get latest(): number {
    return this.gen;
  }

  /** Ask for a frame. `draft`: part of a gesture or scrub; the final request follows when it rests. */
  request(ask: Ask, o: { draft?: boolean } = {}): void {
    this.timers.clear(this.finalTimer);
    this.finalTimer = 0;
    if (o.draft) {
      this.post({ ...ask, view: { ...ask.view, density: ask.view.density * DRAFT_DENSITY }, gen: ++this.gen, quality: 'draft' });
      this.finalTimer = this.timers.set(() => {
        this.finalTimer = 0;
        this.post({ ...ask, gen: ++this.gen, quality: 'final' });
      }, FINAL_AFTER_MS);
    } else this.post({ ...ask, gen: ++this.gen, quality: 'final' });
  }

  private post(r: EvalRequest): void {
    this.sight = sightOf(r);
    if (this.inFlight) {
      this.pending = r; // overwrites an older pending request: only the newest matters
      if (this.flying !== this.sight) this.api.supersede(r.gen);
      return;
    }
    this.run(r);
  }

  private run(r: EvalRequest): void {
    this.sent++;
    const sight = sightOf(r);
    this.flying = sight;
    this.inFlight = this.api
      .evaluate(r)
      .then(
        res => {
          if (res.superseded || (res.gen < this.gen && sight !== this.sight)) closeResult(res);
          else this.apply(res);
        },
        err => this.onError(err),
      )
      .finally(() => {
        this.inFlight = null;
        const next = this.pending;
        this.pending = null;
        if (next) this.run(next);
      });
  }

  dispose(): void {
    this.timers.clear(this.finalTimer);
    this.pending = null;
  }
}

/**
 * Collects the store's patch events and hands them on once per animation frame, in one call.
 * `flush()` hands on what is waiting now: the client calls it before each evaluation, so the worker
 * never evaluates a document older than the request.
 */
export function feedPatches(store: Pick<DocumentStore, 'onPatches'>, send: (events: PatchEvent[]) => void, frame: (fn: () => void) => number = requestAnimationFrame): { flush(): void; stop(): void } {
  let batch: PatchEvent[] = [];
  let queued = false;
  const flush = () => {
    const out = batch;
    batch = [];
    if (out.length) send(out);
  };
  const off = store.onPatches(e => {
    batch.push(e);
    if (queued) return;
    queued = true;
    frame(() => {
      queued = false;
      flush();
    });
  });
  return {
    flush,
    stop() {
      off();
      batch = [];
    },
  };
}

export interface EvaluatorClient {
  /** Ask for a frame; answers arrive through `onResult`, newest only. */
  request(ask: Ask, o?: { draft?: boolean }): void;
  dispose(): void;
}

/**
 * Starts the evaluator worker on first use, sends it the document, then the store's patches each
 * frame. A worker that fails answers nothing: its requests are dropped, and the next one starts a
 * fresh worker from the store's current document.
 */
export function createEvaluatorClient(store: Pick<DocumentStore, 'getState' | 'onPatches'>, onResult: (r: EvalResult) => void, onError: (err: unknown) => void = err => console.error(err)): EvaluatorClient {
  let worker: Worker | null = null;
  let api: Promise<EvaluatorApi> | null = null;
  let feed: { flush(): void; stop(): void } | null = null;
  let disposed = false;

  const reset = () => {
    feed?.stop();
    feed = null;
    worker?.terminate();
    worker = null;
    api = null;
  };

  const connect = (): Promise<EvaluatorApi> => {
    if (api) return api;
    const w = new Worker(new URL('./evaluator.worker.ts', import.meta.url), { type: 'module', name: 'evaluator' });
    worker = w;
    const failed = new Promise<never>((_, reject) =>
      w.addEventListener('error', e => {
        e.preventDefault();
        if (worker === w) reset();
        reject(new Error(e.message || 'The evaluator worker failed to start.'));
      }),
    );
    failed.catch(() => {});
    api = import('comlink').then(async Comlink => {
      const remote = Comlink.wrap<EvaluatorApi>(w);
      const s = store.getState();
      // The feed starts before the snapshot is sent, so no change between the two is lost.
      const queued: PatchEvent[] = [];
      let live = false;
      feed = feedPatches(store, events => (live ? void remote.patch(events) : queued.push(...events)));
      await Promise.race([remote.open(s.doc, { docVersion: 0 }), failed]);
      live = true;
      if (queued.length) void remote.patch(queued.splice(0));
      const raced: EvaluatorApi = {
        open: (d, o) => Promise.race([remote.open(d, o), failed]),
        patch: b => void remote.patch(b),
        supersede: gen => void remote.supersede(gen),
        evaluate: r => {
          feed?.flush(); // patches first: messages arrive in order
          return Promise.race([remote.evaluate(r), failed]);
        },
      };
      return raced;
    });
    return api;
  };

  const mailbox = new Mailbox(
    {
      evaluate: r => connect().then(a => a.evaluate(r)),
      supersede: gen => void api?.then(a => a.supersede(gen)),
    },
    r => {
      if (disposed) closeResult(r);
      else onResult(r);
    },
    undefined,
    onError,
  );

  return {
    request: (ask, o) => {
      if (!disposed) mailbox.request(ask, o);
    },
    dispose() {
      disposed = true;
      mailbox.dispose();
      reset();
    },
  };
}
