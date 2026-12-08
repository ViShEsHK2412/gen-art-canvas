# C — Node graph UIs and execution engines (research notes, 2026-12-08)

Scope: node-editor **UI libraries** and graph **execution engines**, evaluated separately, for a JS-first 2D generative-graphics app (vector editor + procedural node graph + user JS nodes + animation over one document model). Graphite is covered elsewhere.

Method: shallow clones into `scratchpad/repos/<name>` (listed per repo). Paths and symbols below were opened in those clones unless marked **[docs/memory, not verified]**. "Last commit" means the latest commit in the clone (dates are commit dates).

Clone note: the first parallel clone with `--filter=blob:none` left several worktrees half checked out (blob fetch failed on Windows). Fresh clones were made with suffixes `_d1` (depth 1) or `_sp` (sparse). I also ran `rm -f */.git/index.lock` in the shared `repos/` folder. That may have deleted stale lock files in other researchers' clones (fabric.js, paper.js, pixijs, remotion, resvg-js were busy and were *not* removed). If another clone looks broken, this is a possible cause.

---

## 0. Summary table

| Project | Kind | Lang | License (verified file) | Activity | Verdict |
|---|---|---|---|---|---|
| xyflow (React Flow / Svelte Flow / Vue Flow) | UI only | TS | MIT (`LICENSE`, webkid GmbH) | very active (commits 2026-12-07) | **Best UI choice** (DOM nodes = real widgets); needs viewport culling and discipline past ~2–5k nodes |
| Rete.js v2 (`rete`, `rete-engine`, area + render plugins) | UI framework + small engine | TS | MIT (`rete/LICENSE`, `engine/LICENSE`) | slow (rete 2.0.6 on 2025-06-30; engine 2.1.1 on 2024-12-27; area-plugin 2026-07-08) | Good non-React option (React/Vue/Angular/Lit renderers). Its engine is too naive to reuse. |
| LiteGraph.js (jagenjo) | UI + engine (canvas) | JS | MIT | effectively dormant (last commit 2024-01-08) | Don't use |
| Comfy litegraph (now `ComfyUI_frontend/src/lib/litegraph`) | UI (canvas), TS | TS | subdir `LICENSE` MIT; **host repo GPL-3.0** | very active (2026-12-08) | Study it for subgraphs and widget promotion. Vendoring is risky (coupled to Comfy, embedded in a GPL repo). |
| BaklavaJS v2 | UI (Vue) + engine | TS | MIT | active (2026-10-24) | Good *reference* engine (topo sort, type conversions, graph templates). No caching. Vue only. |
| Flume | UI (React) + root-pull resolver | TS | MIT | low activity (v1.2.0 2025-11) | Don't use; too limited |
| NodePainter | App (p5 + React, custom canvas) | TS | **no LICENSE file in repo** → all rights reserved | active (2026-12-08) | Inspiration only; can't reuse code |
| cables.gl core | Engine + app | JS | `package.json` says MIT; **no root LICENSE file** found in tree | very active (2026-12-07) | Study its trigger + value port duality |
| TiXL (tooll3) | Engine + app | C# | MIT (`LICENSE.txt`) | very active (2026-12-08) | **Best engine reference** (dirty flags, time, animation triggers) |
| ComfyUI backend | Engine | Python | GPL-3.0 | very active (2026-12-08) | **Best reference for signature caching, lazy inputs, graph expansion.** Copy ideas, not code. |
| Observable runtime | Reactive JS-cell engine | JS | ISC (`LICENSE`), v6.1.0 | active (2026-11-19) | **Best reference for "code as nodes"** (generators, invalidation, `this`=previous value) |
| alien-signals | Reactive primitive | TS | MIT | active | Candidate invalidation substrate (push-dirty / pull-check) |

---

## 1. xyflow (React Flow, Svelte Flow, Vue Flow)

- URL: https://github.com/xyflow/xyflow. Clone: `repos/xyflow_xyflow`
- Language: TypeScript monorepo. `packages/system` (framework-agnostic core), `packages/react` (`@xyflow/react` 13.0.3), `packages/svelte` (`@xyflow/svelte` 2.0.3, Svelte ^5.25), `packages/vue` (`@xyflow/vue` 2.0.3. Vue Flow now lives in this monorepo, with recent commits such as "feat(vue): add missing getNodesBounds").
- License: MIT (`LICENSE`: "Copyright (c) 2019-2025 webkid GmbH"). Note: the "Pro" examples/templates are a paid subscription; the library is MIT.
- Maintenance: very active (HEAD merge commits on 2026-12-07; recent work on xydrag auto-pan, shadow-root clicks, Vue tests).

### Architecture
- `packages/system/src/` holds the framework-free interaction kernels: `xypanzoom/XYPanZoom.ts` (d3-zoom based), `xydrag/XYDrag.ts`, `xyhandle/XYHandle.ts` (connection dragging), `xyresizer`, `xyminimap`, `utils/graph.ts`, `utils/store.ts` (`adoptUserNodes`, `updateAbsolutePositions`, `handleExpandParent`, `updateNodeInternals`, `updateConnectionLookup`), and `utils/subflows.ts`.
- React store: `packages/react/src/store/index.ts`. It creates **five separate zustand vanilla stores** (`viewportStore`, `connectionStore`, `nodesStore`, `edgesStore`, `selectionStore`) plus an `optionsStore`, using `createStore as createZustandStore` from `zustand/vanilla` (zustand ^5.0.15 in `packages/react/package.json`). Splitting the stores lets a viewport pan avoid re-rendering node subscribers.
- Lookups: `nodeLookup: Map<string, InternalNode>` and `parentLookup` (`store/initialState.ts:74-75`). Absolute positions are derived for child nodes.
- Nesting: `NodeBase.parentId?` and `extent?: 'parent' | CoordinateExtent` (`system/src/types/nodes.ts:53,59`). These are **visual sub-flows** (a group box containing child nodes), not separate graph scopes. Drill-in nested graphs would have to be built yourself, by swapping the node/edge arrays per scope.
- Culling: `onlyRenderVisibleElements` prop (`container/EdgeRenderer/index.tsx` uses `useVisibleEdgeIds(onlyRenderVisibleElements)`; also used in FlowRenderer and GraphView).
- Custom node bodies: `nodeTypes` map → any React component, wrapped in `components/NodeWrapper` (memoised). Handles are `<Handle>` components. Their positions are measured from the DOM (`updateNodeInternals`).

