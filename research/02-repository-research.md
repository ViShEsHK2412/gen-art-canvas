# 02 — Repository Research

*Research date: 2026-12-08. Method: shallow blob-less `git clone` of each repo, reading source files with `rg`/`git show`, LICENSE files and package manifests, `git log` / `git ls-remote --tags` for activity, npm registry for releases, official docs via web fetch. The GitHub REST API was rate-limited, so star counts and issue statistics were not collected. Full evidence, with file paths and symbols, is in `research/notes/` (A–H). This document is the structured summary. **Verdict** values: Reuse / Adapt / Study / Avoid.*

**Limitations (honest):**
- No repository was *built or run* end-to-end. Traces come from reading source, not from executing it; performance numbers are from source design or third-party pages and are marked as such.
- Windows checkouts of p5.js failed on illegal file names, so only `src/` was read.
- Blender was read from a sparse clone.
- `github.com/evanw/quickjs` and `github.com/retejs/rete-engine` do not exist. The real engine repo is `retejs/engine`.
- `github.com/fontkit/fontkit` is not the canonical repo. The real one is `foliojs/fontkit`.

---

## Contents
1. Complete applications & architecture references — Graphite, RaveAnima, My Motion Studio, Theatre.js, Motion Canvas, Penpot, Blender, NodeBox, PixiEditor, NodePainter, Cavalry, ArtCraft (storytold)
2. Rendering & 2D graphics — PixiJS, Paper.js, p5.js, p5 web editor, Fabric.js, Konva, Two.js, Pts.js, Rough.js, Rune.js, D3/d3-delaunay, SVG.js, canvas-sketch, p5.brush, Hydra
3. Node graph — Rete.js, xyflow, LiteGraph, BaklavaJS
4. Animation — GSAP, Lottie Web, dotLottie, CCapture.js
5. Code editing & execution — Monaco, CodeMirror, esbuild, QuickJS, Endo, Tweakpane, Leva
6. Shaders / GPU — Book of Shaders, glsl-canvas, regl, postprocessing
7. Geometry, fonts, simulation — opentype.js, fontkit, Matter.js
8. Export — FFmpeg.wasm, SVG.js

---

## 1. Complete applications and architecture references

### 1.1 Graphite — https://github.com/GraphiteEditor/Graphite ★ deepest study
- **Language:** Rust (editor + node graph, compiled to WASM); Svelte 5 + Vite frontend.
- **Licence:** MIT OR Apache-2.0 (`LICENSE-MIT`, `LICENSE-APACHE`; `Cargo.toml` workspace licence).
- **Status:** very active; last commit 2026-12-07; the only release tag is `latest-stable`.
- **Architecture:**
  - Message dispatcher: `editor/src/dispatcher.rs`.
  - Document API: `NodeNetworkInterface` in `.../utility_types/network_interface.rs`.
  - Graph data: `node-graph/graph-craft/src/document.rs`, with `DocumentNode`, `NodeInput::{Node, Value{exposed}, Import, Scope, Reflection}` and `NodeNetwork`.
  - Compiler: flatten/lower to `ProtoNetwork` (`proto.rs`, `stable_node_id`).
  - Executor: `interpreted-executor/src/dynamic_executor.rs` (`BorrowTree`).
  - Rendering: `Render` trait → SVG or Vello.
  - Frontend bridge: `frontend/wrapper/src/editor_wrapper.rs`.
- **Data model:** layers ARE nodes ("Merge" network nodes). The Layers panel is derived by `load_structure` walking the graph. Geometry is a `List<T>` with attributes (`ATTR_ID`), which is Blender-like.
- **Traced:** Path tool inserts a point → `GraphOperationMessage::Vector` → `ModifyInputsContext::vector_modify` → the `VectorModification` delta is stored in the Path node's input → `RunDocumentGraph` → recompile (content-hashed ids keep caches) → `path` node applies the delta → render → `FrontendMessage` to Svelte.
- **Undo/serialisation:** new `.gdd` format (RFC `node-graph/rfcs/document-format.md`). A single `RegistryDelta` is at once an undo step, a CRDT op and a recompile signal. The legacy format cloned the whole document per undo step, and needs a 6.7k-line migration file.
- **Strengths:**
  - One source of truth.
  - Content-hash caching.
  - Per-node context features (time, footprint, index).
  - Destructive edits stored as deltas keyed by stable ids.
  - A forward-looking document format.
- **Weaknesses:**
  - Huge complexity (handler files of 4–6k lines).
  - The layer tree is a heuristic projection of the graph.
  - Minimal animation.
  - Rust node system, not a fit for user JS nodes.
