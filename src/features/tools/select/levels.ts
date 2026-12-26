// Groups as the select tool sees them (2.8): a click picks the object at the level being edited. At
// the top level that is the outermost group around what was hit; after a double-click enters a group,
// its children; one level per double-click.
import type { DocumentV2, Id } from '@/features/document/types';

const parentMaps = new WeakMap<DocumentV2['objects'], { root: readonly Id[]; parents: Map<Id, Id | null> }>();

function parents(doc: DocumentV2): Map<Id, Id | null> {
  const hit = parentMaps.get(doc.objects);
  if (hit && hit.root === doc.root) return hit.parents;
  const map = new Map<Id, Id | null>();
  const walk = (ids: readonly Id[], parent: Id | null) => {
    for (const id of ids) {
      map.set(id, parent);
      const o = doc.objects[id];
      if (o?.kind === 'group') walk(o.children, id);
    }
  };
  walk(doc.root, null);
  parentMaps.set(doc.objects, { root: doc.root, parents: map });
  return map;
}

/** The group an object is in, or null at the top level (and for an unknown id). */
export const parentOf = (doc: DocumentV2, id: Id): Id | null => parents(doc).get(id) ?? null;

/** Whether `id` is `group` or inside it, at any depth. */
export function isWithin(doc: DocumentV2, id: Id, group: Id): boolean {
  for (let at: Id | null = id; at !== null; at = parentOf(doc, at)) if (at === group) return true;
  return false;
}

/**
 * What a hit on `leaf` picks with `entered` open (null: the top level): the leaf's ancestor that sits
 * directly in `entered`. Null when the leaf is not inside `entered`.
 */
export function atLevel(doc: DocumentV2, leaf: Id, entered: Id | null): Id | null {
  if (!parents(doc).has(leaf)) return null;
  for (let id = leaf; ; ) {
    const p = parentOf(doc, id);
    if (p === entered) return id;
    if (p === null) return null;
    id = p;
  }
}

/**
 * A click's pick, and the level it leaves open: inside the entered group when the leaf is in it,
 * otherwise the entered group is left for the innermost one that does hold the leaf (as Figma does).
 */
export function pick(doc: DocumentV2, leaf: Id, entered: Id | null): { id: Id; entered: Id | null } | null {
  for (let level = entered; ; level = parentOf(doc, level)) {
    const id = atLevel(doc, leaf, level);
    if (id !== null) return { id, entered: level };
    if (level === null) return null;
  }
}
