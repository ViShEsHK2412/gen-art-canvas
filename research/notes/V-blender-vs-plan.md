# V. Blender against plans 15, 16 and 17: what to take

*Written 2026-12-09. Blender is GPL-2.0-or-later, so **we take ideas only and never code**. The one exception is noted in §2.2: a BSD-3 library that Blender bundles.*

**Sources.**
- **Manual:** the source of the Blender manual (`projects.blender.org/blender/blender-manual`, HEAD `d8905a4`, 2026-12-09), sparse-cloned to the scratchpad. A path written `manual/x/y.rst` is the page `https://docs.blender.org/manual/en/latest/x/y.html`. Fetching docs.blender.org and developer.blender.org directly returned HTTP 403, so every fact here was read from the manual source.
- **Code:** a Blender source clone (`fddb82e`, 2026-12-08), read with `git show`.
- **Library maturity:** npm registry data (first published date, last publish date, weekly downloads), fetched 2026-12-09.
- **Labels:** "INFERENCE" marks my own judgement.

**Not repeated here** (already covered in A §4, 07, 08, D and P): lazy functions, fields engine, zones, simulation caching, the pylike driver fast path, and the Geometry Nodes, Grease Pencil and mesh node lists.

---

## 0. Summary table

Verdicts: **Adopt** (take as is), **Adapt** (take in changed form), **Have** (already in the plan), **Skip**. "Ph" is the phase in 16 §5.

| Blender feature | What it does | Our plan now | Verdict | Ph |
|---|---|---|---|---|
| GP point attributes: radius in world units, opacity, vertex colour, rotation, `delta_time` | Per-point look and timing on every stroke | Path points have x, y, handles and mode; width profile only from pressure | **Adapt**: optional per-point `width`, `opacity`, `color`, `t` channels on Path | 3/6 |
| GP `fill_id` | Several curves filled together as one region (holes) | `fillRule` per Path | **Have** (compound path) | 2 |
| GP active smoothing (converging window) | Live stroke settles towards its fitted curve, with no jump on release | Pencil: "raw input plus light smoothing", then fit on release | **Adopt** (idea) | 6 |
| Curve Draw: Refit with corner angle (curve_fit_nd, **BSD-3**) | Fits Béziers with corners kept | Paper.js fit or fit-curve, plus simplify-js | **Adopt** (port curve_fit_nd) | 6 |
| Stabilise stroke (radius, factor) | Lazy-mouse smoothing | Not planned | **Adopt** (lazy-brush) | 6 |
| Pressure curve, angle-based width, per-stroke vs per-point randomise | Brush expressiveness | Pressure to width only | **Adapt** | 6 |
| Redo panel after Curve Draw (Error, Corner angle) | Re-fit the last stroke after drawing it | Smoothness slider set *before* drawing | **Adopt** | 6 |
| Fill tool (Delaunay or pixel, gap closure, drag across regions) | Paint-bucket regions formed by strokes | Shape builder in phase 9 | **Adapt**: add gap closure and drag-to-merge | 9 |
| Material line type Dots/Squares with placement and randomise | Stipple and stamp strokes | Not planned | **Adopt** as a stroke paint mode | 6 |
| GP layer masks: a list per layer, each invertible, any layer can mask | Flexible masking | One mask per layer (chunk B) | **Adapt**: a mask list | 6 |
| GP modifier influence filters and custom curve along the stroke | Limit any modifier to a part of the art | No | **Adopt** ("Affect" section) | 4 |
| GP Build (natural drawing speed), Time Offset, Noise stepped, Multiple Strokes, Envelope | Draw-on, per-copy loops, boiling lines | Trim path; Oscillate | **Adopt** 4 of them | 4/5 |
| GP visual effects (Blur, Colorize, Flip, Glow, Pixelate, Rim, Shadow, Swirl, Wave) | Whole-object raster effects | Style stack plus 10 blocks | **Have** (all are recipes) | 6 |
| Handle types Auto, Vector, Aligned, Free, with auto-conversion on drag | Point modes | corner, smooth, symmetric, auto | **Adapt**: add the conversion rules; no Vector | 3 |
| Curve Pen extras (move adjacent handle, close on press or click, double-click cycles type) | Pen polish | Graphite-style pen | **Adopt** 3 small rules | 3 |
| Proportional editing (8 falloffs, wheel radius, connected only) | Soft-select many points | No | **Adopt** | 3 |
| Snap Base (B), add snap points (A), edge perpendicular, Individual Origins pivot | Precise transforms | 2.6 snapping | **Adopt** Individual Origins; the rest in 9 | 2/9 |
| Instances vs Realize; processing unique geometry once | Speed at 100k copies | Copies plus Bake to shapes | **Have**; adopt the rule "never realise implicitly" | 4 |
| ID vs Index (stable id, falls back to index) | Per-copy identity that survives edits | (object, copy number) | **Adapt**: optional stable `id` | 4 |
| Geometry randomisation debug toggle | Catches code that depends on element order | Not planned | **Adopt** in tests | 1 |
| Link-drag search, drop node on wire, Swap node, mute links, hide unused sockets | Node speed | xyflow editor | **Adopt** | 7 |
| Socket inspection, node warnings, timings overlay, viewer slots 1–9 | Debugging graphs | Thumbnails and errors (§13) | **Adopt** inspection and timings | 7 |
| Group interface: subtype, soft min/max, description, panels with toggle, "Default Input = Index" | Param metadata | `params` declaration | **Adopt** fields | 4 |
| Gizmos that propagate through math to the source value | Handles work through links | Handles bound to Params | **Adopt** for Link and Formula | 5/7 |
| Node tools (a node group run once as an operator with a redo panel) | The same logic, live or one-shot | Modifiers live; Bake | **Adapt**: "Apply once" | 7 |
| Driver = variables + expression + mapping curve; Sum/Avg/Min/Max; fallback value | Rich links | Link, Formula | **Adapt**: mapping curve and fallback | 5 |
| F-curve modifiers (Noise, Cycles, Stepped, Limits, Envelope, Generator; influence; frame range) | Layer procedural motion **on top of** keys | One driver only; keys *or* behaviour | **Adopt**: a modifier stack on the driver result (**changes a decision**) | 5 |
| Interpolation per key: Constant, Linear, Bézier plus Penner easings with Back and Elastic settings | Easing presets | Easing curves | **Adopt** (d3-ease) | 5 |
| Cycle-aware keying; Repeat with Offset | Perfect loops | Presets must loop (17 §2.2-9) | **Adopt** | 5 |
| Shape keys (relative and absolute) | Morph targets | Path keys plus Morph modifier | **Adapt**: shapes as 0..1 Params | 5 |
| Actions and slots, NLA | Reusable clips | — | **Skip** (maybe later) | – |
| Compositor nodes: Kuwahara, Glare (streaks, ghosts), Lens distortion, Defocus, Inpaint | Image looks | 10 blocks | **Adapt**: add Kuwahara; glare streaks as a recipe | 9 |
| Assets: catalogs extend the Add menus; Link vs Append; Essentials are node groups | Preset and modifier library | 17 §2 presets | **Adopt** | 4 |
| Adjust Last Operation (F9), Undo History, Menu Search (F3), Quick Favourites (Q) | Operator UX | Undo per gesture | **Adopt** F9 and F3; Q later | 2 |