- **Reusable ideas:** inline constants in input slots with an `exposed` flag, modification deltas, content-hashed instances, context-feature cache keys, one delta type for undo/collab/persistence.
- **Verdict:** **Study + adapt ideas.** The licence permits code reuse, but the language doesn't fit. Read the RFC first.

### 1.2 RaveAnima — https://github.com/vibecoderkz/raveanima
- **Basics:** TypeScript (Tauri + React desktop app, headless CLI, MCP server). MIT. 4 commits (2026-10-19 → 20). `CLAUDE.md` is present, so it is likely AI-assisted.
- **Architecture:** `packages/core/src/{types, animation, easing, lottie, statemachine, commands, svg-import}.ts`.
- **Data model:** `Track {nodeId; prop: "transform.x"…; keys}`.
- **Animation evaluation:** `evaluate(doc,t)` clones the document and applies tracks without mutating the authored rest pose.
- **Lottie export:** `lottie.ts` (382 lines).
- **Strengths:** a correctly shaped small model; typed commands usable from the UI, CLI and MCP.
- **Weaknesses:** a full-document clone per frame, a linear key search, very young.
- **Verdict:** **Study** (reference sketch only).

### 1.3 My Motion Studio — https://github.com/rodolphe37/my-motion-studio
- **Basics:** React 19 + three.js PWA, MIT, v0.4.1, 36 commits.
- **Animation:** per-layer keyframes (`src/lib/animation.ts`, 117 lines).
- **Export:** `canvas.captureStream` + **MediaRecorder** (real-time, non-deterministic), plus gifenc.
- **Verdict:** **Avoid/Study as a counter-example** for export.

### 1.4 Theatre.js — https://github.com/theatre-js/theatre
- **Basics:** TypeScript monorepo.
- **Licence:**
  - `core`, `dataverse`, `react`, `r3f`, `utils`, `saaz`: **Apache-2.0**.
  - **`studio` and `app`: AGPL-3.0-only** (per-package LICENSE files).
- **Status:** **public repo dormant** since 2024-04-11 ("1.0 moved to a private repo"); npm 0.7.2 (May 2024).
- **Architecture:**
  - `Project → Sheet → SheetObject`.
  - Prop types with per-type interpolators (`propTypes/index.ts`; OKLab colour).
  - `HistoricPositionalSequence.tracksByObject[objKey].trackIdByPropPath`.
  - `BasicKeyframe {position, value, handles[4], connectedRight, type}`.
  - Interpolation in `interpolationTripleAtPosition.ts` (UnitBezier, segment-window cache).
  - Reactive `dataverse` (Atom/prism/Ticker).
  - Studio UI: `SequenceEditorPanel/{DopeSheet, GraphEditor, CurveEditorPopover}`.
- **Strengths:** a path-bound track model and mature dope-sheet/curve UX.
- **Weaknesses:**
  - No expressions, clips, nested sequences or simulations.
  - Wants to own the prop store.
  - Studio is AGPL.
  - Dormant.
- **Verdict:** **Study** the UI. The Apache-2.0 interpolation snippets can be reused with attribution. Avoid as the core.

### 1.5 Motion Canvas — https://github.com/motion-canvas/motion-canvas
- **Basics:** TypeScript.
- **Licence:** MIT; `packages/ffmpeg` declares GPLv3.
- **Status:** dormant (last feature commits 2025-02; npm 3.17.2, Dec 2024). The fork **Revideo** (MIT, v0.11.0, July 2026) is active.
- **Architecture:**
  - Generator scenes (`GeneratorScene.ts`) with a seeded `Random`.
  - Tweens use the thread's fixed frame time.
  - Signals in `core/src/signals`.
  - `PlaybackManager.seek` resets and replays when seeking backward.
  - `Renderer.run` is the export loop.
- **Strengths:** truly deterministic frame-stepped export.
- **Weaknesses:** code is the source of truth (no keyframe document), and the project is dormant.
- **Verdict:** **Study** (determinism, seeded RNG, replay-from-checkpoint).

### 1.6 Penpot — https://github.com/penpot/penpot
- **Basics:** Clojure/ClojureScript, plus a Rust + Skia WASM renderer (`render-wasm/`).
- **Licence:** **MPL-2.0** (root `LICENSE` plus file headers).
- **Status:** very active (2026-12-07; stable 2.19.5, 2.20.0-RC6).
- **Data model:**
  - Flat `objects: id → shape` per page.
  - `parent-id` plus an ordered `:shapes` vector of children.
  - Malli schemas (`common/src/app/common/types/*`).
  - Binary path segments of 28 bytes.
