// References between objects (1.12): a modifier input stores another object's id ({ ref }), and a
// Param driven by a link reads another object's Param. The evaluator computes what an object reads
// before the object; connecting is refused when it would make a loop. In the core document folder
// (not the evaluator) because ops call canReference.
import { isParam } from './paths';
import type { DocObject, DocumentV2, Id, Param } from './types';

/** Every Param inside a value (an object's fields, its style, its modifiers), found by shape. */
function eachParam(value: unknown, fn: (p: Param) => void): void {
  if (!value || typeof value !== 'object') return;
  if (isParam(value)) {
    fn(value);
    return;
  }
  for (const v of Array.isArray(value) ? value : Object.values(value)) eachParam(v, fn);
}

/** The objects `object` reads: its modifiers' inputs and the owners of the Params its links read. */
export function refsOf(object: DocObject): Set<Id> {
  const out = new Set<Id>();
  for (const m of object.modifiers) for (const r of Object.values(m.inputs)) if (r) out.add(r.ref);
  const { children: _children, ...fields } = object as DocObject & { children?: Id[] };
  eachParam(fields, p => {
    if (p.main.kind === 'link') out.add(p.main.from.split('/')[0]!);
  });
  out.delete(object.id);
  return out;
}

/** Who reads whom, for the objects that exist (a reference to a missing object is ignored). */
export function referenceMap(doc: Pick<DocumentV2, 'objects'>): Map<Id, Set<Id>> {
  const map = new Map<Id, Set<Id>>();
  for (const o of Object.values(doc.objects)) map.set(o.id, new Set([...refsOf(o)].filter(id => id in doc.objects)));
  return map;
}

/** True when `from` may read `to`: not itself, and `to` does not already read `from`, however far. */
export function canReference(doc: Pick<DocumentV2, 'objects'>, from: Id, to: Id): boolean {
  if (from === to) return false;
  const map = referenceMap(doc);
  const seen = new Set<Id>();
  const stack = [to];
  while (stack.length) {
    const id = stack.pop()!;
    if (id === from) return false;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const r of map.get(id) ?? []) stack.push(r);
  }
  return true;
}

/** `ids` and everything they read, however far. */
export function withReferenced(doc: Pick<DocumentV2, 'objects'>, ids: Iterable<Id>, map = referenceMap(doc)): Set<Id> {
  const out = new Set<Id>();
  const stack = [...ids];
  while (stack.length) {
    const id = stack.pop()!;
    if (out.has(id) || !(id in doc.objects)) continue;
    out.add(id);
    for (const r of map.get(id) ?? []) stack.push(r);
  }
  return out;
}

/**
 * Dependency levels: each object after everything it reads. Within a level the order is the
 * document's (any order gives the same results; the evaluator's shuffle check proves it). Objects
 * on a loop (only a hand-edited file can hold one) come last, together.
 */
export function levels(doc: Pick<DocumentV2, 'objects'>, ids: Iterable<Id>, map = referenceMap(doc)): Id[][] {
  const want = new Set(ids);
  const level = new Map<Id, number>();
  const visiting = new Set<Id>();
  let looped = false;
  const depth = (id: Id): number => {
    const known = level.get(id);
    if (known !== undefined) return known;
    if (visiting.has(id)) {
      looped = true;
      return Infinity;
    }
    visiting.add(id);
    let d = 0;
    for (const r of map.get(id) ?? []) if (want.has(r)) d = Math.max(d, depth(r) + 1);
    visiting.delete(id);
    level.set(id, d);
    return d;
  };
  for (const id of want) depth(id);
  const out: Id[][] = [];
  const last: Id[] = [];
  for (const id of want) {
    const d = level.get(id)!;
    if (d === Infinity) last.push(id);
    else (out[d] ??= []).push(id);
  }
  if (looped && last.length) out.push(last);
  return out.filter(Boolean);
}
