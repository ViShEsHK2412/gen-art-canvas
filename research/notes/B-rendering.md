# B — Rendering & 2D graphics / vector libraries

Research date: 2026-12-08. Agent B (rendering). This is research only; no app code was written.

**Method.** Repositories were cloned under `scratchpad/repos/B/<name>`: pixijs, paper.js, fabric.js, p5js (src only), p5.js-web-editor and resvg-js. Clones shared with other agents under `scratchpad/repos/<name>` were also used: canvas-sketch, konva, two.js, svg.js, vello, thorvg and hydra. Activity comes from `git log`, and tags come from `git ls-remote --tags`. Versions, licences and dates come from the npm registry JSON (`registry.npmjs.org/<pkg>`). Sizes come from bundlephobia's API, or from downloading the npm tarball and measuring the `.wasm` file. Every file path below was opened or listed. Anything marked **(unverified)** came from web pages or search results only.

Shared-directory gotcha: the p5.js repo cannot be fully checked out on Windows. A file name contains `&&` and `||` (`test/unit/visual/screenshots/WebGPU/Shaders/minifier-style && and || ...`), so only `src/`, `license.txt` and `package.json` were checked out.

---

## Quick facts table

| Library | Lang | Licence (file) | Latest release (npm) | Last commit | Size |
|---|---|---|---|---|---|
| PixiJS | TS | MIT (`LICENSE`) | 8.23.0, 2026-11-11 | 2026-11-30 | 995 KB min / 282 KB gz (bundlephobia, full bundle) |
| Paper.js | TS (rewritten) | MIT (`LICENSE.txt`) | 0.17.0, 2026-11-03; `next` = 1.0.0-rc.1, 2026-12-04 | 2026-12-05 | 0.17.0: 345 KB / 122 KB gz |
| Fabric.js | TS (monorepo) | MIT (`LICENSE`) | 7.4.0, 2026-05-18; 7.5.0-beta.1, 2026-10-31 | 2026-12-08 | n/m |
| Konva | TS | MIT (`LICENSE`) | 10.13.0, 2026-12-04 | 2026-12-04 | n/m |
| Two.js | JS + .d.ts | MIT (`LICENSE`) | 0.8.24 (v0.8.25 being prepared, last commit 2026-12-07) | 2026-12-07 | n/m |
| SVG.js | JS | MIT (`LICENSE.txt`) | 3.2.8, 2026-08-04 | 2026-08-04 | n/m |
| p5.js | JS | **LGPL-2.1** (`license.txt`, "Version 2.1, February 1999"; package.json `"license": "LGPL-2.1"`) | 2.4.0, 2026-11-11 | 2026-12-06 | n/m |
| p5.js-web-editor | JS/React | **LGPL-2.1** (`LICENSE`) | n/a | 2026-11-25 | n/a |
| canvas-sketch | JS | MIT (`LICENSE.md`) | 0.7.8, 2026-05-26 | 2026-05-26 | n/m |
| CanvasKit (Skia) | C++→WASM | BSD-3-Clause (npm `LICENSE`) | canvaskit-wasm 0.42.0, 2026-08-18 | not cloned | **canvaskit.wasm 7.3 MB raw / 2.9 MB gz; full/ variant 8.2 MB / 3.3 MB gz** (measured) |
| Vello | Rust | Apache-2.0 OR MIT (`LICENSE-APACHE`, `LICENSE-MIT`) | workspace 0.12.1 (`Cargo.toml`) | 2026-12-08 | no npm/JS package |
| ThorVG | C++ (+WASM) | MIT (`LICENSE`) | v1.1.4 tag; `@thorvg/webcanvas` 1.1.4, 2026-11-20 | 2026-12-08 | **thorvg.wasm 904 KB raw / 376 KB gz** (measured) |
| resvg-js | Rust→NAPI/WASM | **MPL-2.0** (`LICENSE`) | 2.6.2, 2024-03-26 (2.7.0-alpha.2 tagged) | 2026-03-26 | n/m |
| Hydra | JS (regl) | **AGPL-3.0** (`hydra/LICENSE`; npm `hydra-synth` 1.4.0 says "AGPL") | hydra-synth 1.4.0, 2025-09-14 | 2026-04-25 | n/m |
| Rive web runtime | C++→WASM | npm `@rive-app/canvas` / `webgl2`: MIT; renderer repo licence **(unverified)** | 2.58.0, 2026-12-07 | not cloned | n/m |
| Pts.js | TS | Apache-2.0 (npm) | 1.0.3, 2026-10-16 | not cloned | — |
| Rune.js | JS | MIT (npm) | 1.1.8, **2020** (dead) | — | — |
| Rough.js | JS | MIT (npm) | 4.6.6, 2023-11-20 (stale but stable) | — | — |
| zrender | TS | BSD-3-Clause (npm) | 6.1.0, 2026-05-04 | — | — |

n/m = not measured.

---

## 1. PixiJS v8 — https://github.com/pixijs/pixijs (DEEP)

- **Language and licence.** TypeScript, MIT (`LICENSE`).
- **Maintenance.** Last commit `5e6694b` on 2026-11-30. Latest tags are v8.21.0, v8.22.0 and v8.23.0. Releases come roughly monthly.
- **Size.** 282 KB gzip for the full bundle; extensions are tree-shakable.

### Architecture (files read)

**Renderers.** These are in `src/rendering/renderers/{gl,gpu,canvas}`.
- `autoDetectRenderer.ts` defines `RendererPreference = 'webgl' | 'webgpu' | 'canvas'`.
- The default priority is `const renderPriority = ['webgl', 'webgpu', 'canvas']`, so **WebGL2 is still the default, not WebGPU**.
- A **Canvas2D renderer is back** in v8: `rendering/renderers/canvas/CanvasRenderer.ts`. Its `DefaultCanvasPipes` are BlendModePipe, BatcherPipe, SpritePipe, RenderGroupPipe, AlphaMaskPipe, CanvasStencilMaskPipe, CanvasColorMaskPipe and CustomRenderPipe. Its adaptors include `CanvasGraphicsAdaptor`.
- Pixi therefore has a GPU and a Canvas2D backend of its own. The canvas path is a fallback with fewer features, for example no custom-shader filters.