- **Changes:** `files/changes.cljc`. Ops are `:add-obj :mod-obj{operations [:set attr val]} :del-obj :mov-objects …`, and the pure `process-changes` is shared by client and server.
- **Undo:** inverse change lists with transactions and groups (`workspace/undo.cljs`, `MAX-UNDO-SIZE 50`).
- **Collaboration:** server `revn` plus lagged changes plus pub/sub (`rpc/commands/files_update.clj`). Remote changes are applied through the same commit path as local ones.
- **Strengths:** the simplest robust collaborative document model.
- **Weaknesses:** no procedural layer; ClojureScript.
- **Verdict:** **Study + copy the op pattern.**

### 1.7 Blender — https://github.com/blender/blender (geometry nodes, F-curves, compositor)
- **Basics:** C++, **GPL-2.0-or-later**, extremely active.
- **Lazy functions:** `functions/FN_lazy_function.hh` (`ValueUsage {Used, Maybe, Unused}`; `execute_impl` callable several times).
- **Fields:** `FN_field.hh` (`GField`, `FieldOperation`, `FieldInput`, `FieldContext`). Traced in `node_geo_set_position.cc`: the consuming node evaluates the fields over its own domain.
- **Zones:** `BKE_node_tree_zones.hh`. Simulation behaviours in `NOD_geometry_nodes_lazy_function.hh` (`PassThrough | StoreNewState | ReadSingle | ReadInterpolated`). The sim cache is `CacheStatus {Valid, Invalid, Baked}` (`BKE_bake_geometry_nodes_modifier.hh`).
- **Change tagging:** `node_tree_update.cc` (`eNodeTreeChangedFlag`).
- **F-curves and drivers:** `fcurve.cc` (`evaluate_fcurve`); drivers use the fast `BLI_expr_pylike_eval` before falling back to Python.
- **Verdict:** **Study only (GPL).** It is the gold standard for fields, zones, lazy evaluation and sim caching.

### 1.8 NodeBox — https://github.com/nodebox/nodebox
- **Basics:** Java. **GPL-2.0**. Revived: v3.2.0 (2026-11).
- **Model:** immutable `Node` with prototype inheritance (`nodebox/node/Node.java`); the `.ndbx` XML format has an upgrade chain.
- **List matching:** `NodeContext.buildArgumentMaps` runs a node once per element of the longest input list, cycling the shorter lists.
- **Caching and undo:** an identity-based `RenderCache`; undo is a pointer swap to the previous immutable library.
- **State:** `TYPE_STATE` ports carry values between frames.
- **Verdict:** **Study only.** The best reference for approachable list semantics.

### 1.9 PixiEditor — https://github.com/PixiEditor/PixiEditor
- **Basics:** C#/.NET + Avalonia, Skia-based "Drawie". **LGPL-3.0**. Active (2026-11-23, v2.1.2.5).
- **Model:** `PixiEditor.ChangeableDocument`, a UI-agnostic model with a node graph. Layers are `StructureNode`s stacked via a `Background` input.
- **Changes and undo:** `Change{InitializeAndValidate, Apply, ApplyTemporarily, Revert, IsMergeableWith}`, driven by `DocumentChangeTracker` undo stacks.
- **Field-like inputs:** `FuncInputProperty<T>` per-pixel inputs compile to shaders.
- **Caching:** `CacheTriggerFlags` per node.
- **Verdict:** **Study only.**

### 1.10 NodePainter — https://github.com/grifdail/NodePainter
- **Basics:** TypeScript, React 18, zustand, p5. Very active.
- **Licence: no LICENSE file in the repo**, so all rights are reserved by default.
- **Evaluation:** pull per frame, uncached. Draw nodes return thunks that perform the drawing.
- **State:** `frameBlackboard` holds per-frame state.
- **Export:** GIF, MP4 and PNG-zip only. I found **no p5 code export**.
- **Verdict:** **Study** as product inspiration only. No code reuse.

### 1.11 Cavalry — https://cavalry.studio, https://cavalry.studio/docs/ (proprietary; docs only)
- **Model (docs: "node based under the hood"):** Behaviours, Utilities, Distributions, Falloffs, JS layers and Effects are ordinary rows in the Scene Tree. The Dependency Graph is an editable node view of the *same* connections.
- **Connections:**
  - "An attribute can have several outputs but can only have one input." Keyframes count as that input, so connecting over a keyframed attribute **discards the keyframes**.
  - List attributes (shapes, deformers, filters, falloffs) accept many inputs.
  - Connections can carry ExprTk math expressions.
