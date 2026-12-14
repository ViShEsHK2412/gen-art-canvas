# 19. Master plan

This is the one plan to build from. It brings together [15](15-how-everything-connects.md), [16](16-drawing-tools-and-phases.md), [17](17-modifiers-presets-style.md) and [18](18-best-picks-and-reuse-audit.md), plus the research notes J–AA. **Where those documents disagree, this one wins.** Notes Y, Z and AA are the newest, so they override 18. The detail stays in the source documents, and each item below names its source.

Two independent audits on 2026-12-09 checked this plan, item by item, against 15–18 and notes U–AA. Every adopted item they found is now included, either in a phase or in §5, "Deferred and cut". Speed and complexity (notes AB, AC, AD) were researched last and are in §3 and in each phase.

**The rules this plan follows:**
- **Reuse proven work.** One pick per topic. Mature, reusable code beats writing our own. GPL, AGPL, non-commercial and proprietary code are ideas only.
- **Personal tool, single user.** No collaboration features.
- **Design system:**
  - dark and monochrome, Inter only, zero radius, Lucide icons;
  - interface parts use **Base UI**, styled with our tokens;
  - no panel kits (Tweakpane, lil-gui, leva).
- **Commits:** authored by Vishesh Kathuria only, with no co-author lines.
- **Phases:** one at a time, in order: plan → build → test → break-ui stress pass → your hands-on sign-off → commit.

---

## 1. What we are building

```
            ┌──────────────────── THE DOCUMENT ─────────────────────────┐
 Canvas ◄──►│ Objects: Shape · Text · Image · Generator · Sketch · Group │
 Layers ◄──►│   each = source → modifiers → style → transform            │
 Inspector◄►│ Params: every value; ONE main controller + up to 3 extras  │
 Nodes  ◄──►│   (fixed | keys | behaviour | link | formula | code)       │
 Code   ◄──►│   extras on top: Noise / Loop / Steps / Limit              │
 Timeline◄─►│ References: objects use objects, never copies              │
            └────────────────────────┬──────────────────────────────────┘
                                     │ edits (Immer patches, one undo per gesture)
                     Evaluator worker (our node engine, extended to Params)
                     + sketch workers (p5, Canvas 2D, Pixi: as today)
                                     │
                     Display: settled art (worker) · live object (Pixi) · overlays
                     Exports: PNG (with seed) · video · GIF · SVG · web page · zip
```

**The six rules of the model** (15 §2):
1. One tree of objects.
2. Each object is a pipeline.
3. Every value has one main controller.
4. Objects refer to each other; they never copy.
5. Code takes shapes and returns shapes, or paints pixels.
6. All views share one document and one selection.

**How controllers behave** (15 §4, §13; 16 §4):
- **Each part separately:** every channel can be driven on its own, such as position X alone.
- **Keys are never lost:** putting a controller on a keyed value keeps the keys, switched off, so "back to keys" and undo never lose them.
- **Time is an input like any other:** controllers read document time, so scrubbing and export are exact.
- **Driven values show it:** a driven value's slider shows its live value greyed out. Dragging it, or its canvas handle, asks "Replace Oscillate with a fixed value?".
- **Extras stack on top (D1):** the main controller can have up to 3 extras on top: Noise, Loop, Steps, Limit.

**Painting code still gives shapes** (15 §6): a Sketch's recorded vectors can be referenced like any shapes, so code output can feed Repeat, Boolean or a Generator.

**Generated, not stored:** the node graph and the code view are both generated from the document; neither is stored separately (15 §13). The code view is **read-only**, with "Convert to code" (16 §8).

**Copies stay copies (D3):** copies are drawn on the GPU, and are turned into real shapes only when a modifier truly needs that.

---

## 2. The parts, with their picks

The full library register is in [AA](notes/AA-library-register.md); licences and maturity are verified there.

| Part | What it is | Built on (reuse) | Our own code | Source |
|---|---|---|---|---|
| Document | Objects, Params, controllers, references, tracks | **immer** (patches for undo), **zod** (validate and migrate) | The model and its ops | 15 §3–4, Y §2 |
| Evaluator | Computes every object for frame t | **Our node engine** (kept: small, synchronous, deterministic), **comlink** | Extend it to Params, controllers and references; the style compile step | Y §1, 17 §3 |
| Geometry | Paths, booleans, offset, curve maths | **paper@1.0.0-rc.1** (pinned; 0.12.18 kept as rollback), **clipper2-ts**, **bezier-js**, **adaptive-bezier-curve**, **rbush**, **earcut** | Path model with permanent point ids; kernel wrapper | 16 §2, O |
| Canvas | Pan, zoom, rulers, guides, overlays, Present | **d3-zoom** (already installed), Pixi mipmaps and TilingSprite, **Graphite** ruler and pixel-snap code (ported), Fullscreen API | Viewport, View menu, HUD, snapshot compare, variations grid | X |
| Input | Pointer gestures, keys, commands | Pointer Events, **tinykeys**, **cmdk** (Ctrl+K and F3) | Tool state machines | 16 §2.4 |
| Drawing tools | Select, points, pen, pencil, shapes, text, hand | Ports of **Graphite** (pen, path), **Excalidraw** (snapping), **Penpot** (keep-shape delete); **lazy-brush**; Paper `fit`; **Blender curve_fit_nd** (BSD-3) as the pencil upgrade | Tool glue | 16 §3, M, N, V |
| Style | Fill and stroke stack, gradients, blend modes | Canvas 2D and Pixi blend modes, **culori**, **d3-shape** (width profiles), **Godot LineBuilder** (ported) | Style compile step; stroke alignment and dashes aligned to corners (storytold idea) | 17 §3, S, U |
| Effects | 11 building blocks | **pixi-filters** and Pixi core filters, the same in the live layer and the worker | **2 small shaders now** (Morphology, Warp extras); later Convolve extras (5×5, median, Kuwahara) and Lighting; SVG filter mapping table | Z §1, S |
| Modifiers and controllers | 15 core + waves | Ports of **thi.ng**, **vpype** + hatched, occult, deduplicate, vsketch fill (code only), **canvas-sketch-util** helpers, popmotion spring/decay; **fastnoise-lite**, **simplex-noise**, **d3-*** (shape, contour, delaunay, force, hierarchy, ease, interpolate, scale-chromatic), **bezier-easing**, **flubber**, **roughjs**, **polylabel**, **concaveman** | Thin modifier wrappers | 17 §1, P, Q |
| Formula controller | `t * 30 + i * 10` | **acorn** (already installed) | ~100-line whitelist compiler (filtrex dropped: not JavaScript, uses `new Function`) | Y §4 |
| Live code view | The document as readable JavaScript | **acorn + astring** | Document → syntax-tree mapping | Y §3 |
| Text | Type tool, text as shapes, text on path | **harfbuzzjs**, **linebreak**, troika-three-text layout (ported), Fontsource fonts (OFL, as TTF), Local Font Access, **wawoff2** | Line layout glue | Z §2, §5 |
| Images | Image objects, stipple from images | `createImageBitmap`, **pica** | Image sampler | Z §6 |
| SVG import and export | Paste, drop or open SVG; write SVG that re-imports exactly | **svgpath** + the browser DOM | DOM walker; document SVG writer | T, Y §5 |
| Particles | Particle systems | **Godot** particle model (ported) on Pixi | Pixi runner with a CPU twin for export | W |
| Interface | Menus, popovers, dialogs, sliders, scrub fields | **Base UI** (your choice), **react-colorful**, **CodeMirror** (kept, for code) | Gradient stop bar, XY pad, angle dial, curve editor | Z §3–4 |
| Node editor | The whole document as nodes | **@xyflow/react** (already installed) + Blender usability | Document ↔ graph mapping | V, 15 §13 |
| Files and storage | Open, save, thumbnails, cache | **browser-fs-access**, **idb-keyval** | — | 18 §2.5 |
| Exports | PNG, video, GIF, SVG, web page, zip | **mediabunny**, **gifenc** (one palette for all frames), **png-chunks-extract / -encode / png-chunk-text**, **fflate** | SVG writer, web-page player (kept) | Y §5 |
| Presets | 30 designed presets + palettes | Vendored palette data: **chromotome**, **riso-colors**, **Sanzo Wada** (all MIT); code from Generative Design, Nature of Code, Coding Train (MIT/Apache) | The preset documents | 17 §2, R |
| Tests | Unit, browser, pixel, property | **vitest** (+ `@vitest/browser`), **@playwright/test**, **pixelmatch**, **fast-check** | Test suites (the repo has none today) | Y §7 |