**Systems, pipes and instructions.**
- `rendering/renderers/shared/instructions/{Instruction,InstructionSet,RenderPipe}.ts` define the instruction model.
- Each scene type has a `RenderPipe` with `validateRenderable`, `addRenderable`, `updateRenderable` and `execute`. Graphics implements them in `scene/graphics/shared/AbstractGraphicsPipe.ts`.

**RenderGroup.**
- `scene/container/RenderGroup.ts` holds `instructionSet`, `structureDidChange`, `childrenToUpdate` and `childrenRenderablesToUpdate`.
- `RenderGroupSystem.render()` calls `_updateRenderGroups()`.
  - If the structure is unchanged, it calls `validateRenderables()` (`scene/container/utils/validateRenderables.ts`), which asks each changed renderable's pipe whether a rebuild is needed. Otherwise it calls `_buildInstructions()`.
  - It then runs `executeInstructions()`.
- This design means a static scene re-executes cached instructions without rebuilding anything. That is ideal for an editor, where most of the document is static.

**Other subsystems.**

| Area | Files | Notes |
|---|---|---|
| Filters | `filters/Filter.ts` | `Filter.from({gl:{vertex,fragment}, gpu:{vertex,fragment}, resources})`. Custom GLSL **and** WGSL, so both programs are needed to support both backends. Built-ins live in `filters/defaults` (alpha, blur, color-matrix, displacement, noise). The separate `pixi-filters` repo is in the shared `repos/` directory (not analysed here). |
| Advanced blend modes | `advanced-blend-modes/*Blend.ts` | ColorBurn, Overlay, SoftLight, Hue, Luminosity and so on. They extend `filters/blend-modes/BlendModeFilter.ts` (`blendRequired: true`), which reads the back buffer (`GlBackBufferSystem` `useBackBuffer`). Every non-native blend therefore costs a **filter pass plus a back-buffer copy and breaks batching**. Fine for tens of layers, costly for thousands. |
| Masks | `rendering/mask/{alpha,color,stencil}` | Stencil masks (vector, exact), alpha masks (sprite/texture), colour masks. |
| Text | `scene/text/canvas/CanvasTextGenerator.ts` | Text is **rasterised with Canvas2D into a texture**. |
| Text | `scene/text-bitmap/*` | MSDF/bitmap fonts (`text/sdfShader`). |
| Text | `scene/text-html/*` | HTML/CSS via an SVG `foreignObject`, built in `utils/getSVGUrl.ts` and `loadSVGImage.ts`. |
| Text | `scene/text-split` | Splits text into per-character objects. |
| Text limits | — | No glyph outlines or vector text, so text-on-path and editable vector type must be built elsewhere, for example opentype.js or harfbuzzjs into paths. |
| Events | `events/EventSystem.ts`, `EventBoundary.ts` | `hitTestRecursive` does a recursive tree walk with `hitPruneFn` (bounds, hitArea, masks). `Graphics` hits via `GraphicsContext.containsPoint` (line 1153), which tests the bounds, then `shape.contains` or `shape.strokeContains(x, y, width, alignment)` per instruction. That is analytic per shape primitive on the flattened polygon. **No spatial index.** |
| Extract | `rendering/renderers/shared/extract/ExtractSystem.ts` | `canvas()`, `pixels()`, `texture()`, `download()`. `GenerateTextureSystem.ts` renders a container to a texture; `RenderTexture` is in `shared/texture/RenderTexture.ts`. |
| GC | `shared/texture/TextureGCSystem.ts`, `shared/GCSystem.ts`, `shared/texture/RenderableGCSystem.ts` | `textureGCActive: true`; `gcFrequency: 30000`, `maxUnusedTime`. Idle GPU resources are dropped automatically, so an editor must call `unload()` and re-upload on demand. |
| Workers | `environment-webworker/WebWorkerAdapter.ts`, `bundle.webworker.ts` | Pixi can run in a worker with OffscreenCanvas. |

### Graphics: how paths become triangles

- `GraphicsContext.ts` (1284 lines) records `instructions: GraphicsInstructions[]` (fill/stroke/texture), each holding a `GraphicsPath` (`path/GraphicsPath.ts`).
- Path verbs go into `_activePath`. Calling `fill()` or `stroke()` clones `_activePath` into an instruction.
- `GraphicsPath` converts to a `ShapePath` (`path/ShapePath.ts`), a list of primitives with optional holes.
- **Curve flattening** happens in `buildCommands/buildAdaptiveBezier.ts`. It uses `RECURSION_LIMIT = 8` and `PATH_DISTANCE_EPSILON = 1.0`, and has **`const scale = 1; // TODO expose as a parameter`**.
  - Béziers are flattened **once, in local units, independent of zoom**. Tolerance comes only from `bezierSmoothness` (default 0.5, in `GraphicsContextSystem.defaultOptions`).
  - Zooming into a curve shows facets unless the app rebuilds geometry with a higher smoothness or a scaled path. **This is the single biggest issue for an Illustrator-like editor.**
- **Fills** go through `utils/triangulateWithHoles.ts`, which calls `earcut(points, holes, 2)` (earcut ^3.0.2, `utils/utils.ts`). Earcut takes polygon plus holes. True non-zero/even-odd semantics for **self-intersecting** paths are **not** implemented.
  - `GraphicsPath(instructions, signed)` has a `checkForHoles` heuristic.
  - The SVG parser forces even-odd for hole processing (`svg/SVGParser.ts:174`).
  - Only the Canvas adaptor calls `context.fill('evenodd')` (`graphics/canvas/CanvasGraphicsAdaptor.ts:533`).
