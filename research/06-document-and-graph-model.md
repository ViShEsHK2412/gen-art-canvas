# 06 — Document and Graph Model

*Research date: 2026-12-08. Evidence: `research/notes/A-documents-editors.md` (Graphite, Penpot, PixiEditor, Blender, NodeBox source), `C-node-graphs.md` (TiXL, ComfyUI, Observable, Baklava), `D-animation.md` (Theatre.js, Blender F-curves, Cavalry). Facts are cited there with file paths; this document is **design (recommendation)**.*

---

## 1. What the evidence says (summary of verified facts)

| System | Source of truth | What we learned (verified in source) |
|---|---|---|
| **Graphite** | One node graph; layers *are* "Merge" nodes (`graph_operation/utility_types.rs:64`) | The layer tree is re-derived by graph walking (`network_interface/structure.rs:58 load_structure`); a TODO in `DocumentMetadata` warns about out-of-sync snapshots. Direct path edits are stored as a `VectorModification` delta keyed by stable `PointId`/`SegmentId` inside the Path node's input (`network_interface/mutations.rs:56`). New `.gdd` format: one `RegistryDelta` type = undo step + CRDT op + recompile signal (`node-graph/rfcs/document-format.md`). |
| **Penpot** | Flat `objects: id → shape` per page, `parent-id` + ordered `:shapes` children (`types/page.cljc:45-72`) | Tiny op vocabulary (`:add-obj :mod-obj :del-obj :mov-objects`, `{:type :set :attr :val}`) in `files/changes.cljc`; the same pure `process-changes` runs client and server; undo = stored inverse change lists with transactions/groups (`workspace/undo.cljs`); remote changes reuse the local apply path. |
| **PixiEditor** | Node graph; layers are `StructureNode`s chained via `Background` input | `Change{InitializeAndValidate, Apply, ApplyTemporarily, Revert, IsMergeableWith}` command objects; `FuncInputProperty<T>` = per-pixel "field" inputs that compile to shaders. |
| **Blender GN** | Node tree per modifier | Lazy functions (`FN_lazy_function.hh`), Fields (`FN_field.hh`: deferred per-element expression DAGs evaluated by the consuming node in a `FieldContext`), anonymous attributes, zones (`BKE_node_tree_zones.hh`), simulation behaviours (`NOD_geometry_nodes_lazy_function.hh:56-128`). |
| **NodeBox** | Immutable node library | Prototype inheritance; list matching (`NodeContext.buildArgumentMaps`); undo = pointer to previous immutable library; `TYPE_STATE` ports. |
| **Theatre.js** | Sheet object prop store | Tracks bound by `(objectKey, encoded prop path)` → `trackIdByPropPath`; per-segment normalised Bézier handles (same as Lottie). |
| **Cavalry** (docs) | Layers + attribute connections | "An attribute can have several outputs but can only have one input"; keyframes count as that input. |

**Conclusion that drives this design:** Graphite and PixiEditor prove that "layers are graph nodes" makes the graph the truth but forces the layer panel to be a heuristic projection of a DAG. Penpot proves that a flat, id-addressed tree with a small op vocabulary is simple, fast and collaboration-ready. **We combine them: a Penpot-style flat scene tree is the user-facing truth; procedural content lives in graphs that scene nodes *reference*; the evaluator compiles tree + graphs into one internal DAG** (so everything is still evaluable like Graphite).

---

## 2. Model choice: scene graph vs document tree vs graph vs ECS vs hybrid

