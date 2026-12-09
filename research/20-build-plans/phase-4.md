# Phase 4: Modifiers

**Goal (19 §4).** The first generative payoff: one thing becomes many. You draw a shape, then make a grid, ring, spiral, scatter or Voronoi of it, applied to all of it or to just part of it.

**Sources.** 19 §4 Phase 4 is the scope, and 19 wins any disagreement. The detail comes from 17 §1–2, P (catalogue, P1 build order), Q §2 (port sources), R §3 and §6, V §1.5, §2.3, §3.1–3.2 and §6, W §2.2–2.3, §3 and §4, AB §6, AD §2, §7–9, X §3.6 and V10–V11, and AA (licences).

**Uses from earlier phases** (names as in [CONSISTENCY §1](CONSISTENCY.md); the step that builds each):
- `DocumentV2`, `DocObject`, `Param<V> {value, main, keys?, extras}`, `Controller`, `Extra`, `Modifier {id, kind, on, params, inputs}` (`modifiers: []` until now), `ObjectRef`, `ParamPath` (`paths.ts`), `ParamValue` in `src/features/document/types.ts` and `schema.ts`: 1.1.
- `ParamMeta` (`meta.ts`; `tier: 'core' | 'more'`, `softRange`, `varyPerCopy`): 1.1; `meta-registry.ts` and the shared resolver `resolve.ts` `resolveParam(param, meta, ctx)` with its controller dispatch table: 1.7.
- `store.ts` (`apply`, `gesture`, `undo`), `ops.ts`, `history.ts`: 1.3; `session.ts` (selection `{ids}`): 1.2, 2.8; `use-doc.ts`, `frame-dispatch.ts`: 1.5.
- Path model `PathData`/`PathPoint` with permanent ids (`path.ts`), `flatten.ts` (zoom-step tolerance), `pack.ts`: 1.8; `kernel.ts`, `scene-index.ts` (rbush): 1.9 (point search, 2.5); `noise.ts` `createNoise(seed)` `{fractal, cellular, warp}` and `loopNoise`: 1.11.
- Evaluator: version channels `source, modifiers, style, transform, meta`, stage results `geometry`, `styled`, `placed`, "timeful" stages, copy context `{frame, t, seed, i, n, copyId}` (identity `copyId ?? i`), `ctx.checkpoint()`, order shuffle, `order.ts` `canReference`: 1.12; `compileStyle` (`src/features/style/compile.ts`): 1.13; `EvalRequest` (`quality: 'draft' | 'final'`, `live`), `EvalResult.timings`, mailbox `client.ts`, `settled.ts`, `src/features/canvas/picture-cache.ts`: 1.14; `display.ts` (`setLive`), `live-layer.ts`, `overlay.ts`: 1.15; Draft / Full quality: 1.16.
- Input: `GestureMachine` (`gesture.ts`): 1.17; command registry `commands.ts`, `keymap.ts`, Ctrl+K: 1.18. Export worker (`export.worker.ts`, `export-client.ts`, `encode-core.ts`) and `render-frames.ts`: 1.19. Context counter and owned-bitmap bytes in `src/lib/perf.ts`: 0.5, budget check and `webglcontextlost` rebuild: 1.22; layer-row time badge (> 8 ms): 1.22; HUD `hud.tsx`: 0.12; View menu: 0.11.
- Design system: `menu.tsx` (Menu, ContextMenu), `popover.tsx`, `tooltip.tsx`: 0.7, 2.1; `section.tsx` on Collapsible: 2.1; `number-field.tsx`, `param-slider.tsx`: 2.2; `driver-mark.tsx` (`DriverMark`, renamed in 5.1).
- Inspector `src/components/inspector/` (`param-row.tsx`, `section-rows.ts` core/More split, Changed only, search): 2.4; live-shape corner kinds (`src/features/geometry/primitives.ts`): 2.13; "Replace … with a fixed value?" on handles: 2.14; SVG writer `src/features/svg/write.ts` and `<metadata id="gac-document">`: 2.18; tool registry and `src/features/tools/hit-test.ts`: 2.6, 2.7.
- `path-ops.ts`, `point-modes.ts`: 3.1; the shared falloff `src/features/geometry/falloff.ts` (8 shapes, custom curve, radius, connected only) and `src/features/canvas/overlays/falloff-ring.ts`: 3.7; per-point `width`, `opacity`, `colour`, `time`: 3.8; layer tree `src/components/layer-tree/`: 3.9.
- Presets: `src/lib/presets.ts` (`category`, `tags`, `shows`, `next`, `shelf?`): 0.19; palette Param, seed dice and history: 0.18; palettes `src/lib/palettes/`: 0.17; preset picker and `thumbnails.ts` (idb-keyval cache): 0.20; the shared preset test `src/lib/presets.browser.test.ts`: 0.15–0.23; reference docs S/M/L: 0.5.
- **Layering (DN-1, 2a, C-1):** features never import each other. Cross-feature wiring in this phase (modifier registry into the evaluator, the modifier list into the Add menu, the cell renderer into the variations grid) is injected by `src/app/app.tsx`, the inspector in `src/components/`, or the worker entries (`*.worker.ts`).

**Not in this phase:** controllers other than keys (Phase 5, except the minimal Link in 4.17), live booleans, Offset and Outline (Phase 6), references to other objects (Phase 7), and selecting one copy, overrides and Bake (Phase 9).

---

## Steps

### Step 4.1 — Modifier registry and the copy context
- **Goal:** one typed way to define a modifier: typed Params plus a pure function from shape to shape, run with a copy context.
- **Files:**
  - new `src/features/modifiers/types.ts`, `registry.ts`, `context.ts`, `geometry-set.ts` (added in consistency pass: `GeometrySet.attrs` is an open record of typed channels, so Phase 8 adds `line`, `word`, `char`);
  - changed `src/features/document/types.ts` and `schema.ts`: `Modifier` (1.1) gains `viewportOff: boolean` (default false), `affect?: Affect` (4.4) and `inline: Record<string, PathData[]>` (D-4c), all with defaults, so no migration is needed (CONSISTENCY §1.2 rule).
