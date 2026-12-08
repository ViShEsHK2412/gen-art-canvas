# 03 — Additional Repositories Discovered

*Research date: 2026-12-08. These projects were not in the original brief. Each one has a concrete architectural reason to be here. Evidence: `research/notes/A–H`. Ordered by priority within each category.*

| Priority | Meaning |
|---|---|
| **P1** | Must study before or during Phase 0–3; it directly shapes a design decision |
| **P2** | Study when building the relevant phase |
| **P3** | Watch or reference only |

---

## 1. Graph evaluation engines and visual programming

| Project | Lang / licence / status | Why it matters | What to inspect | Pri |
|---|---|---|---|---|
| **TiXL (Tooll3)** https://github.com/tixl3d/tixl | C#, MIT, very active | The best engine design found for a real-time procedural graph with animation. Version-number dirty flags (`SourceVersion`/`ValueVersion`, globally unique), a per-frame invalidation pass followed by lazy pull, `DirtyFlagTrigger.Animated` for time-dependent inputs, `TimeClip` time remapping, and `Symbol` (definition) vs `Symbol.Child` (placement) | `Core/Operator/Slots/{Slot.cs, DirtyFlag.cs, DirtyFlagTrigger.cs}`, `Symbol.cs`, `Animator.cs`, `EvaluationContext.cs` | **P1** |
| **ComfyUI executor** https://github.com/comfyanonymous/ComfyUI | Python, **GPL-3.0** (ideas only), very active | Signature-hash caching (ancestry by position), `IS_CHANGED` escape hatch, lazy inputs, runtime graph expansion, `ExecutionBlocker`, async nodes, preview-first scheduling, per-node error messages | `comfy_execution/caching.py`, `execution.py`, `comfy_execution/graph.py` | **P1** |
| **Observable runtime** https://github.com/observablehq/runtime | JS, ISC, active | The best semantic model for "JS code as nodes": rAF-batched topological recompute, reachability (only observed cells run), version-based dropping of stale async results, `invalidation` cleanup, generators as time-based nodes, `this` = the previous value, cycles reported as per-cell errors | `src/runtime.js`, `src/variable.js`, `src/module.js` (~770 LOC total) | **P1** |
| **ComfyUI_frontend litegraph** https://github.com/Comfy-Org/ComfyUI_frontend/tree/main/src/lib/litegraph | TS, subdir MIT inside a GPL-3.0 repo | First-class subgraph *definitions* plus instances, widget promotion (= exposed params), subgraph dedup | `src/subgraph/*`, `promotedWidgetStoreProjection.ts`, `subgraphDeduplication.ts` | P2 |
| **cables.gl** https://github.com/cables-gl/cables | JS, MIT per package.json (**no root LICENSE found — verify**), very active | Duality of trigger and value ports for a real-time WebGL patcher; per-port crash isolation; animated ports | `src/core/core_port.js`, `core_op.js`, `anim.js` | P2 |
| **alien-signals** https://github.com/stackblitz/alien-signals | TS, MIT | A push-dirty / pull-verify reactive core. Candidate for UI reactivity and param invalidation | `src/system.ts` (`checkDirty`, `ReactiveFlags`) | P2 |
| **Flume** https://github.com/chrisjpatty/flume | TS, MIT, low activity | A counter-example: resolves from a single root only, no caching | `src/RootEngine.ts` | P3 |
| vvvv gamma, Houdini, TouchDesigner | proprietary (docs only) | Process nodes vs operations (vvvv); cook-on-demand with time-dependency propagation (Houdini/TD); HDA promoted params | official docs | P3 |

## 2. Document models, undo/redo and collaboration

| Project | Why | Inspect | Pri |
|---|---|---|---|
| **Graphite RFCs** `node-graph/rfcs/{document-format.md, fine-grained-context-caching.md, async-execution-model.md}` (MIT/Apache) | The best write-up found of a unified delta model (undo + CRDT + recompile), content-addressed resources, and context-feature caching | the RFC files | **P1** |
| **PixiEditor ChangeableDocument** (LGPL-3.0, study only) | The `Change` lifecycle (validate/apply/applyTemporarily/revert/merge) for interactive drags; `FuncInputProperty` (fields for raster) | `src/PixiEditor.ChangeableDocument/Changes/Change.cs`, `DocumentChangeTracker.cs` | P2 |
| **Yjs** https://github.com/yjs/yjs / **Automerge** https://github.com/automerge/automerge | Future collaboration substrate if per-field LWW is not enough *(not researched in depth; MIT)* | data types, awareness, undo manager | P3 |

## 3. Vector geometry and 2D rendering