| Option | Pros | Cons | Verdict |
|---|---|---|---|
| Scene graph (retained render tree, e.g. Pixi `Container`) | Natural for rendering & hit testing | Renderer-owned; mixes runtime caches with persistent data; hard to serialise/collaborate | **Derived only** (render tree is built *from* the document) |
| Document tree (Penpot) | Matches the layer panel exactly; trivial undo/collab; Illustrator-like | Procedural relationships need a second structure | **Yes — as the user-facing structure** |
| Graph-based document (Graphite) | One truth; everything evaluable | Layer panel is a lossy projection; complexity explosion (5.5k-line handlers) | **No** as the persistence model; **yes** as the *compiled* evaluation form |
| ECS | Cache-friendly for huge counts | Poor fit for hierarchical design docs, undo and authoring UX | **No** for the document; maybe internally for particles |
| **Hybrid** (tree + referenced graphs + typed parameter drivers) | Each view gets its natural shape; one id space; one op log | Need a compiler from tree+graphs → DAG | **Recommended** |

---

## 3. Core concepts

1. **Registry** — every persistent thing (scene node, graph, graph node, track, asset, code module) lives in one flat `Record<Id, Entity>` map per kind. Nothing is addressed by array index or by path; references are ids. (Penpot `objects`, Graphite flat registry — chosen there explicitly for CRDT commutativity.)
2. **Scene tree** — `SceneNode`s with `parentId` + ordered `children`. This *is* the layer panel. Kinds: `group`, `artboard`, `vector`, `text`, `image`, `procedural`, `instance` (of a component/composition), `null`, `adjustment`.
3. **Params** — every property of every entity (a rectangle's width, a node's `count`, a shader uniform, a JS node param) is a `Param` with **one driver** (Cavalry rule): `const | keys | expr | link | graph`. The inspector, timeline, node ports and code all read/write Params. This is the single most important unification.
4. **Graphs** — `GraphDef`s (definitions) stored once; instances reference them (ComfyUI subgraph `definitions`, TiXL `Symbol` vs `Symbol.Child`, Baklava `GraphTemplate`). A procedural object references a GraphDef as its *generator*; any object may reference GraphDefs as *modifiers* (Blender modifier stack).
5. **Object references inside graphs** — a graph reads document objects through a `SceneRef` node (`{targetId, read: 'geometry'|'outline'|'glyphs'|'transform'|'bounds'|'image'|'param:<name>'}`). It is a *live* dependency, never a copy — this is what makes W1 ("text → particles") work.
6. **Edit overlays** — direct manipulation of procedural output is stored as a delta keyed by **stable element ids** (Graphite `VectorModification`), so it survives upstream changes.
7. **Ops** — every mutation is an `Op` with its inverse. The same op stream feeds undo, autosave, collaboration (later) and evaluator invalidation.
8. **Evaluated state is never persisted** (except explicit bakes/caches as content-addressed resources).

```mermaid
erDiagram
  PROJECT ||--o{ COMPOSITION : contains
  PROJECT ||--o{ ASSET : owns
  PROJECT ||--o{ CODEMODULE : owns
  PROJECT ||--o{ GRAPHDEF : owns
  COMPOSITION ||--|| SCENENODE : "root"
  SCENENODE ||--o{ SCENENODE : children
  SCENENODE ||--o{ PARAM : "props"
  SCENENODE }o--o| GRAPHDEF : "generator / modifiers"
  GRAPHDEF ||--o{ GRAPHNODE : nodes
  GRAPHDEF ||--o{ EDGE : edges
  GRAPHNODE ||--o{ PARAM : "params"
  GRAPHNODE }o--o| CODEMODULE : "implementation (JS/GLSL)"
  GRAPHNODE }o--o| SCENENODE : "SceneRef reads"
  PARAM }o--o| TRACK : "driver=keys"
  PARAM }o--o| EXPRESSION : "driver=expr"
  COMPOSITION ||--o{ TRACK : "timeline"
  TRACK ||--o{ KEYFRAME : keys
```

---

## 4. TypeScript interfaces (proposed)

