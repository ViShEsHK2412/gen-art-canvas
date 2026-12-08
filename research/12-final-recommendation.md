# 12 — Final Recommendation (Executive Decision Document)

*Research date: 2026-12-08. Based on source-code research of roughly 70 repositories and official docs (`research/notes/A–H`). The verified facts are in 02–03 and the notes; this document holds the decisions.*

---

## 1. The answer in one paragraph

Build **one custom TypeScript document model** in which:
- Every layer is a node in a flat, id-addressed tree.
- Every property is a **Param** with exactly one driver: constant, keyframes, expression, link or graph output.
- Procedural content comes from **graph definitions that layers reference**. Layers are not graph nodes.

A **custom push-dirty / pull-evaluate graph engine** runs in a worker and evaluates the document as a pure function of (document, time). Stateful simulations are cached and checkpointed so scrubbing is deterministic. Untrusted **user JavaScript runs in a pool of workers inside a sandboxed iframe on a separate site**, through the same `defineNode` API the built-in nodes use.

For the rest of the stack:
- Display uses **PixiJS v8**, fed by our own geometry kernel: Paper.js 1.0 item-free functions or storytold `craft-pathops`, chosen in a Phase 0 bake-off, plus Clipper2 and HarfBuzz.
- Vector formats come from **our own serialisers**.
- Video uses **WebCodecs + Mediabunny**.
- Source export ships **the same runtime package** the app uses.
- Node editing uses **@xyflow/react**, code editing uses **CodeMirror 6**, and the timeline is our own.
- Not used: GSAP, Theatre.js runtime, p5.js, ffmpeg.wasm, Rete's engine.

---

### 1.1 Amendment: creative-coding parity (doc 13)
**Code is never limited to what the app understands.** Any 2D library, real p5 (1.x/2.x), raw WebGL/WebGPU and persistent-canvas sketches run unmodified in the **Universal Sketch Host**, and their output becomes a normal layer. When the output is understood (our p5-style API with its vector recorder, or vector-capable libraries), the user also gets hand editing and vector export. The Canvas layer and the p5-style API are part of M1 (milestone M1b). New top risk: **a sandbox does not isolate the GPU**, so we add a shader crash-guard. Second new risk: **a hung iframe can't be stopped in Chrome**, so each sketch gets its own subdomain, loop guards and worker-first execution.

## 2. Direct answers to the 15 implementation questions

