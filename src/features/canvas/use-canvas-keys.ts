import { useEffect, useRef, type RefObject } from 'react';
import { useCommands } from '@/features/input/commands';
import { isShapeTool, tools, type ToolId } from '@/features/input/tool-state';
import { centredAt, fit, nextPreset, ZOOM_DRAG_PX, zoomAt, zoomToRect, type Camera, type CameraState } from './camera';
import { animateCamera } from './use-camera-input';
import type { OverlayOption, ViewCommands } from './view-menu';

type Rect = { x: number; y: number; width: number; height: number };

/** What the canvas keys need to know, read when a key is pressed. */
export interface CanvasKeysContext {
  artboard: () => { width: number; height: number };
  /** The selected layer's placed bounds in artboard units, or null with nothing selected. */
  selection: () => Rect | null;
  onTogglePlay?: () => void;
  /** Alt+H. */
  onToggleHud?: () => void;
  /** The overlay switches (2.12): Shift+R, Shift+;, Ctrl+', Shift+G, Alt+O. */
  onToggleView?: (key: OverlayOption) => void;
}

/** Pointer modes: Space held (drag pans), the Zoom tool (click zooms, 'out' with Alt), a pointer gesture under way. */
export interface CanvasGesture {
  space: boolean;
  zoom: false | 'in' | 'out';
  /** A tool's pointer drag is under way: Space then belongs to the tool, not the camera (2.7). */
  busy: boolean;
}

/** A Space press shorter than this, with no pointer movement, is a tap (play/pause), not a hold. */
const TAP_MS = 200;
const FIT_PAD = 48;
const SELECTION_PAD = 64;
const SELECTION_MAX_K = 8;

/** Typing in a field: no canvas shortcut fires. */
export const typing = (t: EventTarget | null) => t instanceof Element && !!t.closest('input, textarea, select, [contenteditable="true"], .cm-editor');
/** Space also activates buttons, sliders and list options: leave it to them. */
const spaceOwned = (t: EventTarget | null) => t instanceof Element && !!t.closest('input, textarea, select, button, dialog, [role="slider"], [role="option"], [role="treeitem"], [role="separator"], [contenteditable="true"], .cm-editor');

/**
 * The canvas keyboard (X §3.2): zoom presets, 100%, fit artboard and fit selection, Space split into tap
 * (play/pause) and hold (drag to pan), and the Hand and Zoom tools' pointer handling (2.7). Z is the
 * Zoom tool: tapped, it stays; held while clicking, it springs back to the tool before it (0.9's Z hold).
 */
const NO_COMMANDS: ViewCommands = { zoomIn() {}, zoomOut() {}, actual() {}, fitArtboard() {}, fitSelection() {} };

