// Ruler guides on the canvas (2.12, X §3.5): drag out of a ruler to make one, drag one back into its
// ruler to remove it, drag it to move it, double-click it to type where it goes. Guides sit on whole art
// px, live on the document (so each change is one undo step and saves with the file), and feed snapping
// while they show. This controller sends the document's guides and layout grid to the viewport, which
// draws them with the rulers.
import { toWorld } from '@/features/canvas/camera';
import type { CanvasApi } from '@/features/canvas/canvas-api';
import { putGuide, removeGuide } from '@/features/document/ops';
import { freshId } from '@/features/document/ids';
import type { ApplyOptions, Recipe } from '@/features/document/store';
import type { DocumentV2, Guide } from '@/features/document/types';
import { followPointer } from '@/features/input/pointer';
import { tools } from '@/features/input/tool-state';
import { RULER_THICKNESS } from '@/features/geometry/ports/graphite-ruler';

export interface GuideDeps {
  doc(): DocumentV2;
  subscribe(fn: () => void): () => void;
  store: {
    apply(recipe: Recipe, options?: ApplyOptions): void;
    gesture(id: string, options?: { label?: string }): { update(recipe: Recipe): void; commit(): void; cancel(): void };
  };
}

/** A guide within this many screen px of the pointer is under it. */
export const GUIDE_HIT_PX = 4;
/** A press must travel this far before it moves a guide (a click or double-click does not). */
const DRAG_PX = 3;

export interface GuidesController {
  readonly hot: string | null;
  dispose(): void;
}

