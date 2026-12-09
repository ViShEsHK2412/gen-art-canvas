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

Every phase ends with:
- tests;
- a performance trace;
- the break-ui stress pass;
- a check that **preview equals export** on all formats;
- your sign-off;
- one commit.

The **"done when" rules** are S1–S12 (16 §1) for drawing and V1–V12 (X) for the canvas. Old projects must keep opening in every phase.

### Phase 0: Quick wins (optional, about 2–3 days)
Useful straight away, and they set up what the later phases test against.
- **Test harness:** vitest (+ browser mode), Playwright with pixelmatch, and fast-check, plus a first test for every existing export.
- **Canvas quick win (X):**
  - pan and zoom with d3-zoom;
  - Shift+0/1/2 zoom shortcuts;
  - Space tap to play, hold to pan;
  - previews rendered at screen resolution (sharp on your display);
  - mipmaps, so fine patterns don't shimmer;
  - a checkerboard behind transparency;
  - sharp overlay lines;
  - react to screen-scaling changes.
- **Preset quick win (R §6.2):**
  - a palette setting (chromotome + Wada) and a seed dice button on the 9 kept presets;
  - fix Flow field and Swarm so they repeat exactly;
  - margins and 2 px lines;
  - a complete first frame;
  - a picker grouped by look, with thumbnails;
  - library demos moved to a "Library examples" shelf.
- **Fix:** the GIF palette flicker (`encode.ts:155`).

### Phase 1: Foundations (nothing new to draw yet)
- **Document v2:**
  - objects, Params with driver + extras, references, tracks;
  - Immer patches for undo, with one step per gesture (Godot-style merge);
  - a zod schema and migration of old projects.
- **Evaluator worker:**
  - the node engine extended to Params, drivers and references;
  - the copy-number context;
  - comlink.
- **Path model** with permanent point ids.
- **Geometry kernel:**
  - paper (pinned), clipper2-ts (replacing clipper-lib), bezier-js, adaptive-bezier-curve, rbush;
  - an awkward-shapes test collection run with fast-check.
- **Three-layer display:** settled art (worker), live object (Pixi), overlays.
- **Input layer:**
  - gestures re-apply from their starting state every frame;
  - pointer capture and coalesced events;
  - tinykeys, and the cmdk command shell.
- **Done when:** every old project opens and renders exactly as before (pixel test), and a test shape is sharp from 1% to 6,400%.

### Phase 2: Select and basic shapes
- **Tools:** Select, Rectangle, Ellipse, Polygon/Star, Hand/Zoom.
- **Snapping:** Graphite tunables + Excalidraw targets and guides.
- **Precision:** rulers and guides (Graphite port), nudge, typed numbers, align/distribute, distance labels.
- **Style stack, basic:** solid, linear and radial paints; several fills and strokes; caps, joins and dashes; opacity; 12 blend modes; palette picker.
- **Inspector on Base UI:** NumberField scrub, Slider, react-colorful.
- **Adjust last action** (F9).
- **The app opens on an empty artboard;** presets move to "Start from an example".
- **Done when:** S1–S12 pass for these tools, and you can lay out a precise poster as fast as in Figma.

### Phase 3: Pen and point editing
- **Pen and Edit points:** Graphite ports.
- **Keep-shape delete:** the Penpot port in its own file, plus Paper `fit`.
- **Point operations:** join, merge, separate, cut, reverse; point snapping; per-corner radius.
- **SVG paste and import v1:** svgpath + DOM walker, with an import report.
- **Done when:** you can draw any logo or letter, delete a just-added point and get the exact original curve back, and paste an SVG from Figma ("Copy as SVG") as editable shapes.

### Phase 4: Modifiers (the first generative payoff)
- **Pipelines:** modifier chips on layer rows, stacked inspector sections.
- **Core modifiers (17 §1.2):**
  - Transform repeat, Mirror;
  - Trim path, Round corners;
  - Twist, Wave, Jitter;
  - Clip to shape, Blend steps;
  - Spiral;
  - plus our existing ones, re-packaged.
