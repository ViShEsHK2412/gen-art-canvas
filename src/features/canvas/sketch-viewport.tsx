import { useCommands } from '@/features/input/commands';
import { GestureMachine, type GesturePoint } from '@/features/input/gesture';
import { tools } from '@/features/input/tool-state';
import { modifierKeys } from '@/features/input/modifiers-keys';
import { followPointer } from '@/features/input/pointer';
import type { Application, Container, Sprite, Texture } from 'pixi.js';
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { cn } from '@/design-system/cn';
import { Button } from '@/design-system/components/button';
import { PortalContainerContext } from '@/design-system/components/portal-container';
import { Badge, Message, Spinner } from '@/design-system/components/feedback';
import { EmptyHint } from './empty-hint';
import type { BlendMode } from '@/lib/document';
import type { FrameSource, SketchProblem, SketchStatus } from '@/lib/sketch-types';
import { exposeForTests } from '@/lib/dev-hook';
import { cached, contexts, evaluated, frameDeltas, frameWork, owned } from '@/lib/perf';
import { pictureCache } from './picture-cache';
import { CRISP_AFTER_MS, quality } from './crisp';
import type { CrispRun, crispPass } from './crisp-run';
import { createCameraWorld, display } from './display';
import type { RunView, SettledLayer } from './settled-layer';
import type { LiveDraw, LiveLayer } from './live-layer';
import type { Overlay, OverlayColors } from './overlay';
import type { CanvasApi } from './canvas-api';
import { sceneIndex } from './scene';
import type { Drag, Grip, HandleLayout } from './handles';
import { createRulers, type Rulers } from './rulers';
import type { Guide, LayoutGrid } from '@/features/document/types';
import { createDistancePills } from './overlays/distance-pills';
import { cssColor } from './css-color';
import { applyMatrix, IDENTITY, placement, type LayerTransform } from '@/lib/transform';
import { createCamera, fit as fitCamera, toWorld, type Camera, type CameraState } from './camera';
import { typing, useCanvasKeys } from './use-canvas-keys';
import { requestPresent, type PresentMode } from './present';
import { PresentTransport } from './present-transport';
import { createSnapshotRing, SNAPSHOT_MAX, snapshotFit, snapshotLabel, type Snapshot, type SnapshotLayer } from './snapshots';
import { animateCamera, useCameraInput } from './use-camera-input';
import { debounced, readView, writeView } from './view-store';
import { GROUND_TOKEN, overlayOn, ViewMenu, viewOptions, type ViewOptions } from './view-menu';
import { Hud, hudCost, hudRenders } from './hud';
import type { HudInput } from './hud-format';

export interface ViewLayer {
  id: string;
  name: string;
  visible: boolean;
  opacity: number;
  blend: BlendMode;
  status: SketchStatus;
  frames: FrameSource | null;
  /** Where it sits on the artboard, at the frame showing. */
  transform?: LayerTransform;
  /** The layer above that masks this one. */
  maskedBy?: { id: string; inverted: boolean } | null;
  /** A mask: not drawn itself; used by the layer below. */
  isMask?: boolean;
}

export interface SketchViewportProps {
  /** Bottom to top. */
  layers: readonly ViewLayer[];
  artboard: { width: number; height: number };
  /** The primary selected object: its handles, and its problem shown when several layers have one. */
  selectedId: string | null;
  /** The document holds nothing at all (no layers, shapes or groups): the empty hint shows (2.19). Default: no layers. */
  empty?: boolean;
  /** How many objects are selected: with two or more, no single layer's handles show (2.8). */
  selectionCount?: number;
  /** The canvas tools' way in (2.8): called once the canvas is ready; returns a cleanup. */
  onCanvas?: (api: CanvasApi) => (() => void) | void;
  /** The document's layout grid and how the View menu sets it (2.12). */
  layoutGrid?: LayoutGrid | null;
  onLayoutGrid?: (grid: LayoutGrid | null) => void;
  onRestart?: (id: string) => void;
  onNewLayer?: () => void;
  /**
   * A layer's picture at `frame`, drawn at `density` pixels per canvas unit (a crisp replay, 1.16).
   * Paused, 150 ms after the zoom rests, layers shown above 1.25 screen pixels per pixel ask for one.
   */
  onCrisp?: (layerId: string, frame: number, density: number, signal: AbortSignal) => Promise<ImageBitmap>;
  /** A layer shows a quick redraw while its exact frame is replayed in the background. */
  refining?: boolean;
  /** Draws move, scale and rotate handles on the selected layer and reports drags. */
  onTransform?: (id: string, patch: Partial<LayerTransform>) => void;
  /** A handle drag (1.17): one document change re-applied from its start each frame, one undo step. */
  onTransformGesture?: (id: string) => TransformGesture | null;
  /** The selected layer cannot be moved (locked, or in a locked group). */
  selectedLocked?: boolean;
  /** The artboard's name in its label (the project's name). */
  artboardName?: string;
  /** Clicking the artboard label: clear the selection so the inspector shows the artboard. */
  onSelectArtboard?: () => void;
  /** The camera (pan and zoom). The editor owns it so keys and menus can move it; one is made if absent. */
  camera?: Camera;
  /** Saves the camera per project under this key (the project name). */
  viewKey?: string;
  /** A Space tap (pressed and released quickly, without moving the pointer). */
  onTogglePlay?: () => void;
  /** Speed facts for the HUD, read four times a second while it is shown. */
  hudStats?: () => { fps: number; playing: boolean; slowest: { name: string; ms: number } | null };
  /** For the Present transport's play button. */
  playing?: boolean;
  /** R in Present: a new seed for every unlocked layer, as one undo step. */
  onReseed?: () => void;
  /** Set to a function that enters Present (the toolbar button calls it). */
  presentRef?: { current: (() => void) | null };
  /** Laid over the canvas's left edge, hidden while presenting: the tool strip (2.7). */
  tools?: React.ReactNode;
  /** Bottom-left over the canvas: Adjust last action (2.17). */
  corner?: React.ReactNode;
  /** State pages: show Present inside the page, pinned idle or with the pointer just moved. */
  presentDemo?: 'idle' | 'moved';
  /** Each layer's seed and values now, for a snapshot to remember. */
  snapshotLayers?: () => SnapshotLayer[];
  /** "Restore settings" on a snapshot: put its seeds and values back (one undo step). */
  onRestoreSettings?: (layers: SnapshotLayer[]) => void;
  /** The evaluator's settled vector runs, each slotted above the sketch layer it follows (1.15). */
  runs?: readonly RunView[];
  /**
   * Objects a gesture holds, drawn from geometry by the live layer (1.15). A source the canvas reads
   * itself, not a prop value: they change every pointer frame, and a React render of the canvas each
   * frame cost a drag on L about 5 ms.
   */
  live?: LiveSource;
  /** State pages: take snapshots once the picture shows; split at a fraction or hold; one of another size. */
  compareDemo?: { take: number; split?: number; hold?: boolean; otherSize?: boolean };
  className?: string;
}

interface Slot {
  sprite: Sprite | null;
  w: number;
  h: number;
  /** Whether its texture carries mipmaps (decided when the texture is made; changing it remakes it). */
  mips: boolean;
  /** When its last picture arrived: a layer that keeps sending pictures is playing. */
  lastFrameAt: number;
  /** Re-checks the mipmap choice once pictures stop arriving. */
  settle: ReturnType<typeof setTimeout> | undefined;
  off: () => void;
  frames: FrameSource | null;
  transform: LayerTransform;
  /** Picture pixels per canvas unit: 1, 0.5 in Draft, 2 to 4 for a crisp replay (1.16). */
  density: number;
  /** The bitmap's size in pixels (for the owned-memory count). */
  pw: number;
  ph: number;
  /** The frame its live picture shows, and a count that changes with every live picture. */
  frame: number;
  version: number;
  /** The crisp picture's cache key while one is shown: the cache owns that bitmap, not the slot. */
  crisp: string | null;
  /** The live picture, kept while a crisp one is shown: zoomed back out, it is shown again (exact at 100%). */
  base: ImageBitmap | null;
  /** When its hit mask was last taken (2.6). */
  maskAt: number;
}

/** A handle drag's document change: `update` replaces the last one (from the start), `commit` keeps it. */
export interface TransformGesture {
  update(patch: Partial<LayerTransform>): void;
  commit(): void;
  cancel(): void;
}

/** The selected layer, as the handles see it. */
interface HandleTarget {
  id: string;
  size: { w: number; h: number };
  transform: LayerTransform;
  locked: boolean;
}

interface Scene {
  app: Application;
  /** Vector run sprites, interleaved with the sketch sprites in document order. */
  settled: SettledLayer;
  liveLayer: LiveLayer;
  /** The transform handles, in screen space above everything (1.15), and their maths. */
  overlay: Overlay;
  handles: typeof import('./handles');
  board: Container;
  slots: Map<string, Slot>;
  /** Redraws the artboard clip and outline for a new artboard size. */
  relayout: () => void;
  fit: (slot: Slot) => void;
  /** Takes the layer's quarter-resolution alpha for hit testing (2.6), placed as `fit` places its sprite. */
  captureMask: (id: string, slot: Slot, bitmap: ImageBitmap, layerW: number, layerH: number) => void;
  /**
   * Shows `bitmap` as the slot's picture on a new texture (its size or density changed). `crisp`: the
   * picture cache's key when the cache owns the bitmap (a crisp replay), null when the slot owns it.
   */
  setPicture: (slot: Slot, bitmap: ImageBitmap, crisp: string | null) => void;
  /** Shows the live picture kept under a crisp one again. */
  showBase: (slot: Slot) => void;
  /** One crisp pass over the layers (crisp-run.ts, loaded with Pixi). */
  crispPass: typeof crispPass;
  /** Render on the next display frame; several pictures arriving in one frame cost one render. */
  requestRender: () => void;
  /** Render now, recording the frame's timing (for camera moves, which already arrive once per frame). */
  paint: () => void;
  /** Counts a picture upload for the next frame's mipmap cost check. */
  uploaded: (mips: boolean) => void;
  /** Chooses a layer's mipmaps and scaling for the current zoom and play state. */
  quality: (slot: Slot) => void;
  /** Applies the View menu's options (checkerboard, ground, clip or dim outside the artboard). */
  applyView: () => void;
  /** The layers' colour at an artboard pixel (unpremultiplied 0–255), from their own pass. */
  pickRgba: (x: number, y: number) => number[] | null;
  /** The layers' own pass, whole artboard, into a texture the caller owns (capped at SNAPSHOT_MAX). */
  capture: () => Pick<Snapshot, 'texture' | 'w' | 'h' | 'artboard'>;
  /** Shows the snapshot in compareRef: in place of the live picture, or left of the split line. */
  applyCompare: () => void;
}

type CompareMode = 'off' | 'hold' | 'split';

