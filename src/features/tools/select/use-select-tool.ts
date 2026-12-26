import { useCallback } from 'react';
import type { CanvasApi } from '@/features/canvas/canvas-api';
import { display } from '@/features/canvas/display';
import { sceneIndex } from '@/features/canvas/scene';
import type { DocumentStore } from '@/features/document/store';
import type { Id } from '@/features/document/types';
import { exposeForTests } from '@/lib/dev-hook';
import { attachSelectTool, selectTool } from './machine';
import { attachGuides } from '../guides/controller';

/**
 * The viewport's `onCanvas` for the Select tool (2.8): attaches it to the canvas with the document
 * store, the clock's frame and the scene index. `setSelection` writes the session's selection.
 */
export function useSelectTool(store: DocumentStore, setSelection: (ids: readonly Id[]) => void, frame: () => number, flush?: () => void): (api: CanvasApi) => () => void {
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
      });
      // Ruler guides ride along with the select tool's canvas hook (2.12); they attach first, so a press on a guide is theirs.
      const guides = attachGuides(api, { doc: () => store.getState().doc, subscribe: fn => store.subscribe(fn), store });
      exposeForTests('select', {
        get entered() {
          return selectTool.current?.entered ?? null;
        },
        get hover() {
          return selectTool.current?.hover ?? null;
        },
      });
      return () => {
        tool.dispose();
        guides.dispose();
      };
    },
    [store, setSelection, frame, flush],
  );
}