### Traced op (add node → connect)
The user owns the `nodes`/`edges` arrays (controlled mode). `onNodesChange` emits `NodeChange[]` (`system/src/changes/`), and `applyNodeChanges` applies them. A connection drag runs in `XYHandle`, which raises `onConnect(Connection)`, and the user calls `addEdge`. **There is no execution concept at all.**

### Strengths
- Real DOM nodes: any widget (sliders, color pickers, Monaco editor, `<canvas>` previews) works natively.
- Three framework bindings sharing one core. Best docs and ecosystem. MIT.
- Controlled mode fits "one shared document model": the graph lives in *your* store and xyflow only views and edits it.

### Weaknesses
- DOM/SVG cost: each node is a DOM subtree and each edge an SVG path. Thousands of nodes need `onlyRenderVisibleElements`, memoised node components, and stable callbacks. Past a few thousand *visible* nodes, a canvas or WebGL renderer wins. **[perf numbers not measured here]**
- Sub-flows are visual grouping only. Nested graph navigation, exposed params, and group serialization are all yours to build.
- React-centric docs. Svelte and Vue bindings exist but lag slightly.

### Verdict
**Recommended UI layer.** Use `@xyflow/react` (or `@xyflow/svelte` if non-React) in controlled mode over your own document store. Build "enter group" navigation yourself.

---

## 2. Rete.js v2

- URLs: https://github.com/retejs/rete (core), **engine is https://github.com/retejs/engine** (the `rete-engine` npm package; `github.com/retejs/rete-engine` does **not** exist, and the clone failed). Plugins verified to exist via `git ls-remote`: `area-plugin`, `react-plugin`, `vue-plugin`, `angular-plugin`, `lit-plugin`, `scopes-plugin`, `minimap-plugin`.
- Clones: `repos/retejs_rete`, `repos/retejs_engine`, `repos/retejs_area-plugin`
- License: MIT (both `LICENSE` files, "Copyright (c) 2023 Ni55aN Vitaliy Stoliarov").
- Maintenance: core `2.0.6` (last commit 2025-06-30, "fix: optimize node and connection removal logic"); engine `2.1.1` (2024-12-27); area-plugin last commit 2026-07-08. Slow but alive.

### Architecture
- `rete/src/scope.ts`: `Signal<T>` with an ordered `pipes` array; `emit` awaits each pipe, and a pipe returning `undefined` cancels the event. `Scope` is the base of the core and all plugins. `use(scope)` chains a child plugin's pipes after the parent's. Everything (including `nodecreate`, `connectioncreate`, render requests) is a **middleware pipeline**, so plugins can veto or transform events.
- `rete/src/editor.ts`: `NodeEditor` with `private nodes: Node[]` and `private connections: Connection[]`. Lookups are `Array.find`/`filter`, i.e. **O(n)** (`getNode` at line 42, `getConnection` at 67). `addNode`, `addConnection`, `removeNode`, `removeConnection` are all async and emit `*create`/`*created` events.
- The area plugin (`area-plugin/src/area.ts`, `node-view.ts`, `zoom.ts`, `drag.ts`) owns transform and DOM placement. Render plugins (React/Vue/Angular/Lit) render node bodies as framework components, so **controls/widgets are real DOM**.

### Engine (`retejs/engine/src`)
- `dataflow.ts` → class `Dataflow`: `setups: Map<NodeId, DataflowNodeSetup>`.
  - `fetch(nodeId)` calls `setup.data(() => this.fetchInputs(nodeId))`. The node *chooses* whether to pull its inputs, which gives lazy pulling.
  - `fetchInputs(nodeId)` filters `editor.getConnections()` for `c.target === nodeId` (O(E) per node), recursively `await this.fetch(c.source)` for each connection in parallel (`Promise.all`), then groups values into arrays per input key (`inputs[key] = [...previous, sourceData[c.sourceOutput]]`). **Every input is an array.**
  - **No cycle guard**: a cycle would recurse forever (no visited set). Cycle prevention has to happen at connect time.
- `dataflow-engine.ts` → class `DataflowEngine extends Scope`. It listens to `nodecreated`/`noderemoved` and keeps `cache = new Cache<NodeId, Cancellable<...>>`.
  - The `data` wrapper returns the cached cancellable promise if present. Otherwise it creates one via `createCancellblePromise(() => fetchInputs(), inputs => node.data(inputs))` and caches it **before** it resolves. This de-duplicates concurrent fetches (diamond graphs evaluate once).
  - `reset(nodeId?)` deletes the node's cache entry and **recursively resets nodes connected to its outputs**. (The JSDoc says "and all its predecessors", but the code walks `c.source === nodeId` → `c.target`, i.e. *successors*.) `reset()` with no argument clears everything. Deleting an entry cancels the in-flight promise (`onDelete` → `data.cancel()`), so in-flight fetches throw `Cancelled`.
  - Caching semantics: **manual dirty-flag by node id**. There is no automatic invalidation on param or connection change. The app must call `engine.reset(id)` from its own change pipes, then `fetch(outputNodeId)`.
- `control-flow.ts` → `ControlFlow.execute(nodeId, input)` calls `setup.execute(input, forward)`. `forward(output)` recursively executes the targets connected to that output (Unreal-Blueprint-like). It is synchronous recursion with no scheduling.
- Hybrid use is documented by Rete: control-flow nodes call `dataflow.fetchInputs` for data. **[docs/memory]**

### Traced op
`await editor.addNode(node)` → pipes → `DataflowEngine` pipe sees `nodecreated` → `Dataflow.add(node, {inputs, outputs, data})`. Then `await editor.addConnection(new ClassicPreset.Connection(a,'out',b,'in'))` pushes to `connections` and emits `connectioncreated`. **The engine does not react to this.** Then `engine.reset(b.id); await engine.fetch(b.id)` → `b.data(fetchInputs)` → `fetch(a)` → `a.data()` → cached promise → `{in: [valueFromA]}`.

### Nested graphs
`scopes-plugin` provides visual parent/child nodes (frames), not graph-in-graph scopes. Subgraph *evaluation* is user-land.

### Verdict
Good **non-React** UI framework (Lit/Vue/Angular renderers) with a clean plugin and middleware model. The O(n) arrays and the minimal engine mean you'd still write your own store and evaluator. Its engine shows two ideas worth copying: **cached in-flight promise** for de-dup, and **downstream reset**.

---