export function useCanvasKeys(host: RefObject<HTMLElement | null>, camera: Camera, ctx: CanvasKeysContext): { gesture: RefObject<CanvasGesture>; commands: RefObject<ViewCommands> } {
  const gesture = useRef<CanvasGesture>({ space: false, zoom: false, busy: false });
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
    let alt = false;
    /** Z held: the tool to go back to, and whether a zoom happened while it was held. */
    let spring: { back: ToolId; used: boolean } | null = null;
    /** A Zoom-tool press: where it began (canvas px) and the rectangle drawn while dragging. */
    let press: { from: [number, number]; to: [number, number]; rect: HTMLDivElement | null } | null = null;
    const view = () => ({ width: el.clientWidth, height: el.clientHeight });
    const setMode = () => {
      const tool = tools.get();
      g.zoom = tool === 'zoom' ? (alt ? 'out' : 'in') : false;
      if (g.space || tool === 'hand') el.dataset.pan = panning ? 'dragging' : 'ready';
      else delete el.dataset.pan;
      if (g.zoom && !g.space) el.dataset.zoom = g.zoom;
      else delete el.dataset.zoom;
      // A shape tool draws (2.14): a crosshair, unless Space pans meanwhile.
      if (isShapeTool(tool) && !g.space) el.dataset.draw = '';
      else delete el.dataset.draw;
    };
    const endPress = () => {
      press?.rect?.remove();
      press = null;
      g.busy = panning;
    };
    // A tool switch mid-gesture cancels it (tldraw #10401): a half-drawn zoom rectangle goes.
    const offTool = tools.subscribe(() => {
      endPress();
      setMode();
    });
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

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const mod = e.ctrlKey || e.metaKey;
      if (e.code === 'Space') {
        if (mod || e.altKey || spaceOwned(e.target)) return;
        e.preventDefault();
        // During a tool's drag, Space is the tool's (move the shape being drawn), not a pan.
        if (e.repeat || g.space || (g.busy && !panning)) return;
        g.space = true;
        // The event's own time: a busy main thread must not turn a quick tap into a hold.
        spaceAt = e.timeStamp;
        moved = false;
        setMode();
        return;
      }
      if (e.key === 'Alt') {
        alt = true;
        if (tools.get() === 'zoom') setMode();
      }
      // Zoom, 100%, the fits, the HUD and V and H are commands; Z is kept here for its tap-or-hold timing.
      if (typing(e.target) || mod || (e.altKey && e.code !== 'KeyZ')) return;
      if (e.code === 'KeyZ' && !e.shiftKey && !e.repeat && !spring) {
        alt = e.altKey;
        spring = { back: tools.get() === 'zoom' ? 'zoom' : tools.get(), used: false };
        tools.set('zoom');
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
      } else if (e.code === 'KeyZ' && spring) {
        // Held while zooming: back to the tool before. Tapped: the Zoom tool stays.
        const s = spring;
        spring = null;
        if (s.used) tools.set(s.back);
      } else if (e.key === 'Alt') {
        alt = false;
        if (tools.get() === 'zoom') setMode();
      }
    };

    // A pointer move while Space is down makes it a hold, never a tap.
    const onMove = () => {
      if (g.space) moved = true;
    };
    const local = (e: PointerEvent): [number, number] => {
      const r = el.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    };
    const onDown = (e: PointerEvent) => {
      if ((g.space || tools.get() === 'hand') && (e.button === 0 || e.button === 1)) {
        // The handles never see it; the camera's drag (a mousedown listener) still does.
        e.stopPropagation();
        panning = true;
        g.busy = true;
        moved = true;
        setMode();
        return;
      }
      if (tools.get() === 'zoom' && e.button === 0) {
        e.preventDefault();
        e.stopPropagation();
        if (spring) spring.used = true;
        const at = local(e);
        press = { from: at, to: at, rect: null };
        g.busy = true;
      }
    };
    const onPressMove = (e: PointerEvent) => {
      if (!press) return;
      press.to = local(e);
      if (!press.rect && Math.hypot(press.to[0] - press.from[0], press.to[1] - press.from[1]) < ZOOM_DRAG_PX) return;
      if (!press.rect) {
        press.rect = document.createElement('div');
        press.rect.className = 'zoom-rect';
        el.append(press.rect);
      }
      const x = Math.min(press.from[0], press.to[0]), y = Math.min(press.from[1], press.to[1]);
      press.rect.style.cssText = `left:${x}px;top:${y}px;width:${Math.abs(press.to[0] - press.from[0])}px;height:${Math.abs(press.to[1] - press.from[1])}px`;
    };
    const onUp = (e: PointerEvent) => {
      if (press) {
        const p = press;
        p.to = local(e);
        const dragged = !!p.rect;
        endPress();
        const t = from();
        // A drag frames the rectangle; a click steps one preset around the point (Alt: out).
        go(dragged ? zoomToRect(t, p.from, p.to, view()) : zoomAt(t, nextPreset(t.k, e.altKey || alt ? -1 : 1), p.from[0], p.from[1]));
        return;
      }
      if (!panning) return;
      panning = false;
      g.busy = false;
      setMode();
    };
    // Leaving the window with a key down: no stuck modes.
    const reset = () => {
      g.space = false;
      panning = false;
      alt = false;
      spring = null;
      endPress();
      setMode();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', reset);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointermove', onPressMove);
    window.addEventListener('pointerup', onUp);
    // A tool picked before the canvas mounted (the viewport remounts): its cursor from the first frame.
    const first = requestAnimationFrame(setMode);
    // Capture: runs before the handles, so Space-drag and Z-click never move a layer.
    el.addEventListener('pointerdown', onDown, { capture: true });
    return () => {
      cancel();
      commands.current = NO_COMMANDS;
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', reset);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointermove', onPressMove);
      window.removeEventListener('pointerup', onUp);
      cancelAnimationFrame(first);
      offTool();
      endPress();
      el.removeEventListener('pointerdown', onDown, { capture: true });
    };
  }, [host, camera]);

  // As commands (1.18): Ctrl/Cmd or Shift with = and − step through the zoom presets around the centre
  // (never the browser's own zoom), and hold to keep stepping.
  const view = (fn: (c: ViewCommands) => void) => () => fn(commands.current);
  const zoomKeys = (code: string) => [`$mod+${code}`, `Shift+${code}`, `$mod+Shift+${code}`];
  useCommands([
    { id: 'view.zoom-in', label: 'Zoom in', group: 'View', keys: [...zoomKeys('Equal'), ...zoomKeys('NumpadAdd')], repeat: true, run: view(c => c.zoomIn()) },
    { id: 'view.zoom-out', label: 'Zoom out', group: 'View', keys: [...zoomKeys('Minus'), ...zoomKeys('NumpadSubtract')], repeat: true, run: view(c => c.zoomOut()) },
    { id: 'view.actual', label: 'Zoom to 100%', group: 'View', keywords: ['actual size', 'one to one'], keys: ['Shift+Digit0'], run: view(c => c.actual()) },
    { id: 'view.fit-artboard', label: 'Fit artboard', group: 'View', keywords: ['zoom to fit', 'whole'], keys: ['Shift+Digit1'], run: view(c => c.fitArtboard()) },
    { id: 'view.fit-selection', label: 'Fit selection', group: 'View', keywords: ['zoom to layer'], keys: ['Shift+Digit2'], run: view(c => c.fitSelection()) },
    { id: 'view.hud', label: 'HUD', group: 'View', keywords: ['frame rate', 'fps', 'stats', 'heads-up'], keys: ['Alt+KeyH'], run: () => latest.current.onToggleHud?.() },
    { id: 'view.rulers', label: 'Rulers', group: 'View', keywords: ['measure'], keys: ['Shift+KeyR'], run: () => latest.current.onToggleView?.('rulers') },
    { id: 'view.guides', label: 'Guides', group: 'View', keys: ['Shift+Semicolon'], run: () => latest.current.onToggleView?.('guides') },
    { id: 'view.pixel-grid', label: 'Pixel grid', group: 'View', keywords: ['pixels'], keys: ['$mod+Quote'], run: () => latest.current.onToggleView?.('pixelGrid') },
    { id: 'view.layout-grid', label: 'Layout grid', group: 'View', keywords: ['columns', 'thirds'], keys: ['Shift+KeyG'], run: () => latest.current.onToggleView?.('layoutGrid') },
    { id: 'view.overlays', label: 'All overlays', group: 'View', keywords: ['hide', 'clean'], keys: ['Alt+KeyO'], run: () => latest.current.onToggleView?.('overlays') },
  ]);

  return { gesture, commands };
}
