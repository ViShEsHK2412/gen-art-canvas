# 16. Drawing tools and the phases that build everything

The drawing tools are the start of everything else, and you asked for them to be perfect and smooth. This document sets out what "perfect" means for each tool, which open-source projects and libraries we learn from or use, and the order in which the whole app gets built.

It builds on [15](15-how-everything-connects.md) (how everything connects) and on the three research notes written for it:
- [M](notes/M-select-transform-snap.md): selecting, moving, resizing, rotating and snapping
- [N](notes/N-pen-path-pencil.md): the pen, point editing and the pencil
- [O](notes/O-geometry-text-render.md): combining shapes, text outlines, crisp display and hit testing

Nothing here is built yet. This is the plan to agree first.

---

## 0. In plain words

- **9 tools.** Select, Edit points, Pen, Pencil, Rectangle, Ellipse, Polygon/Star, Text, and Hand/Zoom.
- **8 shape operations.** Union, Subtract, Intersect, Exclude, Cut, Join, Outline stroke, Flatten.
- **5 precision helpers.** Snapping, typed numbers, smooth or corner points, align/distribute, and live shape settings.
- **Every tool copies the best open-source editor at that one job.**
  - The pen copies Graphite.
  - Deleting a point without changing the curve copies Penpot.
  - Snapping copies tldraw and Graphite.
  - The pencil copies Penpot and Inkscape.
  - Combining shapes uses Paper.js.
- **Code only from projects whose licence lets us reuse it.**
  - Code we may reuse: Graphite, Excalidraw, Paper.js and the small maths libraries.
  - Ideas only: tldraw and Inkscape, because their licences don't allow copying.
- **"Smooth" is not a feeling we hope for.** Every tool has numbers it must hit (section 2) and tests that prove it.
- **The app is built in 9 phases.** Drawing comes first because everything generative needs good shapes to start from. Each phase ends with something you can try with your hands.

---

## 1. What "perfect and smooth" means, as rules we can test

These rules apply to every tool. A tool is not finished until all of them pass.

| # | Rule | Number | Where it comes from |
|---|---|---|---|
| S1 | **What you see is where it lands.** The point drawn under the cursor during a drag is exactly where it is saved. | 0 px difference | Graphite #4741/#4743 and its "shown = lands" tests (N §7) |
| S2 | **No lag while dragging.** The object being dragged redraws on the next frame. | 60 fps with 2,000 shapes on screen | Penpot had to throttle because it re-rendered everything (M, pitfalls) |
| S3 | **Crisp at any zoom.** Shapes are sharp from 1% to 6,400% once zooming stops. | Re-render within 150 ms of the last zoom step | Excalidraw's cache rule (O §4) |
| S4 | **A click is not a drag.** Small hand wobble doesn't move anything. | 4 screen px (6 on touch) | tldraw (M §1) |
| S5 | **Snapping helps without fighting you.** It catches at 8 screen px and lets go at 12, ignores fast movements, and never flickers. | Catch 8 / release 12 / switch 2 px; off above 0.5 px/ms | Graphite hysteresis plus tldraw's speed check (M §2) |
| S6 | **One action is one undo.** A whole drag, a held arrow key, or one pen segment each undo in one step. Esc cancels mid-drag. | 1 history entry per gesture | tldraw, Graphite, Penpot (M §1, N §1) |
| S7 | **Sizes are in screen pixels.** Handles, hit areas and lines stay the same size on screen at every zoom. | Handles 8 px, hit margin 4.5 px, lines 1 device px | All four editors (M §5) |
| S8 | **Lines and handles are pin-sharp.** Overlay lines land exactly on device pixels. | Snapped to the pixel grid | Graphite overlays (M §5) |
| S9 | **Keys work during a drag.** Pressing or releasing Shift, Alt or Ctrl mid-drag changes the result at once. | Same frame | tldraw `Translating.ts` (M §1) |
| S10 | **Pointer input is complete.** Fast strokes don't skip, and pen pressure is read when present. | Coalesced events; pressure clamped 0..1 | tldraw, Excalidraw #12875 (N §4) |
| S11 | **Edits never break references.** Points have permanent ids, so a modifier or code that points at "point 7" keeps working after you insert or delete points. | Stable ids | Graphite ids; Penpot's index bugs (N §2) |
| S12 | **Combining shapes is exact or says so.** Booleans keep curves. If the exact method fails, a fallback runs and the shape is marked "approximated". | Area check on every result | O §1.7 |

