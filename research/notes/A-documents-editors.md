# A — Document models & editor architectures (source-code research)

Date: 2026-12-08. Researcher: Area A (documents/editors).
Clones (blob-less, shallow) under `scratchpad/repos/`: `graphite/`, `penpot/` (sparse), `pixieditor-A/` (sparse), `nodebox-A/`, `blender/` (sparse, depth 1).
Every path/symbol below was opened in the checkout unless marked **[unverified]**. Note: `pixieditor/` and `nodebox/` folders in the shared repos dir are broken/partial checkouts from an interrupted clone; I used `pixieditor-A/` and `nodebox-A/`.

---

## 1. Graphite — https://github.com/GraphiteEditor/Graphite (DEEPEST)

### Identity, license, maintenance
- URL verified (cloned). Rust (editor + node graph, compiled to WASM), Svelte 5 + Vite 8 frontend (`frontend/package.json`: `"svelte": "^5.55.1"`, `"vite": "^8.0.3"`).
- **License: `MIT OR Apache-2.0`** — root `LICENSE-MIT` + `LICENSE-APACHE`; `Cargo.toml:78 license = "MIT OR Apache-2.0"`, every crate uses `license.workspace = true`; `frontend/package.json:40 "license": "MIT OR Apache-2.0"`. Sub-libraries `libraries/dyn-any`, `libraries/rawkit` carry their own MIT+Apache pairs. (From memory, Graphite was Apache-2.0-only in earlier years — the dual license is what the current tree says; history of the change **[unverified]**.) Third-party license tooling: `about.toml`, `deny.toml`, `tools/third-party-licenses`.
- Maintenance: HEAD `258e4bc` on **2026-12-07** ("Compile only the newest queued graph update in the node runtime (#5100)"); the last 30 commits span 2026-12-01 → 2026-12-07 → very active. `git ls-remote --tags` shows only one tag, `latest-stable` (releases are not semver-tagged in git; GitHub Releases page not checked **[unverified]**).
- Vello: pinned to a fork (`Cargo.toml:324-326`, `vello_gpu`/`vello_common` from `github.com/Keavon/vello.git`), `wgpu = 30`, `kurbo 0.13`, `usvg 0.49`.

### Architecture map (real paths)
```
editor/src/dispatcher.rs                      Dispatcher::handle_message — message queue, dedupes FRONTEND_UPDATE_MESSAGES
editor/src/messages/                          message tree: portfolio/, tool/, frontend/, animation/, input_mapper/, …
  portfolio/document/document_message_handler.rs   (5549 lines) transactions, undo, layer ops
  portfolio/document/graph_operation/              GraphOperationMessage + ModifyInputsContext (tool-level graph edits)
  portfolio/document/utility_types/network_interface.rs + network_interface/*  NodeNetworkInterface (THE document API)
  portfolio/document/utility_types/document_metadata.rs   DocumentMetadata, LayerNodeIdentifier, NodeRelations
  portfolio/document/document_history.rs           DocumentHistory (undo via CRDT storage)
  portfolio/sync/, portfolio/history/              collaboration + History panel
  portfolio/document_migration.rs (6727 lines)     legacy-format migrations
editor/src/node_graph_executor.rs + node_graph_executor/runtime.rs   NodeGraphExecutor (editor side) / NodeRuntime (runtime thread)
node-graph/graph-craft/src/document.rs         DocumentNode, NodeInput, NodeNetwork, DocumentNodeImplementation
node-graph/graph-craft/src/proto.rs            ProtoNetwork/ProtoNode, stable_node_id()
node-graph/graph-craft/src/compiler/{flatten,lowering,scope}.rs, graphene_compiler.rs   Compiler::compile_single
node-graph/graph-craft/src/runtime_delta.rs    RuntimeDelta
node-graph/preprocessor/                       Preprocessor::preprocess (expands definitions etc.)
node-graph/interpreted-executor/src/dynamic_executor.rs   DynamicExecutor, BorrowTree
node-graph/nodes/{gcore,gstd,vector,raster,blending,transform,repeat,text,path-bool,brush,math,…}   node impls
node-graph/node-macro/                         #[node_macro::node] proc-macro
node-graph/libraries/{core-types,graphic-types,vector-types,rendering,animation,wgpu-executor,…}
node-graph/rfcs/{document-format.md, document-format-migrations.md, fine-grained-context-caching.md, async-execution-model.md}
document/{graph-storage,format,container,live,loader,migrations,peer-transport}   NEW .gdd format + CRDT + WebRTC sync
frontend/wrapper/src/editor_wrapper.rs         wasm-bindgen boundary (EditorWrapper)
frontend/src/{stores,managers,components}      Svelte UI
```

### Core data structures
`node-graph/graph-craft/src/document.rs`:
```rust
pub struct DocumentNode {
    pub inputs: Vec<NodeInput>,
    pub call_argument: Type,                 // type the node is *called with* (the Context)
    pub implementation: DocumentNodeImplementation,
    pub visible: bool,                       // hidden => replaced by passthrough at flatten
    #[serde(skip)] pub compile_metadata: Option<NodeCompileMetadata>,
    #[serde(skip)] pub original_location: OriginalLocation,
}
pub enum NodeInput {
    Node { node_id: NodeId, output_index: usize },
    Value { tagged_value: MemoHash<TaggedValue>, exposed: bool },   // constant (TaggedValue = big serde enum)
    Import { import_type: Type, import_index: usize },             // from parent network
    Scope(Cow<'static, str>),                                       // injected by an ancestor network
    Reflection(DocumentNodeMetadata),                               // node path / source id
}
pub enum DocumentNodeImplementation { Network(NodeNetwork), Definition(NetworkId), ProtoNode(ProtoNodeIdentifier) }
pub struct NodeNetwork {
    pub exports: Vec<NodeInput>,
    pub nodes: FxHashMap<NodeId, DocumentNode>,
    pub scope_injections: FxHashMap<String, (NodeId, Type)>,
    pub definitions: FxHashMap<NetworkId, NodeNetwork>,   // shared subgraph table (new)
    #[serde(skip)] pub generated: bool,
}
```
Note: inputs are **only** inputs — no explicit "edges" list; a wire is `NodeInput::Node` on the consumer. Constants live inline in the input slot (`exposed` decides whether it shows as a connector or only in the Inspector).

Editor wrapper, `editor/src/messages/portfolio/document/utility_types/network_interface.rs`:
```rust
pub struct NodeNetworkInterface {
    network: Guarded<MemoNetwork>,                      // compute graph (only mutated via setters)
    network_metadata: Guarded<NodeNetworkMetadata>,     // editor UI metadata (positions, names, layer-ness)
    #[serde(skip)] document_metadata: DocumentMetadata, // derived: layer tree, click targets, transforms
    #[serde(skip)] pub resolved_types: ResolvedDocumentNodeTypes,
    #[serde(skip)] transaction_status: TransactionStatus,
    #[serde(skip)] deltas: store::DeltaLog,             // "what the writes since last drain changed"
    ...
}
```
Doc comment: "All network modifications should be done through this API". The `store/` submodule (`accessors.rs`, `cursor.rs`, `delta_log.rs`) makes every write emit a delta ("impossible to write without saying what was written").

