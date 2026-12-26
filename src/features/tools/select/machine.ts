// The Select tool on the canvas (2.8): hover outline, click, Shift-click, double-click into groups,
// Esc, and the marquee. Selection is view state, so none of this writes history. Moving, resizing and
// rotating what is selected are 2.9 and 2.10; until then the 1.15 handles move the one selected layer.
//
// Press rules (16 §3.1, tldraw): a press on an unselected object selects it at once, so a drag moves
// it; a press on one already selected waits for the release, so a multi-selection drags by any
// member, and only a click (no drag) narrows it to that one, or with Shift takes it out.
import { toWorld, type CameraState } from '@/features/canvas/camera';
import type { CanvasApi } from '@/features/canvas/canvas-api';
import type { ScreenLine, SelectionDraw } from '@/features/canvas/overlays/selection';
import type { DocumentV2, Id } from '@/features/document/types';
import type { HitMask } from '@/features/geometry/hit';
import type { Rect } from '@/features/geometry/scene-index';
import { GestureMachine, type GesturePoint } from '@/features/input/gesture';
import { modifierKeys, type ModifierKeys } from '@/features/input/modifiers-keys';
import { followPointer } from '@/features/input/pointer';
import { tools } from '@/features/input/tool-state';
import { hitTest, outlineOf, type Outline } from '../hit-test';
import { atLevel, isWithin, parentOf, pick } from './levels';
import { marqueeIds, marqueeMode, type MarqueeMode } from './marquee';

export interface SelectIndex {
  search(r: Rect): string[];
  searchPoint(p: { x: number; y: number }, margin?: number): string[];
  get(id: string): Rect | undefined;
}

export interface SelectDeps {
  doc(): DocumentV2;
  selection(): readonly Id[];
  setSelection(ids: readonly Id[]): void;
  frame(): number;
  /** Fires when the document or the selection changes: the overlay is drawn again. */
  subscribe(fn: () => void): () => void;
  index: SelectIndex;
  mask(id: Id): HitMask | undefined;
  /** The canvas size, CSS px. */
  viewport(): { w: number; h: number };
}

export interface SelectTool {
  /** Esc: cancels a marquee, else leaves an entered group, else clears the selection. False when there was nothing to do. */
  escape(): boolean;
  /** Whether Esc has anything to do now (the shortcut stays free for others when not). */
  canEscape(): boolean;
  /** The group a double-click entered, or null at the top level. */
  readonly entered: Id | null;
  /** The object the hover outline is on, or null. */
  readonly hover: Id | null;
  dispose(): void;
}

/** The Select tool attached to the canvas, for the Esc command (tool-strip.tsx). */
export const selectTool: { current: SelectTool | null } = { current: null };

const screenLines = (o: Outline, t: CameraState): ScreenLine[] =>
  o.lines.map(({ xy, closed }) => {
    const out = new Float64Array(xy.length);
    for (let i = 0; i < xy.length; i += 2) {
      out[i] = xy[i]! * t.k + t.x;
      out[i + 1] = xy[i + 1]! * t.k + t.y;
    }
    return { xy: out, closed };
  });

const union = (boxes: readonly Rect[]): Rect | null => {
  if (!boxes.length) return null;
  const x0 = Math.min(...boxes.map(b => b.x)), y0 = Math.min(...boxes.map(b => b.y));
  return { x: x0, y: y0, w: Math.max(...boxes.map(b => b.x + b.w)) - x0, h: Math.max(...boxes.map(b => b.y + b.h)) - y0 };
};

/** Clicks in quick succession pair up: the 2nd, 4th… are double-clicks, so a click then a double-click goes one level in, not two. */
const isDouble = (count: number) => count % 2 === 0;

