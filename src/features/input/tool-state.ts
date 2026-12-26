// Which canvas tool is active (2.7). Here in input, below the canvas, so the canvas's pointer and key
// handling can read it; the tool list itself (names, icons, keys) is features/tools/registry.ts.

export type ToolId = 'select' | 'hand' | 'zoom' | ShapeToolId;

/** The live-shape tools (2.14): each draws one kind of live shape. */
export type ShapeToolId = 'rect' | 'ellipse' | 'polygon' | 'star';
export const isShapeTool = (id: ToolId): id is ShapeToolId => id === 'rect' || id === 'ellipse' || id === 'polygon' || id === 'star';

type Listener = (next: ToolId, prev: ToolId) => void;

/** The active tool. A switch tells listeners first, so a gesture under way cancels (tldraw #10401). */
export function createToolState(initial: ToolId = 'select') {
  let active = initial;
  const listeners = new Set<Listener>();
  return {
    get: () => active,
    set(id: ToolId) {
      if (id === active) return;
      const prev = active;
      active = id;
      for (const fn of listeners) fn(id, prev);
    },
    subscribe(fn: Listener) {
      listeners.add(fn);
      return () => void listeners.delete(fn);
    },
  };
}
export type ToolState = ReturnType<typeof createToolState>;

/** The app's one tool state. */
export const tools = createToolState();

/** A left press pans with Space held or the Hand tool; a middle press pans in every tool (0.9). */
export const pansOnPress = (button: number, space: boolean, tool: ToolId) => button === 1 || (button === 0 && (space || tool === 'hand'));
