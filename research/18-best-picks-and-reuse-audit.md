# 18. Best picks and the reuse audit

**The rule** (the user, 2026-12-09): "we don't need to build something from scratch if someone has already built it better and has a working version of it for years."

Every topic below gets **one pick**. Proven, mature work that we can legally reuse beats writing our own. We write our own code only when nothing mature fits, or when the licence forbids reuse (GPL, AGPL and proprietary code are ideas only).

**Sources:**
- research notes [U](notes/U-storytold-vs-plan.md) (storytold), [V](notes/V-blender-vs-plan.md) (Blender), [W](notes/W-game-engines-unity-godot.md) (Unity, Godot, Unreal) and [X](notes/X-canvas-viewport.md) (canvas);
- earlier notes M–T;
- an npm registry check on 2026-12-09 for weekly downloads, first and last release, and licence.

This document **overrides** 15–17 where they differ. Changes are marked **CHANGED**.

---

## 1. Decisions that change the model

| # | Change | Why | Source |
|---|---|---|---|
| D1 | **CHANGED: one driver per Param, plus a short "after" stack.** The driver (fixed, keys, behaviour, link, formula or code) still gives the value. Then 0–3 small extras can follow: **Noise, Loop, Steps, Limit**. | "Keyframe it, then add a little noise" is the most common motion request, and pure one-driver blocks it. Blender's F-curve modifiers have solved this for 15+ years. You still see exactly what moves a value. | V |
| D2 | **Shape morphing = target shapes as 0–1 Params** (Blender shape keys). Unrelated shapes morph with **flubber**. | No special track type is needed: the slider can be keyed or driven like any other. | V |
| D3 | **Copies stay copies.** They are only expanded into separate shapes when a modifier truly needs it. They are drawn by **GPU instancing in Pixi**, with simple per-copy drivers (Oscillate, Noise, Random, Gradient) compiled to GPU code. | 5,000 animated copies at 60 fps with no work per frame. This is the Blender instance and Godot MultiMesh model. | V, W |
| D4 | **One falloff type everywhere:** soft point editing, the Falloff driver and how strongly a modifier applies. | One idea, learnt once (Blender proportional editing). | V |
| D5 | **Param metadata follows Godot's hint vocabulary:** unit (length, angle, count), range plus a **soft range** (the slider stops there, but typing can go past it), step, and "vary per copy". | A compact, proven schema used by Godot for years. | W, U |
| D6 | **Space: tap to play, hold to pan.** | Fixes today's clash; this is how After Effects works. | X |
| D7 | **Adjust last action** (Blender F9). After drawing, adding a modifier or running a command, its settings stay editable, for example re-smoothing the last pencil stroke. | Fits our op log exactly. | V |
| D8 | **Gestures re-apply from the starting state every frame** instead of adding up small moves. | One mechanism gives S1, S6 and S9 with no drift. Penpot does the same. | U |

---

## 2. Best pick per topic

The "Reuse" column says how we use each pick:
- **Dep:** install as a library.
- **Port:** copy the code, keeping its licence notice.
- **Idea:** take the design only, and write our own code.
- **Have:** already in the app.

### 2.1 Canvas and input

| Topic | Pick | Maturity | Reuse |
|---|---|---|---|
| Pan and zoom camera | **d3-zoom** | 10 years old; ISC; already installed via xyflow | Dep (have) |
| Gestures and tool states | Native Pointer Events plus tldraw's state model | Web platform; tldraw since 2021 | Idea |
| Rulers | **Graphite ruler logic** | Graphite since 2021, MIT/Apache | Port |
| Sharp overlay lines | **Graphite `snap_to_physical_pixel`** | As above | Port |
| Zoomed-out quality, grids, checkerboard | **Pixi mipmaps, TilingSprite** | Pixi since 2013 | Have |
| Keyboard shortcuts | **tinykeys** | Since 2020, MIT | Dep |
| Command search (F3) and node search | **cmdk** + **fuse.js** | Since 2020 (52M/wk) and 2013 (22M/wk) | Dep |
| Present mode | Fullscreen API | Web platform | Idea |
| Variations grid, HUD | Our export renderer and worker timings | Already proven in the app | Have |

### 2.2 Drawing

