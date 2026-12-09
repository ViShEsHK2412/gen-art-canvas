# Phase 6: Pencil, shape operations, full style and effects

**Goal (19 §4).** Hand sketching, complex shapes and finished looks. At the end you can sketch by hand and get clean curves with sharp corners, build complex shapes from simple ones, add glow, grain and print looks, and export plotter-ready lines.

**Sources.**
- Scope: 19 §4 Phase 6, §2 (picks, ports, licences), §3 (speed and complexity).
- Detail:
  - pencil: 16 §3.4, N §4.2, V §1.2 and §2.2, U §1.4;
  - kernel and booleans: 16 §2.2 and S12, O §1.7 and §2;
  - style: 17 §3, S Part A, U §2;
  - effects: 17 §4, S Part B and §3, Z §1;
  - plotter tools: Q;
  - exports: Y §5, AB §4 and §8;
  - complexity: AD (row "6 Pencil and style");
  - SVG import: T §3;
  - licences: AA.

**Uses from earlier phases** (names as [CONSISTENCY §1](CONSISTENCY.md); step that builds each):
- Document: `src/features/document/types.ts` `DocumentV2`, `DocObject`, `StyleStack` (already holds `clip`, `feather`, `offset`, `profile`, `align`, `paintAlong`, `dash.alignToCorners`, conic/`spread`/`space` paints), `ObjectRef`, `Modifier {id, kind, on, params, inputs}`, `schema.ts` — 1.1; `migrate.ts` — 1.2; `store.ts` `apply`/`gesture`, `ops.ts` — 1.3; `meta.ts` / `meta-registry.ts` (tier core/more) — 1.1, 1.7; `putAsset`/`getAsset` — 1.6.
- Geometry: `path.ts`, `flatten.ts`, `pack.ts` — 1.8; `kernel.ts` `GeometryKernel` with the S12 guard and `approximated`, `tests/fixtures/shapes/awkward.ts` — 1.9; clipper2-ts swap and clipper-lib removal — 1.10; `noise.ts` `createNoise` — 1.11; per-point `width`/`opacity`/`colour`/`time` — 3.8; `arclength.ts` + `src/vendor-ports/godot/curve2d.ts` — 4.7.
- Evaluator: `core.ts`, `demand.ts`, version channels `source/modifiers/style/transform/meta`, stages `geometry → styled → placed`, `copySeed = hash32(…)` — 1.12; `evaluator.worker.ts`, `client.ts` (draft, then `final` 150 ms after), `settled.ts`, `EvalRequest.quality: 'draft' | 'final'`, `EvalResult.timings` — 1.14; modifier pipeline stages — 4.2.
- Canvas: `src/features/canvas/picture-cache.ts` — 1.14; `display.ts` `setLive`, `live-layer.ts`, `overlay.ts` — 1.15; `src/lib/perf.ts` `contexts` — 0.5 (budget 1.22); HUD — 0.12.
- Input and tools: `src/features/input/pointer.ts` (capture, coalesced events, predicted for preview only), `gesture.ts` — 1.17; `commands.ts`, `keymap.ts` — 1.18; `src/features/tools/registry.ts` and tool strip — 2.7; Adjust last action (`{label, params, rerun(values)}` registered through `history.ts`, panel `src/features/canvas/adjust-last.tsx`) — 2.17.
- Style: `src/features/style/compile.ts` `compileStyle` — 1.13; `paint.ts`, `blend.ts` (12 modes; `add` kept as a legacy value), Style section `src/components/inspector/style-section.tsx` — 2.15; `gradient-bar.tsx`, `color-field.tsx` — 2.3.
- Modifiers and controllers: `src/features/modifiers/registry.ts` `ModifierDef`, modifier files in `src/features/modifiers/library/` — 4.1; Affect — 4.4; `curve.ts` + `CurveField` (`src/design-system/components/curve-field.tsx`) — 4.4; instance sets `src/features/canvas/gpu/instanced-mesh.ts` — 4.5; idle shader warm-up — 4.6; next-step bar Boolean ▾ — 4.18; asset catalog `src/features/presets/catalog.ts`, `library-store.ts` (idb-keyval; Phase 6 adds the `style` kind) — 4.20; "See an example" files `src/features/presets/examples/` — 4.22.
- SVG: `src/features/svg/write.ts` — 2.18; `src/features/svg/import/` (`clip-mask.ts`, `fallback.ts`, entry points) — 3.11–3.13; layer mask mode for SVG masks — 3.10.
- Export: `src/features/export/export.worker.ts`, `export-client.ts`, `encode-core.ts`, at most 2 frames in flight — 1.19; GIF single palette — 0.24; `src/lib/compose.ts` in the worker — 1.19.
- Layers panel: `src/components/layer-tree/` — 3.9. Palettes: `src/lib/palettes/riso.json` — 0.17. Licences: `src/lib/licences.json` — 0.6. Tests: preview-equals-export + `e2e/pixel/swiftshader-guard.ts` — 0.2; old-project fixtures — 0.3; reference docs and `perf/baselines.json` — 0.5.
- Layering (C-1, pending): effects is not a core feature, so the effects hosts are registered by the worker entries (`evaluator.worker.ts`, `export.worker.ts`) and by `app.tsx` for the live layer; core `style/` code receives the blur through the host, never by importing `effects/`.

**Order.** Each block of steps depends on the one before it:
0. dependencies (6.0, added in consistency pass);
1. pencil (6.1–6.8);
2. kernel and booleans (6.9–6.11);
3. effects runtime (6.12), which comes before the style steps because feather needs its blur;
4. style (6.13–6.18);
5. effects (6.19–6.21);
6. modifiers and plotter tools (6.22–6.23);
7. exports (6.24–6.26);
8. the phase-wide suites (6.27).

Every UI step follows the state workflow: state page, then break-ui, then fix, then wire.

---

## Steps

### Step 6.0 — Dependencies and licences (added in consistency pass)
- **Goal:** add the phase's packages through the proper route before any step uses them.
- **Files:** `package.json`; `src/lib/licences.json`; `research/notes/AA-library-register.md` (check rows only).
- **Uses (19 §2):** `pixi-filters`, `lazy-brush`, `fflate`, `png-chunks-extract`, `png-chunks-encode`, `png-chunk-text` (all MIT), and `d3-shape` (ISC) if 4.15 has not added it. These sit in 19's "add now" list, but no earlier step installs them, so check each first and add only what is missing. `paper-legacy` (`npm:paper@0.12.18`) moves from dev to runtime, because 6.9 makes it the rollback switch.
- **Tests:** `npm run check` passes; `npm run check:bundle` shows pixi-filters only in the worker and effects chunks; the licence page lists every package.
- **Done when:** installed, listed on the licence page, and the first-load budget (0.26) still holds.
- **Commit:** `chore: add phase 6 packages`

