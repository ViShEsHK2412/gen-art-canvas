// The zod schema of Document v2: what a file or a pasted document must be before the app uses it.
// It mirrors types.ts; the type checks at the bottom keep the two in step.
// Limits: strings ≤ 1 MB, names ≤ 120 characters, ≤ 200,000 objects, ≤ 3 extras per Param, finite
// numbers only (zod rejects NaN and ±Infinity). Unknown fields are dropped.
import { z } from 'zod/mini';
import type { DocumentV2, Param, ParamValue } from './types';

export const MAX_STRING = 1_000_000;
export const MAX_NAME = 120;
export const MAX_OBJECTS = 200_000;
export const MAX_EXTRAS = 3;

const text = z.string().check(z.maxLength(MAX_STRING));
const name = z.string().check(z.maxLength(MAX_NAME));
/** Ids join into Param paths with `/`, so they cannot contain one. */
const id = z.string().check(z.minLength(1), z.maxLength(MAX_NAME), z.regex(/^[^/]+$/));
const num = z.number();
const vec2 = z.tuple([num, num]);
const list = <T extends z.ZodMiniType>(item: T, max = MAX_OBJECTS) => z.array(item).check(z.maxLength(max));
/** Items found by id inside one object (Param paths enter lists by id), so no two may share one. */
const uniqueIds = <T extends z.ZodMiniType<{ id: string }[]>>(schema: T) =>
  schema.check(z.refine(items => new Set(items.map(i => i.id)).size === items.length, { message: 'Two entries share an id.' }));
const blend = z.enum(['normal', 'add', 'screen', 'multiply', 'overlay', 'difference', 'lighten', 'darken', 'color-dodge', 'color-burn', 'hard-light', 'soft-light', 'exclusion']);

const palette = z.object({
  id: name,
  name,
  background: text,
  ink: text,
  accents: list(text, 1000),
  weights: list(num, 1000),
  source: z.enum(['chromotome', 'wada', 'riso', 'gac']),
  licence: text,
});
const paramValue = z.union([num, z.boolean(), text, vec2, palette]);

// ---- Params ---------------------------------------------------------------------------------------

const controller = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('fixed') }),
  z.object({ kind: z.literal('keys') }),
  z.object({
    kind: z.literal('link'),
    from: text,
    map: z.optional(z.object({ in: vec2, out: vec2 })),
    fallback: z.optional(num),
  }),
  z.object({ kind: z.literal('behaviour'), type: name, settings: z.record(name, paramValue) }),
  z.object({ kind: z.literal('formula'), source: text }),
  z.object({ kind: z.literal('code'), source: text }),
]);

const extra = z.object({
  id,
  kind: z.enum(['noise', 'loop', 'steps', 'limit']),
  on: z.boolean(),
  settings: z.record(name, paramValue),
});

const ease = z.enum(['linear', 'smooth', 'hold']);

function param<V extends z.ZodMiniType>(value: V) {
  return z.object({
    value,
    main: controller,
    // Key ids are never part of a Param path, and v1 never checked them: any text.
    keys: z.optional(list(z.object({ id: text, frame: z.number().check(z.int(), z.nonnegative()), value, ease }))),
    extras: list(extra, MAX_EXTRAS),
  });
}
const anyParam = param(paramValue);
const numParam = param(num);
/** Param keys are part of Param paths (`o1/params/<key>`), so they follow the id rule. */
const params = z.record(id, anyParam);

// ---- Objects --------------------------------------------------------------------------------------

const transform = z.object({
  x: numParam,
  y: numParam,
  scale: numParam,
  rotation: numParam,
  scaleX: numParam,
  scaleY: numParam,
  anchorX: num,
  anchorY: num,
});

const modifier = z.object({
  id,
  kind: name,
  on: z.boolean(),
  params,
  inputs: z.record(name, z.nullable(z.object({ ref: id }))),
});

const base = {
  id,
  name,
  visible: z.boolean(),
  computed: z.boolean(),
  locked: z.boolean(),
  opacity: numParam,
  blend,
  transform,
  mask: z.enum(['off', 'mask', 'inverted']),
  seed: z.number().check(z.int(), z.nonnegative()),
  modifiers: uniqueIds(list(modifier, 1000)),
  ui: z.optional(z.object({ collapsed: z.optional(z.boolean()) })),
};