### Dependencies (AA §5, updated by Y and Z)

- **Add now (35):**
  - paper@1.0.0-rc.1 (exact), clipper2-ts@3.0.0 (exact), bezier-js, adaptive-bezier-curve, lazy-brush, rbush, svgpath, polylabel, concaveman, roughjs;
  - fastnoise-lite, d3-shape, d3-contour, d3-force, d3-hierarchy, d3-ease, d3-interpolate, d3-scale-chromatic, bezier-easing, flubber (loaded only when needed);
  - pixi-filters, react-colorful, @base-ui/react, tinykeys, cmdk, immer, zod (≥ 4.6.6, imported as `zod/mini`), comlink, browser-fs-access, idb-keyval;
  - astring, fflate, png-chunks-extract, png-chunks-encode, png-chunk-text.
- **Move from dev to runtime:** culori, simplex-noise, d3-delaunay.
- **Already present, import directly:** earcut@^3 (through Pixi), d3-zoom (through xyflow), acorn.
- **Dev:**
  - vitest, @vitest/browser, @playwright/test, pixelmatch, fast-check, rollup-plugin-visualizer;
  - the `@types/*` packages listed in AA §5;
  - local `.d.ts` files for fastnoise-lite and adaptive-bezier-curve.
  - Later: resvg-wasm (MPL, unmodified) for SVG golden tests.
- **Add with their phase:**
  - use-sync-external-store (Phase 1); @tanstack/react-virtual (Phase 3); dagre (Phase 7, node auto layout);
  - harfbuzzjs, linebreak, wawoff2 (Phase 8);
  - pica, pdfjs-dist, the vtracer wasm built from the official repo, path-bool after a maturity re-check (Phase 9).
- **Only if needed:**
  - bidi-js (right-to-left text);
  - flatbush or kdbush (profiling or growth generators);
  - pathkit-wasm (only if Paper fails on real shapes);
  - magic-string (two-way literal editing);
  - perfect-freehand (a pressure brush);
  - pure-rand (more random distributions);
  - @dnd-kit (if the layer tree is reworked).
- **Remove:**
  - clipper-lib, **only after clipper2-ts passes our boolean and offset tests**, updating `src/lib/libraries.json` (sketch users see it) and `geo` in the same change;
  - poisson-disk-sampling (unused).
- **Dropped picks:** filtrex, simplify-js, fuse.js, popmotion (ported instead), lineclip, eases, polyline-normals, p5.grain, fit-curve, curve-interpolator, lindenmayer, fontkit, motion, and chromotome and riso-colors as packages (vendored instead).

### Ported code (each file keeps its notice)
- popmotion spring and decay;
- thi.ng functions (Apache-2.0);
- vpype, hatched, occult, deduplicate and vsketch fill (code only);
- Graphite pen, path, ruler and pixel snap (under MIT);
- Excalidraw `snapping.ts`;
- Penpot `restore-split-curve` (its own MPL-2.0 file);
- Godot Curve2D, LineBuilder and particles;
- troika-three-text line layout;
- canvas-sketch-util helpers;
- Blender `curve_fit_nd` (BSD-3), ported from the upstream `ideasman42/curve-fit-nd` repo, never from Blender's GPL tree, keeping all three copyright lines.

### Licence duties
- **p5 and q5:** p5 is LGPL-2.1 and q5 is LGPL-3.0. Ship both unmodified, as separate files.
- **MPL code:** any file we patch in mediabunny (MPL-2.0) must be published. The Penpot port lives in its own MPL file.
- **Apache-2.0 code:** comlink, idb-keyval, browser-fs-access, pdfjs-dist and the thi.ng ports keep their NOTICE on an in-app **licence page**.
- **Small print to keep:**
  - d3-ease keeps its BSD-3 Penner notice;
  - each built-in font keeps its `OFL.txt` beside it;
  - the Sanzo Wada dataset is credited.
- **Ideas only:**
  - non-commercial material: vpype-explorations example sets, vsketch docs, Jason Webb's growth repos, Shadertoy, LYGIA (Prosperity) and nice-color-palettes data (not bundled);
  - restrictive licences: tldraw, Inkscape, Theatre.js studio, gifski, Blender (apart from curve_fit_nd), Unity and Unreal.

---

## 3. Speed and complexity

Researched last, comparing Figma, tldraw, Excalidraw, Graphite, Blender, Houdini, TouchDesigner, Unity/Godot, Pixi, React Flow, Unreal, After Effects and Photoshop. One method was chosen per topic. Detail: [AB](notes/AB-performance-render-eval.md) (rendering and computing), [AC](notes/AC-performance-app-ui.md) (interface), [AD](notes/AD-complexity-when-to-show.md) (when to show what).

### 3.1 Rendering and computing (AB)

