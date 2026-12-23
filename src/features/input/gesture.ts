// The gesture state machine every pointer tool uses (1.17; tools from Phase 2 on):
// Idle → Pointing (pressed) → Dragging (moved past the slop) → Done, or Cancelled (Esc, Undo, a lost
// pointer). A press that never becomes a drag is a click, decided on release, with its click count.
// While dragging, the tool's `update` runs at most once a display frame with the latest pointer and
// keys, and is a full re-application from the press (D8): the tool never adds to the last frame.
import type { ModifierKeys } from './modifiers-keys';

export type GestureState = 'idle' | 'pointing' | 'dragging' | 'done' | 'cancelled';

/** S4: screen px a press moves before it is a drag. */
export const DRAG_SLOP = 4;
export const TOUCH_DRAG_SLOP = 6;
/** Two clicks within this time and distance are a double-click. */
export const DOUBLE_CLICK_MS = 500;
const DOUBLE_CLICK_PX = 4;

export interface GesturePoint {
  /** Screen px, relative to the element the gesture is on. */
  x: number;
  y: number;
}

export interface GestureTool {
  /** The drag begins: `from` is where it was pressed, so nothing jumps by the slop. */
  start(from: GesturePoint, keys: ModifierKeys): void;
  /** The drag at the pointer now: from the start, never from the last update. */
  update(at: GesturePoint, keys: ModifierKeys): void;
  commit(): void;
  cancel(): void;
  /** Released without dragging; `count` is 2 for a double-click. */
  click?(at: GesturePoint, keys: ModifierKeys, count: number): void;
}

export interface FrameScheduler {
  request(fn: () => void): number;
  cancel(handle: number): void;
}
const RAF: FrameScheduler = { request: fn => requestAnimationFrame(fn), cancel: h => cancelAnimationFrame(h) };

let lastClick: { at: number; x: number; y: number; count: number } | null = null;

export class GestureMachine {
  state: GestureState = 'idle';
  private from: GesturePoint = { x: 0, y: 0 };
  private at: GesturePoint = { x: 0, y: 0 };
  private keys: ModifierKeys = { shift: false, alt: false, ctrl: false };
  private slop = DRAG_SLOP;
  private frame = 0;
  private pending = false;

  constructor(
    private readonly tool: GestureTool,
    private readonly frames: FrameScheduler = RAF,
    private readonly now: () => number = () => performance.now(),
  ) {}

  /** Pressed: Idle → Pointing. */
  down(p: GesturePoint, keys: ModifierKeys, pointerType = 'mouse'): void {
    if (this.state === 'pointing' || this.state === 'dragging') return;
    this.state = 'pointing';
    this.from = this.at = p;
    this.keys = keys;
    this.slop = pointerType === 'touch' ? TOUCH_DRAG_SLOP : DRAG_SLOP;
  }

  /** The pointer moved: past the slop, Pointing → Dragging; while dragging, an update next frame. */
  move(p: GesturePoint, keys: ModifierKeys): void {
    this.at = p;
    this.keys = keys;
    if (this.state === 'pointing' && Math.hypot(p.x - this.from.x, p.y - this.from.y) >= this.slop) {
      this.state = 'dragging';
      this.tool.start(this.from, keys);
    }
    if (this.state === 'dragging') this.schedule();
  }

  /** S9: a modifier went down or up; while dragging the recipe runs again at once, in this frame. */
  keysChanged(keys: ModifierKeys): void {
    this.keys = keys;
    if (this.state === 'dragging') this.flush();
  }

  /** Released: a drag commits (after one last update at the release point); a press that never moved is a click. */
  up(p: GesturePoint, keys: ModifierKeys): void {
    if (this.state === 'dragging') {
      this.at = p;
      this.keys = keys;
      this.flush();
      this.state = 'done';
      this.tool.commit();
      return;
    }
    if (this.state !== 'pointing') return;
    this.state = 'done';
    const t = this.now();
    const again = lastClick && t - lastClick.at < DOUBLE_CLICK_MS && Math.hypot(p.x - lastClick.x, p.y - lastClick.y) < DOUBLE_CLICK_PX;
    const count = again ? lastClick!.count + 1 : 1;
    lastClick = { at: t, x: p.x, y: p.y, count };
    this.tool.click?.(this.from, keys, count);
  }

  /** Esc, Undo, or the pointer lost: a drag goes back to the start, with no undo step. */
  cancel(): void {
    if (this.state !== 'pointing' && this.state !== 'dragging') return;
    const wasDragging = this.state === 'dragging';
    this.unschedule();
    this.state = 'cancelled';
    if (wasDragging) this.tool.cancel();
  }

  get active(): boolean {
    return this.state === 'pointing' || this.state === 'dragging';
  }

  private schedule() {
    if (this.pending) return;
    this.pending = true;
    this.frame = this.frames.request(() => {
      this.pending = false;
      if (this.state === 'dragging') this.tool.update(this.at, this.keys);
    });
  }
  private unschedule() {
    if (!this.pending) return;
    this.frames.cancel(this.frame);
    this.pending = false;
  }
  private flush() {
    this.unschedule();
    this.tool.update(this.at, this.keys);
  }
}

/** Forgets the last click (tests). */
export function resetClicks(): void {
  lastClick = null;
}