Graphic data (`node-graph/libraries/…`): `List<T> { element: Arc<Vec<T>>, attributes: Attributes }` and `Item<T> { element: T, attributes: ItemAttributeValues }` (`core-types/src/list.rs:1363,1780`); `pub enum Graphic { None, Graphic(Box<Item<Graphic>>), Vector(Box<Item<Vector>>), RasterCPU, RasterGPU, Color, Gradient, Generator, Text(Item<String>) … }` (`graphic-types/src/graphic.rs:22`); `pub struct Vector(pub List<DVec2>)` — "a pool of control points … paths weave into curves", per-point data (stable `ATTR_ID`) as attributes (`vector-types/src/vector/vector_types.rs:18-21`). i.e. Graphite has converged on a **Blender-like attribute model** (element + named attributes, `ATTR_TRANSFORM`, `ATTR_OPACITY`, `ATTR_PATHS`…).

### Layers ARE nodes — how the Layers panel is derived
- A layer is an ordinary `DocumentNode` (a "Merge" network node — `ModifyInputsContext::create_layer` → `resolve_network_node_type("Merge")`, `graph_operation/utility_types.rs:64`) whose persistent editor metadata is `NodeTypePersistentMetadata::Layer(LayerPersistentMetadata { position: LayerPosition })` (`network_interface/types.rs:885-944`). Layer vs node is purely metadata + layout convention.
- Layer content is the chain feeding the layer's **secondary** input (e.g. `insert_vector` builds Path → Transform → Fill → Stroke nodes, `graph_operation/utility_types.rs:150-172`); the layer's **primary** input is the layer stacked below it (the "stack").
- `NodeNetworkInterface::load_structure` (`network_interface/structure.rs:58`) walks upstream from the root export using `FlowType::PrimaryFlow` / `FlowType::HorizontalFlow` (`types.rs:67-78`) and fills `DocumentMetadata.structure: HashMap<LayerNodeIdentifier, NodeRelations>`; `NodeRelations { parent, previous_sibling, next_sibling, first_child, last_child }` (`document_metadata.rs:723`). `LayerNodeIdentifier(NonZeroU64)` with `ROOT_PARENT` = NodeId(0)+1 (`document_metadata.rs:419-437`).
- So the layer tree is a **derived, cached view** over the graph; there is a TODO in `DocumentMetadata` admitting the risk: "To avoid storing a stateful snapshot of some other system's state (which is easily to accidentally get out of sync) …".

### Traced end-to-end: Path tool inserts a point on a segment
1. Tool: `ClosestSegment::adjusted_insert` (`editor/src/messages/tool/common_functionality/shape_editor.rs:264`) generates new `PointId`/`SegmentId`s and pushes `GraphOperationMessage::Vector { layer, modification_type: VectorModificationType::InsertPoint{..} }` then `InsertSegment{..}` messages to `responses`.
2. `GraphOperationMessageHandler` (`graph_operation_message_handler.rs:167`) → `ModifyInputsContext::new_with_layer(layer, …).vector_modify(t)`.
3. `ModifyInputsContext::vector_modify` (`graph_operation/utility_types.rs:998`) finds the layer's upstream **Path proto-node** (`graphene_std::vector::path::IDENTIFIER`), calls `network_interface.vector_modify(&path_node_id, t)`, then queues `InspectorMessage::Refresh` and `NodeGraphMessage::RunDocumentGraph`.
4. `NodeNetworkInterface::vector_modify` (`network_interface/mutations.rs:56`) edits input #1 in place: the `TaggedValue::VectorModification(modification)` constant, calling `modification.modify(&t)`, then `transaction_modified()`. **The user's direct-manipulation edit is stored as a delta value (`VectorModification { points, segments, add_g1_continuous, remove_g1_continuous, path_breaks … }`, `vector_modification.rs:526`) inside a node input.**
5. `RunDocumentGraph` → `PortfolioMessage::SubmitGraphRender` (`node_graph_message_handler.rs:2017`) → `NodeGraphExecutor::submit_node_graph_evaluation` → `update_node_graph` (`node_graph_executor.rs:298`): hashes `network_interface.network_hash() + resources hash`; if changed, clones the document network, `prepare_network` (previews/layer paths), sends `GraphRuntimeRequest::GraphUpdate` over a channel to the runtime.
6. `NodeRuntime::update_network` (`runtime.rs:622`): `wrap_network_with_render_node_in_scope` → `Preprocessor::preprocess` → `Compiler{}.compile_single` (flatten/lower to `ProtoNetwork`) → `DynamicExecutor::insert(proto_network)`.
7. `BorrowTree::update` (`dynamic_executor.rs:315`) only `push_node`s proto nodes whose id is new; ids are **content hashes** (`ProtoNode::stable_node_id`, `proto.rs:147`: hash of identifier + construction args + call argument), so unchanged upstream subgraphs keep their live node instances (and their memo caches); orphans freed by `free_orphaned_nodes`.
8. Evaluation: the `path` node (`node-graph/nodes/vector/src/vector_modification_nodes.rs:10`, `#[node_macro::node(..., memoize, version(2))] fn path(_ctx, content: Item<Vector>, modification: Item<Box<VectorModification>>, #[node_path] …) -> Item<Vector>`) applies the modification to the incoming geometry. Rendering via `Render` trait (`node-graph/libraries/rendering/src/renderer.rs:3367`: `render_svg(&self, &mut SvgRender, …)`, `render_to_vello(&self, &mut VelloSceneBuilder, …)`, `add_upstream_click_targets` — click targets are collected during render and fed back into `DocumentMetadata.click_targets`).
9. Results return to the editor (`poll_node_graph_evaluation`, `node_graph_executor.rs:509`), which produces `FrontendMessage`s; `EditorWrapper::dispatch` (`frontend/wrapper/src/editor_wrapper.rs:122`) calls `editor.handle_message`, filters through `intercept_frontend_message`, and `send_frontend_message_to_js` serializes each `FrontendMessage` with `serde_wasm_bindgen` and calls a single JS callback `(messageType, data)`; Svelte stores (`frontend/src/stores/*.ts`, `subscriptions-router.ts`) subscribe by message name.