### Step 6.1 — Schema for Phase 6 fields
- **Goal:** add the Phase 6 fields that 1.1 does not already have, as additions to `schema.ts` with defaults, so old projects keep opening.
- **Already in 1.1 (not added again):** item `clip`, `feather` (σ, doc units) and `offset {x, y}`; stroke `align`, `dash.alignToCorners` and `profile`; gradient kind `conic`, `spread` and `space`; `StyleStack.effects` (an empty list until now). This step only gives them their Phase 6 metadata and turns them on.
- **Files:**
  - `src/features/document/types.ts` and `schema.ts` (additions with defaults):
    - `WidthProfile = {t, left, right}[]`, where a duplicate `t` means a step (only if 1.1 left the type open);
    - stroke `mode: 'solid'|'stamp'|'pattern'`, with `stamp{…}` and `pattern{…}`;
    - stroke `paintMapping: 'within'|'across'|'along'`, which replaces 1.1's `paintAlong` boolean;
    - `Paint` gains `image {source, fit, tile}` with `source.kind: asset|noise|pattern|object`;
    - `BlendMode` widens to the full 17 modes;
    - `ObjectBase.masks: [{source: ObjectRef, mode: alpha|luminance, invert}]`, which replaces 1.1's `mask: 'off'|'mask'|'inverted'`;
    - `StyleStack.effects: EffectNode[]`.
  - `src/features/document/migrate.ts` (upgrade rules):
    - `mask: 'mask' | 'inverted'` (v1 meaning: masks the object below) becomes a list of one entry with `invert` set to match, and 3.10's luminance or alpha mode if it is set;
    - `paintAlong: true` becomes `paintMapping: 'along'`.
  - `src/features/document/meta-registry.ts` (1.7): metadata for every new field.
- **Details:**
  - All new fields have defaults that match today's look.
  - `approximated` is not stored: it travels on kernel results (1.9) and reaches the layer row through the evaluator (6.10).
  - Every field gets Param metadata. Core vs More tiers follow AD (fill, stroke and width are core; offset, soften and masks are More).
  - Effect Params get the hint `varyPerCopy: false` (effects apply to the group, Z §1.2).
- **Tests:**
  - unit: zod round-trip for each new field;
  - unit: the mask and `paintAlong` upgrade rules;
  - fixtures: every `tests/fixtures/projects/*` opens and renders pixel-identical.
- **Done when:** the schema tests and the old-project render pass.
- **Commit:** `feat: add phase 6 style, effect and mask fields to the document`

### Step 6.2 — Pencil input and live preview
- **Goal:** a pencil (N) that captures every sample and draws instantly.
- **Files:**
  - new: `src/features/tools/pencil/{machine.ts,sampler.ts,preview.ts}`;
  - the tool's entry in `src/features/tools/registry.ts` (2.7) and its key (N) in `commands.ts` (1.18);
  - `src/states/pencil-tool/`.
