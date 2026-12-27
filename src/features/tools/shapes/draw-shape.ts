// The shape tools on the canvas (2.14, 16 §3.5): Rectangle (R), Ellipse (O), Polygon (Y), Star
// (Shift+Y), one machine for all four. Drag corner to corner; Shift keeps the shape's natural
// proportions; Alt draws out from the centre; Space mid-drag moves the shape being drawn. A click
// places a default 100 × 100 shape. The tool stays in hand after a shape, so the next drag draws another
// one instead of moving the last (user feedback at the Phase 2 gate); V or Esc goes back to Select. Both
// ends snap like a resize handle (2.11).
//
// S1: the box drawn on each frame is the box saved: the drag is one store gesture re-applied from the
// press (D8), so commit keeps exactly what the last frame showed.
import { toWorld } from '@/features/canvas/camera';
import type { CanvasApi } from '@/features/canvas/canvas-api';
import type { Adjustable } from '@/features/document/adjust';
import { PRIMITIVE_META } from '@/features/document/meta-registry';
import { addObject } from '@/features/document/ops';
import { freshId } from '@/features/document/ids';
import type { ApplyOptions, Recipe } from '@/features/document/store';
import type { DocumentV2, Id, PrimitiveKind } from '@/features/document/types';
import type { HitMask } from '@/features/geometry/hit';
import type { Rect } from '@/features/geometry/scene-index';
import { GestureMachine, type GesturePoint } from '@/features/input/gesture';
import { modifierKeys, type ModifierKeys } from '@/features/input/modifiers-keys';
import { followPointer } from '@/features/input/pointer';
import { isShapeTool, tools, type ShapeToolId } from '@/features/input/tool-state';
import { snapBox, createSnapSession, type SnapResult, type SnapSession } from '../snap/session';
import { outlineOf } from '../hit-test';
import { snapTargets, toSnapDraw } from '../select/snap-targets';
import type { GestureStore } from '../select/translate';
import { selectTool } from '../select/machine';
import { dragBox, newShape, regularAspect } from './new-shape';

export interface ShapeToolDeps {
  doc(): DocumentV2;
  frame(): number;
  index: { search(r: Rect): string[]; get(id: string): Rect | undefined };
  mask(id: Id): HitMask | undefined;
  viewport(): { w: number; h: number };
  store: GestureStore & { apply(recipe: Recipe, options?: ApplyOptions): void };
  setLive(ids: readonly Id[]): void;
  flush?(): void;
  /** Offers the new shape to Adjust last action (2.17). */
  adjust?(a: Adjustable): void;
}

/** A click places a shape this big (16 §3.5). */
export const DEFAULT_SIZE = 100;

const KIND: Record<ShapeToolId, PrimitiveKind> = { rect: 'rect', ellipse: 'ellipse', polygon: 'polygon', star: 'star' };
const LABEL: Record<PrimitiveKind, string> = { rect: 'Draw rectangle', ellipse: 'Draw ellipse', polygon: 'Draw polygon', star: 'Draw star' };
/** h / w that Shift keeps: a square, a circle, or a regular polygon or star standing on its point. */
const aspectOf = (kind: PrimitiveKind) => (kind === 'polygon' || kind === 'star' ? regularAspect(5) : 1);

/** The Params besides W and H that Adjust last action shows for each kind (2.17). */
const EXTRA: Record<PrimitiveKind, readonly string[]> = { rect: ['radius'], ellipse: [], polygon: ['sides', 'radius'], star: ['sides', 'radius'] };

/** A new shape as Adjust last action offers it: W, H and a few Params, re-made about the same centre. */
export function adjustShape(base: DocumentV2, id: Id, kind: PrimitiveKind, box: { x: number; y: number; w: number; h: number }): Adjustable {
  const meta = PRIMITIVE_META[kind];
  const row = (key: string, value: number) => {
    const m = meta[key]!;
    return { key, label: m.label, value, step: m.step ?? 1, min: m.range?.[0], max: m.range?.[1] };
  };
  return {
    label: LABEL[kind],
    params: [row('w', box.w), row('h', box.h), ...EXTRA[kind].map(k => row(k, meta[k]!.default as number))],
    rerun: ({ w = box.w, h = box.h, ...rest }) => addObject(newShape(base, id, kind, { x: box.x, y: box.y, w, h }, rest)),
  };
}

export interface ShapeTool {
  dispose(): void;
}

