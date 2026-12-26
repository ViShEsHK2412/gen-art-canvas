// v1 → Document v2. A v1 file is first read by v1's own `fromProjectFile`, so every repair rule
// (missing seeds, unknown blends, clamped transforms, missing code files, unknown groups…) is
// exactly today's; `fromLegacy` then turns that v1 DocumentState into a v2 document and a session.
// The 1.4 bridge uses `fromLegacy` too, for the app's live state.
import type { Key as V1Key } from '@/lib/animation';
import type { DocumentState, Layer, LayerGroup } from '@/lib/document';
import { fromProjectFile } from '@/lib/project-file';
import { isTransformKey, TRANSFORM_KEYS } from '@/lib/transform';
import { EMPTY_GRAPH, isNodeLayer, noiseOf } from '@/nodes/node-layer';
import type { GraphDef } from '@/nodes/nodes';
import { freshId } from './ids';
import { MAX_NAME } from './schema';
import type { ObjectSession, Session } from './session';
import type { DocObject, DocumentV2, GroupObject, Id, Key, ObjectBase, Param, ParamValue, Transform } from './types';

export interface Migrated {
  doc: DocumentV2;
  session: Session;
  problems: string[];
}

/** Opens a v1 project file as a v2 document. Throws `ProjectError` as `fromProjectFile` does. */
export async function migrateV1(raw: unknown, readCode: (path: string) => Promise<string>): Promise<Migrated> {
  const { doc, name, problems } = await fromProjectFile(raw, readCode);
  const migrated = fromLegacy(doc, name);
  return { ...migrated, problems: [...problems, ...migrated.problems] };
}

export const fixed = <V extends ParamValue>(value: V): Param<V> => ({ value, main: { kind: 'fixed' }, extras: [] });

const keyOf = (k: V1Key): Key => ({ id: k.id, frame: k.frame, value: k.value, ease: k.ease });

/** A graph as JSON in `values.graph`, structured; null when it is not a graph. */
function parseGraph(raw: unknown): GraphDef | null {
  if (typeof raw !== 'string') return null;
  try {
    const g = JSON.parse(raw) as unknown;
    return g && typeof g === 'object' && Array.isArray((g as GraphDef).nodes) && Array.isArray((g as GraphDef).edges) ? (g as GraphDef) : null;
  } catch {
    return null;
  }
}

/** Ids must be 1–120 characters without `/` and unique; v1 never checked, so a clash gets a new id. */
const usableId = (id: string, taken: Set<string>) => id.length > 0 && id.length <= MAX_NAME && !id.includes('/') && !taken.has(id);

const plainBase = (id: Id, name: string): Omit<ObjectBase, 'kind'> => ({
  id,
  name,
  visible: true,
  computed: true,
  locked: false,
  opacity: fixed(1),
  blend: 'normal',
  transform: { x: fixed(0), y: fixed(0), scale: fixed(1), rotation: fixed(0), scaleX: fixed(1), scaleY: fixed(1), anchorX: 0.5, anchorY: 0.5 },
  mask: 'off',
  seed: 0,
  modifiers: [],
});

/**
 * A v1 document as a v2 document and session. Exact, except that tracks and groups come back in
 * document order (v2 keeps keys on Params; v1 kept the order they were made in).
 */