- **Strokes** go through `buildCommands/buildLine.ts` (554 lines). It is CPU stroke extrusion with miter, bevel and round joins, butt, square and round caps, and miter limit (`miterLimitSquared`), plus alignment. `buildPixelLine.ts` gives 1-px hairlines (`pixelLine: true`).
- **No dashes in core Graphics.** `DashLineShader.ts` exists only in graphics-smooth.
- **Anti-aliasing.** Plain `Graphics` relies on MSAA (`antialias: true`). That does not apply inside RenderTextures or filters, and WebGPU canvases created with `antialias:false` get none.
  - `scene/graphics-smooth/` (now **in core**) provides `SmoothGraphics`: "Every edge gets about one pixel of analytic coverage (HHAA, half-plane half-axis anti-aliasing)" (`graphics-smooth/shared/SmoothGraphics.ts` header). It has gl, gpu and canvas pipes.
- **Batching** (`AbstractGraphicsContextSystem.updateGpuContext`): when `context.dirty`, the context is rebuilt with `_buildContextData` and then `buildContextBatches` (`utils/buildContextBatches.ts`). With `batchMode 'auto'`, a context is batchable only if its geometry has `< 400` attributes. Larger contexts become their own draw call with their own geometry, which is good for big static paths.
- **SVG.**
  - `GraphicsContext.svg()` uses `svg/SVGParser.ts`. Per the docs: no `transform` attributes, `<style>`, text, images, clipPath or mask.
  - **New SVG export:** `svg/SVGExporter.ts` `graphicsContextToSvg(source, precision = 2)`. It is a pure function over one context's instructions. It skips textures, and its comment says hole paths are "flattened to polylines". It covers a single Graphics only, not a scene exporter.

### Traced code path: editing a Graphics path to a GPU update to a frame

1. User code calls `g.clear().moveTo().bezierCurveTo()...fill()`. `GraphicsContext.clear()` empties `instructions` and calls `onUpdate()`, which sets `_boundsDirty = dirty = true` and does `emit('update', this, 0x10)` (GraphicsContext.ts ~1071–1083).
2. `Graphics` listens through `this._context.on('update', this.onViewUpdate, this)` (Graphics.ts:152).
3. `ViewContainer.onViewUpdate()` (scene/view/ViewContainer.ts:158) increments `_didViewChangeTick`, sets `_boundsDirty`, then calls `renderGroup.onChildViewUpdate(this)`. That pushes the container into `childrenRenderablesToUpdate` (RenderGroup.ts:340).
4. The next frame runs `RenderGroupSystem.render()` → `_updateRenderGroups()` → `validateRenderables()` → `GraphicsPipe.validateRenderable(graphics)` (AbstractGraphicsPipe.ts:105). That calls `GraphicsContextSystem.updateGpuContext(context)`, which **re-tessellates everything in the context**: flatten curves, earcut fills, extrude strokes. It returns whether the batchability changed.
   - If it changed, `structureDidChange = true` and `_buildInstructions()` rebuilds the group's InstructionSet.
   - If not, `_updateRenderables()` → `updateRenderable()` refreshes batched vertex data in place.
5. `executeInstructions()` → pipe `execute()` → `BatcherPipe` / `GlGraphicsAdaptor` or `GpuGraphicsAdaptor` → draw calls.

The cost is proportional to the context's whole path complexity per edit. There is no incremental per-segment update. The guide's advice is "do not `clear()` and rebuild every frame; prefer many small Graphics; swap prebuilt contexts".

### Verdict

**Strengths**
- Very fast retained scene graph with cached instructions and good batching. Excellent for sprites, particles (`scene/particle-container`), meshes and images.
- Both WebGL2 and WebGPU, plus a Canvas fallback.
- Filters with both GLSL and WGSL; advanced blend modes; RenderTexture; extract; worker support; active, MIT.

**Weaknesses for a precise vector editor**
- Zoom-independent flattening (`scale = 1`).
- Earcut fill semantics (no robust non-zero for self-intersections).
- No dashes in core.
- MSAA-dependent anti-aliasing unless you use SmoothGraphics.
- Full re-tessellation of a context on every edit.
- Text is a raster texture.
- The SVG exporter is per-Graphics and lossy for holes.
- Advanced blends are filter passes.

**Reuse verdict: REUSE (adapt) as the interactive and preview compositor for images, particles, shader effects and node previews**, with vector geometry supplied from our own kernel as GraphicsPath or meshes. Do **not** use it as the source of truth or for export.

---

## 2. Paper.js — https://github.com/paperjs/paper.js (DEEP)

- **Language and licence.** TypeScript (a full rewrite), MIT (`LICENSE.txt`, "Copyright (c) 2011 - 2026").
- **Maintenance: big change in 2026.** The project is **not** unmaintained any more.
  - npm history: 0.12.17 (2022-11-03), 0.12.18 (2024-07-17), then **0.13.0 (2026-10-19), 0.14.0, 0.15.0, 0.16.0, 0.17.0 (2026-11-03), 1.0.0-rc.1 (2026-12-04)**.
  - Remote tags end at `v1.0.0-rc.1`.
  - In the depth-30 clone, 27 of 30 commits are by Jürg Lehni on 2026-12-04/05. `package.json` has `"version": "1.0.0-rc.1"`, and there is a `MIGRATION.md` (0.17 → 1.0).
  - It is a bus-factor-1 project that has just come back to life. Treat the 1.0 API as new and possibly unstable.

### Architecture (src/ listed and read)