---

## 1. Grease Pencil v3: Blender's 2D drawing system

### 1.1 Data model

**Strokes are a curves geometry with named attributes.**
- *Point* attributes found in the source: `position`, `radius`, `opacity`, `vertex_color`, `rotation`, `delta_time`.
- *Curve* attributes: `cyclic`, `material_index`, `start_cap`, `end_cap`, `fill_color`, `fill_opacity`, `fill_id`, `softness`, `u_scale`, `aspect_ratio`, `init_time`, `hide_stroke`, `curve_type`.
- Sources: `source/blender/blenkernel/BKE_grease_pencil.hh` (the radius, opacity and colour accessors, about lines 195–240) and the attribute names used in `editors/sculpt_paint/grease_pencil/paint.cc`.

**Two design decisions in that header matter for us.**
1. **Radius is stored per point, in world units.** The header says: "Grease Pencil 3, the radius is no longer stored in `px` space, but in blender units… there is no longer a stroke 'thickness' attribute, the radii are directly stored on the points." Blender changed units in 4.3, which forced a legacy conversion factor. **Lesson:** our width profile must live in document units from day one, never in screen px.
2. **Colour is a base style plus a per-point layer.** Vertex colour is "mixed on top of the base material stroke color". The material (≈ our Style) is shared, and the per-point colour layers over it.
   - **Our fit:** our Style stays per object, and an optional per-point `color` and `opacity` channel layers on top. That is what makes "gradient along a hand-drawn stroke" or "random colour per point" possible without new Style kinds. Every channel stays a Param that can be driven per copy (15 §3.3).

**Fill groups.** `fill_id` triangulates several curves together, so holes work (`BKE_grease_pencil.hh` `FillCache`). We already have this as a compound Path with `fillRule`.

**Recorded timing.** The pen records `init_time` per stroke and `delta_time` per point (`paint.cc` lines 414, 510). The **Build** modifier's "Natural Drawing Speed" replays strokes at the speed they were drawn (`manual/grease_pencil/modifiers/generate/build.rst`).
- **Adopt:** the pencil stores `t` per point (cheap). Trim path then gains a "natural speed" timing.
- This gives a unique generative-art look: the hand-drawn line redraws itself the way you drew it.

### 1.2 Draw tool: how strokes are made smooth

**Brush settings** (`manual/grease_pencil/modes/draw/brushes/draw.rst`):
- Pressure curves for size and strength.
- "Angle/Factor": thickness depends on stroke direction (calligraphy).
- Spacing.
- **Active Smooth**: smoothing while drawing.
- **Post-processing** on release: smooth iterations, subdivide, simplify, trim stroke ends, **outline** (convert to a filled outline), and curve type (Catmull-Rom, Poly, Bézier, NURBS).
- **Randomize** per point or per stroke: radius, strength, hue, saturation, value, jitter.
- **Stabilize Stroke**: radius ("minimum distance from the last point before the stroke continues") and factor.

**How Active Smooth works** (read in `paint.cc` `active_smoothing`, ideas only):
1. Work on a sliding window of the latest unsettled input points.
2. Detect corners (angle threshold 0.6 rad).
3. Pre-blur 3 times, then fit cubic curves with an error of 5 px × the smooth factor, keeping the corners.
4. Sample the fit and morph the raw points onto it.
5. Average each point's successive fits.
6. Points that move less than 0.1 px count as **converged**. They are frozen and the window shrinks.

**Why it matters:** our plan (16 §3.4) shows a lightly smoothed preview and then fits on release, so the stroke visibly *jumps* on release. Blender's converging window makes the live stroke settle into nearly its final shape *while you draw*. The work is bounded because frozen points leave the window. **Adopt this design**; it serves S1 ("what you see is where it lands").

**Fill tool** (`manual/grease_pencil/modes/draw/tools/fill.rst`):
- **Two solvers:**
  - Delaunay: exact, works on the geometry.
  - Pixel: rasterise, then flood-fill.
- **Gap closure**, so open regions still fill:
  - "Radius" mode joins nearby open ends.
  - "Extend" mode lengthens open ends until they hit another stroke.
- **Drag across several regions** to fill them all as one merged shape.
- **Fill guides** with Alt-drag.
- **"Inverted"** fills the outside.

**For us:** 16 §3.8 schedules a "Shape builder" for phase 9. Make it this tool, as one *Region fill*:
- click a region, or drag across several to merge them;
- gap closure via "Extend";
- the result is a live Boolean when the regions come from shapes, else a Path.

### 1.3 Materials, which map to our Style stack

