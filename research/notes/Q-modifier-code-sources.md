# Q. Open-source code for modifiers, drivers and generators

Research note for 15 §3–4 (the modifier stack, drivers) and 16 §2.2 (the geometry kernel). The question: which open-source code can we reuse or port, so modifiers like `run(shapes, params, ctx) -> shapes`, drivers (Oscillate, Noise, Random per copy, Stagger, Ease) and generators do not have to be written from nothing?

**How this was checked.** Every licence below was read from the repo's own LICENSE / COPYING file in a shallow sparse clone, made 2026-12-09 under `C:\Users\VISHESH2004\AppData\Local\Temp\claude\s\953330320536\scratchpad\repos\<owner>_<repo>`. Where `package.json` disagreed with the LICENSE file, that is flagged. Function and file names were taken from the cloned source. Sizes are **estimates** (min+gzip, for the part we would import), not measurements.

**What we already have** (from `src/geo/geo.js` and `src/nodes/nodes.js`). Do not re-source these unless an upgrade is clearly better.
- `geo`: `simplify` (Douglas–Peucker), `smooth` (Chaikin-style), `resample`, `dash`, `inset`, `rough`, `poisson`, `subdivide` (rect split), `delaunay`/`voronoi` (via global d3-delaunay), `relax`, boolean/offset/outline (via clipper-lib), `flowLines`, `lsystem`/`turtle`, `hatch`, `contours`, `join`, `noise`, `trace`.
- Nodes: circle, rectangle, polygon, star, line, text, points, grid-points, random-points, poisson-points, points-on-shapes, repeat-grid, repeat-radial, copy-to-points, transform, noise-displace, offset, boolean, smooth, simplify, resample, subdivide, rough, dash, hatch, contours, delaunay, voronoi, relax, flow-lines, l-system, style, color, random, math, noise-value, time, merge, select, code.

Licence rule: code may be reused only under MIT, Apache-2.0, BSD, ISC, MPL-2.0, BSL-1.0, Unlicense, CC0 or zlib. GPL, LGPL, AGPL and CC-BY-NC code is **ideas only**: we may read it, but we write our own code.

---

## 1. Summary table

Verdicts: **Dep** = add as an npm dependency. **Port** = copy or translate the named functions into `src/geo` and keep the licence notice. **Ideas** = read it, then write our own.