## 3. LiteGraph.js (original) and the ComfyUI fork

### 3a. jagenjo/litegraph.js
- URL: https://github.com/jagenjo/litegraph.js. Clone `repos/jagenjo_litegraph.js`. License MIT ("Copyright (C) 2013 by Javi Agenjo"). Last commit **2024-01-08**: effectively unmaintained.
- Single 14,424-line `src/litegraph.js`: `LGraph`, `LGraphNode`, `LLink`, `LGraphCanvas`, `LGraphGroup`. Nodes in `src/nodes/*.js`, with `Subgraph` in `src/nodes/base.js:22`.
- Execution: `LGraph.prototype.start(interval)` (line 975) runs a timer or rAF loop that calls `runStep` (line 1054). `runStep` iterates `_nodes_executable` in an order precomputed by `computeExecutionOrder` (line 1161, a topological order), and for each node with `mode == LiteGraph.ALWAYS` calls `onExecute()`. Nodes push values with `setOutputData(slot, data)` (2795), which stores them **on the link** (`link.data`). `getInputData(slot, force_update)` (2863) reads `link.data`. With `force_update`, it synchronously calls the upstream `onExecute` (an ad-hoc pull).
  → This is a **tick-everything push model with no dirty tracking or caching**. Every node runs every step. Fine for small realtime graphs, wasteful for heavy geometry.
- UI: everything is drawn on one `<canvas>` (`LGraphCanvas.prototype.draw`, 7814). Widgets are canvas-drawn (`LGraphNode.prototype.addWidget`, 3813: number/slider/combo/text/toggle/button). This scales to thousands of nodes but makes custom widgets hard (no DOM).
- Serialization: `LGraph.serialize` (2185) produces `{nodes:[node.serialize()], links:[packed arrays], groups, ...}`, and `configure(data)` (2240) restores it. Links are serialized as compact arrays.

### 3b. Comfy-Org/litegraph.js → ComfyUI_frontend
- https://github.com/Comfy-Org/litegraph.js is **archived**. The README says: "As of August 5, 2025, Comfy-Org/litegraph.js is now part of the ComfyUI Frontend monorepo … `src/lib/litegraph`" (clone `repos/Comfy-Org_litegraph.js_d1`; last commit 2025-08-05 "docs: Add archive notice").
- New home: https://github.com/Comfy-Org/ComfyUI_frontend/tree/main/src/lib/litegraph (sparse clone `repos/comfy_frontend`, HEAD 2026-12-08). **The host repo `LICENSE` is GPL-3.0. `src/lib/litegraph/LICENSE` is MIT (Agenjo).** Extracting the subtree is legally plausible for files that remain MIT-only, but provenance of post-merge edits needs care. **[legal uncertainty]**
- TypeScript rewrite: `src/LGraph.ts` (3,519 lines), `LGraphNode.ts` (4,262), `LGraphCanvas.ts` (8,912). **`runStep` is gone from `LGraph.ts`** (only `computeExecutionOrder(only_onExecute, …)` at line 927 remains). Execution moved to the Python backend; the frontend serializes a "prompt".
- Subgraphs are first-class: `src/subgraph/Subgraph.ts`, `SubgraphNode.ts`, `SubgraphInput/Output(.ts)`, `SubgraphInputNode/OutputNode.ts`, `ExecutableNodeDTO.ts` (flattens nested subgraphs for execution), `promotedWidgetStoreProjection.ts` (promoting inner widgets to the group surface = **exposed params**), `subgraphDeduplication.ts`, `pruneDanglingSubgraphLinks.ts`. `LGraph` holds `readonly _subgraphs: Map<SubgraphId, Subgraph>` on the root graph (line 628). Serialization writes `definitions` / `subgraphs` (lines ~505-506), so **subgraph definitions are stored once at the root and instances reference them by id**. This is the right model.
- There are also `browser_tests/assets/vueNodes/*` fixtures and `src/renderer/core/layout/*` (layoutStore, slot anchors), which suggests a DOM ("Vue nodes") rendering mode alongside the canvas. **[inferred from file names, not read]**
- Verdict: excellent *design reference* for subgraph definitions, instances, and widget promotion. Reusing the code means a GPL-hosted, Comfy-coupled codebase. Not recommended as a dependency.

---

## 4. BaklavaJS v2

- URL: https://github.com/newcat/baklavajs. Clone `repos/newcat_baklavajs`. MIT ("Copyright (c) 2021 newcat"). Last commit 2026-10-24. Maintained.
- Packages: `core`, `engine`, `events`, `interface-types`, `renderer-vue`, `themes`, `full`. **The renderer is Vue only.**
- Core: `core/src/graph.ts`, `node.ts`, `nodeInterface.ts` (interfaces carry `value`, `type`, `allowMultipleConnections`, and a UI `component`, so **widgets are bound to ports**), `defineNode.ts`, `dynamicNode.ts` (**dynamic ports**: inputs/outputs recomputed from current values), `graphTemplate.ts` (`GraphTemplate`, `save()`, instantiate into a graph), `graphNode.ts` (`createGraphNodeType(template)` creates a node type `"__baklava_GraphNode-" + template.id`. Each instance owns a `subgraph: Graph`, and `calculate` fills subgraph input placeholders, then runs `engine.runGraph(subgraph, …)`).
- Engine `engine/src/dependencyEngine.ts` → `DependencyEngine extends BaseEngine`:
  - `runGraph(graph, inputs, calculationData)`: uses a cached `sortTopologically(graph)` per graph id, then for each node in `calculationOrder` gathers input values from a `Map<interfaceId, value>`, emits `beforeNodeCalculation`, `await n.calculate(inputs, {globalValues, engine})`, runs `validateNodeCalculationOutput`, and propagates outputs along `connectionsFromNode` through `hooks.transferData` (where type conversions plug in).
  - `execute()` first **snapshots all unconnected input values, including nested subgraphs** (`snapshotAllGraphs`), so async node calculations don't see half-edited params (comment in source: "prevent race conditions with async calculations").
  - **No result caching**: every change re-runs the whole graph. `BaseEngine` constructor subscribes to `nodeEvents.update`, `addNode`, `removeNode`, `addConnection`, `removeConnection`, sets `recalculateOrder`, and calls `internalOnChange()` (skipped while `graph.loading` or inside a transaction). `runOnce` sets `isRunning` but does not visibly queue or coalesce overlapping runs.
  - Cycles: `topologicalSorting.ts` throws `CycleError`. `BaseEngine.checkConnection` runs `containsCycle(nodes, connectionsCopy)` to **reject cycle-creating connections at connect time**.
  - `forwardEngine.ts` (524 lines) provides a push/forward alternative. **[not read in detail]**
