# 08 — Rendering and Animation Architecture

*Research date: 2026-12-08. Evidence: `research/notes/B-rendering.md` (PixiJS v8 source trace, Paper.js 1.0-rc, Fabric, Konva, Two.js, p5, canvas-sketch, CanvasKit, Vello, ThorVG, resvg), `D-animation.md` (Theatre.js, Motion Canvas, GSAP licence, Lottie, Blender sim zones, Cavalry), `F-geometry-gpu-export.md` (WebGPU status, ISF, twgl). **Design** sections are recommendations.*

---

# Part A — Rendering

## A1. Verified facts that constrain the design

**PixiJS v8.23 (MIT, 282 KB gz)** — traced in source:
- Default renderer priority `['webgl','webgpu','canvas']` (`autoDetectRenderer.ts`) → **WebGL2 by default**; a Canvas2D renderer exists again (`rendering/renderers/canvas/CanvasRenderer.ts`).
- Retained `RenderGroup` caches its `InstructionSet`; unchanged scenes re-execute cached instructions (`RenderGroupSystem._updateRenderGroups`, `validateRenderables`) — ideal for editors.
- **Curve flattening is zoom-independent**: `buildAdaptiveBezier.ts` has `const scale = 1; // TODO expose as a parameter` → curves facet on zoom unless re-tessellated.
- Fills via **earcut** (`utils/triangulateWithHoles.ts`) → no robust non-zero/even-odd for self-intersecting paths.
- **No dashes** in core `Graphics`; MSAA antialiasing unless `SmoothGraphics` (HHAA, now in core).
- Any edit to a `GraphicsContext` **re-tessellates the whole context** (`GraphicsContextSystem.updateGpuContext`).
- Text is rasterised to textures (`CanvasTextGenerator.ts`), or MSDF/HTML — no vector glyphs.
- Advanced blend modes are filter passes that copy the back buffer (`BlendModeFilter`, `blendRequired: true`) — break batching.
- `Filter.from({gl, gpu})`: custom GLSL **and** WGSL; `RenderTexture`, `ExtractSystem`, `ParticleContainer`, web-worker adapter.
- Hit testing: recursive tree walk + analytic shape tests on flattened polygons; **no spatial index**.

**Paper.js 1.0.0-rc.1 (MIT, TS rewrite, published 2026-12-04, single maintainer)** — item-free entries `paper/boolean`, `paper/offset`, `paper/smoothing`, `values/*` run without DOM/canvas (`canvas/canvasProvider.ts` returns null in workers); `path/hitTest.ts` is pure maths; rendering is Canvas2D-only (`path/draw.ts`).

**Coordinate conventions** — Canvas2D, SVG, Pixi, Paper, Fabric all use y-down affine `[a,b,c,d,tx,ty]`; Paper segment handles are *relative*, Pixi/Canvas/SVG absolute.

**WebGPU** (gpuweb wiki 2026-10): Chrome desktop yes; Chrome Linux only some GPUs; Firefox Windows/macOS yes, **Linux Nightly only**; Safari 26 yes → **cannot be the only backend**.

## A2. Option comparison (summary; detail in `04-technology-comparison.md`)

| | Canvas2D | SVG DOM | PixiJS v8 | Custom WebGL2/WebGPU | CanvasKit |
|---|---|---|---|---|---|
| Vector quality | Excellent | Excellent | Good w/ caveats | DIY | Excellent |
| Large counts/particles | Poor | Very poor | Excellent | Excellent | Medium |
| Filters/shaders | CSS filters only | SVG filters (slow) | GLSL+WGSL | Full | SkSL |
| Blend modes | All 16, cheap | CSS | subset native; advanced = extra pass | DIY | All |
| Size | 0 | 0 | ~282 KB gz | own code | ~3 MB gz |

## A3. Decision — **Design**

**One document model → one GPU compositor for pixels (PixiJS v8) → serialisers for vector formats.** Not two live engines.

```mermaid
flowchart LR
  DOC[(Document)] --> EVAL[Graph worker: evaluate frame]
  EVAL -->|Geometry2D buffers, display list, shader passes| KER[Geometry kernel\nPaper.js values/boolean/offset\nClipper2, earcut]
  KER -->|tessellated meshes / GraphicsPath\nper zoom bucket| PIXI[PixiJS v8 scene\nRenderGroups per layer]
  PIXI --> CANVAS[Viewport canvas\n+ overlay layer]
  PIXI --> OFF[Offscreen render\n PNG / video frames]
  DOC --> SVG[SVG serialiser]
  DOC --> LOT[Lottie serialiser]
  DOC --> SRC[JS source exporter]
  SVG -. golden tests .-> RESVG[resvg-wasm]
  LOT -. validate .-> THOR[ThorVG / dotlottie-web]
```

### A3.1 Render tree derivation
- The renderer builds a **Pixi scene derived from the evaluated document** (never the other way round). Mapping: composition → `Container` (RenderGroup); group → `Container`; vector shape → `Graphics` (one per path, to localise re-tessellation); procedural object → `Container` holding `Graphics`/`Mesh`/`ParticleContainer`/`Sprite(RenderTexture)` according to output type; image → `Sprite`; effects → `filters`; masks → stencil (vector) or alpha (raster) masks.
- A keyed reconciler (id → display object) applies only changed entities each frame (versions from the evaluator).

