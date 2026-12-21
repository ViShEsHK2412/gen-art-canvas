// One shared param resolver (1.7): any Param at a frame, in the D1 order. Time extras first (they
// change which frame the rest reads), then the main controller, then value extras, then the range
// clamp. Every surface that reads parameter values (the host pool, export, SVG, the web page, the
// inspector) goes through here.
//
// Controllers and extras are dispatch tables: Phases 4 and 5 register their kinds; an unknown kind
// returns the fixed value and reports that it comes later.
import { valueAt, type Track } from '@/lib/animation';
import type { ParamSpec, ParamValues } from '@/lib/params';
import { FPS } from '@/lib/sketch-types';
import { TRANSFORM_KEYS, type LayerTransform, type TransformKey } from '@/lib/transform';
import type { ParamMeta } from './meta';
import { BUILT_IN_META } from './meta';
import { metaFromSpec, specOf, TRANSFORM_META } from './meta-registry';
import type { Extra, Id, Param, ParamValue, Transform } from './types';

/** Where a value is read: the 1.12 copy context, plus the object. */
export interface ResolveContext {
  frame: number;
  /** Seconds. */
  t: number;
  seed: number;
  /** This copy's index and the number of copies (1 outside a repeater). */
  i: number;
  n: number;
  copyId: string;
  objectId: Id;
  /** Told once per call about a kind this build cannot resolve yet. */
  report?: (message: string) => void;
}

export const contextAt = (frame: number, objectId: Id = '', seed = 0): ResolveContext => ({ frame, t: frame / FPS, seed, i: 0, n: 1, copyId: '', objectId });

export type MainResolver = (param: Param, meta: ParamMeta, ctx: ResolveContext, frame: number) => ParamValue;
export interface ExtraResolver {
  /** Time extras run before main and move the frame it reads; value extras run after. */
  stage: 'time' | 'value';
  time?: (frame: number, extra: Extra, ctx: ResolveContext) => number;
  value?: (value: ParamValue, extra: Extra, meta: ParamMeta, ctx: ResolveContext) => ParamValue;
}

const specs = new WeakMap<ParamMeta, ParamSpec>();
const specFor = (meta: ParamMeta) => {
  let s = specs.get(meta);
  if (!s) specs.set(meta, (s = specOf(meta)));
  return s;
};

const controllers = new Map<string, MainResolver>([
  ['fixed', p => p.value],
  // Keys interpolate exactly as v1 did (valueAt: the same easing and step snapping), so pixels match.
  ['keys', (p, meta, _ctx, frame) => (p.keys?.length ? valueAt({ layerId: '', param: meta.key, keys: p.keys as unknown as Track['keys'] }, frame, specFor(meta)) as ParamValue : p.value)],
]);
const extraKinds = new Map<string, ExtraResolver>();

export function registerController(kind: string, resolve: MainResolver): void {
  controllers.set(kind, resolve);
}
export function registerExtra(kind: string, resolver: ExtraResolver): void {
  extraKinds.set(kind, resolver);
}

const later = (kind: string) => `"${kind}" comes in Phase 5; the fixed value is used until then.`;

/** A Param's value at `ctx.frame`. */
export function resolveParam(param: Param, meta: ParamMeta, ctx: ResolveContext): ParamValue {
  // A palette is a whole object: never keyed, never driven.
  if (meta.type === 'palette') return param.value;
  const on = param.extras.filter(e => e.on);
  let frame = ctx.frame;
  for (const e of on) {
    const r = extraKinds.get(e.kind);
    if (r?.stage === 'time' && r.time) frame = r.time(frame, e, ctx);
    else if (!r) ctx.report?.(later(e.kind));
  }
  const main = controllers.get(param.main.kind);
  if (!main) ctx.report?.(later(param.main.kind));
  let value = main ? main(param, meta, ctx, frame) : param.value;
  for (const e of on) {
    const r = extraKinds.get(e.kind);
    if (r?.stage === 'value' && r.value) value = r.value(value, e, meta, ctx);
  }
  // The range is hard. Keys arrive snapped to the step already; a fixed value is as it was set.
  if (meta.type === 'number' && typeof value === 'number' && meta.range) value = Math.min(meta.range[1], Math.max(meta.range[0], value));
  return value;
}

/** An object's Params at a frame, by key: those without metadata (none is known for them) as set. */
export function resolveObjectParams(params: Readonly<Record<string, Param>>, metas: Readonly<Record<string, ParamMeta>>, ctx: ResolveContext): ParamValues {
  const out: ParamValues = {};
  for (const [key, p] of Object.entries(params)) {
    const meta = metas[key];
    out[key] = (meta ? resolveParam(p, meta, ctx) : p.value) as ParamValues[string];
  }
  return out;
}

/** An object's transform at a frame. */
export function resolveTransform(t: Transform, ctx: ResolveContext): LayerTransform {
  const n = (path: string, p: Param<number>) => resolveParam(p, BUILT_IN_META[path]!, ctx) as number;
  return { x: n('transform/x', t.x), y: n('transform/y', t.y), scale: n('transform/scale', t.scale), rotation: n('transform/rotation', t.rotation), anchorX: t.anchorX, anchorY: t.anchorY };
}

// ---- The v1 view's adapters (until 1.21 moves the surfaces onto the v2 document) --------------------

const keyed = (value: ParamValue, track: Track): Param => ({ value, main: { kind: 'keys' }, keys: track.keys as Param['keys'], extras: [] });

/** paramsAt's contract on the resolver: a v1 layer's values with its keyed params read at `frame`. */
export function resolveLegacyParams(params: readonly ParamSpec[], values: ParamValues, tracks: readonly Track[], frame: number): ParamValues {
  if (tracks.length === 0) return values;
  const out: ParamValues = { ...values };
  const ctx = contextAt(frame);
  for (const t of tracks) {
    const spec = params.find(s => s.key === t.param);
    if (spec && t.keys.length) out[t.param] = resolveParam(keyed(values[t.param] ?? spec.value, t), metaFromSpec(spec), ctx) as ParamValues[string];
  }
  return out;
}

/** transformAt's contract on the resolver. */
export function resolveLegacyTransform(t: LayerTransform, tracks: readonly Track[], frame: number): LayerTransform {
  let out = t;
  const ctx = contextAt(frame);
  for (const track of tracks) {
    const meta = TRANSFORM_META[track.param as TransformKey];
    if (!meta || !track.keys.length) continue;
    const field = TRANSFORM_KEYS[track.param as TransformKey];
    const v = resolveParam(keyed(t[field], track), meta, ctx);
    if (typeof v === 'number') out = { ...out, [field]: v };
  }
  return out;
}

/** The two v1-view readers together, as the inspector takes them. */
export const LEGACY_RESOLVE = { params: resolveLegacyParams, transform: resolveLegacyTransform } as const;
