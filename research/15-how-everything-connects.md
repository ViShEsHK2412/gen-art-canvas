# 15 — How everything connects

*Written 2026-12-09, after re-reading documents 01–14 and their notes, and three new studies: [J — Cavalry and Rive](notes/J-cavalry-rive-connections.md), [K — Graphite, NodeBox, Houdini, TouchDesigner](notes/K-graphite-nodebox-houdini.md), [L — Cuttle, Apparatus and other code-plus-drawing tools](notes/L-cuttle-apparatus-hybrid.md). Nothing in the chunk plan ([14](14-catch-up-plan.md)) is built until this document is agreed.*

## 1. Where we are, honestly

The vision ([01](01-product-vision.md)) is one artwork with four editing faces: canvas, nodes, code and timeline. [06](06-document-and-graph-model.md) and [12](12-final-recommendation.md) designed exactly how they connect: a tree of objects, a Param with one driver on every property, procedural layers that read other objects live through `sceneRef`, and code that returns shapes. We built none of those connecting parts. We built the parts that sit inside one layer.

| What the app has | What it means for you |
|---|---|
| Layers are sketches (p5, Canvas 2D, Pixi), each in its own worker, each producing a picture | A layer is a sealed box. Nothing can read another layer's shapes. |
| A node layer is a Canvas 2D sketch whose graph is stored as one of its parameters | The graph draws one layer's picture. It cannot see the canvas or other layers, and nothing on the canvas is a node. |
| The canvas shows pictures; it has no drawing tools | You can only start from a preset or from code. Nothing on the canvas is an object you made. |
| Sliders, keyframes, transforms, masks, groups, exports | These work, but only on whole layers and their code parameters. |

So the app today is "p5 with layers, sliders and a timeline". That is useful, but it is not the product. The fix is not more nodes or more tools. It is the connecting layer underneath them.

## 2. The model in one page

Everything below is a consequence of six rules.

