# Z: Reuse audit for effects, text layout, UI parts, widgets, fonts and images

Applies the user's rule from research 18 ("don't build from scratch if someone has already built it better and it has worked for years") to six topics that 18 left as "our own" or did not cover. It is a report, not app code.

- **Checked on 2026-12-09:**
  - npm registry (first release, latest version and date, licence);
  - npm weekly downloads (`api.npmjs.org/downloads/point/last-week`);
  - package sources unpacked from npm: `pixi.js@8.23.0` in `node_modules`, `pixi-filters@6.1.5`, `@base-ui/react@1.9.0` and `harfbuzzjs@1.6.4`;
  - this repo's `sketch.worker.ts`.
- **Facts carry a source. INFERENCE** marks my own reasoning.

---

## Best pick per topic

| Topic | Pick | Why | Maturity evidence | Reuse | Change vs 18? |
|---|---|---|---|---|---|
| **1. Effect shaders** | **pixi-filters + Pixi core filters, run in both the live layer and the worker.** Write **3 custom shaders** (Morphology; Warp extras; Convolve extras + Lighting as a 4th, later), not 11 | Pixi 8 already runs in a worker in this app (`sketch.worker.ts:686-695`), so the same Filter objects can render preview, PNG and video. Most primitives need no shader at all, because they are textures, sprite transforms or blend modes | pixi-filters: since 2016, v6.1.5 (2025-11-29), 147k/wk, MIT, 37 filters for Pixi v8. Pixi: since 2013 | Dep | **Yes.** It was "our own 11 shaders". |
| 1b. Shader library for the custom ones | **None as a dependency.** Write the 3 from the SVG Filter Effects spec; read pixi-filters source as reference | LYGIA uses the Prosperity licence (non-commercial, 30-day commercial trial), so it is ideas only. glfx has been dead since 2016. postprocessing is for three.js only | LYGIA LICENSE.md read; glfx 0.0.4 (2016) | Idea | No |
| 1c. SVG filter export | **Our own mapping table** (S §3.3), keyed on our primitive Params, not on the Pixi shaders | Nothing converts Pixi filters to `fe*` primitives. The mapping is a data table, not an engine | W3C Filter Effects 1 | Ours (small) | No |
| **2. Text layout** | **Our own greedy line layout, porting troika-three-text's typesetter** on top of harfbuzzjs (shaping, metrics, variable axes) + linebreak (UAX #14) + bidi-js (later, for RTL) | Nothing mature lays out *HarfBuzz output* into paragraphs. Troika does exactly this job (lines, align, letter spacing, line height) for WebGL text and is MIT | troika-three-text: 6.2M/wk, MIT. bidi-js: 83.6M/wk. harfbuzzjs: since 2019, 5.8M/wk, 2026-10. linebreak: since 2014, 33M/wk | Port + Dep | **Yes** (adds the troika port and bidi-js) |
| 2b. Text on path | **Godot `Curve2D` baking (already picked) + SVG `textPath` rules** | Place each glyph at its advance midpoint along the baked curve | Godot since 2014 | Port / Idea | No (new row) |
| **3. UI primitives** | **Base UI (`@base-ui/react`), the user's choice**, styled with our tokens | Menu, Context Menu, Popover, Tooltip, Dialog, Tabs, Select, Slider, NumberField, Toast, Toolbar, Menubar and Combobox, all headless | MIT; v1.9.0 (2026-10-09); 34M/wk; React 17–19 peer | Dep | **Yes** (DESIGN.md §10 says Radix) |
| **4. Number scrub field** | **Base UI `NumberField.ScrubArea`** | Drag to change, with pointer-lock "teleport" (infinite drag, like Figma and Blender), `pixelSensitivity`, small, normal and large steps, wheel scrub, Intl format | As above | Dep | Yes (replaces our 109-line `number-field.tsx` internals) |
| 4. Sliders | **Base UI `Slider`** (multiple thumbs, `thumbCollisionBehavior`) under our `ParamSlider` look | Gives keyboard handling and ARIA for free | As above | Dep | Yes |
| 4. Colour picker | **react-colorful** (keep) | Already picked; 2.8 KB; unstyled enough | Since 2020, 9.0M/wk, v5.9.0 (2026-12-02), MIT | Dep | No |
| 4. Gradient editor | **Write ourselves (small):** Base UI multi-thumb Slider for stops + react-colorful + culori for OKLab | The only React gradient picker (react-best-gradient-color-picker) has its own look, 106k/wk, and no release since 2024-12 | — | Ours (small) | Yes (new) |
| 4. XY pad, angle dial | **Write ourselves (small),** about 100 lines each; maths from Tweakpane's point-2d (MIT) | Base UI has no 2-D control. Tweakpane, leva and lil-gui are whole panels with their own look | Tweakpane: since 2016, 421k/wk, but last release 2024-11 | Ours + Idea | Yes (new) |
| 4. Easing and keyframe curve editor | **Write ourselves** on the timeline's own canvas; bezier-easing (picked) evaluates. UX from Blender's Graph Editor (idea) | Nothing mature is embeddable: bezier-easing-editor has 258/wk, Theatre.js is AGPL | — | Ours + Idea | Yes (new) |
| **5. Fonts** | **Fontsource variable packages** (OFL) as the built-in set, vendored as TTF for HarfBuzz; **Local Font Access API** (Chromium only) for local fonts; **wawoff2** to unpack user WOFF2 | HarfBuzz cannot read WOFF2, so it needs TTF/OTF bytes | @fontsource-variable/inter: 15.7M/wk, OFL. wawoff2: since 2018, 2.4M/wk, MIT, stable since 2022 | Data + Dep | Yes (new) |
| **6. Images** | **`createImageBitmap`** (EXIF orientation is the default) + **pica** for high-quality downscale + **our own sampler** (geo.poisson with an image density, d3-delaunay for Lloyd/stipple) | The platform decodes and orients images. Pica has been the reference JS resizer for 12 years | pica: since 2014, v10.0.3 (2026-08), 2.3M/wk, MIT. d3-delaunay: have | Platform + Dep + Have | Yes (new) |