From `manual/grease_pencil/materials/properties.rst`:
- **Stroke and Fill parts:** each can be switched on or off. Stroke styles are Solid or Texture; fill styles are Solid, Gradient (linear or radial) or Texture.
- **Holdout:** "Makes the stroke act as a mask, removing colour from underlying strokes." This is our "clip outside" plus an erase blend.
- **Line Type Dots/Squares:** stamps a shape along the stroke.
  - Placement: Count per segment, Radius (spacing as % of diameter) or Density per length.
  - Alignment: Path, Object or Fixed.
  - **Randomize** size, strength, rotation, hue, saturation, value, with a noise scale.

**Verdict:** add **"Stamp" as a stroke paint mode** (shape: dot, square or any object reference) with placement and per-stamp randomise. This one setting gives stipple, beads, dashed-dot and confetti strokes. P and S list nothing equivalent.
- **Code:** our own style compile step (17 §3). It is the Repeat-along-path logic applied inside the style, so there is no new engine work.

### 1.4 Layers and masks

From `manual/grease_pencil/properties/layers.rst`:
- Layers and groups have a blend mode, opacity, tint colour, a thickness offset and their own transform.
- "**There are no special mask layers**, any layer can act as a mask for other layers."
- A mask is a **list** of layers, each with Invert, and masks use the layers' blend modes and opacity.
- "Autolock inactive layers", "Fade inactive layers" overlay.

**Verdict:**
- Chunk B shipped one mask per layer. Generalise it to a **mask list with invert per entry**. The list is combined; INFERENCE: intersection is the usual default.
- **Fade inactive layers** (an overlay, about one hour of work) is worth adopting for drawing on top of busy generative art.

### 1.5 Modifiers: what is new to us

The 27 Grease Pencil modifiers are listed in P. These are the **mechanisms** P did not capture:

- **Influence filters** (`manual/grease_pencil/modifiers/introduction.rst`): most modifiers can be limited by layer or group, material, pass index or vertex group, each invertible. There is also a **Custom Curve**: "how the modifier's influence varies along each stroke from start to end".
  - **Adopt** as a standard "Affect" section on every modifier, with two settings:
    - a selection (by tag, by style or by copy range);
    - a falloff curve along the path.
  - **Code:** one shared helper.
- **Noise, Randomize: Steps** ("New random value at defined steps", `deform/noise.rst`). This is the hand-drawn "boiling line" look. Our Noise driver should have a `step` (hold for N frames) option. Cheap, and very common in motion-design work.
- **Time Offset** (`edit/time_offset.rst`): per-copy time offset, scale and modes Regular, Reverse, **Ping Pong**, **Fixed Frame** and Chain, with **Keep Loop**.
  - Our *Stagger* is the per-copy offset. Add **loop modes (repeat, ping-pong, hold)** to Stagger so 5,000 copies loop seamlessly.
- **Multiple Strokes** (parallel copies with fade of width and opacity) and **Envelope** (connect every n-th point). Both are cheap path modifiers that give strong looks. Add them to the phase-6 wave.
- **Apply** on a modifier "converts the strokes… and deletes the modifier". Blender warns that applying a non-first modifier ignores stack order.
  - **For us:** Apply is allowed only for the first modifier, or it bakes the whole stack up to that point. This is a known trap, and avoiding it is free.

### 1.6 Visual effects

The visual effects are Blur, Colorize (greyscale, sepia, **duotone**, custom), Flip, Glow (luminance or colour threshold, "Glow Under"), Pixelate, Rim, Shadow (with blur and a **wave**), Swirl and Wave distortion (`manual/grease_pencil/visual_effects/*.rst`).

Blender itself says they are "best fit for quick viewport visualization… for more precision… use the Compositor" (`introduction.rst`). They also act on the whole object only, with no layer or material filtering.

**Verdict: already have.** Every one is a recipe from our 10 blocks (S §2.3) or our style clip/feather/offset. Two small details are worth copying:
- Glow's **colour-key mode**: glow only where the colour matches. It is a colour-matrix mask feeding the blur.
- Shadow's **pivot object**: rotate the shadow around another object, which works naturally as a Param link.

---

## 2. Curves and editing tools

### 2.1 Handle types vs our point modes

From `manual/modeling/curves/structure.rst`:

| Blender type | Behaviour | Conversion on drag | Ours |
|---|---|---|---|
| Automatic | Smoothest curve, computed | → **Aligned** | auto → smooth (already planned) |
| Vector | Points at the neighbour (straight segment that stays straight) | → **Free** | corner with zero-length handles (INFERENCE: equivalent for straight edges) |
| Aligned | Collinear, separate lengths | — | smooth |
| Free | Independent | — | corner |

Blender has no *symmetric* type; Illustrator and Inkscape do, and we keep it.

**Adopt** the rule that **a computed type silently converts to a manual type when touched**. That keeps auto points "sticky" until you edit them. Our plan already has this for auto; also apply it to straight corners.

**Pen extras** (`manual/modeling/curves/tools/pen.rst`):
- **Ctrl-drag a handle moves the adjacent point's near handle.** It fixes the previous segment without switching tools.
- **Close Spline Method: On Press vs On Click.** On Press lets you drag to shape the closing curve, which our plan already wants (16 §3.3).
- **Double-click a point cycles its handle type.**
- Alt locks the handle angle (ours is Ctrl).

Add the first and third to phase 3.

### 2.2 Freehand drawing: Curve Draw and its fitter

**Curve Draw** (`manual/modeling/curves/tools/draw.rst`):
- Bézier fitting with a **Tolerance**.
- **Method: Refit** ("gives best results") or Split.
- **Detect Corners** above an angle.
- Taper start and end, pressure radius.
- After drawing, **Error, Fit Method, Corner Angle and Cyclic stay editable in the redo panel.**