const libraries = list(name, 100);

// The node graph (src/nodes/nodes.d.ts), structured.
const portType = z.enum(['shapes', 'points', 'number', 'text', 'select', 'color', 'bool']);
const shape = z.object({
  path: list(vec2),
  closed: z.boolean(),
  style: z.optional(z.object({ stroke: z.nullable(text), fill: z.nullable(text), width: num })),
});
const inputDef = z.object({
  key: name,
  type: portType,
  value: z.union([num, text, z.boolean(), list(shape), list(vec2)]),
  label: z.optional(name),
  min: z.optional(num),
  max: z.optional(num),
  step: z.optional(num),
  options: z.optional(list(text, 1000)),
});
const graph = z.object({
  nodes: list(
    z.object({
      id: name,
      type: name,
      x: num,
      y: num,
      values: z.record(name, z.union([num, text, z.boolean()])),
      group: z.optional(name),
      label: z.optional(name),
      code: z.optional(text),
      runnable: z.optional(text),
      ports: z.optional(z.object({ inputs: list(inputDef, 1000), outputs: list(z.object({ key: name, type: portType }), 1000) })),
      bypass: z.optional(z.boolean()),
      preview: z.optional(z.boolean()),
    }),
    10_000,
  ),
  edges: list(z.object({ id: name, from: name, fromPort: name, to: name, toPort: name }), 100_000),
  exposed: z.optional(list(z.object({ key: name, node: name, input: name, label: z.optional(name) }), 1000)),
});

const pathPoint = z.object({
  id: z.number().check(z.int(), z.nonnegative()),
  x: num,
  y: num,
  in: z.nullable(vec2),
  out: z.nullable(vec2),
  mode: z.enum(['corner', 'smooth', 'symmetric', 'auto']),
});
const pathData = z.object({
  id,
  closed: z.boolean(),
  nextId: z.number().check(z.int(), z.nonnegative()),
  chunks: list(list(pathPoint, 256)),
});

const paint = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('solid'), color: param(text) }),
  z.object({
    kind: z.enum(['linear', 'radial', 'conic']),
    stops: list(z.object({ offset: num, color: text }), 1000),
    from: vec2,
    to: vec2,
    spread: z.enum(['pad', 'repeat', 'reflect']),
    space: z.enum(['srgb', 'oklab']),
    // A radial's height over its width (2.15); files from before have none.
    aspect: z._default(num, 1),
  }),
]);
const itemBase = {
  id,
  on: z.boolean(),
  paint,
  opacity: numParam,
  blend,
  clip: z.enum(['none', 'inside', 'outside']),
  feather: numParam,
  offset: z.object({ x: numParam, y: numParam }),
};
const styleItem = z.discriminatedUnion('type', [
  z.object({ ...itemBase, type: z.literal('fill') }),
  z.object({
    ...itemBase,
    type: z.literal('stroke'),
    width: numParam,
    cap: z.enum(['butt', 'round', 'square']),
    join: z.enum(['miter', 'round', 'bevel']),
    miterLimit: num,
    dash: z.nullable(z.object({ array: list(num, 1000), offset: numParam, alignToCorners: z.boolean() })),
    profile: z.nullable(list(z.object({ t: num, left: num, right: num }), 10_000)),
    align: z.enum(['center', 'inside', 'outside']),
    paintAlong: z.boolean(),
  }),
]);
const styleStack = z.object({
  items: uniqueIds(list(styleItem, 1000)),
  fillRule: z.enum(['nonzero', 'evenodd']),
  opacity: numParam,
  blend,
  effects: z.tuple([]),
});

const docObject = z.discriminatedUnion('kind', [
  z.object({
    ...base,
    kind: z.literal('sketch'),
    runtime: z.enum(['p5', 'canvas', 'pixi']),
    p5: z.enum(['1', '2', 'q5']),
    libraries,
    code: text,
    params,
  }),
  z.object({ ...base, kind: z.literal('generator'), graph, noise: z.union([z.literal(1), z.literal(2)]), libraries, params }),
  z.object({
    ...base,
    kind: z.literal('shape'),
    // 2.13 adds the live kinds; files from before hold only paths, so need no upgrade.
    source: z.discriminatedUnion('kind', [
      z.object({ kind: z.literal('path'), paths: uniqueIds(list(pathData, 10_000)) }),
      z.object({ kind: z.enum(['rect', 'ellipse', 'polygon', 'star']), params }),
    ]),
    style: styleStack,
  }),
  z.object({ ...base, kind: z.literal('group'), children: list(id), isolate: z.boolean() }),
]);

