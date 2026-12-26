// The evaluator core (1.12): computes the demanded objects for a frame, stage by stage, keeping every
// stage result until an input version changes. Pure: no worker, no canvas (1.14 puts it in a worker).
//
// Stages per object: geometry (source, then modifiers), styled (the style compiled), placed (the
// transform and opacity). A stage reruns when an input's version changed, or when it is timeful and
// the frame changed; a rerun that gives the same result keeps its version, so later stages stay cached.
import { shapePaths } from '@/features/geometry/primitives';
import FastNoiseLite from 'fastnoise-lite';
import { levels, referenceMap } from '@/features/document/order';
import type { ParamMeta } from '@/features/document/meta';
import { BUILT_IN_META } from '@/features/document/meta';
import { resolveParam, resolveTransform, type ResolveContext } from '@/features/document/resolve';
import type { DocObject, DocumentV2, GeneratorObject, Id, Param, ParamValue, PathData, ShapeObject } from '@/features/document/types';
import { compileStyle } from '@/features/style/compile';
import { kernel } from '@/features/geometry/kernel';
import { rectOfBox, SceneIndex } from '@/features/geometry/scene-index';
import { mulberry32 } from '@/features/geometry/noise';
import { createGeo } from '@/geo/geo.js';
import { FPS } from '@/lib/sketch-types';
import { createNodes } from '@/nodes/nodes.js';
import type { Patch } from 'immer';
import { createCheckpoint, Superseded } from './checkpoint';
import { anyTimeful, demand, isTimeful, type Box, type Need } from './demand';
import { Replica } from './replica';

export { Superseded } from './checkpoint';

export type Stage = 'geometry' | 'styled' | 'placed';

export interface StageResult<V = unknown> {
  /** A number from the global counter: it changes only when the result does. */
  version: number;
  value: V;
  bounds: Box | null;
  /** The result and its bounds as text: equal text is an equal result (it keeps the version). */
  print: string;
  /** The input versions (and frame, for timeful stages) it was made from. */
  key: string;
}

export interface CopyContext extends ResolveContext {
  checkpoint: () => Promise<void>;
}

export interface ObjectResult {
  need: Need;
  geometry: StageResult;
  styled?: StageResult;
  placed?: StageResult;
}

export interface Evaluation {
  frame: number;
  gen: number;
  results: Map<Id, ObjectResult>;
  /** Milliseconds per object per stage that ran this time. */
  timings: Map<Id, Partial<Record<Stage, number>>>;
}

export interface EvaluateOptions {
  frame: number;
  /** The visible part of the artboard; the whole artboard by default. */
  view?: Box;
  previews?: readonly Id[];
  export?: boolean;
  /** This request's generation: a checkpoint in an older one throws Superseded. */
  gen?: number;
  /** The order check: permutes objects within a dependency level, node inputs and param keys. */
  shuffle?: number;
}

// ---- Seeds ------------------------------------------------------------------------------------------

/** A 32-bit hash of the parts (FNV-1a, then a murmur3 finish), the same on every machine. */
export function hash32(...parts: (string | number)[]): number {
  let h = 0x811c9dc5;
  const text = parts.join('\u0000');
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/**
 * A copy's context. Phase 1 has one copy (n = 1). copyId is the copy's stable id, falling back to its
 * index; its seed mixes the document seed, the object, the copy and the frame.
 */
export function copyContext(docSeed: number, object: DocObject, frame: number, checkpoint: () => Promise<void>, i = 0, n = 1, copyId?: string): CopyContext {
  const id = copyId ?? String(i);
  return { frame, t: frame / FPS, seed: hash32(docSeed, object.id, id, frame), i, n, copyId: id, objectId: object.id, checkpoint };
}

// ---- Metadata for code objects' params --------------------------------------------------------------

/** What a value's type says about it, for code objects whose declared params are not to hand. */
export function metaFromValue(key: string, value: ParamValue): ParamMeta {
  const type = typeof value === 'number' ? 'number' : typeof value === 'boolean' ? 'boolean' : typeof value === 'string' ? (/^#[0-9a-f]{3,8}$/i.test(value) ? 'color' : 'text') : Array.isArray(value) ? 'point' : 'palette';
  return { key, label: key, type, default: value, tier: 'core', animatable: type !== 'palette' && type !== 'text' };
}

// ---- Helpers ------------------------------------------------------------------------------------------

const unionBox = (a: Box | null, b: Box | null): Box | null => (!a ? b : !b ? a : [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);
const grow = (r: Box | null, d: number): Box | null => (r ? [r[0] - d, r[1] - d, r[2] + d, r[3] + d] : null);

function pointsBounds(shapes: readonly { path: readonly (readonly number[])[] }[]): Box | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of shapes)
    for (const p of s.path) {
      const x = p[0]!, y = p[1]!;
      if (x < x0) x0 = x;
      if (y < y0) y0 = y;
      if (x > x1) x1 = x;
      if (y > y1) y1 = y;
    }
  return x0 <= x1 ? [x0, y0, x1, y1] : null;
}

/** The box of packed coordinates (with control points: never smaller than the shape). */
function packedBounds(xy: Float32Array): Box | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < xy.length; i += 2) {
    const x = xy[i]!, y = xy[i + 1]!;
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (x > x1) x1 = x;
    if (y > y1) y1 = y;
  }
  return x0 <= x1 ? [x0, y0, x1, y1] : null;
}

