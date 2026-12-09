# 17. Modifiers, presets, style, effects and SVG import

This plan answers five questions:
- Which modifiers and drivers exist in other tools, and which do we build?
- Where can the code for them come from?
- Why are the presets weak, and what replaces them?
- What styling and effects are needed so that a few parts make almost any look?
- How does SVG paste and import work?

It builds on [15](15-how-everything-connects.md) and [16](16-drawing-tools-and-phases.md). The evidence is in five research notes:
- [P](notes/P-modifier-catalogue-tools.md): 286 modifiers from 12 tools
- [Q](notes/Q-modifier-code-sources.md): code sources with checked licences
- [R](notes/R-presets.md): presets
- [S](notes/S-style-effects.md): style and effects
- [T](notes/T-svg-import-paste.md): SVG import and paste

---

## 0. In plain words

- **Modifiers.** Other tools have 286 between them, but a small core of about 15 appears almost everywhere. We build that core first, plus the "copy number" plumbing that makes per-copy variation work, and then add one at a time.
- **Code for them.** Most of it can come from free projects we are allowed to copy: thi.ng, vpype, d3, FastNoiseLite and others. Several popular projects turned out to forbid reuse, so they are ideas only.
- **Presets.** They are weak because they all look the same (white on black, edge to edge), have no composition or colour, and teach nothing. They get replaced by 30 well-designed presets with a palette picker, a seed button and thumbnails. A quick fix can come first.
- **Style.** Every shape gets a stack of fills and strokes. Each layer of the stack can be offset, softened and clipped inside or outside the shape, which gives shadows, glows and neon with no special effects.
- **Effects.** 10 basic building blocks (noise, blur, colour, curves, move, warp, grow/shrink, sharpen, blend, feedback) make 30+ well-known looks such as bloom, grain, halftone, riso and glitch.
- **SVG.** Paste or drop an SVG and it becomes editable shapes. The browser does most of the work, with one small library.

---

## 1. Modifiers and drivers

### 1.1 What exists

The catalogue (P) holds **286 unique items** from Cavalry (all of it), Blender, Houdini, Graphite, Cuttle, NodeBox, Inkscape, TouchDesigner, Hydra, Illustrator, After Effects and Figma plugins.

| Group | Count |
|---|---|
| Generators | 37 |
| Path editing | 37 |
| Deform | 33 |
| Image filters | 32 |
| All other groups | 147 |

**What we have:** 36 of the 286 are already covered by our 39 nodes.

**Caution:** the Illustrator, After Effects, Rive, Grasshopper and Figma lists were written from knowledge, because those sites blocked fetching. They are marked in P, to be checked later.

### 1.2 The core, built first

These are the items almost every tool has. They make the "one circle becomes a moving pattern" workflow possible.

| Order | Item | Kind | Effort |
|---|---|---|---|
| 0 | **Copy number** (index and count as context) | Plumbing | M |
| 1 | Random per copy, Gradient across copies, Stagger | Per-copy drivers | S–M |
| 2 | Oscillate (sine, square, triangle, saw) | Time driver | S |
| 3 | Falloff (by distance to a point, line or shape) | Position driver | M |
| 4 | Transform repeat (each copy adds a move, turn and scale), Mirror | Make many | S |
| 5 | Trim path (draw-on), Round corners | Path editing | S |
| 6 | Twist, Wave, Jitter points | Deform | S |
| 7 | Clip to shape, Blend (in-between steps from A to B) | Combine | M |
| 8 | Spiral | Generator | S |

These sit alongside what we already have: Repeat grid and radial, Copy to points, Noise displace, Smooth, Simplify, Resample, Dash, Rough, Hatch, Offset, Boolean, Voronoi, Delaunay, Flow lines, L-system, Subdivide and Contours.

### 1.3 Later waves

| Phase | Adds (from P2) |
|---|---|
| 4 | Scatter inside and on outline, phyllotaxis, circle packing, smoothing styles (Catmull-Rom, B-spline, Hobby), domain-warp noise, cellular noise |
| 5 | Noise driver with seamless loops (4D noise on a circle), Ramp, Bounce/Spring, Step, Ease curves, Link, Formula |
| 6 | Offset along normal, Pucker/Bloat, Zig-zag, Outline stroke, Morph, plotter tools (line sort, merge, dedupe, hidden-line removal, squiggles) |
| 7+ | Physics relax (d3-force), packing and treemap (d3-hierarchy), growth simulations, boids, particles |