**How we prove them.**
- A browser test suite drives real mouse moves and checks positions, undo counts and frame times. Chrome performance traces are used for S2 and S3.
- A **"feel checklist"** per tool covers what a test can't, and you sign it off by hand: does it feel like Figma?

---

## 2. Foundations every tool stands on (built once, used by all)

### 2.1 Shapes as data

```
Path = { closed, fillRule, points: [ { id, x, y, in:{dx,dy}, out:{dx,dy}, mode } ] }
mode = corner | smooth | symmetric | auto
```

- **Permanent ids.** Every point gets one, and only new points get new ids. Splitting a segment keeps both old ids, and deleting never renumbers (S11). The ids come from Graphite.
- **Handles are stored relative to their point,** so moving a point carries its handles for free. Graphite and Inkscape do the same.
- **Point modes.**
  - **corner:** the two handles move freely.
  - **smooth:** the handles stay in line but keep their own lengths.
  - **symmetric:** the handles mirror each other.
  - **auto:** the handles are computed from the neighbouring points. Dragging one turns the point into smooth.

  These follow Inkscape's ideas (N §2).
- **Basic shapes stay live.** A rectangle stays `{w, h, cornerRadius}` and a star stays `{points, inner, outer}`, so they remain editable settings. Flatten turns them into a Path.
- **Position is kept separate from the shape** (the transform from the layer work we already shipped). Resizing a basic shape changes its settings. Resizing a path moves its points. Stroke width never scales by accident (M §3).

### 2.2 The geometry kernel (runs in a background worker)

| Job | Library | Size | Licence |
|---|---|---|---|
| Union, subtract, intersect, exclude on curves | **Paper.js `paper/boolean`**, version pinned exactly | 22 KB | MIT |
| Outline stroke, offset path, simplify | **Paper.js `paper/offset`, `paper/smoothing`** | +14 KB | MIT |
| Fallback when Paper fails, and test oracle | **pathkit-wasm** (Skia PathOps), loaded only when needed | 135 KB | BSD-3 |
| Polygon booleans and offsets for generative work | **clipper2-ts** (replaces `clipper-lib`) | 31 KB | BSL-1.0 |
| Nearest point, split, length per curve | **bezier-js** | 8 KB | MIT |
| Pencil curve fitting | **Paper.js fit** or **fit-curve** | small | MIT |
| Pencil point reduction | **simplify-js** | 1 KB | BSD-2 |
| Variable-width stroke look | **perfect-freehand** (look only, never the saved shape) | 2 KB | MIT |
| Text shaping and letter outlines | **harfbuzzjs**, loaded when the Text tool is first used | 434 KB | MIT |
| Finding shapes under the cursor | **rbush** (live scene), **flatbush** (generated output) | 2–3 KB each | MIT / ISC |

Every boolean result is checked (S12):
1. Is every number finite?
2. Does the area make sense?

If a check fails, the kernel tries PathKit next. If that also fails, it uses Clipper on flattened curves and marks the result "approximated". We also keep a **test collection of awkward shapes**: overlapping circles, touching corners, self-crossing stars, letters and pencil strokes. It runs on every library update.

**What we write ourselves:**
- the Path model and converters;
- the kernel wrapper and its fallback chain;
- one flattener that knows the zoom;
- the point-in-shape and distance-to-stroke tests;
- the display scheduler (2.3);
- the overlay layer.

### 2.3 Display: three layers, so it is both crisp and instant

