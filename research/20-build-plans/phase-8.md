# Phase 8 — Text and particles

**Goal (19 §4 Phase 8).** Type as shapes, and particle systems.

**You can then:** type FLOW, send particles off the letters, change it to FLUX, and watch everything re-form.

**Done when (19):**
- typing feels like a normal text box;
- particles scrub and export exactly.

**Sources:**
- 16 §3.6 (Text tool);
- O §3 (text to outlines);
- Z §2 (layout: troika port, letter spacing, text on path), Z §5 (fonts);
- U §6 (line breaking, 5 type-on-path modes, curvature-corrected spacing);
- W §1, §2.1, §3.3–3.4, §4 (Godot particle model, CPU twin, shader key cache);
- P4 (GPU sims, determinism measured);
- AD "Default screen by phase" row 8;
- AA (harfbuzzjs, linebreak; wawoff2 per 19).

**Names** follow [CONSISTENCY §1](CONSISTENCY.md). This phase adds two object kinds to `ObjectKind` in `src/features/document/types.ts`:
- `TextObject {kind: 'text'}` (8.4);
- `ParticlesObject {kind: 'particles'}` (8.10). The layers panel labels it "Particles", and it is listed in the Add → Generators menu.

**Uses from earlier phases** (canonical name — the step that builds it):
- `DocumentV2`, `DocObject`, `ObjectBase`, `ObjectKind`, `Param {value, main, keys?, extras}`, `Modifier {id, kind, on, params, inputs}`, `ObjectRef`, `AssetRef` in `document/types.ts` + `schema.ts` — 1.1;
- `ParamMeta` (`meta.ts`) and `meta-registry.ts` — 1.1, 1.7; `resolve.ts` — 1.7;
- `store.ts` `apply(recipe, {mergeKey, label})`, `gesture()` — 1.3; `session.ts` selection — 1.2, 2.8;
- `src/features/project-io/assets.ts` `putAsset` / `getAsset` — 1.6;
- `path.ts` `PathData`, `flatten.ts` — 1.8; `kernel.ts` `GeometryKernel` (`boolean`, `offset`) — 1.9;
- evaluator `core.ts` (copy context `{frame, t, seed, i, n, copyId}`, `hash32`, version channels), `ctx.checkpoint()` — 1.12; `order.ts` `canReference` — 1.12 (extended with "used by" in 7.1);
- `evaluator.worker.ts`, `client.ts` mailbox, `EvalRequest {quality: 'draft' | 'final', live}`, `EvalResult.timings` — 1.14; settled art `settled.ts` — 1.14;
- `display.ts` `setLive(ids)`, `overlay.ts` — 1.15; `GestureMachine` — 1.17; `commands.ts`, `keymap.ts` — 1.18; export worker `encode-core.ts` — 1.19;
- `src/lib/perf.ts` (`contexts`, `owned`, `mark/measure`) and `perf/leak.spec.ts` — 0.5; HUD `hud.tsx` — 0.12; `src/lib/licences.json` — 0.6; `npm run check:bundle` — 0.26;
- tool registry `src/features/tools/registry.ts` — 2.7; Adjust last action — 2.17; SVG writer `src/features/svg/write.ts` + `gac-attrs.ts` — 2.18;
- falloff `src/features/geometry/falloff.ts` — 3.7; layer tree `src/components/layer-tree/` — 3.9; SVG import `src/features/svg/import/` (`walk.ts`, `report.ts`) — 3.11–3.13;
- modifier registry `src/features/modifiers/registry.ts`, `GeometrySet` (instance sets with `id` and `attrs`), modifier context — 4.1; `realise.ts` — 4.2; instance sets `instanced-mesh.ts` — 4.5; shader cache `src/features/canvas/gpu/shader-cache.ts` — 4.6; Godot `Curve2D` port `src/vendor-ports/godot/curve2d.ts` + `geometry/arclength.ts` — 4.7; Poisson sampler `geometry/sampling.ts` — 4.13; exposed Params — 4.17; cost warning at 20,000 — 4.18; asset catalog `src/features/presets/catalog.ts` — 4.20; preset documents `src/features/presets/documents/` + `rules.test.ts` — 4.21;
- controller registry — 5.2; per-copy controllers (Stagger, Random, Gradient) — 5.4; Oscillate — 5.5; LUT textures `controllers/gpu/lut-texture.ts` — 5.11; shared Curve and Gradient assets — 5.13; signal track `burst` contract `src/features/document/signals.ts` — 5.16; playback clock `src/features/sketch-host/transport.ts` (the `Transport`) — 5.17;
- effects runtime and hosts — 6.12; blend modes — 6.17;
- reference slots, ref field, drag a layer row — 7.1, 7.3; eye/check — 7.2; graph mapping `src/features/node-graph/map.ts` — 7.5; Apply once `src/features/modifiers/apply-once.ts` — 7.12; packages — 7.13; code modifier context — 7.14; code view `src/features/code-view/build.ts` — 7.15.

**Reminder:** the design system's "Inter only" rule is for the **app's interface**. Fonts in the **artwork** can be anything; Inter is only the default.

---

## Part A — Text