export function fromLegacy(state: DocumentState, name: string): Migrated {
  const problems: string[] = [];
  const objects: Record<Id, DocObject> = {};
  const sessions: Record<Id, ObjectSession> = {};
  const taken = new Set<string>();
  const claim = (id: string) => {
    const out = usableId(id, taken) ? id : freshId(taken);
    taken.add(out);
    return out;
  };

  // Layers first, so they keep their ids when a group's id clashes with one.
  const layerIds = new Map<Layer, Id>();
  const byOldId = new Map<string, Id>(); // the first layer with a v1 id gets its tracks, as in v1
  for (const l of state.layers) {
    const id = claim(l.id);
    layerIds.set(l, id);
    if (!byOldId.has(l.id)) byOldId.set(l.id, id);
  }
  const groupIds = new Map<string, Id>();
  for (const g of state.groups) if (!groupIds.has(g.id)) groupIds.set(g.id, claim(g.id));
  for (const l of state.layers) if (l.group && !groupIds.has(l.group)) groupIds.set(l.group, claim(l.group));

  for (const l of state.layers) {
    const id = layerIds.get(l)!;
    const transform: Transform = {
      x: fixed(l.transform.x),
      y: fixed(l.transform.y),
      scale: fixed(l.transform.scale),
      rotation: fixed(l.transform.rotation),
      scaleX: fixed(1),
      scaleY: fixed(1),
      anchorX: l.transform.anchorX,
      anchorY: l.transform.anchorY,
    };
    const base = { ...plainBase(id, l.name), visible: l.visible, locked: l.locked, opacity: fixed(l.opacity), blend: l.blend, transform, mask: l.mask, seed: l.seed };
    if (isNodeLayer(l)) {
      let graph = parseGraph(l.values.graph);
      if (!graph) {
        problems.push(`${l.name}: its node graph could not be read. The layer is empty.`);
        graph = EMPTY_GRAPH;
      }
      const params = Object.fromEntries(Object.entries(l.values).filter(([k]) => k !== 'graph').map(([k, v]) => [k, fixed(v)]));
      objects[id] = { ...base, kind: 'generator', graph, noise: noiseOf(l.code), libraries: l.libraries, params };
      // The code it runs stays exactly v1's (rewritten only when the exposed inputs change).
      sessions[id] = { code: l.code, draft: l.draft, runnable: l.runnable, specs: l.params, problem: l.problem, run: l.run };
    } else {
      const params = Object.fromEntries(Object.entries(l.values).map(([k, v]) => [k, fixed(v)]));
      objects[id] = { ...base, kind: 'sketch', runtime: l.runtime, p5: l.p5, libraries: l.libraries, code: l.code, params };
      sessions[id] = { draft: l.draft, runnable: l.runnable, specs: l.params, problem: l.problem, run: l.run };
    }
  }

  // Keys move onto the Param they animate; main is 'keys' exactly when there are keys (v1's rule).
  for (const t of state.tracks) {
    const id = byOldId.get(t.layerId);
    if (!id || !t.keys.length) continue;
    const o = objects[id]!;
    const keyed = <V extends ParamValue>(p: Param<V>): Param<V> => ({ ...p, main: { kind: 'keys' }, keys: t.keys.map(keyOf) as Key<V>[] });
    if (isTransformKey(t.param)) {
      const k = TRANSFORM_KEYS[t.param];
      objects[id] = { ...o, transform: { ...o.transform, [k]: keyed(o.transform[k]) } };
    } else if (o.kind === 'sketch' || o.kind === 'generator') {
      // A track whose param the code no longer declares stays, as v1 kept it: its value is its first
      // key. Its name becomes part of a Param path, so one v1 could not have made is dropped.
      if (!Object.hasOwn(o.params, t.param) && !(t.param.length > 0 && t.param.length <= MAX_NAME && !t.param.includes('/'))) {
        problems.push(`${o.name}: keys for "${t.param.slice(0, 40)}" were dropped: no parameter can have that name.`);
        continue;
      }
      const p = o.params[t.param] ?? fixed(t.keys[0]!.value);
      objects[id] = { ...o, params: { ...o.params, [t.param]: keyed(p) } };
    }
  }

  // Groups, and the top-level order: a group sits where its layers are (tidyLayers keeps them together).
  const root: Id[] = [];
  const groups = new Map<Id, GroupObject>();
  const groupOf = (v1: string): GroupObject => {
    const id = groupIds.get(v1)!;
    let g = groups.get(id);
    if (!g) {
      const saved: LayerGroup | undefined = state.groups.find(x => x.id === v1);
      g = {
        ...plainBase(id, saved?.name ?? `Group ${groups.size + 1}`),
        kind: 'group',
        visible: saved ? saved.visible : true,
        locked: saved ? saved.locked : false,
        opacity: fixed(saved ? saved.opacity : 1),
        ui: { collapsed: saved ? saved.collapsed : false },
        children: [],
        isolate: false,
      };
      groups.set(id, g);
      root.push(id);
    }
    return g;
  };
  for (const l of state.layers) {
    if (l.group) groupOf(l.group).children.push(layerIds.get(l)!);
    else root.push(layerIds.get(l)!);
  }
  for (const g of state.groups) groupOf(g.id); // a group with no layers keeps its place at the top
  for (const [id, g] of groups) objects[id] = g;

  const selectedId = state.selectedId === null ? null : (byOldId.get(state.selectedId) ?? groupIds.get(state.selectedId) ?? null);
  const doc: DocumentV2 = {
    format: 'gen-art-canvas',
    version: 2,
    name: name.slice(0, MAX_NAME),
    artboard: state.artboard,
    duration: state.duration,
    loop: state.loop,
    root,
    objects,
    assets: {},
    markers: [],
    guides: [],
    layoutGrid: null,
  };
  return { doc, session: { selection: selectedId === null ? [] : [selectedId], objects: sessions }, problems };
}
