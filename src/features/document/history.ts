// The undo history: a list of entries, each the Immer patches that go forward and back, and how many
// are applied. Pure data; store.ts drives it. Caps: 500 entries or 64 MB of estimated patch size.
import type { Patch } from 'immer';
import type { Session } from './session';

export const MAX_ENTRIES = 500;
export const MAX_BYTES = 64 * 1024 * 1024;

export interface HistoryEntry {
  forward: Patch[];
  inverse: Patch[];
  label: string;
  /** When it was made (ms, the store's clock). */
  at: number;
  /**
   * The session before and after (references, never copies). Undo puts back the objects' runtime
   * state from before (the code a worker runs, drafts, restarts), as v1's whole-state undo did; the
   * selection is put back only when the current one is gone. Each undo and redo updates the other side
   * to the moment it happened, again as v1 kept the state it left.
   */
  sessionBefore: Session;
  sessionAfter: Session;
  /** Estimated size: JSON length × 2 (UTF-16). */
  bytes: number;
}

export interface History {
  entries: HistoryEntry[];
  /** How many entries are applied: entries[index - 1] is the next undo, entries[index] the next redo. */
  index: number;
  bytes: number;
}

export const emptyHistory = (): History => ({ entries: [], index: 0, bytes: 0 });

export const sizeOf = (forward: Patch[], inverse: Patch[]) => (JSON.stringify(forward).length + JSON.stringify(inverse).length) * 2;

/** Adds an entry after the applied ones (dropping what could be redone), then drops the oldest past the caps. */
export function push(h: History, entry: HistoryEntry): History {
  const kept = h.entries.slice(0, h.index);
  let bytes = kept.reduce((n, e) => n + e.bytes, 0) + entry.bytes;
  const entries = [...kept, entry];
  let drop = 0;
  while (entries.length - drop > MAX_ENTRIES || (bytes > MAX_BYTES && entries.length - drop > 1)) bytes -= entries[drop++]!.bytes;
  const out = drop ? entries.slice(drop) : entries;
  return { entries: out, index: out.length, bytes };
}

/** Replaces the top entry by one change merged into it: the first inverse, the latest forward. */
export function mergeTop(h: History, forward: Patch[], inverse: Patch[], at: number, sessionAfter: Session): History {
  const top = h.entries[h.index - 1]!;
  const f = compact([...top.forward, ...forward]);
  const i = compact([...inverse, ...top.inverse]);
  const merged: HistoryEntry = { ...top, forward: f, inverse: i, at, sessionAfter, bytes: sizeOf(f, i) };
  const entries = [...h.entries.slice(0, h.index - 1), merged];
  return { entries, index: entries.length, bytes: entries.reduce((n, e) => n + e.bytes, 0) };
}

const key = (p: Patch) => JSON.stringify(p.path);
const within = (a: Patch['path'], b: Patch['path']) => a.length <= b.length && a.every((s, i) => s === b[i]);

/**
 * Patches in order, with each path's earlier replaces dropped when only its last one matters: done
 * only when every patch is a replace and no two different paths contain one another, where the order
 * of patches cannot change the result. Anything else is kept as it is.
 */
export function compact(patches: Patch[]): Patch[] {
  if (patches.some(p => p.op !== 'replace')) return patches;
  const paths = [...new Map(patches.map(p => [key(p), p.path])).values()];
  for (let a = 0; a < paths.length; a++) for (let b = 0; b < paths.length; b++) if (a !== b && within(paths[a]!, paths[b]!)) return patches;
  const last = new Map<string, Patch>();
  for (const p of patches) last.set(key(p), p);
  return [...last.values()];
}
