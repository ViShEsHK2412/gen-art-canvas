// Document v2 seen as v1's DocumentState, so today's panels, the host pool and the exports keep
// working while Phase 1 moves them over (the strangler rule). Removed in 1.21.
// Memoised per object: an object that did not change (same object, session entry and group) gives
// the same Layer, so React and the host pool see no change for it.
import type { Track } from '@/lib/animation';
import type { DocumentState, Layer, LayerGroup } from '@/lib/document';
import type { ParamValues } from '@/lib/params';
import type { ObjectSession, Session } from './session';
import { codeOf } from './session';
import type { DocObject, DocumentV2, GeneratorObject, GroupObject, Id, Param, SketchObject } from './types';

type CodeObject = SketchObject | GeneratorObject;

const EMPTY_SESSION: ObjectSession = { draft: '', runnable: '', specs: [], problem: null, run: 0 };
const TRANSFORM_TRACKS = [
  ['x', '@x'],
  ['y', '@y'],
  ['scale', '@scale'],
  ['rotation', '@rotation'],
] as const;

const layerCache = new WeakMap<DocObject, { session: ObjectSession; group: Id | null; layer: Layer }>();
const tracksCache = new WeakMap<DocObject, Track[]>();
const trackCache = new WeakMap<Param, Track>();
const groupCache = new WeakMap<GroupObject, LayerGroup>();

function toLayer(o: CodeObject, session: ObjectSession, group: Id | null): Layer {
  const hit = layerCache.get(o);
  if (hit && hit.session === session && hit.group === group) return hit.layer;
  // Values are the declared params' values (v1 dropped the rest); a generator's graph goes back as JSON.
  const values: ParamValues = {};
  for (const spec of session.specs) {
    if (o.kind === 'generator' && spec.key === 'graph') values.graph = JSON.stringify(o.graph);
    else if (Object.hasOwn(o.params, spec.key)) values[spec.key] = o.params[spec.key]!.value as ParamValues[string];
  }
  const t = o.transform;
  const layer: Layer = {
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
  return layer;
}

/** The v1 tracks of one object: transform first, then params in their order. Switched-off keys are not tracks. */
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

function toGroup(g: GroupObject): LayerGroup {
  const hit = groupCache.get(g);
  if (hit) return hit;
  const out: LayerGroup = { id: g.id, name: g.name, visible: g.visible, locked: g.locked, opacity: g.opacity.value, collapsed: g.ui?.collapsed ?? false };
  groupCache.set(g, out);
  return out;
}

/**
 * The v1 view of a v2 document. v1 has only layers in groups one level deep: a shape (Phase 2) has
 * no v1 layer, and a group inside a group shows its layers in the outer group.
 */
export function toLegacy(doc: DocumentV2, session: Session): DocumentState {
  const layers: Layer[] = [];
  const groups: LayerGroup[] = [];
  const tracks: Track[] = [];
  const visit = (ids: Id[], group: Id | null) => {
    for (const id of ids) {
      const o = doc.objects[id];
      if (!o) continue;
      if (o.kind === 'group') {
        if (group === null) groups.push(toGroup(o));
        visit(o.children, group ?? o.id);
      } else if (o.kind === 'sketch' || o.kind === 'generator') {
        layers.push(toLayer(o, session.objects[id] ?? EMPTY_SESSION, group));
        tracks.push(...tracksOf(o));
      }
    }
  };
  visit(doc.root, null);
  return { layers, groups, selectedId: session.selectedId, artboard: doc.artboard, tracks, duration: doc.duration, loop: doc.loop };
}
