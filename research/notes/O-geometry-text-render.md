# O. Geometry, text-to-outlines and crisp vector rendering (Dec 2026)

Scope: the geometry and display base that the drawing tools need. This covers curve booleans, outline stroke, text to outlines, smooth display at any zoom, hit testing, and the package list. It builds on `notes/F-geometry-gpu-export.md` (F) and `notes/B-rendering.md` (B), and only covers what has changed since then or was missing.

**Method.** Clones are under `C:\Users\VISHESH2004\AppData\Local\Temp\claude\s\953330320536\scratchpad\repos\` (written `repos/` below): paper.js (fetched up to 2026-12-09), graphite, penpot, tldraw, excalidraw, storytold, harfbuzzjs, B/pixijs, vello, kurbo, and a new `linesweeper` clone. The npm tarballs for `paper@1.0.0-rc.1`, `path-bool@1.0.4` and `pathkit-wasm@1.0.0` were downloaded to `scratchpad/npmdl/`. The "min" and "gz" sizes are my own measurements: I bundled each entry with esbuild 0.25 (`--bundle --minify`) and gzipped it. Other sizes come from bundlephobia's API. Versions and dates come from `registry.npmjs.org` and `crates.io/api/v1`. A conclusion that is my judgement and not a sourced fact is marked **INFERENCE**.

---

## Summary table

| Need | Recommendation | Version · size · licence | Fallback |
|---|---|---|---|
| Curve booleans (union, subtract, intersect, exclude) that keep curves | **Paper.js `paper/boolean`** (item-free) | `paper@1.0.0-rc.1` (npm `next`, 2026-12-04) · **55.7 KB min / 22.1 KB gz** measured · MIT | **`pathkit-wasm` 1.0.0** (Skia PathOps only) · 324 KB wasm / 135 KB gz · BSD-3. Frozen since 2022, but small. Use it as an oracle in tests and as a "robust retry" when Paper throws or the area check fails. |
| Shape builder / fracture | `path-bool` (PathBool.js), which has `getFaces()` and `buildShape()` | 1.0.4 (2026-09-09) · 36.6 KB min / 12.9 KB gz · MIT | Paper `split()` plus our own face picking |
| Polygon booleans and offsets in the procedural graph | **clipper2-ts**, replacing `clipper-lib` | 3.0.0 (2026-12-02) · 111 KB min / 30.6 KB gz · BSL-1.0 | clipper2-wasm 0.4.0 (BSL-1.0) for heavy batches |
| Outline stroke and offset path on curves | **Paper `paper/offset`**: `outline()` and `offset()` | rc.1 · 87.4 KB min / 35.0 KB gz (the boolean and offset entries together: 89.2 / 35.8 KB) · MIT | PathKit `.stroke()` then `.simplify()` |
| Text to outlines | **harfbuzzjs** (shaping, plus `drawGlyph`/`glyphToJson` for outlines) | 1.6.4 (HarfBuzz 15.2.0) · about 434 KB wasm (F) · MIT | fontkit 3.0.0 (pure JS, 157 KB gz, MIT) |
| Display of the vector layer | **Pixi `SmoothGraphics`** (new in Pixi 8.23.0) for the shape being edited and for overlays. The settled vector layer is drawn by Canvas2D `Path2D` in a worker at screen resolution, re-rendered after a zoom settles. | pixi.js 8.23.0 · MIT | Plain `Graphics` with `antialias:true` |
| Hit testing | rbush for the live scene (flatbush for frozen snapshots). Then the fill test with Paper `contains()` or our own winding count, and stroke distance with bezier-js `project()` | rbush 4.0.1 (2.3 KB gz, MIT) · flatbush 4.9.0 (3.3 KB gz, ISC) · bezier-js 6.1.4 (8.2 KB gz, MIT, dormant) | `OffscreenCanvasRenderingContext2D.isPointInPath` / `isPointInStroke` as a check |
| Not now | Graphite's old `path-bool` crate (gone, see 1.2), linesweeper and craft-pathops (no wasm or npm package), CanvasKit (about 2.9 MB gz), and Vello (no JS package) | — | — |

---

## 1. Bézier booleans in the browser

### 1.1 Paper.js 1.0: status, robustness, size

- **Status.** On npm, `latest` is still 0.17.0 (2026-11-03) and `next` is `1.0.0-rc.1` (2026-12-04) (`registry.npmjs.org/paper`).
  - Upstream is changing fast. `origin/main` has **112 commits since 2026-12-04**, and the newest is 2026-12-09.
  - Several of those commits touch our code paths:
    - "Offset: Fix notches in offsets of curves with cusps close together"
    - "Boolean: Handle empty lists of regions"
    - "Offsetting: Fix round joins at steps and slivers at closing joints"

    (`git log origin/main --since=2026-12-04` in `repos/paper.js`)
  - So rc.1 is already behind upstream fixes. **INFERENCE:** pin an exact version, expect an rc.2, and re-run our corpus on every bump.
- **Algorithm.**
  - The booleans now trace "through a planar graph of the operands' curves, which each operation builds within one geometric tolerance". Intersections that fall within that tolerance merge, and coincident curves become one edge.
  - "Results are correct to within about five times that tolerance … under a thousandth of a unit on a drawing of 1,000 units, and stable under tiny moves of the operands" (`CHANGELOG.md`, 1.0.0-rc.1 section).
  - The changelog also lists fixes for "boolean operations losing areas", for touching and overlapping edges (#2290), and for backtracking while tracing. Those are exactly the classic Paper failure modes, and they are now addressed, though not yet proven over time.
- **API** (`dist/types/boolean/index.d.ts`). It works on plain data, with no Items:
  - `unite(regions[])`
  - `subtract(region, others)`
  - `intersect(region, others)`
  - `exclude(region, others)`
  - `contains(region, [x,y])`
  - `split(paths, region)`
  - `parseSVGPath` and `formatSVGPath`

  `RegionValues` carries a `fillRule` (`values/region.d.ts`). n-ary operations use a balanced tree ("Boolean: Share the balanced tree of operands with paper/boolean").
- **Size of the boolean part only:** 55,661 B min and 22,076 B gz, measured by bundling `dist/esm/boolean/index.js`. The full `paper-full.min.js` is about 431 KB (F).
- **Licence:** MIT (`LICENSE.txt`).
- **Risk:** one main author, and the code is a release candidate.

### 1.2 Graphite `path-bool`

- Graphite **no longer has its own path-bool crate.**
  - `node-graph/nodes/path-bool/Cargo.toml` (crate `path-bool-nodes`) now depends on `linesweeper = "0.5"` (root `Cargo.toml` line 297).
  - `src/lib.rs` does `use linesweeper::{BinaryOp, FillRule, binary_op}` and `linesweeper::topology::Topology`.
  - Graphite's licence is MIT OR Apache-2.0 (root `Cargo.toml`).
- The JS ancestor of the old crate still exists: npm **`path-bool` 1.0.4** (2026-09-09, MIT, repo `github.com/r-flash/PathBool.js`, © 2024 Adam Platkevič).
  - It is pure TS, and its curves stay curves: L, C, Q and A segments.
  - Inputs carry per-operand fill rules.
  - Operations: `Union`, `Difference`, `Intersection`, `Exclusion`, `Division` and `Fracture`.
  - It also has **`getFaces()` / `buildShape(indices)`, built for "shape builder" tools** (README in the tarball, `dist/types/path-boolean.d.ts`).
  - Its README still says "still in early stages … provide reduced examples of failure cases".
  - Size: 36.6 KB min / 12.9 KB gz (measured).
  - **INFERENCE:** a good second opinion, and the easiest route to a Shape Builder tool, but not the primary kernel.

### 1.3 linesweeper

- **Facts:**
  - Rust crate, MIT OR Apache-2.0 (`repos/linesweeper/Cargo.toml`).
  - crates.io latest is **0.5.0 (2026-10-05)**.
  - The GitHub repository is archived at 0.1.2. Its README says "**linesweeper has moved to Radicle!**" (`rad:z2jbcL8tV3Fqqqk1yPyGkDTjgaTfH`) and calls itself "currently in an early beta state".
  - It is a robust Bentley–Ottmann sweep over Bézier paths: `binary_op(a, b, FillRule, BinaryOp)` for two paths, and `Topology` for n-ary operations.
  - Dependencies are kurbo, polycool and arrayvec, and it is pure Rust.
- **No npm or wasm build exists** (npm search for "linesweeper" returns nothing).
  - **INFERENCE:** compiling it with `wasm-bindgen` is straightforward, since it has no I/O and no threads, but we would own the binding and the Rust toolchain.

### 1.4 craft-pathops (storytold)

- `repos/storytold/craft-libs/crates/pathops/Cargo.toml`: "curve-preserving booleans over linesweeper, Shape Builder regions, Live Paint planar maps, offset, outline stroke, simplify". It is MIT OR Apache-2.0.
- What has changed since our earlier notes:
  - It is **not on crates.io** ("crate `craft-pathops` does not exist").
  - It has **no wasm-bindgen layer.** The `crates/wasm` crate is a wasm *inspector* ("never executes code").
  - It depends on a **locally patched linesweeper 0.5.0** (`vendor/linesweeper/README.craft.md`, "Local changes": numeric hardening, NaN-total ordering, overflow checks). This tells us upstream 0.5.0 has edge cases that storytold had to patch.
- **INFERENCE:** the Phase-0 "craft-pathops WASM" bake-off costs more than first thought (Rust toolchain, our own bindings, a vendored patched dependency, and the AI-provenance question from earlier notes). Downgrade it to "study `boolean.rs` / `offset.rs` / `budget.rs` for ideas". Revisit only if Paper fails our corpus.

### 1.5 Skia PathOps

- **CanvasKit:** `canvaskit-wasm` 0.42.0 (2026-08-18), BSD-3. 7.3 MB wasm / 2.9 MB gz (B). Too big to load just for booleans.
- **PathKit:** `pathkit-wasm` 1.0.0 (2022-02-03), BSD-3 (Google header in `LICENSE`).
  - It is Skia's **PathOps-only** wasm: `bin/pathkit.wasm` is **324,290 B, 135,207 B gz** (measured).
  - API (`example.html`): `.op(path, PathKit.PathOp.{INTERSECT, DIFFERENCE, XOR, REVERSE_DIFFERENCE, UNION})`, `.simplify()`, `.stroke()`, `.dash()`, `.trim()`, `.toSVGString()`, and fill types.
  - It is **frozen**: `modules/pathkit` is gone from Skia main, where only `modules/pathops` and `canvaskit` remain (`skia.googlesource.com/skia/+/refs/heads/main/modules/`).
  - **INFERENCE:** that is fine for an oracle or fallback. PathOps was mature well before 2022.

### 1.6 Clipper2 in JS (polygons only)

- These are unchanged from F:
  - `clipper2-ts` 3.0.0 (2026-12-02, BSL-1.0, 111 KB min / 30.6 KB gz via bundlephobia)
  - `clipper2-wasm` 0.4.0 (2026-05-18, BSL-1.0)
- Upstream moved to `PolyClipping/Clipper2` and is C++ only from now on (F).
- Curves have to be flattened first. Afterwards you either keep polylines or refit them (Paper `paper/smoothing` `simplify()`, or the kurbo `fit.rs` approach).
- **INFERENCE:** refitted output loses the original control points and tangents, so it is wrong for editor booleans and fine for generative and plotter work.

### 1.7 Recommendation

- **Primary:** Paper `paper/boolean` in the geometry worker, behind our own `GeometryKernel.boolean(op, regions)`. Pin to an exact version.
- **Guard every result:**
  1. Check that the result is finite.
  2. Compare its area with the expected area, computed with Clipper2 on flattened copies within a tolerance. For example, union area must be at least the area of each operand, and at most their sum.
  3. If Paper throws or the check fails, **retry with PathKit** (lazy-loaded, 135 KB gz). Its output is cubics, quads and conics, which we convert to cubics.
  4. If PathKit also fails, fall back to Clipper2 on flattened curves plus a refit, and mark the shape "approximated".
- **Shape Builder** (later): PathBool.js `getFaces` / `buildShape`.
- **INFERENCE:** this gives curve-exact results in most cases at about 22 KB gz, keeps a robust fallback at a reasonable cost, and needs no Rust toolchain.

## 2. Stroke to outline and offset path on curves

| Option | Output | Quality notes | Source |
|---|---|---|---|
| **Paper `outline(paths, {width, join, cap, miterLimit, dashArray, dashOffset})`** and **`offset(region, distance, {join…})`** | Cubic Béziers, MIT | Variable-width `ProfilePath` (stroke profiles). Joins: miter, round, bevel. The rc and upstream fix notches at cusps, slivers at closing joints, and round joins of changing pens (2026-12-05 to 09 commits). Changelog: "Stroke profiles, outlines and offsets are faster and much more robust". | `dist/types/offset/index.d.ts`; `CHANGELOG.md`; `git log origin/main` |
| PathKit `.stroke({width, join, cap, miter_limit})` then `.simplify()` | Quads and cubics (Skia stroker) | Chrome-identical stroker; robust; no variable width | `pathkit-wasm` `example.html` |
| kurbo `stroke.rs` / `offset.rs` (Rust) | Cubics, fitted to tolerance | The best-studied reference ("Improved version of the cubic offset algorithm", Nov 2026, F). Would need wasm. | `repos/kurbo/kurbo/src/stroke.rs` |
| Clipper2 `InflatePaths` | Polygons | Robust. Right for procedural insets, hatching and plotters. | F |
| bezier-js `offset()` / `outline()` | Approximate per-curve arcs or cubics | Good for single curves and demos. Path-level joins are up to us. Dormant since 2023. | `repos/bezierjs/src/bezier.js` |

**Recommendation:** "Outline Stroke" = Paper `outline()` followed by `unite()` to remove self-overlaps. "Offset Path" = Paper `offset()`. The fallback is PathKit stroke plus simplify. Use Clipper2 for procedural offsets. **INFERENCE:** Paper is the only JS option with Bézier output, variable width and dashes in one call.

## 3. Text to outlines

| | harfbuzzjs | fontkit | opentype.js |
|---|---|---|---|
| Version / date | 1.6.4 (2026-10-22), HarfBuzz 15.2.0 (clone HEAD 2026-11-22) | 3.0.0 (2026-11-11); clone HEAD 2026-12-02 "Use VVAR for vertical advances" | 2.0.0 (2026-05-06); last merge 2026-05-19 |
| Shaping | Full HarfBuzz: every script, USE, AAT, features | Own JS shapers (Arabic, Indic, USE, Hangul, Myanmar, Thai, AAT morx), with Nov 2026 alignment to HarfBuzz (F) | Kerning plus `liga` and `rlig` only, partial Arabic and Thai (F) |
| Variable fonts | `font.setVariations()`, `face.getAxisInfos()` (`src/font.ts:601`, `src/face.ts:82`), and outlines follow the variation | `getVariation()`, gvar and CFF2 | fvar, gvar and avar tables (`src/variation.mjs`) |
| Outlines API | `font.drawGlyph(id, DrawFuncs)` with moveTo, lineTo, quadTo, cubicTo and close callbacks (quads are converted to cubics if no quad callback is set: `src/draw-funcs.ts:100-106`); `glyphToPath(id)` gives an SVG string; `glyphToJson(id)` gives commands (`src/font.ts:238, 384, 576`) | `glyph.path` (commands, `toSVG()`) | `glyph.getPath()` / `font.getPath()` |
| Size | About 434 KB wasm plus about 83 KB JS (F) | 377 KB min / 157 KB gz (bundlephobia) | 236 KB min / 65 KB gz (bundlephobia) |
| Worker | Yes: ESM (`package.json` `"type":"module"`), takes an ArrayBuffer, no DOM (README example) | Yes (pure JS) | Yes |
| Licence | MIT (HarfBuzz "Old MIT") | MIT | MIT |

**How to get Bézier paths:**

1. Shape the text: `buffer.addText` → `guessSegmentProperties()` → `hb.shape(font, buffer)`.
2. For each glyph, call `drawGlyph` with callbacks that write into our `PathData` at pen position + `x_offset`/`y_offset`.
3. Scale by `fontSize / unitsPerEm`, and flip y because font space is y-up.
4. Run Paper `unite()` on the result if overlapping contours (common in variable fonts) need merging before booleans.

**Recommendation:** use harfbuzzjs in the geometry/text worker, and keep fontkit as the no-wasm fallback. Keep opentype.js only if we ever need to *write* fonts. This is unchanged from F. Penpot also built its own text layout on its Skia wasm renderer (`repos/penpot/render-wasm/src/render/text.rs`, `shapes/text_paths.rs`), which shows that serious editors take ownership of text outlines.

## 4. Smooth vector display at any zoom

### 4.1 What the reference editors do (verified)

- **tldraw: SVG DOM per shape.**
  - Each shape renders inside `<svg className="tl-svg-container">` (`packages/editor/src/lib/components/SVGContainer.tsx:8-13`).
  - It is positioned with a CSS `transform` from the page matrix (`components/Shape.tsx:82-89`).
  - A separate `<canvas>` draws overlays (`default-components/CanvasOverlays.tsx`).
  - Culling (`Editor.getCulledShapes`, `editor/Editor.ts:5842`), an **RBush** spatial index (`managers/SpatialIndexManager/RBushIndex.ts`), and analytic `Geometry2d.nearestPoint` / `hitTestPoint` (`primitives/geometry/Geometry2d.ts:100-113`).
  - Licence: the proprietary tldraw licence (`LICENSE.md`), so **ideas only**.
- **Excalidraw: Canvas 2D plus a hand-drawn style.**
  - It now ships its own `@excalidraw/sloppy` package, "Ported from roughjs 4.6.4" with output kept identical (`packages/sloppy/README.md`), and uses `perfect-freehand` 1.2.0.
  - Each element is cached in its own canvas at the current zoom (`packages/element/src/renderElement.ts:241-305`, `generateElementCanvas`). The cache is rebuilt when `zoomValue` changes, **but not during a zoom gesture** (`shouldCacheIgnoreZoom`, lines 711-721): "the bitmaps stay at the old scale and are resampled, and blurry shapes look better … while still zooming" (lines 755-770).
  - There are separate static, new-element and interactive canvases (`packages/excalidraw/renderer/{staticScene,renderNewElementScene,interactiveScene}.ts`).
  - Licence: MIT.
- **Penpot: a Rust + Skia wasm renderer, opt-in beta.**
  - `render-wasm/Cargo.toml` uses `skia-safe` 0.153.3, and `README.md` says "uses Skia via custom binaries of the rust-skia crate" with an Emscripten target.
  - It uses 512-px tiles (`render-wasm/src/tiles.rs:212`) and a drag snapshot (`render/surfaces.rs:468 snapshot_for_drag_crop`).
  - It sits behind the `render-wasm/v1` feature flag (`frontend/src/app/main/data/changes.cljs:134`), released as "WebGL rendering (beta)" in Penpot 2.16 and opt-in (https://penpot.app/blog/penpots-new-rendering-system/; https://community.penpot.app/t/not-a-roadmap-but-whats-coming-in-penpot-june-2026/10628).
  - So the move to wasm/Skia is real, but it is **not the default**. Licence: MPL-2.0 (`LICENSE`), so **ideas only for us**: no file reuse is planned.
- **Graphite: Vello.**
  - Its root `Cargo.toml` pins `vello_gpu` / `vello_common` to a Keavon fork (lines 324-326).
  - The render output type "Rendered by Vello, with the overlays drawn over it" (`editor/src/node_graph_executor/runtime.rs:104`), and it has a pixel-preview mode (`node-graph/nodes/gstd/src/render_pixel_preview.rs:27`).
  - Licence: MIT/Apache.
- **Figma: its own C++ engine compiled to wasm.** WebGL since 2015, and WebGPU rolled out with a mid-session fallback to WebGL. The engine uses compute shaders, and Figma plans MSAA and RenderBundles (https://www.figma.com/blog/figma-rendering-powered-by-webgpu/, 2025-09-18).

### 4.2 Options in our stack

| Option | Quality at zoom | AA | Fill rules | Dashes | Cost and fit |
|---|---|---|---|---|---|
| **(a) Canvas2D `Path2D` at screen resolution** (worker `OffscreenCanvas` → `ImageBitmap` → Pixi sprite), re-rendered when the zoom settles | Exact: the browser's Skia rasteriser at every zoom | Best | `nonzero` and `evenodd` natively | `setLineDash` | We already have this pipeline (`src/features/sketch-host/sketch.worker.ts`). Re-rasterising a few thousand paths costs a few ms to tens of ms (**INFERENCE**, not benchmarked), which is too slow for every drag frame but fine after the zoom settles. |
| **(b) Pixi v8 `Graphics`** | Curves are flattened **once, at local scale**: `buildAdaptiveBezier.ts:37 const scale = 1;`, `bezierSmoothness` 0.5. Facets show at deep zoom unless re-tessellated. | MSAA only | No general nonzero/evenodd. Holes need `cut()`, and the SVG parser only splits holes for explicit `evenodd` (`svg/SVGParser.ts:145-151`). | No | Fast for static content; editing re-tessellates the whole context (B) |
| **(b′) Pixi `SmoothGraphics` (new in v8.23.0, PR #12002)** | Same flattening, but edges are anti-aliased in the shader "at any scale and resolution". `pixelLine` keeps the width. | Analytic, about 1 px, without MSAA, and works in RenderTextures and filters | Same as (b) | **`DashLineShader`** (strokes only; never batched) | More and larger vertices, and moving batched instances re-upload. The docs advise `isRenderGroup` or `batchMode:'no-batch'` (`src/scene/__docs__/graphics/graphics-smooth.md`). |
| (c) CanvasKit | Skia-exact | Best | Yes | Yes | About 2.9 MB gz, and a second GPU context next to Pixi |
| (d) Vello / ThorVG wasm | Vello: excellent. ThorVG: good | Analytic | Yes | Yes | Vello: still **no JS package** (npm search shows only third-party wrappers such as `@infinite-canvas-tutorial/vello` 0.0.3). ThorVG `@thorvg/webcanvas` 1.1.4 is 376 KB gz and MIT (B), but it is another renderer owning another canvas. |

### 4.3 Recommendation: three layers, with a "live object" split

This is **INFERENCE** that combines the verified patterns above.

1. **Settled vector layer = (a).**
   - The vector document is rasterised by Canvas2D in the existing worker at device-pixel resolution, **only over the visible viewport**, and possibly in 512-px tiles as Penpot does. It is shown as an ImageBitmap sprite in Pixi.
   - This gives Skia-exact AA, both fill rules and dashes at every zoom, and composites the same way as the raster sketch layers already do.
2. **Zoom and pan gesture.**
   - Transform the existing bitmaps (blurry but instant) and re-render when the gesture has been idle for about 100-150 ms. This is Excalidraw's `shouldCacheIgnoreZoom` rule.
   - Optionally keep a ×2 / ×0.5 pyramid so that a pinch shows a sharper intermediate.
3. **Live object(s) = Pixi `SmoothGraphics` on the main thread.**
   - When the user grabs a handle, remove the selected shapes from the worker's next raster pass ("hole-punch" them, so they are not drawn twice).
   - Draw them as `SmoothGraphics` rebuilt every pointer move. One context per shape, `batchMode:'no-batch'`, and `bezierSmoothness` scaled to the zoom so curves don't facet.
   - On pointer-up, send the final geometry to the worker, re-raster, and swap the result in on the next frame.
   - Even-odd self-intersecting fills in the live preview: run them through a quick Paper `unite`/`reduceRegion`, or accept the preview approximation. **INFERENCE:** rare during a drag.
4. **Overlays** (handles, bounding boxes, snapping guides, hover outline): a `SmoothGraphics` layer with `pixelLine:true`, or a separate Canvas2D overlay as tldraw and Excalidraw do. Overlays are never part of the document raster.
5. **Escalation path.** If thousands of shapes must animate every frame (procedural playback), move those layers to `SmoothGraphics` permanently, re-tessellating at zoom buckets (×2 steps). Consider Vello or CanvasKit only if both approaches fail.

## 5. Hit testing

- **Broad phase:**
  - **rbush 4.0.1** (MIT, 2.3 KB gz) for the live, editable scene, with insert and remove on each edit. tldraw does the same (`RBushIndex.ts`).
  - **flatbush 4.9.0** (ISC, 3.3 KB gz, 2026-11-26) for frozen sets: generative output, snapping targets, and procedural layers rebuilt each frame.
  - Store world-space AABBs expanded by half the stroke width and the miter allowance.
- **Fill test:**
  - Transform the point into the shape's local space, then use Paper `contains(region, [x,y])` (`boolean/index.d.ts:46`, fill-rule aware via `RegionValues.fillRule` and `values/region.d.ts` `containsPoint(curves, fillRule, point)`).
  - Alternatively, write our own winding count over flattened segments, which is about 60 LOC. **INFERENCE:** our own is faster per pointer move. Keep Paper as the exact path for edge cases.
- **Stroke and outline test:**
  - Distance to curve ≤ stroke width / 2 + a tolerance in screen pixels converted to world units.
  - bezier-js `project(point)` (LUT plus refinement) is fine per curve. It is dormant but stable (`repos/bezierjs`, last commit 2023-11-16), MIT.
  - Paper's nearest-point code lives in `values/curve` but is **not exported** from the public entries (`package.json` exports: only `./boolean`, `./offset`, `./smoothing` among the geometry entries). So either use bezier-js or port kurbo's `ParamCurveNearest` (MIT/Apache, `repos/kurbo`).
  - Joins and caps matter only at corners. **INFERENCE:** treat them as round for hit purposes, which is a common editor convention.
- **Check / fallback:** `OffscreenCanvasRenderingContext2D.isPointInPath(path2d, x, y, fillRule)` and `isPointInStroke` with the same lineWidth, lineJoin and miterLimit give exact answers. Use them in tests and as an ambiguity breaker.
- **Raster sketch layers:** alpha-sample the layer's ImageBitmap at the point, cached via `getImageData` on demand. Fabric and tldraw's `ImageAlphaCache.ts` do something similar.

## 6. Recommended geometry kernel

| Package | Version | Size (gz) | Licence | Role |
|---|---|---|---|---|
| `paper` (`/boolean`, `/offset`, `/smoothing` only) | 1.0.0-rc.x, **pinned exactly** | 22.1 KB (bool), 35.8 KB (bool+offset), 9.3 KB (smoothing) | MIT | Curve booleans, outline stroke, offset, simplify and smooth |
| `pathkit-wasm` | 1.0.0 | 135 KB wasm (lazy) | BSD-3-Clause | Fallback booleans and stroker; test oracle |
| `clipper2-ts` (replaces `clipper-lib` 6.4.2) | 3.0.0 | 30.6 KB | BSL-1.0 | Polygon booleans and offsets for the graph |
| `harfbuzzjs` | 1.6.4 | about 434 KB wasm (raw; lazy) | MIT | Shaping, variable fonts, glyph outlines |
| `rbush` | 4.0.1 | 2.3 KB | MIT | Live scene index |
| `flatbush` | 4.9.0 | 3.3 KB | ISC | Static and per-frame index |
| `bezier-js` | 6.1.4 | 8.2 KB | MIT | Per-curve projection, arc length, LUT |
| `d3-delaunay` (existing) | 6.0.x | — | ISC | Voronoi and Delaunay |
| `path-bool` (later) | 1.0.4 | 12.9 KB | MIT | Shape Builder faces |
| `fontkit` (optional) | 3.0.0 | 157 KB | MIT | No-wasm text fallback |

**What we build ourselves:**

1. A `PathData` model: absolute cubic segments, closed flags, a fill rule, and a local matrix separate from the geometry. Convert to Paper's relative-handle `SegmentValues` at the adapter (see B §"Matrix conventions").
2. The `GeometryKernel` adapter running in a worker. It has the guard (finite check plus Clipper2 area check) and the Paper → PathKit → Clipper2 fallback chain. It also needs a **fuzz and golden corpus**: overlapping circles, coincident edges, touching corners, self-intersecting stars, glyph outlines, and outputs of the hand-drawn brush.
3. Flatten, `Path2D` and `SmoothGraphics` emitters: one adaptive flattener with a zoom-aware tolerance (about 0.25 device px), shared by Clipper2 input, the live preview and hit testing.
4. The tiled viewport raster scheduler (rendering only what is visible, debouncing on zoom, the live-object hole-punch) and the overlay layer.
5. The winding-number point test and the stroke-distance test, about 150 LOC with bezier-js.
6. Text layout glue: line breaking, alignment, and handing outlines to the kernel. HarfBuzz does the shaping.

**Avoid or defer:**
- CanvasKit as a display engine.
- Vello (no JS package).
- A Rust/wasm toolchain for linesweeper or craft-pathops (study `craft-libs/crates/pathops/src/{boolean,offset,budget}.rs` for ideas only).
- Paper Items and Project.
- Penpot, tldraw and other non-permissive code beyond ideas: tldraw's licence is proprietary and Penpot is MPL-2.0. MPL is allowed, but we have no reason to copy files.

## Sources (opened)

- `repos/paper.js`: `CHANGELOG.md`, `git log origin/main`. `npmdl/paper/package`: `package.json` exports, `dist/types/{boolean,offset,smoothing}/index.d.ts`, `dist/types/values/region.d.ts`.
- `npmdl/pb/package` (path-bool): `README.md`, `LICENSE`, `dist/types/path-boolean.d.ts`. `npmdl/pk/package` (pathkit-wasm): `README.md`, `CHANGELOG.md`, `LICENSE`, `example.html`, `bin/pathkit.wasm`.
- `repos/graphite`: `Cargo.toml`, `node-graph/nodes/path-bool/{Cargo.toml,src/lib.rs}`, `editor/src/node_graph_executor/runtime.rs`.
- `repos/linesweeper`: `README.md`, `Cargo.toml`. https://crates.io/api/v1/crates/linesweeper
- `repos/storytold/craft-libs`: `Cargo.toml`, `crates/pathops/Cargo.toml`, `crates/wasm/Cargo.toml`, `vendor/linesweeper/README.craft.md`.
- `repos/harfbuzzjs`: `README.md`, `package.json`, `src/font.ts`, `src/draw-funcs.ts`, `src/face.ts`.
- `repos/B/pixijs`: `src/scene/graphics/shared/buildCommands/buildAdaptiveBezier.ts`, `svg/SVGParser.ts`, `src/scene/graphics-smooth/*`, `src/scene/__docs__/graphics/graphics-smooth.md`. https://github.com/pixijs/pixijs/releases (v8.23.0).
- `repos/tldraw/packages/editor/src/lib/...` (files cited in 4.1 and 5), `LICENSE.md`.
- `repos/excalidraw/packages/element/src/renderElement.ts`, `packages/sloppy/README.md`, `packages/*/package.json`, `LICENSE`.
- `repos/penpot`: `render-wasm/{README.md,Cargo.toml,src/tiles.rs,src/render/surfaces.rs}`, `frontend/src/app/main/data/changes.cljs`, `LICENSE`.
- https://skia.googlesource.com/skia/+/refs/heads/main/modules/; https://www.figma.com/blog/figma-rendering-powered-by-webgpu/; https://penpot.app/blog/penpots-new-rendering-system/
- npm registry JSON for every package version above; bundlephobia API for the flatbush, rbush, bezier-js, opentype.js, fontkit and clipper2-ts sizes.