**Model.**
- `item/Item.ts` (4798 lines) holds `_parent`, `_matrix`, `_bounds`, `_globalMatrix` and so on.
- Other item types: `Group`, `Layer`, `Project`, `Raster`, `Shape`, `SymbolItem` and `SymbolDefinition`.
- Live effects: `item/Effect.ts`, `EffectInstance.ts`, `effects.ts`.

**Paths.**
- `path/Path.ts`, `CompoundPath.ts`, `PathItem.ts`.
- `path/Segment.ts` holds `_point`, `_handleIn` and `_handleOut` as `SegmentPoint`, with **relative** handles, plus `_selection` bits.
- `path/Curve.ts` and `CurveLocation.ts`.
- `path/StrokeProfile.ts` and `StrokeProfileStop.ts` give **variable-width stroke profiles** (new).
- `offset/*`: offset, outline, pen, sweep, round. This is **path offset and stroke-to-outline**, which old Paper.js lacked.
- `text/*`: PointText, AreaText, PathText, TextStory and layout. **Text on path and area text** are new.

**Pure geometry with no items.** `values/index.ts` reads "The geometry that needs no items: the functions on the values of curves, segments, paths, regions and matrices". It exports arcs, curve, fit, intersections, matrix, path, profile, region, smooth and svg.
- `PathValues = { segments: (number[] | [point, handleIn?, handleOut?])[]; closed: boolean }` (`values/path.ts:40`).
- `SegmentValues = [point, handleIn, handleOut]`.

**Boolean operations are a new engine.** The old `PathItem.Boolean.js` is gone; the new code is in `boolean/graph.ts` (1293 lines).
- The header reads: "The planar graph that the boolean operations trace their results from... works on plain descriptions of paths, and only uses the basic types and the functions on curve values".
- Pipeline: `createGraph` → `cutCurves` → `mergeVertices` → `createEdges` → `sortHalfEdges` → `collectFaces` → `propagateWindings` → `traceGraph`.
- `boolean/index.ts` exports item-free `unite`, `subtract`, `intersect`, `exclude`, `contains` and `split` over `RegionValues`, plus `parseSVGPath` and `formatSVGPath`.

**Package entries** (`package.json` `exports`): `.`, `./core`, `./paperscript`, `./node`, `./hosted`, `./svg`, `./boolean`, `./offset`, `./smoothing`.
- `paper/core` has no side effects; features are added with `use()`.
- `paper/boolean` gives "Boolean operations on plain path data, without items".
- `paper/offset` gives "Offsetting and outlining of plain path data, without items".
- `paper/hosted` is "for apps that keep a project's items in their own documents, and load them on demand". `hosted/Hosting.ts` defines `type Host = { getChildren(key), getBounds?, getContent(key), getImage?, getStory?, getAncestorKeys, layOut?, getDefinition, getDefinitionKeys }` and a columnar `HostColumns` (keys, types, flags, boxes, matrices). This is a direct hook for **an external document model to own the data**. Highly relevant to the "one shared document model" goal, though it is brand-new.

**Rendering is coupled to Canvas2D only.**
- `path/draw.ts` uses `ctx.moveTo` and `ctx.bezierCurveTo`.
- `Item._drawGeometry?(ctx: CanvasRenderingContext2D, ...)` (Item.ts:4729).
- `view/CanvasView.ts`; `canvas/blendModes.ts` (blend modes emulated on Canvas2D).