### Step 8.0 — Dependencies, fonts and licences
- **Goal:** bring in the text stack and a built-in font set the legal way.
- **Files:**
  - `package.json`: `harfbuzzjs`, `linebreak`, `wawoff2` (the last loaded only on a WOFF2 drop);
  - `src/lib/licences.json` (0.6): all three (MIT), plus the troika port (MIT) and each font (OFL-1.1);
  - `public/fonts/<family>/<File>[wght].ttf` plus `OFL.txt` beside each (Z §5 option a: TTF, so there is no wasm decode at start);
  - `public/fonts/index.json`: `{ id, family, file, axes, sha256, source, licence }`;
  - `scripts/fetch-fonts.mjs` (new, run by hand): downloads the TTFs of the Fontsource set (19) from `google/fonts` at a **pinned commit** (or the Fontsource API TTF URLs, Z §5) and checks each sha256. It is not part of `predev`, so builds stay offline.
- **DECISION NEEDED (8a) — the built-in set.**
  - **Recommendation:** 10 variable families covering the looks the presets need:
    - sans: Inter (default), Space Grotesk, Bricolage Grotesque;
    - serif: Fraunces, Instrument Serif (static);
    - display: Syne;
    - slab or mono: JetBrains Mono, IBM Plex Mono (static);
    - wide axis range: Recursive, Roboto Flex.
  - About 6 MB in total, served as separate files and fetched only when picked.
- **DECISION NEEDED (8b) — commit the TTFs or fetch them at build.**
  - **Recommendation:** commit them under `public/fonts/` with `fetch-fonts.mjs` kept for updates. That makes the build reproducible and offline.
  - `.gitignore` already ignores `public/vendor/` (built by `scripts/vendor.mjs`), not `public/fonts/`.
- **Tests:** a script check that every font has `OFL.txt`, and that the hashes match `index.json`.
- **Done when:** the packages are installed, the fonts are present with their licences, and the licence page is updated.
- **Commit:** `chore: add harfbuzz, linebreak, wawoff2 and the built-in fonts`

### Step 8.1 — Font registry and lazy HarfBuzz in the evaluator worker
- **Goal:** fonts become shared assets, and HarfBuzz loads only when Text is first used (19 Phase 8 speed).
- **Files:**
  - `src/features/text/hb.ts` (new): `loadHB()` is a memoised dynamic `import('harfbuzzjs')` plus wasm instantiation, inside the evaluator worker only (registered by `evaluator.worker.ts`, a composition root under C-1);
  - `src/features/text/fonts.ts` (new): a registry keyed by asset hash. It holds a `Blob → hb.Face` cache, and a `hb.Font` per (face, variation key). It frees with `destroy()` when the last user goes, which is the "every resource has an owner" rule (AC §9);
  - `src/features/text/font-face.ts` (new): registers the same bytes as `new FontFace(name, bytes)` in the window and in the worker's `self.fonts`, for Pixi labels and canvas previews;
  - `src/features/document/types.ts` + `schema.ts` (an addition with a default): the font bytes are an ordinary asset, stored with `putAsset(blob)` (1.6) and listed in `DocumentV2.assets[hash]: AssetRef` (mime `font/ttf`, `font/otf`; WOFF and WOFF2 are stored after unpacking, 8.6). The font facts sit beside it in a new map, `DocumentV2.fonts: Record<hash, FontInfo>`, with `FontInfo = { family, style, source: 'builtin' | 'local' | 'file', name }` (default `{}`). Built-in fonts are stored by hash like any other, so a project opens the same anywhere.
- **Details:**
  - **Loading:** the first Text tool press or text-object open triggers `loadHB()`. The tool shows a 1-line "Loading fonts…" status only if loading takes over 300 ms.
  - Prefetch runs at idle after a document containing text opens.
  - **A missing font on open:** the object renders with Inter, its row carries the mark "Font missing: Fraunces", and the inspector offers "Replace…" or "Locate file…".
- **Tests:**
  - unit: the registry frees faces when no longer used (counter);
  - the bundle check (`npm run check:bundle`, 0.26): harfbuzzjs is not in first-load JS (≤ 250 KB gzip still holds);
  - perf: first shape after a cold load ≤ 400 ms;
  - `perf/leak.spec.ts` (0.5) is extended: create and delete 20 text objects in 5 fonts; the live Face/Font count returns to its start.
- **Done when:** fonts load lazily, are shared by hash, and are released.
- **Commit:** `feat: lazy harfbuzz and a font registry`

### Step 8.2 — Shaping and glyph outlines
- **Goal:** text → shaped glyph runs → outline paths (O §3).
- **Files:**
  - `src/features/text/shape.ts` (new): `shapeRun(text, font, { features, variations, direction:'ltr', script?, language? }) → GlyphRun { glyph[], cluster[], xAdvance[], xOffset[], yOffset[] }`;
  - `src/features/text/outlines.ts` (new): `drawGlyph(id, drawFuncs)` into our `PathData` (1.8). Quads become cubics, y is flipped, and everything stays in font units. Results are cached per `(fontHash, variationKey, glyphId)` with a 4,096-entry cap;
  - overlap clean-up through the `GeometryKernel` (1.9): Paper `unite()` runs only when a glyph has overlapping contours **and** a downstream step needs clean outlines (a boolean or offset), as O §3 step 4 describes.
