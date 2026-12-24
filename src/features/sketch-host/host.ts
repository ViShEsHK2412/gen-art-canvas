import type { ParamValues } from '@/lib/params';
import { contexts } from '@/lib/perf';
import type { Runtime } from '@/lib/presets';
import type { FrameInfo, FrameListener, FrameSource, HostStatus } from '@/lib/sketch-types';
import type { HostToWorker, LogLine, NodeInfo, NodeReport, WorkerToHost } from './protocol';
import { FNL_URL } from '@/geo/fnl-url';
import { GEO_URLS } from '@/geo/urls';
import { rasterFor } from './raster';
import { takeWorker } from './spares';

/** One frame taking longer than this means the sketch is stuck (an endless loop), not slow. */
const WATCHDOG_MS = 5_000;

export interface SvgResult {
  svg: string | null;
  notes: string[];
  truncated: boolean;
}

export interface SketchHostOptions {
  runtime: Runtime;
  /** Runnable code (exports removed by analyzeSketch). */
  code: string;
  /** The parameter values as they are now: read again on every (re)start. */
  params: () => ParamValues;
  seed: number;
  libraryUrl: string;
  /** Add-on library URLs, loaded after p5 and before the code. */
  addonUrls?: string[];
  frameMs: number;
  /** One frame that takes longer than this stops the sketch. A batch of many slow frames does not. */
  watchdogMs?: number;
  /** Time allowed for loading the library and running setup(). */
  bootMs?: number;
  /** Animated parameters at a frame, or null when nothing on this layer is animated. */
  paramsAt?: (frame: number) => ParamValues | null;
  /** After each picture: lets the transport bring a layer the rest of the way to a seek target. */
  onFrame?: () => void;
  /** The sketch's WebGL context was lost. Without this (an export's host) the layer stops with a message. */
  onContextLost?: () => void;
  /** A node layer's per-node results changed. */
  onNodes?: (info: NodeInfo, report: NodeReport) => void;
  /** The sketch printed something with console. */
  onLog?: (lines: LogLine[], dropped: number) => void;
  /** Pixels per canvas unit (export at 2× or 4×). Default 1. */
  density?: number;
  /** Start from a warm spare worker (the preview). Never for density above 1. */
  spare?: boolean;
  /** Record drawing as vectors, read with svg() (SVG export). */
  record?: boolean;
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
  /** Latest values waiting to be redrawn once the frame in flight is back; newer ones replace it. */
  private pendingRedraw: ParamValues | null = null;
  /** Pictures before this frame are not shown: they are steps on the way to it. */
  private hold = 0;
  /** How many times this host has (re)started its sketch: tests read it. */
  starts = 0;
  /** A picture that arrived before anyone listened (a background replay); given to the first listener. */
  private kept: { bitmap: ImageBitmap; info: FrameInfo } | null = null;
  /** Frames this sketch has advanced (its own clock). */
  frame = 0;
  /** Size of the sketch's canvas, known once it is ready. */
  size = { width: 0, height: 0 };
  /** Real ms per frame this layer costs while playing (draw, copy, transfer), smoothed. 0 until measured. */
  drawMs = 0;
  /** The sketch's own code per frame, smoothed (the layer's cost badge, 1.22): no copy or transfer. */
  codeMs = 0;
  private svgWaiters: Array<(r: SvgResult) => void> = [];
  private sentAt = 0;

  constructor(private readonly opts: SketchHostOptions) {}

  getStatus = (): HostStatus => this._status;

  subscribeStatus = (fn: () => void): (() => void) => {
    this.statusListeners.add(fn);
    return () => this.statusListeners.delete(fn);
  };

  /** True while a step or redraw is in flight. */
  private holdsContext = false;

  get busy(): boolean {
    return this.waiting;
  }

  subscribe(listener: FrameListener): () => void {
    this.frameListeners.add(listener);
    const kept = this.kept;
    if (kept) {
      this.kept = null;
      listener(kept.bitmap, kept.info);
    }
    return () => this.frameListeners.delete(listener);
  }

  /** (Re)start at frame 0. `hold`: the frame this run is heading for; earlier pictures are not shown. */
  start(hold = 0): void {
    this.stop();
    this.starts++;
    this.frame = 0;
    this.hold = hold;
    // A PixiJS worker owns one WebGL context while it runs.
    if (this.opts.runtime === 'pixi') {
      contexts.acquire('pixi-layer');
      this.holdsContext = true;
    }
    this.setStatus({ kind: 'booting' });
    const worker = takeWorker(this.opts.runtime === 'canvas' ? '' : this.opts.libraryUrl, this.opts.spare === true && (this.opts.density ?? 1) === 1);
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
    this.send({ type: 'init', runtime, libraryUrl, addonUrls: this.opts.addonUrls, code, params: this.opts.paramsAt?.(0) ?? params(), seed, frameMs, density: this.opts.density, raster: rasterFor(code), geoUrls: GEO_URLS, noiseUrl: FNL_URL, record: this.opts.record });
  }