export function attachSelectTool(api: CanvasApi, deps: SelectDeps): SelectTool {
  const { el, camera } = api;
  const keys = modifierKeys();
  let entered: Id | null = null;
  let hover: Id | null = null;
  let machine: GestureMachine | null = null;
  let stopFollowing: (() => void) | null = null;
  let marquee: { from: GesturePoint; to: GesturePoint; mode: MarqueeMode; locked: MarqueeMode | null; base: Id[]; ids: Id[] } | null = null;

  const local = (e: { clientX: number; clientY: number }): GesturePoint => {
    const r = el.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const outline = (id: Id) => outlineOf(deps.doc(), id, { frame: deps.frame(), zoom: camera.get().k, mask: deps.mask, box: deps.index.get.bind(deps.index) });
  const leafAt = (p: GesturePoint, coarse = false): Id | null => {
    const t = camera.get();
    const [x, y] = toWorld(t, p.x, p.y);
    return hitTest(deps.doc(), deps.index, { x, y, frame: deps.frame(), zoom: t.k, viewport: deps.viewport(), coarse, mask: deps.mask });
  };
  /** The entered group, if it still exists. */
  const level = (): Id | null => {
    if (entered !== null && deps.doc().objects[entered]?.kind !== 'group') entered = null;
    return entered;
  };
  const select = (ids: readonly Id[]) => deps.setSelection(ids);
  const selected = (id: Id) => deps.selection().includes(id);

  // ---- drawing --------------------------------------------------------------------------------------
  let frame = 0;
  const draw = () => {
    frame = 0;
    const t = camera.get();
    const lines = (id: Id) => {
      const o = outline(id);
      return o ? screenLines(o, t) : [];
    };
    const sel = deps.selection();
    const boxes = sel.length >= 2 ? sel.map(id => outline(id)?.bbox).filter((b): b is Rect => !!b) : [];
    const b = union(boxes);
    const art = api.artboard();
    const m = marquee;
    const d: SelectionDraw = {
      hover: hover !== null && !marquee ? lines(hover) : [],
      selected: sel.flatMap(lines),
      bounds: b && { x: b.x * t.k + t.x, y: b.y * t.k + t.y, w: b.w * t.k, h: b.h * t.k },
      preview: m ? m.ids.filter(id => !m.base.includes(id)).flatMap(lines) : [],
      marquee: m && { x: Math.min(m.from.x, m.to.x), y: Math.min(m.from.y, m.to.y), w: Math.abs(m.to.x - m.from.x), h: Math.abs(m.to.y - m.from.y), touch: m.mode === 'touch' },
      artboard: { x: t.x, y: t.y, w: art.width * t.k, h: art.height * t.k },
    };
    api.showSelection(d);
  };
  const redraw = () => {
    if (!frame) frame = requestAnimationFrame(draw);
  };

  // ---- clicks ---------------------------------------------------------------------------------------
  /** A double-click: into a group, picking what is under the pointer inside it. */
  const doubleClick = (id: Id, at: GesturePoint) => {
    const doc = deps.doc();
    if (doc.objects[id]?.kind !== 'group') return; // a path's point editing is Phase 3
    entered = id;
    const leaf = leafAt(at);
    const inner = leaf ? atLevel(doc, leaf, id) : null;
    select([inner ?? id]);
  };
  /** A click (no drag) on `id` that was already selected at the press, or a click the handles took. */
  const clickSelected = (id: Id, shift: boolean) => {
    if (shift) select(deps.selection().filter(x => x !== id));
    else select([id]);
  };

  // ---- the press ------------------------------------------------------------------------------------
  const end = () => {
    stopFollowing?.();
    stopFollowing = null;
    api.gesture.current.busy = false;
    window.removeEventListener('keydown', onEscape, true);
  };
  const onEscape = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !machine?.active) return;
    e.preventDefault();
    e.stopPropagation();
    machine.cancel();
    end();
  };
  const down = (e: PointerEvent) => {
    if (tools.get() !== 'select' || e.button !== 0 || api.gesture.current.space || machine?.active || !api.onArt(e)) return;
    keys.sync(e);
    const k = keys.get();
    const at = local(e);
    const doc = deps.doc();
    const before = [...deps.selection()];
    const leaf = leafAt(at, e.pointerType === 'touch');
    const p = leaf ? pick(doc, leaf, level()) : null;
    let pending: { id: Id; shift: boolean } | null = null;
    if (p) {
      entered = p.entered;
      if (!selected(p.id)) select(k.shift ? [...before, p.id] : [p.id]);
      else pending = { id: p.id, shift: k.shift };
    } else {
      entered = null;
      if (!k.shift) select([]);
    }
    hover = null;
    machine = new GestureMachine({
      start(from) {
        // A drag from an object moves it (2.9); from empty canvas it is a marquee.
        if (p) return;
        marquee = { from, to: from, mode: 'enclose', locked: null, base: k.shift ? before : [], ids: [] };
      },
      update(to, keysNow) {
        if (!marquee) return;
        const m = marquee;
        const lock = marqueeMode(to.x - m.from.x, m.locked);
        m.to = to;
        m.mode = lock.mode;
        m.locked = lock.locked;
        const t = camera.get();
        const [x0, y0] = toWorld(t, Math.min(m.from.x, to.x), Math.min(m.from.y, to.y));
        const [x1, y1] = toWorld(t, Math.max(m.from.x, to.x), Math.max(m.from.y, to.y));
        m.ids = marqueeIds(deps.doc(), deps.index, { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, m.mode, entered, outline);
        m.base = keysNow.shift ? before : [];
        redraw();
      },
      commit() {
        if (!marquee) return;
        const m = marquee;
        marquee = null;
        select([...m.base, ...m.ids.filter(id => !m.base.includes(id))]);
        redraw();
      },
      cancel() {
        // Esc mid-marquee: the selection as it was before the press.
        if (marquee) select(before);
        marquee = null;
        redraw();
      },
      click(from, _keys, count) {
        if (isDouble(count) && p) doubleClick(p.id, from);
        else if (pending) clickSelected(pending.id, pending.shift);
      },
    });
    machine.down(at, k, e.pointerType);
    api.gesture.current.busy = true;
    stopFollowing = followPointer(el, e, {
      move(points, ev) {
        keys.sync(ev);
        const last = points[points.length - 1]!;
        machine?.move(local(last), keys.get());
      },
      up(ev) {
        keys.sync(ev);
        machine?.up(local(ev), keys.get());
        end();
      },
      lost() {
        machine?.cancel();
        end();
      },
    });
    window.addEventListener('keydown', onEscape, true);
  };

  // ---- hover ----------------------------------------------------------------------------------------
  const setHover = (id: Id | null) => {
    if (id === hover) return;
    hover = id;
    redraw();
  };
  const move = (e: PointerEvent) => {
    if (machine?.active || e.buttons) return;
    if (tools.get() !== 'select' || api.gesture.current.space || api.gesture.current.busy || !api.onArt(e)) return setHover(null);
    const leaf = leafAt(local(e), e.pointerType === 'touch');
    const p = leaf ? pick(deps.doc(), leaf, level()) : null;
    setHover(p && !selected(p.id) ? p.id : null);
  };
  const leave = () => setHover(null);

  // A press the handles took (the one selected layer) that ended as a click.
  api.onHandleClick((at, k: ModifierKeys, count) => {
    const leaf = leafAt(at);
    const p = leaf ? pick(deps.doc(), leaf, level()) : null;
    if (!p) return;
    entered = p.entered;
    if (isDouble(count)) doubleClick(p.id, at);
    else clickSelected(p.id, k.shift);
  });

  el.addEventListener('pointerdown', down);
  el.addEventListener('pointermove', move);
  el.addEventListener('pointerleave', leave);
  const offCamera = camera.subscribe(redraw);
  const offDoc = deps.subscribe(() => {
    // An entered group the selection left (a layer list click elsewhere) is left too.
    const e = level();
    if (e !== null && !deps.selection().every(id => isWithin(deps.doc(), id, e))) entered = null;
    redraw();
  });
  const offTool = tools.subscribe(() => {
    if (machine?.active) {
      machine.cancel();
      end();
    }
    hover = null;
    redraw();
  });
  redraw();

  const tool: SelectTool = {
    escape() {
      if (machine?.active) {
        machine.cancel();
        end();
        return true;
      }
      const e = level();
      if (e !== null) {
        entered = parentOf(deps.doc(), e);
        select([e]);
        return true;
      }
      if (deps.selection().length) {
        select([]);
        return true;
      }
      return false;
    },
    canEscape: () => !!machine?.active || level() !== null || deps.selection().length > 0,
    get entered() {
      return level();
    },
    get hover() {
      return hover;
    },
    dispose() {
      if (machine?.active) machine.cancel();
      end();
      if (frame) cancelAnimationFrame(frame);
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerleave', leave);
      api.onHandleClick(null);
      offCamera();
      offDoc();
      offTool();
      api.showSelection(null);
      if (selectTool.current === tool) selectTool.current = null;
    },
  };
  selectTool.current = tool;
  return tool;
}
