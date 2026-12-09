# T. SVG import and paste into editable shapes (Dec 2026)

Scope: how SVG files and vector clipboard content from other apps become editable shapes in our model (16 §2.1: Path with stable point ids and relative handles; live rect/ellipse/star; transform kept apart from geometry). It covers the rules for mapping into the Style model now being designed, export round-trip, and a short look at PDF/AI and Lottie.

**Method.** I read local clones under `scratchpad/repos/` (written `repos/` below): tldraw (HEAD 2026-12-09), excalidraw (2026-12-08), penpot (2026-12-07, read with `git show HEAD:` because the checkout is sparse), graphite (2026-12-07), and the `paper@1.0.0-rc.1` tarball in `scratchpad/npmdl/paper`. Versions and licences come from `registry.npmjs.org/<pkg>/latest`, and gzip sizes from the bundlephobia API (both fetched 2026-12-09). Anything that is my judgement rather than a sourced fact is marked **INFERENCE**.

---

## Summary

### Recommended minimal pipeline (v1)

```
clipboard / file
  → detect: image/svg+xml blob | text that matches /^\s*(<\?xml…\?>)?(<!--…-->)*\s*<svg[\s>]/i | our own "web application/x-gac+json"
  → sanitize (DOMParser 'image/svg+xml'; drop <script>, on* attributes, <foreignObject>, external href)
  → PRE-PASS on the XML DOM: expand <use>/<symbol> into real clones; resolve gradient href chains
  → MOUNT in a hidden, sized, off-screen <svg> inside a closed shadow root (so CSS <style> applies and units resolve)
  → WALK: per element read getComputedStyle() + getCTM() relative to the root + SVGAnimatedLength.baseVal.value
  → GEOMETRY: rect/ellipse/circle → live primitives (when the CTM is a similarity); everything else → svgpath(d).abs().unarc().unshort() → our Path
  → STYLE: computed fill/stroke/opacity/blend → our Style; url(#grad) → our gradient (bake gradientTransform + units)
  → STRUCTURE: <g> → group (name from inkscape:label → id → tag); clipPath → vector clip; mask → layer mask (raster); filter/pattern/foreignObject → image fallback
  → unmount, commit as ONE undo step
```

That is our own walker (~600–900 lines, **INFERENCE**) plus one small library. The browser is the normaliser: it already implements CSS cascade, inheritance, `currentColor`, units, `%`, and viewBox/preserveAspectRatio inside `getCTM()`. We don't need SVGO or usvg for v1.

### Libraries

| Use | Library | Version · size (min / gz) · licence | Verdict |
|---|---|---|---|
| Path `d` parsing, arcs → cubics, shorthand expansion, matrix | **svgpath** | 2.7.1 · 13.1 KB / 4.8 KB · MIT | **Use (v1).** |
| Path `d` parse/format already in our kernel | Paper `paper/boolean` `parseSVGPath` / `formatSVGPath` (`npmdl/paper/package/dist/types/boolean/index.d.ts:5`) | 1.0.0-rc.1 · MIT | Use for export formatting. svgpath stays for arcs and matrices. |
| Reference/oracle importer | Paper `paper/svg` `importSVG` (`dist/esm/svg/svgImport.js`, 47 KB unminified, needs `paper/core`) | rc.1 · MIT | Don't ship it. Use it in tests to compare bounds and areas, and read it for edge cases. |
| Normaliser | SVGO | 4.1.0 · 626 KB / 193 KB · MIT | **No.** Too big for what the DOM already does. At most an optional, lazy-loaded "Clean up SVG" command later. |
| XML → JSON | svgson 5.3.1 (3.7 KB gz, MIT), svg-parser 2.1.0 (1.6 KB gz, MIT) | — | Not needed: DOMParser is better and free. |
| Path parser only | svg-path-parser 1.1.0 (MIT) | — | Not needed: svgpath covers it. |
| Full renderer-importers | canvg 4.0.3 (99.7 KB gz, MIT), fabric 7.4.0 `loadSVGFromString` (91.9 KB gz, MIT) | — | No. They target their own object models. |
| usvg tree | `@resvg/resvg-wasm` 2.6.2 (**MPL-2.0**, 2.5 MB unpacked) | — | No. The wasm build exposes rendering plus bbox helpers, not the usvg node tree (**INFERENCE** from its public API: `render`, `getBBox`, `innerBBox`, `imagesToResolve`). Graphite uses usvg natively in Rust. |
| PDF/AI (later) | pdfjs-dist 6.5.438 | 444 KB / 133 KB gz (+ worker) · Apache-2.0 | Phase 9+, lazy-loaded. |
| Lottie (later) | No runtime needed. Parse the JSON ourselves against `repos/lottie-spec`. lottie-web 5.13.0 is MIT and 76.8 KB gz. | — | Stretch: shapes only. |

