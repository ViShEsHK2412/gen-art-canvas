// Messages between the page and the export worker (1.19). One export runs at a time; `job` tells a
// late message from a finished export apart from the current one.
import type { DocumentV2, Id } from '@/features/document/types';
import type { ComposeItem } from '@/lib/compose';
import type { CoreDestination, CoreResult } from './encode-core';
import type { ExportProgress, ExportSettings } from './encode';

export type ToWorker =
  /** `shapes`: the document, when it has Shapes for the worker to draw itself (null: none). */
  | { type: 'start'; job: number; settings: ExportSettings; dest: CoreDestination; total: number; name: string; shapes: DocumentV2 | null }
  /** One frame's layer pictures, bottom to top, transferred; `ids` names each one's layer, `frame` the document frame. */
  | { type: 'frame'; job: number; index: number; frame: number; items: ComposeItem[]; ids: Id[] }
  | { type: 'end'; job: number }
  | { type: 'cancel'; job: number };

export type FromWorker =
  | { type: 'started'; job: number }
  /** Frame `index` is written: the page may send another. */
  | { type: 'ack'; job: number; index: number }
  | { type: 'progress'; job: number; progress: ExportProgress }
  | { type: 'done'; job: number; result: CoreResult }
  | { type: 'cancelled'; job: number }
  /** `render`: a problem written for the dialog; `cancelled`: stopped by the page. */
  | { type: 'error'; job: number; kind: 'render' | 'cancelled' | 'other'; message: string };

/** The pictures a frame message hands over. */
export const transfersOf = (items: readonly ComposeItem[]): Transferable[] => items.flatMap(i => (i.mask ? [i.bitmap, i.mask.bitmap] : [i.bitmap]));