- **Context:** the Duplicator re-asks its inputs once per index; Stagger feeds a per-copy time offset; time is a connectable input.
- **Behaviours:** a shared Strength, Graph and Falloff stack.
- **Keyframes:** 8 interpolation types, keyframe layers, Magic Easing, Bake.
- **Simulation:** Particles (experimental, cache file) and Box2D dynamics. Scrubbing semantics are undocumented.
- **JavaScript:**
  - The engine is not documented.
  - `ctx`/`cavalry`/`def` modules, with dynamic attributes `n0, n1…`.
  - Scripts re-run every frame in a shared global scope (`var` globals persist), which is a determinism hazard.
  - `load()` "is not a module loader".
- **Shaders:** SkSL Shader/Filter layers (float uniforms).
- **Export:**
  - `.cv` is JSON with an undocumented schema.
  - Lottie export drops filters, procedural shaders, editable text, looping curves and mattes.
  - SVG export is a frame sequence.
  - The WASM web player can't run JS layers and is "on hold".
- **Verdict:** **Study** (the closest commercial analogue). Adopt: procedural layers in one tree with the graph as a view, one input per attribute, attribute-first wiring, time as an input, the Strength/Graph/Falloff contract. Improve on: sandboxed ESM user code, defined scrub semantics for state, keeping keyframes when connecting, and an exported runtime that runs the same JS.

### 1.12 ArtCraft suite (storytold) — https://github.com/storytold
*See §9 (added after the dedicated research pass).*

---

## 2. Rendering and 2D graphics

### 2.1 PixiJS — https://github.com/pixijs/pixijs ★
- **Basics:** TypeScript, **MIT**, v8.23.0 (2026-11-11), monthly releases, about 282 KB gz.
- **Renderers:** WebGL2 by default (`autoDetectRenderer.ts` priority webgl → webgpu → canvas); a Canvas2D renderer is back.
- **Instructions:** `RenderGroup` caches `InstructionSet`s, and `validateRenderables` only rebuilds what changed.
- **Graphics:** `GraphicsContext` → `GraphicsPath` → `ShapePath`.
  - Curves are flattened in `buildAdaptiveBezier.ts` with **`const scale = 1; // TODO`**, i.e. independent of zoom.
  - Fills use earcut (`triangulateWithHoles.ts`); strokes use `buildLine.ts`.
  - There are no core dashes. HHAA antialiasing is available via `SmoothGraphics`.
- **Text:** rasterised by `CanvasTextGenerator.ts`, or MSDF, or HTML.
- **Filters:** GLSL plus WGSL (`Filter.from`). Advanced blends are back-buffer filters.
- **Hit testing:** a tree walk with no spatial index.
- **Extract and textures:** `ExtractSystem`, `RenderTexture`.
- **Traced:** `GraphicsContext.onUpdate` → `ViewContainer.onViewUpdate` → `RenderGroup.onChildViewUpdate` → `validateRenderable` → `updateGpuContext`, which **re-tessellates the whole context** → batches → draw.
- **Verdict:** **Reuse** as the GPU display/effects compositor, fed by our kernel.

### 2.2 Paper.js — https://github.com/paperjs/paper.js ★
- **Basics:** **TypeScript rewrite**, MIT.
- **Releases:** 0.13–0.17 (Oct–Nov 2026); **1.0.0-rc.1 published 2026-12-04** (confirmed on the npm registry: `next` tag). In the depth-30 clone, 27 of 30 commits are by Jürg Lehni, so the bus factor is 1.
- **Booleans:** a new engine in `src/boolean/graph.ts` (createGraph → cutCurves → mergeVertices → … → traceGraph). The old `PathItem.Boolean.js` is gone.
- **Offset and strokes:** `src/offset/*` (offset, outline, dash, join, cap), plus `StrokeProfile` for variable width.
- **Text:** `src/text/*` (point, area and path text).
- **Item-free entry points:** `paper/boolean`, `paper/offset`, `paper/smoothing` and `values/*` work on `PathValues` and **need no DOM or canvas**.
- **Hit testing:** `path/hitTest.ts` is analytic.
- **Hosting:** `paper/hosted` (`Host` interface) lets an external document own the data.
- **Rendering:** Canvas2D only.
- **Verdict:** **Adapt.** Use the item-free kernel behind an adapter, pinned and fuzz-tested. Do not use Items or Project as the document.

### 2.3 p5.js — https://github.com/processing/p5.js
- **Basics:** JavaScript, **LGPL-2.1** (`license.txt`). 2.4.0 (2026-11-11) is the npm latest.
- **Renderers:** `Renderer2D`, `Renderer3D` and a **WebGPU renderer**.
- **p5.strands** (`src/strands/*`): a JS → IR → GLSL/WGSL transpiler built on acorn and escodegen.
- **Model:** immediate mode, with no retained document.
- **Verdict:** **Avoid as the core** (LGPL plus immediate mode). **Study** strands. Optionally offer p5-compatible nodes inside the sandbox.

