# Phase 9 — Copies and finishing

**Goal (19 §4 Phase 9).** Hand-tuning generated work, plus the remaining power features.

**You can then:** take any generated piece and hand-adjust any single copy, trace images, and import PDFs.

**Done when (19):**
- overrides survive edits to the source;
- baked shapes match the live result exactly.

**Sources:**
- 15 §3.3 (copy identity, overrides, Bake);
- W §1, §3.12 (prefab override UX), §2.3 and §3.11 (audio track, save motion as preset);
- V §2.4 (snap base B, A), §6–7 (Quick Favourites), summary table (region fill with gap closure);
- 16 §3.8–3.9 (Shape builder, G/R/S);
- U §4, §7 (envelope, scribble, vector halftone, intertwine; craft-trace ideas);
- Z §1, §6 (effects; images);
- AB §4, §9 (images at shown size, leak test);
- P4 (reaction-diffusion, physarum);
- AA (pica, pdfjs-dist, vtracer, path-bool).

**Names** follow [CONSISTENCY §1](CONSISTENCY.md). This phase adds `ImageObject {kind: 'image'}` to `ObjectKind` (9.4), `copy` to the `session.ts` selection (9.1), and `overrides` to `ObjectBase` (9.2).

**Uses from earlier phases** (canonical name — the step that builds it):
- `DocumentV2`, `DocObject`, `ObjectBase`, `Param {value, main, keys?, extras}`, `Modifier {id, kind, on, params, inputs}`, `ObjectRef`, `AssetRef`, `ParamPath` (`paths.ts`) — 1.1; `schema.ts` / `migrate.ts` — 1.1, 1.2;
- `store.ts` (`apply`, `gesture`, `label`), `history.ts`, `ops.ts` — 1.3; `session.ts` selection `{ids}` — 1.2, 2.8 (+ `point` 3.5, `node`/`param` 7.8);
- `src/features/project-io/assets.ts` `putAsset` / `getAsset` — 1.6; `resolve.ts` — 1.7;
- `path.ts`, `flatten.ts` — 1.8; `kernel.ts` `GeometryKernel`, S12 "approximated" guard, `tests/fixtures/shapes/awkward.ts` — 1.9; `scene-index.ts` — 1.9, 2.5;
- evaluator `core.ts` (copy context `{frame, t, seed, i, n, copyId}`, identity `copyId ?? i`, `hash32`, order-shuffle flag), `order.ts` `canReference` — 1.12 (extended with "used by" in 7.1); `EvalRequest {quality: 'draft' | 'final'}`, `EvalResult.timings`, mailbox, `settled.ts` — 1.14; picture cache `src/features/canvas/picture-cache.ts` (scale buckets, 256 MB) — 1.14; `display.ts` `setLive` — 1.15;
- `GestureMachine` — 1.17; `commands.ts`, `keymap.ts`, `command-search.tsx` — 1.18; export worker `encode-core.ts` (mediabunny) — 1.19;
- `src/lib/perf.ts` (`owned` bitmap bytes, `contexts`) and `perf/leak.spec.ts` — 0.5; HUD — 0.12; `src/lib/licences.json` — 0.6; ContextMenu, Menu — 0.7, 2.1;
- hit testing `src/features/tools/hit-test.ts` — 2.6; tool registry — 2.7; select machine `src/features/tools/select/` — 2.8; snap session `src/features/tools/snap/session.ts` — 2.11; Adjust last action (`{label, params, rerun}`) — 2.17; SVG writer — 2.18;
- point editing — 3.5; layer tree — 3.9; SVG import drop/paste/Open routing and import report (`src/features/svg/import/report.ts`, `import-report.tsx`) — 3.13; (a minimal `ImageObject` if 3.10 adds one);
- modifier registry, `GeometrySet`, modifier context — 4.1; `realise.ts` — 4.2; instance sets with stable `id` and the lazy per-set copy index — 4.5; shader cache — 4.6; `Curve2D` / `arclength.ts` — 4.7; Trim, Repeat (Transform) — 4.8, 4.9; Poisson sampler `geometry/sampling.ts` — 4.13; asset catalog `presets/catalog.ts` ("Save as preset", Append) — 4.20; preset documents + `rules.test.ts` — 4.21;
- controller registry `src/features/controllers/` — 5.2; Random/Gradient per copy — 5.4; timeline `src/features/timeline/` (`timeline.tsx`, `lanes-canvas.ts`) — 5.14; playback clock — 5.17;
- Phase 6 hatching wrapper (vpype `hatched` port) — 6.23; effects runtime, `registry.ts`, `blocks/`, `shaders/`, Draft rule — 6.12, 6.19; image paint — 6.14; SVG filter export — 6.20; looks — 6.21; booleans with S12 marking — 6.9;
- eye/check — 7.2; graph shared selection — 7.8; Apply once `apply-once.ts` — 7.12; packages and the override mark of linked styles — 7.13; View code and Fork — 7.14; code view `code-view/build.ts` — 7.15;
- `src/features/evaluator/sim-clock.ts` (fixed step + checkpoints), the particle GPU runner and CPU twin — 8.11–8.13; `TextObject` — 8.4; `ParticlesObject` — 8.10.