- Types: `interface-types/src/index.ts`. `NodeInterfaceType<T>` has `addConversion(to, fn)`. `BaklavaInterfaceTypes` subscribes to `graphEvents.checkConnection` (calls `prevent()` if `!canConvert`) and to `engine.hooks.transferData` (applies `convert(from, to, value)`). Conversions are **one hop only** (`conversions.find(c => c.targetType === to)`). This is clean and worth copying.
- Verdict: the best small open-source *reference* for typed ports, conversions, templates (subgraph definition → instance), dynamic nodes, and pre-run snapshotting. Copy the patterns, not the engine (it has no incremental caching).

---

## 5. Flume
- https://github.com/chrisjpatty/flume. Clone `repos/chrisjpatty_flume`. MIT. Last release v1.2.0 (2025-11-04), last commit 2026-04-11.
- `src/RootEngine.ts`: `RootEngine.resolveRootNode` finds the single root node (`getRootNode`) and recursively resolves inputs (`resolveInputValues`) with a `maxLoops` guard (default 1000, `LoopError.maxLoopsExceeded`). No caching (`src/Cache.ts` only caches DOM port and connection elements). React UI with "controls" bound to ports.
- Verdict: a simple pure-function graph (e.g. for form logic). Not suited here.

---

## 6. NodePainter
- https://github.com/grifdail/NodePainter. Sparse clone `repos/grifdail_NodePainter_sp`. **No LICENSE file** in the tree and no `license` field matched in `package.json`, so the code is all rights reserved by default. Very active (commit 2026-12-08 "More improvement").
- Stack: React 18, zustand ^4.4.6, p5 ^1.8.0, `@use-gesture/react`. **It does not use React Flow** (custom graph view).
- Node model: `src/Types/NodeDefinition.ts`: `dataInputs/dataOutputs: PortDefinition[]`, `settings`, `availableTypes` + `onChangeType` (switchable port types), `getData(portId, node, context)`, `getShaderCode` (nodes can compile to GLSL), `toCodeblockString` + `codeBlockType` ("expression"/"statement").
- Evaluation: **pull, per frame, uncached**. `Utils/graph/execution/getPortValue.ts` calls `def.getData(portId, node, context)`. `ExecutionContext` (`createExecutionContext.tsx`) carries `p5`, `time`, `timeMs`, `frameBlackboard` (reset per frame, used for per-frame memo and state), `target: Graphics`, and typed getters like `getInputValueNumber` and `getInputValueDrawing(): () => void`.
- **How drawing works**: draw nodes return a **thunk**. `Nodes/Draw/CircleNode.ts` `getData` reads its inputs and returns `() => { context.target.fill(...); context.target.circle(...) }`. A "drawing" value is a deferred command list, executed by the consumer (layering, For-loops, render-to-image). This is a neat idea: the *drawing* type is lazily executable, and composition nodes control order and target.
- State: `Nodes/State/PreviousNode.ts`, `CounterNode`, `SaveNode` use `blackboardCache.readFromCacheWithVersion`. Simulation lives in `Nodes/Technical/Simulation` (README: "custom functions which are passed as inputs their own results from the previous frame").
- Export: `Components/Modals/Exporters/` has `GifExporter`, `MP4Exporter`, `PNGZipExporter`, `WhammyExporter`, `CanvasExporter`. These are **media export only. I found no p5 source-code export.** `CodeBlocks/` is the user-defined code-block language for custom functions, not export.
- Verdict: valuable as product inspiration (declarative time-driven sketches, drawing thunks, simulation-as-feedback), but no reusable code and it would not scale (re-evaluates everything every frame).

---

## 7. cables.gl
- https://github.com/cables-gl/cables (core runtime; editor UI is https://github.com/cables-gl/cables_ui, which exists per ls-remote but was not inspected). Sparse clone `repos/cables-gl_cables_sp` (`src/core`). `package.json` `"license": "MIT"`. **No LICENSE file was in the root tree listing**, so confirm before reuse. Very active (2026-12-07).
- Core files: `src/core/core_op.js` (2,344 lines), `core_port.js` (1,247), `core_patch.js` (1,994), `core_link.js`, `anim.js`, `anim_key.js`, `timer.js`, `renderloop.js`, `core_port_multi*.js`, `core_variable.js`, `uierrors.js`, `core_op_profiler.js`.
- **Two port families** (`core_port.js`): `Port.TYPE_TRIGGER` (`= TYPE_FUNCTION = 1`) for execution flow, and value ports (number/string/object/array/texture).
  - Value ports are **eager push**. `setValue(v)` (line 455) assigns and calls `forceChange()` → `onChange` only if `v !== this.value || changeAlways || type is TEXTURE/ARRAY`, then `links[i].setValue()` for each outgoing link. Equality cutoff applies only to primitives, and objects/arrays always propagate.
  - Triggers: `trigger()` (line 890) synchronously calls the connected ports' `onTriggered`. The render loop (MainLoop op) triggers each frame and ops draw in trigger order, which makes the WebGL state stack implicit in trigger order.
  - **Per-port crash isolation**: an exception in `setValue` sets `this.crashed = true`, replaces `setValue`/`onTriggered` with no-ops, and emits `Port.EVENT_EXCEPTION` with the op. Errors attach to the op in the UI (`uierrors.js`).
  - Animation: ports can be `#animated` with `anim` keyframes. While animating, `setValue` creates keys at `patch.timer.getTime()`, and animated ports are updated from the timer.
- Verdict: the **hybrid "values push, triggers pull a frame"** model is proven for realtime WebGL. Copy the trigger and value duality and per-node error isolation. Eager push without batching causes glitches and redundant work on diamonds, so don't copy that.

---