/** Space around the artboard when it is fitted. */
const PAD = 48;
const NO_RUNS: readonly RunView[] = [];
export interface LiveSource {
  get(): readonly LiveDraw[];
  subscribe(fn: () => void): () => void;
}
const NO_LIVE: LiveSource = { get: () => [], subscribe: () => () => {} };
/** Below this artboard width on screen (px), the label hides. */
const LABEL_MIN = 40;
/** Below this zoom, pictures are drawn from mipmaps, so fine detail averages instead of shimmering. */
const MIP_BELOW = 0.75;
/** At and above this zoom, pixels are drawn sharp (nearest neighbour). */
const NEAREST_FROM = 4;
/** A layer is playing while its pictures arrive closer together than this. */
const PLAYING_MS = 300;
/** While playing, mipmaps are kept only if uploading and building them costs less than this per layer. */
const MIP_BUDGET_MS = 2;
/** Checkerboard squares, in screen pixels. */
const CHECK = 8;
/** Tests can turn mipmaps off to measure what they fix. */
const flags = { mipmaps: true };
/** A token as a hex colour for Pixi: tokens are authored in OKLCH, so let the browser resolve them. */
const cssVar = cssColor;

/** 46%, 6.3%, 0.4%: whole numbers from 10% up, one decimal below, never a misleading 0%. */
export function formatZoom(zoom: number): string {
  const pct = zoom * 100;
  if (pct >= 10) return `${Math.round(pct)}%`;
  return `${Math.max(0.1, Math.round(pct * 10) / 10)}%`;
}

type Pixi = typeof import('pixi.js');
/** pixi.js once loaded; the helpers below run only after the scene is built, so it is set by then. */
let pixi: Pixi | null = null;
/** Loads pixi.js and its advanced blend modes (overlay, difference, lighten, darken), once. */
const pixiLoad = { promise: null as Promise<Pixi> | null };
function loadPixi(): Promise<Pixi> {
  pixiLoad.promise ??= Promise.all([import('pixi.js'), import('pixi.js/advanced-blend-modes')]).then(([p]) => (pixi = p));
  return pixiLoad.promise;
}
// Start the download as soon as this module runs, alongside React's first render.
void loadPixi().catch(() => {});

/** One 16 × 16 tile of the transparency checkerboard: 8 px squares in gray.2 and gray.3, drawn sharp. */
function checkerTexture(): Texture {
  const c = document.createElement('canvas');
  c.width = c.height = CHECK * 2;
  const g = c.getContext('2d')!;
  g.fillStyle = cssVar('--gray-2');
  g.fillRect(0, 0, CHECK * 2, CHECK * 2);
  g.fillStyle = cssVar('--gray-3');
  g.fillRect(0, 0, CHECK, CHECK);
  g.fillRect(CHECK, CHECK, CHECK, CHECK);
  const { Texture, ImageSource } = pixi!;
  return new Texture({ source: new ImageSource({ resource: c, scaleMode: 'nearest' }) });
}

function closeSprite(slot: Slot) {
  clearTimeout(slot.settle);
  if (!slot.sprite) return;
  if (slot.crisp) {
    // The picture cache owns a crisp bitmap; the slot owns the live one kept under it.
    slot.sprite.texture.source.resource = null as unknown as ImageBitmap;
    pictureCache.release(slot.crisp);
    slot.crisp = null;
    if (slot.base) owned.remove(slot.base.width, slot.base.height);
    slot.base?.close();
    slot.base = null;
  } else {
    (slot.sprite.texture.source.resource as ImageBitmap | undefined)?.close();
    owned.remove(slot.pw, slot.ph);
  }
  slot.sprite.texture.destroy(true);
  slot.sprite.destroy();
  slot.sprite = null;
}

/** The canvas: the artboard fitted to the panel, every visible layer composited on it, and status overlays. */
/** Memoized: it re-renders when its layers, size or problems change, not on every editor render. */
export const SketchViewport = memo(SketchViewportView);

