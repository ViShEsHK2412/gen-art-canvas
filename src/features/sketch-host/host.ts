import type { FrameInfo, FrameListener, FrameSource, SketchStatus, TickSource } from '@/lib/sketch-types';
import type { HostToWorker, WorkerToHost } from './protocol';

export interface SketchHostOptions {
  code: string;
  libraryUrl: string;
  seed: number;
  fps?: number;
  /** A sketch that sends nothing back for this long is stopped. */
  watchdogMs?: number;
  /** Time allowed for loading the library and running setup(). */
  bootMs?: number;
}

/**
 * Runs one sketch in its own worker. The host owns time: each frame it asks the worker to advance
 * exactly one fixed step, waits for the picture, then asks for the next. A worker that stops
 * answering is terminated, so a hung sketch never freezes the editor.
 */
const MAX_BATCH = 4;

export class SketchHost implements FrameSource, TickSource {
  private worker: Worker | null = null;
  private listeners = new Set<FrameListener>();
  private statusListeners = new Set<(s: SketchStatus) => void>();
  private tickListeners = new Set<(info: FrameInfo) => void>();
  private _status: SketchStatus = { kind: 'empty' };
  private frame = 0;
  private waiting = false;
  private inFlight = 0;
  private playStart = 0;
  private framesAtPlay = 0;
  private raf = 0;
  private watchdog = 0;
  private fpsWindow: number[] = [];
  private fpsReportedAt = 0;
  private readonly frameMs: number;

  constructor(private readonly opts: SketchHostOptions) {
    this.frameMs = 1000 / (opts.fps ?? 60);
  }

  get status(): SketchStatus {
    return this._status;
  }

  /** For useSyncExternalStore: subscribe without an immediate call, read with getStatus. */
  subscribeStatus = (fn: () => void): (() => void) => {
    const listener = () => fn();
    this.statusListeners.add(listener);
    return () => this.statusListeners.delete(listener);
  };

  getStatus = (): SketchStatus => this._status;

  onStatus(fn: (s: SketchStatus) => void): () => void {
    this.statusListeners.add(fn);
    fn(this._status);
    return () => this.statusListeners.delete(fn);
  }

  /** Frame timing only (no picture), for readouts like the timecode. Called once per frame. */
  onTick(fn: (info: FrameInfo) => void): () => void {
    this.tickListeners.add(fn);
    return () => this.tickListeners.delete(fn);
  }

  subscribe(listener: FrameListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Load and run setup(). Starts paused on the first frame: the editor never autoplays. */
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
    this.arm(this.opts.bootMs ?? 10_000, 'setup');
    this.send({ type: 'init', libraryUrl: this.opts.libraryUrl, code: this.opts.code, seed: this.opts.seed, frameMs: this.frameMs });
  }

  play(): void {
    if (this._status.kind !== 'paused' && this._status.kind !== 'running') return;
    this.fpsWindow = [];
    this.playStart = performance.now();
    this.framesAtPlay = this.frame;
    this.setStatus({ kind: 'running', fps: 0 });
    this.loop();
  }

  pause(): void {
    if (this._status.kind !== 'running') return;
    cancelAnimationFrame(this.raf);
    this.setStatus({ kind: 'paused' });
  }

  /** Terminates the worker. Safe to call in any state. */
  stop(): void {
    cancelAnimationFrame(this.raf);
    clearTimeout(this.watchdog);
    this.worker?.terminate();
    this.worker = null;
    this.waiting = false;
  }

  dispose(): void {
    this.stop();
    this.listeners.clear();
    this.statusListeners.clear();
    this.tickListeners.clear();
  }

  /**
   * Paced by the wall clock, stepped by a fixed amount: on a 144 Hz display the sketch still plays at
   * its own frame rate, and every frame is the same exact step, so runs stay deterministic. A slow
   * sketch catches up in batches of up to MAX_BATCH frames per picture, then simply falls behind.
   */
  private loop = () => {
    if (this._status.kind !== 'running') return;
    if (!this.waiting) {
      const due = this.framesAtPlay + Math.floor((performance.now() - this.playStart) / this.frameMs);
      const behind = due - this.frame;
      if (behind >= 1) {
        const n = Math.min(behind, MAX_BATCH);
        if (behind > MAX_BATCH) {
          // Too far behind to catch up: re-anchor so playback continues from here at normal speed.
          this.playStart = performance.now();
          this.framesAtPlay = this.frame + n;
        }
        this.waiting = true;
        this.inFlight = n;
        this.arm(this.opts.watchdogMs ?? 3_000, 'draw');
        this.send({ type: 'step', frames: n });
      }
    }
    this.raf = requestAnimationFrame(this.loop);
  };

  private receive(m: WorkerToHost) {
    switch (m.type) {
      case 'ready':
        clearTimeout(this.watchdog);
        this.setStatus({ kind: 'paused' });
        break;
      case 'frame': {
        clearTimeout(this.watchdog);
        this.waiting = false;
        if (this.inFlight > 0) {
          this.frame += this.inFlight;
          this.inFlight = 0;
          const now = performance.now();
          this.fpsWindow.push(now);
          while (this.fpsWindow.length && now - (this.fpsWindow[0] ?? now) > 1000) this.fpsWindow.shift();
          // Pictures shown in the last second, reported twice a second (not per frame: React re-renders on it).
          if (this._status.kind === 'running' && now - this.fpsReportedAt > 500) {
            this.fpsReportedAt = now;
            this.setStatus({ kind: 'running', fps: this.fpsWindow.length });
          }
        }
        const info: FrameInfo = { frame: this.frame, timeMs: this.frame * this.frameMs, width: m.width, height: m.height };
        for (const fn of this.tickListeners) fn(info);
        // One picture, one owner: the most recent subscriber (the viewport) receives and closes it.
        const owner = [...this.listeners].at(-1);
        if (owner) owner(m.bitmap, info);
        else m.bitmap.close();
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

  private fail(status: SketchStatus) {
    this.stop(); // a failed or hung worker is terminated; the last good frame stays on screen
    this.setStatus(status);
  }

  private send(m: HostToWorker) {
    this.worker?.postMessage(m);
  }

  private setStatus(s: SketchStatus) {
    this._status = s;
    for (const fn of this.statusListeners) fn(s);
  }
}
