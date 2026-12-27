// The Select tool on the canvas (2.8): hover outline, click, Shift-click, double-click into groups,
// Esc, and the marquee. Selection is view state, so none of that writes history. Dragging moves the
// selection, Alt-dragging moves copies, and the arrows nudge it (2.9); resizing and rotating are 2.10,
// and until then the 1.15 handles still scale and turn the one selected sketch layer.
//
// Press rules (16 §3.1, tldraw): a press on an unselected object selects it at once, so a drag moves
// it; a press on one already selected waits for the release, so a multi-selection drags by any
// member, and only a click (no drag) narrows it to that one, or with Shift takes it out.
import { toWorld, type CameraState } from '@/features/canvas/camera';
import type { CanvasApi } from '@/features/canvas/canvas-api';
import type { ScreenLine, SelectionDraw } from '@/features/canvas/overlays/selection';
import type { Adjustable } from '@/features/document/adjust';
import type { DocumentV2, Id } from '@/features/document/types';
import type { HitMask } from '@/features/geometry/hit';
import type { Rect } from '@/features/geometry/scene-index';
import { GestureMachine, type GesturePoint } from '@/features/input/gesture';
import { modifierKeys, type ModifierKeys } from '@/features/input/modifiers-keys';
import { followPointer } from '@/features/input/pointer';
import { isShapeTool, tools } from '@/features/input/tool-state';
import type { ApplyOptions, Recipe } from '@/features/document/store';
import { moveObjects } from '@/features/document/ops';
import { hitTest, outlineOf, type Outline } from '../hit-test';
import { atLevel, isWithin, parentOf, pick } from './levels';
import { marqueeIds, marqueeMode, type MarqueeMode } from './marquee';
import { createNudgeMerge, nudgeDelta, NUDGE_MERGE_MS } from './nudge';
import { lockAxis, startTranslate, type GestureStore, type Translate } from './translate';
import { movedBy } from '@/features/document/ops';
import { angleAbout, frameToWorld, multiply, resize, snapAngle, translation, type Affine, type Frame, type Handle } from '@/features/geometry/resize';
import { resizeCursor, rotateCursor } from '@/features/canvas/cursors';
import { grabAt, HANDLE_PX, handleAngle, HIT_PX, layoutHandles, type Grab, type HandleLayout } from './handles';
import { ownCentre, resizeObjects, rotateObjects, type TransformContext } from './transform-ops';
import { shapePlacement } from '../hit-test';
import { createSnapSession, measureBetween, snapBox, type SnapResult, type SnapSession } from '../snap/session';
import { boundsOf, isSquare, shapeFrame, snapBoxFor, snapTargets, toSnapDraw } from './snap-targets';
import type { SnapBox } from '@/features/geometry/ports/excalidraw-snapping';
import { dragValues, liveHandles, setLiveValues, type LiveHandle } from '../shapes/live-handles';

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
  /** The document store: drags and nudges write through it (2.9). */
  store: GestureStore & { apply(recipe: Recipe, options?: ApplyOptions): void };
  /** Lifts objects into the live layer while a drag holds them; [] settles them (display.setLive). */
  setLive(ids: readonly Id[]): void;
  /** Applies changes still waiting for the next frame, before a drag or nudge writes its own. */
  flush?(): void;
  /** Offers an Alt-drag duplicate's offset to Adjust last action (2.17). */
  adjust?(a: Adjustable): void;
}

/** Within this many px of the canvas edge a drag pans the camera (2.9). */
const EDGE_PX = 16;
const EDGE_SPEED = 12;

export interface SelectTool {
  /** Esc: cancels a marquee, else leaves an entered group, else clears the selection. False when there was nothing to do. */
  escape(): boolean;
  /** Whether Esc has anything to do now (the shortcut stays free for others when not). */
  canEscape(): boolean;
  /** The group a double-click entered, or null at the top level. */
  readonly entered: Id | null;
  /** The object the hover outline is on, or null. */
  readonly hover: Id | null;
  /** Whether a press here takes a handle or a live dot of the selection: a shape tool then leaves it to Select. */
  grabs(e: PointerEvent): boolean;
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
    const lay = handleLayout();
    const boxes = sel.length >= 2 && !lay ? sel.map(id => outline(id)?.bbox).filter((b): b is Rect => !!b) : [];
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
      handles: lay && !marquee ? { corners: frameCorners(lay.frame), squares: lay.squares, pivot: lay.pivot } : null,
      dots: lay && !marquee ? liveDots().map(h => [h.at[0] * t.k + t.x, h.at[1] * t.k + t.y] as [number, number]) : [],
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