function SketchViewportView({ layers, runs = NO_RUNS, live = NO_LIVE, artboard, selectedId, onRestart, onNewLayer, onCrisp, refining = false, onTransform, onTransformGesture, selectedLocked = false, camera: given, viewKey, onTogglePlay, hudStats, playing = false, onReseed, presentRef, presentDemo, snapshotLayers, onRestoreSettings, compareDemo, artboardName = 'Artboard', onSelectArtboard, tools: toolStrip, corner, selectionCount = selectedId ? 1 : 0, onCanvas, layoutGrid, onLayoutGrid, empty = layers.length === 0, className }: SketchViewportProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLDivElement>(null);
  const zoomRef = useRef<HTMLSpanElement>(null);
  /** The handles' keyboard focus and accessible name, laid over the selected box (the overlay draws them). */
  const focusRef = useRef<HTMLDivElement>(null);
  /** The layer the handles are on, and where they were last laid out (screen px; the anchor in artboard px). */
  const target = useRef<HandleTarget | null>(null);
  const placed = useRef<{ layout: HandleLayout; anchorArt: [number, number] } | null>(null);
  const ink = useRef<OverlayColors | null>(null);
  /** Whether snap guides or distance pills are on the canvas (showSnap skips clearing what is not there). */
  const snapShown = useRef(false);
  // The 2.12 overlays: the rulers, what the guides controller last sent, the pointer and the selection's extent for the rulers.
  const rulers = useRef<Rulers | null>(null);
  const rulerDown = useRef<((which: 'top' | 'left', e: PointerEvent) => void) | null>(null);
  const docOverlays = useRef<{ guides: readonly Guide[]; layoutGrid: LayoutGrid | null; hot: string | null }>({ guides: [], layoutGrid: null, hot: null });
  const rulerCursor = useRef<{ x: number; y: number } | null>(null);
  const selExtent = useRef<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const drawOverlays = useRef(() => {});
  const syncHandles = useRef(() => {});
  const handleClick = useRef<Parameters<CanvasApi['onHandleClick']>[0]>(null);
  const scene = useRef<Scene | null>(null);
  const own = useMemo(() => (given ? null : createCamera()), [given]);
  const camera = given ?? own!;
  /** Each layer's picture size, for the handles. */
  const [sizes, setSizes] = useState<Record<string, { w: number; h: number }>>({});
  const [ready, setReady] = useState(false);
  // View options: per project, outside the document and its undo, never exported.
  const [view, setView] = useState<ViewOptions>(() => viewOptions(viewKey ? readView(viewKey) : {}));
  const viewRef = useRef(view);
  // Present: `presenting` renders; the ref is what the scene reads, set at once on enter and exit.
  const [presenting, setPresenting] = useState<PresentMode | 'demo' | false>(presentDemo ? 'demo' : false);
  const presentingRef = useRef<PresentMode | 'demo' | false>(presenting);
  const [rootEl, setRootEl] = useState<HTMLElement | null>(null);
  const savedCamera = useRef<CameraState | null>(null);
  const restoring = useRef<{ camera: CameraState; until: number } | null>(null);
  // Snapshots: the session's ring, the one being compared, and how (hold F5, or a split at a fraction).
  const [ring] = useState(() => createSnapshotRing());
  const snapshots = useSyncExternalStore(ring.subscribe, ring.list);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [splitAt, setSplitAt] = useState<number | null>(null);
  const [holding, setHolding] = useState(false);
  const active = snapshots.find(s => s.id === activeId) ?? snapshots.at(-1) ?? null;
  const compareMode: CompareMode = presenting || !active ? 'off' : holding ? 'hold' : splitAt !== null ? 'split' : 'off';
  const compareRef = useRef<{ mode: CompareMode; snap: Snapshot | null; split: number }>({ mode: 'off', snap: null, split: 0.5 });
  const art = useRef(artboard);
  useEffect(() => {
    art.current = artboard;
  }, [artboard]);
  const { gesture, commands } = useCanvasKeys(hostRef, camera, {
    artboard: () => art.current,
    onTogglePlay,
    onToggleHud: () => changeView({ hud: !viewRef.current.hud }),
    onToggleView: key => changeView({ [key]: !viewRef.current[key] }),
    selection: () => {
      const sel = layers.find(l => l.id === selectedId);
      const size = sel && sizes[sel.id];
      if (!sel || !size) return null;
      const m = placement(size.w, size.h, artboard.width, artboard.height, sel.transform ?? IDENTITY);
      const pts = [applyMatrix(m, 0, 0), applyMatrix(m, size.w, 0), applyMatrix(m, size.w, size.h), applyMatrix(m, 0, size.h)];
      const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
      return { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
    },
  });
  useCameraInput(hostRef, camera, gesture);

  // ---- The transform handles (1.15): drawn by the Pixi overlay in screen space ----------------------
  const onTransformRef = useRef(onTransform);
  const onTransformGestureRef = useRef(onTransformGesture);
  const sel = layers.find(l => l.id === selectedId);
  const selSize = sel ? sizes[sel.id] : undefined;
  const handlesOn = ready && !!onTransform && !presenting && selectionCount <= 1 && !!sel && !!selSize && (sel.visible || !!sel.isMask);
  const handleKey = handlesOn ? `${sel.id}|${selSize.w}x${selSize.h}|${JSON.stringify(sel.transform ?? IDENTITY)}|${selectedLocked}|${artboard.width}x${artboard.height}|${view.ground}` : '';
  useLayoutEffect(() => {
    onTransformRef.current = onTransform;
    onTransformGestureRef.current = onTransformGesture;
    // Lays the handles out for the camera now and draws them; the camera calls this on every move.
    syncHandles.current = () => {
      const sc = scene.current;
      if (!sc) return;
      const tg = target.current;
      let p: typeof placed.current = null;
      if (tg) {
        const t = camera.get();
        const { w, h } = tg.size;
        const m = placement(w, h, art.current.width, art.current.height, tg.transform);
        const screen = (x: number, y: number): [number, number] => {
          const [ax, ay] = applyMatrix(m, x, y);
          return [ax * t.k + t.x, ay * t.k + t.y];
        };
        const anchorArt = applyMatrix(m, tg.transform.anchorX * w, tg.transform.anchorY * h) as [number, number];
        const corners = [screen(0, 0), screen(w, 0), screen(w, h), screen(0, h)];
        p = { layout: sc.handles.layout(corners, [anchorArt[0] * t.k + t.x, anchorArt[1] * t.k + t.y], sc.app.renderer.resolution, tg.locked), anchorArt };
      }
      placed.current = p;
      const frame = hostRef.current?.closest('.canvas-frame') ?? undefined;
      ink.current ??= { ink: cssColor('--_ink', frame), fill: cssColor('--_ink-fill', frame) };
      sc.overlay.show(p?.layout ?? null, ink.current);
      const f = focusRef.current;
      if (f && p) {
        const xs = p.layout.box.map(q => q[0]), ys = p.layout.box.map(q => q[1]);
        const x0 = Math.min(...xs), y0 = Math.min(...ys);
        f.style.transform = `translate(${x0}px, ${y0}px)`;
        f.style.width = `${Math.max(...xs) - x0}px`;
        f.style.height = `${Math.max(...ys) - y0}px`;
      }
    };
  });
  useLayoutEffect(() => {
    target.current = handlesOn ? { id: sel.id, size: selSize, transform: sel.transform ?? IDENTITY, locked: selectedLocked } : null;
    // The ground (dark or light) changes the handles' ink.
    ink.current = null;
    syncHandles.current();
    scene.current?.requestRender();
    // handleKey stands for everything the handles show.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handleKey]);
  // Pointer: a press the handles grab never reaches the camera or the canvas below. Capture phase, on the
  // canvas only: buttons and banners over the canvas keep their own clicks.
  useEffect(() => {
    const el = hostRef.current;
    if (!el || !ready) return;
    let machine: GestureMachine | null = null;
    let stopFollowing: (() => void) | null = null;
    let offKeys: (() => void) | null = null;
    const keys = modifierKeys();
    const local = (x: number, y: number): GesturePoint => {
      const r = el.getBoundingClientRect();
      return { x: x - r.left, y: y - r.top };
    };
    const grip = (g: Grip | null) => {
      if (g) el.dataset.grip = g;
      else delete el.dataset.grip;
    };
    const onCanvas = (e: PointerEvent) => e.target === scene.current?.app.canvas;
    const end = () => {
      stopFollowing?.();
      offKeys?.();
      stopFollowing = offKeys = null;
      gesture.current.busy = false;
      window.removeEventListener('keydown', escape, true);
    };
    // A tool switch mid-drag puts the layer back and leaves no undo step (tldraw #10401).
    const offTool = tools.subscribe(() => {
      if (!machine?.active) return;
      machine.cancel();
      end();
    });
    // Esc mid-drag puts the layer back, and goes no further (it would leave focus mode or presenting).
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !machine?.active) return;
      e.preventDefault();
      e.stopPropagation();
      machine.cancel();
      end();
    };
    const down = (e: PointerEvent) => {
      const sc = scene.current, p = placed.current, tg = target.current;
      // The handles belong to the Select tool.
      if (!sc || !p || !tg || e.button !== 0 || gesture.current.space || tools.get() !== 'select' || !onCanvas(e)) return;
      const at = local(e.clientX, e.clientY);
      const g = sc.handles.hitTest(p.layout, at.x, at.y);
      if (!g) return;
      e.stopPropagation();
      e.preventDefault();
      focusRef.current?.focus({ preventScroll: true });
      keys.sync(e);
      // The transform the press began from, and the document change it becomes (one undo step).
      const id = tg.id, t0 = tg.transform, anchor = p.anchorArt;
      let drag: Drag | null = null;
      let change: TransformGesture | null = null;
      machine = new GestureMachine({
        start(from) {
          drag = sc.handles.startDrag(g, toWorld(camera.get(), from.x, from.y), anchor, t0);
          change = onTransformGestureRef.current?.(id) ?? null;
        },
        update(at, k) {
          if (drag && change) change.update(sc.handles.dragTo(drag, toWorld(camera.get(), at.x, at.y), k.shift));
        },
        commit: () => change?.commit(),
        cancel: () => change?.cancel(),
        // No drag: the select tool decides what the click selects.
        click: (from, k, count) => handleClick.current?.(from, k, count),
      });
      machine.down(at, keys.get(), e.pointerType);
      gesture.current.busy = true;
      stopFollowing = followPointer(el, e, {
        move(points, ev) {
          keys.sync(ev);
          const last = points[points.length - 1]!;
          machine?.move(local(last.clientX, last.clientY), keys.get());
        },
        up(ev) {
          keys.sync(ev);
          machine?.up(local(ev.clientX, ev.clientY), keys.get());
          end();
        },
        lost() {
          machine?.cancel();
          end();
        },
      });
      offKeys = keys.subscribe(k => machine?.keysChanged(k));
      window.addEventListener('keydown', escape, true);
    };
    const move = (e: PointerEvent) => {
      const sc = scene.current;
      if (!sc || machine?.active) return;
      const at = local(e.clientX, e.clientY);
      const p = placed.current;
      grip(p && onCanvas(e) && tools.get() === 'select' ? sc.handles.hitTest(p.layout, at.x, at.y) : null);
    };
    el.addEventListener('pointerdown', down, true);
    el.addEventListener('pointermove', move);
    return () => {
      grip(null);
      if (machine?.active) machine.cancel();
      end();
      offTool();
      el.removeEventListener('pointerdown', down, true);
      el.removeEventListener('pointermove', move);
    };
  }, [ready, camera, gesture]);

  // ---- Canvas tools (2.8) ---------------------------------------------------------------------------
  // The sketch layers' placed boxes go into the scene index, for hit testing and the marquee (the
  // evaluator hook indexes the Shapes).
  const [indexed] = useState(() => new Set<string>());
  /** Each placed sketch layer's picture corners and anchor, world units (2.10's resize and rotate). */
  const [sketchBoxes] = useState(() => new Map<string, { corners: [number, number][]; anchor: [number, number] }>());
  useEffect(() => {
    const now = new Set<string>();
    sketchBoxes.clear();
    for (const l of layers) {
      const size = sizes[l.id];
      if (!size || !l.visible) continue;
      const m = placement(size.w, size.h, artboard.width, artboard.height, l.transform ?? IDENTITY);
      const pts = [applyMatrix(m, 0, 0), applyMatrix(m, size.w, 0), applyMatrix(m, size.w, size.h), applyMatrix(m, 0, size.h)];
      const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
      const x0 = Math.min(...xs), y0 = Math.min(...ys);
      const t = l.transform ?? IDENTITY;
      sketchBoxes.set(l.id, { corners: pts, anchor: applyMatrix(m, t.anchorX * size.w, t.anchorY * size.h) });
      sceneIndex.update(l.id, { x: x0, y: y0, w: Math.max(...xs) - x0, h: Math.max(...ys) - y0 });
      now.add(l.id);
    }
    for (const id of indexed) if (!now.has(id)) sceneIndex.remove(id);
    indexed.clear();
    for (const id of now) indexed.add(id);
  }, [layers, sizes, artboard.width, artboard.height, indexed, sketchBoxes]);
  useEffect(() => () => {
    for (const id of indexed) sceneIndex.remove(id);
  }, [indexed]);
  useEffect(() => {
    const el = hostRef.current;
    if (!el || !ready || !onCanvas) return;
    const api: CanvasApi = {
      el,
      camera,
      gesture,
      onArt: e => e.target === scene.current?.app.canvas,
      artboard: () => art.current,
      sketchBox: id => sketchBoxes.get(id) ?? null,
      individualOrigins: () => viewRef.current.individualOrigins,
      snapping: () => viewRef.current.snapping,
      overlayShown: key => !presentingRef.current && overlayOn(viewRef.current, key),
      showGuides(d) {
        docOverlays.current = d;
        drawOverlays.current();
      },
      onRulerDown(fn) {
        rulerDown.current = fn;
      },
      showSnap(d) {
        const sc = scene.current;
        if (!sc) return;
        const frame = hostRef.current?.closest('.canvas-frame') ?? undefined;
        ink.current ??= { ink: cssColor('--_ink', frame), fill: cssColor('--_ink-fill', frame) };
        const shown = presentingRef.current ? null : d;
        // Hover asks for no guides on every move: with none shown, there is nothing to clear or redraw.
        if (!shown && !snapShown.current) return;
        snapShown.current = !!shown;
        sc.overlay.showSnap(shown, sc.app.renderer.resolution, ink.current);
        pills.show(shown?.distances ?? []);
        sc.requestRender();
      },
      showSelection(d) {
        const sc = scene.current;
        if (!sc) return;
        const frame = hostRef.current?.closest('.canvas-frame') ?? undefined;
        ink.current ??= { ink: cssColor('--_ink', frame), fill: cssColor('--_ink-fill', frame) };
        // Presenting shows the art alone; the View menu can turn the hover outline off.
        const shown = !d || presentingRef.current ? null : viewRef.current.hoverOutline ? d : { ...d, hover: [] };
        sc.overlay.showSelection(shown, sc.app.renderer.resolution, ink.current);
        // The rulers shade the selection's extent.
        let e: { x0: number; y0: number; x1: number; y1: number } | null = null;
        for (const l of d?.selected ?? []) {
          for (let i = 0; i < l.xy.length; i += 2) {
            const x = l.xy[i]!, y = l.xy[i + 1]!;
            e = e ? { x0: Math.min(e.x0, x), y0: Math.min(e.y0, y), x1: Math.max(e.x1, x), y1: Math.max(e.y1, y) } : { x0: x, y0: y, x1: x, y1: y };
          }
        }
        const was = selExtent.current;
        selExtent.current = e;
        if (rulers.current?.shown && JSON.stringify(was) !== JSON.stringify(e)) drawOverlays.current();
        sc.requestRender();
      },
      onHandleClick(fn) {
        handleClick.current = fn;
      },
    };
    const pills = createDistancePills(el);
    const off = onCanvas(api);
    return () => {
      off?.();
      handleClick.current = null;
      pills.destroy();
      snapShown.current = false;
      scene.current?.overlay.showSnap(null, 1, ink.current ?? { ink: '', fill: '' });
      scene.current?.overlay.showSelection(null, 1, ink.current ?? { ink: '', fill: '' });
    };
  }, [ready, onCanvas, camera, gesture, sketchBoxes]);
  // The rulers and the view grids (2.12): drawn again on every pan and zoom, pointer move and resize.
  useEffect(() => {
    const el = hostRef.current;
    if (!el || !ready) return;
    const r = createRulers(el);
    rulers.current = r;
    r.onDown((which, e) => rulerDown.current?.(which, e));
    /** `rulersOnly`: the pointer moved, so only the rulers' cursor mark changed; the canvas stays as drawn. */
    const draw = (rulersOnly = false) => {
      const sc = scene.current;
      if (!sc) return;
      const v = viewRef.current;
      const t = camera.get();
      const cam = { k: t.k, x: t.x, y: t.y };
      const vp = { w: el.clientWidth, h: el.clientHeight };
      const dpr = sc.app.renderer.resolution;
      const frame = el.closest('.canvas-frame') ?? undefined;
      ink.current ??= { ink: cssColor('--_ink', frame), fill: cssColor('--_ink-fill', frame) };
      const on = (key: Parameters<typeof overlayOn>[1]) => !presentingRef.current && overlayOn(v, key);
      const d = docOverlays.current;
      const guides = on('guides') ? d.guides : [];
      r.setShown(on('rulers'));
      if (on('rulers')) r.draw({ cam, viewport: vp, dpr, cursor: rulerCursor.current, extent: selExtent.current, guides });
      if (rulersOnly) return;
      const grid = on('layoutGrid') ? d.layoutGrid : null;
      const any = on('pixelGrid') || on('safeAreas') || !!grid || guides.length > 0;
      sc.overlay.showGrids(any ? { cam, viewport: vp, artboard: art.current, pixelGrid: on('pixelGrid'), layoutGrid: grid, safeAreas: on('safeAreas'), guides, hot: d.hot } : null, dpr, ink.current);
      sc.requestRender();
    };
    let raf = 0;
    /** Whether the frame's draw covers the canvas overlays too, not only the rulers. */
    let full = false;
    const schedule = (all: boolean) => {
      full ||= all;
      if (!raf) raf = requestAnimationFrame(() => {
        raf = 0;
        const rulersOnly = !full;
        full = false;
        draw(rulersOnly);
      });
    };
    const soon = () => schedule(true);
    drawOverlays.current = soon;
    const offCam = camera.subscribe(soon);
    const onMove = (e: PointerEvent) => {
      const b = el.getBoundingClientRect();
      rulerCursor.current = { x: e.clientX - b.left, y: e.clientY - b.top };
      if (r.shown) schedule(false);
    };
    const onLeave = () => {
      rulerCursor.current = null;
      if (r.shown) schedule(false);
    };
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerleave', onLeave);
    const ro = new ResizeObserver(soon);
    ro.observe(el);
    draw();
    return () => {
      cancelAnimationFrame(raf);
      offCam();
      ro.disconnect();
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerleave', onLeave);
      r.destroy();
      rulers.current = null;
      drawOverlays.current = () => {};
      scene.current?.overlay.showGrids(null, 1, ink.current ?? { ink: '', fill: '' });
    };
  }, [ready, camera]);
  useEffect(() => {
    drawOverlays.current();
  }, [view, presenting, artboard.width, artboard.height]);
  useEffect(() => {
    const sc = scene.current;
    if (presenting && sc) {
      sc.overlay.showSnap(null, 1, ink.current ?? { ink: '', fill: '' });
      sc.overlay.showSelection(null, 1, ink.current ?? { ink: '', fill: '' });
      sc.requestRender();
    }
  }, [presenting]);
  const nudgeKey = (e: React.KeyboardEvent) => {
    const sc = scene.current, tg = target.current;
    // With a canvas tool attached (2.9), the select tool nudges the whole selection itself.
    if (!sc || !tg || tg.locked || onCanvas) return;
    // By the key's place (e.code), so the arrows nudge on any layout; Shift from the event or the tracker.
    const patch = sc.handles.nudge(e.code.startsWith('Arrow') ? e.code : e.key, e.shiftKey || modifierKeys().get().shift, tg.transform);
    if (!patch) return;
    e.preventDefault();
    onTransform?.(tg.id, patch);
  };

  // ---- Crisp replay (1.16): sharp again 150 ms after the zoom rests, while paused --------------------
  const [crisping, setCrisping] = useState(false);
  const crisp = useRef<{ timer: number; abort: AbortController | null; asked: number; log: CrispRun[] }>({ timer: 0, abort: null, asked: 0, log: [] });
  const crispNow = useRef(() => {});
  const playingRef = useRef(playing);
  useLayoutEffect(() => {
    playingRef.current = playing;
    const c = crisp.current;
    crispNow.current = () => {
      const sc = scene.current;
      c.timer = 0;
      if (!sc || !onCrisp || playingRef.current || presentingRef.current === 'demo') return;
      c.abort?.abort();
      c.abort = null;
      const ac = new AbortController();
      const run = sc.crispPass(sc, { k: camera.get().k, dpr: window.devicePixelRatio || 1, asked: c.asked, replay: onCrisp, signal: ac.signal, current: () => scene.current === sc && !playingRef.current });
      if (!run) return;
      c.abort = ac;
      setCrisping(true);
      void run.then(r => {
        if (c.abort !== ac) return;
        c.abort = null;
        c.log.push(r);
        if (c.log.length > 20) c.log.shift();
        setCrisping(false);
      });
    };
  });
  /** Waits for the zoom (or a new picture) to rest 150 ms; a playing canvas never replays. */
  const scheduleCrisp = useRef(() => {
    const c = crisp.current;
    clearTimeout(c.timer);
    c.asked = performance.now();
    c.timer = window.setTimeout(() => crispNow.current(), CRISP_AFTER_MS);
  });
  useEffect(() => {
    if (!ready) return;
    const off = camera.subscribe(() => {
      // A zoom step supersedes a replay under way: its density may be wrong now.
      crisp.current.abort?.abort();
      scheduleCrisp.current();
    });
    const c = crisp.current;
    exposeForTests('crisp', {
      log: () => c.log,
      busy: () => !!c.abort,
      // A layer's texture: its size in units and pixels, its density, and whether it is a crisp picture.
      slot: (id: string) => {
        const sl = scene.current?.slots.get(id);
        return sl ? { w: sl.w, h: sl.h, pw: sl.pw, ph: sl.ph, density: sl.density, crisp: sl.crisp } : null;
      },
      // The crisp picture shown for a layer, as a PNG data URL.
      picture: (id: string) => {
        const key = scene.current?.slots.get(id)?.crisp;
        const b = key ? pictureCache.get(key)?.bitmap : undefined;
        if (!b) return null;
        const cv = document.createElement('canvas');
        cv.width = b.width;
        cv.height = b.height;
        cv.getContext('2d')!.drawImage(b, 0, 0);
        return cv.toDataURL('image/png');
      },
    });
    return () => {
      off();
      clearTimeout(c.timer);
      c.abort?.abort();
      c.abort = null;
    };
  }, [ready, camera]);
  useEffect(() => {
    if (!ready) return;
    if (playing) {
      crisp.current.abort?.abort();
      clearTimeout(crisp.current.timer);
    } else scheduleCrisp.current();
  }, [playing, ready]);

  // The Pixi scene, created once per mount. Renders on demand: a new frame, a resize, a layer change.
  // Pixi is not part of the first download (0.26): the shell and panels draw first, the booting
  // state shows, and the scene is built once pixi.js has loaded.
  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    let disposed = false;
    let teardown: (() => void) | null = null;
    void loadPixi().then(({ AlphaFilter, Application, Container, Graphics, Matrix, Rectangle, Sprite, Texture, TilingSprite, ImageSource }) => {
      if (disposed) return;
      let ro: ResizeObserver | undefined;
      let offCamera = () => {};
      let offDpr = () => {};
      // The camera moves `world`; layers sit in it in artboard units, clipped to the artboard.
      const world = createCameraWorld({ Container });
      const board = new Container();
      // The layers blend among themselves in their own pass (as in an export, over transparency), and the
      // result is drawn over the checkerboard: otherwise "difference" would blend with the checks.
      board.filters = [new AlphaFilter({ alpha: 1, resolution: 'inherit' })];
      const checker = new TilingSprite({ texture: checkerTexture(), width: 1, height: 1 });
      /** With "Dim": the ground at 70% over everything outside the artboard. */
      const scrim = new Graphics();
      /** The live layers, so the split can mask them as a whole (board keeps its own artboard clip). */
      const live = new Container();
      live.addChild(board);
      /** The snapshot being compared, above the live layers, fitted to the artboard. */
      const compare = new Container();
      const snapSprite = new Sprite(Texture.EMPTY);
      compare.addChild(snapSprite);
      compare.visible = false;
      /** Split masks, in screen space: the snapshot left of the line, the live picture right of it. */
      const splitSnap = new Graphics();
      const splitLive = new Graphics();
      splitSnap.visible = splitLive.visible = false;
      const mask = new Graphics();
      const outline = new Graphics();
      const slots = new Map<string, Slot>();
      let size = { w: el.clientWidth, h: el.clientHeight };

      const fit = (slot: Slot) => {
        if (!slot.sprite || !slot.w) return;
        const { width: AW, height: AH } = art.current;
        // Each layer is fitted inside the artboard (contain) and centred, then moved, scaled and rotated.
        const m = placement(slot.w, slot.h, AW, AH, slot.transform);
        // The texture is `density` pixels per canvas unit: scaled back to the layer's size.
        const d = slot.density;
        slot.sprite.setFromMatrix(new Matrix(m[0] / d, m[1] / d, m[2] / d, m[3] / d, m[4], m[5]));
        quality(slot);
      };

      let maskCanvas: OffscreenCanvas | null = null;
      const captureMask = (id: string, slot: Slot, bitmap: ImageBitmap, layerW: number, layerH: number) => {
        if (!layerW || typeof OffscreenCanvas === 'undefined') return;
        const w = Math.max(1, Math.ceil(bitmap.width / 4)), h = Math.max(1, Math.ceil(bitmap.height / 4));
        maskCanvas ??= new OffscreenCanvas(w, h);
        if (maskCanvas.width !== w || maskCanvas.height !== h) {
          maskCanvas.width = w;
          maskCanvas.height = h;
        }
        const g = maskCanvas.getContext('2d', { willReadFrequently: true });
        if (!g) return;
        g.clearRect(0, 0, w, h);
        g.drawImage(bitmap, 0, 0, w, h);
        const rgba = g.getImageData(0, 0, w, h).data;
        const alpha = new Uint8Array(w * h);
        for (let i = 0; i < alpha.length; i++) alpha[i] = rgba[i * 4 + 3]!;
        // The sprite maps bitmap pixels to artboard units by this matrix (as fit sets it); its inverse,
        // scaled to the mask, takes a world point to a mask pixel.
        const { width: AW, height: AH } = art.current;
        const m = placement(layerW, layerH, AW, AH, slot.transform);
        // Bitmap pixels per layer unit (the density this picture was drawn at).
        const d = bitmap.width / layerW;
        const a = m[0] / d, b = m[1] / d, c = m[2] / d, e = m[3] / d, tx = m[4], ty = m[5];
        const det = a * e - b * c;
        if (!det) return;
        const s = w / bitmap.width;
        const toMask = [(e / det) * s, (-b / det) * s, (-c / det) * s, (a / det) * s, ((c * ty - e * tx) / det) * s, ((b * tx - a * ty) / det) * s] as const;
        display.setMask(id, { id, alpha, w, h, toMask, scale: s / Math.sqrt(Math.abs(det)) });
        slot.maskAt = performance.now();
      };

      /** Upload-plus-mipmap time per layer while playing; above the budget, playing layers drop mipmaps. */
      let playMipsOk = true;
      let slowUploads = 0;
      /** Sharp pixels from 400%, mipmaps below 75% (while paused, or while they are cheap). */
      const quality = (slot: Slot) => {
        const sp = slot.sprite;
        if (!sp) return;
        const k = camera.get().k;
        const playing = performance.now() - slot.lastFrameAt < PLAYING_MS;
        const mips = flags.mipmaps && k < MIP_BELOW && (!playing || playMipsOk);
        const mode = k >= NEAREST_FROM ? 'nearest' : 'linear';
        if (mips !== slot.mips) {
          // Mip levels are fixed when a texture is made, so switching remakes it from the same picture.
          const old = sp.texture;
          sp.texture = new Texture({ source: new ImageSource({ resource: old.source.resource as ImageBitmap, scaleMode: mode, autoGenerateMipmaps: mips }) });
          old.destroy(true);
          slot.mips = mips;
        } else if (sp.texture.source.scaleMode !== mode) {
          sp.texture.source.scaleMode = mode;
          // The setter only changes the style object: update() tells the GPU sampler.
          sp.texture.source.style.update();
        }
      };

      /**
       * The layers' own pass covers only what is on screen (in artboard units), and with Clip only the
       * artboard's part of it. Zoomed in, the whole artboard can pass the GPU's texture limit (8640 px at
       * 800%), and the pass would then be drawn smaller and blurred back up.
       */
      const passArea = (t: CameraState) => {
        const { width: AW, height: AH } = art.current;
        let x0 = Math.floor(-t.x / t.k), y0 = Math.floor(-t.y / t.k);
        let x1 = Math.ceil((size.w - t.x) / t.k), y1 = Math.ceil((size.h - t.y) / t.k);
        if (viewRef.current.outside === 'clip' || presentingRef.current) {
          x0 = Math.max(0, x0);
          y0 = Math.max(0, y0);
          x1 = Math.min(AW, x1);
          y1 = Math.min(AH, y1);
        }
        const area = board.filterArea ?? new Rectangle();
        area.x = x0;
        area.y = y0;
        area.width = Math.max(1, x1 - x0);
        area.height = Math.max(1, y1 - y0);
        board.filterArea = area;
      };

      /** The snapshot is sampled like the layers: sharp pixels from 400%. */
      const snapQuality = (t: CameraState) => {
        const src = snapSprite.texture.source;
        const mode = t.k >= NEAREST_FROM ? 'nearest' : 'linear';
        if (snapSprite.texture === Texture.EMPTY || src.scaleMode === mode) return;
        src.scaleMode = mode;
        src.style.update();
      };

      const applyCompare = () => {
        const c = compareRef.current;
        const snap = c.mode === 'off' ? null : c.snap;
        live.visible = true;
        live.mask = null;
        compare.visible = false;
        compare.mask = null;
        splitSnap.visible = splitLive.visible = false;
        if (!snap || snap.texture.destroyed) return;
        snapSprite.texture = snap.texture;
        const f = snapshotFit(snap, art.current);
        snapSprite.position.set(f.x, f.y);
        snapSprite.setSize(f.w, f.h);
        snapQuality(camera.get());
        compare.visible = true;
        if (c.mode === 'hold') {
          live.visible = false;
          return;
        }
        const x = Math.round(c.split * size.w);
        if (x <= 0) compare.visible = false;
        else if (x >= size.w) live.visible = false;
        else {
          splitSnap.clear().rect(0, 0, x, size.h).fill(0xffffff);
          splitLive.clear().rect(x, 0, size.w - x, size.h).fill(0xffffff);
          splitSnap.visible = splitLive.visible = true;
          compare.mask = splitSnap;
          live.mask = splitLive;
        }
      };
      // A snapshot leaving the ring is destroyed at once: never draw it after that.
      /** Sources of dropped snapshots, so the leak test can check the GPU let every one go. */
      const dropped = new WeakSet<object>();
      ring.setBeforeDrop(s => {
        dropped.add(s.texture.source);
        if (snapSprite.texture !== s.texture) return;
        snapSprite.texture = Texture.EMPTY;
        compareRef.current = { ...compareRef.current, snap: null };
        applyCompare();
      });

      /** Everything that follows the camera, set directly: no React render while panning or zooming. */
      const applyCamera = (t: CameraState) => {
        const sc = scene.current;
        const { width: AW, height: AH } = art.current;
        world.position.set(t.x, t.y);
        world.scale.set(t.k);
        // Squares stay 8 screen px at every zoom.
        checker.tileScale.set(1 / t.k);
        for (const slot of slots.values()) quality(slot);
        passArea(t);
        snapQuality(t);
        mask.position.set(t.x, t.y);
        mask.scale.set(t.k);
        // The outline stays one screen pixel wide at every zoom, so it is drawn in screen space.
        outline.clear().rect(Math.round(t.x) - 0.5, Math.round(t.y) - 0.5, Math.round(AW * t.k) + 1, Math.round(AH * t.k) + 1).stroke({ width: 1, color: cssVar('--color-line-subtle') });
        const label = labelRef.current;
        if (label) {
          const w = AW * t.k;
          label.style.setProperty('--x', `${t.x}px`);
          label.style.setProperty('--y', `${t.y}px`);
          // Half the artboard's width less 16 px: it never reaches the top-centre rotate handle.
          label.style.setProperty('--w', `${Math.max(0, w / 2 - 16)}px`);
          label.toggleAttribute('data-tiny', w < LABEL_MIN);
        }
        // The handles are drawn in screen space: laid out again for the new camera, in the same frame.
        syncHandles.current();
        if (zoomRef.current) zoomRef.current.textContent = formatZoom(t.k);
        // Camera changes arrive once per display frame already: draw now, in the same frame.
        sc?.paint();
      };

      /** The View options, applied to the scene: read on every relayout and whenever they change. */
      const applyView = () => {
        const v = viewRef.current;
        const { width: AW, height: AH } = art.current;
        const ground = cssVar(GROUND_TOKEN[v.ground]);
        if (scene.current) scene.current.app.renderer.background.color = ground;
        checker.visible = v.checkerboard;
        // Present shows the artwork alone: always clipped, no outline.
        const clip = v.outside === 'clip' || !!presentingRef.current;
        outline.visible = !presentingRef.current;
        board.mask = clip ? mask : null;
        mask.visible = clip;
        passArea(camera.get());
        scrim.visible = !clip;
        const E = 1e6;
        scrim
          .clear()
          .rect(-E, -E, AW + 2 * E, E)
          .rect(-E, AH, AW + 2 * E, E)
          .rect(-E, 0, E, AH)
          .rect(AW, 0, E, AH)
          .fill({ color: ground, alpha: 0.7 });
      };

      const relayout = () => {
        const { width: AW, height: AH } = art.current;
        mask.clear().rect(0, 0, AW, AH).fill(0xffffff);
        checker.width = AW;
        checker.height = AH;
        applyView();
        for (const slot of slots.values()) fit(slot);
        applyCamera(camera.get());
      };

      void (async () => {
        const app = new Application();
        await app.init({
          width: Math.max(1, el.clientWidth),
          height: Math.max(1, el.clientHeight),
          background: cssVar('--color-canvas-ground'),
          resolution: window.devicePixelRatio || 1,
          autoDensity: true,
          autoStart: false,
          antialias: false,
          useBackBuffer: true, // the advanced blend modes (overlay, difference, lighten, darken) read the back buffer
          preference: 'webgl',
          // Input is ours (features/input): Pixi's own pointer events hit-tested the whole scene on every
          // move, most of a hover's cost on the 2,000-shape poster.
          eventMode: 'none',
          eventFeatures: { move: false, globalMove: false, click: false, wheel: false },
        });
        // Loaded with Pixi, not with the page: both only matter once the scene exists.
        const [{ createSettledLayer }, { createLiveLayer }, { createOverlay }, handles, { crispPass, slotPictures }] = await Promise.all([import('./settled-layer'), import('./live-layer'), import('./overlay'), import('./handles'), import('./crisp-run')]);
        if (disposed) {
          // Not `true`: that also frees the batches every Pixi app shares, breaking the one still running.
          app.destroy({ removeView: true });
          return;
        }
        contexts.acquire('viewport');
        app.canvas.setAttribute('aria-hidden', 'true');
        app.canvas.classList.add('block', 'size-full');
        el.prepend(app.canvas);
        board.mask = mask;
        world.addChild(checker, live, compare, scrim);
        app.stage.addChild(world, mask, outline, splitSnap, splitLive);
        let raf = 0;
        let lastFrame = 0;
        /** Pictures uploaded since the last frame, with whether they build mipmaps. */
        let uploads = 0;
        let mipUploads = 0;
        const paint = () => {
          const t0 = performance.now();
          // A density change the media query did not report (headless emulation fires no event).
          const dpr = window.devicePixelRatio || 1;
          if (dpr !== app.renderer.resolution) app.renderer.resize(Math.max(1, el.clientWidth), Math.max(1, el.clientHeight), dpr);
          app.render();
          const now = performance.now();
          frameWork.push(now - t0);
          // A frame whose uploads built mipmaps: judge the cost per layer; three slow frames in a row
          // turn mipmaps off for playing layers (they come back when the layers pause).
          if (mipUploads > 0) {
            slowUploads = (now - t0) / uploads > MIP_BUDGET_MS ? slowUploads + 1 : 0;
            if (slowUploads >= 3) playMipsOk = false;
          }
          uploads = 0;
          mipUploads = 0;
          // Frame timing for the HUD and speed tests: gaps over 250 ms are pauses, not slow frames.
          if (lastFrame && t0 - lastFrame < 250) frameDeltas.push(t0 - lastFrame);
          lastFrame = t0;
        };
        const requestRender = () => {
          if (raf) return;
          raf = requestAnimationFrame(() => {
            raf = 0;
            if (scene.current?.app !== app) return;
            paint();
          });
        };
        // A lost context (a GPU reset, or the browser taking it back) comes back empty: Pixi makes its
        // own objects again, the textures upload again from the pictures they keep, and the snapshots,
        // which lived only on the GPU, are dropped (1.22).
        app.canvas.addEventListener('webglcontextlost', () => contexts.lost('viewport'));
        app.canvas.addEventListener('webglcontextrestored', () => {
          if (scene.current?.app !== app) return;
          ring.clear();
          for (const t of (app.renderer.texture as unknown as { managedTextures?: ({ update(): void } | null)[] }).managedTextures ?? []) t?.update();
          requestRender();
        });
        /**
         * After rendering the board alone (a snapshot, a pixel read): Pixi's render() makes whatever it
         * renders a render group, for good, and a render group inside the camera's `world` then took the
         * camera twice, so the live picture drew at k² and offset until reload (found at the Phase 0 gate).
         */
        const ownPassDone = () => {
          if (board.isRenderGroup) board.disableRenderGroup();
        };
        const settled = createSettledLayer(pixi!, key => pictureCache.get(key)?.bitmap);
        const { setPicture, showBase } = slotPictures<Slot>(pixi!, fit);
        const liveLayer = createLiveLayer(pixi!);
        // Last on the stage: above the artboard, its outline and the compare wipe.
        const overlay = createOverlay(pixi!);
        app.stage.addChild(overlay.container);
        scene.current = { app, settled, liveLayer, overlay, handles, board, slots, relayout, fit, captureMask, setPicture, showBase, crispPass, requestRender, paint, uploaded: (mips: boolean) => {
          uploads++;
          if (mips) mipUploads++;
        }, quality, applyView, applyCompare, capture: () => {
          const { width: AW, height: AH } = art.current;
          const res = Math.min(1, SNAPSHOT_MAX / Math.max(AW, AH));
          // The board alone at artboard size: no screen clip, its pass over the whole artboard.
          const m = board.mask, area = board.filterArea;
          board.mask = null;
          board.filterArea = new Rectangle(0, 0, AW, AH);
          try {
            // With mipmaps, so zoomed out it averages like the live layers do instead of shimmering beside them.
            const texture = app.renderer.generateTexture({ target: board, frame: new Rectangle(0, 0, AW, AH), resolution: res, textureSourceOptions: { autoGenerateMipmaps: true } });
            return { texture, w: texture.source.pixelWidth, h: texture.source.pixelHeight, artboard: { width: AW, height: AH } };
          } finally {
            board.mask = m;
            board.filterArea = area;
            ownPassDone();
          }
        }, pickRgba: (x: number, y: number) => {
          const { width: AW, height: AH } = art.current;
          const px = Math.floor(x), py = Math.floor(y);
          if (px < 0 || py < 0 || px >= AW || py >= AH) return null;
          // The board alone, without its screen-space clip (the frame already keeps to the artboard).
          const m = board.mask;
          board.mask = null;
          try {
            const { pixels } = app.renderer.extract.pixels({ target: board, frame: new Rectangle(px, py, 1, 1), resolution: 1 });
            const a = pixels[3]!;
            const un = (c: number) => (a ? Math.min(255, Math.round((c * 255) / a)) : 0);
            return [un(pixels[0]!), un(pixels[1]!), un(pixels[2]!), a];
          } finally {
            board.mask = m;
            ownPassDone();
          }
        } };
        // Tests read the artboard as shown (the part inside the viewport), drawn now and copied at once.
        // Test reads of the picture leave the handles out: they read the art, as the SVG handles did.
        const artOnly = (render: () => void) => {
          overlay.container.visible = false;
          render();
          overlay.container.visible = true;
        };
        exposeForTests('readComposite', () => {
          const t = camera.get();
          const { width: AW, height: AH } = art.current;
          // Apply the camera now: its own update waits for the next display frame.
          applyCamera(t);
          artOnly(() => app.render());
          const r = app.renderer.resolution;
          const x0 = Math.max(0, t.x), y0 = Math.max(0, t.y);
          const x1 = Math.min(size.w, t.x + AW * t.k), y1 = Math.min(size.h, t.y + AH * t.k);
          const out = document.createElement('canvas');
          out.width = Math.max(1, Math.round((x1 - x0) * r));
          out.height = Math.max(1, Math.round((y1 - y0) * r));
          out.getContext('2d')!.drawImage(app.canvas, x0 * r, y0 * r, out.width, out.height, 0, 0, out.width, out.height);
          return { png: out.toDataURL('image/png'), zoom: t.k, width: out.width, height: out.height, artboard: art.current, whole: x0 === t.x && y0 === t.y && x1 === t.x + AW * t.k && y1 === t.y + AH * t.k };
        });
        exposeForTests('camera', camera);
        // Tests force a context loss as the GPU or the browser would (WEBGL_lose_context), then give it back.
        // The extension is taken now: a lost context gives none.
        {
          const gl = (app.renderer as unknown as { gl: WebGL2RenderingContext }).gl;
          const ext = gl.getExtension('WEBGL_lose_context');
          exposeForTests('glContext', { lose: () => ext?.loseContext(), restore: () => ext?.restoreContext(), lost: () => gl.isContextLost() });
        }
        exposeForTests('viewFlags', flags);
        exposeForTests('hudCost', hudCost);
        exposeForTests('hudRenders', hudRenders);
        exposeForTests('snapshots', {
          count: () => ring.list().length,
          alive: () => ring.alive(),
          clear: () => ring.clear(),
          // Pixi leaves a null in this list for every texture it has released: count the live ones.
          gpuTextures: () => (app.renderer.texture as unknown as { managedTextures?: unknown[] }).managedTextures?.filter(Boolean).length ?? -1,
          /** Dropped snapshots whose texture the GPU still holds: must stay 0. */
          leakedGpu: () => ((app.renderer.texture as unknown as { managedTextures?: (object | null)[] }).managedTextures ?? []).filter(t => t && dropped.has(t)).length,
        });
        // Tests read the handles as last laid out (screen CSS px).
        exposeForTests('handles', () => placed.current?.layout ?? null);
        // Tests read one pixel of the canvas as shown (screen px from its top-left), outside the artboard too.
        exposeForTests('readScreenPixel', (sx: number, sy: number) => {
          applyCamera(camera.get());
          artOnly(() => app.render());
          const r = app.renderer.resolution;
          const c = document.createElement('canvas');
          c.width = c.height = 1;
          const g = c.getContext('2d')!;
          g.drawImage(app.canvas, Math.floor(sx * r), Math.floor(sy * r), 1, 1, 0, 0, 1, 1);
          return [...g.getImageData(0, 0, 1, 1).data];
        });
        offCamera = camera.subscribe(applyCamera);
        // First view: the saved camera for this project, or the artboard fitted.
        if (!camera.placed) {
          const saved = viewKey ? readView(viewKey).camera : undefined;
          camera.set(saved ?? fitCamera({ x: 0, y: 0, width: art.current.width, height: art.current.height }, { width: size.w, height: size.h }, PAD));
        }
        relayout();
        display.setViewport(size.w, size.h);
        ro = new ResizeObserver(() => {
          const w = el.clientWidth, h = el.clientHeight;
          display.setViewport(w, h);
          const dpr = window.devicePixelRatio || 1;
          app.renderer.resize(Math.max(1, w), Math.max(1, h), dpr);
          const t = camera.get();
          const back = restoring.current;
          if (presentingRef.current) {
            // Presenting: the artboard always fills the screen.
            const { width: AW, height: AH } = art.current;
            camera.set(fitCamera({ x: 0, y: 0, width: AW, height: AH }, { width: w, height: h }, 0));
          } else if (back && performance.now() < back.until) {
            // Leaving Present: the camera from before, exactly, whatever the resize does.
            camera.set(back.camera);
          } else {
            // A panel resize keeps the point at the centre of the canvas where it was.
            camera.set({ k: t.k, x: t.x + (w - size.w) / 2, y: t.y + (h - size.h) / 2 });
          }
          size = { w, h };
          applyCompare();
          applyCamera(camera.get());
          app.render();
        });
        ro.observe(el);
        // Screen density: follow it when the window moves to another screen or the page is zoomed.
        const followDpr = () => {
          const dpr = window.devicePixelRatio || 1;
          const mq = matchMedia(`(resolution: ${dpr}dppx)`);
          const onChange = () => {
            mq.removeEventListener('change', onChange);
            if (disposed) return;
            app.renderer.resize(Math.max(1, el.clientWidth), Math.max(1, el.clientHeight), window.devicePixelRatio || 1);
            applyCamera(camera.get());
            app.render();
            followDpr();
          };
          mq.addEventListener('change', onChange);
          offDpr = () => mq.removeEventListener('change', onChange);
        };
        followDpr();
        setReady(true);
      })();

      teardown = () => {
        ro?.disconnect();
        offCamera();
        offDpr();
        for (const slot of slots.values()) {
          slot.off();
          closeSprite(slot);
        }
        slots.clear();
        scene.current?.settled.destroy();
        scene.current?.liveLayer.destroy();
        snapSprite.texture = Texture.EMPTY;
        ring.setBeforeDrop(undefined);
        ring.clear();
        if (scene.current) {
          scene.current.app.destroy({ removeView: true }, { children: true, texture: true });
          contexts.release('viewport');
        }
        scene.current = null;
      };
    });
    return () => {
      disposed = true;
      teardown?.();
      setReady(false);
    };
    // The scene is built once; the camera and view key are read through the current values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A new artboard size: redraw the clip, and fit the new artboard (but not on the first pass, which
  // keeps a restored camera).
  const lastSize = useRef<string | null>(null);
  useEffect(() => {
    const sc = scene.current;
    if (!sc || !ready) return;
    const key = `${artboard.width}x${artboard.height}`;
    if (lastSize.current !== null && lastSize.current !== key) {
      const el = hostRef.current!;
      camera.set(fitCamera({ x: 0, y: 0, width: artboard.width, height: artboard.height }, { width: el.clientWidth, height: el.clientHeight }, PAD));
    }
    lastSize.current = key;
    sc.relayout();
  }, [artboard.width, artboard.height, ready, camera]);

  // The HUD: the pointer is tracked only while it is shown, and read at most once per display frame.
  const pointer = useRef<{ client: [number, number] | null; cursor: HudInput['cursor']; rgba: HudInput['rgba']; raf: number }>({ client: null, cursor: null, rgba: null, raf: 0 });
  useEffect(() => {
    const el = hostRef.current;
    if (!el || !view.hud) return;
    const p = pointer.current;
    const sample = () => {
      p.raf = 0;
      const sc = scene.current;
      if (!p.client || !sc) return;
      const r = el.getBoundingClientRect();
      const [x, y] = toWorld(camera.get(), p.client[0] - r.left, p.client[1] - r.top);
      p.cursor = { x, y };
      p.rgba = sc.pickRgba(x, y);
    };
    const move = (e: PointerEvent) => {
      p.client = [e.clientX, e.clientY];
      if (!p.raf) p.raf = requestAnimationFrame(sample);
    };
    const leave = () => {
      p.client = null;
      p.cursor = null;
      p.rgba = null;
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerleave', leave);
    return () => {
      cancelAnimationFrame(p.raf);
      p.raf = 0;
      leave();
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerleave', leave);
    };
  }, [view.hud, camera]);
  const latestStats = useRef(hudStats);
  useEffect(() => {
    latestStats.current = hudStats;
  });
  const readHud = useCallback((): HudInput => {
    const s = latestStats.current?.() ?? { fps: 0, playing: false, slowest: null };
    const p = pointer.current;
    // Density is always full until preview density exists; the cache line is snapshots (0.14) and shown preset thumbnails (0.20).
    return { ...s, compositeMs: frameWork.mean(), density: 1, cursor: p.cursor, rgba: p.rgba, contexts: contexts.live(), evaluator: evaluated.slowest, culling: evaluated.drawn + evaluated.culled ? { drawn: evaluated.drawn, culled: evaluated.culled } : null, bitmapBytes: owned.bytes, cacheBytes: ring.bytes() + cached.thumbnails + pictureCache.bytes };
  }, [ring]);

  const changeView = (patch: Partial<ViewOptions>) => {
    setView(v => ({ ...v, ...patch }));
    if (viewKey) writeView(viewKey, patch);
  };
  useEffect(() => {
    viewRef.current = view;
    const sc = scene.current;
    if (!sc || !ready) return;
    sc.applyView();
    sc.paint();
  }, [view, ready]);

  // Another project opened (or this one renamed): its saved view, if it has one, else keep or fit.
  const lastKey = useRef(viewKey);
  useEffect(() => {
    if (!ready || lastKey.current === viewKey) return;
    lastKey.current = viewKey;
    const saved = viewKey ? readView(viewKey) : {};
    if (saved.camera) camera.set(saved.camera);
    setView(viewOptions(saved));
  }, [viewKey, ready, camera]);

  // Save the camera per project, half a second after it stops moving.
  useEffect(() => {
    if (!viewKey) return;
    const save = debounced((t: CameraState) => writeView(viewKey, { camera: t }), 500);
    return camera.subscribe(save);
  }, [camera, viewKey]);

  // One slot per layer: frames in, then order, visibility, opacity and blend applied to the board.
  useEffect(() => {
    const sc = scene.current;
    if (!sc || !ready) return;
    const applyOrder = () => {
      sc.board.removeChildren();
      sc.settled.sync(runs);
      for (const sp of sc.settled.above(null)) sc.board.addChild(sp);
      for (const layer of layers) {
        const slot = sc.slots.get(layer.id);
        const sp = slot?.sprite;
        if (!slot || !sp) continue;
        const t = layer.transform ?? IDENTITY;
        if (slot.transform !== t) {
          slot.transform = t;
          sc.fit(slot);
        }
        sp.visible = layer.visible || !!layer.isMask;
        sp.alpha = layer.isMask ? 1 : layer.opacity;
        sp.blendMode = layer.isMask ? 'normal' : layer.blend;
        sc.board.addChild(sp);
      }
      // Runs go above the layer they follow, whether or not that layer has a picture yet.
      const placed = new Set(sc.board.children);
      for (const layer of layers) {
        const after = sc.slots.get(layer.id)?.sprite;
        const runsAbove = sc.settled.above(layer.id);
        if (!runsAbove.length) continue;
        let at = after && placed.has(after) ? sc.board.getChildIndex(after) + 1 : sc.board.children.length;
        for (const sp of runsAbove) sc.board.addChildAt(sp, at++);
      }
      // Live objects draw above the settled art, inside the board's clip and blend pass.
      sc.board.addChild(sc.liveLayer.container);
      // Masks: white shows, black hides (red × alpha); a sprite used as a mask is not drawn itself.
      for (const layer of layers) {
        const sp = sc.slots.get(layer.id)?.sprite;
        if (!sp) continue;
        const by = layer.maskedBy ? sc.slots.get(layer.maskedBy.id)?.sprite : null;
        if (by) sp.setMask({ mask: by, inverse: layer.maskedBy!.inverted });
        else if (sp.mask) sp.mask = null;
        if (layer.isMask && !layers.some(l => l.maskedBy?.id === layer.id && sc.slots.get(l.id)?.sprite)) sp.visible = false;
      }
      sc.app.render();
    };
    const subscribe = (slot: Slot, frames: FrameSource | null): (() => void) => {
      if (!frames) return () => {};
      return frames.subscribe((bitmap, info) => {
        if (scene.current !== sc) {
          bitmap.close();
          return;
        }
        slot.lastFrameAt = performance.now();
        // Once pictures stop coming (paused), look again: a paused layer may use mipmaps.
        clearTimeout(slot.settle);
        slot.settle = setTimeout(() => {
          if (scene.current !== sc || !slot.sprite) return;
          sc.quality(slot);
          sc.requestRender();
        }, PLAYING_MS + 50);
        slot.frame = info.frame;
        slot.version++;
        // The hit mask (2.6): every settled picture, and at most every 250 ms while playing.
        if (!playingRef.current || performance.now() - slot.maskAt >= 250) {
          const id = [...sc.slots].find(([, x]) => x === slot)?.[0];
          if (id) sc.captureMask(id, slot, bitmap, info.width, info.height);
        }
        // Paused, a new picture (a seek, a changed value) is sharpened again once pictures rest.
        if (!playingRef.current) scheduleCrisp.current();
        const resized = info.width !== slot.w || info.height !== slot.h;
        // A new size or density, or a crisp picture to replace: a new texture. Otherwise the fast path below.
        if (!slot.sprite || resized || slot.crisp || bitmap.width !== slot.pw || bitmap.height !== slot.ph) {
          const fresh = !slot.sprite;
          slot.w = info.width;
          slot.h = info.height;
          sc.setPicture(slot, bitmap, null);
          const id = [...sc.slots].find(([, x]) => x === slot)?.[0];
          if (id && resized) setSizes(s => (s[id]?.w === info.width && s[id]?.h === info.height ? s : { ...s, [id]: { w: info.width, h: info.height } }));
          if (fresh) applyOrder();
          sc.requestRender();
          return;
        }
        if (!slot.sprite) return;
        sc.quality(slot);
        const src = slot.sprite.texture.source;
        const old = src.resource as ImageBitmap;
        src.resource = bitmap;
        src.update();
        old.close();
        sc.uploaded(slot.mips);
        sc.requestRender();
      });
    };

    const ids = new Set(layers.map(l => l.id));
    for (const [id, slot] of sc.slots) {
      if (ids.has(id)) continue;
      slot.off();
      closeSprite(slot);
      sc.slots.delete(id);
      display.setMask(id, null);
    }
    for (const layer of layers) {
      const slot = sc.slots.get(layer.id);
      if (!slot) {
        const fresh: Slot = { sprite: null, w: 0, h: 0, mips: false, lastFrameAt: 0, settle: undefined, off: () => {}, frames: layer.frames, transform: layer.transform ?? IDENTITY, density: 1, pw: 0, ph: 0, frame: 0, version: 0, crisp: null, base: null, maskAt: 0 };
        // Registered first: a source with a picture ready delivers it during subscribe, and that
        // first picture is where the layer's size (and so its transform handles) comes from.
        sc.slots.set(layer.id, fresh);
        fresh.off = subscribe(fresh, layer.frames);
      } else if (slot.frames !== layer.frames) {
        // A restarted layer keeps showing its last picture until the new run sends one.
        slot.off();
        slot.frames = layer.frames;
        slot.off = subscribe(slot, layer.frames);
      }
    }
    applyOrder();
  }, [layers, runs, ready]);

  // The live layer follows its source directly (each pointer frame during a gesture), with no React render.
  useEffect(() => {
    if (!ready) return;
    let shown: readonly LiveDraw[] | null = null;
    const sync = () => {
      const sc = scene.current;
      const next = live.get();
      if (!sc || next === shown) return;
      shown = next;
      sc.liveLayer.sync(next, camera.get().k);
      sc.requestRender();
    };
    sync();
    return live.subscribe(sync);
  }, [live, ready, camera]);

  // Snapshots: Shift+F5 takes one, holding F5 shows it, the split shows it left of a line.
  const take = () => {
    const sc = scene.current;
    if (!sc) return null;
    const snap = ring.add({ ...sc.capture(), takenAt: Date.now(), layers: snapshotLayers?.() ?? [] });
    setActiveId(snap.id);
    return snap;
  };
  const takeRef = useRef(take);
  useEffect(() => {
    takeRef.current = take;
  });
  useEffect(() => {
    compareRef.current = { mode: compareMode, snap: active, split: splitAt ?? 0.5 };
    const sc = scene.current;
    if (!sc || !ready) return;
    sc.applyCompare();
    sc.paint();
  }, [compareMode, active, splitAt, ready]);
  // State pages: snapshots taken as soon as the picture shows.
  useEffect(() => {
    if (!compareDemo || !ready) return;
    let frame = 0;
    let tries = 0;
    const go = () => {
      const sc = scene.current;
      if (!sc) return;
      if (![...sc.slots.values()].some(s => s.sprite) && tries++ < 120) {
        frame = requestAnimationFrame(go);
        return;
      }
      for (let i = 0; i < compareDemo.take; i++) {
        const shot = sc.capture();
        const other = compareDemo.otherSize && i === compareDemo.take - 1;
        const snap = ring.add({ ...shot, artboard: other ? { width: shot.artboard.width * 2, height: shot.artboard.height } : shot.artboard, takenAt: Date.UTC(2026, 11, 12, 12, 4, 31 + i), layers: [{ id: 'one', seed: 4127 + i, values: {} }] });
        setActiveId(snap.id);
      }
      if (compareDemo.split !== undefined) setSplitAt(compareDemo.split);
      if (compareDemo.hold) setHolding(true);
    };
    frame = requestAnimationFrame(go);
    return () => cancelAnimationFrame(frame);
    // Once per state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  const fitToScreen = () => {
    const el = hostRef.current;
    if (el) camera.set(fitCamera({ x: 0, y: 0, width: art.current.width, height: art.current.height }, { width: el.clientWidth, height: el.clientHeight }, 0));
  };
  const enterPresent = () => {
    if (presentingRef.current || !rootEl) return;
    savedCamera.current = camera.get();
    restoring.current = null;
    presentingRef.current = 'window';
    void requestPresent(rootEl).then(mode => {
      if (!presentingRef.current) return;
      presentingRef.current = mode;
      setPresenting(mode);
    });
  };
  const finishPresent = () => {
    if (!presentingRef.current || presentingRef.current === 'demo') return;
    presentingRef.current = false;
    const back = savedCamera.current;
    if (back) {
      // Held for a moment: leaving fullscreen resizes the canvas, maybe more than once.
      restoring.current = { camera: back, until: performance.now() + 600 };
      camera.set(back);
    }
    setPresenting(false);
  };
  const exitPresent = () => {
    if (presentingRef.current === 'fullscreen' && document.fullscreenElement) void document.exitFullscreen(); // fullscreenchange finishes
    else finishPresent();
  };
  // The canvas's commands (1.18). Holding F5 (show the snapshot while held) keeps its own key code below.
  useCommands([
    {
      id: 'view.present',
      label: presenting && presenting !== 'demo' ? 'Stop presenting' : 'Present',
      group: 'View',
      keywords: ['fullscreen', 'show', 'presentation'],
      keys: ['KeyF'],
      run: () => (presentingRef.current && presentingRef.current !== 'demo' ? presentKeys.current.exitPresent() : presentKeys.current.enterPresent()),
    },
    { id: 'view.snapshot', label: 'Take snapshot', group: 'Compare', keywords: ['compare', 'before', 'after', 'hold F5 to show it'], keys: ['Shift+F5'], run: () => takeRef.current() },
    { id: 'view.split', label: 'Split view', group: 'Compare', keywords: ['compare', 'snapshot'], checked: () => splitAt !== null, when: () => !!active, run: () => setSplitAt(splitAt === null ? 0.5 : null) },
    { id: 'view.checkerboard', label: 'Checkerboard', group: 'View', keywords: ['transparency', 'background'], checked: () => view.checkerboard, run: () => changeView({ checkerboard: !view.checkerboard }) },
    ...(['dark', 'grey', 'light'] as const).map(g => ({ id: `view.ground-${g}`, label: `Canvas ground: ${g[0]!.toUpperCase()}${g.slice(1)}`, group: 'View', keywords: ['background', 'colour', 'color'], checked: () => view.ground === g, run: () => changeView({ ground: g }) })),
    { id: 'view.outside-clip', label: 'Outside the artboard: Clip', group: 'View', keywords: ['bleed', 'overflow'], checked: () => view.outside === 'clip', run: () => changeView({ outside: 'clip' }) },
    { id: 'view.outside-dim', label: 'Outside the artboard: Dim', group: 'View', keywords: ['bleed', 'overflow'], checked: () => view.outside === 'dim', run: () => changeView({ outside: 'dim' }) },
    { id: 'view.draft', label: 'Draft quality', group: 'View', keywords: ['half resolution', 'faster', 'quality', 'preview'], checked: () => quality.get() === 'draft', run: () => quality.set(quality.get() === 'draft' ? 'full' : 'draft') },
  ]);
  const presentKeys = useRef({ enterPresent, exitPresent, finishPresent, onReseed });
  useEffect(() => {
    presentKeys.current = { enterPresent, exitPresent, finishPresent, onReseed };
  });
  useEffect(() => {
    if (presentRef) presentRef.current = () => presentKeys.current.enterPresent();
    const onKey = (e: KeyboardEvent) => {
      // F5 never reloads (work would be lost); Ctrl+F5 still does.
      if (e.key === 'F5' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        // Shift+F5 is the Take snapshot command (the keymap stops the reload for it).
        if (e.shiftKey) return;
        e.preventDefault();
        if (!e.repeat) setHolding(true);
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || typing(e.target)) return;
      const k = presentKeys.current;
      const on = presentingRef.current && presentingRef.current !== 'demo';
      // F is the Present command (below); Esc and R belong to presenting.
      if (on && e.key === 'Escape') {
        e.preventDefault();
        k.exitPresent();
      } else if (on && e.code === 'KeyR' && !e.shiftKey) {
        e.preventDefault();
        k.onReseed?.();
      }
    };
    // Esc in fullscreen is the browser's: it leaves fullscreen and tells us here.
    const onFullscreen = () => {
      if (presentingRef.current === 'fullscreen' && !document.fullscreenElement) presentKeys.current.finishPresent();
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'F5') setHolding(false);
    };
    const onBlur = () => setHolding(false);
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    document.addEventListener('fullscreenchange', onFullscreen);
    return () => {
      if (presentRef) presentRef.current = null;
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('fullscreenchange', onFullscreen);
    };
  }, [presentRef]);
  // Entering and leaving: outline and clip follow; entering fits (the resize also fits, if it happens).
  useEffect(() => {
    const sc = scene.current;
    if (!sc || !ready) return;
    sc.applyView();
    if (presenting) fitToScreen();
    sc.paint();
    // fitToScreen reads only refs and the camera.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presenting, ready]);

  const fitArtboard = () => {
    const el = hostRef.current;
    if (el) animateCamera(camera, fitCamera({ x: 0, y: 0, width: artboard.width, height: artboard.height }, { width: el.clientWidth, height: el.clientHeight }, PAD));
  };

  const problemLayer = layers.find(l => l.id === selectedId && isProblem(l.status)) ?? layers.find(l => isProblem(l.status));
  const problem = problemLayer && isProblem(problemLayer.status) ? problemLayer.status : null;
  const failing = layers.filter(l => isProblem(l.status)).length;
  const booting = layers.length > 0 && layers.every(l => l.status.kind === 'booting');

  return (
    <PortalContainerContext.Provider value={presenting ? rootEl : null}>
    {/* The canvas is the page's main region, so screen-reader users can jump straight to it. */}
    <main ref={setRootEl} aria-label="Canvas" className={cn('canvas-frame grid min-h-0 min-w-0', className)} data-ground={view.ground} data-present={presenting || undefined}>
      <div ref={hostRef} className="canvas-host relative min-h-0 min-w-0 overflow-hidden">
        {/* Outside the top-left edge; clicking it shows the artboard's settings in the inspector. */}
        <div ref={labelRef} hidden={layers.length === 0 || !!presenting} className="artboard-label absolute start-(--x) top-(--y) flex w-(--w) -translate-y-full pb-1">
          <Button variant="ghost" size="sm" className="min-w-0 max-w-full" aria-label={`Artboard settings: ${artboardName}, ${artboard.width} × ${artboard.height}`} tooltip={`${artboardName} · ${artboard.width} × ${artboard.height}`} onClick={onSelectArtboard}>
            <span className="truncate">{artboardName}</span>
            <span className="shrink-0 tabular-nums">
              {artboard.width} × {artboard.height}
            </span>
          </Button>
        </div>

        {view.hud && !presenting && <Hud read={readHud} />}

        {toolStrip && !presenting && <div className="absolute start-2 top-1/2 flex max-h-[calc(100%-1rem)] -translate-y-1/2">{toolStrip}</div>}

        {/* The handles' keyboard focus and name; the overlay draws them. Laid over the box, it takes no pointer. */}
        {handlesOn && (
          <div
            ref={focusRef}
            className="transform-focus"
            data-locked={selectedLocked || undefined}
            tabIndex={0}
            role="application"
            aria-label={`${sel.name} on the artboard: X ${Math.round(sel.transform?.x ?? 0)}, Y ${Math.round(sel.transform?.y ?? 0)}, scale ${Math.round((sel.transform?.scale ?? 1) * 100)}%, rotation ${Math.round(sel.transform?.rotation ?? 0)}°.${selectedLocked ? ' Locked.' : ' Arrow keys move it; Shift moves 10.'}`}
            onKeyDown={nudgeKey}
          />
        )}

        {compareMode === 'split' && <SplitWipe host={hostRef} at={splitAt ?? 0.5} onChange={setSplitAt} />}

        {presenting && <PresentTransport root={rootEl} playing={playing} onTogglePlay={onTogglePlay} onReseed={onReseed} onExit={exitPresent} demo={presentDemo} />}

        {/* A problem floats over the top of the canvas: showing it never moves the artboard. At most half
            the canvas tall (it scrolls past that), so a long error on a small canvas still leaves art to see. */}
        {problem && problemLayer && !presenting && (
          <div className="absolute inset-x-0 top-0 max-h-1/2 overflow-y-auto p-3">
            <SketchProblemMessage layerName={problemLayer.name} status={problem} others={failing - 1} onRestart={onRestart && (() => onRestart(problemLayer.id))} />
          </div>
        )}

        {corner && !presenting && <div className="absolute start-4 bottom-4 flex max-w-[calc(100%-2rem)]">{corner}</div>}

        <div hidden={!!presenting} className="absolute end-4 bottom-4 flex gap-2">
          {compareMode !== 'off' && active && (
            <Badge solid>
              {compareMode === 'hold' ? 'Snapshot' : 'Split'} · {snapshotLabel(active)}
              {(active.artboard.width !== artboard.width || active.artboard.height !== artboard.height) && ' · Different size'}
            </Badge>
          )}
          {(refining || crisping) && (
            <Badge solid>
              Refining<span className="visually-hidden">: showing a quick redraw while the exact frame is replayed</span>
            </Badge>
          )}
          {/* Opens the View menu; double-click fits the artboard (Shift+1 from the keyboard). */}
          <ViewMenu
            options={view}
            onChange={changeView}
            layoutGrid={layoutGrid}
            onLayoutGrid={onLayoutGrid}
            commands={commands}
            compare={{
              snapshots,
              activeId: active?.id ?? null,
              split: splitAt !== null,
              artboard,
              onTake: () => void take(),
              onSelect: setActiveId,
              onSplit: on => setSplitAt(on ? 0.5 : null),
              onRestore: id => {
                const s = ring.list().find(x => x.id === id);
                if (s) onRestoreSettings?.(s.layers);
              },
              onDelete: id => ring.remove(id),
              onClear: () => ring.clear(),
            }}
            trigger={
              <Button size="sm" onDoubleClick={fitArtboard}>
                <span className="visually-hidden">View options, zoom </span>
                <span ref={zoomRef} className="tabular-nums" />
              </Button>
            }
          />
        </div>

        {empty && !presenting && <EmptyHint onExample={onNewLayer} />}

        {layers.length > 0 && layers.every(l => !l.visible) && !presenting && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center">
            <span className="text-ui text-fg-secondary">
              {layers.length === 1 ? 'The only layer is hidden.' : `All ${layers.length} layers are hidden.`} Show one in the Layers panel.
            </span>
          </div>
        )}

        {booting && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center">
            <span className="flex items-center gap-3 text-ui text-fg-secondary">
              <Spinner />
              Starting {layers.length === 1 ? 'sketch' : `${layers.length} sketches`}
            </span>
          </div>
        )}
      </div>
    </main>
    </PortalContainerContext.Provider>
  );
}

/**
 * The split line: snapshot to its left, live picture to its right. 1 px on screen, 24 px to grab;
 * arrow keys move it 8 px (Home and End go to the edges).
 */
function SplitWipe({ host, at, onChange }: { host: { readonly current: HTMLElement | null }; at: number; onChange: (at: number) => void }) {
  const dragging = useRef(false);
  const toAt = (clientX: number) => {
    const r = host.current!.getBoundingClientRect();
    return Math.min(1, Math.max(0, (clientX - r.left) / r.width));
  };
  const key = (e: React.KeyboardEvent) => {
    const w = host.current?.clientWidth || 1;
    const next = e.key === 'ArrowLeft' ? at - 8 / w : e.key === 'ArrowRight' ? at + 8 / w : e.key === 'Home' ? 0 : e.key === 'End' ? 1 : null;
    if (next === null) return;
    e.preventDefault();
    onChange(Math.min(1, Math.max(0, next)));
  };
  return (
    <div
      className="split-wipe"
      style={{ '--_at': `${at * 100}%` } as CSSProperties}
      role="slider"
      tabIndex={0}
      aria-label="Snapshot split: snapshot on the left, live on the right"
      aria-orientation="horizontal"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(at * 100)}
      aria-valuetext={`${Math.round(at * 100)}% snapshot`}
      onKeyDown={key}
      onPointerDown={e => {
        if (e.button !== 0) return;
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        dragging.current = true;
      }}
      onPointerMove={e => dragging.current && onChange(toAt(e.clientX))}
      onPointerUp={() => (dragging.current = false)}
      onPointerCancel={() => (dragging.current = false)}
    />
  );
}

/** The failing layer's name, on one line: long names never stretch the banner. */
function LayerName({ name }: { name: string }) {
  return (
    <span className="block truncate text-fg-tertiary" title={name}>
      Layer <bdi className="text-fg-secondary">{name}</bdi>
    </span>
  );
}

function isProblem(s: SketchStatus): s is SketchProblem {
  return s.kind === 'error' || s.kind === 'hung';
}

const NEXT: Record<'load' | 'setup' | 'draw', string> = {
  load: 'Fix the code, then run it again.',
  setup: 'Nothing was drawn. Fix the code, then run it again.',
  draw: 'The last good frame stays on the artboard. Fix the code, then run it again.',
};

export function SketchProblemMessage({ layerName, status, others = 0, onRestart }: { layerName: string; status: SketchProblem; others?: number; onRestart?: () => void }) {
  const restart = onRestart && (
    <Button size="sm" icon="loop" onClick={onRestart}>
      Restart layer
    </Button>
  );
  const more = others > 0 ? ` ${others === 1 ? 'One other layer also has' : `${others} other layers also have`} a problem.` : '';
  if (status.kind === 'hung') {
    const seconds = Math.round(status.afterMs / 1000);
    return (
      <Message tone="error" announce="alert" title="Stopped responding" actions={restart}>
        <LayerName name={layerName} />
        {status.phase === 'setup'
          ? `setup() ran for ${seconds} s without finishing, so it was stopped. Look for a loop that never ends, then restart the layer.`
          : `A frame took longer than ${seconds} s, so the layer was stopped. The last good frame stays on the artboard. Look for a loop that never ends, then restart the layer.`}
        {more}
      </Message>
    );
  }
  const where = status.phase === 'load' ? 'while loading' : `in ${status.phase}()`;
  const line = status.line ? ` on line ${status.line}` : '';
  const first = status.message.split(/\r?\n/)[0]?.trim() || status.name;
  return (
    <Message tone="error" announce="status" title={`${status.name} ${where}${line}`} actions={restart}>
      <LayerName name={layerName} />
      <code className="block text-fg-primary wrap-anywhere">{first}</code>
      <span className="mt-1 block">
        {NEXT[status.phase]}
        {more}
      </span>
    </Message>
  );
}