**The fitter is reusable.** Blender's `extern/curve_fit_nd/` is **BSD-3-Clause**: "Copyright (c) 2016, DWANGO Co., Ltd.; Copyright (c) 2016, Campbell Barton", upstream `github.com/ideasman42/curve-fit-nd` (`README.blender`). It is about 4,000 lines of C:
- `curve_fit_cubic.c`;
- `curve_fit_cubic_refit.c` (refit with `corner_angle`);
- `curve_fit_corners_detect.c`.

It is not GPL, so we may port it.

**Pick for pencil fitting:** port `curve_fit_cubic_to_points_refit` plus `curve_fit_corners_detect` to TypeScript, or compile the C to WASM.
- **Maturity:** shipped in Blender since 2016 (the copyright year) behind Curve Draw and Grease Pencil, i.e. millions of users for about 10 years. I found no standalone test suite in `extern/`; INFERENCE: it is covered only through Blender's own tests.
- **Fallback:** keep Paper.js `fit` (a dependency already, published since 2013, 317k downloads/week) for test comparison.
- **What it replaces:** 16 §3.4 steps 1–3 (simplify-js, then 60° corner detection, then Paper fit) become one proven fitter that keeps corners.

**Redo panel for the pencil:** keep the raw samples of the *last* stroke until the next operation. Changing Smoothness or Corner angle in the floating panel re-fits it. Pre-setting a slider before you draw is guesswork; adjusting afterwards is direct.

**Stabiliser:** **lazy-brush** (MIT, 2018, version 2.0.2, 61k downloads/week, last release 2024-09) implements exactly radius-plus-factor lazy-mouse smoothing. Use it as a dependency. It is small and stable; there is little left to maintain.

### 2.3 Proportional editing, and its link to our Falloff driver

From `manual/editors/3dview/controls/proportional_editing.rst`:
- Transforming selected points also moves nearby unselected ones, by distance.
- The radius changes with the **mouse wheel during the drag**.
- **Falloffs:** Constant, Random, Linear, Sharp, Root, Sphere, Smooth, Inverse Square (Shift-O pie menu).
- **Connected Only** spreads the falloff along topology. For us that means along the path, not across space.
- **Projected from View.**
- It also works in object mode, moving neighbouring *objects*.

**Adopt in phase 3** for Edit points: toggle with O and the wheel changes the radius. "Connected only" means distance along the path.

**Unify one Falloff type** with these 8 shapes plus a custom curve, used by:
- proportional editing;
- the Falloff driver (17 §1.2 item 3);
- the modifier influence curve (§1.5).

**Code:** the curve shapes are one-line formulas, so we write them; d3-ease supplies smooth and sine shapes. In object mode, proportional editing on *copies* writes sparse per-copy overrides (phase 9).

### 2.4 Snapping and pivot

From `manual/editors/3dview/controls/snapping.rst`, `manual/modeling/transform/modal_map.rst` and `pivot_point/*.rst`:
- **Snap Base:** Closest, Center, Median or Active, plus **B during a transform** to pick the base point by hand.
- **A during a transform** marks several snap targets and snaps to their average ("marking a target more than once gives it more weight").
- **Edge Perpendicular** and Edge Center targets.
- **Increment** vs absolute grid.
- **Snap affects** move, rotate or scale.
- **Pivot:** Bounding Box Center, 3D Cursor, **Individual Origins** ("transforms each item around itself"), Median, Active Element.

**Verdict:**
- **Individual Origins** in phase 2: rotating or scaling 30 selected shapes each about its own centre is a constant need in pattern work. A toggle on the transform.
- **Snap Base (B)** and **edge perpendicular** in phase 9 (power features, as 16 §8 says).
- Skip the 3D cursor; INFERENCE: our "Active" pivot covers it.

---

## 3. Geometry Nodes for 2D, curves and instances

### 3.1 Instances and realised geometry

From `manual/modeling/geometry_nodes/instances.rst` and `performance.rst`:
- An instance is a reference plus a transform.
- "Almost all nodes that process geometry do so by processing each **unique** geometry separately… String to Curves… each unique character only has to be processed once."
- "Use Realize Instances only when necessary… Perform operations on instances before realizing them."
- Instances nest; only 8 levels can be displayed.

**For us (16 §8, the 5,000-copy gap):**
- The evaluator's output for a Repeat should be **one source geometry plus a transforms/attributes array**, never N paths, unless a later modifier needs per-copy shapes.
- **Rule: modifiers declare whether they need realised input.**
  - Jitter, Noise warp and Boolean need it.
  - Transform, Colour-per-copy and Stagger do not.
- The evaluator realises only at the first modifier that needs it, and the inspector shows a small "realised: 5,000 paths" note so the cost is visible.
- The instance array maps straight onto GPU instancing in Pixi, a dependency we already have.
- **Text:** shape each glyph once and instance it, as Blender does for String to Curves.

### 3.2 Index and ID

From `manual/modeling/geometry_nodes/geometry/read/id.rst`:
- The ID node returns "the stable random identifier of each element… stored in the `id` attribute", falling back to index when absent.
- Instance on Points uses ID first for Pick Instance.

Our copy number is an index. When Scatter's count changes from 100 to 101, index-keyed randomness stays stable for the existing copies, but **deleting copy 3** in a Distribute shifts every later copy.

**Adapt:** distribution modifiers may emit a stable `id` (a hash of seed and sample). Random per copy then reads `id ?? index`, exactly Blender's fallback. Tiny cost, and it prevents "everything reshuffled when I changed density".

### 3.3 Geometry randomisation (test idea)

`manual/modeling/geometry_nodes/inspection.rst`: a debug switch makes internal algorithms "shuffle the result geometry elements so that any dependence on it would not work anymore".

**Adopt in our test suite (phase 1):** a flag that shuffles element order in kernel outputs such as booleans and Voronoi. Tests assert that the S11 point-id rules and the per-copy drivers still give the same picture.

### 3.4 Node UX: which parts improve our §13 node anatomy