| Topic | Pick | Maturity | Reuse |
|---|---|---|---|
| Snapping feel (8/12/2 px) | **Graphite tunables** + tldraw speed gate | Since 2021 | Port / Idea |
| Snap targets and guides | **Excalidraw `snapping.ts`** | Since 2020, MIT, millions of users | Port |
| Select behaviour | tldraw select-on-release; Graphite marquee direction | Since 2021 | Idea / Port |
| Pen and point editing | **Graphite `pen_tool.rs`, path tool** | Since 2021, with tests | Port |
| Point model | Graphite ids + Inkscape modes | 2021 / 2003 | Port / Idea |
| Delete a point and keep the shape | **Penpot `restore-split-curve` + Paper.js `fit`** | 2016 / 2011 | Port |
| **Pencil fitting** | **Paper.js `fit`** (already a dependency) + **simplify-js** + **lazy-brush** stabiliser. Upgrade: Blender's `curve_fit_nd` (BSD, since 2016) if quality falls short | 2011 / 2012 / 2018 | Dep |
| Live pencil smoothing (no jump on release) | Blender's converging smoothing window | Blender 4.3+ | Idea |
| Hit testing | **rbush** | Since 2013, 10M/wk | Dep |
| Curve maths (nearest point, length, split) | **bezier-js** | Since 2013 | Dep |
| Flattening for display | **adaptive-bezier-curve** (BSD-3, since 2014) | 73k/wk, finished | Dep |
| Even spacing along a path | **Godot `Curve2D` baking** (MIT, with tests) | Godot since 2014 | Port |
| Stroke joins and caps for variable width | **Godot `LineBuilder`** rules | As above | Port |
| Booleans, offset, outline | **Paper.js** `paper/boolean`, `paper/offset` | Booleans since 2014 | Dep |
| Text shaping and outlines | **harfbuzzjs** | HarfBuzz since 2006 (in Chrome, Firefox, Android) | Dep |
| Line breaking | **linebreak** (33M/wk, since 2014) | — | Dep |
| Justified paragraphs (later) | tex-linebreak (small, 1.4k/wk) | Weak maturity: write our own Knuth-Plass if needed | Later |
| SVG import | **Browser DOM walker + svgpath** | svgpath since 2013 | Dep + our walker |
| Image trace (later) | **vtracer** (MIT, since 2020), via its wasm build | The npm wrapper `vectortracer` is weak (5.7k/wk, 2023), so build the wasm from the official repo | Later |

### 2.3 Style, effects, colour

| Topic | Pick | Maturity | Reuse |
|---|---|---|---|
| Style stack | Illustrator, Figma and Rive model (17 §3) + stored stroke alignment + dashes aligned to corners | 15+ years in shipping products | Idea |
| Blend modes | W3C Compositing formulas; Pixi advanced modes + our own `hue` | Spec since 2015 | Have + small |
| Effect blocks | **Our 10 + Lighting** (11, SVG lighting semantics). Median/Kuwahara added to Convolve, 3-D LUT to Curves. One shader runs in both preview and export | Nothing mature fits both Pixi and the worker | Our own (from specs) |
| Extra raster looks | **pixi-filters** | Since 2016, MIT | Dep |
| Grow / shrink | Jump-flood distance field | Published 2006, widely used | Idea |
| Preview = export test | **Playwright + pixelmatch** (17M/wk, since 2015) | — | Dep |
| Colour maths | **culori** | Since 2018, MIT | Dep |
| Palettes | **chromotome**, Sanzo Wada dataset, riso-colors | MIT | Dep / data |
| Colour picker UI | **react-colorful** (9M/wk, since 2020) | — | Dep |

### 2.4 Modifiers, drivers, generators, particles

| Topic | Pick | Maturity | Reuse |
|---|---|---|---|
| Core modifiers | 17 §1.2, with code from **thi.ng, d3, vpype** | 2015 / 2011 / 2019 | Port / Dep |
| Noise | **FastNoiseLite** (MIT) + simplex-noise (4D loops) | Since 2017 / 2013 | Dep |
| Easing | **d3-ease** + **bezier-easing** (CSS-identical) | 2014 (107M/wk) / 2013 | Dep |
| Spring and decay drivers | popmotion | Since 2016 | Dep |
| Morph | **flubber** | Since 2017, finished | Dep |
| Formula driver | **filtrex** (MIT, since 2014, 810k/wk, maintained 2024). It compiles user formulas safely, with no `eval` | expr-eval is unmaintained since 2022; mathjs is mature but large | Dep |
| Scatter model | **Unreal PCG idea**: points with density, then filters. Keep our existing `geo.poisson` sampler, which is already built and tested | The npm `poisson-disk-sampling` is weaker (4.5k/wk, last release 2022) | Idea + Have |
| Particles | **Godot particle model** (settings list, generated shader per feature set, CPU twin), on Pixi | Godot since 2014, MIT | Port |
| Physics relax, packing | **d3-force**, **d3-hierarchy** | Since 2016 | Dep |
| Seeded random | Keep ours (already built, determinism-tested). Switch to **pure-rand** (123M/wk) if more distributions are needed | — | Have |