P3 items (125) are added only when artwork needs them. One modifier is one file (16 §2), so each addition is cheap.

### 1.4 Where the code comes from (Q, licences checked from the LICENSE files)

| Use as a dependency | Gives us |
|---|---|
| d3-shape (ISC) | Curve styles that output Béziers |
| d3-contour, d3-delaunay, d3-force, d3-hierarchy, d3-interpolate, d3-scale-chromatic (ISC); d3-ease (BSD-3) | Contours, Voronoi, physics relax, packing, colour ramps, eases |
| **FastNoiseLite** (MIT) | Simplex, cellular and domain-warp noise with fractal layers. Replaces our noise |
| simplex-noise (MIT) | 4D noise for perfect loops |
| culori (MIT), **chromotome** (MIT) | Colour spaces; about 200 generative-art palettes |
| rough.js (MIT) | Sketchy fills |
| lineclip, polylabel, earcut, concaveman (ISC) | Clipping, label points, triangles, hulls |
| popmotion (MIT) | Spring and decay drivers |

| Port single functions (keep their notice) | Gives us |
|---|---|
| **thi.ng/umbrella** (Apache-2.0) | Subdivision, Hobby curves, point warps, fuzzy hatch, smooth SDF booleans, low-discrepancy points, boids, oscillators, cosine gradients, colour harmonies. Port functions only: the whole package pulls in about 28 dependencies |
| **vpype** and plugins (MIT) | Plotter tools: line sort, merge, reloop, squiggles, hidden-line removal (occult), dedupe, hatching by brightness |
| canvas-sketch-util, polyline-normals, adaptive-bezier-curve (MIT/BSD) | Seeded random helpers, stroke normals, zoom-aware flattening |
| p5.brush (MIT) | Watercolour fill and natural brushes |

**Ideas only (their licences forbid reuse):**
- **GSAP:** its free licence bans tools like ours.
- **Jason Webb's growth repos:** CC BY-NC-SA, even though the package says ISC.
- **Geomerative:** GPL-3.
- **toxiclibs:** LGPL. Use thi.ng, by the same author, instead.
- **MarchingSquares.js** and **saxi:** AGPL.
- **iwanthue:** its licence is contradictory.
- **nice-color-palettes data:** non-commercial.

---

## 2. Presets

### 2.1 Why the current ones feel bad (R §1)

- **They look alike.** 17 of 22 are off-white on black: the app's dark interface leaked into the art.
- **No composition.** Everything runs edge to edge, with even density, even line weight and even random sizes. There is no margin, focal point or contrast.
- **Duplicates.** There are three ring presets, two flow fields, two Voronois and two wave stacks.
- **Four are library demos,** not artworks.
- **The picker** is a text list grouped by technology, with no thumbnails.
- **Animation:** nothing loops cleanly, some open on a blank frame, and Flow field and Swarm don't repeat exactly, so export differs from preview.
- **Sliders** are technical, with no palette and no seed button.
- **They teach none of the new tools.**

### 2.2 Rules for the new library (R §3, condensed)

1. **Beautiful defaults:**
   - a real palette (background, ink and 3–5 accents, one of them rare);
   - a margin of 6–10%;
   - lines 2–3 px at 1080, with one heavier accent line;
   - a focal area.
2. **3–6 sliders named for what you see** ("Density", "Calm ↔ Chaos"), where every value looks good. The rest go under More.
3. **Seed with a dice button,** plus back and forward history. Every preset is exactly repeatable.
4. **Palette is one setting on every preset,** with Shuffle.
5. **Remix path:** open a copy, change something, look at its layers, nodes or code, fork it. Each preset has a "Try this next" line.
6. **One idea per preset,** labelled ("Shows: Repeat grid · Noise driver").
7. **Thumbnails,** with a short loop on hover.
8. **Grouped by look,** not technology, with tags and search.
9. **Perfect loops:** animated presets declare a loop length, and their motion repeats exactly.
10. **Export-ready sizes:** 1:1, 4:5, 9:16 and print, laid out in relative units.
11. **Variety:** no two presets share a silhouette.
12. **First frame in under 300 ms.**