```ts
// ───────────────────────── identity & primitives ─────────────────────────
type Id = string & { __brand: 'Id' };         // ULID/nanoid; never reused
type Hash = string;                          // content hash (blake3/xxhash) of resources
type Vec2 = readonly [number, number];
type Mat2D = readonly [a: number, b: number, c: number, d: number, e: number, f: number];
type Color = { space: 'srgb' | 'display-p3' | 'oklch'; c: readonly [number, number, number]; a: number };

/** Time is stored as integer ticks to avoid float drift (RaveAnima modulo-drift lesson, D-animation §C). */
type Ticks = number;                         // e.g. 1 tick = 1/ (fps * 1000)  — rational-friendly
const TICKS_PER_SECOND = 705_600_000;        // divisible by 24, 25, 30, 48, 50, 60, 120, 44100, 48000 (flicks-like)

// ───────────────────────── project & document ─────────────────────────
interface Project {
  formatVersion: number;                     // migrations run on raw JSON before hydration
  id: Id; name: string;
  settings: ProjectSettings;
  compositions: Record<Id, Composition>;     // artboards + timed comps (nested comps = Lottie precomps)
  nodes: Record<Id, SceneNode>;              // flat registry of ALL scene nodes, every comp
  graphs: Record<Id, GraphDef>;              // procedural graph definitions (shared, instanced)
  codeModules: Record<Id, CodeModule>;       // JS/TS + GLSL/WGSL sources (content-addressed versions)
  tracks: Record<Id, Track>;
  expressions: Record<Id, Expression>;
  assets: Record<Id, Asset>;                 // images, fonts, audio, data, bakes (bytes stored by hash)
  palettes?: Record<Id, Palette>;
  dependencies: Record<string, PinnedDependency>;   // ESM imports used by code modules (url + SRI)
  meta: { createdAt: string; modifiedAt: string; appVersion: string };
}

interface ProjectSettings {
  defaultFps: number; colorSpace: 'srgb' | 'display-p3'; seed: number;
  units: 'px' | 'mm' | 'pt'; dpi: number;
}

interface Composition {
  id: Id; name: string;
  kind: 'artboard' | 'composition';          // artboard = static page; composition = timed
  size: Vec2; background?: Param<Color>;
  rootNodeId: Id;                            // a 'group' SceneNode
  fps: number; duration: Ticks; workArea?: [Ticks, Ticks];
  markers: Marker[];
  trackIds: Id[];                            // tracks owned by this comp's timeline
}

// ───────────────────────── parameters (the unifying concept) ─────────────────────────
type ValueType =
  | 'number' | 'int' | 'bool' | 'string' | 'enum' | 'vec2' | 'color' | 'angle'
  | 'transform' | 'path' | 'gradient' | 'curve' | 'asset' | 'seed'
  | 'geometry' | 'image' | 'field' | 'list';            // last ones only on graph ports

interface ParamSchema<T = unknown> {          // declared by object kinds, node defs, JS `params`, ISF INPUTS
  key: string; type: ValueType; default: T;
  label?: string; min?: number; max?: number; step?: number; unit?: string;
  options?: readonly string[];               // enum
  animatable?: boolean;                      // default true for scalar/vec/color
  exposeAsPort?: boolean;                    // Graphite NodeInput::Value{exposed}
  ui?: { widget?: string; curve?: 'linear' | 'log'; space?: 'canvas' | 'local' };
}

/** One driver per param (Cavalry rule, Synfig ValueNodes precedent). Rest value always kept. */
type Driver =
  | { kind: 'const' }
  | { kind: 'keys'; trackId: Id }
  | { kind: 'expr'; expressionId: Id }                       // may read its own `value` (base keys)
  | { kind: 'link'; from: ParamPath; map?: { curveTrackId?: Id; scale?: number; offset?: number } }
  | { kind: 'graph'; graphInstance: InstancePath; output: string }    // driven by graph output
  | { kind: 'live'; source: string; recordedTrackId?: Id; fallback?: unknown };   // pointer.x, audio.fft[12], midi.cc[7], pose.* (doc 13 §6); export replays the recorded track

interface Param<T = unknown> {
  value: T;                                  // authored "rest" value (never overwritten by evaluation)
  driver: Driver;
}

/** Stable address used by tracks, links, expressions, undo ops and the inspector. */
type ParamPath = `${'node' | 'gnode' | 'comp'}:${string}/${string}`;   // e.g. "node:01H.../transform.rotation", "gnode:01H.../params.count"

// ───────────────────────── scene nodes (the layer panel) ─────────────────────────
interface SceneNodeBase {
  id: Id; kind: SceneNodeKind; name: string;
  parentId: Id | null; children: Id[];       // ordered, top-most last (or first; pick one convention)
  visible: boolean; locked: boolean;
  transform: TransformParams;                // each component is a Param → animatable/linkable
  opacity: Param<number>;
  blendMode: Param<BlendMode>;
  mask?: { sourceId: Id; mode: 'alpha' | 'luma' | 'clip'; invert: boolean };
  effects: EffectInstance[];                 // ordered stack (each effect = graph node def instance)
  modifiers: GraphInstanceRef[];             // procedural modifiers applied to this node's output
  exportHints?: { svg?: 'native' | 'outline' | 'rasterize'; lottie?: 'native' | 'bake' | 'raster' };
  userData?: Record<string, unknown>;
}
type SceneNodeKind = 'group' | 'vector' | 'text' | 'image' | 'procedural' | 'sketch' | 'instance' | 'null' | 'adjustment';
// 'sketch' = Universal Sketch Host layer (persistent raster canvas, real p5 or any 2D library, our p5-style API).
// Its full interface `SketchLayer` is defined in 13-creative-coding-parity.md §3.1.

interface TransformParams {
  position: Param<Vec2>; rotation: Param<number>; scale: Param<Vec2>;
  skew: Param<Vec2>; anchor: Param<Vec2>;
}

interface VectorShape extends SceneNodeBase {
  kind: 'vector';
  geometry:
    | { type: 'rect'; size: Param<Vec2>; cornerRadius: Param<number> }
    | { type: 'ellipse'; size: Param<Vec2> }
    | { type: 'polygon' | 'star'; points: Param<number>; radii: Param<Vec2> }
    | { type: 'path'; path: Param<PathData> };          // PathData keyframable (shape morph)
  fills: Paint[]; strokes: Stroke[];
  fillRule: 'nonzero' | 'evenodd';
}

interface PathData {                         // stored compactly; ids make overlays stable
  subpaths: { closed: boolean; points: PathPoint[] }[];
}
interface PathPoint { id: Id; p: Vec2; in?: Vec2; out?: Vec2; corner?: 'smooth' | 'symmetric' | 'corner' }

interface TextObject extends SceneNodeBase {
  kind: 'text';
  content: Param<string>;
  style: { fontAssetId: Param<Id>; size: Param<number>; tracking: Param<number>; leading: Param<number>;
           variations: Record<string, Param<number>>;     // variable-font axes: wght, wdth, slnt, opsz…
           features: Record<string, boolean>; fill: Paint; stroke?: Stroke };
  layout: { mode: 'point' | 'box' | 'onPath'; box?: Param<Vec2>; pathRefId?: Id; align: 'start' | 'center' | 'end' | 'justify'; direction?: 'auto' | 'ltr' | 'rtl' };
  /** Derived (never persisted): shaped glyph runs + outlines, produced by the text service (HarfBuzz). */
}

interface ImageObject extends SceneNodeBase {
  kind: 'image';
  assetId: Param<Id>; size: Param<Vec2>;
  fit: 'fill' | 'contain' | 'cover' | 'none'; sampling: 'linear' | 'nearest';
}

/** A layer whose content is produced by a graph. Selectable/movable like any layer. */
interface ProceduralObject extends SceneNodeBase {
  kind: 'procedural';
  generator: GraphInstanceRef;               // which GraphDef + per-instance param overrides
  outputPort: string;                        // which graph output is "the artwork" (default 'out')
  exposedParams: string[];                   // keys of generator inputs shown in this layer's inspector
  editOverlay?: EditOverlay;                 // user tweaks on generated elements (stable ids)
  presentation: 'single' | 'expandable';     // expandable = layer panel shows virtual children read-only
  bakeState?: { bakedAt: string; assetId: Id; mode: 'frozen' | 'cached' };  // optional freeze
}

interface GraphInstanceRef {
  graphId: Id;
  overrides: Record<string, Param>;          // per-instance values for the def's exposed inputs
  seed?: number;
}

/** Graphite VectorModification idea: deltas keyed by generated element ids survive upstream edits. */
interface EditOverlay {
  elements: Record<string /* stable element id */, {
    transform?: Mat2D; hidden?: boolean; style?: Partial<{ fill: Paint; stroke: Stroke; opacity: number }>;
    pointMoves?: Record<Id, Vec2>;           // for generated paths
  }>;
  orphanPolicy: 'keep' | 'drop';             // what to do when an id disappears upstream
}

// ───────────────────────── graphs ─────────────────────────
interface GraphDef {
  id: Id; name: string; version: number;
  nodes: Record<Id, GraphNode>;
  edges: Record<Id, Edge>;
  inputs: PortDecl[];                        // group interface (exposed params / sockets)
  outputs: PortDecl[];
  zones?: Zone[];                            // repeat / forEach / simulation (Blender zones)
  ui?: { frames?: { id: Id; title: string; rect: [number, number, number, number]; color?: string }[] };
  library?: { publishedAs?: string; description?: string; icon?: string };
}

interface GraphNode {
  id: Id;
  type: NodeTypeRef;                         // built-in, group (another GraphDef), JS module, shader module
  params: Record<string, Param>;             // unconnected inputs live here (Graphite inline constants)
  dynamicPorts?: { inputs?: PortDecl[]; outputs?: PortDecl[] };   // e.g. JS node declared ports
  position: Vec2;                            // node-editor layout
  bypass?: boolean; frozen?: boolean;        // Houdini lock / Comfy bypass
  label?: string; color?: string;
}

type NodeTypeRef =
  | { kind: 'builtin'; type: string; version: number }          // e.g. "geo.scatterAlongPath"@2
  | { kind: 'group'; graphId: Id }                             // nested graph (def stored once)
  | { kind: 'code'; moduleId: Id; version: Hash }              // user JS/TS node, pinned
  | { kind: 'shader'; moduleId: Id; version: Hash }            // ISF-style GLSL node
  | { kind: 'sceneRef'; targetId: Id; read: SceneReadKind }    // live reference to a document object
  | { kind: 'zoneIn' | 'zoneOut'; zoneId: Id };

type SceneReadKind = 'geometry' | 'outline' | 'glyphs' | 'transform' | 'bounds' | 'image' | `param:${string}`;

interface PortDecl {
  key: string; type: ValueType; label?: string;
  range?: 'value' | 'list' | 'field';        // NodeBox list matching vs Blender fields
  multi?: boolean;                           // accepts many edges
  optional?: boolean; default?: unknown;
}

interface Edge {
  id: Id;
  from: { node: Id; port: string };
  to: { node: Id; port: string };
  conversion?: string;                        // shown as an edge badge (Baklava transferData)
}

interface Zone {
  id: Id; kind: 'repeat' | 'forEach' | 'simulation';
  inputNode: Id; outputNode: Id;
  state: PortDecl[];                          // values carried across iterations / frames
  simulation?: { startFrame: number; stepsPerFrame: number; cachePolicy: 'all' | 'checkpoint' | 'none'; seed: number };
}

// ───────────────────────── animation ─────────────────────────
interface Track {
  id: Id; target: ParamPath; valueType: ValueType;
  keys: Keyframe[];                           // sorted by t; ids stable for selection/undo
  pre: Extrapolation; post: Extrapolation;
  modifiers?: CurveModifier[];                // noise, stepped, cycles (Blender FModifier analogue)
  muted?: boolean; locked?: boolean;
}
type Extrapolation = 'hold' | 'linear' | 'cycle' | 'cycleOffset' | 'pingpong';

interface Keyframe {
  id: Id; t: Ticks; value: unknown;
  interp: 'bezier' | 'linear' | 'hold';
  /** Normalised per-segment easing handles (Theatre/Lottie/CSS model) → 1:1 Lottie export. */
  easeOut: Vec2; easeIn: Vec2;
  tangentMode?: 'auto' | 'aligned' | 'free' | 'flat';       // editor convenience for scalar graph view
  spatialIn?: Vec2; spatialOut?: Vec2;                       // motion-path tangents for position
}

type CurveModifier =
  | { kind: 'noise'; amplitude: number; frequency: number; seed: number; octaves?: number }
  | { kind: 'stepped'; step: Ticks }
  | { kind: 'cycles' };

interface Expression {
  id: Id; target: ParamPath;
  language: 'expr' | 'js';                     // tier 1 safe subset vs tier 2 sandboxed JS
  source: string;
  bindings: Record<string, ParamPath>;         // declared dependencies (Friction PropertyBindingMap)
}

// ───────────────────────── code ─────────────────────────
interface CodeModule {
  id: Id; name: string;
  language: 'ts' | 'js' | 'glsl' | 'wgsl';
  role: 'node' | 'expressionLib' | 'library' | 'shader';
  source: string;                              // current text (edited)
  versions: Record<Hash, { source: string; compiledAt?: string }>;   // content-addressed history; nodes pin a Hash
  /** Extracted after load in the sandbox (not authored): */
  manifest?: {
    paramSchema: ParamSchema[]; inputs: PortDecl[]; outputs: PortDecl[];
    timeDependent: boolean; stateful: boolean; pure: boolean;
    imports: string[];                         // keys into Project.dependencies
  };
}

interface PinnedDependency { specifier: string; url: string; integrity: string; license?: string }

// ───────────────────────── assets ─────────────────────────
interface Asset {
  id: Id; kind: 'image' | 'font' | 'audio' | 'data' | 'bake' | 'svg';
  name: string; hash: Hash; byteLength: number; mime: string;
  font?: { family: string; style: string; axes?: { tag: string; min: number; max: number; default: number }[]; fsType?: number; licenseName?: string };
  image?: { width: number; height: number; colorSpace: string };
  source?: { kind: 'upload' | 'url' | 'generated'; url?: string };
}

// ───────────────────────── paint ─────────────────────────
type Paint =
  | { type: 'solid'; color: Param<Color>; opacity?: Param<number> }
  | { type: 'linear' | 'radial' | 'conic'; stops: Param<GradientStop[]>; from: Param<Vec2>; to: Param<Vec2> }
  | { type: 'image'; assetId: Id; mode: 'fill' | 'tile' }
  | { type: 'graph'; graph: GraphInstanceRef };          // procedural fill (shader/pattern)
interface GradientStop { offset: number; color: Color }
interface Stroke { paint: Paint; width: Param<number>; join: 'miter' | 'round' | 'bevel'; cap: 'butt' | 'round' | 'square'; miterLimit: number; dash?: Param<number[]>; align: 'center' | 'inside' | 'outside'; profileTrackId?: Id }
type BlendMode = 'normal' | 'multiply' | 'screen' | 'overlay' | 'darken' | 'lighten' | 'color-dodge' | 'color-burn' | 'hard-light' | 'soft-light' | 'difference' | 'exclusion' | 'hue' | 'saturation' | 'color' | 'luminosity' | 'add';
interface EffectInstance { id: Id; node: GraphNode; enabled: boolean }
interface Marker { id: Id; t: Ticks; label: string }
interface Palette { id: Id; name: string; colors: Color[] }
type InstancePath = string;                   // "root/graphA#node7/group#3/node2" — runtime identity
```