  // ---- snapping (2.11) --------------------------------------------------------------------------------
  const viewRect = (): Rect => {
    const t = camera.get();
    const { w, h } = deps.viewport();
    const [x0, y0] = toWorld(t, 0, 0), [x1, y1] = toWorld(t, w, h);
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  };
  /** A snapping session for `moving`, against what is in view and the artboard. */
  const startSnap = (moving: SnapBox, leaves: readonly Id[], o: { gaps: boolean; distances: boolean }): SnapSession => {
    const doc = deps.doc();
    const reference = snapTargets({ doc, frame: deps.frame(), view: viewRect(), search: r => deps.index.search(r), outline: id => outline(id)?.bbox, exclude: new Set(leaves) });
    const art = api.artboard();
    // Ruler guides snap too while they show (2.12).
    const guides = api.overlayShown('guides') ? doc.guides : [];
    const along = (axis: 'x' | 'y') => guides.filter(g => g.axis === axis).map(g => g.at);
    return createSnapSession(moving, reference, { ...o, pointsOnly: [snapBox([0, 0, art.width, art.height])], guides: { x: along('x'), y: along('y') } });
  };
  /** Snapping is on unless the View menu turned it off; Ctrl or ⌘ held inverts it. */
  const snapOn = (k: ModifierKeys) => api.snapping() !== k.ctrl;
  const snapFrame = (to: GesturePoint, k: ModifierKeys, axes?: { x: boolean; y: boolean }) => ({ zoom: camera.get().k, enabled: snapOn(k), pointer: to, now: performance.now(), axes });
  let snapShown = false;
  /** What the guides on screen were drawn from: the same lines and distances under the same camera need no redraw. */
  let snapDrawn: { lines: SnapResult['lines']; distances: SnapResult['distances']; cam: ReturnType<typeof camera.get> } | null = null;
  const showSnap = (r: SnapResult | null) => {
    const has = !!r && (r.lines.length > 0 || r.distances.length > 0);
    if (!has && !snapShown) return;
    const cam = camera.get();
    if (has && snapShown && snapDrawn && snapDrawn.lines === r!.lines && snapDrawn.distances === r!.distances && snapDrawn.cam === cam) return;
    snapShown = has;
    snapDrawn = has ? { lines: r!.lines, distances: r!.distances, cam } : null;
    api.showSnap(has ? toSnapDraw(r!.lines, r!.distances, cam) : null);
  };
  /** The selection as one snapping box: a lone object keeps its own (turned) points. */
  const selectionSnapBox = (ids: readonly Id[]): SnapBox | null => {
    const doc = deps.doc();
    const boxes = ids.map(id => outline(id)?.bbox).filter((b): b is Rect => !!b);
    const u = union(boxes);
    if (!u) return null;
    return ids.length === 1 ? snapBoxFor(doc, ids[0]!, deps.frame(), u) : snapBox(boundsOf(u));
  };
  /** Alt with a selection, over another object: the distances between them (Figma, Graphite). */
  const measure = (alt: boolean) => {
    const sel = deps.selection();
    const a = alt && hover !== null && sel.length && !machine?.active && !transforming ? union(sel.map(id => outline(id)?.bbox).filter((b): b is Rect => !!b)) : null;
    const b = a && hover !== null ? outline(hover)?.bbox : undefined;
    showSnap(a && b ? { offset: { x: 0, y: 0 }, lines: [], distances: measureBetween(boundsOf(a), boundsOf(b)) } : null);
  };