### 2.3 Palettes

| Source | Licence | Role |
|---|---|---|
| chromotome | MIT | Main library (already structured as background, stroke and colours) |
| Sanzo Wada dictionary (mattdesl dataset) | MIT | Second library: muted, print-like |
| riso-colors | MIT | Riso inks |
| Our own OKLCH generator | Ours | "Generate" tab: analogous, complementary, one accent |
| Lospec | No formal licence, credit given | Pixel palettes |
| nice-color-palettes | Data is non-commercial | Avoid |

Each palette is stored as `{ name, background, ink, accents[], weights[], source, licence }`.

### 2.4 The first 30 (R §6), by when they can ship

| When | Presets |
|---|---|
| **Now**, as improved sketches and generators | Flow lines, Contour map, L-system plants, Recursive grid, Voronoi stained glass, Pencil study, Offset rings, Life & friends, Attractor dust, Joy-division lines |
| Phase 4–5 (modifiers, drivers) | Breathing grid (the first lesson), Truchet tiles, Wallpaper symmetry, Airport carpet, Noise-warped grid, Pendulum wave, Phyllotaxis, Circle packing, Isometric boxes, Mesh gradient, Riso print, Moiré, Kinetic dots, Displaced squares |
| Phase 7–8 (references, text, particles) | Particles from text, Flower field, Type along a path, Kinetic word, Metaballs |
| GPU phase | Reaction-diffusion |

**Current presets:**
- **Keep and improve 9:** Flow lines, Contour map, L-system, Subdivided grid, Offset rings, Game of Life, Boids, Stipple, Voronoi.
- **Merge:** the Voronois, Pencil + Sketchy, and Colour bands + Waves.
- **Drop:** Orbits, Dashed rings, OKLCH rings.
- **Move to a "Library examples" shelf:** Falling bodies, Swinging chains, Swarm, OKLCH ramps.

The library also gets **one small example per modifier and driver**, opened from that tool's menu ("See an example"), in the style of TouchDesigner's snippets.

The catalogue in R has 120+ more ideas in 15 categories, plus every Genuary theme from 2022–2026, for later.

### 2.5 Quick win before Phase 1 (optional, about a day)

For the 9 kept presets:
- a palette setting and a seed button;
- fix Flow field and Swarm so they repeat exactly;
- a margin and 2 px lines;
- complete first frames;
- the picker grouped by look, with thumbnails.

R estimates this alone fixes most of the bad feeling.

---

## 3. Style: the fewest parts that make almost any look (S §0.1)

Every product studied (Illustrator, Figma, Rive, Cavalry, After Effects) arrives at the same idea: **a stack of paint layers.**

```
Style
  items: [ fill or stroke ]   bottom → top
     each item: paint · opacity · blend · on/off
                clip (none | inside | outside) · feather (softness) · offset (x, y)
     strokes also: width · caps · joins · dash · width profile · paint across/along
  opacity · blend · fill rule · effects[]   (for the whole object)

Paint = solid | gradient (linear, radial, conic; stops; repeat; OKLab option) | image (file, noise, pattern or a sketch)
Blend = the 16 standard modes + add
```

- **Clip, feather and offset are the trick.** With them, a drop shadow is a black fill offset and softened, an inner glow is a stroke clipped inside and softened, and neon is three strokes. None of these needs a special effect.
- **Every field is a Param,** so colours, widths and gradients can be keyed, driven and varied per copy.
- **A compile step in the geometry worker** turns dashes, variable width and gradients along strokes into plain filled outlines. Every renderer and export then only needs fills, simple strokes, clips and blurred layers, so the **preview equals the export by construction**.

**Known gaps in Pixi** (S §1.5): no `hue` blend mode, no dashes, no conic gradients. The compile step covers dashes and conic gradients. Advanced blend modes need an extra import.

---

## 4. Effects: 10 building blocks (S §0.2)

| # | Block | Makes |
|---|---|---|
| 1 | Generate (seeded noise and patterns) | Grain, paper, dither and halftone screens, vignette |
| 2 | Blur | Shadow, glow, bloom, frost, motion blur |
| 3 | Colour matrix | Tint, greyscale, saturation, hue shift, invert |
| 4 | Curves / gradient map | Levels, posterize, threshold, duotone |
| 5 | Move image | Shadow offset, RGB split, feedback zoom |
| 6 | Warp | Liquid, heat haze, glitch, pixelate, kaleidoscope, CRT bend |
| 7 | Grow / shrink | Sticker outline, choke, spread |
| 8 | Sharpen / edges | Sharpen, emboss, ink lines |
| 9 | Blend two images | Combines everything |
| 10 | Feedback (previous frame) | Trails, echo, smear |