```
  ┌─────────────────────────────────────────────┐
  │ 3. Overlay: handles, guides, hover outline   │  ← redrawn every frame, pin-sharp
  │ 2. Live objects: what you are dragging now   │  ← Pixi SmoothGraphics, every pointer move
  │ 1. Settled artwork: everything else          │  ← drawn by the browser's Canvas 2D in a
  │    + sketch layers (p5, Canvas, Pixi)        │     worker at screen resolution, only the
  └─────────────────────────────────────────────┘     visible area, as we already do for sketches
```

- **When you grab something,** it is taken out of layer 1 and drawn live in layer 2, so only the one shape is redrawn per move (S2). On release it goes back into layer 1.
- **While zooming,** the existing picture is stretched (instant, slightly soft). When zooming stops, layer 1 is redrawn sharp (S3). Excalidraw works this way.
- **Why Canvas 2D for settled artwork:** it is the browser's own high-quality renderer (Skia). It gets every fill rule, dash and edge exactly right, and it already composites with our sketch layers the same way.
- **Why Pixi `SmoothGraphics` for live objects:** it is new in Pixi 8.23, which we already use. It gives smooth edges at any zoom and is fast to rebuild every move.

### 2.4 Input and gestures

- **Pointer capture** on press, so drags keep working outside the window.
- **Coalesced events** for full detail on fast strokes, except on iOS. **Predicted events** are used for the preview only (S10).
- **One state machine per tool:** Idle → Pointing → Dragging → Done, or Cancelled. The selection change and double-click are decided on release, so they never steal a drag (tldraw #9499).
- **History:** one mark at the start of a gesture, and Esc rolls back to it. A drag with no movement leaves no undo entry, and held keys merge into one step (S6).
- **Keys:** modifier keys re-run the current drag immediately (S9). Nudge keys read the physical Shift key, because of a known Shift timing problem (M pitfalls).

### 2.5 Hit testing: what did I click?

1. **Narrow down fast.** rbush finds the few shapes near the cursor.
2. **Check from the top down.** Walk them from top to bottom:
   - **Filled shapes:** a click inside counts.
   - **Unfilled shapes:** only a click near the line counts, within 4.5 screen px.
   - **Overlapping unfilled shapes:** the smallest one wins.
3. **Groups:** the first click selects the whole group, and a double-click goes inside.
4. **Sketch layers:** check whether the pixel under the cursor is see-through.

This follows tldraw's approach (ideas only) with Excalidraw's thresholds (MIT) (M §4, O §5).

### 2.6 Snapping

**What snaps to what:**
- Corners, centres and edge middles of other visible objects.
- Equal gaps between objects.
- Points on paths.
- The grid, which applies only when nothing else snapped.
- Angles, in 15° steps.

**How it behaves:**
- It catches at 8 px and lets go at 12, and ignores fast movement (S5).
- It runs in two passes: first find the snap, then draw every guide that lines up exactly.
- **Ctrl** turns snapping off while held, and **Shift** locks to one direction first.
- The snap targets are collected once at the start of a drag.

**Guides:** thin lines with small × marks, and distance labels in a small pill (Penpot).

**Known gap:** snapping while resizing a *rotated* selection is unsolved even in tldraw and Excalidraw. We turn it off for that case, as they do.

---

## 3. The tools, one by one

Each tool section gives:
- what it does;
- its exact controls;
- what we copy, and from whom;
- the **done when** list (on top of the rules in section 1).

### 3.1 Select (V)

| Action | Result |
|---|---|
| Click | Select the top object under the cursor (a group selects as a whole) |
| Shift+click | Add to or remove from the selection |
| Double-click | Go inside a group, or start point editing on a path, or text editing on text |
| Drag on empty space, **left to right** | Select objects fully inside the box |
| Drag on empty space, **right to left** | Select anything the box touches (Graphite) |
| Drag an object | Move it (and the whole selection) |
| Alt+drag | Duplicate while moving |
| Shift while dragging | Lock to horizontal, vertical or 45° |
| Corner handle | Resize. Shift keeps the proportions and Alt resizes from the centre. Dragging past the opposite edge flips |
| Side handle | Resize one direction only |
| Just outside a corner | Rotate. Shift snaps to 15° and the angle is shown |
| Arrow keys | Nudge 1 px, or 10 with Shift (one undo step per hold) |
| Esc | Cancel the drag, or clear the selection |
| Ctrl+G / Ctrl+Shift+G | Group / ungroup (already built) |

**Copied from:** tldraw's state machine and select-on-release (ideas); Graphite's box direction and pivot (MIT/Apache); Excalidraw's handle sizes per device (MIT).

**Done when:**
- every row above works, including on rotated and grouped objects;
- the handles thin out on tiny objects (tldraw `isTinyX`);
- the cursor turns with the object.

### 3.2 Edit points (A)

| Action | Result |
|---|---|
| Click a point / handle | Select it. Shift adds to the selection; a box or lasso selects many |
| Drag a point | Move it (and every selected point). Its handles come along |
| Drag a handle | Change the curve. The other handle follows the point's mode |
| Alt+drag a handle | Break the pair: this handle only |
| Double-click a point | Switch between smooth and corner |
| Ctrl+click a segment | Add a point there **without changing the shape** (de Casteljau split, Graphite) |
| Ctrl+drag a segment | Bend the segment directly |
| Delete | Remove the point **while keeping the shape** (Penpot: exact un-split first, then curve fit) |
| Ctrl+Delete | Remove the point and let the shape change |
| Shift+Delete | Break the path at the point |
| J / Ctrl+J | Join two ends with a line / merge two ends into one point |
| K | Separate a point into two open ends |
| X / C | Make corner / make curve |
| Arrows | Nudge the selected points |

**Copied from:** Graphite's path tool (MIT/Apache), Penpot's delete and join (MPL, ideas and maths), Inkscape's point types (ideas).

**Done when:**
- deleting a point that was just added gives back **exactly** the original curve;
- snapping points to other points works within 10 screen px;
- shapes inside rotated groups edit correctly (Graphite #4213).

### 3.3 Pen (P)

| Action | Result |
|---|---|
| Click | Sharp point |
| Press and drag | Smooth point: you pull out the handle and the other side mirrors it |
| Shift while dragging | Snap to 15° angles |
| Alt while dragging | Break the mirror, so only this handle moves |
| Ctrl while dragging | Lock the angle and change only the length |
| Space while dragging | Move the whole point instead of the handle |
| Tab while dragging | Swap which handle you're pulling |
| Click the last point | Turn the next segment's start into a corner |
| Click near the first point (5 px) | Close the shape. Dragging at that moment shapes the closing curve |
| Click another path's end | Join the two paths |
| Start on an existing open end | Continue that path |
| Ctrl+Z while drawing | Remove the last segment and **keep drawing** |
| Enter / Esc | Finish / cancel only the segment in progress |

**What you see while drawing:**
- The next segment is previewed as the real final curve.
- A dashed guide shows while an angle is locked.
- The angle and length appear by the cursor.
- The cursor changes to "close" over the first point and to "join" over an end.
- Only the handles next to where you're drawing are shown.

**Copied from:** Graphite's pen (MIT/Apache), which is the richest and closest to Figma and Illustrator habits. The angle and length readout comes from Inkscape (idea).

**Done when:**
- every row works;
- a fast click never turns into a drag (S1, S4);
- holding Ctrl from Ctrl+Z doesn't lock the next segment (Graphite's suppress rule).

### 3.4 Pencil (N)

**How it works:**
1. **While drawing,** you see a smooth stroke immediately: the raw input with light smoothing.
2. **When you release,** the stroke goes through four steps:
   1. Remove jitter (simplify-js).
   2. Find intentional sharp corners, any turn over 60°.
   3. Fit a few clean curves between the corners (Paper.js fit).
   4. Set how closely the curves follow your hand by zoom: zoomed in follows closely, zoomed out is smoother (Inkscape).
3. **The result is a normal editable path** with few points, smooth points along curves and corner points at corners.

**Extras:**
- **Shift** draws straight segments inside a pencil stroke (tldraw idea).
- **Ending near the start** closes the shape automatically, once the stroke is long enough.
- **Pressure** (with a stylus) becomes a width profile along the path, drawn with perfect-freehand. The shape itself stays an ordinary editable path.
- A **Smoothness** slider in the tool options.

**Done when:**
- a circle drawn by hand becomes 4–8 points, not hundreds;
- a drawn square keeps its 4 corners;
- fast scribbles don't lose detail (coalesced events);
- a single tap makes a dot.

### 3.5 Rectangle (R), Ellipse (O), Polygon / Star (Y)

| Action | Result |
|---|---|
| Drag | Draw from corner to corner |
| Shift | Square, circle or regular shape |
| Alt | Draw from the centre |
| Space while dragging | Move the shape being drawn |
| Click without dragging | Place a default-size shape |

**Live settings in the inspector and as handles on the canvas:**
- **Rectangle:** corner radius.
- **Ellipse:** start and end angle (arcs, pies).
- **Polygon:** number of sides.
- **Star:** number of points and inner radius.

All of these can be animated and driven, like any setting.

**Done when:** shapes snap while being drawn, and every live setting has a canvas handle.

### 3.6 Text (T)

| Action | Result |
|---|---|
| Click | A text box that grows with the text |
| Drag | A fixed-width text box that wraps |

**Settings:** font, size, weight, alignment, letter spacing and line height. Variable fonts get their axes as sliders.

**How it works:**
- The text is shaped by HarfBuzz into **letter outlines**, so every modifier, boolean and code step can treat the letters as shapes (15 §3).
- Editing the text keeps everything downstream connected. This is the "FLOW → FLUX" example.

**Fonts:** a small built-in set plus your local fonts. Inter is the default, per the design system.

**Done when:** typing feels like a normal text box, and modifiers update live as you type.

### 3.7 Hand and zoom (Space, H, Ctrl+scroll)

- Space+drag pans; Ctrl+scroll zooms around the cursor; pinch zooms on a trackpad.
- Shift+1 fits everything and Shift+2 fits the selection.

**Done when:** pan and zoom run at 60 fps, and the picture is sharp 150 ms after zooming stops (S3).

### 3.8 Shape operations

| Operation | How | Live or permanent |
|---|---|---|
| Union / Subtract / Intersect / Exclude | Select shapes, then use the toolbar buttons | **Live by default:** a "Boolean" modifier that points at the other shapes, so editing them updates the result. **Flatten** makes it permanent |
| Cut (scissors) | Click a point or segment on a path | Permanent |
| Join | J / Ctrl+J (3.2) | Permanent |
| Outline stroke | A menu command: the stroke becomes a filled shape | Permanent; also available as a live modifier |
| Offset path | A modifier with a distance setting | Live |
| Flatten | A menu command: bakes everything into a plain path | Permanent |
| Later: Shape builder | Click regions of overlapping shapes to merge or remove them (path-bool `getFaces`) | Permanent |

**Done when:** every result is checked (S12), and the awkward-shapes test collection passes.

### 3.9 Precision helpers

| Helper | What |
|---|---|
| Snapping | 2.6 |
| Typed numbers | X, Y, W, H and rotation in the inspector accept maths (`120+40`, `50%`) |
| Smooth / corner | 3.2 |
| Align and distribute | Left, centre, right, top, middle, bottom; distribute and tidy spacing |
| Distance labels | While dragging, the distances to neighbours are shown in pills (Penpot) |
| Later: G/R/S | Blender-style move, rotate and scale by typed amounts (Graphite) |

---

## 4. How drawn shapes join the rest of the plan

Every tool creates an **object** from [15](15-how-everything-connects.md). The table shows what happens when you do something with one.

| You do | It becomes |
|---|---|
| Draw a rectangle | A Shape object, `Rectangle(w, h, radius)`. Every number is a Param that can be keyed, driven or linked |
| Draw with the pen or pencil | A Shape object with a Path. Its points have permanent ids that code and modifiers can refer to |
| Union two shapes | A Boolean modifier on the first shape that **refers** to the second, so editing either one updates the result |
| Type text | A Text object whose letters are shapes that flow into modifiers |
| Drag a handle | Edits the Param behind it. If that Param is driven (by a behaviour or code), the handle shows the current value and asks before overriding it |

---

## 5. All the phases

[15](15-how-everything-connects.md) §12 listed 8 steps. This list replaces it, with drawing given its full weight. Each phase is planned in detail, built, tested against section 1, stress-tested with the break-ui pass, signed off by you, and committed before the next one starts.

| Phase | Builds | You can then | Main sources |
|---|---|---|---|
| **1. Foundations** | Document v2 (objects, Params, ops, undo per gesture); the Path model with permanent ids; the geometry worker (Paper booleans/offset, clipper2-ts, bezier-js, rbush) with the awkward-shapes tests; the 3-layer display; the input and gesture system; old projects migrate | Open every old project unchanged; see one test shape stay crisp from 1% to 6,400% | O, M §1, 15 §3–7 |
| **2. Select and basic shapes** | Select tool (3.1), Rectangle/Ellipse/Polygon/Star (3.5), Hand/Zoom (3.7), snapping (2.6), nudge, typed numbers, align/distribute, distance labels; the app opens on an empty artboard | Draw and arrange a precise layout, as in Figma | M, tldraw, Graphite, Excalidraw |
| **3. Pen and point editing** | Pen (3.3), Edit points (3.2), point snapping, Cut, Join | Draw any outline: a logo, a letter, a leaf | N, Graphite, Penpot |
| **4. Modifiers** | Object pipelines; the first ~15 modifiers (Repeat ×3, Scatter ×2, Jitter, Noise warp, Twist, Smooth, Rough, Offset…); chips on layer rows; inspector sections | Draw a shape and make many of it | 15 §3, Cuttle, Graphite |
| **5. Drivers** | Right-click any value: Oscillate, Noise, Random per copy, Gradient, Stagger, Link, Formula, Code | Make it move and vary without code | 15 §4, Cavalry |
| **6. Pencil and shape operations** | Pencil (3.4) with pressure; Union/Subtract/Intersect/Exclude as live modifiers; Outline stroke; Offset; Flatten | Sketch by hand; build complex shapes from simple ones | N §4, O §1–2 |
| **7. References, nodes, code** | Objects using each other (Along path, Boolean with, Scatter onto); the whole-document node graph; code modifiers and generators; View code/Fork; the live code view of the whole artwork; sketches reading drawn shapes | The flower-hill example end to end | 15 §5–6 |
| **8. Text and particles** | Text tool (3.6) with HarfBuzz; text as shapes; particles from shapes | Type a word, emit particles from it, change the word | O §3, 15 §8 |
| **9. Copies and finishing** | Select a single copy, per-copy overrides, Bake to shapes; images; Shape builder; G/R/S | Hand-tune generated work | 15, Apparatus, Graphite |

**Why this order:**
- **Phases 2–3 come first** because every generative step needs good shapes to start from.
- **Phases 4–5 come next** so that the generative payoff (one thing, then many; still, then moving) arrives as early as possible.
- **Pencil and booleans come in 6,** once modifiers exist. That way booleans can be live modifiers from the start instead of being rebuilt later.

**Each phase ends with:**
- automated tests (unit plus in-browser) for its tools and the section 1 rules;
- a performance trace (S2, S3);
- the break-ui stress pass (worst-case shapes, huge counts, tiny and huge zoom);
- your hands-on feel check;
- one commit, by you only.

---

## 6. What we use, ideas vs code

| Project | Licence | We take |
|---|---|---|
| Graphite | MIT or Apache-2.0 | **Code and ideas:** pen rules, path editing, point ids, snapping hysteresis, sharp overlays, box direction |
| Excalidraw | MIT | **Code and ideas:** snap caching, two-pass guides, hit thresholds, zoom re-render rule |
| Penpot | MPL-2.0 | **Ideas and maths:** shape-keeping delete, join/merge/separate, distance labels, smooth tangents |
| tldraw | Own licence (needs a key) | **Ideas only:** select state machine, speed-gated snapping, hit testing, pencil straight runs |
| Inkscape | GPL | **Ideas only:** point modes, zoom-aware pencil fitting, angle and length readout |
| Paper.js, bezier-js, fit-curve, perfect-freehand, simplify-js, rbush, flatbush, harfbuzzjs | MIT / BSD / ISC | **Used as libraries** |
| clipper2-ts, pathkit-wasm | BSL-1.0 / BSD-3 | **Used as libraries** |

---

## 7. Risks and what we do about them

| Risk | Plan |
|---|---|
| Paper.js 1.0 is a fresh release candidate, changing fast with one main author | Pin the exact version, check every result, keep the PathKit fallback, and re-run the awkward-shapes tests on every update |
| Redrawing settled artwork in the worker is too slow on huge scenes | Draw only the visible area, in tiles if needed; move heavy animated layers to SmoothGraphics permanently (O §4.3) |
| Snapping on rotated resizes | Off for that case, as in tldraw and Excalidraw |
| HarfBuzz is large (434 KB) | Loaded only when Text is first used |
| Document v2 breaks old projects | Migration plus a test that opens every saved example and compares pixels |

---

## 8. Honest check: what is missing and what is too much

### Missing from the plan (added here)

| Gap | Why it matters | Where it goes |
|---|---|---|
| **Fast playback of many animated copies** | The 3-layer display (§2.3) is designed for editing. A Repeat of 5,000 copies with per-copy drivers changes every frame, and redrawing all of it in Canvas 2D every frame will be too slow. Cavalry, Figma and Graphite all draw on the GPU. | Phase 4: animated generative objects draw through Pixi (instanced or `SmoothGraphics`), the escalation path in O §4.3. Benchmark: 5,000 animated copies at 60 fps. |
| **Style model** | Today a shape has only stroke, fill and width. Real work needs gradient fills, several fills and strokes, caps, joins, dashes, variable width and blend modes per object. | Phase 2 (basic) and Phase 6 (gradients, multiple strokes, variable width). |
| **Effects (blur, glow, shadow, grain)** | The flower example used "glow", and generative art leans heavily on glow and grain. Nothing in the plan draws them. | Phase 6: Pixi filters per object or group, exported the same way. |
| **SVG import and paste** | Shapes from Figma, Illustrator or the web should paste in as editable paths. This is the fastest way to bring in a logo. | Phase 3, next to the pen (Paper `parseSVGPath`). |
| **Animating a shape itself** | Keyframing the points of a path and morphing one shape into another is standard in After Effects and Cavalry. Our tracks only cover numbers. | Phase 5 (drivers): path keys, plus a Morph modifier. |
| **Keeping exports working** | Video, PNG, SVG and the web page must render the new document. That is not written into any phase. | A rule for every phase: exports pass, preview equals export. |

### Too much (cut or deferred, based on the research and on this being a personal tool)

| Item | Why it is too much now | Decision |
|---|---|---|
| Collaboration-ready ops (research 06) | Single user (personal scope). | Keep ops for undo and the evaluator; skip all collaboration work. |
| PathKit fallback plus Clipper area guard plus fuzz corpus | Three layers of safety before a single boolean has failed. | Start with Paper and a small awkward-shapes test set. Add PathKit only if real failures appear. |
| Engine extras from research 07: cold LRU cache, signature hashing, runtime graph expansion, fields, list lifting, simulation zones | Built for huge graphs. Our documents are small, and per-copy drivers cover most of what fields do. | Version-based caching only. Add the others only when a real case needs them. |
| Tiled raster scheduler | Penpot needs it for very large documents. | Draw the visible area in one piece first; tile only if measured slow. |
| Graphite "awake" snap targets, G/R/S, Shape builder | Power-user features. | Phase 9 or later. |
| 200+ modifiers | Collecting the list is useful, but building it is not. | Build about 15, then add one at a time as artwork needs them (the one-file modifier format makes this cheap). |
| Two-way editing of generated code | No tool does this reliably (Apparatus warning). | The code view stays read-only plus "Convert to code". |