**Headless and worker use.**
- `env.ts`: `setEnvironment(environment, hasDisplay)`. A window whose canvas has no 2D context is treated "like a worker" (#1805).
- `canvas/canvasProvider.ts` `getCanvas()` returns `null` "in workers without OffscreenCanvas", and otherwise uses `new OffscreenCanvas(w, h)`.
- Canvas use is limited to these files: `item/draw.ts`, `Project.ts`, `Raster.ts`, `sampling.ts`, `style/Color.ts`, `PatternDefinition.ts`, `Style.ts`, `text/layout.ts`, `text/measure.ts`, `view/*`.
- **Geometry, booleans, offset and hit testing do not need a canvas.** `path/hitTest.ts` `hitTestPath()` is purely analytic: stroke radius, joins, caps, miter limit and tolerance.
- `paper/node` needs the optional peers `happy-dom` and `@napi-rs/canvas` (`node/peers.ts`). jsdom has been replaced.
- **Conclusion:** the `paper/boolean`, `paper/offset` and `paper/smoothing` entries plus the `values/*` functions are usable as a **headless geometry kernel in a worker with no DOM**. Text measurement needs OffscreenCanvas.

**SVG.** `svg/svgImport.ts` (1443 lines) and `svg/svgExport.ts` (1043 lines). This is mature, item-based SVG round-trip.

### Traced path: a boolean unite on plain data

`boolean/index.ts` `unite(regions)` → `operations.ts` `uniteRegions` → `graph.ts` `createGraph(operands)`.
1. `readCurves` and `cutCurves` (intersections through `values/intersections`).
2. `mergeVertices` (collisions through `util/collisions.ts` `findCurveBoundsCollisions`).
3. `createEdges`, then `sortHalfEdges` (angular order).
4. `collectFaces`, then `propagateWindings` (winding numbers per face).
5. `traceGraph` / `traceRegions` emits boundary loops as `RegionValues`.

No canvas is involved at any step.

### Coexistence with Pixi (Paper as kernel, Pixi for display)

- **Feasible.** Use the item-free entries with our own document model. Plain `PathValues` arrays map 1:1 onto Pixi `GraphicsPath` verbs: moveTo, then bezierCurveTo with absolute handle = point + relative handle.
- **Duplication cost if Paper items are used (`Project` and `Item`).** A second scene graph with its own matrices and bounds caches sits next to Pixi's. Keeping them in sync for every edit is a heavy cost.
- **Avoid Paper Items as the document. Use `paper/hosted` only if 1.0 stabilises.**

### Verdict

**Strengths**
- The best JS Bézier geometry: intersections, booleans with a new planar-graph engine, offset and outline, smoothing and fitting, hit testing, SVG I/O, text on path, stroke profiles.
- MIT; now TypeScript; worker-capable geometry.

**Weaknesses**
- One maintainer; 1.0 is an RC days old, so API churn is likely.
- Rendering is Canvas2D only.
- The item model is a heavyweight OO graph (getters and setters that 1.0 changed, according to `MIGRATION.md`).

**Reuse verdict: REUSE the geometry entries (`paper/boolean`, `paper/offset`, `paper/smoothing`, values) as the vector kernel, pinned to a version, behind our own interface.** STUDY `hosted/Hosting.ts`; do not adopt Paper Items as the document model.

---

## 3. Fabric.js — https://github.com/fabricjs/fabric.js

- **Language and licence.** TypeScript monorepo (`packages/core`, `browser`, `node`, `aligning-guidelines`, `cropping-controls`, `gradient-controls`, ...). MIT (`LICENSE`).
- **Status.** The v6 TypeScript rewrite shipped (6.0.0 on 2024-06-29), followed by 7.0.0 (2025-12-22), 7.4.0 (2026-05-18) and **7.5.0-beta.1**. The repo is active (last commit 2026-12-08).
- **Object model** (`packages/core/src/shapes/`): `Object/Object.ts` with `objectCaching` and a per-object `_cacheCanvas`, plus `Rect`, `Path` (`path: TSimplePathData`, `pathOffset`), `Group`, `ActiveSelection`, `IText`/`Text`, `Image`.
- **Controls** (`controls/`): `Control.ts` defines `actionHandler`, `positionHandler` and `cursorStyleHandler`. Supporting files include `scale.ts`, `rotate.ts`, `skew.ts`, `scaleSkew.ts`, `pathControl.ts`, `polyControl.ts`, `changeWidth.ts` and `wrapWithFixedAnchor.ts`. This is a good, documented design for transform handles.
- **Serialisation.**
  - `Object.toObject(propertiesToInclude)` (Object.ts:1760) and `static fromObject` (:1935).
  - `StaticCanvas.toJSON` (:803), `toSVG` (:950), `loadFromJSON` (:1241).
  - `FabricObjectSVGExportMixin.ts` handles SVG export.
- **Filters**: `filters/WebGLFilterBackend.ts` and `Canvas2dFilterBackend.ts` (image filters only).
- **Rendering**: Canvas2D only.
- **Weakness**: an object-per-shape Canvas2D model with per-object cache canvases. It does not scale to thousands of procedural shapes or GPU effects.
- **Verdict: STUDY** the control and handle architecture and the toObject/fromObject registry (`ClassRegistry.ts`). **AVOID** it as the engine.

## 4. Konva — https://github.com/konvajs/konva (brief)

- **Language, licence, activity.** TypeScript, MIT; 10.13.0 on 2026-12-04; active.
- **Rendering**: Canvas2D with multiple layers.
- **Hit testing** uses a **colour-key hit canvas**: `Shape.colorKey` and `layer.hitCanvas` (`src/Shape.ts:223,808`).
- **Backends**: `src/canvas-backend.ts`, `napi-backend.ts` and `skia-backend.ts` (pluggable Node backends).
- **Verdict: STUDY** (hit-canvas technique, Transformer). **AVOID** as the engine, since it is Canvas2D and not GPU.

## 5. Two.js — https://github.com/jonobr1/two.js (brief)

- **Language, licence, activity.** JS with .d.ts, MIT. Very active: 0.8.25 was being prepared on 2026-12-07. The repo even contains `CLAUDE.md` and `FUZZING_PLAN.md`.
- **Renderer-agnostic scene graph** with `src/renderers/{svg,canvas,webgl}.js`. One model renders to SVG, Canvas or WebGL, which is a working example of the dual-backend idea.
- **Weakness**: its WebGL renderer rasterises shapes to textures per shape (known design; not re-verified in source here).
- **Verdict: STUDY** (one model, three renderers).

## 6. SVG.js — https://github.com/svgdotjs/svg.js (brief)

- **Language, licence, activity.** JS, MIT (`LICENSE.txt`); 3.2.8 on 2026-08-04.
- **What it is**: a DOM-SVG manipulation and animation library (`src/animation/{Runner,Timeline,Morphable}.js`).
- **Verdict: AVOID** as the renderer, because live SVG DOM does not scale. It is fine as an optional helper for SVG export, but we can emit strings ourselves.

## 7. p5.js (v2.x) — https://github.com/processing/p5.js and the web editor

- **Licence.** **LGPL-2.1** (`license.txt`; package.json `"LGPL-2.1"`).
  - Using it unmodified as a separate script or module is generally fine for a proprietary app.
  - Modifying and shipping p5 source creates LGPL obligations (provide source of the modified library; allow relinking). Bundling it into a minified app bundle needs care. **Get legal review.**
- **Status.** 2.4.0 (2026-11-11) is `latest` on npm, so **2.x is the default npm line**.
  - Release-candidate notes said "not yet live on the p5.js Editor" **(unverified for 2.4.0 final)**.
- **Renderers**: `src/core/p5.Renderer2D.js`, `p5.Renderer3D.js`, and **`src/webgpu/p5.RendererWebGPU.js` plus `strands_wgslBackend.js`**.
- **p5.strands** (`src/strands/`) is a **JS-to-shader transpiler**.
  - `strands_transpiler.js` imports `acorn`, `acorn-walk` and `escodegen`. It builds an IR (`ir_dag.js`, `ir_cfg.js`) and generates code with `strands_codegen.js` (GLSL and WGSL backends).
  - This is directly relevant to "JS-first shaders": user writes JS, gets shader code. **STUDY**.
- **Immediate vs retained.** p5 is immediate mode: `draw()` redraws everything each frame and there is no document to select or edit. That fits procedural nodes poorly unless the draw calls are recorded into our model.
- **Web editor sandbox.**
  - The `PreviewFrame.jsx` iframe uses `sandbox="allow-forms allow-modals allow-pointer-lock allow-popups allow-same-origin allow-scripts allow-top-navigation-by-user-activation allow-downloads"`, and its `src` is `getConfig('PREVIEW_URL')`. The default is `PREVIEW_URL=http://localhost:8002` in `.env.example`, which is **a separate origin**.
  - Files are pushed via `registerFrame(contentWindow, previewUrl)` (postMessage).
  - Inside the preview origin, `client/modules/Preview/EmbedFrame.jsx` `renderSketch()` builds the HTML with `injectLocalFiles`. Every file is turned into a blob URL (`createBlobUrl`), and the result is loaded through `doc.src = htmlUrl` into a nested iframe.
  - User JS first goes through `jsPreprocess.js`: acorn-based **loop protection** with `LOOP_TIMEOUT_MS = 100`, skipping shader functions passed to `build*Shader` or `.modify`.
  - Pattern: a cross-origin preview iframe, postMessage, blob URLs, and AST loop guards. **STUDY / adapt**.
- **Verdict.** **AVOID** p5 as the core because of LGPL and immediate mode. Optionally offer "p5 compatibility" nodes in a sandbox. **STUDY** strands and the editor sandbox.

## 8. canvas-sketch — https://github.com/mattdesl/canvas-sketch

- **Language, licence, activity.** JS, MIT (`LICENSE.md`); 0.7.8 on 2026-05-26.
- **Sketch API**: `settings` (`dimensions` with units and `pixelsPerInch` in `lib/core/resizeCanvas.js`, `fps`, `duration` / `totalFrames`) plus a sketch function returning a render function and optional `begin`, `end` and `beginRecord`.
- **Deterministic export** (`lib/core/SketchManager.js` `record()`, ~lines 215–275):
  - It stops the real-time loop and sets `frameInterval = 1/fps`.
  - For each frame it sets `deltaTime = frameInterval`, then runs `tick()`.
  - It **awaits** `exportFrame()`, then `time += frameInterval`, `playhead = _computePlayhead(time, duration)`, then `setTimeout(tick, 0)`.
  - Time is virtual, so output does not depend on wall-clock speed.
  - `_computeFrame` is `Math.floor(playhead * (totalFrames - 1))`.
  - Frames stream to the CLI (ffmpeg) via `lib/save.js` `streamStart` / `streamEnd` and `client.saveBlob`; otherwise they download.
  - Node recording is "not yet supported".
- **Verdict: STUDY / copy the pattern** (virtual clock, awaited per-frame export, playhead in 0..1, physical units).

## 9. CanvasKit (Skia WASM) — skia `modules/canvaskit` (not cloned)

- **Package.** npm `canvaskit-wasm` 0.42.0 (2026-08-18), BSD-3-Clause.
- **Measured from the tarball**: `bin/canvaskit.wasm` 7,317,345 B (2.95 MB gzip); `bin/full/canvaskit.wasm` 8.2 MB (3.3 MB gzip).
- **Types** (`types/index.d.ts`): `MakeWebGLContext`, `MakeGrContext`, `MakeSWCanvasSurface`, `RuntimeEffect` (SkSL shaders), `ParagraphBuilder` (real text shaping and layout), `Path.MakeFromOp` (path ops), `MakeLazyImageFromTextureSource`, **`MakeGPUDeviceContext`** (WebGPU).
- **But the shipped JS has zero "WebGPU" or "webgpu" strings** (`grep -c` over `bin/canvaskit.js` and `bin/full/canvaskit.js` both return 0). The WebGPU API is typed but **not in the npm build**, which matches a May-2026 skia-discuss report.
- **Strengths**: Skia-grade anti-aliasing, strokes, dashes, path ops, gradients, blend modes, image filters, SkSL; exact parity with Chrome's Canvas2D, since Skia is Chrome's rasteriser; PDF/SVG canvas in full builds **(unverified per build)**.
- **Weaknesses**: about 3 MB gzip; WebGL only on the web in practice; it is a separate world from Pixi (two GPU contexts; textures must be copied between them).
- **Verdict: keep as an optional high-fidelity export / rasteriser option. Do not use as the primary engine.**

## 10. Vello — https://github.com/linebender/vello

- **Language, licence, activity.** Rust, Apache-2.0 OR MIT; very active (2026-12-08).
- **Crates** (`ARCHITECTURE.md`, README): `vello_cpu` (most mature; SIMD and multithreaded), `vello_gpu` ("sparse strips", CPU preprocess plus GPU raster; "native WebGL2 backend and a wgpu backend without requiring compute shaders"), `vello_common`, `glifo` (text). The original compute renderer moved to `research/` and is "experimental".
- **Web support**: the workspace has `vello_cpu/examples/wasm_cpu`, `vello_gpu/examples/native_webgl` and `wgpu_webgl`. **No npm or JS package**, so we would have to own a Rust→WASM binding.
- **Verdict: STUDY / watch.** It is the most promising future high-quality GPU 2D rasteriser, but too much integration work for v1.

## 11. ThorVG — https://github.com/thorvg/thorvg

- **Language, licence, activity.** C++, MIT. Tags up to v1.1.4; last commit 2026-12-08.
- **Engines and modules**: `src/renderer/cpu_engine`; `gpu_engine/{gl,wg}` (WebGL and WebGPU) with `tvgGpuTessellator.cpp`; `src/modules/{lottie,svg,sfnt,png,jpg,webp,gif}`.
- **Package**: npm `@thorvg/webcanvas` 1.1.4 (2026-11-20), measured at `dist/thorvg.wasm` 904 KB (376 KB gzip); a `thread/` variant also exists.
- **Lottie engine**: it is the engine inside LottieFiles' `@lottiefiles/dotlottie-web` (0.83.2), which ships software, WebGL2 and WebGPU **(per their README, unverified in source)**.
- **Verdict: REUSE for Lottie preview and validation of our Lottie export**, and possibly as an SVG/Lottie rasteriser in a worker.

## 12. resvg / resvg-js — https://github.com/yisibl/resvg-js

- **Language, licence.** Rust (NAPI plus `wasm/`), **MPL-2.0** (file-level copyleft; fine to use unmodified).
- **Activity.** Last commit 2026-03-26; npm 2.6.2 from 2024, plus 2.7.0-alpha.2. Slow.
- **Verdict: REUSE (optional)** as a **reference SVG rasteriser** to golden-test our SVG export, comparing it to our GPU preview in CI. It is very correct SVG static rendering.

## 13. Hydra — https://github.com/hydra-synth/hydra

- **What it is**: the editor (choo, codemirror, acorn, astring). The engine is `hydra-synth` (regl-based).
- **Licence**: **AGPL-3.0** (`hydra/LICENSE`; npm `hydra-synth` declares "AGPL").
- **Verdict: STUDY ONLY** (chainable JS → GLSL function composition). **Do not include its code**, because of the AGPL.

## 14. Others (from npm metadata and prior knowledge; not cloned)

- **Rive.** The renderer is open-sourced per Rive's blog. Web runtimes `@rive-app/canvas` and `webgl2` (MIT on npm, 2.58.0). Rive-format only, so it is not useful as a general renderer. **Licence of the C++ renderer is unverified.**
- **Pts.js** (Apache-2.0, 1.0.3): creative-coding helpers. Study only.
- **Rune.js** (2020): dead. **AVOID.**
- **Rough.js** (MIT, 2023): useful as a "sketchy" style node (it generates paths). REUSE as a node library.
- **zrender** (BSD-3, ECharts' renderer): a Canvas/SVG dual renderer from one model. STUDY.
- **Shared `repos/` folder** also holds `pixi-filters`, `skia-canvas`, `napi-canvas`, `earcut`, `libtess.js`, `lyon`, `kurbo` and `clipper2`. Other agents cover these.

---

## Answers to the key questions

**Q1. Can PixiJS draw precise, editable vector paths at quality (anti-aliasing, joins, huge counts)?**

Partly.
- **Joins, caps and miter limit**: correct (`buildLine.ts`).
- **Anti-aliasing**: MSAA by default; analytic anti-aliasing through the in-core `SmoothGraphics` (HHAA).
- **Curves**: flattened at build time with zoom-independent tolerance (`buildAdaptiveBezier.ts`, `scale = 1` TODO). Deep zoom shows facets unless the app rebuilds with zoom-aware smoothness, for example by re-tessellating visible paths when the zoom changes by 2x or more.
- **Fills**: earcut, with no robust non-zero fill for self-intersecting paths; no dashes in core.
- **Large counts**: excellent for static content (cached instructions, batching under 400 attributes, big contexts drawn standalone). Editing re-tessellates the whole context, so one Graphics per document path is required.
- **Fix for fill and dash quality**: pre-process geometry in our kernel (flatten with our own tolerance, resolve fill rule or boolean into simple polygons with holes, expand dashes), then hand Pixi triangles or a `GraphicsPath`. Alternatively, use a custom Mesh with a stencil-then-cover or analytic-coverage shader.

**Q2. Can Paper.js and Pixi coexist?**

Yes, if Paper is used as **plain-data geometry** (`paper/boolean`, `paper/offset`, `paper/smoothing`, `values/*`).
- That layer requires no DOM or canvas (`canvasProvider.getCanvas` returns null in workers without OffscreenCanvas), so it runs in a worker.
- Using Paper `Project` / `Item` doubles the scene graph and its transform and bounds caches, so avoid it.
- Paper's own drawing (`path/draw.ts`) is Canvas2D only and is not needed.

**Q3. Capability matrix**

| | Canvas2D | SVG DOM | PixiJS v8 | Custom WebGL2/WebGPU | CanvasKit |
|---|---|---|---|---|---|
| Vector path quality | Excellent (analytic anti-aliasing, all fill rules, dashes) | Excellent | Good with caveats (flattening, earcut, MSAA/HHAA) | Whatever you build (stencil-cover or analytic) | Excellent (Skia) |
| Text | Good (`fillText`, no shaping control) | Good, selectable | Raster texture / MSDF / HTML | DIY (MSDF / Slug) | Best (SkParagraph shaping) |
| Images | Good | OK | Excellent | Excellent | Excellent |
| Masks / clips | clip() exact, alpha masks via compositing | Exact | Stencil + alpha masks | DIY | Exact |
| Blend modes | All 16 CSS blends native, cheap | CSS mix-blend-mode | Native subset; advanced = filter + back-buffer copy | DIY (framebuffer fetch not available; ping-pong) | All, native |
| Filters / shaders | ctx.filter (CSS), no custom shaders | SVG filters (slow) | GLSL + WGSL filters, excellent | Full control | SkSL RuntimeEffect |
| Particles, 10k+ objects | Poor | Very poor | Excellent (ParticleContainer, batching) | Excellent | Medium (WASM call overhead) |
| Hit testing | isPointInPath / colour-key canvas (Konva) | DOM events | Tree walk + analytic shape tests, no index | DIY / GPU picking | Path.contains |
| Export | PNG; exact match of Chrome preview | SVG native | PNG via extract; per-Graphics SVG only | PNG | PNG, PDF (some builds), SVG canvas (unverified) |
| Size cost | 0 | 0 | ~282 KB gz | Our code | ~3 MB gz |

**Q4. Is a dual backend needed?**

Yes, but as **one document model with multiple *renderers*, not two engines of truth**.
- **Preview**: a GPU scene compositor (Pixi) fed tessellated geometry from our kernel.
- **Vector export**: SVG and Lottie are **serialisers from the document model**, not renderers. Pixi's `graphicsContextToSvg` is insufficient: it is per-Graphics, flattens holes and drops transforms and text.
- **Raster export**: render the same GPU pipeline offscreen at the target resolution (Pixi `extract`, RenderTexture) so shader and filter effects match. Optionally offer a Canvas2D "precise vector" raster path for vector-only documents. Pixi's own `CanvasRenderer` or a direct Canvas2D walker over the model can do that.
- **CI**: use resvg and ThorVG as reference rasterisers to check that SVG and Lottie exports match the preview.

**Q5. Coordinate systems and transform interop**

- **All candidates use y-down 2D affine matrices `[a, b, c, d, tx, ty]`**: Canvas2D `setTransform(a,b,c,d,e,f)`, SVG `matrix(a b c d e f)`, Pixi `Matrix(a,b,c,d,tx,ty)`, Paper `Matrix` (`basic/Matrix.ts`, `values/matrix.ts`), Fabric `transformMatrix`.
- So interop is direct, provided we fix one convention: **column-vector, `[a c tx; b d ty]`, angles in radians in the model, degrees only in the UI**.
- **Watch for:**
  1. **Paper handles are *relative* to the anchor** (`SegmentValues`), while Pixi, Canvas and SVG commands use absolute control points.
  2. **Paper `applyMatrix`**: Paper bakes transforms into segment coordinates by default (`_applyMatrix` is in `hosted/Hosting.ts` contentFields). Our model should store a local matrix plus untransformed geometry, and call Paper's value functions on already-transformed or local data explicitly.
  3. **Stroke-width scaling**: whether strokes scale with the transform (SVG `vector-effect: non-scaling-stroke`; Pixi `pixelLine`). Make it an explicit model property.
  4. **Resolution and DPR**: Pixi has `resolution`; canvas-sketch uses `pixelsPerInch` and units. The model should be in document units (px at 72 or 96 dpi, decide once), with render scale = zoom × DPR × exportScale.
  5. **WebGPU vs WebGL clip-space y and texture origin**: Pixi abstracts this. Custom shaders must not assume one.

---

## Rendering recommendation for our app

| Role | Choice | Why |
|---|---|---|
| Source of truth | **Our own document model** (plain data, columnar-friendly) | Required for nodes, JS nodes, animation and export. Do not use any library's scene graph as the model. |
| Geometry kernel | **Paper.js 1.x item-free entries** (`paper/boolean`, `paper/offset`, `paper/smoothing`, `values`), behind an adapter; pin the version. Fallback or companion: Clipper2 / polygon-clipping for polygon booleans (other agent), kurbo-style ideas. | Best JS Bézier booleans, offset and hit testing; MIT; worker-safe. Risk: single maintainer, 1.0 RC. |
| Interactive display + effects | **PixiJS v8** (WebGL2 default, WebGPU opt-in), one `Graphics` per path built from kernel geometry. Use `SmoothGraphics` or our own analytic-anti-aliasing mesh for vector edges, and re-tessellate on zoom-level buckets. Filters (GLSL+WGSL) for shader nodes; RenderTexture for node previews; ParticleContainer for particles. | Fastest mature 2D GPU engine; MIT; worker-capable; active. |
| Editor overlays (handles, selection, snapping) | A thin Pixi overlay layer (pixel-line strokes) or a separate Canvas2D/SVG overlay. Study Fabric's `controls/Control.ts` design. | Keeps handles crisp and independent of document effects. |
| Text | Shape with harfbuzzjs or opentype.js into **paths** in the kernel (vector, exportable); preview as paths, or as MSDF for large bodies. | Pixi text is raster; vector export needs outlines. |
| SVG export | Our own serialiser from the model (study Paper `svg/svgExport.ts`). Golden-test with **resvg** (MPL-2.0, unmodified). | Exact, editable output. |
| PNG / video export | The same Pixi pipeline offscreen at the export size; a deterministic virtual clock in the canvas-sketch style; WebCodecs or ffmpeg.wasm (other agent). | Preview matches export, including shaders. |
| Lottie export | Our own serialiser; validate and preview with **ThorVG `@thorvg/webcanvas`** (MIT, ~376 KB gz). | — |
| Optional high-fidelity raster | **CanvasKit** as a lazy-loaded export option (about 3 MB gz; WebGPU not in the npm build). | Skia-exact output for print. |
| JS → shader | Study **p5.strands** (LGPL, so ideas only) for a JS-authored shader DSL. | — |
| Avoid | Hydra (AGPL), p5 as core (LGPL + immediate mode), Fabric/Konva/SVG.js as engines, Rune.js (dead), Vello for now (no JS package). | — |

**Recommendation.** Build a **single document model**, a **Paper.js-backed geometry kernel running in a worker**, and **PixiJS v8 as the GPU display and effects compositor**.

Treat SVG, Lottie and JS-source export as **serialisers of the model**, and PNG and video export as **offscreen renders of the same Pixi pipeline**. Use resvg and ThorVG as reference rasterisers in tests.

The "dual backend" is therefore GPU for pixels plus serialisers for vectors. It is not a second live renderer. A Canvas2D renderer is only an optional fallback, which Pixi's own `CanvasRenderer` already gives us.

The main engineering investment is in four Pixi gaps:
1. Zoom-aware re-tessellation.
2. Correct fill rules and dashes, computed in the kernel.
3. Analytic anti-aliasing for vector edges (SmoothGraphics or our own shader).
4. A scene-level SVG exporter of our own.