### Caching / memoization
- `memoize` node (`node-graph/nodes/gcore/src/memo.rs`): caches **one** (hash(input Context) → output) pair; nodes flagged `memoize` in the macro get one inserted.
- Context = `Option<Arc<OwnedContextImpl>>` carrying footprint (viewport transform/resolution), real time, animation time, index, varargs (`core-types/src/context.rs`). Nodes declare needed features via traits (`ExtractFootprint`, `ExtractAnimationTime`, `ExtractIndex`, `ExtractVarArgs`, …); RFC `fine-grained-context-caching.md` describes a compiler pass that nulls unused context features so time changes don't invalidate time-independent nodes (`BorrowTree.context_features` tracks per-node features).
- Animation: `animation_time` node reads `ExtractAnimationTime` (`nodes/gcore/src/animation.rs:66`); keyframe curve types in `node-graph/libraries/animation/src/lib.rs` (`Keyframe { left_handle, knot, interp_behavior }`). Animation is "time is a context feature", not a timeline document.

### Undo / history / serialization
- Transactions: `DocumentMessage::StartTransaction / EndTransaction / CommitTransaction / AbortTransaction / AddTransaction` (`document_message_handler.rs:1713-1766`). Commit → `history.clear_redo()` + `commit_storage_snapshot`. Undo → `DocumentHistoryBackward` (the Pen tool special-cases undo via `DeferMessage::AfterGraphRun`).
- `DocumentHistory` (`document/document_history.rs`) holds a `document_format::GddV1` working copy that "owns the CRDT Session", `undo_notes: VecDeque<UndoNote>` (Retracted / Dropped / Cursor / LineMove) and History-panel moves.
- **New `.gdd` format (RFC `node-graph/rfcs/document-format.md`, crates under `document/`)**: flat `Registry { node_instances: HashMap<NodeId, Node>, networks, resources, peer_users, attributes, removed_* tombstones }`; one `RegistryDelta` enum (`AddNode`, `RemoveNode{snapshot}`, `ChangeNodeInput`, `ChangeNodeAttribute`, `SetNetworkExport`, resource ops, `Merge`, `Other(Value)`…) is "simultaneously a history step, a CRDT op to broadcast to peers, and a recompilation signal". `Delta { id: Rev (blake3 Merkle), parent, author, timestamp (Lamport), kind, reverse: Vec<Prior>, attributes }`. Op-based CRDT, per-field LWW, tombstones, undo restores `Prior`s (not inverse ops), interactions bounded by an `interaction_end` attribute; hot ops vs retired commits; on disk a folder/zip of `manifest.json`, `registry.{json,bin}`, `history.jsonl`, `hot-log.jsonl`, `session.json`, `metadata.jsonl`, `resources/<hash>`. The RFC lists the legacy problem it fixes: "`document_undo_history: VecDeque<NodeNetworkInterface>` clones the whole interface on every gesture." Runtime stays source of truth; `Session::stage_from_runtime` diffs registry vs runtime (O(N) per autosave — acknowledged drawback), with `EditorDelta`/`RuntimeDelta` (`network_interface/editor_delta.rs`, `graph-craft/src/runtime_delta.rs`) being the move toward runtime-native deltas. Proto-node declarations themselves are content-addressed resources. Type-erased `Attributes` (JSON `Value`) so migrations don't need old Rust structs.
- Legacy `.graphite` = serde JSON of runtime structs, migrated by `portfolio/document_migration.rs` (6.7k lines of string replacement + aliases — the cautionary tale).