| Project | Lang / licence / status | Why | Inspect | Pri |
|---|---|---|---|---|
| **clipper2-ts** https://github.com/countertype/clipper2-ts / **Clipper2-WASM** https://github.com/ErikSom/Clipper2-WASM | TS / WASM, BSL-1.0; ts 3.0.0 on 2026-12-02 | Robust polygon booleans and offsets for high-volume graph operations. Upstream Clipper2 moved to https://github.com/PolyClipping/Clipper2 (C++ only from now on) | API, precision/scaling, perf | **P1** |
| **kurbo** https://github.com/linebender/kurbo | Rust, MIT/Apache, very active | Reference algorithms: cubic offset (improved Nov 2026), stroke expansion, fitting, simplification, arc length, nearest point | `kurbo/src/{stroke.rs, offset.rs, fit.rs, simplify.rs}` | P2 |
| **lyon** https://github.com/nical/lyon | Rust, MIT/Apache | Reference GPU tessellation (fill rules, strokes); path offsetting added Oct 2026 | `crates/tessellation/src/fill.rs`, `crates/algorithms/src/offset.rs` | P2 |
| **ThorVG** https://github.com/thorvg/thorvg (+ `@thorvg/webcanvas`) | C++/WASM, MIT, very active | A small (376 KB gz) vector + Lottie + SVG engine with GL/WebGPU backends. Lottie validation renderer; Lottie model structs (`tvgLottieModel.h`) | `src/modules/lottie/*`, `gpu_engine/*` | **P1** (export) |
| **Vello** https://github.com/linebender/vello | Rust, MIT/Apache, very active, **no JS package** | The future high-quality GPU 2D rasteriser (sparse strips, WebGL2 and wgpu backends) | `ARCHITECTURE.md`, `vello_gpu` | P3 (watch) |
| **CanvasKit (Skia)** npm `canvaskit-wasm` | BSD-3, ~3 MB gz | Optional robust PathOps oracle and high-fidelity export rasteriser | types `Path.MakeFromOp`, `RuntimeEffect` | P2 |
| **resvg / resvg-js** https://github.com/linebender/resvg, https://github.com/yisibl/resvg-js | Rust; resvg-js **MPL-2.0** | Reference SVG rasteriser for golden tests of our SVG export | — | P2 |
| **flatbush / rbush / kdbush** (mourner) | ISC/MIT, active | Spatial indices for hit testing and particle neighbour queries | — | P2 |
| **delaunator** https://github.com/mapbox/delaunator, **earcut** https://github.com/mapbox/earcut | ISC, active | Fast Delaunay; polygon triangulation for GPU fills | — | P2 |
| **svgpath** / **svg-path-commander** | MIT, active | SVG path parsing and normalisation for import | — | P3 |
| **@flatten-js/core** | MIT, very active | Booleans with arcs and planar geometry (CAD-like needs) | — | P3 |
| **zrender** (ECharts) | BSD-3 | One model with Canvas and SVG renderers | — | P3 |

## 4. Typography