S §2.3 has recipes for 30 looks: drop shadow, inner shadow, glow, neon, bloom, film grain, paper, chromatic aberration, duotone, posterize, 1-bit, dither, halftone, pixelate, edge ink, kaleidoscope, liquid, glitch, trails, motion blur, vignette, frosted glass, glass refraction, sticker outline, CRT, riso print, watercolour, tilt-shift and old film.

### How effects are drawn

- Each block is **written once as a small GPU shader.** It runs in Pixi for the object being edited, and in the worker for the settled artwork, PNG and video.
- We **don't use the browser's built-in `ctx.filter`**, because Safari doesn't support it in workers.
- **SVG export:** effects that match SVG's own filters stay vector (sRGB colour mode set). Anything else becomes an embedded image.
- **pixi-filters** (MIT) presets such as Godray, Ascii and Pixel sort can be added later as raster-only looks.

---

## 5. SVG paste and import (T)

```
paste / drop / open .svg
 → detect SVG (file type or text starting with <svg)
 → clean (remove scripts, event attributes, external links)
 → expand <use>/<symbol> into real copies; resolve linked gradients
 → place it hidden in the page so the browser applies its CSS and units
 → walk every element: read its final style and position from the browser
 → rect / ellipse / circle → live shapes (if not skewed); everything else → svgpath → our Path
 → style → our Style; groups keep their names; clipPath → vector clip; mask → layer mask
 → filters, patterns, foreignObject → an image that keeps the original SVG
 → one undo step
```

- **One small library:** svgpath (MIT, 5 KB). The browser does the hard parts (CSS, inheritance, units, viewBox), and the walker is our own code.
- **Rejected:**
  - SVGO: 193 KB, and its defaults lose ids.
  - resvg-wasm: renders only, and is MPL.
  - Paper's importer: kept as a test reference only.
- **Where other apps differ:** tldraw and Excalidraw paste SVG as a picture. Penpot builds real shapes, which is what we do.
- **Clipboard sources:**
  - **Figma:** its clipboard is private, so use its "Copy as SVG".
  - **Illustrator:** gives SVG text, but not reliably.
  - **Firefox:** can't write SVG to the clipboard, so we check support first.
  - **Chrome 147:** a known bug can empty a custom clipboard format, so we keep a fallback.
- **Round trip:** our own SVG export adds `data-gac-*` attributes and a metadata block, so it re-imports exactly.
- **Later:** PDF and AI import (pdf.js, Apache-2.0), and Lottie shapes and keys.

**Tests:** samples from the resvg and W3C suites, plus exports from Figma, Illustrator and Inkscape.

---

## 6. Changes to the phases in 16 §5

| Phase | Adds from this plan |
|---|---|
| Before 1 (optional) | Preset quick win (§2.5) |
| 1. Foundations | Copy-number context in the evaluator. Swap in FastNoiseLite. Replace clipper-lib with clipper2-ts. Style compile step skeleton |
| 2. Select and shapes | Style stack: solid, linear and radial paints; several fills and strokes; caps, joins and dashes; opacity; 12 blend modes; fill rule. Palette picker |
| 3. Pen and points | **SVG paste and import v1** |
| 4. Modifiers | Core §1.2 items 4–8 plus the Phase 4 wave. GPU drawing for many animated copies. Presets from Phase 4 |
| 5. Drivers | Core §1.2 items 1–3 plus the Phase 5 wave. Path keys and Morph. Presets from Phase 5 |
| 6. Pencil and shape ops | Clip, feather and offset on style items; conic gradients; variable width; all 17 blend modes; **effect blocks 1–9 and the look recipes**; plotter tools |
| 7. References, nodes, code | Physics relax, packing. Presets from Phase 7 |
| 8. Text and particles | Text and particle presets |
| 9. Copies and finishing | Feedback (block 10), backdrop blur, raster-only looks, PDF and Lottie import, the GPU simulation presets |
