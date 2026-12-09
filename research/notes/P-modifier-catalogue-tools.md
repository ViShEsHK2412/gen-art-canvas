# P. Catalogue of modifiers, drivers and generators in design and motion tools (Dec 2026)

Scope: raw material for the object pipeline in `15-how-everything-connects.md` §3-4 (source → modifiers → style → transform; Params driven by Fixed / Keys / Behaviour / Link / Expression / Code) and the shape operations in `16-drawing-tools-and-phases.md` §3.8. In this note:
- **Modifier**: shapes in, shapes out.
- **Driver**: a behaviour that gives one value per frame, per copy or per position.
- **Generator**: makes shapes from nothing, or from points.

**Method.** I pulled the lists from the official sitemaps, indexes and source where I could, on 2026-12-09:
- Cavalry: `cavalry.studio/docs/sitemap.xml`, every `/docs/nodes/` page.
- Blender: the Geometry Nodes, Grease Pencil modifier and mesh modifier toctrees.
- Houdini: the SOP index, 1039 pages.
- Graphite: the `graphite.art/learn/node-catalog/` links.
- Cuttle: the built-in modifiers reference.
- NodeBox: the node reference.
- Inkscape: Live Path Effect labels from `src/live_effects/effect.cpp`, and the menus of the extensions repo `.inx` files.
- Hydra: `glsl-functions.js`.
- TouchDesigner: the CHOP and SOP family pages.

Some pages refused automated fetches (HTTP 403 or 404): Adobe Illustrator, Adobe After Effects and Rive's overview page. I wrote those lists from my own knowledge of the products. They are marked **(from knowledge)** and link the official page to check against. The Grasshopper and Figma plugin lists are also from knowledge.

**"Have"** in the master table means a type in `src/nodes/nodes.js`. There are 39 today: circle, rectangle, polygon, star, line, grid-points, poisson-points, random-points, points-on-shapes, relax, voronoi, delaunay, flow-lines, l-system, subdivide, contours, transform, smooth, simplify, resample, dash, rough, hatch, noise-displace, offset, boolean, repeat-grid, repeat-radial, copy-to-points, merge, style, number, time, math, random, noise-value, output, viewer, code. "part" means an existing node covers some of the item.

**Priority.** The 15 items marked **P1** are my pick for the next items to build. Two things decided it:
- **Coverage.** The P1 items make the Cavalry and After Effects style "one circle → a moving pattern" workflow possible, using only the right-click "Drive with…" and modifier chips from doc 15.
- **Cost.** Each P1 item is S or M.

P2 means soon, P3 means later or niche. "have" means the item is already built.

**Difficulty.**
- **S**: under a day, pure geometry or maths on polylines.
- **M**: needs the per-copy context, a curve kernel (Paper.js, Clipper2) or extra UI.
- **L**: needs a solver, simulation state, a GPU pipeline or a big library.

---

## Summary

### Counts per source (items listed in the raw lists below)

| Source | Items in the official list | Relevant to a 2D generative editor (listed raw) |
|---|---|---|
| Cavalry: Behaviours | 78 | 78 |
| Cavalry: Utilities | 101 (string/array helpers included) | 101 |
| Cavalry: Shapes, including basic shapes, lines and layouts | 47 | 47 |
| Cavalry: Distributions | 21 | 21 |
| Cavalry: Filters | 54 | 54 |
| Cavalry: Shaders | 11 | 11 |
| Blender Geometry Nodes (all categories) | about 370 | about 150 (curve, points, instances, geometry, utilities, field, texture, colour) |
| Blender Grease Pencil v3 modifiers | 27 | 27 |
| Blender mesh modifiers | 56 | about 20 (array, mirror, wave, lattice, curve, simple deform, ...) |
| Houdini SOPs | 1039 | about 85 |
| Graphite node catalog | about 330 | about 200 |
| Cuttle built-in modifiers | 29 | 29 |
| NodeBox 3 | 130 | 130 |
| Grasshopper curve, transform and vector components **(from knowledge)** | about 300 | about 90 |
| Illustrator effects, Repeat and Blend **(from knowledge)** | about 75 | about 60 |
| After Effects shape operators and expression helpers **(from knowledge)** | 10 operators and about 15 expressions | 25 |
| Inkscape Live Path Effects | 57 | 57 |
| Inkscape extensions (Generate from Path, Modify Path, Render) | 38 | 38 |
| Rive constraints and procedural features | 8 | 8 |
| Lottie shape modifiers | 9 | 9 |
| TouchDesigner CHOPs | 165 | about 35 |
| TouchDesigner SOPs | 110 | about 40 |
| Hydra functions | 57 | 57 |
| Figma generative plugins **(from knowledge)** | — | 10 |

### Master list after removing duplicates: 286 unique items

- 36 rows are already in `nodes.js` (marked "have"). Together they cover all 39 node types: Output and Viewer share one row, and some nodes cover more than one row.
- 15 are P1.
- 110 are P2.
- 125 are P3.

| Group | Count |
|---|---|
| A. Make many | 31 |
| B. Deform / warp | 33 |
| C. Path editing | 37 |
| D. Combine | 15 |
| E. Generators | 37 |
| F. Drivers over time | 22 |
| G. Drivers per copy | 11 |
| H. Drivers by position / falloff | 15 |
| I. Colour | 12 |
| J. Utilities / maths | 23 |
| K. Physics / simulation | 18 |
| L. Image / raster filters | 32 |

**Main findings**
- **Cavalry's depth is in two places, not in shapes.** The first is Behaviours, the drivers: Oscillator, Noise, Random, Stagger, Spring, Number Range, Falloff, Value Blend and Behaviour Mixer. The second is Distributions: 21 ways to place copies.
  - About 35 of its 78 "behaviours" are really modifiers: Round, Pathfinder, Morph, Chop Path, Bend/Lattice/Travel Deformer and Wave.
  - This matches our split in doc 15: one "Drive with…" menu and one modifier chip list.
- **The same small core shows up in 6 or more tools.**
  - Linear/transform repeat, mirror, radial repeat, trim path, round corners, offset, boolean, twist, wave, jitter/roughen, blend/morph, and points-to-path.
  - Spiral, arc and superellipse.
  - Random-per-copy, stagger, oscillate, noise and map-range.
  - This core is the P1 and P2 set.
- **Indexed copies are what make per-copy drivers possible.** Cavalry has Index Context, Graphite has Read Index, Blender has Index and Cuttle has `rep`. Without one of these, none of the per-copy drivers can work. G1 ("Index of copy") is P2 only because it is infrastructure, not a user feature: build it **with** the P1 drivers, not after them.
- **Raster filters are where the most items are, but least specific to us.** Cavalry has 54 filters and Graphite has about 60 raster nodes. Hydra adds 57 GPU functions. Most of these collapse into about 30 rows in our table, and nearly all of them are P3. The exceptions are grain, blur/glow and feedback, which do matter for the look of generative art.

---

## Source keys (every list is cited here; the table uses these short links)

[cav-b]: https://cavalry.studio/docs/nodes/behaviours/
[cav-u]: https://cavalry.studio/docs/nodes/utilities/
[cav-s]: https://cavalry.studio/docs/nodes/shapes/
[cav-d]: https://cavalry.studio/docs/nodes/general/distribution-types/
[cav-f]: https://cavalry.studio/docs/nodes/effects/filters/
[cav-sh]: https://cavalry.studio/docs/nodes/effects/shaders/
[cav-fd]: https://cavalry.studio/docs/nodes/shapes/forge-dynamics/fields/
[bgn]: https://docs.blender.org/manual/en/latest/modeling/geometry_nodes/index.html
[bgp]: https://docs.blender.org/manual/en/latest/grease_pencil/modifiers/index.html
[bmod]: https://docs.blender.org/manual/en/latest/modeling/modifiers/index.html
[hou]: https://www.sidefx.com/docs/houdini/nodes/sop/index.html
[gra]: https://graphite.art/learn/node-catalog/
[cut]: https://cuttle.xyz/learn/reference/builtin-modifiers
[nb]: https://www.nodebox.net/node/reference/
[gh]: https://grasshopperdocs.com/addons/grasshopper.html
[ai]: https://helpx.adobe.com/illustrator/using/summary-effects.html
[ae]: https://helpx.adobe.com/after-effects/using/shape-attributes-paint-operations-path.html
[aex]: https://helpx.adobe.com/after-effects/using/expression-language-reference.html
[ink]: https://gitlab.com/inkscape/inkscape/-/blob/master/src/live_effects/effect.cpp
[inkx]: https://gitlab.com/inkscape/extensions
[rive]: https://rive.app/docs/editor/constraints/constraints-overview
[lot]: https://lottiefiles.github.io/lottie-docs/shapes/
[tdc]: https://docs.derivative.ca/CHOP
[tds]: https://docs.derivative.ca/SOP
[hyd]: https://github.com/hydra-synth/hydra-synth/blob/main/src/glsl/glsl-functions.js
[fig]: https://www.figma.com/community/plugins

Short names used in the table:
- [Cav][cav-b] Cavalry (behaviours; also [CavU][cav-u] utilities, [CavS][cav-s] shapes, [CavD][cav-d] distributions, [CavF][cav-f] filters, [CavSh][cav-sh] shaders, [CavFD][cav-fd] Forge fields)
- [BGN][bgn] Blender Geometry Nodes, [BGP][bgp] Grease Pencil modifiers, [BMod][bmod] Blender mesh modifiers
- [Hou][hou] Houdini SOPs
- [Gra][gra] Graphite
- [Cut][cut] Cuttle
- [NB][nb] NodeBox 3
- [GH][gh] Grasshopper
- [AI][ai] Illustrator
- [AE][ae] After Effects ([AEx][aex] expressions)
- [Ink][ink] Inkscape LPE, [InkX][inkx] Inkscape extensions
- [Rive][rive]
- [Lot][lot] Lottie
- [TDC][tdc] TouchDesigner CHOP, [TDS][tds] TouchDesigner SOP
- [Hyd][hyd] Hydra
- [Fig][fig] Figma plugins

---

## Master table

### A. Make many (repeaters and distributions)