---

## 5. Relationships and key behaviours

### 5.1 How procedural objects appear in the layer panel
- A `ProceduralObject` is **one row**, with a "procedural" badge and the graph icon; it can be selected, moved, rotated, renamed, grouped, masked, hidden and animated exactly like a vector layer (its `transform`, `opacity`, `blendMode` are ordinary Params applied *after* the generator).
- `presentation: 'expandable'` shows **virtual read-only children** (generated groups/instances, by stable element id) so the user can select a generated element and apply an override → written to `editOverlay` (Graphite pattern).
- Double-click → opens its graph in the node editor (breadcrumb: Composition › Layer › Graph).
- **"Bake to editable"** creates real `VectorShape`/`group` nodes from the current evaluated output (one-way; the original is optionally kept hidden). This is the only way generated geometry becomes ordinary editable objects — and it is explicit.

### 5.2 How traditional objects become graph inputs
- Drag a layer into the graph, or right-click → "Use as procedural input" → creates a `sceneRef` node (`{targetId, read}`), never a copy. The evaluator subscribes to that node's params/geometry; editing the text re-evaluates the graph.
- Optionally the source layer's `visible` is turned off ("used as source" badge), like Cavalry/AE track mattes.
- Cycles (a procedural object reading itself, or A reads B reads A) are rejected at connect time by the same DFS cycle check used for edges.