- **Uses:** zod (the schema per modifier kind), `ParamMeta` (1.1, 1.7).
- **Details:**
  - The definition:
    ```ts
    interface ModifierDef<P extends ParamMap> {
      kind: string; label: string; catalog: string;      // = Modifier.kind; "Make many/Grid"
      params: P;                                           // ParamMeta per Param (1.1); ≤5 with tier: 'core'
      input: 'instances' | 'realised';                     // what it accepts (V §3.1)
      output: 'shapes' | 'instances';
      affect: 'points' | 'copies' | 'none';                // which Affect form it supports (4.4)
      run(geo: GeometrySet, p: Resolved<P>, ctx: ModCtx): GeometrySet;
      handles?: HandleSpec<P>[];                           // canvas handles bound to Params
      example?: string; source?: { from: string; licence: string };
    }
    ```
  - `ModCtx` extends the 1.12 copy context `{ frame, t, seed, i, n, copyId }` with `{ objectId, rng(...keys), falloff, kernel }`; `ctx.checkpoint()` is the 1.12 one.
  - `GeometrySet` is the value of the `geometry` stage result (1.12): either `{ kind: 'shapes', shapes }` or `{ kind: 'instances', source: shapes, count, xform: Float32Array (6 per copy), copyId: Uint32Array, attrs: { density?, colour?, timeOffset?, radius? } }`.
  - A stored modifier is the 1.1 `Modifier {id, kind, on, params, inputs}` plus the 4.1 fields `viewportOff`, `affect?` and `inline`.
  - **Rules:**
    - `run` never reads `Math.random`, `Date` or globals. `rng` is the seeded hash of (seed, objectId, modifier id, the keys passed in).
    - `run` calls `ctx.checkpoint()` at least every 8 ms of work.
    - It must not mutate its input. Typed arrays are copied on write.
  - `registry.get(kind)` throws a typed `UnknownModifier` error. An unknown kind in a file loads as an inert "Missing modifier" chip that passes its input through, so it is never lost.
  - The evaluator never imports `src/features/modifiers/`: `evaluator.worker.ts` (a composition root, C-1) registers every `ModifierDef` with the evaluator core at start-up.
- **Tests:**
  - unit: registry lookup; the zod round-trip of every registered type;
  - a purity lint test: a vitest scans `src/features/modifiers/library/**` for `Math.random`, `Date.` and `performance.`;
  - a fast-check property: `run` leaves its input deep-equal to before.
- **Done when:** a dummy "Identity" modifier round-trips through save and load, and the order-shuffle flag (1.12) changes nothing.
- **Commit:** `feat: modifier registry and copy context`

### Step 4.2 — Pipeline evaluation in the worker
- **Goal:** the evaluator runs an object's modifier list with its own stage versions, realises copies only when needed, and reports errors per modifier.
- **Files:**
  - new `src/features/evaluator/pipeline.ts`, `realise.ts`;
  - changed `src/features/evaluator/versions.ts` and `core.ts` (1.12);
  - changed `protocol.ts` (1.14): `EvalResult.timings[id]` gains `modifiers: Record<modifierId, number>` (ms).