| # | Question | Decision |
|---|---|---|
| 1 | Custom document model? | **Yes.** A Penpot-style flat registry with a tree, plus graph definitions and Params with drivers, plus one op vocabulary for undo, persistence and collaboration (06). No library offers this. |
| 2 | Custom graph execution engine? | **Yes.** Every JS engine reviewed fails a core requirement: Rete has manual invalidation and no cycle guard, Baklava has no caching, LiteGraph ticks every node. Build on the TiXL, ComfyUI, Observable and Blender designs (07). |
| 3 | Custom animation timeline? | **Yes.** Tracks bound to `ParamPath`s, per-segment Bézier easing (maps 1:1 to Lottie), clips, expressions and sim caches. Study Theatre's UX, but its studio is AGPL and the repo is dormant. |
| 4 | PixiJS as main renderer? | **Yes, as the display and effects compositor only.** It is not the source of truth and not the vector exporter. We must fill four gaps: zoom-aware tessellation, fill rules and dashes, analytic anti-aliasing, and scene-level SVG export. |
| 5 | Paper.js for vector geometry? | **Partially: only its item-free functions** (`paper/boolean`, `paper/offset`, `paper/smoothing`, `values`), behind a `GeometryKernel` interface. Never use Paper Items or Project; they would be a second scene graph. Pin the version, because the maintainer is a single person and 1.0 is a release candidate. Bake off against storytold `craft-pathops` (WASM). |
| 6 | Rete.js or React Flow? | **React Flow (@xyflow/react)** in controlled mode over our store. It has DOM widgets, is very active and MIT-licensed. Rete is slower-moving and its engine is unusable. |
| 7 | JS nodes in workers? | **Yes, but inside a cross-site sandboxed iframe**, because a same-origin worker can still use the user's cookies through `fetch` and read IndexedDB. Add SES `lockdown()`, a seeded and time-frozen prelude, a watchdog that terminates hung workers, and transferable buffers. QuickJS-wasm is the hard-limit tier for safe mode and headless rendering. |
| 8 | How do shader nodes work? | **An ISF-compatible GLSL format** (declared INPUTS, multipass, persistent buffers; `TIME` = document time) with ShaderToy aliases. They run as Pixi filters or render passes on WebGL2, with WebGPU optional. Each one declares how it exports: rasterised in SVG/Lottie, verbatim in source export. |
| 9 | Procedural objects in the layer panel? | **One normal row** with a procedural badge. It can be transformed, masked, blended, hidden and animated like any other layer. It can optionally expand into virtual read-only children for overrides keyed by stable element ids. Double-click opens its graph. "Bake to editable" is explicit. Cavalry confirms this pattern: procedural layers sit in one tree, and the graph is a view of it. |
| 10 | Traditional objects as graph inputs? | **A live `sceneRef` node** (`targetId` plus what to read: outline, glyphs, geometry, transform, image or a param). It is never a copy, and cycles are rejected when connecting. |
| 11 | Code-created objects becoming editable? | Code returns **data** (the shared `Geometry2D` type), never imperative drawing. It is displayed as a procedural layer, can be overridden per element through the edit overlay, and can be turned into real vectors with **Bake to editable**. |
| 12 | Graph evaluation and animation? | Each frame: time, then tracks, then expressions and links, then a graph pull (only time-dependent nodes re-run), then simulation zones (cache, or step from a checkpoint), then render. Everything except simulations is a pure function of (document, t). |
| 13 | Serialisation? | A **`.gac` zip** containing `manifest.json`, `project.json` (the registry), content-addressed `resources/<hash>` for images, fonts, bakes and large path data, an optional `history.jsonl`, and thumbnails. Migrations run on raw JSON keyed by `formatVersion`. Code modules are pinned by content hash, and CDN dependencies by URL plus SRI. |
| 14 | Source-code export? | **"Player" flavour first:** a Vite project with `@app/runtime` (the same engine, renderer and built-in nodes, permissively licensed), `project.json`, user node sources, shaders and licence-checked assets. A **"readable" code-gen** flavour comes later. An export report lists anything that can't be carried over. |
| 15 | What to build from scratch? | Document model and ops, graph engine, animation/timeline engine and UI, the editor tools (selection, transform, pen, text editing), the reconciler and tessellation adapters, the export planner and the SVG and Lottie serialisers, the sandbox protocol and `@app/api`, the image effects (halftone, dither, pixel sort, …), and the particle and flow-field systems. |

---

## 3. What to reuse

| Need | Reuse | Licence |
|---|---|---|
| GPU display/effects | PixiJS v8 (+ pixi-filters as a reference) | MIT |
| Curve geometry | Paper.js 1.0 item-free **or** craft-pathops (WASM), decided in a bake-off | MIT / MIT-Apache |
| Polygon ops and offsets | clipper2-ts / clipper2-wasm | BSL-1.0 |
| Delaunay, Voronoi, triangulation | d3-delaunay, delaunator, earcut | ISC |
| Spatial index | rbush, flatbush, kdbush | MIT/ISC |
| Text shaping and outlines | harfbuzzjs (+ linebreak, bidi-js; fontkit as a fallback) | MIT |
| Noise / sampling | simplex-noise + vendored seeded PRNG; Poisson sampler | MIT |
| Physics (optional) | Rapier 2D or planck.js | Apache-2.0 / MIT |
| Node editor UI | @xyflow/react | MIT |
| Code editor | CodeMirror 6 + @valtown/codemirror-ts | MIT |
| Compilation | esbuild-wasm | MIT |
| Sandbox hardening | SES (Endo); quickjs-emscripten + quickjs-ng | Apache-2.0 / MIT |
| Quick param panels | Tweakpane 4 | MIT |
| Video mux/encode | WebCodecs + Mediabunny | MPL-2.0 (unmodified) |
| GIF / images | gifenc; jSquash | MIT / Apache-2.0 |
| Lottie validation | ThorVG webcanvas / dotlottie-web | MIT |
| SVG validation | resvg-wasm | MPL-2.0 |
| CLI / headless | Playwright; skia-canvas; @mediabunny/server | Apache-2.0 / MIT |