| # | Our name | What it does | Tools | Have | Pri | Diff |
|---|---|---|---|---|---|---|
| A1 | Repeat grid | Copies on a rows × columns grid | [CavD][cav-d] Grid, [Cut][cut] TileRepeat, [AI][ai] Repeat Grid, [GH][gh] Rectangular Array, [Gra][gra] Repeat | yes | have | S |
| A2 | Repeat radial | Copies turned around a centre | [CavD][cav-d] Circle, [Cut][cut] RotationalRepeat, [Gra][gra] Repeat Radial, [Ink][ink] Rotate copies, [AI][ai] Repeat Radial, [GH][gh] Polar Array | yes | have | S |
| A3 | Copy to points | A copy at every point | [BGN][bgn] Instance on Points, [Hou][hou] Copy to Points, [Gra][gra] Repeat on Points, [CavD][cav-d] Point, [TDS][tds] Copy | yes | have | S |
| A4 | Repeat linear | N copies stepped by a fixed offset | [Cut][cut] LinearRepeat, [CavD][cav-d] Linear, [Gra][gra] Repeat Array, [GH][gh] Linear Array, [BGP][bgp] Array, [BMod][bmod] Array, [NB][nb] Copy | no | P2 | S |
| A5 | **Transform repeat** | Each copy adds the same move, turn, scale and skew to the last one, so copies build up (the classic spiral of squares) | [Cut][cut] TransformRepeat, [AE][ae] Repeater, [AI][ai] Transform effect (copies), [NB][nb] Copy (with transform), [Lot][lot] Repeater | no | **P1** | S |
| A6 | **Mirror** | Reflects across a line, keeping the original | [Cut][cut] MirrorRepeat, [Ink][ink] Mirror symmetry, [Gra][gra] Mirror, [AI][ai] Repeat Mirror, [BGP][bgp] Mirror, [BMod][bmod] Mirror, [NB][nb] Reflect, [Hou][hou] Mirror, [GH][gh] Mirror | no | **P1** | S |
| A7 | Kaleidoscope | Radial copies that alternate mirrored and unmirrored (N-fold symmetry) | [Ink][ink] Rotate copies (kaleidoscope mode), [Hyd][hyd] kaleid, [CavF][cav-f] Mirror | no | P2 | S |
| A8 | Repeat along path | Copies spaced along a curve, optionally turned to its tangent | [Ink][ink] Pattern Along Path, [InkX][inkx] Distribute Along Path, [CavD][cav-d] Path, [GH][gh] Curve Array, [NB][nb] Shape On Path, [Hou][hou] Copy to Curves | no | P2 | M |
| A9 | Tile with symmetry | Wallpaper-group tiling (p1…p6m) with optional zig-zag | [Ink][ink] Tiling, [Cut][cut] TileRepeat (zigzag), Inkscape Create Tiled Clones | no | P2 | M |
| A10 | Hex / triangle grid points | Points on hexagonal or triangular lattices | [GH][gh] Hexagonal / Triangular grid, [InkX][inkx] Isometric Grid, Cuttle hexagon tiling | no | P2 | S |
| A11 | Fibonacci (phyllotaxis) points | Sunflower spiral of points | [CavD][cav-d] Fibonacci | no | P2 | S |
| A12 | Rose distribution | Points on a rose curve (r = cos kθ) | [CavD][cav-d] Rose | no | P3 | S |
| A13 | Math distribution | Points from x(t), y(t) formulas | [CavD][cav-d] Math, [InkX][inkx] Parametric Curves | no | P2 | S |
| A14 | Random points in box | Uniform random points | [CavD][cav-d] Random, [NB][nb] Scatter, [Hou][hou] Scatter | yes | have | S |
| A15 | Poisson / blue-noise points | Evenly spread random points | [BGN][bgn] Distribute Points on Faces (Poisson), [Gra][gra] Scatter Points, [Hou][hou] Scatter (relax) | yes | have | S |
| A16 | Scatter inside shape | Random or Poisson points inside any closed outline | [BGN][bgn] Distribute Points on Faces, [Gra][gra] Scatter Points, [GH][gh] Populate 2D, [Hou][hou] Scatter, [InkX][inkx] Scatter | part | P2 | M |
| A17 | Points along outline | Points every N px along edges | [CavD][cav-d] Shape Edges, [BGN][bgn] Curve to Points, [GH][gh] Divide Length | yes | have | S |
| A18 | Points at vertices | One point per anchor | [CavD][cav-d] Shape Points, [Gra][gra] Vector to Points, [BGN][bgn] Mesh to Points, [Hou][hou] Add | no | P2 | S |
| A19 | Points at intersections | Points where paths cross | [CavD][cav-d] Intersections, [GH][gh] Curve \| Curve, [Hou][hou] Curvesect | no | P3 | M |
| A20 | Points in mask or image | Points where a mask or image is bright, with density from luminance | [CavD][cav-d] Mask, [Hou][hou] Scatter in Texture Mask, [CavU][cav-u] Image Sampler | no | P3 | M |
| A21 | Shuffle order | Changes which copy gets which slot | [CavD][cav-d] Shuffle, [Gra][gra] Shuffle, [NB][nb] Shuffle, [TDC][tdc] Shuffle | no | P3 | S |
| A22 | Sort copies | Reorders by x, y, distance or value | [CavD][cav-d] Sort, [NB][nb] Sort, [Hou][hou] Sort, [BGN][bgn] Sort Elements | no | P3 | S |
| A23 | Explicit point list | Copies at typed or drawn positions | [CavD][cav-d] Array / Custom, [BGN][bgn] Points, [NB][nb] Make Point | no | P3 | S |
| A24 | Copies at other objects | One copy at each target layer's transform | [CavD][cav-d] Transform | no | P3 | S |
| A25 | Voxelize / pixel grid | Replaces a shape by grid cells that fall inside it | [Cav][cav-b] Voxelize, [CavD][cav-d] Voxelize | no | P3 | M |
| A26 | Parallel strokes | Offset copies of a stroke side by side | [CavU][cav-u] Stroke Duplicator, [BGP][bgp] Multiple Strokes | no | P2 | S |
| A27 | Orient copies to tangent | Copies turned to follow the path direction or a vector | [BGN][bgn] Align Rotation to Vector, [Hou][hou] Orient Along Curve, [Cav][cav-b] Look At | no | P2 | S |
| A28 | Recursive copy | A shape copied into its own segments (VonKoch, fractal skeleton) | [Ink][ink] VonKoch, [Ink][ink] Recursive skeleton | no | P3 | M |
| A29 | Layout (stack / grid / flex) | Packs objects in rows or columns with gaps | [CavS][cav-s] Layout Shape / Grid Layout Group, [Cav][cav-b] Apply Layout, [Cut][cut] Auto Layout, [NB][nb] Stack, [Gra][gra] Pack Strips | no | P3 | M |
| A30 | Point replicate / cloud | A cloud of jittered points around each point | [Hou][hou] Point Replicate, [TDS][tds] Sprinkle | no | P3 | S |
| A31 | Echo / time-offset copies | Copies of an animated object, each one later in time | [BGP][bgp] Time Offset, [AE][ae] Repeater with time-based echo, [Cav][cav-b] Stagger | no | P2 | M |

### B. Deform / warp

| # | Our name | What it does | Tools | Have | Pri | Diff |
|---|---|---|---|---|---|---|
| B1 | Noise displace | Pushes points by a noise field (animated wiggle when driven by time) | [BGP][bgp] Noise, [AE][ae] Wiggle Paths, [Hou][hou] Attribute Noise, [TDS][tds] Noise, [Cav][cav-b] Noise | yes | have | S |
| B2 | **Twist** | Turns points by an angle that grows with distance from a centre | [AE][ae] Twist, [AI][ai] Twist, [TDS][tds] Twist, [InkX][inkx] Twirl, [CavF][cav-f] Twist, [Gra][gra] Twirl, [GH][gh] Twist, [Lot][lot] Twist | no | **P1** | S |
| B3 | Pucker & bloat | Pulls anchors in and pushes handles out, or the reverse | [AE][ae] Pucker & Bloat, [AI][ai] Pucker & Bloat, [Lot][lot] Pucker/Bloat | no | P2 | S |
| B4 | Zig zag | Adds alternating peaks along segments (sharp or smooth) | [AE][ae] Zig Zag, [AI][ai] Zig Zag, [Lot][lot] Zig Zag | no | P2 | S |
| B5 | **Wave** | Sine displacement along an axis (frequency, amplitude, phase) | [Cav][cav-b] Wave, [BMod][bmod] Wave, [AI][ai] Warp Wave/Flag, [CavF][cav-f] Ripple, [Gra][gra] Wave | no | **P1** | S |
| B6 | Ripple | Circular waves out from a point | [CavF][cav-f] Ripple, [Gra][gra] Ripple, [Hou][hou] Ripple Solver | no | P2 | S |
| B7 | **Jitter points** | A random, seeded offset for each anchor | [Gra][gra] Jitter Points, [Hou][hou] Point Jitter, [InkX][inkx] Jitter Nodes, [NB][nb] Wiggle, [AI][ai] Tweak | no | **P1** | S |
| B8 | Roughen | Subdivides, then jitters, for a ragged edge | [AI][ai] Roughen, [Ink][ink] Roughen, [InkX][inkx] Fractalize | part | P2 | S |
| B9 | Fractalize / mountain | Recursive midpoint displacement | [InkX][inkx] Fractalize, [TDS][tds] Fractal, [Hou][hou] Mountain (now Attribute Noise) | no | P3 | S |
| B10 | Bend | Bends the shape around an arc | [Cav][cav-b] Bend Deformer, [Hou][hou] Bend, [BMod][bmod] Simple Deform, [GH][gh] Bend | no | P2 | M |
| B11 | Bend along path | Maps the shape's x axis onto a curve | [Ink][ink] Bend, [Cav][cav-b] Travel Deformer, [Hou][hou] Path Deform, [BMod][bmod] Curve | no | P2 | M |
| B12 | Lattice / mesh warp | Moves points by a grid of handles | [Cav][cav-b] Lattice Deformer, [Ink][ink] Lattice Deformation 2, [BGP][bgp] Lattice, [Hou][hou] Lattice, [AI][ai] Envelope Mesh, [CavU][cav-u] Lattice Controller | no | P2 | L |
| B13 | Four-point warp | Corner-pin or perspective envelope | [Cav][cav-b] Four Point Warp, [Ink][ink] Perspective/Envelope, [InkX][inkx] Perspective, [AI][ai] Free Distort, [Gra][gra] Box Warp, [CavS][cav-s] Corner Pin | no | P2 | M |
| B14 | Envelope by paths | Fits the shape between four boundary curves | [Ink][ink] Envelope Deformation, [InkX][inkx] Envelope, [AI][ai] Envelope Top Object, [Cut][cut] WarpedText | no | P3 | L |
| B15 | Warp presets | Arc, Arch, Bulge, Shell, Flag, Fish, Rise, Fisheye, Inflate and Squeeze | [AI][ai] Warp (15 styles) | no | P2 | M |
| B16 | Pinch / bulge | Radial squeeze or swell about a point | [Cav][cav-b] Pinch, [CavF][cav-f] Bulge/Spherise, [Gra][gra] Pinch/Spherize | no | P2 | S |
| B17 | Skew / shear | Shear along x or y | [Cav][cav-b] Skew, [NB][nb] Skew, [GH][gh] Shear | no | P3 | S |
| B18 | Squash & stretch | Keeps the area while scaling, along the axis of motion | [Cav][cav-b] Squash and Stretch | no | P3 | S |
| B19 | Motion stretch | Stretches the shape along its velocity | [Cav][cav-b] Motion Stretch | no | P3 | M |
| B20 | Push along normal / peak | Moves each point along its normal | [Cav][cav-b] Push Along Vector, [Hou][hou] Peak, [Gra][gra] Offset Points, [BGP][bgp] Offset | no | P2 | S |
| B21 | Attract / repel | Points pulled toward or pushed from a point or shape, with falloff | [Hou][hou] Magnet, [TDS][tds] Magnet, [CavU][cav-u] Magnetic Modifier / Attractor Field | no | P2 | S |
| B22 | Polar wrap | Maps x → angle and y → radius (a straight strip becomes a ring) | [CavF][cav-f] Polar Coordinates, [Gra][gra] Polar Coordinates | no | P2 | S |
| B23 | Expression warp | Moves every point by a formula or code `(x,y,i) → (x,y)` | [Cut][cut] WarpCoordinates, [Cav][cav-b] JavaScript Deformer, [Gra][gra] Map Points, [Hou][hou] Attribute Wrangle | part | P2 | S |
| B24 | Smooth | Rounds the polyline (Chaikin or Laplacian) | [BGP][bgp] Smooth, [Cav][cav-b] Path Relax, [Hou][hou] Smooth, [BGN][bgn] Smooth Geometry | yes | have | S |
| B25 | Soft transform | Moves, turns or scales the points near a handle with a falloff | [Hou][hou] Soft Transform, [CavU][cav-u] Falloff | no | P2 | M |
| B26 | Advect through field | Moves points along a flow or curl field for t steps | [CavU][cav-u] Flow Field / Turbulence Modifier, [AE][ae] Turbulent Displace | no | P2 | M |
| B27 | Snap to shape (shrinkwrap) | Projects points onto the nearest point of another outline | [BMod][bmod] Shrinkwrap, [BGP][bgp] Shrinkwrap, [Hou][hou] Ray, [TDS][tds] Project | no | P3 | M |
| B28 | Displace by image | Moves points by image brightness | [Gra][gra] Displace, [BMod][bmod] Displace, [Hou][hou] Attrib from Map | no | P3 | M |
| B29 | Isometric project | Turns a flat shape into an isometric face (top, left or right) | Figma "Isometric" plugin [Fig][fig], [InkX][inkx] Isometric grid | no | P3 | S |
| B30 | Extrude (pseudo-3D) | Side faces from each segment, toward a vanishing point | [Ink][ink] Extrude, [InkX][inkx] Extrude, [Gra][gra] Extrude, [CavS][cav-s] Extrude, [AI][ai] 3D Extrude & Bevel | no | P3 | L |
| B31 | Long shadow | A 45° extruded shadow shape | [InkX][inkx] Long Shadow | no | P3 | S |
| B32 | 3D rotate / camera | 3D rotation and perspective of a flat shape | [Cav][cav-b] 3D Matrix, [CavU][cav-u] Camera, [AI][ai] 3D Rotate | no | P3 | L |
| B33 | Rubber hose limb | A two-point curved limb with a bend | [Cav][cav-b] Rubber Hose Limb | no | P3 | M |

