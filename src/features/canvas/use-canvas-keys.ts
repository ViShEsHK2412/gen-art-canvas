import { useEffect, useRef, type RefObject } from 'react';
import { centredAt, fit, nextPreset, zoomAt, type Camera, type CameraState } from './camera';
import { animateCamera } from './use-camera-input';
import type { ViewCommands } from './view-menu';

type Rect = { x: number; y: number; width: number; height: number };

/** What the canvas keys need to know, read when a key is pressed. */
export interface CanvasKeysContext {
  artboard: () => { width: number; height: number };
  /** The selected layer's placed bounds in artboard units, or null with nothing selected. */
  selection: () => Rect | null;
  onTogglePlay?: () => void;
  /** Alt+H. */
  onToggleHud?: () => void;
}

/** Pointer modes the keys switch on: Space held (drag pans), Z held (click zooms). */
export interface CanvasGesture {
  space: boolean;
  zoom: false | 'in' | 'out';
}

/** A Space press shorter than this, with no pointer movement, is a tap (play/pause), not a hold. */
const TAP_MS = 200;
const FIT_PAD = 48;
const SELECTION_PAD = 64;
const SELECTION_MAX_K = 8;

/** Typing in a field: no canvas shortcut fires. */
export const typing = (t: EventTarget | null) => t instanceof Element && !!t.closest('input, textarea, select, [contenteditable="true"], .cm-editor');
/** Space also activates buttons, sliders and list options: leave it to them. */
const spaceOwned = (t: EventTarget | null) => t instanceof Element && !!t.closest('input, textarea, select, button, dialog, [role="slider"], [role="option"], [role="separator"], [contenteditable="true"], .cm-editor');

/**
 * The canvas keyboard (X §3.2): zoom presets, 100%, fit artboard and fit selection, Z to zoom by
 * clicking, and Space split into tap (play/pause) and hold (drag to pan).
 */
const NO_COMMANDS: ViewCommands = { zoomIn() {}, zoomOut() {}, actual() {}, fitArtboard() {}, fitSelection() {} };

export function useCanvasKeys(host: RefObject<HTMLElement | null>, camera: Camera, ctx: CanvasKeysContext): { gesture: RefObject<CanvasGesture>; commands: RefObject<ViewCommands> } {
  const gesture = useRef<CanvasGesture>({ space: false, zoom: false });
  const commands = useRef<ViewCommands>(NO_COMMANDS);
  const latest = useRef(ctx);
  useEffect(() => {
    latest.current = ctx;
  });

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const g = gesture.current;
    let spaceAt = 0;
    let moved = false;
    let panning = false;
    const view = () => ({ width: el.clientWidth, height: el.clientHeight });
    const setMode = () => {
      if (g.space) el.dataset.pan = panning ? 'dragging' : 'ready';
      else delete el.dataset.pan;
      if (g.zoom && !g.space) el.dataset.zoom = g.zoom;
      else delete el.dataset.zoom;
    };
    // One animation at a time: a new key press cancels the last and starts from where it was heading,
    // so pressing Ctrl+= three times quickly lands three presets up.
    let heading: CameraState | null = null;
    let cancel = () => {};
    const go = (target: CameraState) => {
      cancel();
      heading = target;
      cancel = animateCamera(camera, target, undefined, () => (heading = null));
    };
    const from = () => heading ?? camera.get();
    const artRect = (): Rect => ({ x: 0, y: 0, ...latest.current.artboard() });

    const zoomBy = (dir: 1 | -1) => {
      const t = from();
      const v = view();
      go(zoomAt(t, nextPreset(t.k, dir), v.width / 2, v.height / 2));
    };
    commands.current = {
      zoomIn: () => zoomBy(1),
      zoomOut: () => zoomBy(-1),
      actual: () => go(centredAt(artRect(), view(), 1)),
      fitArtboard: () => go(fit(artRect(), view(), FIT_PAD)),
      fitSelection: () => {
        const sel = latest.current.selection();
        go(sel ? fit(sel, view(), SELECTION_PAD, SELECTION_MAX_K) : fit(artRect(), view(), FIT_PAD));
      },
    };
    const c = commands.current;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const mod = e.ctrlKey || e.metaKey;
      if (e.code === 'Space') {
        if (mod || e.altKey || spaceOwned(e.target)) return;
        e.preventDefault();
        if (e.repeat || g.space) return;
        g.space = true;
        // The event's own time: a busy main thread must not turn a quick tap into a hold.
        spaceAt = e.timeStamp;
        moved = false;
        setMode();
        return;
      }
      if (e.altKey && !mod && e.code === 'KeyH' && !typing(e.target)) {
        e.preventDefault();
        latest.current.onToggleHud?.();
        return;
      }
      if (typing(e.target) || (e.altKey && e.code !== 'KeyZ' && e.key !== 'Alt')) return;
      const plus = e.code === 'Equal' || e.code === 'NumpadAdd';
      const minus = e.code === 'Minus' || e.code === 'NumpadSubtract';
      // Ctrl/Cmd or Shift with = and −: the next preset around the centre (never the browser's zoom).
      if ((plus || minus) && (mod || e.shiftKey)) {
        e.preventDefault();
        zoomBy(plus ? 1 : -1);
        return;
      }
      if (mod) return;
      if (e.shiftKey && e.code === 'Digit0') {
        e.preventDefault();
        c.actual();
      } else if (e.shiftKey && e.code === 'Digit1') {
        e.preventDefault();
        c.fitArtboard();
      } else if (e.shiftKey && e.code === 'Digit2') {
        e.preventDefault();
        c.fitSelection();
      } else if (e.code === 'KeyZ' && !e.shiftKey) {
        g.zoom = e.altKey ? 'out' : 'in';
        setMode();
      } else if (e.key === 'Alt' && g.zoom) {
        g.zoom = 'out';
        setMode();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space' && g.space) {
        e.preventDefault();
        const tap = e.timeStamp - spaceAt < TAP_MS && !moved;
        g.space = false;
        panning = false;
        setMode();
        if (tap) latest.current.onTogglePlay?.();
      } else if (e.code === 'KeyZ') {
        g.zoom = false;
        setMode();
      } else if (e.key === 'Alt' && g.zoom) {
        g.zoom = 'in';
        setMode();
      }
    };

    // A pointer move while Space is down makes it a hold, never a tap.
    const onMove = () => {
      if (g.space) moved = true;
    };
    const onDown = (e: PointerEvent) => {
      if (g.space && (e.button === 0 || e.button === 1)) {
        // The handles never see it; the camera's drag (a mousedown listener) still does.
        e.stopPropagation();
        panning = true;
        moved = true;
        setMode();
        return;
      }
      if (g.zoom && e.button === 0) {
        e.preventDefault();
        e.stopPropagation();
        const r = el.getBoundingClientRect();
        const t = from();
        go(zoomAt(t, nextPreset(t.k, g.zoom === 'in' ? 1 : -1), e.clientX - r.left, e.clientY - r.top));
      }
    };
    const onUp = () => {
      if (!panning) return;
      panning = false;
      setMode();
    };
    // Leaving the window with a key down: no stuck modes.
    const reset = () => {
      g.space = false;
      g.zoom = false;
      panning = false;
      setMode();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', reset);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    // Capture: runs before the handles, so Space-drag and Z-click never move a layer.
    el.addEventListener('pointerdown', onDown, { capture: true });
    return () => {
      cancel();
      commands.current = NO_COMMANDS;
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', reset);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointerdown', onDown, { capture: true });
    };
  }, [host, camera]);

  return { gesture, commands };
}