### 2.4 p5.js Web Editor — https://github.com/processing/p5.js-web-editor
- **Basics:** JavaScript/React, **LGPL-2.1**.
- **Sandbox pattern:**
  - The `PreviewFrame.jsx` iframe loads from a separate `PREVIEW_URL` origin.
  - Files are sent by postMessage and turned into blob URLs (`EmbedFrame.jsx`).
  - `jsPreprocess.js` adds an acorn loop guard (`LOOP_TIMEOUT_MS = 100`).
- **Verdict:** **Study** the sandbox pattern.

### 2.5 Fabric.js — https://github.com/fabricjs/fabric.js
- **Basics:** TypeScript monorepo, MIT. v7.4.0, 7.5.0-beta.1, active.
- **Controls:** `controls/Control.ts` (`positionHandler`, `actionHandler`, `cursorStyleHandler`).
- **Serialisation:** `toObject`/`fromObject` with a `ClassRegistry`; `toSVG`.
- **Rendering:** Canvas2D, with a cache canvas per object.
- **Verdict:** **Study** the controls and serialisation registry. **Avoid** it as the engine.

### 2.6 Konva — https://github.com/konvajs/konva
- **Basics:** TypeScript, MIT, 10.13.0.
- **Hit testing:** a colour-key hit canvas (`Shape.colorKey`, `layer.hitCanvas`).
- **Backends:** pluggable Node backends (napi, skia).
- **Verdict:** **Study** (the hit-canvas technique, the Transformer). Avoid as the engine.

### 2.7 Two.js — https://github.com/jonobr1/two.js
- **Basics:** JavaScript, MIT, active.
- **Design:** one scene graph with SVG, Canvas and WebGL renderers (`src/renderers/*`).
- **Verdict:** **Study** (one model, several renderers).

### 2.8 Pts.js — https://github.com/williamngan/pts
- **Basics:** TypeScript, Apache-2.0 (per npm), 1.0.3 (2026-10).
- **What it is:** creative-coding helpers.
- **Verdict:** **Study.**

### 2.9 Rough.js — https://github.com/rough-stuff/rough
- **Basics:** MIT, 4.6.6 (2023), stable.
- **Output:** generates sketchy paths.
- **Verdict:** **Reuse** inside a "sketch style" node.

### 2.10 Rune.js — https://github.com/runemadsen/rune.js
- **Basics:** MIT. The last release was in **2020**.
- **Verdict:** **Avoid** (dead).

### 2.11 D3 / d3-delaunay — https://github.com/d3/d3, https://github.com/d3/d3-delaunay
- **Basics:** ISC. d3-delaunay 6.0.6 is active and wraps Delaunator.
- **Voronoi:** `voronoi.cellPolygon(i)` with bounding-box clipping.
- **Verdict:** **Reuse** for Voronoi and Delaunay nodes. Other d3 modules (scales, shapes, interpolators) are optional helpers for data-driven graphics.

### 2.12 SVG.js — https://github.com/svgdotjs/svg.js
- **Basics:** MIT, 3.2.8.
- **What it is:** live SVG DOM manipulation.
- **Verdict:** **Avoid** as a renderer. Our SVG serialiser emits strings directly.

### 2.13 canvas-sketch — https://github.com/mattdesl/canvas-sketch
- **Basics:** MIT, 0.7.8.
- **Export loop:** `SketchManager.record()` uses a virtual clock, awaits `exportFrame` before advancing, keeps the playhead in 0..1, and supports physical units and `pixelsPerInch`.
- **Verdict:** **Study / copy the pattern.**

### 2.14 p5.brush — https://github.com/acamposuribe/p5.brush
- **Coverage:** not deeply researched in this pass.
- **What it is:** a p5 add-on that simulates natural media (brushes, hatching, watercolour fills).
- **Relevance:** brush and hatch algorithms for stylised strokes.
- **Verdict:** **Study** later (Phase 5 "stylised stroke" nodes). Its licence must be checked before porting anything. *(Unverified in this pass: licence and current status.)*

### 2.15 Hydra — https://github.com/hydra-synth/hydra
- **Basics:** JavaScript (regl-based `hydra-synth`), **AGPL-3.0**.
- **Security:** the editor runs `window.eval` on code from a `?code=` URL parameter, in the app's own origin (`src/stores/repl-v2.js`).
- **Verdict:** **Study only** (chainable JS → GLSL). Avoid its code and its security model.