### C. Path editing

| # | Our name | What it does | Tools | Have | Pri | Diff |
|---|---|---|---|---|---|---|
| C1 | Resample | Evenly spaced points | [Cav][cav-b] Resample Path, [BGN][bgn] Resample Curve, [Hou][hou] Resample, [TDS][tds] Resample, [NB][nb] Resample, [Gra][gra] Sample Polyline | yes | have | S |
| C2 | Simplify | Drops points that barely change the outline | [BGP][bgp] Simplify, [Ink][ink] Simplify, [Gra][gra] Simplify/Decimate, [GH][gh] Reduce | yes | have | S |
| C3 | Dash | Dashes and gaps along the path | [BGP][bgp] Dash, [Cut][cut] DashedLines, [Ink][ink] Dashed Stroke, [Gra][gra] Dash Pattern, [GH][gh] Dash Pattern | yes | have | S |
| C4 | Offset | Grows or shrinks closed shapes | [Ink][ink] Offset, [AE][ae] Offset Paths, [AI][ai] Offset Path, [Cut][cut] Expand/Contract, [Gra][gra] Offset Path, [Cav][cav-b] Path Offset | yes | have | S |
| C5 | Hatch | Fills with parallel lines | [Ink][ink] Hatches (rough) | yes | have | S |
| C6 | Hand-drawn | Wobbly, doubled sketch strokes | [Ink][ink] Sketch, [AI][ai] Scribble (part) | yes | have | S |
| C7 | **Trim path** | Shows the stroke only from start % to end %, plus an offset (draw-on) | [AE][ae] Trim Paths, [Lot][lot] Trim, [BGN][bgn] Trim Curve, [Hou][hou] Carve, [BGP][bgp] Length / Build, [Cav][cav-b] Chop Path / Path Offset | no | **P1** | S |
| C8 | **Round corners** | Fillets every corner by a radius | [AE][ae] Round Corners, [Cav][cav-b] Round, [Cut][cut] RoundCorners, [Gra][gra] Round Corners, [Ink][ink] Corners, [AI][ai] Round Corners, [BGN][bgn] Fillet Curve, [Hou][hou] Fillet, [GH][gh] Fillet | no | **P1** | S |
| C9 | Chamfer / bevel corners | Cuts every corner flat | [Cav][cav-b] Bevel, [Gra][gra] Bevel, [Ink][ink] Corners (chamfer) | no | P2 | S |
| C10 | Outline stroke | Turns the stroke into a filled outline | [Cut][cut] OutlineStroke, [AI][ai] Outline Stroke, [Gra][gra] Solidify Stroke, [CavS][cav-s] Outline, [BGP][bgp] Outline | no | P2 | M |
| C11 | Taper / variable width | The width changes along the path (taper ends, pressure) | [Ink][ink] Taper stroke / Power stroke, [BGP][bgp] Thickness, [BGN][bgn] Set Curve Radius, AI Width tool | no | P2 | M |
| C12 | Subdivide path | Adds N points in every segment | [Cav][cav-b] Add Divisions / Subdivide, [BGN][bgn] Subdivide Curve, [BGP][bgp] Subdivide, [InkX][inkx] Add Nodes, [Hou][hou] Refine | part | P2 | S |
| C13 | Reverse path | Reverses the direction | [Cav][cav-b] Reverse Path, [BGN][bgn] Reverse Curve, [Gra][gra] Reverse Paths, [Hou][hou] Reverse | no | P3 | S |
| C14 | Close / open paths | Closes open paths, or opens them at a point | [Gra][gra] Close Paths / Open Ends, [BGN][bgn] Set Spline Cyclic | no | P3 | S |
| C15 | Extend ends | Lengthens open ends along their tangent | [Cav][cav-b] Extend Open Paths, [GH][gh] Extend, [BGP][bgp] Length | no | P3 | S |
| C16 | Cut / split path | Splits at t values, points or a cutter line | [Gra][gra] Cut Path, [Hou][hou] PolyCut, [GH][gh] Shatter, [Ink][ink] Slice | no | P2 | S |
| C17 | Explode to segments | Each segment becomes its own path | [CavS][cav-s] Segment Path, [GH][gh] Explode, [Gra][gra] Separate Paths, [BGN][bgn] Split Edges | no | P2 | S |
| C18 | Join / weld paths | Joins touching ends into one path | [Cut][cut] MergePaths, [Gra][gra] Weld / Combine Paths, [Hou][hou] Fuse / Join, [GH][gh] Join, [TDS][tds] Join | no | P3 | S |
| C19 | Clean up | Merges near-duplicate points and removes zero-length segments | [Cav][cav-b] Clean Up, [BGN][bgn] Merge by Distance, [Hou][hou] Fuse, [InkX][inkx] Clean up path | no | P2 | S |
| C20 | Spline through points | Catmull-Rom, B-spline or Spiro curve through the points | [Gra][gra] Spline, [Ink][ink] BSpline / Spiro spline, [Hou][hou] PolySpline, [TDS][tds] Polyspline, [GH][gh] Interpolate | no | P2 | S |
| C21 | Points to path | Joins points in order into a polyline | [CavS][cav-s] Points to Path, [Gra][gra] Points to Polyline, [BGN][bgn] Points to Curves, [NB][nb] Connect, [Hou][hou] Add | no | P2 | S |
| C22 | Curves to lines | Flattens beziers into line segments | [Cav][cav-b] Curves to Lines, [InkX][inkx] Approximate Curves by Straight Lines | part | P3 | S |
| C23 | Straighten | Pulls handles toward the straight line | [InkX][inkx] Straighten Segments, [Hou][hou] Edge Straighten | no | P3 | S |
| C24 | Knot | Leaves gaps where paths cross over and under (Celtic knots) | [Cav][cav-b] Knot, [Ink][ink] Knot | no | P2 | M |
| C25 | Stitch | Rungs between two subpaths, like a ladder | [Cav][cav-b] Stitches, [Ink][ink] Stitch Sub-Paths | no | P3 | M |
| C26 | Holes | Removes holes, or punches one | [Cut][cut] RemoveHoles / AddHole, [Hou][hou] Hole | no | P3 | S |
| C27 | Remove overlaps | Deletes segments that lie on top of each other (for the plotter) | [Cut][cut] RemoveOverlaps | no | P3 | M |
| C28 | Bounding box | The rectangle, ellipse or rounded rectangle of the bounds | [CavU][cav-u] Bounding Box, [Gra][gra] Bounding Box, [BGN][bgn] Bounding Box, [Ink][ink] Bounding Box, [AI][ai] Convert to Shape | no | P2 | S |
| C29 | Convex hull | The tightest convex outline around the shapes | [CavS][cav-s] Convex Hull, [Gra][gra] Convex Hull, [BGN][bgn] Convex Hull, [GH][gh] Convex Hull | no | P2 | S |
| C30 | Fill between paths | A closed fill made from two or more open paths | [Ink][ink] Fill between strokes / many, [CavS][cav-s] Connect Shape | no | P3 | M |
| C31 | Inset rings (isolines) | Repeated inward offsets, like contour plowing | [CavS][cav-s] Isolines Shape, [Hou][hou] IsoOffset | no | P2 | S |
| C32 | Scribble fill | A loopy zig-zag fill at an angle | [AI][ai] Scribble, [Ink][ink] Hatches (rough) | part | P2 | M |
| C33 | Text along path | Glyphs placed along a curve | [Cut][cut] TextAlongPath, [NB][nb] Text On Path, Illustrator Type on a Path | no | P3 | M |
| C34 | Ruler / tick marks | Ticks at intervals along the path | [Ink][ink] Ruler / Measure Segments | no | P3 | S |
| C35 | Show handles | Draws anchors and handles as geometry | [Ink][ink] Show handles | no | P3 | S |
| C36 | Order for plotting | Reorders and flips paths to cut pen-up travel | [Hou][hou] Sort, [Cut][cut] (export) | no | P3 | M |
| C37 | Join style | Mitre, round, bevel or arc corner joins as geometry | [Ink][ink] Join type, [AE][ae] Offset Paths (line join) | no | P3 | S |

### D. Combine

| # | Our name | What it does | Tools | Have | Pri | Diff |
|---|---|---|---|---|---|---|
| D1 | Boolean | Union, subtract, intersect or exclude | [Cut][cut] Boolean*, [Cav][cav-b] Boolean / Pathfinder, [Ink][ink] Boolean operation, [Gra][gra] Boolean Operation, [AI][ai] Pathfinder, [BGN][bgn] Mesh Boolean, [GH][gh] Region Union | yes | have | S |
| D2 | Merge | Joins several inputs into one list | [AE][ae] Merge Paths (merge), [BGN][bgn] Join Geometry, [Hou][hou] Merge, [NB][nb] Combine | yes | have | S |
| D3 | Divide / fragment | Cuts overlaps into separate faces (Pathfinder Divide) | [AI][ai] Divide / Trim / Crop / Outline, [Ink][ink] Boolean (division), [Hou][hou] Boolean Fracture | no | P2 | M |
| D4 | **Clip to shape** | Keeps only the parts of the strokes inside a mask shape (or outside it when inverted) | [Cut][cut] Mask, [Gra][gra] Clipping Mask / Mask, [Ink][ink] Power clip / Power mask, [Hou][hou] Clip, [TDS][tds] Clip | no | **P1** | M |
| D5 | **Blend (steps)** | N in-between shapes from A to B: shape, colour and transform | [AI][ai] Blend, [Ink][ink] Interpolate Sub-Paths, [InkX][inkx] Interpolate Between Paths, [BGN][bgn] Interpolate Curves, [Hou][hou] Sequence Blend, [TDS][tds] Sequence Blend | no | **P1** | M |
| D6 | Morph (animated) | One shape that tweens between targets over time | [Cav][cav-b] Morph / Blend Shape, [Gra][gra] Morph, [Hou][hou] Blend Shapes, AE path keyframes | no | P2 | M |
| D7 | Path average | The mean of several paths | [Cav][cav-b] Path Average | no | P3 | M |
| D8 | Flatten layers | Removes the parts hidden under upper shapes (for the plotter or laser) | [Cut][cut] Flatten / LayeredStack, [Gra][gra] Flatten Vector | no | P3 | M |
| D9 | Attach | Slides shapes until they touch, or glues path ends to another path | [Cut][cut] Attach, [Ink][ink] Attach path | no | P3 | M |
| D10 | Fit within | Scales and centres the shapes into a box | [Cut][cut] FitWithin, [NB][nb] Fit / Fit To, [Hou][hou] Match Size | no | P2 | S |
| D11 | Align / distribute | Aligns edges or centres, spreads evenly | [NB][nb] Align / Distribute, [Cav][cav-b] Align, [GH][gh] Align | no | P3 | S |
| D12 | Reference object | Brings in another object's live output (clone) | [Ink][ink] Clone original, [BGN][bgn] Object Info, [Hou][hou] Object Merge | no | P2 | S |
| D13 | Connect shapes | A bridge or hull between two shapes | [CavS][cav-s] Connect Shape, [TDS][tds] Bridge | no | P3 | M |
| D14 | Fill rule | Even-odd or non-zero for combined paths | [Cav][cav-b] Fill Rule | no | P3 | S |
| D15 | Group / ungroup | Nests or flattens shape lists | [NB][nb] Group / Ungroup, [Gra][gra] Into Group, [CavS][cav-s] Group | part | P3 | S |

