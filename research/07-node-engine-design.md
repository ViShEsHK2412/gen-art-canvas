# 07 — Node Engine Design

*Research date: 2026-12-08. Evidence: `research/notes/C-node-graphs.md` (xyflow, Rete v2 + `retejs/engine`, LiteGraph + Comfy fork, BaklavaJS, Flume, NodePainter, cables.gl, TiXL, ComfyUI executor, Observable runtime, alien-signals) and `A-documents-editors.md` (Graphite executor, Blender lazy functions/fields/zones, NodeBox). Sections marked **Design** are recommendations.*

> **Rule zero:** the *node editor UI* and the *graph runtime* are separate systems. The UI edits the document; the runtime reads the document. Neither knows the other's internals.

---

## 1. Verified facts about existing engines

| Engine | Execution model | Caching / invalidation | Verified detail | Reuse? |
|---|---|---|---|---|
| Rete v2 `retejs/engine` (MIT) | Dataflow pull (`Dataflow.fetch` → `fetchInputs`) + separate ControlFlow | Manual: app must call `engine.reset(id)`; caches in-flight promise (de-dups diamonds); reset walks *successors* | No cycle guard; `fetchInputs` scans all connections per node (O(E)); every input is an array | No — ideas only (promise de-dup) |
| BaklavaJS v2 (MIT) | Topological order, run whole graph | **None** — re-runs everything on change | Snapshots unconnected inputs before async run; `containsCycle` rejects cyclic connections; one-hop typed conversions via `transferData` hook; `GraphTemplate` → node type | No — patterns only |
| LiteGraph (jagenjo, MIT, last commit 2024-01-08) | Tick-everything (`runStep` iterates all nodes every step) | None | Data stored on links (`link.data`) | No |
| Comfy litegraph (in GPL-3.0 ComfyUI_frontend; subdir MIT) | Execution moved to Python backend | — | Subgraph definitions stored once at root; instances reference ids; widget promotion = exposed params | Study only |
| cables.gl (MIT per package.json; no root LICENSE found) | Values push eagerly; triggers drive frames | Equality cutoff for primitives only | Per-port crash isolation (`crashed = true`, no-op afterwards) | Ideas only |
| **TiXL** (MIT, C#) | Two-phase per frame: `InvalidateGraph()` then lazy `GetValue()` | **Globally unique version numbers** (`DirtyFlag.SourceVersion/ValueVersion`); `DirtyFlagTrigger.Animated` marks time-dependent inputs | `TimeClip` remaps context time for sub-graphs | **Adopt design** |
| **ComfyUI** (GPL-3.0, Python) | Ready-set topo execution, async nodes, preview-first | **Signature hash** of node + ancestry by position (content-addressed); `IS_CHANGED` escape hatch (NaN = always dirty); LRU/RAM-pressure caches | Lazy inputs (`check_lazy_status`), graph expansion at runtime (`expand`), `ExecutionBlocker` | **Adopt ideas** (not code) |
| **Observable runtime** (ISC) | Topo-batched push, once per animation frame | Version counter drops stale async results; only *reachable* (observed) variables compute | `this` = previous value; generators = time; `invalidation` promise for cleanup; cycles → per-cell `RuntimeError` | **Adopt semantics for JS nodes** |
| Graphite (Rust) | Compile network → proto network; executor `BorrowTree` | Node ids = content hash; `memoize` nodes cache (context hash → output); per-node context features (time/footprint/index) | `stable_node_id()` keeps caches across recompiles | Adopt ideas |
| Blender GN (GPL) | Lazy-function graph, multithreaded | Change tagging (`eNodeTreeChangedFlag`) | `ValueUsage {Used, Maybe, Unused}`; fields; zones; simulation behaviours | Adopt concepts |

**Conclusion (verified):** no JS library provides an engine with automatic invalidation, caching, time-dependency, stateful simulation, async/worker placement and per-node errors. **Build a custom engine** (estimated 1.5–3k lines of TS for the core — C-notes estimate). Borrow TiXL's invalidation, ComfyUI's signature cache/lazy inputs, Observable's async/version/generator semantics, Blender's fields/zones.

---

## 2. Execution model — **Design**

### 2.1 Dataflow vs control flow vs hybrid

| Model | Good for | Bad for | Our use |
|---|---|---|---|
| Pure dataflow (pull) | Geometry, images, values: pure functions → caching | Discrete events, ordered side effects | **Primary model** |
| Control flow (exec pins) | Events, imperative scripts | Caching, parallelism, previews | Not used for graphics |
| Hybrid: dataflow + event ports | Reset-sim, on-beat, on-click triggers | — | **Event ports only** (discrete signals that bump a version) |

Draw order and layering are expressed **as data** (a display list / Geometry2D with instance order), never as exec pins.

### 2.2 The algorithm: push-dirty, pull-evaluate

1. **Push phase (cheap, synchronous, on every op):** an op touching a param, edge, code version, sceneRef target or time bumps a **global monotonically increasing version** on that source (TiXL lesson: per-slot counters break after rewiring).
2. **Frame phase (rAF-batched, Observable-style):** determine *demanded sinks* — the procedural objects visible in the viewport, open node previews, the export job. For each sink run `invalidate()` (memoised per pass) to compute the max input version up-stream; then `pull()` only those nodes whose stored `valueVersion < inputVersion`.
3. **Hot cache** = per-instance last output + version (zero hashing cost on slider drags).
4. **Cold cache** (optional, per expensive pure node type: boolean ops, text shaping, image filters, worker results) = LRU keyed by a **signature** = hash(nodeType, typeVersion, resolved params, upstream signatures, timeKey if time-dependent, seed) — ComfyUI style, ancestry-by-structure. Gives instant undo/redo and A/B toggles.

Full pseudocode (engine core) is in `research/notes/C-node-graphs.md` → "Engine design sketch"; the essential contract:

```ts
interface NodeDef<P = any, I = any, O = any> {
  type: string; version: number;
  params: ParamSchema[];                      // → inspector, ports (exposeAsPort), animation targets
  inputs: PortDecl[]; outputs: PortDecl[];    // or ports(params) for dynamic nodes
  pure: boolean;                              // impure ⇒ fingerprint() required
  timeDependent?: boolean | ((p: P) => boolean);
  contextDeps?: ('time' | 'frame' | 'viewport' | 'index' | 'seed' | 'resolution')[];  // Graphite context features
  stateful?: { init(p: P): unknown };         // only inside simulation zones
  lazyInputs?(p: P, connected: Set<string>): string[];      // ComfyUI check_lazy_status / Blender ValueUsage
  placement?: 'main' | 'graphWorker' | 'sandbox' | 'gpu';
  fingerprint?(p: P, ctx: EvalCtx): unknown;  // ComfyUI IS_CHANGED; NaN ⇒ always dirty
  evaluate(inputs: I, params: P, ctx: EvalCtx): O | Promise<O> | Expansion;
  exportability?: { svg: 'native' | 'outline' | 'rasterize'; lottie: 'native' | 'bake' | 'raster'; source: 'portable' | 'runtime-only' };
}

interface EvalCtx {
  time: number; frame: number; fps: number; dt: number;          // remapped for groups/clips
  seed: number; rng(stream?: string): () => number;              // deterministic per (node, frame, stream)
  viewport?: { scale: number; bounds: Rect };                    // for adaptive tessellation / LOD
  signal: AbortSignal;                                           // cancellation (newer version supersedes)
  state?: unknown;                                               // sim nodes only
  report(level: 'info' | 'warn', msg: string): void;
}
```

### 2.3 Where evaluation runs

```
Main thread  ── UI, viewport, overlays (never runs graph code)
Graph worker ── document replica, scheduler, caches, built-in CPU nodes, param resolution (keys/expr)
Sandbox iframe (separate site) ── pool of code workers for user JS nodes (09-export-and-code-runtime.md)
GPU          ── shader nodes & image effects executed by the renderer (render worker or main, OffscreenCanvas)
```
- The **graph worker holds a replica of the document**, updated by the same op stream the main thread applies (ops are small; no full-document serialisation — Figma's 14 s lesson).
- Image/shader nodes produce **GPU texture handles** that live in the renderer; the graph engine only orchestrates them (it sends a "render pass plan" to the renderer, as a node output of type `image`).

---

## 3. Dependency tracking and invalidation — **Design**

| Change | Invalidates |
|---|---|
| Param constant edit | that node (`paramVersion`) → downstream via version pull |
| Param driver = keys/expr | node is **time-dependent** (TiXL `Animated` trigger) |
| Edge add/remove | topology cache + target node |
| Code module new version | all nodes pinned to the new hash (hot reload) |
| SceneRef target edited | the sceneRef node (it subscribes to the target's entity version) |
| Time change | only nodes whose transitive inputs are time-dependent (`timeVersion`) |
| Viewport zoom bucket change | only nodes with `contextDeps: ['viewport']` (adaptive tessellation) |
| Asset bytes replaced | nodes reading that asset hash |

- Time-dependency is computed statically per instance at compile time and propagated downstream; time-independent sub-graphs **stay cached during playback** — this is the main playback performance lever (Houdini / TiXL behaviour).
- `invalidate` is memoised per pass (`inst.pass === PASS`) → O(visited) per frame.

---

## 4. Caching — **Design**

| Layer | Key | Lifetime | Use |
|---|---|---|---|
| Hot (per instance) | `valueVersion` | until invalidated | interactive edits, playback |
| Cold LRU (opt-in per node type) | signature hash | memory budget (e.g. 256 MB), LRU | undo/redo, variants, expensive ops |
| Frame cache (per time-dependent sink) | (instancePath, frame) | playback window | smooth scrubbing of non-sim animation |
| Simulation cache | (zoneInstance, frame) + status Valid/Invalid/Baked | see 08 doc | deterministic scrubbing |
| GPU texture cache | (node, version, resolution) | renderer GC | effects, previews |
| Bake (persistent) | content hash → resource | in project file | frozen layers, export reuse |

Large outputs (Geometry2D buffers, images) are immutable once produced; consumers receive references (no copies). Transfers to/from workers use Transferable buffers; the graph worker keeps the canonical copy.

---

## 5. Cycles — **Design**
- **Rejected at connect time** (DFS reachability from target to source, including `sceneRef` links and param `link` drivers).
- Loops come from **zones**: `repeat` (bounded N iterations with typed state), `forEach` (map over elements/instances with `ctx.index`), `simulation` (state across frames).
- Runtime expansion (ComfyUI `expand`) allowed for recursion-like nodes (L-systems, recursive subdivision) with a depth limit.
- If a cycle slips through (e.g. expressions referencing each other), it becomes a per-node `circular definition` error (Observable), never a hang.

---

## 6. Stateful and time-dependent nodes — **Design**

- **Pure time-dependent** (noise(t), oscillators, keyframed params): no state; recomputed from `t`. Prefer this wherever possible.
- **Generators** (JS `function*`): one `next()` per frame; treated as stateful (cached per frame) — Observable semantics.
- **Simulation zone**: `simIn → body → simOut`; state is declared (`Zone.state`), stepped with fixed `dt`, cached per frame. Behaviour per frame chosen by the timeline (Blender `sim_output::Behavior`): `PassThrough | StoreNewState | ReadSingle | ReadInterpolated`. Scrub strategy (checkpoints, re-step) in `08-rendering-and-animation.md` §4.
- `ctx.state` is only provided to nodes inside a simulation zone (or declared `stateful`), so caching rules stay sound — no hidden mutable state in ordinary nodes.

---

## 7. Asynchronous computation — **Design**
- `evaluate` may return a Promise. Per instance the engine stores `{version, promise, abort}`; a newer version **aborts** the stale run (`AbortSignal`) and stale results are dropped (Observable `_version` check).
- Concurrent pulls of the same version share the promise (Rete de-dup).
- While pending, the canvas shows the **last good value** with a "stale" indicator — never a blank frame.
- **Preview-first scheduling**: sinks visible in the viewport and the selected node's preview are evaluated first (ComfyUI `ux_friendly_pick_node`).
- Export mode switches to strict: every frame waits for all nodes (no stale values).

---

## 8. Data types and conversions — **Design**

Type registry (`ValueType` in 06 doc): `number, int, bool, string, enum, vec2, color, angle, transform, path, gradient, curve, asset, seed, geometry, image, field, list<T>, event`.

- **Implicit conversions** (shown as edge badges): number→vec2 (broadcast), int↔number, color↔vec4, vec2→transform(translate), path→geometry, geometry→image (rasterise, explicit warning badge), single→list.
- **List lifting**: a `value`-range port receiving a `list` makes the node run per element (NodeBox list matching: iterate to the longest list, cycle shorter); a `list`-range port receives the whole list.
- **Fields**: `field`-range ports receive lazy expression DAGs, evaluated by the consuming node over its domain (Blender). A constant is a trivial field.
- Generic ports resolved at connect time (`T` bound by first connection), like NodePainter `availableTypes` / Baklava dynamic nodes.

---

## 9. Nested graphs and groups — **Design**
- `GraphDef` stored once at project root, instances by id (ComfyUI subgraph definitions, TiXL Symbol/Child).
- "Enter group" in the UI = rebind the node editor to that def; breadcrumbs.
- Exposed params = def `inputs`; per-instance overrides on the group node.
- Group-level **time remap** (offset, speed, loop, hold) wraps `ctx.time` (TiXL `TimeClip`) — gives "precomp" behaviour inside graphs.
- Edit def vs make unique: editing a shared def affects all instances (with a count badge); "Make unique" clones the def.

---

## 10. Error handling and debugging — **Design**

```ts
type NodeStatus = { state: 'idle' | 'queued' | 'running' | 'ok' | 'warn' | 'error' | 'upstream-error' | 'stale' | 'timeout';
                    message?: string; stack?: string; sourceLoc?: { moduleId: Id; line: number; col: number };
                    ms?: number; cacheHit?: 'hot' | 'cold' | 'none'; version: number; outputSummary?: string };
```
- A failing node outputs an `ErrorValue`; dependents show `upstream-error` (not their own stack) — ComfyUI/Observable behaviour. Canvas keeps the last good frame.
- Per-port crash isolation for user code (cables) — a broken JS node never stops the rest of the graph.
- Debug features: per-node timing + cache-hit badge; "cooking this frame" glow (TiXL `WasUpdatedThisFrame`); edge value inspector (hover shows summary: counts, bounds, first values); **viewer node** (render any port to the canvas/preview); freeze/lock node (Houdini lock); bypass.
- Errors from user code map to source lines via source maps (09 doc §2).

---

## 11. Custom nodes — **Design**
All node kinds compile to the same `NodeDef` interface:

| Kind | Authoring | Runs in | Manifest source |
|---|---|---|---|
| Built-in | TS in app repo, via `defineNode` | graph worker / GPU | static |
| User JS/TS | Code editor (CodeMirror), `defineNode` + `params` | sandbox worker | extracted after load |
| Shader | ISF-style GLSL (JSON header INPUTS/PASSES) | renderer (GPU) | parsed header |
| Group | Node editor | composite | def inputs/outputs |
| Package node | npm-like package (plugin) | per its kind | package manifest |

The built-in library is written against the **same public API** as user nodes (dogfooding) — the requirement "open the source of a procedural node" is satisfied by shipping built-in node sources as readable TS that can be "forked to project" (copied into a `CodeModule`).

---

## 12. Node editor UI — **Design** (choice justified in `04-technology-comparison.md`)
- **@xyflow/react (MIT) in controlled mode** bound to the document store: nodes/edges arrays are *derived* from `GraphDef`; UI change events become document ops.
- DOM nodes host real widgets: param controls, mini previews (`<canvas>` fed by `ImageBitmap` from the renderer), inline CodeMirror for small JS nodes.
- Each node component subscribes only to its own slice (status, preview) — never the whole graph.
- `onlyRenderVisibleElements` + memoised components; profile at 2k/5k nodes in Phase 3; fallback plan: canvas renderer (Comfy litegraph as design reference) behind the same store if needed.

---

## 13. Runtime integration summary

```mermaid
sequenceDiagram
  participant UI as Main thread (editor/graph UI)
  participant GW as Graph worker (doc replica + engine)
  participant SB as Sandbox workers (user JS)
  participant R as Renderer (Pixi, GPU)
  UI->>GW: ops (param set / edge add / time change)
  GW->>GW: push dirty (versions) ; schedule frame
  GW->>GW: invalidate(demanded sinks) ; pull dirty nodes
  GW->>SB: eval {nodeType, resolved params, input buffers (transfer)}
  SB-->>GW: result {output buffers (transfer), stats} | error
  GW->>R: render plan (display lists, geometry buffers, shader passes)
  R-->>UI: composited frame on canvas ; hit-test data
  GW-->>UI: node statuses, previews, logs
```