// ---- The document ---------------------------------------------------------------------------------

/** Counted before the entries are parsed, so an oversized document is refused without the work. */
const objects = z.pipe(
  z.custom<Record<string, unknown>>(v => typeof v === 'object' && v !== null && !Array.isArray(v) && Object.keys(v).length <= MAX_OBJECTS, {
    message: `A document holds at most ${MAX_OBJECTS.toLocaleString('en')} objects.`,
  }),
  z.record(id, docObject),
);

export const documentSchema = z
  .object({
    format: z.literal('gen-art-canvas'),
    version: z.literal(2),
    name,
    artboard: z.union([z.literal('auto'), z.object({ width: z.number().check(z.positive()), height: z.number().check(z.positive()) })]),
    duration: z.number().check(z.int(), z.positive()),
    loop: z.boolean(),
    root: list(id),
    objects,
    assets: z.record(z.string().check(z.regex(/^[0-9a-f]{64}$/)), z.object({ hash: z.string(), name, mime: name, bytes: z.number().check(z.int(), z.nonnegative()) })),
    markers: z.array(z.never()),
    // 2.12: files from before have neither, and open with none.
    guides: z._default(list(z.object({ id, axis: z.enum(['x', 'y']), at: num }), 10_000), []),
    layoutGrid: z._default(
      z.nullable(
        z.object({
          columns: z.number().check(z.int(), z.nonnegative(), z.maximum(1000)),
          rows: z.number().check(z.int(), z.nonnegative(), z.maximum(1000)),
          margin: z.number().check(z.nonnegative()),
          gutter: z.number().check(z.nonnegative()),
          thirds: z.boolean(),
          centre: z.boolean(),
        }),
      ),
      null,
    ),
  })
  .check(
    z.superRefine((doc, ctx) => {
      for (const problem of treeProblems(doc)) ctx.issues.push({ code: 'custom', message: problem, input: doc });
    }),
  );

/**
 * What is wrong with the object tree: each object filed under its own id, and reached exactly once
 * from `root` through group children (so no dangling ids, no object in two places, no cycles).
 */
export function treeProblems(doc: Pick<DocumentV2, 'root' | 'objects'>): string[] {
  const problems: string[] = [];
  for (const [key, o] of Object.entries(doc.objects)) if (o.id !== key) problems.push(`Object ${key} says its id is ${o.id}.`);
  const seen = new Set<string>();
  const visit = (ids: string[], where: string) => {
    for (const childId of ids) {
      const o = Object.hasOwn(doc.objects, childId) ? doc.objects[childId] : undefined;
      if (!o) problems.push(`${where} lists ${childId}, which is not in the document.`);
      else if (seen.has(childId)) problems.push(`${childId} appears more than once in the tree.`);
      else {
        seen.add(childId);
        if (o.kind === 'group') visit(o.children, `Group ${childId}`);
      }
    }
  };
  visit(doc.root, 'The top level');
  for (const key of Object.keys(doc.objects)) if (!seen.has(key)) problems.push(`${key} is not in the tree.`);
  return problems;
}

export type ParsedDocument = z.infer<typeof documentSchema>;

/** Parses unknown input as a v2 document: the document, or the problems with their paths. */
export function parseDocument(input: unknown): { ok: true; doc: DocumentV2 } | { ok: false; problems: string[] } {
  const r = documentSchema.safeParse(input);
  if (r.success) return { ok: true, doc: r.data };
  return { ok: false, problems: r.error.issues.map(i => (i.path.length ? `${i.path.join('.')}: ${i.message}` : i.message)) };
}

// The schema and the types must describe the same thing, both ways.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const sameDocument: Same<ParsedDocument, DocumentV2> = true;
const sameParam: Same<z.infer<typeof anyParam>, Param<ParamValue>> = true;
void sameDocument;
void sameParam;