**Order.** Copies come first, because they are the phase's headline and its "done when". The rest of the steps are independent, and can be reordered if the user prefers.

---

## Part A — Copies

### Step 9.1 — Select a single copy
- **Goal:** pick one copy out of a Repeat, Scatter, text or particle set.
- **Files:**
  - the select machine `src/features/tools/select/machine.ts` (2.8);
  - `src/features/tools/hit-test.ts` (2.6): adds `hitCopy(objectId, point)`. It reuses the lazy per-set copy index from 4.5 rather than building a second one;
  - `src/features/document/session.ts`: the selection gains `copy?: { object: Id; copyId: number }`;
  - the overlay (`src/features/canvas/overlays/`);
  - `src/states/copy-select-pages.tsx`.
- **Details:**
  - **The gesture.**
    - **DECISION NEEDED (9a) — which gesture picks a copy.** AD's default-screen table says double-click; 15 §3.3 says Alt-click.
    - **Recommendation:** double-click enters the copy set (like entering a group), and Alt-click is a direct shortcut. Esc goes back out to the object.
  - **Hit testing:**
    - the object's scene-index entry (one per copy set, 4.5) narrows the search first;
    - then the 4.5 per-set index (an rbush of copy bounds, built lazily on first copy-pick, rebuilt only when the set's version changes);
    - the hit is confirmed against the source geometry through the copy's inverse transform;
    - the 2.6 rules apply (filled inside, unfilled within 4.5 px).
  - **The copy key** is the evaluator's identity, `copyId ?? i` (1.12, V §3.2). Particles are selectable only while paused, and their key is the spawn index (8.11).
  - **The inspector** heads the section "Copy 17 of 60" with ‹ › to step through the copies. It shows each Param's **value at this copy**, the controller result, and the controller mark.
  - **The graph** highlights the step that made the copy (7.8 shared selection). The code view (7.15) unfolds that object.
- **State page:** `states/copy-select`. It shows: hover on a copy; a selected copy; stepping ‹ ›; 100,000 copies (picking stays ≤ 1 ms); overlapping copies (the top one wins); a copy of a text letter; a paused particle.
- **Tests:** unit: the hit test matches brute force on 10,000 random copies; perf: hover hit ≤ 1 ms (19 §3.3) with 100,000 copies after the index is built.
- **Done when:** any copy kind can be picked and stepped through.
- **Commit:** `feat: select a single copy`

### Step 9.2 — Per-copy overrides with prefab-style UX
- **Goal:** change one copy without breaking the generator (W §3.12, Unity prefab UX adapted).
- **Files:**
  - `src/features/document/types.ts` + `schema.ts` (additive, default absent): `ObjectBase.overrides?: Record<copyId, Record<ParamPath, ParamValue>>`, which is sparse;
  - `src/features/evaluator/overrides.ts` (new): applied **after** controllers, per copy, so an override replaces that copy's computed value;
  - `src/features/document/ops.ts`: `setOverride`, `revertOverride`, `applyOverrideToSource`;
  - the inspector row mark: the same override mark 7.13 uses for linked-style overrides (one component, not two);
  - an "Overrides" section;
  - `src/states/overrides-pages.tsx`.
- **Details:**
  - **What can be overridden:**
    - transform channels (dragging a selected copy on the canvas writes overrides through a `store.gesture`, D8);
    - style items (fill colour, opacity, stroke width);
    - any Param whose `ParamMeta.varyPerCopy` is true.
  - **The mark:** in the monochrome design system, an overridden row gets a 2 px left bar in `fg` and its label in bold (Unity's bold + blue bar, made monochrome).
  - **The row's context menu:**
    - "Revert" (this value);
    - "Revert copy" (all values on this copy);
    - "Apply to source", which writes the value into the source Param's fixed `value` and removes every override now equal to the source value. If the source Param's `main` is not `fixed`, it asks first: "Apply 1.4 to Scale and remove Random per copy?"
  - **The Overrides section** (≤ 5 rows plus More) lists each overridden copy, with "Revert all".
  - **Surviving source edits:**
    - overrides are keyed by `copyId` (the stable ids from 4.5), so changing Scatter density keeps them on the same flowers;
    - when a key no longer exists (the count went from 60 to 40), its overrides go **dormant**: kept, listed greyed with the note "Copy 52 no longer exists", and revived if the count returns;
    - "Remove dormant" clears them.
  - Overrides print in the code view (7.15) as `.override({ 17: { scale: 1.4 } })`.
  - Bake (9.3) and export include them.
- **State page:** `states/overrides`. It shows: one override; 500 overrides (virtualised list); dormant overrides; an override on a driven value; Apply to source with the controller confirmation; a long Param path.
- **Tests:**
  - unit + fast-check: random source edits (count, seed, density, reorder modifiers) never lose an override. Each one is either applied to the same id or dormant, and reappears when that id returns;
  - Revert restores exactly;
  - undo is one step per drag.
- **Done when:** "overrides survive edits to the source" is proven by the property test.
- **Commit:** `feat: per-copy overrides with revert and apply to source`

### Step 9.3 — Bake to shapes
- **Goal:** an explicit, one-way conversion of copies into editable shapes (15 §3.3).
- **Files:** `src/features/modifiers/bake.ts` (new), built beside and on the same path as Apply once (7.12: evaluate at the current frame, write Shape objects as one undo step); a command (1.18) and a next-step bar action (4.18) on copy sets.
- **Details:**
  - It evaluates the object at the current frame, including controllers and overrides, and realises every copy (`realise.ts`, 4.2).
  - It creates a Group named "<name> (baked)" with one Shape per copy, carrying the compiled style values as fixed values. Links to palette and gradient assets are kept. Controllers become fixed.
  - The original is deleted, or hidden with the option "Keep original, hidden".
  - It is one undo step, and Adjust last action (2.17) offers "Keep original" and "Group by row/ring" where the generator gives rows.
  - Text bakes to letter shapes. Particles bake their current frame as dots, or as shapes when the Draw stack instances a shape.
- **Tests:** the **exactness test**: for every copy-producing fixture, the bake's geometry is equal to the evaluator's realised output (to 1e-9), and the render is pixel-identical. This is the 19 "done when".
- **Done when:** exact for Repeat, Scatter, Along path, text and particles.
- **Commit:** `feat: bake copies to shapes`

---

## Part B — Images

### Step 9.4 — Image objects
- **Goal:** photos as objects, decoded at the size shown (Z §6, AB §4, §9).
- **Files:**
  - `package.json`: `pica` (MIT); `licences.json`;
  - `src/features/document/types.ts` + `schema.ts`: `'image'` joins `ObjectKind`, and `ImageObject extends ObjectBase { kind: 'image'; asset: hash; width; height; params: Record<string, Param> (fit, smoothing); crop? }`. If 3.10 already added a minimal `ImageObject {asset, w, h, sourceSvg?}` for SVG import, this step extends it (same kind, new optional fields with defaults) instead of adding a second type;
  - `src/features/images/image-source.ts` (new; the evaluator source, registered by `evaluator.worker.ts`);
  - `src/features/images/decode.ts` (new, in the worker);
  - import through drop, paste and Open (the 3.13 routing);
  - `src/states/image-pages.tsx`.
- **Details:**
  - The original stays a Blob stored with `putAsset` (1.6), keyed by hash. It is never inside the JSON.
  - **Decode:** `createImageBitmap(blob, { resizeWidth, resizeQuality: 'high' })` at the **stepped shown size**: the same power-of-two scale bucket × DPR the picture cache uses (1.14, AB §4). It decodes again when the bucket changes, and calls `close()` on the old bitmap. Bitmap bytes are counted in `perf.owned` (0.5), not by a new counter.
  - **Reductions over 2×** for export use **pica** (Lanczos) in the export worker. The preview uses `createImageBitmap` resize.
  - **EXIF orientation:** `imageOrientation` defaults to `"from-image"`. A test with a rotated JPEG fixture proves it. If it fails in a browser, add `exifr` (needs approval).
  - **The Image section:** core rows Fit (fill/fit/stretch), Opacity, Smoothing (on/off; off = pixel art) and Replace…; More holds Crop.
  - Images also work as paints: the 6.14 image paint gains "an image object" as a source, next to "an asset file".
  - **SVG export:** `<image>` with a data URL, or a file reference in a zip bundle (6.25).
- **State page:** `states/image`. It shows: loading; a 16384² image; a 1×1 image; a corrupted file ("Could not read this image"); a rotated JPEG; a transparent PNG on the checkerboard; DPR 3.
- **Tests:** the EXIF fixture; perf: a 50 MP photo shown at 800 px (DPR 1) decodes to ≤ 4 MB of memory; `perf/leak.spec.ts` (0.5) is extended: bitmaps are closed on replace and delete.
- **Done when:** images import, display sharp at every zoom, and export.
- **Commit:** `feat: image objects decoded at shown size`

### Step 9.5 — The image sampler, stippling and hatching by brightness
- **Goal:** images drive generators (Z §6; the 6.23 hatching that was waiting for images).
- **Files:**
  - `src/features/images/sampler.ts` (new): luminance from an OffscreenCanvas `getImageData` at a sample resolution (Param, default 512 on the long side), cached per image and resolution, with bilinear `sample(x, y)`. Modifiers receive it through their context (`ctx.image(ref)`), injected by the evaluator worker entry (C-1), so `modifiers` never imports `images`;
  - `src/features/modifiers/library/stipple.ts` (new);
  - the 6.23 hatching modifier (vpype `hatched` port): adds an image-reference input.
- **Details:**
  - **Stipple:** points come from the Phase 4 Poisson sampler (4.13), with density = darkness^gamma as the 4.13 keep probability. Then *n* Lloyd iterations with **d3-delaunay**, using centroids weighted by darkness (Secord 2002 weighted Voronoi stippling).
    - Params: Points, Iterations, Gamma, Dot size by tone.
    - The output is an instance set (4.1), so it goes to the GPU (4.5) and per-copy controllers work on it.
  - **Hatching by brightness:** the vpype `hatched` port takes tone bands from the sampler.
  - Both take the image as a **reference** (`Modifier.inputs`, 7.1), so the image object can stay hidden (7.2 eye/check semantics).
- **Tests:** a fixed seed gives fixed output; the order-shuffle flag test (1.12); a 20,000-dot stipple ≤ 250 ms `final`.
- **Done when:** both pass preview-equals-export, including SVG.
- **Commit:** `feat: image stippling and hatching by brightness`

---

## Part C — Power tools

### Step 9.6 — Shape builder and region fill
- **Goal:** click regions of overlapping shapes to merge or remove them, and fill regions bounded by strokes (16 §3.8; V region fill).
- **Files:**
  - `src/features/geometry/faces.ts` (new);
  - `src/features/tools/shape-builder/machine.ts` (new, Shift+M, registered in 2.7);
  - `src/features/tools/region-fill/machine.ts` (new);
  - `src/states/shape-builder-pages.tsx`.
- **DECISION NEEDED (9b) — the face finder.**
  - 19 says: use **path-bool** (`getFaces`) after a maturity re-check. AA lists it as "2024, 12.8k/wk, weak". Do the re-check at the start of this step: version ≥ 1.0, its tests, issue activity in the last 6 months, and our awkward-shapes set (1.9).
  - **Recommendation:** if it passes, use path-bool. If not, write our own planar-face finder of about 300 lines:
    1. Paper `getIntersections` splits the curves at every crossing;
    2. a half-edge graph is built;
    3. faces are walked by smallest turning angle;
    4. degenerate cases are clipped with clipper2-ts on flattened curves, then refit (the same S12 "approximated" marking as 6.9).
- **Details:**
  - **Shape builder:**
    - hovering highlights a face (a hatched overlay);
    - click keeps it as a new shape;
    - **drag across faces merges them**;
    - Alt-click or Alt-drag removes faces;
    - Enter commits; the result replaces the originals as one undo step.
  - **Region fill:**
    - click inside an area bounded by strokes (open paths count);
    - **gap closing** (Param, default 6 screen px, zoom-aware) bridges endpoint gaps shorter than the threshold before faces are found;
    - drag across regions to merge before filling;
    - the result is a new filled Shape under the strokes.
  - Both write permanent shapes (16 §3.8) and are checked by S12.
- **State page:** `states/shape-builder`. It shows: hover; a merge drag; remove; 500 faces; a gap just over and just under the threshold; self-intersecting input; an "approximated" result.
- **Tests:** the awkward-shapes set; property: the area of the kept faces equals the area of the union of the inputs minus the removed faces (tolerance 1e-6 relative).
- **Done when:** both tools pass S12 and the area property.
- **Commit:** `feat: shape builder and region fill with gap closing`

### Step 9.7 — G/R/S typed transforms, snap base (B), added snap points (A)
- **Goal:** Blender-style precise transforms (16 §3.9, V §2.4).
- **Files:**
  - `src/features/tools/modal-transform/machine.ts` (new): a `GestureMachine` (1.17) that uses the 2.11 snap session. It sits in `tools`, not `input`, because the core `input` layer may not import the snap session;
  - the keymap entries (`keymap.ts`, 1.18);
  - a readout in the canvas overlay (like the pen readout, 3.3);
  - `src/states/modal-transform-pages.tsx`.
- **DECISION NEEDED (added in consistency pass; new 9f) — the R key.** R is the Rectangle tool (2.7), so Blender's R for rotate clashes.
  - **Recommendation:** G and S start move and scale directly. Rotate starts with R **only while a G or S transform is running** (Blender also switches mode by pressing R mid-transform), or from Ctrl+K "Rotate (typed)". R on its own stays Rectangle.
- **Details:**
  - **G, R, S** start move, rotate and scale from the current pointer.
    - X/Y constrains to an axis (pressing it again gives the local axis);
    - typing a number, with maths (`120+40`, the 2.2 typed-maths parser), sets the exact amount;
    - Shift gives precision (1/10);
    - Ctrl toggles snapping;
    - Enter or click confirms; Esc or right-click cancels.
  - It works on objects, points (3.5), and selected copies (9.1), where it writes overrides (9.2).
  - Each transform is one undo step (S6, `store.gesture`). It re-applies from the start state every frame (D8). Adjust last action (2.17) offers the typed value.
  - **During a modal transform:**
    - **B** lets you click to choose the **base point** that snaps (V §2.4);
    - **A** adds the current snap target to a list, and the transform then snaps to the **average** of the marked targets. A target marked twice weighs double.
    - B and A are modal keys only, so they do not clash with the A tool key (Phase 3).
  - The readout shows `Move X 120 px`, the axis, the base point and the marked count.
- **State page:** `states/modal-transform`. It shows: each mode; an axis lock; typed maths; snap base chosen; 3 marked targets; a 100,000 px move; a rotated parent.
- **Tests:** browser: `G X 120 Enter` moves exactly 120; `G R 45 Enter` rotates exactly; Esc restores byte-identical; one undo per transform.
- **Done when:** all modes work, with snapping and typed values.
- **Commit:** `feat: typed move rotate scale with snap base and snap points`

### Step 9.8 — Quick Favourites (Q)
- **Goal:** your own small command menu (V §7).
- **Files:**
  - `src/features/input/favourites.ts` (new): command ids from the 1.18 registry, stored in idb-keyval as a user setting, not in the document;
  - an "Add to Quick Favourites" item in every context menu (ContextMenu, 2.1) and in Ctrl+K rows (`command-search.tsx`, 1.18);
  - `src/features/input/favourites-menu.tsx`: a Base UI Menu (`menu.tsx`, 0.7) opened at the pointer on Q.
- **Details:**
  - Up to 20 items, reorderable, and removable from the menu itself.
  - An empty state: "Right-click any command and choose Add to Quick Favourites".
  - Q is free in the 2.7 and Phase 3 keymaps (checked in the consistency pass); re-check `keymap.ts` when the step starts.
- **State page:** `states/favourites`. It shows: empty, 1 item, 20 items, a long command name, opening near a screen edge.
- **Tests:** browser: add, then Q, then run, works.
- **Done when:** it works from every menu.
- **Commit:** `feat: quick favourites menu`

---

## Part D — Effects, motion and later modifiers

### Step 9.9 — Feedback (trails) and backdrop blur
- **Goal:** the two effects that need more than the object itself (Z §1, S).
- **Files:**
  - `src/features/effects/blocks/feedback.ts` and `blocks/backdrop-blur.ts`: they fill block 10 (Feedback), registered in 6.19 as "coming in Phase 9", and add Backdrop blur, in the 6.12 effects `registry.ts`;
  - our own shaders in `src/features/effects/shaders/`, warmed at idle like every 6.12 filter variant.
- **Details:**
  - **Feedback:**
    - each frame is the previous frame × decay, plus an optional transform (zoom, rotate, shift), plus this frame;
    - it is **stateful**, so it uses `src/features/evaluator/sim-clock.ts` (8.11): computed from frame 0, with checkpoints of the feedback texture every 30 frames and invalidation on changes;
    - scrubbing and export are exact;
    - it runs only in the settled-art host (evaluator worker, 6.12) and the export worker (the 6.12 rule).
  - **Backdrop blur:**
    - blurs what lies under the object, inside its shape;
    - the settled-art host renders the layers below into a texture, then blurs and clips it;
    - radii are in document units × render scale (`units.ts`, 6.12).
  - **SVG export:** both become `<image>` (not exact as a filter; the 6.20 mapping table gains two rows).
  - **The three deferred looks (added in consistency pass; DECISIONS 6-9, 6.21):** add Trails (Feedback), Frosted glass and Glass refraction (Backdrop) to `src/features/presets/looks/`, and give the 6.18 Glass style preset its true backdrop blur.
- **Tests:** Feedback frames are identical by play, scrub and cold jump; preview equals export; the three looks pass the 6.21 golden and preview-equals-video checks.
- **Done when:** both work with no extra WebGL context, and the look picker holds all 33 looks.
- **Commit:** `feat: feedback trails and backdrop blur effects`

### Step 9.10 — Convolve extras and Lighting
- **Goal:** the remaining effect blocks (19 §2 Effects row).
- **Files:** `src/features/effects/shaders/convolve5.ts`, `median.ts`, `kuwahara.ts` and `lighting.ts` (new, our own GLSL, the 6.19 shader file pattern). Convolve 5×5, Median and Kuwahara extend block 8 (Sharpen / edges); Lighting replaces block 11's Bevel stand-in. All are registered in the 6.12 effects `registry.ts`, with Params as uniforms.
- **Details:**
  - **Convolve 5×5:** a kernel editor (a 5×5 number grid) plus presets (sharpen, emboss, edge).
  - **Median:** 3×3 and 5×5, by a sorting network.
  - **Kuwahara:** the basic 4-quadrant version (radius ≤ 8), plus an anisotropic option if the budget allows.
  - **Lighting:** a height map from alpha or luminance, normals by Sobel, a directional or point light, a diffuse plus specular term, and the light colour.
  - **Determinism:** fixed sampling, no zoom dependence, radii in document units (6.12 rules).
  - **SVG export:** `feConvolveMatrix` for 5×5 when exact (sRGB, edge mode matching), added to the 6.20 table; everything else becomes `<image>`.
- **Tests:** golden pixels per block; preview equals export; Draft half-resolution only while dragging (the 6.12 Draft rule).
- **Done when:** all four are in the Effects menu with "See an example".
- **Commit:** `feat: convolve 5x5, median, kuwahara and lighting effects`

### Step 9.11 — Save motion as a preset; the audio track
- **Goal:** reusable motion, and sound on the timeline (W §2.3, §3.11).
- **Files:**
  - `src/features/presets/motion-preset.ts` (new): a new item kind `'motion'` in the 4.20 asset catalog. It reuses the 4.20 "Save as preset" flow and library store (Append), rather than a second save path;
  - `src/features/timeline/audio-track.ts` (new);
  - `src/features/controllers/library/audio-level.ts` (new, registered in the 5.2 controller registry);
  - `src/features/document/types.ts` + `schema.ts` (additive): `DocumentV2.audio?: { asset: hash; offset: number; gain: number; muted: boolean }[]`, with the file stored by `putAsset` (1.6);
  - the export muxing in the export worker (`encode-core.ts`, 1.19, mediabunny);
  - `src/states/audio-track-pages.tsx`.
- **Details:**
  - **Save motion as preset:**
    - stores the selected object's keys and controllers as `{ paramPath, main, extras, keys relative to the base value }` under the catalog path "Motion";
    - applying it to another object matches by Param path, offsets by a time Param, and skips Params the target lacks, listing them in Adjust last action (2.17);
    - Append only (V §6).
  - **Audio track:**
    - drop an audio file (through the 3.13 drop routing) to add a track: decoded with `decodeAudioData`, peaks precomputed in a worker for the waveform, and drawn on the Phase 5 timeline canvas (`lanes-canvas.ts`, 5.14);
    - playback runs through WebAudio, locked to the transport (`sketch-host/transport.ts`, 5.17), with scrubbing silent by default;
    - video export muxes the audio (mediabunny);
    - the GIF and PNG exports ignore it.
  - **DECISION NEEDED (9e) — an audio level controller.**
    - **Recommendation:** yes, as an "Audio level" controller, with band All/Low/Mid/High, smoothing and gain. Levels are **precomputed per document frame** with an offline FFT, so it is exact on scrub and export.
    - Live mic input stays out of scope (P3).
- **State page:** `states/audio-track`. It shows: loading; a 2 h file (peaks capped); silence; clipping; a muted track; a long file name.
- **Tests:** the precomputed level at frame f is deterministic; exported video audio is in sync within 1 frame; a motion preset applies with offset.
- **Done when:** both features work, and video exports with sound.
- **Commit:** `feat: motion presets and an audio track with audio level controller`

### Step 9.12 — Later modifiers: Envelope warp, Scribble fill, Vector halftone, Intertwine
- **Goal:** the four storytold-inspired modifiers (U §4). We write our own, using Illustrator's behaviour as the reference.
- **Files:** `src/features/modifiers/library/envelope-warp.ts`, `scribble-fill.ts`, `vector-halftone.ts` and `intertwine.ts` (new). One modifier is one file in the 4.1 registry (and under the 4.1 purity lint), with View code and Fork for free (7.14).
- **Details:**
  - **Envelope warp:**
    - a 2×2 to 6×6 control mesh (handles on the canvas, the 4.1 `handles` spec) with bilinear or bicubic mapping;
    - curves are subdivided before mapping (`input: 'realised'`);
    - presets as parameter sets: Arc, Arch, Bulge, Flag, Wave, Fish, Rise, Squeeze, Twist.
  - **Scribble fill:**
    - a hatch zig-zag inside the shape;
    - Params: angle, spacing, overlap, curviness, stroke width, plus a variation for each;
    - seeded, and plotter-friendly.
  - **Vector halftone:**
    - dots, squares or lines on a grid (angle, cell);
    - size by tone from a referenced image (the 9.5 sampler through `ctx.image`), a gradient or any field controller;
    - output is an instance set.
  - **Intertwine:**
    - finds crossings (Paper `getIntersections`) and alternates over and under along each path;
    - cuts a gap (Param) in the under segment;
    - a "flip at crossing" click edits a per-crossing override (the 9.2 mechanism, keyed by crossing id).
- **Tests:** unit per modifier with seeds; preview equals export including SVG; the order-shuffle flag.
- **Done when:** each has "See an example".
- **Commit:** `feat: envelope warp, scribble fill, vector halftone and intertwine`

---

## Part E — Import and simulation

### Step 9.13 — PDF import (pdfjs-dist)
- **Goal:** open vector PDFs as editable shapes.
- **Files:**
  - `package.json`: `pdfjs-dist` (Apache-2.0; its NOTICE goes on the licence page);
  - `src/features/import/pdf.ts` (new), loaded lazily, with pdf.js's own worker copied by `scripts/vendor.mjs` into `public/vendor/pdfjs-dist@<ver>/` (generated, git-ignored, like clipper2 in 1.10);
  - a page picker dialog;
  - routed from drop and Open through the 3.13 entry points.
- **Details:**
  - `page.getOperatorList()` → a walker mapping `constructPath` and the fill and stroke ops to our `PathData` with styles. It handles clipping groups, which become clips (the 3.10/3.13 mapping).
  - Images → Image objects (9.4).
  - Text → Text objects (8.4) when the font is embedded and we can read it. Otherwise outlines through `page.commonObjs` glyph paths, or an image as the last resort.
  - The import report (`import-report.tsx`, 3.13) lists what was simplified.
  - The import is one undo step, with a 2,000-page cap and per-page batches.
- **Tests:** fixtures (an Illustrator PDF, a LaTeX figure, a scanned page); the geometry matches the pdf.js render pixel test within tolerance.
- **Done when:** vector PDFs import editable.
- **Commit:** `feat: pdf import`

### Step 9.14 — Lottie import
- **Goal:** bring motion from Lottie files.
- **DECISION NEEDED (9c) — the library.** 19 names no Lottie pick.
  - **Recommendation:** our own reader of Lottie JSON for a defined subset. It needs no dependency, because Lottie is plain JSON with a public schema (lottie-spec, MIT). This follows the "write SVG walker ourselves" precedent.
  - The alternative, parsing through lottie-web (MIT), would pull in its renderer only to read data.
- **Files:** `src/features/import/lottie.ts` (new); `tests/fixtures/lottie/`.
- **Details:**
  - **The subset:**
    - shape layers: rect, ellipse, star/polygon (the 2.13 primitives), path;
    - fill, stroke and gradient fill;
    - group transforms;
    - keyframes with bezier easing → our `Key`s (bezier-easing);
    - trim paths → Trim modifier (4.9);
    - repeater → Repeat, Transform layout (4.8);
    - precomps → groups;
    - solid and null layers.
  - **Unsupported**, reported in the import report: effects, expressions, text layers, track mattes beyond alpha, and 3D layers.
  - The frame rate and duration map to the document's.
- **Tests:** 5 fixtures (from the lottie-spec examples); first, middle and last frames match the reference PNGs within tolerance.
- **Done when:** the subset imports and plays.
- **Commit:** `feat: lottie import for shape animations`

### Step 9.15 — Image tracing (vtracer wasm)
- **Goal:** image → vector shapes (U §7: vtracer, not craft-trace).
- **DECISION NEEDED (9d) — how the wasm is built.**
  - **Recommendation:** build `visioncortex/vtracer` (MIT) `webapp` crate with wasm-pack at a pinned commit, **once**, and commit `vendor-wasm/vtracer@<ver>/vtracer_bg.wasm` with its glue and LICENSE. `scripts/vendor.mjs` copies it into `public/vendor/` (which is git-ignored, so the committed copy cannot live there). `scripts/build-vtracer.md` documents the rebuild. This keeps installs free of Rust.
- **Files:**
  - `src/features/import/trace.ts` (new): runs in a dedicated worker;
  - a Trace dialog (Base UI) with a before/after split preview.
- **Details:**
  - **Settings:**
    - colour or binary;
    - filter speckle;
    - colour precision;
    - layer difference;
    - mode spline or polygon;
    - corner threshold;
    - length threshold;
    - splice threshold;
    - hierarchy stacked or cutout.
  - **Stacked** mode is the default, because it avoids hairline gaps between neighbouring regions.
  - The output is a Group of Shapes, one undo step, with Adjust last action (2.17) exposing the settings.
  - **Comparison with craft-trace's ideas (U §7):**
    - trace 6 fixtures (logo, photo, pixel art, line art, gradient, scan);
    - check for gaps between regions and for wobbly edges;
    - if seams show, add a post-pass that snaps shared boundary points (our own small code: sub-pixel edges and shared curves are the craft-trace ideas);
    - record the findings in the phase report.
- **Tests:** the 6 fixtures; the area coverage of the traced result is ≥ 99.5% of the image for stacked mode; tracing a 2 MP image ≤ 3 s off the main thread.
- **Done when:** tracing is usable and the comparison is written.
- **Commit:** `feat: image tracing with vtracer`

### Step 9.16 — GPU simulation presets: reaction-diffusion and physarum
- **Goal:** the last presets (R #30 and physarum; P4).
- **Files:**
  - `src/features/particles/grid-sim.ts` (new): an RGBA32F ping-pong grid simulation on the Phase 8 GPU runner (8.12, its programs in the 4.6 shader cache) and `sim-clock` (8.11);
  - `src/features/presets/documents/reaction-diffusion.json` and `physarum.json` (4.21).
- **Details:**
  - **Reaction-diffusion (Gray-Scott):**
    - Params: feed, kill, diffusion A/B, speed (steps per frame), and a pattern preset (coral, mitosis, worms);
    - **seeded from a referenced shape or text**, rasterised into B;
    - the result is drawn through a palette gradient lookup (5.11 `lut-texture.ts`), or as contours (d3-contour) for vector export.
  - **Physarum:**
    - agents in the particle state textures (sensor angle, distance, turn, deposit) over a trail grid with diffuse and decay;
    - agents emit from a shape (the 8.14 point cache).
  - **Exactness:** fixed step, checkpoints and invalidation all come from `sim-clock` (P4 measured 0 bitwise differences).
  - Both are packages (7.13) with 3–6 exposed Params, a palette and a seed.
- **Tests:** scrub equals play; a 1024² reaction-diffusion step ≤ 0.1 ms on your machine (P4 measured about 0.056 ms); preview equals export; the preset rules suite (4.21).
- **Done when:** both presets ship in the picker.
- **Commit:** `feat: reaction-diffusion and physarum presets`

### Step 9.17 — Memory and the leak test
- **Goal:** 19 Phase 9 speed: images at shown size, and nothing leaks.
- **Files:** `perf/leak.spec.ts` (built in 0.5, extended in 1.21, 8.1, 8.11, 8.12 and 9.4). This step extends the same spec with the Phase 9 cycle; it does not add a second leak test.
- **Details:**
  - **The cycle:** open the L document plus 10 images, a PDF, a traced image, an audio file, a text object and a particle system. Scrub, export a PNG, then close. Repeat 10 times.
  - **It asserts:**
    - heap growth ≤ 10%;
    - `ImageBitmap` bytes back to baseline (`perf.owned`, 0.5);
    - object URLs revoked (a small wrapper counter beside `perf.owned`);
    - pdf.js documents destroyed;
    - `AudioBuffer`s released;
    - WebGL contexts ≤ 4 (`perf.contexts.live()`);
    - checkpoint rings freed, and font Faces destroyed (the Phase 8 assertions still run).
- **Done when:** the test passes in CI.
- **Commit:** `test: leak test covers images, bitmaps, object urls, pdf and audio`

---

## Phase gate checklist (final phase of the master plan)

- [ ] All step tests pass, and `npm run gate` is green (`npm run check` on every commit).
- [ ] Preview equals export for PNG, video (with audio), GIF, SVG and the web page, on override, bake, image, feedback, Lighting and simulation fixtures.
- [ ] **19's "done when":**
  - [ ] the override property test (survive source edits) passes;
  - [ ] the bake exactness test passes for every copy kind.
- [ ] Old projects render identically, including every fixture from Phases 0–8.
- [ ] **Budgets:**
  - [ ] hover hit ≤ 1 ms with 100,000 copies;
  - [ ] undo ≤ 100 ms after a bake of 10,000 shapes;
  - [ ] image decode at shown size;
  - [ ] picture cache ≤ 256 MB;
  - [ ] heap growth ≤ 10% over 10 cycles;
  - [ ] ≤ 4 WebGL contexts;
  - [ ] no task over 50 ms during PDF import or tracing (both in workers).
- [ ] **Complexity:**
  - [ ] overridden values carry a mark plus Revert and Apply to source;
  - [ ] Quick Favourites and tracing appear only on demand;
  - [ ] 4 regions with nothing selected.
- [ ] Whole-app break-ui pass, plus:
  - [ ] 500 overrides on one object;
  - [ ] dormant overrides;
  - [ ] a 16384² image;
  - [ ] a 300-page PDF;
  - [ ] a 2 h audio file;
  - [ ] a modal transform 100,000 px away.
- [ ] **Master-plan close-out:** every item in 19 §4 Phases 0–9 is ticked as built, or moved to §5 with a reason; the AA register and the licence page are complete.
- [ ] Phase report appended; the user's hands-on sign-off; one final commit.

## Risks

| Risk | Mitigation |
|---|---|
| path-bool is not mature enough | Re-check first; the own planar-face fallback is specified in 9.6 |
| Overrides drift when ids change | Stable `copyId`s from 4.5; dormant rather than deleted; property test |
| Stateful effects (Feedback) break scrubbing | Shared `sim-clock` (8.11) with checkpoints, tested identical by play, scrub and jump |
| Image memory | Stepped decode sizes, `close()` everywhere, leak test with `perf.owned` |
| The vtracer wasm build drifts | Pinned commit, committed artefact, documented rebuild |
| Lottie and PDF variety | Defined subsets, clear import reports, never silent loss |
| Audio sync in export | mediabunny muxing with sample-accurate offsets; a sync test at 1-frame tolerance |
| G/R/S clashes with the R tool key | Decision 9f in 9.7 |

## Phase report

*(Appended at the gate.)*
