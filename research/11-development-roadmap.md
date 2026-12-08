# 11 — Development Roadmap

*Research date: 2026-12-08. Phases are ordered by technical dependency. No calendar estimates are given: scope is large and team size unknown. Each phase lists the gate that must be passed before the next starts. The **first milestone (M1) is the vertical-slice proof of concept** — it deliberately cuts across Phases 1–8 at minimum depth before any of them is broadened.*

---

## Dependency graph

```mermaid
flowchart LR
  P0[Phase 0\nResearch & spikes] --> P1[Phase 1\nDocument model + render foundation]
  P1 --> P2[Phase 2\nTraditional editor]
  P1 --> P3[Phase 3\nNode graph + engine]
  P3 --> P4[Phase 4\nJS custom-node runtime]
  P1 --> P6[Phase 6\nAnimation + timeline]
  P3 --> P5[Phase 5\nGeometry & procedural library]
  P4 --> P5
  P6 --> P5
  P3 --> P7[Phase 7\nImage effects & GPU]
  P6 --> P8[Phase 8\nExport]
  P7 --> P8
  P4 --> P9[Phase 9\nPlugins & extensibility]
  P8 --> P10[Phase 10\nPerformance & hardening]
  P9 --> P10
  M1{{M1 vertical slice:\ntext → particles → JS → animate → export}}
  P1 -.-> M1
  P2 -.-> M1
  P3 -.-> M1
  P4 -.-> M1
  P6 -.-> M1
  P8 -.-> M1
```

---

## Phase 0 — Technical research and architecture validation

**Objectives:** turn the riskiest assumptions in this research into measured facts before committing.

**Spikes (each a throwaway prototype + a written result):**
1. **Sandbox spike** — module worker from a blob URL inside a `sandbox="allow-scripts"` iframe on a *separate registrable domain*; transfer a MessagePort from a parent worker into it; measure round-trip latency and 10 MB buffer transfer on Chrome, Firefox, Safari.
2. **esbuild-wasm** — cold init time, per-module transform time; TS language-service worker memory with our `.d.ts`.
3. **SES lockdown** in a worker — cost; compatibility with simplex-noise, d3-delaunay, clipper2-ts, polyclip-ts.
4. **QuickJS-ng wasm vs V8** — benchmark a 10k-point noise generator (replace the 20–100× estimate).
5. **Pixi vector quality** — zoom-bucket re-tessellation of a 2k-segment path; SmoothGraphics vs MSAA; 5k paths + 100k particles frame time; RenderTexture per layer cost for advanced blends.
6. **Geometry kernel bake-off.**
   - **Paper.js 1.0-rc:** fuzz booleans and offset against a corpus, including coincident and degenerate cases. Measure it in a worker without a DOM.
   - **storytold `craft-pathops`:** build it for `wasm32-unknown-unknown` behind a thin `wasm-bindgen` wrapper (alternatively, upstream `linesweeper` + `kurbo`). Run the same corpus, and use CanvasKit PathOps as the oracle.
   - **Pick:** the primary kernel and a fallback, both behind the `GeometryKernel` interface.
7. **HarfBuzz pipeline** — shape + outline a variable font in a worker; measure per-glyph cost; verify axis changes update outlines.
8. **WebCodecs + Mediabunny** — deterministic 1080p60 MP4 from an OffscreenCanvas in a worker on Chrome/Firefox/Safari; codec probing.
9. **xyflow scale** — 500/2k/5k nodes with live widgets and previews.
10. **Decide licences** for our own packages (`@app/api`, `@app/runtime` must be permissive for source export).

**Acceptance:** every spike has numbers, a go/no-go, and updates to docs 04–09. **Gate:** no red flags on sandbox, kernel, Pixi vector quality and video export — or an approved fallback (e.g. CanvasKit kernel, custom vector shader).

---

## Phase 1 — Document model and rendering foundation

**Objectives:** the registry/op/undo core and a renderer that draws a document.
**Features:** registry store (immutable, structural sharing); op/transaction layer with inverses and merge keys; undo/redo; schemas + migration framework; `.gac` zip save/load; OPFS autosave; asset store (content-hashed); graph-worker replica fed by the op stream; reconciler → PixiJS scene; kernel adapter (`PathData` ↔ Paper values ↔ Pixi path) with zoom-bucket tessellation; viewport pan/zoom; overlay layer; rbush hit-test index.
**Required systems:** document model, persistence, asset manager, render engine (basic), geometry kernel adapter.
**Dependencies:** Phase 0 gate.
**Risks:** over-designing the op vocabulary; Pixi tessellation quality.
**Acceptance:** load a JSON doc with 1k shapes; render at 60 fps pan/zoom; edit via scripted ops; undo/redo 1000 ops consistent (property-based test: apply → undo → equals original); save/load round-trip bit-identical.
**Gate:** op stream reaches the worker replica and the renderer with no full-document copies.

---

## Phase 2 — Traditional editor