export function attachGuides(api: CanvasApi, deps: GuideDeps): GuidesController {
  const { el, camera } = api;
  let hot: string | null = null;
  let input: HTMLInputElement | null = null;
  const local = (e: { clientX: number; clientY: number }) => {
    const r = el.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const send = () => {
    const d = deps.doc();
    api.showGuides({ guides: d.guides, layoutGrid: d.layoutGrid, hot });
  };
  const setHot = (id: string | null) => {
    if (id === hot) return;
    hot = id;
    send();
  };
  /** Where a guide on `axis` would sit for the pointer at p, art px. */
  const worldOf = (axis: 'x' | 'y', p: { x: number; y: number }) => {
    const [wx, wy] = toWorld(camera.get(), p.x, p.y);
    return axis === 'x' ? wx : wy;
  };
  /** Over the ruler a guide on `axis` comes from (or that edge strip, with the rulers off). */
  const overRuler = (axis: 'x' | 'y', p: { x: number; y: number }) => (axis === 'x' ? p.x < RULER_THICKNESS : p.y < RULER_THICKNESS);
  const guideAtPoint = (p: { x: number; y: number }): Guide | null => {
    if (!api.overlayShown('guides')) return null;
    const t = camera.get();
    let best: Guide | null = null, bestD = GUIDE_HIT_PX;
    for (const g of deps.doc().guides) {
      const s = g.axis === 'x' ? g.at * t.k + t.x : g.at * t.k + t.y;
      const d = Math.abs((g.axis === 'x' ? p.x : p.y) - s);
      if (d <= bestD) {
        best = g;
        bestD = d;
      }
    }
    return best;
  };
  const cursorFor = (axis: 'x' | 'y') => (axis === 'x' ? 'ew-resize' : 'ns-resize');

  // ---- a new guide, dragged out of a ruler ----------------------------------------------------------
  const fromRuler = (which: 'top' | 'left', e: PointerEvent) => {
    if (e.button !== 0 || !api.overlayShown('guides') || api.gesture.current.busy) return;
    e.preventDefault();
    const axis = which === 'top' ? 'y' : 'x';
    const id = freshId(new Set(deps.doc().guides.map(g => g.id)), 'm');
    const g = deps.store.gesture('guide.add', { label: 'Add guide' });
    let placed = false;
    hot = id;
    api.gesture.current.busy = true;
    const target = e.currentTarget instanceof Element ? e.currentTarget : el;
    const stop = followPointer(target, e, {
      move(_points, ev) {
        const p = local(ev);
        placed = !overRuler(axis, p);
        g.update(placed ? putGuide({ id, axis, at: worldOf(axis, p) }) : () => {});
      },
      up(ev) {
        const p = local(ev);
        if (!overRuler(axis, p) && placed) g.commit();
        else g.cancel();
        done();
      },
      lost() {
        g.cancel();
        done();
      },
    });
    const done = () => {
      stop();
      api.gesture.current.busy = false;
      hot = null;
      send();
    };
  };
  api.onRulerDown(fromRuler);

  // ---- moving one, or dragging it back into its ruler ----------------------------------------------
  const down = (e: PointerEvent) => {
    if (e.button !== 0 || tools.get() !== 'select' || api.gesture.current.space || api.gesture.current.zoom || api.gesture.current.busy || !api.onArt(e)) return;
    const start = local(e);
    const guide = guideAtPoint(start);
    if (!guide) return;
    // The guide takes this press: the select tool (listening on the same element) never sees it.
    e.stopImmediatePropagation();
    e.preventDefault();
    let g: ReturnType<GuideDeps['store']['gesture']> | null = null;
    api.gesture.current.busy = true;
    setHot(guide.id);
    const stop = followPointer(el, e, {
      move(_points, ev) {
        const p = local(ev);
        if (!g && Math.hypot(p.x - start.x, p.y - start.y) < DRAG_PX) return;
        g ??= deps.store.gesture('guide.move', { label: 'Move guide' });
        g.update(putGuide({ ...guide, at: worldOf(guide.axis, p) }));
      },
      up(ev) {
        const p = local(ev);
        if (g && overRuler(guide.axis, p)) {
          // Back into its ruler: gone, as one undo step.
          g.cancel();
          deps.store.apply(removeGuide(guide.id), { label: 'Remove guide' });
        } else g?.commit();
        done();
      },
      lost() {
        g?.cancel();
        done();
      },
    });
    const done = () => {
      stop();
      api.gesture.current.busy = false;
      hot = null;
      el.style.cursor = '';
      send();
    };
  };

  // ---- hover: the cursor and the guide drawn at full strength --------------------------------------
  const move = (e: PointerEvent) => {
    if (e.buttons || api.gesture.current.busy || tools.get() !== 'select' || !api.onArt(e)) return;
    const guide = guideAtPoint(local(e));
    setHot(guide?.id ?? null);
    if (guide) {
      el.style.cursor = cursorFor(guide.axis);
      // The select tool's hover would reset the cursor and outline an object under the guide.
      e.stopImmediatePropagation();
    }
  };
  const leave = () => setHot(null);

  // ---- double-click: type where it goes ------------------------------------------------------------
  const closeInput = () => {
    input?.remove();
    input = null;
  };
  const dblclick = (e: MouseEvent) => {
    if (tools.get() !== 'select') return;
    const p = local(e);
    const guide = guideAtPoint(p);
    if (!guide) return;
    e.stopImmediatePropagation();
    closeInput();
    const box = document.createElement('input');
    box.className = 'guide-input';
    box.type = 'text';
    box.inputMode = 'decimal';
    box.value = String(guide.at);
    box.setAttribute('aria-label', guide.axis === 'x' ? 'Guide x, art px' : 'Guide y, art px');
    box.style.transform = `translate(${Math.round(p.x + 8)}px, ${Math.round(p.y + 8)}px)`;
    const commit = () => {
      const v = Number(box.value.trim());
      if (box.value.trim() !== '' && Number.isFinite(v) && v !== guide.at && deps.doc().guides.some(x => x.id === guide.id)) deps.store.apply(putGuide({ ...guide, at: v }), { label: 'Move guide' });
      closeInput();
    };
    box.addEventListener('keydown', ev => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        commit();
      } else if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        closeInput();
      }
    });
    box.addEventListener('blur', commit);
    el.appendChild(box);
    input = box;
    box.focus();
    box.select();
  };

  el.addEventListener('pointerdown', down, true);
  el.addEventListener('pointermove', move, true);
  el.addEventListener('pointerleave', leave);
  el.addEventListener('dblclick', dblclick, true);
  const offDoc = deps.subscribe(send);
  send();

  return {
    get hot() {
      return hot;
    },
    dispose() {
      el.removeEventListener('pointerdown', down, true);
      el.removeEventListener('pointermove', move, true);
      el.removeEventListener('pointerleave', leave);
      el.removeEventListener('dblclick', dblclick, true);
      api.onRulerDown(null);
      closeInput();
      offDoc();
      api.showGuides({ guides: [], layoutGrid: null, hot: null });
    },
  };
}
