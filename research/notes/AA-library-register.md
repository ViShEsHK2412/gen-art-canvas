# AA. Library register: maturity and licence of every dependency and port source

**The rule** (the user, 2026-12-09): "reuse proven work that has worked for years; don't build from scratch."

This note checks each library and port source that [18](../18-best-picks-and-reuse-audit.md) §2–3, [17](../17-modifiers-presets-style.md) §1.4, [Q](Q-modifier-code-sources.md) and [O](O-geometry-text-render.md) §6 rely on. It asks two things of each one: is it mature, and does its licence let us reuse it? It then lists weak picks, overlaps and a final minimal dependency list.

**How this was checked (2026-12-09):**
- **npm registry JSON** for each package: the licence field, the first publish date, the latest version and its date, the module format, bundled types, dependencies and any deprecation flag.
- **Weekly downloads:** `api.npmjs.org/downloads/point/last-week`.
- **Size:** the bundlephobia API, min+gzip of the whole package entry. Tree-shaken imports are often smaller.
- **Security:** the npm bulk advisory endpoint, which uses the GitHub Advisory database. It was run for each latest version and for old version ranges.
- **Repo licence and last commit:** read from shallow clones in the scratchpad (`repos/` from Q, plus `aa/heads/`), using the LICENSE file and `git log -1`.
- **Godot and Blender files:** fetched raw from GitHub and their headers read.
- **Not collected:** GitHub open-issue counts, because the GitHub API was rate-limited. The last commit and last release dates are used as the maintenance signal instead.

**Abbreviations:**
- **Format:** ESM = ES modules only, dual = ESM and CJS, CJS = CommonJS only. **T** = types bundled, **@t** = types come from DefinitelyTyped (`@types/…`), **–** = no types.
- **"Since"** is the year of the first npm publish.
- **Size** is min+gzip.
- **Verdicts:** **Keep** (add or keep as a dependency), **Port** (copy the code and keep its notice), **Vendor** (copy a data file), **Drop**, **Defer** (only when its phase or a failure needs it), **Have** (already installed).

---

## 1. Register: npm packages

### 1.1 Geometry, curves, text

