import { useCallback } from 'react';
import type { CanvasApi } from '@/features/canvas/canvas-api';
import { display } from '@/features/canvas/display';
import { sceneIndex } from '@/features/canvas/scene';
import type { Adjustable } from '@/features/document/adjust';
import type { DocumentStore } from '@/features/document/store';
import type { Id } from '@/features/document/types';
import { exposeForTests } from '@/lib/dev-hook';
import { attachSelectTool, selectTool } from './machine';
import { attachGuides } from '../guides/controller';
import { attachShapeTool } from '../shapes/draw-shape';
import { liveHandles } from '../shapes/live-handles';
import { shapeFrame } from './snap-targets';

/**
 * The viewport's `onCanvas` for the Select tool (2.8) and the shape tools (2.14): attaches them to the canvas with the document
 * store, the clock's frame and the scene index. `setSelection` writes the session's selection.
 */
export function useSelectTool(store: DocumentStore, setSelection: (ids: readonly Id[]) => void, frame: () => number, flush?: () => void, adjust?: (a: Adjustable) => void): (api: CanvasApi) => () => void {
  return useCallback(
    (api: CanvasApi) => {
      const tool = attachSelectTool(api, {
        doc: () => store.getState().doc,
        selection: () => store.getState().session.selection,
        setSelection,
        frame,
        subscribe: fn => store.subscribe(fn),
        index: sceneIndex,
        mask: id => display.mask(id),
        viewport: () => display.viewport,
        store,
        setLive: ids => display.setLive(ids),
        flush,
        adjust,
      });
      // Ruler guides ride along with the select tool's canvas hook (2.12); they attach first, so a press on a guide is theirs.
      const guides = attachGuides(api, { doc: () => store.getState().doc, subscribe: fn => store.subscribe(fn), store });
      // The shape tools (2.14) share the canvas hook: each acts only while its tool is up.
      const shapes = attachShapeTool(api, { doc: () => store.getState().doc, frame, index: sceneIndex, mask: id => display.mask(id), viewport: () => display.viewport, store, setLive: ids => display.setLive(ids), flush, adjust });
      exposeForTests('select', {
        get entered() {
          return selectTool.current?.entered ?? null;
        },
        get hover() {
          return selectTool.current?.hover ?? null;
        },
      });
      // The live-setting dots of the one selected shape, world units (2.14).
      exposeForTests('liveHandles', () => {
        const st = store.getState();
        const o = st.session.selection.length === 1 ? st.doc.objects[st.session.selection[0]!] : undefined;
        return o?.kind === 'shape' ? liveHandles(o, frame(), api.camera.get().k) : [];
      });
      // A shape's frame as drawn (centre, size, turn), world units: where it is, whatever its anchor.
      exposeForTests('shapeFrame', (id: Id) => {
        const o = store.getState().doc.objects[id];
        return o?.kind === 'shape' ? shapeFrame(o, frame()) : null;
      });
      return () => {
        tool.dispose();
        guides.dispose();
        shapes.dispose();
      };
    },
    [store, setSelection, frame, flush, adjust],
  );
}