| Topic | The method | Phase |
|---|---|---|
| What gets computed | Only what is drawn and on screen, what it references, open previews and export. Off-screen animated objects compute shape only | 1 |
| Caching | Per-object stage versions; a picture cache capped at 256 MB; no LRU for node results | 1 |
| Staying responsive | Latest request wins; stale answers dropped; long jobs check in every 8 ms; draft while dragging, sharp 150 ms after | 1 |
| Level of detail | Curve smoothness by zoom step; effects at half resolution only while dragging; never fewer copies | 1, 6 |
| Culling and hit testing | One rbush index of objects and whole copy sets, updated only when bounds move | 2, 4 |
| GPU | Pixi on WebGL2, GPU instancing, shaders warmed at idle, ≤ 4 WebGL contexts, no WebGPU yet | 1, 4 |
| Workers | Fixed jobs: settled art, export, one per sketch; encoding off the main thread | 1 |
| Playback and export | Skip late frames by default ("Play every frame" option); frame cache for scrubbing; ≤ 2 export frames in flight | 5, 6 |
| Memory | Undo ≤ 500 steps or 64 MB; images decoded at shown size; leak test | 1, 9 |
| Measuring | Reference documents S, M, L; Playwright perf tests fail on a breach or a regression over 20%; per-object compute times in the app | 0, 7 |

### 3.2 Interface (AC)

What the research found in today's app:
- dragging a number re-renders the whole editor on every pixel;
- undo keeps full copies;
- the layer list draws every row;
- the first download is 523 KB gzip.

| Topic | The method | Phase |
|---|---|---|
| React work | Panels subscribe to their own slice (`use-sync-external-store`); ≤ 1 dispatch per frame; per-frame values written straight to the screen | 1 |
| Long lists | Layer tree virtualised (@tanstack/react-virtual); timeline lanes on one canvas | 3, 5 |
| Node graph | React Flow, collapsed groups, plain boxes below 0.4 zoom, only on-screen nodes above 300 | 7 |
| Inspector | Closed sections unmount; `content-visibility: auto`; scrub through refs | 2 |
| Startup | Heavy panels load when opened, prefetch at idle; first-load JS ≤ 250 KB gzip | 0 |
| Main thread | Heavy work in workers; `yieldToMain` in long loops; no task over 50 ms | 1 |
| Saving | Worker-side autosave and load; assets as separate files; fflate only for zips | 1, 6 |
| Memory | Every resource has an owner that frees it; heap-growth test | 0, 9 |

### 3.3 Speed budgets

Measured in Chromium on your machine. The interface rows are also tested at 4× CPU slow-down.

| Interaction | Budget |
|---|---|
| Main-thread work per frame during any drag, pan or zoom | ≤ 8 ms |
| Dragged object follows the pointer | 1 frame |
| Any single task | ≤ 50 ms |
| Hover hit test | ≤ 1 ms |
| Selecting a layer (all views update) | ≤ 100 ms |
| Scrubbing a number or slider | 60 fps |
| Typing in the code editor | ≤ 16 ms per key |
| Slider on a modifier | draft ≤ 50 ms, sharp ≤ 250 ms after release |
| Sharp again after zooming | starts at 150 ms, done ≤ 400 ms |
| Undo / redo | ≤ 100 ms to the settled picture |
| Playback | 60 fps with 5,000 animated copies (Phase 4); 100,000 GPU copies (Phase 5) |
| Layer tree with 10,000 rows | 60 fps scrolling, ≤ 60 rows in the page |
| Node graph | 1,500 nodes open in ≤ 300 ms; panning 1,000 nodes ≥ 50 fps |
| Opening a panel (after first load) | ≤ 150 ms |
| Cold start to first edit | ≤ 1.5 s; first-load JS ≤ 332 KB gzip in Phase 0 (agreed 2026-12-14: 302 KB measured after a lazy Pixi, + 10%), back toward 250 KB in Phase 1 (`perf/bundle-budget.json`) |
| Open a project | ≤ 1 s to the first picture |
| Autosave | ≤ 5 ms of main-thread time |
| PNG export 4K | ≤ 3 s |
| Video export 1080p60 | at least real time; no long tasks during export |
| Memory | picture cache ≤ 256 MB; heap growth ≤ 10% after 10 open/close cycles; ≤ 4 WebGL contexts |

### 3.4 When to show what (AD)

The principle: **show what you are working on, and never hide anything you changed.**

| Topic | The method | Phase |
|---|---|---|
| Settings | Two levels only: up to 5 core rows per section, then one More fold. Changed or driven values always visible. "Changed only" filter and search | 1, 2, 4 |
| Context | The inspector follows the selection (Figma); a next-step bar under the selection with ≤ 4 actions (Photoshop) | 2, 4 |
| Panels | Toolbar, layers, canvas, inspector. The bottom panel (Timeline, Nodes, Code) opens itself the first time it is needed (first key, "Open Nodes", a code error). Ctrl+\ is focus mode. No workspaces yet | 0, 5, 7 |
| Node graph | Scoped to the selection; objects as closed frames; dagre auto layout; unused sockets hidden; 3 zoom detail levels; no minimap | 7 |
| Code view | One file; the selected object's block unfolded, others folded to one line | 7 |
| Timeline | Only animated values; selected object expanded; curve editor on demand | 5 |
| Finding things | Command search (Ctrl+K / F3) as the safety net; tooltips with shortcuts; "See an example"; an empty canvas that says what to do; no tour | 1, 2, 4, 5 |
| Defaults | Start blank; anything you add looks good in its first frame; presets behind "Start from an example" | 0, 2, 4 |
| Cost | Quiet until it matters: time badge only over 8 ms; warning at 20,000 copies with Draft; errors where they happen | 1, 4, 7 |
| Naming | One plain word per idea, verb-first commands, one glossary | All |

**Complexity checks in every phase's break-ui pass:**
- with nothing selected, at most 4 screen regions show: toolbar, layers, canvas, inspector;
- no inspector section shows more than 5 rows plus More, unless rows were changed.

AD's "Default screen by phase" table shows what you see on screen at the end of each phase.

---


## 4. The phases

### How every phase is run

1. **Plan the phase** in detail: the files, the steps and the tests.
2. **Build it** in small steps.
3. **Test it:**
   - unit and browser tests (`npm test` runs vitest and is part of `npm run check`);
   - the phase's "done when" rules: S1–S12 for drawing (16 §1), V1–V12 for the canvas (X §4), and per-tool lists (16 §3.x);
   - a pixel test that **preview equals export** for PNG, video, GIF, SVG and the web page, run on SwiftShader, and failing if skipped;
   - a test that every old project still opens and renders the same;
   - **the speed budgets in §3.3** for everything the phase touches (Playwright perf tests; fail on a budget breach or a regression over 20%);
   - **the complexity checks in §3.4.**
4. **Break-ui stress pass:**
   - huge counts, empty documents, very long names;
   - tiny and huge zoom, a 1×1 and a 16384×16384 artboard;
   - 50 layers, a layer 100,000 px off the artboard;
   - DPR 3, and a panel squeezed to 320×200.
5. **Your hands-on sign-off.**
6. **One commit,** authored by Vishesh Kathuria only.

A phase never starts before the previous one is signed off.

---