- **Details:**
  - The `geometry` stage (source → modifiers, 1.12) is split into one sub-stage per modifier, each with its own version: hash(input version, its Params' versions, frame if the sub-stage is timeful, i.e. one of its Params has `main` ≠ `fixed`). Edits bump the `modifiers` version channel as in 1.12.
  - The result of each modifier is cached by version only (no LRU, 19 §5); an equal recompute keeps its version (1.12).
  - **Realisation:** if a modifier with `input: 'realised'` follows an `instances` set, `realise.ts` expands the copies (source × transform, plus attributes copied to each shape). The inspector section then shows "Realised: 5,000 paths" (V §3.1).
  - **Viewport off** (`viewportOff`) skips the stage in preview only. The chip shows an "Off in view" mark, and export uses it and says so in the export dialog's summary.
  - **Errors:** a throwing modifier passes its input through. The error is shown on its chip, its section and the layer row (AD §9). Nothing else changes state.
  - The evaluator reports the time taken by each object (`EvalResult.timings`, 1.14) and each modifier (`timings[id].modifiers`).
- **Tests:**
  - unit: a style-only change never re-runs modifiers (the 1.12 run counters);
  - unit: realisation happens exactly at the first `realised` stage;
  - unit: an error stage passes its input through.
- **Done when:** an object with three modifiers recomputes only the changed stage and the stages after it, as shown in the version log.
- **Commit:** `feat: modifier pipeline stages in the evaluator`

### Step 4.3 — Modifier stack interface (chips, sections, reorder)
- **Goal:** modifiers appear as chips on layer rows and as stacked inspector sections, and can be added, reordered, switched off and removed.
- **Files:**
  - new `src/features/modifiers/ui/modifier-chips.tsx`, `modifier-section.tsx`;
  - new `src/design-system/components/chip.tsx` (no earlier phase builds one);
  - new `src/states/modifier-stack/`;
  - changed `src/components/layer-tree/layer-tree.tsx` (3.9) and the inspector (`src/components/inspector/`, 2.4).
- **Uses:** the design-system `menu.tsx` (0.7, 2.1) and `section.tsx` on Collapsible (2.1), Lucide.
- **Details:**
  - **Chips:** up to 3 chips show on a row, then "+N". They take the order of the stack. Drag reorders them (pointer drag through `store.gesture`, one undo step). Alt+click toggles `on`.
  - **Sections:** each is a `Section` (2.1) with a header holding name, on/off, Viewport off, a ⋯ menu (Duplicate, Move up/down, Remove, "Save as preset" (4.20), "See an example" (4.22)), then its rows split by `section-rows.ts` (2.4): 5 core rows and More.
  - Changed values never fold away (2.4's lift rule), and Changed only and search (2.4) cover modifier sections too. Closed sections unmount (2.1).
  - **Add:** `+ Modifier` opens the catalog menu (4.20). Ctrl+K (1.18) finds every modifier as "Modifier › Repeat".
- **State page:** `src/states/modifier-stack/`, showing:
  - 0, 1 and 12 modifiers;
  - a section in error, Viewport off, Realised note;
  - a 40-character name;
  - a row 320 px wide.
- **Tests:**
  - Playwright: add, reorder by drag, undo restores the order in one step;
  - keyboard: reorder with Alt+↑/↓;
  - the complexity check: no section shows more than 5 rows plus More.
- **Done when:** the break-ui pass on the state page is clean and the interface is wired in.
- **Commit:** `feat: modifier chips and inspector sections`

### Step 4.4 — The Affect section (shared falloff and curve along the stroke)
- **Goal:** every modifier can be limited to part of the art (Blender influence, D4).
- **Files:**
  - new `src/features/modifiers/affect.ts`, `ui/affect-section.tsx`;
  - new `src/lib/curve.ts` (the curve model: pure maths shared by the design system, geometry, modifiers, controllers and the timeline, so it sits in `src/lib` like the palettes, 0.17);
  - changed `src/features/geometry/falloff.ts` (3.7): its stored custom `curve?` uses the `Curve` type from `src/lib/curve.ts`;
  - changed `src/features/document/types.ts` and `schema.ts`: `ParamValue` gains `Curve` (not keyable);
  - new `src/design-system/components/curve-field.tsx` (takes the curve and its sampler through props; the design system imports no feature);
  - new `src/states/affect/`.
- **Uses:** `src/features/geometry/falloff.ts` (3.7: the 8 shape formulas, already on d3-ease, so the curve presets call them rather than re-deriving them), the falloff ring overlay (3.7).
- **Details:**
  - `Affect = { select: { by: 'all' | 'copyRange' | 'tag' | 'style', … , invert }, falloff?: Falloff (3.7), along?: Curve }`.
  - **Weights:**
    - for `affect: 'points'`: `w = mask · falloff(pointPos) · along(u)`, with u = arc-length fraction from 0 to 1;
    - for `'copies'`: the falloff is taken at the copy's origin, and `along` uses index/(n−1);
    - the output is `lerp(input, output, w)` per point, or per copy transform.
  - **Curve model:** monotone-in-x cubic segments, with presets (Constant, Linear, Smooth, Sharp, Root, Sphere, Inverse square, Random) that match the falloff shapes.
  - **CurveField:** 120×72 px, with points added by double-click and removed with Delete. It is also the editor for the falloff's custom curve, which 3.7 stores without an editor. Phase 5's curve editor (5.15) and Link mapping (5.8) reuse `src/lib/curve.ts` and CurveField.
  - The section starts collapsed (19 §4). The falloff ring (`overlays/falloff-ring.ts`, 3.7) with handles shows on the canvas only while the section is open.
- **State page:** `src/states/affect/`: collapsed and open; each falloff shape; inverted; a curve with 1 and 32 points; a disabled section (modifier with `affect: 'none'`, which is hidden).
- **Tests:**
  - unit: w = 1 everywhere gives output identical to no Affect;
  - unit: w = 0 gives input identical to output;
  - a pixel test of Twist affected by a linear falloff against a stored golden image.
- **Done when:** Affect works on Twist, Wave, Jitter, Transform repeat and Noise warp.
- **Commit:** `feat: Affect section with shared falloff and stroke curve`

> **DECISION NEEDED (D-4a): where the small curve widget is built.** It could be built now as `CurveField`, or Phase 5's curve editor could come first and Affect wait for it. **Recommendation:** build `CurveField` now. It is about 150 lines and shares `src/lib/curve.ts` with Phase 5, so nothing is done twice.

### Step 4.5 — Copies on the GPU: instance sets
- **Goal:** Repeat and Scatter output a source plus per-copy data, drawn with one instanced Pixi Mesh (D3, W §3.2, AB §6).
- **Files:**
  - new `src/features/canvas/gpu/instance-buffer.ts`, `instanced-mesh.ts` (in the canvas engine layer, C-1, because the live layer draws them; the worker entries import them as composition roots);
  - changed `src/features/evaluator/settled.ts` (1.14), `src/features/canvas/live-layer.ts` (1.15), `src/features/export/encode-core.ts` (1.19), `src/features/geometry/scene-index.ts` (1.9, 2.5) and `src/features/tools/hit-test.ts` (2.6);
  - changed `src/features/svg/write.ts` (2.18) for copies (D-4b).
- **Uses:** Pixi 8 `Geometry` with `instance: true` and `instanceCount`, earcut (through Pixi), `compileStyle` (1.13).
- **Details:**
  - **Buffer layout** (interleaved, 40 bytes per copy): `a b c d tx ty` (f32 ×6), `colour` (u32 RGBA8), `copyId` (u32), `density` (f32) and `timeOffset` (f32).
  - **Allocation:** capacity starts at 64 copies and doubles when exceeded (W §3.2). It is never shrunk while the object lives, and is freed when it is deleted (AC §9 owner rule; its bytes count in the `owned` total of `src/lib/perf.ts`, 0.5). `bufferSubData` uploads only the copies that changed.
  - **The source** is compiled once: fill triangles plus stroke outlines from `compileStyle` (1.13). Copies scale their stroke with them, as Cavalry does. "Keep stroke width" is deferred.
  - **Stable ids:** each layout writes `copyId`. Grid: hash(col, row). Radial and Transform repeat: index. Scatter: hash(seed, sample ordinal). Anything that varies per copy reads `copyId ?? i`, the identity fixed in 1.12 (V §3.2).
  - **When copies become real shapes:**
    - a later `realised` modifier;
    - SVG export (see D-4b);
    - Bake (Phase 9).
    - Level of detail never reduces the copy count.
  - **Index:** each copy set is one entry in the scene index (`scene-index.ts`, 1.9 / 2.5). On the first hover, `hit-test.ts` (2.6) builds a per-set inner rbush of copy bounds lazily, and drops it when the set changes, so a hit test stays ≤ 1 ms.
  - Preview and export use the same `instanced-mesh.ts`. The export worker (1.19) draws through it.
- **Tests:**
  - unit: buffer growth 64 → 128 → … keeps its contents;
  - unit: `copyId`s stay stable when grid columns go 5 → 6;
  - pixel: 1,000 copies through the instanced path equal 1,000 realised paths (tolerance 0 on SwiftShader);
  - perf: hover hit test on 5,000 copies ≤ 1 ms.
- **Done when:** a 100×50 grid draws in one draw call (Pixi stats), and preview equals export for PNG, video and GIF.
- **Commit:** `feat: instanced copy sets on the GPU`

> **DECISION NEEDED (D-4b): how instance sets are written to SVG.** The choices are expanded `<path>` elements, or `<symbol>` plus `<use>`. **Recommendation:** expanded paths by default, because plotters and other apps read them everywhere. Group them in `<g data-gac-modifier>` with the document JSON in `<metadata>`, so our own re-import restores the modifier exactly. A "Use <use> for copies" export option is off by default.

### Step 4.6 — One cached shader per feature set, warmed at idle
- **Goal:** dragging never compiles a shader (W §2.2, AB §6).
- **Files:**
  - new `src/features/canvas/gpu/shader-cache.ts`;
  - changed `src/lib/perf.ts` (0.5: a shader-compile counter) and `src/features/canvas/hud.tsx` (0.12: shows it).
- **Details:**
  - The feature key is a small sorted set: `fill`, `stroke`, `gradient`, `perCopyColour`, `timeOffset` (Phase 5 adds controller flags through a registration hook, 5.11, so the canvas never imports `controllers`).
  - The cache is `Map<key, Program>`. Every Param is a uniform or an attribute.
  - **Warm-up:** at idle after load, and when a new key first appears in the document, `requestIdleCallback` draws to a 1×1 render texture.
  - On `webglcontextlost`, the 1.22 handler clears the cache and rebuilds it from the document.
- **Tests:**
  - Playwright: scrubbing a Repeat slider for 2 s gives a compile count of 0;
  - unit: identical feature sets share one program.
- **Done when:** the HUD shows compiles, and none happen during any drag.
- **Commit:** `perf: shader cache by feature key with idle warm-up`

### Step 4.7 — Godot Curve2D port (arc length and even spacing)
- **Goal:** one arc-length table used by Repeat along a path, Trim, Dash, Build and Scatter on an outline.
- **Files:**
  - new `src/vendor-ports/godot/curve2d.ts` (MIT header, `// Ported from godotengine/godot@<commit> scene/resources/curve.cpp`);
  - new `src/features/geometry/arclength.ts`;
  - changed `src/lib/licences.json`.
- **Uses:** Godot `Curve2D::_bake_segment2d`, `tessellate_even_length`, `sample_baked_with_rotation` and `get_closest_offset` (MIT).
- **Details:**
  - `bake(path, tolerance)` returns `{ points, cumLength, tangents }`, cached on the path version.
  - `sampleAt(dist) → { x, y, angle }`.
  - `closestOffset(pt)`.
  - The tolerance follows the zoom step of `flatten.ts` (1.8).
- **Tests:** port the cases from Godot's `test_curve_2d.cpp` and `test_path_follow_2d.cpp`. Even-length samples differ by ≤ 0.5% on a circle, an S-curve and a cusp.
- **Done when:** the ported tests pass and the licence page lists Godot.
- **Commit:** `feat: port Godot Curve2D arc-length baking`

### Step 4.8 — Repeat (Transform, Grid, Radial, Phyllotaxis, Along path) and Mirror
- **Goal:** the "make many" core.
- **Files:** new `src/features/modifiers/library/repeat.ts`, `mirror.ts`.
- **Uses:** Graphite's repeat, circular-repeat and copy-to-points parameter design (MIT, ideas for the parameters); `arclength.ts`.
- **Details:**
  - One **Repeat** modifier with a Layout select. Each layout outputs instances.
  - **Transform repeat:** count; per-copy move x/y, turn, scale and skew, compounding; origin with a handle.
  - **Grid:** defaults to 5×5 at the shape's own size, with a gap of half its size (AD §8). It has columns, rows, gap and stagger.
  - **Radial:** count, radius, sweep, "align to centre".
  - **Phyllotaxis:** count, golden angle 137.508° (editable), spread c, start index.
  - **Along path:** count or spacing, align to tangent, start/end %, offset.
    - **Path source (D-4c):** an inline path in the modifier's `inline.path` (4.1), edited on the canvas with the Phase 3 point tools (3.5, 3.6). It defaults to a line across the bounds. Phase 7 adds "use another object" through the existing `inputs.path` (`ObjectRef`, 1.1).
  - **Mirror:** an axis with a handle (vertical, horizontal or both, or any angle), "keep original". It outputs 2 or 4 instances with negative scale. Joining at the axis waits for Phase 6 booleans.
  - **Replaces the nodes:** the `repeat-grid`, `repeat-radial` and `copy-to-points` nodes stay in `nodes.js` for graph layers (old projects stay identical). The modifiers re-use the same maths.
- **Tests:**
  - unit: each layout's transforms against hand-computed values;
  - unit: copy counts at 0, 1 and 100,000 (the last shows the 20,000-copy warning, 4.18, but is still exact);
  - pixel: each layout's "See an example".
- **Done when:** P1 items A5 and A6 work, plus grid, radial, phyllotaxis and along path, with handles.
- **Commit:** `feat: Repeat layouts and Mirror as modifiers`

> **DECISION NEEDED (D-4c): what Along path and Clip use before Phase 7 brings references.** **Recommendation:** inline paths or shapes owned by the modifier (`Modifier.inline`, 4.1), editable on the canvas. The slot reads `inputs[key]` (an `ObjectRef`, already in the 1.1 schema) when set and `inline[key]` otherwise, so Phase 7 only fills `inputs` and needs no migration.

### Step 4.9 — Path modifiers: Trim path, Round corners, Dash, Variable width
- **Goal:** draw-on, fillets, animatable dashes and width profiles as modifiers.
- **Files:** new `library/trim.ts`, `round-corners.ts`, `dash.ts`, `variable-width.ts`; new `src/vendor-ports/thi.ng/sampler.ts` (Apache-2.0 header, NOTICE entry).
- **Uses:**
  - Trim: `arclength.ts` and Paper `splitAt`.
  - Round corners: Graphite's round-corners node, ported under MIT, with Paper segment handles; the corner-kind maths of `src/features/geometry/primitives.ts` (2.13) is reused, not rewritten.
  - Dash: @thi.ng/geom-resample `Sampler.splitAt`, ported.
  - Variable width: per-point `width` (3.8); outlined by `compileStyle`'s profile outline (1.13).
- **Details:**
  - **Trim:** start %, end %, offset (wraps on closed paths), and "each path / all paths as one".
  - **Round corners:** radius plus a corner kind (round, inverted, chamfer), as in Phase 2's live shapes (2.13). The radius is clamped to half the shorter neighbouring segment.
  - **Dash:** a pattern of up to 4 pairs and an offset, ready for animation in Phase 5. Corner alignment is Phase 6.
  - **Variable width:** a profile `Curve` (CurveField) plus min and max width.
  - The existing `dash` node is unchanged.
- **Tests:**
  - unit: Trim 0–100 % equals the input; 50 % equals half the length ±0.1 px;
  - unit: Round corners on a square gives four arcs of radius r;
  - unit: a Dash offset of one full period equals offset 0.
- **Done when:** P1 items C7 and C8 pass, and the preview-equals-export check passes for all four.
- **Commit:** `feat: Trim, Round corners, Dash and Variable width modifiers`

### Step 4.10 — Deform: Twist, Wave, Jitter, Noise warp (domain warp, cellular)
- **Goal:** the P1 deformers plus the FastNoiseLite upgrade.
- **Files:** new `library/twist.ts`, `wave.ts`, `jitter.ts`, `noise-warp.ts`.
- **Uses:** `createNoise(seed)` from `src/features/geometry/noise.ts` (1.11: FastNoiseLite with `fractal`, `cellular` and `warp`; installed with its local `.d.ts` there); point ids (1.8).
- **Details:**
  - **Twist:** angle × (distance / radius) around a centre handle.
  - **Wave:** amplitude, wavelength and phase, along an axis or along the path normal. Shapes are resampled first when the spacing is greater than wavelength/8.
  - **Jitter:** a seeded offset per point, keyed by **point id** (stable when points are added). Index is the fallback for points without ids. A visible but small default (AD §8).
  - **Noise warp** replaces `noise-displace` for modifiers:
    - noise type (OpenSimplex2, Cellular with distance or value return, Value);
    - fractal (none, FBm, Ridged) with octaves;
    - domain warp (off, progressive, independent) with an amount;
    - scale, amount and seed.
    - Its defaults are relative to the object's size (soft ranges).
  - All four declare `input: 'realised'` and `affect: 'points'`. Transform-only deformers on copies use `'copies'`.
- **Tests:**
  - unit: Jitter is unchanged at existing points after one point is inserted;
  - unit: Noise warp is the same across two runs and after the order shuffle;
  - pixel: one golden image per default.
- **Done when:** P1 items B2, B5 and B7 and the Phase 4 noise wave items pass.
- **Commit:** `feat: Twist, Wave, Jitter and Noise warp modifiers`

### Step 4.11 — Combine and generate: Clip to shape, Blend steps, Spiral
- **Goal:** the rest of the P1 core.
- **Files:** new `library/clip.ts`, `blend.ts`, and a generator `src/features/modifiers/generators/spiral.ts`.
- **Uses:**
  - Clip: clipper2-ts `RectClip` for rectangles and `RectClipLines` for open paths, and the kernel's `boolean` (1.9) otherwise;
  - canvas-sketch-util `removeCollinearPoints`, ported (MIT);
  - Blend: the Graphite-style "resample both to the same count, then lerp" (ideas), with d3-interpolate `piecewise` (`package.json`: add `d3-interpolate`, 19 §2).
- **Details:**
  - **Clip:** an inline shape (`inline.shape`, D-4c) with handles; "inside" or "outside"; it keeps open strokes.
  - **Blend:**
    - runs on a Group;
    - adds N in-between shapes between consecutive children;
    - has an ease Curve for the spacing;
    - blends style colours in OKLCH (culori);
    - for children with different point counts, it resamples by arc length.
  - **Spiral:** a `GeneratorObject` (1.1) with Archimedean or logarithmic form, turns, start/end radius and resolution. It appears in the shapes menu as Generator › Spiral.
- **Tests:**
  - unit: Clip with a shape covering everything is identity;
  - unit: Blend with N = 0 is identity, and a midpoint blend of two squares is a square;
  - unit: Spiral length matches the closed form ±0.5 %.
- **Done when:** P1 items D4, D5 and E8 pass.
- **Commit:** `feat: Clip, Blend steps and Spiral`

### Step 4.12 — Existing nodes re-packaged as modifiers
- **Goal:** the shape-to-shape nodes in `src/nodes/nodes.js` become modifiers without forking their code.
- **Files:**
  - new `src/features/modifiers/library/legacy.ts`;
  - `nodes.js` is unchanged except for exporting its type table read-only.
- **Details:**
  - Wrap `transform`, `smooth`, `simplify`, `resample`, `rough`, `hatch` and `noise-displace`, calling the same `geo` functions.
  - Their Params map 1:1 from the node inputs, with `seed` as a Param.
  - `dash` maps to 4.9, and `repeat-*` / `copy-to-points` to 4.8.
  - `offset` and `boolean` stay nodes until Phase 6 (live shape operations).
  - Generators (`voronoi`, `contours`, `flow-lines`, `l-system`, `subdivide`) become `GeneratorObject`s that wrap the same code. The points nodes feed Scatter (4.13).
  - Graph layers (migrated Generators, `noise: 1`, 1.2) keep using `nodes.js`, so old projects stay pixel-identical.
- **Tests:** for each wrapped type, the modifier output deep-equals the node output on 3 fixtures. The old-project fixture set is unchanged.
- **Done when:** every existing Modify and Repeat node has a modifier twin, or a named later phase.
- **Commit:** `refactor: re-package existing nodes as modifiers`

### Step 4.13 — Scatter (inside, on outline, packing) as point sets
- **Goal:** Unreal-PCG-style point sets with density and attributes (W §3.7).
- **Files:**
  - new `library/scatter.ts`;
  - new `src/features/geometry/sampling.ts` (our `geo.poisson` moved and typed, with `geo` re-exporting it so sketches keep working).
- **Uses:** our Poisson sampler (AA: `poisson-disk-sampling` is dropped); rbush (installed in 1.9, packing); polylabel (the anchor; `package.json`: add `polylabel`, 19 §2); canvas-sketch-util `insideCircle` and `onCircle`, ported; `arclength.ts` (4.7, on outline).
- **Details:**
  - Modes:
    - **Inside:** Poisson over the bounds, filtered by point-in-path;
    - **On outline:** arc-length spacing plus jitter, aligned to the tangent;
    - **Packing:** seeded grow-until-touch circles with rbush neighbour queries, with min/max radius and padding; the `radius` attribute scales each copy.
  - **Density:** the Affect falloff (4.4), or a noise field (`createNoise`, 1.11), gives a probability. A sample is kept if hash(copyId) < density (PCG filter). The `density` attribute is written for Phase 5.
  - `copyId`s are hash(seed, sample ordinal).
  - Max samples is 100,000, and the 20,000 warning applies (4.18).
- **Tests:**
  - unit: Inside points are all inside;
  - unit: the Poisson minimum distance holds;
  - unit: packing has no overlap (> −0.01 px);
  - unit: ids stay stable when the count grows for random-order modes.
- **Done when:** Scatter outputs instances, and phyllotaxis (4.8) and packing make R #13 and #16 possible.
- **Commit:** `feat: Scatter with density and attributes`

> **DECISION NEEDED (D-4d): the circle-packing algorithm.** **Recommendation:** our own grow-until-touch with rbush (Q #90). It fits inside any shape and animates by seed. d3-hierarchy `packSiblings` (tight, fixed sets) is left for the Phase 7 packing generator.

### Step 4.14 — Voronoi, relax and contours as modifiers
- **Goal:** cells, relaxation and isolines from any points or shapes.
- **Files:** new `library/voronoi.ts`, `contours.ts`.
- **Uses:** d3-delaunay (ISC; moved from dev to runtime dependencies), d3-contour (ISC; `package.json`: add it, 19 §2).
- **Details:**
  - **Voronoi:**
    - input points are copy origins (from instances) or path vertices;
    - Lloyd relax passes from 0 to 20 (d3-delaunay `update()`);
    - cells clipped to an inline shape (`inline.shape`, D-4c) or the bounds;
    - an inset per cell (the kernel's `polyOffset`, 1.9, on clipper2-ts);
    - it outputs realised closed shapes, with `copyId` kept per cell.
  - **Contours:**
    - the field is noise (`createNoise`, 1.11) or the distance to the input shapes;
    - d3-contour thresholds;
    - optional filled bands.
  - The node layer's `geo.contours` is unchanged.
- **Tests:**
  - unit: the cell count equals the point count;
  - unit: relax lowers the variance of cell areas;
  - unit: contour paths are closed inside the box.
- **Done when:** both pass pixel goldens and the preview-equals-export check.
- **Commit:** `feat: Voronoi, relax and contours modifiers`

### Step 4.15 — Smoothing styles (Catmull-Rom, B-spline, Hobby)
- **Goal:** Smooth gains the curve styles that output real Béziers.
- **Files:**
  - changed `library/legacy.ts` (Smooth gains a Style select);
  - new `src/vendor-ports/thi.ng/cubic-hobby.ts` (Apache-2.0, NOTICE);
  - new `src/features/geometry/d3-path-sink.ts`.
- **Uses:** d3-shape `curveCatmullRom` (alpha 0.5), `curveBasis` / `curveBasisClosed` (ISC; `package.json`: add `d3-shape`, 19 §2), thi.ng `cubicHobby2`.
- **Details:**
  - Styles: Chaikin (the existing default; old values stay pixel-identical), Catmull-Rom, B-spline and Hobby.
  - `d3-path-sink` collects d3's `bezierCurveTo` calls into our `PathData` (1.8), with new point ids from `PathData.nextId`.
- **Tests:** unit: Catmull-Rom passes through every input point; B-spline stays inside the convex hull; Hobby on a square gives a circle-like curve (radius variance < 3 %).
- **Done when:** all four styles work on open and closed paths.
- **Commit:** `feat: Catmull-Rom, B-spline and Hobby smoothing`

### Step 4.16 — Build, Time offset per copy, Multiple strokes
- **Goal:** the Blender Grease Pencil wave (V §1.5), written from the manual only (Blender is GPL, so ideas only).
- **Files:** new `library/build.ts`, `time-offset.ts`, `multiple-strokes.ts`.
- **Details:**
  - **Build:**
    - reveals strokes over time, "one after another" or "all together";
    - start frame, duration;
    - **Natural drawing speed** uses per-point `time` (3.8) when present, and falls back to speed in proportion to length;
    - uses `arclength.ts`.
  - **Time offset:**
    - writes `timeOffset` per copy (frames × `i`, or random by `copyId`);
    - modes Regular, Reverse, Ping-pong, Fixed frame, with "Keep loop";
    - modifiers upstream are evaluated once per *distinct* frame, and copies sharing a frame share the result;
    - the section shows "N distinct frames", so the cost is visible.
  - **Multiple strokes:** N parallel copies offset along the normal, with width and opacity fading.
- **Tests:**
  - unit: Build at its end frame equals the input;
  - unit: with Keep loop, frame `loop` equals frame 0 (pixel);
  - unit: N = 1 Multiple strokes is identity.
- **Done when:** all three pass with Repeat and Scatter input.
- **Commit:** `feat: Build, Time offset and Multiple strokes`

### Step 4.17 — Exposed Params
- **Goal:** a preset's or generator's 3–6 top-level sliders, linked to the inner values (W §3.8, R §3 rule 2).
- **Files:**
  - new `src/features/document/exposed.ts`;
  - changed `src/features/document/types.ts` and `schema.ts` (`DocumentV2.exposed`, default `[]`), `paths.ts` (the `exposed/<id>` `ParamPath`), and `resolve.ts` (1.7: the `link` entry of its dispatch table, linear map only);
  - changed `src/design-system/components/driver-mark.tsx` (a `link` state; renamed `ControllerMark` in 5.1);
  - changed the inspector (`src/components/inspector/`, 2.4: an "Exposed" section first) and `param-row.tsx` (a row ContextMenu, from `menu.tsx`, 0.7 / 2.1);
  - new `src/states/exposed-params/`.
- **Details:**
  - `DocumentV2.exposed: [{ id, label, param: Param, targets: ParamPath[] }]`. A Generator's own exposed inputs stay its `params` (1.1); this list is for multi-object documents such as presets.
  - Each target Param gets `main = { kind: 'link', from: 'exposed/<id>', map: { in: [a, b], out: [c, d] } }`, the 1.1 `Controller` shape (`map?` per CONSISTENCY §1.2). This is a **minimal Link** (linear map, no `curve`, no `fallback`), which 5.8 extends, so stored files never change shape. Cycles are refused by `canReference` (1.12).
  - Inner rows show the link mark and "Set by Density".
  - "Expose…" is on every row's right-click menu (the row ContextMenu that 5.3 extends with "Drive with…").
  - The order of exposed rows is set by dragging.
- **State page:** `src/states/exposed-params/`: 0, 3 and 6 exposed; a 30-character label; a target deleted (the row shows "Missing").
- **Tests:**
  - unit: one exposed Param drives 3 targets with their maps;
  - unit: deleting a target removes only that binding;
  - undo is one step (`store.apply`).
- **Done when:** every wave-1 preset shows 3–6 exposed sliders.
- **Commit:** `feat: exposed Params linked to inner values`

### Step 4.18 — Next-step bar and cost feedback
- **Goal:** AD §2 and §9.
- **Files:** new `src/features/canvas/next-step-bar.tsx`, `src/states/next-step-bar/`; changed `src/features/canvas/view-menu.tsx` (0.11), the layer-row time badge (1.22, now also counting modifier time) and the Repeat/Scatter sections (warning).
- **Details:**
  - **The bar:**
    - sits 8 px under the selection's bounds (`session.ts` selection, 2.8) and flips above it near the artboard edge;
    - holds ≤ 4 verbs;
    - hides while dragging and while a non-Select tool is active;
    - a View menu switch hides it for good.
  - For a Repeat it shows Along path · Add controller · Variations (D-4e).
  - **Time badge:** reused from 1.22 (shown on a layer row only while the object costs > 8 ms); it now reads `EvalResult.timings` including the per-modifier times (4.2).
  - **Copy warning:** at ≥ 20,000 copies, a Message: "20,000 copies. Playback may slow." with a **Use Draft while editing** button that switches the View menu's Draft quality (1.16) on: Draft is one click away (19 §4).
  - **Draft while dragging:** a slider dragged on an object over 16 ms previews that object alone at Draft: `display.setLive([id])` (1.15) with `quality: 'draft'` requests (1.14).
- **State page:** `src/states/next-step-bar/`: near each edge, on a 1×1 artboard, at DPR 3, a 320 px panel, and hidden.
- **Tests:** Playwright: the bar hides on drag and returns on release; no badge at 7 ms, a badge at 9 ms (stubbed timings); the warning's button turns Draft on.
- **Done when:** the complexity checks hold, and with nothing selected there are 4 regions.
- **Commit:** `feat: next-step bar, time badges and copy warning`

> **DECISION NEEDED (D-4e): what the bar's Drive ▾ and Boolean ▾ show before Phases 5 and 6.** **Recommendation:** keep 19's four labels (Repeat · Drive · Style · Boolean). In Phase 4, Drive ▾ holds "Add key", and Boolean ▾ holds "Clip to shape". They fill up in Phases 5 and 6, and the bar never changes shape.

### Step 4.19 — Variations grid (seeds)
- **Goal:** a 3×3 grid of seeds through the export renderer (X §3.6, V10, V11). Mutate arrives in Phase 5.
- **Files:**
  - new `src/features/variations/variations-grid.tsx`, `variations-scheduler.ts` (its own feature: it needs the export renderer, which the canvas engine layer may not import);
  - changed `src/app/app.tsx`: injects `renderCell(doc, seed, frame, size)` built on the export pipeline, as 0.20 injects `renderThumbnail`;
  - new `src/states/variations-grid/`.
- **Uses:** the export pipeline (1.19: `export-client.ts`, `encode-core.ts`, and `render-frames.ts` for sketch layers); comlink (1.14).
- **Details:**
  - Shift+V (a command in the 1.18 registry) or the next-step bar opens it. It has 3×3, 2×2 and 4×4 layouts; the centre is the current state.
  - Cells:
    - render the frame at the playhead at their on-screen size × DPR;
    - use ≤ 2 workers and fill in progressively;
    - play only while (the sum of per-frame layer ms) × cells < 16 ms.
  - **Controls:**
    - click adopts a cell (one undo step, `store.apply`);
    - Shift+click pins it;
    - R rerolls the unpinned cells;
    - arrows and Enter work from the keyboard;
    - Esc closes.
- **State page:** `src/states/variations-grid/`: loading, partial, error cell, all pinned, 4×4 at 320×200.
- **Tests:**
  - V10: each cell is byte-identical to exporting that seed and frame;
  - V11: first cell ≤ 300 ms, all 9 ≤ 3 s for a 1080² sketch, input ≤ 50 ms (trace).
- **Done when:** V10 and V11 pass.
- **Commit:** `feat: variations grid of seeds`

### Step 4.20 — Asset catalogs build the Add menus
- **Goal:** one library of presets, modifier presets and palettes. The Add menus come from its catalog tree, and user items sit beside the built-ins (V §6).
- **Files:**
  - new `src/features/presets/catalog.ts`, `library-store.ts`, `add-menu.tsx` (the Add Modifier menu; the inspector in `src/components/inspector/` passes it the registered `ModifierDef`s, so `presets` never imports `modifiers`);
  - changed `src/features/presets/preset-picker.tsx` (0.20): it reads the same catalog tree, so there is one preset browser, not two;
  - new `src/states/add-modifier-menu/`.
- **Uses:** idb-keyval (installed in 0.20), browser-fs-access (installed in 1.6; export/import a library file), `menu.tsx` (0.7), `thumbnails.ts` (0.20, the idb-keyval thumbnail cache).
- **Details:**
  - An item is `{ id, kind: 'preset'|'modifier'|'modifier-set'|'palette', name, catalog: 'Make many/Grid', tags, thumbnail, loop?, builtIn }`. Built-in presets come from `src/lib/presets.ts` (0.19: `category` becomes the catalog path; `tags`, `shows`, `next` are kept); built-in palettes from `src/lib/palettes/` (0.17).
  - Submenus follow the catalog path.
  - A search field sits at the top.
  - Each entry shows a 120×72 looping preview on highlight (AD §7; the hover loops 0.20 deferred to here), cached through `thumbnails.ts`.
  - **Saving:** "Save as preset" on a section or a selection stores the item (Append semantics, never Link).
  - **Drag and drop:** dragging from the library onto a shape applies the item; dropping it on the empty canvas places a preset.
  - Phase 5 adds `controller` and the shared assets; Phase 6 adds `style`.
- **State page:** `src/states/add-modifier-menu/`: built-ins only, 200 user items, an empty search, a 60-character name, and a missing thumbnail.
- **Tests:**
  - unit: the catalog tree from a flat list;
  - Playwright: save a modifier preset, reload, apply it to another shape (identical Params);
  - "Ctrl+K finds every item" (the AD §7 rule; a generated test over the 1.18 registry).
- **Done when:** every modifier is reachable from the menu and from Ctrl+K.
- **Commit:** `feat: asset catalog and Add Modifier menu`

> **DECISION NEEDED (D-4f): where the user library lives.** **Recommendation:** idb-keyval in the browser, with "Export library" and "Import library" to a file through browser-fs-access. There is no folder sync (personal scope).

### Step 4.21 — Presets wave 1, held to the 12 rules
- **Goal:** the Phase 4 presets from R §6, each meeting all of R §3.
- **Files:**
  - new `src/features/presets/documents/` (one JSON document per preset);
  - `src/lib/presets.browser.test.ts` (the shared preset test of 0.15–0.23) grows into the 12-rule check and moves to `src/features/presets/rules.browser.test.ts`;
  - changed `src/features/presets/catalog.ts`.
- **Details:**
  - **Wave 1:**
    - #3 Wallpaper symmetry (Pen + Mirror/Repeat);
    - #6 Noise-warped grid (Noise warp; it replaces the Phase 0 Noise grid sketch, as 0.19 planned);
    - #7 Joy-division lines (Repeat + fill-occlusion, rebuilt as a document);
    - #13 Phyllotaxis;
    - #16 Circle packing.
  - **Each preset has:**
    - a palette Param and a seed with dice and history (both from 0.18);
    - 3–6 exposed Params (4.17) named for what you see;
    - a "Shows:" chip and a "Try this next" line (the 0.19 `shows` and `next` fields);
    - tags;
    - a declared `loop` if it is animated;
    - relative layout.
  - **The rules test runs on every preset, including the Phase 0 ten (0.21–0.23):**
    1. palette present and margin 6–10 % (the art's bounds against the artboard at 1:1, 4:5 and 9:16);
    2. 3–6 exposed;
    3. two renders are byte-identical;
    4. palette Param;
    5. "Try this next" present;
    6. "Shows" present;
    7. thumbnail present (`thumbnails.ts`, 0.20);
    8. category set;
    9. frame 0 equals frame `loop` (pixel);
    10. the three sizes render;
    11. thumbnail perceptual-hash distance ≥ 10 between every pair;
    12. first frame < 300 ms.
- **Tests:** `rules.browser.test.ts` (browser mode).
- **Done when:** all 14 presets pass (the Phase 0 ten, with Joy-division lines now a document, plus the 4 new ones), with any exception listed in the phase report.
- **Commit:** `feat: presets wave 1 meeting the 12 preset rules`

> **DECISION NEEDED (D-4g): rebuild the Phase 0 sketch presets as documents?** **Recommendation:** rebuild only Joy-division lines (R marks it "now→Ph4"). The other nine stay sketches but must pass `rules.browser.test.ts`.

### Step 4.22 — "See an example" for each modifier
- **Goal:** one snippet per modifier (R §6, TouchDesigner OP Snippets).
- **Files:** new `src/features/presets/examples/<modifier>.json`; the menu item from 4.3.
- **Details:**
  - Each example is a 2–3-object document that opens in a **new tab**, never inside yours (AD §7), and has one "Shows:" line.
  - The list: Repeat (one per layout), Mirror, Trim, Round corners, Dash, Variable width, Twist (grass blades), Wave, Jitter, Noise warp, Clip, Blend, Spiral, Scatter (3 modes), Voronoi, Contours, Smooth styles, Build, Time offset, Multiple strokes, and the legacy wraps.
- **Tests:**
  - a unit test that every registered modifier has an example;
  - each example renders without error;
  - each example has a pixel golden.
- **Done when:** the coverage test passes.
- **Commit:** `feat: See an example for every modifier`

### Step 4.23 — Performance: 5,000 animated copies
- **Goal:** prove the Phase 4 budgets and store their baselines.
- **Files:** new `perf/phase4-copies.spec.ts` (on `perf/lib.ts`, 0.5), plus M and L variants of the reference docs (`tests/fixtures/reference-docs/`, `scripts/make-reference-docs.mjs`, 0.5); baselines in `perf/baselines.json`.
- **Details:**
  - The scene is a 100×50 Repeat grid of a star, whose Transform-repeat turn and a Twist amount are keyed across 4 s.
  - Each frame rewrites the instance buffer on the CPU (5,000 × 40 bytes, the 4.5 layout) and uploads it with `bufferSubData`.
  - Assert:
    - 60 fps (p95 frame ≤ 16.7 ms);
    - no long task > 50 ms;
    - main-thread work ≤ 8 ms per frame while dragging a modifier slider;
    - a modifier slider's draft ≤ 50 ms and sharp ≤ 250 ms after release.
- **Done when:** the budgets in 19 §3.3 that Phase 4 touches pass, and the baselines are stored.
- **Commit:** `test: Phase 4 performance scenarios`

---

## Phase gate checklist
- [ ] Every step test above passes; `npm run check` and `npm run gate` are green.
- [ ] Preview equals export for every modifier: PNG, video, GIF, SVG, web page (SwiftShader; fails if skipped).
- [ ] `tests/fixtures/projects/` render pixel-identical (graph layers untouched by 4.12).
- [ ] 5,000 animated copies at 60 fps; hover ≤ 1 ms; slider draft ≤ 50 ms / sharp ≤ 250 ms; no shader compile during drags.
- [ ] V10 and V11 pass.
- [ ] Complexity:
  - 4 regions with nothing selected;
  - ≤ 5 rows plus More per section;
  - Affect starts collapsed;
  - the bar has ≤ 4 items.
- [ ] Break-ui on the whole app:
  - 1×1 and 16384² artboards;
  - 50 layers, each with 3 modifiers;
  - a layer 100,000 px away;
  - DPR 3; a 320×200 panel;
  - 100,000 copies;
  - an empty document;
  - 60-character names.
- [ ] Defaults tested on a 10 px and a 2,000 px shape (AD §8).
- [ ] Licence page lists Godot (MIT), thi.ng ports (Apache-2.0 NOTICE), Graphite (MIT), canvas-sketch-util (MIT), d3-* (ISC), fastnoise-lite (MIT).
- [ ] Every modifier and preset is found by Ctrl+K.
- [ ] The phase report is appended, then your hands-on sign-off and one final commit.

## Risks
- **Realisation cost:** one `realised` modifier after a 20,000-copy Repeat makes 20,000 paths. The "Realised" note and the copy warning make the cost visible. The order matters, and the "See an example" files show the cheap order.
- **Time offset multiplies upstream work** by the number of distinct frames. The section shows the count, and offsets are quantised to whole frames.
- **The GPU and the CPU twin can differ** (stroke joins at extreme scale). The pixel test at tolerance 0 on SwiftShader catches this. If it fails, export draws with the same instanced path (already the plan), never with a separate CPU path.
- **The old-project identity** relies on graph layers keeping `nodes.js`. Any shared `geo` change must keep the fixture set identical.
- **fastnoise-lite and flubber are unmaintained.** The risk is accepted (AA §3.3); vendor the single TypeScript source if typing breaks.
- **Scope:** about 25 modifiers. If time runs over, the cut order is Multiple strokes, then Contours, then Hobby (each can move to Phase 6 without blocking presets).

## Phase report
*(Appended at the gate: what was built, any deviations, the measured budgets, known issues.)*