/** Bounds after a transform: its corners scaled and turned about the anchor, then moved. */
function placeBounds(b: Box | null, t: { x: number; y: number; scale: number; rotation: number; anchorX: number; anchorY: number }, sx = 1, sy = 1): Box | null {
  if (!b) return null;
  const ax = b[0] + (b[2] - b[0]) * t.anchorX, ay = b[1] + (b[3] - b[1]) * t.anchorY;
  const r = (t.rotation * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  let out: Box | null = null;
  for (const [x, y] of [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]] as const) {
    const dx = (x - ax) * t.scale * sx, dy = (y - ay) * t.scale * sy;
    const px = ax + dx * c - dy * s + t.x, py = ay + dx * s + dy * c + t.y;
    out = unionBox(out, [px, py, px, py]);
  }
  return out;
}

/** Permutes `list` with a seeded Fisher–Yates; no seed, no change. */
export function shuffled<T>(list: readonly T[], seed: number | undefined): T[] {
  const out = [...list];
  if (seed === undefined) return out;
  const r = mulberry32(seed);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

// ---- The evaluator ----------------------------------------------------------------------------------

export interface EvaluatorOptions {
  /** Mixed into every copy's seed. */
  docSeed?: number;
  /** A code object's declared params' metadata (the session's specs); by value type otherwise. */
  metas?: (id: Id) => Readonly<Record<string, ParamMeta>> | undefined;
  /** The style step, in place of the style compile (compileStyle) shapes use by default. */
  style?: (o: ShapeObject, geometry: StageResult, ctx: CopyContext) => { value: unknown; bounds: Box | null };
}

export class Evaluator {
  readonly replica: Replica;
  private readonly cache = new Map<Id, { geometry?: StageResult; styled?: StageResult; placed?: StageResult }>();
  /** Each object's last bounds (placed, else geometry), for demand's view query (2.5). */
  readonly index = new SceneIndex();
  private readonly runners = new Map<string, ReturnType<ReturnType<typeof createNodes>['runner']>>();
  private latest = 0;
  private shuffle: number | undefined;
  /** How many times each stage ran, for tests and the perf panel. */
  readonly runs: Record<Stage, number> = { geometry: 0, styled: 0, placed: 0 };

  constructor(doc: DocumentV2, private readonly options: EvaluatorOptions = {}) {
    this.replica = new Replica(doc);
  }

  get doc(): DocumentV2 {
    return this.replica.doc;
  }

  applyPatches(patches: readonly Patch[]): void {
    this.replica.applyPatches(patches);
    for (const id of this.cache.keys()) if (!(id in this.doc.objects)) this.cache.delete(id);
    this.index.retain(id => id in this.doc.objects);
  }

  load(doc: DocumentV2): void {
    this.replica.load(doc);
    this.cache.clear();
    this.index.clear();
    this.runners.clear();
  }

  /** A newer request exists: evaluations older than `gen` stop at their next checkpoint. */
  note(gen: number): void {
    this.latest = Math.max(this.latest, gen);
  }

  /** The last result of a stage, kept across evaluations. */
  last(id: Id, stage: Stage): StageResult | undefined {
    return this.cache.get(id)?.[stage];
  }

  // ---- Timeful: a stage that changes with the frame ----
  geometryTimeful(o: DocObject): boolean {
    if (anyTimeful(o.modifiers)) return true;
    if (o.kind === 'shape') return o.source.kind !== 'path' && anyTimeful(o.source.params);
    if (o.kind === 'sketch') return true; // its code draws with t
    if (o.kind === 'generator') return anyTimeful(o.params) || o.graph.nodes.some(n => !!this.nodesFor(o).typeOf(n)?.time);
    return false;
  }
  styledTimeful = (o: DocObject) => o.kind === 'shape' && anyTimeful(o.style);
  placedTimeful = (o: DocObject) => anyTimeful(o.transform) || isTimeful(o.opacity);
  timeful = (o: DocObject) => this.geometryTimeful(o) || this.styledTimeful(o) || this.placedTimeful(o);

  // ---- Params ----
  /** An object's params at the context's frame, read in shuffled key order when checking order. */
  params(o: DocObject & { params: Record<string, Param> }, ctx: ResolveContext): Record<string, ParamValue> {
    const metas = this.options.metas?.(o.id);
    const keys = Object.keys(o.params);
    const got = new Map<string, ParamValue>();
    for (const key of shuffled(keys, this.shuffle)) {
      const p = o.params[key]!;
      got.set(key, resolveParam(p, metas?.[key] ?? metaFromValue(key, p.value), ctx));
    }
    return Object.fromEntries(keys.map(k => [k, got.get(k)!]));
  }

  private nodesCache = new Map<string, ReturnType<typeof createNodes>>();
  private nodesFor(o: GeneratorObject) {
    const key = `${o.seed}`;
    let n = this.nodesCache.get(key);
    if (!n) this.nodesCache.set(key, (n = createNodes(createGeo(o.seed, { loadNoise: () => FastNoiseLite }))));
    return n;
  }

  private size(): { width: number; height: number } {
    const a = this.doc.artboard;
    return a === 'auto' ? { width: 1080, height: 1080 } : a;
  }

  // ---- Stage work ----
  private geometryOf(o: DocObject, ctx: CopyContext): { value: unknown; bounds: Box | null } {
    const { width, height } = this.size();
    switch (o.kind) {
      case 'shape': {
        // Modifiers join in Phase 4: the source's paths (a live shape's worked out from its Params) are the geometry.
        const paths = shapePaths(o, ctx);
        const r = paths.length ? kernel.bounds(paths) : null;
        return { value: paths, bounds: r ? [r.x, r.y, r.x + r.w, r.y + r.h] : null };
      }
      case 'generator': {
        const key = `${o.id}|${o.noise}|${this.shuffle ?? ''}`;
        let r = this.runners.get(key);
        if (!r) this.runners.set(key, (r = this.nodesFor(o).runner({ noise: o.noise, shuffle: this.shuffle ?? null })));
        const out = r.run(o.graph, { t: ctx.t, frame: ctx.frame, width, height, params: this.params(o, ctx) }).output;
        const shapes = out?.shapes ?? [];
        return { value: out ? { ...out, shapes } : null, bounds: grow(pointsBounds(shapes), (out?.width ?? 0) / 2) };
      }
      case 'sketch':
        // Its pictures come from the sketch worker (1.14); here, what it is asked to draw.
        return { value: { params: this.params(o, ctx), runtime: o.runtime }, bounds: [0, 0, width, height] };
      case 'group':
        return { value: null, bounds: null };
    }
  }

  private styledOf(o: DocObject, geometry: StageResult, ctx: CopyContext): { value: unknown; bounds: Box | null } | 'same' {
    if (o.kind !== 'shape') return 'same';
    if (this.options.style) return this.options.style(o, geometry, ctx);
    // The style compile step (1.13): strokes renderers would draw differently become filled outlines.
    const items = compileStyle(geometry.value as PathData[], o.style, ctx);
    let bounds: Box | null = null;
    for (const item of items) bounds = unionBox(bounds, grow(packedBounds(item.paths.xy), (item.stroke?.width ?? 0) / 2));
    return { value: items, bounds };
  }

  private placedOf(o: DocObject, styled: StageResult, ctx: CopyContext): { value: unknown; bounds: Box | null } {
    const t = resolveTransform(o.transform, ctx);
    const n = (path: string, p: Param<number>) => resolveParam(p, BUILT_IN_META[path]!, ctx) as number;
    const sx = n('transform/scaleX', o.transform.scaleX), sy = n('transform/scaleY', o.transform.scaleY);
    const opacity = n('opacity', o.opacity);
    return { value: { transform: { ...t, scaleX: sx, scaleY: sy }, opacity, blend: o.blend }, bounds: placeBounds(styled.bounds, t, sx, sy) };
  }

  /** Keeps the old result (and its version) when the new one prints the same. */
  private settle(id: Id, stage: Stage, key: string, made: { value: unknown; bounds: Box | null }): StageResult {
    const old = this.cache.get(id)?.[stage];
    // The bounds are part of the result: a placement can stay while what it places grows.
    const print = JSON.stringify([made.value ?? null, made.bounds]);
    const result: StageResult = old && old.print === print ? { ...old, key } : { version: this.replica.versions.next(), value: made.value, bounds: made.bounds, print, key };
    let row = this.cache.get(id);
    if (!row) this.cache.set(id, (row = {}));
    row[stage] = result;
    // The index holds the bounds demand reads: placed, else geometry. Unchanged bounds touch nothing.
    if (stage !== 'styled') {
      const b = row.placed?.bounds ?? row.geometry?.bounds;
      if (b) this.index.update(id, rectOfBox(b));
      else this.index.remove(id);
    }
    return result;
  }

  // ---- Evaluate ----
  async evaluate(o: EvaluateOptions): Promise<Evaluation> {
    const gen = o.gen ?? this.latest;
    this.note(gen);
    this.shuffle = o.shuffle;
    const doc = this.doc;
    const v = this.replica.versions;
    const { width, height } = this.size();
    const checkpoint = createCheckpoint(() => this.latest > gen);
    const need = demand(doc, {
      frame: o.frame,
      view: o.view ?? [0, 0, width, height],
      previews: o.previews,
      export: o.export,
      bounds: id => (this.last(id, 'placed') ?? this.last(id, 'geometry'))?.bounds ?? undefined,
      inView: view => new Set(this.index.search(rectOfBox(view))),
      timeful: this.timeful,
    });
    const refs = referenceMap(doc);
    const results = new Map<Id, ObjectResult>();
    const timings = new Map<Id, Partial<Record<Stage, number>>>();
    const time = (id: Id, stage: Stage, ms: number) => {
      let t = timings.get(id);
      if (!t) timings.set(id, (t = {}));
      t[stage] = ms;
    };

    for (const level of levels(doc, need.keys(), refs)) {
      for (const id of shuffled(level, o.shuffle)) {
        const obj = doc.objects[id]!;
        const ctx = copyContext(this.options.docSeed ?? 0, obj, o.frame, checkpoint);
        const frame = (timeful: boolean) => (timeful ? `|f${o.frame}` : '');

        await checkpoint();
        const reads = [...(refs.get(id) ?? [])].sort().map(r => `${r}@${this.last(r, 'geometry')?.version ?? 0}`).join(',');
        const gKey = `${v.of(id, 'source')}|${v.of(id, 'modifiers')}|${obj.kind === 'shape' ? '' : v.doc}|${reads}${frame(this.geometryTimeful(obj))}`;
        let geometry = this.last(id, 'geometry');
        if (!geometry || geometry.key !== gKey) {
          const t0 = performance.now();
          geometry = this.settle(id, 'geometry', gKey, this.geometryOf(obj, ctx));
          this.runs.geometry++;
          time(id, 'geometry', performance.now() - t0);
        }
        const result: ObjectResult = { need: need.get(id)!, geometry };
        results.set(id, result);
        if (result.need !== 'full') continue;

        await checkpoint();
        const sKey = `${geometry.version}|${v.of(id, 'style')}${frame(this.styledTimeful(obj))}`;
        let styled = this.last(id, 'styled');
        if (!styled || styled.key !== sKey) {
          const t0 = performance.now();
          const made = this.styledOf(obj, geometry, ctx);
          styled = made === 'same' ? this.settle(id, 'styled', sKey, { value: geometry.value, bounds: geometry.bounds }) : this.settle(id, 'styled', sKey, made);
          if (made !== 'same') this.runs.styled++;
          time(id, 'styled', performance.now() - t0);
        }
        result.styled = styled;

        await checkpoint();
        const pKey = `${styled.version}|${v.of(id, 'transform')}|${v.of(id, 'meta')}${frame(this.placedTimeful(obj))}`;
        let placed = this.last(id, 'placed');
        if (!placed || placed.key !== pKey) {
          const t0 = performance.now();
          placed = this.settle(id, 'placed', pKey, this.placedOf(obj, styled, ctx));
          this.runs.placed++;
          time(id, 'placed', performance.now() - t0);
        }
        result.placed = placed;
      }
    }
    return { frame: o.frame, gen, results, timings };
  }
}

/** An evaluation as text, in id order: equal text is an equal picture of the document's state. */
export function printOf(e: Evaluation): string {
  return [...e.results.keys()]
    .sort()
    .map(id => {
      const r = e.results.get(id)!;
      return `${id}:${r.need}:${r.geometry.print}:${r.styled?.print ?? ''}:${r.placed?.print ?? ''}`;
    })
    .join('\n');
}

export const isSuperseded = (err: unknown): err is Superseded => err instanceof Superseded;