### A3.2 Filling Pixi's vector gaps (main engineering investment)
1. **Zoom-aware tessellation**: the kernel flattens curves with tolerance = f(zoom × DPR); re-tessellate visible paths when zoom crosses a 2× bucket (async, keep old mesh until ready).
2. **Fill rules**: resolve non-zero/even-odd in the kernel (Clipper2 union with fill rule → simple polygons with holes) before earcut; or use stencil-then-cover mesh for complex paths.
3. **Dashes, variable-width strokes**: expand in the kernel (Paper `outline()` with dash/profile) → fill mesh.
4. **Antialiasing**: `SmoothGraphics` (HHAA) or own analytic-coverage mesh shader; MSAA off inside RenderTextures is a known limitation.
5. **Text**: HarfBuzz-shaped glyph outlines (vector, exportable) rendered as paths; MSDF cache for long bodies of text at small sizes.
6. **Hit testing**: our own — rbush (dynamic) R-tree over evaluated element bounds, then exact tests with Paper `hitTestPath` on curves (not on flattened triangles). GPU colour-id picking (Konva-style) as an option for dense particle layers.

### A3.3 Editor overlays
Selection boxes, transform handles, path anchors and guides live in a **separate overlay layer** (Pixi container with `pixelLine` strokes, or a Canvas2D overlay) in screen space; never affected by document effects or blend modes. Handle architecture modelled on Fabric `controls/Control.ts` (`positionHandler`, `actionHandler`, `cursorStyleHandler`).

### A3.4 Compositing, blend modes, masks, effects
- Each layer with a non-normal advanced blend mode or an effect stack renders into its own `RenderTexture` ("isolated group"), then composites; implement W3C compositing formulas so GPU output matches SVG/CSS `mix-blend-mode`.
- Effect nodes = ISF-style shader passes (multi-pass, persistent buffers) executed via `Filter`s or custom render passes; GLSL ES 3.00 primary, optional WGSL via naga for the WebGPU path.
- Pre-composition caching: a static sub-tree (no time-dependent inputs) is cached as a texture at the current zoom bucket.

### A3.5 Performance levers (with evidence basis)
| Lever | Basis |
|---|---|
| Cached instruction sets for static content | Pixi `RenderGroup` design (verified) |
| One `Graphics` per path (localised re-tessellation) | `updateGpuContext` rebuilds whole context (verified); Pixi guide |
| Big contexts drawn standalone; small ones batched (<400 attributes) | `buildContextBatches` (verified) |
| `ParticleContainer` / instanced meshes for particles | Pixi scene/particle-container (verified exists) |
| Time-independent sub-graphs stay cached during playback | engine design (07) |
| Tessellation & geometry in workers, Transferable buffers | worker support verified; zero-copy transfer (MDN) |
| OffscreenCanvas render worker (optional) | Pixi `WebWorkerAdapter` (verified) |
| Dirty-region rendering | **Not** provided by Pixi (full redraw per frame); acceptable at GPU speed; revisit with profiling |

**Unverified / to benchmark in Phase 0**: Pixi frame time for 5k paths / 100k particles; re-tessellation cost for a 2k-segment path; SmoothGraphics cost.

---

# Part B — Animation

## B1. Verified facts

- **Theatre.js**: core/dataverse Apache-2.0, **studio AGPL-3.0**; public repo dormant since 2024-04-11; tracks bound by `trackIdByPropPath`; only `BasicKeyframedTrack`; per-segment normalised Bézier (`interpolationTripleAtPosition.ts`, UnitBezier); OKLab colour interpolation; manual rafDriver tick for export.
- **Motion Canvas** (MIT; ffmpeg package GPLv3; dormant since 2025-02): seeded per-scene RNG; backward seek = reset scene + replay (`PlaybackManager.seek`); export loop `Renderer.run`.
- **GSAP**: Standard License prohibits use "in tools that allow users to build visual animations without code" competing with Webflow → **unusable in this product**.
- **Lottie spec 1.0**: shapes, trim paths, masks/mattes, precomps, per-segment `i/o` easing, pucker/bloat, rounded corners; **not** text, repeater, effects, expressions.
- **Blender sim zones**: `CacheStatus {Valid, Invalid, Baked}`, per-frame `FrameCache`; skipping frames takes one big step and marks Invalid; scrubbing back reads cache.
- **Blender drivers**: fast restricted expression evaluator (`BLI_expr_pylike_eval`) before Python.
- **Friction**: expressions = declared property bindings + definitions + script in an isolated `QJSEngine` (GPL).
- **Cavalry** (docs): one input per attribute; keyframes are an input; JS layers run every frame and keep `var` globals (determinism hazard).
- **CCapture v2** `TimeWarp.js` overrides rAF, timers, `performance.now`, `Date`, media time.

## B2. Six separate concerns (do not conflate)