---

## 3. Node graph and visual programming

### 3.1 Rete.js v2 — https://github.com/retejs/rete (engine: https://github.com/retejs/engine)
- **Basics:** TypeScript, MIT.
- **Status:** slow. Core 2.0.6 (2025-06); engine 2.1.1 (2024-12).
- **Core:** `scope.ts` provides middleware `Signal` pipes. `NodeEditor` (`editor.ts`) stores nodes in arrays with O(n) lookups.
- **Engine:**
  - `DataflowEngine` caches in-flight promises.
  - Invalidation is manual: the app must call `reset(id)`, which walks successors.
  - **There is no cycle guard.**
- **Rendering:** React, Vue, Angular and Lit plugins.
- **Verdict:** **Study.** Fallback UI for non-React teams; don't use its engine.

### 3.2 React Flow / xyflow — https://github.com/xyflow/xyflow ★
- **Basics:** TypeScript, MIT. Very active (2026-12-07). `@xyflow/react` 13.0.3, with Svelte and Vue bindings on the shared `@xyflow/system`.
- **State:** five zustand vanilla stores.
- **Nesting:** sub-flows via `parentId` are visual only.
- **Performance:** `onlyRenderVisibleElements` for culling.
- **Execution:** none, which is correct for a UI library.
- **Verdict:** **Reuse** in controlled mode over our document.

### 3.3 LiteGraph.js — https://github.com/jagenjo/litegraph.js (+ Comfy fork)
- **Basics:** JavaScript, MIT.
- **Status:** the original has had no commits since **2024-01-08**.
- **Execution:** `runStep` ticks every node on every step, with no caching.
- **UI:** a single canvas.
- **Comfy fork:** now lives in `Comfy-Org/ComfyUI_frontend/src/lib/litegraph`. That subdirectory is MIT, but the host repo is GPL-3.0. It has first-class subgraph definitions and widget promotion.
- **Verdict:** **Avoid** as a dependency. **Study** the Comfy subgraph design.

### 3.4 BaklavaJS — https://github.com/newcat/baklavajs
- **Basics:** TypeScript, MIT, active (2026-10).
- **Engine:** `DependencyEngine` sorts topologically, snapshots inputs before a run, and does **no caching**.
- **Graph features:**
  - Cycles are rejected at connect time.
  - Typed conversions via `interface-types`.
  - Graph templates turn subgraphs into node types; dynamic nodes are supported.
- **UI:** Vue only.
- **Verdict:** **Study** the patterns.

---

## 4. Animation

### 4.1 GSAP — https://github.com/greensock/GSAP
- **Basics:** JavaScript, v3.15.1.
- **Licence:** **the GSAP Standard 'no charge' License, which is not OSI-approved.** It prohibits use "in tools that allow users to build visual animations without code" that compete with Webflow.
- **Determinism:** it can be driven deterministically with `totalTime`/`seek`, but it has no serialisable document model.
- **Verdict:** **Avoid** (licence plus architecture).

### 4.2 Lottie Web — https://github.com/airbnb/lottie-web
- **Basics:** JavaScript, MIT.
- **Status:** last commit 2024-11-19 (5.13.0); effectively in limbo.
- **Features:** SVG, Canvas and HTML renderers; shape modifiers (trim, repeater, offset, zig-zag); SVG effects.
- **Expressions:** run through **`eval`** (`ExpressionManager.js`).
- **Verdict:** **Study** for the feature reference. Use dotLottie/ThorVG for validation.

### 4.3 dotLottie Web — https://github.com/LottieFiles/dotlottie-web
- **Basics:** TypeScript + WASM (dotlottie-rs). MIT. Very active (0.83.2, 2026-11).
- **Builds:** software, WebGL2 and WebGPU.
- **Engine:** ThorVG per the docs. ThorVG runs expressions in a sandboxed JerryScript.
- **Verdict:** **Reuse** for Lottie preview and validation.

### 4.4 CCapture.js — https://github.com/spite/ccapture.js
- **Basics:** MIT. Revived: **v2.0.0 (2026-07)**, using WebCodecs and GPU motion blur.
- **Time control:** `TimeWarp.js` overrides rAF, timers, `performance.now`, `Date` and media time.
- **Verdict:** **Study.** Implement a TimeWarp-like shim in the sandbox prelude; our own engine never needs it.

---

## 5. JavaScript editing and execution

### 5.1 Monaco — https://github.com/microsoft/monaco-editor
- **Basics:** MIT, very active (0.58; nightly 0.59-dev).
- **Breaking changes:** 0.55 moved the namespace to `monaco.typescript` (`addExtraLib`); 0.56 changed the ESM entry points.
- **Cost:** heavy bundle; no mobile support.
- **Verdict:** **Alternative.** Not the default choice.

