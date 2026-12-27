// The panels' view models (1.21): the v2 document as rows of layers in groups one level deep, with
// their keys as tracks. This is what the layer list, the inspector, the timeline, the host pool and
// the exports read; they change the document only through the actions (actions.ts).
// Memoised per object: an object that did not change (same object, session entry and group) gives
// the same LayerView, so React and the host pool see no change for it.
import type { Track } from '@/lib/animation';
import type { DocView, GroupView, LayerView } from '@/lib/doc-view';
import type { ParamValues } from '@/lib/params';
import type { LayerTransform } from '@/lib/transform';
import { metaFromSpec } from './meta-registry';
import { contextAt, resolveParam, resolveTransform } from './resolve';
import type { ObjectSession, Session } from './session';
import { codeOf, primaryOf } from './session';
import type { DocObject, DocumentV2, GeneratorObject, GroupObject, Id, Param, SketchObject } from './types';

export type { DocView, GroupView, LayerView } from '@/lib/doc-view';


type CodeObject = SketchObject | GeneratorObject;

const EMPTY_SESSION: ObjectSession = { draft: '', runnable: '', specs: [], problem: null, run: 0 };
const TRANSFORM_TRACKS = [
  ['x', '@x'],
  ['y', '@y'],
  ['scale', '@scale'],
  ['rotation', '@rotation'],
] as const;

/** The v2 object each view came from, so surfaces resolve its real Params (keys, later controllers). */
const objectOf = new WeakMap<object, CodeObject>();

/** A slimmer view of a layer (a shell) reads the same object's values. */
export function linkView(to: object, from: LayerView): void {
  const o = objectOf.get(from);
  if (o) objectOf.set(to, o);
}
const layerCache = new WeakMap<DocObject, { session: ObjectSession; group: Id | null; layer: LayerView }>();
const tracksCache = new WeakMap<DocObject, Track[]>();
const trackCache = new WeakMap<Param, Track>();
const groupCache = new WeakMap<GroupObject, GroupView>();

function toLayer(o: CodeObject, session: ObjectSession, group: Id | null): LayerView {
  const hit = layerCache.get(o);
  if (hit && hit.session === session && hit.group === group) return hit.layer;
  // Values are the declared params' values (v1 dropped the rest); a generator's graph goes back as JSON.
  const values: ParamValues = {};
  for (const spec of session.specs) {
    if (o.kind === 'generator' && spec.key === 'graph') values.graph = JSON.stringify(o.graph);
    else if (Object.hasOwn(o.params, spec.key)) values[spec.key] = o.params[spec.key]!.value as ParamValues[string];
  }
  const t = o.transform;
  const layer: LayerView = {
    id: o.id,
    name: o.name,
    runtime: o.kind === 'generator' ? 'canvas' : o.runtime,
    p5: o.kind === 'generator' ? '2' : o.p5,
    libraries: o.libraries,
    code: session.code ?? codeOf(o)!,
    draft: session.draft,
    runnable: session.runnable,
    params: session.specs,
    values,
    problem: session.problem,
    seed: o.seed,
    visible: o.visible,
    locked: o.locked,
    opacity: o.opacity.value,
    blend: o.blend,
    run: session.run,
    transform: { x: t.x.value, y: t.y.value, scale: t.scale.value, rotation: t.rotation.value, anchorX: t.anchorX, anchorY: t.anchorY },
    mask: o.mask,
    group,
  };
  layerCache.set(o, { session, group, layer });
  objectOf.set(layer, o);
  return layer;
}