  // ---- live-setting dots (2.14) ------------------------------------------------------------------------
  /** The dots of the one selected live shape, world units. */
  const liveDots = (): LiveHandle[] => {
    const sel = deps.selection();
    const o = sel.length === 1 ? deps.doc().objects[sel[0]!] : undefined;
    return o?.kind === 'shape' && !transforming ? liveHandles(o, deps.frame(), camera.get().k) : [];
  };
  /** The dot under a screen point, within 6 px. Dots are checked before the resize squares (S7). */
  /** With a shape tool in hand the selection keeps its handles and dots, as in Inkscape: the shape just drawn can be sized and set without going back to Select. */
  const handlesShown = () => tools.get() === 'select' || isShapeTool(tools.get());
  const dotAt = (at: GesturePoint): LiveHandle | null => {
    const t = camera.get();
    let best: LiveHandle | null = null, bestD = 6;
    // The last dot drawn is on top: an ellipse's end dot wins over a start dot under it.
    for (const h of liveDots()) {
      const d = Math.hypot(h.at[0] * t.k + t.x - at.x, h.at[1] * t.k + t.y - at.y);
      if (d <= bestD) {
        best = h;
        bestD = d;
      }
    }
    return best;
  };
  /** Drags a live-setting dot: one undo step, re-applied from the press every frame (D8). */
  const startLive = (e: PointerEvent, h: LiveHandle, at: GesturePoint) => {
    const id = deps.selection()[0]!;
    const base = deps.doc();
    const o = base.objects[id];
    if (o?.kind !== 'shape') return;
    const frameNo = deps.frame();
    let gesture: ReturnType<GestureStore['gesture']> | null = null;
    transforming = true;
    const tool = new GestureMachine({
      start() {
        deps.flush?.();
        gesture = deps.store.gesture('select.live', { label: 'Edit shape' });
        live([id]);
      },
      update(to, k) {
        const [wx, wy] = toWorld(camera.get(), to.x, to.y);
        const v = dragValues(o, h.id, wx, wy, frameNo, k);
        if (gesture && v) gesture.update(setLiveValues(o, v, frameNo));
      },
      commit() {
        gesture?.commit();
        finish();
      },
      cancel() {
        gesture?.cancel();
        finish();
      },
    });
    const finish = () => {
      transforming = false;
      deps.setLive([]);
      redraw();
    };
    machine = tool;
    tool.down(at, keys.get(), e.pointerType);
    pointer = at;
    api.gesture.current.busy = true;
    offKeys = keys.subscribe(now => tool.keysChanged(now));
    stopFollowing = followPointer(el, e, {
      move(points, ev) {
        keys.sync(ev);
        pointer = local(points[points.length - 1]!);
        tool.move(pointer, keys.get());
      },
      up(ev) {
        keys.sync(ev);
        tool.up(local(ev), keys.get());
        end();
      },
      lost() {
        tool.cancel();
        end();
      },
    });
    window.addEventListener('keydown', onEscape, true);
  };

