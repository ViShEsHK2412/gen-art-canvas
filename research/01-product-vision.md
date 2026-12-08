# 01 — Product Vision

*Research date: 2026-12-08. This document restates the product in our own words. It is the reference against which every later architectural decision is checked.*

## 1. The product in one sentence

A browser-native, JavaScript-first **2D creative environment** in which **direct manipulation, procedural nodes, user-written JavaScript/GLSL, and animation are four equally powerful *views onto the same artwork*** — not four tools glued around one canvas.

## 2. The problem it solves

Today a generative/motion designer has to choose:

| Tool family | Strength | What breaks |
|---|---|---|
| Illustrator / Figma / Penpot | Precise direct vector editing, typography, layout | No procedural structure; repetition and variation are manual |
| Cavalry / After Effects | Procedural motion design, keyframes, compositing | Closed; scripting is secondary; no real code ownership; proprietary file formats |
| Blender (Geometry Nodes) / Houdini / TouchDesigner | Deep node systems, fields, simulation | 3D-first, steep learning curve, not a design tool |
| p5.js / Processing / canvas-sketch / Hydra | Total freedom in code | Immediate mode: nothing on screen is an *object*; no selection, no layers, no timeline, no design workflow |
| NodeBox / cables.gl / Nodes.io | Node-based generative graphics | Weak traditional editing; limited code-to-node bridge; limited animation authoring |

The gap is a tool where **a text object you typed with the Text tool can become the emitter of a particle system whose behaviour you rewrote in JavaScript, whose parameters you keyframed — and the result is still a selectable, movable, nameable layer on the artboard.**

## 3. Core philosophy

1. **Low floor, no ceiling.** A designer can drag a "Scatter along path" node and get a result without knowing what arc-length parameterisation is. An expert can open that same node, read its JavaScript, fork it, and change the algorithm.
2. **One document, many views.** The layer panel, the canvas, the node graph, the code editor and the timeline are *projections* of a single document. Editing in any one of them is an edit to the document; the others update.
3. **Code is a peer, not a plug-in.** Every built-in node should be expressible in the same public JS API a user would use. A user node is indistinguishable from a built-in node in the graph.
4. **Procedural results remain objects.** The output of a graph is a layer: selectable, transformable, hideable, groupable, maskable, animatable. Its internals are *live* (driven) rather than *static*, and the UI makes that distinction visible.
5. **Determinism.** Given the same document, time and seed, the artwork renders identically — on screen, in export, and in an exported JS project. This is what makes scrubbing, caching, video export and source export possible.
6. **Honest export.** Each format preserves what it can; the exporter explains what it cannot (flattening, rasterising, baking) instead of silently producing a different picture.
7. **2D first.** No 3D scene, cameras or meshes as primary concepts. GPU is used for 2D compositing and effects, not 3D.

## 4. Target users

| Persona | Primary mode | What they need from the other modes |
|---|---|---|
| Graphic / editorial designer | Traditional editor | Procedural repeaters, text effects, "make 200 variations" without code |
| Motion designer | Timeline + editor | Procedural motion (noise, behaviours, stagger), particles, render to video/Lottie |
| Creative coder | Code | A real object model, layers, timeline, export pipeline, parameter UI for free |
| Generative artist | Nodes + code | Deterministic seeds, high-resolution export, source export, reproducibility |
| Technical artist / developer | Code + plugins | Custom node packages, shaders, exporters, documented API |

## 5. Signature workflows

### W1 — The proof-of-concept chain (mandatory)
1. Type "FLOW" with the Text tool; choose a variable font and weight.
2. Right-click → "Use as procedural input" (or drag the layer into the graph). The graph gets a *reference node* to that text object's outline geometry — not a copy.
3. Add a *Particle Emitter* node; connect the outline to its "emit along path" input.
4. Open the emitter's *Behaviour* JavaScript node; edit `update(p, dt, ctx)` to add a curl-noise force.
5. In code, declare `params = { count, speed, spread, strength }`; they appear as sliders on the node and in the object's inspector.
6. Keyframe `strength` 0 → 1 over 2 s with an ease-out curve; `count` is driven by an expression.
7. Scrub the timeline backward/forward; the simulation is deterministic (cached/re-simulated from checkpoints).
8. Edit the text to "FLUX" — the particles re-emit from the new outline. Move the procedural layer on the artboard with the Move tool.
9. Export MP4/PNG sequence; export a standalone JS project that reproduces the animation.

