import type { FrameInfo, TickSource, TransportState } from '@/lib/sketch-types';
import type { SketchHost } from './host';

const MAX_BATCH = 4;

/**
 * One clock for every layer. Paced by the wall clock, stepped in fixed frames: on a 144 Hz display
 * sketches still play at their own rate, and every frame is the same exact step, so runs repeat.
 * Layers stay on the same frame: the slowest one sets the pace. A layer that joins late (re-run
 * mid-playback) fast-forwards to the current frame on its own before it rejoins.
 */
export class Transport implements TickSource {
  private hosts = new Set<SketchHost>();
  private raf = 0;
  private playStart = 0;
  private framesAtPlay = 0;
  private stateListeners = new Set<() => void>();
  private tickListeners = new Set<(info: FrameInfo) => void>();
  private progress: number[] = [];
  private reportedAt = 0;
  private _state: TransportState = { playing: false, frame: 0, fps: 0 };

  constructor(readonly frameMs: number) {}

  getState = (): TransportState => this._state;

  subscribe = (fn: () => void): (() => void) => {
    this.stateListeners.add(fn);
    return () => this.stateListeners.delete(fn);
  };

  onTick(fn: (info: FrameInfo) => void): () => void {
    this.tickListeners.add(fn);
    return () => this.tickListeners.delete(fn);
  }

  add(host: SketchHost): void {
    this.hosts.add(host);
  }

  remove(host: SketchHost): void {
    this.hosts.delete(host);
  }

  play(): void {
    if (this._state.playing) return;
    this.playStart = performance.now();
    this.framesAtPlay = this._state.frame;
    this.progress = [];
    this.set({ playing: true, fps: 0 });
    this.raf = requestAnimationFrame(this.loop);
  }

  pause(): void {
    cancelAnimationFrame(this.raf);
    this.set({ playing: false, fps: 0 });
  }

  /** Back to frame 0. Callers restart the hosts. */
  rewind(): void {
    this.pause();
    this.set({ frame: 0 });
    this.emitTick();
  }

  dispose(): void {
    cancelAnimationFrame(this.raf);
    this.hosts.clear();
    this.stateListeners.clear();
    this.tickListeners.clear();
  }

  /** Called every display frame, and once while paused to bring late layers up to the current frame. */
  sync(): void {
    const target = this._state.frame;
    for (const h of this.hosts) if (h.frame < target) h.advanceTo(target, Number.MAX_SAFE_INTEGER);
  }

  private loop = () => {
    if (!this._state.playing) return;
    const now = performance.now();
    let due = this.framesAtPlay + Math.floor((now - this.playStart) / this.frameMs);
    // Layers in step with the clock (not ones fast-forwarding after a re-run).
    const inStep = [...this.hosts].filter(h => h.getStatus().kind === 'ready' && h.frame >= this._state.frame - MAX_BATCH);
    const slowest = inStep.length ? Math.min(...inStep.map(h => h.frame)) : due;
    if (due - slowest > MAX_BATCH) {
      // Too slow to keep up: re-anchor so playback continues at the slowest layer's pace.
      due = slowest + MAX_BATCH;
      this.playStart = now;
      this.framesAtPlay = due;
    }
    for (const h of this.hosts) {
      if (h.getStatus().kind !== 'ready') continue;
      // In-step layers move together; a lagging layer fast-forwards in larger batches.
      h.advanceTo(due, inStep.includes(h) ? MAX_BATCH : 120);
    }
    const shown = inStep.length ? Math.min(...inStep.map(h => h.frame)) : this._state.frame;
    if (shown !== this._state.frame) {
      this.progress.push(now);
      this._state = { ...this._state, frame: shown };
      this.emitTick();
    }
    while (this.progress.length && now - (this.progress[0] ?? now) > 1000) this.progress.shift();
    if (now - this.reportedAt > 500) {
      this.reportedAt = now;
      this.set({ fps: this.progress.length });
    }
    this.raf = requestAnimationFrame(this.loop);
  };

  private emitTick() {
    const info: FrameInfo = { frame: this._state.frame, timeMs: this._state.frame * this.frameMs, width: 0, height: 0 };
    for (const fn of this.tickListeners) fn(info);
  }

  private set(patch: Partial<TransportState>) {
    this._state = { ...this._state, ...patch };
    for (const fn of this.stateListeners) fn();
  }
}