### E. Generators

| # | Our name | What it does | Tools | Have | Pri | Diff |
|---|---|---|---|---|---|---|
| E1 | Circle | | [BGN][bgn] Curve Circle, [Gra][gra] Circle, [NB][nb] Ellipse | yes | have | S |
| E2 | Rectangle | | [CavS][cav-s] Rectangle, [Gra][gra] Rectangle, [NB][nb] Rect | yes | have | S |
| E3 | Polygon | | [CavS][cav-s] Polygon, [Gra][gra] Regular Polygon, [NB][nb] Polygon | yes | have | S |
| E4 | Star | | [CavS][cav-s] Star, [Gra][gra] Star, [BGN][bgn] Star | yes | have | S |
| E5 | Line | | [Gra][gra] Line, [BGN][bgn] Curve Line, [NB][nb] Line | yes | have | S |
| E6 | Ellipse | Separate x and y radii | [CavS][cav-s] Ellipse, [Gra][gra] Ellipse | no | P2 | S |
| E7 | Arc / ring / pie | A partial circle, an annulus or a slice | [CavS][cav-s] Arc / Ring, [Gra][gra] Arc, [BGN][bgn] Arc, [NB][nb] Arc, [Ink][ink] Ellipse from points | no | P2 | S |
| E8 | **Spiral** | Archimedean or log spiral by turns and radii | [CavS][cav-s] Spiral, [Gra][gra] Spiral, [BGN][bgn] Curve Spiral, [Hou][hou] Spiral, Inkscape Spiral tool | no | **P1** | S |
| E9 | Superellipse / supershape | The Lamé curve and Gielis superformula | [CavS][cav-s] Super Ellipse / Super Shape, [TDS][tds] Superquad | no | P2 | S |
| E10 | Gear | A cogwheel with teeth | [CavS][cav-s] Cogwheel, [Ink][ink] Gears, [InkX][inkx] Gear / Rack Gear | no | P3 | S |
| E11 | Arrow / capsule / heart | Preset icon-like shapes | [CavS][cav-s] Arrow / Capsule, [Gra][gra] Arrow / Heart | no | P3 | S |
| E12 | Bezier segment | Cubic or quadratic segment from 4 or 3 points | [CavS][cav-s] Bezier, [BGN][bgn] Bezier Segment / Quadratic Bezier, [NB][nb] Quad Curve | no | P3 | S |
| E13 | Line grid | Cartesian, polar or isometric grid lines | [Gra][gra] Grid, [InkX][inkx] Cartesian / Polar / Isometric Grid, [Ink][ink] Construct grid | no | P2 | S |
| E14 | Rectangle pattern | A checkerboard or stripe of rectangles | [CavS][cav-s] Rectangle Pattern, [CavSh][cav-sh] Checkerboard | no | P3 | S |
| E15 | Voronoi cells | | [Gra][gra] Voronoi Cells, [GH][gh] Voronoi, [InkX][inkx] Voronoi Diagram, [Hou][hou] Voronoi Fracture | yes | have | M |
| E16 | Delaunay | | [Gra][gra] Triangulate, [GH][gh] Delaunay Edges, [Hou][hou] Triangulate 2D | yes | have | M |
| E17 | Flow lines | | [CavU][cav-u] Flow Field Modifier (particles), [GH][gh] Field Line | yes | have | M |
| E18 | L-system | | [Gra][gra] L-System / Turtle Path, [Hou][hou] L-System, [TDS][tds] LSystem, [InkX][inkx] L-system | yes | have | M |
| E19 | Recursive subdivision | | [CavS][cav-s] Quad Tree Shape (related) | yes | have | S |
| E20 | Contours (marching squares) | | [Hou][hou] Extract Contours, [Cav][cav-b] Contours to Sub-Meshes | yes | have | M |
| E21 | Text outlines | Glyph outlines from a font | [CavS][cav-s] Text, [Gra][gra] Text to Vector, [BGN][bgn] String to Curves, [NB][nb] Textpath, [Hou][hou] Font | no | P2 | M |
| E22 | Single-stroke text | Hershey fonts for the plotter | [InkX][inkx] Hershey Text | no | P3 | M |
| E23 | SVG import | Paths from an SVG string or file | [CavS][cav-s] SVG Shape, [Gra][gra] SVG to Graphic, [NB][nb] Import Svg | no | P2 | S |
| E24 | Image to shapes | Traces an image into vectors | [CavS][cav-s] Image to Shapes, [Gra][gra] Vectorize, AI Image Trace | no | P3 | L |
| E25 | Metaballs | The iso-outline of blobby circles | [CavS][cav-s] Metaballs, [TDS][tds] Metaball, Figma "Blobs" [Fig][fig] | no | P2 | M |
| E26 | Parametric curve | x(t), y(t): Lissajous, harmonograph, spirograph, function plot | [InkX][inkx] Spirograph / Parametric Curves / Function Plotter, [Hou][hou] Labs Sine Wave | no | P2 | S |
| E27 | Quad tree | Splits space where the points are dense | [CavS][cav-s] Quad Tree Shape, [GH][gh] QuadTree | no | P2 | M |
| E28 | Branching tree | A random recursive tree | [InkX][inkx] Random Tree, [Hou][hou] Labs Tree generators, [Ink][ink] Recursive skeleton | no | P3 | M |
| E29 | Trails | The path a moving point leaves over time | [CavS][cav-s] Trails, [TDS][tds] Trail, [TDC][tdc] Trail | no | P2 | M |
| E30 | Rays | Lines cast from a point until they hit shapes | [CavS][cav-s] Ray, [Hou][hou] Ray, [TDS][tds] Ray | no | P3 | M |
| E31 | Shortest path | The path between points across a graph or obstacles | [CavS][cav-s] Shortest Path, [Hou][hou] Find Shortest Path, [BGN][bgn] Shortest Edge Paths | no | P3 | M |
| E32 | Wave function collapse | Tile layout from neighbour rules | [Hou][hou] Labs 2D Wave Function Collapse | no | P3 | L |
| E33 | Lightning | A branching jagged bolt | [Hou][hou] Labs Lightning | no | P3 | M |
| E34 | Straight skeleton | The medial skeleton of a polygon | [Hou][hou] Labs Straight Skeleton 2D | no | P3 | L |
| E35 | Mandelbrot / fractal | An escape-time fractal | [Gra][gra] Mandelbrot | no | P3 | M |
| E36 | QR / barcode | | [Gra][gra] QR Code, [InkX][inkx] QR Code / Barcode | no | P3 | S |
| E37 | Wireframe solids | A polyhedron or sphere projected to lines | [InkX][inkx] 3D Polyhedron / Wireframe Sphere | no | P3 | M |

### F. Drivers over time

| # | Our name | What it does | Tools | Have | Pri | Diff |
|---|---|---|---|---|---|---|
| F1 | Time | Seconds × speed | [Gra][gra] Animation Time / Real Time, [BGN][bgn] Scene Time, [TDC][tdc] Timer | yes | have | S |
| F2 | **Oscillate** | Sine, square, triangle or saw between min and max, with frequency and phase | [Cav][cav-b] Oscillator, [TDC][tdc] LFO / Wave, [NB][nb] Wave, [Hyd][hyd] osc, [AEx][aex] Math.sin | no | **P1** | S |
| F3 | Noise over time (wiggle) | Smooth random wander: frequency, amplitude, octaves | [Cav][cav-b] Noise, [AEx][aex] wiggle(), [TDC][tdc] Noise, [AE][ae] Wiggle Transform | part | P2 | S |
| F4 | Curve / keyframes | Value from an editable curve over time | [Gra][gra] Evaluate Curve, [BGN][bgn] Float Curve, [TDC][tdc] Keyframe / Lookup | no | P2 | M |
| F5 | Spring / lag | Follows a target with stiffness and damping (overshoot) | [Cav][cav-b] Spring, [TDC][tdc] Spring / Lag / Filter | no | P2 | M |
| F6 | Ease / S-curve | Remaps 0–1 by an easing function | [TDC][tdc] S Curve, [AEx][aex] ease(), [BGN][bgn] Map Range (smoothstep) | no | P2 | S |
| F7 | Step time | Holds values for N frames (posterize time) | [AEx][aex] posterizeTime, [Gra][gra] Step Animation Time | no | P2 | S |
| F8 | Loop / ping-pong | Wraps or reflects time within a range | [AEx][aex] loopOut, [TDC][tdc] Cycle, [CavU][cav-u] Local Time | no | P2 | S |
| F9 | Local time | Gives one object its own offset and speed | [CavU][cav-u] Local Time / Animation Control, [TDC][tdc] Speed | no | P2 | S |
| F10 | Accumulate | Integrates a rate into a running total | [CavU][cav-u] Accumulator, [TDC][tdc] Speed, [BGN][bgn] Accumulate Field, [NB][nb] Running Total | no | P2 | S |
| F11 | Delay / value at time | The input as it was t seconds ago | [AEx][aex] valueAtTime, [TDC][tdc] Delay, [BGP][bgp] Time Offset | no | P2 | M |
| F12 | Build / reveal sequence | Draws strokes one after another | [BGP][bgp] Build, [AE][ae] Trim Paths (individually) | no | P2 | S |
| F13 | Visibility sequence | Shows one child at a time in turn | [Cav][cav-b] Visibility Sequence, [TDC][tdc] Sequencer | no | P3 | S |
| F14 | Counter / timer / pulse | Counts, ticks or fires triggers | [CavU][cav-u] Timeline Counter, [TDC][tdc] Count / Timer / Pulse / Trigger | no | P3 | S |
| F15 | Envelope (ADSR) | Attack, decay, sustain, release after a trigger | [TDC][tdc] Trigger / Envelope | no | P3 | S |
| F16 | Audio reactive | The level or band energy of the sound | [Cav][cav-b] Sound, [TDC][tdc] Audio Spectrum / Analyze, [BGN][bgn] Sample Sound Frequencies | no | P3 | M |
| F17 | Pointer | Mouse or pen position as a value | [Gra][gra] Pointer Position, [BGN][bgn] Mouse Position, [TDC][tdc] Mouse In | no | P2 | S |
| F18 | Beat / BPM | Phase locked to a tempo | [TDC][tdc] Beat / Ableton Link, [Hyd][hyd] array `.fast()` | no | P3 | S |
| F19 | Trail / history | A buffer of past values | [TDC][tdc] Trail | no | P3 | M |
| F20 | Auto-animate in/out | Procedural entry and exit animation | [Cav][cav-b] Auto-Animate | no | P3 | M |
| F21 | Slope / velocity | The rate of change of a value | [TDC][tdc] Slope, [CavU][cav-u] Velocity Context | no | P3 | S |
| F22 | Sequence of values | Steps through a list over time | [CavU][cav-u] Sequence, [Hyd][hyd] arrays (`[a,b].fast()`), [TDC][tdc] Pattern | no | P2 | S |

### G. Drivers per copy