  // ---- the transform handles (2.10) -------------------------------------------------------------------
  /** A pivot the user dragged (Alt+drag the cross), for this selection only. */
  let pivotSet: { key: string; at: [number, number] } | null = null;
  const selectionKey = () => deps.selection().join(',');
  /** The selection's frame and pivot in world units, or null when the select tool shows no handles. */
  const selectionFrame = (): { frame: Frame; even: boolean; pivot: [number, number]; ids: Id[] } | null => {
    const doc = deps.doc();
    const ids = [...deps.selection()];
    const leaves = movedBy(doc, ids);
    if (!leaves.length) return null;
    const lone = ids.length === 1 ? doc.objects[ids[0]!] : undefined;
    // One sketch layer keeps the 1.15 handles until they are retired.
    if (lone && (lone.kind === 'sketch' || lone.kind === 'generator')) return null;
    const even = leaves.some(id => doc.objects[id]!.kind !== 'shape');
    let frame: Frame | null = null;
    let anchor: [number, number] | null = null;
    if (lone?.kind === 'shape') {
      const p = shapePlacement(lone, deps.frame());
      frame = shapeFrame(lone, deps.frame());
      anchor = [p.ax + p.x, p.ay + p.y];
    } else {
      const box = union(ids.map(id => outline(id)?.bbox).filter((x): x is Rect => !!x));
      if (box) frame = { cx: box.x + box.w / 2, cy: box.y + box.h / 2, w: box.w, h: box.h, rotation: 0 };
    }
    if (!frame) return null;
    const key = selectionKey();
    if (pivotSet && pivotSet.key !== key) pivotSet = null;
    return { frame, even, pivot: pivotSet?.at ?? anchor ?? [frame.cx, frame.cy], ids };
  };
  const toScreenFrame = (f: Frame): Frame => {
    const t = camera.get();
    return { cx: f.cx * t.k + t.x, cy: f.cy * t.k + t.y, w: f.w * t.k, h: f.h * t.k, rotation: f.rotation };
  };
  const handleLayout = (): HandleLayout | null => {
    if (!handlesShown() || translate) return null;
    const s = selectionFrame();
    if (!s) return null;
    const t = camera.get();
    return layoutHandles(toScreenFrame(s.frame), s.even, [s.pivot[0] * t.k + t.x, s.pivot[1] * t.k + t.y]);
  };
  const frameCorners = (f: Frame): [number, number][] => [frameToWorld(f, -f.w / 2, -f.h / 2), frameToWorld(f, f.w / 2, -f.h / 2), frameToWorld(f, f.w / 2, f.h / 2), frameToWorld(f, -f.w / 2, f.h / 2)];
  const cursorFor = (g: Grab, f: Frame, at: GesturePoint): string => {
    if (g.kind === 'pivot') return 'move';
    if (g.kind === 'resize') return resizeCursor(handleAngle(f, g.handle));
    return rotateCursor((Math.atan2(at.y - f.cy, at.x - f.cx) * 180) / Math.PI + 135);
  };
  const setCursor = (c: string) => {
    if (el.style.cursor !== c) el.style.cursor = c;
  };
  /** The angle shown while rotating. */
  const pill = document.createElement('div');
  pill.className = 'angle-pill';
  pill.hidden = true;
  el.appendChild(pill);
  const showPill = (at: GesturePoint | null, deg = 0) => {
    pill.hidden = !at;
    if (!at) return;
    pill.textContent = `${Number(deg.toFixed(0))}°`;
    pill.style.transform = `translate(${Math.round(at.x + 16)}px, ${Math.round(at.y + 16)}px)`;
  };
  let transforming = false;