### 5.2 CodeMirror 6 — https://github.com/codemirror/dev
- **Basics:** MIT.
- **Repository:** **moved to code.haverbeke.berlin** (the GitHub README is a forwarding notice); npm packages are unchanged.
- **Strengths:** modular, light, mobile-friendly. TypeScript support via `@valtown/codemirror-ts`.
- **Verdict:** **Reuse.**

### 5.3 esbuild — https://github.com/evanw/esbuild
- **Basics:** Go/WASM, MIT, v0.28.2.
- **Browser use:** `esbuild-wasm` has an async-only API. `transform` cannot bundle; `build` supports plugins (e.g. `onResolve` → CDN).
- **Verdict:** **Reuse** in a compile worker.

### 5.4 QuickJS — the URL given, https://github.com/evanw/quickjs, **does not exist (404)**
- **Upstream engines:** https://github.com/bellard/quickjs and https://github.com/quickjs-ng/quickjs (MIT, active).
- **Wrapper:** https://github.com/justjake/quickjs-emscripten (MIT, v0.32.0) provides memory limits, interrupt handlers and asyncify variants.
- **Verdict:** **Reuse** for the safe-mode/headless tier.

### 5.5 Endo / SES — https://github.com/endojs/endo
- **Basics:** Apache-2.0, ses 2.4.0, very active.
- **Hardening:** `lockdown()`, `Compartment`, `harden`.
- **Determinism:** `Math.random`, `Date.now` and `new Date()` throw inside compartments.
- **Limits:** no CPU or memory limits.
- **Verdict:** **Reuse** inside sandbox workers as an integrity and determinism layer.

### 5.6 Tweakpane — https://github.com/cocopon/tweakpane
- **Basics:** MIT, 4.0.5. Vanilla JS with a plugin API.
- **Verdict:** **Reuse** for quick panels. The main inspector is generated from our own schema.

### 5.7 Leva — https://github.com/pmndrs/leva
- **Basics:** MIT, 0.10.1. React-only; last commit 2025-11.
- **Verdict:** **Avoid** as a foundation.

---

## 6. Shaders, image processing and GPU

### 6.1 The Book of Shaders — https://thebookofshaders.com / https://github.com/patriciogonzalezvivo/thebookofshaders
- **Licence: "All rights reserved."**
- **Verdict:** **Study only.** Don't ship its shader text.

### 6.2 glsl-canvas — https://github.com/actarian/glsl-canvas
- **Basics:** MIT. **Dead** (last commit 2022-01).
- **Verdict:** **Study** its ShaderToy-style uniform convention only.

### 6.3 regl — https://github.com/regl-project/regl
- **Basics:** MIT. Effectively dormant (npm 2.1.1, 2024-11; 2026 commits are README only). WebGL1-centric.
- **Verdict:** **Avoid.** Use **twgl.js** (MIT, active) where a WebGL2 helper is needed.

### 6.4 postprocessing — https://github.com/pmndrs/postprocessing
- **Basics:** **Zlib**, active.
- **Dependencies:** peer-depends on three.js and is built on its render pipeline.
- **Verdict:** **Avoid** for a 2D engine. Study its effect-merging idea.

---

## 7. Geometry, fonts and simulation

### 7.1 opentype.js — https://github.com/opentypejs/opentype.js
- **Basics:** MIT, 2.0.0 (2026-05).
- **Shaping:** limited. Only `liga`/`rlig` ligatures plus kerning, with Arabic and Thai helpers.
- **Variable fonts:** fvar, gvar and avar tables present.
- **Verdict:** **Study / font inspection only.** Use **harfbuzzjs** (MIT; HarfBuzz 15.2) for shaping and outlines.

### 7.2 fontkit — the canonical repo is https://github.com/foliojs/fontkit
- **Basics:** MIT. Revived: **3.0.0 (2026-11-11)**.
- **Shaping:** pure-JS shapers (Universal, Arabic, Indic, Myanmar, …).
- **Variable fonts:** supported.
- **Verdict:** **Reuse as a fallback** when no WASM is available.

### 7.3 Matter.js — https://github.com/liabru/matter-js
- **Basics:** MIT. Some repo activity in 2026, but the **last npm release was 0.20.0 (2024-06)**.
- **Verdict:** **Avoid** for the core. Use **Rapier 2D** (Apache-2.0; JS now lives in `dimforge/rapier`; wasm about 2.3 MB; snapshots) or **planck.js** (MIT, pure JS).

---

