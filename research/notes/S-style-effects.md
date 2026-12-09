# S — Style and effects: the fewest parts that make almost any look

Research note for 16 §8 gaps "Style model" and "Effects". It covers fills, strokes and blending (Part A) and raster filters (Part B). It does not cover app code. Facts carry a source. **INFERENCE** marks my own reasoning.

---

## 0. Summary

**The idea.** Every product studied (Illustrator Appearance, Figma, Rive, Cavalry, After Effects) ends up with the same shape: an **ordered stack of paint items**, where each item has its own paint, opacity, blend mode and a small amount of softening. Most "effects" people ask for (shadow, glow, neon, inner glow) come out of that stack. Then a **short graph of about 10 raster primitives** covers the rest (bloom, grain, duotone, halftone, glitch, feedback).

### 0.1 Recommended Style model (every field is a Param)

| Part | Fields | Why |
|---|---|---|
| `Style` | `items: AppearanceItem[]` (bottom to top), `opacity`, `blend`, `fillRule: nonzero/evenodd`, `effects: FilterNode[]` | One list, as in Illustrator, Rive and Figma. Object-level opacity, blend and effects apply to the flattened result. |
| `AppearanceItem` | `kind: fill/stroke`, `paint`, `opacity`, `blend`, `enabled`, `clip: none/inside/outside`, `feather` (blur σ), `offset {x,y}` | `clip`, `feather` and `offset` are the three small additions that turn the stack into a shadow and glow engine. |
| `Stroke` extras | `width`, `cap` (butt/round/square), `join` (miter/round/bevel), `miterLimit`, `dash {array[], offset}`, `widthProfile [(t,w)]`, `paintMapping: across/along` | `align` is not stored. Inside means a 2× stroke clipped inside, and outside means a 2× stroke clipped outside (see 1.3). |
| `Paint` | `solid {color}` · `gradient {kind: linear/radial/conic, stops[{t,color}], 2-point handles + aspect, spread: pad/repeat/reflect, space: srgb/oklab}` · `image {source, fit, tile transform}` | `image.source` can be an asset, or a seeded generator (noise, pattern, a Sketch). That gives noise, pattern, hatch and "mesh-like" fills without separate paint kinds. |
| `blend` set | the 16 W3C modes plus `add` | These exist in Canvas2D, SVG and Pixi, with one exception and one workaround (1.5). |

**Compile step (INFERENCE, the key decision).** The geometry worker turns each item into a **resolved draw list**:
- dash, width profile and gradient-along-stroke become *filled outlines*;
- even-odd becomes non-zero polygons (Clipper2 union);
- what is left: `fillPath(path, paint)`, plain `strokePath` (uniform width, centred), `clip`, plus "draw into an offscreen surface, blur or offset it, composite with blend and opacity".

Every renderer (Canvas2D worker, Pixi live layer, SVG writer, video) then only needs those few operations, so preview matches export by construction.

### 0.2 Recommended filter primitives (10)