### v1 versus later

- **v1 (Phase 3, next to the pen):**
  - Inputs: paste of SVG text and `image/svg+xml`, plus file open and drop of `.svg`.
  - Elements: path, rect, circle, ellipse, line, polyline, polygon, g, svg (nested), use/symbol (expanded).
  - Clipping: clipPath as a vector clip.
  - Paint: solid fills and strokes, linear and radial gradients (baked to user space), opacity, fill-opacity, stroke-opacity, fill-rule, all stroke properties including dashes, mix-blend-mode, display/visibility.
  - Text: converted to outlines (via the harfbuzz path we already plan) or kept as an image fallback.
  - Embedded `<image>`: becomes an image layer.
  - Paste of our own shapes via a web custom format.
- **Later:**
  - mask → layer mask (needs the Style/effects phase).
  - Filters mapped to our effects (blur, drop shadow) in Phase 6.
  - Patterns as fills.
  - Editable text.
  - PDF/AI import.
  - Lottie shapes and keyframes.
  - Figma's private clipboard (no).

---

## 1. What is on the clipboard, and how other editors paste

### 1.1 Source apps

| Source | What a web page can read on paste | Notes |
|---|---|---|
| **Figma** (normal copy) | `text/html` containing `<span data-metadata="<!--(figmeta)…(/figmeta)-->">` and `<span data-buffer="<!--(figma)…(/figma)-->">`. The second holds base64 "fig-kiwi" binary. There is no SVG. | ([Simon Willison 2024](https://simonwillison.net/2024/Sep/19/the-webs-clipboard/), [Grida docs](https://grida.co/docs/editor/features/copy-paste-figma)). Grida decodes it or fetches nodes via the REST API. That is undocumented and fragile. **Skip:** tell the user to use *Copy as → Copy as SVG*, which places SVG markup as `text/plain`. |
| **Illustrator** | When *Preferences → Clipboard Handling → Include SVG Code* is on, SVG markup arrives as `text/plain`. Native PDF/AICB flavours are invisible to web pages. | A [gist reads `clipboardData.getData('text/plain')`](https://gist.github.com/eeropic/ffc0f06ad2dd10cad6b66481eb47e153). [Adobe community threads](https://community.adobe.com/t5/illustrator-discussions/copy-and-paste-as-svg/m-p/15514141) report regressions in 2025–26 where the SVG is missing or broken. Treat it as best effort. |
| **Inkscape** | Writes `image/svg+xml` (plus `image/x-inkscape-svg` and PNG). Chromium's async `clipboard.read()` exposes `image/svg+xml`; on Windows and macOS the text often also arrives as `text/plain`. | **INFERENCE** for the exact flavour list. Penpot's reader accepts both forms (below). |
| **Penpot** | `application/transit+json` (internal) plus `text/html`/`text/plain`. *Copy as SVG* gives SVG text. | `penpot: frontend/src/app/util/clipboard.js:12-24` |
| **Excalidraw** | `application/vnd.excalidraw.clipboard+json` and JSON text. No SVG unless the user picks "Copy to clipboard as SVG". | `excalidraw: packages/common/src/constants.ts:465` |
| **tldraw** | `<div data-tldraw>{json}</div>` as `text/html` and text, plus `web image/png+tldraw` for images. | `tldraw: packages/tldraw/src/lib/ui/hooks/useClipboardEvents.ts:51-58,539-586` |
| **Browsers** ("Copy image" on an `<img src=x.svg>`) | Usually only `image/png` (rasterised) plus `text/html` `<img src>`. A selected inline `<svg>` gives `text/html`. | **INFERENCE.** For the `<img src="…svg">` case, fetch the URL (CORS permitting) and import the SVG. |

### 1.2 Async Clipboard API in 2026

- **Always supported:** `text/plain`, `text/html` and `image/png`.
- **`image/svg+xml`** is "may be supported". Detect it with `ClipboardItem.supports('image/svg+xml')`, which has been Baseline since March 2025 ([web.dev](https://web.dev/blog/baseline-clipboard-item-supports), [MDN](https://developer.mozilla.org/en-US/docs/Web/API/ClipboardItem/supports_static)).
  - **Chromium** (an Edge-team implementation) reads and writes SVG, and on read the fragment parser sanitizes it, for example removing `onclick` ([Chrome blog](https://developer.chrome.com/blog/svg-support-for-async-clipboard-api)).
  - **Firefox** rejects `image/svg+xml` in `clipboard.write` ("Type 'image/svg+xml' not supported for write"). Penpot guards against this with `ClipboardItem.supports` and falls back to text (`penpot: frontend/src/app/util/clipboard.cljs:146-160`, issue #10596).
  - **Safari:** I found no source for SVG support. Assume no and feature-detect.
- **Web custom formats** (`"web application/x-…"`) are Chromium-only.
  - tldraw documents a **Chrome 147 regression**: custom-format blobs come back as 0 bytes when `clipboard.read()` runs inside a paste event. Their workaround skips empty blobs and falls through (`useClipboardEvents.ts:295-305`, crbug 505045934).
- **Rules for us:**
  - Read on the `paste` event via `event.clipboardData` first (sync, works everywhere). Use `navigator.clipboard.read()` only for a menu "Paste".
  - Always also write SVG as `text/plain` (and our JSON in `text/html`, as tldraw does).
  - Cap parse size; Penpot uses 16 MB (`clipboard.js:9`).

### 1.3 How the four editors import (read in code)

- **tldraw** (licence "SEE LICENSE IN LICENSE.md", not OSS-reusable, ideas only):
  - Text matching `/^<svg/` becomes `svg-text` (`useClipboardEvents.ts:135-137,185-192`).
  - `defaultHandleExternalSvgTextContent` sanitizes with a DOMPurify-derived allowlist (`utils/svg/sanitizeSvg.ts`, MIT-attributed), measures `width`/`height` or `getBoundingClientRect`, and creates an **image asset**: no editable shapes (`defaultExternalContentHandlers.ts:364-403`).
  - File priority: `web image/png+tldraw` > png > jpeg > webp > svg (`useClipboardEvents.ts:53-59`).
- **Excalidraw** (MIT): SVG becomes an **image element** after `normalizeSVG` (`packages/excalidraw/components/App.tsx:10341-10350`). There is no vector import.
- **Penpot** (MPL-2.0; ideas fine, copy code only file-for-file under MPL) **does produce editable shapes**:
  - It parses on the backend (SAX, `backend/src/app/media/svg.clj`).
  - It dispatches by tag (`common/src/app/common/files/shapes_builder.cljc:733-746`):
    - g/a/svg → group;
    - rect → rect;
    - circle/ellipse → circle;
    - path/polyline/polygon/line → path;
    - image → image rect;
    - **anything else → `svg-raw`**, which keeps the original markup and its referenced `svg-defs`.
  - `<use>` is rewritten to a `<g>` with a translate plus a deep-merged clone of the def (`:713-731`).
  - Gradient `href` chains are merged, with gradientTransforms concatenated (`:114-195`).
  - It inherits presentation attributes from parent tags (`csvg/inherit-attributes`).
  - It moves `fill`, `stroke`, `opacity` and `mix-blend-mode` into native fields and leaves the rest in `:svg-attrs` (`:534-660`).
  - Names use **`inkscape:label` → `sodipodi:label` → `id` → `svg-<tag>`** (`:683-697`).
  - Its arc converter is a port of svgpath's `a2c.js`, MIT (`common/src/app/common/svg/path/arc_to_bezier.js:1-16`). That is one more vote for svgpath.
- **Graphite** (`MIT OR Apache-2.0`, `Cargo.toml:78`):
  - It uses **usvg 0.49** to normalise everything (`node-graph/libraries/svg-convert/src/lib.rs:1-28`).
  - It then maps groups (transform, opacity, blend), paths (fill and stroke paint, paint-order, even-odd), images, clip (`clip.rs`: clip shapes with fill opacity 0 plus a `CLIPPING_MASK` attribute on the content), mask, filter → effects, gradient and pattern.
  - Text is **flattened to paths** (`text.flattened()`, `lib.rs:39`).
  - Its header says: "best effort: what has no counterpart is left out".
  - On ingest it **prefers SVG over raster** when both are on the clipboard (`editor/src/messages/portfolio/ingest/ingest_message_handler.rs:327-334`).

**Takeaway.** Penpot's structure (native where possible, raw fallback otherwise) plus Graphite's "normalise first, then map" is the right shape. In a browser, the "normalise" step is the live DOM rather than usvg.

---

## 2. Parsing SVG into editable geometry

### 2.1 The hard parts, and who solves them

| Problem | Browser DOM gives it for free? | Our handling |
|---|---|---|
| Nested transforms | Yes: `el.getCTM()` composes ancestors, viewBox and preserveAspectRatio up to the nearest `<svg>` viewport. Use `getScreenCTM()` relative to the root's, or chain nested `<svg>`s. | Put the composed matrix into our layer **transform** (keep it, don't bake it) when it is a similarity, so position, rotation and scale remain editable. Bake skew or non-uniform scale into points (**INFERENCE**: it matches §2.1 "stroke width never scales by accident"; set `vector-effect` aside). |
| viewBox / preserveAspectRatio / units (mm, em, %) | Yes: `rect.width.baseVal.value`, `circle.r.baseVal.value` and others are resolved to user units once mounted in a sized root. | Size the root from width/height/viewBox. Import at 1 user unit = 1 px, or fit to view. |
| `<use>` / `<symbol>` / `<defs>` | Partly: computed style of a referenced element doesn't reflect the `<use>` instance (shadow tree). | **Pre-pass:** replace each `<use>` with `<g transform="… translate(x,y)">` holding a deep clone of the target (symbol → its viewBox mapped onto the use's width/height). Recurse with a cycle guard and a depth limit. This is the same as Penpot. Later, map repeated uses to our "instances" if we get them. |
| CSS `<style>`, classes, inherited presentation attributes, `currentColor`, `inherit` | Yes: `getComputedStyle(el)` once the SVG is mounted in a document. Paper's importer does the same (`dom/domElement.js:19`, `svgImport.js:758-775`). | Mount in an `attachShadow({mode:'closed'})` host so the SVG's CSS can't leak into the app, and app CSS doesn't reach it. |
| Arcs → cubics, H/V/S/T/Q shorthands | No: `SVGPathElement.getPathData()` is not shipped in Chrome. | `svgpath(d).abs().unarc().unshort()`, then iterate. Q stays quadratic; convert to cubic for our model (exact). |
| Basic shapes | — | rect (with rx/ry) → live Rect `{w,h,cornerRadius}`. Unequal rx≠ry → Path. circle/ellipse → live Ellipse. line/polyline/polygon → Path (open/closed). Only stay live if the CTM has no skew. |
| Groups, nested `<svg>`, `<a>`, `<switch>` | — | Group. `<switch>`: take the first child that passes `requiredFeatures` (rare in the wild, **INFERENCE**). |
| clipPath (`clipPathUnits`, its own transform, nested clips, `clip-rule`) | — | Vector clip: a group's clip path, same approach as Graphite `clip.rs`. If we have no clip node yet, **intersect** with Paper boolean (destructive, last resort). |
| mask | — | v1: rasterise the mask content into our layer mask (red×alpha matches SVG `mask-type: luminance` roughly; `alpha` exact). Paper approximates masks as clips and warns (`svgImport.js:137-139`). |
| Gradients (`gradientUnits`, `gradientTransform`, `spreadMethod`, `href` chains, `fx/fy/fr`) | No: computed `fill` is `url("#id")`. | Resolve the href chain (Penpot `:114-195`). For `objectBoundingBox`, multiply by the shape's bbox matrix. Store the gradient as start/end/stops plus a gradient matrix in **shape-local** coordinates, so it moves with the shape. `pad` only in v1; `reflect`/`repeat` later. |
| Patterns | — | Later: Style "pattern fill" or image fallback. |
| Filters | — | v1: drop and warn, or render that subtree to an image. Phase 6: feGaussianBlur → blur, feDropShadow (and the classic offset+blur+merge chain) → shadow, as Graphite `filter.rs` and Paper's flood/blur/offset detection do (`svgImport.js:572-581`). |
| Text | — | Default: outline it (Graphite does). Option "keep as image". Editable text comes later, when our Text tool exists. |
| Stroke properties | Yes: computed `stroke-width` (resolved px), linecap, linejoin, miterlimit, dasharray, dashoffset, paint-order. | Map 1:1. If the CTM was baked with non-uniform scale, the stroke width becomes approximate; warn. |
| fill-rule, opacity, fill-opacity, stroke-opacity, mix-blend-mode, isolation | Yes (computed). | Map 1:1 to Style and layer. |
| `display:none` / `visibility:hidden` | Yes | Skip `display:none` (but not inside `<defs>`); import `visibility:hidden` as hidden. |
| `<image>` | — | Image layer. Use `href` data URIs directly; external URLs need a fetch (CORS) or are dropped. |
| `<foreignObject>`, `<script>`, animation (`<animate>`) | — | Strip during sanitize. SMIL animation is out of scope. |

### 2.2 Library comparison (short)

- **svgpath** (fontello, MIT): chainable `abs/rel/unarc/unshort/matrix/translate/scale/rotate/skew/round/iterate`, 4.8 KB gz. It is Penpot's arc source. **Pick.**
- **svg-path-commander** 2.4.3 (MIT): more features (bbox, length, reverse) but heavier, and we already have bezier-js and Paper.
- **Paper `importSVG`** (MIT):
  - It is the most complete JS importer: CSS via `getComputedStyle`, use/symbol, viewBox, gradients with units, clip, mask→clip, pattern, image, text with tspans, drop-shadow filter detection.
  - But it builds Paper `Item`s and requires `paper/core`. Converting Items → our model is another full mapper.
  - Use it as the **test oracle** (compare area and bounds per path), not at runtime.
- **SVGO 4** (MIT): `inlineStyles`, `convertShapeToPath`, `convertTransform` and `convertPathData` are excellent but cost 193 KB gz. Its default preset also *removes* ids/labels we want for names, and converts shapes we want live. Not for v1.
- **usvg/resvg**: the best normaliser (Graphite relies on it). But in JS we only get MPL-2.0 wasm renderers, not the tree, and porting usvg is out of scope.
- **canvg, fabric**: render or import into their own canvases. No.
- **svgson / svg-parser**: XML → JSON with no cascade. Worse than DOMParser.

### 2.3 What to bake versus keep live (INFERENCE, consistent with 16 §2.1)

- **Keep live:**
  - transforms that are similarities (translate, rotate, uniform scale; also flips) → layer transform;
  - rect/ellipse → live primitives;
  - group hierarchy;
  - opacity and blend on groups;
  - gradient as a Style entry.
- **Bake:**
  - skew and non-uniform scale into points (a rect then becomes a Path);
  - `<use>` clones;
  - gradient `objectBoundingBox` → explicit local coordinates;
  - `%`/em/mm → px;
  - `currentColor` → colour.
- **Point modes on import:**
  - A shared tangent between in and out handles (collinear within ε) → `smooth`; also equal length → `symmetric`.
  - Otherwise `corner`.
  - Never `auto`, because it would move points.
  - Assign fresh stable ids.

---

## 3. Mapping into our model

### 3.1 Style

| SVG (computed) | Our Style (being designed) |
|---|---|
| `fill` colour + `fill-opacity` | one fill entry `{type:'solid', color, opacity}` |
| `fill: url(#lin/rad)` | `{type:'linear'/'radial', stops, matrix}`; stop-opacity × fill-opacity |
| `fill: none` | no fill entry |
| `stroke*` | one stroke entry `{paint, width, cap, join, miter, dash[], dashOffset}` |
| `paint-order: stroke` | stroke entry ordered below fill (Graphite `lib.rs:72-76`) |
| `fill-rule` / `clip-rule` | `Path.fillRule` (already in §2.1) |
| `opacity` | layer opacity |
| `mix-blend-mode` | layer blend mode (Penpot validates it against a whitelist, `shapes_builder.cljc:55`) |
| `filter` | effects list (Phase 6), else image fallback |
| `vector-effect: non-scaling-stroke` | flag on the stroke (it matches our "stroke never scales by accident" rule) |

SVG gives only **one fill and one stroke per element**. Illustrator and Figma export multiple fills as stacked duplicate `<path>`s with the same `d`. **INFERENCE (optional nicety):** collapse consecutive siblings that have an identical `d` and transform into one shape with multiple fills and strokes. That round-trips our own export (§4) too.

### 3.2 Masks and clips

- `clipPath` → vector clip on the group (preferred: non-destructive). If the clip node isn't built yet, use a Paper boolean intersect per child, flagged "clipped (baked)".
- `mask` → our layer mask (red×alpha raster). Luminance masks match after converting to luminance. Masks with gradients render exactly at document resolution only.
- Image fallback triggers: filter chains we don't map, `<pattern>` (v1), `<foreignObject>`, unsupported masks.
  - Render the subtree with the browser: serialise it to a Blob, then `createImageBitmap`, at 2× the document scale.
  - Keep the original SVG fragment on the layer (`sourceSvg`), the way Penpot keeps `svg-raw`, so a later version can re-import it properly.

### 3.3 Groups and names

- Name order: `inkscape:label` → `sodipodi:label` → `data-name` (Illustrator puts layer names there when ids would be invalid, **INFERENCE**) → `id` (de-slugify Figma's `id="Layer_1"`-style names: Figma export writes layer names into `id`, which is lossy) → `<title>` child → tag name.
- Drop the single root wrapper group when it adds nothing.
- Inkscape layers (`inkscape:groupmode="layer"`) become top-level groups.

### 3.4 Huge imports (10k paths)

- **Walk in batches**, with a `scheduler.yield()` or `setTimeout` slice every ~500 elements and a progress toast. `getComputedStyle` is the cost centre:
  - read only the properties we need;
  - cache by `(parent computed key, class, style attr)` signature (**INFERENCE**).
- **Geometry conversion** (svgpath + point-mode inference) can run in our geometry worker. The DOM walk must stay on the main thread, but it only ships raw `d` strings, matrices and style records.
- **Create all layers in one transaction** (one undo step), insert into rbush with a bulk `load()`, and defer the thumbnail render.
- **Above N paths** (for example 2,000), offer "Import as one compound path per colour" or "as a single frozen group" (flatbush, as for generated output, research O).
- **Guard rails:** 16 MB parse cap (Penpot), `<use>` expansion budget (anti "billion laughs"), and a max nesting depth.

---

## 4. Export round-trip

Goal: `import(export(doc))` ≡ doc. Conventions (**INFERENCE**, informed by Penpot's raw attrs and Inkscape's namespaced metadata):

1. **Namespace our metadata:** `xmlns:gac="https://…/ns"` and `gac:*` attributes (or `data-gac-*`, which SVGO and browsers keep more reliably).
   - Live primitives: `<rect … data-gac-kind="rect" data-gac-radius="8">`, and stars/polygons `<path d="…" data-gac-kind="star" data-gac-params='{"points":5,"inner":0.4,"outer":1}'>`. The `d` is always present, so other apps still render.
   - Point modes and ids: `data-gac-points="id:mode,…"` aligned to path segments, so stable ids survive.
   - Layer names: `inkscape:label` (Inkscape and Penpot read it) **and** `id` (sanitised).
   - Generators and nodes: one `<metadata>` block with the document JSON (as Excalidraw embeds scene data in SVG export). On import, if present and valid, **prefer it entirely** over walking the SVG.
2. **Export transforms as `transform=`** on each element (don't bake), so they come back as live transforms.
3. **Gradients** with `gradientUnits="userSpaceOnUse"` plus an explicit `gradientTransform`, so there is no bbox ambiguity.
4. **Multiple fills/strokes** become stacked siblings that share `data-gac-shape="<id>"`, then regroup on import.
5. **Test:** a golden corpus that is exported, re-imported, and deep-equal compared (geometry within 1e-6).

---

## 5. Stretch: PDF/AI and Lottie

- **PDF / AI.**
  - Modern `.ai` files saved with "Create PDF Compatible File" (the default) are PDFs, so one importer covers both.
  - **pdf.js** (pdfjs-dist 6.5.438, Apache-2.0, ~133 KB gz plus a worker): `page.getOperatorList()` yields path construction (`constructPath`), `fill`/`stroke`/`eoFill`, `setFillRGBColor`, `transform`, `save`/`restore` and clip ops. From those we can rebuild paths with the CTM.
  - Shading and patterns, Type3 or embedded fonts, and CMYK need extra work (**INFERENCE**: about 400–600 lines for paths, solid colours and clips).
  - Also note pdf.js's own `SVGGraphics` back end was removed years ago, so you can't just ask pdf.js for an SVG (**INFERENCE**: removed in pdf.js 4).
  - **EPS** needs a PostScript interpreter (Ghostscript is AGPL), so no.
  - **Verdict:** worth it later for logo work (Phase 9+), lazy-loaded.
- **Lottie.**
  - The format is JSON: shape layers (`sh` paths with `i`/`o` tangents relative to vertices, which match our relative handles exactly), `rc`/`el`/`sr` primitives (which match our live rect/ellipse/star), `fl`/`st`/`gf` paints, `tr` transforms, and keyframes with bezier easing.
  - The spec is local (`repos/lottie-spec`). We need no runtime to import shapes plus keyframes into our tracks.
  - Expressions, mattes, precomps and text are hard.
  - **Verdict:** a cheap, high-value stretch once Phase 5 path keyframes exist. Import static shapes first.

---

## 6. Test corpus

- **resvg test suite** (`linebender/resvg` `crates/resvg/tests`): about 1,600 small SVGs, each with a reference PNG. resvg relicensed to **Apache-2.0 OR MIT** (**INFERENCE**: verify the LICENSE at the commit you vendor). It is organised by feature (structure/style, painting/marker, masking, …), which is ideal for picking v1 cases.
  - Note that `@resvg/resvg-js`/`-wasm` (the JS wrappers) are still **MPL-2.0** (npm).
- **W3C SVG 1.1 Second Edition test suite:** dual-licensed under the W3C Test Suite Licence and the 3-clause BSD licence (**INFERENCE**: check the W3C page). Use the `struct-use-*`, `coords-*`, `pservers-grad-*`, `masking-*` and `styling-css-*` subsets.
- **Real exports** (ours to make, so no licence issue): a Figma "Copy as SVG" (ids as names, stacked fills, masks as `<mask>` with luminance), Illustrator SVG (class-based `<style>` with `.st0`, `data-name`, `enable-background`), an Inkscape plain and an Inkscape SVG (labels, layers, sodipodi), a Penpot export, an Excalidraw export (embedded scene metadata, rough.js paths), and a 10k-path stress file (a plotter export from our own generators).
- **Oracle:** render the original with the browser to a PNG, render our imported document to a PNG, and pixel-diff with a tolerance. Also compare against Paper `importSVG` bounds.