| Concern | Owner in our architecture |
|---|---|
| Scheduling (when frames happen) | `PlaybackClock` (rAF / audio clock in preview; virtual clock in export) |
| Timeline editing | Timeline UI (dope sheet, graph editor, clip lanes) → document ops |
| Value interpolation | `curves` module (pure functions) |
| Frame evaluation | Graph worker `evaluateFrame(doc, t)` |
| Simulation update | Simulation zones + sim cache |
| Rendering/export | Renderer + export pipeline |

## B3. Data model — **Design** (interfaces in `06-document-and-graph-model.md` §4)
- Every animatable thing is a `Param` with **one driver**: `const | keys | expr | link | graph`.
- `Track { target: ParamPath, keys: Keyframe[], pre/post extrapolation, modifiers }`.
- Keyframes store **normalised per-segment ease handles** (Lottie/Theatre/CSS model → 1:1 Lottie export) plus optional `tangentMode` for scalar graph editing (absolute-tangent view derived on the fly).
- Time stored as integer **ticks** (rational-friendly, no float drift).
- Compositions are nestable with clips (start, in, out, speed, timeRemap) → Lottie precomps.
- Colours interpolate in OKLab by default (Theatre precedent).

## B4. Per-frame evaluation order — **Design**

```mermaid
flowchart TD
  T[t global ticks] --> C[1. Resolve composition/clip local times\n speed, time remap, loops]
  C --> K[2. Evaluate tracks for active params\n segment-window cache + binary search\n curve modifiers seeded by track id]
  K --> E[3. Expressions & links in dependency order\n tier-1 safe exprs inline; tier-2 JS in sandbox]
  E --> G[4. Graph pull for demanded sinks\n only time-dependent nodes re-run]
  G --> S[5. Simulation zones read cache or step\n interleaved topologically with 4]
  S --> A[6. Scene assembly → render plan]
  A --> R[7. Render preview frame / export frame]
```
Everything except step 5 is a **pure function of (document, t)**.

## B5. Deterministic simulation scrubbing — **Design** (Blender model + checkpoints)
- Contract: `step(state, inputs(t), dtFixed, rng(seed, frame)) → state`; state is structured-cloneable typed arrays.
- Cache per zone instance: `Map<frame, State>` + status `Valid | Invalid | Baked`.
- Play forward (`f = last+1`): step, store.
- **Seek forward past cache: step frame-by-frame from the nearest cached frame** (time-sliced in the worker with progress) — *unlike Blender*, never one big step, so results equal linear playback.
- Seek backward: read cache; if evicted, restore nearest checkpoint ≤ t and re-step (Motion Canvas replay, bounded).
- Memory policy: keep all frames under budget; beyond that keep checkpoints every K frames + LRU of recent frames.
- Invalidation: upstream change ⇒ invalidate frames ≥ first affected frame (default: from `startFrame`).
- **Bake**: freeze cache into the project (content-addressed resource) → status Baked; also consumed by export and Lottie baking.
- Hygiene: seeded PRNG per (node, frame, particle index); fixed iteration order; the sim always runs in the same worker type in preview and export.

## B6. Expressions — **Design**
- **Tier 1** (default): small safe expression language (parsed to AST → compiled closure) with `t, frame, value, wiggle(), noise(), lerp, clamp, ease, ref('path')`. Fast path like Blender's pylike evaluator; dependencies explicit.
- **Tier 2**: full JS with **declared bindings** (Friction model) executed in the sandbox runtime; cached by `(t, bound inputs)`.
- Export: expressions are **baked** to keyframes for Lottie; emitted as code for JS source export.

## B7. Playback & scrubbing
- Preview clock: rAF (or audio clock when audio present); may drop frames; displays the most recent fully evaluated frame.
- Scrub: debounce to latest requested frame; evaluation cancels stale frames (AbortSignal); time-independent caches stay warm.
- Frame cache (optional RAM preview, AE-style) for time-dependent heavy compositions: render frames into an `ImageBitmap` ring buffer.

## B8. Timeline UI — **Design**
- Build in-house: dope sheet with aggregate rows per object/node (Theatre UX study), graph editor (normalised and absolute views), clip/sequence lanes, markers, auto-key mode, driver badges on every param (keys/expr/link/graph).
- `@xzdarcy/react-timeline-editor` (MIT) acceptable for clip lanes only; neither surveyed component has a curve editor.
- Audio: waveform lane; audio-reactive nodes read pre-analysed FFT per frame (deterministic, computed offline with `OfflineAudioContext`), never the live analyser during export.

## B9. Determinism checklist (applies to preview, export and source export)
1. Virtual clock: `t = frame / fps`; no wall-clock in any node or user code (sandbox prelude shims `Date`, `performance.now`, rAF — CCapture TimeWarp idea).
2. Seeded RNG from (project seed, node id, frame, stream).
3. Fixed-step simulations with caches/checkpoints.
4. Fonts from document assets only.
5. Same shader code path in preview and export; export waits for all async nodes (strict mode).
6. Cross-GPU pixel parity is **not** guaranteed (float differences) — promise visual equivalence; golden tests on a CPU path.
7. Optional: ship an fdlibm-style `math` in the API for bit-exact cross-browser trig in exported code.
