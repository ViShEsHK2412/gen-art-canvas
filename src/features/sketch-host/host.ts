import type { ParamValues } from '@/lib/params';
import type { Runtime } from '@/lib/presets';
import type { FrameInfo, FrameListener, FrameSource, HostStatus } from '@/lib/sketch-types';
import type { HostToWorker, WorkerToHost } from './protocol';

export interface SketchHostOptions {
  runtime: Runtime;
  /** Runnable code (exports removed by analyzeSketch). */
  code: string;
  /** The parameter values as they are now: read again on every (re)start. */
  params: () => ParamValues;
  seed: number;
  libraryUrl: string;
  frameMs: number;
  /** A frame that takes longer than this stops the sketch. */
  watchdogMs?: number;
  /** Time allowed for loading the library and running setup(). */
  bootMs?: number;
  /** Animated parameters at a frame, or null when nothing on this layer is animated. */
  paramsAt?: (frame: number) => ParamValues | null;
  /** After each picture: lets the transport bring a layer the rest of the way to a seek target. */
  onFrame?: () => void;
  /** Pixels per canvas unit (export at 2× or 4×). Default 1. */
  density?: number;
}

/**
 * Runs one layer's sketch in its own worker. It never decides when to draw: the Transport asks it to
 * advance to a frame, it steps exactly that many fixed frames, and sends one picture back. A worker
 * that stops answering is terminated, so a hung sketch never freezes the editor.
 */
export class SketchHost implements FrameSource {
  private worker: Worker | null = null;
  private frameListeners = new Set<FrameListener>();
  private statusListeners = new Set<() => void>();
  private _status: HostStatus = { kind: 'booting' };
  private watchdog = 0;
  private waiting = false;
  private inFlight = 0;
  private refreshPending = false;
  /** Frames this sketch has advanced (its own clock). */
  frame = 0;
  /** Size of the sketch's canvas, known once it is ready. */
  size = { width: 0, height: 0 };

  constructor(private readonly opts: SketchHostOptions) {}

  getStatus = (): HostStatus => this._status;

  subscribeStatus = (fn: () => void): (() => void) => {
    this.statusListeners.add(fn);
    return () => this.statusListeners.delete(fn);
  };

  /** True while a step or refresh is in flight. */
  get busy(): boolean {
    return this.waiting;
  }

  subscribe(listener: FrameListener): () => void {
    this.frameListeners.add(listener);
    return () => this.frameListeners.delete(listener);
  }

  start(): void {
    this.stop();
    this.frame = 0;
    this.setStatus({ kind: 'booting' });
    const worker = new Worker(new URL('./sketch.worker.ts', import.meta.url), { type: 'classic', name: 'sketch' });
    this.worker = worker;
    worker.addEventListener('message', (e: MessageEvent<WorkerToHost>) => this.receive(e.data));
    worker.addEventListener('error', e => {
      e.preventDefault();
      this.fail({ kind: 'error', phase: 'load', name: 'Error', message: e.message || 'The sketch worker failed to start.' });
    });
    this.waiting = true;
    this.arm(this.opts.bootMs ?? 10_000, 'setup');
    const { runtime, libraryUrl, code, params, seed, frameMs } = this.opts;
    // Frame 0 uses the animated values when there are any, so setup() sees what the timeline shows.
    this.send({ type: 'init', runtime, libraryUrl, code, params: this.opts.paramsAt?.(0) ?? params(), seed, frameMs, density: this.opts.density });
  }

  /** Step toward `target`, at most `maxFrames` in one go. No-op while a frame is in flight. */
  advanceTo(target: number, maxFrames: number): void {
    if (this._status.kind !== 'ready' || this.waiting) return;
    const n = Math.min(target - this.frame, maxFrames);
    if (n < 1) return;
    this.waiting = true;
    this.inFlight = n;
    // A long catch-up (a layer re-run at frame 900) gets time in proportion to its work.
    this.arm(Math.max(this.opts.watchdogMs ?? 3_000, n * 50), 'draw');
    const at = this.opts.paramsAt;
    const first = at?.(this.frame + 1);
    if (!first) {
      this.send({ type: 'step', frames: n });
      return;
    }
    const params: ParamValues[] = [first];
    for (let i = 2; i <= n; i++) params.push(at!(this.frame + i) ?? first);
    this.send({ type: 'step', frames: n, params });
  }

  setParams(params: ParamValues, redraw: boolean): void {
    this.send({ type: 'params', params });
    if (redraw) this.refresh();
  }

  /** Draw the current frame again (no time step). Coalesced: at most one waits behind a busy frame. */
  refresh(): void {
    if (this._status.kind !== 'ready') return;
    if (this.waiting) {
      this.refreshPending = true;
      return;
    }
    this.waiting = true;
    this.inFlight = 0;
    this.arm(this.opts.watchdogMs ?? 3_000, 'draw');
    this.send({ type: 'refresh' });
  }

  stop(): void {
    clearTimeout(this.watchdog);
    this.worker?.terminate();
    this.worker = null;
    this.waiting = false;
    this.refreshPending = false;
  }

  dispose(): void {
    this.stop();
    this.frameListeners.clear();
    this.statusListeners.clear();
  }

  private receive(m: WorkerToHost) {
    switch (m.type) {
      case 'ready':
        this.size = { width: m.width, height: m.height };
        break;
      case 'frame': {
        clearTimeout(this.watchdog);
        this.waiting = false;
        this.frame += this.inFlight;
        this.inFlight = 0;
        this.size = { width: m.width, height: m.height };
        if (this._status.kind === 'booting') this.setStatus({ kind: 'ready' });
        const info: FrameInfo = { frame: this.frame, timeMs: this.frame * this.opts.frameMs, width: m.width, height: m.height };
        const owner = [...this.frameListeners].at(-1); // one picture, one owner: the viewport closes it
        if (owner) owner(m.bitmap, info);
        else m.bitmap.close();
        if (this.refreshPending) {
          this.refreshPending = false;
          this.refresh();
        }
        this.opts.onFrame?.();
        break;
      }
      case 'error':
        this.fail({ kind: 'error', phase: m.phase, name: m.name, message: m.message, line: m.line, column: m.column });
        break;
    }
  }

  private arm(ms: number, phase: 'setup' | 'draw') {
    clearTimeout(this.watchdog);
    this.watchdog = window.setTimeout(() => this.fail({ kind: 'hung', phase, afterMs: ms }), ms);
  }

  private fail(status: HostStatus) {
    this.stop(); // the last good frame stays on screen
    this.setStatus(status);
  }

  private send(m: HostToWorker) {
    this.worker?.postMessage(m);
  }

  private setStatus(s: HostStatus) {
    this._status = s;
    for (const fn of this.statusListeners) fn();
  }
}