**Result for 18 §2.6 ("still our own code"):** item 4 shrinks from "the 11 effect shaders" to "3 small shaders (Morphology, Warp extras, Convolve extras), plus Lighting later". New small own-code items:
- the text line layout (a port);
- gradient stop bar, XY pad and angle dial;
- the curve editor.

---

## 1. Effects: can we avoid writing 11 shaders?

### 1.1 Does Pixi v8 run filters in a Web Worker? Yes, and this app already does it

- **The adapter ships with Pixi.** `pixi.js/lib/environment-webworker/WebWorkerAdapter.js` exists in 8.23.0, with `createCanvas: (w,h) => new OffscreenCanvas(w,h)` and `getCanvasRenderingContext2D: () => OffscreenCanvasRenderingContext2D`. The Pixi docs (Environments guide) say `DOMAdapter.set(WebWorkerAdapter)` "must be set before creating any PixiJS objects".
- **The shipped adapter's `createImage: () => new Image()` fails in a worker.** Load textures from `ImageBitmap` instead (`Texture.from(bitmap)`). That is our path anyway.
- **This repo already runs Pixi in the sketch worker.** `src/features/sketch-host/sketch.worker.ts:686-695` sets a custom adapter (OffscreenCanvas plus the worker's 2D context), then calls `Application.init({ canvas: OffscreenCanvas, preference: 'webgl', preserveDrawingBuffer: true, … })`. This is the strongest possible evidence: the hard part is proven in our own code.
- **The worker effect path (INFERENCE, straightforward):**
  1. Draw the settled object with Canvas2D into an OffscreenCanvas.
  2. Turn it into a `Texture.from(offscreen)` sprite in a worker-side Pixi renderer.
  3. Set `sprite.filters = [same filter instances as preview]`.
  4. Call `renderer.render`, then `createImageBitmap(canvas)` and send the bitmap back. The worker already does this copy for Pixi sketches.
- **Things that do not work in a worker:**
  - `HTMLText`: `HTMLTextRenderData.js` calls `document.createElementNS`.
  - pixi-filters `GlitchFilter`: `document.createElement("canvas")` and `Math.random()` in `_randomizeSizes`/`shuffle`/`_randomizeOffsets`. It is the only filter in the 6.1.5 `lib/` that does either.
  - Port Glitch with a seeded RNG and an OffscreenCanvas, or rebuild it from Displacement + RGBSplit, which is the S §2.3 recipe anyway.
- **WebGL context budget (INFERENCE):** each worker that renders effects holds one WebGL context, and browsers cap live contexts at about 16. Run effects only in the settled-layer worker and the export worker, not in every preview spare.

### 1.2 Determinism (preview = PNG = video)

- **Use the same renderer in both hosts.** Force `preference: 'webgl'` in the live layer and the worker (the worker already does). WebGPU and WebGL paths have different shaders (pixi-filters ships `*.frag` and `*.wgsl` twins).
- **Units.**
  - Pixi filter radii are in output pixels. Set `filter.resolution` to the render scale, and scale σ, offsets and thickness by `documentUnits × renderScale` (S §3.2).
  - Kawase and Pixi `BlurFilter` quality is pass-based. Fix `quality` per effect and do not tie it to zoom, or 4× PNG output will not match the preview.
- **Seeds.**
  - Pixi `NoiseFilter` defaults to `Math.random()` (`NoiseFilter.js:46`). Always pass a seed.
  - `CRTFilter` and `OldFilmFilter` take `seed`.
  - `SimplexNoiseFilter` uses offsets (`uOffsetX/Y/Z`) as its seed.
  - Drive all of these from (doc seed, object, copy, frame).
- **Cross-GPU.** CRT, OldFilm, Reflection, TiltShift and ZoomBlur use the `fract(sin(…))` hash (found by grep), which can differ between GPUs. On one machine, preview equals export. Across machines (sharing a file), grain may differ slightly. Under the personal-use scope this is acceptable. If it starts to matter, replace the hash line in a vendored copy.

### 1.3 Coverage: our 10 primitives + Lighting

| # | Primitive | Source | Custom shader? |
|---|---|---|---|
| 1 | Generate | **Seeded CPU texture** from FastNoiseLite/simplex (already picked) uploaded once, plus **TilingSprite** for Bayer, dot and line screens. Animated full-frame noise: Pixi `NoiseFilter` (seeded) and pixi-filters `SimplexNoiseFilter` | No |
| 2 | Blur | Pixi `BlurFilter` (Gaussian, separable), pixi-filters `KawaseBlur`, `MotionBlur` (directional), `ZoomBlur`, `RadialBlur`, `TiltShift` | No |
| 3 | Colour matrix | Pixi core `ColorMatrixFilter` (5×4) | No |
| 4 | Curves / gradient map | pixi-filters **`ColorMapFilter`** (a 3-D LUT texture, `nearest` option). Curves, levels, posterize, threshold, duotone and gradient maps are all baked on the CPU into the LUT. This covers 18's "3-D LUT in Curves" too. `ColorGradientFilter` for simple gradient overlays | No |
| 5 | Transform | Not a shader: move or scale the sprite or RenderTexture. RGB split: pixi-filters `RGBSplitFilter` | No |
| 6 | Warp | Displace: Pixi core `DisplacementFilter`. Pixelate: `PixelateFilter`. Twirl: `TwistFilter`. Bulge: `BulgePinchFilter`. **Missing: polar/kaleidoscope mirror, barrel (CRT bend), quantise to hex cells** | **Yes: 1 shader, "Warp extras", with modes** |
| 7 | Morphology | Nothing exact. `OutlineFilter` samples a circle (angle steps), so it is a round-ish dilate with no erode and does not match `feMorphology`'s square kernel | **Yes: 1 shader** (separable square dilate/erode; two passes) |
| 8 | Convolve | pixi-filters `ConvolutionFilter` (3×3 `matrix`), `EmbossFilter`. **Missing: 5×5, median, Kuwahara** | **Yes: 1 shader, "Convolve extras"** (later; 3×3 covers sharpen, emboss and Sobel first) |
| 9 | Composite | Pixi blend modes: the core set plus `pixi.js/advanced-blend-modes` (Color, ColorBurn, ColorDodge, Darken, Difference, Divide, Exclusion, HardLight, HardMix, Lighten, LinearBurn/Dodge/Light, Luminosity, Negation, Overlay, PinLight, Saturation, SoftLight, Subtract, VividLight; verified in `lib/advanced-blend-modes/`). Masks: sprite masks / `AlphaMask`. Porter-Duff in/out: masks plus `erase`. Arithmetic: rarely needed | No. 18's "our own `hue`" is still a few lines in the BlendModeFilter template |
| 10 | Feedback | Not a shader: ping-pong `RenderTexture`s | No |
| 11 | Lighting | `BevelFilter` and `SimpleLightmapFilter` are not SVG lighting. Ship Bevel first as the "Lighting" look | **Later: 1 shader** (feDiffuse/feSpecular semantics), only if SVG-exact export of lighting is wanted |

- **Ready-made looks (S §2.3):** Bloom/AdvancedBloom, Glow, DropShadow, CRT, OldFilm, Dot (halftone), CrossHatch, Ascii, Godray, Shockwave and Reflection come as presets for free. Each is marked "raster in SVG".
- **Minimal custom shader count:** 2 now (Morphology, Warp extras), plus 1 for Convolve extras and 1 for Lighting later, against 11. Each is about 30–80 lines of GLSL inside a Pixi `Filter`, so it runs in both hosts automatically.
  - Writing WGSL too is optional, because both hosts force WebGL.

### 1.4 Other libraries checked

| Library | Verdict |
|---|---|
| **LYGIA** (npm `lygia`, since 2021, 3k/wk) | LICENSE.md is **Prosperity Public License 3.0.0**: "use and share this software for noncommercial purposes for free and … try … for commercial purposes for thirty days". A paid **Patron** licence covers commercial use. Our repo is public and personal; "hobby projects … without any anticipated commercial application" is allowed, but exported artwork could be sold. Per the rule, non-commercial counts as **ideas only**. Read its Kuwahara, median and SDF dilate code as reference; do not copy it. |
| **glfx.js** (`glfx`, MIT) | One release, 0.0.4 in 2016. WebGL1, no worker support. Dead. |
| **gl-transitions** (MIT, since 2017, v3.7.0 2026-12) | Scene-to-scene transitions, not filters. Licences differ per transition. Useful later for a "transition" track; not effects. |
| **postprocessing** (Zlib, since 2015, 1.8M/wk) | Mature but tied to three.js render targets. Not usable with Pixi. |
| WebGL image-filter libraries (WebGLImageFilter and similar) | Small, single-maintainer projects that do not render through Pixi. pixi-filters is strictly better for us. |
| Shadertoy | Shaders are CC BY-NC-SA by default. Ideas only. |

### 1.5 SVG export

Keep S §3.3 as is. The mapping reads **our** effect Params (σ, matrix, LUT, radius), not the Pixi filter, so it does not care which shader drew the preview.
- The LUT approach means a Curves node maps to `feComponentTransfer type="table"` only when it is per-channel. A true 3-D LUT is raster.
- pixi-filters presets are always raster.

---

## 2. Text layout

**The need:** multi-line text, alignment (left, centre, right, justify later), letter spacing, line height, text on a path and variable-font axes. Shaping is done by harfbuzzjs (picked), and the output is glyph outlines.

**What harfbuzzjs 1.6.4 gives** (read from its `index.d.mts`):
- `shape()` with features;
- `Font.setVariations()`, `Face.getAxisInfos()` (axis sliders), `Font.hExtents()` (ascender, descender, line gap, for line height);
- `glyphToJson`/`glyphToPath`/`drawGlyph` (outlines);
- `getLigatureCarets` (caret inside a ligature);
- `listNames` (family names), `getTableFeatureTags` (to list stylistic sets);
- COLR palettes.

It does **no line breaking, no bidi and no paragraph layout**. That is by design, because HarfBuzz is a shaper.

| Option | Verdict |
|---|---|
| **troika-three-text** (MIT, 6.2M/wk) | Its typesetter (`Typesetter.js`/`FontProcessor`) does what we need: break lines at UAX #14 opportunities, max width, `textAlign` (incl. justify), `letterSpacing`, `lineHeight`, `anchorX/Y`, bidi through bidi-js. It runs in a worker and has been used by react-three-fiber's `<Text>` for years. It shapes with Typr.js, not HarfBuzz, so **port the layout loop** (about 300 lines; keep the MIT notice) and feed it HarfBuzz advances. **Pick.** |
| **linebreak** (picked, MIT, since 2014) | Gives the break opportunities troika's loop consumes. Keep it. |
| **bidi-js** (MIT, 83.6M/wk, troika's own) | Add only when RTL or mixed text is needed. |
| @chenglou/pretext (MIT, 2.7M/wk) | First release 2026-03-27, so under a year old: fails "worked for years". It also measures with the browser's `measureText`, which would disagree with HarfBuzz advances. Watch it; do not use it. |
| canvas-txt (8k/wk) | Wraps `fillText`, so it gives no outlines. No. |
| opentype.js (MIT, since 2013, 5.3M/wk) | Parser with basic kerning and ligatures; weaker shaping than HarfBuzz, no layout. Not needed. |
| fontkit (MIT, since 2014, 31.6M/wk) | Parser plus its own shaper (pdfkit's). A second shaper is redundant. Its layout is single-line. No. |
| Pixi `Text`/`BitmapText`/`HTMLText` | `TextStyle` has `align` (incl. justify), `letterSpacing`, `lineHeight`, `wordWrap`/`breakWords`. But they render a bitmap or bitmap-font quads, not outlines; `HTMLText` needs the DOM; and there is no text on path. Usable only for **UI labels on the canvas**, not for the Text object. |
| tex-linebreak (1.4k/wk) | Unchanged from 18: justified Knuth-Plass later, write it ourselves if needed. |

**Text on path:**
- Lay out a single line.
- Bake the path with the Godot `Curve2D` port (already picked).
- For each glyph, sample the point and tangent at `offset + advance/2`, then rotate the outline.
- Follow SVG `textPath` (`startOffset`, `side`, `method=align`) for semantics.

This is small own code on top of picked parts.

**Letter spacing:** add it per cluster after shaping, never inside a ligature. Turn off `liga` when tracking exceeds a threshold, as CSS does (INFERENCE from CSS Text 3 §8.2).

---

## 3. UI primitives

**Pick: Base UI (`@base-ui/react`), the user's choice.**
- Recorded facts: MIT (`Copyright (c) 2019 Material-UI SAS`); v1.9.0 (2026-10-09); 34M/wk; peer `react ^17 || ^18 || ^19`.
- It has every part the app lacks: Menu, Context Menu, Menubar, Popover, Tooltip, Toast, Combobox/Autocomplete, Toolbar, Drawer, Preview Card and Scroll Area.
- Existing `dialog.tsx` (native `<dialog>`), `tabs.tsx`, `select.tsx` (native) and `toolbar.tsx` can stay or move over one by one.

**Follow-up:** DESIGN.md §10 says "Radix-based" and lists Radix and Tweakpane in "Third-party UI is wrapped". Change both to Base UI.

---

## 4. Editor widgets: Base UI first, then the gaps

| Widget | Base UI has it? | Pick |
|---|---|---|
| Scrubbable number (drag on the label) | **Yes:** `NumberField.ScrubArea` + `ScrubAreaCursor`, with `direction`, `pixelSensitivity` (default 2), `teleportDistance` (pointer wraps back, so drags are infinite as in Blender). Root has `smallStep`/`step`/`largeStep` (Alt/Shift), `allowWheelScrub`, `snapOnStep`, `format`, `onValueCommitted` (one undo entry per drag) | **Base UI.** Rebuild `number-field.tsx` on it. Check 1:1 feel against DESIGN §6.5: `pixelSensitivity` 1 and step 1 or 0.1 |
| Slider / ParamSlider | **Yes:** `Slider`, with array values for several thumbs, `thumbCollisionBehavior` and `onValueCommitted` | **Base UI** under the ParamSlider look |
| Colour picker | No | **react-colorful** (keep) |
| Gradient editor | Partly: multi-thumb Slider for stop positions | **Write ourselves (small):** Slider for stops; add or remove a stop by clicking or dragging off; Popover + react-colorful per stop; culori for the OKLab preview strip |
| Vector XY pad | No | **Write ourselves (about 100 lines):** pointer capture, Shift to snap to an axis, arrow keys; two Base UI NumberFields beside it. Tweakpane `plugin-essentials`/point-2d (MIT) as reference |
| Angle dial | No | **Write ourselves (about 80 lines):** atan2 plus Shift for 15° snaps, with a NumberField |
| Easing curve (4-point cubic-bezier) | No | **Write ourselves:** two handles on an SVG square; bezier-easing evaluates it (CSS-identical) |
| Keyframe graph editor | No | **Write ourselves** inside the existing timeline. Blender Graph Editor UX is the idea; Theatre.js is AGPL, so ideas only |
| Whole panel kits (Tweakpane, lil-gui, leva) | — | **Not used.** Tweakpane (2016, 421k/wk, last release 2024-11), lil-gui (2019, 520k/wk) and leva (2021, 1.3M/wk, pmndrs, last 2025-10) are each a complete panel with its own look. That breaks the design system (monochrome, Inter, zero radius) and duplicates Params → UI, which our inspector already does. Leva is also stitches-styled |

---

## 5. Fonts

- **Built-in set: Fontsource.**
  - Each family is an npm package; `@fontsource-variable/*` packages hold variable fonts, all OFL-1.1.
  - Evidence: `@fontsource-variable/inter` has 15.7M/wk (since 2023); `@fontsource/inter` has 9.0M/wk (since 2020).
  - **Catch:** Fontsource ships WOFF2/WOFF, and **HarfBuzz reads only TTF/OTF bytes.** Two options:
    - (a) `scripts/vendor.mjs` fetches the TTF variable files for about 8–12 families from the Google Fonts GitHub repo (OFL; the Fontsource API also gives TTF URLs); or
    - (b) decompress the WOFF2 at load with **wawoff2** (MIT, since 2018, 2.4M/wk; Google's woff2 decoder in wasm; stable, last release 2022).
  - Pick (a) for the built-in set (no wasm at start-up) and (b) for user-dropped WOFF2 files.
  - Inter is already in `design-system/fonts/` as WOFF2; its release also ships a TTF.
  - Keep each font's `OFL.txt` next to it.
- **Local fonts: Local Font Access API** (`window.queryLocalFonts()` → `FontData.blob()` → raw SFNT bytes straight into harfbuzzjs).
  - Chromium only (Chrome/Edge 103+), behind a permission prompt; Firefox and Safari do not ship it.
  - Fallback: drag and drop or file-pick a font file.
  - That is enough for personal use.
- **Variable axes:** `Face.getAxisInfos()` lists them (tag, min, default, max). Each becomes a Param slider, and `Font.setVariations` applies them.
- **Browser rendering of the same font** (Pixi UI labels, Canvas2D previews): register it with `new FontFace(name, bytes)` in both the window and the worker (`self.fonts`). Pixi's adapter already reads `getFontFaceSet`.

---

## 6. Image handling

| Step | Pick | Evidence |
|---|---|---|
| Decode | `createImageBitmap(blob)` in the worker | Web platform; already used in `sketch.worker.ts` |
| EXIF orientation | **Platform default:** `createImageBitmap`'s `imageOrientation` defaults to `"from-image"` (HTML spec; Chrome, Firefox and Safari apply EXIF rotation by default, as CSS `image-orientation: from-image` does). Add a test with a rotated JPEG (verify). Only if that fails: **exifr** (MIT, 3.3M/wk, but last release 2021) | — |
| Resize / downscale for proxies and huge images | **pica** (Lanczos/MKS, uses workers and wasm, OffscreenCanvas-aware). `createImageBitmap(..., {resizeQuality:'high'})` is the free fallback | Since 2014, v10.0.3 (2026-08-15), 2.3M/wk, MIT |
| Image → points (stipple, scatter by brightness) | **Have + small:** read luminance with `getImageData`, then feed it as the density function into our existing `geo.poisson`. Weighted Voronoi stippling (Secord 2002) = a few Lloyd iterations with **d3-delaunay** (installed), with centroids weighted by darkness | d3-delaunay since 2018. Algorithm published 2002 |
| Image → vector (later) | vtracer wasm (already in 18) | — |

---

## 7. Changes to make in research 18 (summary)

1. §2.3 "Effect blocks": change from "our 10 + Lighting, our own" to **"pixi-filters + Pixi core in both hosts; own shaders: Morphology, Warp extras (+ Convolve extras, Lighting later)"**. Also move "Extra raster looks" into the same row.
2. §2.6 item 4: "the 11 effect shaders" becomes "2–4 small shaders".
3. Add rows:
   - troika typesetter port + bidi-js (text);
   - Base UI (UI primitives, the user's choice);
   - gradient, XY and angle widgets (own, small);
   - curve editor (own);
   - Fontsource TTF + Local Font Access + wawoff2;
   - pica;
   - image stipple (have + small).
4. §3 dependency list:
   - **add** @base-ui/react, wawoff2, pica, bidi-js (later);
   - pixi-filters is already listed.
5. DESIGN.md §10: Radix becomes Base UI; drop Tweakpane from the wrapped-libraries list.
6. Exclude or re-seed pixi-filters `GlitchFilter` (it uses the DOM and `Math.random`).