- **Details:**
  - **Each unique glyph is outlined once and instanced** (V §3.1, the Blender String to Curves rule).
  - The text output is an **instance set** (`GeometrySet {kind: 'instances'}`, 4.1): one source geometry per unique glyph, plus a transform per character. Each copy's `copyId` is the cluster index, and the set's `attrs` carry `line`, `word` and `char`.
  - This means Phase 5's per-copy controllers (Stagger, Random per copy, Gradient across copies, 5.4) work **per letter** with no new code. Modifiers that take `input: 'realised'` get real outlines through `realise.ts` (4.2).
  - **`.notdef`** draws the font's own box. The inspector notes "3 characters are missing from Fraunces".
  - Font size is applied as a transform (`size / unitsPerEm`), never by re-outlining.
- **Tests:**
  - unit: "office" with `liga` gives 4 glyphs in Inter; "AV" kerning matches HarfBuzz reference advances; the same text twice gives identical outlines;
  - perf: shaping 1,000 characters ≤ 8 ms in the worker; outline cache hits ≥ 95% while typing.
- **Done when:** outlines are exact, instanced and cached.
- **Commit:** `feat: harfbuzz shaping to instanced glyph outlines`

### Step 8.3 — Line breaking and the troika layout port
- **Goal:** multi-line layout fed by HarfBuzz advances (Z §2, U §6).
- **Files:**
  - `src/vendor-ports/troika-three-text/typesetter.ts` (new): the line-layout loop from `troika-three-text` `Typesetter.js`, about 300 lines. It carries the MIT header and `// Ported from protectwise/troika@<commit> packages/troika-three-text/src/Typesetter.js`;
  - `src/features/text/layout.ts` (new): glue that runs `linebreak` (UAX #14) for break opportunities, then shapes, then the ported loop.
- **Details:**
  - **What is ported:** greedy wrap at opportunities within `maxWidth`, hard breaks, `textAlign` left/centre/right, `lineHeight` (a multiple of size, or "auto" from `hExtents` ascender + descender + lineGap), and `anchorX/Y`.
  - **What is kept out:** troika's Typr.js measurement (we use HarfBuzz advances), and bidi (deferred: bidi-js only if needed, 19).
  - Justify is deferred (19 §5: Knuth-Plass later); the menu does not show it.
  - **Letter spacing** is added **per cluster after shaping, never inside a ligature** (Z §2). Optional ligatures (`liga`, `clig`, `dlig`) switch off whenever tracking ≠ 0, following CSS Text 3 §8.2, which says not to apply optional ligatures when spacing is non-zero.
  - **Box modes:**
    - **Auto:** the width grows with the text, with no wrapping except at hard breaks;
    - **Fixed:** wrap at the width, and the height grows;
    - an overflowing word breaks at grapheme boundaries (`Intl.Segmenter`) only when it is longer than the line.
  - **Output per line:** the glyph positions plus caret stops per grapheme. Ligature carets come from `getLigatureCarets`.
- **Tests:**
  - unit: the port's own wrap cases (long word, trailing spaces, hard breaks, CJK break-anywhere);
  - tracking never splits "fi" when liga is on and tracking is 0;
  - centre alignment ignores trailing spaces;
  - fast-check: random strings never produce a line wider than `maxWidth` unless it is a single grapheme.
- **Done when:** the layout is correct for Latin, CJK and emoji text.
- **Commit:** `feat: line breaking and layout ported from troika`

### Step 8.4 — The Text object and its inspector section
- **Goal:** text is an object like any other: a pipeline, Params, controllers.
- **Files:**
  - `src/features/document/types.ts` + `schema.ts`: `'text'` joins `ObjectKind`, and `TextObject extends ObjectBase { kind: 'text'; params: Record<string, Param>; axes: Record<tag, Param<number>>; path: ObjectRef | null; style: StyleStack }`. Its Params:

    | Param | Notes |
    |---|---|
    | `content` | string |
    | `font` | asset hash (string; the key into `DocumentV2.assets` and `fonts`) |
    | `size` | length |
    | `tracking` | em/1000 |
    | `leading` | — |
    | `align` | — |
    | `box` | auto \| fixed |
    | `width` | — |
    | `features` | string (a tag list) |
    | `axes` | one `Param<number>` per axis tag (8.7) |
    | `path` | `ObjectRef`, optional (7.1 slot) |
    | `pathMode`, `pathOffset`, `pathSide` | — |

  - `meta-registry.ts` (1.7): the `ParamMeta` for each text Param (tiers, units, ranges);
  - `src/features/text/text-source.ts`: the evaluator source (registered by `evaluator.worker.ts`);
  - `src/features/text/inspector-text.tsx`: the Text section;
  - `src/states/text-section-pages.tsx`.
- **Details:**
  - **The Text section (AD row 8):**
    - core rows: Font, Size, Spacing, Alignment;
    - More: line height, axes, OpenType features (stylistic sets from `getTableFeatureTags`), path options.
  - `content` is a Param, so it can be keyed as discrete keys (`ease: 'hold'`), which gives the FLOW → FLUX word swap at a time.
  - Every numeric Param can be driven.
  - An SVG export (2.18 writer) writes outlines as `<path>` with `data-gac-text` holding the source JSON (name added to `gac-attrs.ts`), so our own SVGs re-import as live text through `svg/import/gac.ts` (the Phase 2 rule).
- **State page:** `states/text-section`. It shows: defaults; a missing font; a variable font with 12 axes (More open); a static font (no axes row); a 200-character font name; a driven size (greyed live value).
- **Tests:** unit: changing `content` re-runs the `source` channel only, not the downstream `style` channel (1.12 version channels); preview equals export for PNG, SVG and video.
- **Done when:** a text object renders and every Param works.
- **Commit:** `feat: text objects with a text section`

### Step 8.5 — The Text tool (T) and editing
- **Goal:** "typing feels like a normal text box" (16 §3.6).
- **Files:**
  - `src/features/tools/text/machine.ts` (new): the tool's `GestureMachine` (1.17), registered in `src/features/tools/registry.ts` (2.7) with key T;
  - `src/features/text/editor-overlay.tsx` (new): a hidden, focused `<textarea>` for input, IME, clipboard and accessibility, with the caret and selection drawn in the overlay (`overlay.ts`, 1.15) from the layout's caret stops;
  - `src/states/text-tool-pages.tsx`.
- **Details:**
  - **Click** makes an Auto box; **drag** makes a Fixed box (width = drag). The S4 4 px click-versus-drag rule applies.
  - **Editing a selected text:** double-click it, or press Enter. Esc and clicking outside both commit, and an empty text deletes itself.
  - **Keys:**
    - arrows, Home/End and Ctrl+arrows by word (`Intl.Segmenter` words);
    - Shift extends the selection;
    - Ctrl+A selects all;
    - Ctrl+C/X/V copy, cut and paste plain text;
    - double-click selects a word, triple-click a line;
    - drag selects;
  - **IME:** composition text shows underlined in the overlay. Positioning the textarea at the caret puts the IME window next to it.
  - **Undo:** a typing burst merges into one undo step through `store.apply(…, {mergeKey})` (1.3, the Godot merge), broken by a 1 s pause, a caret jump or a format change.
  - **Latency:** each keystroke sends `content` to the worker through the mailbox (1.14). Layout and outlines return with the caret stops. The object being edited is lifted with `display.setLive([id])` (1.15), which draws the new glyph instances.
  - **DECISION NEEDED (8c) — where shaping runs while typing.**
    - **Recommendation:** in the worker only (one HarfBuzz instance, about 434 KB wasm). The target is ≤ 16 ms from key to pixels (19 §3.3 typing budget), measured.
    - If the measurement fails at 4× CPU slow-down, load a second HarfBuzz on the main thread used only by the object being edited.
  - Modifiers update live while typing (16 §3.6): `quality: 'draft'` while typing and `'final'` 150 ms after (the 1.14 mailbox).
- **State page:** `states/text-tool`. It shows:
  - an empty box with a caret;
  - selection across lines;
  - IME composition;
  - 10,000 characters;
  - a 400-character unbreakable word in a fixed box;
  - emoji ZWJ sequences;
  - Arabic (shown in logical order with the inspector note "Right-to-left text is not supported yet");
  - a 1 px font size;
  - 1,000 px at DPR 3.
- **Tests:**
  - browser: type "FLOW", select "LOW", type "LUX", and the content becomes FLUX as 2 undo steps;
  - caret positions match the cluster stops;
  - perf: key-to-pixel ≤ 16 ms with 1,000 characters (and at 4× slow-down, report only); no task over 50 ms while typing;
  - the S1, S4 and S6 rules hold.
- **Done when:** your feel check says it types like a normal box.
- **Commit:** `feat: text tool with caret, selection, ime and live modifiers`

### Step 8.6 — Fonts: picker, local fonts, dropped files
- **Goal:** Inter by default; built-ins; local fonts in Chromium; files anywhere (Z §5).
- **Files:**
  - `src/features/text/font-picker.tsx` (new, a Base UI Combobox): groups Built-in, In this document, Local (permission button) and "Add font file…". Each row is previewed in its own face once loaded;
  - `src/features/text/local-fonts.ts` (new): `queryLocalFonts()` (Chromium 103+) → `FontData.blob()` → SFNT bytes → `putAsset` (1.6) → registry;
  - `src/features/text/font-files.ts` (new): drag and drop (through the 3.13 drop routing) or file pick for TTF, OTF, WOFF and WOFF2. WOFF2 goes through `wawoff2.decompress`, loaded on demand. WOFF1 is inflated table by table with `fflate` (already a dependency) by a small reader of about 60 lines. The unpacked SFNT is what `putAsset` stores.
- **Details:**
  - Variable families list their named instances (from `listNames` and fvar) as styles.
  - Collections (TTC) list each face.
  - Where Local Font Access is unsupported, Local shows "Drop a font file here, or Add font file…".
  - **DECISION NEEDED (8d) — local fonts inside saved projects.**
    - **Recommendation:** embed the bytes as a project asset (`DocumentV2.assets`, 1.6), so the file opens the same anywhere. Show a one-time note that the font travels with the project (personal use).
    - The alternative is storing the name only, and showing "Font missing" elsewhere.
  - A dropped font with a broken table is rejected with the reason ("Not a font file", "WOFF2 could not be unpacked").
- **State page:** `states/font-picker`. It shows: loading; 500 local fonts (virtualised); permission denied; unsupported browser; a missing font; a family with 18 styles; a 120-character family name.
- **Tests:** unit: the WOFF2 and WOFF1 fixtures shape identically to their TTF; browser: picking a font updates the outlines and is one undo step.
- **Done when:** every font source works with a fallback.
- **Commit:** `feat: font picker with local fonts and font files`

### Step 8.7 — Variable-font axes as Params
- **Goal:** axes are sliders, keyable and drivable.
- **Files:** `src/features/text/axes.ts` (new); the inspector's More rows.
- **Details:**
  - `Face.getAxisInfos()` → one `Param<number>` per axis in `TextObject.axes`, with a `ParamMeta` built at load: unit none, range min–max, default from the font, and the label from the font (`wght` shows as "Weight").
  - The registered axes (`wght`, `wdth`, `opsz`, `slnt`, `ital`) sort first. Weight is promoted to a core row when the font has a `wght` axis.
  - `Font.setVariations` per variation key.
  - **Caching while axes animate:** the variation key is the exact axis values, never rounded, because export must equal preview. The glyph cache's 4,096 cap bounds memory, and animated axes simply re-outline each frame.
  - Perf target: 200 glyphs re-outlined ≤ 8 ms.
- **Tests:** unit: weight 400 vs 700 outlines differ and match HarfBuzz; Oscillate (5.5) on `wght` loops exactly (first frame = frame after the last).
- **Done when:** the axes animate smoothly and export exactly.
- **Commit:** `feat: variable font axes as params`

### Step 8.8 — Text on a path: five modes, curvature-corrected spacing
- **Goal:** "Type along a path" (U §6, Z §2).
- **Files:**
  - `src/features/text/on-path.ts` (new, our own code). It uses the Phase 4 Godot `Curve2D` port (4.7: `geometry/arclength.ts` `bake`, `sampleAt`, `closestOffset`, over `sample_baked_with_rotation` and `get_closest_offset`).
- **Details:**
  - The text is laid out as a single line.
  - **Curvature correction:** for each glyph, advance along the baked path by `step = adv / (1 + κ·h)`, where κ is the signed curvature at the current offset and h is the glyph's baseline offset (U §6, `path_steps`). This closes up letters around the outside of a curve. About 20 lines.
  - **Placement:** `offset + step/2` gives a point and tangent.
  - **The five modes (U §6, the Illustrator names, as options):**

    | Mode | Effect |
    |---|---|
    | Rainbow | Rotate to the tangent (the default) |
    | Skew | Keep verticals, shear to the tangent |
    | 3D Ribbon | Keep horizontals, shear vertically |
    | Stair Step | Translate only, no rotation |
    | Gravity | Rotate toward the path's centre of curvature |

  - **Options** follow SVG `textPath` semantics:
    - `startOffset` (length or %), which can be driven, giving text that moves along the path;
    - `side` (flip);
    - align to baseline, ascender, descender or centre;
    - overflow: hide or loop.
  - In Rainbow mode, glyphs of joined scripts are not bent in v1. Each glyph is placed rigidly, which is a known limitation recorded in the report.
  - The path is an `ObjectRef` in a 7.1 reference slot, so editing the curve re-flows the text, and "Used by" shows on the path (7.2).
- **State page:** `states/text-on-path`. It shows: the 5 modes; a closed circle; a tight S-curve; text longer than the path (hide/loop); a zero-length path; flip.
- **Tests:** unit: on a circle of radius r with h = 0, the spacing equals the straight advance; outside the circle, the glyph gaps are equal by arc length (U's check); browser: dragging a path point re-flows within 1 frame.
- **Done when:** all 5 modes match their reference images.
- **Commit:** `feat: text on a path with five modes`

### Step 8.9 — Letters as shapes everywhere
- **Goal:** text feeds every modifier, reference and code step (15 §3).
- **Files:**
  - `src/features/modifiers/registry.ts` (4.1): text output accepted wherever shapes are;
  - `src/features/svg/import/walk.ts` and `report.ts` (3.12, 3.13): `<text>` now becomes a Text object when its font is available, and stays an image otherwise, as today, with the reason in the import report;
  - an "Outline text" command (in `commands.ts`, 1.18), which is Apply once (7.12, `apply-once.ts`) of an identity step: text → editable Shape objects.
- **Details:**
  - The Boolean, Offset and Outline stroke inputs (6.10, 6.11) get the unified outlines (8.2).
  - Reference slots (7.1, 7.3) accept text as a path source (the baseline or outlines, chosen per slot), as 7.3 already promises.
  - Code steps (7.14) receive `input` with `copy.char`, `copy.word` and `copy.line` attributes.
- **Tests:** "FLOW" → Offset → Boolean subtract on a rectangle matches the golden pixels; an SVG with `<text>` in Inter imports as live text.
- **Done when:** every modifier works on text.
- **Commit:** `feat: letters as shapes for modifiers, references and svg import`

---

## Part B — Particles (the Godot model on Pixi)

### Step 8.10 — Particle settings and the Godot port
- **Goal:** one flat, friendly settings set, laid out as three chip stacks (W §2.1).
- **Files:**
  - `src/vendor-ports/godot/particles/settings.ts` (new): the `ParticleProcessMaterial` settings list, re-expressed as our `ParamMeta` (1.1). MIT header plus `// Ported from godotengine/godot@<commit> scene/resources/particle_process_material.cpp`;
  - `src/features/document/types.ts` + `schema.ts`: `'particles'` joins `ObjectKind`, and `ParticlesObject extends ObjectBase { kind: 'particles'; params: Record<string, Param> (capacity, prewarm); born: Modifier[]; each: Modifier[]; draw: Modifier[]; emitFrom: ObjectRef | null }`. Each chip is a `Modifier` record (`{id, kind, on, params, inputs}`, 1.1), with `kind` from the particle chip registry, so chip on/off, reorder, Params and reference inputs reuse the modifier machinery;
  - `src/features/particles/chips.ts` (new): the chip registry (Born, Each frame and Draw chip definitions with their `ParamMeta`);
  - the Add → Generators menu lists "Particles" (a `Generators/Particles` entry in the 4.20 catalog).
- **Details:**
  - **Born:**
    - Emit from: a referenced shape's area, outline or points, or text, through a **baked point cache** (8.14, stable sample ids). Point, circle and rectangle also exist;
    - Rate (per second);
    - Burst (count at a time, or **on a timeline signal**: the 5.16 `burst` contract, read from `ctx.signals`);
    - Direction + spread;
    - Speed;
    - Life (+ randomness);
    - Start size, colour (palette, `src/lib/palettes/` 0.17 or a 5.13 Palette asset) and rotation.
  - **Each frame:**
    - Gravity;
    - Turbulence (strength, scale, speed, influence over life). It uses Godot's GLSL noise, ported once and mirrored line for line in the CPU twin (see Risks);
    - Damping;
    - Orbit;
    - Attract to (a reference, with the 3.7 falloff);
    - Collide with (a referenced shape, baked to a 2D SDF texture, matching Godot's `COLLIDER_TYPE_2D_SDF`; bounce and friction);
    - Limit speed.
  - **Draw:**
    - Shape (dot, square, a line along the velocity, or any referenced shape instanced);
    - Size over life (a 5.13 Curve asset);
    - Colour over life (a 5.13 Gradient asset);
    - Opacity over life;
    - Blend (the 6.17 modes).
  - **Capacity** is fixed (a Param).
  - **DECISION NEEDED (8e) — capacity limits.**
    - **Recommendation:** default 2,000, maximum 262,144 (a 512² state texture).
    - Above 20,000 the Phase 4 cost warning (4.18) applies, with Draft one click away.
  - **Every setting is a Param**, so controllers, keys and links all work. Each chip stack shows ≤ 5 core rows plus More (19 Phase 8).
- **Tests:** unit: the settings schema validates; defaults give a pleasant first frame (17 §2 "looks good in its first frame").
- **Done when:** the model and settings are in, and they serialize and migrate (an additive `schema.ts` change).
- **Commit:** `feat: particle model with born, each frame and draw stacks`

### Step 8.11 — The fixed time step, seeds and checkpoints
- **Goal:** "particles scrub and export exactly" (W §2.1, P4).
- **Files:**
  - `src/features/evaluator/sim-clock.ts` (new). It sits in the evaluator (the engine layer, C-1) rather than in `particles/`, so Phase 9's Feedback effect (9.9) and grid simulations (9.16) can import it without a feature-to-feature import;
  - `src/features/canvas/hud.tsx` (0.12): a "Sim MB" line (checkpoint memory, live count and capacity of the selected system).
- **Details:**
  - **Time step:**
    - the simulation runs from frame 0 at a fixed `dt` = 1/120 s, with `substeps = round(frameDuration / dt)` per document frame;
    - `prewarm` (seconds) simulates before frame 0;
    - the clock is driven by the document frame from the `Transport` in `sketch-host/transport.ts` (5.17), never by its own timer. When playback skips late frames, the simulation still steps through them (without drawing), so the state never depends on the frame rate.
  - **Seeds:**
    - each particle's seed is `hash32(docSeed, objectId, spawnIndex)` (the 1.12 hash), and its `copyId` is the spawn index;
    - spawning is deterministic from the rate accumulator;
    - there is no `Math.random`, and no wall clock.
  - **Checkpoints** (state snapshots, not to be confused with the evaluator's `ctx.checkpoint()` cancellation call):
    - a snapshot of the full state every 30 frames, in a ring capped at 64 MB per system, counted in the HUD;
    - **scrubbing to frame f** restores the nearest checkpoint ≤ f, then steps forward;
    - playback steps incrementally;
    - the 5.17 frame cache still stores drawn frames; the checkpoint ring stores state.
  - **Invalidation:**
    - changing a Born or Each-frame Param (or anything they reference) drops the checkpoints after the earliest affected frame. A keyed change at frame 90 keeps frames 0–89;
    - Draw-stack changes invalidate nothing.
- **Tests:**
  - unit: frame 240 reached by playing, by scrubbing back and forth, and by jumping cold are bitwise identical on the CPU path, and within tolerance 0 on the GPU path on the same machine (P4 measured 0 differences);
  - perf: a scrub to any frame of a 10 s, 10,000-particle system ≤ 100 ms;
  - `perf/leak.spec.ts` (0.5) is extended: checkpoint rings are freed when a system is deleted.
- **Done when:** scrubbing is exact and fast.
- **Commit:** `feat: fixed-step particle clock with checkpoints`

### Step 8.12 — GPU runner on the shared shader cache
- **Goal:** many particles at 60 fps with no per-frame CPU work (W §3.4–3.5).
- **Files:**
  - `src/vendor-ports/godot/particles/particles.glsl.ts` (new): integrate and turbulence logic ported from `servers/rendering/renderer_rd/shaders/particles.glsl`, rewritten from Vulkan GLSL 450 to WebGL2 GLSL ES 3.0 with texture ping-pong. MIT header;
  - `src/features/particles/gpu-runner.ts` (new): state in RGBA32F textures (pos.xy + vel.xy; age, life, seed, rotation; colour; size + custom), requiring `EXT_color_buffer_float`;
  - **no new program cache:** the particle programs are entries in the Phase 4 shader cache (4.6, `src/features/canvas/gpu/shader-cache.ts`), with a feature key built from which chips are on (the Godot `shader_map` pattern). The evaluator and export worker entries hand the cache to the runner (composition roots, C-1), so `particles` never imports `modifiers`;
  - curves and gradients are baked by the 5.11 `lut-texture.ts` (256-texel lookup textures), not by new code.
- **Details:**
  - Params are **uniforms**, so dragging never recompiles.
  - Programs are warmed at idle for the keys used by the document (the 4.6 warm-up).
  - Drawing is instanced (the 4.5 `instanced-mesh.ts` geometry) with per-copy data pulled from the state textures instead of the 4.5 instance buffer (a `stateTexture` feature flag), so data never returns to the CPU.
  - The runner lives where live GPU work already lives: the evaluator worker's settled art (1.14, with the 6.12 effects host) and the export worker (1.19). It opens **no new WebGL context**; the total stays ≤ 4 (`perf.contexts`, 0.5 / 1.22).
- **Tests:**
  - unit: the feature key is the same for equal settings, and different when a chip toggles;
  - perf: 100,000 particles hold 60 fps on your machine;
  - the program count stays ≤ 1 per distinct key (the 4.6 HUD compile counter shows 0 compiles while dragging);
  - `perf/leak.spec.ts` (0.5) is extended: particle state textures are released on delete.
- **Done when:** the GPU path runs every chip.
- **Commit:** `feat: gpu particle runner on the shared shader cache`

### Step 8.13 — The CPU twin
- **Goal:** the same settings run in the worker on the CPU (W §3.4, Godot CPUParticles2D).
- **Files:**
  - `src/features/particles/cpu-runner.ts` (new): the same chips in TypeScript over `Float32Array`s, with `Math.fround` at the same points as the GLSL so float32 behaviour matches. Its output is an ordinary instance set (4.1), drawn through the 4.5 instanced path.
- **Details:**
  - **Used for:**
    - small systems (≤ 2,000 particles, everywhere, so preview and export are identical by construction);
    - the fallback when float render targets are missing;
    - SVG export (it needs positions);
    - the test oracle for the GPU path.
  - **DECISION NEEDED (8f) — which back end the video and PNG export use for big systems.**
    - **Recommendation:** the **same GPU program** in the export worker on the same machine, since P4 measured bitwise-equal reruns. The CPU twin is the oracle in tests (tolerance ≤ 1/255 per channel after drawing).
    - The alternative, CPU always for export, is exact across machines but slow above 50,000 particles.
- **Tests:**
  - GPU vs CPU positions after 600 steps on 5 fixture systems, compared with a float32 tolerance;
  - SVG export of a 500-particle system is equal in geometry to the CPU state.
- **Done when:** both back ends agree within tolerance, and the fallback works with float textures disabled.
- **Commit:** `feat: cpu twin for particles`

### Step 8.14 — Emit from any shape or text; the point cache
- **Goal:** the W1 milestone. Particles leave the letters.
- **Files:**
  - `src/features/particles/point-cache.ts` (new): bakes a referenced object's shapes into points with attributes (position, normal, tangent, u along the outline, `copyId`, char index for text);
  - the cache is keyed by the referenced object's `source` channel version (1.12), so typing FLOW → FLUX rebakes it.
- **Details:**
  - **Area sampling:** Poisson, using the Phase 4 sampler (`geometry/sampling.ts`, 4.13), with density as a Param (the 4.13 keep-probability filter).
  - **Outline sampling:** even arc length (4.7 `arclength.ts`).
  - A Born chip "Inherit colour from source" reads the source's style per point.
  - Changing the word keeps the particles already born. New ones spawn from the new letters (the "re-form" in the 19 sentence). A "Re-form" chip in Each frame attracts living particles to their nearest new point.
- **Tests:** browser: type FLOW, emit, change it to FLUX at frame 60 (keyed content), scrub 0 → 120 → 30, and the frames are identical to a straight play.
- **Done when:** the FLOW → FLUX scenario passes.
- **Commit:** `feat: emit particles from shapes and text`

### Step 8.15 — The particles interface
- **Goal:** three chip stacks that feel like the modifier stack.
- **Files:**
  - `src/features/particles/inspector-particles.tsx` (new): Born, Each frame and Draw sections, reusing the 4.3 modifier chip and section parts, with chips added from an Add menu built from the asset catalog (4.20, new catalog kind `particle-chip`);
  - layer-row chips in the layer tree (3.9);
  - `src/features/node-graph/map.ts` (7.5): a particles object's frame shows its three stacks as steps (opened with Tab);
  - the code view (`src/features/code-view/build.ts`, 7.15) prints `particles({ born: [...], each: [...], draw: [...] })`;
  - `src/states/particles-pages.tsx`.
- **Details:**
  - Each section has ≤ 5 core rows plus More, and changed values are always visible.
  - Chips reorder by drag within their stack only.
  - The "Emit from" reference field (`ref-field.tsx`, 7.3) accepts a dragged layer row.
  - The HUD shows the live count, capacity and checkpoint memory (the 8.11 line).
- **State page:** `states/particles`. It shows: the default system; every chip added; capacity reached (a Message "All 2,000 particles in use. Raise Capacity or shorten Life."); a missing emit source; 262,144 particles in Draft; a 320×200 panel; long chip names.
- **Tests:** browser: adding a Gravity chip is one undo step; the complexity check holds (≤ 5 rows plus More per stack).
- **Done when:** the break-ui pass is fixed and the feel check is done.
- **Commit:** `feat: particles inspector, chips and graph mapping`

### Step 8.16 — Presets: text and particles
- **Goal:** the Phase 8 presets (R §6.2 step 3).
- **Files:** `src/features/presets/documents/` (4.21): `particles-from-text`, `type-along-path`, `kinetic-word`, `sparks-from-shape`, `snow-on-text`, plus thumbnails (0.20); catalog entries in `catalog.ts` (4.20).
- **Details:**
  - #9 **Particles from text:** sliders Word, Count, Disperse.
  - #19 **Type along a path:** sliders Text, Speed, Size. It loops by driving `startOffset`.
  - #20 **Kinetic word:** Text + Stagger per letter (5.4); sliders Text, Wave, Delay.
  - Two particle presets: Sparks from shape (burst on a 5.16 signal), and Snow settling on text (Collide with the text SDF).
  - All of them are packages (7.13) with 3–6 exposed Params (4.17), a palette and a seed, and they meet R §3.
  - Plus "See an example" for Text on path, Variable axes, Emit from text and Collide.
- **Tests:** the preset rules suite (`rules.test.ts`, 4.21: complete first frame, exact loops, determinism).
- **Done when:** they appear in the picker by look.
- **Commit:** `feat: text and particle presets`

---

## Phase gate checklist

- [ ] All step tests pass, and `npm run gate` is green (`npm run check` on every commit).
- [ ] Preview equals export for PNG, video, GIF, SVG and the web page:
  - [ ] text (5 path modes, variable axes, emoji);
  - [ ] particles (CPU and GPU back ends, scrubbed and played).
- [ ] Old projects render identically. Phase 3 SVG imports with text still open as images unless re-imported.
- [ ] **Budgets:**
  - [ ] key-to-pixel ≤ 16 ms with 1,000 characters;
  - [ ] first Text use ≤ 400 ms cold;
  - [ ] first-load JS ≤ 250 KB gzip (no HarfBuzz);
  - [ ] 100,000 GPU particles at 60 fps;
  - [ ] scrub ≤ 100 ms;
  - [ ] ≤ 4 WebGL contexts;
  - [ ] no task over 50 ms while typing.
- [ ] **Complexity:**
  - [ ] the Text section shows Font, Size, Spacing and Alignment plus More;
  - [ ] each particle stack shows ≤ 5 rows plus More;
  - [ ] 4 regions with nothing selected.
- [ ] The FLOW → FLUX browser test passes, including scrubbing.
- [ ] Whole-app break-ui pass, plus: 10,000-character text; 500 local fonts; 262,144 particles; a particle system emitting from text on a path; a 16384² artboard with text at 1 px.
- [ ] The leak test (`perf/leak.spec.ts`, 0.5, extended in 8.1, 8.11 and 8.12) covers fonts (Face/Font `destroy`), particle textures and checkpoint rings.
- [ ] Phase report appended; the user's hands-on sign-off; one final commit.

## Risks

| Risk | Mitigation |
|---|---|
| Typing latency through the worker | Measured in 8.5; the main-thread HarfBuzz fallback is pre-agreed as the decision's alternative |
| The troika port breaks on edge cases | Port its tests with it; fast-check width property; Latin, CJK and emoji fixtures |
| GPU vs CPU drift breaks "exact" | Same-machine GPU for export (P4 measurement); CPU twin oracle in CI; small systems always on the CPU |
| Checkpoint memory | 64 MB per-system cap, shown in the HUD; the ring drops its oldest entry first; Draft halves capacity in preview only, never in export |
| Font licensing | OFL only for built-ins, `OFL.txt` beside each; local and dropped fonts stay in the user's own projects |
| No right-to-left support | Stated in the UI; bidi-js is the planned add (19 "only if needed") |
| Turbulence noise differs between GLSL and FastNoiseLite | Port the GLSL noise into the CPU twin, rather than using FastNoiseLite for particles, so both run the same maths |
| The shared shader cache sits in `modifiers` | Injected by the worker entries (C-1); if that proves awkward, move it to an engine-layer folder (reported in the consistency pass) |

## Phase report

*(Appended at the gate.)*
