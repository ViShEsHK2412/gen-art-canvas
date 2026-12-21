// Param paths: the address of one Param in a document, `<objectId>/<where>`. Links (4.17), the
// timeline and selection use them. The walk follows properties, except in two places:
// - a list of things with ids (style items, modifiers) is entered by id: `o1/modifiers/<id>/params/k`;
// - a style's items need no `items` segment: `o1/style/<itemId>/width`.
// `exposed/<id>` (4.17) is not an object path and is resolved elsewhere.
import type { DocObject, DocumentV2, Id, Key, Param, ParamPath } from './types';

const SEP = '/';

export const paramPath = (objectId: Id, ...where: string[]): ParamPath => [objectId, ...where].join(SEP);

/** A Param is a plain object with a value, a main controller and extras. */
export function isParam(v: unknown): v is Param {
  return typeof v === 'object' && v !== null && 'value' in v && 'main' in v && 'extras' in v && Array.isArray((v as Param).extras);
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const byId = (list: unknown[], id: string) => list.find(x => isObject(x) && x.id === id);

/** One step of the walk: a property, an entry of an id list, or (inside a style) an item by id. */
function step(at: unknown, segment: string): unknown {
  if (Array.isArray(at)) return byId(at, segment);
  if (!isObject(at)) return undefined;
  if (Object.hasOwn(at, segment)) return at[segment];
  if (Array.isArray(at.items) && 'fillRule' in at) return byId(at.items, segment); // a StyleStack
  return undefined;
}

/** The Param at `path`, or undefined when the object or the Param is not there. */
export function getParam(doc: Pick<DocumentV2, 'objects'>, path: ParamPath): Param | undefined {
  const [objectId = '', ...where] = path.split(SEP);
  if (!where.length || !Object.hasOwn(doc.objects, objectId)) return undefined;
  let at: unknown = doc.objects[objectId];
  for (const segment of where) at = step(at, segment);
  return isParam(at) ? at : undefined;
}

/** Every Param of an object with its path, in a stable order (the object's own field order). */
export function paramsOf(object: DocObject): Array<[ParamPath, Param]> {
  const out: Array<[ParamPath, Param]> = [];
  const walk = (at: unknown, where: string[]) => {
    if (isParam(at)) {
      out.push([paramPath(object.id, ...where), at]);
      return;
    }
    if (Array.isArray(at)) {
      for (const x of at) if (isObject(x) && typeof x.id === 'string') walk(x, [...where, x.id]);
      return;
    }
    if (!isObject(at)) return;
    const style = Array.isArray(at.items) && 'fillRule' in at;
    for (const [k, v] of Object.entries(at)) {
      if (k === 'graph' || k === 'code') continue; // never Params; a graph can be large
      walk(v, style && k === 'items' ? where : [...where, k]);
    }
  };
  walk(object, []);
  return out;
}

export interface TrackRow {
  path: ParamPath;
  objectId: Id;
  keys: Key[];
  /** False when the keys are kept but switched off (main is not 'keys'). */
  on: boolean;
}

/** The timeline's rows: every Param that has keys (keys live on Params; tracks are derived, 1-D). */
export function selectTracks(doc: Pick<DocumentV2, 'objects'>): TrackRow[] {
  const rows: TrackRow[] = [];
  for (const object of Object.values(doc.objects)) {
    for (const [path, param] of paramsOf(object)) {
      if (param.keys?.length) rows.push({ path, objectId: object.id, keys: param.keys, on: param.main.kind === 'keys' });
    }
  }
  return rows;
}