| # | Primitive | Covers |
|---|---|---|
| 1 | **Generate** (seeded noise: white, value/simplex fBm, Worley, plus patterns: Bayer, dot or line screen, radial ramp) | grain, paper, displacement maps, dither and halftone screens, vignette |
| 2 | **Blur** (Gaussian σ; optional direction or zoom centre) | shadow, glow, bloom, frost, motion blur |
| 3 | **Colour matrix** (5×4) | tint, grayscale, saturation, hue rotate, invert, channel isolate |
| 4 | **Transfer** (per-channel 1-D curve or LUT: table, discrete, gamma; "gradient map" mode) | levels, curves, posterize, threshold, duotone, bright-pass |
| 5 | **Transform** (offset, scale, rotate the image; tile or clamp) | shadow offset, RGB split, feedback zoom |
| 6 | **Warp** (UV remap: displacement map, quantise (pixelate), polar or mirror (kaleidoscope), twirl, bulge, barrel) | liquid, heat haze, glitch, pixelate, kaleidoscope, CRT bend |
| 7 | **Morphology** (dilate or erode, radius) | spread, choke, raster outline, sticker border |
| 8 | **Convolve** (3×3 or 5×5 kernel) | sharpen, emboss, edge detect |
| 9 | **Composite** (two inputs: 16+add blend modes, Porter-Duff in/out/atop/xor, arithmetic, mask by luma or alpha) | glue for everything |
| 10 | **Feedback** (the previous frame's output as an input) | trails, echo, smear, reaction-like growth |

Inputs a node can read: `Source`, `SourceAlpha`, `Backdrop` (what is underneath), `Previous`, and any earlier node's result. This is SVG's `in`/`in2`/`result` model ([Filter Effects 1](https://www.w3.org/TR/filter-effects-1/)).

### 0.3 How each renderer and export draws it (detail in §3)

- **Style:** Canvas2D (settled layer and export) draws it natively. Pixi draws fills, strokes and alignment natively; it gets conic gradients and dashes from the compile step.
- **Filters:** one set of **GLSL shaders written once**. In Pixi they are wrapped as `Filter` for live objects. In the worker they run on an OffscreenCanvas `webgl2` for settled artwork, PNG and video. Do not use `ctx.filter`: Safari still does not ship it on OffscreenCanvas (§3.1).
- **SVG export:** each object whose chain maps to `fe*` primitives exactly is written as a real `<filter>`. Any other object is rasterised to an `<image>`.
- **HTML export:** ships the same runtime, so it is identical.

### 0.4 Phase placement

| Phase | What |
|---|---|
| **2** (basic shapes) | `items[]` with solid and linear/radial paints, several fills and strokes, cap, join, miterLimit, dash (compiled), per-item and object opacity, the 12 blend modes common to all renderers, fill rule |
| **4/5** (modifiers, drivers) | Dash and width profile as modifiers; per-copy colour drivers already work, because style is Params |
| **6** (shape operations) | conic gradients, oklab stops, image and generated paints, stroke alignment via `clip`, `feather` and `offset`, variable width, gradient along stroke, all 17 blend modes, filter primitives 1–9 with SVG-exact export, and the 25+ look presets in §4 |
| **later / with drivers** | Feedback (needs ordered frame rendering), Backdrop (needs render-order access), pixi-filters presets as "raster-only" looks |

---

## Part A — Style

### 1.1 What each tool supports

| Feature | Figma | Penpot | Graphite | Illustrator | Cavalry | AE shapes | Rive | Lottie | SVG | Canvas2D | Pixi v8.23 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Solid | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Linear / radial | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Conic / angular | ✓ (+diamond) | – | – | – (freeform instead) | ✓ | – | – | – | **✗** | ✓ `createConicGradient` | **✗** |
| Mesh / freeform | – | – | – | ✓ | – | – | – | – | ✗ (SVG2 mesh never shipped) | ✗ | ✗ |
| Image / pattern fill | ✓ (pattern 2025) | ✓ image | ✓ image | ✓ | ✓ | – | ✓ image | – | ✓ `<pattern>` | ✓ `createPattern` | ✓ `FillPattern` |
| Several fills and strokes | ✓ | ✓ | – (one each, INFERENCE) | ✓ Appearance | ✓ | ✓ | ✓ | ✓ | by copies | by copies | by copies |
| Stroke align in/centre/out | ✓ | ✓ | – | ✓ | ✓ | – | ✓ | – | ✗ (`stroke-alignment` unshipped) | ✗ | ✓ `alignment` 0..1 |
| Caps / joins / miter | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Dash + offset | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ (path effect) | ✓ | ✓ | ✓ `setLineDash` | **✗** |
| Variable width | ✓ (2025) | – | – | ✓ profiles | ✓ | taper | – | – | ✗ | ✗ | ✗ |
| Gradient along stroke | – | – | – | ✓ | ✓ (INFERENCE) | – | – | – | ✗ | ✗ | ✗ |
| Per-item opacity / blend | ✓ | ✓ | – | ✓ | ✓ | ✓ | ✓ blend per item | layer | via `<g>` | via layers | via containers |
| Feather / soft edge | via blur | blur | blur | feather effect | filter | – | ✓ feather | – | via filter | via filter | via filter |
| Fill rule | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | nonzero/evenodd/clockwise | ✓ | ✓ | ✓ `fill(rule)` | **✗** (holes via `cut()`, INFERENCE) |

**Sources:**
- Figma effects and Draw: [Apply effects](https://help.figma.com/hc/en-us/articles/360041488473-Apply-effects-to-layers), [Introducing Figma Draw](https://www.figma.com/blog/introducing-figma-draw/), [width profiles](https://help.figma.com/hc/en-us/articles/33459372082839), [Config 2025 thread on pattern fills](https://forum.figma.com/product-updates-3/let-s-talk-about-the-new-features-we-announced-at-config-2025-40301).
- Rive: [Fill and stroke](https://rive.app/docs/editor/fundamentals/fill-and-stroke) (any number of fills and strokes, blend mode per item, inside/centre/outside, nonzero/evenodd/clockwise, "additive strength") and [Vector feathering](https://rive.app/docs/editor/fundamentals/vector-feathering) (needs the Rive Renderer, so not available in its Canvas2D runtime).
- Lottie layer styles and effects: [lottie-docs effects](https://lottiefiles.github.io/lottie-docs/effects/).
- AE shape attributes: [Adobe help](https://helpx.adobe.com/after-effects/using/shape-attributes-paint-operations-path.html).
- Pixi, from local source:
  - `node_modules/pixi.js/lib/scene/graphics/shared/fill/FillGradient.d.ts:16`: `GradientType = 'linear' | 'radial'`
  - `.../shared/FillTypes.d.ts:244-259`: stroke `alignment` 1 = inside, 0.5 = centre, 0 = outside
  - no dash API anywhere in `scene/graphics/shared/*.d.ts`
- Canvas conic gradients: Chrome 99, Firefox 112, Safari 16.1 ([MDN BCD](https://github.com/mdn/browser-compat-data/blob/main/api/CanvasRenderingContext2D.json)).
- Penpot and Graphite cells are from memory of their docs. **INFERENCE, low stakes.**

### 1.2 Same everywhere, or needs a workaround

**Identical in Canvas2D, Pixi, SVG and video (video is drawn by the same Canvas2D/WebGL path):**
- solid fills;
- linear and radial gradients with pad spread;
- image and pattern fills;
- caps, joins and miterLimit;
- centred uniform strokes;
- opacity;
- the 12 common blend modes.

**Workarounds** (all done once in the compile step, so each renderer stays simple):

| Feature | Workaround | Exact? |
|---|---|---|
| Conic gradient | Pixi: a generated texture used as `FillPattern`. SVG: `<pattern>` holding an `<image>` of the rendered conic, or N wedge paths for vector purity. | Raster is exact at export scale. Wedges show banding unless N ≥ 256 (INFERENCE). |
| Repeat/reflect spread | SVG `spreadMethod` exists. Canvas2D has none: pre-expand the stops across the shape's bounds. Pixi: texture wrap. | exact |
| Oklab or other interpolation | Expand into ~16–32 sRGB stops. Canvas and SVG interpolate in sRGB. | visually exact (INFERENCE) |
| Stroke inside/outside | Stroke at 2× width, then clip to the shape (inside) or to the inverse (outside). Pixi could use `alignment`, but clipping keeps preview and export the same code path. | exact (joins differ slightly from a true offset at sharp corners; Figma behaves the same way, INFERENCE) |
| Dash | Geometry: split the path by arc length (bezier-js) into open subpaths. This is also needed for Pixi, and lets dashes take caps, variable width and gradients. | exact |
| Variable width | Outline: sample normals, offset by `w(t)/2`, build a closed fill (16 §8 already plans Outline stroke). | exact (it is a fill) |
| Gradient along stroke | Outline, then split into short quads, each filled with its colour (Illustrator's method, INFERENCE); or a per-vertex colour mesh in Pixi plus a raster `<image>` in SVG. | near-exact |
| Even-odd in Pixi | Clipper2 `Union(…, FillRule.EvenOdd)` produces non-zero-safe polygons. | exact |
| Feather | Item drawn to an offscreen surface, then Blur. SVG: `feGaussianBlur` on that item's `<g>`. | exact up to blur implementation (§3.3) |
| Mesh / freeform gradient | Not a primitive. Recipe: several blurred, blended circles (fill plus feather), or an image paint from a generator. | look-alike |

### 1.3 Why `clip` / `feather` / `offset` instead of named effects

Illustrator lets every fill or stroke carry its own effects. Rive gives every fill and stroke its own blend mode and a feather. Figma keeps shadows as separate effects (up to 8 drop shadows per layer, [Figma](https://help.figma.com/hc/en-us/articles/360041488473-Apply-effects-to-layers)). With three per-item fields, the stack reproduces most of them:

- **drop shadow** = a fill item below the main fill: black, `offset (4,4)`, `feather 6`;
- **spread** = a stroke of width 2s on that shadow item, or Morphology;
- **inner shadow** = a stroke, `clip inside`, `offset`, `feather`;
- **outer glow** = a stroke, `clip outside`, `feather`, `blend screen`;
- **inner glow** = a stroke, `clip inside`, `feather`;
- **neon** = stroke(width 14, feather 10, colour, add) + stroke(width 6, feather 3, add) + stroke(width 1.5, white);
- **double or triple outline**, **offset print misregistration** = more items with `offset`;
- **long shadow** = a Repeat modifier on a copy (15 §3.2). This is vector and exports cleanly.

This keeps common looks **vector-addressable and SVG-exportable** (SVG can do clipPath + feGaussianBlur + feOffset exactly), and leaves the filter graph for true raster looks.

### 1.4 Paint covers patterns and noise

`image.source` is either an asset or **any generator or Sketch rendered to a texture** (15 §3.1 already has Generators and Sketches). So hatch fills, stipple, noise gradients, "mesh" blobs and p5-made textures are all one paint kind. It also matches the p5 priority from memory: a p5 sketch can be a fill.

### 1.5 Blend modes

| Mode | Canvas2D `globalCompositeOperation` | SVG `mix-blend-mode` / `feBlend` | Pixi v8 native | Pixi v8 advanced |
|---|---|---|---|---|
| normal | `source-over` | ✓ | ✓ | |
| multiply, screen | ✓ | ✓ | ✓ (fixed-function; differs from W3C over transparent destinations, INFERENCE from `gl/state/mapWebGLBlendModesToPixi.js:10-11`) | |
| add | `lighter` | `plus-lighter` (Compositing 2) or `feComposite arithmetic k2=k3=1` | ✓ `add` | |
| overlay, darken, lighten, color-dodge, color-burn, hard-light, soft-light, difference, exclusion | ✓ | ✓ | | ✓ |
| saturation, color, luminosity | ✓ | ✓ | | ✓ |
| **hue** | ✓ | ✓ | | **✗ (missing)** |
| subtract, divide, linear-burn/dodge/light, pin/vivid-light, hard-mix, negation | ✗ | ✗ | | ✓ |

**Notes on the blend table:**
- **Pixi:** advanced modes need `import 'pixi.js/advanced-blend-modes'` (`node_modules/pixi.js/lib/advanced-blend-modes/`), plus `useBackBuffer: true` on WebGL (`lib/rendering/renderers/gl/GlBackBufferSystem.d.ts:17`). The `BLEND_MODES` type has no `'hue'` (`lib/rendering/renderers/shared/state/const.d.ts:6`).
- **Canvas list:** [MDN globalCompositeOperation](https://developer.mozilla.org/en-US/docs/Web/API/CanvasRenderingContext2D/globalCompositeOperation).
- **SVG:** [Compositing and Blending 1](https://www.w3.org/TR/compositing-1/) and Filter Effects 1 `feBlend` take the same 16 modes.

**Recommendation:**
- **Phase 2:** offer the 12 modes that Pixi has natively or through the advanced import, without hue.
- **Phase 6:** add `hue` as a small custom Pixi blend filter, and `add`.
- Do not expose Pixi-only modes (subtract, divide…). They cannot export to SVG and have no Canvas equivalent. If wanted, subtract and divide are available inside the filter graph's Composite, which is our own shader.
- Blend everything in **sRGB**, as Canvas and CSS do.

---

## Part B — Effects

### 2.1 What the references offer

- **Figma** has 7 effect types:
  - glass (light, refraction, depth, dispersion, frost, splay);
  - drop shadow and inner shadow (x, y, blur, spread; up to 8);
  - layer blur and background blur (uniform or progressive);
  - noise (mono, duo or multi; size, density; up to 2);
  - texture (size, radius, clip to shape).

  Source: [Figma help](https://help.figma.com/hc/en-us/articles/360041488473-Apply-effects-to-layers).
- **Cavalry** has 51 filter nodes, among them:
  - blurs: Gaussian, Box, Fast, Bilateral, Directional, Zoom, Luminance, Background;
  - colour: Curves, Levels, HSV, Gradient Map, TriTone, Posterize, Threshold, Invert, Black and White;
  - stylise: Glow, Drop/Inner Shadow, Grain, Dithering, Halftone, Pixelate, Pixel Sorting, Edge Detection, Sharpen;
  - distort and other: Chromatic Aberration, RGB Split, Shift Channels, Distortion, Ripple, Twist, Bulge, Spherise, Mirror, Scan Lines, Slit Scan, Vignette, Lighting, and a custom **SkSL** shader node.

  Every filter shares blend mode, opacity and mattes. Source: [Cavalry common filter attributes and list](https://cavalry.studio/docs/nodes/effects/filters/common-attributes-filters/).
- **After Effects** most-used effects (INFERENCE from common tutorial usage): Gaussian Blur, Glow, Drop Shadow, Fill/Tint/Tritone, Curves/Levels, Hue/Saturation, Fractal Noise, Turbulent Displace, Displacement Map, Echo, Mosaic, CC Radial Blur. Lottie supports a subset: Tint, Fill, Stroke, Tritone, Levels, Drop Shadow, Displacement Map, Gaussian Blur, Twirl, Wavy, Spherize… ([lottie-docs](https://lottiefiles.github.io/lottie-docs/effects/)).
- **Photoshop basics:** adjustment layers (Levels, Curves, Hue/Sat, Gradient Map, Threshold, Posterize, Invert) and layer styles (shadow, glow, bevel, satin, overlays, stroke). Lottie mirrors these as "layer styles".
- **Hydra:** sources (`osc`, `noise`, `voronoi`, `shape`, `gradient`), geometry (`rotate`, `scale`, `pixelate`, `repeat`, `kaleid`, `scroll`), colour (`posterize`, `thresh`, `invert`, `contrast`, `colorama`, `luma`), blend (`add`, `mult`, `diff`, `mask`, `layer`), `modulate*` (UV displacement), and feedback by reading its own output `src(o0)` ([Hydra API](https://hydra.ojack.xyz/api/)). Hydra shows the primitive idea most clearly: **source / colour / geometry / blend / modulate / feedback**.
- **TouchDesigner TOPs** (core): Noise, Blur, Level, Lookup, HSV Adjust, Composite, Transform, Displace, Edge, Threshold, Feedback, Convolve (INFERENCE from [TOP list](https://docs.derivative.ca/TOP)).
- **pixi-filters v6.1.5, MIT** (verified [package.json](https://github.com/pixijs/filters/blob/main/package.json); v6 targets Pixi v8 per [README](https://github.com/pixijs/filters)), 37 filters:
  - Adjustment, AdvancedBloom, Ascii, BackdropBlur, Bevel, Bloom, BulgePinch, ColorGradient, ColorMap, ColorOverlay, ColorReplace, Convolution;
  - CrossHatch, CRT, Dot, DropShadow, Emboss, Glitch, Glow, Godray, Grayscale, HslAdjustment, KawaseBlur, MotionBlur;
  - MultiColorReplace, OldFilm, Outline, Pixelate, RadialBlur, Reflection, RGBSplit, Shockwave, SimpleLightmap, SimplexNoise, TiltShift, Twist, ZoomBlur.
- **Pixi core filters:** Alpha, Blur, ColorMatrix, Displacement, Noise (`lib/filters/defaults/`).

### 2.2 Why these 10 primitives

SVG Filter Effects 1 is itself a minimal set of 17 primitives ([spec](https://www.w3.org/TR/filter-effects-1/)): feBlend, feColorMatrix, feComponentTransfer, feComposite, feConvolveMatrix, feDiffuseLighting, feDisplacementMap, feDropShadow, feFlood, feGaussianBlur, feImage, feMerge, feMorphology, feOffset, feSpecularLighting, feTile, feTurbulence. Of these:

- **Convenience combos:** feDropShadow (= blur + offset + flood + composite), feMerge (= composite over), feFlood and feTile (= Generate).
- **Specialised:** the two lighting primitives (bevel, emboss, 3-D sheen). Convolve emboss covers most uses (INFERENCE).
- **The real core** is blur, colour matrix, component transfer, composite/blend, convolve, displacement, morphology, offset, turbulence and image. That is 10, and it maps almost one-to-one onto my list.

Hydra and TouchDesigner add two things SVG lacks: **feedback** and **coordinate warps beyond a displacement map** (pixelate, kaleid, polar). Hence `Warp` with modes and `Feedback`. Glass and background blur need **Backdrop** as an input, not as a new primitive.

### 2.3 Recipes (25+ looks from the primitives)

Notation: `A → B` is a chain; `⊕mode` is Composite; "item" means a style-stack item from §1.3.

| Look | Recipe |
|---|---|
| Drop shadow | item: fill, black, offset, feather — or `SourceAlpha → Morph dilate → Blur → Matrix(tint) → Transform offset ⊕under Source` |
| Inner shadow | item: stroke, clip inside, offset, feather — or `invert alpha → offset → Blur ⊕in SourceAlpha ⊕over` |
| Outer / inner glow | item: stroke, clip outside or inside, feather, ⊕screen |
| Neon | 3 stroke items (wide feathered add, mid, thin white) + Bloom |
| Bloom | `Transfer(bright-pass threshold) → Blur σ1 ⊕add Blur σ2 ⊕add Blur σ3 → ⊕add Source` |
| Film grain | `Generate(white, seed = frame) ⊕soft-light @ 15%` |
| Paper | `Generate(fBm) + Generate(white) → Matrix(warm tint) ⊕multiply` |
| Chromatic aberration / RGB split | `Matrix(R only) → Transform(+dx or scale 1.01)`, same for G and B, `⊕add` |
| Duotone / tritone | `Matrix(luma) → Transfer(gradient map, 2–3 stops)` |
| Gradient map | as above, with N stops |
| Posterize | `Transfer(discrete, n)` |
| Threshold / 1-bit | `Matrix(luma) → Transfer(discrete 2)` |
| Ordered dither | `Matrix(luma) ⊕add Generate(Bayer 8×8, −0.5..0.5) → Transfer(discrete n)` |
| Halftone | `Warp(quantise cell) → luma ⊕difference Generate(dot screen, angle) → Transfer(threshold)` |
| Pixelate / mosaic | `Warp(quantise)` |
| Edge detect / ink lines | `Convolve(Sobel or Laplacian) → Transfer(threshold) → Matrix(invert)` |
| Emboss / sharpen | `Convolve(kernel)` |
| Kaleidoscope | `Warp(polar mirror, n segments)` |
| Liquid / heat haze | `Generate(fBm, time-driven) → Warp(displace, scale)` |
| Glitch | `Generate(stepped value noise, frame) → Warp(displace x)` + RGB split |
| Trails / echo | `Feedback → Transform(scale 1.01, rotate) → Matrix(alpha × 0.92) ⊕under Source` |
| Motion blur | `Blur(directional)`, or Feedback with low decay |
| Vignette | `Generate(radial ramp) ⊕multiply` (or a radial gradient fill item on a frame) |
| Frosted glass / background blur | `Backdrop → Blur ⊕in SourceAlpha` + grain + white fill item at 20% |
| Glass refraction | `SourceAlpha → Blur → (used as map) Warp(displace Backdrop)` + RGB split for dispersion |
| Sticker outline on raster or text | `SourceAlpha → Morph dilate r → Matrix(white) ⊕under Source` |
| CRT / scanlines | `Warp(barrel) → RGB split ⊕multiply Generate(line screen)` + Bloom |
| Riso print | per ink: `Transfer(posterize) → Transform(misregister) → Matrix(ink colour) ⊕multiply` + grain |
| Watercolour bleed | `Warp(displace fBm small) → Blur(1) ⊕multiply paper`; edge darkening = `SourceAlpha ⊕out Morph erode` tinted |
| Tilt-shift / depth blur | `Blur ⊕mask(Generate ramp) Source` |
| Old film | grain + `Generate(vertical scratches)` ⊕screen + Matrix(sepia) + vignette |

Pixi-filters Ascii, Godray, Shockwave and Pixel Sorting do not decompose cleanly. Keep them as optional **raster-only presets** later.

---

## 3. Implementation per renderer and export

### 3.1 The engine choice

- **`ctx.filter` cannot be the base.**
  - On the main-thread Canvas2D: Chrome 52, Firefox 49, Safari 18 but **only behind the "Canvas Filters" preference**.
  - On `OffscreenCanvasRenderingContext2D`, which our settled layer uses: Chrome 69, Firefox 116, **Safari: not supported**.
  - Source: [BCD CanvasRenderingContext2D](https://github.com/mdn/browser-compat-data/blob/main/api/CanvasRenderingContext2D.json), [BCD OffscreenCanvasRenderingContext2D](https://github.com/mdn/browser-compat-data/blob/main/api/OffscreenCanvasRenderingContext2D.json).
  - It also only offers CSS functions plus `url()` to SVG filters. Personal-use scope (memory) makes Safari less critical, but Skia's blur would still differ from the Pixi live layer, causing a visible jump on grab and release.
- **Recommendation (INFERENCE):** write each primitive once as a **WebGL2 GLSL fragment shader**, in a small module with two hosts:
  1. **Live layer:** wrap the GLSL as a Pixi `Filter`. Pixi's own filters are GLSL plus WGSL, see `lib/filters/defaults/noise/noise.frag.js` and `noise.wgsl.js`. Force the WebGL renderer, or also write WGSL.
  2. **Worker (settled layer, PNG, video):** an OffscreenCanvas `webgl2` context that receives the Canvas2D-drawn object as a texture (`texImage2D` from the OffscreenCanvas), runs the chain, and returns an ImageBitmap to composite. Worker WebGL2 works in Chrome and Firefox, and in Safari 17+ (INFERENCE, verify).
- **Pixi-filters** (MIT) can be vendored as **reference shader source**, for example KawaseBlur, Glow, Dot and CRT, rather than used as a black box. Their outputs do not map to SVG.
- **Cache.** Each filtered object is cached as a texture keyed by (style hash, Param values, zoom bucket). Filters re-run only when inputs change. For a Repeat of 5,000 copies, put effects on the **group**, not per copy (Cavalry does this by filtering whole shapes, INFERENCE).

### 3.2 Determinism (preview = PNG = video)

- **Noise.** Seed every Generate from `(document seed, object id, copy id, frame)`, never from `Math.random`. Pixi's NoiseFilter defaults to `Math.random()` (`lib/filters/defaults/noise/NoiseFilter.js:46`), so always pass a seed.
- **Cross-GPU hashing.** Use **integer hashes** (PCG or xxhash on `uint`, WebGL2) rather than `fract(sin(x)*43758)`, which varies across GPUs (INFERENCE, well-known).
- **Units.** All radii (σ, offset, dilate, cell size) are in **document units × render scale**. A 4× PNG then looks like the preview, not 4× sharper-blurred.
- **Bounds.** Grow each object's bounds by the chain's reach (3σ per blur, plus offsets and dilation). Tiled redraws (16 risk table) need this margin on each tile too.
- **Feedback** is order-dependent. Export renders frames 0..N in sequence (WebCodecs is already sequential), and the editor preview restarts from frame 0 when scrubbing back. Alternatively bake a "warm-up" of K frames.
- **Colour.** Composite in premultiplied sRGB everywhere. SVG filters default to `color-interpolation-filters: linearRGB`, so set **`sRGB`** on every exported `<filter>` ([Filter Effects 1](https://www.w3.org/TR/filter-effects-1/#ColorInterpolationFiltersProperty)).

### 3.3 SVG export mapping

| Primitive | SVG | Exact? |
|---|---|---|
| Blur | `feGaussianBlur stdDeviation` | near (browsers use box approximations for large σ, and so will we). Mark as "approx". |
| Colour matrix | `feColorMatrix type="matrix"` | exact |
| Transfer | `feComponentTransfer` table/discrete/gamma; gradient map = luma matrix + per-channel tables | exact |
| Transform | `feOffset` (translate only); scale or rotate → raster | partial |
| Warp | `feDisplacementMap` (displace mode only) | partial |
| Generate | `feTurbulence` is a different noise from ours, so embed our generated texture as `feImage` (data URI PNG) | exact via feImage |
| Morphology | `feMorphology` (rectangular kernel; use a square kernel in our shader too) | exact |
| Convolve | `feConvolveMatrix` | exact |
| Composite | `feBlend` (16 modes), `feComposite` (Porter-Duff, arithmetic = add) | exact |
| Feedback, Backdrop | none (`BackgroundImage` never shipped) | raster |

**Policy.** For each object, if every node is "exact", emit `<filter>` and keep the vectors. Otherwise rasterise *that object with its effects* to `<image>` at export DPI, and keep everything else vector. A "Prefer vectors (approximate filters)" toggle can relax this.

**Style in SVG:**
- conic gradients → `<pattern><image>`;
- variable width and gradient along stroke → already outlined fills;
- `clip`, `feather` and `offset` → `<clipPath>` + `feGaussianBlur` + `feOffset`.

### 3.4 Other exports

- **PNG:** the worker path at export scale.
- **Video (WebCodecs):** the same worker path per frame.
- **HTML page:** bundles the runtime (Canvas2D + GLSL module), so it is identical by construction.

### 3.5 Performance notes (INFERENCE)

- Large σ: downsample to ½ or ¼ before a separable Gaussian, and use the same code in preview and export.
- Bloom uses a mip chain (3–5 levels).
- Displacement and warps are one pass each.
- Convolve 5×5 is cheap.
- Feedback costs one persistent texture per object.
- Chains should be kept per object or per group and fused when adjacent nodes are pointwise (matrix → transfer → composite) into a single pass.

---

## 4. Phase placement (detail)

| Phase | Style | Effects |
|---|---|---|
| **2** | `items[]`; solid, linear and radial paints; several fills and strokes; cap, join, miterLimit; dash (geometry compile); opacity per item and object; 12 blend modes; fill rule (compiled for Pixi) | none |
| **4** | Dash and variable-width as modifiers (they are geometry); Colour-per-copy | – |
| **5** | Every style field is drivable (already true by Params) | Generate's seed and time are drivable |
| **6** | conic and oklab gradients; image and generated paints; `clip`, `feather`, `offset` (shadows, glows, neon with no filter graph); width profile; gradient along stroke; hue and add blends | Primitives 1–9, the GLSL module with its Pixi and worker hosts, SVG exact or raster export, preset looks from §2.3 |
| **later** | mesh-like via generator paint | Feedback, Backdrop (glass, background blur), pixi-filters raster presets, custom-shader node (Cavalry's SkSL equivalent; fits 15 §6 Code) |

**Why Phase 6 for `feather` and `offset`, but Phase 2 for the stack:** the stack shape must exist from the first Document v2 schema, because migrating from `{stroke, fill, width}` later is painful. The raster bits of the stack (feather, offset) need the offscreen-composite path, which is the same machinery the filters need, so they ship together (INFERENCE).