### 5.3 How code-created objects become editable objects
- A JS node outputs **data** (geometry/display list in the shared geometry type, §6) — never draws imperatively to a canvas. Hence its output *is* scene-compatible content.
- Three levels: (1) displayed through a `ProceduralObject` (live); (2) per-element overrides via `editOverlay`; (3) "Bake to editable" (static vectors).

### 5.4 Graph instances and nesting
- `GraphDef` stored once; `NodeTypeRef{kind:'group', graphId}` instances it; per-instance overrides live in the instance node's `params`. A def with a single instance is a "local group". Runtime identity is the **instance path** so caches/sim state are per instance (C-node-graphs §13).
- Exposed params = `GraphDef.inputs` with `range:'value'`; they appear on the group node and — for generators — in the layer inspector (`exposedParams`).

### 5.5 Change propagation
```
Op applied to registry ─┬─► UI stores (signals) — layer panel, inspector, graph view re-render the changed ids
                        ├─► Evaluator: invalidate(entity ids) → version bump (TiXL-style) → frame pull
                        ├─► History: push inverse (grouped by interaction)
                        └─► Persistence: append to op log (autosave) ; later: broadcast to peers
```

---

## 6. Geometry data model (what flows on graph wires)

Following Blender and current Graphite (`List<T>` + attributes, `ATTR_ID`), geometry is **attribute-based, struct-of-arrays**, transferable to workers with zero copy (E-code-runtime §2.4):