| Package | Role in our app | Licence (npm / repo) | Since | Latest | Weekly dl | Size | Format | Last commit | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| `paper` | Booleans, offset, outline, smoothing, pencil `fit` (`/boolean`, `/offset`, `/smoothing`) | MIT / MIT | 2013 | `latest` 0.17.0 (2026-11-03); **`next` 1.0.0-rc.1 (2026-12-04)** | 317k | 0.17 full build 119 KB. O's sizes for 1.0 entries: bool 22 KB, bool+offset 36 KB, smoothing 9 KB | 1.0: ESM T. 0.x: CJS/UMD | 2026-12-09 | **Keep, risk flagged** (see §3.1): the plain-data entry points exist only in the 5-day-old 1.0 RC |
| `clipper2-ts` | Polygon booleans, offsets, RectClip and Minkowski for the graph | BSL-1.0 / BSL-1.0 | **2025** | 3.0.0 (2026-12-02) | 327k | 29.9 KB | ESM (+require) T | 2026-12-02 | **Keep, risk accepted** (§3.2) |
| `clipper-lib` | Current booleans and offset (Clipper 1) | BSL / BSL | 2015 | 6.4.2 (2019-11-08) | 301k | 24.4 KB | CJS – | (unmaintained since 2019) | **Drop after clipper2-ts passes our tests**. It is also exposed to user sketches in `src/lib/libraries.json`, so update that too |
| `bezier-js` | Per-curve nearest point, arc length, split, LUT, normals | MIT / MIT | 2015 | 6.1.4 (2023-07-16) | 1.9M | 8.0 KB | ESM @t | 2023-11-16 | **Keep, risk accepted**: finished code, still heavily used |
| `adaptive-bezier-curve` | Zoom-aware flattening (AGG algorithm) | BSD-3-Clause (modified BSD, AGG notice) | 2014 | 1.0.3 (2014-11-02) | 73k | 0.8 KB | CJS – | 2014 | **Keep, risk accepted**: one finished file. If CJS gets in the way inside the worker, vendor `function.js` (197 lines) with its BSD notice |
| `simplify-js` | Radial + Douglas–Peucker pre-pass for the pencil | BSD-2-Clause | 2012 | 1.2.4 (2020-02-03) | 461k | 0.5 KB | CJS T | 2022-11-06 | **Drop**: `geo.simplify` (Douglas–Peucker) already exists and is tested. The radial pass is 5 lines |
| `lazy-brush` | Pencil stabiliser | MIT / MIT | 2018 | 2.0.2 (2024-09-14) | 61k | 0.9 KB | ESM T | 2024-09-14 | **Keep**: tiny and finished |
| `rbush` | Live scene index, hit testing | MIT / MIT | 2013 | 4.0.1 (2024-08-21) | 10.3M | 2.2 KB | ESM T | 2026-04-03 | **Keep**. `concaveman` pulls it in too |
| `flatbush` | Static, per-frame index | ISC / ISC | 2018 | 4.9.0 (2026-11-26) | 474k | 3.2 KB | ESM T | 2026-12-03 | **Defer**: rbush bulk-load covers this until profiling says otherwise |
| `kdbush` | Point neighbour queries (Q) | ISC | 2016 | 4.1.0 (2026-05-19) | 21.9M | 1.6 KB | ESM T | 2026-12-07 | **Defer**: add with the growth/DLA generators |
| `harfbuzzjs` | Text shaping, variable fonts, glyph outlines | MIT / MIT | 2019 | 1.6.4 (2026-10-22) | 5.8M | about 434 KB wasm, lazy (O) | ESM T | 2026-11-22 | **Defer to Phase 8**, then keep |
| `linebreak` | Unicode line breaking (UAX #14) | MIT / MIT | 2014 | 2.2.0 (2026-12-06) | 33.3M | 13.5 KB | ESM T | 2026-12-06 | **Keep with harfbuzzjs** (Phase 8) |
| `svgpath` | Parse and normalise SVG path data on import | MIT / MIT | 2013 | 2.7.1 (2026-12-08) | 2.8M | 4.6 KB | CJS T | 2026-12-09 | **Keep**. Vite pre-bundles CJS, so this is no problem |
| `pathkit-wasm` | Fallback booleans and stroker; test oracle | BSD-3-Clause (no repo field; Skia) | 2018 | 1.0.0 (**2022-02-03**) | 325k | 135 KB wasm (O) | CJS – | Skia stopped publishing it | **Defer, weak** (§3.1): oracle only. The alternative is `canvaskit-wasm` PathOps |
| `lineclip` | Polyline and polygon clip to a box | ISC | 2015 | 2.0.0 (2025-07-16) | 734k | 0.5 KB | ESM @t | 2026-07-12 | **Drop**: duplicates clipper2-ts `RectClip`/`RectClipLines` |
| `polylabel` | Pole of inaccessibility (label and anchor points) | ISC | 2016 | 2.1.0 (2026-06-25) | 1.0M | 1.7 KB | ESM @t | 2026-12-03 | **Keep** |
| `earcut` | Polygon triangulation | ISC | 2015 | 3.2.4 (2026-09-28) | 24.3M | 4.1 KB | ESM T | 2026-10-23 | **Keep, at zero cost**: `pixi.js` 8.23 already depends on `earcut ^3.0.2`, so pin the same major to dedupe |
| `concaveman` | Concave hulls | ISC | 2016 | 2.0.0 (2025-07-16) | 2.4M | 4.9 KB | ESM @t | 2026-11-26 | **Keep** |
| `d3-shape` | Curve styles that emit cubic Béziers | ISC | 2015 | 3.2.1 | 144.5M | 8.3 KB (curves about 4 KB) | ESM @t | 2026-11-02 | **Keep** |
| `d3-contour` | Marching squares, density contours | ISC | 2017 | 4.0.3 | 38.5M | 3.4 KB | ESM @t | 2026-11-02 | **Keep**: upgrades `geo.contours` |
| `d3-delaunay` | Delaunay, Voronoi, relax | ISC | 2018 | 6.0.6 | 53.5M | 6.8 KB | ESM @t | 2026-11-03 | **Have**. Move from devDependencies to dependencies and import it instead of using the global |
| `d3-polygon` | Hull, area, centroid, contains (Q) | ISC | 2015 | 3.0.2 | 38.2M | 0.7 KB | ESM @t | 2026-11-02 | Optional. Comes free with `flubber` (old v1) and is tiny |
| `path-bool` | Shape Builder faces (O, later) | MIT | **2024** | 1.0.4 (2026-09-09) | 12.8k | 12.1 KB | CJS-entry T | — | **Defer, weak**: young and with small usage. Re-check when Shape Builder arrives |
| `fontkit` | No-wasm text fallback (O, optional) | MIT | 2014 | 3.0.0 | 31.6M | 153.8 KB | ESM – | 2026-12-02 | **Drop**: harfbuzzjs only |

### 1.2 Noise, easing, motion, modifiers

| Package | Role | Licence | Since | Latest | Weekly dl | Size | Format | Last commit | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| **`fastnoise-lite`** (the real npm name for FastNoiseLite; published by the author, `auburn`) | Simplex, cellular, value and Perlin noise; fractal layers; domain warp | MIT / MIT | 2021 (C++ library since 2017) | 1.1.1 (**2024-03-05**) | **12.7k** | 15.6 KB | ESM – | 2026-06-21 | **Keep, risk accepted** (§3.3) |
| `simplex-noise` | 4D noise for perfect loops | MIT / MIT | 2012 | 4.0.3 (2024-07-26) | 492k | 1.8 KB | dual T | 2024-07-26 | **Keep**. Move from devDependencies to dependencies |
| `d3-force` | Relax and physics modifier | ISC | 2016 | 3.0.1 | 43.7M | 5.7 KB | ESM @t | 2026-11-21 | **Keep** |
| `d3-hierarchy` | Circle packing, treemaps | ISC | 2015 | 3.1.3 | 45.2M | 5.6 KB | ESM @t | 2026-11-02 | **Keep** |
| `d3-ease` | Penner eases with parameters | **BSD-3-Clause** (not ISC; keep the Penner notice) | 2014 | 3.0.2 | 107.6M | 1.0 KB | ESM @t | 2026-11-02 | **Keep** |
| `bezier-easing` | CSS `cubic-bezier()` easing | MIT | 2013 | 3.2.0 (2026-10-07) | 3.0M | 0.5 KB | ESM T | 2026-12-06 | **Keep** |
| `eases` | Penner eases as separate functions | MIT | 2014 | 1.0.8 (**2015**) | 148k | 0.4 KB | CJS – | 2015 | **Drop**: duplicates d3-ease |
| `d3-interpolate` | Number and piecewise interpolation, colour ramps | ISC | 2014 | 3.0.2 | 121.4M | 6.9 KB | ESM @t | 2026-11-02 | **Keep**. `d3-scale-chromatic` depends on it anyway |
| `d3-scale-chromatic` | viridis, magma, turbo and ColorBrewer ramps | ISC | 2016 | 3.1.1 | 42.5M | 12.0 KB (tree-shakes per scheme) | ESM @t | 2026-11-02 | **Keep** |
| `flubber` | Morphing unrelated shapes | MIT / MIT | 2017 | 0.4.2 (**2018-03-01**) | 174k | 17.7 KB | dual(UMD) @t | **2019-10-15** | **Keep, lazy-loaded, risk accepted** (§3.4) |
| `popmotion` | Spring and decay drivers | MIT (packages/popmotion/LICENSE.md, © Framer BV) | 2015 | 11.0.5 (**2022-08-15**) | 2.8M (transitive) | 6.6 KB | dual T | **2022-08-15** (folded into Motion) | **Replace with a port** of `spring.ts` (211 lines) and `decay.ts` (37 lines) (§3.5) |
| `motion` | Successor to popmotion | MIT | 2013 | 15.0.2 | 42.8M | 68.9 KB | dual T | 2026-12-04 | **Do not add**: far too large for two pure functions |
| `filtrex` | Safe formula driver, no `eval` | MIT / MIT | 2014 | 3.1.0 (2024-10-14) | 810k | 7.4 KB | dual T | 2024-10-14 | **Keep**. No advisories. The rejected alternative, `expr-eval` 2.0.2, has a critical code-execution advisory (GHSA-q9v2-7m5w-4693) |
| `roughjs` | Sketchy strokes, hatch, zigzag and dot fillers | MIT / MIT | 2018 | 4.6.6 (2023-11-20) | 30.9M | 8.6 KB | dual T | 2023-11-19 | **Keep, risk accepted**: finished, and mermaid's use keeps it alive |
| `p5.brush` | Natural brushes, watercolour fill (sketch side) | MIT / MIT | **2024** | 3.3.2 (2026-11-30) | 22.8k | 41.8 KB | ESM – | 2026-11-30 | **Have, risk accepted** (§3.6) |
| `p5.grain` | Grain overlay (Q) | MIT / MIT (© Joseph Miclaus, Gorilla Sun; repo meezwhite/p5.grain) | 2022 | 0.8.0 (2026-01-21) | **38** | ~5 KB est. | global script – | 2026-01-21 | **Drop** (§3.7) |
| `canvas-sketch-util` | Seeded random helpers, clip, hatch, plot optimiser | MIT / MIT | 2018 | 1.10.0 (**2019-10-03**) | 2.3k | **59.2 KB**, 19 dependencies | CJS – | 2019-10-03 | **Port** named functions only, never install (§3.8) |
| `polyline-normals` | Miter normals for variable width | MIT / MIT | 2014 | 2.0.2 (2014) | 45k | 0.6 KB | CJS – | 2014 | **Drop**: Godot LineBuilder (port) and bezier-js `normal()` cover it |
| `perfect-freehand` | Pressure-stroke outline (Q, "planned") | MIT | 2021 | 1.2.3 (2026-02-01) | 5.3M | 2.0 KB | dual T | 2026-02-01 | Not in the 18 list. **Keep in reserve** for a pressure brush |
| `fit-curve` | Schneider fit (Q) | MIT | 2016 | 0.2.0 (2020) | 24k | 1.9 KB | CJS T | 2020-06-24 | **Drop**: Paper `fit`/`simplify` is the same algorithm |
| `curve-interpolator` | Catmull-Rom with arc length (Q) | MIT | 2018 | 3.3.1 (2023) | 2.8k | 12.2 KB | dual T | 2025-02-25 | **Drop**: d3-shape `catmullRom` + bezier-js cover it |
| `lindenmayer` | L-systems (Q) | MIT | 2016 | 1.5.4 (2020) | 341 | 2.5 KB | dual – | 2024-07-03 | **Drop, weak**: keep our own `lsystem`, or port `@thi.ng/lsys` |
| `poisson-disk-sampling` | Variable Poisson (devDependency today) | MIT | 2015 | 2.3.1 (2022) | 4.5k | 2.3 KB | CJS – | 2022-06-05 | **Drop** from devDependencies. It is unused in `src`, and 18 keeps `geo.poisson` |
| `wavefunctioncollapse` | WFC (Q) | MIT | 2016 | 2.1.0 (2021) | 469 | 3.4 KB | CJS – | 2021-03-27 | Later. If needed, **port** (2 files) rather than depend |
| `d3-weighted-voronoi` | Weighted Voronoi, stippling (Q) | BSD-3-Clause | 2017 | 1.1.3 (2022) | 545k | 8.7 KB | CJS – | 2022-08-16 | Later. Keep, risk accepted (finished, d3-voronoi-treemap uses it) |
| `@thi.ng/lowdisc`, `/colored-noise`, `/color-palettes` | Leaf packages (Q) | Apache-2.0 | 2020–21 | 2026 | 0.4k–1.1k | 0.7–15 KB | ESM T | 2026-12-07 (umbrella; it moved to codeberg.org) | **Port** the functions, do not depend: very low npm usage, but the umbrella itself is mature (since 2018) |
| `pure-rand` | Possible seeded-RNG upgrade (18) | MIT | 2018 | 8.4.2 | 123.2M | — | dual – | — | Not needed now (Have). Fine if it is ever needed |

### 1.3 Colour, effects, testing

| Package | Role | Licence | Since | Latest | Weekly dl | Size | Format | Last commit | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| `culori` | Colour engine (OKLCH, gamut mapping, interpolation) | MIT / MIT | 2018 | 4.0.2 (2025-06-27) | 8.1M | 21.7 KB full; `culori/fn` tree-shakes to 3–10 KB | ESM @t | 2026-12-07 | **Have**. Move from devDependencies to dependencies |
| `chromotome` | About 200 generative-art palettes | MIT / MIT | 2018 | 1.21.4 (**2023-08-29**) | **353** | 5.9 KB | dual – | 2023-08-30 | **Vendor the data** (§3.7) |
| `riso-colors` | Risograph ink colours | MIT / MIT | 2019 | 1.0.1 (**2019**) | **206** | 1.5 KB | CJS (JSON) – | 2019-02-25 | **Vendor the data** (§3.7) |
| `chroma-js` | Sketch library offered to users (`libraries.json`) | BSD-3-Clause AND Apache-2.0 | 2011 | 3.3.0 | 4.5M | 16.3 KB | ESM – | 2026-11-16 | **Have** (user-facing only). The app's own code uses culori |
| `pixi-filters` | Extra raster looks | MIT / MIT | 2016 | 6.1.5 (2025-11-29) | 147k | 39.5 KB all; per-filter imports | dual T, peer `pixi.js >=8` | 2026-12-06 | **Keep** |
| `react-colorful` | Colour picker UI | MIT / MIT | 2020 | 5.9.0 (2026-12-02) | 9.0M | 9.3 KB | dual T | 2026-12-04 | **Keep** |
| `pixelmatch` | Preview-equals-export pixel test (dev) | ISC / ISC | 2015 | 8.0.0 (2026-10-06) | 17.1M | 2.7 KB | ESM T | 2026-11-24 | **Keep (dev)**. Playwright's `toHaveScreenshot` already uses pixelmatch, so this is only for comparing raw buffers |

### 1.4 App plumbing

| Package | Role | Licence | Since | Latest | Weekly dl | Size | Format | Last commit | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| `tinykeys` | Keyboard shortcuts | MIT / MIT | 2020 | 4.0.1 (2026-09-25) | 442k | 1.0 KB | ESM T | 2026-09-25 | **Keep** |
| `cmdk` | Command search (F3), node search | MIT / MIT | 2020 | 1.1.1 (2025-03-14) | 52.3M | 16.3 KB, plus 4 Radix dependencies | dual T, React 18/19 peer | 2025-10-28 | **Keep** |
| `fuse.js` | Fuzzy ranking | Apache-2.0 / Apache-2.0 | 2013 | 7.5.0 | 21.7M | 9.2 KB | ESM T | 2026-11-23 | **Drop for now**: cmdk's built-in scorer plus its `keywords` prop covers node and command search. Add only if weighted multi-field search is needed |
| `immer` | Ops with undo (`produceWithPatches`) | MIT / MIT | 2016 | 11.2.14 (2026-11-29) | 101.4M | 7.0 KB | dual T | 2026-11-29 | **Keep**. The old prototype-pollution advisories cover 7.x–9.0.5 only |
| `zod` | Validate the document on load | MIT / MIT | 2020 | 4.6.7 (2026-10-12) | 474.6M | **86.8 KB** full | ESM/dual T | 2026-12-02 | **Keep, pinned `>=4.6.6`**: there is a high advisory "<4.6.6" (memory exhaustion on oversized collections). Import `zod/mini` to cut the size |
| `comlink` | Worker messaging | Apache-2.0 / Apache-2.0 | 2015 | 4.4.2 (2024-11-07) | 4.8M | 1.9 KB | dual T | 2025-06-17 | **Keep**: stable, Google |
| `browser-fs-access` | Open and save with fallbacks | Apache-2.0 / Apache-2.0 | 2021 | 0.39.0 (2026-11-17) | 2.7M | 2.2 KB | ESM T | 2026-11-17 | **Keep** (0.x but 5 years old) |
| `idb-keyval` | Thumbnail and cache storage | Apache-2.0 (LICENCE) | 2016 | 6.3.0 (2026-07-08) | 17.6M | 0.8 KB | ESM T | 2026-07-08 | **Keep** |
| `@dnd-kit/core` | Layer tree, only if reworked | MIT | 2021 | 6.3.1 (2024-12-05) | 47.0M | 13.9 KB | dual T | — | Not now |

### 1.5 Already installed (runtime)

| Package | Role | Licence | Since | Latest / ours | Weekly dl | Size | Format | Verdict |
|---|---|---|---|---|---|---|---|---|
| `pixi.js` | Renderer | MIT | 2014 | 8.23.0 / 8.23.0 | 2.1M | (have) | dual T | **Have** |
| `p5` (and `p5-v1` = p5@1.11.13) | Sketch runtime | **LGPL-2.1** | 2014 | 2.4.0 / 2.4.0 | 167k | (have) | ESM T | **Have**. Licence note in §3.9 |
| `q5` | Sketch runtime | **LGPL-3.0-only** (LICENSE.md confirms) | 2021 | 4.10.2 / 4.10.2 | 3.8k | (have) | dual T | **Have, risk accepted**. Small usage and LGPL-3 (§3.9) |
| `@xyflow/react` | Node editor | MIT | 2024 (as `reactflow` since 2019) | 13.0.3 | 24.8M | 86.3 KB | ESM T | **Have** |
| `@codemirror/*` (view, state, language, commands, autocomplete, lang-javascript), `@lezer/highlight` | Code editor | MIT | 2020 (CodeMirror since 2007) | 6.x current | 17–28M | 9–126 KB each | ESM T | **Have**. The repo moved to code.haverbeke.berlin |
| `acorn` | Parse user code and Params | MIT | 2012 | 8.19.0 | 366M | 34.7 KB | dual T | **Have**. Old ReDoS advisories cover 6.x/7.x only |
| `mediabunny` | Video export (mux and encode) | **MPL-2.0** | **2025** | 1.66.5 (2026-11-26) | 8.6M | tree-shakes | ESM T | **Have, risk accepted** (§3.6) |
| `gifenc` | GIF export | MIT | 2021 | 1.0.3 (**2021-03-07**) | 1.5M | ~3.5 KB est. (bundlephobia misreported) | dual – | **Have, risk accepted**: finished, 1.5M/wk |
| `d3-zoom` | Pan and zoom camera | ISC | 2016 | 3.0.1 | 60.4M | 17.2 KB | ESM @t | **Have** (through xyflow) |
| `react`, `react-dom` | UI | MIT | 2011 | 19.3.1 | 289M | — | dual | **Have** |

The devDependencies `matter-js`, `planck`, `chroma-js`, `culori`, `d3-delaunay` and `p5.brush` are **sketch libraries vendored for users** (`scripts/vendor.mjs` + `src/lib/libraries.json`). They are out of scope for the app bundle. Exceptions: `culori` and `d3-delaunay` become app dependencies, and `poisson-disk-sampling` is unused and can go.

---

## 2. Register: port sources

Port means copying or translating named functions and keeping the notice. "Lines" is the size of the source we read; "TS est." is the code we would write.

| Source | What we port | Licence file | The specific files checked | Lines (source) → TS est. | Verdict |
|---|---|---|---|---|---|
| **thi.ng/umbrella** | Subdivision kernels, `cubicHobby2`, `warpPoints`, fuzzy hatch, SDF smooth ops, low-discrepancy points, boids, cosine gradients, resample `Sampler` | Root `LICENSE` = Apache-2.0; all 218 packages say Apache-2.0 | Every file checked starts `// SPDX-License-Identifier: Apache-2.0`: `geom-splines/src/cubic-hobby.ts` (111), `geom-subdiv-curve/src/kernels.ts` (187), `geom/src/warp-points.ts` (85), `geom-fuzz/src/hatch.ts` (61), `geom-sdf/src/ops.ts` (228), `lowdisc/*`, `color/src/cosine-gradients.ts` (297), `boids/src/boid.ts` (160), `geom-resample/src/sampler.ts` (230). No third-party headers. `cubic-hobby` cites Jake Low's and Weitz's write-ups (algorithm references, not copied code) | ≈1,400 → ≈1,000–1,500 (they lean on `@thi.ng/vectors` helpers we replace) | **Port**. Keep the Apache-2.0 notice per file and add a NOTICE entry. The project moved to codeberg.org/thi.ng/umbrella; the GitHub mirror is still updated (2026-12-07) |
| **vpype** | linesort, linemerge, reloop, squiggles, snap, filter, splitall, multipass, lineshuffle, `LineIndex` | MIT (© 2019-2022 Antoine Beyeler). `LICENSE_THIRD_PARTY` covers only bundled **click-plugins** (BSD), which we do not port | `vpype_cli/operations.py` (859; uses `click` for the CLI only), `vpype/line_index.py` (160), `vpype/geometry.py` (190), `vpype/filters.py` (52). No third-party headers | ≈1,260 py → ≈600 TS | **Port** |
| **hatched** (vpype plugin) | Image → hatching by brightness | MIT (© 2019 Beyeler) | `hatched/hatched.py` (374) | → ≈250 | **Port** |
| **occult** | Hidden-line removal | MIT (© 2021 Loïc Goulefert) | `occult/occult.py` (212) | → ≈150, using our booleans instead of shapely | **Port** |
| **deduplicate** | Remove duplicate segments | MIT (© 2021 L. Goulefert) | `deduplicate/deduplicate.py` (204) | → ≈150 | **Port** |
| **vpype-explorations** | fracture, fill, fake3d, spiro, mdgrid, circlecrop | **Split licence:** "Source code: MIT"; "**Everything else** (unless mentioned otherwise): **CC BY-NC-SA 4.0**" | `vpype_explorations/*.py` are code (MIT). The `examples/` folder, including `module_sets/` and `neon_modules/` SVG sets, is **CC BY-NC-SA** | 50–150 per file | **Port code only. Do not copy the example module sets** that `mdgrid`/`moduleset` load. Draw our own tiles |
| **vsketch** | `fill.generate_fill`, easing | "Code MIT; documentation CC BY-NC-SA 4.0" | `vsketch/fill.py` (60) | → ≈50 | **Port** (code only) |
| **Graphite** | Pen and path tool behaviour, rulers, `snap_to_physical_pixel`, snapping tunables, morph/repeat parameter design | **Dual MIT + Apache-2.0** (`LICENSE-MIT`, `LICENSE-APACHE`). Q said Apache only. Sub-libraries (`dyn-any`, `rawkit`) carry the same pair | `editor/src/messages/tool/tool_messages/pen_tool.rs` (3,827), `path_tool.rs` (4,684), `portfolio/document/overlays/utility_types.rs` (`snap_to_physical_pixel[_center]`, about 15 lines at l.1493), `frontend/.../RulerInput.svelte` (309), `editor/src/consts.rs` | Behaviour subset ≈800–1,200 TS. Pixel snap 15. Ruler ≈150 | **Port**, under MIT (the simpler notice). **Check:** `consts.rs` at HEAD has `SNAP_POINT_TOLERANCE = 5.`, while 18 quotes "8/12/2 px". Confirm the numbers at port time |
| **Excalidraw `snapping.ts`** | Snap targets, gap and distance guides | MIT (© 2020 Excalidraw) | `packages/excalidraw/snapping.ts` (1,414, no own header; imports `@excalidraw/math`, `@excalidraw/element`) | → ≈600–800 once their element types are removed | **Port** |
| **Penpot `restore-split-curve`** | Delete a point and keep the shape | **MPL-2.0** (file header in `segment.cljc`, © Kaleidos) | `common/src/app/common/types/path/segment.cljc` l.707 (about 40 lines of Clojure in a 1,426-line file) | → ≈40 TS | **Port, but in its own file under MPL-2.0** with the original header. MPL is file-level copyleft, which is fine in our public repo. Alternatively write it from the idea (De Casteljau re-join): the logic is small |
| **Godot `Curve2D` baking** | Even spacing along a path | MIT (Godot `LICENSE.txt`). Per-file headers are MIT with no third-party code | `scene/resources/curve.cpp` (2,398; Curve2D baking about 300) | → ≈250 | **Port** |
| **Godot `LineBuilder`** | Joins and caps for variable width | MIT | `scene/2d/line_builder.cpp` (598) + `.h` (83) | → ≈500 | **Port** |
| **Godot particles** | Settings list, CPU twin, generated shader per feature set | MIT | `scene/2d/cpu_particles_2d.cpp` (1,782), `scene/resources/particle_process_material.cpp` (2,856) | Model ≈800 TS + shader templates | **Port** the model |
| **Godot `easing_equations.h`** | Penner eases | MIT (Godot) **plus a Robert Penner © 2001 notice in MIT terms** | `scene/animation/easing_equations.h` (444) | — | **Not needed**: d3-ease covers it |
| **Godot `UndoRedo`** | MERGE_ENDS semantics | MIT | `core/object/undo_redo.cpp` (565) | — | Idea (on top of Immer patches) |
| **Blender `curve_fit_nd`** | Better pencil fitting (upgrade path) | **BSD-3-Clause**, not GPL: `extern/curve_fit_nd/README.blender` says `SPDX:BSD-3-Clause`; upstream ideasman42/curve-fit-nd LICENSE | `intern/curve_fit_cubic.c` (2,156, © DWANGO), `curve_fit_cubic_refit.c` (1,755, © Campbell Barton), `curve_fit_inline.h` (316, © Blender Foundation, BSD text), `curve_fit_nd.h` (205). All carry BSD headers | ≈4,400 C → ≈1,500 TS (size L) | **Port only if Paper `fit` falls short**. Port from the upstream repo, not from Blender's GPL tree. Keep all three copyright lines |
| **canvas-sketch-util** | `random.*` (gaussian, weighted, onCircle…), `math.*` (damp, pingPong, lerpFrames), `clipPolylinesToBox`, `removeCollinearPoints`, `optimize-penplot-paths` | MIT (© 2017 Matt DesLauriers) | `random.js` (328; requires `seed-random` and old `simplex-noise` 2.x), `geometry.js` (173), `lib/optimize-penplot-paths.js` (98). No third-party headers | Selected ≈250 TS, using our RNG and noise | **Port** |
| **polyline-normals** | Miter normals | MIT (© 2014 DesLauriers) | `index.js` (66) + `polyline-miter-util` | — | **Drop** (LineBuilder covers it) |
| **adaptive-bezier-curve** | AGG flattening | Modified BSD (AGG 2.4, © Maxim Shemanarev) | `function.js` (197; "Based on agg_curves.cpp") | 197 | Use as a Dep (above), or vendor this file with its notice |
| **popmotion** | `spring`, `decay` | MIT (`packages/popmotion/LICENSE.md`, © 2019 Framer BV; no root LICENSE) | `src/animations/generators/spring.ts` (211), `decay.ts` (37) | → ≈200 | **Port** (replaces the dependency) |
| **chromotome data** | Palettes | MIT (© 2019 Kjetil Golid) | `palettes.js` | data | **Vendor** with notice |

---

## 3. Weak picks and replacements

| # | Pick | Why it is weak | Decision |
|---|---|---|---|
| 3.1 | **`paper` via `/boolean`, `/offset`, `/smoothing`** | These entry points exist **only in 1.0.0-rc.1, published 2026-12-04**. That release is a TypeScript rewrite: npm `latest` is still 0.17.0, and 0.x has no subpath exports. Versions 0.12.19 → 0.17.0 → 1.0-rc shipped within seven weeks. The algorithms are old (booleans since 2014, `fit` since 2011), but this packaging is days old. | **Keep, risk accepted, with guards.** Pin `1.0.0-rc.1` exactly. Run the golden corpus that O already plans (overlapping circles, coincident edges, glyphs and so on) against **0.12.18** (2024-07, years in production) as an oracle. Keep 0.12.18 full `paper-core` (about 119 KB gz, in the worker) as the rollback. Re-check at 1.0.0 final. `pathkit-wasm` (BSD, but **unpublished since 2022**) stays only as a second oracle. If a maintained wasm fallback is needed, use `canvaskit-wasm` PathOps. |
| 3.2 | **`clipper2-ts`** | First published 2025-11, so **about 1 year old**. One maintainer (countertype). | **Keep, risk accepted.** The algorithm is Clipper2 (Angus Johnson; Clipper since 2010, Clipper2 since 2022). The port follows the C# reference, validates against Clipper2's reference test suite and tracks the new PolyClipping/Clipper2 home. It has 327k/wk and was released this month. Rollback: `clipper-lib` (Clipper 1, in use since 2015). Remove `clipper-lib` only after our boolean and offset tests pass on clipper2-ts. |
| 3.3 | **`fastnoise-lite`** | Only 12.7k/wk. Last npm release 2024-03. No bundled types. | **Keep, risk accepted.** It is published by the author (Auburn), the repo is active (2026-06), and FastNoiseLite has been the standard engine noise library since 2017. Add a small `.d.ts`, or vendor the repo's single TypeScript source file (MIT) if typing friction appears. |
| 3.4 | **`flubber`** | Last release 2018, last commit 2019. It pulls in old `d3-array@1`, `d3-polygon@1`, `earcut@2`, `svg-path-properties@0.2` and `topojson-client` (about 18 KB gz). | **Keep, lazy-loaded, risk accepted.** It is finished, has 174k/wk, and nothing else morphs shapes with different topology. For same-topology morphs, use the Graphite-style "resample both to matching counts, then lerp", so flubber loads only for unrelated shapes. |
| 3.5 | **`popmotion`** | The package has been abandoned since 2022 and was folded into Motion. Its 2.8M/wk downloads come only from old framer-motion installs. `motion` is 69 KB gz. | **Replace with a port** of `spring.ts` and `decay.ts` (248 lines, MIT, Framer BV). These are closed-form and deterministic, which is what scrubbing needs. |
| 3.6 | **`p5.brush`** (since 2024), **`mediabunny`** (since 2025-06) | Both are under 3 years old. | **Keep, risk accepted.** Both are already in the app and actively maintained (2026-11/12). p5.brush has no alternative and is a user-facing sketch library. mediabunny has 8.6M/wk and is the successor to the same author's `mp4-muxer`/`webm-muxer` (2023+). Note that mediabunny is **MPL-2.0**: using it unmodified is free. If we ever patch its files, those files stay MPL and must be published, which our public repo already does. |
| 3.7 | **`chromotome`** (353/wk, 2023), **`riso-colors`** (206/wk, 2019), **`p5.grain`** (38/wk) | Tiny usage. The first two are pure data. | **Vendor** the chromotome and riso-colors data as JSON in `src/` with the MIT notice; no dependency. **Drop p5.grain**: grain is one of our own effect shaders (17 §3). If a sketch user wants it, it can join the sketch library catalogue later. |
| 3.8 | **`canvas-sketch-util`** | CJS, 19 dependencies (old `simplex-noise` 2.x, `seed-random`), 59 KB gz, last release 2019. | **Port** only the named functions (≈250 TS). Never install it. |
| 3.9 | **`p5` (LGPL-2.1), `q5` (LGPL-3.0-only)** | 18 §3 says every addition is MIT, ISC, BSD, Apache or BSL. That is true of the additions, but two installed runtimes are **LGPL**. q5 also has small usage (3.8k/wk). | **Keep, risk accepted.** LGPL allows use as a library. Keep shipping them as **separate, unmodified vendor files** (`scripts/vendor.mjs` already does this), so a user could swap them, and do not fork or minify them into app chunks. If we patch either one, publish the patch, which our public repo does anyway. Personal-use scope makes this low risk. |
| 3.10 | `adaptive-bezier-curve`, `gifenc`, `bezier-js`, `roughjs`, `lazy-brush`, `comlink`, `filtrex` | No release for 2–12 years. | **Keep, risk accepted.** Each is small, finished and heavily used, and none has an advisory. |
| 3.11 | `path-bool` (2024, 12.8k/wk), `tex-linebreak` (1.4k/wk), `vectortracer` (5.7k/wk, 2023), `lindenmayer` (341/wk), `@thi.ng/*` leaf packages (≤1.1k/wk) | Young or with tiny usage. | Defer or port as listed. None goes into the dependency list now. |
| 3.12 | `zod` | A high advisory affects versions below 4.6.6. Size is 87 KB gz for the full build. | Pin `>=4.6.6`. Use `zod/mini`. |

**Licence surprises found:**
1. `vpype-explorations` is MIT only for source code; examples and module sets are **CC BY-NC-SA**.
2. `vsketch` docs are CC BY-NC-SA (code is MIT).
3. Penpot is **MPL-2.0**: a ported function must live in its own MPL file.
4. Graphite is **dual MIT/Apache** (Q said Apache only; this is better for us).
5. `d3-ease` is **BSD-3**, not ISC.
6. Blender's `curve_fit_nd` is **BSD-3**, not GPL, so it can be ported.
7. `p5`/`q5` are **LGPL** and mediabunny is **MPL** (see 3.6 and 3.9).
8. Apache-2.0 packages (`fuse.js`, `comlink`, `idb-keyval`, `browser-fs-access`, thi.ng ports) need their NOTICE or attribution kept in our licence page.

---

## 4. Overlaps to drop

| Overlap | Keep | Drop | Why |
|---|---|---|---|
| Easing: d3-ease, eases, bezier-easing, Godot `easing_equations` | **d3-ease** (Penner with parameters) + **bezier-easing** (CSS cubic-bezier, which d3 lacks) | `eases`, Godot port | eases duplicates d3-ease, and d3-ease is more maintained |
| Noise: FastNoiseLite, simplex-noise, our `geo.noise` | **Both libraries** | `geo.noise` (replaced) | FastNoiseLite has no 4D noise. A seamlessly looping 2D field needs 4D (x, y, cos t, sin t), which simplex-noise provides in 1.8 KB. FastNoiseLite gives cellular noise, domain warp and fractal layers |
| Curve maths: bezier-js and Paper | **Both** | — | Paper's plain-data entries (`/boolean`, `/offset`, `/smoothing`) do not expose per-curve projection, arc length or LUT. Getting them means `paper/core` Curve objects in the hot path. bezier-js is 8 KB and allocation-light. Re-evaluate once Paper 1.0 is final |
| Flattening: adaptive-bezier-curve, pshihn `bezier-points`, Pixi's internal `buildAdaptiveBezier`, Paper `flatten` | **adaptive-bezier-curve** (or vendor its one file) | bezier-points port | One flattener everywhere (O §6.3). Pixi's copy is the same AGG algorithm but is not public API |
| Simplify: simplify-js, `geo.simplify`, Paper `simplify`/`fit`, fit-curve | **`geo.simplify`** (Have) + **Paper `fit`** | simplify-js, fit-curve | Douglas–Peucker is already ours and tested. Schneider fit is in Paper |
| Spatial index: rbush, flatbush, kdbush | **rbush** (concaveman needs it anyway) | flatbush and kdbush until profiling or generators need them | One index is enough to start |
| Polygon clip: lineclip, clipper2-ts `RectClip`, canvas-sketch-util `clipPolylinesToBox` | **clipper2-ts** | lineclip, the canvas-sketch-util clip | Same job |
| Booleans: clipper-lib, clipper2-ts, Paper, pathkit, path-bool, polygon-clipping | **Paper** (curves) + **clipper2-ts** (polygons) | clipper-lib (after tests), path-bool (later), pathkit (oracle only) | O's kernel chain |
| Search: cmdk, fuse.js | **cmdk** | fuse.js | cmdk's scorer and `keywords` are enough for a few hundred commands or nodes |
| Spring: popmotion, motion, port | **Port** | popmotion, motion | 248 lines versus 7–69 KB |
| Colour: culori, chroma-js, d3-interpolate colour, d3-scale-chromatic | **culori** for the app. d3-scale-chromatic for named ramps (it brings d3-interpolate and d3-color) | — | chroma-js stays only as a user sketch library |
| Palettes: chromotome, riso-colors, `@thi.ng/color-palettes`, nice-color-palettes | **Vendored chromotome + riso data** | the npm packages; nice-color-palettes (non-commercial data) | Data, not code |
| Strokes: polyline-normals, Godot LineBuilder, perfect-freehand | **LineBuilder port**. perfect-freehand later, for pressure | polyline-normals | LineBuilder computes the normals itself |
| Morph: flubber, Graphite morph, Paper `interpolate` | **Graphite-style resample + lerp** (same topology), **flubber lazy** (unrelated shapes) | — | Load flubber only when it is needed |
| Random: canvas-sketch-util random, d3-random, pure-rand, ours | **Ours** + ported helpers | canvas-sketch-util as a dependency | Determinism is already tested |
| Pixel test: pixelmatch, Playwright `toHaveScreenshot` | Playwright for screenshots; **pixelmatch** only for buffer-to-buffer | — | Both are tiny and dev-only |
| Text: harfbuzzjs, fontkit, opentype.js | **harfbuzzjs** (lazy) | fontkit, opentype.js | One shaper |

---

## 5. Final minimal dependency list

18 §3 proposed 38 additions. This list has **30 to add now** and **5 phase-gated**. Three already-installed packages move from devDependencies to dependencies.

**Runtime, add now (30):**
- Geometry and drawing: `paper@1.0.0-rc.1` (exact), `clipper2-ts@3.0.0` (exact), `bezier-js`, `adaptive-bezier-curve`, `lazy-brush`, `rbush`, `svgpath`, `polylabel`, `concaveman`, `roughjs`
- Noise, motion, modifiers: `fastnoise-lite`, `d3-shape`, `d3-contour`, `d3-force`, `d3-hierarchy`, `d3-ease`, `d3-interpolate`, `d3-scale-chromatic`, `bezier-easing`, `flubber` (lazy), `filtrex`
- Style: `pixi-filters`, `react-colorful`
- App plumbing: `tinykeys`, `cmdk`, `immer`, `zod@>=4.6.6`, `comlink`, `browser-fs-access`, `idb-keyval`

**Move from devDependencies to dependencies (already installed):** `culori`, `simplex-noise`, `d3-delaunay`.

**Already a transitive dependency, import directly:** `earcut@^3` (through pixi.js). `d3-zoom` (through xyflow).

**Phase-gated:**
- `harfbuzzjs` + `linebreak` (Phase 8)
- `flatbush` / `kdbush` (only on profiling or for growth generators)
- `pathkit-wasm` (oracle, only if Paper fails)
- the vtracer wasm, built from the official repo (Phase 9)

**Dev:** `pixelmatch`, plus types `@types/d3-shape`, `@types/d3-contour`, `@types/d3-force`, `@types/d3-hierarchy`, `@types/d3-ease`, `@types/d3-interpolate`, `@types/d3-scale-chromatic`, `@types/d3-delaunay`, `@types/bezier-js`, `@types/flubber`, `@types/culori`, `@types/polylabel`, `@types/concaveman` (all MIT, DefinitelyTyped). `fastnoise-lite` and `adaptive-bezier-curve` need a local `.d.ts`.

**Vendored data (MIT notice kept):** chromotome palettes, riso-colors.

**Ported code (notice kept per file):**
- popmotion spring and decay
- thi.ng functions
- vpype and its plugins (code only)
- Graphite (pen, path, ruler, pixel snap)
- Excalidraw `snapping.ts`
- Penpot `restore-split-curve` (its own MPL-2.0 file)
- Godot Curve2D baking, LineBuilder, particles
- canvas-sketch-util helpers
- later, Blender `curve_fit_nd` (BSD-3, from upstream)

**Dropped from 18 §3 or Q:** `simplify-js`, `fuse.js`, `popmotion`, `chromotome` and `riso-colors` (as dependencies), `lineclip`, `eases`, `polyline-normals`, `canvas-sketch-util`, `p5.grain`, `fit-curve`, `curve-interpolator`, `lindenmayer`, `fontkit`, `motion`.

**Remove from package.json:** `clipper-lib` (once the clipper2-ts tests pass; update `src/lib/libraries.json` and `geo` in the same change), `poisson-disk-sampling` (unused).

**Security status of this list:** no open advisories on any latest version. Historic advisories exist for `immer` <9.0.6, `zod` <4.6.6 and `acorn` 6/7. All are fixed in the versions above.
