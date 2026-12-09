# 19. Master plan

This is the one plan to build from. It brings together [15](15-how-everything-connects.md), [16](16-drawing-tools-and-phases.md), [17](17-modifiers-presets-style.md) and [18](18-best-picks-and-reuse-audit.md), plus the research notes J–AA. **Where those documents disagree, this one wins.** The detail stays in them, and each section below links to it.

**The rules this plan follows:**
- **Reuse proven work.** One pick per topic. Mature, reusable code beats writing our own. GPL, AGPL and proprietary code are ideas only.
- **Personal tool, single user.** No collaboration features.
- **Design system:** dark and monochrome, Inter only, zero radius, Lucide icons. Interface parts use **Base UI**, styled with our tokens.
- **Commits** are authored by Vishesh Kathuria only, with no co-author lines.
- **Each phase in order:** plan → build → test → break-ui stress pass → your hands-on sign-off → commit.

---

## 1. What we are building (one page)

```
            ┌──────────────────── THE DOCUMENT ────────────────────┐
 Canvas ◄──►│ Objects: Shape · Text · Image · Generator · Sketch · Group │
 Layers ◄──►│   each = source → modifiers → style → transform            │
 Inspector◄►│ Params: every value; ONE driver + up to 3 extras           │
 Nodes  ◄──►│   (fixed | keys | behaviour | link | formula | code)       │
 Code   ◄──►│   then Noise / Loop / Steps / Limit                        │
 Timeline◄─►│ References: objects use objects, never copies              │
            └────────────────────────┬──────────────────────────────┘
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
3. Every value has one driver.
4. Objects refer to each other; they never copy.
5. Code takes shapes and returns shapes, or paints pixels.
6. All views share one document and one selection.

The node graph and the code view are both **generated from** the document. Neither is stored separately (15 §13).

**Two changes since 15:**
- **D1:** a driver can be followed by up to three extras (Noise, Loop, Steps, Limit), so "keys plus a little noise" works. This follows Blender (18 §1).
- **D3:** copies stay copies and are drawn on the GPU, so 5,000 animated copies run at 60 fps (18 §1).

---

## 2. The parts, with their picks

The full library register is in [AA](notes/AA-library-register.md). Licences and maturity are verified there.

| Part | What it is | Built on (reuse) | Our own code | Detail |
|---|---|---|---|---|
| Document | Objects, Params, drivers, references, tracks | **immer** (patches for undo), **zod** (validate and migrate) | The model and its ops | 15 §3–4, Y §2 |
| Evaluator | Computes every object for frame t | **Our node engine** (kept: small, synchronous, deterministic), **comlink** | Extend it to Params, drivers and references | Y §1 |
| Geometry | Paths, booleans, offset, curve maths | **paper@1.0.0-rc.1** (pinned, with a fallback test against 0.12.18), **clipper2-ts**, **bezier-js**, **adaptive-bezier-curve**, **rbush**, **earcut** | Path model with permanent point ids; kernel wrapper | 16 §2, O |
| Canvas | Pan, zoom, rulers, guides, overlays | **d3-zoom** (already installed), Pixi mipmaps and TilingSprite, **Graphite** ruler and pixel-snap code (ported) | The viewport component; variations grid; HUD | X |
| Input | Pointer gestures, keys, commands | Pointer Events, **tinykeys**, **cmdk** | Tool state machines | 16 §2.4 |
| Drawing tools | Select, points, pen, pencil, shapes, text, hand | Ports of **Graphite** (pen, path), **Excalidraw** (snapping), **Penpot** (keep-shape delete); **lazy-brush**; Paper `fit` | Tool glue | 16 §3, M, N |
| Style | Fill and stroke stack, gradients, blend modes | Canvas 2D and Pixi blend modes, **culori**, **d3-shape** (width profiles), **Godot LineBuilder** (ported) | The style compile step | 17 §3, S |
| Effects | 11 building blocks | **pixi-filters** and Pixi core filters, running in both the live layer and the worker | **3 small shaders** (Morphology, Warp extras, Convolve extras) + Lighting later; SVG filter mapping | Z §1 |
| Modifiers and drivers | 15 core + waves | Ports of **thi.ng**, **vpype** (code only), **canvas-sketch-util** helpers, popmotion spring/decay; **fastnoise-lite**, **d3-*** (contour, force, hierarchy, ease, interpolate, scale-chromatic), **bezier-easing**, **flubber**, **roughjs**, **polylabel**, **concaveman** | Thin modifier wrappers | 17 §1, P, Q |
| Formula driver | `t * 30 + i * 10` | **acorn** (already installed) | A ~100-line whitelist compiler (filtrex dropped: not JavaScript, uses `new Function`) | Y §4 |
| Live code view | The document as readable JavaScript | **acorn + astring** | The document → syntax-tree mapping | Y §3 |
| Text | Type tool, text as shapes, text on path | **harfbuzzjs**, **linebreak**, troika-three-text layout (ported), Fontsource fonts (OFL, as TTF), Local Font Access, wawoff2 | Line layout glue | Z §2, §5 |
| Images | Image objects, stipple from images | `createImageBitmap`, **pica** | Image sampler | Z §6 |
| SVG import | Paste, drop or open SVG as editable shapes | **svgpath** + the browser DOM | The DOM walker | T |
| Particles | Particle systems | **Godot** particle model (ported) on Pixi | Pixi runner | W |
| Interface | Menus, popovers, dialogs, sliders, scrub fields | **Base UI** (your choice), **react-colorful** | Gradient bar, XY pad, angle dial, curve editor | Z §3–4 |
| Node editor | The whole document as nodes | **@xyflow/react** (already installed) + Blender UX (drag a wire to search, drop on a wire, swap a node) | Document ↔ graph mapping | V, 15 §13 |
| Exports | PNG, video, GIF, SVG, web page, zip | **mediabunny**, **gifenc** (fix: one palette for all frames), **png-chunks-*** (seed and params stored in the PNG), **fflate** | SVG writer, web-page player (kept) | Y §5 |
| Presets | 30 designed presets + palettes | **chromotome**, Sanzo Wada and riso-colors palettes (vendored data, MIT); Generative Design, Nature of Code and Coding Train code (MIT/Apache) | The preset documents | 17 §2, R |
| Tests | Unit, browser, pixel, property | **vitest** (+ browser mode), **@playwright/test**, **pixelmatch**, **fast-check** | Test suites (the repo has none today) | Y §7 |

**Dependency summary** (AA §5):
- **Add now:** 30 packages.
- **Move to runtime:** culori, simplex-noise and d3-delaunay.
- **Add with their phase:** 5 packages.
- **Remove:** clipper-lib and the unused poisson-disk-sampling.
- **Licence notes:**
  - p5 is LGPL-2.1 and q5 is LGPL-3.0: ship them unmodified as separate files.
  - mediabunny is MPL: any file we patch must be published.
  - The Penpot port lives in its own MPL file.

---

## 3. The phases

### How every phase is run

1. **Plan the phase** in detail: the files, the steps and the tests.
2. **Build it** in small steps.
3. **Test it:**
   - unit tests and browser tests;
   - the "done when" rules for the phase (S1–S12 for drawing, V1–V12 for the canvas);
   - a pixel test that **preview equals export** for PNG, video, GIF, SVG and the web page;
   - a test that every old project still opens and renders the same;
   - a performance trace.
4. **Break-ui stress pass:** worst-case data such as huge counts, tiny and huge zoom, empty documents and very long names.
5. **Your hands-on sign-off.**
6. **One commit,** authored by Vishesh Kathuria only.

A phase is never started before the previous one is signed off.

---

### Phase 0: Quick wins
**Goal.** Make the current app noticeably better within days, and put in the testing base that every later phase relies on.

**Builds:**
- **Test harness:** vitest (with browser mode), Playwright with pixelmatch, and fast-check. Every existing export gets its first test.
- **Canvas fixes:**
  - pan and zoom with d3-zoom, zooming around the cursor;
  - Shift+0 for 100%, Shift+1 to fit the artboard, Shift+2 to fit the selection;
  - Space: tap to play, hold to pan;
  - previews at full screen resolution (sharp on your display);
  - smooth zoomed-out patterns (mipmaps);
  - a checkerboard behind transparency;
  - pin-sharp overlay lines;
  - follows screen-scaling changes.
- **Preset fixes:**
  - a palette setting (chromotome and Sanzo Wada palettes) and a seed dice button on the 9 kept presets;
  - Flow field and Swarm made exactly repeatable;
  - margins and 2 px lines;
  - complete first frames;
  - a picker grouped by look, with thumbnails;
  - library demos moved to a "Library examples" shelf.
- **Bug fix:** one colour palette for all GIF frames (no more flicker).

**Uses:** d3-zoom (already installed), Pixi, vitest, @playwright/test, pixelmatch, fast-check, chromotome and Wada data (vendored).

**You can then:** zoom into your work and move around it, get sharper previews, use nicer presets with palettes and a dice button, and export GIFs without flicker.

**Done when:** canvas rules V1–V12 pass where they apply, every existing export has a passing test, and the 9 presets pass the preset rules (R §3).

---

### Phase 1: Foundations
**Goal.** The new heart of the app: one document that every view will share. Nothing new to draw yet.

**Builds:**
- **Document v2:**
  - objects, Params (one main controller plus up to 3 extras), references and tracks;
  - undo with Immer patches, one undo step per gesture;
  - a zod schema, and automatic upgrade of old projects.
- **Evaluator worker:**
  - our node engine extended to Params, controllers and references;
  - the copy-number context;
  - talks to the app through comlink.
- **Shapes and geometry:**
  - the Path model with permanent point ids;
  - the geometry kernel: Paper.js (pinned exactly, tested against 0.12.18), clipper2-ts replacing clipper-lib, bezier-js, adaptive-bezier-curve, rbush;
  - an awkward-shapes test collection run with fast-check.
- **Display and input:**
  - the three-layer display: settled artwork drawn in the worker, the object being dragged drawn live in Pixi, and handles and guides on top;
  - the input layer: pointer capture, coalesced events, gestures re-applied from their starting state every frame, tinykeys shortcuts and the cmdk command search shell.

**Uses:** immer, zod, comlink, paper, clipper2-ts, bezier-js, adaptive-bezier-curve, rbush, earcut, tinykeys, cmdk.

**You can then:** open every old project unchanged, and search commands with Ctrl+K.

**Done when:**
- every saved project renders pixel-identical to before;
- a test shape is sharp from 1% to 6,400%;
- undo is one step per gesture;
- the awkward-shapes tests pass.

---

### Phase 2: Select and basic shapes
**Goal.** Precise layout as good as Figma.

**Builds:**
- **Tools:** Select, Rectangle, Ellipse, Polygon/Star, Hand/Zoom.
- **Shapes:** live shape settings with canvas handles, including a corner radius for each corner.
- **Precision:**
  - snapping: Graphite feel (catch at 8 px, let go at 12, ignore fast moves) with Excalidraw's targets and guides;
  - rulers and draggable guides (Graphite port);
  - nudge, typed numbers and maths, align and distribute, distance labels.
- **Style stack (basic):** solid, linear and radial paints; several fills and strokes; caps, joins and dashes; opacity; 12 blend modes; a palette picker.
- **Inspector on Base UI:** scrubbable number fields, sliders and react-colorful.
- **Adjust last action** (F9).
- **Start screen:** the app opens on an empty artboard, and presets move to "Start from an example".

**Uses:** Base UI, react-colorful, culori, the Graphite and Excalidraw ports.

**You can then:** draw and arrange a precise poster.

**Done when:** rules S1–S12 pass for these tools, and laying out a poster feels as fast as Figma (your check).

---

### Phase 3: Pen and point editing
**Goal.** Draw any outline by hand.

**Builds:**
- **Pen tool (Graphite port):** click for a sharp point, drag for a smooth one, Shift for angles, Alt to break, Space to move, Tab to swap, close and join.
- **Edit points:**
  - add a point without changing the shape;
  - **delete a point and keep the shape** (the Penpot port, in its own file, plus Paper fit);
  - join, merge, separate, cut and reverse;
  - smooth, corner and symmetric points;
  - point snapping.
- **SVG paste and import v1:** svgpath plus our browser walker, with a short import report.

**Uses:** the Graphite and Penpot ports, Paper.js, svgpath.

**You can then:** draw any logo, letter or leaf, and paste an SVG from Figma ("Copy as SVG") as editable shapes.

**Done when:**
- deleting a just-added point gives back the exact original curve;
- every pen gesture lands where it was shown;
- the SVG test collection imports correctly.

---

### Phase 4: Modifiers
**Goal.** The first generative payoff: one thing becomes many.

**Builds:**
- **Pipelines:** modifier chips on layer rows and stacked sections in the inspector.
- **Core modifiers:**
  - Transform repeat, Mirror;
  - Trim path (draw-on), Round corners;
  - Twist, Wave, Jitter;
  - Clip to shape, Blend steps;
  - Spiral;
  - plus our existing nodes, re-packaged as modifiers.
- **Phase 4 wave:**
  - Scatter inside or on an outline (density model with our Poisson sampler);
  - phyllotaxis, circle packing;
  - smoothing styles;
  - domain-warp noise (FastNoiseLite).
- **Repeat along a path:** even spacing from Godot's Curve2D (port).
- **GPU copies:** copies drawn on the graphics card.
- **Variations grid:** 3×3 seeds side by side.
- **Presets wave 1,** plus one "See an example" for each modifier.

**Uses:** ports of thi.ng, vpype and Godot Curve2D; fastnoise-lite, d3-shape, roughjs, polylabel, concaveman.

**You can then:** draw a shape, then make a grid, a ring, a spiral or a scatter of it.

**Done when:** 5,000 animated copies hold 60 fps, and every modifier passes its tests and preview-equals-export.

---

### Phase 5: Controllers (drivers)
**Goal.** Make anything move and vary without code.

**Builds:**
- **Right-click any value → "Drive with…":**
  - Random per copy, Gradient across copies, Stagger;
  - Oscillate;
  - Falloff (the same falloff idea everywhere);
  - Link to another value;
  - Formula (acorn plus a safe list of operations).
- **Extras on top of the main controller (D1):** Noise, Loop, Steps, Limit.
- **Motion:**
  - easing curves (d3-ease, bezier-easing);
  - spring and decay (popmotion code, ported);
  - shape morphs: target shapes as 0–1 sliders, flubber for unrelated shapes.
- **Timeline:** markers, and a curve editor.
- **Presets wave 2.**

**Uses:** d3-ease, bezier-easing, flubber, acorn (already installed), popmotion port.

**You can then:** build the "breathing grid" lesson with no code: keyframes plus a little noise on one value, with perfect loops.

**Done when:** every controller and extra works on every kind of value, and loops repeat exactly.

---

### Phase 6: Pencil, shape operations, full style and effects
**Goal.** Hand sketching, complex shapes, and finished looks.

**Builds:**
- **Pencil:**
  - Paper fit with zoom-aware smoothing;
  - lazy-brush stabiliser;
  - upgrade if the curves are not clean enough: port Blender's curve_fit_nd fitter (BSD-3, in Blender since 2016), which keeps sharp corners while smoothing;
  - smoothing while you draw, so there is no jump on release;
  - Shift for straight runs;
  - pen pressure becomes stroke width.
- **Shape operations:**
  - Union, Subtract, Intersect and Exclude as **live** modifiers;
  - Outline stroke, Offset, Flatten.
- **Full style:**
  - each style layer can be offset, softened, and clipped inside or outside the shape (gives shadows and glows);
  - conic gradients;
  - variable width (d3-shape plus Godot LineBuilder);
  - all 17 blend modes.
- **Effects:**
  - pixi-filters plus 3 small shaders of our own;
  - the same code in preview and export;
  - SVG filter export where it is exact;
  - 30 look recipes as presets: neon, grain, riso, bloom, halftone and others.
- **Plotter tools** (vpype ports): line sort, merge, hidden-line removal, squiggles, hatching.
- **Exports:** PNG with the seed and settings stored inside, and zip export.

**Uses:** pixi-filters, lazy-brush, png-chunks, fflate, Paper.js, the vpype and Godot ports.

**You can then:** sketch by hand and get clean curves, build complex shapes from simple ones, and add glow, grain and print looks.

**Done when:** pencil strokes become few, clean points; every look matches across preview and every export; the boolean test collection passes.

---

### Phase 7: References, the node graph and code
**Goal.** Everything connected: one drawing drives another, and the whole artwork appears as nodes and as code.

**Builds:**
- **References:** Along path, Boolean with, Scatter onto, with "used by" marks.
- **The whole-document node graph:** xyflow with Blender usability (drag a wire into empty space to search, drop a node on a wire, swap a node's type).
- **Code:**
  - code modifiers and generators, with View code and Fork;
  - **the live code view** of the whole artwork (acorn plus astring);
  - p5 sketches can read drawn shapes.
- **Generators:** physics relax and packing (d3-force, d3-hierarchy).
- **Presets wave 3.**

**Uses:** @xyflow/react (already installed), astring, d3-force, d3-hierarchy.

**You can then:** build the flower-hill example end to end, where bending the hill moves every flower.

**Done when:** an edit in any view updates all views, and the code view always matches the artwork.

---

### Phase 8: Text and particles
**Goal.** Type as shapes, and particle systems.

**Builds:**
- **Text tool:**
  - HarfBuzz shaping plus linebreak, with troika's line layout (port);
  - built-in Fontsource fonts plus your computer's fonts;
  - text on a path;
  - letters as shapes for every modifier.
- **Particles:** Godot's particle model, running on Pixi, emitting from any shape or text.
- **Presets:** text and particle presets.

**Uses:** harfbuzzjs, linebreak, the troika port, Fontsource, the Godot particles port.

**You can then:** type FLOW, send particles off the letters, change it to FLUX, and watch everything re-form.

**Done when:** typing feels like a normal text box, and particles scrub and export exactly.

---

### Phase 9: Copies and finishing
**Goal.** Hand-tuning generated work, plus the remaining power features.

**Builds:**
- **Copies:** select a single copy, per-copy overrides, Bake to shapes.
- **Images:** image objects with pica, and image stippling.
- **Power tools:** Shape builder, and G/R/S typed transforms.
- **Effects:** Feedback (trails), backdrop blur, the larger sharpen and painterly filters, Lighting.
- **Import:** PDF, Lottie, and image tracing (vtracer).
- **Simulation presets on the GPU:** reaction-diffusion, physarum.

**Uses:** pica, pdfjs-dist, vtracer (wasm).

**You can then:** take a generated piece and hand-adjust any single copy.

**Done when:** overrides survive edits to the source, and baked shapes match the live result exactly.

---

## 4. Decisions

| # | Decision | Status |
|---|---|---|
| 1–5 | Repeat is a modifier · the layer tree is the truth · one evaluator worker · behaviours live on Params · the app opens on an empty artboard | Agreed (15 §11) |
| D1 | One main controller per value + up to 3 extras on top (Noise, Loop, Steps, Limit) | **Approved by you (2026-12-09)** |
| D2–D8 | Shape keys as Params, copies on the GPU, one falloff, Godot Param hints, Space tap/hold, adjust last action, gestures re-apply from the start | Recommended (18 §1) |
| UI | Base UI with our tokens | Decided by you |
| Reuse | One mature pick per topic | Decided by you |

## 5. Where everything is written

| Topic | Document |
|---|---|
| The model and views | [15](15-how-everything-connects.md) |
| Drawing tools, rules S1–S12, gaps and cuts | [16](16-drawing-tools-and-phases.md) |
| Modifiers, presets, style, effects, SVG | [17](17-modifiers-presets-style.md) |
| Best picks, first audit | [18](18-best-picks-and-reuse-audit.md) |
| Full library register | [notes/AA](notes/AA-library-register.md) |
| Engine, code view, exports, tests | [notes/Y](notes/Y-reuse-core-engine-export.md) |
| Effects, text, interface | [notes/Z](notes/Z-reuse-effects-text-ui.md) |
| Canvas | [notes/X](notes/X-canvas-viewport.md) |
| Blender, game engines, storytold | [notes/V](notes/V-blender-vs-plan.md), [W](notes/W-game-engines-unity-godot.md), [U](notes/U-storytold-vs-plan.md) |