/** The tracks of one object: transform first, then params in their order. Switched-off keys are not tracks. */
function tracksOf(o: CodeObject): Track[] {
  const hit = tracksCache.get(o);
  if (hit) return hit;
  const out: Track[] = [];
  const add = (param: string, p: Param) => {
    if (p.main.kind !== 'keys' || !p.keys?.length) return;
    // Per Param, so a track keeps its identity while its own keys do not change (panels compare tracks by identity).
    const was = trackCache.get(p);
    if (was && was.layerId === o.id && was.param === param) return void out.push(was);
    const track: Track = { layerId: o.id, param, keys: p.keys.map(k => ({ id: k.id, frame: k.frame, value: k.value as Track['keys'][number]['value'], ease: k.ease })) };
    trackCache.set(p, track);
    out.push(track);
  };
  for (const [k, param] of TRANSFORM_TRACKS) add(param, o.transform[k]);
  for (const [key, p] of Object.entries(o.params)) add(key, p);
  tracksCache.set(o, out);
  return out;
}

function toGroup(g: GroupObject): GroupView {
  const hit = groupCache.get(g);
  if (hit) return hit;
  const out: GroupView = { id: g.id, name: g.name, visible: g.visible, locked: g.locked, opacity: g.opacity.value, collapsed: g.ui?.collapsed ?? false };
  groupCache.set(g, out);
  return out;
}

/** The groups and code objects a view was built from: the only objects it shows. */
const visitedOf = new WeakMap<DocView, DocObject[]>();

/**
 * The panels' view of a document: layers in groups one level deep. A shape has no row yet (Phase 2
 * gives it one), and a group inside a group shows its layers in the outer group.
 *
 * `prev`, the last view and what it was made from: when only shapes changed (a drag), its rows are
 * kept and only the document behind it is new. Walking 2,000 shapes on every drag frame cost 0.5 ms.
 */
export function docView(doc: DocumentV2, session: Session, prev?: { view: DocView; doc: DocumentV2; session: Session }): DocView {
  if (prev && prev.session === session && prev.doc.root === doc.root && prev.doc.artboard === doc.artboard && prev.doc.duration === doc.duration && prev.doc.loop === doc.loop) {
    const seen = visitedOf.get(prev.view);
    if (seen?.every(o => doc.objects[o.id] === o)) {
      const view: DocView = { ...prev.view };
      documentOf.set(view, doc);
      visitedOf.set(view, seen);
      return view;
    }
  }
  const layers: LayerView[] = [];
  const groups: GroupView[] = [];
  const tracks: Track[] = [];
  const seen: DocObject[] = [];
  const visit = (ids: Id[], group: Id | null) => {
    for (const id of ids) {
      const o = doc.objects[id];
      if (!o) continue;
      if (o.kind === 'group') {
        seen.push(o);
        if (group === null) groups.push(toGroup(o));
        visit(o.children, group ?? o.id);
      } else if (o.kind === 'sketch' || o.kind === 'generator') {
        seen.push(o);
        layers.push(toLayer(o, session.objects[id] ?? EMPTY_SESSION, group));
        tracks.push(...tracksOf(o));
      }
    }
  };
  visit(doc.root, null);
  const view: DocView = { layers, groups, selectedId: primaryOf(session), selection: session.selection, artboard: doc.artboard, tracks, duration: doc.duration, loop: doc.loop };
  documentOf.set(view, doc);
  visitedOf.set(view, seen);
  return view;
}

const documentOf = new WeakMap<object, DocumentV2>();

/** The v2 document a view was made from: the export reads its Shapes (the view lists code objects only). */
export const sourceDocument = (view: object): DocumentV2 | undefined => documentOf.get(view);

// ---- Animated values ----------------------------------------------------------------------------------

/** A Param that changes over time: keys, another controller, or an extra switched on. */
const moving = (p: Param) => (p.main.kind === 'fixed' ? p.extras.some(x => x.on) : p.main.kind !== 'keys' || !!p.keys?.length);

/** Keys from a track as a Param: for a layer made outside a document (a preset, a state page). */
const keyedParam = (value: unknown, track: Track): Param => ({ value: value as Param['value'], main: { kind: 'keys' }, keys: track.keys as Param['keys'], extras: [] });

/**
 * The layer's Params by key: its object's, or, for a layer made outside a document, its values with
 * `tracks` (its keys) as Params.
 */