### W2 — Design-first poster
Draw shapes and type → select a group → *Repeat* (grid, radial, along path) → randomise colour from a palette with a seed → hand-adjust one instance (override) → export SVG/PDF-quality PNG.

### W3 — Code-first sketch adopted into design
Write a p5-like `draw(ctx)` generator → its output appears as a procedural layer → "Bake to editable vectors" converts the current output into ordinary paths the user can edit by hand (an explicit, one-way operation, with the procedural source optionally kept as a hidden, disabled layer).

### W4 — Image processing
Import a photo → Halftone (GPU) → Threshold → Image-to-particles → displacement by noise field → composite with a blend mode over a gradient.

### W5 — Reusable tool authoring
Select a node sub-graph → "Group as node" → expose 4 parameters → publish to a local library → use it in another document; optionally edit its internal JS.

## 6. Functional requirements (summarised)

**Document**: projects, multiple artboards/compositions, nested compositions, layers, groups, masks/clipping, blend modes, assets (images, fonts, audio), parameters, animation, graphs, code modules, shaders; undo/redo, save/load, copy/paste, future collaboration.

**Traditional editor**: selection, transform handles, pen/Bézier editing, shape tools, text tool with variable fonts, image placement, snapping, guides, artboards, boolean ops, layer panel.

**Node system**: typed ports, dynamic ports, nested graphs/groups, exposed params, stateful & time-dependent nodes, async nodes, caching, error display, debugging/inspection, serialisation, custom JS and GLSL/WGSL nodes.

**Code**: in-app editor with IntelliSense for our API, safe execution off the main thread, hot reload, param declaration, ESM imports, error-to-node mapping, deterministic APIs (seeded random, time from the document).

**Animation**: keyframes on any parameter, Bézier easing, curve editor, timeline/dope sheet, parenting, sequencing, expressions, noise, behaviours, simulations with deterministic scrubbing, audio-reactive input (later).

**Creative coverage**: generative geometry (patterns, Voronoi/Delaunay, fractals, L-systems, recursion), typography (text-to-path, glyph manipulation, variable fonts), image processing (halftone, dithering, pixel sort, displacement, blur, edges, threshold), generative systems (particles, flow fields, cellular automata, agents, physics), compositing (masks, blends, filters, nested comps).

**Export**: native project, JS source project, SVG, PNG/JPEG/WebP, Lottie/dotLottie (subset), GIF, MP4/WebM, image sequences — with a feature-compatibility report per format.

## 7. Non-goals (explicit)

- 3D modelling, 3D scenes, 3D cameras, PBR lighting.
- A general-purpose IDE or a full npm build system inside the app.
- Raster painting app (brush engines, pressure painting) — maybe later as nodes, not a core mode.
- Real-time multi-user collaboration in v1 (but the document model must not preclude it).
- Reproducing Cavalry, After Effects or Illustrator feature-for-feature or visually.
- Guaranteeing that every effect exports to every format.
- Native desktop-only architecture; the browser is the primary runtime (a desktop shell such as Tauri/Electron may wrap it later).

## 8. What makes it different

| Existing product | Closest overlap | Our difference |
|---|---|---|
| Graphite | Node-based 2D editor where layers are nodes | JavaScript-native extensibility (Graphite is Rust/WASM; user code is not a first-class authoring path), motion/timeline focus, source export |
| Cavalry | Procedural 2D motion | Open, browser-based, code-first nodes, JS source export, open file format |
| p5.js / canvas-sketch | Creative coding | Retained document, layers, selection, timeline, nodes, design tools |
| NodeBox / cables.gl | Node generative graphics | Full traditional editor + timeline over the same objects |
| Figma / Penpot | Design | Procedural, generative, time-based |

## 9. Success criteria for the vision

The architecture is right if, and only if:
- The W1 chain works with **no copy of the text geometry** anywhere — editing the text updates the particles.
- A procedural object can be selected and moved like any other layer, **and** opened as a graph.
- A user JS node and a built-in node are **the same kind of thing** in the document and engine.
- Scrubbing to frame N and exporting frame N produce **identical pixels**.
- The exported JS project renders **the same frames** as the app (within float tolerance) for supported features, and the exporter lists anything it could not carry over.