| Blender (`manual/interface/controls/nodes/*.rst`) | What it does | Add to §13 |
|---|---|---|
| **Link-drag search** (`node_editors.rst` "Adding Nodes"): drop a wire on empty space and a search lists compatible nodes and sockets | Fastest way to grow a graph | Yes. xyflow exposes `onConnectEnd`; the search list uses cmdk (below) |
| **Drop a node on a wire** to insert it; Alt disables; neighbours auto-offset | Inserting a step | Yes. Inserting a modifier between two steps |
| **Swap** (Shift-S): replace a node's type, keeping links that match by name and type | Try another modifier | Yes. "Swap Jitter → Noise warp" keeps wiring and shared params |
| **Mute links** (Ctrl-Alt-RMB drag), Cut links (Ctrl-RMB drag) | Debugging | Cut links yes; mute links later |
| **Hide unconnected sockets** (Ctrl-H), collapse (H) | Big graphs | Yes; this is our "More" fold |
| Socket shapes: **circle** = dynamic, **rectangle** = single value, **diamond** = field, **three lines** = list, **four squares** = grid (`parts.rst` "Socket Shape") | Shows the kind of data | Only two: "one value" vs "per copy" (diamond). Per-copy is our field (17 §1.2) |
| **Socket inspection** (hover tooltip with the last evaluated value, or element counts for geometry; `inspection.rst`) | See values | Yes. Hovering a port shows a value, or "shapes: 60 paths, 1,240 points" |
| **Node warnings** in the title, from the last run | Errors | Have (§13 "errors here") |
| **Node timings overlay** (ms per node, frames sum their children, group output = total) | Performance | Yes, as an overlay toggle. Our evaluator already runs nodes one by one |
| **Viewer slots** (Ctrl-1…9 assigns, 1…9 activates; `output/viewer.rst`) | Flip between previews | Later |
| **Named-attributes overlay** | Shows hidden data use | Skip (we have no named attributes) |

**Group interface metadata** (`groups.rst` "Group Sockets"). These map straight onto our `params` declaration:
- `subtype`: px, %, factor, angle, time relative to the scene, distance. This drives the unit suffix and how drag behaves.
- `min/max` **for the UI only**: "This does not clamp the actual data." These are soft limits, so drivers may exceed them.
- `description` shown as a tooltip.
- **Panels**, nested, with "**Panel Toggle**" (a boolean in the panel header) and "Closed by Default". This is our "More" fold, made general.
- "**Default Input**: Index / ID or Index / Position / Scene Frame". An unconnected input defaults to the context value.
  - For us, a modifier can declare `rotation: { default: 'copyIndex' }`, so per-copy variation works with no driver at all.

**Adopt the whole list in phase 4.** It is a declaration format, so the cost is near zero.

### 3.5 Gizmos that work through links

From `manual/modeling/geometry_nodes/gizmos.rst`:
- A gizmo changes a socket's value from the viewport.
- It "is propagated" through math nodes to the source value ("A double link indicates that the propagation was successful").
- It can reach the group input and therefore the modifier.
- Behind this is inverse evaluation (A §4 `NOD_inverse_eval_run.hh`).

**For us:**
- A canvas handle on a Param driven by **Link** should drag the *source* Param.
- For a **Formula** made of invertible operations (`a*2+10`), it solves backwards.
- Otherwise it asks "Replace with a fixed value?" (§13).
- Phase 5 for Link, phase 7 for Formula.
- INFERENCE: limit this to single-input linear formulas. Apparatus's warning about solver jumps (15 §9) applies beyond that.

### 3.6 Node tools: one graph, two uses

From `manual/modeling/geometry_nodes/tools.rst`:
- A node group can be a **Modifier** (live) or a **Tool** (run once on the selection).
- The tool's inputs appear in the **redo panel**.
- Tools become menu items via asset catalogs.

**Adapt:** every modifier and code modifier also gets **"Apply once"**. It runs on the selection, writes editable shapes, and shows the redo panel. This replaces "add then Bake" for one-off operations such as Subdivide or Simplify, and it reuses the same file (17 "one modifier is one file").

### 3.7 Bake node

`geometry/operations/bake.rst`: it caches an intermediate geometry. The format "is not considered to be an import/export format… not guaranteed… readable by another Blender version".

**For us:** a "Freeze" checkbox on a pipeline step is a cache, not a file format. Store it with a version number and rebuild it when the version changes. Skip a separate node.

---

## 4. Animation

### 4.1 Drivers

From `manual/animation/drivers/introduction.rst` and `drivers_panel.rst`:

**A driver has two parts:**
1. Variables combined by Average, Sum, Min, Max or an expression.
2. "An **F-Curve that maps the output** of the driver configuration to the final value."