function paramsOf(l: LayerView, tracks: readonly Track[] | undefined): Readonly<Record<string, Param>> | null {
  const o = objectOf.get(l);
  if (o) return o.params;
  if (!tracks?.length) return null;
  const out: Record<string, Param> = {};
  for (const t of tracks) if (t.layerId === l.id && t.keys.length) out[t.param] = keyedParam(l.values[t.param], t);
  return out;
}

/** Whether any parameter the layer's code declares changes over time. */
export function paramsAnimated(l: LayerView, tracks?: readonly Track[]): boolean {
  const ps = paramsOf(l, tracks);
  return !!ps && l.params.some(sp => Object.hasOwn(ps, sp.key) && moving(ps[sp.key]!));
}

/**
 * The layer's parameter values at `frame`: its own values when nothing is animated (the same object).
 * `tracks` is read only for a layer made outside a document.
 */
export function layerParamsAt(l: LayerView, frame: number, tracks?: readonly Track[]): ParamValues {
  const ps = paramsOf(l, tracks);
  if (!ps || !l.params.some(sp => Object.hasOwn(ps, sp.key) && moving(ps[sp.key]!))) return l.values;
  const o = objectOf.get(l);
  const ctx = contextAt(frame, o?.id ?? '', o?.seed ?? 0);
  const out: ParamValues = { ...l.values };
  for (const sp of l.params) {
    const p = Object.hasOwn(ps, sp.key) ? ps[sp.key]! : null;
    if (p && moving(p)) out[sp.key] = resolveParam(p.value === undefined ? { ...p, value: sp.value as Param['value'] } : p, metaFromSpec(sp), ctx) as ParamValues[string];
  }
  return out;
}

const TRANSFORM_FIELDS = ['x', 'y', 'scale', 'rotation'] as const;

/** A layer, or a slimmer view of one (a shell): what reading its transform needs. */
type TransformHolder = Pick<LayerView, 'id' | 'transform'>;

/** The layer's transform as Params: its object's, or its transform with `tracks` as keys. */
function transformOf(l: TransformHolder, tracks: readonly Track[] | undefined): Readonly<Record<(typeof TRANSFORM_FIELDS)[number], Param<number>>> | null {
  const o = objectOf.get(l);
  if (o) return o.transform;
  if (!tracks?.length) return null;
  const out = {} as Record<(typeof TRANSFORM_FIELDS)[number], Param<number>>;
  for (const k of TRANSFORM_FIELDS) {
    const t = tracks.find(x => x.layerId === l.id && x.param === `@${k}` && x.keys.length);
    out[k] = (t ? keyedParam(l.transform[k], t) : { value: l.transform[k], main: { kind: 'fixed' }, extras: [] }) as Param<number>;
  }
  return out;
}

/** Whether the layer's position, scale or rotation changes over time. */
export function transformAnimated(l: TransformHolder, tracks?: readonly Track[]): boolean {
  const t = transformOf(l, tracks);
  return !!t && TRANSFORM_FIELDS.some(k => moving(t[k]));
}

/** The layer's transform at `frame`: its own when nothing is animated (the same object). */
export function layerTransformAt(l: TransformHolder, frame: number, tracks?: readonly Track[]): LayerTransform {
  const t = transformOf(l, tracks);
  if (!t || !TRANSFORM_FIELDS.some(k => moving(t[k]))) return l.transform;
  const o = objectOf.get(l);
  const r = resolveTransform({ ...t, scaleX: FIXED_ONE, scaleY: FIXED_ONE, anchorX: l.transform.anchorX, anchorY: l.transform.anchorY }, contextAt(frame, o?.id ?? '', o?.seed ?? 0));
  return r;
}

const FIXED_ONE: Param<number> = { value: 1, main: { kind: 'fixed' }, extras: [] };

/** The two readers together, as the inspector takes them. */
export const VIEW_RESOLVE = { params: layerParamsAt, transform: layerTransformAt } as const;