  /** Starts a handle drag: resize, rotate or moving the pivot. */
  const startTransform = (e: PointerEvent, g: Grab, at: GesturePoint) => {
    const s = selectionFrame();
    if (!s) return;
    const doc = deps.doc();
    const frameNo = deps.frame();
    const leaves = movedBy(doc, s.ids);
    // Each sketch layer's anchor as it was at the press: the gesture works from the start state (D8).
    const anchors = new Map(leaves.map(id => [id, api.sketchBox(id)?.anchor ?? null] as const));
    const ctx: TransformContext = { frame: frameNo, sketchAnchor: id => anchors.get(id) ?? null };
    const individual = api.individualOrigins();
    const centres = new Map(s.ids.map(id => [id, ownCentre(doc, id, ctx)] as const));
    const t0 = camera.get();
    const [pwx, pwy] = toWorld(t0, at.x, at.y);
    const lone = s.ids.length === 1 ? doc.objects[s.ids[0]!] : undefined;
    const rot0 = lone ? (lone.kind === 'shape' ? shapePlacement(lone, frameNo).rotation : 0) : 0;
    let gesture: ReturnType<GestureStore['gesture']> | null = null;
    let handleAt: [number, number] = [0, 0];
    if (g.kind === 'resize') handleAt = frameToWorld(s.frame, (g.handle.hx * s.frame.w) / 2, (g.handle.hy * s.frame.h) / 2);
    const startAngle = angleAbout(s.pivot[0], s.pivot[1], pwx, pwy);
    // The dragged handle snaps as one point, on the axes it moves; never on a turned frame.
    let snap: SnapSession | null = null;
    let snapAxes = { x: true, y: true };
    if (g.kind === 'resize' && isSquare(s.frame.rotation)) {
      const turned = Math.round(s.frame.rotation / 90) % 2 !== 0;
      snapAxes = { x: (turned ? g.handle.hy : g.handle.hx) !== 0, y: (turned ? g.handle.hx : g.handle.hy) !== 0 };
      snap = startSnap({ bounds: [handleAt[0], handleAt[1], handleAt[0], handleAt[1]], points: [handleAt] }, leaves, { gaps: false, distances: false });
    }
    const cursor = cursorFor(g, toScreenFrame(s.frame), at);
    transforming = true;
    const tool = new GestureMachine({
      start() {
        deps.flush?.();
        if (g.kind !== 'pivot') gesture = deps.store.gesture(`select.${g.kind}`, { label: g.kind === 'resize' ? 'Resize' : 'Rotate' });
        live(leaves);
      },
      update(to, k) {
        const [wx, wy] = toWorld(camera.get(), to.x, to.y);
        if (g.kind === 'pivot') {
          pivotSet = { key: selectionKey(), at: [wx, wy] };
          redraw();
          return;
        }
        if (!gesture) return;
        if (g.kind === 'resize') {
          let dx = wx - pwx, dy = wy - pwy;
          if (snap) {
            const sr = snap.update({ x: dx, y: dy }, snapFrame(to, k, snapAxes));
            dx += sr.offset.x;
            dy += sr.offset.y;
            showSnap(sr);
          }
          const r = resize(s.frame, g.handle as Handle, { x: handleAt[0] + dx, y: handleAt[1] + dy }, { proportional: k.shift || s.even, fromCentre: k.alt });
          if (!individual) gesture.update(resizeObjects(doc, s.ids, r.map, ctx));
          else {
            // Each object about its own centre: the same stretch, moved to sit on it.
            const lin: Affine = [r.map[0], r.map[1], r.map[2], r.map[3], 0, 0];
            const recipes = s.ids.map(id => {
              const c = centres.get(id);
              if (!c) return null;
              const m = multiply(translation(c[0], c[1]), multiply(lin, translation(-c[0], -c[1])));
              return resizeObjects(doc, [id], m, ctx);
            });
            gesture.update(st => recipes.forEach(rc => rc?.(st)));
          }
        } else {
          const raw = angleAbout(s.pivot[0], s.pivot[1], wx, wy) - startAngle;
          const wrapped = ((raw + 540) % 360) - 180;
          const deg = snapAngle(rot0 + wrapped, k.shift) - rot0;
          gesture.update(rotateObjects(doc, s.ids, deg, s.pivot, individual, ctx));
          showPill(to, lone ? rot0 + deg : deg);
        }
      },
      commit() {
        gesture?.commit();
        finish();
      },
      cancel() {
        gesture?.cancel();
        finish();
      },
    });
    const finish = () => {
      transforming = false;
      snap = null;
      showSnap(null);
      deps.setLive([]);
      showPill(null);
      setCursor('');
      redraw();
    };
    machine = tool;
    tool.down(at, keys.get(), e.pointerType);
    pointer = at;
    setCursor(cursor);
    api.gesture.current.busy = true;
    offKeys = keys.subscribe(now => tool.keysChanged(now));
    stopFollowing = followPointer(el, e, {
      move(points, ev) {
        keys.sync(ev);
        pointer = local(points[points.length - 1]!);
        tool.move(pointer, keys.get());
      },
      up(ev) {
        keys.sync(ev);
        tool.up(local(ev), keys.get());
        end();
      },
      lost() {
        tool.cancel();
        end();
      },
    });
    window.addEventListener('keydown', onEscape, true);
  };