**Driver variables** come in several kinds:
- Single Property (with a **Fallback** value if the path can't resolve);
- Transform Channel (world or local space);
- Distance between two objects;
- Rotational Difference;
- Context Property.

**Simple-expression subset:** `frame`, `pi`, arithmetic and comparison operators, `min max abs floor sin… pow fmod`, `lerp clamp smoothstep`.

**"Copy As New Driver" then "Paste Driver"** links two properties from context menus alone.

**What we take for the Link and Formula drivers (phase 5):**
- **A mapping curve on Link** (in to out), shown as a small curve editor in the badge's popover. "Link radius to distance, but ease it" then needs no formula.
- **Distance** as a built-in link source: the distance between two objects or between a copy and a point. This is our Falloff driver seen from the other side.
- **Fallback value** when a referenced object is deleted. It stops "everything went NaN" when you delete a source (15 rule 4).
- **Copy as link / Paste link** on the right-click menu. Faster than picking a target in a second mode.
- Our Formula language (08 Tier 1) already matches the simple subset; add `smoothstep`.

### 4.2 F-curve modifiers: a decision to revisit

From `manual/editors/graph_editor/fcurves/modifiers.rst`:
- Modifiers stack **on top of keys**, evaluated top to bottom.
- Each has **Influence** and a **Restrict Frame Range** with blend in and out.
- **Types:**
  - Generator (polynomial);
  - Built-in Function (sin, cos…);
  - Envelope;
  - **Cycles** (before and after: Repeat, **Repeat with Offset**, Mirrored; count);
  - **Noise** (Replace, Add, Subtract or Multiply; scale, strength, offset, phase, depth);
  - Limits;
  - **Stepped** (hold every N frames);
  - Smooth.
- "Trivially cyclic" curves make auto handles loop smoothly, and enable **Cycle-Aware Keying**.

**This conflicts with 15 §4 rule 1 ("one driver at a time; putting a behaviour on a keyed value replaces the keys").** "Keyframed move **plus** a bit of noise" is the most common motion-design request (the After Effects "wiggle on keys" habit), and our rule forbids it.

**Recommendation:** keep *one driver* as the base, and add a **short modifier stack applied to the driver's output**:
- Noise (add or multiply), Stepped, Loop (cycles with offset or ping-pong), Clamp, Remap;
- each with influence and an optional time range.

Rule 1 still holds ("what *produces* this value?" has one answer), and "what *shapes* it" is a visible list under the row. In the graph, they are drawn as small chained nodes after the driver.

**Code:** each is about 10 lines. Noise comes from FastNoiseLite, already picked in 17.

**Perfect loops (17 §2.2 rule 9):** adopt Cycle-aware keying. When a Param's keys loop, the handles of the first and last keys are computed as neighbours, and a key added at the loop end writes the start too.

### 4.3 Interpolation and the graph editor

From `fcurves/properties.rst` and `editing.rst`:
- Per-key interpolation: Constant, Linear or Bézier, plus **Penner easings** (Sine … Expo, Circ) and **Dynamic** (Back with an overshoot setting, Bounce, Elastic with amplitude and period).
- Ease In, Out, In-Out, or **Automatic** (picks the common one per type).
- Key **Blend** operators with an interactive slider: Breakdown, Blend to Neighbor, Blend to Default, Ease, Blend Offset, Match Slope, Push Pull, Butterworth Smooth.

**Pick:** **d3-ease** (BSD-3, first published 2014, 107M downloads/week, last publish 2026-11). It has `easeBackOut.overshoot()` and `easeElasticOut.amplitude().period()`. A dependency for named easings, next to cubic-Bézier keys.
- Skip the Blend operator family. INFERENCE: these are for character animators with many keys; our keys are few.

### 4.4 Shape keys: our path keys and Morph

From `manual/animation/shape_keys/introduction.rst`:
- **Relative** keys: Basis plus named shapes, each with a **Value** (1.0 = 100%, can go outside 0..1), blended additively.
- **Absolute** keys: shapes placed at evaluation times and interpolated.

**Adapt (phase 5):** a Path can store **named shapes as offsets keyed by point id** (S11 ids make this robust to point insertion). Each shape adds one ordinary 0..1 **Param**.
- Morphing then needs **no new track type**: "Smile" is a number, so keys, Oscillate, Link and per-copy Random all animate shapes for free. That removes "path keys" as a special case in 16 §8.
- **Morph between unrelated shapes** (different point counts) stays a modifier.
  - **Pick: flubber** (MIT, 2017, 174k downloads/week, last release 2022; mature but finished, not maintained) as the dependency.
  - The alternative, d3-interpolate-path (BSD-3, 1.6M/week), is less robust for closed shapes; INFERENCE from its README scope.

### 4.5 Insert keyframe UX, Actions and NLA

From `manual/animation/keyframes/editing.rst`:
- **Hover + I** keys that property; Alt-I deletes it; the record button sets auto-key.
- **Adopt** hover-I and Alt-I (cheap and fast). Our ◆ diamond stays.
- Keying sets: skip.

From `manual/animation/actions.rst`, Actions with **Slots** (one action animating many data-blocks) and NLA strips are reusable clips.
- **Skip for now.** A personal tool with one timeline doesn't need clip reuse.
- INFERENCE: if it is wanted later, "save Param tracks as a preset" covers 90% of it.

---

## 5. Compositor vs our 10 effect blocks

The node list comes from `manual/compositing/types/`. Most items map onto our blocks:

| Blender node | Our block |
|---|---|
| Blur, Bilateral, Directional, Vector blur | 2 Blur |
| Bokeh blur, Defocus | 2 Blur, with a shaped kernel (later) |
| Color balance, Hue/Sat, Curves, Exposure, Tone map, Posterize, Color ramp | 3 / 4 |
| Displace, Map UV, Lens distortion, Pixelate, Corner pin, Transform | 5 / 6 |
| Dilate/Erode, Mask to SDF | 7 Grow/shrink (SDF is a better basis for outlines; adopt) |
| Filter (sharpen, Sobel, Prewitt, Kirsch, Laplace), Unsharp mask, Convolve | 8 |
| Mix, Alpha over | 9 |
| Bloom, Film grain, Vignette, Sensor noise, Chromatic aberration | Recipes (S §2.3) |
| Textures (Noise, Voronoi, Gabor, Wave, Brick, Checker) | 1 Generate |

**Missing from our blocks:**
1. **Kuwahara**, classic and **anisotropic** ("similar to brush strokes… stylized painting effects", `creative/kuwahara.rst`). It is an edge-preserving smoothing that none of our 10 blocks can build.
   - **Add as block 11 "Paint smooth"** in phase 9.
   - **Idea only:** write it from the published method (Kyprianidis et al., anisotropic Kuwahara, 2009). INFERENCE: I found no mature MIT JS or WebGL package, so this is our own shader.
2. **Glare: Streaks and Ghosts** (`filter/glare.rst`): star streaks and lens ghosts from highlights. Streaks are a recipe (threshold, then directional blur ×N angles, then add). Add the recipe; it needs no new block.
3. **Inpaint, Denoise:** skip (photo tools).

**Code pick for the blur, bloom and glow family:**
- **pixi-filters** (MIT, first published 2016, version 6.1.5, 147k downloads/week, last publish 2025-11). It includes Kawase blur, bloom, glow, outline, pixelate and others.
- Use it as a dependency for the *live* layer. Our own shaders stay the exported source of truth, as 17 §4 already plans.

---

## 6. Assets and Essentials vs our preset library

From `manual/files/asset_libraries/catalogs.rst`, `manual/editors/asset_browser.rst` and `modeling/geometry_nodes/normals/smooth_by_angle.rst`:

- **Catalogs are virtual folders** that are independent of file location, with one catalog per asset. **Catalogs extend menus:** "the Add Modifier menu… The catalog hierarchy will be used to define which submenu the assets will go to."
- **Essentials:** bundled node groups, for example *Smooth by Angle*, "a node group asset that is included in the bundled Essentials asset library". Built-in-looking modifiers are themselves ordinary node graphs the user can open.
- **Import method:**
  - **Link**: read-only, so changes in the library reach every file.
  - **Append**: copies with dependencies; "dragging… three times will result in three independent copies".
  - Append (Reuse Data) shares already-imported dependencies.
- Thumbnails with size control, search, sorting by catalog, drag and drop into the viewport.

**For 17 §2:**
1. **One library, three kinds:** presets (whole artworks), modifier presets (a pipeline step with set values) and palettes. Each is one file with `{name, catalog, tags, thumbnail, loop}`. The **Add Modifier menu is built from the catalog**, so a user-saved "Neon stroke" style or "Breathing grid" modifier set shows up beside the built-ins. This matches Blender Essentials and our "built-ins are readable JS" rule (15 rule 5).
2. **Append by default, with no Link.** Linking to a shared library is a team feature (personal scope).
3. **Drag from the library onto a shape** applies a modifier or style preset to that target; dropping onto the empty canvas places a preset.

---

## 7. Interface ideas worth taking

**Adjust Last Operation (F9)** (`manual/interface/undo_redo.rst`): "tweak the parameters of an operator after running it", shown as a small panel at the bottom left. Blender's own example: add a circle, then set Vertices to 3 to get a triangle.
- This fits our op-based document directly: the last op's inputs are kept, and editing them undoes and re-runs it as one history entry.
- **Use it for:**
  - pencil re-fit (§2.2);
  - Repeat added by Ctrl+R (count, spacing);
  - Boolean (operation);
  - Align and distribute (spacing);
  - Apply once (§3.6);
  - SVG import (scale, flatten groups).
- **Phase 2, built once.**

**Undo History** (the same page): a list with the current state marked. Cheap with ops: phase 2.

**Menu Search (F3)** (`manual/interface/operators.rst`): searches every command and **shows the menu path** where it lives, so it teaches the menus.
- **Pick: cmdk** (MIT, 2020, 52M downloads/week, last release 2025-08, used by Vercel and Linear; INFERENCE from its README users list) for the palette.
- **fuse.js** (Apache-2.0, 2013, 21.7M/week, last publish 2026-11) for fuzzy ranking if cmdk's built-in filter is too weak.
- The same component serves the **link-drag search** (§3.4).

**Quick Favourites (Q)** (`manual/interface/tool_system.rst`): right-click any command and choose "Add to Quick Favourites". Low cost; phase 9.

**Shortcuts:** **tinykeys** (MIT, 2020, 442k/week, last publish 2026-09). It is small and handles sequences, which keeps one keymap table that the F3 palette can display. hotkeys-js (2015, 2M/week) is the more widely used alternative, but heavier.

**Overlays:**
- Blender's per-editor overlay popover (timings, previews, fade inactive layers) is a good pattern: **one "Overlays" menu** on the canvas and one on the graph.
- Skip workspaces: our layout is fixed, and the "properties editor with tabs" is replaced by our inspector.

---

## 8. Top 15 things to take from Blender

| # | Take | Why | Ph |
|---|---|---|---|
| 1 | **Modifier stack on the driver result** (Noise, Stepped, Loop, Clamp, Remap, with influence and time range) | Fixes the biggest gap in "one driver": keys plus wiggle. The rule stays true | 5 |
| 2 | **Port curve_fit_nd (BSD-3)** refit with corner detection for the pencil | A proven fitter from a GPL project that we may legally reuse; replaces a three-library chain | 6 |
| 3 | **Converging active smoothing** while drawing | The stroke does not jump on release (S1) | 6 |
| 4 | **Adjust Last Operation panel** | One mechanism improves pencil, Repeat, booleans, import and Apply once | 2 |
| 5 | **Shape keys as 0..1 Params** keyed by point id | Morph reuses every driver; deletes a special track type | 5 |
| 6 | **Never realise copies implicitly**; modifiers declare a need for realised input | Keeps 5,000 copies on the GPU path | 4 |
| 7 | **Unified Falloff** (8 shapes plus a curve) for proportional editing, the Falloff driver and modifier influence | One concept, three uses | 3–5 |
| 8 | **Param metadata**: subtype, soft min/max, panels with toggle, default = copy index | Better inspector for free; per-copy variation without drivers | 4 |
| 9 | **Link-drag search, drop-on-wire, Swap node, socket inspection, timings** | Makes the document graph fast and debuggable | 7 |
| 10 | **Influence filters and along-stroke curve** on every modifier | "Only some of it, fading along the line" is everywhere in GP art | 4 |
| 11 | **Per-point channels** (width in document units, opacity, colour, time) | Gradients along strokes, natural-speed draw-on | 3/6 |
| 12 | **Stamp stroke mode** (dots and squares with placement and randomise) | Stipple and bead looks from one style setting | 6 |
| 13 | **Asset catalogs build the Add menus**; user presets sit next to built-ins | One library model for presets, modifiers and palettes | 4 |
| 14 | **Stable id with index fallback** for distributions | Random-per-copy stays stable when density changes | 4 |
| 15 | **Gizmo propagation through Link** (and simple formulas) | Handles still work on linked values | 5/7 |

Smaller ones that are cheap to add:
- Individual Origins pivot;
- loop modes on Stagger;
- stepped Noise;
- Region fill with gap closure;
- the geometry-randomisation test flag;
- Cycle-aware keying;
- hover-I keying;
- F3 search.

---

## 9. Things in Blender we should NOT copy (complexity traps)

1. **Modes** (Object, Edit, Draw, Sculpt, Vertex paint, Weight paint). Grease Pencil needs a mode switch to draw, edit or sculpt. Our tools are modeless (select a tool, act); keep it that way.
2. **Material slots by index.** Strokes refer to a slot number on the object, and the docs need a dozen lock and hide operators to manage it. Our Style per object, plus per-point channels, is simpler.
3. **Pass-index filtering.** Integer tags on layers and materials, used by modifier filters, are indirection users forget. Use the selection or a tag name.
4. **The full socket-shape zoo** (dynamic, single, field, grid, list, bundle, closure). We need two: one value, and per copy.
5. **Full-Python drivers and `self`.** "dependencies… may not be fully tracked" (`drivers_panel.rst` Use Self). Keep Formula to the safe subset; code goes in code nodes.
6. **Applying a modifier out of order**, which Blender allows with a warning. Disallow it or bake the stack up to that point.
7. **Bake format tied to a version** as a user-visible file. Freeze is a cache only.
8. **Data-block system** (fake users, orphan data, Link/Append/Make Local). Append-only presets.
9. **NLA, Actions with slots, keying sets.** Built for character pipelines; not our use.
10. **Drawing planes and stroke placement in 3D**, and the "2D Layers vs 3D Location" depth order (`properties/strokes.rst`). All 3D baggage.
11. **Twelve snap target kinds and snap-peel options.** Keep 16 §2.6's short list, plus B and A in phase 9.
12. **Visual effects that are not exportable or filterable** (Blender says to use the compositor for finals). Ours must equal export (17 §4), so keep one effect system.
13. **Graph-editor Blend-operator family.** Animator power tools; our keys are few.
14. **Nested instances 8 levels deep.** One level (copies of an object), plus Repeat of a Repeat flattened into one transforms array, is enough.

---

## 10. Best pick per topic

| Topic | Pick | Why it's best | Maturity evidence | Reuse |
|---|---|---|---|---|
| Pencil curve fitting with corners | **curve_fit_nd** (`extern/curve_fit_nd`, refit + corners detect) | Refits with corner preservation in one algorithm; what Blender's Curve Draw and GP use | In Blender since 2016 (copyright, README.blender), about 10 years, millions of users; upstream ideasman42/curve-fit-nd; no standalone tests found (INFERENCE: tested through Blender) | **Port code** (BSD-3) or WASM |
| Fallback and test oracle for fitting | **Paper.js** `fit` | Already a dependency | Published since 2013; 317k/week; release 2026-12-04 | Dependency |
| Live stroke smoothing | **Converging active-smoothing window** (Blender GP `paint.cc`) | Live stroke equals the final stroke | GP v3 paint path, shipped in Blender 4.3+ (INFERENCE: since late 2024) | **Idea only** (GPL); our code |
| Stabiliser (lazy mouse) | **lazy-brush** | Exactly radius + factor; tiny | Since 2018; 61k/week; MIT; last release 2024-09 (stable, little churn) | Dependency |
| Easing functions | **d3-ease** | Penner set with Back and Elastic settings | Since 2014; 107M/week; BSD-3; last publish 2026-11 | Dependency |
| Cubic-Bézier key easing | **bezier-easing** | The CSS-identical solver | Since 2013; 3M/week; MIT; last publish 2026-10 | Dependency |
| Driver modifiers, Falloff, shape-key Params | Blender F-curve modifiers, proportional falloffs, relative shape keys | Proven models, each about 10 lines of maths | F-curve modifiers and shape keys have shipped in Blender for 15+ years (INFERENCE) | **Idea only** |
| Morph between unrelated shapes | **flubber** | Handles different point counts and closed shapes | Since 2017; 174k/week; MIT; finished (last 2022) | Dependency |
| Copies at scale | Blender instance model plus **Pixi** GPU instancing | Process unique geometry once; realise only on need | Pixi is already in use; the GN instance model since 2021 (INFERENCE) | Idea + existing dependency |
| Node editor UX (link-drag search, drop-on-wire, swap) | **@xyflow/react** events plus Blender UX | xyflow already chosen; has `onConnectEnd` and edge hit tests | React Flow since 2019; @xyflow/react 24.8M/week; MIT; last publish 2026-11 | Dependency + idea |
| Command search (F3) and link-drag search menu | **cmdk** | Standard, accessible palette | Since 2020; 52M/week; MIT; last release 2025-08 | Dependency |
| Fuzzy ranking (if needed) | **fuse.js** | The long-standing fuzzy search | Since 2013; 21.7M/week; Apache-2.0; last publish 2026-11 | Dependency |
| Shortcuts table | **tinykeys** | Small; sequences; easy to list in F3 | Since 2020; 442k/week; MIT; last publish 2026-09 | Dependency |
| Redo-last, undo history | Blender F9 panel and Undo History | Fits our op log exactly | 15+ years in Blender (INFERENCE) | **Idea only** |
| Live raster effects (blur, bloom, glow, pixelate) | **pixi-filters** | Matches our Pixi live layer | Since 2016; 147k/week; MIT; last publish 2025-11 | Dependency |
| Painterly smoothing | **Anisotropic Kuwahara** (paper by Kyprianidis et al., 2009) | The only missing look family | Blender compositor node; no mature MIT JS package found | Idea; our shader |
| Asset and preset library | Blender catalogs that build Add menus; Append-only | One model for presets, modifiers and palettes | Blender asset system since 3.0 (INFERENCE: 2021) | **Idea only** |
| Region fill (Shape builder) | GP Fill: geometric solver, gap closure "Extend", drag to merge | Fills hand-drawn line art | GP Fill tool for years; Delaunay solver newer (INFERENCE) | **Idea only**; geometry from our kernel |
| Determinism test | GN "geometry randomisation" flag | Catches element-order bugs | Blender developer tool | **Idea only** |
