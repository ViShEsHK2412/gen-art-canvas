// What the viewport offers a canvas tool (2.8): the element its pointer events land on, the camera,
// the pointer modes the keys set, and the selection overlay. Tools live above the canvas in the layer
// rules, so the viewport hands this out (its `onCanvas` prop) instead of importing them.
import type { RefObject } from 'react';
import type { Camera } from './camera';
import type { SelectionDraw } from './overlays/selection';
import type { SnapDraw } from './overlays/snap-guides';
import type { CanvasGesture } from './use-canvas-keys';
import type { ModifierKeys } from '@/features/input/modifiers-keys';
import type { Guide, LayoutGrid } from '@/features/document/types';

export interface CanvasApi {
  /** The canvas host: pointer events on the art arrive here. */
  el: HTMLElement;
  /** Whether a pointer event's target is the art itself (not a button or banner over it). */
  onArt(e: Event): boolean;
  camera: Camera;
  gesture: RefObject<CanvasGesture>;
  artboard(): { width: number; height: number };
  /** A placed sketch layer's picture corners (nw, ne, se, sw) and anchor point, world units (2.10). */
  sketchBox(id: string): { corners: [number, number][]; anchor: [number, number] } | null;
  /** View menu › Individual origins: each object rotates and scales about its own centre (2.10). */
  individualOrigins(): boolean;
  /** View menu › Snapping (2.11). */
  snapping(): boolean;
  /** Whether an overlay shows now: its View menu switch, All overlays, and not presenting (2.12). */
  overlayShown(key: 'rulers' | 'guides' | 'pixelGrid' | 'layoutGrid' | 'safeAreas'): boolean;
  /** The document's guides and layout grid for the canvas to draw, with the guide being dragged or hovered (2.12). */
  showGuides(d: { guides: readonly Guide[]; layoutGrid: LayoutGrid | null; hot: string | null }): void;
  /** A press on a ruler: 'top' starts a horizontal guide, 'left' a vertical one (2.12). */
  onRulerDown(fn: ((which: 'top' | 'left', e: PointerEvent) => void) | null): void;
  /** Draws the snap guides and distance pills (2.11), canvas px; null clears them. */
  showSnap(draw: SnapDraw | null): void;
  /** Draws the hover outline, selection and marquee; null clears them. Hidden while presenting. */
  showSelection(draw: SelectionDraw | null): void;
  /**
   * A press the transform handles took that ended as a click (no drag): the select tool still decides
   * what the click selects (Shift-click to deselect, a double-click into a group). Canvas px.
   */
  onHandleClick(fn: ((at: { x: number; y: number }, keys: ModifierKeys, count: number) => void) | null): void;
}
