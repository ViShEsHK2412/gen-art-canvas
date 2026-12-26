import { select } from 'd3-selection';
import { zoom, zoomIdentity, type D3ZoomEvent, type ZoomBehavior } from 'd3-zoom';
import { useEffect, type RefObject } from 'react';
import { pansOnPress, tools } from '@/features/input/tool-state';
import { clampK, MAX_K, MIN_K, nextPreset, zoomAt, type Camera, type CameraState } from './camera';

/** Line-mode wheel deltas (Firefox, some mice) in pixels. */
const LINE_PX = 40;
/** A preset zoom step eases over this long; a trackpad pinch follows the fingers with no easing. */
const TWEEN_MS = 120;

/**
 * Pointer input for the camera on `el`. d3-zoom handles drag-pan (middle button, or left with Space
 * held) and touch pinch. The wheel is ours: Ctrl+wheel zooms around the cursor (a trackpad pinch
 * smoothly, a mouse wheel by presets), a plain wheel pans and Shift swaps the axes.
 */
export function useCameraInput(el: RefObject<HTMLElement | null>, camera: Camera, gesture: RefObject<{ space: boolean }>): void {
  useEffect(() => {
    const host = el.current;
    if (!host) return;
    let syncing = false;
    const behavior: ZoomBehavior<HTMLElement, unknown> = zoom<HTMLElement, unknown>()
      .scaleExtent([MIN_K, MAX_K])
      .filter((e: Event) => {
        if (e.type === 'mousedown') {
          const m = e as MouseEvent;
          return pansOnPress(m.button, gesture.current.space, tools.get());
        }
        return e.type.startsWith('touch');
      })
      .on('zoom', (e: D3ZoomEvent<HTMLElement, unknown>) => {
        if (syncing) return;
        camera.set({ x: e.transform.x, y: e.transform.y, k: e.transform.k });
      });
    const sel = select(host);
    sel.call(behavior).on('dblclick.zoom', null);

    // Keep d3's own transform equal to the camera, whoever moved it.
    const sync = (t: CameraState) => {
      syncing = true;
      behavior.transform(sel, zoomIdentity.translate(t.x, t.y).scale(t.k));
      syncing = false;
    };
    sync(camera.get());
    const off = camera.subscribe(sync);

    let cancelTween = () => {};
    let heading: CameraState | null = null;
    const animateTo = (target: CameraState) => {
      cancelTween();
      heading = target;
      cancelTween = animateCamera(camera, target, undefined, () => (heading = null));
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = host.getBoundingClientRect();
      const px = e.clientX - r.left;
      const py = e.clientY - r.top;
      const unit = e.deltaMode === 1 ? LINE_PX : e.deltaMode === 2 ? host.clientHeight : 1;
      const t = camera.get();
      if (e.ctrlKey || e.metaKey) {
        const pinch = e.deltaMode === 0 && Math.abs(e.deltaY) < 50;
        if (pinch) {
          cancelTween();
          heading = null;
          camera.set(zoomAt(t, clampK(t.k * 2 ** (-e.deltaY * 0.01)), px, py));
        } else {
          // Quick wheel notches add up: each steps from where the last was heading.
          const from = heading ?? t;
          animateTo(zoomAt(from, nextPreset(from.k, e.deltaY < 0 ? 1 : -1), px, py));
        }
        return;
      }
      cancelTween();
      heading = null;
      let dx = e.deltaX * unit;
      let dy = e.deltaY * unit;
      if (e.shiftKey && dx === 0) [dx, dy] = [dy, dx];
      camera.set({ k: t.k, x: t.x - dx, y: t.y - dy });
    };
    host.addEventListener('wheel', onWheel, { passive: false });

    return () => {
      cancelTween();
      off();
      host.removeEventListener('wheel', onWheel);
      sel.on('.zoom', null);
    };
  }, [el, camera, gesture]);
}

/** Eases the camera to a target (wheel presets, keys, the View menu): 120 ms ease-out. Returns a cancel. */
export function animateCamera(camera: Camera, target: CameraState, ms = TWEEN_MS, done?: () => void): () => void {
  const from = camera.get();
  const t0 = performance.now();
  let raf = 0;
  const step = (now: number) => {
    const p = Math.min(1, (now - t0) / ms);
    const e = 1 - (1 - p) ** 3;
    // Zoom moves in log space; the offset follows the zoom, so the point being zoomed on stays put.
    const k = Math.exp(Math.log(from.k) + (Math.log(target.k) - Math.log(from.k)) * e);
    const s = target.k === from.k ? e : (k - from.k) / (target.k - from.k);
    camera.set({ k, x: from.x + (target.x - from.x) * s, y: from.y + (target.y - from.y) * s });
    if (p < 1) raf = requestAnimationFrame(step);
    else done?.();
  };
  raf = requestAnimationFrame(step);
  return () => cancelAnimationFrame(raf);
}