| # | Our name | What it does | Tools | Have | Pri | Diff |
|---|---|---|---|---|---|---|
| G1 | Index of copy | The copy number i and the count n, as context | [CavU][cav-u] Index Context, [Gra][gra] Read Index, [BGN][bgn] Index, [Cut][cut] `rep` | no | P2 (infrastructure, build with P1) | M |
| G2 | **Random per copy** | A seeded random value per copy (rotation, scale, colour, …) | [Cav][cav-b] Random, [Gra][gra] Vary Rotations / Vary Scales, [BGN][bgn] Random Value / Randomize Transforms, [Hou][hou] Attribute Randomize | no | **P1** | S |
| G3 | **Stagger** | Offsets the time or value by copy index, with an ease across the copies | [Cav][cav-b] Stagger, AE text Range Selector [AE][ae], [BGP][bgp] Time Offset | no | **P1** | M |
| G4 | **Gradient across copies** | A value from A to B across copies, with an easing curve | [Cav][cav-b] Number Range, [Gra][gra] Number Sequence, [NB][nb] Range, [TDC][tdc] Pattern | no | **P1** | S |
| G5 | Colour per copy | A colour from a ramp or palette by copy | [CavU][cav-u] Index to Color / Color Array, [Cav][cav-b] Number Range to Color, [Gra][gra] Vary Fill/Stroke Colors, [BGN][bgn] Color Ramp | no | P2 | S |
| G6 | Pick from list | Takes the i-th or a random item of a list (shapes, numbers, colours) | [CavU][cav-u] Shape/Value/Color Array, [NB][nb] Pick, [Gra][gra] Item at Index | no | P2 | S |
| G7 | Position along path | The value from the copy's t along its path | [CavU][cav-u] Length Context, [BGN][bgn] Spline Parameter | no | P2 | S |
| G8 | Velocity per copy | The value from each copy's speed | [CavU][cav-u] Velocity / Velocity Magnitude Context | no | P3 | M |
| G9 | Mix drivers | Adds, multiplies or blends several drivers | [Cav][cav-b] Behaviour Mixer / Value Blend | no | P3 | S |
| G10 | Seed | A per-object seed that the randoms follow | [CavU][cav-u] Layer Seed, [BGN][bgn] Hash Value | part | P3 | S |
| G11 | Per-copy override | Hand-edits one copy's value | [Cav][cav-b] Manipulator, Figma instance overrides | no | P3 | M |

### H. Drivers by position / falloff

| # | Our name | What it does | Tools | Have | Pri | Diff |
|---|---|---|---|---|---|---|
| H1 | **Falloff** | 0–1 by distance to a point, line, shape or box, with a curve (linear, radial, shape) | [CavU][cav-u] Falloff / Range Falloff, [Hou][hou] Attribute Fade / Soft Transform, [BGN][bgn] Geometry Proximity | no | **P1** | M |
| H2 | Distance | The distance from each copy or point to a target | [Cav][cav-b] Distance, [BGN][bgn] Geometry Proximity, [Gra][gra] Distance, [NB][nb] Distance, [GH][gh] Proximity 2D | no | P2 | S |
| H3 | Is inside | 1 if inside a shape, otherwise 0 | [Cav][cav-b] Is Within, [Gra][gra] Point Inside, [BGN][bgn] Raycast | no | P2 | S |
| H4 | Noise field | Noise at the position (x, y, t) | [BGN][bgn] Noise Texture, [Hou][hou] Attribute Noise, [Cav][cav-b] Noise | yes | have | S |
| H5 | Image sample | The brightness or colour of an image at the position | [CavU][cav-u] Image Sampler, [Cav][cav-b] Material Sampler, [BGN][bgn] Image Texture, [Hou][hou] Attrib from Map | no | P2 | M |
| H6 | Linear gradient field | 0–1 along an axis or between two points | [BGN][bgn] Gradient Texture, [CavU][cav-u] Falloff (linear) | no | P2 | S |
| H7 | Angle / radius field | Polar angle and radius about a centre | [BGN][bgn] Separate Cylindrical, [Gra][gra] Angle To | no | P3 | S |
| H8 | Vector field | A direction at each position (curl, radial, from paths) | [CavU][cav-u] Direction Field / Path Field, [Hou][hou] Tangent Field, [GH][gh] Field Line / Spin Force | no | P2 | M |
| H9 | Closest point on path | The position, t and tangent of the nearest point on a curve | [BGN][bgn] Sample Curve, [GH][gh] Curve Closest Point, [Gra][gra] Evaluate Path, [NB][nb] Point On Path | no | P2 | S |
| H10 | Area range | A value from the copy's area or size | [Cav][cav-b] Area Range | no | P3 | S |
| H11 | Look at | Turns to face a point or object | [Cav][cav-b] Look At, [BGN][bgn] Align Rotation to Vector, [Rive][rive] Rotation constraint | no | P2 | S |
| H12 | Transform constraints | Copies or limits position, rotation or scale from a target (with strength) | [Rive][rive] Translation / Rotation / Scale / Transform, [CavU][cav-u] Transform / Bounding Box / Comp Constraint | no | P3 | M |
| H13 | Follow path | Rides along a path at a distance or %, oriented to it | [Rive][rive] Follow Path, [Cav][cav-b] Travel Deformer, AE auto-orient [AE][ae], [Hou][hou] Creep | no | P2 | M |
| H14 | Distance / IK constraint | Keeps within a distance; inverse-kinematic chains | [Rive][rive] Distance / IK, [CavU][cav-u] Distance Constraint | no | P3 | L |
| H15 | Neighbour blur / transfer | Smooths or copies values from nearby points | [BGN][bgn] Blur Attribute / Sample Nearest, [Hou][hou] Attribute Blur / Transfer | no | P3 | M |

### I. Colour

| # | Our name | What it does | Tools | Have | Pri | Diff |
|---|---|---|---|---|---|---|
| I1 | Style | Fill, stroke and width | [Gra][gra] Fill / Stroke, [CavU][cav-u] Fill / Stroke | yes | have | S |
| I2 | Tint / hue-sat / opacity | Shifts the colours of the shapes | [BGP][bgp] Tint / Hue Saturation / Opacity, [Cav][cav-b] HSV/Color Material Override, [Cut][cut] (Modify Color), [Hyd][hyd] hue / saturate | no | P2 | S |
| I3 | Colour ramp / palette | Maps 0–1 to a gradient or a palette | [BGN][bgn] Color Ramp, [Gra][gra] Evaluate Gradient, [CavF][cav-f] Gradient Map | no | P2 | S |
| I4 | Mix colours | Lerps colours in RGB, HSV or OKLab | [Cav][cav-b] Color Blend, [Gra][gra] Mix Colors, [BGN][bgn] Mix | no | P2 | S |
| I5 | Colour from parts | HSV, HSL or RGB numbers to a colour, and back | [Gra][gra] HSLA/HSVA/RGBA to Color, [CavU][cav-u] HSV Color / Color Info, [BGN][bgn] Combine/Separate Color, [NB][nb] Hsb Color | no | P2 | S |
| I6 | Gradient fill | A linear, radial or multi-point gradient as a fill | [CavSh][cav-sh] Gradient / Multi-Point Gradient, [Gra][gra] Gradient nodes | no | P2 | M |
| I7 | Contrasting colour | Black or white, whichever reads better on a given colour | [CavU][cav-u] Contrasting Color | no | P3 | S |
| I8 | Palette from image | Pulls N dominant colours from an image | [Gra][gra] Image Color Palette | no | P3 | M |
| I9 | Swap colour | Replaces one colour with another | [Cav][cav-b] Swap Color Override | no | P3 | S |
| I10 | Blend mode | Multiply, screen and the other blend modes per object | [Cav][cav-b] Blend Modes, [Gra][gra] Blend Mode, [Hyd][hyd] add / mult / diff | no | P2 | S |
| I11 | Blackbody / temperature | A colour from a Kelvin temperature | [BGN][bgn] Blackbody | no | P3 | S |
| I12 | Hard / soft mix | Colour where shapes overlap | [AI][ai] Pathfinder Hard Mix / Soft Mix | no | P3 | M |

### J. Utilities / maths

| # | Our name | What it does | Tools | Have | Pri | Diff |
|---|---|---|---|---|---|---|
| J1 | Number | | [Gra][gra] Number Value, [NB][nb] Number | yes | have | S |
| J2 | Math | | [CavU][cav-u] Math, [BGN][bgn] Math, [Gra][gra] arithmetic | yes | have | S |
| J3 | Random number | | [Gra][gra] Random, [BGN][bgn] Random Value | yes | have | S |
| J4 | Map range | Remaps a value from one range to another, with clamp | [BGN][bgn] Map Range, [Gra][gra] Remap, [NB][nb] Convert Range, [Hou][hou] Attribute Remap, [CavU][cav-u] (Math) | no | P2 | S |
| J5 | Clamp / min / max | | [BGN][bgn] Clamp, [Gra][gra] Clamp/Min/Max, [TDC][tdc] Limit | part | P2 | S |
| J6 | Compare / logic / switch | If/else, comparisons, choosing between inputs | [CavU][cav-u] Comparison / Logic / If Else, [BGN][bgn] Compare / Switch / Index Switch, [Gra][gra] logic / Switch, [TDC][tdc] Logic / Switch | no | P2 | S |
| J7 | Expression | One line of maths over the inputs | [Gra][gra] Math Formula, [CavU][cav-u] JS Math, [AEx][aex] expressions, [TDC][tdc] Expression | part | P2 | S |
| J8 | Vector maths | 2D add, length, angle, normalise, dot | [Gra][gra] vec2 nodes, [BGN][bgn] Vector Math, [CavU][cav-u] Math2 | no | P2 | S |
| J9 | Lists | Count, item at, slice, reverse, shuffle, sort, repeat, zip | [NB][nb] list nodes, [Gra][gra] data-list, [BGN][bgn] List | no | P3 | M |
| J10 | Strings | Format, join and generate text (dates, random, timecode) | [CavU][cav-u] String Generator, [NB][nb] string, [Gra][gra] string | no | P3 | S |
| J11 | Measure | Length, area, centroid, bounds, point count | [CavU][cav-u] Measure / Path Length / Bounding Box, [Gra][gra] Area / Centroid / Path Length, [BGN][bgn] Curve Length | no | P2 | S |
| J12 | Sample path | The point and tangent at t | [BGN][bgn] Sample Curve, [Gra][gra] Evaluate Path, [NB][nb] Point On Path | no | P2 | S |
| J13 | Bake copies | Turns copies into real shapes | [BGN][bgn] Realize Instances, [Cav][cav-b] Flatten Shape Layers, [Gra][gra] Flatten Vector | no | P2 | S |
| J14 | Reroute / null | | [CavU][cav-u] Null, [NB][nb] Null | no | P3 | S |
| J15 | Data table | CSV or spreadsheet rows as values | [CavU][cav-u] Spreadsheet, [NB][nb] Import Csv, [BGN][bgn] Import CSV | no | P3 | M |
| J16 | Rig / UI controls | Exposed dials, dropdowns and gizmos | [CavU][cav-u] Rig Control / Custom Dropdown, [BGN][bgn] Dial/Linear Gizmo | no | P3 | M |
| J17 | Repeat zone / for-each | Runs a sub-graph N times or once per item | [BGN][bgn] Repeat Zone / For Each, [Gra][gra] Iterate / Map, [Hou][hou] For-Each | no | P2 | L |
| J18 | Simulation / feedback zone | Carries state from the last frame (a solver) | [BGN][bgn] Simulation Zone, [Hou][hou] Solver, [CavU][cav-u] (Value Solver) [Cav][cav-b] | no | P2 | L |
| J19 | Per-point attributes | Stores and reads named per-point values | [BGN][bgn] Store/Named Attribute, [Gra][gra] Read/Write Attribute, [Hou][hou] Attribute Create / Wrangle | no | P2 | M |
| J20 | Code node | Custom JS | [CavU][cav-u] JavaScript Utility/Modifier, [Hou][hou] Wrangle | yes | have | M |
| J21 | Output / Viewer | | [BGN][bgn] Viewer, [TDC][tdc] Null/Out | yes | have | S |
| J22 | Matrix / transform ops | Composes, inverts or decomposes transforms | [BGN][bgn] Matrix nodes, [Gra][gra] Transform decompose / Bake Transform | part | P3 | S |
| J23 | Debug / warning | Logs a value, or warns in the node | [Gra][gra] Debug Log, [BGN][bgn] Warning | no | P3 | S |

### K. Physics / simulation