  // ---- the press ------------------------------------------------------------------------------------
  let offKeys: (() => void) | null = null;
  let edge = 0;
  let pointer: GesturePoint | null = null;
  const end = () => {
    stopFollowing?.();
    stopFollowing = null;
    offKeys?.();
    offKeys = null;
    if (edge) cancelAnimationFrame(edge);
    edge = 0;
    pointer = null;
    api.gesture.current.busy = false;
    window.removeEventListener('keydown', onEscape, true);
  };
  /** While a drag holds the pointer near an edge, the camera pans and the drag follows. */
  const edgeScroll = () => {
    edge = 0;
    if (!machine?.active || !pointer || (!translate && !marquee)) return;
    const { w, h } = deps.viewport();
    const sx = pointer.x < EDGE_PX ? 1 : pointer.x > w - EDGE_PX ? -1 : 0;
    const sy = pointer.y < EDGE_PX ? 1 : pointer.y > h - EDGE_PX ? -1 : 0;
    if (sx || sy) {
      const t = camera.get();
      camera.set({ ...t, x: t.x + sx * EDGE_SPEED, y: t.y + sy * EDGE_SPEED });
      if (marquee) {
        // The marquee's start is a world point: keep it there as the camera moves.
        marquee.from = { x: marquee.from.x + sx * EDGE_SPEED, y: marquee.from.y + sy * EDGE_SPEED };
      }
      machine.move(pointer, keys.get());
    }
    edge = requestAnimationFrame(edgeScroll);
  };
  let translate: Translate | null = null;
  const live = (ids: readonly Id[]) => deps.setLive(ids.filter(id => deps.doc().objects[id]?.kind === 'shape'));
  const onEscape = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !machine?.active) return;
    e.preventDefault();
    e.stopPropagation();
    machine.cancel();
    end();
  };
  /** The live dot or handle a press at `at` takes, if any. */
  const grabbed = (at: GesturePoint, k: { ctrl: boolean; alt: boolean }) => {
    const lay = handleLayout();
    const dot = lay && !k.ctrl ? dotAt(at) : null;
    let grab = !dot && lay ? grabAt(lay, at.x, at.y, k.alt) : null;
    // With a shape tool only the squares drawn take a press: an edge or a rotate zone is where the next
    // shape starts, so drawing beside the last one never resizes it.
    if (grab && tools.get() !== 'select') {
      const onSquare = grab.kind === 'resize' && lay!.squares.some(q => Math.max(Math.abs(at.x - q.x), Math.abs(at.y - q.y)) <= HANDLE_PX / 2 + HIT_PX);
      if (!onSquare) grab = null;
    }
    return { dot, grab };
  };
  const down = (e: PointerEvent) => {
    if (!handlesShown() || e.button !== 0 || api.gesture.current.space || machine?.active || !api.onArt(e)) return;
    keys.sync(e);
    const k = keys.get();
    const at = local(e);
    const { dot, grab } = grabbed(at, k);
    if (dot) return startLive(e, dot, at);
    if (grab) return startTransform(e, grab, at);
    // A shape tool draws everywhere else.
    if (tools.get() !== 'select') return;
    const doc = deps.doc();
    const before = [...deps.selection()];
    const leaf = leafAt(at, e.pointerType === 'touch');
    const p = leaf ? pick(doc, leaf, level()) : null;
    let pending: { id: Id; shift: boolean } | null = null;
    let origin = { x: 0, y: 0 };
    let snap: SnapSession | null = null;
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
        edge ||= requestAnimationFrame(edgeScroll);
        // A drag from an object moves the selection (2.9); from empty canvas it is a marquee.
        if (p) {
          const ids = deps.selection();
          if (!ids.length) return;
          const t = camera.get();
          const [wx, wy] = toWorld(t, from.x, from.y);
          origin = { x: wx, y: wy };
          deps.flush?.();
          translate = startTranslate(deps.store, deps.doc(), ids, deps.frame());
          live(translate.moving);
          const box = selectionSnapBox(ids);
          snap = box && startSnap(box, translate.moving, { gaps: true, distances: true });
          return;
        }
        marquee = { from, to: from, mode: 'enclose', locked: null, base: k.shift ? before : [], ids: [] };
      },
      update(to, keysNow) {
        if (translate) {
          const [wx, wy] = toWorld(camera.get(), to.x, to.y);
          let dx = wx - origin.x, dy = wy - origin.y;
          let axes = { x: true, y: true };
          if (keysNow.shift) {
            // The lock first, then snapping along the axis it left free; none on a 45° lock.
            [dx, dy] = lockAxis(dx, dy);
            axes = { x: dx !== 0 && dy === 0, y: dy !== 0 && dx === 0 };
          }
          if (snap) {
            const r = snap.update({ x: dx, y: dy }, snapFrame(to, keysNow, axes));
            dx += r.offset.x;
            dy += r.offset.y;
            showSnap(r);
          }
          translate.update(dx, dy, keysNow.alt);
          live(translate.moving);
          return;
        }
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
        if (translate) {
          translate.commit();
          const adjustable = translate.adjustable();
          if (adjustable) deps.adjust?.(adjustable);
          translate = null;
          snap = null;
          showSnap(null);
          deps.setLive([]);
          return;
        }
        if (!marquee) return;
        const m = marquee;
        marquee = null;
        select([...m.base, ...m.ids.filter(id => !m.base.includes(id))]);
        redraw();
      },
      cancel() {
        if (translate) {
          // Esc mid-drag: everything back where it was, copies gone, no undo step.
          translate.cancel();
          translate = null;
          snap = null;
          showSnap(null);
          deps.setLive([]);
        }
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
    pointer = at;
    api.gesture.current.busy = true;
    // Alt and Shift pressed or released mid-drag take effect on that frame (S9).
    offKeys = keys.subscribe(now => machine?.keysChanged(now));
    stopFollowing = followPointer(el, e, {
      move(points, ev) {
        keys.sync(ev);
        const last = points[points.length - 1]!;
        pointer = local(last);
        machine?.move(pointer, keys.get());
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
    if (machine?.active || e.buttons || transforming) return;
    if (!handlesShown() || api.gesture.current.space || api.gesture.current.busy || !api.onArt(e)) {
      setCursor('');
      return setHover(null);
    }
    const at = local(e);
    const lay = handleLayout();
    const grab = lay && grabAt(lay, at.x, at.y, e.altKey);
    setCursor(grab && lay ? cursorFor(grab, lay.frame, at) : '');
    if (grab || tools.get() !== 'select') return setHover(null);
    const leaf = leafAt(local(e), e.pointerType === 'touch');
    const p = leaf ? pick(deps.doc(), leaf, level()) : null;
    setHover(p && !selected(p.id) ? p.id : null);
    measure(e.altKey);
  };
  const leave = () => {
    setHover(null);
    measure(false);
  };
  const offMeasure = keys.subscribe(k => {
    if (!machine?.active && !transforming) measure(k.alt);
  });

  // ---- nudges ---------------------------------------------------------------------------------------
  const merge = createNudgeMerge();
  /** Where an arrow key belongs to the canvas: nothing focused, or focus on the canvas itself. */
  const canvasFocused = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    if (!t || t === document.body || t === document.documentElement) return true;
    if (t.isContentEditable || t.closest('input, textarea, select, [role="dialog"], [role="menu"], [role="listbox"], [role="slider"]')) return false;
    return el.contains(t);
  };
  const keyDown = (e: KeyboardEvent) => {
    // Alt and Space with an arrow are not nudges (tldraw #10397), nor Ctrl or ⌘ ones.
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || api.gesture.current.space || machine?.active) return;
    if (tools.get() !== 'select' || !canvasFocused(e)) return;
    // By the key's place (e.code), so any layout works; Shift from either physical key.
    const d = nudgeDelta(e.code, e.shiftKey || keys.get().shift);
    if (!d) return;
    const ids = deps.selection();
    if (!ids.length) return;
    e.preventDefault();
    deps.flush?.();
    const n = ids.length;
    deps.store.apply(moveObjects(ids, d[0], d[1], deps.frame()), { mergeKey: merge.key(ids), mergeWindowMs: NUDGE_MERGE_MS, label: n === 1 ? 'Nudge' : `Nudge ${n} objects` });
  };
  const keyUp = (e: KeyboardEvent) => {
    if (nudgeDelta(e.code, false)) merge.keyUp();
  };
  window.addEventListener('keydown', keyDown);
  window.addEventListener('keyup', keyUp);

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
  const offCamera = camera.subscribe(() => {
    redraw();
    if (!machine?.active && !transforming) measure(keys.get().alt);
  });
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
    grabs(e) {
      // Select's own listener may have taken this press already (listeners run in the order attached).
      if (transforming) return true;
      if (e.button !== 0 || api.gesture.current.space || !api.onArt(e)) return false;
      const { dot, grab } = grabbed(local(e), { ctrl: e.ctrlKey || e.metaKey, alt: e.altKey });
      return !!dot || !!grab;
    },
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
      window.removeEventListener('keydown', keyDown);
      window.removeEventListener('keyup', keyUp);
      api.onHandleClick(null);
      pill.remove();
      el.style.cursor = '';
      offCamera();
      offDoc();
      offTool();
      offMeasure();
      api.showSnap(null);
      api.showSelection(null);
      if (selectTool.current === tool) selectTool.current = null;
    },
  };
  selectTool.current = tool;
  return tool;
}
