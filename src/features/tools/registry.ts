// The tool registry (2.7): every canvas tool with its key, icon, name and cursor. The strip, the keys
// and command search read this list; which tool is active lives in features/input/tool-state.ts, where
// the canvas can read it. The shape tools (R, O, Y, Shift+Y) arrived in 2.14; P and A come in Phase 3.
import type { IconName } from '@/design-system/icon-names';
import type { ToolId } from '@/features/input/tool-state';

export type { ToolId };

export interface Tool {
  id: ToolId;
  /** The key by position, as commands bind it: `KeyV`. */
  code: string;
  /** The key as shown: `V`, or `Shift Y` as its parts. */
  key: string;
  shown?: readonly string[];
  icon: IconName;
  label: string;
  /** The canvas cursor while it is active (CSS). */
  cursor: string;
  /** Words command search also matches. */
  keywords?: string[];
}

export const TOOLS: readonly Tool[] = [
  { id: 'select', code: 'KeyV', key: 'V', icon: 'select', label: 'Select', cursor: 'default', keywords: ['move', 'pointer', 'arrow'] },
  { id: 'hand', code: 'KeyH', key: 'H', icon: 'hand', label: 'Hand', cursor: 'grab', keywords: ['pan', 'scroll', 'move view'] },
  { id: 'zoom', code: 'KeyZ', key: 'Z', icon: 'zoom-in', label: 'Zoom', cursor: 'zoom-in', keywords: ['magnify', 'zoom to area'] },
  { id: 'rect', code: 'KeyR', key: 'R', icon: 'rect', label: 'Rectangle', cursor: 'crosshair', keywords: ['square', 'box', 'shape'] },
  { id: 'ellipse', code: 'KeyO', key: 'O', icon: 'ellipse', label: 'Ellipse', cursor: 'crosshair', keywords: ['circle', 'oval', 'arc', 'pie', 'donut', 'shape'] },
  { id: 'polygon', code: 'KeyY', key: 'Y', icon: 'polygon', label: 'Polygon', cursor: 'crosshair', keywords: ['triangle', 'hexagon', 'pentagon', 'shape'] },
  { id: 'star', code: 'Shift+KeyY', key: 'Shift+Y', shown: ['Shift', 'Y'], icon: 'star', label: 'Star', cursor: 'crosshair', keywords: ['shape', 'points'] },
];

export const toolById = (id: ToolId) => TOOLS.find(t => t.id === id)!;