```ts
interface Geometry2D {
  kind: 'geometry';
  points: { count: number; position: Float32Array /* xy */; id: Uint32Array; attrs: Record<string, AttrArray> };
  segments?: { count: number; from: Uint32Array; to: Uint32Array; handles?: Float32Array /* cubic ctrl pts, NaN = line */ };
  paths:  { count: number; segmentStart: Uint32Array; segmentCount: Uint32Array; closed: Uint8Array; attrs: Record<string, AttrArray> };
  instances?: { count: number; transform: Float32Array /* 6 per */; source: Uint32Array; id: Uint32Array; attrs: Record<string, AttrArray> };
  style?: { fill?: AttrRef | Paint; stroke?: AttrRef | Stroke; opacity?: AttrRef };
}
type AttrArray = Float32Array | Uint32Array | Uint8Array;
type AttrRef = { attr: string };
```
- **Domains**: `point`, `segment`, `path`, `instance` (plus `pixel` for images).
- **Stable ids** on points/paths/instances = hash(generator node id, local index, seed) → edit overlays + Lottie/animation continuity.
- **Fields** (Blender): a port with `range:'field'` carries an expression DAG (`{input:'position'|'index'|'attr:x'} | {op, inputs} | {const}`) evaluated by the consuming node over its chosen domain; JS "field functions" `(el) => value` are vectorised by the engine. NodeBox list-matching is the simpler default for `range:'value'` ports.
- **Images**: `{kind:'image', width, height, texture?: GPUTextureHandle, bitmap?: ImageBitmap, colorSpace}` — GPU-resident when possible.