## 4. What to avoid building

- A boolean or offset kernel from scratch. Reuse Paper.js or craft-pathops, plus Clipper2.
- A text shaper. Use HarfBuzz.
- A video muxer or encoder. Use WebCodecs + Mediabunny.
- A GPU abstraction layer. Use Pixi, plus twgl.js for custom passes.
- A node-canvas UI framework, unless profiling proves xyflow can't cope.
- A general JS engine or interpreter. Use V8 in workers, and QuickJS only for the hard-limit tier.
- A 3D anything.
- A real-time collaboration server in v1. Keep the ops collaboration-ready instead.
- A full npm bundler in the browser. Use CDN ESM with pinned versions.

## 5. Biggest technical risks (ranked) and mitigations

| # | Risk | Mitigation |
|---|---|---|
| 1 | **Engine complexity**: invalidation, async, simulations and caching interacting with undo and time | Build the engine first behind a test harness (property tests: invalidation counters, determinism checks). Keep the design to the TiXL/Observable core. |
| 2 | **Vector quality on the GPU** (Pixi flattening, fill rules, anti-aliasing, deep zoom) | Phase 0 spike. The kernel does flattening and fill-rule resolution. Use SmoothGraphics or our own analytic anti-aliasing mesh. Fallback: a custom stencil-cover shader, or a CPU raster of vectors as with vectorcraft's `vello_cpu`. |
| 3 | **Sandbox correctness across browsers** (opaque-origin iframes plus module workers plus MessagePort transfer, especially Safari) | Phase 0 spike on all three engines. External security review in Phase 10. |
| 4 | **Geometry kernel robustness and maintenance** (Paper.js has a single maintainer and 1.0 is an RC; craft-pathops is AI-generated with provenance questions) | Two-kernel bake-off behind an interface, a fuzz corpus, a CanvasKit oracle, and the option to fall back to upstream linesweeper + kurbo. |
| 5 | **Deterministic simulation scrubbing** (memory, invalidation granularity) | Checkpoint policy plus bakes. Prefer closed-form, time-pure nodes. Use frame-hash divergence detection. |
| 6 | **Scope creep** (four products in one) | The M1 vertical slice before breadth. Strict phase gates. |
| 7 | **Text editing UX** (IME, bidi, paragraph editing) | Ship point text and simple box text first; add rich paragraph editing later. |
| 8 | **Export fidelity promises** (Lottie, SVG) | An export planner that reports every non-native feature, golden tests with ThorVG and resvg, and nothing dropped silently. |
| 9 | **Licensing traps** (GSAP, LGPL p5, GPL ffmpeg, AGPL studio/Hydra, no-licence NodePainter) | A CI licence allow-list, and a permissive licence for `@app/runtime`. |

## 6. What to prototype first

The **Phase 0 spikes** (11), in order of risk:
1. Sandbox spike (cross-site iframe, module workers, port transfer, three browsers).
2. Pixi vector-quality spike (zoom buckets, fills, anti-aliasing, 5k paths / 100k particles).
3. Geometry kernel bake-off (Paper.js 1.0 vs craft-pathops WASM vs the CanvasKit oracle).
4. Engine core prototype (versions, invalidation, a sim zone with checkpoints, determinism tests). Pure TS, no UI.
5. WebCodecs + Mediabunny deterministic export from a worker.
6. The HarfBuzz text-to-outline pipeline with variable axes.