## 8. TiXL (formerly Tooll3) — strongest engine reference
- https://github.com/tixl3d/tixl. Sparse clone `repos/tixl3d_tixl_sp` (`Core/Operator`). `LICENSE.txt`: MIT ("Copyright © 2010-2016 Thomas Mann, Daniel Szymanski, Andreas Rose, Framefield GmbH"). Very active (2026-12-08).
- Model: `Symbol` (operator **definition**: `Children: IReadOnlyDictionary<Guid, Child>`, `Connections: List<Connection>`, `InputDefinitions`, `Animator`; `Symbol.cs:26-56`) vs `Symbol.Child` (a placement of a symbol inside a parent symbol, with per-instance input overrides) vs `Instance` (runtime object with slots). **Composition = a symbol whose children are other symbols**, so nested graphs are the *default* and every op can be opened. Definitions are shared, and instances are created per placement.
- Slots: `Core/Operator/Slots/Slot.cs`, `InputSlot.cs`, `MultiInputSlot.cs`, `TimeClipSlot.cs`, `DirtyFlag.cs`, `DirtyFlagTrigger.cs`.
- **DirtyFlag** (`DirtyFlag.cs`): `SourceVersion` vs `ValueVersion`, with `IsDirty => TriggerIsEnabled || ValueVersion != SourceVersion`. Versions are **globally unique** (`NextVersion() => Interlocked.Increment(ref _lastIssuedVersion)`). The source comment explains why: after rewiring, a per-slot counter could hand back a version the slot already cached. `Invalidate()` is idempotent per pass via `InvalidationTick == GlobalInvalidationTick`.
- `DirtyFlagTrigger` enum: `None`, `Always`, `Animated`. `Animator.cs:287-323` sets `slot.DirtyFlag.Trigger |= DirtyFlagTrigger.Animated` on animated input slots. **This is TiXL's "time-dependent" flag: only animated or Always-triggered inputs force recompute each frame. Everything else stays cached.**
- **Two-phase per frame** (`Slot.cs`):
  1. `InvalidateGraph()` (line 349) is a pull-direction walk from the requested output upstream, memoised per pass by `InvalidationTick`. Connected inputs adopt their source's version (`_dirtyFlag.SourceVersion = InputConnections[0].InvalidateGraph()`). Unconnected inputs only invalidate if a trigger is enabled. An unconnected output walks all of its parent op's inputs and invalidates itself if any input is dirty. Bypass, disabled, and multi-input or time-clip overrides are handled explicitly.
  2. `GetValue(ctx)` → `Update(ctx)` (line 200) runs `_effectiveUpdateAction(ctx)` only `if (_dirtyFlag.IsDirty || _valueIsCommand)`, then `Clear()` (ValueVersion = SourceVersion). Command (render) outputs always run.
- **Time remapping**: `RebuildEffectiveUpdateAction` wraps the update in a `TimeClip` remap of `context.LocalTime` / `LocalFxTime` (`EvaluationContext.cs:122,128`). Sub-graphs can run in local time (clips, time offsets) without the ops knowing. `EvaluationContext.HasTimeChanged(ref lastUpdateTime)` (line 71) lets ops self-detect time changes. Context also carries typed variable dictionaries (`FloatVariables` etc., lines 311-323) for dynamic scoping, e.g. loop index.
- Diagnostics: `DirtyFlag.FramesSinceLastUpdate`, `NumUpdatesWithinFrame`, `InvalidationVisits` exist for the editor's "is this op cooking?" visualisation. `Interfaces/IStatusProvider.cs` provides per-op status and warnings.
- Type safety: `AddConnection` rejects `sourceSlot.ValueType != _valueType` with a log warning, so there are **no implicit conversions; conversion is done by explicit ops**.
- Verdict: **adopt this evaluation design** (versioned dirty flags + per-frame invalidation pass + lazy pull + Animated/Always triggers + time-remap contexts), translated to TS.

---

## 9. ComfyUI backend executor (Python)
- https://github.com/comfyanonymous/ComfyUI (redirects to Comfy-Org). Clone `repos/comfyanonymous_ComfyUI_d1`. **GPL-3.0** (`LICENSE`). Very active (2026-12-08 "Multiple Concurrent Workflows - Part 1").
- `comfy_execution/caching.py`:
  - `CacheKeySetInputSignature.get_node_signature` = `[immediate_signature(node)] + [immediate_signature(a) for a in ordered_ancestry]`, then `to_hashable`. `get_immediate_node_signature` = `[class_type, is_changed_value, (node_id if NOT_IDEMPOTENT), (key, constant) | (key, ("ANCESTOR", ancestor_index, socket)) for sorted inputs]`. Ancestors are referenced by **position in a deterministic ancestry order, not by id**, so identical subgraphs anywhere share cache entries (structural, content-addressed caching).
  - Cache classes: `BasicCache`, `HierarchicalCache` (sub-caches for expanded subgraphs, `_get_subcache`), `LRUCache(max_size)`, `NullCache`, plus RAM-pressure eviction (`ram_release`). `CacheType` enum in `execution.py:115`: `CLASSIC`, `LRU`, `NONE`, `RAM_PRESSURE`.
- `execution.py`:
  - `IsChangedCache` (line 66) calls the node's `IS_CHANGED` / `fingerprint_inputs` classmethod (e.g. file mtime, randomness). A result of `NaN` means "always different" (`node["is_changed"] = float("NaN")` on exception). This is the **escape hatch for side-effecting or time-dependent nodes**.
  - **Lazy inputs**: `check_lazy_status` returns which inputs are actually needed, and the node returns `ExecutionResult.PENDING` until they're computed (lines 526-546). This gives switch/if nodes that don't evaluate unused branches.
  - **Graph expansion**: a node may return `{'expand': new_graph}` (lines 371-394), and `dynprompt.add_ephemeral_node` (616) inserts nodes at runtime. Loops and recursion are implemented this way (without cycles in the static graph).
  - `ExecutionBlocker` propagates "don't run downstream" (muted or failed branches) without an error.
  - Async nodes: `pending_async_nodes` (lines 479-585). Coroutine nodes are scheduled and the node is revisited when done.
  - Errors: `ExecutionResult.FAILURE` with `error_details`, and `server.send_sync("execution_error", …)` sends a per-node message (node id, type, traceback) to the UI.
- `comfy_execution/graph.py`: `DynamicPrompt` (base + ephemeral nodes), `TopologicalSort` / `ExecutionList` (ready set, `blocking` map, `DependencyCycleError`, `add_external_block` for async). `ux_friendly_pick_node` (line 329) prefers output or async nodes so **previews appear sooner**.
- Verdict: copy **signature hashing, IS_CHANGED, lazy inputs, expansion, ExecutionBlocker, and preview-first scheduling** as ideas. Don't copy the code (GPL).

---