## 8. Export

### 8.1 FFmpeg.wasm — https://github.com/ffmpegwasm/ffmpeg.wasm
- **Licence:** the wrapper is MIT. The **core is GPL-2.0-or-later**, built with `--enable-gpl` plus x264 and x265.
- **Size and status:** the core is about 31 MB; no commits since 2025-09-16.
- **Verdict:** **Avoid** for export. Use **WebCodecs + Mediabunny** (MPL-2.0, v1.66.5, active).

### 8.2 SVG.js — see §2.12 (Avoid as a renderer).

---

## 9. ArtCraft suite (storytold) — https://github.com/storytold
Full notes: `notes/H-storytold-artcraft.md`.

**Repos read:** vectorcraft, figcraft, photocraft, effectcraft, anicraft, craft-libs, filmcraft, lightcraft, craft-anything and artcraft. Nothing was compiled, because this machine has no Rust toolchain.

**What the suite is**
- **Apps:** Rust re-implementations of professional apps:
  - vectorcraft (Illustrator-like; `drawcraft` is the same HEAD)
  - figcraft (Figma-like)
  - photocraft (Photoshop-like)
  - effectcraft (After Effects-like)
  - anicraft (Animate-like)
- **UI:** egui everywhere. On the web, the whole UI runs inside a canvas (eframe on WebGPU, with WebGL2 fallback).
- **Licence:** `MIT OR Apache-2.0` on every repo checked. The ArtCraft name and logos are trademarked and excluded from that licence. The `cargo-deny` allow-lists are permissive; the one copyleft dependency found is acadrust (MPL-2.0, unmodified, used for DWG).
- **Activity and provenance:**
  - Commits are daily and PR numbers exceed 21k. vectorcraft's engine crate alone is about 593k LOC.
  - The code is overwhelmingly AI-written: every repo has AGENTS.md and CLAUDE.md, and craft-libs has hundreds of Claude co-author trailers.
  - It needs Rust edition 2024 with rustc 1.95–1.100.
  - **Provenance and trademark risk** ⚖️:
    - The written clean-room policy forbids using other companies' product names, yet the code mirrors Adobe and Figma closely.
    - Command ids follow Illustrator's menus.
    - There is ExtendScript and After Effects expression compatibility.
    - There are readers for .aep, .fla and .fig files.

**Architecture worth studying**
- **Documents:** immutable, structurally shared trees (vectorcraft `crates/doc`; figcraft uses an `imbl::OrdMap` of nodes). Undo keeps snapshots of the whole document (`engine/src/history.rs`).
- **One command API:** every action is a command with a stable id and JSON parameters, run through `Session::execute`. The UI, CLI, MCP agent server and scripts all use the same path. *Adopt this for our op layer and for agent/automation access.*
- **Collaboration (figcraft `crates/collab`):** not a CRDT. Edits become property-level changes, the server orders them, the last write per property wins, child order uses fractional keys, and each user has their own undo. This matches our 06 design.
- **Booleans:** built on **`linesweeper`** (a robust sweep-line over cubic Béziers, MIT/Apache) with curves refitted afterwards. They live in `craft-libs/crates/pathops` on top of `craft-geom`, which depend only on kurbo, linesweeper, thiserror and serde. Both crates use `forbid(unsafe_code)`, no threads and no I/O.
- **Rendering:**
  - vectorcraft rasterises on the CPU with `vello_cpu` and uses wgpu only to composite.
  - photocraft and effectcraft keep a CPU reference renderer alongside a wgpu compositor that must match it; effectcraft has 33 WGSL compute shaders.
- **Plugins:** sandboxed WebAssembly in `wasmi`, with fuel metering, a memory cap, a fresh instance per run and permissioned host imports. Plugin kinds are filter, live effect, generator (keeps its parameters in the document), importer, exporter and panel.
- **Scripting:** vectorcraft has its own ES5 interpreter; effectcraft uses the boa JS engine.
- **Animation and procedural:** craft-libs has `ease`, `lottie` and `material-graph` (a text-format node graph). figcraft and effectcraft have keyframe models. **None of the editors read has a general node-graph editor.**

**Verdicts**

| Repo | Verdict |
|---|---|
| craft-libs | **Reuse via WASM**: `craft-pathops` + `craft-geom` (a curve-preserving boolean kernel; WASM build unverified, spike in Phase 0). **Port to TS**: `ease`, `lottie` |
| vectorcraft, figcraft, effectcraft | **Study** (high value) |
| photocraft | **Study** (medium value) |
| anicraft | Low value (not inspected deeply) |
| filmcraft, lightcraft, craft-anything, artcraft | Not relevant |
