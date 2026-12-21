// One dispatch per frame (Phase 1, 1.5): a slider scrub fires on every pointer move, often several
// times a frame; only the latest change per key is worth applying. `schedule` keeps the latest per key
// and runs them all on the next animation frame. `flush` runs them now: call it before any other
// change, undo or save, so nothing is applied out of order.
export interface FrameDispatch {
  schedule(key: string, run: () => void): void;
  flush(): void;
  /** Drops what is waiting (a document being replaced). */
  cancel(): void;
  readonly pending: number;
}

export function createFrameDispatch(raf: (fn: () => void) => number = fn => requestAnimationFrame(fn), caf: (id: number) => void = id => cancelAnimationFrame(id)): FrameDispatch {
  const waiting = new Map<string, () => void>();
  let frame: number | null = null;
  const flush = () => {
    if (frame !== null) caf(frame);
    frame = null;
    // In the order the keys were first scheduled; a run may schedule again, for the next frame.
    const runs = [...waiting.values()];
    waiting.clear();
    for (const run of runs) run();
  };
  return {
    schedule(key, run) {
      waiting.set(key, run);
      frame ??= raf(flush);
    },
    flush,
    cancel() {
      waiting.clear();
      if (frame !== null) caf(frame);
      frame = null;
    },
    get pending() {
      return waiting.size;
    },
  };
}