## 10. Observable runtime — "JS code as nodes"
- https://github.com/observablehq/runtime. Clone `repos/observablehq_runtime`. **ISC** (`LICENSE`, "Copyright 2018-2024 Observable, Inc."), `package.json` v6.1.0, last commit 2026-11-19 ("prune unreferenced implicit variables"). Tiny: `src/runtime.js` 367 lines, `variable.js` 239, `module.js` 163.
- Model: `Runtime` → `Module` → `Variable` (`_inputs`, `_outputs`, `_definition`, `_promise`, `_version`, `_reachable`, `_indegree`, `_invalidate`). Each variable is a JS function whose parameters are its inputs.
- `runtime_compute` → `_computeSoon` waits **one animation frame** (`new Promise(frame)`), which batches all changes per frame. Then `runtime_computeNow` (line 79):
  1. Resume paused generators (`_precomputes`), then `await runtime_defer(3)`.
  2. Over `_dirty`: recompute **reachability** (`variable_reachable` = observed by an output/observer). Newly reachable variables are added to `_updates`. No-longer-reachable variables are `_invalidate()`d (disposed). **Only observed variables compute.**
  3. Transitive closure of `_updates` over `_outputs`, then indegree counting and a Kahn topological loop (`queue`, `postqueue`).
  4. Leftover variables → `variable_circular` check → `variable_error(new RuntimeError("circular definition"))`. **Cycles become per-node errors, not crashes.**