### Phase 0: Quick wins (about 1–2 weeks)
**Goal.** Make the current app noticeably better straight away, and put in the testing base every later phase relies on.

**Builds:**
- **Test harness:**
  - vitest (+ browser mode), Playwright with pixelmatch, and fast-check;
  - `npm test` added to `npm run check`;
  - every existing export gets its first test.
- **Canvas (X §3.7 quick wins):**
  - pan and zoom with d3-zoom, around the cursor, from 1% to 6,400% with preset levels;
  - Ctrl+= / Ctrl+− and Z+click zoom;
  - Shift+0 for 100%, Shift+1 to fit the artboard, Shift+2 to fit the selection;
  - Space: tap to play, hold to pan (D6);
  - the canvas backing store matches the screen's pixel density, and follows DPR changes;
  - mipmaps, so zoomed-out patterns don't shimmer;
  - nearest-neighbour pixels above 400%;
  - a checkerboard behind transparency;
  - the zoom badge opens a **View menu**: checkerboard, canvas ground (dark, grey, light), clip or dim outside the artboard, HUD;
  - the error banner floats over the canvas, so the artboard never jumps;
  - the artboard label moves outside the edge, and size presets move from the toolbar to the artboard inspector (adding 4:5, A4, A3, Banner and Custom);
  - **Present mode** (F, fullscreen; R for a new seed) and Ctrl+\ to hide the panels;
  - **snapshot compare** (Shift+F5 to take one, hold F5 to show it, split wipe);
  - a **HUD** (Alt+H): fps, slowest layer in ms, density, cursor position, RGBA under the cursor.
- **Presets (17 §2.5, R §6.2):**
  - a palette setting on the kept presets: chromotome, Sanzo Wada, riso inks and a "Generate" tab (OKLCH schemes), with shuffle;
  - a seed dice button;
  - Boids and Flow field made exactly repeatable;
  - margins and 2 px lines;
  - complete first frames;
  - **merge:** Flow field into Flow lines, Voronoi drift into Voronoi cells, Sketchy shapes into Pencil study, and Colour bands + Waves into Joy-division lines;
  - **drop:** Orbits, Dashed rings, OKLCH rings;
  - library demos (Swarm and others) move to a "Library examples" shelf;
  - a picker grouped by look, with thumbnails cached in idb-keyval;
  - **the first 10 of the 30 presets**, rebuilt as improved sketches (17 §2.4 "Now"): Flow lines, Contour map, L-system plants, Recursive grid, Voronoi stained glass, Pencil study, Offset rings, Life & friends, Attractor dust, Joy-division lines.
- **Fixes:**
  - one colour palette for all GIF frames (no more flicker);
  - DESIGN.md §10 is now Base UI (done); Tweakpane also comes off the wrapped-libraries list.

- **Speed and complexity (§3):**
  - the perf harness: `perf.ts`, reference documents S, M and L, Playwright tests reading long frames (LoAF), Event Timing and heap use; a leak test; rollup-plugin-visualizer;
  - a WebGL context counter, and cache and context lines in the HUD;
  - heavy panels (CodeMirror, node graph, export) load only when opened, then prefetch at idle; Inter italic loads on demand; first-load JS checked at ≤ 250 KB gzip;
  - the bottom panel stays closed; Ctrl+\ is focus mode.

**Uses:** d3-zoom, Pixi, vitest, @playwright/test, pixelmatch, fast-check, idb-keyval, vendored chromotome, Wada and riso data.

**You can then:**
- zoom and move around your work;
- present it fullscreen;
- compare two versions;
- use 10 new presets and the improved old ones, with palettes and a dice button;
- export flicker-free GIFs.

**Done when:**
- canvas rules V1, V2, V6, V7, V8, V9 and V12 pass;
- every existing export has a passing test;
- presets have a palette, a seed button, margins, complete first frames and exact repeats (the full R §3 preset rules apply from presets wave 1).

---

### Phase 1: Foundations
**Goal.** The new heart of the app: one document that every view shares. Nothing new to draw yet.

**Builds:**
- **Document v2:**
  - objects, Params (one main controller + up to 3 extras), references and tracks;
  - **Param metadata** in Godot's style (D5): unit (length, angle, count), range plus a soft range (typing can go past it), step, exponential, groups, "vary per copy", a description;
  - **the style stack's shape** (`items[]`, fill rule) is in the first schema, so old `{fill, stroke, width}` never needs migrating again;
  - **undo:** Immer patches (`enablePatches()`, applied only from our own reducers, never from files); one undo step per gesture, merged the Godot way;
  - **schema:** zod, with automatic upgrade of old projects;
  - **saving:** open and save with browser-fs-access, with fallbacks.