- **Phase 4 wave:**
  - Scatter (Unreal PCG density idea with our Poisson sampler);
  - phyllotaxis, circle packing;
  - smoothing styles;
  - FastNoiseLite domain warp.
- **Along path:** Godot Curve2D baking.
- **GPU instancing** for copies (D3).
- **Variations grid** (3×3 seeds, through the export renderer).
- **Presets wave 1** (R §6, the Phase 4 set) and one "See an example" per modifier.
- **Done when:** draw a shape and make many of it; 5,000 animated copies hold 60 fps.

### Phase 5: Drivers
- **Right-click "Drive with…":**
  - Random per copy, Gradient across copies, Stagger;
  - Oscillate;
  - Falloff (one falloff everywhere, D4);
  - Link;
  - Formula (acorn whitelist).
- **Driver extras:** Noise, Loop, Steps, Limit (D1).
- **Motion:** easing with d3-ease and bezier-easing; springs and decay from the popmotion port.
- **Shapes over time:** shape keys as 0–1 Params; flubber for morphs.
- **Timeline:** markers, and a curve editor (our own; Blender Graph Editor UX).
- **Presets wave 2.**
- **Done when:** the "breathing grid" lesson works with no code: keys + noise on one value, and perfect loops.

### Phase 6: Pencil, shape operations, full style and effects
- **Pencil:**
  - Paper `fit` with zoom-aware tolerance;
  - lazy-brush stabiliser;
  - live smoothing, so the stroke doesn't jump on release;
  - pressure as a width profile.
- **Shape operations:**
  - live booleans as modifiers;
  - outline stroke, offset, flatten.
- **Full style:**
  - clip, feather and offset on style items;
  - conic gradients;
  - variable width (d3-shape monotone + Godot LineBuilder);
  - all 17 blend modes.
- **Effects:** pixi-filters + 3 custom shaders, in both the live layer and the worker; SVG filter export mapping; the 30 look recipes as presets.
- **Plotter tools:** vpype ports.
- **Exports:** PNG with seed and params (png-chunks); zip (fflate).
- **Done when:** hand-sketching produces clean curves; neon, grain, riso and bloom match between preview and every export.

### Phase 7: References, the node graph, code
- **References:** Along path, Boolean with, Scatter onto; "used by" marks.
- **The whole-document node graph:** xyflow + Blender UX (drag a wire to search, drop on a wire, swap).
- **Code:**
  - code modifiers and generators; View code and Fork;
  - **the live code view** (acorn + astring);
  - sketches read drawn shapes (`inputs.path`).
- **Generators:** physics relax and packing (d3-force, d3-hierarchy).
- **Presets wave 3.**
- **Done when:** the flower-hill example works end to end, and editing in any view updates all of them.

### Phase 8: Text and particles
- **Text tool:**
  - harfbuzzjs + linebreak + the troika layout port;
  - Fontsource fonts as TTF, plus local fonts;
  - text on path;
  - text as shapes for every modifier.
- **Particles:** the Godot model on Pixi, emitting from shapes and text.
- **Presets:** text and particle presets.
- **Done when:** type FLOW, emit particles from it, change it to FLUX, and everything re-forms.

### Phase 9: Copies and finishing
- **Copies:** select a single copy, per-copy overrides (Unity prefab-override look), Bake to shapes.
- **Images:** pica, image stipple.
- **Power tools:** Shape builder, G/R/S typed transforms.
- **Effects:** the Feedback effect, backdrop blur, Convolve extras and Lighting.
- **Import:** PDF and Lottie.
- **Tracing:** vtracer image trace (wasm built from the official repo).
- **GPU simulation presets:** reaction-diffusion, physarum.

---

## 4. Decisions

| # | Decision | Status |
|---|---|---|
| 1–5 | Repeat is a modifier · the layer tree is the truth · one evaluator worker · behaviours live on Params · the app opens on an empty artboard | Agreed (15 §11) |
| D1 | One driver per value + up to 3 extras (Noise, Loop, Steps, Limit) | **Recommended; needs your yes** |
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