| # | Our name | What it does | Tools | Have | Pri | Diff |
|---|---|---|---|---|---|---|
| K1 | Relax points | Lloyd relaxation | [Gra][gra] Relax Points, [Hou][hou] Relax | yes | have | M |
| K2 | Particle emitter | Emits points with velocity and life | [CavS][cav-s] Particle Shape, [CavU][cav-u] Particle / Distribution / JavaScript Emitter, [TDS][tds] Particle, [Hou][hou] POP | no | P2 | L |
| K3 | Gravity / force | A constant force on particles | [CavU][cav-u] Force Modifier, [BGN][bgn] Custom Force | no | P2 | M |
| K4 | Drag | Slows particles down | [CavFD][cav-fd] Drag Field | no | P2 | S |
| K5 | Turbulence | Noise force | [CavU][cav-u] Turbulence Modifier | no | P2 | M |
| K6 | Vortex | Swirl force about a point | [CavU][cav-u] Vortex Modifier / Vortex Field | no | P3 | M |
| K7 | Attractor | A pull toward a point | [CavU][cav-u] Attractor Field / Magnetic Modifier | no | P3 | M |
| K8 | Goal / seek | Steers particles toward target positions | [CavU][cav-u] Goal Modifier | no | P3 | M |
| K9 | Path force | Particles follow a path | [CavU][cav-u] Path Modifier / Path Field | no | P3 | M |
| K10 | Flow field force | Particles advected by a field | [CavU][cav-u] Flow Field Modifier | no | P3 | M |
| K11 | Speed limit / visual by age | Caps speed; scale or colour by age | [CavU][cav-u] Speed Modifier / Visual Modifier | no | P3 | S |
| K12 | Buoyancy | A fluid-like lift force | [CavU][cav-u] Buoyancy Field | no | P3 | M |
| K13 | Collisions | Bounce, stick or recolour on contact | [CavU][cav-u] Collision Events (Color/Impulse/Sticky/Visibility), [BGN][bgn] Collider | no | P3 | L |
| K14 | Rigid bodies | 2D rigid-body physics | [CavS][cav-s] Forge Dynamics, [Hou][hou] RBD Bullet Solver, [TDC][tdc] Bullet Solver | no | P3 | L |
| K15 | Physics constraints | Pin, distance and bridge joints | [CavU][cav-u] Pin / Distance / Bridge Constraint | no | P3 | L |
| K16 | Soft body / ropes | Verlet springs: cloth, rope, jelly | [Hou][hou] Vellum, [BMod][bmod] Soft Body / Cloth, [TDS][tds] Spring, [Cav][cav-b] Mesh Solver | no | P3 | L |
| K17 | Wave / ripple sim | The wave equation over a grid | [Hou][hou] Ripple Solver | no | P3 | M |
| K18 | Growth (differential / DLA) | Curves that grow and repel themselves | [Hou][hou] Solver (custom); none of the other tools has it built in | no | P3 | L |

### L. Image / raster filters

| # | Our name | What it does | Tools | Have | Pri | Diff |
|---|---|---|---|---|---|---|
| L1 | Blur | Gaussian, box, directional, zoom, radial, motion | [CavF][cav-f] Gaussian/Box/Fast/Directional/Zoom/Luminance/Bilateral Blur, [Gra][gra] Blur / Motion Blur / Radial Blur | no | P2 | M |
| L2 | Glow / bloom | | [CavF][cav-f] Glow, [Gra][gra] Outer/Inner Glow, [AI][ai] Outer Glow | no | P2 | M |
| L3 | Drop / inner shadow | | [CavF][cav-f] Drop / Inner Shadow, [Gra][gra] Drop/Inner Shadow, [AI][ai] Drop Shadow | no | P2 | S |
| L4 | Grain | Film-grain noise overlay | [CavF][cav-f] Grain, Figma "Noise & Texture" [Fig][fig] | no | P2 | S |
| L5 | Halftone | Dot screen | [CavF][cav-f] Halftone, [Gra][gra] Color Halftone | no | P2 | M |
| L6 | Dither | Ordered or error-diffusion dithering | [CavF][cav-f] Dithering | no | P2 | M |
| L7 | Pixelate | | [CavF][cav-f] Pixelate, [Gra][gra] Pixelate, [Hyd][hyd] pixelate | no | P3 | S |
| L8 | Posterize | | [CavF][cav-f] Posterize, [Gra][gra] Posterize, [Hyd][hyd] posterize | no | P3 | S |
| L9 | Threshold / luma key | | [CavF][cav-f] Threshold / Chroma Key, [Gra][gra] Threshold, [Hyd][hyd] thresh / luma | no | P3 | S |
| L10 | Invert | | [CavF][cav-f] Invert, [Gra][gra] Invert, [Hyd][hyd] invert | no | P3 | S |
| L11 | Tone adjust | Levels, curves, brightness/contrast, gamma, exposure | [CavF][cav-f] Levels/Curves/Brightness/Gamma, [Gra][gra] adjustments, [Hyd][hyd] brightness/contrast | no | P3 | S |
| L12 | Gradient map / tritone | | [CavF][cav-f] Gradient Map / Tritone, [Gra][gra] Gradient Map | no | P3 | S |
| L13 | HSV adjust | | [CavF][cav-f] HSV Adjustment, [Gra][gra] Hue/Saturation, [Hyd][hyd] hue/saturate | no | P3 | S |
| L14 | Black & white / channel mix | | [CavF][cav-f] Black and White / Shift Channels, [Gra][gra] Black White / Channel Mixer | no | P3 | S |
| L15 | RGB split | Chromatic aberration | [CavF][cav-f] RGB Split / Chromatic Aberration, [Hyd][hyd] shift | no | P3 | S |
| L16 | Edge detect | | [CavF][cav-f] Edge Detection, [Gra][gra] Find Edges | no | P3 | M |
| L17 | Pixel sort | | [CavF][cav-f] Pixel Sorting | no | P3 | M |
| L18 | Slit scan | | [CavF][cav-f] Slit Scan | no | P3 | M |
| L19 | Scan lines / stripes / blinds | | [CavF][cav-f] Scan Lines / Stripes / Venetian Blinds | no | P3 | S |
| L20 | Vignette | | [CavF][cav-f] Vignette | no | P3 | S |
| L21 | Lighting / emboss | | [CavF][cav-f] Lighting, [Gra][gra] Emboss / Bevel Emboss | no | P3 | M |
| L22 | Raster warp | Distortion, ripple, twist, spherise, polar and displace on pixels | [CavF][cav-f] Distortion/Ripple/Twist/Spherise/Polar/Distort Edges/Scrape, [Gra][gra] Warp/Twirl/Displace, [Hyd][hyd] modulate* | no | P3 | M |
| L23 | Raster mirror / kaleid | | [CavF][cav-f] Mirror, [Hyd][hyd] kaleid / repeat | no | P3 | S |
| L24 | Feedback | Draws the previous frame back in, transformed | [Hyd][hyd] src(o0) / prev, TouchDesigner Feedback TOP / [TDC][tdc] Feedback | no | P2 | M |
| L25 | Erode / dilate / sharpen / median | | [CavF][cav-f] Erosion / Sharpen, [Gra][gra] Minimum-Maximum / Median / Sharpen / High Pass | no | P3 | S |
| L26 | Wipes / light sweep | | [CavF][cav-f] Linear Wipe / Radial Wipe / Light Sweep | no | P3 | S |
| L27 | Custom shader | A user-written GLSL or SkSL filter | [CavF][cav-f] SkSL Filter, [CavSh][cav-sh] SkSL Shader, [Hyd][hyd] (all) | no | P2 | L |
| L28 | Noise texture | Value, Perlin or fractal noise as a fill | [CavSh][cav-sh] Noise, [BGN][bgn] Noise Texture, [Gra][gra] Noise Pattern, [Hyd][hyd] noise | no | P2 | M |
| L29 | Voronoi / Worley texture | | [CavSh][cav-sh] Voronoi, [BGN][bgn] Voronoi Texture, [Hyd][hyd] voronoi | no | P3 | M |
| L30 | Pattern textures | Wave, brick, checker, magic, Gabor, gradient | [BGN][bgn] Wave/Brick/Checker/Magic/Gabor/Gradient Texture, [Hyd][hyd] osc / gradient / shape | no | P3 | M |
| L31 | Rasterize / vectorize | Turns vectors into pixels and back | [Gra][gra] Rasterize / Vectorize, [AI][ai] Rasterize | no | P3 | L |
| L32 | Brush strokes | Raster brush along paths | [Gra][gra] Brush Strokes / Basic Brush | no | P3 | L |

**The 15 P1 items, in a suggested build order.**
1. Per-copy context: G1 Index of copy, with G2 Random per copy, G4 Gradient across copies and G3 Stagger.
2. F2 Oscillate.
3. H1 Falloff.
4. A5 Transform repeat and A6 Mirror.
5. C7 Trim path and C8 Round corners.
6. B2 Twist, B5 Wave and B7 Jitter points.
7. D4 Clip to shape and D5 Blend (steps).
8. E8 Spiral.

Everything P1 is S or M.
- Trim, round corners and clip can use Paper.js or Clipper2, which note O already recommends.
- Stagger and Falloff need the per-copy context from doc 15 §3.3.

---

## Raw lists by source (compact)

### Cavalry ([behaviours][cav-b], [utilities][cav-u], [shapes][cav-s], [distributions][cav-d], [filters][cav-f], [shaders][cav-sh]); taken from `cavalry.studio/docs/sitemap.xml`

- **Behaviours (78):**
  3D Matrix, Add Divisions, Align, Alpha Material Override, Apply Distribution, Apply Layout, Area Range, Auto-Animate, Auto-Crop, Behaviour Mixer, Bend Deformer, Bevel, Blend Shape, Blend Sub-Mesh Positions, Boolean, Chop Path, Clean Up, Color Blend, Color Material Override, Contours to Sub-Meshes, Curves to Lines, Distance, Extend Open Paths, Fill Rule, Flare, Flatten Shape Layers, Four Point Warp, Frame, Get Vector, HSV Material Override, Is Within, JavaScript Deformer, Knot, Lattice Deformer, Look At, Manipulator, Material Sampler, Mesh Solver, Modulate, Morph, Motion Stretch, Noise, Number Range, Number Range to Color, Oscillator, Path Average, Path Offset, Path Relax, Pathfinder, Pinch, Position Blend, Push Along Vector, Random, Resample Path, Reverse Path, Round, Rubber Hose Limb, Skew, Sound, Spring, Squash and Stretch, Stagger, Stitches, Sub-Mesh, Subdivide, Swap Color Override, Travel Deformer, Value, Value2, Value3, Value Blend, Value2 Blend, Value3 Blend, Value Solver, Value2 Solver, Visibility Sequence, Voxelize, Wave.
  (Cavalry has no separate "Deformers" category. The deformers are Bend, Lattice, Travel and JavaScript, and they sit in Behaviours.)
- **Utilities (101):**
  Accumulator, Animation Control, Apply Character Spacing/Font Size/Font Style/OpenType/Text Material/Typeface, Array Manipulator, Asset Array, Asset from Smart Folder, Attractor Field, Body Settings Collision Event, Bounding Box, Bounding Box Constraint, Bridge Constraint, Buoyancy Field, Camera, Camera Guide, Color Array, Color Collision Event, Color Info, Comparison, Comp Constraint, Component Constraint, Contrasting Color, Count Sub-Meshes, Custom Dropdown, Data Modifier, Direction Field, Distance Constraint, Distribution Emitter, Drag Field, Falloff, Fill, Flow Field Modifier, Force Modifier, Get Name, Get Sub-Mesh Transform, Goal Modifier, HSV Color, If Else, Image Modifier, Image Sampler, Impulse Collision Event, Index Context, Index to Color, JavaScript Emitter/Modifier/Utility, JS Math, Lattice Controller, Layer Seed, Length Context, Local Time, Logic, Magnetic Modifier, Math, Math2, Math3, Measure, Measure Text, Null, Particle Emitter, Path Field, Path Length, Path Modifier, Pin Constraint, Radius, Range Falloff, Rig Control, Scheduling Group, Seconds to Frames, Sequence, Shader Array, Shape Array, Speed Modifier, Spreadsheet, Spreadsheet Lookup, Sticky Collision Event, String, String Array, String from Asset, String Generator (Block, Formatted Date Time, Formatted String, Hash, Hexadecimal, Random Date, Random Number, Timecode, Value), String Length, String Manipulator, Stroke, Stroke Duplicator, Timeline Counter, Transform Constraint, Turbulence Modifier, Typeface, Typeface Array, Value/Value2/Value3 Array, Velocity Context, Velocity Magnitude Context, Visibility Collision Event, Visual Modifier, Vortex Field, Vortex Modifier.