| Project | Why | Pri |
|---|---|---|
| **harfbuzzjs** https://github.com/harfbuzz/harfbuzzjs (MIT; HarfBuzz 15.2, Nov 2026) | Full shaping for all scripts, variable-font axes (`setVariations`), glyph outlines via `drawGlyph`, colour-font paint functions. **The text-to-path foundation** | **P1** |
| **linebreak** (UAX #14), **bidi-js** (UAX #9), `Intl.Segmenter` (MIT) | Paragraph layout on top of HarfBuzz | P2 |
| **@chenglou/pretext** (MIT) | DOM-free layout, but measures with canvas and has no bidi. **Not** for the outline pipeline | P3 |

## 5. GPU, shaders and image processing

| Project | Why | Pri |
|---|---|---|
| **ISF spec** https://github.com/mrRay/ISF_Spec (MIT) | A standard for shader nodes with declared `INPUTS`, multi-`PASSES`, persistent buffers and automatic uniforms. Adopting it gives us an existing shader corpus | **P1** |
| **twgl.js** https://github.com/greggman/twgl.js (MIT, active) | A thin WebGL2 helper for custom passes outside Pixi | P2 |
| **pixi-filters** https://github.com/pixijs/filters (MIT, active) | 40 filters (dot/halftone, kawase blur, displacement…). Usable directly with Pixi, or as a porting reference | P2 |
| **glfx.js** https://github.com/evanw/glfx.js (MIT, dead) | Reference shaders that are legal to port (halftone, ink, lens blur) | P3 |
| **TypeGPU** https://github.com/software-mansion/TypeGPU (MIT, 0.12, pre-1.0) | Shaders written in TypeScript for the WebGPU path; possible "JS-authored compute node" route | P3 |
| **p5.strands** (inside p5.js, LGPL; ideas only) | A JS → GLSL/WGSL transpiler architecture (acorn → IR → codegen) | P3 |
| **naga-wasm** (MIT/Apache) | GLSL → WGSL translation in the browser *(maintenance unverified)* | P3 |

## 6. Simulation

| Project | Why | Pri |
|---|---|---|
| **Rapier 2D** `@dimforge/rapier2d` (Apache-2.0; JS now in https://github.com/dimforge/rapier) | Fast WASM physics with `world.takeSnapshot()`, which suits scrubbable simulations (cross-platform determinism claims **unverified for JS**) | P2 |
| **planck.js** https://github.com/piqnt/planck.js (MIT, active) | Pure-JS Box2D (no WASM) | P3 |

## 7. Animation, timeline and motion

| Project | Why | Pri |
|---|---|---|
| **Revideo** https://github.com/redotvideo/revideo (MIT, active) | Headless rendering of a generator-scene engine (Motion Canvas fork) | P3 |
| **Friction** https://github.com/friction2d/friction (GPL-3.0; study only) | Expressions = declared property bindings + definitions + script in an isolated JS engine | P2 |
| **Glaxnimate** https://invent.kde.org/graphics/glaxnimate (GPL-3.0; study only) | Lottie import/export plus a **validation/lint** pass (`io/lottie/validation.cpp`) | P2 |
| **Synfig** https://github.com/synfig/synfig (GPL) | "ValueNodes": any parameter is constant, animated or node-driven, the precedent for our driver model | P3 |
| **Lottie spec** https://github.com/lottie/lottie-spec | The authoritative feature list for Lottie export (spec 1.0: no text, effects or expressions) | **P1** (export) |
| **@xzdarcy/react-timeline-editor** (MIT) | Clip/sequence lanes (no curve editor) | P3 |
| **anime.js v5** (MIT), **Motion** (MIT) | Easing and spring maths that can be lifted | P3 |
| **Remotion** https://github.com/remotion-dev/remotion | **Source-available, not OSS** (company licence above 3 employees). Concept only: frame → pure render | P3 |

## 8. Code execution and sandboxing

| Project | Why | Pri |
|---|---|---|
| **quickjs-emscripten** https://github.com/justjake/quickjs-emscripten (MIT) + **quickjs-ng** https://github.com/quickjs-ng/quickjs (MIT) | Hard-limit sandbox tier | **P1** (spike) |
| **@valtown/codemirror-ts** https://github.com/val-town/codemirror-ts | TypeScript language service for CodeMirror in a worker | P2 |
| Figma plugin-system blog | Real-world history of sandbox approaches (iframe → Duktape → Realms → wasm VM after a shim vulnerability) | **P1** (read) |
| Strudel REPL (AGPL; docs) | AST transform that injects source locations for live UI highlighting, applicable to inline literal sliders | P3 |

## 9. Export and encoding

| Project | Why | Pri |
|---|---|---|
| **Mediabunny** https://github.com/Vanilagy/mediabunny (MPL-2.0, v1.66.5) | WebCodecs muxing/encoding for MP4/WebM/MOV; `@mediabunny/server` for the CLI; supersedes mp4-muxer and webm-muxer | **P1** |
| **gifenc** https://github.com/mattdesl/gifenc (MIT) | Fast GIF encoding in workers (bring our own dithering) | P2 |
| **jSquash** https://github.com/jamsinclair/jSquash (Apache-2.0) | WebP/AVIF/mozjpeg/oxipng WASM encoders | P2 |
| **skia-canvas** (MIT), **@napi-rs/canvas** (MIT) | Node Canvas2D with PDF/SVG output for the CLI | P2 |
| **Playwright** (Apache-2.0) | Headless parity rendering for the CLI and golden tests | P2 |
| **jsPDF** (MIT, maintained) | Browser PDF export (pdf-lib is unmaintained) | P3 |

## 10. Open-source design applications (storytold "ArtCraft" suite)

| Project | Why | Pri |
|---|---|---|
| **storytold/craft-libs** `crates/pathops` + `crates/geom` | Curve-preserving booleans on `linesweeper` + kurbo, with no unsafe code and no I/O: a **WASM candidate and second geometry kernel** that hedges against Paper.js's single maintainer | **P1** (Phase 0 spike) |
| **storytold/vectorcraft**, **figcraft**, **effectcraft** | Rust reimplementations of Illustrator, Figma and After Effects. Worth studying for: one command API (UI, CLI, MCP and scripts all go through `Session::execute`), appearance and live-effect stacks, WASM plugin kinds (including "generator", which stores its params in the document), LWW collaboration with fractional child order, and a CPU reference renderer matched by a GPU compositor. Code is AI-generated and has provenance/trademark questions ⚖️ | P2 |
| **linesweeper** https://github.com/jneem/linesweeper (MIT/Apache) | Robust sweep-line boolean ops on cubic Béziers, the algorithmic core under craft-pathops | P2 |

---

### Explicitly excluded (and why)
- **three.js, Babylon.js, PlayCanvas:** 3D-first; out of scope.
- **Excalidraw, tldraw:** whiteboard apps. tldraw also has a non-OSS licence for production use *(not re-verified)*.
- **GrapesJS / web builders:** wrong domain.
- **Inkscape / Krita / GIMP:** relevant domain, but large C++/GPL codebases whose architectures are less transferable than Graphite's or Penpot's. Inkscape's LPE (live path effects) system is a possible P3 study for non-destructive path effects.
