// One press followed to its release (1.17): the element captures the pointer, so the drag keeps
// coming when it leaves the canvas or the window, and each move hands over every coalesced position
// the browser merged into it (getCoalescedEvents; not on iOS Safari, which gives the event alone).
// Predicted events are left out: what they predict is never committed, and transforms need only the
// latest position. A stroke tool (Phase 6) can take them for its preview.

export interface PointerSink {
  /** Every position since the last call, oldest first, in client px; the event for its key flags. */
  move(points: readonly { clientX: number; clientY: number }[], e: PointerEvent): void;
  up(e: PointerEvent): void;
  /** The browser took the pointer away (pointercancel, or capture lost without a release). */
  lost(): void;
}

/** S10: pointermove events followed, and the positions they handed over (more when the browser merged moves). */
export const pointerStats = { moves: 0, positions: 0 };

/** Starts following the press `e` on `el`; returns a function that stops (called by itself on release). */
export function followPointer(el: Element, e: PointerEvent, sink: PointerSink): () => void {
  const id = e.pointerId;
  try {
    el.setPointerCapture(id);
  } catch {
    // A synthetic event, or a pointer already gone: the window listeners below still follow it.
  }
  let done = false;
  const target = el.ownerDocument.defaultView ?? window;
  const move = (ev: PointerEvent) => {
    if (ev.pointerId !== id) return;
    const all = typeof ev.getCoalescedEvents === 'function' ? ev.getCoalescedEvents() : [];
    pointerStats.moves++;
    pointerStats.positions += all.length || 1;
    sink.move(all.length ? all : [ev], ev);
  };
  const up = (ev: PointerEvent) => {
    if (ev.pointerId !== id) return;
    stop();
    sink.up(ev);
  };
  const lost = (ev: PointerEvent) => {
    if (ev.pointerId !== id) return;
    stop();
    sink.lost();
  };
  // On the window, so a press whose capture failed is still followed; the capture keeps them coming.
  target.addEventListener('pointermove', move);
  target.addEventListener('pointerup', up);
  target.addEventListener('pointercancel', lost);
  const stop = () => {
    if (done) return;
    done = true;
    target.removeEventListener('pointermove', move);
    target.removeEventListener('pointerup', up);
    target.removeEventListener('pointercancel', lost);
    try {
      if (el.hasPointerCapture(id)) el.releasePointerCapture(id);
    } catch {
      // Already released.
    }
  };
  return stop;
}