---

## 7. Undo / redo, copy / paste, serialisation, collaboration

### 7.1 Op vocabulary
```ts
type Op =
  | { op: 'add'; kind: EntityKind; entity: unknown; parentId?: Id; index?: number }
  | { op: 'remove'; kind: EntityKind; id: Id; snapshot: unknown }          // snapshot = inverse data
  | { op: 'set'; path: ParamPath | EntityFieldPath; value: unknown; prior: unknown }
  | { op: 'move'; id: Id; parentId: Id; index: number; prior: { parentId: Id; index: number } }
  | { op: 'patchPath'; nodeId: Id; patch: PathPatch; inverse: PathPatch }  // fine-grained path edits
  | { op: 'setKeys'; trackId: Id; upserts: Keyframe[]; removes: Id[]; prior: Keyframe[] };
interface Transaction { id: Id; label: string; ops: Op[]; author?: string; ts: number; mergeKey?: string }
```
- **Undo** = apply inverses (Penpot inverse-change lists / Graphite `Prior`s); **interactions** (a drag) are one transaction, coalesced by `mergeKey` (NodeBox/PixiEditor `IsMergeableWith`); live drags use `applyTemporarily` (not recorded) and commit once on pointer-up.
- Undo is a *forward* op stream (it composes with collaboration).
- Store with **immutable structural sharing** (e.g. Immer or a persistent map) so snapshots for caches/history are cheap (NodeBox lesson).