**Objectives:** it must feel like a design tool.
**Features:** selection (click, marquee, deep select), transform handles (move/rotate/scale/skew, anchor), pen tool & direct selection (Bézier handles, smooth/corner), shape tools (rect, ellipse, polygon, star), text tool (HarfBuzz-shaped outlines, variable-font axes, point & box text), image placement, layers panel (virtualised, drag reorder, groups, visibility/lock), artboards, snapping (geometry, guides, grid), booleans (Paper), masks/clipping, blend modes, inspector generated from param schemas, copy/paste with closure + id remap.
**Dependencies:** Phase 1.
**Risks:** text editing UX (caret, IME, bidi) is a deep problem — start with point text + simple box text; full paragraph editing later.
**Acceptance:** recreate a reference poster with ~200 objects using only the UI; all edits undoable; export-ready via a temporary PNG extract.

---

## Phase 3 — Node graph and execution engine

**Objectives:** procedural objects as first-class layers.
**Features:** `GraphDef`, `ProceduralObject`, `sceneRef` nodes; engine (versions, invalidation, hot cache, demanded sinks, async/abort, per-node status/errors, cycle rejection); @xyflow/react editor (controlled), node search palette, group/ungroup + enter group, exposed params, previews (RenderTexture → ImageBitmap), viewer node; ~30 core nodes (shape generators, transform, repeat/grid/radial/along-path, merge, math, random/noise values, colour, list ops).
**Dependencies:** Phase 1 (Phase 2 for sceneRef sources).
**Risks:** engine correctness under rapid edits; UI performance at scale.
**Acceptance:** a grid repeater over a hand-drawn shape updates live when the shape is edited; 200-node graph evaluates incrementally (only dirty nodes run — verified by counters); errors in one node don't break others.

---

## Phase 4 — JavaScript custom-node runtime

**Objectives:** code is a peer of nodes.
**Features:** sandbox iframe on separate domain, worker pool, prelude (seeded RNG, frozen time, console capture), SES lockdown, watchdog/timeout/respawn, esbuild-wasm compile worker, `@app/api` v0 (`defineNode`, `param.*`, `geo.*`, `noise`, `rng`), param-schema extraction → inspector/ports, hot reload with param reconciliation, CodeMirror 6 + TS IntelliSense, source-mapped errors in editor + node badges, CDN imports pinned with SRI, "fork built-in node to project".
**Dependencies:** Phase 3.
**Risks:** Safari iframe/worker quirks; SES vs npm compatibility; latency for many small nodes (batch evals).
**Acceptance:** write a JS generator node from scratch; its params appear as sliders; infinite loop is killed within budget without freezing the UI; a shared project's code cannot read the app's IndexedDB or call its API (security test).

### Phase 4 additions (creative-coding parity, doc 13). These move into Phase 4 and M1, because p5-style canvas coding is a core priority
- Universal Sketch Host (worker + per-sketch iframe contexts, virtualisation prelude, ImageBitmap ingest).
- **Canvas layer** (persistent raster surface) with frame cache and checkpoints.
- **Our MIT p5-style API** (raster backend first; vector recorder in Phase 5).
- **Real p5 runtime** (1.x/2.x adapters, DOM shim) and the OpenProcessing/p5-editor importer.
- p5-identical RNG and noise.

Later phases:
- **Phase 6:** Live Inputs (app-origin capture, InputFrame, performance recording).
- **Phase 7:** Shader Graph node (ISF + ShaderToy import, feedback buffers), raw WebGL/WebGPU sketches, GPU crash-guard, GPU simulations.

### ★ Milestone M1b — sketch-first vertical slice
1. Paste a p5 sketch (persistent canvas, `randomSeed`, `noise`), or write one with our API.
2. It appears as a layer on the artboard, which the user moves, blends and masks.
3. Its `params` show as sliders; keyframe one.
4. Scrub backward and forward. The frames are identical (checkpoint/replay).
5. Export MP4 and a web build.

**Acceptance:** the output pixel-matches the same sketch run in a plain p5 page with the same seed, apart from documented frame-timing adapter differences.

### ★ Milestone M1 — vertical slice (proof of concept)
Built from the minimal parts of Phases 1–4, 6 and 8:
1. Create a text object (Phase 2 minimal text tool).
2. Expose its outline as a procedural input (`sceneRef read:'outline'`).
3. Particle generator node (simulation zone, built-in).
4. Particles distributed along the outline.
5. Open the JS behaviour node.
6. Modify behaviour in code (curl noise).
7. Expose count/speed/spread/strength.
8. Keyframe them (minimal timeline: keys + linear/bezier ease).
9. Scrub (sim cache with checkpoints).
10. Preview composition.
11. Export MP4/PNG sequence (WebCodecs + Mediabunny, strict frame loop).
12. Export a source project (player flavour: `@app/runtime` + project.json + node source).

**Acceptance:** editing the text re-emits particles; scrubbing back/forward reproduces identical frames; exported video frame N equals preview frame N (pixel diff below tolerance); exported source project renders the same frames in a clean browser.

---

## Phase 5 — Geometry and procedural graphics