Then the **M1 vertical slice**: text → outline sceneRef → particle simulation → JS behaviour node → exposed params → keyframes → scrub → MP4/PNG export → player source export.

## 7. Repositories that deserve the deepest study

1. **Graphite** (`node-graph/rfcs/document-format.md`, `network_interface/*`, `graph-craft/src/proto.rs`, `interpreted-executor/src/dynamic_executor.rs`): unified deltas, content-hash caching, modification deltas.
2. **TiXL** (`Core/Operator/Slots/Slot.cs`, `DirtyFlag.cs`, `Animator.cs`): the evaluation core.
3. **Observable runtime** (`src/runtime.js`, `variable.js`): semantics for JS nodes.
4. **Blender** (`FN_lazy_function.hh`, `FN_field.hh`, `NOD_geometry_nodes_lazy_function.hh`, `MOD_nodes.cc` simulation params): fields, zones, simulation caching. Ideas only (GPL).
5. **Penpot** (`common/files/changes.cljc`, `workspace/undo.cljs`, `rpc/commands/files_update.clj`): ops, undo and collaboration.
6. **PixiJS** (`RenderGroupSystem`, `GraphicsContextSystem`, `buildAdaptiveBezier.ts`, `Filter.ts`): what we must adapt.
7. **Paper.js 1.0** (`src/boolean/graph.ts`, `src/offset/*`, `hosted/Hosting.ts`) and **storytold craft-libs** (`crates/pathops`, `crates/geom`).
8. **ComfyUI** (`comfy_execution/caching.py`, `execution.py`): signature cache, lazy inputs, expansion. Ideas only (GPL).
9. **Theatre.js studio** (`SequenceEditorPanel/*`): timeline UX. Ideas only (AGPL).
10. **Cavalry docs**: the closest product analogue for procedural layers, behaviours, falloffs and JS layers.
11. **storytold vectorcraft / figcraft**: the single command API, appearance stacks, WASM plugin kinds, LWW collaboration.

## 8. Why this application is different

| Product | What it lacks that we provide |
|---|---|
| Graphite | User JavaScript as a first-class node language, a real timeline and keyframes, source export. The layer panel is a projection of the graph, not the other way round. |
| Cavalry | Open file format and engine, sandboxed ES-module user code with deterministic scrubbing, an exported runtime that runs the same JS (Cavalry's web player can't run JS layers), the browser |
| After Effects | Procedural graphs, code-first extensibility, open formats |
| Illustrator / Figma / Penpot | Procedural, generative and time-based work on the same objects |
| p5.js / canvas-sketch / Hydra | A retained, selectable, layered document, a timeline, nodes and export planning |
| NodeBox / cables.gl / NodePainter | A full traditional editor and animation over the same objects; code and nodes as peers |
| storytold ArtCraft suite | A unified procedural node graph across design, motion and code (none of its editors has a general node-graph editor); JS-first |

The distinction: in this application **one artwork has four editable faces** (canvas, graph, code, timeline), and each face can do the others' work without ever copying or converting the artwork.

## 9. Final recommendation

**Proceed with the architecture in 05–09, and start with the Phase 0 spikes on the sandbox, Pixi vector quality and the geometry kernel.** Build the document model, graph engine and animation evaluator as framework-free TypeScript packages from the start: they are the product's core and are shared by the editor, the exporter and the published runtime. Then deliver the M1 vertical slice before broadening any single area.

Do not adopt GSAP, Theatre.js, p5.js, Rete's engine, Fabric/Konva or ffmpeg.wasm as foundations. Every one of them fails a licence, architecture or maintenance requirement documented in this research.