- **Shapes (47):**
  Basic Shape (Arc, Arrow, Capsule, Cogwheel, Ellipse, Polygon, Rectangle, Ring, Star, Super Ellipse, Super Shape), Basic Line (Bezier, Line, Spiral), Background Shape, Cel Animation Shape, Component Shape, Composition, Connect Shape, Convex Hull, Corner Pin, Custom Shape, Duplicator, Editable Shape, Extract Sub-Meshes, Extrude, Footage Shape, Forge Dynamics (Shape, Fields, Constraints, Collision Events), Group, Image to Shapes, Isolines Shape, JavaScript Shape, Layout Shape, Layouts (Layout Group, Grid Layout Group, Grid Layout Row), Merge, Mesh Shape, Metaballs Shape, Outline, Particle Shape, Points to Path, Quad Tree Shape, Ray, Rectangle Pattern, Segment Path, Shortest Path, Spacer, Sub-Mesh Bounding Box, SVG Shape, Text Shape, Trails.
- **Distributions (21):** Array, Circle, Custom, Fibonacci, Grid, Intersections, Linear, Mask, Math, Particle, Path, Point, Random, Rose, Shape Edges, Shape Points, Shuffle, Sort, Sub-Mesh, Transform, Voxelize.
- **Filters (54):** Background Blur, Bilateral Blur, Black and White, Box Blur, Brightness and Contrast, Bulge, Chroma Key, Chromatic Aberration, Curves, Directional Blur, Distort Edges, Distortion, Dithering, Drop Shadow, Edge Detection, Erosion, Fast Blur, Fill Color, Gamma Correction, Gaussian Blur, Glow, Gradient Map, Grain, Halftone, HSV Adjustment, Inner Shadow, Invert, Levels, Light Sweep, Lighting, Linear Wipe, Luminance Blur, Mirror, Pixel Sorting, Pixelate, Polar Coordinates, Posterize, Radial Wipe, RGB Split, Ripple, Scan Lines, Scrape, Sharpen, Shift Channels, SkSL, Slit Scan, Spherise, Stripes, Threshold, Tritone, Twist, Venetian Blinds, Vignette, Zoom Blur.
- **Shaders (11):** Blend, Checkerboard, Color, Gradient, Image, Multi-Point Gradient, Noise, Shape to Shader, SkSL, SLA, Voronoi.

### Blender Geometry Nodes ([index][bgn]); 2D-relevant subset per category

- **Curve primitives:** Arc, Bezier Segment, Curve Circle, Curve Line, Curve Spiral, Quadratic Bezier, Quadrilateral, Star.
- **Curve operations:** Curve to Mesh, Curve to Points, Curves to Grease Pencil, Deform Curves on Surface, Fill Curve, Fillet Curve, Interpolate Curves, Resample Curve, Reverse Curve, Subdivide Curve, Trim Curve.
- **Curve read:** Curve Handle Positions, Curve Length, Curve Tangent, Curve Tilt, Endpoint Selection, Handle Type Selection, Is Spline Cyclic, Spline Length, Spline Parameter, Spline Resolution.
- **Curve write:** Set Curve Normal / Radius / Tilt, Set Handle Positions / Type, Set Spline Cyclic / Resolution / Type.
- **Curve sample and topology:** Sample Curve; Curve of Point, Offset Point in Curve, Points of Curve.
- **Instances:** Instance on Points, Instance on Elements, Instances to Points, Realize Instances, Rotate / Scale / Translate Instances, Set Instance Transform, Randomize Transforms, Instance Bounds, Instance Transform/Rotation/Scale.
- **Points:** Distribute Points on Faces, Distribute Points in Grid, Distribute Points in Volume, Points, Points to Curves, Points to Vertices, Set Point Radius.
- **Generate:** Array, Curve to Tube, Scatter on Surface.
- **Geometry operations:** Bounding Box, Convex Hull, Delete Geometry, Displace Geometry, Duplicate Elements, Merge by Distance, Merge Points, Separate Components/Geometry, Smooth Geometry, Sort Elements, Split to Instances, Transform Geometry, Bake.
- **Geometry sample:** Geometry Proximity, Index of Nearest, Raycast, Sample Index, Sample Nearest, Geometry Principal Components.
- **Mesh (2D-useful):** Grid, Mesh Circle, Mesh Line, Dual Mesh, Mesh Boolean, Mesh to Curve, Edge Paths to Curves, Shortest Edge Paths, Triangulate, Subdivide Mesh, Extrude Mesh, Scale Elements, Split Edges.
- **Field:** Accumulate Field, Evaluate at Index, Evaluate on Domain, Field Average/Min-Max/Variance, Cluster by Distance, Principal Components.
- **Math:** Math, Integer Math, Boolean Math, Bit Math, Clamp, Compare, Float Curve, Map Range, Mix, Hash Value, Float to Integer.
- **Vector:** Vector Math, Vector Rotate, Vector Curves, Mix Vector, Combine/Separate XYZ, Combine/Separate Cylindrical/Spherical, Radial Tiling.
- **Rotation and matrix:** Align Rotation to Vector, Rotate Vector, Mix Rotation, Axis Angle/Euler/Quaternion conversions; Combine/Separate Transform, Transform Point/Direction, Invert/Multiply Matrices.
- **Utilities:** Random Value, Random Rotation, Switch, Index Switch, Menu Switch, Repeat Zone, For Each Geometry Zone; Text: String to Curves, Format/Join/Replace/Slice/Split String, Value to String.
- **Lists and bundles (Blender 5):** Combine List, Field to List, Filter List, Get List Item, List Length, Sort List; Closures; Bundles.
- **Colour:** Blackbody, Color Ramp, Combine/Separate Color, Gamma, Mix Color, RGB Curves.
- **Texture:** Brick, Checker, Gabor, Gradient, Image, Magic, Noise, Voronoi, Wave, White Noise.
- **Attribute:** Blur Attribute, Capture Attribute, Store/Remove/Rename Named Attribute, Attribute Statistic, Domain Size, Transfer Attributes.
- **Simulation:** Simulation Zone, Cloth Dynamics, Hair Dynamics, XPBD Solver, Collider, Custom Force, Custom Effector, Set Effector.
- **Input:** Scene Time, Mouse Position, Object/Collection/Image Info, Import CSV/OBJ/TXT/…, Dial/Linear/Transform Gizmo.
- **Grease Pencil:** Grease Pencil to Curves, Merge Layers, Set GP Color/Depth/Softness, GP Draw Time/Opacity/Fill ID.

### Blender Grease Pencil v3 modifiers ([index][bgp]): 27
- Generate: Array, Build, Dash, Envelope, Length, Line Art, Mirror, Multiple Strokes, Outline, Simplify, Subdivide.
- Deform: Armature, Hook, Lattice, Noise, Offset, Shrinkwrap, Smooth, Thickness.
- Color: Hue/Saturation, Opacity, Tint.
- Edit: Texture Mapping, Time Offset, Vertex Weight Angle, Vertex Weight Proximity.

### Blender mesh modifiers ([index][bmod]); 2D-relevant
Array, Mirror, Screw, Solidify, Wireframe, Weld, Decimate, Bevel, Boolean, Build, Remesh, Triangulate; Deform: Cast, Curve, Displace, Lattice, Simple Deform (twist/bend/taper/stretch), Smooth, Laplacian Smooth, Shrinkwrap, Warp, Wave; Physics: Cloth, Soft Body, Particle System, Explode, Ocean.

### Houdini SOPs ([index][hou]); 2D/curve subset of the 1039
- **Copies and distribution:** Copy to Points, Copy to Curves, Copy and Transform, Scatter, Scatter and Align, Point Generate, Point Jitter, Point Replicate, Instance, Sort, Cluster Points.
- **Curves:** Curve, Draw Curve, Resample, Carve, Sweep, PolyFrame, Orient Along Curve, Fillet, Fuse, Refine, Ends, Reverse, PolyPath, PolySpline, PolyCut, PolySplit, PolyExpand 2D, Convert Line, Curvesect, Edge Straighten, Edge Relax, Edge Divide, Find Shortest Path, Trace, Extract Contours, IsoOffset, Planar Patch from Curves, Triangulate 2D, Divide, Facet, Hole, Clip, Boolean, Boolean Fracture, Voronoi Fracture/Split/Adjacency, Chain, Creep, Ray, Labs Straight Skeleton 2D, Labs Curve Branches, Labs Progressive Resample, Labs Path Deform.
- **Deform:** Attribute Noise (replaces Mountain), Bend (twist/taper/bend), Lattice, Magnet, Peak, Smooth, Relax, Soft Transform, Path Deform, Point Deform, Mirror, Transform, Match Size, Ripple Solver.
- **Attributes:** Attribute Create/Randomize/Remap/Blur/Fade/Transfer/Promote/Wrangle/VOP/Adjust Color/Adjust Float/From Map.
- **Generators:** Circle, Grid, Line, Spiral, Font, L-System, Labs Lightning, Labs 2D Wave Function Collapse, Labs Sine Wave, Labs Tree generators, Labs Splatter.
- **Simulation:** Solver, POP network, Vellum Solver, RBD Bullet Solver, Ripple Solver, Flip Solver.

### Graphite ([node catalog][gra]): main categories
- **Vector geometry:** Arc, Arrow, Bounding Box, Box Corners, Circle, Ellipse, Grid, Heart, Line, Path, QR Code, Rectangle, Regular Polygon, Spiral, Star.
- **Vector path:** Bevel, Boolean Operation, Close Paths, Combine Paths, Cut Path, Decimate, Offset Path, Points to Polyline, Reverse Paths, Round Corners, Sample Polyline, Separate Paths, Simplify, Smooth Anchors, Solidify Stroke, Spline, Unweld, Weld.
- **Vector point:** Convex Hull, Jitter Points, Map Points, Offset Points, Open Ends, Points to Vector, Relax Points, Scatter Points, Triangulate, Vector to Points, Voronoi Cells.
- **Vector deform:** Box Warp, Extrude, Morph.
- **Vector measure:** Area, Centroid, Count Points, Dimensions, Evaluate Path, Index Points, Path Is Closed, Path Length, Point Inside.
- **Vector style:** Dash Pattern, Fill, Stroke, Vary Fill Colors, Vary Stroke Colors.
- **Graphic:** Repeat, Repeat Array, Repeat Radial, Repeat on Points, Mirror, Mask, Clipping Mask, Blend Mode, Blend If, Opacity, Flatten *, Into Group, SVG to Graphic.
- **Transform:** Transform, Vary Rotations, Vary Scales, Pack Strips, Bake/Reset/Replace/Invert/Extract Transform, Decompose *.
- **Animation and context:** Animation Time, Real Time, Step Animation Time, Step Real Time, Evaluate Curve, Pointer Position; Read Index, Read Position, Read Number/Color/Vector/….
- **Maths:** Add…Sum, logic, Absolute…Sign, Lerp, Remap, Clamp, trig, vec2 (Angle Between, Angle To, Cross, Distance, Dot, Magnitude, Normalize), Math Formula, Math Function, Math Aggregate, Math Running, Random.
- **Lists:** Count, Extend, Filter, Indices, Item at Index, Map, Number Sequence, Remove at Index, Reverse, Shift, Shuffle, Slice, Sort. **Routing:** Iterate, Memoize, Switch, Catch, Fallback.
- **String:** L-System, Turtle Path, Lorem Ipsum, plus about 20 string tools; regex; JSON.
- **Color and gradient:** Evaluate Gradient, Mix Colors, HSLA/HSVA/RGBA to Color, Image Color Palette; about 15 gradient nodes.
- **Raster:** Image, Rasterize, Vectorize, Noise Pattern, Mandelbrot, Brush Strokes.
  - Adjustments (19): Black White, Brightness Contrast, Channel Mixer, Color Balance, Curves, Desaturate, Exposure, Gamma, Gradient Map, Hue Saturation, Invert, Levels, Posterize, Selective Color, Threshold, Vibrance, and others.
  - Effects (9): Background Blur, Bevel Emboss, Drop Shadow, Inner/Outer Glow, Inner Shadow, Outline, Satin, Paint Overlay.
  - Filters (25): Blur, Color Halftone, Convolution Kernel, Dehaze, Displace, Dissolve, Emboss, Feather, Find Edges, High Pass, Median, Min/Max, Motion Blur, Pinch, Pixelate, Polar Coordinates, Radial Blur, Ripple, Sharpen, Solarize, Speckle, Spherize, Twirl, Warp, Wave.

