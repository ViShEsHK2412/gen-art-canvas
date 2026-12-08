# F. Geometry kernels, fonts/text, GPU image processing, simulation, export/encoding

Research date: 2026-12-08. Scope: a JS-first 2D generative graphics app (vector editor + node graph + user JS nodes + animation over one shared document model).

## How this was checked

- **Repos:** shallow clones (`--depth 30 --filter=blob:none`) are under `C:/Users/VISHES~1/AppData/Local/Temp/claude/s/953330320536/scratchpad/repos/<name>`. I read files with `git show HEAD:<path>`.
- **Activity:** "last commit" is the HEAD commit date. "Commits in the last 12 months" is capped at 30 because of the clone depth.
- **npm:** versions, publish dates, licenses and unpacked sizes come from `registry.npmjs.org/<pkg>`. File sizes come from `unpkg.com/<pkg>@<ver>/?meta`.
- **Web sources:** browser support comes from caniuse, the gpuweb wiki and MDN. Each is cited where it is used.
- **Size figures:** these are raw file sizes on disk (minified where a min build exists), not gzip. Treat them as relative only.
- **Uncertainty** is marked **[unverified]** or **[inference]**.

---

## 0. Headline findings (things that change the plan)

1. **Clipper2 has a new maintainer.** The AngusJohnson/Clipper2 README now says Angus is retiring. Development moves to **https://github.com/PolyClipping/Clipper2**, led by Seth Hillbrand, and *"Clipper will, however, become a C++ only library"*. The C# and Delphi versions will no longer be developed. For JS this means:
   - **clipper2-ts** (https://github.com/countertype/clipper2-ts, npm `clipper2-ts` 3.0.0, published 2026-12-02, BSL-1.0) is a pure-TypeScript port. It tracks the PolyClipping upstream.
   - **Clipper2-WASM** (https://github.com/ErikSom/Clipper2-WASM, npm `clipper2-wasm` 0.4.0, 2026-05-18, BSL-1.0) is the fast option.
2. **Paper.js has been rewritten in TypeScript.** npm `paper@1.0.0-rc.1` was published 2026-12-04 under the `next` tag; `latest` is 0.17.0 from 2026-11-03. It has standalone entry points that work on plain path data, with no scene graph:
   - `paper/boolean`: `unite`, `subtract`, `intersect`, `exclude`
   - `paper/offset`: `offset(region, distance)`, `outline(paths, {width, join, cap, miterLimit, dashArray})`
   - `paper/smoothing`

   Source: `repos/paper.js/src/boolean/index.ts`, `src/offset/index.ts`, `CHANGELOG.md`. This is the only maintained **curve-preserving** (Bézier in, Bézier out) boolean, offset and stroke-outline kernel in JS. Clipper2 only works on flattened polygons.
3. **rapier.js is archived into the main repo.** Its README says it *"has been merged into the main Rapier repository: https://github.com/dimforge/rapier (into the `typescript` directory)"*. npm `@dimforge/rapier2d` 0.21.0 was published 2026-09-25 and comes from that repo.
4. **mp4-muxer and webm-muxer are deprecated** in favour of **Mediabunny** (MPL-2.0, v1.66.5, 2026-11-26). Mediabunny also has `@mediabunny/server` for Node, Bun and Deno (hardware H.264, HEVC, VP9, AV1 and ProRes via NodeAV). That gives one muxer and encoder API for the browser and the CLI.
5. **The default `@ffmpeg/core` is GPL-2.0-or-later.** It is built with `--enable-gpl --enable-libx264 --enable-libx265` (from the `Dockerfile`; `packages/core/package.json` says `"license": "GPL-2.0-or-later"`). The core wasm is about 31 MB. The ffmpeg.wasm repo has had no commits since 2025-09-16, and its README badge says "stability-experimental".
6. **WebGPU still cannot be the only GPU backend.** Firefox has no Linux or Android release, and Chrome on Linux is limited to some GPUs (see §3.1). Plan for WebGL2 as the baseline, with WebGPU as an optional faster path.
7. **The Book of Shaders is not openly licensed.** Its LICENSE reads *"Copyright (c) Patricio Gonzalez Vivo, 2015 … All rights reserved."* You can learn from it, but don't ship its shader text.

---

## 1. Geometry

### 1.1 Booleans and polygon clipping

| Lib | URL | License | Activity | Model | Notes |
|---|---|---|---|---|---|
| **Paper.js 1.0-rc** `paper/boolean` | https://github.com/paperjs/paper.js | MIT (`LICENSE.txt`, headers "Copyright (c) 2011 - 2026, Jürg Lehni & Jonathan Puckey") | Very active: last commit 2026-12-05, 30+ commits in 12 months; 0.13–0.17 released Oct–Nov 2026, 1.0.0-rc.1 on 2026-12-04 | **Curves**: cubic Béziers in, cubic Béziers out | Files: `src/boolean/{graph,split,operations,index}.ts`; `src/path/boolean.ts`. API takes `RegionValues` (plain data) and has `parseSVGPath`/`formatSVGPath`. Full browser bundle is about 310 KB (`paper-slim.min.js`) to 431 KB (`paper-full.min.js`); the ESM subpath entries should tree-shake. Historically Paper booleans struggled with degenerate and coincident curves; the changelog says outlines and offsets are "much more robust". Not benchmarked here. Note it is still an **rc**. |
| **Clipper2** (C++ upstream) | https://github.com/AngusJohnson/Clipper2 (moved to https://github.com/PolyClipping/Clipper2) | **BSL-1.0** (`LICENSE`) | Old repo frozen (last commit 2026-10-29, README only); new org is live (`git ls-remote` HEAD 733d8da) | Polygons, integer or double with scaling | Union, intersection, difference and XOR, plus offsetting (`InflatePaths`), rect clip, Minkowski, and Z callbacks. The industry standard for robustness. |
| **clipper2-ts** | https://github.com/countertype/clipper2-ts | BSL-1.0 | npm 3.0.0, 2026-12-02 | Polygons | Pure TS, ESM. `clipper2.min.mjs` is about 106 KB. Its README says it is faster than JS Clipper1 ports and slower than the WASM build (no numbers). Uses JS `Number`, so it throws above the safe-integer range. |
| **clipper2-wasm** | https://github.com/ErikSom/Clipper2-WASM | BSL-1.0 | npm 0.4.0, 2026-05-18; last commit 2026-05-18 | Polygons | `clipper2z.wasm` is about 209 KB, plus about 232 KB for the utils wasm. Needs manual memory management (Emscripten objects need `.delete()`). |
| clipper-lib (Clipper1 JS) | npm `clipper-lib` | BSL | 6.4.2, old | Polygons | Superseded. |
| js-angusj-clipper | https://github.com/xaviergonz/js-angusj-clipper | MIT wrapper (Clipper1 wasm) | Last commit 2024-01-02 | Polygons | Stale. |
| polyclip-ts | https://github.com/luizbarboza/polyclip-ts | MIT | Last commit 2025-11-09; npm 0.16.8, 2024-12 | Polygons (GeoJSON-style) | TS fork of polygon-clipping. UMD min is about 42 KB. |
| polygon-clipping | https://github.com/mfogel/polygon-clipping | MIT | Last commit 2024-04-18 | Polygons | Effectively unmaintained. |
| martinez-polygon-clipping | https://github.com/w8r/martinez | MIT | Active (2026-11-09, v0.9.1) | Polygons | Martinez–Rueda. Small (about 50 KB unpacked). |
| @flatten-js/core | https://github.com/alexbol99/flatten-js | MIT | Very active (2026-12-07, v1.7.1) | Segments and **arcs** (no Béziers) | Planar geometry: booleans with arcs, distances, intersections, a planar set index. Useful for CAD-style needs. |
| CanvasKit PathOps | npm `canvaskit-wasm` 0.42.0 (2026-08-18), BSD-3-Clause | BSD-3 | Google Skia | **Curves** (Skia `SkPathOps`) | `Path.op()`, `Path.simplify()`, `Path.stroke()`. About **7–8 MB wasm** (`bin/canvaskit.wasm` 7146 KB). Robust and battle-tested in Chrome, but heavy. Realistic only as an optional, lazily loaded worker module or on the server. |

**Verdict.**
- Use **Paper.js `paper/boolean`** as the curve-preserving boolean for editor operations (Pathfinder-style union, subtract and so on). Pin the version and fuzz-test it against your own corpus.
- Use **Clipper2** (clipper2-ts first; clipper2-wasm when performance matters) for the procedural graph: thousands of polygons, offset or inset hatching, and robust area operations after flattening.
- Keep **CanvasKit PathOps** as an optional fallback ("robust mode") or server-side oracle.
- Do not build your own boolean kernel.

### 1.2 Offsetting and stroke-to-outline

- **Paper.js 1.0 `paper/offset`** (`src/offset/{offset,outline,pen,profile,round,sweep,curves}.ts`): `offset()` handles region and path offsets, and `outline()` handles stroke expansion with join, cap, miter, dash and variable-width "stroke profiles". These are **Bézier outputs** in JS, MIT. This is the best fit for "Outline Stroke" and "Offset Path" in the editor.
- **kurbo** (Rust, https://github.com/linebender/kurbo, Apache-2.0 OR MIT, v0.13.1, very active: last commit 2026-12-07, and *"Improved version of the cubic offset algorithm (#628)"* landed 2026-11-26):
  - `kurbo/src/stroke.rs` provides `pub fn stroke(path, &Stroke, &StrokeOpts, tolerance) -> BezPath` and `dash()`.
  - `kurbo/src/offset.rs` (with `offset_oracle.rs`) does cubic offset curve fitting, and `fit.rs`/`simplify.rs` do curve fitting.
  - The docs say the output *"is based on computing parallel curves and adding joins and caps, rather than computing the rigorously correct parallel sweep"* (Nehab 2020). The output can self-overlap, so it needs nonzero fill, or a union pass for a clean outline.
  - Best **reference implementation** to port or consult. It could be compiled to wasm via wasm-bindgen if needed. I found no maintained npm wasm build of kurbo **[unverified]**.
- **lyon** (Rust, https://github.com/nical/lyon, MIT/Apache-2.0): on 2026-10-23 it added *"path offsetting and stroke-to-fill conversion to the algorithms crate"* (`crates/algorithms/src/offset.rs`). Its tessellators (`crates/tessellation/src/fill.rs`, stroke) remain the reference for GPU vector tessellation.
- **Clipper2 `InflatePaths`**: a polygon offset with round, square, miter and bevel joins. Use it for procedural insets, contour lines and pen-plotter hatching.
- **Skia (CanvasKit) `Path.stroke()` then `Path.simplify()`**: robust but heavy.

**Recipe.**
- Editor: Paper `outline()`, then `unite()` for a clean outline.
- Graph: flatten with an adaptive tolerance, then Clipper2 offset, then optionally refit curves (`kurbo/simplify.rs` approach or Paper `smoothing`).

### 1.3 Bézier math and path utilities

| Lib | License | Status | Verdict |
|---|---|---|---|
| **bezier-js** (https://github.com/Pomax/bezierjs) | MIT | **Dormant**: last commit 2023-11-16, npm 6.1.4 from 2023-07 | Reuse for single-curve operations (project, LUT, offset approximation, intersections, arc-length). Stable, about 42 KB cjs. Don't depend on it for path-level work. |
| **kurbo** | MIT/Apache | Active | Algorithm reference: arc length, nearest point, fit, offset, stroke, simplify. |
| **svgpath** (https://github.com/fontello/svgpath) | MIT | Active (2026-12-05, 2.7.0); about 16 KB | Parse, transform, absolutize, unarc. Tiny. Good for import and normalisation. |
| **svg-path-commander** (https://github.com/thednp/svg-path-commander) | MIT | Very active (2026-12-07, 2.4.3) | Richer: bbox, length, point-at-length, path-to-cubic, morph prep. |
| simplify-js (mourner) | BSD-2 **[from memory, not re-verified]** | Old but trivial | Polyline RDP plus radial distance. Tiny. Easy to vendor or reimplement. |

### 1.4 Triangulation, Delaunay and Voronoi

| Lib | License | Status | Notes |
|---|---|---|---|
| **delaunator** (https://github.com/mapbox/delaunator) | ISC | Active (2026-10-31, v5.1.0) | `delaunator.min.js` is about 7.7 KB. The fastest JS Delaunay. Typed-array output (`triangles`, `halfedges`). |
| **d3-delaunay** (https://github.com/d3/d3-delaunay) | ISC | Active (2026-11-03, 6.0.6) | About 19 KB min. Wraps Delaunator and adds a **Voronoi** with bounding-box clipping (`voronoi.cellPolygon(i)`, `renderCell`), `find(x,y)` and neighbours. **Use this for Voronoi and Delaunay nodes.** |
| **earcut** (https://github.com/mapbox/earcut) | ISC | Active (2026-10-23, 3.2.4) | About 9.5 KB min. Fast polygon-with-holes triangulation for GPU fill meshes. Not Delaunay quality. |
| libtess.js | SGI-B-2.0 | Dead (2015) | Robust winding-rule tessellation (GLU port). Only if you need nonzero/even-odd tessellation of self-intersecting input. Prefer Clipper2 union, then earcut. |
| cdt2d | MIT | Dead (2015) | Constrained Delaunay. |
| poly2tri.js | BSD-3 | Dead (2017) | Constrained Delaunay. Breaks on degenerate input. |

**Verdict.** Reuse d3-delaunay and delaunator for Delaunay and Voronoi. Use earcut (after Clipper2 cleanup) for GPU fills. A maintained JS constrained-Delaunay library is a gap: build one on top of Delaunator (it has `constrain` examples), or skip it.

### 1.5 Noise, RNG and sampling

- **simplex-noise** (https://github.com/jwagner/simplex-noise.js), MIT, 4.0.3 from 2024-07. Dormant but complete.
  - API: `createNoise2D/3D/4D(prng?)`.
  - The README shows seeding with `alea`, and claims about *"70 million noise2D() calls/second … (Ryzen 5950X)"*.
  - Reuse it. Also write GPU noise in GLSL/WGSL (classic Ashima/Gustavson simplex is MIT **[from memory]**).
- **Seedable RNG:** `pure-rand` (MIT, 8.4.2, 2026-07, maintained; used by fast-check) or `alea` (MIT, 2021). Or vendor a 10-line sfc32/mulberry32/xoshiro128**. **Build (vendor)**: determinism matters for export, so pin your own implementation and serialise seeds in the document.
- **Poisson disk:** `fast-2d-poisson-disk-sampling` and `poisson-disk-sampling` (kchapelier, MIT, 2022). Both accept a custom RNG. Reuse, or write a Bridson sampler in about 80 lines.

### 1.6 Spatial indexing (hit testing, particles)

- **flatbush** (https://github.com/mourner/flatbush), ISC, very active (2026-12-03, 4.9.0). A static packed Hilbert R-tree. Rebuild it per frame for particles or for frozen geometry snapshots.
- **rbush** (MIT, 4.0.1, 2024-08). A dynamic R-tree for the editor's live scene hit-testing (insert and remove).
- **kdbush** (ISC, 4.1.0, 2026-05). A static point index for particle neighbour queries.

Verdict: reuse all three. They are tiny.

### 1.7 Physics and simulation

| Lib | License | Status | Size | Verdict |
|---|---|---|---|---|
| **Rapier 2D** (`@dimforge/rapier2d` and `-compat`) | Apache-2.0 | npm 0.21.0 (2026-09-25); JS now lives in https://github.com/dimforge/rapier `typescript/` | **wasm about 2.3 MB** (`rapier_wasm2d_bg.wasm`); the `-compat` build inlines it as base64 (`rapier.mjs` about 3.3 MB) | Best choice for **deterministic** simulation: Rapier advertises cross-platform determinism with the enhanced-determinism build **[unverified for the JS package]**. Fast, with snapshot and restore (`world.takeSnapshot()`), which is ideal for scrubbable timelines. Lazy-load it. |
| **planck.js** (https://github.com/piqnt/planck.js) | MIT | Active (2026-11-14; npm 1.5.1, 2026-10-12; repo tagged v1.6.0) | About 290 KB min | A Box2D port in pure JS. Good middle ground with no wasm. |
| **Matter.js** (https://github.com/liabru/matter-js) | MIT | Repo has some 2026 activity (compound inertia fix 2026-09-23, CI work), but the **last npm release is 0.20.0 from 2024-06-23** | About 82 KB min | Easy API but slow-moving, and its solver is less stable for stacking. Fine for playful demos; not the core choice. |
| Verlet libs (e.g. `verlet-engine` 2.0.0, 2025-11, MIT) | various | Small and hobby-grade | — | **Build**: Verlet, position-based dynamics, boids, flocking and flow-field particles are about 200 lines each. Write them as CPU nodes with typed arrays, or as WebGPU compute or WebGL2 transform-feedback/ping-pong textures. |

**Determinism for export.** Run the simulation on a fixed timestep driven by frame index, not by wall-clock time. Cache states per keyframe (Rapier snapshots) so scrubbing and export give identical frames.

---

## 2. Fonts and text

### 2.1 Libraries

| Lib | URL | License | Status | Shaping | Variable fonts | Size |
|---|---|---|---|---|---|---|
| **harfbuzzjs** | https://github.com/harfbuzz/harfbuzzjs | MIT (HarfBuzz itself is "Old MIT") | Very active: HarfBuzz 15.2.0 on 2026-11-22; npm 1.6.4 on 2026-10-22; maintainer Khaled Hosny | **Full HarfBuzz**: all scripts, the Universal Shaping Engine, AAT, features | `font.setVariations()`, `face.getAxisInfos()`; outlines come out varied | `harfbuzz.wasm` about 434 KB, `index.mjs` about 83 KB; optional `harfbuzz-subset.wasm` about 668 KB |
| **fontkit** | **https://github.com/foliojs/fontkit** (the user's `github.com/fontkit/fontkit` is not the canonical repo; npm `fontkit` points to `git://github.com/foliojs/fontkit.git`) | MIT | **Revived**: v3.0.0 on 2026-11-11, many fixes in Nov 2026 (MVAR, VVAR, GPOS variation rounding "like HarfBuzz", Myanmar shaper ported from HarfBuzz, TS declarations) | Own JS shapers: Default, Universal, Arabic, Indic, Hangul, Hebrew, Myanmar, Thai, plus AAT `morx` | Yes: `font.getVariation({wght:…})`, gvar/CFF2 (the opentype.js README credits fontkit for CFF2) | TTFFont module about 238 KB, IndicShaper about 121 KB; tree-shakable via `fontkit/core` + `registerShaper` |
| **opentype.js** | https://github.com/opentypejs/opentype.js | MIT | npm **2.0.0** on 2026-05-06; master activity in May 2026 | **Limited**: kerning (GPOS/kern), README says *"Currently only ligature features "liga" and "rlig" are supported"*, plus Arabic and Thai helpers (`src/features/`). No full GSUB/GPOS engine, no Indic. | Has `fvar`, `gvar`, `avar`, `HVAR`, `cvar` tables and `src/variation.mjs` (`VariationManager`) | About 240 KB min |

Other text tools:
- **linebreak** (https://github.com/devongovett/linebreaker, MIT, 2.2.0 on **2026-12-06**): UAX #14 line-break opportunities.
- **bidi-js** (https://github.com/lojjic/bidi-js, MIT, 1.1.0 on 2026-09-06, about 12 KB min): UAX #9 embedding levels and reordering. It is what troika-three-text uses **[from memory]**.
- **Intl.Segmenter** (built into browsers): grapheme and word segmentation, needed for Thai, Lao and Khmer word breaks.
- **@chenglou/pretext** (MIT on npm, 1.0.0, 2026-10-14): DOM-free multiline layout, but it measures with **canvas `measureText`**. Its README says *"Pretext doesn't give bidi levels or a visual order"* and that it does not support `font-feature-settings`. It is good for UI text, **not** for a font-file-based text-to-path pipeline.

### 2.2 Recommended text-to-path pipeline

1. **Font loading:** fetch the font bytes, then create `hb.Blob`, `hb.Face` and `hb.Font`. Keep the bytes in the document's asset store, hashed, so exports are reproducible.
2. **Itemize:** run `bidi-js` for embedding levels, split by script with `Intl.Segmenter` and Unicode script properties (`\p{Script=…}`), and split on font fallback (cmap coverage via `font.glyph(codepoint)`).
3. **Shape** each run with HarfBuzz: `buffer.addText`, set direction, script and language (or `guessSegmentProperties()`), apply features (`hb.shape(font, buffer, features)`), and apply variations (`font.setVariations([{tag:'wght', value:650}])`).
4. **Line breaking:** UAX #14 opportunities (linebreak) combined with shaped advances. Do greedy breaking first; Knuth–Plass is optional. Re-shape across break boundaries when needed (the HarfBuzz "unsafe-to-break" flag).
5. **Reorder** lines visually (bidi-js `getReorderSegments`).
6. **Outlines:**
   - `font.glyphToPath(gid)` returns an SVG path string.
   - `font.drawGlyph(gid, drawFuncs)` uses streaming callbacks (`src/font.ts` line 238). Prefer this so you can build your own path structure directly with no string parsing.
   - Apply the shaped position offsets. Outlines reflect the current variation coordinates.
7. **Text on path / per-glyph effects:** after step 6 every glyph is a path, so the procedural graph can treat text as geometry ("explode text into glyph paths" node).
8. **Fallback for a no-wasm environment:** fontkit (pure JS, solid shaping since the Nov 2026 HarfBuzz-alignment work). Avoid opentype.js for anything beyond Latin ligatures and kerning, but it is fine for font *inspection and editing* (it can also write fonts).
9. **Color fonts:** harfbuzzjs exposes COLR and paint funcs (`src/paint-funcs.ts`, `hasColorPaint`, `getGlyphColorLayers`) and PNG glyphs (`getGlyphColorPng`).

The editor's live canvas text can still use browser text (Canvas2D or DOM) for speed. But the **document truth** for export, booleans and procedural work should be HarfBuzz-shaped outlines, or at least HarfBuzz-shaped glyph positions. That keeps vector export identical to the screen.

### 2.3 Font licensing for exports

- **SVG/PDF with text converted to outlines:** under the OFL, artwork made with the font is not covered by the OFL (OFL-FAQ Q1.13), and *"You remain the author and copyright holder"* (Q1.1.1). Outlines in artwork are generally fine. Source: https://openfontlicense.org/ofl-faq/
- **Embedding the font in a PDF (full or subset):** allowed by the OFL (Q1.12).
- **Embedding a subset as `@font-face` in SVG or HTML:** the FAQ treats webfont subsetting as **modification** (Q2.6). If the font has **Reserved Font Names**, the subset must be renamed (Q2.2, Q2.7).
- **Commercial and unknown fonts:** read `OS/2.fsType` (Installable, Restricted License, Preview & Print, Editable, plus the no-subsetting and bitmap-only bits) and gate embedding on it. **Default export = outlines**; embedding is opt-in and checked against fsType. Surface the license from the `name` table (IDs 13 and 14) in the UI.
- Google Fonts, the usual bundled source, are mostly OFL, some Apache-2.0 or UFL. Bundle the license text alongside any font asset you ship.

---

## 3. GPU and image processing

### 3.1 WebGL2 vs WebGPU, December 2026

**WebGPU**, from the gpuweb wiki (https://github.com/gpuweb/gpuweb/wiki/Implementation-Status, edited 2026-10-02):

- **Chromium:**
  - Windows, macOS and ChromeOS since 113.
  - Android 12+ on ARM, Qualcomm or Intel GPUs since 121; Imagination GPUs on Android 16+ since 139.
  - **Linux:** Intel Gen12+ since 144; NVIDIA on Wayland since 147; other configurations need a flag.
  - Windows ARM64 needs a flag.
- **Firefox:**
  - Windows since **141** (July 2025).
  - macOS Apple Silicon since 145 (macOS 26+), and on all macOS versions since 147.
  - Intel Mac and **Linux: Nightly only** ("expects to ship on Linux in 2026").
  - Android: behind a flag.
- **Safari:** enabled by default in **26** on macOS, iOS, iPadOS and visionOS.

caniuse (https://caniuse.com/webgpu) gives about 86.7% full plus 1.7% partial global support. It marks desktop Safari 26–27.x as "partial" and Firefox desktop as "not supported / disabled by default". That is because caniuse rates the browser as a whole, and Firefox is platform-limited.

**WebGL2** is effectively universal (Chrome, Firefox and Safari 15+).

**Decision:** WebGL2 is the baseline renderer and effect runtime. WebGPU is an optional path for compute-heavy nodes (particle simulation, pixel sorting, large blurs), with **feature detection and a WebGL2 or CPU fallback** for every node.

### 3.2 GPU helper libraries

| Lib | License | Status | Fit |
|---|---|---|---|
| **twgl.js** (https://github.com/greggman/twgl.js) | MIT | Active (2026-11-30, v7.0.5) | **Recommended WebGL2 helper.** A thin layer over raw GL (programs, uniforms, FBOs, textures). |
| regl (https://github.com/regl-project/regl) | MIT | **Effectively dormant**: the only 2026 commits are README edits (2026-06-21, 2026-06-19); last npm 2.1.1 in 2024-11; README now points to "GLadly" | Functional style; WebGL1-centric; about 85 KB min. Avoid for a new codebase. |
| glsl-canvas (https://github.com/actarian/glsl-canvas) | MIT | **Dead**: last commit 2022-01-30 | Good model for ShaderToy-like uniforms (`u_time`, `u_resolution`, `u_mouse`, buffers). Copy the idea, not the dependency. |
| glfx.js (https://github.com/evanw/glfx.js) | MIT | **Dead**: last commit 2022-01-10 | Good shader *reference* (MIT): ink, hexagonal pixelate, dot screen, lens blur, triangle blur, denoise, perspective. Porting these is legal. |
| **pixi-filters** (https://github.com/pixijs/filters) | MIT | Active (2026-12-06, v6.1.5) | Peer dependency `pixi.js >= 8.5.0`. 40 filters: adjustment, bloom, kawase-blur, motion-blur, zoom/radial blur, dot (halftone), ascii, cross-hatch, crt, glitch, rgb-split, pixelate, convolution, emboss, outline, shockwave, twist, bulge-pinch, simplex-noise, tilt-shift, color-map and more. **Use only if the renderer is Pixi.** Otherwise port the GLSL (MIT, keep attribution). |
| pmndrs/postprocessing | **Zlib** | Very active (v6.39.6) | Peer dependency `three >=0.168 <0.188`. Built on three's render pipeline, so it is a poor fit for a 2D document engine unless you render with three. Borrow its effect-merging idea (several effects compiled into one fragment shader). |
| **TypeGPU** (https://github.com/software-mansion/TypeGPU) | MIT | Very active (2026-12-07, 0.12.12) | WebGPU with typed buffers and **shaders written in TypeScript**. Pre-1.0 API. Promising for user-authored compute nodes on the WebGPU path. |

### 3.3 Shader node format: adopt ISF conventions

**ISF** spec (https://github.com/mrRay/ISF_Spec, MIT, last commit 2025-03-20; the spec is stable at ISFVSN 2.0). It defines:

- A JSON header with `INPUTS`. Each input has a `TYPE` of `event`, `bool`, `long`, `float`, `point2D`, `color`, `image`, `audio` or `audioFFT`, plus optional `DEFAULT`, `MIN`, `MAX`, `IDENTITY`, `VALUES` and `LABELS`.
- `PASSES` with `TARGET`, `PERSISTENT`, `FLOAT`, and `WIDTH`/`HEIGHT` expressions such as `$WIDTH/2`.
- `IMPORTED` images.
- Automatic uniforms: `TIME`, `TIMEDELTA`, `RENDERSIZE`, `PASSINDEX`, `FRAMEINDEX`, `DATE`.
- Functions: `IMG_PIXEL`, `IMG_NORM_PIXEL`, `IMG_SIZE`.
- A filter convention: an image input named `inputImage`.

This maps directly onto a node: the inputs become ports and parameters, and the passes give multipass effects. A JS reference renderer exists: `interactive-shader-format` (npm 2.8.1, 2020, ISC; repo https://github.com/msfeldstein/interactive-shader-format-js, last commit 2025-12-31). It is WebGL1-era, so use it as a reference only.

**Recommendation:** make your GLSL shader-node format **ISF-compatible** so the large existing ISF corpus imports. Map `TIME` to the document timeline's time (not wall-clock), and `FRAMEINDEX` to the export frame index. Also accept ShaderToy-style aliases (`iTime`, `iResolution`, `iMouse`, `iChannel0..3`, `mainImage(out vec4, in vec2)`) through a small wrapper.

**WGSL and GLSL:**
- `naga-wasm` on npm (30.2.0, 2026-09-30, "naga shader translator (wgpu) compiled to WebAssembly", MIT OR Apache-2.0) can translate GLSL to WGSL in the browser **[publisher and maintenance not verified]**.
- `wgsl_reflect` (MIT, 1.6.0) handles WGSL reflection, i.e. auto-deriving node ports.
- Tint (Dawn) has no supported browser-side npm build that I found **[unverified]**.
- `@webgpu/glslang` is abandoned (2020).
- Practical route: author effects in GLSL ES 3.00 (WebGL2) and transpile to WGSL via naga only for the optional WebGPU path. Or keep the two shader sets separate.

### 3.4 Image operations (build vs reuse)

All of these are short shaders; writing them is cheaper than taking on a dependency. Porting MIT sources (glfx.js, pixi-filters) with attribution is fine. **Don't copy Book of Shaders text** (all rights reserved).

- **Blur:** separable Gaussian (two passes), Kawase or dual-filter for large radii (the pixi-filters `kawase-blur` approach), box blur via mipmaps. Use WebGPU compute for very large radii.
- **Edges:** Sobel, Scharr, Laplacian, or difference-of-Gaussians (DoG/XDoG for an "ink" look). Single-pass fragment shaders.
- **Displacement:** sample an offset map (texture or noise) with mirror/clamp addressing. One pass.
- **Halftone:** a rotated-grid dot screen per CMYK channel (glfx `colorHalftone`, pixi `dot`). For **vector** halftone (circles as paths for SVG and plotter export), do it on the CPU: sample the image on a grid, emit circles (and optionally Clipper2-union them). This node has both a GPU raster and a CPU vector variant.
- **Dither:** ordered (Bayer matrix, blue-noise texture) works well on the GPU. **Error-diffusion** (Floyd–Steinberg, Atkinson) is sequential, so run it on the CPU in a Worker over `ImageData`/typed arrays: about 30 lines of code, fast enough for exports.
- **Pixel sort:**
  - **CPU (Worker) is the reference**: per row or column, find spans by a luminance or hue threshold, then sort. Fast enough at 1080p **[inference]**.
  - **GPU options:**
    - (a) WebGL2 odd-even transposition sort in ping-pong passes: correct only after N passes, so use it for an "animated sorting" look.
    - (b) WebGPU compute **bitonic sort** per span: practical with workgroup shared memory.
  - Ship the CPU version first and add WebGPU as an accelerator.
- **Color, LUTs, blend modes:** trivial shaders. Implement the W3C compositing spec blend formulas so the GPU result matches SVG/CSS `mix-blend-mode`.

---

## 4. Export and encoding

### 4.1 Video

- **WebCodecs** (caniuse https://caniuse.com/webcodecs): Chrome and Edge 94+, **Firefox 130+ desktop**, **Safari 26+ full** (16.4–18.x partial), Chrome Android supported, **Firefox Android not supported**. About 95.9% global.
- Codec notes from MDN (https://developer.mozilla.org/en-US/docs/Web/API/WebCodecs_API/Codec_selection):
  - H.264 is *"one of the most widely supported codecs"*.
  - *"AV1 encoding support is strong across desktop browsers but limited on Safari and on Android"*.
  - HEVC encode is mostly Apple-only.
  - AAC audio encoding is *"not supported in Firefox on any platform, or in any browser on desktop Linux"*, so use **Opus** for WebM.
  - Always probe with `VideoEncoder.isConfigSupported()` across candidate codec strings.
- **Mediabunny** (https://github.com/Vanilagy/mediabunny):
  - License: **MPL-2.0**, file-level copyleft. Unmodified use in closed source is fine; modified Mediabunny files must stay open.
  - Very active: v1.66.5 on 2026-11-26.
  - Reads and writes MP4, MOV, WebM, MKV, HLS, WAVE, MP3, Ogg, ADTS, FLAC and MPEG-TS.
  - `CanvasSource(canvas, {codec:'avc', bitrate})`, plus `VideoSampleSource` for explicit frames and timestamps.
  - Tree-shakable ("as small as 5 kB gzipped").
  - `@mediabunny/server` runs it in Node via NodeAV.
  - Sponsors include Figma, Remotion and Jitter.
  - **Reuse.** Its predecessors, mp4-muxer (last commit 2025-09-21) and webm-muxer (2025-07-03), are explicitly deprecated.
- **ffmpeg.wasm** (https://github.com/ffmpegwasm/ffmpeg.wasm):
  - Wrapper `@ffmpeg/ffmpeg` is MIT; **core `@ffmpeg/core` / `core-mt` 0.12.10 is GPL-2.0-or-later**, because the build uses `--enable-gpl` with x264 and x265.
  - The core wasm is about **31 MB**.
  - The FAQ says *"WebAssembly is still a lot slower than native"*.
  - The multithreaded core needs SharedArrayBuffer, so the page must be cross-origin isolated (COOP/COEP).
  - Shipping the stock core in a closed-source app raises GPL obligations. An LGPL build requires a custom build without the GPL libraries: no x264 or x265, using libvpx/libaom (BSD) or the native encoders.
  - **Verdict: don't use it for export.** WebCodecs plus Mediabunny covers MP4 and WebM. Keep ffmpeg.wasm (optionally a custom LGPL build) for exotic import transcodes only, if ever.
- **Fallback when WebCodecs is missing** (old Safari, Firefox Android): export a PNG sequence (zip) or use server/CLI rendering. MediaRecorder on `canvas.captureStream()` is *not* frame-accurate, so avoid it for deterministic export.

### 4.2 GIF

- **gifenc** (https://github.com/mattdesl/gifenc, MIT, 1.0.3; last commit 2024-09-19, dormant):
  - README: *"150 1024x1024px frames takes about 2.1 seconds with workers in Chrome"*. PnnQuant quantizer, per-frame palettes, Worker-friendly.
  - Limitation: *"there is currently no dithering support"*.
  - **Reuse, and add your own dithering** before `applyPalette` (Floyd–Steinberg or ordered, from §3.4), plus optional global-palette mode to avoid flicker.
- gif.js (https://github.com/jnordberg/gif.js, MIT): dead (2019); slower per the gifenc README. Avoid.

### 4.3 Still images

- PNG, JPEG and WebP: `canvas.toBlob()` / `OffscreenCanvas.convertToBlob({type, quality})`. WebP *encode* is not supported by Safari's toBlob **[from memory, verify]**; the fallback is jSquash.
- **jSquash** (https://github.com/jamsinclair/jSquash, Apache-2.0): `@jsquash/webp` 1.5.0 (encoder wasm about 275–337 KB), `@jsquash/avif` 2.1.1, plus oxipng and mozjpeg. Last commit 2026-01-05, low activity. Reuse for consistent cross-browser WebP and AVIF, optimised PNG, and Worker encoding.
- 16-bit PNG and wide-gamut output: canvas is 8-bit sRGB or Display-P3. For 16-bit output you would need a custom PNG encoder (UPNG.js or fast-png) **[not evaluated]**.

### 4.4 SVG export concerns

These features can be represented faithfully:
- paths and compound paths with fill-rule
- linear and radial gradients
- patterns
- clip paths and masks
- opacity
- `mix-blend-mode` (CSS in SVG; supported by browsers, not by all tools)
- text as outlines

**Not representable**, or only partly. Each needs a "rasterize into `<image>`" fallback node flag:
- arbitrary GLSL/WGSL shaders and GPU effects
- pixel sort and error-diffusion dither (raster only)
- conic/angular and mesh gradients (SVG 2 mesh gradients were dropped from implementations)
- per-vertex color
- noise: `feTurbulence` is Perlin-style with SVG-specific seeding. Your simplex noise **will not match**, so either rasterize, or offer an "SVG-native turbulence" node that uses feTurbulence semantics on both sides.
- blur: `feGaussianBlur` is fine, but results differ slightly across renderers
- variable-width strokes: expand to outlines with Paper `outline()`
- blend modes inside Illustrator and Inkscape (inconsistent support)

**Policy:** every node declares its `vectorExportability` (native, outline, or rasterize). The exporter makes the choice explicit to the user.

**Headless SVG raster:**
- resvg (https://github.com/linebender/resvg) is Apache-2.0/MIT. It aims at the static SVG subset with no animation, and has about 1,600 regression tests.
- resvg-js / `@resvg/resvg-wasm` (https://github.com/thx/resvg-js; npm repo field `yisibl/resvg-js`) is **MPL-2.0**. npm stable is 2.6.2 (2024-03); the repo has 2.7.0-alpha.2 (last commit 2026-03-26). The wasm is about 2.4 MB.
- Use it to test SVG export fidelity (SVG → PNG → diff against the canvas render).

### 4.5 PDF (extra)

- **pdf-lib** (https://github.com/Hopding/pdf-lib, MIT): **dead** (last commit 2021-11-11; 1.17.1). About 511 KB min. Still works; can embed and subset fonts via @pdf-lib/fontkit.
- **jsPDF** (MIT, 4.2.1, 2026-03): maintained.
- **skia-canvas** (MIT, 4.0.2, 2026-12-03): native **PDF and SVG** output from canvas drawing in Node, multi-page.
- Recommendation: PDF export runs server or CLI-side through skia-canvas. In the browser, use jsPDF or pdf-lib with paths (from your vector model) plus embedded fonts, gated on fsType.

### 4.6 Lottie (brief; covered by another researcher)

It is feasible for the vector subset only: shapes, transforms, fills and strokes, gradients, trim paths, masks, keyframed properties. Procedural nodes must be **baked** to per-frame shapes or keyframes. Shaders and raster effects are not representable. `lottie-web` is at 5.13.0 (2025-05); `@lottiefiles/dotlottie-web` 0.83.2 (2026-11) is the active player for validation.

### 4.7 Headless, server and CLI rendering; deterministic capture

- **Node canvas:**
  - `@napi-rs/canvas` (MIT, 1.2.1, 2026-11-25): Skia, prebuilt binaries, no system dependencies.
  - `skia-canvas` (MIT, 4.0.2): Skia; PDF and SVG output, variable fonts, multi-page, GPU.

  Both implement Canvas2D only (no WebGL).
- **GPU in Node:** the `webgpu` npm package (Dawn's node bindings, https://github.com/dawn-gpu/node-webgpu, MIT, 0.6.2, 2026-10-02) runs WebGPU-path shaders. There is no maintained WebGL2-in-Node option that I verified (headless-gl is WebGL1 **[from memory]**).
- **Most faithful option: headless Chrome via Playwright or Puppeteer** (Playwright 1.65.2, Puppeteer 26.0.0, both Apache-2.0) running the *same* app bundle. GPU in headless mode may fall back to SwiftShader, which is slow but deterministic **[inference]**.
- **CLI architecture:** reuse the browser renderer through Playwright for exact parity. Use Node + skia-canvas + `@mediabunny/server` for a fast vector-only path.

**Deterministic frame capture checklist:**
1. Use a virtual clock: `t = frameIndex / fps`, injected into all nodes, the ISF `TIME`, and physics. Never use `performance.now()` or rAF deltas.
2. Seed every RNG from document plus node id plus seed, and serialise seeds.
3. Run simulations on a fixed timestep with keyframe snapshots.
4. Render each frame to an OffscreenCanvas, then build `new VideoFrame(canvas, {timestamp: frameIndex*1e6/fps, duration})`, encode, then await the flush. Apply back-pressure using `encoder.encodeQueueSize`.
5. Fonts are loaded from document assets, not system fonts.
6. Floating-point differences across GPUs make pixel-exact parity across machines impossible. Promise "visually identical", and use CPU paths for golden tests.

---

## 5. Build vs reuse, per capability

| Capability | Decision | Chosen library | License | Notes |
|---|---|---|---|---|
| **Voronoi** | Reuse | d3-delaunay 6.0.6 (on Delaunator) | ISC | `voronoi.cellPolygon(i)` with bbox clip. Relaxation (Lloyd) is a small build on top. |
| **Delaunay** | Reuse | delaunator 5.1.0 | ISC | About 7.7 KB min. Constrained Delaunay is a gap (build if needed). |
| **Polygon triangulation (GPU fill)** | Reuse | earcut 3.2.4 (after a Clipper2 cleanup pass) | ISC | libtess.js (SGI-B-2.0, dead) only for exotic winding rules. |
| **Booleans: curves (editor)** | Reuse | Paper.js 1.0-rc `paper/boolean` | MIT | Pin the version and fuzz-test. Optional robust fallback: CanvasKit PathOps (BSD-3, about 7 MB wasm, lazy-loaded). |
| **Booleans: polygons (graph)** | Reuse | clipper2-ts 3.0.0, or clipper2-wasm 0.4.0 for speed | BSL-1.0 | Upstream moved to PolyClipping/Clipper2 (C++ only from now on). |
| **Offset and stroke-to-outline** | Reuse | Paper `paper/offset` (`offset`, `outline`) for curves; Clipper2 `InflatePaths` for polygons | MIT / BSL-1.0 | kurbo `stroke.rs`/`offset.rs` (MIT/Apache) and lyon `algorithms/offset.rs` serve as references. |
| **Bézier utilities** | Reuse plus build | bezier-js 6.1.4 (dormant), svgpath 2.7.0, svg-path-commander 2.4.3 | MIT | Write your own path model. Use these as helpers. |
| **Text-to-path** | Reuse | harfbuzzjs `font.drawGlyph` / `glyphToPath` | MIT | Variation-aware outlines. |
| **Shaping** | Reuse | harfbuzzjs 1.6.4 (HarfBuzz 15.x); fallback fontkit 3.0.0 | MIT | Avoid opentype.js for shaping (only `liga`/`rlig`, kerning, partial Arabic and Thai). |
| **Paragraph layout** | Build (on libraries) | linebreak 2.2.0 (UAX14) + bidi-js 1.1.0 (UAX9) + Intl.Segmenter | MIT | Pretext measures with canvas, so it is unsuitable for a font-file truth pipeline. |
| **Variable fonts** | Reuse | harfbuzzjs `setVariations`, `getAxisInfos`; fontkit `getVariation` | MIT | opentype.js 2.0 has gvar and fvar support, but is not recommended as the primary. |
| **Noise** | Reuse (CPU), build (GPU) | simplex-noise 4.0.3 with a seeded PRNG; GLSL/WGSL simplex hand-written | MIT | Seeded RNG: vendor sfc32 or xoshiro, or use pure-rand (MIT). |
| **Poisson / blue-noise sampling** | Reuse or build | fast-2d-poisson-disk-sampling 1.0.3 | MIT | Trivial to write (Bridson). |
| **Spatial index** | Reuse | flatbush 4.9.0 (static), rbush 4.0.1 (dynamic), kdbush 4.1.0 (points) | ISC / MIT / ISC | — |
| **Particles** | Build | Own typed-array CPU system, plus a WebGL2 ping-pong / WebGPU compute variant (TypeGPU optional) | — | Libraries add little here. |
| **Physics (rigid body)** | Reuse | Rapier 2D 0.21.0 (wasm about 2.3 MB, lazy-loaded); planck.js 1.5.x as the pure-JS alternative | Apache-2.0 / MIT | Matter.js (last npm release 2024-06) is fine for toys only. Verlet and PBD: build. |
| **Halftone** | Build | GPU dot-screen shader (port from glfx.js/pixi `dot`, both MIT) plus a CPU vector-circle halftone for SVG | — | — |
| **Dither** | Build | Ordered/Bayer and blue-noise on GPU; Floyd–Steinberg and Atkinson on CPU in a Worker | — | Also feeds GIF export. |
| **Pixel sort** | Build | CPU Worker reference; WebGPU bitonic compute optional | — | WebGL odd-even sort only as a stylised effect. |
| **Displacement** | Build | One-pass shader | — | — |
| **Blur** | Build | Separable Gaussian plus dual-Kawase (port the pixi-filters approach, MIT) | — | — |
| **Edges** | Build | Sobel and DoG/XDoG shader | — | — |
| **Shader node format** | Adopt standard | ISF v2 conventions plus ShaderToy aliases; WebGL2 via twgl.js 7.0.5 | ISF spec MIT; twgl MIT | Avoid regl (dormant), glsl-canvas (dead) and pmndrs/postprocessing (three-bound). |
| **Video encode** | Reuse | WebCodecs + Mediabunny 1.66.5 (`@mediabunny/server` for the CLI) | MPL-2.0 | H.264 MP4 by default; VP9/AV1 WebM with Opus. Avoid the ffmpeg.wasm core (GPL, about 31 MB). |
| **GIF** | Reuse plus build | gifenc 1.0.3 plus your own dithering and palette strategy | MIT | gif.js is dead. |
| **PNG/JPEG/WebP/AVIF** | Reuse | `OffscreenCanvas.convertToBlob`; jSquash (`@jsquash/webp`, `@jsquash/avif`) as fallback and for quality | Apache-2.0 | — |
| **SVG export** | Build | Own serializer from the document model; svgpath for path-data formatting; resvg-wasm for fidelity tests | resvg-js MPL-2.0 | Nodes declare native, outline or rasterize. |
| **PDF export** | Reuse | skia-canvas (CLI) or jsPDF (browser) | MIT | pdf-lib is dead but still usable. |
| **Headless/CLI render** | Reuse | Playwright + the same bundle (parity); skia-canvas or @napi-rs/canvas for the 2D fast path; `webgpu` (Dawn) npm for GPU nodes | Apache-2.0 / MIT | — |

---

## 6. Sources opened

**Repos** (under `scratchpad/repos/`):
- `clipper2/README.md`, `LICENSE`; `clipper2-wasm/package.json`
- `paper.js/CHANGELOG.md`, `package.json` (exports), `src/boolean/index.ts`, `src/offset/index.ts`, `src/offset/offset.ts`
- `kurbo/kurbo/src/stroke.rs`; `lyon/crates/algorithms/src/offset.rs` (plus git log)
- `harfbuzzjs/README.md`, `src/font.ts`, `src/face.ts`
- `fontkit/README.md` (plus git log); `opentype.js/README.md`, `src/variation.mjs`, file list
- `ffmpeg.wasm/Dockerfile`, `build/ffmpeg.sh`, `build/ffmpeg-wasm.sh`, `packages/*/package.json`, `apps/website/docs/faq.md`
- `mediabunny/README.md`, `packages/server/README.md`; `mp4-muxer/README.md`; `webm-muxer/README.md`
- `ISF_Spec/README.md`; `rapier.js/README.md`; `simplex-noise/README.md`; `gifenc/README.md`; `resvg-js/README.md`; `skia-canvas/README.md`
- `pixi-filters/src` listing and `package.json`; `postprocessing/package.json`; `typegpu/README.md`; `glfx.js/LICENSE`
- LICENSE files and package.json license fields for all cloned repos

**Web:**
- https://github.com/gpuweb/gpuweb/wiki/Implementation-Status
- https://caniuse.com/webgpu
- https://caniuse.com/webcodecs
- https://developer.mozilla.org/en-US/docs/Web/API/WebCodecs_API/Codec_selection
- https://web.dev/blog/webgpu-supported-major-browsers
- https://github.com/countertype/clipper2-ts
- https://github.com/chenglou/pretext
- https://github.com/linebender/resvg
- https://github.com/patriciogonzalezvivo/thebookofshaders
- https://openfontlicense.org/ofl-faq/

**Registries:** `registry.npmjs.org` (versions, dates and licenses for every package named above) and `unpkg.com/?meta` (file sizes).

**Not verified, from memory:**
- simplify-js license
- headless-gl being WebGL1-only
- Safari `toBlob` WebP behaviour
- Rapier JS determinism guarantees
- Gustavson GLSL noise license
- the maintainer of naga-wasm