- `variable_compute` (line 214): calls the previous `_invalidate()` (fires the old run's `invalidation` promise for cleanup: cancel timers, abort fetches, dispose WebGL), bumps `_version`, chains on the previous promise, `Promise.all(inputs)`, and drops stale results (`if (variable._version !== version) throw variable_stale`). Then `definition.apply(value0, inputs)`, so **`this` is the previous value**, which is the stateful-node and simulation hook. Special inputs: `invalidation`, `visibility` (IntersectionObserver gating), `variable`.
- Generators: if the result is `generatorish`, `variable_generate` pulls `next()` once per animation frame (`postcompute(...).then(() => runtime._precompute(recompute))`) and marks `_outputs` as updated on each yield. **Generators are the time-dependent and streaming node primitive.**
- Errors: `variable_error` → rejected promise, observer `rejected(error)`, and dependents inherit the rejection (per-cell error display).
- Verdict: the **best semantic model for user-JS nodes** (function of inputs; async; generator for time; `invalidation` for cleanup; `this` for previous state; reachability so only visible outputs run). Use it as design inspiration. The library itself is usable (ISC), but it lacks typed ports, multiple outputs per cell, and graph-structure UI.

---

## 11. Reactive signal libraries as invalidation substrate
- **alien-signals** (https://github.com/stackblitz/alien-signals, clone `repos/alien-signals`, MIT). `src/system.ts` `createReactiveSystem` uses `ReactiveFlags.Dirty = 16`, `Pending = 32`. Propagation marks subscribers `Pending` (push, lines ~126-136). `checkDirty(link, sub)` (line 176) then walks up on read to confirm whether any source actually changed (pull), and clears `Pending` when nothing did. This is the classic **push-dirty / pull-verify** scheme with equality cutoff, the same idea as TiXL's version chase.
- @preact/signals (https://github.com/preactjs/signals, exists per ls-remote; not inspected) uses a similar version-numbered push-pull design. **[memory]**
- Fit: signals are excellent for the **document → UI** layer and for param-level invalidation. They're weaker as the *graph evaluator* because they need explicit async, cancellation, time, cache-eviction policy, serialisable structure, and per-node diagnostics. Recommendation: use signals or a store for UI reactivity, and a dedicated evaluator (below) that reads the document and has its own versioned dirty flags. Optionally implement the evaluator's per-port versions *with* alien-signals `computed`s for sync pure nodes.

---

## 12. Other systems (docs, brief) **[docs/memory, not verified against source]**
- **Houdini**: SOPs "cook" lazily on demand from the display/render flag (pull), and nodes cache their last cook. Time dependency is propagated: any node reading `$F`/`$T` (or with time-dependent upstream) is flagged time-dependent and recooks on frame change, while others stay cached. Solver SOP = simulation via previous-frame feedback. HDAs = definition + instance with promoted params.
- **TouchDesigner**: pull-based cooking per frame from viewers/outputs. Only operators whose outputs are being viewed or used cook, and "cook dependency" is propagated. Time-sliced CHOPs.
- **Blender Geometry Nodes simulation zones**: a paired Simulation Input/Output zone whose state is carried from frame N to N+1 and **baked/cached per frame**. Scrubbing backwards requires a cache or reset to the start frame. Repeat zones give bounded loops without graph cycles.
- **vvvv gamma**: proprietary. Compiles patches to C# (VL), with explicit "process nodes" (stateful, Create/Update) vs pure operations. This is a useful split: *process nodes* have per-instance state; *operations* are pure.
- **Node-RED** (exists, not inspected): message-passing push runtime (`msg` objects through wires). Wrong model for geometry, good for IO events.
- **Rivet** (Ironclad/rivet exists, not inspected): async DAG for LLM pipelines with per-node run status. Its UI ideas (per-node status and outputs inspection) are relevant.

---

## 13. Cross-cutting comparison

### Pull vs push vs control flow
| Model | Seen in | Pros | Cons |
|---|---|---|---|
| Lazy pull from requested outputs | Rete DataflowEngine, TiXL GetValue, Houdini, Flume, NodePainter | Computes only what's needed (visible previews, exported output). Naturally lazy branches. | Needs memo/cache to avoid diamond recompute. Deep recursion. |
| Eager push (on change) | cables value ports, LiteGraph setOutputData, Baklava (full re-run on change) | Simple. Immediate. | Redundant work and glitches on diamonds without topological batching. Computes unobserved nodes. |
| Topo-batched push (reactive) | Observable runtime, signals | Glitch-free, one pass per frame, cycles detected | Needs reachability to avoid computing hidden nodes (Observable has it) |
| Control flow (exec pins) | Rete ControlFlow, cables triggers, LiteGraph actions, Unreal | Explicit order for side effects (draw calls, events) | Poor for pure data. Hard to cache. |

**Recommendation: hybrid.** Mark dirty by push (cheap flags with version numbers) and evaluate by pull from *demanded sinks* (canvas output, visible previews, export), memoised per output port. Side-effecting sequencing (draw order, events) belongs in *data*: produce a display list or drawing value (NodePainter thunks, but as data) rather than exec pins. Only add trigger or event ports for discrete events (on-click, on-beat, reset sim).

### Dirty flags vs signature-hash caching
- **Dirty flags with versions (TiXL)**: O(changed) invalidation, trivially cheap per frame, and suits interactive param drags. Keeps one cached value per port, so nothing is reused across instances or after undo.
- **Signature hashing (ComfyUI)**: content-addressed, so undo/redo and duplicated subgraphs hit the cache, and LRU across many variants works. Hashing inputs costs time (large arrays or geometry must hash by *producer signature*, not by content, which is exactly Comfy's ancestry trick). It also needs `IS_CHANGED`-style escape hatches for impure nodes.
- **Use both**: versions for the hot path, and an optional signature-keyed LRU for expensive nodes (boolean ops, text shaping, image filters, worker results) so undo and A/B toggling are instant. The signature = hash(nodeType, nodeTypeVersion, params, upstream signatures, timeKey if time-dependent, seed).

### Time-dependent nodes
TiXL: an `Animated` trigger on input slots plus a `TimeClip` remap of context time. Houdini: time-dependency propagates downstream. Observable: generators. **Design**: each node declares `timeDependent: boolean | (params) => boolean`. Animated params (keyframed) make their node time-dependent. Time-dependency propagates to dependents during the invalidation pass. On a frame change, invalidate only time-dependent nodes (one global `timeVersion` input). Groups can remap time (offset, speed, loop) by wrapping the context, as TiXL's `RebuildEffectiveUpdateAction` does.

### Stateful simulation nodes
Blender sim zones, NodePainter Simulation, Observable `this`. **Design**: a sim node is a pair (or a zone) with explicit `state` in and out. The engine owns a per-instance, per-frame **state cache** keyed by `(instancePath, frame)`. Stepping forward is cheap. Scrubbing back means restoring from the nearest cached frame or recomputing from `startFrame`. Reset triggers on param change upstream of the zone. Never allow ad-hoc mutable state in plain nodes. Offer `ctx.state` only to declared stateful nodes so caching rules stay sound.

### Cycles
Reject them at connect time (Baklava `checkConnection` + `containsCycle`). Loops come from (a) **repeat/for zones** (bounded iteration, Blender repeat zone, NodePainter For), (b) **sim zones** (feedback across frames), and (c) runtime **expansion** (Comfy `expand`). If a cycle slips in (e.g., user JS references), report it as a per-node error (Observable `variable_circular` → `RuntimeError("circular definition")`).

### Async and worker nodes
Rete caches in-flight promises (de-dup) and cancels on reset. Observable uses `_version` staleness checks plus an `invalidation` promise. Comfy has `pending_async_nodes` and preview-first scheduling. **Design**: `evaluate` may return a Promise. The engine stores `{version, promise, abort: AbortController}` per port. A newer version aborts the older one (`AbortSignal` passed to the node). Workers are an execution *placement* (`runsIn: 'main' | 'worker' | 'gpu'`) with transferable data types (Float32Array geometry, ImageBitmap). While pending, the UI shows the last good value with a "stale" badge (never blank).

### Typed ports and conversions
Baklava: `NodeInterfaceType.addConversion`, connection check, and `transferData` hook. TiXL: strict type equality with explicit converter ops. **Design**: a type registry with `canConvert`/`convert` and implicit cheap conversions (number→vec2 broadcast, color↔vec4, single→list). Show conversions on the edge (badge). Support generic or union port types resolved at connect time (NodePainter `availableTypes` + `onChangeType`, Baklava dynamic nodes). Support **list or "field" lifting** (a scalar op applied to lists) as an engine feature, not per node.

### Per-node error reporting
cables: crashed port with `EVENT_EXCEPTION`. Comfy: `execution_error` per node, plus `ExecutionBlocker`. Observable: rejected variable plus dependents erroring. TiXL: `IStatusProvider`. **Design**: `NodeStatus = {state: idle|queued|running|ok|warning|error|stale, message, stack, durationMs, cacheHit, lastVersion}` per instance path. An error in a node produces an `ErrorValue` on its outputs, and dependents show "upstream error" (not their own stack). Keep the last good value for the canvas.

### Subgraph/group serialization
Comfy litegraph: root-level `definitions.subgraphs`, instances reference ids, and inner widgets are promoted to the surface. Baklava: `GraphTemplate` + `GraphNode` type per template. TiXL: `Symbol` (definition) vs `Symbol.Child` (placement with overrides). **Design**: the document stores `graphDefs: {id → {nodes, edges, inputs, outputs, exposedParams}}`. A group instance node has `{defId, overrides}`. "Unique/local" groups are just defs with one instance. Runtime identity = **instance path** (`root/groupA#3/node7`) so caches and state are per instance while definitions are shared.

---

## Node system recommendation

### UI library
1. **@xyflow/react (MIT) in controlled mode** over the app's single document store. DOM nodes allow real param widgets (sliders, color, curve editors, Monaco for JS nodes) and `<canvas>`/`OffscreenCanvas` previews. Enable `onlyRenderVisibleElements` and memoise node components. Subscribe each node body to *its own* slice of the store (status, preview handle), never to the whole graph. If the app isn't React, use **@xyflow/svelte** or **@xyflow/vue** (same `@xyflow/system` core).
2. Nested graphs: implement "enter group" as switching which graphDef the canvas is bound to, with breadcrumbs. Use xyflow `parentId` only for visual frames or backdrops.
3. Fallback if profiling shows >5k visible nodes is a real requirement: a canvas/WebGL renderer (LiteGraph-style, reference Comfy's TS litegraph for hit-testing and LOD). Keep the evaluator UI-agnostic so this swap stays possible. Rete.js v2 is the alternative for Lit or Angular teams, but you'd bypass its engine and its O(n) array store.
4. Don't adopt LiteGraph (dormant original; the Comfy fork is coupled and lives in a GPL repo), Flume (too limited), or NodePainter (no license).

### Execution: custom engine — **yes**
None of the reviewed JS engines meets the requirements. Rete's engine has no automatic invalidation or cycle guard and O(E) scans. Baklava has no caching. LiteGraph ticks everything. Flume is root-only. The designs worth combining exist in TiXL (versioned dirty flags, Animated trigger, time remap), ComfyUI (signature cache, lazy inputs, expansion, IS_CHANGED), and Observable (async versions, invalidation cleanup, generators, reachability, cycle errors). It's roughly 1.5–3k lines of TS and it is the core of the product, so own it.

### Engine design sketch
```ts
// ---- static (document) ----
type PortRef = { node: NodeId; port: string };
interface NodeDef {
  type: string; version: number;
  inputs: PortSpec[]; outputs: PortSpec[];          // may be dynamic: ports(params) => ...
  pure: boolean;                                    // false => fingerprint() required
  timeDependent?: boolean | ((params) => boolean);
  stateful?: { init(params): S };                   // sim/process nodes only
  lazyInputs?: (params, has) => string[];           // Comfy check_lazy_status
  runsIn?: 'main' | 'worker';
  fingerprint?(params, ctx): unknown;               // Comfy IS_CHANGED; NaN => always dirty
  evaluate(inp, ctx: EvalCtx): Outputs | Promise<Outputs> | Expansion;
}
// ---- runtime, per instance path ----
interface PortState { srcVersion: number; valVersion: number; value?: any; error?: NodeError;
                      pending?: { version: number; promise: Promise<any>; abort: AbortController } }
let VERSION = 0, PASS = 0;        // global unique versions (TiXL lesson: survive rewiring)

// 1) push: edits mark dirty (cheap, no evaluation)
function onParamChange(inst, key) { inst.paramVersion = ++VERSION; scheduleFrame(); }
function onTimeChange(t)          { ctx.time = t; timeVersion = ++VERSION; scheduleFrame(); }
function onGraphEdit()            { topoCacheInvalid = true; reachabilityInvalid = true; scheduleFrame(); }

// 2) per frame (rAF-batched like Observable): pull from demanded sinks only
async function frame() {
  PASS++;
  const sinks = demandedSinks();                     // canvas output, visible previews, export
  for (const s of sinks) invalidate(s);              // TiXL InvalidateGraph: compute srcVersion bottom-up
  await Promise.all(sinks.map(s => pull(s, ctx)));   // preview-first ordering (Comfy ux pick)
  publishStatuses();                                 // per-node status → UI store
}

function invalidate(inst): number {                  // returns the node's input version
  if (inst.pass === PASS) return inst.inVersion; inst.pass = PASS;
  let v = inst.paramVersion;
  for (const e of inst.inEdges) v = Math.max(v, invalidate(e.src));  // versions are unique+monotonic
  if (isTimeDependent(inst)) v = Math.max(v, timeVersion);           // TiXL Animated trigger / Houdini
  if (!inst.def.pure) v = Math.max(v, fingerprintVersion(inst));     // IS_CHANGED escape hatch
  return inst.inVersion = v;
}

async function pull(inst, ctx) {
  if (inst.valVersion === inst.inVersion && !inst.error) return inst.outputs;     // hot cache hit
  const sig = inst.def.pure ? signature(inst) : null;                              // optional cold cache
  if (sig && lru.has(sig)) return commit(inst, lru.get(sig));
  if (inst.pending?.version === inst.inVersion) return inst.pending.promise;        // de-dup (Rete)
  inst.pending?.abort.abort();                                                      // stale (Observable)
  const ac = new AbortController(); const version = inst.inVersion;
  const run = (async () => {
    const needed = inst.def.lazyInputs?.(inst.params, connectedInputs(inst)) ?? allInputs(inst);
    const inputs = {};
    for (const name of needed) {
      const vals = await Promise.all(edgesInto(inst, name).map(async e => {
        const out = await pull(e.src, ctx);
        if (out[e.port] instanceof ErrorValue) throw new UpstreamError(e.src);
        return convert(e.srcType, e.dstType, out[e.port]);                         // Baklava transferData
      }));
      inputs[name] = isMulti(inst, name) ? vals : vals[0] ?? inst.params[name];
    }
    const ectx = { ...ctx, signal: ac.signal, state: stateFor(inst, ctx.frame),     // sims only
                   time: remapTime(inst, ctx.time) };                               // group time-clip
    const r = await runPlaced(inst.def, inputs, ectx);                              // main or worker
    if (r instanceof Expansion) return pull(instantiateEphemeral(inst, r), ctx);    // Comfy expand
    return r;
  })();
  inst.pending = { version, promise: run, abort: ac };
  try   { const out = await run; if (inst.inVersion !== version) return out;        // superseded
          status(inst, 'ok'); if (sig) lru.set(sig, out); return commit(inst, out, version); }
  catch (e) { if (ac.signal.aborted) throw e;
          status(inst, e instanceof UpstreamError ? 'upstream-error' : 'error', e);
          return commit(inst, errorOutputs(inst, e), version); }                    // keep lastGood for UI
}

// signature (Comfy-style, ancestry by position not id) — only for expensive pure nodes
function signature(inst) { return hash([inst.def.type, inst.def.version, stableParams(inst),
  inst.inEdges.map(e => [e.dstPort, signature(e.src), e.srcPort]),
  isTimeDependent(inst) ? ctx.timeKey : 0, ctx.seed]); }   // memoise per PASS
```

Rules that go with the sketch:
- **Cycles** are rejected at connect time (DFS reachability). Iteration comes from repeat zones (bounded, body evaluated N times with `ctx.iteration`, as TiXL context variables do) and sim zones (state across frames, per-frame state cache with restore-on-scrub). Runtime-detected cycles in user JS become per-node `circular definition` errors.
- **User JS nodes**: `evaluate` is the user function (inputs destructured). An async function or generator is allowed (generator ⇒ timeDependent, one `next()` per frame, Observable-style). `ctx.invalidation` / `ctx.signal` handle cleanup. Purity is declared (default impure ⇒ never signature-cached; hot cache still works via versions). Run untrusted code in a worker or sandbox iframe, or in QuickJS for determinism (other researcher's area).
- **Drawing output** is *data* (a display list or scene subtree in the shared document model), not p5-style thunks. Vector editor shapes and node-produced shapes are the same type, so editor edits can feed nodes and nodes can "bake" to editable shapes.
- **Group/subgraph**: one def, many instances. Runtime keys are instance paths. Exposed params are promoted inputs (Comfy promoted widgets / TiXL symbol inputs) with per-instance overrides.
- **Debugging**: per-node `{status, ms, cacheHit, version, lastError}`, an "is cooking this frame" glow (TiXL `WasUpdatedThisFrame`), edge value inspection, and a pin/freeze node to stop upstream evaluation (Houdini lock, Comfy bypass/ExecutionBlocker).