  /** Step toward `target`, at most `maxFrames` in one go. No-op while a frame is in flight. */
  advanceTo(target: number, maxFrames: number): void {
    if (this._status.kind !== 'ready' || this.waiting) return;
    const n = Math.min(target - this.frame, maxFrames);
    if (n < 1) return;
    this.waiting = true;
    this.inFlight = n;
    this.sentAt = performance.now();
    // The limit is per frame: the worker reports progress during long batches (see 'progress').
    this.arm(this.opts.watchdogMs ?? WATCHDOG_MS, 'draw');
    const at = this.opts.paramsAt;
    // Only the picture of the frame being looked at is sent; catch-up batches skip the copy.
    const picture = this.frame + n >= target;
    const first = at?.(this.frame + 1);
    if (!first) {
      this.send({ type: 'step', frames: n, picture });
      return;
    }
    const params: ParamValues[] = [first];
    for (let i = 2; i <= n; i++) params.push(at!(this.frame + i) ?? first);
    this.send({ type: 'step', frames: n, picture, params });
  }

  /** New values from the next frame on (playing). */
  setParams(params: ParamValues): void {
    this.send({ type: 'params', params });
  }

  /**
   * Draw the current frame again with these values, at once (about one frame's work). While a frame
   * is in flight the latest values wait; older ones are dropped.
   */
  redraw(params: ParamValues): void {
    if (this._status.kind !== 'ready') return;
    if (this.waiting) {
      this.pendingRedraw = params;
      return;
    }
    this.waiting = true;
    this.inFlight = 0;
    this.arm(this.opts.watchdogMs ?? WATCHDOG_MS, 'draw');
    this.send({ type: 'redraw', params });
  }

  stop(): void {
    clearTimeout(this.watchdog);
    for (const w of this.svgWaiters.splice(0)) w({ svg: null, notes: ['the sketch stopped'], truncated: false });
    this.worker?.terminate();
    this.worker = null;
    if (this.holdsContext) {
      contexts.release('pixi-layer');
      this.holdsContext = false;
    }
    this.waiting = false;
    this.pendingRedraw = null;
    this.dropKept();
  }

  /** The SVG recording of the current frame (only for hosts made with record: true). */
  /** Tests only: the worker loses its WebGL context, as a GPU reset would. */
  loseContextForTests(): void {
    this.send({ type: 'loseContext' });
  }

  svg(): Promise<SvgResult> {
    return new Promise(resolve => {
      this.svgWaiters.push(resolve);
      this.send({ type: 'svg' });
    });
  }

  dispose(): void {
    this.stop();
    this.frameListeners.clear();
    this.statusListeners.clear();
  }

  private dropKept() {
    this.kept?.bitmap.close();
    this.kept = null;
  }

  /** Canvas pixels to sketch units: a canvas at another density (Draft 0.5, crisp 2 to 4) is the same size. */
  private units(w: number, h: number) {
    const d = this.opts.density ?? 1;
    return { width: Math.round(w / d), height: Math.round(h / d) };
  }

  private receive(m: WorkerToHost) {
    switch (m.type) {
      case 'ready':
        this.size = this.units(m.width, m.height);
        break;
      case 'frame': {
        clearTimeout(this.watchdog);
        this.waiting = false;
        // Real time per frame from request to picture (drawing, copy and transfer), smoothed so one
        // slow frame does not flip the pacing note on and off. Only for playback-sized steps.
        if (this.sentAt && this.inFlight > 0 && this.inFlight <= 4) {
          const ms = (performance.now() - this.sentAt) / this.inFlight;
          this.drawMs = this.drawMs ? this.drawMs * 0.8 + ms * 0.2 : ms;
        }
        if (m.codeMs !== undefined) this.codeMs = this.codeMs ? this.codeMs * 0.8 + m.codeMs * 0.2 : m.codeMs;
        this.sentAt = 0;
        this.frame += this.inFlight;
        this.inFlight = 0;
        this.size = this.units(m.width, m.height);
        if (this._status.kind === 'booting') this.setStatus({ kind: 'ready' });
        if (m.bitmap) {
          const info: FrameInfo = { frame: this.frame, timeMs: this.frame * this.opts.frameMs, width: this.size.width, height: this.size.height };
          const owner = [...this.frameListeners].at(-1); // one picture, one owner: the viewport closes it
          if (this.frame < this.hold) m.bitmap.close();
          else if (owner) owner(m.bitmap, info);
          else {
            this.dropKept();
            this.kept = { bitmap: m.bitmap, info };
          }
        }
        if (this.pendingRedraw) {
          const next = this.pendingRedraw;
          this.pendingRedraw = null;
          this.redraw(next);
        }
        this.opts.onFrame?.();
        break;
      }
      case 'progress':
        if (this.waiting) this.arm(this.opts.watchdogMs ?? WATCHDOG_MS, 'draw');
        break;
      case 'svg': {
        const w = this.svgWaiters.shift();
        w?.({ svg: m.svg, notes: m.notes, truncated: m.truncated });
        break;
      }
      case 'nodes':
        this.opts.onNodes?.(m.info, m.report);
        break;
      case 'contextLost':
        contexts.lost('pixi-layer');
        if (this.opts.onContextLost) this.opts.onContextLost();
        else this.fail({ kind: 'error', phase: 'draw', name: 'Error', message: 'The GPU dropped this layer’s WebGL drawing. Try again.' });
        break;
      case 'log':
        this.opts.onLog?.(m.lines, m.dropped);
        break;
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