export function attachShapeTool(api: CanvasApi, deps: ShapeToolDeps): ShapeTool {
  const { el, camera } = api;
  const keys = modifierKeys();
  let machine: GestureMachine | null = null;
  let stopFollowing: (() => void) | null = null;
  let offKeys: (() => void) | null = null;

  const local = (e: { clientX: number; clientY: number }): GesturePoint => {
    const r = el.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const world = (p: GesturePoint): [number, number] => toWorld(camera.get(), p.x, p.y);

  /** A snapping session for one point, against what is in view, the artboard and the guides (2.11, 2.12). */
  const startSnap = (at: [number, number]): SnapSession => {
    const doc = deps.doc();
    const t = camera.get();
    const { w, h } = deps.viewport();
    const [x0, y0] = toWorld(t, 0, 0), [x1, y1] = toWorld(t, w, h);
    const outline = (id: Id) => outlineOf(doc, id, { frame: deps.frame(), zoom: t.k, mask: deps.mask, box: deps.index.get.bind(deps.index) })?.bbox;
    const reference = snapTargets({ doc, frame: deps.frame(), view: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, search: r => deps.index.search(r), outline, exclude: new Set() });
    const art = api.artboard();
    const guides = api.overlayShown('guides') ? doc.guides : [];
    const along = (axis: 'x' | 'y') => guides.filter(g => g.axis === axis).map(g => g.at);
    return createSnapSession({ bounds: [at[0], at[1], at[0], at[1]], points: [at] }, reference, { gaps: false, distances: false, pointsOnly: [snapBox([0, 0, art.width, art.height])], guides: { x: along('x'), y: along('y') } });
  };
  const snapOn = (k: ModifierKeys) => api.snapping() !== k.ctrl;
  let snapShown = false;
  const showSnap = (r: SnapResult | null) => {
    const has = !!r && r.lines.length > 0;
    if (!has && !snapShown) return;
    snapShown = has;
    api.showSnap(has ? toSnapDraw(r!.lines, [], camera.get()) : null);
  };
  /** Where a point snaps: (x, y) moved by the session's offset for a drag of `d` from its start. */
  const snapped = (s: SnapSession, from: [number, number], to: GesturePoint, k: ModifierKeys): [number, number] => {
    const [wx, wy] = world(to);
    const r = s.update({ x: wx - from[0], y: wy - from[1] }, { zoom: camera.get().k, enabled: snapOn(k), pointer: to, now: performance.now() });
    showSnap(r);
    return [wx + r.offset.x, wy + r.offset.y];
  };

  const end = () => {
    spaceHeld = false;
    stopFollowing?.();
    stopFollowing = null;
    offKeys?.();
    offKeys = null;
    api.gesture.current.busy = false;
    window.removeEventListener('keydown', onEscape, true);
    window.removeEventListener('keydown', onSpace, true);
    window.removeEventListener('keyup', onSpace, true);
  };
  const onEscape = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !machine?.active) return;
    e.preventDefault();
    e.stopPropagation();
    machine.cancel();
    end();
  };
  let pointer: GesturePoint | null = null;
  /** Space held mid-drag: the canvas leaves it to the busy tool (use-canvas-keys), so the tool tracks it. */
  let spaceHeld = false;
  /** Space pressed or released mid-drag applies on that frame (S9); it never pans or plays meanwhile. */
  const onSpace = (e: KeyboardEvent) => {
    if (e.code !== 'Space' || !machine?.active) return;
    e.preventDefault();
    spaceHeld = e.type === 'keydown';
    if (pointer) machine.move(pointer, keys.get());
  };

  const down = (e: PointerEvent) => {
    const toolId = tools.get();
    if (!isShapeTool(toolId) || e.button !== 0 || api.gesture.current.space || machine?.active || !api.onArt(e)) return;
    // A press on the selection's handles or live dots sizes or sets that shape (select/machine.ts).
    if (selectTool.current?.grabs(e)) return;
    e.preventDefault();
    keys.sync(e);
    const kind = KIND[toolId];
    const at = local(e);
    const p0 = world(at);
    const snap = startSnap(p0);
    // The press snaps too, so a shape starts on an edge or a guide.
    let a = snapped(snap, p0, at, keys.get());
    const base = deps.doc();
    const id = freshId({ has: x => Object.hasOwn(base.objects, x) });
    const aspect = aspectOf(kind);
    let gesture: ReturnType<GestureStore['gesture']> | null = null;
    let space: { from: [number, number]; a: [number, number] } | null = null;
    let last: { x: number; y: number; w: number; h: number } | null = null;
    const finish = () => {
      showSnap(null);
      deps.setLive([]);
    };
    machine = new GestureMachine({
      start() {
        deps.flush?.();
        gesture = deps.store.gesture('shape.draw', { label: LABEL[kind] });
      },
      update(to, k) {
        if (!gesture) return;
        let b: [number, number];
        if (spaceHeld) {
          // Space: the whole shape follows the pointer, its size kept; releasing it resumes sizing from there.
          const w = world(to);
          space ??= { from: w, a };
          a = [space.a[0] + w[0] - space.from[0], space.a[1] + w[1] - space.from[1]];
          b = w;
          showSnap(null);
        } else {
          space = null;
          b = snapped(snap, p0, to, k);
        }
        const box = dragBox(a, b, { shift: k.shift, alt: k.alt, aspect });
        last = box;
        gesture.update(addObject(newShape(base, id, kind, box)));
        deps.setLive([id]);
      },
      commit() {
        gesture?.commit();
        finish();
        if (last) deps.adjust?.(adjustShape(base, id, kind, last));
      },
      cancel() {
        gesture?.cancel();
        finish();
      },
      click() {
        finish();
        const box = { x: a[0] + DEFAULT_SIZE / 2, y: a[1] + DEFAULT_SIZE / 2, w: DEFAULT_SIZE, h: DEFAULT_SIZE };
        const before = deps.doc();
        deps.store.apply(addObject(newShape(before, id, kind, box)), { label: LABEL[kind] });
        deps.adjust?.(adjustShape(before, id, kind, box));
      },
    });
    machine.down(at, keys.get(), e.pointerType);
    pointer = at;
    api.gesture.current.busy = true;
    offKeys = keys.subscribe(now => machine?.keysChanged(now));
    stopFollowing = followPointer(el, e, {
      move(points, ev) {
        keys.sync(ev);
        pointer = local(points[points.length - 1]!);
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
    window.addEventListener('keydown', onSpace, true);
    window.addEventListener('keyup', onSpace, true);
  };

  el.addEventListener('pointerdown', down);
  // A tool switch mid-drag cancels the shape (tldraw #10401).
  const offTool = tools.subscribe(() => {
    if (machine?.active) {
      machine.cancel();
      end();
    }
  });
  return {
    dispose() {
      el.removeEventListener('pointerdown', down);
      offTool();
      if (machine?.active) machine.cancel();
      end();
    },
  };
}