### Cuttle ([built-in modifiers][cut]): 29
AddHole, Attach, BooleanDifference, BooleanIntersect, BooleanUnion, Contract, DashedLines, Expand, FitWithin, Flatten, LayeredStack, LinearRepeat, Mask, MergePaths, MirrorRepeat, OutlineStroke, RemoveHoles, RemoveOverlaps, RotationalRepeat, RoundCorners, SplitText, TextAlongPath, TextWithinBox, TileRepeat, TransformRepeat, Visible, WarpCoordinates, WarpedText, WeldAndScore. The editor also has Auto Layout, Switcher and Modify Color (cuttle.xyz/learn).

### NodeBox 3 ([reference][nb])
- **Geometry:** Align, Arc, Centroid, Colorize, Compound, Connect, Copy, Delete, Distribute, Ellipse, Fit, Fit To, Freehand, Grid, Group, Import Svg, Line, Line Angle, Link, Make Point, Null, Point, Point On Path, Polygon, Quad Curve, Rect, Reflect, Resample, Rotate, Scale, Scatter, Shape On Path, Skew, Snap, Sort, Stack, Star, Text On Path, Textpath, Translate, Ungroup, Wiggle.
- **Math:** Abs … Wave (40 nodes, including Random Numbers, Range, Running Total, Sample, Convert Range, Wave).
- **List:** Combine, Count, Cull, Distinct, First, Keys, Last, Pick, Repeat, Rest, Reverse, Second, Shift, Shuffle, Slice, Sort, Switch, Take Every, Zip Map.
- **String:** 19 nodes. **Color:** Color, Gray, Hsb, Rgb. **Data:** Import Csv, Lookup, Filter Data. **Core:** Frame.

### Grasshopper ([docs][gh]) **(from knowledge)**: curve, transform and vector subset
- **Curve primitives:** Arc, Circle, Circle 3pt, Ellipse, Line, Polygon, Rectangle, Fillet, InCircle, Tangent Lines.
- **Spline:** Interpolate, Nurbs Curve, PolyLine, Bezier Span, Tween Curve, Blend Curve.
- **Division:** Divide Curve, Divide Length, Divide Distance, Shatter, Dash Pattern, Contour, Curve Frames.
- **Utilities:** Join, Explode, Offset, Fillet, Extend, Flip, Seam, Simplify, Smooth Polyline, Reduce, Rebuild, Project, Pull Curve.
- **Analysis:** Curve Closest Point, Evaluate Curve, Length, Curvature, Discontinuity, End Points, Control Points.
- **Regions:** Region Union / Intersection / Difference, Curve | Curve.
- **Transform:** Move, Rotate, Scale, Mirror, Orient, Shear, Linear / Polar / Rectangular / Curve Array, Box Morph, Twist, Bend, Taper.
- **Vector:** Populate 2D, Voronoi, Delaunay Edges, Convex Hull, Proximity 2D, QuadTree, Hexagonal / Radial / Rectangular / Square / Triangular grids, Field Line, Point Charge, Spin Force, Line Charge.
- **Sets:** Random, Jitter, Series, Range, Fibonacci, Cull Pattern, Shift List.
- **Maths:** Graph Mapper, Remap Numbers, Bounds.

### Adobe Illustrator ([effects summary][ai]) **(from knowledge; the page returns 403 to automated fetches)**
- **Distort & Transform:** Free Distort, Pucker & Bloat, Roughen, Transform, Tweak, Twist, Zig Zag.
- **Path:** Offset Path, Outline Object, Outline Stroke.
- **Pathfinder:** Add, Intersect, Exclude, Subtract, Minus Back, Divide, Trim, Merge, Crop, Outline, Hard Mix, Soft Mix, Trap.
- **Convert to Shape:** Rectangle, Rounded Rectangle, Ellipse.
- **Stylize:** Drop Shadow, Feather, Inner Glow, Outer Glow, Round Corners, Scribble.
- **Warp (15):** Arc, Arc Lower, Arc Upper, Arch, Bulge, Shell Lower, Shell Upper, Flag, Wave, Fish, Rise, Fisheye, Inflate, Squeeze, Twist.
- **3D and Materials:** Extrude & Bevel, Revolve, Inflate, Rotate. **Rasterize.** **SVG Filters.** **Photoshop effects:** Artistic, Blur, Brush Strokes, Distort, Pixelate, Sketch, Stylize, Texture.
- **Object features:** Blend (Smooth Color, Specified Steps/Distance, Replace Spine), Repeat (Radial, Grid, Mirror), Envelope Distort (Warp, Mesh, Top Object), Image Trace, Width tool, Puppet Warp, Intertwine.

### After Effects ([shape operations][ae], [expressions][aex]) **(from knowledge; Adobe pages return 403)**
- **Shape path operations (10):** Merge Paths, Offset Paths, Pucker & Bloat, Repeater, Round Corners, Trim Paths, Twist, Wiggle Paths, Wiggle Transform, Zig Zag.
- **Expression helpers:** wiggle(), loopIn/loopOut (cycle, pingpong, offset, continue), linear()/ease()/easeIn()/easeOut(), random()/gaussRandom()/seedRandom(), noise(), valueAtTime(), posterizeTime(), smooth(), lookAt(), length(); Expression Controls (Slider, Angle, Point, Color, Checkbox, Layer).
- **Text animators:** Range Selector, Wiggly Selector, Expression Selector (per-character drivers).

### Inkscape Live Path Effects ([effect.cpp][ink]): 57 labels
Bend, Gears, Pattern Along Path, Stitch Sub-Paths, VonKoch, Knot, Construct grid, Spiro spline, Envelope Deformation, Interpolate Sub-Paths, Hatches (rough), Sketch, Ruler, Power stroke, Clone original, Simplify, Lattice Deformation 2, Perspective/Envelope, Interpolate points, Transform by 2 points, Show handles, Roughen, BSpline, Join type, Taper stroke, Mirror symmetry, Rotate copies, Attach path, Fill between many, Ellipse by 5 points, Bounding Box, Measure Segments, Corners (Fillet/Chamfer), Power clip, Power mask, Ellipse from points, Offset, Dashed Stroke, Boolean operation, Slice, Tiling, Angle bisector, Circle (by center and radius), Circle by 3 points, Extrude, Line Segment, Parallel, Perpendicular bisector, Tangent to curve, Fill between strokes, doEffect stack test, Dynamic stroke, Lattice Deformation (legacy), Path length, Recursive skeleton, Text label, Embroidery stitch.

### Inkscape extensions ([repo][inkx]), from the `.inx` menus
- **Generate from Path:** Construct from Triangle, Distribute Along Path, Extrude Between Two Paths, Frame, Interpolate Between Paths, Long Shadow, Pattern along Path, Voronoi Diagram. Older releases also had Scatter, Motion and Voronoi Pattern.
- **Modify Path:** Add Nodes, Approximate Curves by Straight Lines, Clean up path, Convert Dashes to Path, Envelope Deformation, Fractalize, Inset Shadow, Jitter Nodes, Perspective, PixelSnap, Rubber Stretch, Straighten Segments, To Absolute, Twirl.
- **Render:** Calendar, Foldable Box, Function Plotter, L-system, NiceCharts, Parametric Curves, Random Tree, Spirograph, Triangle, 3D Polyhedron, Wireframe Sphere, Barcode (Classic, Datamatrix, QR Code), Gear, Rack Gear, Cartesian Grid, Isometric Grid, Polar Grid. Hershey Text is under Text.

### Rive ([constraints][rive])
- **Constraints:** Translation, Rotation, Scale, Transform, Distance, IK, Follow Path, and Scroll (for layouts).
- **Other features:** Every constraint has a Strength value, and they stack top to bottom. Rive also has Layouts, Data Binding, Listeners/State Machines and Joysticks, which act as drivers from input.

### Lottie ([shapes][lot])
- **Shape modifiers:** Trim Path, Repeater, Round Corners, Merge Paths, Offset Path, Pucker/Bloat, Twist, Zig Zag. Some players also support Wiggle Paths and Wiggle Transform, partly.
- **Gradients:** Gradient fill and gradient stroke, linear and radial.

### TouchDesigner ([CHOP][tdc], [SOP][tds])
- **CHOP drivers:** LFO, Noise, Wave, Pattern, Lag, Filter, Spring, Speed, Slope, Trail, Delay, Hold, Trigger, Envelope, S Curve, Interpolate, Lookup, Function, Math, Limit, Logic, Count, Timer, Beat, Cycle, Stretch, Resample, Shuffle, Sort, Feedback, Expression, Keyframe, Sequencer, Audio Spectrum, Mouse In, Pulse.
- **SOP:** Align, Blend, Boolean, Bridge, Carve, Circle, Clip, Copy, Creep, Curveclay, Curvesect, Divide, Facet, Fillet, Fit, Font, Force, Fractal, Grid, Hole, Join, Lattice, Line, Line Thick, LSystem, Magnet, Metaball, Noise, Particle, Point, Polyreduce, Polyspline, Project, Ray, Rectangle, Refine, Resample, Revolve, Sequence Blend, Skin, Sort, Spring, Sprinkle, Superquad, Sweep, Text, Trace, Trail, Transform, Trim, Twist, Wireframe.

### Hydra ([glsl-functions.js][hyd]): 57
- **Source:** osc, noise, voronoi, shape, gradient, src, solid, prev.
- **Geometry:** rotate, scale, pixelate, repeat, repeatX, repeatY, kaleid, scroll, scrollX, scrollY.
- **Colour:** posterize, shift, invert, contrast, brightness, luma, thresh, color, saturate, hue, colorama, sum, r, g, b, a.
- **Blend:** add, sub, layer, blend, mult, diff, mask.
- **Modulate:** modulate, modulateRepeat, modulateRepeatX, modulateRepeatY, modulateKaleid, modulateScrollX, modulateScrollY, modulateScale, modulatePixelate, modulateRotate, modulateHue.
- **Arrays as drivers:** `.fast()`, `.smooth()`, `.ease()`, `.offset()`, `.fit()`.

### Figma generative plugins ([community][fig]) **(from knowledge; brief)**
- "Rotate It" and "Repeat & Rotate": radial and transform repeat.
- "Blobs": random blob generator.
- "Isometric": isometric projection.
- "Noise & Texture": grain overlay.
- "Get Waves": layered sine-wave SVGs.
- "Mesh Gradient".
- "Halftone".
- "Pattern Hero": tile repeat.
- "Voronoi" / "Delaunay" generators.
- "Spirograph".

Every one of these maps onto rows that are already in the master table (A2/A5, E25, B29, L4, E26, I6, L5, A9, E15/E16, E26).