- **Evaluator worker:**
  - our node engine extended to Params, controllers and references, with version-based caching only (a global version counter; no bump when a value is unchanged);
  - the copy-number context;
  - comlink with one batched call per frame, geometry sent as transfers;
  - the sketch-host protocol stays as it is, with no SharedArrayBuffer;
  - **style compile step (skeleton):** turns dashes, variable width and gradients along strokes into plain filled outlines, so preview equals export by construction (17 §3);
  - **noise:** our noise swapped for FastNoiseLite, plus simplex-noise for 4D looping noise;
  - **a test flag** that shuffles element order, to catch order-dependent code (Blender's idea).
- **Shapes and geometry:**
  - **Path model:** permanent point ids; point modes corner, smooth, symmetric and auto; handles stored relative to their point;
  - **geometry kernel:**
    - Paper.js 1.0.0-rc.1, pinned exactly, tested against 0.12.18;
    - clipper2-ts, replacing clipper-lib only after its tests pass;
    - bezier-js, adaptive-bezier-curve, rbush;
  - **a small awkward-shapes test collection** run with fast-check, kept small per 16 §8.
- **Display:**
  - three layers: settled art drawn in the worker; the object being dragged drawn live with Pixi `SmoothGraphics` and taken out of the settled art (no double draw); handles and guides on top;
  - settled art draws only the visible area, in one piece;
  - the overlay is a pixel-snapped Pixi container, replacing the SVG handles;
  - **crisp replay:** 150 ms after zooming stops (while paused), layers redraw sharp at density up to 4 (16 MP cap) on a cold worker;
  - a Draft quality setting (density 0.5).
- **Input:**
  - pointer capture, coalesced events;
  - gestures re-applied from their starting state every frame (D8);
  - tinykeys shortcuts;
  - the cmdk command search (Ctrl+K and F3).

- **Speed (§3.1–3.2):**
  - **compute only what is needed:** objects that are drawn and on screen, what they reference, open previews and export; off-screen animated objects compute their shape but skip style, drawing and effects;
  - each object's stages (shape, modifiers, style) carry their own version, so a style change never recomputes the shape;
  - **latest wins:** one evaluation request at a time, each with a generation id; stale answers are dropped; long jobs check in every 8 ms so a newer request can cancel them;
  - **draft then sharp:** a quick draft while dragging, the sharp version 150 ms after you stop;
  - curve smoothness follows zoom in steps, so small zoom changes don't redraw everything;
  - a **picture cache** capped at 256 MB (settable 128 MB–1 GB), dropping the least recently used picture first;
  - **workers with fixed jobs:** one evaluates and draws settled art, one exports (video and GIF encoding move off the main thread, fixing `encode.ts`), one per sketch layer; at most 4 WebGL contexts;
  - the evaluator reports each object's compute time;
  - **interface:** panels subscribe to the slice of the document they show (`use-sync-external-store`); at most one dispatch per frame; values that change every frame are written straight to the screen, not through React; `yieldToMain` in long loops;
  - **undo and saving:** undo capped at 500 steps or 64 MB; autosave and load run in the worker; images and assets stored as separate files, never inside the JSON;
  - Param metadata marks which rows are core and which go under More (§3.4).

**Uses:** immer, zod, comlink, browser-fs-access, paper, clipper2-ts, bezier-js, adaptive-bezier-curve, rbush, earcut, fastnoise-lite, simplex-noise, tinykeys, cmdk.

**You can then:**
- open every old project unchanged;
- save and open files properly;
- see sharp art at any zoom;
- search commands.

**Done when:**
- every saved project renders pixel-identical to before;
- a test shape is sharp from 1% to 6,400%;
- canvas rules V3, V4 and V5 pass;
- undo is one step per gesture;
- the awkward-shapes and order-shuffle tests pass.

---

### Phase 2: Select and basic shapes
**Goal.** Precise layout as good as Figma.

**Builds:**
- **Tools:** Select, Rectangle, Ellipse, Polygon/Star, Hand (H) and Zoom (Z).
- **Live shapes:**
  - settings with canvas handles;
  - a radius and a corner kind (round, inverted, chamfer) for each corner;
  - resizing a basic shape changes its settings, resizing a path moves its points, and stroke width never scales by accident.
- **Selecting:**
  - **hit testing (16 §2.5):** rbush narrows the search; filled shapes hit inside, unfilled ones within 4.5 screen px; the smallest overlapping unfilled shape wins; a group selects whole, double-click goes in; sketch layers hit on non-transparent pixels;
  - hover outline and click-to-select;
  - marquee by drag direction (Graphite);
  - rotate from zones just outside the corners;
  - the selection is drawn 1 px inside when it matches the artboard;
  - an Individual Origins pivot option (Blender).
- **Precision:**
  - **snapping:** Graphite's feel (catch at 8 px, let go at 12, ignore fast moves; confirm these numbers against Graphite's `consts.rs` when porting, which now says 5) with Excalidraw's targets and guides; off when resizing a rotated selection;
  - rulers and draggable guides (Graphite port);
  - pixel grid, layout grid and safe areas in the View menu;
  - nudge, typed numbers and maths, align and distribute, distance labels.
- **Style stack (basic):**
  - solid, linear and radial paints; several fills and strokes;
  - on/off and opacity per item; fill rule (even-odd, non-zero);
  - caps, joins, miter limit, dashes;
  - 12 blend modes; palette picker.
- **Inspector on Base UI:**
  - NumberField scrub (infinite drag), sliders, react-colorful;
  - a gradient stop bar (Base UI multi-thumb slider + react-colorful + culori);
  - an XY pad and an angle dial (our own, small).
- **History:**
  - **Adjust last action** (F9, D7);
  - an Undo History panel.
- **Export:** SVG export of drawn shapes with our document writer. Live shapes, point modes and ids are stored as `data-gac-*`, and the document JSON goes in `<metadata>`, so our own SVGs re-import exactly.
- **Start screen:** the app opens on an empty artboard, and presets move to "Start from an example".

- **Speed and complexity:**
  - rbush also decides what is on screen (culling), updated only when an object's bounds move; Pixi render groups for the camera and the overlay;
  - the inspector follows the selection; with nothing selected it shows the artboard;
  - inspector sections hold up to 5 core rows, then one More fold; closed sections unmount; `content-visibility: auto`; scrubbing writes through refs;
  - changed or driven values are never folded away; a "Changed only" filter and a search field;
  - the empty artboard shows one hint line and "Start from an example"; tooltips show the shortcut.

**Uses:** Base UI, react-colorful, culori, rbush, the Graphite and Excalidraw ports.

**You can then:** draw, arrange and style a precise poster, and export it as SVG.

**Done when:**
- S1–S12 and the 16 §3 lists pass for these tools;
- laying out a poster feels as fast as Figma (your check).

---

### Phase 3: Pen and point editing
**Goal.** Draw any outline by hand.

**Builds:**
- **Pen tool (Graphite port):**
  - click for a sharp point, drag for a smooth one;
  - Shift for angles, Alt to break a handle, Space to move the point, Tab to swap;
  - move the adjacent handle; close on press; double-click cycles the point type;
  - per-segment undo while drawing.