| Library | Repo | Licence (from LICENSE file) | Size (est.) | What it gives us | Verdict |
|---|---|---|---|---|---|
| thi.ng/umbrella (geom-*, poisson, lsys, color, color-palettes, random, ramp, dsp, colored-noise, lowdisc, boids, k-means, grid-iterators, geom-fuzz, geom-sdf…) | github.com/thi-ng/umbrella | Apache-2.0 (root LICENSE; all 218 packages say `Apache-2.0`) | geom alone ≈ 40–60 KB because it pulls in ~28 @thi.ng deps; single packages 2–10 KB | The widest set of geometry, sampling, easing and colour functions in one place | **Port** single functions (subdiv kernels, cubicHobby, warpPoints, fuzzy hatch, sdf ops, lowdisc, strategies, cosine gradients). **Dep** only small leaf packages (`@thi.ng/lowdisc`, `@thi.ng/colored-noise`, `@thi.ng/color-palettes`). Avoid `@thi.ng/geom` as a dependency (its polymorphic API fights our Path model). |
| vpype | github.com/abey79/vpype | MIT | Python | Plotter operations: linemerge, linesort (greedy + 2-opt), linesimplify, reloop, multipass, splitall, splitdist, snap, squiggles, filter, trim, crop, lineshuffle | **Port** the algorithms (all short NumPy code) |
| hatched (vpype plugin) | github.com/abey79/hatched | MIT | Python | Image → hatching by luminance band (diagonal + circular hatch) | **Port** |
| occult (vpype plugin) | github.com/LoicGoulefert/occult | MIT | Python, ~150 lines | Hidden-line removal: later closed shapes hide earlier lines | **Port** (with our booleans in place of shapely) |
| deduplicate (vpype plugin) | github.com/LoicGoulefert/deduplicate | MIT | Python | Remove overlapping or duplicate segments | **Port** |
| vpype-explorations | github.com/abey79/vpype-explorations | MIT | Python | fill, fracture, spiro, variablewidth, fake3d, circlecrop, mdgrid, alien | **Port** chosen ones |
| vsketch | github.com/abey79/vsketch | MIT (code) | Python | `fill.generate_fill` (pen-width fill), curves, easing, p5-style noise | **Port** fill + easing |
| vpype-flow-imager | github.com/serycjon/vpype-flow-imager | **GPL-3.0** | — | Image-driven flow-line drawing | **Ideas** |
| vpype-gcode | github.com/tatarize/vpype-gcode | MIT | — | G-code export | Not needed now |
| canvas-sketch-util | github.com/mattdesl/canvas-sketch-util | MIT | random ≈ 4 KB, geometry ≈ 2 KB + lineclip | `random.*` (seeded noise1D–4D, gaussian, weighted, onCircle, insideCircle, shuffle), `math.*` (lerp, mapRange, damp, pingPong, linspace, lerpFrames), `geometry.clipPolylinesToBox`, `createHatchLines`, `removeCollinearPoints`, `clipLineToCircle`, `penplot` optimiser | **Port** (CommonJS, depends on old simplex-noise 2.x and seed-random) |
| polyline-normals | github.com/mattdesl/polyline-normals | MIT | <1 KB | Miter normals per vertex (for variable-width strokes and offset-along-normal modifiers) | **Port** |
| adaptive-bezier-curve | github.com/mattdesl/adaptive-bezier-curve | BSD-3 (AGG, Maxim Shemanarev) | 1 KB | Zoom-aware adaptive Bézier flattening | **Port** (good fit for the "one flattener that knows the zoom", 16 §2.2) |
| eases | github.com/mattdesl/eases | MIT | 1 KB | All Penner eases as separate functions | **Dep** or Port |
| lineclip | github.com/mapbox/lineclip | ISC | <1 KB | Cohen–Sutherland polyline clip, Sutherland–Hodgman polygon clip | **Dep** |
| polylabel | github.com/mapbox/polylabel | ISC | 1 KB | Pole of inaccessibility (best label/anchor point inside a polygon) | **Dep** |
| concaveman | github.com/mapbox/concaveman | ISC | 2 KB + rbush | Concave hull of points | **Dep** |
| earcut | github.com/mapbox/earcut | ISC | 3 KB | Polygon triangulation (with holes) | **Dep** |
| delaunator | github.com/mapbox/delaunator | ISC | 3 KB | Delaunay (underlies d3-delaunay) | Already used via d3-delaunay |
| d3-shape | github.com/d3/d3-shape | ISC | curves ≈ 4 KB | Curves: linear(Closed), basis(Open/Closed), bundle, cardinal(Open/Closed), catmullRom(Open/Closed), monotoneX/Y, natural, step/stepBefore/stepAfter, bump, radial. Each emits **cubic Béziers** into a path context, so it maps straight to our Path model | **Dep** (write a small context that records bezierCurveTo into Path points) |
| d3-delaunay | github.com/d3/d3-delaunay | ISC | 6 KB | Delaunay, Voronoi, neighbours, `find`, cell polygons | **Dep** (already, as a global; switch to an import) |
| d3-contour | github.com/d3/d3-contour | ISC | 4 KB | Marching squares `contours()` with thresholds, and `contourDensity()` (KDE) | **Dep** |
| d3-geo + d3-geo-projection | github.com/d3/d3-geo, github.com/d3/d3-geo-projection | ISC | geo ≈ 15 KB; projection files ~1 KB each, 94 files | Any projection `(λ,φ)→(x,y)` used as a point warp: fisheye-like azimuthals, Hammer, Mollweide, Peirce quincuncial, polyhedral and others | **Port** individual raw projection functions as "Warp" presets (each is a few lines) |
| d3-ease | github.com/d3/d3-ease | **BSD-3** (Bostock + Penner, LICENSE file; not ISC) | 2 KB | Eases with parameters: poly(exponent), back(overshoot), elastic(amplitude, period) | **Dep** |
| d3-interpolate | github.com/d3/d3-interpolate | ISC | 4 KB | Number, colour (rgb, hsl, lab, hcl, cubehelix), basis spline, zoom, string interpolation, `piecewise`, `quantize` | **Dep** |
| d3-scale-chromatic | github.com/d3/d3-scale-chromatic | ISC | ≈ 8 KB for all | viridis, magma, inferno, plasma, turbo, cividis, rainbow, sinebow, ColorBrewer schemes | **Dep** (tree-shakes per scheme) |
| d3-force | github.com/d3/d3-force | ISC | 6 KB | Verlet-style simulation: collide, manyBody (Barnes–Hut), link, center, x, y, radial | **Dep** for a "Relax / Physics" modifier |
| d3-hierarchy | github.com/d3/d3-hierarchy | ISC | 5 KB | `packSiblings`, `packEnclose`, `pack`, `treemap` (squarify, resquarify, binary, slice, dice), `tree`, `cluster`, `partition` | **Dep** |
| d3-polygon, d3-quadtree, d3-random | github.com/d3/... | ISC | <2 KB each | Hull, area, centroid, contains; quadtree; seeded distributions (normal, logNormal, bates, irwinHall, exponential, pareto, bernoulli, poisson, gamma, beta, weibull, cauchy, logistic) via `.source(rng)` | **Dep** (d3-random especially) |
| simplex-noise 4 | github.com/jwagner/simplex-noise.js | MIT | 2.5 KB | `createNoise2D/3D/4D(random)`, ESM, seedable | **Dep** (4D enables seamless looping noise) |
| FastNoiseLite | github.com/Auburn/FastNoiseLite (JavaScript/src/FastNoiseLite.ts) | MIT | ≈ 25 KB min (125 KB source) | OpenSimplex2/2S, Cellular (Euclidean/Manhattan/Hybrid; CellValue, Distance, Distance2 ±×÷), Perlin, ValueCubic, Value; fractal FBm, Ridged, PingPong; **DomainWarp** (OpenSimplex2, Reduced, BasicGrid; progressive, independent) | **Dep** (one package covers every noise type a "Noise" driver needs) |
| open-simplex-noise-js | github.com/joshforisha/open-simplex-noise-js | Unlicense | 5 KB | OpenSimplex 2D/3D/4D | Not needed if FastNoiseLite is used |
| Paper.js | github.com/paperjs/paper.js | MIT | (already planned) | Booleans, offset, `smooth({type:'catmull-rom'/'geometric'/'continuous'/'asymmetric'})`, `simplify` (Schneider fit), `flatten`, `getOffsetOf`, `getPointAt`, `getTangentAt`, `getNormalAt`, `divideAt`, `splitAt`, `reduce`, `getCrossings`, `getIntersections` | **Dep** (already in plan) |
| two.js | github.com/jonobr1/two.js | MIT | 60 KB | Renderer; `Path.subdivide`, `getPointAt`, `Two.Utils.subdivide` | **Ideas** (duplicates Paper.js) |
| p5.brush | github.com/acamposuribe/p5.brush | MIT | ≈ 40 KB + WebGL shaders | Natural-media brushes, watercolour fill (`src/fill/`), hatch (`src/hatch/hatch.js`), flow-field strokes (`src/core/flowfield.js`), spectral (Kubelka–Munk) pigment mixing (`src/core/spectral.js`) | **Dep** for the Sketch side; **Port** hatch + flowfield ideas for vector modifiers |
| p5.grain | github.com/meezwhite/p5.grain | MIT | 5 KB | Pixel grain / texture overlay | **Dep** (effect, pixel side) |
| p5.Polar | github.com/liz-peng/p5.Polar | MIT | 2 KB | Polar repeat helpers | **Ideas** (we have repeat-radial) |
| p5.bezier | github.com/peilingjiang/p5.bezier | MIT | 4 KB | n-degree Bézier, closest point, evaluate | **Ideas** |
| Geomerative | github.com/rikrd/geomerative | **GPL-3.0** (COPYING) — not LGPL as often said | — | Polygonize, split paths, text to outlines | **Ideas** |
| toxiclibs | github.com/postspectacular/toxiclibs | **LGPL-2.1** | — | Verlet physics, Voronoi, spline, colour theory | **Ideas** (use thi.ng, by the same author, Apache-2.0) |
| HE_Mesh | github.com/wblut/HE_Mesh | **CC0** (README; no LICENSE file), some classes BSL-1.0 | Java | Half-edge mesh, polygon decomposition, mesh modifiers | **Port** ideas freely (Java, 3D-heavy) |
| saxi | github.com/nornagon/saxi | **AGPL-3.0** | — | AxiDraw driver, path planning | **Ideas** |
| evil-mad/axidraw | github.com/evil-mad/axidraw | Mixed: firmware BSD-3/CC-BY-3.0, some MIT, Inkscape parts **GPL-2.0** (copying.txt) | — | Plot optimisation, Hershey fonts | **Ideas**; Hershey fonts are OFL / historic-attribution, usable |
| matter-js | github.com/liabru/matter-js | MIT | 80 KB | Rigid-body physics (stacking, gravity, collisions) | **Dep**, lazy-loaded, for a "Physics drop" generator |
| planck.js | github.com/piqnt/planck.js | MIT | 90 KB | Box2D port | Alternative to matter-js; choose one |
| verlet-js | github.com/subprotocol/verlet-js | MIT-style (LICENSE text is the MIT grant; package.json says "BSD") | 3 KB | Particles, distance/angle/pin constraints, cloth | **Port** (tiny, old, unmaintained) |
| jasonwebb 2D experiments (differential growth, DLA, space colonization, reaction-diffusion) | github.com/jasonwebb/... | **CC BY-NC-SA 4.0** (LICENSE file; package.json says ISC — trap) | — | The best-documented reference implementations | **Ideas only** |
| lindenmayer | github.com/nylki/lindenmayer | MIT | 6 KB | Parametric, context-sensitive, stochastic L-systems | **Dep** (upgrade from our own l-system) |
| WaveFunctionCollapse | github.com/mxgmn/WaveFunctionCollapse | MIT | C# | Overlapping and simple-tiled models | Reference |
| wavefunctioncollapse (JS) | github.com/kchapelier/wavefunctioncollapse | MIT | 6 KB | JS port: `overlapping-model.js`, `simple-tiled-model.js` | **Dep** or Port |
| poisson-disk-sampling | github.com/kchapelier/poisson-disk-sampling | MIT | 3 KB | Variable-density Poisson (distance function, n-D) | **Dep** |
| fast-2d-poisson-disk-sampling | github.com/kchapelier/fast-2d-poisson-disk-sampling | MIT | 2 KB | Fast fixed-radius Poisson | Optional |
| simplify-js | github.com/mourner/simplify-js | BSD-2 | 1 KB | Radial + Douglas–Peucker | **Dep** (already planned) |
| fit-curve | github.com/soswow/fit-curve | MIT | 2 KB | Schneider polyline → cubic Bézier fit | **Dep** (already planned) |
| curve-interpolator | github.com/kjerandp/curve-interpolator | MIT | 8 KB | Centripetal/chordal Catmull-Rom with tension and alpha, arc-length lookup, `getPointAt`, `getTangentAt`, `getNearestPosition`, `getIntersects`, bounding box | **Dep** |
| polygon-clipping | github.com/mfogel/polygon-clipping | MIT | 15 KB | Martinez–Rueda booleans on polygons | Not needed (clipper2-ts + Paper) |
| polybooljs | github.com/velipso/polybooljs | MIT | 10 KB | Polygon booleans with epsilon control | Not needed |
| clipper2-ts | github.com/countertype/clipper2-ts | BSL-1.0 (npm) | 31 KB | Polygon booleans, offset (`InflatePaths`, join round/miter/square), Minkowski sum/diff, RectClip | **Dep** (already planned) |
| bezier-js | github.com/Pomax/bezierjs | MIT | 8 KB | `offset`, `outline`, `reduce`, `project`, `split`, `arcs`, `intersects`, `lut`, `curvature`, `extrema`, `scale` | **Dep** (already planned) |
| bezier-easing | github.com/gre/bezier-easing | MIT | 1 KB | CSS cubic-bezier → easing function | **Dep** |
| svg-path-properties | github.com/rveciana/svg-path-properties | MIT (LICENSE; package.json says ISC) | 5 KB | getTotalLength / getPointAtLength / tangent for SVG path strings | Not needed (bezier-js + Paper) |
| points-on-curve / bezier-points | github.com/pshihn/bezier-points | MIT | 1 KB | Adaptive Bézier flattening + simplify (used by rough.js) | **Port** |
| rough.js | github.com/rough-stuff/rough | MIT | 9 KB | Sketchy strokes; fillers `hachure`, `zigzag`, `cross-hatch` (`hatch-filler.ts`), `dots`, `dashed`, `zigzag-line`; `scan-line-hachure.ts` | **Port** fillers as Hatch styles; **Dep** possible |
| perfect-freehand | github.com/steveruizok/perfect-freehand | MIT | 2 KB | Pressure stroke outline | Already planned |
| culori | github.com/Evercoder/culori | MIT | tree-shaken 3–10 KB | Every colour space (OKLab/OKLCH, CAM, LCh…), `interpolate` with easing and hue fixup, `samples`, `nearest`, `differenceCiede2000`, gamut mapping (`toGamut`, `clampChroma`), `blend`, `average` | **Dep** (main colour engine) |
| chroma.js | github.com/gka/chroma.js | BSD-3 **and** Apache-2.0 (LICENSE; ColorBrewer data Apache) | 14 KB | `scale().mode('lch')`, `bezier()`, `cubehelix()`, `brewer` | **Ideas** (culori covers it); `chroma.bezier` worth porting |
| iwanthue | github.com/medialab/iwanthue | **Conflict**: repo COPYING = CeCILL-C / LGPL; `npm/package.json` says MIT, no LICENSE in `npm/` | 6 KB | Distinct palettes by k-means / force in CIELab | **Ideas** until clarified (easy to re-implement with culori + k-means) |
| nice-color-palettes | github.com/Jam3/nice-color-palettes | MIT (code). Data scraped from COLOURlovers, whose palettes are CC BY-NC-SA | 1000 × 5 colours ≈ 20 KB | Ready palettes | **Data trap**: fine for personal use; do not ship as a "library" commercially. Prefer chromotome / thi.ng palettes |
| chromotome | github.com/kgolid/chromotome | MIT | 6 KB | ~200 curated generative-art palettes with background/stroke colours (`palettes.js`, `index.js`: `get`, `getRandom`, `getAll`) | **Dep** |
| @thi.ng/color-palettes | (umbrella) | Apache-2.0 | ≈ 10 KB binary | 200+ image-derived themes; filters by hue/chroma/luma/proximity | **Dep** |
| randomColor | github.com/davidmerfield/randomColor | CC0 | 3 KB | Attractive random colours by hue/luminosity | **Dep** or port |
| popmotion | github.com/popmotion/popmotion (`packages/popmotion/LICENSE.md`) | MIT | 5 KB | `spring`, `decay` (inertia), `keyframes`, easing, `mix`, `interpolate` | **Port** `animations/generators/spring.ts` and `decay.ts` (repo no longer maintained; folded into Motion) |
| GSAP | github.com/greensock/GSAP | **Not open source**: "Standard no-charge licence" | — | — | **Do not use.** Prohibits use in no-code/visual animation tools that compete with Webflow; we are building exactly that kind of tool |
| RaumZeit/MarchingSquares.js | github.com/RaumZeit/MarchingSquares.js | **AGPL-3.0** | — | Isolines/isobands | **Ideas** (use d3-contour or @thi.ng/geom-isoline) |
| Turf | github.com/Turfjs/turf | MIT | per module 2–20 KB | isolines, isobands, voronoi, bezierSpline, lineChunk, lineOffset, along, buffer, simplify, concave hull, polygonSmooth, lineArc, sector, tin, kinks, unkinkPolygon | **Port** single functions (GeoJSON API, lon/lat assumptions) |
| geometric | github.com/HarryStevens/geometric | MIT | 4 KB | polygonScale, polygonRotate, polygonRegular, polygonInterpolate, lineInterpolate, polygonWind, polygonHull, polygonBounds, pointWithLine | **Ideas** (we already have most) |
| d3-voronoi-treemap / d3-weighted-voronoi | github.com/Kcnarf/... | BSD-3 | 10 KB | Weighted (power) Voronoi, Voronoi treemap | **Dep** for a "Weighted Voronoi / stippling" generator |
| poly-decomp.js | github.com/schteppe/poly-decomp.js | MIT | 4 KB | Convex decomposition (Bayazit) | **Dep** if physics needs convex parts |
| hull.js | github.com/AndriiHeonia/hull | BSD-2 style (LICENSE; package.json "SEE LICENSE IN LICENSE") | 3 KB | Concave hull | Choose concaveman instead |
| imagetracerjs | github.com/jankovicsandras/imagetracerjs | Unlicense | 25 KB | Bitmap → vector (layered colour tracing) | **Dep** (lazy) for "Trace image" |
| potrace JS | github.com/kilobtye/potrace | **GPL-2.0** | — | Potrace | **Ideas** |
| kurbo | github.com/linebender/kurbo | MIT / Apache-2.0 | Rust | Robust cubic offset (`offset.rs`), curve fitting (`fit.rs`), arc length, nearest point, simplify | **Port** algorithms where Paper's offset fails |
| lyon | github.com/nical/lyon | MIT / Apache-2.0 | Rust | Flattening (`lyon_geom`), stroke tessellation | **Ideas** |
| Graphite | github.com/GraphiteEditor/Graphite | Apache-2.0 | Rust | Node-based vector modifiers (`node-graph/gcore/src/vector/`): morph, repeat, circular repeat, copy to points, sample points, poisson-disk points, spline, jitter points, bevel, offset, round corners, solidify stroke, boolean | **Port** algorithms and parameter design |
| opentype.js | github.com/opentypejs/opentype.js | MIT | 50 KB | Glyph outlines | Optional (harfbuzzjs planned) |
| rbush / flatbush / kdbush | github.com/mourner/... | MIT / ISC / ISC | 2–3 KB | Spatial indices; `kdbush.within` for neighbour queries in point modifiers | **Dep** |
| chaikin-smooth | github.com/Jam3/chaikin-smooth | MIT | <1 KB | Chaikin corner cutting | Have it |
| ml-kmeans | github.com/mljs/kmeans | MIT | 4 KB | k-means++ | Alternative to @thi.ng/k-means |
| straight-skeleton | github.com/StrandedKitty/straight-skeleton | MIT | WASM ≈ 200 KB | Straight skeleton (CGAL compiled) | **Dep**, lazy, for "Skeleton / Bevel inset / Roof" |
| fieldplay | github.com/anvaka/fieldplay | MIT | — | Vector-field expressions on GPU | **Ideas** for a "Field" driver language |
| p5ycho | github.com/kgolid/p5ycho | MIT | — | Kjetil Golid's sketches (tiling, isometric, recursive) | **Port** sketches as generator presets |
| sand-spline / weir | github.com/inconvergent/sand-spline, github.com/inconvergent/weir | MIT (weir: MIT except Paul Graham's On Lisp utilities in `src/various.lisp`) | Python / Lisp | Sand-spline noise strokes; graph-based differential growth / hyphae / generative grammars | **Port** algorithms |

---

## 2. Mapping table: modifier / driver / generator → code source

Kinds: **M** = modifier (shapes → shapes), **G** = generator (params → shapes), **D** = driver (time/copy → value), **C** = colour, **P** = plotter/output. "Have" means we already have a version; the source is the upgrade.

Port effort: **S** = under ~1 hour, little code. **M** = half a day to two days. **L** = several days, or a heavy dependency to wrap.

### 2.1 Path shape and curve modifiers

| # | Name | Kind | Best code source (file / function) | Licence | Effort |
|---|---|---|---|---|---|
| 1 | Smooth (Catmull-Rom) | M | d3-shape `src/curve/catmullRom.js` (alpha 0.5 centripetal), emits cubics | ISC | S |
| 2 | Smooth (B-spline / basis) | M | d3-shape `src/curve/basis.js`, `basisClosed.js` | ISC | S |
| 3 | Smooth (cardinal, tension) | M | d3-shape `src/curve/cardinal.js` | ISC | S |
| 4 | Smooth (monotone, no overshoot) | M | d3-shape `src/curve/monotone.js` | ISC | S |
| 5 | Smooth (natural cubic spline) | M | d3-shape `src/curve/natural.js` | ISC | S |
| 6 | Step / staircase | M | d3-shape `src/curve/step.js` (step, stepBefore, stepAfter) | ISC | S |
| 7 | Bump (horizontal or vertical S-links) | M | d3-shape `src/curve/bump.js` | ISC | S |
| 8 | Hobby curve (most "designed" smooth through points) | M | @thi.ng/geom-splines `src/cubic-hobby.ts` `cubicHobby2` | Apache-2.0 | S |
| 9 | Smooth (Paper modes: geometric, continuous, asymmetric) | M | Paper.js `Path#smooth({type})` (`src/path/Path.js`, `Segment#smooth`) | MIT | S (already a dep) |
| 10 | Chaikin corner cut | M (have) | @thi.ng/geom-subdiv-curve `SUBDIV_CHAIKIN` (open/closed handled) | Apache-2.0 | S |
| 11 | Subdivide (midpoint / thirds) | M | @thi.ng/geom-subdiv-curve `SUBDIV_MID`, `SUBDIV_THIRDS` | Apache-2.0 | S |
| 12 | Subdivide (cubic B-spline) | M | @thi.ng/geom-subdiv-curve `SUBDIV_CUBIC` | Apache-2.0 | S |
| 13 | Subdivide (Dyn–Levin–Gregory 4-point, interpolating) | M | @thi.ng/geom-subdiv-curve `SUBDIV_DLG` | Apache-2.0 | S |
| 14 | Displace on subdivision (fractal midpoint) | M | @thi.ng/geom-subdiv-curve `SUBDIV_DISPLACE` | Apache-2.0 | S |
| 15 | Smooth polygon (convolution kernel) | M | @thi.ng/geom `src/smooth-poly.ts` `smoothPolygon`/`smoothPolyline`; `convolve` with `KERNEL_BOX/TRIANGLE/GAUSSIAN` | Apache-2.0 | S |
| 16 | Simplify (Douglas–Peucker + radial) | M (have) | simplify-js `simplify.js` | BSD-2 | S |
| 17 | Fit curves (polyline → cubics) | M | fit-curve `src/fit-curve.js` `fitCurve(points, error)` | MIT | S |
| 18 | Fit curves (robust, Rust) | M | kurbo `src/fit.rs` `fit_to_bezpath` | MIT/Apache | L |
| 19 | Reduce (cubic → fewer cubics) | M | Paper.js `Path#simplify` (Schneider) | MIT | S |
| 20 | Resample by count / spacing | M (have) | @thi.ng/geom-resample `resample` with `num`/`dist`/`last` options | Apache-2.0 | S |
| 21 | Resample uniform along curve (arc length) | M | curve-interpolator `getPointAt(t)` with arc-length mapping; bezier-js `getLUT` | MIT | S |
| 22 | Flatten (zoom-aware) | M | adaptive-bezier-curve `index.js` (AGG); pshihn/bezier-points `pointsOnBezierCurves` | BSD-3 / MIT | S |
| 23 | Split at length / every N px | M | @thi.ng/geom `split-arclength.ts` `splitArcLength`; vpype `vpype_cli/operations.py:splitdist` | Apache / MIT | S |
| 24 | Split at parameter / nearest | M | @thi.ng/geom `split-at.ts`, `split-near.ts`; bezier-js `split(t1,t2)` | Apache / MIT | S |
| 25 | Trim (start %, end %) | M | Paper.js `getLocationAt` + `splitAt`; vpype `operations.py:trim` | MIT | S |
| 26 | Dash with pattern + offset (animatable) | M (have) | @thi.ng/geom-resample `sampler.ts` `Sampler.splitAt`; extend our `dash` with offset driver | Apache-2.0 | S |
| 27 | Reverse direction | M | vpype `operations.py:reverse` | MIT | S |
| 28 | Reloop (move start point of closed path) | M | vpype `vpype/geometry.py:reloop` | MIT | S |
| 29 | Close / open path, join near endpoints | M (have `join`) | vpype `operations.py:linemerge` + `vpype/line_index.py LineIndex.find_nearest_within` | MIT | M |
| 30 | Round corners (fillet) | M | Graphite `node-graph/.../vector` round-corners node; Paper `Segment` handles | Apache-2.0 | M |
| 31 | Bevel / chamfer corners | M | Graphite bevel node (`node-graph/gcore/src/vector/vector_nodes.rs`) | Apache-2.0 | M |
| 32 | Offset path (curves) | M (have, Clipper) | Paper `paper/offset` (planned); bezier-js `offset(d)`; kurbo `src/offset.rs` | MIT / MIT/Apache | M |
| 33 | Offset polygon (fast, generative) | M | clipper2-ts `InflatePaths` (JoinType Round/Miter/Square/Bevel) | BSL-1.0 | S |
| 34 | Offset convex (exact, cheap) | M | @thi.ng/geom-poly-utils `offset-convex.ts` `offsetConvex` | Apache-2.0 | S |
| 35 | Outline stroke (stroke → filled shape) | M (have `outline`) | Paper `paper/offset` `PaperOffset.offsetStroke`; bezier-js `outline(d1,d2)` (variable width) | MIT | M |
| 36 | Variable-width stroke (taper, pressure) | M | polyline-normals `index.js` (miter normals) + perfect-freehand `getStroke` | MIT | M |
| 37 | Contour echo (repeat offsets inward/outward) | G/M | clipper2-ts `InflatePaths` in a loop until empty | BSL-1.0 | S |
| 38 | Minkowski sum / difference ("brush by shape") | M | clipper2-ts `MinkowskiSum`, `MinkowskiDiff` | BSL-1.0 | S |
| 39 | Boolean (curves) | M (have) | Paper `paper/boolean` (planned) → fallback pathkit → clipper2-ts | MIT / BSD-3 / BSL | M |
| 40 | Rect clip (fast) | M | clipper2-ts `RectClip`, `RectClipLines`; mapbox lineclip `lineclip.polyline/polygon` | BSL / ISC | S |
| 41 | Clip polylines to box | M | canvas-sketch-util `geometry.js clipPolylinesToBox` | MIT | S |
| 42 | Clip to circle | M | canvas-sketch-util `geometry.js clipLineToCircle`, `clipSegmentToCircle`; vpype-explorations `circlecrop.py` | MIT | S |
| 43 | Clip convex (Sutherland–Hodgman) | M | @thi.ng/geom-clip-poly `sutherlandHodgeman`; @thi.ng/geom `clipConvex` | Apache-2.0 | S |
| 44 | Clip lines (Liang–Barsky) | M | @thi.ng/geom-clip-line | Apache-2.0 | S |
| 45 | Remove collinear / duplicate points | M | canvas-sketch-util `geometry.js removeCollinearPoints`, `removeDuplicatePoints` | MIT | S |
| 46 | Morph / blend between two shapes | M | Graphite morph node (resample both to matching counts, lerp); @thi.ng/geom-resample + d3-interpolate | Apache / ISC | M |
| 47 | Interpolate polygon to N copies ("blend steps") | G | geometric `polygonInterpolate` (idea); d3-interpolate `piecewise` | MIT (ideas) / ISC | S |
| 48 | Warp (bilinear / 4-corner envelope) | M | @thi.ng/geom `warp-points.ts` `warpPoints`; `bpatch.ts` + `warpPointsBPatch` (Bézier-patch envelope) | Apache-2.0 | S |
| 49 | Warp (projection: fisheye, globe, Hammer…) | M | d3-geo `geoAzimuthalEquidistantRaw`, `geoStereographicRaw`; d3-geo-projection raw functions (`src/*.js`, 94 files) | ISC | S per preset |
| 50 | Circle inversion | M | @thi.ng/geom `invert-circle.ts` `invertCircle`, `invertCirclePoint` | Apache-2.0 | S |
| 51 | Twist / swirl / bulge / pinch | M | Ideas: Graphite and Cavalry-style deformers; trivial to write on points | — | S |
| 52 | Noise displace (simplex / OpenSimplex2 / cellular) | M (have) | FastNoiseLite `GetNoise` (all types) | MIT | S |
| 53 | Domain-warped displace | M | FastNoiseLite `DomainWarp(coord)` with `SetDomainWarpType/Amp`, `FractalType.DomainWarpProgressive/Independent` | MIT | S |
| 54 | Squiggle (hand-drawn wobble) | M | vpype `vpype/filters.py:squiggles(amplitude, period, quantization)` | MIT | S |
| 55 | Rough / sketchy stroke | M (have) | rough.js `src/renderer.ts` (`_doubleLine`, `_curveWithOffset`, bowing, roughness) | MIT | M |
| 56 | Fuzzy stroke (thi.ng style, multi-pass) | M | @thi.ng/geom-fuzz `line.ts defLine`, `polygon.ts fuzzyPoly`, `points.ts jitterPoints` | Apache-2.0 | S |
| 57 | Sand spline (noisy grains along spline) | M | inconvergent/sand-spline (Python) | MIT | M |
| 58 | Snap to grid | M | vpype `operations.py:snap(pitch)` | MIT | S |
| 59 | Quantise angles (octilinear) | M | Ideas (no library); write ourselves | — | S |
| 60 | Polygonise text / glyph outlines | G | harfbuzzjs (planned); opentype.js `Font.getPath` | MIT | M |
| 61 | Pole of inaccessibility (anchor point) | M | mapbox/polylabel `polylabel.js` | ISC | S |
| 62 | Convex hull | M | @thi.ng/geom-hull `grahamScan2`; d3-polygon `polygonHull` | Apache / ISC | S |
| 63 | Concave hull | M | mapbox/concaveman `index.js` | ISC | S |
| 64 | Triangulate (earcut) | M | mapbox/earcut; @thi.ng/geom-tessellate `TESSELLATE_EARCUT_COMPLEX` | ISC / Apache | S |
| 65 | Tessellate (fan, inset, rim, quad-fan, edge-split) | M | @thi.ng/geom-tessellate `TESSELLATE_TRI_FAN`, `TESSELLATE_INSET`, `TESSELLATE_RIM_TRIS`, `TESSELLATE_QUAD_FAN`, `TESSELLATE_EDGE_SPLIT` | Apache-2.0 | S |
| 66 | Recursive tessellation ("shatter") | G | @thi.ng/geom `tessellate(shape, [kernels...])` applied repeatedly | Apache-2.0 | S |
| 67 | Convex decomposition | M | poly-decomp.js `quickDecomp`, `decomp` | MIT | S |
| 68 | Straight skeleton / roof / inset bevel | M | StrandedKitty/straight-skeleton (WASM) | MIT | M |
| 69 | Fracture (random cuts through shape) | M | vpype-explorations `fracture.py` | MIT | S |
| 70 | Fake 3D / extrude look | M | vpype-explorations `fake3d.py`; then occult (#108) for hidden lines | MIT | M |

### 2.2 Repeat, scatter and point generators

| # | Name | Kind | Best code source (file / function) | Licence | Effort |
|---|---|---|---|---|---|
| 71 | Repeat grid / radial / copy-to-points | M (have) | Graphite repeat, circular repeat, copy-to-points nodes (for parameter design: rotate-to-tangent, instance index) | Apache-2.0 | S |
| 72 | Repeat along path (with tangent alignment) | M | Paper `getPointAt`, `getTangentAt`; curve-interpolator `getTangentAt` | MIT | S |
| 73 | Grid iteration orders (stagger order for copies) | D | @thi.ng/grid-iterators: `hilbert2d`, `spiral2d`, `zcurve2d`, `diagonal2d`, `zigzagRows2d`, `zigzagColumns2d`, `random2d`, `interleaveRows2d`, `floodFill`, `diamondSquare` | Apache-2.0 | S |
| 74 | Poisson disc (fixed radius) | G (have) | kchapelier/fast-2d-poisson-disk-sampling | MIT | S |
| 75 | Poisson disc (variable density from image / noise) | G | kchapelier/poisson-disk-sampling (`distanceFunction`, `minDistance`/`maxDistance`); @thi.ng/poisson `samplePoisson({density})` | MIT / Apache | S |
| 76 | Stratified / jittered grid | G | @thi.ng/poisson `src/stratified.ts` | Apache-2.0 | S |
| 77 | Low-discrepancy points (Halton, Kronecker, plastic/R2) | G | @thi.ng/lowdisc `haltonND`, `kroneckerND`, `plasticND` | Apache-2.0 | S |
| 78 | Blue-noise / coloured-noise sequences (1D) | D | @thi.ng/colored-noise `blue`, `green`, `pink`, `red`, `violet`, `white` | Apache-2.0 | S |
| 79 | Scatter inside shape | G | @thi.ng/geom `scatter.ts` `scatter(shape, n)`; point-in-polygon via d3-polygon `polygonContains` | Apache / ISC | S |
| 80 | Points on shape (by count / spacing) | G (have) | @thi.ng/geom-resample `Sampler.sampleUniform` | Apache-2.0 | S |
| 81 | Random on / inside circle, sphere | G | canvas-sketch-util `random.js` `onCircle`, `insideCircle`, `onSphere`, `insideSphere` | MIT | S |
| 82 | Gaussian / weighted random | D | canvas-sketch-util `random.gaussian`, `weighted`, `weightedSet`; d3-random `randomNormal`, `randomLogNormal`, `randomExponential`, `randomPareto` | MIT / ISC | S |
| 83 | Seeded PRNG (sfc32, xoshiro128, xorwow) | D | @thi.ng/random `sfc32.ts`, `xoshiro128.ts`, `smush32.ts` | Apache-2.0 | S |
| 84 | Seeded PRNG (alea, arc4) | D | davidbau/seedrandom `seedrandom.js` (MIT header) | MIT | S |
| 85 | Weighted choice / unique indices / shuffle | D | @thi.ng/random `weighted-random.ts`, `unique-indices.ts`; canvas-sketch-util `shuffle`, `pick` | Apache / MIT | S |
| 86 | Lloyd relax (centroidal Voronoi) | M (have `relax`) | d3-delaunay `Voronoi#cellPolygons` + centroid; `update()` for in-place | ISC | S |
| 87 | Weighted Voronoi stippling (image → dots) | G | d3-weighted-voronoi `weightedVoronoi()` + Lloyd; Secord's algorithm (paper) | BSD-3 | M |
| 88 | Voronoi treemap | G | d3-voronoi-treemap | BSD-3 | S |
| 89 | Circle packing (fixed set, tight) | G | d3-hierarchy `src/pack/siblings.js` `packSiblings`, `enclose.js` `packEnclose` | ISC | S |
| 90 | Circle packing (growth inside shape) | G | Ideas: classic grow-until-touch with kdbush `within` queries | — | M |
| 91 | Treemap subdivision | G | d3-hierarchy `src/treemap/squarify.js`, `binary.js`, `sliceDice.js`, `resquarify.js` | ISC | S |
| 92 | Recursive rectangle split | G (have `subdivide`) | d3-hierarchy `treemapBinary` for balanced splits; @thi.ng/geom-tessellate `TESSELLATE_QUAD_FAN` | ISC / Apache | S |
| 93 | Mondrian / modular grid | G | vpype-explorations `mdgrid.py`, `moduleset.py` | MIT | S |
| 94 | Truchet tiles | G | No good library; write ourselves (tile set + random rotation); kgolid/p5ycho has tiling sketches | MIT (p5ycho) | S |
| 95 | Wave function collapse (tiles / overlapping) | G | kchapelier/wavefunctioncollapse `simple-tiled-model.js`, `overlapping-model.js` | MIT | M |
| 96 | L-system (parametric, stochastic, context) | G (have, simple) | nylki/lindenmayer `lindenmayer.js`; @thi.ng/lsys `expand`, `interpret`, `TURTLE_IMPL_2D` | MIT / Apache | S |
| 97 | Spirograph / harmonograph / rose | G | vpype-explorations `spiro.py`; formulas trivial | MIT | S |
| 98 | Isolines (marching squares) | G (have `contours`) | d3-contour `contours().thresholds()`; @thi.ng/geom-isoline `isolines` | ISC / Apache | S |
| 99 | Density contours (KDE of points) | G | d3-contour `contourDensity()` | ISC | S |
| 100 | SDF shapes and smooth booleans → contour | G/M | @thi.ng/geom-sdf `ops.ts` `smoothUnion`, `smoothIsec`, `smoothDiff`, `chamferUnion`, `roundUnion`, `stepUnion`; `as-polygons.ts` (isoline extraction) | Apache-2.0 | M |
| 101 | Metaballs | G | @thi.ng/geom-sdf `smoothUnion` + `asPolygons`; or d3-contour over a summed field | Apache / ISC | S |
| 102 | Flow field lines | G (have) | p5.brush `src/core/flowfield.js` (field presets: curved, truncated, zigzag, waves, seabed); FastNoiseLite for the field | MIT | S |
| 103 | Even-spaced streamlines (Jobard–Lefer) | G | Ideas: anvaka's `streamlines` repo (github.com/anvaka/streamlines; **licence not verified**, check before porting) | ? | M |
| 104 | Image → hatching by tone | G | hatched `hatched/hatched.py` `hatch()`, `_build_diagonal_hatch`, `_build_circular_hatch` | MIT | M |
| 105 | Image → trace (vectorise) | G | imagetracerjs `ImageTracer.imagedataToTracedata`; @thi.ng/geom-trace-bitmap `traceBitmap`, `traceLines`, `tracePoints` | Unlicense / Apache | M |
| 106 | Image → pixel-art squares | G | vpype-pixelart `pixelart.py` | MIT | S |
| 107 | Delaunay / Voronoi | G (have) | d3-delaunay; @thi.ng/geom-voronoi (incremental, quad-edge) for live edits | ISC / Apache | S |

### 2.3 Fill, hatching and plotter modifiers

| # | Name | Kind | Best code source (file / function) | Licence | Effort |
|---|---|---|---|---|---|
| 108 | Occlude / hidden-line removal | P/M | LoicGoulefert/occult `occult/occult.py` `_occult_layer` (reverse paint order, subtract each closed shape from lines beneath) | MIT | M |
| 109 | Hatch fill (parallel lines) | M (have) | rough.js `src/fillers/scan-line-hachure.ts`, `hachure-filler.ts`; canvas-sketch-util `createHatchLines` | MIT | S |
| 110 | Cross-hatch | M | rough.js `hatch-filler.ts` | MIT | S |
| 111 | Zigzag fill (continuous line) | M | rough.js `zigzag-filler.ts`, `zigzag-line-filler.ts` | MIT | S |
| 112 | Dot fill / stipple fill | M | rough.js `dot-filler.ts`; @thi.ng/geom-fuzz `dots.ts defDots` | MIT / Apache | S |
| 113 | Dashed fill | M | rough.js `dashed-filler.ts` | MIT | S |
| 114 | Fuzzy hatch (wobbly multi-pen) | M | @thi.ng/geom-fuzz `hatch.ts defHatch`, `defHatchPen`, `comp.ts compFill` | Apache-2.0 | S |
| 115 | Concentric (contour-parallel) fill | M | vsketch `vsketch/fill.py generate_fill` (repeat negative buffer by pen width); clipper2-ts `InflatePaths` | MIT / BSL | S |
| 116 | Spiral fill | M | vpype-explorations `fill.py` (idea); write over concentric offsets | MIT | M |
| 117 | Brush hatch (natural media) | M | p5.brush `src/hatch/hatch.js`, `mass.js` | MIT | M |
| 118 | Line sort (minimise pen travel) | P | vpype `operations.py:linesort` (greedy nearest + optional 2-opt, flip allowed) + `vpype/line_index.py` | MIT | M |
| 119 | Shapes by nearest neighbour (JS-ready) | P | @thi.ng/geom-axidraw `sort.ts` `shapesByNearestNeighbor`, `pointsByNearestNeighbor` | Apache-2.0 | S |
| 120 | Penplot path optimiser | P | canvas-sketch-util `lib/optimize-penplot-paths.js` | MIT | S |
| 121 | Line merge (join touching ends) | P | vpype `operations.py:linemerge(tolerance, no_flip)` | MIT | M |
| 122 | Deduplicate overlapping strokes | P | LoicGoulefert/deduplicate `deduplicate.py _deduplicate_layer` | MIT | M |
| 123 | Multipass (redraw N times) | P | vpype `operations.py:multipass` | MIT | S |
| 124 | Filter by length / closed | P | vpype `operations.py:filter_command` (min/max length, closed/open) | MIT | S |
| 125 | Split all into segments | P | vpype `operations.py:splitall` | MIT | S |
| 126 | Shuffle order (for drawing animation) | P/D | vpype `operations.py:lineshuffle` | MIT | S |
| 127 | Plot preview / export to AxiDraw | P | @thi.ng/geom-axidraw `asAxiDraw` (commands), @thi.ng/axidraw (Node only) | Apache-2.0 | M |
| 128 | Hershey single-line text | G | Hershey font data (OFL / historic attribution, listed in evil-mad/axidraw `copying.txt`); vpype `vpype/text.py` + `vpype/fonts` | MIT + font licences | M |

### 2.4 Simulation generators

| # | Name | Kind | Best code source (file / function) | Licence | Effort |
|---|---|---|---|---|---|
| 129 | Differential growth | G | inconvergent/weir (Lisp graph growth); Jason Webb's write-up is **ideas only** (CC BY-NC-SA) | MIT / ideas | M |
| 130 | Diffusion-limited aggregation | G | Write ourselves with kdbush; jasonwebb DLA is **ideas only** | — | M |
| 131 | Space colonisation (venation, trees) | G | Write ourselves (Runions et al. paper); jasonwebb is **ideas only** | — | M |
| 132 | Reaction–diffusion → contours | G | Write ourselves (Gray–Scott on a grid, GPU later), then d3-contour; jasonwebb playground is **ideas only** | — | M |
| 133 | Boids / flocking trails | G | @thi.ng/boids `flock`, behaviours `alignment`, `cohesion`, `separation`, `attractPolyline`, `followPolyline`, `braitenberg2`, `dynamicTarget` | Apache-2.0 | S |
| 134 | Force relax (collide, repel, link) | M | d3-force `forceSimulation`, `forceCollide`, `forceManyBody`, `forceLink`, `forceRadial` (tick N times, deterministic with seeded `randomSource`) | ISC | S |
| 135 | Verlet ropes / cloth | G | verlet-js `lib/verlet.js`, `constraint.js` (Distance, Pin, Angle) | MIT-style | S |
| 136 | Rigid-body drop / pile | G | matter-js `Engine`, `Bodies.fromVertices` (+ poly-decomp); planck.js alternative | MIT | L |
| 137 | Cellular automaton rows (1D) | G | @thi.ng/cellular `MultiCA1D` | Apache-2.0 | S |
| 138 | Game of Life / 2D CA grid | G | Write ourselves (tiny) | — | S |
| 139 | k-means clustering (group points, palette reduce) | M/C | @thi.ng/k-means `kmeans`, `meanCut`; mljs/kmeans | Apache / MIT | S |
| 140 | t-SNE layout (sort shapes by features) | M | @thi.ng/tsne | Apache-2.0 | M |

### 2.5 Drivers (values over time or per copy)

| # | Name | Kind | Best code source (file / function) | Licence | Effort |
|---|---|---|---|---|---|
| 141 | Oscillate (sine, tri, saw, square, parabolic) | D | @thi.ng/dsp `osc-sin.ts`, `osc-tri.ts`, `osc-saw.ts`, `osc-rect.ts`, `osc-parabolic.ts`, `osc-dsf.ts`, `osc-additive.ts` (stateless `(phase, freq, amp, dc)` functions) | Apache-2.0 | S |
| 142 | Envelope (ADSR) | D | @thi.ng/dsp `adsr.ts` | Apache-2.0 | S |
| 143 | Noise driver 1D (smooth wobble) | D | simplex-noise `createNoise2D` (x = t, y = seed); FastNoiseLite fractal FBm | MIT | S |
| 144 | Looping noise (seamless over N seconds) | D | simplex-noise `createNoise4D` / `createNoise3D` sampled on a circle | MIT | S |
| 145 | Random per copy | D | @thi.ng/random `sfc32` seeded by `hash(objectId, copyIndex)`; canvas-sketch-util `random.createRandom(seed)` | Apache / MIT | S |
| 146 | Gradient across copies | D | d3-interpolate `piecewise`, `interpolateNumber`; culori `interpolate` for colour | ISC / MIT | S |
| 147 | Stagger (offset time by index) | D | Ideas: Cavalry/anime.js stagger; combine with grid-iterators orders (#73) | — | S |
| 148 | Ease (named Penner set) | D | d3-ease (`easePolyIn.exponent`, `easeBackOut.overshoot`, `easeElasticOut.amplitude().period()`); mattdesl/eases | BSD-3 / MIT | S |
| 149 | Ease (custom cubic-bezier) | D | gre/bezier-easing `src/index.js` | MIT | S |
| 150 | Ease (exponential family, configurable) | D | @thi.ng/math `easing.ts` `defEaseInExp`, `defEaseOutExp`, `defEaseInOutExp` | Apache-2.0 | S |
| 151 | Keyframe ramp (linear / hermite, nested values) | D | @thi.ng/ramp `ramp`, `linear`, `hermite`, `easing`, `nested`, `group` | Apache-2.0 | M |
| 152 | Spring (follow with overshoot) | D | popmotion `packages/popmotion/src/animations/generators/spring.ts` (closed-form, deterministic for scrubbing) | MIT | S |
| 153 | Inertia / decay | D | popmotion `animations/generators/decay.ts` | MIT | S |
| 154 | Damp / smooth-follow | D | canvas-sketch-util `math.damp`, `dampArray` | MIT | S |
| 155 | Ping-pong / wrap / step / smoothstep / mapRange | D | canvas-sketch-util `math.pingPong`, `wrap`, `smoothstep`, `mapRange`, `lerpFrames`; @thi.ng/math `step.ts`, `fit.ts` | MIT / Apache | S |
| 156 | Fixed-timestep simulation clock (scrub-safe) | D | @thi.ng/timestep `defTimeStep` with state interpolation | Apache-2.0 | M |
| 157 | Fuzzy-logic rule driver ("if busy then smaller") | D | @thi.ng/fuzzy | Apache-2.0 | M |
| 158 | Audio-reactive (FFT bands) | D | @thi.ng/dsp `fft.ts`, `window.ts`, `biquad.ts`, `svf.ts` | Apache-2.0 | M |

### 2.6 Colour

| # | Name | Kind | Best code source (file / function) | Licence | Effort |
|---|---|---|---|---|---|
| 159 | Colour gradient across copies (OKLCH) | C | culori `interpolate([...], 'oklch')`, `fixupHueShorter`, `samples(n)` | MIT | S |
| 160 | Gamut-safe colour | C | culori `toGamut('rgb','oklch')`, `clampChroma` | MIT | S |
| 161 | Nearest palette colour | C | culori `nearest(palette, differenceCiede2000())` | MIT | S |
| 162 | Scientific colormap (viridis, magma, turbo…) | C | d3-scale-chromatic `interpolateViridis`, `interpolateTurbo`, … | ISC | S |
| 163 | Cosine gradients (IQ style, 4 vectors) | C | @thi.ng/color `cosine-gradients.ts` `cosineGradient`, `cosineCoeffs`, presets `COSINE` | Apache-2.0 | S |
| 164 | Harmony strategies (complement, triad, analog, split, tetrad, square, mono) | C | @thi.ng/color `strategies.ts` | Apache-2.0 | S |
| 165 | Colour range themes ("warm", "bright", "dark") | C | @thi.ng/color `color-range.ts` `colorFromRange`, `ranges.ts` | Apache-2.0 | S |
| 166 | Curated palettes | C | kgolid/chromotome `palettes.js` (`getRandom`); @thi.ng/color-palettes (`themeIDs`, filters `hue`, `chroma`, `luma`, `proximityLCH`) | MIT / Apache | S |
| 167 | Random pleasant colour | C | davidmerfield/randomColor `randomColor({hue, luminosity})` | CC0 | S |
| 168 | Distinct-colour palette (iwanthue-like) | C | Write ourselves: culori OKLab + @thi.ng/k-means (iwanthue licence unclear) | — | M |
| 169 | Bézier colour scale | C | chroma.js `src/generator/bezier.js` (`chroma.bezier`) | BSD-3 / Apache | S |
| 170 | Pigment (spectral) mixing | C | p5.brush `src/core/spectral.js` (spectral.js, Kubelka–Munk) | MIT | S |
| 171 | Dominant colours from image | C | @thi.ng/pixel-dominant-colors | Apache-2.0 | S |
| 172 | Dither (image → dots / pattern) | M | @thi.ng/pixel-dither (Floyd–Steinberg, Atkinson, Bayer, etc.) | Apache-2.0 | S |

That is 172 rows, 70 of them on path and curve modifiers.

---

## 3. Pitfalls

**Licence traps**
- **Jason Webb's four 2D repos** (differential growth, DLA, space colonization, reaction-diffusion) are **CC BY-NC-SA 4.0** in their LICENSE files, but `package.json` says `"ISC"`. The LICENSE file wins, so these are ideas only. Write our own from the papers (Runions 2005 for space colonisation, Witten–Sander for DLA, Gray–Scott for reaction-diffusion).
- **GSAP** is free of charge but not open source. Its licence forbids no-code or visual animation tools that compete with Webflow's animation features, which is what this app is. Do not import it, and do not copy it.
- **iwanthue** contradicts itself: the repo COPYING says CeCILL-C / LGPL, while `npm/package.json` says MIT with no LICENSE file. Treat it as ideas only.
- **nice-color-palettes**: the code is MIT, but the palette data comes from COLOURlovers, whose palettes are CC BY-NC-SA. That is acceptable for personal use only. Prefer chromotome (MIT, hand-curated) and @thi.ng/color-palettes (Apache-2.0).
- **MarchingSquares.js** (RaumZeit) is AGPL-3.0. Use d3-contour or @thi.ng/geom-isoline instead.
- **Geomerative is GPL-3.0** (COPYING), not LGPL. **toxiclibs is LGPL-2.1.** **saxi is AGPL-3.0.** **potrace JS is GPL-2.0.** **vpype-flow-imager is GPL-3.0.** All of these are ideas only.
- **evil-mad/axidraw** mixes licences (BSD-3, CC-BY-3.0, MIT, GPL-2.0, font licences). Reuse only the individual parts that are permissive.
- **HE_Mesh** has no LICENSE file. Its README dedicates it to CC0, except some classes that keep their authors' licences (`WB_PolygonDecomposer` is BSL-1.0). Read the header of any file before porting it.
- **weir** is MIT except `src/various.lisp` (Paul Graham's On Lisp, non-profit only). Avoid that file.
- **chroma.js** is under BSD-3 **and** Apache-2.0 (the ColorBrewer data). Keep both notices if we port `bezier.js`.
- **d3-ease** is **BSD-3** (it includes Penner's code), unlike the rest of d3, which is ISC. Keep its notice.
- **Apache-2.0 ports** (thi.ng, Graphite, kurbo) need the licence notice plus a "changed by us" note in each ported file. Add a `THIRD_PARTY_NOTICES.md` once, the first time we port.
- **anvaka/streamlines**: the licence was not checked here. Check it before porting.

**Abandoned or stale code**
- **popmotion** is no longer developed (it was folded into Motion). Port `spring.ts` and `decay.ts` rather than depend on it.
- **verlet-js** was last touched around 2013, and **fit-curve** is at 0.2.0. Both are fine to port because they are short.
- **canvas-sketch-util** is CommonJS and pins simplex-noise 2.x and seed-random. Port its functions rather than install it.
- **Paper.js** version strings are odd (`1.0.0-rc.1` in the repo). Pin the exact npm version, as 16 §2.2 already says.

**Module format and size**
- **@thi.ng/geom** pulls in about 28 @thi.ng packages (≈ 50 KB). Its polymorphic `defmulti` API and shape classes would sit beside our Path model. Port single functions (they are short and well commented). Depend only on leaf packages: lowdisc, colored-noise, color-palettes, random, grid-iterators.
- **FastNoiseLite JS** is a single 125 KB TypeScript file (≈ 25 KB minified). That is acceptable inside the worker. If we only need simplex, simplex-noise (2.5 KB) is enough.
- **matter-js and planck.js** are 80–90 KB each. Lazy-load them only for physics generators, and pick one.
- **straight-skeleton** is WASM (≈ 200 KB). Lazy-load it.
- **vpype and its plugins are Python** (NumPy and shapely). Port the algorithms, not the code. Shapely calls (`buffer`, `difference`) map to clipper2-ts or Paper booleans.
- **d3-geo** works in spherical coordinates. For warps, call the **raw** projection `(x, y) → [x', y']` on normalised coordinates, not `geoPath`, which does adaptive resampling and antimeridian clipping.
- **d3-shape curves** write to a canvas-like context (`moveTo`, `bezierCurveTo`). We need a tiny recorder context that turns those calls into our `{x, y, in, out}` points. Write it once and it serves every curve type.
- **Determinism:** every random or noise source must take a seeded PRNG (`simplex-noise` `createNoise2D(rng)`, `d3-random.source(rng)`, d3-force `randomSource`, `kchapelier/poisson-disk-sampling` `rng` option). Our current `geo.withSeed` swaps out `Math.random`, which breaks inside a worker that interleaves jobs.
- **Tool vs library:** `two.js`, `p5.Polar`, `p5.bezier` and `geometric` mostly duplicate what Paper.js, bezier-js and our own `geo` already do. Skip them.

**Upgrades over what we have (do these first)**
1. Smooth: add the d3-shape curve family plus `cubicHobby2`. This replaces one smooth with seven modes.
2. Noise: switch to FastNoiseLite and get cellular noise, ridged noise and domain warp in one dependency.
3. Hatch and fill: port the rough.js fillers and the thi.ng fuzzy hatch.
4. Plotter: port vpype `linesort`, `linemerge` and `reloop`, plus occult hidden-line removal.
5. Drivers: @thi.ng/dsp oscillators, d3-ease, bezier-easing, and popmotion spring/decay.
6. Colour: culori plus chromotome plus thi.ng cosine gradients and harmony strategies.