- **Uses:** `lazy-brush` (MIT, added in 6.0); `src/features/input/pointer.ts` and `gesture.ts` (1.17).
- **Details:**
  - Capture, coalesced events (everywhere except iOS) and predicted events come from 1.17's `pointer.ts`; this step does not rebuild them. Predicted points are used **for the preview only** and are never committed.
  - Samples `{x, y, pressure, t}` are stored in document space. Samples < 0.5 screen px apart are dropped.
  - lazy-brush radius is in screen px, scaled by Smoothness (0 = off).
  - Stylus detection:
    - a stylus is `pointerType === 'pen'` with pressure that is not constant;
    - pressure is clamped to [0, 1] (Excalidraw #12875).
  - The preview is drawn on the overlay (`overlay.ts`, 1.15) once per rAF, built incrementally. The static scene is never re-rendered (S2).
- **State page:** `states/pencil-tool`: idle, drawing (mouse), drawing (pen with pressure), Shift straight run, near-start close glyph, tap dot, and a 10,000-sample stroke.
- **Tests:**
  - browser: a fast synthetic scribble keeps every coalesced sample;
  - browser: predicted points never appear in the saved samples;
  - perf: main-thread work ≤ 8 ms per frame while drawing at 4× CPU slow-down.
- **Done when:** S10 passes, and the state page has been through break-ui.
- **Commit:** `feat: pencil tool input and live preview`

### Step 6.3 — Fit pipeline and stroke corpus
- **Goal:** release turns the samples into a few clean Béziers (16 §3.4).
- **Files:**
  - new: `src/features/geometry/fit/{pencil-fit.ts,corners.ts}`;
  - `tests/fixtures/strokes/*.json`: about 30 recorded strokes (circle, square, star, the letters S, a and M, scribble, signature, spiral; each by mouse and by pen, zoomed in and out);
  - `src/features/geometry/fit/metrics.ts`.
- **Uses:** Paper `fit` (MIT, already a dependency; check that 1.9's Paper import set includes the fitter), `geo.simplify` (ours, Douglas–Peucker).
- **Details:**
  1. Simplify at `0.5 px / zoom`.
  2. Split at turns > 60°.
  3. Fit each span with Paper `fit`, with tolerance = `smoothness px / zoom` (Inkscape).
  4. Interior joins of a span get `mode: smooth`; split points get `corner`.
  - **Close:**
    - the end must be within `6 + 2√(0.8w) + 100/(1+(zoom/0.18)³)` screen px of the start, and the length must be > 4 × width (N §4.2, tldraw numbers used as an idea);
    - when both hold, the fit runs with `closed = true`.
  - **Tap** (moved < 4 screen px): a one-point dot, which cannot be resized.
  - **Shift:** a straight run from the last point, snapped to 15° steps. The mode only switches after the drag threshold.
  - The fit runs next to the geometry kernel in the evaluator worker. The preview stays on screen until the result arrives.
  - `metrics.ts` reports, per stroke:
    - point count;
    - the largest deviation from the raw samples (screen px);
    - corners kept;
    - overshoot (handle > 4 × chord, U §1.4);
    - fit time.
- **Tests:**
  - unit over the corpus:
    - a circle gives 4–8 points;
    - a square keeps 4 corners;
    - the largest deviation ≤ tolerance + 0.5 px;
    - no overshoot;
    - fit ≤ 30 ms for 5,000 samples;
  - browser: S1 (the shown result is where it lands).
- **Done when:** the corpus metrics pass and are stored as a `pencil-fit` entry in `perf/baselines.json` (0.5).
- **Commit:** `feat: pencil fitting with corner split and zoom-aware tolerance`

### Step 6.4 — Smoothing while drawing
- **Goal:** nothing jumps on release. This is Blender's converging window (V §1.2), written ourselves.
- **Files:** `src/features/tools/pencil/active-smooth.ts`.
- **Details:**
  - A window of the newest unsettled samples, capped at 64.
  - Every frame it does:
    1. corner detect (0.6 rad);
    2. pre-blur ×3;
    3. a fit with the same fitter as 6.3;
    4. resample;
    5. average with the previous fit.
  - Points that move < 0.1 px freeze and leave the window.
  - On release, the final fit is seeded from the frozen spans, so it matches the preview.
- **Tests:**
  - unit: the bounded cost (≤ 2 ms per frame for a 64-point window);
  - corpus: the largest gap between the last preview and the final path ≤ 1 screen px.
- **Done when:** the release jump is ≤ 1 px on every corpus stroke.
- **Commit:** `feat: pencil smooths while drawing`

### Step 6.5 — Smoothness and Adjust last action
- **Goal:** set smoothing before drawing or after (D7).
- **Files:**
  - `src/features/tools/pencil/options.tsx` (the Smoothness slider);
  - the pencil op registers with Adjust last action (2.17: `{label, params, rerun(values)}` through `history.ts`; panel `src/features/canvas/adjust-last.tsx`);
  - `src/states/pencil-adjust/`.
- **Details:**
  - The raw samples of the **last** stroke are kept until the next operation.
  - F9 shows Smoothness (error), Corner angle (30–150°, default 60) and Closed.
  - Each change re-fits the stroke and replaces that history entry (2.17's rule), so it stays one undo step.
- **State page:** `states/pencil-adjust`: default, extreme values, a stroke with 1 sample, a stroke with 10,000 samples, and stale (after another operation, so the panel is gone).
- **Tests:** browser: changing the corner angle re-fits; undo count stays 1 (S6).
- **Done when:** the re-fit is ≤ 100 ms for the largest corpus stroke.
- **Commit:** `feat: adjust last pencil stroke`

### Step 6.6 — curve_fit_nd gate (conditional port)
- **Goal:** decide on evidence whether to port Blender's fitter.
- **Trigger: port only if any of these holds after 6.3–6.5:**
  1. more than 10% of the corpus strokes fail the point-count or deviation rules;
  2. any corner case (square, star, M) loses a corner or gains a spurious one;
  3. any overshoot is found;
  4. your feel check says the curves are "not clean enough".
- **Files, if triggered:**
  - `src/vendor-ports/curve-fit-nd/{curve_fit_cubic.ts,curve_fit_cubic_refit.ts,curve_fit_corners_detect.ts}`;
  - a fitter switch in `pencil-fit.ts`.
- **Uses:** `ideasman42/curve-fit-nd` (BSD-3), ported **from upstream, never from Blender's GPL tree**, keeping all three copyright lines (DWANGO, Campbell Barton, Blender Foundation) plus `// Ported from ideasman42/curve-fit-nd@<commit> <path>`. Add it to `src/lib/licences.json`.
- **Details:**
  - Port `curve_fit_cubic_to_points_refit` and `curve_fit_corners_detect` (≈1,500 TS lines). Paper `fit` stays the comparison oracle.
  - A/B the two fitters on the corpus. Switch to the port only if it wins on every failed metric with no new failures.
- **DECISION NEEDED:** how to port.
  - Options: a TS port, or compiling the C to WASM.
  - **Recommendation: TS port.** It needs no toolchain, runs in the same worker, and is easy to debug.
- **Tests:** the corpus metrics with both fitters, and a fast-check property that the fit is finite and within the error bound.
- **Done when:** a written verdict ("not needed" or "ported, metrics improved") is in the phase report.
- **Commit:** `feat: port curve_fit_nd pencil fitter` (only if triggered)

### Step 6.7 — Pressure curve, width by angle, randomness
- **Goal:** pen pressure becomes width through a curve.
- **Files:**
  - `src/features/tools/pencil/pressure.ts`;
  - the Pressure section under More in the pencil options;
  - `src/states/pressure-curve/`.
- **Uses:** `CurveField` (`src/design-system/components/curve-field.tsx`) over `src/features/controllers/curve.ts` (both 4.4; the 5.15 curve editor shares the same maths); the optional per-point values (3.8).
- **Details:**
  - `w = base × curve(pressure) × angleFactor × random`.
    - `angleFactor = lerp(1, min, |sin(θ − nib)|)` (calligraphy).
    - Randomness is per stroke or per point, seeded from (doc seed, stroke id).
  - The widths are fitted as a 1-D profile over arc length into the stroke's `profile` knots (`WidthProfile`, 6.1), one per anchor, simplified to a tolerance.
  - The geometry stays an ordinary path. The look comes from 6.15.
- **DECISION NEEDED:** what width a mouse stroke gets.
  - Options: constant width, or pressure simulated from speed.
  - **Recommendation: constant.** No perfect-freehand dependency (19: "only if needed").
- **State page:** `states/pressure-curve`: linear, ease, step, flat 0, and curve points crowded together.
- **Tests:**
  - unit: profile fitting error ≤ 0.5 doc units;
  - unit: a seeded random gives identical results across runs;
  - unit: pressure > 1 is clamped.
- **Done when:** a recorded pen stroke reproduces its widths.
- **Commit:** `feat: pencil pressure curve and width by angle`

### Step 6.8 — Redraw section
- **Goal:** drawing over a selected path replaces that stretch (U §1.4; Illustrator's "Edit selected paths").
- **Files:** `src/features/tools/pencil/redraw.ts`.
- **Uses:** bezier-js `project` and `split` (1.9, as used by 3.1); `path.ts` `insertAfter`/`removePoint` (1.8) for id rules.
- **Details:**
  - The stroke is matched to a path when its start or end lies within 8 screen px of a selected path.
  - **Both ends on the path:** the stretch between the two projections is replaced. On a closed path, the arc with the smaller mean distance to the stroke is replaced.
  - **Start on an endpoint:** the path is extended.
  - **End on the other endpoint:** the path is closed.
  - Points outside the stretch keep their ids (S11), and new points get new ids.
  - The two joins are `smooth` if the turn is < 15°, otherwise `corner`.
  - The whole action is one undo step.
- **Tests:**
  - unit: ids are preserved;
  - browser: replace, extend and close on open and closed paths;
  - fixtures: a redraw on a path inside a rotated group.
- **Done when:** all three modes pass, and the redraw also works on a shape with modifiers (it edits the source path).
- **Commit:** `feat: pencil redraws a section of the selected path`

### Step 6.9 — Checked booleans in the kernel
- **Goal:** S12: booleans are exact, or the result says it is not. This **extends** 1.9's guard in `kernel.ts`; it does not build a second boolean path.
- **Already in 1.9:** `GeometryKernel.boolean()` with the finite-number check, the area check against Clipper2 with the op rules (union ≥ max and ≤ sum, intersect ≤ min, subtract ≤ a), the Clipper2 fallback with `approximated: true`, and the awkward-shapes collection.
- **Files:**
  - `src/features/geometry/kernel.ts` (the checks and the refit below);
  - `tests/fixtures/shapes/booleans/*` (the **boolean collection**, extending `tests/fixtures/shapes/awkward.ts`: overlapping circles, coincident edges, touching corners, self-crossing star, holes and even-odd, letter outlines taken from SVG, pencil corpus strokes, zero-area slivers, coordinates at ±1e6, near-parallel curves).
- **Uses:** Paper 1.0.0-rc.1 `paper/boolean`, clipper2-ts, and Paper 0.12.18 (`paper-legacy`, now a runtime dependency, 6.0) as the oracle and rollback.
- **Details:** what this step adds to `boolean()`:
  1. **More checks** on the Paper result:
     - its bounds lie within the operands' bounds plus ε;
     - the area tolerance becomes 0.5% + `perimeter × tol`, on copies flattened at 0.1 px (1.9 used a flat relative 1e-3).
  2. **Refit:** when Paper throws or a check fails, the Clipper2 result is refitted with the 6.3 fitter (corner-split) instead of `simplify`, and still carries `approximated: true`.
  - PathKit is not used (19 §5).
  - A `kernel.paperImpl: 'rc' | 'legacy'` switch keeps 0.12.18 as the rollback.
  - **Re-check at Paper 1.0 final** (added in consistency pass, 19 §4): when Paper 1.0 final ships, pin it, rerun the collection on it and on legacy, and record the result in the phase report (or the next phase report, if it ships later).
- **Tests:**
  - unit: the collection passes on rc and on legacy;
  - fast-check: random polygons and circles never return non-finite numbers;
  - unit: every fallback carries the flag.
- **Done when:** the collection passes and any listed approximations are written down.
- **Commit:** `feat: checked curve booleans with an approximated fallback`

### Step 6.10 — Live Boolean modifiers
- **Goal:** Union, Subtract, Intersect and Exclude as live modifiers.
- **Files:**
  - `src/features/modifiers/library/boolean.ts` (a `ModifierDef`, 4.1);
  - toolbar buttons and the Boolean ▾ entry in the next-step bar (4.18);
  - the "approximated" badge on the layer row (`src/components/layer-tree/`, 3.9), fed by a new `EvalResult.approximated: Id[]` list (`protocol.ts`, 1.14);
  - `src/states/boolean/`.
- **Details:**
  - Selecting shapes and choosing an op wraps them in a group carrying a Boolean modifier, which reads its children in order. Editing a child updates the result.
  - While an operand is being dragged, the result is computed in **draft** (`quality: 'draft'`) with Clipper2 polygons, and no badge is shown. Paper runs in the `final` request 150 ms after the drag stops (1.14's mailbox timer).
  - Results are cached by the operands' version channels (1.12).
- **DECISION NEEDED:** the form of a live boolean.
  - Options: a Boolean group now, or a cross-object "Boolean with" reference.
  - **Recommendation: the group now**, with "Boolean with" in Phase 7 as 19 plans.
- **State page:** `states/boolean`: each of the 4 ops, an empty result, an approximated result, 50 operands, and a hidden operand.
- **Tests:**
  - browser: editing a child updates the result;
  - perf: draft ≤ 50 ms and final ≤ 250 ms with 20 curved operands;
  - pixel: preview equals export.
- **Done when:** S12 is visible in the UI, and the badge's tooltip explains what "approximated" means.
- **Commit:** `feat: live boolean modifiers`

### Step 6.11 — Outline stroke, Offset, Flatten
- **Goal:** the remaining shape operations (16 §3.8).
- **Files:**
  - `src/features/modifiers/library/{outline-stroke.ts,offset.ts}`;
  - commands registered in `src/features/input/commands.ts` (1.18), with their ops in `src/features/document/ops.ts`;
  - only if `clipper-lib` is somehow still installed: `package.json`, `src/geo/geo.js` and `src/lib/libraries.json`.
- **Details:**
  - Both build on `GeometryKernel.outline()` and `offset()` (1.9) and their guard.
  - **Outline stroke:** Paper `outline()` then `unite()`. It respects `align`:
    - inside is intersected with the shape, giving an inset ring;
    - outside has the shape subtracted.
    - Dashes and width profiles come from the compile step.
  - **Offset:** Paper `offset(distance, join, miterLimit)`. Clipper2 `InflatePaths` is the checked fallback, marked approximated.
  - **Flatten:** bakes the live shape, modifiers and booleans into a plain Path as one undo step.
  - Each of these exists as a command and, except Flatten, as a modifier.
  - clipper-lib was swapped and removed in 1.10, behind its parity gate (with DECISION 1-B's opt-in legacy file for old sketches). This step only **confirms** that the 6.9 collection and the offset tests pass on clipper2-ts (19 §2); if 1.10's removal was postponed, it happens here, after those tests.
- **Tests:**
  - unit: offset ±d round trip on convex shapes;
  - unit: outline area against Clipper2;
  - sketch API: `geo.union/offset/outline` give the same results after any swap.
- **Done when:** the commands and modifiers pass, and the sketch library list (`src/lib/libraries.json`) is confirmed current.
- **Commit:** `feat: outline stroke, offset and flatten`

### Step 6.12 — Effects runtime and determinism
- **Goal:** one filter path in the live layer, the settled-art worker and the export worker (Z §1).
- **Files:**
  - `src/features/effects/{runtime.ts,seed.ts,units.ts,registry.ts}`;
  - `src/features/effects/hosts/{settled-host.ts,export-host.ts,live-host.ts}`, registered by `evaluator.worker.ts` (settled art, 1.14), `export.worker.ts` (1.19) and `app.tsx` (the live layer, 1.15). Worker entries and the app are composition roots, so neither `evaluator/` nor `export/` imports `effects/` directly (C-1).
- **Uses:** pixi-filters (MIT, 6.0), Pixi core filters, `pixi.js/advanced-blend-modes` (already imported by 2.15).
- **Details (the determinism rules):**
  - Never `ctx.filter`.
  - Every host calls `preference: 'webgl'`.
  - New WebGL contexts for effects are created only in the settled-art and export workers (19: WebGL context limit). The live layer reuses the main Pixi app's existing context for the dragged object's draft effects and never opens another. The total stays ≤ 4 on the `src/lib/perf.ts` `contexts` counter (0.5, budget 1.22), shown in the HUD (0.12).
  - The worker adapter is the same pattern as `sketch.worker.ts:686-695`. Textures come from `ImageBitmap`.
  - Pipeline: draw with Canvas2D → `Texture.from(offscreen)` → `sprite.filters` → render → `createImageBitmap`.
  - `seed.ts`: `seedFor(docSeed, objectId, copyId, frame, effectIndex)` → a uint32 integer hash, built on 1.12's `copySeed = hash32(docSeed, objectId, copyId, frame)` with `effectIndex` mixed in. Our shaders use uint hashes. pixi-filters' `fract(sin)` hashes are accepted (Z §1.2).
  - `units.ts`: radii are doc units × render scale, and `filter.resolution` = render scale. Blur `quality` is fixed per effect and never tied to zoom.
  - **Draft:** while you drag (`quality: 'draft'`, 1.14), `resolution × 0.5` with the same radii in doc units; the `final` request 150 ms after renders at full resolution.
  - Bounds grow by each block's `reach()`.
  - Effects on a Repeat apply to the copy set's texture (instance sets, 4.5), not to each copy.
  - Each filter variant is warmed at idle, with the same `requestIdleCallback` pattern as 4.6's shader cache.
- **Tests:**
  - unit: seeds are stable and differ per copy and per frame;
  - browser (SwiftShader): the same filter chain matches within 1/255 between the live and worker hosts;
  - unit: a 4× export blur equals the preview blur scaled.
- **Done when:** the parity test runs in CI and **fails if WebGL is unavailable** (0.2's `swiftshader-guard.ts`).
- **Commit:** `feat: shared effects runtime with deterministic seeds and units`

### Step 6.13 — Clip, soften, offset per item; stored stroke alignment
- **Goal:** shadows, glows and neon from the stack alone (S §1.3).
- **Files:**
  - `src/features/style/compile.ts` (1.13 already carries `clip`, `feather` and `offset` as fields; this step adds the draw-list op `layer {clip, inverseClip, blur σ, translate}` to `CompiledItem`);
  - the two drawers: `src/features/evaluator/settled.ts` (Canvas 2D, 1.14; also used by the export worker, 1.19) and `src/features/canvas/live-layer.ts` (Pixi, 1.15);
  - the Style section rows under More (`src/components/inspector/style-section.tsx`, 2.15);
  - `src/states/style-item/`.
- **Details:**
  - An item draws into an offscreen surface sized to its bounds + 3σ, is blurred through 6.12's BlurFilter (passed in by the effects host), then offset, clipped and composited.
  - `align` (stored since 1.1) is drawn here: the compile step draws it as a 2× stroke clipped inside or outside. Hit tests (2.6) use the real edge.
- **State page:** `states/style-item`:
  - drop shadow, inner shadow, outer glow, neon (3 items);
  - feather 0 and feather 500;
  - offset 100,000 px;
  - 20 items;
  - inside alignment on an open path (falls back to centre, with a note).
- **Tests:** pixel parity for each state against the Canvas2D and Pixi hosts; hit test on an inside-aligned stroke.
- **Done when:** the 4 classic looks need no effect block.
- **Commit:** `feat: clip, soften and offset per style item, stored stroke alignment`

### Step 6.14 — Paints: conic, OKLab, spread, along-stroke, image and generated
- **Goal:** the full Paint model (S §0.1, §1.2, §1.4).
- **Files:**
  - `src/features/style/paint.ts` (2.15) dispatches to new `src/features/style/paints/{gradient.ts,conic.ts,image-paint.ts,generated.ts}`;
  - the paint popover in the Style section and `src/design-system/components/gradient-bar.tsx` (2.3; its strip gains OKLab, as 2.3 planned);
  - `src/states/paint/`.
- **Uses:** culori (OKLab), `src/features/geometry/noise.ts` `createNoise` (FastNoiseLite, 1.11), Canvas `createConicGradient`, Pixi `FillPattern`; image files through `getAsset(hash)` (1.6).
- **Details:**
  - The paint kinds `conic`, `spread` and `space` are stored since 1.1; this step renders them. `image` is new in 6.1.
  - **Conic:** native in Canvas; a generated texture in Pixi.
  - **OKLab:** expanded into 32 sRGB stops.
  - **repeat and reflect:** pre-expanded across the bounds for Canvas; texture wrap in Pixi.
  - **Paint along a stroke** (`paintMapping: 'along'`): the outline is split into quads, replacing 1.13's 64 sampled slices. **Across** uses a gradient in the stroke's normal space.
  - **Image paint:** sources are an asset file, seeded noise, a pattern (dots, lines, checks), or an **owned** generator or sketch rendered to a texture per frame (time-dependent only when the source is).
- **DECISION NEEDED:** where a generator or sketch used as a paint lives.
  - Options: owned inside the paint, or a reference to a layer.
  - **Recommendation: owned**, made with a "Use as fill" command. A reference version comes with Phase 7.
- **State page:** `states/paint`: each kind, 64 stops, two stops at the same position, a missing image asset, a sketch that errors, and a 1×1 pattern tile.
- **Tests:**
  - pixel: preview equals PNG for every paint;
  - unit: the OKLab expansion stays within ΔE 1 of culori sampling;
  - perf: a sketch fill on a 4K export ≤ 3 s.
- **Done when:** every paint kind passes preview-equals-export.
- **Commit:** `feat: conic, oklab, image and generated paints`

### Step 6.15 — Variable width
- **Goal:** width profiles as filled outlines, with good joins.
- **Files:**
  - `src/vendor-ports/godot/line_builder.ts`;
  - `src/features/style/width-profile.ts`, which replaces the profile branch of `kernel.outline()` that 1.13's compile step calls;
  - the profile presets;
  - `src/states/width-profile/`.
- **Builds on:** 1.13 (a `profile` compiles to a filled outline), 3.8 (per-point width renders through the compile step) and 4.9 (the Variable width modifier). All three render through the new builder; none is rebuilt.
- **Uses:**
  - d3-shape `curveMonotoneX` for (t, w), so the width never overshoots;
  - the Godot `LineBuilder` port (MIT, `scene/2d/line_builder.cpp`, ≈500 TS lines, with its notice): the sharp limit → bevel, round precision and caps.
- **Details:**
  - Asymmetric `left` and `right`. A duplicate `t` means a step.
  - The outline is unioned with Clipper2 (non-zero) to remove self-overlap.
  - Presets: uniform, taper start, taper end, taper both, bulge, ink, and calligraphy.
  - Paper's `ProfilePath` is a cross-check only.
- **State page:** `states/width-profile`: each preset, width 0 at an anchor, 100 knots, a hairpin turn, and a closed path.
- **Tests:** unit: the outline is finite and has no notches at cusps (collection); pixel parity.
- **Done when:** pencil pressure (6.7), per-point width (3.8) and the Variable width modifier (4.9) render through it.
- **Commit:** `feat: variable width strokes with the Godot LineBuilder port`

### Step 6.16 — Dash corners, stamp mode, pattern along path
- **Goal:** three stroke looks from U §2 and V §1.3.
- **Files:**
  - `src/features/style/{dash.ts,stamp.ts,pattern-along.ts}` (`dash.ts` takes over the dash branch of 1.13's compile step);
  - `src/states/stroke-mode/`.
- **Uses:** the Godot Curve2D port (`src/vendor-ports/godot/curve2d.ts` and `src/features/geometry/arclength.ts`, 4.7); instance sets (`src/features/canvas/gpu/instanced-mesh.ts`, 4.5) for stamps.
- **Details:**
  - **Dash corners** (`dash.alignToCorners`, stored since 1.1; the Dash modifier of 4.9 gets the same switch): for each run between corners, of length L:
    - `n = max(1, round(L/period))`;
    - the pattern is scaled by `L/(n·period)`;
    - each run starts and ends with a half dash, so the corners sit inside dashes.
  - **Stamp:**
    - a dot or a square (an object reference waits for Phase 7);
    - placement by count per segment, spacing (% of size) or density;
    - alignment to the path or fixed;
    - seeded random size, rotation, opacity and hue.
    - Live: drawn as instanced copies. Export: fills.
  - **Pattern along path:** an owned tile group is bent along the path (x → arc length, y → normal), in stretch, add-space or repeat mode.
- **State page:** `states/stroke-mode`: each mode, a dash longer than the path, 100,000 stamps (shows the copy warning), and an empty tile.
- **Tests:** unit: dash corners land on every corner of a square and a star; pixel parity; 20,000 stamps at 60 fps.
- **Done when:** all three export to SVG as outlines and fills.
- **Commit:** `feat: corner-aligned dashes, stamp strokes and pattern along path`

### Step 6.17 — All 17 blend modes and the mask list
- **Goal:** the 16 W3C modes plus `add`; masks as an invertible list (V §1.4).
- **Files:**
  - `src/features/style/blend.ts` (2.15: 12 modes, with `add` as a legacy value; this step adds hue, saturation, color, luminosity and a real `add`, per DECISION 2e);
  - `src/features/effects/shaders/hue-blend.ts` (≈30 lines, W3C non-separable formulas);
  - `src/lib/compose.ts` (the mask list; it runs in the export worker since 1.19);
  - the mask list UI in the Layer section of the inspector (2.4);
  - `src/states/mask/`.
- **Details:**

  | Mode | Canvas2D | SVG | Pixi |
  |---|---|---|---|
  | normal, multiply, screen | native | `mix-blend-mode` | native |
  | add | `lighter` | `plus-lighter` / `feComposite arithmetic` | `add` |
  | overlay, darken, lighten, color-dodge, color-burn, hard-light, soft-light, difference, exclusion, saturation, color, luminosity | native | native | advanced import (`useBackBuffer`) |
  | hue | native | native | our filter |

  - Pixi-only modes are not offered. Everything blends in sRGB.
  - If Pixi's fixed-function multiply or screen differ over transparent pixels, route them through the advanced filter.
  - **Masks:** `masks` entries `{source: ObjectRef, mode: alpha|luminance, invert}` (6.1), combined by intersection. SVG export (`write.ts`, 2.18) writes nested `<mask>`s.
- **DECISION NEEDED:** how the masks in a list combine.
  - Options: intersect only, or a mode per entry.
  - **Recommendation: intersect only** (V's inference). Add, subtract or intersect per entry can come later if art needs it.
- **State page:** `states/mask`: 0, 1 and 8 masks, an inverted mask, a mask source deleted, and a mask 100,000 px away.
- **Tests:** pixel: each mode × {opaque, transparent backdrop}, live against the worker and against SVG (resvg later); the mask migration fixture.
- **Done when:** all 17 modes and the mask list match across hosts.
- **Commit:** `feat: all 17 blend modes and a mask list per layer`

### Step 6.18 — Style presets
- **Goal:** saved Styles that fit any shape (U §7).
- **Files:**
  - `src/features/presets/styles/{unit-box.ts,built-ins.ts}`;
  - the `style` item kind in the asset catalog (`src/features/presets/catalog.ts`, 4.20, which reserved it for Phase 6);
  - the Style ▾ menu (and the next-step bar's Style ▾, 4.18);
  - `src/states/style-preset/`.
- **Uses:** the user library in `library-store.ts` (idb-keyval, 4.20); no new store.
- **Details:**
  - Gradient handles, offsets, feathers and widths are stored in unit-box space (relative to the bounds; widths relative to the short side, with an absolute option).
  - Applying a preset copies it.
  - Built-ins: neon, riso, ink, glass. Glass here is a 20% white fill, a highlight stroke and grain; true backdrop blur is Phase 9.
  - Thumbnails come from the export renderer.
  - Linking styles is Phase 7 (7.13).
- **State page:** `states/style-preset`: empty user list, 200 presets, a long name, applying to a 1×1 shape and to a 16384 shape.
- **Tests:** unit: unit-box mapping; pixel: a preset on a square vs on a wide ellipse looks proportionate.
- **Done when:** the 4 built-ins apply cleanly to every fixture shape.
- **Commit:** `feat: style presets stored in unit-box space`

### Step 6.19 — Effect blocks
- **Goal:** the blocks as a registry, with our 2 shaders and the Glitch rebuild.
- **Files:**
  - `src/features/effects/blocks/*.ts`, one per block, each with `{params, build(), reach(), svg() | null}`;
  - `src/features/effects/shaders/{morphology.ts,warp-extras.ts}`;
  - `src/features/effects/looks/glitch.ts`;
  - the Effects section (its own inspector section, 2.4);
  - `src/states/effects/`.
- **Mapping (Z §1.3):**

  | # | Block | Built on | Phase |
  |---|---|---|---|
  | 1 | Generate | seeded FastNoiseLite CPU texture + `TilingSprite` (Bayer, dot and line screens); animated: Pixi `NoiseFilter` (seed passed) and `SimplexNoiseFilter` (offsets as seed) | 6 |
  | 2 | Blur | Pixi `BlurFilter` (fixed quality); `KawaseBlur`, `MotionBlur`, `ZoomBlur`, `RadialBlur`, `TiltShift` | 6 |
  | 3 | Colour matrix | Pixi `ColorMatrixFilter` | 6 |
  | 4 | Curves / gradient map | `ColorMapFilter` (CPU-baked LUT), `ColorGradientFilter` | 6 |
  | 5 | Move image | sprite transform; `RGBSplitFilter` | 6 |
  | 6 | Warp | `DisplacementFilter`, `PixelateFilter`, `TwistFilter`, `BulgePinchFilter` + **our Warp extras** (polar/kaleidoscope, barrel, hex cells) | 6 |
  | 7 | Grow / shrink | **our Morphology** (separable square dilate/erode, 2 passes) | 6 |
  | 8 | Sharpen / edges | `ConvolutionFilter` 3×3, `EmbossFilter` | 6 (5×5, median and Kuwahara: 9) |
  | 9 | Composite | blend modes (6.17), `AlphaMask`, erase | 6 |
  | 10 | Feedback | ping-pong `RenderTexture` | 9 |
  | 11 | Lighting | `BevelFilter` look now (raster); own shader later | 9 |

- **Glitch:** pixi-filters `GlitchFilter` uses the DOM and `Math.random`, so it is rebuilt as Generate (stepped value noise, `seedFor(…, frame)`) → Displacement (x only) + RGBSplit. Params: slices, amount, split, steps.
- **DECISION NEEDED:** the Morphology kernel.
  - Options: a square kernel, or a round one (jump-flood distance field, U §3.1).
  - **Recommendation: square now.** It is SVG-exact as `feMorphology`. Add a round mode (raster in SVG) only if sticker outlines look faceted.
- **DECISION NEEDED:** how effects are edited in Phase 6.
  - Options: a linear stack of blocks and looks, or a free in/in2 graph.
  - **Recommendation: a linear stack.** Each look is a small internal graph with 3–5 exposed Params. Free graph editing waits for the Phase 7 node graph.
- **State page:** `states/effects`: empty, 1 block, 12 blocks, one block off, a seed-driven block while scrubbing, a WebGL context lost, and a radius of 0 / 1,000.
- **Tests:**
  - per block: SwiftShader parity live = worker ≤ 1/255;
  - seeded blocks are stable across runs;
  - Glitch is identical over 3 runs;
  - perf: an M-document effect stack in Draft ≤ 8 ms of GPU per frame.
- **Done when:** blocks 1–9 pass, and 10 and 11 are registered as "coming in Phase 9".
- **Commit:** `feat: effect blocks on pixi-filters with morphology and warp shaders`

### Step 6.20 — SVG filter export and import
- **Goal:** keep vectors when they are exact; otherwise rasterise only that object (S §3.3).
- **Files:**
  - `src/features/svg/filters-export.ts`, `filters-import.ts`;
  - `src/features/svg/write.ts` (2.18);
  - `src/features/svg/import/clip-mask.ts` and `fallback.ts` (3.13; masks and the filter fallback).
- **Details:**

  | Block | SVG | Exact? |
  |---|---|---|
  | Generate | `feImage` (our texture as a data-URI PNG) | yes |
  | Blur (Gaussian) | `feGaussianBlur` | near |
  | Colour matrix | `feColorMatrix` | yes |
  | Transfer | `feComponentTransfer` (per channel only) | yes; a 3-D LUT is raster |
  | Move | `feOffset` (translate only) | partial |
  | Warp | `feDisplacementMap` (displace mode) | partial; others raster |
  | Morphology | `feMorphology` | yes |
  | Convolve 3×3 | `feConvolveMatrix` | yes |
  | Composite | `feBlend`, `feComposite` | yes |
  | pixi-filters looks, Feedback, Lighting | — | raster |

  - Every `<filter>` gets `color-interpolation-filters="sRGB"`, user-space units, and a region equal to the bounds + reach.
  - If any node in an object's chain is not exact, that object (with its effects) becomes an `<image>` at the export DPI.
  - Style: clip, feather and offset become `<clipPath>` + `feGaussianBlur` + `feOffset`; conic becomes `<pattern><image>`.
  - **Import:**
    - `feGaussianBlur` → Blur;
    - `feDropShadow`, and the classic offset + blur + flood + composite + merge chain → a shadow style item;
    - `feColorMatrix` → Colour matrix;
    - anything else keeps the Phase 3 image fallback (3.13);
    - `mask` → a mask-list entry (3.13 mapped it to the single layer mask; it now writes `masks`).
- **DECISION NEEDED:** does Gaussian blur count as exact?
  - **Recommendation: yes**, within the tolerance test. Otherwise every shadow and feather exports as raster.
- **Tests:**
  - round trip: our SVG re-imports to the same Style;
  - pixel: the exported SVG rendered in Chromium matches the PNG within tolerance;
  - import fixtures for drop shadows from Figma and Illustrator.
- **Done when:** the SVG preview-equals-export check passes for every look.
- **Commit:** `feat: svg filter export mapping and filter import`

### Step 6.21 — The 30 look recipes
- **Goal:** finished looks as presets (S §2.3, 17 §4).
- **Files:**
  - `src/features/presets/looks/*.json`;
  - the Look picker with thumbnails;
  - `src/states/look-picker/`;
  - vendored riso-colors data (`src/lib/palettes/riso.json`, MIT, 0.17).
- **Details:**
  - The looks: drop shadow, inner shadow, outer glow, inner glow, neon, bloom, film grain, paper, chromatic aberration, duotone, gradient map, posterize, 1-bit, ordered dither, halftone, pixelate, edge ink, emboss/sharpen, kaleidoscope, liquid, glitch, motion blur, vignette, sticker outline, CRT, riso print (with riso inks), watercolour, tilt-shift, old film, plus one more (see the decision).
  - Each look exposes 3–5 Params and is marked "vector" or "raster in SVG".
- **DECISION NEEDED:** three of S's recipes cannot be built yet.
  - Trails needs Feedback, and frosted glass and glass refraction need Backdrop; all three are Phase 9.
  - **Recommendation:**
    - ship the 29 buildable looks above;
    - add **glare streaks** (V §5) as the 30th;
    - offer **Bevel** and **Cross-hatch** (pixi-filters, raster-only) as extras;
    - add trails and glass in Phase 9.
- **State page:** `states/look-picker`: 30 thumbnails, still rendering, a failed thumbnail, and search with no results.
- **Tests:** pixel golden per look (PNG); preview equals video for the animated looks (grain, glitch, old film).
- **Done when:** every look matches across preview and all exports.
- **Commit:** `feat: thirty look presets`

### Step 6.22 — Phase 6 wave modifiers
- **Goal:** Offset along normal, Pucker/Bloat, Zig-zag (17 §1.3).
- **Files:** `src/features/modifiers/library/{offset-normal.ts,pucker-bloat.ts,zig-zag.ts}` (`ModifierDef`s, 4.1, with Affect, 4.4), each with a "See an example" in `src/features/presets/examples/` (4.22).
- **Details:**
  - **Offset along normal:** points are moved along the normal (bezier-js `normal`) by an amount, shaped by Affect.
  - **Pucker/Bloat:** anchors move toward or away from the centroid by `amount%`, with the handles moving the opposite way (AE semantics, our own code).
  - **Zig-zag:** size, ridges per segment, corner or smooth points.
- **Tests:** unit: point ids are stable; fast-check: finite on every fixture shape; pixel parity.
- **Done when:** all 3 pass, and each has an example.
- **Commit:** `feat: offset along normal, pucker and bloat, zig-zag modifiers`

### Step 6.23 — Plotter tools
- **Goal:** plotter-ready lines (Q, AA §2).
- **Files:**
  - `src/vendor-ports/vpype/{linesort.ts,linemerge.ts,reloop.ts,squiggles.ts,line-index.ts}`;
  - `src/vendor-ports/occult/occult.ts`, `src/vendor-ports/deduplicate/deduplicate.ts`, `src/vendor-ports/hatched/hatch.ts`;
  - the modifier wrappers `src/features/modifiers/library/{line-sort.ts,line-merge.ts,dedupe.ts,reloop.ts,occult.ts,squiggles.ts,hatch.ts}` (Phase 9's 9.5 extends `hatch.ts`);
  - the "Lines only (plotter)" option in the SVG export (`write.ts`, 2.18) and `src/features/export/export-dialog.tsx`.
- **Uses:**
  - vpype, hatched, occult and deduplicate (all MIT; the notice and `// Ported from` line in each file);
  - rbush in place of the KD-tree;
  - Clipper2 open-path difference in place of shapely (occult).
- **Details:**
  - Line sort: greedy + 2-opt, flip allowed.
  - Line merge: tolerance and no-flip.
  - Dedupe: tolerance.
  - Reloop.
  - Hidden-line removal: later closed shapes hide earlier lines.
  - Squiggles: amplitude, period, seeded noise.
  - Hatching: diagonal and circular, by spacing and angle. Hatching by brightness comes in Phase 9.
  - A pen-up travel readout.
- **DECISION NEEDED:** an SVG export option "Lines only (plotter)" that drops fills and effects.
  - **Recommendation: yes.** It is small, and it delivers "export plotter-ready lines".
- **Tests:**
  - unit: line sort reduces travel on a fixture by ≥ 30%;
  - unit: occult on overlapping squares matches expected segments;
  - unit: dedupe removes exact and reversed duplicates.
- **Done when:** a Repeat + occult + sort document exports a clean SVG.
- **Commit:** `feat: plotter tools ported from vpype, occult and deduplicate`

### Step 6.24 — PNG metadata and drop-to-restore
- **Goal:** the seed and settings travel inside the PNG (Y §5).
- **Files:**
  - `src/features/export/png-meta.ts`;
  - `src/features/project-io/png-restore.ts`;
  - the restore dialog;
  - `src/states/png-restore/`.
- **Uses:** png-chunks-extract, png-chunks-encode, png-chunk-text (MIT, 6.0).
- **Details:**
  - A `tEXt` chunk under the keyword `gen-art-canvas` holds JSON with non-ASCII escaped as `\uXXXX`. The chunk is written in the export worker (`encode-core.ts`, 1.19).
  - Dropping a PNG (through 3.13's drop routing in `src/features/input/`) reads the chunk and offers to "Open as new project" (through `fromProject`, 1.6, so `migrate.ts` handles older documents) or "Apply seed and settings". A PNG with no chunk falls through to an image import.
- **DECISION NEEDED:** what the chunk holds.
  - **Recommendation:**
    - always: the app version, doc seed, artboard, frame, preset id and changed Params;
    - also the full document JSON when it is ≤ 1 MB, with assets referenced by hash only.
- **State page:** `states/png-restore`: a valid chunk, a newer app version, a corrupt chunk, no chunk, and a 1 MB document.
- **Tests:** unit: round trip with non-ASCII names; browser: drop to restore reproduces a pixel-identical render.
- **Done when:** an export → drop round trip is exact.
- **Commit:** `feat: png exports carry their settings and restore on drop`

### Step 6.25 — Zip with fflate
- **Goal:** PNG sequences without the folder picker, and project bundles.
- **Files:** `src/features/export/zip.ts` (runs in the export worker), `src/features/project-io/bundle.ts`, `src/features/export/export-dialog.tsx`.
- **Uses:** fflate (MIT, 6.0).
- **Details:**
  - **PNG sequence:** when `showDirectoryPicker` is missing, a streamed `Zip` + `ZipPassThrough` (store only) goes to a save-file stream, or to a Blob download.
  - **Bundle:** the document plus its asset files (`assets/<sha256>.<ext>`, 1.6), deflated. This is the zip that 1.6 promised for single-file saves with assets. "Open bundle" reads it back.
- **State page:** the export dialog shows the zip fallback note and the bundle option.
- **Tests:** browser (Firefox project): a 120-frame sequence zips; a bundle round-trips byte-exact.
- **Done when:** both work without File System Access.
- **Commit:** `feat: zip png sequences and project bundles with fflate`

### Step 6.26 — Export with effects stays within 2 frames in flight
- **Goal:** fast export with no long tasks (AB §8), now that effects run in export. This **extends and verifies** 1.19; it does not rebuild it.
- **Already in 1.19:** the export worker, encoding off the main thread, and at most 2 frames in flight (the main thread waits on the worker's `await source.add()` acknowledgement).
- **Files:** `src/features/export/export.worker.ts`, `encode-core.ts` (1.19).
- **Details (what this step adds):**
  - Two `OffscreenCanvas` buffers ping-pong inside the worker: frame i+1 renders (with effects) while frame i encodes.
  - `await source.add()` stays the backpressure.
  - The GIF, PNG-sequence and new zip (6.25) writers obey the same gate.
  - Effects use the export host from 6.12.
- **Tests:**
  - perf: the in-flight counter never exceeds 2;
  - perf: 1080p60 at least real time;
  - perf: a 4K PNG with effects ≤ 3 s;
  - perf: no main-thread task > 50 ms during export.
- **Done when:** the budgets pass on the M reference document with 5 effects.
- **Commit:** `perf: export with effects keeps at most two frames in flight`

### Step 6.27 — Phase suites and the complexity pass
- **Goal:** the cross-cutting checks.
- **Files:**
  - `e2e/phase6/*.spec.ts`;
  - `e2e/pixel/` additions to the preview-equals-export spec (0.2);
  - `perf/phase6/*`;
  - Playwright CI flags `--use-angle=swiftshader --enable-unsafe-swiftshader` (already set by 0.2; confirm).
- **Details:**
  - The preview-equals-export matrix (PNG, video, GIF, SVG, web page) × every look, style state and boolean.
  - The test **fails if WebGL2 is missing or skipped** (0.2's `swiftshader-guard.ts`).
  - The Style section shows fill, stroke and width first, and everything else under More. Effects are their own section.
  - Runs under `npm run gate`.
- **Tests:** the matrix, the boolean collection, the pencil corpus, the old fixtures, the leak test with effect textures.
- **Done when:** every row of the gate below is green.
- **Commit:** `test: phase 6 parity, perf and complexity suites`

---

## Phase gate checklist

1. [ ] Every step's tests pass, and `npm run check` and `npm run gate` are green.
2. [ ] **Pencil:**
   - strokes become few clean points;
   - a circle gives 4–8 points, and a square keeps 4 corners;
   - the release jump is ≤ 1 px;
   - the curve_fit_nd verdict is recorded.
3. [ ] **Booleans:**
   - the boolean collection passes on Paper rc and on legacy;
   - every fallback is marked "approximated";
   - clipper-lib is confirmed removed (1.10), with `libraries.json` current.
4. [ ] **Looks:** every look matches across preview and PNG, video, GIF, SVG and web page on SwiftShader, and the test fails if skipped.
5. [ ] Old projects render pixel-identical, including the mask migration.
6. [ ] **Speed:**
   - drawing ≤ 8 ms per frame;
   - Draft effects (half resolution, only while dragging) ≤ 8 ms GPU per frame;
   - boolean draft ≤ 50 ms and final ≤ 250 ms;
   - 4K PNG ≤ 3 s;
   - video at least real time;
   - ≤ 2 frames in flight;
   - ≤ 4 WebGL contexts;
   - no regression over 20%.
7. [ ] **Complexity:** with nothing selected, 4 regions; Style has ≤ 5 core rows + More; the pressure curve is under More.
8. [ ] **Break-ui, whole app:**
   - 1×1 and 16384² artboards;
   - 50 layers with effects;
   - a layer 100,000 px away with a shadow;
   - DPR 3;
   - a 320×200 panel;
   - 20 style items;
   - 100,000 stamps.
9. [ ] Licence page entries: the Godot LineBuilder port, vpype, hatched, occult, deduplicate, pixi-filters, fflate, png-chunks, lazy-brush, and curve-fit-nd if it was ported.
10. [ ] The phase report has been appended, and your hands-on sign-off received.

## Risks

| Risk | Mitigation |
|---|---|
| Paper 1.0.0-rc.1 regressions (days-old packaging) | Pinned exactly; the legacy 0.12.18 switch; the collection runs on both; re-check at 1.0 final |
| Pixi fixed-function multiply/screen differ from W3C over transparency | Parity test per mode; route through the advanced filter if they differ |
| `fract(sin)` hashes in CRT and OldFilm differ across GPUs | Accepted for personal use (Z §1.2); vendor the filter and swap in a uint hash if it matters |
| WebGL context limit with effects plus Pixi sketches | New effect contexts only in the 2 workers; the live layer reuses the main Pixi context; the `contexts` counter (0.5, 1.22) in the HUD; context-loss state page |
| Feather and effects on huge objects (16384², offset 100,000 px) | Bounds + reach clipped to the visible area; the 16 MP cap; bands above it (19 §5) |
| The pencil fit is not clean enough | The 6.6 gate with measurable triggers and the curve_fit_nd port |
| Variable-width outlines self-overlap or notch | Clipper2 union; Paper `ProfilePath` as a cross-check; hairpins in the collection |
| SVG blur differs between browsers | Blur marked "near"; tolerance test; the "exact" verdict recorded (6.20 decision) |
| clipper2-ts maturity (about a year old) | clipper-lib was removed in 1.10 only after its parity gate; 6.9 and 6.11 re-test on clipper2-ts; rollback documented |
| Scope creep (per-item modifiers, Feedback, Backdrop) | Not in 19's Phase 6: per-item modifiers are noted for later; Feedback and Backdrop are Phase 9 |

## DECISION NEEDED (summary)

Numbered 6-1 … 6-11 in [DECISIONS.md](DECISIONS.md).

| # | Decision | Recommendation |
|---|---|---|
| 1 | curve_fit_nd: TS port or WASM, if triggered (6.6) | TS port |
| 2 | Mouse width: constant or simulated pressure (6.7) | Constant |
| 3 | Live boolean form (6.10) | Boolean group now; "Boolean with" in Phase 7 |
| 4 | Generator or sketch paint: owned or referenced (6.14) | Owned, via "Use as fill" |
| 5 | Combining the mask list (6.17) | Intersect only |
| 6 | Morphology kernel (6.19) | Square (SVG-exact); round later if needed |
| 7 | Effects editing (6.19) | Linear stack plus looks; graph in Phase 7 |
| 8 | Gaussian blur counted as SVG-exact (6.20) | Yes, tolerance-tested |
| 9 | The 3 looks that need Feedback or Backdrop (6.21) | 29 now plus glare streaks; Bevel and Cross-hatch as extras |
| 10 | "Lines only (plotter)" SVG option (6.23) | Yes |
| 11 | PNG chunk contents (6.24) | Settings always; full document if ≤ 1 MB |