### 7.2 Copy/paste
- Copy = closure of selected entity ids + all referenced entities (graphs, code module versions, tracks targeting them, assets by hash) → JSON on clipboard (`application/x-genart+json`) + SVG/PNG fallbacks.
- Paste = id remapping table; references inside params/edges/tracks rewritten; GraphDefs deduplicated by content hash (ComfyUI `subgraphDeduplication.ts` idea).

### 7.3 Serialisation
- **Project file** (`.gac` = zip): `manifest.json` (formatVersion, app version), `project.json` (registry, without bulky binaries), `resources/<hash>` (images, fonts, bakes, large path data), `history.jsonl` (optional), `thumbnails/`. Same layout as Graphite `.gdd` (folder/zip + content-hashed resources) and Penpot binary path data.
- **Migrations** are functions on raw JSON keyed by formatVersion — never deserialize into old TS classes (Graphite RFC rationale vs its 6.7k-line legacy migration file).
- Validation with a runtime schema (zod/valibot — Penpot uses malli) on load and on every collaborative op.

### 7.4 Collaboration (future, not v1)
- Ops are already per-field and id-addressed → Penpot-style server revision ordering first; Yjs/Automerge or Lamport-LWW per field later. Do not let any op contain array indices other than `children` ordering (use fractional indices if CRDT).

---

## 8. Why this model satisfies the W1 workflow

| Step | Model element |
|---|---|
| Text created in editor | `TextObject` in registry |
| Text used as particle source | `GraphNode{type:{kind:'sceneRef', targetId:text.id, read:'outline'}}` — live |
| Particle generator | `ProceduralObject.generator → GraphDef` with simulation `Zone` |
| JS changes behaviour | `GraphNode{type:{kind:'code', moduleId, version}}`; manifest provides params |
| Exposed params count/speed/spread/strength | `GraphDef.inputs` + `ProceduralObject.exposedParams` |
| Animate params | `Param.driver = {kind:'keys', trackId}`; track target = `ParamPath` of the override |
| Move result on artboard | `ProceduralObject.transform.position` (plain Param) |
| Edit text later | op `set content` → invalidates sceneRef → graph → sim cache from start frame |
| Export | evaluator is a pure function of (project, time) + sim cache → frames / source export |
