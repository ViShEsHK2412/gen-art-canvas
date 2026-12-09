# U. storytold "ArtCraft" suite checked against plans 16 and 17 (Dec 2026)

Researched 2026-12-09. This note follows [H](H-storytold-artcraft.md), which covers the architecture, the document model, the licence (MIT OR Apache-2.0), the heavy AI authorship and the trademark exposure, so none of that is repeated here. H was written before [16](../16-drawing-tools-and-phases.md) and [17](../17-modifiers-presets-style.md). This note asks one question per topic: **is storytold's approach better than what the plans picked from Graphite, tldraw, Penpot, Excalidraw and Paper.js?** The comparison starts neutral, and the default verdict is **keep our choice** unless storytold is clearly better.

Clones were updated with `git pull --ff-only` on 2026-12-09. All paths are relative to
`C:\Users\VISHESH2004\AppData\Local\Temp\claude\s\953330320536\scratchpad\repos\storytold\`.
Nothing was compiled, because there is still no Rust toolchain on this machine (see §8 for the CI evidence).

---

## Summary table

| Topic | What storytold has | Compared with our plan | Verdict |
|---|---|---|---|
| Snapping | Illustrator-style Smart Guides: a 4 px pull, targets sorted once and found by bisection, construction angles, spacing guides, snap to last location, intersections. **No hysteresis and no speed check** | Ours (8/12/2 px hysteresis plus a speed gate, from Graphite and tldraw) feels better. Theirs offers more kinds of target | **Keep ours.** Borrow 3 extra target ideas later |
| Select / transform | 3 px drag threshold, 18 px rotate zone, a box that keeps its angle, Esc restores the state at the press, marquee rule switchable mid-drag | Same pattern as ours. Our tldraw rules (4 px, select on release) are better researched | **Keep ours.** One small idea: switch the marquee rule with a key |
| Live preview | Every preview frame re-applies the gesture to the document as it was at the press (`interaction_doc`) | Matches S1 and S6, and states the rule more clearly | **Adopt the idea** (it is a rule, not code) |
| Pen | Same gesture set as Graphite, plus Alt borrowing the anchor tool and auto add/delete | Graphite remains the better-tested reference | **Keep ours** |
| Point ids | Anchors addressed by `(node, subpath, index)`, with no stable ids | Our permanent ids (S11) are better | **Keep ours** |
| Delete a point and keep the shape | One least-squares refit with a golden-section search over the old split parameter. It is exact for a point that was just inserted | More elegant than Penpot's two steps, but less than a year old | **Keep Penpot's method with Paper's fit** (mature). storytold's version is the fallback idea |
| Pencil | Drop jitter, mark corners, Catmull-Rom, then simplify with a 60° corner rule, with the fit tolerance in screen px ÷ zoom. Drawing over a selected path **redraws that section** | Same pipeline as ours. The redraw-over-path feature is missing from ours | **Keep our pipeline; add "redraw section" to Phase 6** |
| Curve fit | Schneider fit with a coarse pre-pass, an extra "bulge" check and a handle cap | Spot-checked: correct. Paper's `fit.ts` is equivalent | **Keep Paper/fit-curve.** Use theirs as a reference only |
| Live shapes | Rectangle with **4 radii, a corner kind each (round, inverted, chamfer)** and relative radii; pie angles; polygon 3–1000 sides | Ours has a single radius | **Adopt the idea** (per-corner radius and kind) |
| Hit testing | A tree walk with bounds culling, aware of stroke alignment and clipping paths, with no R-tree | Ours (rbush plus tldraw rules) is better for big generated scenes | **Keep ours** |
| Style stack | Multiple fills and strokes; each item has opacity, blend and **its own effect list**; strokes store `align`, a dash with corner alignment, an asymmetric width profile and a gradient within/along/across | Ours is close. Theirs is better on width profiles, dashes and stored alignment | **Adopt 4 ideas.** Get the monotone width curve from d3-shape (mature), not from storytold |
| Layer styles and compositing | photocraft: the full Photoshop layer-style stack built on **exact Euclidean distance fields**; the GPU compositor must match the CPU one to 1/255, tested on lavapipe in CI | We write one shader and use it in both places, which is cheaper than two implementations | **Keep ours.** Adopt an EDT-based Morphology block and a parity test that fails when skipped |
| Effects catalogue | effectcraft: 308 After Effects clones in 32 WGSL files. vectorcraft: ~100 Illustrator and Photoshop effects | Almost all map onto our 10 blocks. Three gaps: **lighting from a height map, a median/rank filter, a 3-D LUT** | **Keep the 10.** Consider an 11th block (Lighting) and widening blocks 4 and 8 |
| Live modifiers | Transform (copies), Tweak, Roughen, Twist, Zig-zag, Pucker, Free distort, 15 warp presets, Envelope, Scribble, Blend, Repeat, Intertwine, vector halftone, path add-ons | All the core items are in our list already. New for us: **Scribble fill, Intertwine, vector halftone, envelope warp** | **Keep the core.** Add the 4 to the later waves |
| SVG import | usvg plus about 15 pre-passes that work around usvg bugs, an **import report**, preserved `data-*` attributes, and **SVG filter chains recognised as shadow and glow** | The browser-DOM walker in note T avoids most of those usvg bugs | **Keep ours.** Adopt the report, non-scaling stroke, linearRGB gradients and the filter-recognition idea |
| Text | harfrust + skrifa; craft-text UAX#14 plus Knuth-Plass; 5 type-on-path modes with curvature-corrected spacing; photocraft uses parley 0.11 | harfbuzzjs shapes but does not break lines. Our plan has no line breaker | **Keep harfbuzzjs; add `linebreak` + `tex-linebreak`** (mature). Write the type-on-path spacing ourselves from storytold's formula |
| Image tracing | `craft-trace`: a clean-room potrace-like tracer whose `wasm32` build is checked in CI | Our plan has none, and potrace is GPL | **Use vtracer** (MIT, since 2020, ships a wasm build), not craft-trace |
| Graphic styles | Saved Style presets with gradients stored in unit-box space; objects can **link** to a style | 17 has palette presets but no Style presets | **Adopt the idea** |
| Brushes | vectorcraft: calligraphic, scatter, art, pattern and bristle brushes; photocraft: a full dab engine | Art and scatter brushes are our "Along path" and "Scatter on path" | **Keep ours (modifiers plus p5.brush)** |

---

## 1. Drawing tools (vectorcraft `crates/tools`, figcraft `crates/engine/src/canvas`)

### 1.1 Snapping
- **Design.** `vectorcraft/crates/tools/src/guides.rs:1-9`: Pen, Curvature, Pencil, the shape tools, Type and Artboard all snap through one `DrawSnap`.
  - Its targets are "gathered once per document state, sorted, and each pointer move looks up the few near the pointer by bisection" (`guides/targets.rs:81-84`, `partition_point`).
  - That is the same idea as our "collect once per drag" (16 §2.6), done with sorted arrays instead of a tree.
- **Thresholds.**
  - Smart Guides tolerance: `snapping_tolerance`, default **4 px** (`engine/src/prefs.rs:676`).
  - Snap to Point: `snap_to_point_tolerance`, **2 px** (`prefs.rs:620`).
  - Both are divided by zoom (`tools/src/context.rs:394-406`).
  - figcraft uses `SNAP_PX = 4.5` (`figcraft/crates/engine/src/canvas/tools/handles.rs:76`).
  - A search for "hysteresis", "velocity", "sticky" and "speed" in either suite found **no release threshold and no speed gate**.
- **Target kinds we lack:**
  - **construction angles**, guides through the last point at a set of angles (`context.rs:368`, `guides/snap.rs:236-260`);
  - **spacing guides**, which snap to the gap between two other objects or centre between neighbours (`context.rs:354`);
  - **snap to last location**, a drag returns to where it started (`context.rs:361`);
  - **intersections** of targets (`snap.rs:525`);
  - bitangent lines (`guides/bitangent.rs`);
  - glyph snapping.
- **Verdict: keep ours.** Graphite's catch at 8 / release at 12 / switch at 2 and tldraw's 0.5 px/ms gate fix exactly the flicker and the "fighting" that a plain 4 px pull has. Storytold copies Illustrator's behaviour, and Illustrator is the editor known for sticky guides.
  - Add **snap back to the start** and **intersections** to Phase 2. Both are cheap once targets exist.
  - Add **construction angles** to the pen in Phase 3. They generalise our Shift-15°.

### 1.2 Select and transform
- **Values** (`tools/src/select.rs`):
  - drag threshold of 3 screen px (`:897`);
  - rotate zone 18 px outside a corner, handle tolerance 5 px (`:780-800`);
  - "The bounding box stands at the selection's own angle after a rotation";
  - "Escape during a drag … cancels it: the art returns to its state at the press";
  - marquee "defaults to touched objects, with fully enclosed and screen drag-direction alternatives. **E reverses the rule for the current drag**" (`:19-20`).
- **The useful rule is in `context.rs:384`:** `interaction_doc` is "the document as it was when the interaction began, **which each preview of the interaction replaces the document with before it applies**".
  - Re-applying the whole gesture from the start state every frame cannot drift. It makes S1 (shown = lands), S6 (Esc rolls back) and S9 (modifier keys re-run the drag) one mechanism instead of three.
  - Tools only emit `Action`s, which become journaled commands (`tools/src/draw2.rs:3-4`).
  - **Adopt this as the gesture rule in 16 §2.4.**
- **Verdict: keep ours for the details.**
  - tldraw's select-on-release (#9499) and 4 px / 6 px touch threshold are better researched than a bare 3 px.
  - Graphite's drag-direction marquee is already planned. The "key flips the rule mid-drag" idea is a nice extra.

### 1.3 Pen and point editing
- **The pen** (`tools/src/pen.rs:1-31`) has the same gesture set as Graphite:
  - click for a corner, drag for symmetric handles;
  - Alt breaks the handles, Space moves the anchor, Shift gives 45°;
  - closing drag shapes the closing curve;
  - continue and join open ends.
- **Extras:**
  - Alt over a handle or segment borrows the anchor-convert tool;
  - **auto add/delete:** clicking a segment of the selected path adds a point, and clicking a point deletes it;
  - the hover preview shows where a snapped point would land.
- **No stable point ids.** Anchors are `Anchor { p, h_in, h_out, kind: Corner|Smooth }` with **absolute** handles (`craft-libs/crates/geom/src/path.rs:22-42`). They are addressed by `(NodeId, subpath, index)`; see the signature of `HandleSnap::snap` at `guides/snap.rs:598`.
  - This is exactly the Penpot index-bug class that S11 avoids. **Keep ours:** relative handles, permanent ids, 4 modes.
- **Deleting a point and keeping the shape is better than our Penpot plan.**
  - `craft-libs/crates/pathops/src/edit.rs:1226-1278` (`remove_anchor`, `refit_across`) samples both segments (16 each). It keeps the outer tangents and searches the parameter `k` at which the removed point sat with a golden-section search (`golden_min`, `:1349-1366`). For each `k` it solves the Schneider least-squares handle lengths.
  - If the point came from a de Casteljau split at `k`, the samples sit exactly on the original curve at known parameters, so the fit recovers it **exactly**. Penpot's "exact un-split, else fit" becomes a single method.
  - `pathops/src/addons/keep_shape.rs:92-104` adds a two-way deviation measure, so the UI can say how far the outline moved.
  - **Not picked (see §9).** Penpot's two-step method with Paper's fit is proven in production. Keep `refit_across` (`golden_min`, ~120 lines) as the fallback idea if our test ("delete a just-added point gives back the original curve", 16 §3.2) fails.
- **Live shapes** (`vectorcraft/crates/doc/src/node/live_shape.rs:7-40`):
  - **Rectangle:** `w, h, radii[4], kinds[4]` (round, inverted, chamfer), `radii_relative`, and a transform whose scale is folded into `w, h`. That matches our "resize changes the settings".
  - **Ellipse:** pie angles.
  - **Polygon:** 3–1000 sides.
  - **Adopt:** per-corner radii plus a corner kind. Generative work uses inverted and chamfered corners a lot (Truchet tiles, tickets, badges).

### 1.4 Pencil
- **The pipeline** (`vectorcraft/crates/engine/src/cmd/draw2/freehand.rs:17-68`):
  1. drop samples closer than 0.3 × tol;
  2. mark corners where the direction turns by more than ~100°;
  3. Catmull-Rom through the samples;
  4. `simplify_with` at `tol` with `corner_angle_deg: 60`.
- **The tolerance** is set in screen px and divided by zoom (`tools/src/draw2.rs:28-40`, "Fidelity"). That is the same zoom-aware idea we took from Inkscape.
- **Missing from ours: redraw a section.** `redraw_extend`, `redraw_section` and `redraw_loop` (`freehand.rs:209-505`) let a pencil stroke that starts and ends near a selected path **replace that stretch** or extend the path. This is Illustrator's "Edit selected paths", and it is the main reason the pencil is usable for refining shapes.
  - **Add to 16 §3.4 / Phase 6.** It is ideas only; the code is tied to their model.
- **Curve fit** (`craft-libs/crates/pathops/src/fit.rs:135-365`): spot-checked against Schneider's algorithm (§8). It is equivalent to Paper's `fit.ts` plus extras:
  - a coarse pre-fit for long runs;
  - a "bulge" test on the chord between samples;
  - handles capped at 4× the chord.
  - **Keep Paper/fit-curve.** Note the bulge check if fitted curves ever overshoot between sparse samples.

### 1.5 Hit testing and overlays
- `vectorcraft/crates/doc/src/hit.rs:15-90` walks the tree from the top, culling by bounds, with:
  - kinds `Fill | Stroke | Outline | Bounds`;
  - stroke-alignment-aware stroke hits;
  - a "clip outlines first" option, so a mask path can be grabbed where art covers its edge;
  - "type by path only".
- There is no spatial index; grepping for rtree, rstar and bvh found nothing.
- **Keep ours** (rbush plus tldraw rules). **Adopt** the "clipping path is hittable on its outline first" rule for Phase 7 masks.

---

## 2. Style and appearance

**vectorcraft** (`crates/doc/src/appearance.rs:15-130`, `appearance/layers.rs`, `profile.rs`, `stroke_style.rs`):
- `Appearance { items: [Fill|Stroke], effects[], contents_index }`.
- **Fill:** `paint, opacity, blend, visible, effects[]`.
- **Stroke:**
  - `width, cap, join, miter_limit, align (Center|Inside|Outside)`;
  - `dash {pattern, offset, align_corners}`, arrowheads;
  - `profile: WidthProfile`, `brush`, `opacity, blend, visible, effects[]`;
  - `gradient_mode: Within|Along|Across`;
  - pen pressure, tilt, bearing and rotation profiles stored on the stroke.

**figcraft** (`crates/doc/src/props.rs`):
- stroke `align` defaults to Inside (`:9-15`);
- caps include arrow styles (`:18-28`);
- `WidthPoint { t, scale, bias }` (`:216-300`): "monotone cubic, so the width never overshoots".

**How it compares with 17 §3 / note S:**

| Field | Ours | Theirs | Pick |
|---|---|---|---|
| Item stack, paint, opacity, blend, on/off | ✓ | ✓ | same |
| clip / feather / offset per item | ✓ built-in fields | ✗ done with per-item **effects** (Transform, Feather, Gaussian Blur) | **ours**: fewer parts, and they map to shadow, glow and neon directly |
| Per-item effects or modifiers | ✗ | ✓ (e.g. a roughened stroke over a clean fill) | **adopt later**: allow an optional `modifiers[]` per item in Phase 6. "Sketchy offset stroke" is a common generative look |
| Stroke align | not stored; inside or outside is a 2× stroke clipped (S §1.3) | stored; SVG export writes the same 2× clip trick (`vectorcraft/crates/svg/src/lib.rs`, export notes) | **adopt storing `align`** and keep the clip trick only in the compile step. Outline Stroke of an inside stroke should give an inset ring, hit tests need the real edge, and SVG round-trip keeps the intent |
| Width profile | `[(t, w)]` | vectorcraft `(t, left, right)`; figcraft `(t, scale, bias)`; duplicate `t` = step; monotone cubic (PCHIP) between points | **adopt** asymmetric sides and steps; take the monotone curve from d3-shape `curveMonotoneX` (§9), using `profile.rs:263-296` only as a cross-check |
| Dash | `{array, offset}` | plus `align_corners` ("adjusting lengths to fit") | **adopt**: dashes that land on corners look intentional |
| Gradient on a stroke | across / along | within / along / across | same (within = our default) |
| Shared style presets | ✗ | **Graphic styles**: a saved appearance plus transparency, gradients stored in the unit box so they fit any object, and objects can link to a style id (`doc/src/graphic_style.rs`) | **adopt** (see §7) |

Blend modes: photocraft's `crates/color/src/blend.rs:479-620` uses the W3C non-separable formulas (`0.3/0.59/0.11`, `set_lum`, `clip_color`). `crates/compose/src/psblend.rs:1-13` corrects Vivid Light and Hard Mix to match Photoshop. We only need the W3C set (S §1.5), so **keep ours**. Their code shows a `hue` filter is about 30 lines.

---

## 3. Effects

### 3.1 photocraft layer styles and the CPU/GPU parity method
- **The stack** (`photocraft/crates/compose/src/effects.rs:1-22`), bottom to top:
  1. drop shadows, outer glows, outer bevel;
  2. the content at fill opacity;
  3. overlays, satin, inner glows, inner shadows, strokes, inner bevel.
- **The key technique:** "A stroke's outer edge, and precise glows / chiselled bevels, use an **exact Euclidean (distance) transform**: a 5 × 5 chamfer's level sets are polygons, which a wide stroke shows as flat facets (#3646)." Soft falloffs are two box blurs (a tent).
- **Our block 7 (Morphology)** as written in S implies a kernel dilate, which is square or faceted and slow at big radii. **Adopt:** implement Morphology as a jump-flood distance field on the GPU.
  - It gives a round grow or shrink of any radius in log₂(r) passes.
  - The same field drives "precise" glows, sticker outlines and bevel height. No new block is needed, just a better implementation of #7.
- **Preview = export, two ways:**
  - photocraft keeps **two implementations** (CPU `compose` and wgpu `gpu`) and tests them against each other: `gpu/tests/it/parity.rs:13` `TOL = 1/255 + 4·ε`, 93 tests.
  - CI runs the GPU group on **lavapipe** and "fails on a skipped GPU comparison" (`photocraft/.github/workflows/ci.yml:167-168`).
  - effectcraft does the same per effect, with `catalog::gpu_supported` (`effectcraft/crates/effects/src/catalog.rs:121-140`) sending unsupported settings to the CPU.
  - The cost of this shows in the shaders: comments such as "Preserve the CPU's separately-rounded f32 multiply" (`fx_stylize.wgsl`) and "Refine approximate GPU division with two fma residual corrections" (`fx_noise.wgsl`).
- **Our plan (S §0.3)** writes each block once in GLSL and runs the same shader in Pixi (live) and in a worker WebGL2 context (export). **Keep ours:** one implementation means no parity drift to chase.
  - **Adopt their test discipline.** Render the same scene through both paths in headless Chrome (SwiftShader) in CI, compare per pixel within 1/255 (or CIEDE2000, as `craft-libs/crates/render-parity` does), and **fail when the GPU path is skipped**.

### 3.2 effectcraft's WGSL shaders mapped to our 10 blocks
There are **32 WGSL files** in `effectcraft/crates/gpu/src/shaders/`, plus 2 SAM2 files and 1 UI display file, about 16.5k lines. They implement a catalogue of **308 effect ids** (`ec.color.*`, `ec.distort.*`, `ec.sim.*` …), all After Effects clones.

| Shader file(s) | What it holds | Our block |
|---|---|---|
| `fx_color`, `fx_tone` | levels, curves, hue/sat ranges, selective colour, B&W tint, colorama, Lumetri | 3 Colour matrix + 4 Transfer |
| `fx_lut` | OCIO-style colour programs, **3-D LUT** (trilinear / tetrahedral), shapers, CDL, tone-map | 4 handles 1-D only: **gap** |
| `fx_noise` | median (512 levels), scratches, smart blur, unsharp, channel blur | 2 Blur, 8 Convolve; **median: gap** |
| `fx_generate`, `fx_gen2` | wipes, radial or lens blur, iris sums, bolts, strokes, audio marks | 1 Generate, 2 Blur (zoom); lens or bokeh blur is a Blur variant |
| `fx_distort`, `fx_warp`, `fx_transition`, `fx_vr` | twirl, bulge, ripple, turbulent displace, mesh, mosaic, page turn, smear, projections | 6 Warp (mosaic = quantise) |
| `fx_stylize`, `fx_pixel2` | posterize, strobe, griddler, motion tile, hex tile, bump, block means | 4, 5, 6 |
| `fx_extra`, `fx_light` | **bevel alpha / bevel edges** (light direction on a blurred alpha), light rays / burst | **Lighting: gap**; rays = zoom blur |
| `fx_key` | luma / colour keys, guided-filter matte refine, spill | 9 Composite (luma mask); guided filter not needed |
| `fx_depth` | depth-of-field stack (variable radius by depth) | 2 Blur plus a mask (approximation) |
| `fx_time` | frame average, echo, timewarp | 10 Feedback (echo ≈ recursive feedback) |
| `fx_sim`, `fx_particles`, `particles` | bubbles, blobs, drizzle, particle world, curl noise | not filters (our particles, Phase 8) |
| `kernels`, `common`, `yuv`, `display`, `inpaint`, `median_*`, `sky`, 3-D files | compositing, mattes, colour conversion, inpainting, 3-D layers | compositor, not effects |

**What the 10 blocks miss, ranked by value for generative art:**
1. **Lighting** (height map → shaded with a light direction): bevel, emboss, paper relief, "clay" looks.
   - Convolve-emboss (#8) is only a crude stand-in.
   - It maps 1:1 to SVG `feDiffuseLighting` / `feSpecularLighting`, so SVG export stays a real filter.
   - **Candidate 11th block** (S-size shader).
2. **Median / rank / Kuwahara:** painterly, oil and watercolour simplification. vectorcraft's "artistic.*" Photoshop clones (`effects/src/catalog.rs`) lean on this family.
   - **Widen block 8 to "Neighbourhood"** (convolve | median | Kuwahara) rather than add a block.
3. **3-D LUT:** one table covers any colour grade, and LUTs are a common interchange.
   - **Widen block 4** with a LUT mode (a 33³ texture).

A distance field is not a gap if #7 is built as in §3.1. Progressive blur (figcraft `BlurType::Progressive`, `props.rs:838-930`) is Blur plus a gradient mask, which our recipes already produce.

---

## 4. Live effects and modifiers (vectorcraft) against 17 §1.2 and note P

There are two places to look:
- **live objects** (`vectorcraft/crates/doc/src/node/kind.rs:34-128`): `Blend`, `Envelope`, `Mesh`, `Repeat`, `Intertwine`, and objects-on-path (`doc/src/objects_on_path.rs`);
- **appearance geometry effects** (`effects/src/catalog.rs`, 966 lines, ~100 ids), applied in stack order by `apply_geometry`.

| storytold | Our item | Status |
|---|---|---|
| `distort.transform` with `copies`, move, rotate, scale, reflect, reference point, `random` (`catalog.rs:326-331`) | Transform repeat (core 4) | ✓ same model |
| Repeat: radial (start and end angle, reverse overlap), grid (brick or hex, flips), mirror (`doc/src/pattern.rs:468-528`) | Repeat grid / radial, Mirror | ✓ |
| `stylize.roundCorners`, live corners | Round corners (core 5) | ✓ |
| `distort.twist`, `warp.wave`, `distort.zigZag`, `distort.roughen`, `distort.tweak` | Twist, Wave, Zig-zag, Jitter, Rough | ✓ |
| `distort.puckerBloat`, `path.offsetPath`, `path.outlineStroke` | Phase 6 wave | ✓ |
| Blend: spacing *smooth colour / steps / distance*, orientation, spine, ease, independent `color_shift` (`doc/src/live/blend_spec.rs:10-110`) | Blend (core 7) | ✓. **Adopt** "smooth colour" auto step count and a separate colour ease |
| `addon.path.*`: dashes, add anchors, extend (negative = trim), close, smooth, retract, reverse, simplify, split | Dash, Resample, Trim, Smooth, Simplify | ✓ |
| Clip groups, opacity masks | Clip to shape | ✓ |
| Objects on path, art and scatter brushes (`crates/brush/src/lib.rs`) | Along path, Scatter on path (Phase 7) | ✓ |
| `distort.freeDistort` (4-corner perspective), 15 `warp.*` presets (arc, flag, fish, bulge, squeeze…), **Envelope** (mesh or top object) | P has "Envelope" and "Warp" at P2/P3 | **not core; add the envelope warp to Phase 6.** A mesh warp is the general one, and the 15 presets are just parameter sets for it |
| `stylize.scribble`: hatch fill with angle, spacing, overlap, curviness, each with a variation, seeded | P "Hatch" exists; Scribble's loopy look does not | **add to Phase 6** (plotter favourite) |
| `Intertwine`: weave over and under at crossings | 1 mention in P | **add later**: knots and weaves are classic generative motifs |
| `addon.color.halftone` (Vector Halftone: real dots from tone), `addon.color.duotone` | P has raster halftone | **add vector halftone to Phase 6**: plotter- and SVG-friendly |
| Live Paint, Shaper groups | Shape builder (Phase 9) | ✓ |
| 3-D extrude / revolve / inflate | — | skip |
| ~60 Photoshop "artistic / sketch / brushStrokes / texture" filters | — | skip (raster ports; median and Lighting cover the base) |

**A useful detail for our Params:** `catalog.rs:139-160` marks which parameters are **lengths** ("Scale Strokes & Effects" scales them). Every modifier parameter should declare `unit: length | angle | count | ratio`. Then resizing an object can scale its modifier distances consistently, and the inspector shows units. **Adopt.**

**Determinism matches ours:** "random" effects use a seeded hash noise with a `seed` parameter, "the same on every redraw" (`effects/src/lib.rs:31-34`).

---

## 5. SVG and PDF import and export against note T

- **Pipeline** (`vectorcraft/crates/svg/src/import.rs`, `import/*`):
  - guarded XML parse (entity expansion, depth, `MAX_NODES` = 500k on wasm);
  - about 15 **pre-passes that patch the XML before usvg**: CSS transforms with units (#1557), symbol percentages (#1561), `vector-effect`, a `feConvolveMatrix` overflow that panics usvg, linearRGB gradients…;
  - usvg normalises; then conversion with **all transforms baked**;
  - `import_with_report` returns the warnings.
- **figcraft** imports through usvg too (`figcraft/crates/svg/Cargo.toml:6`).
- **Why ours is better here.** Most of those pre-passes exist because usvg re-implements CSS and units. Note T mounts the SVG in a hidden DOM and reads `getComputedStyle` and `getCTM`, so the browser resolves CSS transforms with units, `%` lengths in symbols and the cascade itself. **Keep ours.**
- **Edge cases to add to T's v1 checklist:**
  1. `vector-effect="non-scaling-stroke"`: bake the transform, then set the stroke width in screen space (`import/vector_effect.rs:1-5`). Readable through `getComputedStyle`.
  2. `color-interpolation="linearRGB"` gradients: add stops to imitate linear mixing (`import/linear_rgb.rs`).
  3. **Keep `data-*` and foreign-namespace attributes** on objects and write them back on export (`svg/src/lib.rs`: "`plotter:pen="2"`"). This matters for plotter workflows and for our own `data-gac-*` round trip.
  4. Caps on data-URL bytes and nested-SVG reads (`MAX_DATA_URL_BYTES`, `MAX_NESTED_SVG_*`).
  5. **An import report** listing what was approximated, as effectcraft's Lottie warnings do.
- **Adopt the filter idea for "later: filters → our effects".** `import/fx.rs` evaluates a filter graph **symbolically** (source, blurred silhouette, offset, flood…) and recognises the common chains as Drop Shadow, Outer or Inner Glow, Feather or Blur. That includes Figma's exported shadow graphs. It is better than matching element names, and the idea is portable.
- **Export.** Their approximations match S §3.3: multiple items as a `<g>`, inside and outside strokes as 2× clip or mask, width profiles and corner-fitted dashes as outlines, freeform or perceptual gradients as images. **Same as ours.**
- **PDF** uses `hayro` (Rust). For us, pdf.js (T §5) remains the browser-native choice. **Keep.**

---

## 6. Text

- **Shaping.** vectorcraft, figcraft and effectcraft use harfrust (the Rust port of HarfBuzz) plus skrifa. photocraft uses **parley 0.11** (`photocraft/crates/text/Cargo.toml:23,36`). The JS equivalent of that stack is still harfbuzzjs, so **keep it** (16 §3.6).
- **Line breaking: a gap in our plan.** harfbuzzjs shapes runs but does not break lines.
  - `craft-libs/crates/text/src/linebreak/` provides UAX#14 plus kinsoku breaks, greedy (108 lines) and **Knuth-Plass** (252 lines) with work and active-node budgets, falling back to greedy.
  - Spot-checked `line_demerits` (`knuth_plass.rs:204-232`): it matches Knuth's `(l+b)² ± p²` with fitness classes and flagged-break demerits.
  - **Plan:** an npm UAX#14 breaker (e.g. `linebreak`, MIT) plus `tex-linebreak` (MIT, Knuth-Plass) for justified paragraphs (§9). Their KP serves only as a cross-check; greedy is enough for v1.
- **Type on a path** (`vectorcraft/crates/text/src/layout/on_path.rs`, 892 lines):
  - 5 modes: Rainbow, Skew, 3D Ribbon, Stair Step, Gravity (`doc/src/text/area.rs:72-85`);
  - glyphs of joined scripts are **bent** along the path;
  - `path_steps` (`on_path.rs:15-32`) corrects advances for curvature with `step = adv / (1 + κ·spacing)`, so letters close up round the outside of a curve. This is spot-checked as correct (arc length at offset h is adv·(1+κh)).
  - Our "Type along a path" preset (17 §2.4) needs exactly this. **Write our own `path_steps` from this formula (20 lines) and offer the 5 modes as options.**

---

## 7. Things we lack entirely

| Feature | storytold | Recommendation |
|---|---|---|
| **Image trace** | `craft-libs/crates/trace` (~16k non-test lines): quantise (median cut + k-means), merge noise regions, pixel-crack boundaries, **sub-pixel edges**, junction-split fitting so neighbouring regions share one curve, centre-line mode. Deps: craft-geom, kurbo, craft-image-codecs, serde. `cargo check --target wasm32` runs in CI (`craft-libs/.github/workflows/vector-kernel.yml:55-56`) | JS options are weak (imagetracerjs) or GPL (potrace ports). **Superseded in §9 by vtracer** (MIT, since 2020, ships a wasm-pack build). craft-trace's sub-pixel edges and shared-curve fitting are ideas worth checking against vtracer's output in Phase 9 |
| **Style presets** | Graphic styles, linked by id, with gradients in unit-box space; read-only style libraries (`engine/src/cmd/stylelib.rs`) | Add **Style presets** to 17 §2: neon, riso, ink, glass… as saved Styles that fit any shape. Linking (edit once, update all) belongs with References in Phase 7 |
| **Symbols with overrides** | Dynamic symbols keep per-instance appearance changes, reset possible (`doc/src/symbol_overrides.rs`); 9-slice symbols | Same as our Phase 9 per-copy overrides. **Keep ours** |
| **Command API / journal** | Covered in H | Unchanged |
| **Brushes** | vector brushes (calligraphic, scatter, art, pattern, bristle; `crates/brush`); photocraft dab engine with dynamics, dual brush, wet edges, mixer (`crates/paint`) | Vector brushes = our Along-path / Scatter modifiers. Raster dabs = p5.brush (17 §1.4). **Keep ours** |
| **Selection and masks** (photocraft) | magic wand, quick mask, colour range… | Not needed: our raster layers are sketches. Skip |
| **Presets / templates** | width-profile presets, gradient presets, pattern / symbol / brush libraries | Confirms R's rule that each tool needs ready-made starting points. Add **width-profile presets** next to the profile editor |

---

## 8. Maturity, activity and trustworthiness

**Activity since 2026-12-08** (`git log --since`, shallow clones, so these are lower bounds):

| Repo | Commits | Distinct authors | Claude trailers |
|---|---|---|---|
| vectorcraft | 341 | 8 | 4 |
| photocraft | 651 | 17 | 252 |
| craft-libs | 586 | 30 | 118 |
| effectcraft | 170 | 9 | 0 |
| figcraft | ≥81 | 4 | 0 |

PR numbers now pass vectorcraft #11364, photocraft #22369 and craft-libs #7065. The churn is still extreme.

**Does it build?** It was not compiled locally (no toolchain).
- The public CI on `main` (GitHub API, last 100 push runs) shows `CI` with 16 successes, 27 cancellations (superseded) and **0 failures** for vectorcraft.
- photocraft shows 19 successes and 0 failures, with 16 SonarCloud failures (code-quality gate, not build).
- figcraft shows 17 successes and 2 failures.
- craft-libs checks craft-geom, pathops and trace for `wasm32-unknown-unknown`. So: **it builds, and the kernel compiles for wasm**, but there are still **no JS bindings and no npm package** (as note O §1.4 found).

**Spot checks of the code we would port:**

| Function | Check | Result |
|---|---|---|
| `fit.rs` `generate` / `newton` / `fit_single_within` (`craft-libs/crates/pathops/src/fit.rs:197-365`) | Cramer's rule on Schneider's 2×2 normal equations, the dist/3 fallback, a Newton step on `(Q−P)·Q′ / (Q′·Q′ + (Q−P)·Q″)` | **Correct.** Deviations are deliberate: handles capped at 4× the chord; 2-point pieces get handles ≤ tol (`:138-141`, almost straight, a debatable choice); splits clamped to the middle 20 % (`:150-151`) for stability |
| `refit_across` + `golden_min` (`edit.rs:1255-1366`) | Exact recovery of a de Casteljau split, golden ratio constant, 40 iterations, NaN handling | **Correct and clever.** One caveat: a golden search assumes a single minimum. That holds for the split case and is merely approximate otherwise |
| `WidthProfile::tangent` / `hermite` (`appearance/profile.rs:263-296`) | Interior slope `3(h0+h1)/((2h1+h0)/d0 + (h1+2h0)/d1)` = PCHIP; 0 at extrema | **Correct** (it is Fritsch–Butland/PCHIP, although the comment says Fritsch–Carlson) |
| `knuth_plass::line_demerits` | Knuth's formula | **Correct** |
| `on_path::path_steps` | Curvature-corrected advance | **Correct** |

**Signs of AI drift (small):**
- `photocraft/crates/gpu/tests/it/parity.rs:1-2` says "within 2/255" while `TOL` on line 13 is 1/255.
- Comments name the wrong but related algorithm (the profile tangent above).

The code is defensive (finite checks, budgets, `forbid(unsafe_code)`) and heavily tested (photocraft parity alone has 93 tests). It is **trustworthy enough to port small, well-specified maths functions with our own tests**. It is not a dependency to track: the APIs change daily and everything is pinned by git revision.

**Provenance reminder (H §1).** Everything above is MIT OR Apache-2.0. A port into TS keeps their notice in the file header (as we do for Graphite and thi.ng). Rename Adobe-flavoured names (Scribble → "Scribble fill" is generic; "Live Paint" → our "Shape builder").

---

## 9. Best pick per topic

**The rule.** One pick per topic. Proven work that has run in real use for years beats building it ourselves. We write our own only when nothing mature fits or the licence forbids reuse.

storytold is **not mature by that rule**:
- the repos are from 2026, and PR numbers in the tens of thousands were written by agents in under a year;
- there is no npm or crates.io release of the parts we want;
- there are no known outside users.

So where a mature equivalent exists, it wins, and storytold is cited only as an idea or a cross-check.

This table **replaces the earlier verdicts** where they differ:
- delete point → Penpot + Paper, not storytold's refit;
- width profile → d3-shape, not storytold's maths;
- line breaking → npm libraries;
- image trace → vtracer, not craft-trace.

npm figures are from registry.npmjs.org on 2026-12-09.

| Topic | Pick | Why it's best | Maturity evidence | Reuse type |
|---|---|---|---|---|
| Snap thresholds and feel | **Graphite `libraries/snapping/tunables.rs`** values (8/12/2 px) + tldraw speed gate | Only editors with a release threshold; storytold and figcraft have none (§1.1) | Graphite: active since 2021, MIT/Apache, hundreds of contributors. tldraw: since 2021, used in production by many apps | Graphite: port code. tldraw: idea only (licence) |
| Snap targets and guides | **Excalidraw `snapping.ts`** (two-pass guides, gaps, `SnapCache`) + extra targets (snap back to start, intersections) | Excalidraw's version is proven at huge scale; the extra targets are small | Excalidraw: since 2020, MIT, millions of users, large test suite | Port code; extra targets idea only (storytold) |
| Gesture and preview model | **Re-apply the gesture from the start state every frame** + tldraw lifecycle | One mechanism gives S1, S6 and S9. Penpot's "modifiers" do the same at scale | Penpot: since 2016, MPL, production SaaS. tldraw as above | Idea only |
| Selection details | **tldraw** select-on-release, 4 px / 6 px threshold; Graphite drag-direction marquee | Fixes known bugs (#9499) | as above | Idea only (tldraw); port (Graphite) |
| Pen | **Graphite `pen_tool.rs`** | Richest pen, with a test suite for "shown = lands" | Graphite since 2021, many pen PRs with tests | Port code |
| Point model | **Graphite ids + Inkscape modes** | Stable ids avoid Penpot's index bugs; storytold has no ids | Inkscape since 2003 | Port (Graphite), idea (Inkscape, GPL) |
| Delete a point, keep the shape | **Penpot `restore-split-curve` + Paper.js `fit`** | Proven in production; exact for a just-added point | Penpot since 2016; Paper.js since 2011 (`paper` on npm since 2013, ~317k/wk) | Port code (MPL file-level / MIT) |
| Pencil | **Paper.js fit + simplify-js**, zoom-aware tolerance (Inkscape idea); add redraw-section later | Both libraries are 10+ years old | simplify-js since 2012 (mourner, BSD-2) | Dependency + idea |
| Live shapes | **Per-corner radius + corner kind** | Figma and Illustrator both have it; nothing to reuse beyond the maths | — | Idea only, write ourselves (small) |
| Hit testing | **rbush** + our own tests | Standard spatial index | rbush: since 2013, MIT, ~10.3M dl/wk | Dependency |
| Booleans / offset | **Paper.js `paper/boolean`, `paper/offset`** (note O) | Mature curve booleans in JS. craft-pathops still has no bindings | Paper.js booleans since 2014 | Dependency |
| Style stack | **Our S model** + stored `align` + dash corner alignment | Same shape as Illustrator, Figma and Rive; data only | Design pattern in shipping products for 15+ years | Idea only |
| Width-profile curve | **d3-shape `curveMonotoneX`** (monotone cubic, never overshoots) | Same maths as storytold's PCHIP, already in our d3 set | d3-shape: since 2015, ISC, ~145M dl/wk | Dependency (or port the 40-line function) |
| Blend modes | **W3C Compositing spec** formulas; Pixi advanced modes + our own `hue` | The standard every renderer follows | Spec since 2015 | Dependency (Pixi) + write `hue` |
| Effects implementation | **One shader for both preview and export** (S §0.3) | No parity drift between two implementations | — | Write ourselves (nothing mature fits Pixi + worker) |
| Parity testing | **Playwright + pixelmatch**, run on SwiftShader in CI, fail when skipped | Mature tools; the method is photocraft's | pixelmatch: since 2015, ISC, ~17M dl/wk | Dependency + idea |
| Morphology | **Jump-flood distance field** shader | Round, any radius, in log₂ r passes. Published 2006 (Rong & Tan) and widely used | Algorithm used in many engines | Write ourselves (idea) |
| Effect blocks | **Our 10 + Lighting (SVG `feDiffuse`/`feSpecularLighting` semantics)**, median/Kuwahara in #8, LUT in #4 | Lighting follows a spec that SVG export can reuse | SVG Filter spec since 2001 | Write ourselves from the spec; pixi-filters (MIT) for raster-only looks |
| Core modifiers | **17 §1.2 list** with thi.ng / d3 / vpype code (17 §1.4) | Already mapped to mature sources | thi.ng since 2015; d3 since 2011; vpype since 2019 | Port / dependency |
| Later modifiers (envelope, scribble, vector halftone, intertwine) | **Write ourselves**, using Illustrator's behaviour as the reference | No mature permissive JS implementation found | — | Idea only |
| Param units | **Each Param declares length / angle / count** | Lets scaling and the inspector treat values correctly | Illustrator "Scale Strokes & Effects" (decades) | Idea only |
| SVG import | **Browser DOM walker + svgpath** (note T) | The browser resolves CSS and units; avoids usvg's bugs | svgpath: since 2013, MIT, ~2.8M dl/wk | Dependency + write the walker |
| SVG edge cases | non-scaling stroke, linearRGB, keep `data-*`, import report, filter-chain recognition | Each was a real bug report in vectorcraft | — | Idea only |
| Text shaping | **harfbuzzjs** | HarfBuzz is in Chrome, Firefox and Android | HarfBuzz since 2006 | Dependency |
| Line breaking | **`linebreak`** (UAX#14) + **`tex-linebreak`** (Knuth-Plass) | Mature npm packages; no need to port storytold's KP | linebreak: since 2014, MIT, ~33M dl/wk (PDFKit). tex-linebreak: since 2018, MIT, small | Dependency |
| Type on a path | **Write ourselves**: 5 modes + `step = adv/(1+κ·spacing)` | No permissive JS library outlines glyphs along a path; the formula is 20 lines | — | Idea only (storytold formula) |
| Image trace | **vtracer** (visioncortex) wasm build | Colour tracing with curve fitting, maintained, wasm-pack package | MIT, since 2020, crate v1.0.0, ~178k downloads, updated 2026-11. imagetracerjs (Unlicense) unmaintained since 2020; potrace is GPL | Dependency (wasm) |
| Style presets | **Saved Styles stored in unit-box space**, linkable later | Illustrator Graphic Styles have shipped for decades | — | Idea only |
| Brushes | **p5.brush** for raster looks; Along-path / Scatter modifiers for vector | Already chosen in 17 | p5.brush MIT | Dependency |
