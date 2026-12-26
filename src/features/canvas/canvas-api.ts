// What the viewport offers a canvas tool (2.8): the element its pointer events land on, the camera,
// the pointer modes the keys set, and the selection overlay. Tools live above the canvas in the layer
// rules, so the viewport hands this out (its `onCanvas` prop) instead of importing them.
import type { RefObject } from 'react';
import type { Camera } from './camera';
import type { SelectionDraw } from './overlays/selection';
import type { CanvasGesture } from './use-canvas-keys';
import type { ModifierKeys } from '@/features/input/modifiers-keys';

export interface CanvasApi {
  /** The canvas host: pointer events on the art arrive here. */
  el: HTMLElement;
  /** Whether a pointer event's target is the art itself (not a button or banner over it). */
  onArt(e: Event): boolean;
  camera: Camera;
  gesture: RefObject<CanvasGesture>;
  artboard(): { width: number; height: number };
  /** Draws the hover outline, selection and marquee; null clears them. Hidden while presenting. */
  showSelection(draw: SelectionDraw | null): void;
  /**
   * A press the transform handles took that ended as a click (no drag): the select tool still decides
   * what the click selects (Shift-click to deselect, a double-click into a group). Canvas px.
   */
  onHandleClick(fn: ((at: { x: number; y: number }, keys: ModifierKeys, count: number) => void) | null): void;
}