- **Edit points:**
  - add a point without changing the shape;
  - **delete a point and keep the shape** (Penpot port, in its own file, plus Paper fit);
  - join, merge, separate, cut, reverse;
  - smooth, corner, symmetric and **auto** points (auto becomes smooth when you drag a handle; Blender's handle-conversion rules);
  - Ctrl+drag to bend a segment;
  - point editing inside rotated groups;
  - box and lasso point selection, grow and shrink the selection;
  - point snapping.
- **Proportional editing (Blender, D4):** move many points with a soft falloff (8 falloff shapes, wheel sets the radius, "connected only" option). This builds the one shared falloff used later by modifiers and controllers.
- **Optional per-point values** on paths: width, opacity, colour and time.
- **SVG import v1 (paste, drop and open):**
  - svgpath plus our DOM walker;
  - sanitised: scripts, event attributes and external links removed;
  - rect and ellipse become live shapes;
  - `<use>` expanded within a budget; a 16 MB cap; huge files imported in batches;
  - the whole import is one undo step;
  - clipPath becomes a clip, mask becomes a layer mask;
  - filters, patterns and foreignObject become an image; text becomes an image until Phase 8;
  - non-scaling stroke, linearRGB gradients and `data-*` attributes kept;
  - a short import report;
  - clipboard support checked (Firefox; Chrome 147 fallback).
- **Copy and paste of our own shapes** through a custom clipboard format.

- **Speed and complexity:**
  - the layer tree draws only visible rows (@tanstack/react-virtual), ≤ 60 rows in the page even with 10,000 layers;
  - the falloff ring shows only while editing points.

**Uses:** the Graphite and Penpot ports, Paper.js, svgpath.

**You can then:**
- draw any logo, letter or leaf;
- reshape many points softly;
- paste or drop SVGs from Figma and other apps as editable shapes.

**Done when:**
- deleting a just-added point gives back the exact original curve;
- every pen gesture lands where it was shown;
- the SVG test collection imports correctly;
- our own exported SVGs re-import exactly.

---

### Phase 4: Modifiers
**Goal.** The first generative payoff: one thing becomes many.

**Builds:**
- **Pipelines:**
  - modifier chips on layer rows, stacked sections in the inspector;
  - every modifier has an **Affect** section: limit it to part of the art with the shared falloff, and a curve along the stroke (Blender influence, D4).
- **Core modifiers (17 §1.2):**
  - Transform repeat, Mirror;
  - Trim path (draw-on), Round corners;
  - Twist, Wave, Jitter;
  - Clip to shape, Blend steps;
  - Spiral;
  - Dash and Variable width as modifiers;
  - our existing nodes, re-packaged as modifiers.
- **Phase 4 wave (17 §1.3):**
  - Scatter inside or on an outline (Unreal PCG density idea with our Poisson sampler);
  - phyllotaxis, circle packing;
  - Voronoi and relax (d3-delaunay), contours (d3-contour);
  - smoothing styles: Catmull-Rom, B-spline, Hobby;
  - domain-warp and cellular noise (FastNoiseLite);
  - Build (draw-on at natural drawing speed), Time offset per copy, Multiple strokes (Blender Grease Pencil).
- **Repeat along a path:** even spacing from Godot's Curve2D baking (port).
- **Copies on the GPU (D3, W):**
  - instancing in Pixi;
  - copies keep a stable id, falling back to their index;
  - Repeat and Scatter output point sets with density and attributes;
  - the instance buffer is allocated once and doubles when it grows;
  - copies become real shapes only when a modifier truly needs that.
- **One cached shader per feature set:** Params are uniforms, so dragging never recompiles.
- **Exposed Params:** a preset's or generator's 3–6 top-level sliders, linked to the inner values.
- **Add menus built from asset catalogs** (Blender idea); user presets sit beside the built-in ones.
- **Variations grid:** 3×3 seeds through the export renderer.
- **Presets:**
  - presets wave 1 (R §6), now meeting all 12 preset rules (R §3);
  - one "See an example" for each modifier.

- **Speed and complexity:**
  - GPU instancing through Pixi's instanced Mesh; shaders warmed up at idle;
  - a per-modifier "Viewport off" switch (Blender);
  - each copy set is one entry in the index, never one per copy; level of detail never reduces the number of copies;
  - a **next-step bar** under the selection with at most 4 actions (Repeat · Drive · Style · Boolean);
  - a time badge on a layer row only when the object costs over 8 ms; a warning at 20,000 copies with Draft one click away;
  - the Affect section starts collapsed.

**Uses:** ports of thi.ng, vpype, Godot Curve2D and canvas-sketch-util; fastnoise-lite, d3-shape, d3-contour, d3-delaunay, roughjs, polylabel, concaveman.

**You can then:** draw a shape, then make a grid, ring, spiral, scatter or Voronoi of it, applied to all of it or just part.

**Done when:**
- 5,000 animated copies hold 60 fps;
- every modifier passes its tests and the preview-equals-export check;
- canvas rules V10 and V11 pass.

---

### Phase 5: Controllers
**Goal.** Make anything move and vary without code.

**Builds:**
- **Right-click any value → "Drive with…":**
  - Random per copy, Gradient across copies, Stagger;
  - Oscillate, Ramp, Bounce;
  - **Noise**, as a main controller as well as an extra; looping noise uses 4D simplex noise on a circle, so loops are seamless;
  - Falloff (the same shared falloff);
  - **Link**, with a mapping curve and a fallback value;
  - **Formula** (acorn whitelist):
    - only `t`, `frame`, `i`, `n`, `seed`, `value`, declared Params and whitelisted functions are allowed;
    - errors show at their position;
    - fast-check fuzzing proves formulas never reach `globalThis`;
  - **Code**: a small function of `value`, `t` and the copy number.
- **Extras on top of the main controller (D1):** Noise, Loop, Steps, Limit.
- **Controllers on GPU copies:** simple per-copy controllers (Oscillate, Noise, Random, Gradient, Stagger) compile to GPU code, with no per-frame work on the processor.
- **Canvas handles** still work on values driven by Link or a simple Formula.
- **Motion:**
  - easing curves (d3-ease, bezier-easing);
  - spring and decay (popmotion port);
  - colour over time with d3-interpolate and d3-scale-chromatic.
- **Shapes over time (D2):**
  - target shapes as 0–1 sliders;
  - shapes with matching structure morph by resampling to equal point counts and blending;
  - flubber loads only for unrelated shapes.
- **Timeline:**
  - markers and a curve editor (our own; Blender Graph Editor usability);
  - a signal track that fires bursts, re-seeds and palette switches;
  - cycle-aware keying.
- **Shared assets:** Palette, Gradient and Curve assets that many objects use.
- **Variations grid gains Mutate:** each unlocked value is jittered ±10%, seeded.
- **Presets:** presets wave 2, and one "See an example" for each controller.

- **Speed and complexity:**
  - playback skips late frames by default, with a "Play every frame" option;
  - a frame cache for scrubbing, shown as a band on the timeline;
  - timeline key lanes drawn on one canvas, with no React work during scrub or playback;
  - the **timeline opens itself at the first key**, shows only animated values with the selected object expanded, and opens the curve editor on demand;
  - 100,000 GPU copies with GPU controllers hold 60 fps.

**Uses:** d3-ease, bezier-easing, d3-interpolate, d3-scale-chromatic, simplex-noise, flubber, acorn, the popmotion port.

**You can then:** build the "breathing grid" with no code: keyframes plus a little noise on one value, with perfect loops.

**Done when:**
- every controller and extra works on every kind of value, including GPU copies;
- loops repeat exactly;
- the formula fuzz tests pass.

---

### Phase 6: Pencil, shape operations, full style and effects
**Goal.** Hand sketching, complex shapes and finished looks.

**Builds:**
- **Pencil:**
  - lazy-brush stabiliser;
  - split at corners sharper than 60° before fitting, then Paper fit with zoom-aware smoothing;
  - **upgrade if the curves are not clean enough:** port Blender's curve_fit_nd fitter (BSD-3, in Blender since 2016), which smooths while keeping sharp corners;
  - smoothing while you draw, so nothing jumps on release;
  - ending near the start closes the shape (zoom-aware);
  - a tap makes a dot;
  - Shift for straight runs;
  - drawing over a selected path redraws that section (storytold idea);
  - a Smoothness slider; Adjust last action re-fits the last stroke (error, corner angle);
  - **pressure:** pen pressure becomes width, through a pressure curve; width by angle; per-stroke or per-point randomness.
- **Shape operations:**
  - Union, Subtract, Intersect and Exclude as **live** modifiers;
  - Outline stroke, Offset, Flatten;
  - **every boolean result is checked** (finite numbers, sensible area against Clipper2): if Paper fails, Clipper2 runs on flattened curves with a refit, and the result is marked "approximated";
  - Paper 0.12.18 is kept as the rollback; re-check at Paper 1.0 final.
- **Full style:**
  - each style item can be offset, softened, and clipped inside or outside the shape (this gives shadows and glows);
  - image and generated paints: a file, noise, a pattern, or any generator or p5 sketch as a fill;
  - conic gradients, OKLab gradient stops, repeat and reflect spread, paint across or along a stroke;
  - stroke alignment (inside, centre, outside) and dashes aligned to corners, stored;
  - variable width (d3-shape + Godot LineBuilder) with width-profile presets;
  - a stamp stroke mode: dots or squares along a stroke, with placement and randomness;
  - "Pattern along path";
  - all 17 blend modes (the `hue` blend as a small filter of our own; Pixi-only modes are not offered);
  - a list of masks per layer, each invertible;
  - style presets (neon, riso, ink, glass) saved in unit-box space so they fit any shape.
- **Phase 6 wave modifiers:** Offset along normal, Pucker/Bloat, Zig-zag.
- **Effects:**
  - pixi-filters + 2 small shaders of our own (Morphology, Warp extras), the same code in preview and export;
  - **determinism rules (17 §4, Z §1):**
    - never `ctx.filter` (Safari workers lack it);
    - both hosts force WebGL;
    - effects run only in the settled-art and export workers (WebGL context limit);
    - every noise or grain filter gets its seed from (document, object, copy, frame);
    - blur quality is fixed per effect, never tied to zoom;
    - radii are in document units × render scale;
    - effects on a Repeat apply to the group, not to each copy;
    - pixi-filters' Glitch is rebuilt from Displacement + RGB split, because it uses the DOM and Math.random;
  - **SVG export:** a real `<filter>` (with `color-interpolation-filters: sRGB`) only when every step is exact, otherwise that one object becomes an `<image>`;
  - **SVG import:** blur and drop-shadow filter chains map to our effects, and masks become layer masks;
  - the 30 look recipes as presets: neon, grain, riso (with riso-colors), bloom, halftone and others.
- **Plotter tools (vpype ports):** line sort, merge, dedupe, reloop, hidden-line removal (occult), squiggles, hatching (by brightness once images arrive in Phase 9).
- **Exports:**
  - PNG with the seed and settings stored inside (JSON in `tEXt`, non-ASCII escaped);
  - drop a PNG to restore its seed and settings;
  - zip with fflate, for PNG sequences when the folder picker is unavailable, and for project bundles.

- **Speed and complexity:**
  - effects drop to half resolution only while you are dragging (Draft), sharp when you stop;
  - the pencil uses coalesced and predicted pointer events;
  - export keeps at most 2 frames in flight;
  - the Style section shows fill, stroke and width first, with offset, soften and masks under More; the pressure curve is under More.

**Uses:** pixi-filters, lazy-brush, Paper.js, clipper2-ts, d3-shape, riso-colors, png-chunks, fflate; the vpype, hatched, occult, deduplicate and Godot ports; curve_fit_nd if needed.

**You can then:**
- sketch by hand and get clean curves with sharp corners;
- build complex shapes from simple ones;
- add glow, grain and print looks;
- export plotter-ready lines.

**Done when:**
- pencil strokes become few clean points;
- every look matches across preview and every export;
- the boolean test collection passes.

---

### Phase 7: References, the node graph and code
**Goal.** Everything connected: one drawing drives another, and the whole artwork appears as nodes and as code.

**Builds:**
- **References:**
  - Along path, Boolean with, Scatter onto;
  - "used by" marks;
  - a hidden source still feeds others; in the layers panel the eye means "drawn" and the check means "computed";
  - drag a layer row onto a modifier's input to fill it;
  - connecting a cycle is refused.
- **The whole-document node graph (xyflow + Blender usability):**
  - drag a wire into empty space to search, drop a node on a wire, swap a node's type;
  - mute links, hide unused sockets;
  - socket inspection, node warnings, a timings overlay, viewer slots, an Overlays menu;
  - **node anatomy (15 §13):** each row has an editor, a controller mark and an input port; nodes can expose value outputs (count, bounds, length) for links;
  - a "preview this node" flag, separate from what is being edited, with the canvas showing when it is on;
  - **shared selection:** node, canvas, layer row and inspector highlight together.
- **Apply once:** run a modifier one time as a command, with Adjust last action.
- **Packaged generators:** exposed Params promoted on generators and presets (like Houdini assets).
- **Linked style presets:** edit one, and every user of it updates.
- **Code:**
  - code modifiers and generators, with View code and Fork;
  - **the live code view** of the whole artwork (acorn + astring), read-only, with "Convert to code";
  - p5 sketches can read drawn shapes (`inputs.path`).
- **Generators:** physics relax and packing (d3-force, d3-hierarchy).
- **Presets:** presets wave 3.

- **Speed and complexity:**
  - the node graph opens **scoped to the selection** and its direct links, with Whole document as a toggle;
  - each object is a closed frame you open (Tab); automatic layout with **dagre** (Tidy, L); unused sockets hidden; no minimap;
  - three zoom detail levels: plain boxes below 0.4 zoom; only on-screen nodes are drawn above 300 nodes (`onlyRenderVisibleElements`); groups collapsed by default;
  - the code view unfolds the selected object's block and folds every other object to one line;
  - the timings overlay shows each node's and object's compute time;
  - a React Compiler re-check.

**Uses:** @xyflow/react, astring, d3-force, d3-hierarchy.

**You can then:** build the flower-hill example end to end; bending the hill moves every flower.

**Done when:**
- an edit in any view updates all views;
- the code view always matches the artwork.

---

### Phase 8: Text and particles
**Goal.** Type as shapes, and particle systems.

**Builds:**
- **Text tool:**
  - click for a box that grows, drag for a fixed-width box that wraps;
  - HarfBuzz shaping + linebreak, with troika's line layout (port);
  - HarfBuzz loads only when Text is first used;
  - letter spacing is added per cluster, never inside a ligature;
  - variable-font axes as Param sliders;
  - **fonts:** Inter as the default; built-in Fontsource fonts (TTF, with `OFL.txt`); local fonts in Chromium with drag-and-drop as the fallback; user WOFF2 files unpacked with wawoff2;
  - text on a path: 5 modes, with curvature-corrected spacing (Godot Curve2D);
  - letters become shapes for every modifier.
- **Particles (Godot's model on Pixi):**
  - three chip stacks: Born, Each frame, Draw;
  - emit from any shape or text;
  - fixed capacity;
  - one settings set, with a CPU twin in the worker for export;
  - a fixed time step from frame 0, with checkpoints, so particles scrub exactly;
  - shaders cached per feature set.
- **Presets:** text and particle presets.

- **Speed and complexity:** fonts and HarfBuzz load on first Text use; each particle chip stack shows up to 5 core rows plus More.

**Uses:** harfbuzzjs, linebreak, wawoff2, the troika port, Fontsource, the Godot particles port.

**You can then:** type FLOW, send particles off the letters, change it to FLUX, and watch everything re-form.

**Done when:**
- typing feels like a normal text box;
- particles scrub and export exactly.

---

### Phase 9: Copies and finishing
**Goal.** Hand-tuning generated work, plus the remaining power features.

**Builds:**
- **Copies:**
  - select a single copy;
  - per-copy overrides that work like Unity prefabs: a mark on each overridden value, Revert, Apply to source;
  - Bake to shapes.
- **Images:**
  - image objects with pica resizing;
  - EXIF orientation from `createImageBitmap`, confirmed with a rotated-JPEG test;
  - image stippling (our sampler + d3-delaunay);
  - hatching by brightness.
- **Power tools:**
  - Shape builder and region fill (gap closing, drag to merge), using path-bool faces after a maturity re-check;
  - G/R/S typed transforms;
  - snap base (B) and added snap points (A);
  - Quick Favourites (Q).
- **Effects:**
  - Feedback (trails), backdrop blur;
  - Convolve extras (5×5, median, Kuwahara);
  - Lighting.
- **Motion:** save motion as a preset; an audio track.
- **Later modifiers (storytold ideas):** Envelope warp, Scribble fill, Vector halftone, Intertwine.
- **Import:**
  - PDF (pdfjs-dist), Lottie;
  - image tracing (vtracer; compare with craft-trace's ideas: sub-pixel edges, shared curves).
- **GPU simulation presets:** reaction-diffusion, physarum.

- **Speed:** images are decoded at the size shown; the leak test covers images, ImageBitmaps and object URLs.

**Uses:** pica, pdfjs-dist, vtracer (wasm), path-bool.

**You can then:** take any generated piece and hand-adjust any single copy, trace images, and import PDFs.

**Done when:**
- overrides survive edits to the source;
- baked shapes match the live result exactly.

---

## 5. Deferred and cut

**Cut (16 §8):**
- **Collaboration work:** ops are kept for undo and the evaluator only.
- **The PathKit + Clipper + fuzz-corpus safety chain:** start with Paper and a small awkward-shapes set; PathKit only if real failures appear.
- **Engine extras:** LRU cache, signature hashing, runtime graph expansion, fields, list lifting, simulation zones. Version-based caching only.
- **Building 200+ modifiers:** the core list plus waves, then only what artwork needs.
- **Two-way editing of generated code:** the code view stays read-only, plus "Convert to code".

**Not planned (X §3.7):** minimap, multiple artboards, canvas rotation, pan inertia.

**Only if measured slow:** tiled settled-art rendering (horizontal bands, above 16 MP), and flatbush or kdbush (when an index update takes over 2 ms).

**Stays cut, re-checked (AB §2):** the LRU cache of node results. Trigger: if undoing an expensive node takes over 100 ms, add a 2-entry previous-result slot. The byte-capped picture cache in §3 is a different thing, and is required.

**Not now:** WebGPU (WebGL2 everywhere for now); workspaces (Draw / Animate / Nodes / Code layouts); an onboarding tour; React Compiler (re-checked in Phase 7).

**Later, when artwork needs them:**
- **More modifiers and simulations:**
  - the remaining modifiers in the catalogue (P);
  - growth simulations and boids (thi.ng ideas).
- **Text:**
  - justified paragraphs (our own Knuth-Plass);
  - right-to-left text (bidi-js).
- **Import:** AI files.
- **Code:**
  - highlighting the code behind a selected thing (Strudel/Hydra idea);
  - magic-string literal patching of user code.
- **Snapping:** Graphite "awake" snap targets.
- **Presets:** the 120+ further preset ideas and Genuary themes in R.
- **Libraries:**
  - @dnd-kit, if the layer tree is reworked;
  - pure-rand, if more distributions are needed;
  - perfect-freehand, for a pressure brush.
- **Tests:** resvg-wasm SVG golden tests.

**Revisit trigger (Y §1):** if code controllers ever read Params they didn't declare, move the Param layer to alien-signals.

---

## 6. Decisions

| # | Decision | Status | Built in |
|---|---|---|---|
| 1–5 | Repeat is a modifier · the layer tree is the truth · one evaluator worker · behaviours live on Params · the app opens on an empty artboard | Agreed (15 §11) | 1, 2, 4 |
| D1 | One main controller per value + up to 3 extras on top (Noise, Loop, Steps, Limit) | **Approved by you (2026-12-09)** | 1, 5 |
| D2 | Shape keys as 0–1 Params; flubber for unrelated shapes | Recommended (18 §1) | 5 |
| D3 | Copies stay copies, drawn on the GPU; per-copy controllers compiled to GPU code | Recommended | 4, 5 |
| D4 | One falloff everywhere (proportional editing, modifier Affect, Falloff controller) | Recommended | 3, 4, 5 |
| D5 | Godot-style Param hints with soft ranges | Recommended | 1 |
| D6 | Space taps to play, holds to pan | Recommended | 0 |
| D7 | Adjust last action (Blender F9) | Recommended | 2, 6, 7 |
| D8 | Gestures re-apply from their starting state | Recommended | 1 |
| UI | Base UI with our tokens; no panel kits | Decided by you | 0, 2 |
| Reuse | One mature pick per topic | Decided by you | All |

## 7. Where everything is written

| Topic | Document |
|---|---|
| The model and views | [15](15-how-everything-connects.md) |
| Drawing tools, rules S1–S12, per-tool lists, gaps and cuts | [16](16-drawing-tools-and-phases.md) |
| Modifiers, presets, style, effects, SVG | [17](17-modifiers-presets-style.md) |
| Best picks, first audit | [18](18-best-picks-and-reuse-audit.md) |
| Full library register | [notes/AA](notes/AA-library-register.md) |
| Engine, code view, exports, tests | [notes/Y](notes/Y-reuse-core-engine-export.md) |
| Effects, text, interface | [notes/Z](notes/Z-reuse-effects-text-ui.md) |
| Canvas, rules V1–V12 | [notes/X](notes/X-canvas-viewport.md) |
| Speed: rendering and computing | [notes/AB](notes/AB-performance-render-eval.md) |
| Speed: interface | [notes/AC](notes/AC-performance-app-ui.md) |
| Complexity: when to show what, default screen by phase | [notes/AD](notes/AD-complexity-when-to-show.md) |
| Presets | [notes/R](notes/R-presets.md) |
| Style and effects | [notes/S](notes/S-style-effects.md) |
| SVG import | [notes/T](notes/T-svg-import-paste.md) |
| Blender, game engines, storytold | [notes/V](notes/V-blender-vs-plan.md), [W](notes/W-game-engines-unity-godot.md), [U](notes/U-storytold-vs-plan.md) |