### 2.5 Document, engine, app plumbing (the audit)

| Topic | Was in 15–17 | Pick | Maturity | Reuse |
|---|---|---|---|---|
| Ops with undo (each edit plus its inverse) | Our own op and inverse code | **CHANGED: Immer `produceWithPatches`**, which gives the change and its inverse for free | Since 2016, 101M/wk, MIT | Dep |
| Undo merging per gesture | Our own | **Godot `UndoRedo` MERGE_ENDS** semantics, on top of Immer patches | Godot tested | Idea |
| Document validation on load | "zod/valibot" | **zod** | Since 2020, 475M/wk | Dep |
| Worker messaging (evaluator) | Raw postMessage | **CHANGED: comlink** (Google). Keep raw transfers for bitmaps | Since 2015, 4.8M/wk, Apache-2.0, stable | Dep |
| Node engine | Ours (already built) | **Keep ours.** Research 07 found no JS engine with invalidation, caching, time-dependency and per-node errors | — | Have |
| Node editor | xyflow | **@xyflow/react** + Blender UX (drag-to-search, drop-on-wire, swap) | Since 2019, 25M/wk | Have |
| Timeline | Ours (already built) | **Keep ours**, adding **Godot's track kinds**: markers/signals now, audio later. Theatre.js studio is AGPL | — | Have + Idea |
| Layer tree drag and drop | Ours (already built) | Keep. If it needs rework, use **@dnd-kit** (47M/wk) | — | Have |
| Saving files | Ours | **browser-fs-access** (Google, 2.7M/wk) for open/save with fallbacks | Since 2021 | Dep |
| Thumbnails and cache storage | — | **idb-keyval** (17M/wk, since 2016) | — | Dep |
| Code editor | CodeMirror | Keep | Since 2007 | Have |
| Live code view (document → JavaScript) | Ours | **Write ourselves.** Nothing generates code from our document | — | Ours |
| Style compile, effect shaders, evaluator scheduling, SVG walker | Ours | **Write ourselves.** Each is specific to our model; the reused parts (Paper, Pixi, svgpath) are listed above | — | Ours |

### 2.6 Still our own code (nothing mature fits, or licence)

1. The document model and its Params, drivers and references.
2. The evaluator glue.
3. The style compile step.
4. The 11 effect shaders.
5. The SVG walker.
6. The live code view.
7. The modifier wrappers (thin layers over the libraries above).
8. The preset documents.

Everything else is a library, ported code, or already built.

---

## 3. Dependencies, before and after

| Action | Packages |
|---|---|
| **Add** | paper (pinned), clipper2-ts, bezier-js, adaptive-bezier-curve, simplify-js, lazy-brush, rbush, flatbush, harfbuzzjs (lazy), linebreak, svgpath, FastNoiseLite, simplex-noise, d3-shape, d3-contour, d3-force, d3-hierarchy, d3-ease, d3-interpolate, d3-scale-chromatic, bezier-easing, flubber, popmotion, filtrex, culori, chromotome, rough.js, pixi-filters, tinykeys, cmdk, fuse.js, react-colorful, immer, zod, comlink, browser-fs-access, idb-keyval, pixelmatch (dev) |
| **Remove** | clipper-lib (replaced by clipper2-ts) |
| **Add only when its phase arrives** | harfbuzzjs (Phase 8), pathkit-wasm (only if Paper fails), vtracer wasm (Phase 9) |

Every addition has a licence we can reuse (MIT, ISC, BSD, Apache-2.0 or BSL-1.0). None is GPL or AGPL.

---

## 4. Ideas only (licence forbids copying)

| Source | Licence | What we take |
|---|---|---|
| Blender | GPL | Driver extras, shape keys, falloff, live pencil smoothing, adjust-last-action, asset catalogs that build menus, node editor UX |
| Unity | Companion licence | Prefab override look for per-copy overrides; VFX Graph context model |
| Unreal | Proprietary | PCG points-with-density scatter |
| tldraw | Own licence | Select state machine, speed-gated snapping |
| Inkscape | GPL | Point modes, zoom-aware pencil tolerance |
| storytold | MIT/Apache, but not mature | Gesture re-apply, per-corner radius, dash corner alignment, import report, later modifiers (scribble, intertwine, vector halftone, envelope) |