**Objectives:** breadth of creative capability.
**Features:** attribute-based `Geometry2D` with fields; Voronoi/Delaunay (d3-delaunay), Poisson/blue-noise sampling, flow fields, L-systems, recursive subdivision, fractals; path ops nodes (boolean, offset, outline, simplify, smooth, resample, trim, dash, morph); text nodes (explode to glyphs, per-glyph transforms, text on path, variable-axis animation); repeat/forEach zones; physics (Rapier 2D or planck, lazy-loaded); agents/boids; cellular automata; Rough-style sketch node; edit overlays on generated elements; bake to editable.
**Dependencies:** Phases 3–4 (and 6 for time-based nodes).
**Risks:** Paper kernel robustness at scale (use Clipper2 for bulk); field evaluation performance.
**Acceptance:** a reference set of 20 generative pieces (poster, typography, pattern, flow field, Voronoi) built without custom code.

## Phase 6 — Animation and timeline

**Objectives:** professional keyframe + procedural animation.
**Features:** tracks for any ParamPath; dope sheet with aggregate rows; graph editor (normalised & absolute tangent views); easing presets; extrapolation; curve modifiers (noise, cycles, stepped); clips & nested compositions with time remap; parenting; expressions tier 1 (safe language) and tier 2 (sandboxed JS with bindings); simulation zone behaviours (cache, checkpoints, bake); audio lane + offline FFT for audio-reactive nodes; RAM preview.
**Dependencies:** Phase 1 (minimal version in M1); full version after Phase 3.
**Risks:** graph editor UX; sim memory budgets.
**Acceptance:** animate node params, JS params and object transforms in one timeline; a 10 s particle sim scrubs deterministically; expressions bake to keys.

## Phase 7 — Image effects and GPU systems

**Features:** ISF-compatible shader nodes (multipass, persistent buffers) with ShaderToy aliases; effect stacks on layers; built-in effects: blur (separable, dual-Kawase), displacement, halftone (GPU raster + CPU vector variants), dithering (ordered GPU; error-diffusion CPU worker), pixel sort (CPU worker; WebGPU bitonic optional), edge detection (Sobel/DoG), threshold, colour correction/LUTs, noise textures, image-to-particles; isolated-group compositing for advanced blends; WebGPU path for compute-heavy nodes with WebGL2/CPU fallbacks; GPU context-loss recovery.
**Dependencies:** Phase 3; renderer from Phase 1.
**Risks:** GPU driver differences; shader compile errors UX; texture memory.
**Acceptance:** W4 workflow (photo → halftone → threshold → particles → displacement → blend over gradient) at interactive rates at 1080p.

## Phase 8 — Export architecture

**Features:** export planner + report; PNG/JPEG/WebP/AVIF (jSquash fallback); tiled high-res stills; image sequences (zip / directory); MP4/WebM (WebCodecs + Mediabunny, audio Opus/AAC where supported); GIF (gifenc + own dithering); SVG serialiser (outlines, raster islands, resvg golden tests); PDF (jsPDF; CLI skia-canvas); Lottie/dotLottie serialiser with baking + lint + ThorVG validation; source export (player flavour, then readable flavour); CLI renderer (Playwright parity; skia-canvas fast path).
**Dependencies:** Phases 6–7.
**Risks:** Lottie baking size; font licensing gates; source-export parity.
**Acceptance:** each format passes golden tests on a reference corpus; the report lists every non-native feature; no silent drops.

## Phase 9 — Plugins, custom nodes and extensibility

**Features:** plugin manifest (semver `apiVersion`, permissions, SPDX licence, integrity); node packs (sandboxed), tool/panel plugins (sandboxed iframes with postMessage API), exporter plugins; node type versioning + param migrations; presets; graph-group library (publish/import); public API docs + typed `.d.ts`; example packs.
**Dependencies:** Phase 4 runtime; stable `@app/api` (declare 1.0 here).
**Acceptance:** a third-party node pack installed from a URL runs sandboxed, survives app updates via migrations, and is listed with its licence in source export.

## Phase 10 — Performance, testing and production hardening

**Features:** render worker (OffscreenCanvas), texture/geometry memory budgets and eviction, LOD for huge procedural outputs, virtualised panels, large-graph UI fallback if needed, crash recovery, telemetry (opt-in), accessibility pass, i18n, security review of the sandbox (external audit), fuzzing (geometry kernel, file loader, op application), visual regression suite (CPU golden path), cross-browser matrix, documentation.
**Acceptance:** documented performance budgets met on a reference machine set; zero critical findings in the sandbox audit; file-format compatibility tests across versions.

---

## Cross-phase testing strategy
- **Unit + property tests** for ops (apply/undo invariants), curves, engine invalidation (counter-based), geometry adapters.
- **Golden image tests** on a CPU-deterministic path (Canvas2D/resvg) plus tolerance-based GPU comparisons.
- **Determinism tests**: render frame N twice in different orders (forward, backward scrub, export) → identical.
- **Security tests** for the sandbox boundary in CI (attempt fetch to app origin, IndexedDB access, infinite loops, memory bombs).
- **Format round-trip tests**: save → load → save equality; migrations over a corpus of historical files.