### Strengths
- One graph is the single source of truth; layers/tools are projections — no dual model drift in the *data*.
- Content-hashed proto ids + memoize + context-feature nulling = incremental re-eval without explicit dirty tracking.
- "Destructive edits as stored modification deltas" (Path node's `VectorModification`) lets direct manipulation coexist with procedural upstream changes (stable `PointId`/`SegmentId` survive upstream edits).
- Delta/CRDT document format unifying undo, sync, migration and incremental compile — the most forward-looking design surveyed.
- Generated node metadata/Inspector from a single function signature (`#[node_macro::node]` with `#[default]`, `#[range]`, `#[unit]`, `#[expose]`).

### Weaknesses
- Enormous complexity: `document_message_handler.rs` 5.5k lines, `node_graph_message_handler.rs` 3.9k, `node_inspector.rs` 4.3k, migrations 6.7k; network_interface split into ~30 files.
- Layer tree is re-derived by graph-walking heuristics (`PrimaryFlow`/`HorizontalFlow`); "layer-ness" is a UI metadata flag; arbitrary graph edits can produce structures the Layers panel can't represent cleanly.
- Whole-network clone + hash + recompile on every edit (mitigated by stable ids, but compile is still global; RFC lists incremental compilation as future).
- Rust trait-generic node system (type-erased `DynAny`, `TaggedValue` mega-enum) — not portable to TS as code; user-scripted nodes would be a hard fit.
- Animation is minimal (time as context input; no timeline/keyframe document model found beyond curve types).

### Reusable ideas for a TS app
1. `NodeInput = Node | Value{value, exposed} | Import | Scope` — inline constants in the input slot; "exposed" toggles param-vs-socket.
2. Path-node pattern: tool edits write a **modification delta keyed by stable element ids** into a node param; downstream procedural ops keep working.
3. Content-hash node instances (identifier + constant args + upstream hashes) to keep caches across recompiles.
4. Context features (`time`, `footprint`, `index`) declared per node → cache keys exclude unused features.
5. Single delta type for undo + collab + persistence; flat node registry with network back-pointer; type-erased attribute buckets with per-key LWW timestamps.
6. One JS callback for all backend→UI messages, name-routed to stores.

**Verdict: STUDY + ADAPT ideas (not code).** License permits reuse, but Rust/WASM node runtime is not a fit for "JS-first, user JS nodes". The RFC `document-format.md` is the single most valuable document in this survey.

---

## 2. Penpot — https://github.com/penpot/penpot

### Identity, license, maintenance
- URL verified (cloned, sparse). Clojure (backend), ClojureScript (frontend), shared `.cljc` in `common/`; new Rust→WASM renderer in `render-wasm/` (Skia via `skia-safe 0.153.3`, Emscripten target).
- **License: MPL-2.0** — root `LICENSE` ("Mozilla Public License Version 2.0"), file headers "This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0" (e.g. `frontend/src/app/main/data/workspace/undo.cljs:1-3`). Verified. File-level copyleft: modified MPL files must stay MPL; can be combined with proprietary code. Notable: `render-wasm/Cargo.toml` depends on `bezier-rs = "0.4.0"` (Graphite's crate).
- Maintenance: HEAD `d31e951` **2026-12-07** (":zap: Don't traverse entire page when updating selection index (#13595)"); ~80 commits 2026-12-03..07 → very active. Latest stable tag **2.19.5**, release candidates up to **2.20.0-RC6**.

### Data model (`common/src/app/common/types/`)
- File: `schema:file {id name revn vern created-at modified-at … data}`; `schema:data {pages [uuid] pages-index components colors typographies plugin-data tokens-lib …}` (`types/file.cljc:82-115`).
- Page: `schema:page {id name index objects default-grids flows guides background …}`; `schema:objects [:map-of uuid shape]` (`types/page.cljc:45-72`) → **flat map id→shape per page**; tree encoded by `:parent-id`, `:frame-id` and children vector `:shapes` (`types/shape_tree.cljc` `add-shape` updates parent `:shapes`).
- Shape: `shape-types #{:frame :group :bool :rect :path :text :circle :svg-raw :image}` (`types/shape.cljc:71`); base attrs `[:id :name :type :selrect :points :transform :transform-inverse :parent-id :frame-id]` (`shape.cljc:171-181`), geometry `[:x :y :width :height]`, generic optional attrs (fills, strokes, blend-mode, shadow, blur, constraints, component-id/shape-ref/touched for components, applied-tokens, plugin-data …). Schemas are **malli** (`[:map …]`), validated hard on the backend only (`#?(:clj (validate-shape …))`).
- Paths: binary `PathData` — 28-byte segments (`types/path/impl.cljc:32 SEGMENT-U8-SIZE 28`), layout documented in `render-wasm/docs/serialization.md` (u16 command, u16 flags, 6×f32).

### Changes system (`common/src/app/common/files/changes.cljc`, 1375 lines)
- `schema:change` is a `:multi` dispatching on `:type`: `:add-obj {id obj page-id frame-id parent-id index}`, `:mod-obj {id page-id operations}`, `:del-obj`, `:mov-objects {parent-id shapes index}`, `:reorder-children`, `:reg-objects`, `:fix-obj`, page/color/media/component/typography/token ops, `:set-guide`, `:set-flow`… (`changes.cljc:178-445`).
- `:mod-obj` carries `operations`: `{:type :set :attr k :val v}`, `{:type :assign :value {…}}`, `:set-touched`, `:set-remote-synced` (`changes.cljc:44-71`).
- `(defmulti process-change (fn [_ change] (:type change)))`; `process-changes` = `reduce` over changes, then a second pass for component "touched" propagation (`changes.cljc:483-525`). The same pure function runs on client and server (`.cljc`).
- Builder `changes_builder.cljc`: `empty-changes` → `{:redo-changes [] :undo-changes '()}` (undo is a list so it executes reverse order); `update-shapes` diffs old vs new object attr-by-attr and emits paired `:set` redo/undo operations (`changes_builder.cljc:572-640`).

### Traced: path edit → commit → collaborators
1. `finalize-path-content` (`frontend/src/app/main/data/workspace/path/changes.cljs:26`) compares old vs edited `:content`; emits `dwsh/update-shapes [id] (fn [shape] (-> shape path/convert-to-path (assoc :content new-content) path/update-geometry))`.
2. `update-shapes` (frontend `workspace/shapes.cljs`) uses `pcb/update-shapes` to produce redo/undo changes → `dch/commit-changes` (`data/changes.cljs:324`, options `save-undo?`, `undo-group`, `stack-undo?`, `tags`…).
3. `commit` (`data/changes.cljs:159`) → `apply-changes-localy` (`:106`) applies `process-changes` to local state, syncs WASM renderer if structural (`sync-wasm-structural-changes`), updates indexes in a worker (`update-indexes`), registers undo entry.
4. Persistence (`data/persistence.cljs`): queue → `persist-commit` → `update-file-request` → RPC `:update-file` with `{:revn … :changes-with-metadata [{:commit-id … :changes […]}]}` (`persistence.cljs:898-936`).
5. Backend `sv/defmethod ::update-file` (`backend/src/app/rpc/commands/files_update.clj:175`): row lock (FOR UPDATE), checks `revn` (`:revn-conflict` if client is ahead), applies changes with the same `process-changes`, validates, inserts `file-change` rows, bumps revn, returns `{:revn … :lagged (get-lagged-changes …)}` (changes from others since client's revn), and `send-notifications!` publishes `{:type :file-change … :changes}` on the msgbus topic = file id (`:1020-1044`).
6. Other clients: `handle-file-change` (`frontend/.../workspace/notifications.cljs:352`) re-dispatches `dch/commit {:source :remote :save-undo? false :redo-changes changes :undo-changes []}` — remote changes go through the very same local apply path. `rebase-commits` (`data/changes.cljs:223`) handles pending local commits vs incoming. **Server-ordered op log with revision numbers + last-writer-wins on attributes; no OT/CRDT.**

### Undo (`frontend/src/app/main/data/workspace/undo.cljs`)
- Namespace doc: undo **entries** (`:undo-changes :redo-changes :undo-group :tags`), **transactions** (accumulate many commits into one entry, 20 s timeout `discard-transaction-time-millis`), **groups** (consecutive entries undone together), **actions** (async commits that must undo atomically). `MAX-UNDO-SIZE 50`. Undo replays the stored inverse change list via the same `commit` path. Undo is local-only (per client), expressed as forward changes — so it composes with collaboration.

### Rendering
- Legacy: SVG/React (rumext) rendering in the browser. New `render-wasm/` (Rust + Skia, Emscripten): `render-wasm/src/{render,shapes,state,tiles.rs,wasm.rs}`; `Shape` struct mirrors the CLJS shape (`render-wasm/src/shapes.rs:176`, `id, parent_id, shape_type, children, selrect, transform, fills, strokes, blend_mode, …, bounds: OnceCell, extrect_cache`). Data crosses the boundary in packed binary layouts (`docs/serialization.md`). Two paths: GPU tiled live render and CPU Skia PDF vector export (`docs/rendering_architecture.md`). Frontend bridge: `frontend/src/app/render_wasm/{api.cljs,shape.cljs,deserializers.cljs}`; `shape.cljc` `create-shape` branches on `wasm-enabled?` to build WASM-backed shape objects. Whether WASM rendering is default-on in production **[unverified]** (it's feature-flagged in code).

### Strengths / weaknesses
- + Simplest robust collab model: flat id→object map, small typed op vocabulary, pure `process-changes` shared by client/server, revn-based ordering, remote changes reuse local path. + Schema-validated data. + Undo as inverse change lists (works with multiplayer). + Component/instance model (`shape-ref`, `touched`) is mature.
- − No procedural/node layer at all; every geometry is baked. − Attribute-level `:set` ops are coarse for structured values (whole `:content` path replaced per edit). − ClojureScript; not reusable code for TS. − Two renderers to keep in parity.

### Reusable ideas
Flat `objects` map + `parentId` + ordered `children`; tiny op vocabulary (`add/mod/del/mov` + `set attr`); builder that auto-diffs to produce paired redo/undo ops; undo transactions/groups with timeout; server `revn` + lagged-changes response + pub/sub fan-out; remote ops applied through the same reducer; malli-style schemas for validation & migration.

**Verdict: STUDY (and copy the change-op pattern).** MPL-2.0 allows reuse of files, but language mismatch makes code reuse impractical.

---

## 3. PixiEditor — https://github.com/PixiEditor/PixiEditor

### Identity, license, maintenance
- URL verified (cloned, sparse). C# / .NET, Avalonia UI, rendering through in-house **Drawie** (Skia-based; git submodule `src/Drawie`), `.pixi` format via submodule `src/PixiParser` (separate repo; its license **[unverified]**).
- **License: LGPL-3.0** — root `LICENSE` ("GNU LESSER GENERAL PUBLIC LICENSE Version 3"); `Third Party Licenses/` (incl. ffmpeg per-OS notices). Submodules (PixiDocks, PixiParser, Drawie, ColorPicker) are separate repos with their own licenses **[unverified]**.
- Maintenance: HEAD **2026-11-23** ("Rulers, Guides and units (#1809)"); 30 commits span 2026-10-20 → 11-23 (moderately active). Latest tags `2.1.2.5` (96 tag refs).

### Architecture
- `src/PixiEditor.ChangeableDocument/` — the **model** ("backend"), UI-agnostic: `Changeables/` (Document, NodeGraph, nodes), `Changes/` (command objects), `ChangeInfos/` (notifications), `Actions/`, `DocumentChangeTracker.cs` (undo engine), `Rendering/`.
- `src/PixiEditor/Models/DocumentModels/` — `ActionAccumulator.cs` (batches actions, triggers render), `DocumentUpdater.cs` (`ApplyChangeFromChangeInfo` switch updating ViewModels), `UpdateableChangeExecutors/` (one executor per tool: `VectorPathToolExecutor`, `VectorRectangleToolExecutor`, …).
- `src/PixiEditor.ChangeableDocument.Gen/` source generator: `[GenerateUpdateableChangeActions]`, `[UpdateChangeMethod]` create Action records from Change constructors.

### Node graph + layers
- `NodeGraph` (`Changeables/Graph/NodeGraph.cs`): `List<Node> _nodes`, `Dictionary<Guid,Node> nodeLookup`, `OutputNode`, `Blackboard` (graph variables), cached topological `CalculateExecutionQueue(outputNode)`; `Execute(RenderContext)` runs the queue.
- `Node` (`Nodes/Node.cs`): `Guid Id`, `VecD Position`, typed `InputProperty<T>`/`OutputProperty<T>`, `CacheTrigger` flags (`Inputs | RenderSize | ChunkResolution | Timeline`) and `Execute` skips `OnExecute` when `ExecuteOnlyOnCacheChange && !CacheChanged(context)`; per-node `KeyFrames` (serialized in `DocumentViewModel.Serialization.cs:707`).
- **Layers are nodes too**: `StructureNode : RenderNode` (`Nodes/StructureNode.cs`) with `Opacity`, `IsVisible`, `BlendMode`, `CustomMask`, `Filters` inputs and `RenderInputProperty Background` (the layer below) — same "stack via primary input" trick as Graphite. `LayerNode`, `ImageLayerNode`, `VectorLayerNode`, `FolderNode` (children via `Content` input; `Document.ForEveryMember` walks `FolderNode.ContentInternalName` inputs, `Changeables/Document.cs:154-171`).
- **Field-like inputs**: `FuncInputProperty<T> : InputProperty<Func<FuncContext, T>>` (`Graph/FuncInputProperty.cs`) — an input is a *function of a per-pixel context* (`FuncContext { OriginalPosition, SamplePosition, Size, Builder: ShaderBuilder }`, `Graph/Context/FuncContext.cs`); values can be `ShaderExpressionVariable`s, so chains of math nodes compile into a shader. This is PixiEditor's equivalent of Blender fields. Also a `ShaderNode` with user `ShaderCode` string input.

### Changes / undo (traced: editing a vector shape)
- `Change` (`Changes/Change.cs`): `InitializeAndValidate(Document)`, `Apply(Document, firstApply, out ignoreInUndo)`, `Revert(Document)`, `IsMergeableWith(Change)`; `UpdateableChange` adds `ApplyTemporarily` for live drags.
- `SetShapeGeometry_UpdateableChange` (`Changes/Vectors/SetShapeGeometry_UpdateableChange.cs`): on init, clones `node.EmbeddedShapeData` into `originalData`; `Update(ShapeVectorData)` per mouse move; `ApplyTemporarily` sets data and returns `VectorShape_ChangeInfo(node.Id, affectedArea)` (chunk-level dirty rect); `Apply` commits; `Revert` restores the clone. **Memento-per-change undo.**
- `DocumentChangeTracker` (`DocumentChangeTracker.cs`): `undoStack`/`redoStack : Stack<(ActionSource, List<Change>)>`; processes `IMakeChangeAction`, `IStartOrUpdateChangeAction`, `IEndChangeAction`; automated changes are grouped with user ones on undo/redo.
- Flow: tool executor → actions → `ActionAccumulator.TryExecuteAccumulatedActions` → `DocumentChangeTracker.ProcessActionsSync` → `IChangeInfo` list → `DocumentUpdater.ApplyChangeFromChangeInfo` (ViewModel mirror) → `SceneRenderer.RenderAsync(viewports, affectedAreas.MainImageArea, …)` (`ActionAccumulator.cs:206-245`).

### Serialization
`DocumentViewModel.ToSerializable()` builds a `PixiDocument` (PixiParser types: `PixiEditor.Parser.Graph.NodeGraph/Node/Blackboard`), serializing each node's input `NonOverridenValue` via serialization factories (`Models/Serialization/Factories/*`), keyframes, `AnimationData`, and `SerializeAdditionalData` per node (`DocumentViewModel.Serialization.cs:55-791`).

### Strengths / weaknesses / ideas
- + Clean model/VM separation (ChangeableDocument has no UI deps); + command objects with explicit validate/apply/revert/temporary-apply; + ChangeInfos as the only channel to the UI; + chunk-level affected areas; + `FuncInputProperty` = practical "fields" for raster; + Blackboard (graph-level variables); + per-node keyframes.
- − Memento clones per change (fine for raster chunks/shape data, heavy for big graphs); − no collaboration; − C#/LGPL; − graph and layer stack are intertwined just like Graphite.
- Ideas: `Change{validate, apply, applyTemporarily, revert, mergeableWith}` for interactive drags; ChangeInfo → UI; cache-trigger flags per node; func-typed inputs that compile to shaders.

**Verdict: STUDY-ONLY** (LGPL-3.0, C#). Patterns are directly transferable.

---

## 4. Blender (geometry nodes) — https://github.com/blender/blender

### Identity, license, maintenance
- URL verified (sparse, depth-1 clone of GitHub mirror; canonical repo is projects.blender.org). HEAD `fddb82e` **2026-12-08** — extremely active. C++.
- **License: GPL** — `COPYING`: "Blender uses the GNU General Public License … doc/license/GPL-license.txt … Apart from the GNU GPL, Blender is not available under other licenses." Files carry `SPDX-License-Identifier: GPL-2.0-or-later` (e.g. `functions/FN_field.hh`). `doc/license/` also lists Apache2, BSD, MIT, MPL2, Zlib, LGPL2.1 texts for bundled third-party code. **Do not copy code; ideas only.**

### Lazy-function evaluation (`source/blender/functions/`)
- `FN_lazy_function.hh`: a `LazyFunction` "supports laziness in its inputs and outputs: only outputs that are actually used have to be computed; inputs can be requested lazily". `enum class ValueUsage { Used, Maybe, Unused }`. `Params` API: `try_get_input_data_ptr_or_request(i)` (returns null + schedules the input if not yet available), `get_output_data_ptr(i)` / `output_set(i)`, `get_output_usage(i)`, `set_input_unused(i)`; `LazyFunction::execute_impl(Params&, const Context&)` may be called **several times** (a state machine) — the Switch-node example in the header doc: first request `condition`, then only the chosen branch.
- `FN_lazy_function_graph.hh` (graph of FunctionNodes/sockets), `FN_lazy_function_graph_executor.hh` (multi-threaded executor), `FN_lazy_function_execute.hh`.
- `nodes/intern/geometry_nodes_lazy_function.cc` header: "converts a `bNodeTree` into a lazy-function graph … a lazy-function for every node … linked based on links in the original bNodeTree … If the bNodeTree contains zones, those are turned into separate lazy-functions first … a separate lazy-function graph is created for every zone that is then called by the parent zone or by the root graph." Built once per tree and cached: `ensure_geometry_nodes_lazy_function_graph(const bNodeTree&)` → `GeometryNodesLazyFunctionGraphInfo` (`NOD_geometry_nodes_lazy_function.hh:427-511`).

### Fields (deferred per-element functions) — `FN_field.hh`, `FN_field_evaluation.hh`, `BKE_geometry_fields.hh`
- "A `Field` represents a function that outputs a value based on an arbitrary number of inputs. The inputs for a specific field evaluation are provided by a `FieldContext`." Fields form a DAG: `GField` → `FieldOperation` (wraps a `mf::MultiFunction` + input `GField`s) or `FieldInput` (leaf: `get_varray_for_context(const FieldContext&, const IndexMask&, ResourceScope&)`). Evaluation converts the field tree to a multi-function procedure; `FieldEvaluator` evaluates several fields together to share sub-fields. `FieldHashDeep` gives semantic hashing.
- Geometry contexts: `MeshFieldContext(mesh, AttrDomain)`, `CurvesFieldContext`, `PointCloudFieldContext`, `InstancesFieldContext`, `GeometryFieldContext` (`BKE_geometry_fields.hh:33-154`); inputs like `AttributeFieldInput` read a named attribute in that context.
- Traced node: `node_geo_set_position.cc:138 node_geo_exec`: extracts `GeometrySet` plus `Field<bool> Selection`, `Field<float3> Position`, `Field<float3> Offset`; fast-paths constants (`offset_field.depends_on_input()`, `is_constant`); builds `FieldOperation::from(get_add_fn(), {position_field, offset_field})`; then for each component evaluates it in that component's context (`MeshFieldContext(*mesh, AttrDomain::Point)`, etc.). **The node that consumes geometry decides where/over which domain the field is evaluated.**
- Socket "shape" (single value vs field) is inferred: `node_tree_update.cc` calls `update_from_field_inference` and `node_structure_type_inferencing::update_structure_type_interface` (`:682-688`), which drive socket display (diamond vs circle).

### Anonymous attributes
- `BKE_anonymous_attribute_id.hh`: anonymous attributes are named with `.a_` prefix (`attribute_name_is_anonymous`), generated via `hash_to_anonymous_attribute_name`; `ProcessAllAttributeExceptAnonymous` filter. They let a node output a field ("which points were created by Extrude") that refers to data stored on the geometry, with lifetimes managed so unused anonymous data is not propagated (simulation input `PassThrough` "removes data incompatible with simulations (like anonymous attributes)").

### Zones (simulation / repeat / for-each / closure)
- `BKE_node_tree_zones.hh`: `bNodeTreeZone { index, depth, input_node_id, output_node_id, parent_zone, child_zones, child_node_ids, border_links }` — a zone = paired input/output nodes bracketing a subgraph; computed by `node_tree_zones.cc`.
- Simulation (`NOD_geometry_nodes_lazy_function.hh:56-128`): `sim_input::Behavior = PassThrough | UseCache{delta_time…}`, `sim_output::Behavior = PassThrough | StoreNewState{store_fn} | ReadSingle{BakeValues} | ReadInterpolated{mix_factor, prev, next} | ReadError`; `SimulationZoneBehavior {input, output, data_block_map}`; the caller (modifier) decides per frame via `GeoNodesSimulationParams`. Lazy functions `LazyFunctionForSimulationInputNode` / `…OutputNode` (`node_geo_simulation.cc:142,380`) switch on that behavior. Bake data: `BKE_bake_items_serialize.hh`, `BKE_bake_items_paths.hh`.
- Repeat zone (`geometry_nodes_repeat_zone.cc`): body is a lazy-function graph executed per iteration with a per-iteration `ComputeContext` (`RepeatBodyNodeExecuteWrapper`), side-effect provider for logging. For-each-element zone (`geometry_nodes_foreach_geometry_element_zone.cc`), closures/bundles (`geometry_nodes_closure*.cc`, `geometry_nodes_bundle.cc`).
- Inverse evaluation (`NOD_inverse_eval_run.hh`): `SocketToUpdate {context, socket, multi_input_link, new_value}` — "Try to change socket/node/modifier values so that the given sockets will have a specific value" (used by gizmos). Relevant to "edit the output, write back into params".

### Node tree update (`blenkernel/intern/node_tree_update.cc`)
- Changes are **tagged** with `eNodeTreeChangedFlag` (`NTREE_CHANGED_NODE_PROPERTY`, `_LINK`, `_REMOVED_NODE`, `_SOCKET_PROPERTY`, `_INTERNAL_LINK`, `_PARENT`…, `:79-90`); `NodeTreeMainUpdater::update_rooted` propagates through dependent trees (node groups), runs inferencing passes (fields, structure types, enums), and decides whether outputs changed (to avoid re-evaluating dependents); flags cleared at the end (`:2237-2245`). Zones are noted to "propagate changes from the input node to the output node" (`:2078`).

### How a 2D TS engine could adapt fields & zones
- **Fields**: represent a field as an expression DAG (`{kind:'input', name:'position'|'index'|'attr:foo'}` | `{kind:'op', fn, inputs}` | `{kind:'const'}`), never as arrays. Nodes that *own* geometry (Set Position, Instance on Points, Set Fill) evaluate fields over a 2D domain (`points`, `segments`, `paths/subpaths`, `instances`, `layers`) by building a `FieldContext` that maps inputs to typed arrays. Compile the DAG to a single JS closure (or WGSL/GLSL for raster) per (field-hash, domain) and cache by deep hash (like `FieldHashDeep`). Constant-folding fast paths (`is_constant`, `depends_on_input`) are cheap and important. Infer socket "single vs field" at graph-edit time and show it in the UI. A user JS node can be either a "value node" (runs once) or a "field function" (`(ctx: {index, position, attr(name)}) => value`, vectorized by the engine).
- **Anonymous attributes**: let nodes output selections/fields that reference per-element data they created (e.g. "outline points from Offset Path") by writing hidden attributes with generated ids on the geometry and returning a field that reads them; strip at boundaries (export, cache, simulation).
- **Zones**: input/output node pairs as explicit document objects (`Zone{inputNode, outputNode, kind:'repeat'|'simulation'|'forEach', stateSockets}`), validated so no link crosses the border except declared state/border links. Repeat = bounded loop over a sub-graph with typed state; For-each = map over elements/instances; Simulation = stateful frame-to-frame state with a per-frame `Behavior` chosen by the timeline (pass-through, compute-and-store, read cached, interpolate cached), backed by a bake cache keyed by frame. This gives first-class procedural animation (particles, growth) on top of keyframe animation.
- **Laziness**: implement Switch/conditional/LOD nodes with request-on-demand inputs (async/generator-based node `execute` that `yield`s input requests) so branches not taken are never evaluated.

**Verdict: STUDY-ONLY (GPL).** The conceptual models (lazy functions, fields, zones, simulation behaviors, change tagging) are the gold standard to re-implement.

---

## 5. NodeBox — https://github.com/nodebox/nodebox

### Identity, license, maintenance
- URL verified (cloned `nodebox-A/`). Java (Swing UI), node functions in Java, Python (Jython) and Clojure (`function/{JavaLibrary,PythonLibrary,ClojureLibrary}.java`).
- **License: GPL-2.0** — `LICENSE.txt` ("GNU GENERAL PUBLIC LICENSE Version 2, June 1991").
- Maintenance: revived — HEAD **2026-11-04** ("Merge pull request #564 … release-3.2.0"), commits through Sep–Nov 2026; tags `v3.1.0`, **`v3.2.0`**. Has an `AGENTS.md` (recent AI-assisted maintenance).

### Node / network model
- `nodebox/node/Node.java`: **immutable** `final class Node` with `prototype` (prototype-based inheritance!), `name, category, description, image, function` (e.g. `"corevector/copy"`), `position`, `ImmutableList<Port> inputs`, `outputType`, `Port.Range outputRange`, `isNetwork`, `ImmutableList<Node> children`, `renderedChildName`, `ImmutableList<Connection> connections`, `handle`, `isAlwaysRendered`. All mutation via `withX(...)` returning new nodes.
- `Port.java`: `name, type, label, childReference (published port), widget, range (VALUE|LIST), value, min/max, menuItems`.
- Library format `.ndbx` XML, `NodeLibrary.CURRENT_FORMAT_VERSION = "21"` with `NodeLibraryUpgrades.java`. Example (`libraries/corevector/corevector.ndbx:57`): `<node function="corevector/copy" handle="corevector/translateHandle" name="copy" prototype="filter" outputRange="list"> <port name="copies" range="value" type="int" …/>`.
- Graphics types (`nodebox/graphics/`): `Point`, `Path`, `Contour`, `Geometry`, `Color`, `Text`, `Image`, `Canvas`, renderers `SVGRenderer`, `PDFRenderer`, `CSVRenderer`.

### Evaluation & list matching (`NodeContext.java`)
- Pull-based from the network's `renderedChild`: `renderNode(path, argumentMap)` → if network, `renderChild` of rendered child; else `invokeNode`. Every port evaluates to a **List**.
- **List matching** (`buildArgumentMaps`, `:494`): for VALUE-range ports, the node is invoked `max(len)` times, each port value picked with `wrappingGet(list, i % size)` (cycling shorter lists); LIST-range ports receive the whole list; if any list is empty → zero invocations. Results concatenated. Doc example: `{alpha:[1..5], beta:["a","b"], gamma:[true]}` → 5 calls with beta cycling a,b,a,b,a.
- Caching: per-render memo `nodeArgumentsResults` keyed by `(network, node, argumentMap)`; cross-render `RenderCache` keyed by `(node value-identity, identities of connected input result lists)` — **identity-based structural sharing** makes unchanged subgraphs hit; file-read dependencies tracked via `FileStamp`s; a verify mode recomputes and compares (`ResultSnapshot`).
- Animation: context data `frame` (`DEFAULT_CONTEXT_DATA = {"frame": 1.0}`) — time is an input; `TimeDependent` functions. **Stateful nodes**: ports of `TYPE_STATE`; `newState` captured per render, `commitState()` makes outputs the next frame's state (`:156-165`) — a primitive "simulation".

### Undo
- `NodeLibraryUndoableEdit` (`client/NodeLibraryUndoableEdit.java`): "Because the NodeLibrary and all objects below it are immutable the UndoState just has to retain a reference to the given NodeLibrary." Undo = snapshot pointer swap; `NodeBoxDocument.addEdit(command, type, objectId)` coalesces consecutive edits of the same type/object (slider drags). `NodeLibraryController.replaceNodeInPath` rebuilds the path to root (structural sharing).

### Strengths / weaknesses / ideas
- + Clearest minimal model: immutable nodes, prototype inheritance, list-in/list-out with implicit iteration (very approachable for generative designers); + persistent-data undo for free; + multi-language functions; + published ports for subnetworks; + handles (on-canvas manipulators) declared per node.
- − No vector editing/layer model (pure procedural); − Swing/Java; − list matching is implicit and can surprise (cycling); no per-element attributes (fields) — data is lists of objects.
- Ideas: list-range vs value-range ports with auto-broadcast; immutable doc + structural sharing → snapshot undo and identity-keyed caches; `handle` per node for direct manipulation; stateful "state" ports for frame feedback.

**Verdict: STUDY-ONLY (GPL-2.0).** Best reference for the *user-facing semantics* of procedural lists.

---

## Cross-cutting comparison

| | Graphite | Penpot | PixiEditor | Blender GN | NodeBox |
|---|---|---|---|---|---|
| Source of truth | node graph (layers = nodes) | flat object map/tree | node graph (layers = StructureNodes) | node tree (per modifier) | immutable node library |
| Edit unit | message → NetworkInterface setter (emits delta) | change ops (`add/mod/del/mov`, `set attr`) | Change objects (apply/revert) | RNA prop set + tree tags | `withX` + replace path |
| Undo | CRDT delta history w/ `Prior` restore (legacy: whole-interface snapshots) | inverse change lists, groups/transactions | memento per change | global undo (memfile) [not studied] | snapshot pointer |
| Collab | op-based CRDT, WebRTC peer transport (in progress) | server revn + pubsub | none | none | none |
| Eval | compile → proto network, content-hashed ids, memoize, context features | n/a (static) | topological queue + cache triggers | lazy-function graph, multi-threaded, fields | pull, list matching, identity cache |
| Per-element | `List<T>`+attributes, `ATTR_ID` | none | `FuncInputProperty` per-pixel | Fields + attributes + domains | lists |
| License | MIT OR Apache-2.0 | MPL-2.0 | LGPL-3.0 | GPL-2.0+ | GPL-2.0 |

---

## Implications for our document model (recommendations)

1. **Do NOT make layers literally be graph nodes (Graphite/PixiEditor style). Use a document tree whose nodes *reference* graphs — but make the tree itself evaluable as a graph.**
   Evidence: both Graphite (`load_structure` re-derives the layer tree by flow heuristics; `DocumentMetadata` TODO about out-of-sync snapshots) and PixiEditor (`StructureNode.Background` stack chaining) pay a large complexity tax to make a stack/tree out of a DAG, and the Layers panel can't express every graph. Penpot shows a flat `objects` map + `parentId` + ordered `children` is simple, collaborative and fast.
   Recommended shape:
   ```ts
   type Doc = { nodes: Record<Id, SceneNode>; graphs: Record<Id, Graph>; assets; timeline; rootId };
   type SceneNode = { id; parentId; children: Id[]; kind: 'group'|'path'|'text'|'image'|'generator'|'instance';
                      props: Record<string, Param>;           // every prop is a Param (see 3)
                      generator?: { graphId: Id; overrides: Record<portId, Param> };  // procedural content
                      modifiers?: Id[] /* graph ids applied as a stack, like Blender modifiers */ };
   ```
   The *evaluator* compiles the scene tree into an internal DAG (each group = merge, each modifier = graph call) — you get Graphite's "everything is evaluable" without forcing users/Layers panel to see wires. A generator layer's output (many shapes) renders as one layer with optional "expand/bake to real layers".

2. **Every property is a `Param`: `{kind:'const', value} | {kind:'keyframes', track} | {kind:'link', node, output} | {kind:'expr'|'js', source}`** — Graphite's `NodeInput::Value{exposed}`/`Node` idea generalized. This unifies the Illustrator inspector, keyframe animation and procedural drivers on ONE model and makes "keyframe + procedural" composition trivial (a keyframed param can feed a graph; a graph can drive a param).

3. **Direct-manipulation on procedural output = stored modification deltas keyed by stable element ids** (Graphite `path` node + `VectorModification`; Blender inverse-eval for simple params). Give every generated point/segment/instance a stable id (hash of generator node + local index/seed, like Graphite `PointId`/`ATTR_ID`), and store user tweaks as an "edit" node/overlay `{id → delta}` that survives upstream changes.

4. **One op vocabulary for edits, undo, persistence and collaboration** (Penpot changes + Graphite `RegistryDelta`): `addNode/removeNode(snapshot)/setProp(path, value)/move(parent, index)/setGraphInput/...`, each op carrying its inverse (`Prior`). Undo = apply stored inverses (works with multiplayer), grouped by interaction (`interaction_end` / Penpot undo transactions with timeout). Keep the doc flat (id-addressed) so ops never need paths — Graphite's RFC explicitly chose a flat registry for CRDT commutativity. Start with Penpot-style server-ordered revisions (simple), keep ops LWW-per-field-compatible so a CRDT (e.g. Yjs/Automerge or Graphite-style Lamport LWW) can be adopted later. Use immutable structural sharing (NodeBox) so snapshots and identity-keyed caches are cheap in JS.

5. **Evaluation engine**: content-hash every node instance (definition + constant params + upstream hashes) → reuse caches across edits (Graphite `stable_node_id`, NodeBox `RenderCache`); declare per-node context dependencies (`time`, `viewport`, `index`, `random seed`) so the cache key excludes unused features (Graphite context-feature RFC; PixiEditor `CacheTriggerFlags`); support lazy inputs for Switch/conditionals (Blender `ValueUsage`, request-on-demand). Run evaluation in a Worker; send results + dirty regions to the renderer (PixiEditor ChangeInfos with affected areas; Graphite single message callback).

6. **Data types**: adopt an attribute-based geometry (`points/segments/paths/instances` domains + named attribute columns as typed arrays) like Blender and current Graphite (`List<T>` + `Attributes`). Support **fields** as lazy expression DAGs evaluated by the consuming node over a chosen domain (see §4 adaptation), with NodeBox-style list matching as the simple default for non-field list ports (declare per port `range: 'value'|'list'|'field'`).

7. **User JS nodes**: define via a signature-first descriptor (Graphite `#[node_macro::node]` → in TS, `defineNode({inputs:{opacity:{type:'number', default:100, range:[0,100], unit:'%', exposed:false}}, contextDeps:['time'], run(ctx, inputs)})`) so Inspector UI, sockets, type checks and serialization come from one declaration. Allow two flavors: value nodes (run once per call) and field functions (per-element, vectorized/compiled). Persist user code as content-addressed resources (Graphite: "proto-node declarations are resources") so documents pin exact code versions.

8. **Zones for procedural animation**: model repeat / for-each / simulation as explicit input/output node pairs with declared state sockets (Blender `bNodeTreeZone`, `SimulationZoneBehavior`); the timeline picks per-frame behavior (compute+store / read cache / interpolate), with a bake cache. NodeBox's `TYPE_STATE` ports show a minimal version is enough for v1.

9. **Serialization**: versioned JSON with type-erased param bags + explicit migration steps run on the raw JSON before hydration (Graphite RFC rationale vs. its 6.7k-line legacy migration file; NodeBox `NodeLibraryUpgrades`; Penpot `files/migrations.cljc`). Store binary-heavy data (path segments, images, bakes) as content-hashed resources (Penpot 28-byte path segments; Graphite `resources/<hash>`).

10. **Licensing**: Graphite (MIT/Apache) is the only one whose code could be lifted freely (e.g. algorithms, kurbo-based geometry via WASM). Penpot MPL-2.0 permits file-level reuse; PixiEditor LGPL-3.0, Blender GPL-2.0+, NodeBox GPL-2.0 → ideas only.