1. **There is one document: a tree of objects.** The layers panel shows that tree exactly. Every object is something you can select, move, hide, mask, group and animate. (Penpot's flat tree, Cavalry's scene tree; 06 §2.)
2. **Every object is a little pipeline:** *source → modifiers → style → transform*. A rectangle's source is "rectangle, 200 × 100"; a Repeat is a modifier; fill and stroke are style. The pipeline is visible as a row of chips in the layers panel and as a chain of nodes in the graph. (Graphite's node chains, Cuttle's modifier stack.)
3. **Every property is a Param with exactly one driver.** The driver is a fixed value, keyframes, a behaviour (oscillate, noise, random per copy), a link to another Param, an expression, or the output of code. "What controls this value?" always has one answer. (Cavalry's one-input rule; 06 §3.)
4. **Objects use other objects by reference, never by copy.** "Repeat this along that path", "scatter onto this text", "mask with that" store the other object's id. Edit the source and everything built on it updates. A source can be hidden and still feed others. (06 `sceneRef`, Cavalry Input Shapes, Cuttle modifiers.)
5. **Code is a kind of node, not a separate world.** Code that *shapes things* receives shapes and returns shapes. Code that *paints* (p5, Canvas 2D, Pixi) is a Sketch object that returns pixels, and its recorded vectors when it can. Every built-in modifier is written in the same JavaScript and can be opened and forked. (Cuttle, Cavalry JS layers, 12 decision 11, 13 §0.)
6. **Every view is a window onto the same document.** Canvas, layers, inspector, graph, code and timeline all read the document and write to it through the same small set of edits (ops). Editing in one updates the others. One selection is shared by all of them. (05 §1, Graphite, Houdini.)

```
                 ┌──────────── views (read the document, send edits) ───────────┐
   Canvas + tools   Layers panel   Inspector   Node graph   Code editor   Timeline
        │               │              │            │             │            │
        └───────────────┴──────── edits (ops) ──────┴─────────────┴────────────┘
                                        ▼
                         DOCUMENT  (objects · params · drivers · references · tracks)
                                        ▼
                         EVALUATOR (worker): for frame t, compute every object
                                        ▼
                  geometry + pictures  →  renderer  →  canvas, exports, previews
```

## 3. The objects

### 3.1 Kinds

| Kind | Source | Draws as | Example |
|---|---|---|---|
| **Shape** | A primitive (rectangle, ellipse, polygon, star, line) with live parameters, or a path you drew with the pen | Vectors | A circle of radius 80 |
| **Text** | Characters, font, size, axes | Vectors (glyph outlines) | "FLOW" |
| **Image** | An imported picture | Pixels | A photo |
| **Generator** | A node graph, or code, that makes shapes from nothing or from references | Vectors | Voronoi cells, flow lines, particles (today's node layers become these) |
| **Sketch** | p5, Canvas 2D or Pixi code that paints | Pixels (plus recorded vectors when available) | A pasted OpenProcessing sketch (today's layers stay exactly this) |
| **Group** | Its children | Its children | "Background" |

Shape, Text, Generator and Sketch are all objects in the same tree. The only differences are what their source is and whether their result is vectors or pixels.

### 3.2 The pipeline of one object

```
 source ──► modifier ──► modifier ──► style ──► transform ──► (mask, opacity, blend) ──► the picture
 circle     Repeat grid   Noise jitter  fill/stroke  x y scale rot
```

- **Modifiers** take shapes and return shapes: Repeat (grid, radial, along a path), Scatter, Jitter, Offset, Boolean, Smooth, Rough, Dash, Code. They are ordered; dragging a chip reorders them.
- **A modifier can have more inputs**, filled by reference: "Along path: *that curve*", "Boolean subtract: *that shape*". This is how objects connect to each other.
- **Style** is where fill and stroke live, so a Repeat of a circle repeats its style too, and a Colour-per-copy behaviour can vary it.
- **Transform** is last, so moving the object moves its whole result (this is chunk B, already built).

This is the same thing as a short node chain. The graph view draws it as nodes; the layers panel draws it as chips; the inspector draws it as stacked sections.

### 3.3 Generated copies

A Repeat or Scatter produces many copies, but they are not separate layers. (Cavalry, Cuttle and Graphite all agree on this.) Each copy has a stable identity, *(object, copy number)*, so:

- Behaviours can vary per copy: "Random per copy" for rotation, "Gradient across copies" for colour, "Stagger" for time. The copy number flows upstream as context (Cavalry's Context, Cuttle's `rep`).
- Clicking on the canvas selects the object; Alt-clicking selects one copy. Changing a selected copy stores a small override for that copy number (Figma-style sparse override, 06 edit overlay). Overrides come later; the identity scheme is needed from the start.
- **Bake to shapes** turns the current copies into ordinary editable shapes when you want to hand-edit them (06 §5.1). It is explicit and one-way.

## 4. Params and drivers

Every value in the app is a Param: a rectangle's width, a Repeat's count, a node's input, a code-declared slider, a transform's rotation, a colour.

| Driver | Set by | Shown as |
|---|---|---|
| Fixed | Typing or dragging | The value |
| Keyframes | The diamond, or changing a keyed value | Diamond; track on the timeline |
| Behaviour | Right-click → Drive with → Oscillate, Noise, Random per copy, Gradient across copies, Stagger | A small badge naming it, its own few settings under the row |
| Link | Right-click → Link to…, then click another Param | Badge "→ Circle · radius"; the graph draws an edge |
| Expression | Right-click → Expression | `ƒ` badge, one line of maths (`value * 2`, `t * 30`) |
| Code / node output | Wiring in the graph, or a Code node's output | Badge naming the node |

Rules, all from Cavalry's experience:
- **One driver at a time.** Putting a behaviour on a keyed value replaces the keys, but the keys are kept, switched off, so undo or "back to keys" never loses them (Cavalry silently deletes them; we don't).
- **Every channel can be driven.** X alone, not only the whole position.
- **Time is an input like any other.** Behaviours read document time by default, so scrubbing and export are exact.

The inspector gets the most important change: **right-clicking any value is how you grow the system**. "Drive with Oscillate" creates the behaviour and connects it in one step, the way Cavalry does. You never have to open the graph to make something move or vary.

## 5. The views

| View | Shows | You can |
|---|---|---|
| **Canvas** | The artwork, the selection, handles | Draw with tools; select objects (and copies); drag handles that edit the selected thing's Params: a shape's size, a Repeat's spacing, a path's points, the transform |
| **Layers panel** | The object tree; each row has its pipeline chips; a "used by" mark on sources | Reorder, group, hide (eye: drawn or not) and disable (the check: computed or not); drag a row onto a modifier's input to fill it |
| **Inspector** | The selected thing's Params, grouped by pipeline step; driver badges | Edit values; right-click for drivers; add modifiers; pick references |
| **Node graph** | The whole document as nodes: each object is a block, its pipeline steps are nodes inside, references and links are edges, drivers are small nodes on the side. Generators open as sub-graphs. | Everything the other views do, plus free wiring; double-click a generator to enter it |
| **Code** | The selected Sketch's code, or the selected code modifier/generator, or a forked built-in | Edit, run; declared params appear as Params everywhere |
| **Timeline** | Tracks for every keyed Param, anywhere in the document | Key, ease, scrub |

**Selection is shared.** Selecting a node selects its object on the canvas and its row in the layers panel; selecting a copy on the canvas highlights the Repeat node; selecting a Param in the inspector highlights its node port. What the graph *shows on the canvas* is always the document's result. A temporary "preview this node" is separate from what you edit, as Graphite's Preview and Houdini's display flag are, and the canvas says when it is on (our Viewer node already does this).

**The graph is not a second document.** Today the Nodes tab edits one layer's private graph. In this model it shows the document. Adding a node there adds a modifier, a driver or an object; deleting a wire removes a reference. A free-form generator graph (today's node layer) is one object whose source happens to be a graph, opened like a group.

## 6. Code

| Code kind | Receives | Returns | Where it appears |
|---|---|---|---|
| **Code modifier** | `input` shapes, its params, `ctx` (time, frame, copy number, seed) | Shapes | A chip in a pipeline; a node in the graph |
| **Code generator** | References it declared, params, `ctx` | Shapes | A Generator object |
| **Code driver** | `value`, `t`, copy number | A value | A driver on one Param |
| **Sketch** | Params, time, and declared references (`inputs.path` as point arrays) | Pixels, plus recorded vectors where possible | A Sketch object |

- All of them declare `params` the same way, and those become Params: sliders, keyframes, drivers, links. A Sketch's `count` slider can be driven by an Oscillate behaviour or linked to another object's value.
- **Every built-in modifier is readable JavaScript in the same API**, with View code and Fork (Cuttle, Cavalry, 07 §11). Our Code node and Fork to code already do this inside node layers; they move to the document level.
- **Sketches can read the document.** A p5 sketch can declare `inputs = { path: 'shapes' }` and get the points of a drawn curve every frame. That is the bridge for a p5 artist: draw a guide on the canvas, use it in code.
- **A Sketch's recorded vectors can be referenced** like any shapes, so code output can feed Repeat, Boolean or a Generator.

## 7. How one frame is made

```
edit (op) ─► document ─► evaluator worker (replica of the document)
                              │
           for frame t:  1. resolve drivers (keys, behaviours, links, expressions) for the Params in use
                         2. order objects by references (sources first; cycles refused when connecting)
                         3. run each object's pipeline; keep results cached by version
                              (a time-free pipeline is not recomputed during playback)
                         4. Sketch objects step their own workers to frame t (as today)
                              │
                              ▼
            per object: geometry (vector objects) or a picture (sketches, images)
                              │
             renderer: draws, transforms, masks, blends  ─► canvas
             hit-test index of objects and copies          ─► selection, handles
             same evaluator, strict mode                   ─► every export
```

- **What changes from today:** today each layer is its own worker producing a picture. Under this model, vector objects (shapes, text, generators) are evaluated by **one evaluator worker**, which runs `geo` and the node engine we already have and returns geometry. Sketches keep their own workers. Pictures and geometry meet in the renderer.
- **Why one evaluator:** references between objects must be resolved in one place, in the right order, with shared caches. That is impossible while every layer lives in a sealed worker.
- **What stays:** determinism (fixed 60 fps clock, seeds), exact export frames, masks, groups, transforms, blend modes, the sketch host.

## 8. Starting from nothing

The empty project opens on an empty artboard with the tools on the left: select, rectangle, ellipse, polygon, star, line, pen, text. The preset picker becomes a secondary "Start from an example". The order follows Bret Victor's advice: one thing, then many; constant, then varying (notes L §5).

| Step | You do | What happens in the document | What you see |
|---|---|---|---|
| 1 | Draw a circle | A Shape object, source = ellipse | A circle; its row; its size and style in the inspector |
| 2 | With it selected, press **Repeat → Grid** (toolbar, right-click or `Ctrl+R`) | A Repeat modifier on the circle's pipeline | A grid of circles; a chip "Repeat" on the row; handles for spacing |
| 3 | Right-click Rotation → **Drive with → Random per copy** | A behaviour driver on rotation | Every circle turned differently; a badge on Rotation |
| 4 | Right-click the Repeat's Spacing → **Drive with → Oscillate** | A behaviour driver with time input | The grid breathes when you press Play |
| 5 | Draw a curve with the pen; select both; **Repeat → Along path** | The Repeat's path input becomes a reference to the curve | Circles along the curve; edit the curve and they follow |
| 6 | Open the Repeat's code (View code), change one line, or add a **Code** modifier | A forked code modifier | The change, live |
| 7 | Open **Nodes** | — | Everything you just did, as a graph: circle → Repeat ← curve, drivers on the side |
| 8 | Key the Oscillate amount, export | Tracks on Params | A video identical to the preview |

The same steps work from code first: paste a p5 sketch (a Sketch object), then draw a curve and give the sketch `inputs.path`, or drive its `count` slider with a behaviour.

The research milestone (01 W1: text → particles → code behaviour → keys → export, edit the text and the particles follow) is this same flow with Text as the source and a Particles generator as the modifier.

## 9. What we take from each product

We take **ideas** from products and **code only from libraries** with licences that allow it. No product's source is copied; GPL and AGPL projects (Blender, ComfyUI, Theatre studio) are ideas only, as decided in [10](10-licensing-and-dependencies.md).

| Product | How it connects things (short) | What we take | What we leave |
|---|---|---|---|
| **Cavalry** | Everything is a layer in one tree; any attribute connects to any other; one input per attribute; the graph is an optional view | One driver per Param; right-click a value to add a behaviour already connected; shelf buttons that wire the selection; behaviours vary per copy through a context; hidden sources still compute | Separate layers for every behaviour (ours sit on the Param); deleting keys when connecting; a paywalled, hand-filled graph |
| **Graphite** | The graph is the truth; layers are nodes; drawing tools create live generator and style nodes; layer rows show their node chains | Tools create live, editable sources; pipeline chips on layer rows; ghosting the node a tool will add; handles edit the selected node's values; path edits stored as data on a node | Graph as the stored truth (its own issues show layers jumping and vanishing from the panel); Rust/WASM stack |
| **Cuttle** | Select a shape, Modify → add a modifier; modifiers are JavaScript, geometry in, geometry out, stacked in the inspector | The modifier stack; code modifiers with the same contract as built-ins; View code and Create variation (our Fork); selection order assigns roles | Undocumented random seeds (we keep seeds explicit); no timeline |
| **Apparatus** | Drawing and expressions on the same elements; "spreads" make many | Copies identified as (element, copy number); "one, then many" | Solving drags backwards by minimisation (jumps between solutions); recursion and inheritance users could not follow |
| **Houdini** | Each tool action makes a node; display flag separate from selection; handles bound to Params | Handles edit the selected node; "what I see" separate from "what I edit"; time-free nodes stay cached | The weight of a 3D package |
| **NodeBox 3** | Network view plus a rendered node; handles in the viewer set node values; freehand stored as a node value | A clear "this is the output" mark; freehand strokes as a value | Having no layer tree at all |
| **TouchDesigner** | The network is the editor; every operator has a viewer; code lives in text operators beside nodes | Node previews (we have them); code as a node beside built-ins | Network-only editing |
| **Rive** | Design values are the base pose; animate mode keys them; data binding is one parameter system for properties, scripts and logic | Base value always kept under keys and drivers; code-declared inputs bindable like any property | Separate design and animate modes (our keys are made in place) |
| **Figma** | Components and instances; overrides per property, kept when the base is unchanged | Sparse per-copy overrides keyed by stable identity | — |
| **Penpot** | Flat tree of objects by id; small set of edits; undo as inverse edits | The document shape and the op vocabulary | Its Clojure stack |
| **Blender Geometry Nodes** | Node trees as modifiers on objects; fields evaluated per element; simulation zones | Modifiers as node chains on objects; per-copy evaluation; simulation caching for particles | Its code (GPL) |
| **TiXL, Observable, ComfyUI** | Engines: version counters, lazy evaluation, caching by signature | Push-dirty, pull-evaluate with versions (07) | ComfyUI's code (GPL) |
| **p5.js, OpenProcessing** | Immediate-mode drawing every frame | Sketches stay first class and run unchanged (13) | Treating the canvas as only a picture |
| **Strudel, Hydra** | Output tagged with the code that made it | Later: highlight the code behind a selected thing | — |
| **Theatre.js** | Tracks bound to property paths | Tracks keyed by Param path, anywhere | Its studio code (AGPL) |

**Libraries whose code we use** (unchanged from 12 §3, already in the app): PixiJS (display), @xyflow/react (graph view), CodeMirror (code), Clipper (booleans, offsets), d3-delaunay (Voronoi), p5, q5 and Pixi as sketch runtimes, Mediabunny (video). To come: HarfBuzz for text, a path library for curves.

## 10. How the current app maps onto this

| Today | Becomes | Kept as is |
|---|---|---|
| A sketch layer | A Sketch object | Its worker, code, params, seed, exports |
| A node layer | A Generator object whose source is its graph | The node engine, Code nodes, previews, bypass, viewer |
| Layer `values` and `params` | Params (with fixed and keyframe drivers) | Slider UI, keyframes |
| Tracks keyed by (layer, param) | Tracks keyed by a Param path | Timeline UI, easing |
| Transform, mask, groups (chunk B) | The object's transform, mask and group | All of it |
| The Nodes tab (one layer's graph) | The document graph; generators open inside it | The xyflow editor and its parts |
| Each layer in its own worker | Vector objects in one evaluator worker; sketches in their own | The sketch host |

Old projects open: every saved layer becomes a Sketch or Generator object with the same values.

## 11. Decisions to confirm

1. **Repeat is a modifier on the shape (Cuttle), not a separate layer that points at it (Cavalry).** One row, "my circle, repeated", is easier to understand. Using *another* object is done through a modifier's reference input. Recommended.
2. **The layer tree is the stored truth and the graph is a view (Cavalry, Penpot, 06), not the other way round (Graphite).** Recommended; Graphite's own open issues are the reason.
3. **One evaluator worker for vector objects; sketches keep their own workers.** Recommended; it is the only way references work.
4. **Behaviours live on Params, not as layers.** They still appear in the graph as small nodes. Recommended.
5. **The empty artboard with tools is the first screen; presets move to "Start from an example".** Recommended.

## 12. What gets built, in what order (once agreed)

This replaces chunks C–G of [14](14-catch-up-plan.md). Each step ends with something you can do.

> **Superseded by [16](16-drawing-tools-and-phases.md) §5**, which keeps these steps but gives the drawing tools their full weight (9 phases).

| Step | Builds | You can then |
|---|---|---|
| 1 | Document v2: objects, Params with drivers, references, op-based edits; migration of old projects; the evaluator worker running `geo` and the node engine | Open every old project unchanged; nothing new visible yet |
| 2 | Shape objects and the first tools (select, rectangle, ellipse, polygon, star, line); handles bound to Params; the empty-artboard start | Draw and edit shapes |
| 3 | Pipelines: modifiers (Repeat grid/radial, Scatter, Jitter), chips in the layers panel, stacked inspector sections | Draw a circle and repeat it |
| 4 | Drivers: right-click a value → behaviours (Oscillate, Noise, Random per copy, Gradient, Stagger), links, expressions | Make it move and vary without code |
| 5 | References: pen tool, Along path, Boolean with, Scatter onto; "used by" marks; Generator objects (today's node layers) reading references | Use one drawing to drive another |
| 6 | The document graph view; shared selection; code modifiers and View code/Fork at document level; Sketch `inputs` | See and edit everything as nodes; mix code in anywhere |
| 7 | Text and particles: W1 end to end | Type a word, emit particles from it, change the word |
| 8 | Copies: Alt-select a copy, per-copy overrides, Bake to shapes; images | Hand-tune generated work |

## 13. What a node contains, and how its values are changed

A node is **not a separate thing stored somewhere else.** It is how the graph shows one part of the document. There are four kinds:

| Node kind | Shows | Example |
|---|---|---|
| Object | One object's source | `Circle`, `Curve`, `Text "FLOW"`, `p5 Sketch` |
| Step | One modifier in an object's pipeline | `Repeat along path`, `Jitter`, `Code: sway` |
| Driver | What drives one Param | `Oscillate`, `Random per copy`, `Link`, `Formula` |
| Output | Where the object meets the picture | style, transform, mask, blend → canvas |

### Anatomy of one node

```
┌─ Repeat along path ───────────── ◉ preview  ⏻ bypass  </> code ┐
│ ● shapes in                                       shapes out ● │
│ ● path ◂── (reference to "Hill")                               │
│ ● count      ━━━━●━━━━  60         (fixed)                      │
│ ● spacing    ━━━●━━━━━  24   ~     (driven by Oscillate)        │
│ ● rotation   ━━━━━━●━━  0°   ◆     (keyframed)                  │
│ ● seed       [ 7 ]  ⟳                                           │
│ ▸ More (align to path, start, end, offset)                      │
│ [thumbnail of the result]                     ⚠ errors here     │
└─────────────────────────────────────────────────────────────────┘
```

- **Header:** the name, plus preview, bypass and View code (already built for node layers).
- **Shape inputs and outputs:** the main wire carrying shapes from step to step.
- **Reference inputs:** a wire from another object (the hill), drawn dashed.
- **One row per Param.** Each row has three parts:
  - **an editor** (slider, number, colour, dropdown or point);
  - **a driver mark:** none for fixed, ◆ for keys, ~ for a behaviour, 🔗 for a link, ƒ for a formula, </> for code;
  - **an input port** on the left, so anything can be wired into it.
- **More:** the rarely used Params, folded away.
- **Thumbnail and errors:** a picture of this step's result, and an error line if something went wrong.
- **Value outputs (optional):** a node can also expose numbers such as `count`, `bounds` and `length` that other Params can link to.

### Six ways to change a value, all editing the same Param

| Where | How | What it does to the Param |
|---|---|---|
| On the node | Drag the slider or type a number | Sets the fixed value (or the value at this key) |
| Inspector | Select the node or object; full settings with More | Same Param, more room |
| Canvas handle | Drag the on-canvas handle (Repeat spacing, Twist centre) | Same Param, with your hands |
| Wire | Drag a wire from a driver node or another node's value output into the Param's port | The driver becomes **Behaviour** or **Link** |
| Right-click | "Drive with → Oscillate / Noise / Random per copy / Link / Formula / Code" | Creates the driver node already wired in |
| Timeline | Add a key, or press the ◆ diamond | The driver becomes **Keys** |
| Code | A code step's `export const params` | Declares Params that appear as rows like any other |

A driver is stored **on the Param** (decision 4). In the graph it is drawn as a small node wired into that Param's port, so you can see it, select it, tune it or delete it. Deleting the wire returns the Param to its fixed value. When a Param is driven, its slider shows the current live value, greyed. Dragging it asks: "Replace Oscillate with a fixed value?"
