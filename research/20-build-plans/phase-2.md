# Phase 2: Select and basic shapes

**Goal** (19 §4): precise layout that feels as good as Figma. You can draw rectangles, ellipses, polygons and stars, select, move, resize, rotate, snap, align and style them, and export the result as SVG that re-imports exactly.

**Sources:** 19 §4 Phase 2, §3.3–3.4; 16 §1 (S1–S12), §2.5–2.6, §3.1, §3.5, §3.7, §3.9; notes M, X §3.4–3.5, S §4, 17 §3, V §2.4 and §7, Z §3–4, AC §4, AD §1–2, §7–8, AA §2.

## Entry conditions

- Phase 1 is signed off: Document v2, evaluator worker, Path model, geometry kernel, three-layer display, input layer, cmdk.
- `npm run check` passes, and the perf harness from Phase 0 has a stored baseline.
- The user has said go.

## Refresh before building (2026-12-26)

Checked against the code after Phase 1's sign-off (db40714) and the design-system pass (761e0cb..986cf04). What changed in this plan, and why:

- **Decisions:** 2a, 2b, 2c and X-1 (the engine layer) are approved (DECISIONS "All approved"); nothing in this phase waits on the user before 2.13.
- **Base UI 1.9.0 is installed** and has every part this phase names: `Toolbar`, `Collapsible`, `ToggleGroup`, `Toggle`, `ContextMenu`, `NumberField`, `Slider`, `Menu`. react-colorful 5.9.0 is MIT.
- **Already built by the design-system pass, so not rebuilt here:** roving tab stop in `toolbar.tsx`; `Button`/`IconButton` `tooltip` and `shortcut` props with `aria-keyshortcuts`; `PropertyRow htmlFor`/`focuses`; `Section` with its action outside `<summary>` (a control may not sit inside a summary); `NumberField` as a spinbutton that commits only typed changes and cancels a scrub with Escape; `ColorField` with 3/4/6/8-digit hex, alpha and an invalid state; `List tree` (treeitems with levels) for the Layers panel; one shared invalid look and focus ring for every input. Steps 2.1 to 2.3 below keep these behaviours and their browser tests (`toolbar`, `section`, `number-inputs`, `fields`, `list`) as the bar a rebuild must pass.
- **Worker entries** that register several features live in `src/app/workers/` (a composition root), since the lint rule cannot exempt a file pattern.
- **Known red tests carried in:** two machine-speed timing tests (`project-v2` 300,000-object refusal in 200 ms, `geo-stipple` first frame in 300 ms) fail on this machine as they did at the Phase 1 gate. They are judged on a quiet machine, not fixed here.
- **Low RAM:** run suites one at a time, e2e with `--workers=1`, never two long background jobs together (both were killed for memory on 2026-12-26).

## Uses from earlier phases

Names follow [CONSISTENCY §1](CONSISTENCY.md). Each line: the canonical name — the step that builds it.

| Name | Built in |
|---|---|
| `src/lib/perf.ts` (`mark`, `measure`, `frameStats`, `contexts`), `perf/lib.ts`, `perf/compare.ts`, `perf/baselines.json`, reference docs S/M/L | 0.5 |
| `src/lib/licences.json` → `public/licences.html` | 0.6 |
| Base UI (`@base-ui/react`), `menu.tsx`, `popover.tsx`, `tooltip.tsx` (`TooltipProvider`, `IconButton` `shortcut`), `PortalContainerContext` | 0.7 |
| `src/features/canvas/` camera (`createCamera`, `zoomAt`, `fit`, `nextPreset`, `toWorld`, `toScreen`), `use-camera-input.ts` | 0.8 |
| Zoom keys, Z-held click zoom, Space tap/hold (`use-canvas-keys.ts`, moved into the command registry in 1.18) | 0.9 |
| `view-store.ts`, `view-menu.tsx` (All overlays, Alt+O, deferred to here) | 0.11 |
| `hud.tsx` (lines for fps, slowest layer, contexts, cache MB) | 0.12 (cache line fed by 1.14) |
| `src/components/artboard-settings.tsx` (artboard section, ≤ 5 rows) | 0.15 |
| `src/lib/palettes/` (`Palette`, `loadLibrary`, `defaults.ts`), `src/components/palette-field.tsx` (palette picker popover), culori in dependencies, seed dice | 0.17, 0.18 |
| Preset picker (`src/features/presets/preset-picker.tsx`) | 0.20 |
| `src/features/document/types.ts`: `DocumentV2`, `DocObject`, `ShapeObject` (`source.kind: 'path'`), `GroupObject`, `Param`, `StyleStack`/`StyleItem`/`Paint`, `BlendMode`, transform `{x, y, scale, rotation, scaleX, scaleY, anchorX, anchorY}`; `meta.ts` `ParamMeta` (`tier`, `softRange`, `visibleWhen`, `unit`); `schema.ts`; `ids.ts`; `paths.ts` | 1.1 (transform `scaleX`/`scaleY` added in the consistency pass) |
| `session.ts` (`selectedId`; this phase makes it `selection: {ids: Id[]}`), `migrate.ts` | 1.2 |
| `store.ts`: `apply(recipe, {mergeKey?, history?, label?})`, `gesture(id, label?)` → `{update, commit, cancel}`, `undo`, `redo`, `jumpTo(index)`, `getHistory()`, `onPatches`; `history.ts` (Godot merge, 500 entries / 64 MB); `ops.ts` | 1.3 (`label`, `jumpTo` added in the consistency pass) |
| `use-doc.ts` `useDoc(store, selector, isEqual)`; `frame-dispatch.ts` `schedule(key, recipe)`; scrubs written through refs | 1.5 |
| `meta-registry.ts` (transform, opacity, style field metadata); `resolve.ts` | 1.7 |
| `src/features/geometry/path.ts`: `PathPoint`, `PathData {id, closed, nextId, chunks}`, `insertAfter`, `removePoint`, `setMode`; `flatten.ts`; `pack.ts` | 1.8 |
| `kernel.ts` `GeometryKernel` (`outline`, `offset`, `contains`, `nearest`, `bounds`, `area`); `scene-index.ts` `SceneIndex {load, update, remove, search}`; rbush; `tests/fixtures/shapes/awkward.ts` | 1.9 |
| Evaluator: `core.ts`, `demand.ts` (stage versions, demand), `settled.ts` (Canvas 2D drawer) | 1.12, 1.14 |
| `src/features/style/compile.ts` `compileStyle` (dash and profile → outlines) | 1.13 |
| `EvalRequest {live, view}`, `EvalResult {bounds, timings}`, mailbox `client.ts` (draft during gestures, final 150 ms after) | 1.14 |
| `display.ts` (`display.setLive(ids)` / `setLive([])`), `settled-layer.ts`, `live-layer.ts` (SmoothGraphics), `overlay.ts` (pixel-snapped render group), `handles.ts` (8 px handles, hit margin 4.5 px) | 1.15 (`setLive` named in the consistency pass) |
| `src/features/input/pointer.ts`, `gesture.ts` `GestureMachine` (S4 threshold 4 px / 6 touch, click and double-click decided on release, S9 re-run, Esc cancel, held-arrow merge), `modifiers-keys.ts` | 1.17 |
| `commands.ts` (`{id, label, keywords, keys?, when?, run}`), `keymap.ts` (tinykeys), `command-search.tsx` (cmdk, Ctrl+K / F3) | 1.18 |
| Export worker (`export.worker.ts`, `export-client.ts`) | 1.19 |
| Panels read through `useDoc` view models (`layerRowView`, `inspectorView`); paper, clipper2 and fastnoise only in worker chunks | 1.21 |
| `DriverMark` (`driver-mark.tsx`; renamed `controller-mark.tsx` in 5.1) | existing |

**D-2a (DECISIONS 2a): may features import each other?** DESIGN.md §10 says "a feature never imports from another feature", but `features/tools` must import `document`, `geometry`, `input`, `canvas` and `style`. *Recommendation:* treat `document`, `geometry`, `style` and `input` as a core layer below the other features (CONSISTENCY §1.1). That alone still forbids tools → `canvas` (overlay, camera) and display → evaluator `client.ts`, so the **engine layer** (`src/features/{evaluator,canvas}`, and `*.worker.ts` files as composition roots; CONSISTENCY §1.1, C-1) is also needed. Both are pending approval; step 2.0 writes whichever is approved into `.oxlintrc.json` and DESIGN.md §10.

## Steps

### Step 2.0 — Core and engine lint layers (added in consistency pass)
- **Goal:** the import rules that let tools use the core and engine features (D-2a, C-1).
- **Files:** `.oxlintrc.json` (`one-way-imports`: `src/features/{document,geometry,style,input}` as the core layer, then `src/features/{evaluator,canvas}` as the engine layer, before `src/features`; `*.worker.ts` treated as composition roots); DESIGN.md §10 (the layer note).
- **Details:** only the approved parts of DECISIONS 2a and CONSISTENCY C-1 are written. `canvas` may import the evaluator's `client.ts` and `protocol.ts` only.
- **As built:** outtrue's `one-way-imports` ranks one folder per layer, first match wins, so the core gets an order: `document` ← `geometry` ← `style` ← `input`, then `evaluator` ← `canvas`, then the rest of `src/features`. `canvas` joins the shared list of `no-cross-surface-imports`. The one import against that order, the dev-only `document/test-shape.ts` (it uses `geometry/path`), moves to `geometry/test-shape.ts`. "canvas uses only the evaluator's client and protocol" cannot be expressed by the rule, so review keeps it. Worker entries: see the refresh note.
- **Tests:** lint: a planted `tools → canvas` import passes; a planted `document → tools` or `geometry → canvas` import fails.
- **Done when:** `npm run check` passes with the new rules.
- **Commit:** `chore: add core and engine feature layers to the lint rules`

### Step 2.1 — Base UI parts the inspector and tools need
- **Goal:** add the Base UI wrappers Phase 0 did not build. Base UI, Menu, Popover and Tooltip already exist (0.7), and culori is already a runtime dependency (0.18).
- **Files:**
  - `menu.tsx` (from 0.7) gains `ContextMenu` on Base UI `ContextMenu`, sharing the Menu item parts and CSS (28 px items, shortcut column; §6.16);
  - new `src/design-system/components/toggle-group.tsx` on Base UI `ToggleGroup` (segmented control, §6.3; the `.segmented` CSS already exists);
  - `section.tsx`: closed bodies unmount, open bodies get `content-visibility`, open state remembered (below);
  - `toolbar.tsx` rebuilt on Base UI `Toolbar` (roving focus) for the tool strip (2.7), keeping its look and its API, replacing the hand-written roving code from 262bae0;
  - `src/design-system/INDEX.md`, DESIGN.md §6.2, §6.3, §6.11, §6.16.
- **Uses:** `@base-ui/react` (MIT, installed in 0.7). react-colorful moves to 2.3, the step that uses it.
- **Revised (2026-12-26): Section stays on native `<details>`.** The design-system pass made `<details>`/`<summary>` the verified structure: Enter and Space toggle for free, the action sits beside the summary in `.section-host`, and `section.browser.test` covers it. Base UI `Collapsible` would rebuild that with no gain, so only the plan's goals are added on top: unmount when closed, `content-visibility` when open, remembered open state.
- **Details:**
  - Base UI is imported only inside `src/design-system` (the lint rule from 0.7).
  - Zero radius, tokens only.
  - `Section` keeps its API (`title`, `defaultOpen`, `action`). The closed panel unmounts (`keepMounted` false). The open body gets `content-visibility: auto; contain-intrinsic-size: auto 240px`. Open state is stored per object kind and section id in `localStorage`.
- **State page:** `states/ds-floating`: context menu (empty, 40 items, disabled with hint, long labels, at all four screen edges); toggle group (2 and 6 options, long labels, 240 px wide); section open, closed and with an action; toolbar (vertical, 200 px tall, scrolling). The `menu`, `popover` and `tooltip` pages from 0.7 are re-run, not rebuilt.
- **Tests:** vitest + browser: Section unmounts its children when closed and remembers being opened; context menu opens on right-click and Shift+F10 and returns focus on Esc; toggle group arrow keys move the choice; the existing `toolbar.browser.test` passes unchanged on the Base UI toolbar.
- **Done when:** the outtrue lint passes, with no Base UI import outside the design system; break-ui fixes are made.
- **Commit:** `feat: add context menu, toggle group, collapsible section and Base UI toolbar`

### Step 2.2 — NumberField, ParamSlider and typed maths
- **Goal:** scrub at 60 fps through refs, with infinite drag and maths in typed values.
- **Files:**
  - `src/design-system/components/number-field.tsx` rebuilt on `NumberField.Root/ScrubArea/ScrubAreaCursor/Input`, keeping every behaviour `number-inputs.browser.test` covers (large values without grouping while editing, commit only when the text changed, Escape cancels a scrub, focus kept). If Base UI cannot keep one of them, keep our input and adopt only `ScrubArea`, and say so in the build log;
  - `param-slider.tsx` on Base UI `Slider` (same look);
  - new `vec-field.tsx`;
  - `src/design-system/number.ts` gains `evalExpression()`.
- **Details:**
  - Scrubbing:
    - `pixelSensitivity` 1, so one step per pixel (DESIGN §6.5);
    - `teleportDistance` set, so the pointer wraps and drags are endless;
    - Shift ×10 (`largeStep`), Alt ×0.1 (`smallStep`);
    - the scrub runs inside one `store.gesture(id, label)` (1.3); `onValueCommitted` calls its `commit()`, giving one undo entry.
  - During a scrub, the value lives in a ref. The text node is written directly, and the value goes through `frame-dispatch.ts` `schedule(key, recipe)` (1.5). There is no React state per move (AC §4). This keeps 1.5's ref path; only the widgets change.
  - `evalExpression`:
    - a ~60-line recursive-descent parser for `+ - * / ( )`, unary minus, and `%`;
    - no `eval` and no `new Function`;
    - text it cannot parse is not committed (§6.5).
  - **DECISION NEEDED (D-2b): what does `%` mean?** *Recommendation:* for X, Y, W and H, `%` is a percentage of the artboard's width or height (Figma's parent-relative habit). Anywhere else, `50%` means 0.5 × the soft-range maximum.
  - A driven value shows its live value greyed. It subscribes to the transport tick and writes through a ref, never through React.
- **State page:** `states/number-field`: integer, 0.1 step, unit, min = max, disabled, driven (greyed live), invalid text, 1e9, −0, 320 px panel.
- **Tests:**
  - unit: `evalExpression` table (`120+40` = 160, `2*(3+4)` = 14, `50%` with a context, `1/0` rejected, `abc` rejected);
  - browser: a 200 px scrub gives 200 steps;
  - perf: scrubbing the X field with document M commits React at most once per frame, at ≥ 60 fps under 4× CPU slow-down.
- **Done when:** the scrub-budget perf test passes, and typed maths works in every field.
- **Commit:** `feat: rebuild number field and slider on Base UI with typed maths`

### Step 2.3 — Colour, gradient bar, XY pad, angle dial
- **Goal:** the small editor widgets of Z §4.
- **Files:** new in `src/design-system/components/`:
  - `color-field.tsx`: the existing `ColorField` (in `fields.tsx`, hex 3/4/6/8 digits, alpha, invalid state) moves here and gains the Popover with react-colorful and OKLCH text; `package.json` and `src/lib/licences.json` add react-colorful (MIT);
  - `gradient-bar.tsx`;
  - `xy-pad.tsx`;
  - `angle-dial.tsx`;
  - no new palette picker: the colour field's popover embeds the palette strip from 0.18's `src/components/palette-field.tsx`, passed in as a slot, and the palette data comes from `src/lib/palettes/` (0.17), so the design system imports neither.
- **Details:**
  - **Gradient bar:**
    - a Base UI `Slider` with one thumb per stop (`thumbCollisionBehavior: 'none'`);
    - click on the bar adds a stop with the colour interpolated by culori at that point;
    - drag a stop more than 24 px off the bar to remove it (a minimum of 2 stops);
    - each stop opens a popover colour picker;
    - the strip is painted with culori samples (sRGB now; OKLab in Phase 6).
  - **XY pad** (~100 lines): pointer capture, Shift locks to the dominant axis, arrow keys step (Shift ×10), two NumberFields beside it.
  - **Angle dial** (~80 lines): atan2, Shift snaps to 15°, wheel ±1°, with a NumberField.
- **State page:** `states/widgets`: gradient with 2, 12 and 64 stops, stops at the same position, a transparent stop; XY at the range limits; dial at −720°, 0° and 359.9°; colour field with an invalid hex.
- **Tests:**
  - unit: stop insertion colour;
  - browser: drag-off removes a stop but never the last two; Shift snaps the dial to 15°.
- **Done when:** every widget is keyboard-operable and passes break-ui.
- **Commit:** `feat: add colour field, gradient bar, XY pad and angle dial`

### Step 2.4 — Inspector rebuild
- **Goal:** the AD §1–2 inspector: it follows the selection, shows ≤ 5 core rows + one More fold, never hides changes, and has Changed only and search.
- **Files:**
  - `src/components/inspector.tsx` split into `src/components/inspector/` with `inspector.tsx` (shell), `param-row.tsx` (Param → control from its `ParamMeta`, 1.1/1.7), `section-rows.ts` (core/More split), `tool-options.tsx`, `multi.tsx` (Mixed values);
  - the artboard section is 0.15's `src/components/artboard-settings.tsx`, reused as is;
  - the shell keeps 1.21's `useDoc` view model (`inspectorView(id)`), extended to a list of ids;
  - the existing `LibrarySettings`, sketch parameter UI, palette field (0.18) and seed dice (0.18) move over unchanged in behaviour.
- **Details:**
  - **Content by selection:**
    - nothing selected: artboard and document settings, plus the tertiary line "Select something to edit it, or draw with a tool on the left.";
    - a drawing tool active and nothing selected: that tool's options;
    - several things selected: only the shared Params, with "Mixed" for differing values; typing sets them all.
  - **Rows:**
    - each section renders the Params with `tier: 'core'` (at most 5, asserted in dev) and hides rows whose `visibleWhen` is false;
    - More is one fold, never nested, with the header "More · N changed";
    - any More Param that differs from its default, or has a controller, is lifted above the fold.
  - **Header:**
    - a **Changed only** toggle (a ToggleGroup) leaves only changed or driven rows, and hides sections without any;
    - a **search field** filters rows by label and description (case-insensitive) and opens folds that contain matches.
  - 19 places Changed only and search in Phase 2 (AD said 4; 19 wins). Search shows once more than 3 sections are present.
  - Section order for a shape: **Transform** (X, Y, W, H, Rotation; More: pivot (`anchorX`/`anchorY`), flip H/V (negative `scaleX`/`scaleY`), Individual Origins), **Shape** (per kind, 2.13), **Style** (2.15), **Layer** (Opacity, Blend; More: seed for sketches, mask).
  - Each row's lead slot keeps the `DriverMark` (renamed `ControllerMark` in 5.1).
- **State page:** `states/inspector-v2`: nothing selected; tool active; one rect; 3 mixed; 50 selected; a sketch with 40 params; every More row changed; search with no hits; Changed only on an untouched object (it shows "No changes" with a Show all button); 320×200 panel.
- **Tests:**
  - unit: `splitRows()` lifts changed and driven rows and caps core at 5;
  - browser: a closed section has no DOM children; search opens the fold with the match;
  - perf: selecting a layer in document L updates all views in ≤ 100 ms.
- **Done when:** the complexity check passes (≤ 5 rows + More per section unless changed); old sketch layers edit as before.
- **Commit:** `feat: rebuild the inspector with core rows, More, Changed only and search`

### Step 2.5 — Scene index culling and point search
- **Goal:** extend 1.9's rbush `SceneIndex` so it serves hit testing and on-screen culling, and check 1.15's Pixi render groups.
- **Files:**
  - `src/features/geometry/scene-index.ts` (from 1.9): adds `searchPoint(p, marginWorld)` and bounds-version updates;
  - `src/features/canvas/display.ts` (cull through the index; the main-thread index is fed from `EvalResult.bounds`, 1.14);
  - the evaluator demand set (`demand.ts`, 1.12) reads `visibleIds()` from the same rect query instead of its own scan;
  - `hud.tsx` (0.12) gains a "drawn / culled" line.
- **Uses:** `rbush` (installed in 1.9).
- **Details:**
  - Entries hold world-space AABBs, including stroke half-width and the miter allowance.
  - An entry is updated only when the object's bounds version changes, so no full rebuild ever happens. Bulk `load()` runs on project open.
  - `search(rect)` (1.9) and the new `searchPoint(p, marginWorld)`.
  - Groups are indexed by their children only.
  - **Render groups:** 1.15 already makes the camera container and the overlay Pixi render groups (`isRenderGroup: true`); this step only asserts it in a test.
- **Tests:**
  - unit (fast-check): after random inserts, moves and deletes, the index answers the same as a linear scan;
  - unit: both render groups are set;
  - perf: one bounds update ≤ 0.2 ms with 10,000 objects; 2 ms is the flatbush trigger (19 §5).
- **Done when:** off-screen objects are not drawn (the HUD counter shows it).
- **Commit:** `perf: cull through the rbush scene index`

### Step 2.6 — Hit testing
- **Goal:** the 16 §2.5 rules, ≤ 1 ms on hover.
- **Files:** new `src/features/geometry/hit.ts` (point-in-shape and distance-to-stroke on flattened curves, reusing `kernel.contains` and `kernel.nearest` from 1.9 and `flatten.ts` from 1.8), `src/features/tools/hit-test.ts`.
- **Details:**
  - Candidates come from `searchPoint` (2.5) with margin = 4.5 / zoom (4 on coarse pointers; the 4.5 px matches 1.15's overlay hit margin) and are walked top-down in z-order.
  - A shape with a fill item that is `on` hits inside, using its fill rule. Any shape hits within margin + strokeWidth/2 of its outline. The margin is never below 0.63 / zoom (Excalidraw's floor).
  - When several unfilled shapes contain the point, the smallest area wins; one larger than the viewport is skipped.
  - Groups are never hit directly. Selection logic (2.8) maps a hit to the outermost unentered group.
  - Locked or hidden objects are not hit.
  - **Sketch layers:** after each settled render (and every 250 ms while playing), the display keeps a quarter-resolution alpha mask for each sketch layer. A hit is an alpha > 8/255 within the margin. This keeps hover synchronous.
  - Zero-width straight lines skip the AABB test (tldraw's comment).
- **Tests:**
  - unit table: filled vs unfilled, nested hollow circles (smallest wins), even-odd hole, stroke 40 px wide, zoom 1% and 6,400%, a line of zero height;
  - perf: hover over document L ≤ 1 ms at p95.
- **Done when:** the table passes and the hover budget holds.
- **Commit:** `feat: add hit testing with fill, stroke margin and smallest-wins rules`

### Step 2.7 — Tool framework, toolbar, Hand and Zoom
- **Goal:** a tool registry, the tool strip, and H and Z.
- **Files:**
  - new `src/features/tools/registry.ts` (`Tool {id, key, icon, label, cursor, machine, options?}`);
  - `src/features/tools/tool-strip.tsx` (the design-system `toolbar.tsx` on Base UI Toolbar, 2.1, with `IconButton` `pressed`, `tooltip` and `shortcut`, which set `aria-keyshortcuts`; a vertical strip inside the canvas region, so the screen stays at 4 regions);
  - `hand.ts`, `zoom.ts`;
  - `src/app/app.tsx` mounts the strip and routes canvas pointer events to the active tool's `GestureMachine` (1.17).
- **Details:**
  - **Keys:** V Select, R Rectangle, O Ellipse, Y Polygon/Star, H Hand, Z Zoom (P and A come in Phase 3).
  - Tools are registered in `commands.ts` (1.18), so Ctrl+K finds them.
  - **Zoom tool:** reuses 0.9's Z-held click zoom (`camera.zoomAt`, `nextPreset`): as a tool, click zooms in one preset step around the point, Alt+click zooms out, and the new part is a drag that zooms to the rectangle (`camera.fit`).
  - **Hand:** a drag pans. Phase 0's Space hold (0.9) still pans in every tool. **During a pointer drag, Space belongs to the tool** (move the shape being drawn), so the camera handler ignores it while a gesture is active.
  - A tool switch mid-gesture cancels the gesture and leaves no empty shape (tldraw #10401).
  - Esc in a drawing tool returns to Select.
- **State page:** `states/tool-strip`: every tool active, hover tooltips, disabled (in Present mode), 200 px tall viewport (the strip scrolls).
- **Tests:** browser: each key switches tool; Z drag frames the rectangle (V2 drift ≤ 0.5 px); a switch mid-drag leaves no history entry.
- **Done when:** the tools are discoverable by key, tooltip and Ctrl+K.
- **Commit:** `feat: add the tool registry, tool strip, Hand and Zoom tools`

### Step 2.8 — Select: click, hover, groups, marquee
- **Goal:** 16 §3.1 selection rows.
- **Files:**
  - new `src/features/tools/select/` with `machine.ts` (states `Idle`, `PointingCanvas`, `PointingShape`, `PointingSelection`, `PointingHandle`, `PointingRotate`, `Translating`, `Resizing`, `Rotating`, `Brushing`; built on 1.17's `GestureMachine`), `hover.ts`, `marquee.ts`;
  - overlay drawing in `src/features/canvas/overlays/selection.ts` (on 1.15's `overlay.ts`);
  - `src/features/document/session.ts` (1.2): `selectedId` becomes `selection: {ids: Id[]}` (CONSISTENCY §1.2); the layer list, inspector, Shift+2 fit selection (0.9) and every `selectedId` reader move to it.
- **Details:**
  - **Hover:** a 1 px white outline on the hovered object (a "Hover outline" row added to 0.11's View menu, X §3.4).
  - **Press on an unselected object:** selects it on press, so a drag moves it.
  - **Press on an already-selected object:** the selection change waits for pointer-up, so a multi-selection drags by any member (tldraw).
  - **Double-click**, decided on pointer-up: enter a group (one level per double-click), or start point editing on a path (Phase 3; in Phase 2 it opens the Shape section).
  - Shift+click toggles. Esc clears the selection, or leaves an entered group.
  - **Drag threshold:** 4 screen px (6 for touch) (S4), from 1.17's `GestureMachine`, not re-implemented.
  - **Marquee:**
    - it draws after the threshold;
    - left-to-right **encloses** (solid outline), right-to-left **touches** (dashed);
    - the direction locks once |dx| ≥ 15 px (Graphite `consts.rs`);
    - objects that would be selected get the hover outline live;
    - Shift adds;
    - a marquee writes no history (selection is view state) and never merges into the previous step (tldraw #10412).
  - A selection that exactly matches the artboard is drawn 1 px inside, so it stays visible.
- **State page:** `states/select-overlay` (overlay in isolation): one shape; 50 shapes; tiny (2 px) and huge (100,000 px away) shapes; entered group; artboard-sized selection; DPR 1, 1.5, 3.
- **Tests (Playwright):** each row of the 16 §3.1 table that 2.8 owns; a 3 px wobble selects without moving (S4); double-click into a nested group; marquee in both directions.
- **Done when:** these rows pass; the hover budget holds.
- **Commit:** `feat: add select tool clicking, hover outline, groups and marquee`

### Step 2.9 — Move, duplicate and nudge
- **Goal:** translating with one undo per gesture.
- **Files:** `select/translate.ts`, `select/nudge.ts`, `src/features/document/ops.ts` (1.3; adds `moveObjects`, `duplicateObjects`).
- **Details:**
  - The gesture opens `store.gesture(id, 'Move N objects')` (1.3) through the `GestureMachine` (1.17). Every frame it re-applies from the start state (D8). Esc calls the gesture's `cancel()`; a zero-length drag aborts.
  - The moved objects are lifted into the live layer with `display.setLive(ids)` and settled on release with `display.setLive([])` (1.15, S2).
  - **Shift** locks to horizontal, vertical or 45°, applied before snapping.
  - **Alt** duplicates live: pressing or releasing it mid-drag adds or removes the copies at once (S9).
  - **Nudge** extends 1.17's nudge (physical Shift, held-arrow merge) and 1.15's handle arrows from one object to the whole selection:
    - arrows move 1 art px, Shift 10;
    - read the physical ShiftLeft/ShiftRight from `KeyboardEvent.code`;
    - held repeats merge into one history entry through `apply(…, {mergeKey: 'nudge:<ids>', label})`; Penpot's window (the entry closes 1 s after the last nudge or 250 ms after key-up) replaces 1.3's 600 ms for this key only;
    - Space+arrow and Alt+arrow do not nudge (tldraw #10397).
  - Edge scrolling: the camera pans while the pointer is within 16 px of the viewport edge during a drag.
- **Tests:**
  - browser: one drag gives one undo; Esc restores exactly; holding an arrow 2 s gives one undo; Alt pressed mid-drag adds the duplicate in the same frame (S9);
  - perf (S2): dragging one shape among 2,000 on screen stays at ≤ 8 ms main-thread per frame, 60 fps, and follows the pointer within 1 frame.
- **Done when:** S2, S4, S6 and S9 pass for move.
- **Commit:** `feat: move, Alt-duplicate and merged nudges for the select tool`

### Step 2.10 — Resize, rotate and pivot
- **Goal:** transform handles with the M §3 maths.
- **Files:** `select/resize.ts`, `select/rotate.ts`, `select/pivot.ts`, `src/features/canvas/overlays/handles.ts` (1.15's `handles.ts`, moved here with `git mv` and extended, CONSISTENCY §1.5), `src/features/geometry/resize.ts` (per-kind resize), new `src/features/canvas/cursors.ts` (rotated SVG cursors).
- **Details:**
  - **Handles:** 8 px squares (S7, as 1.15 already draws them), and side targets 8 px thick along each edge.
    - Graphite's thinning rule: hide the midpoints below 20 px, the corners below 12 px; below 10 px the edges win; below 40 px only the outside of the box resizes.
    - **DESIGN.md §6.25 says 7 px handles and a rotate stem, and 1.15 draws a 24 px rotate stem.** 19 says 8 px and rotate zones (DECISIONS 2i), so this step removes 1.15's stem and updates §6.25.
  - **Resize:**
    - the origin is the opposite handle, or the centre with Alt;
    - the pointer delta is un-rotated by the shared selection rotation;
    - Shift keeps the proportions (the dominant axis wins, keeping the sign);
    - dragging past the opposite edge flips (a negative `scaleX`/`scaleY` on the transform, 1.1);
    - minimum size 1 art px;
    - Alt scaling is capped at 25× (Graphite).
  - **How each kind resizes:**
    - live shapes change their parameters (w, h, radii are clamped, not scaled);
    - paths (`ShapeObject` with `source.kind: 'path'`) move their points (handles scaled with them, ids kept: S11);
    - groups apply this rule to every descendant;
    - sketch layers (and image objects, once 3.10 adds them) scale uniformly through `transform.scale` (side handles hidden).
  - **Stroke width never scales.**
  - **DECISION NEEDED (D-2c): a child rotated against a non-uniform group or selection resize.** A rect can't take a skew. *Recommendation:* tldraw's rule. Scale the child's position exactly, and its w and h by the scale projected onto its own axes (no skew, slightly approximate). Paths get the exact affine. Show nothing extra.
  - **Rotate:**
    - invisible 16 px zones diagonally outside each corner, with the cursor turning with the angle;
    - Shift snaps to 15° (rounded, not floored);
    - without Shift, 1° rounding;
    - the angle shows in a micro pill.
  - **Pivot:**
    - the selection centre by default; for one object it is the transform's `anchorX`/`anchorY` (1.1), for several it is session state;
    - a draggable pivot cross (Alt+drag it; 1.15's anchor cross, extended), with a 9-point reference picker in the Transform section's More;
    - **Individual Origins** (V §2.4) is a toggle in Transform More and in the View menu: rotate and scale each object about its own centre.
  - Snapping is off when resizing a selection that isn't at a multiple of 90° (16 §2.6).
- **State page:** `states/transform-handles`: tiny, thin (1×400), rotated 37°, flipped, group with a rotated child, locked (dashed, no handles), DPR 3.
- **Tests:**
  - unit: resize maths (flip sign, cap, min size); per-kind resize (a rect keeps its radius; a path keeps its ids; stroke width unchanged);
  - browser: Shift rotate lands on 15° multiples; a cursor angle check; Individual Origins rotates 30 shapes in place.
- **Done when:** the 16 §3.1 resize and rotate rows pass on rotated and grouped objects, the handles thin out, and the cursor turns.
- **Commit:** `feat: resize, rotate, pivot and Individual Origins`

### Step 2.11 — Snapping, guides and distance labels
- **Goal:** S5 with Graphite's feel and Excalidraw's targets.
- **Files:**
  - new `src/vendor-ports/excalidraw/snapping.ts` (port of `packages/excalidraw/snapping.ts`, element types replaced by our `SnapBox`);
  - new `src/vendor-ports/graphite/snap-tunables.ts` (constants + the hysteresis "unseat" rule from `libraries/snapping/src/tunables.rs` and `solve.rs`);
  - new `src/features/tools/snap/session.ts` (glue: candidate cache, velocity gate, two passes; added in consistency pass: it takes the moving point set as input, so 9.7's chosen base point plugs in);
  - `src/features/canvas/overlays/snap-guides.ts`, `overlays/distance-pills.ts`.
- **Uses:**
  - Excalidraw MIT: header `// Ported from excalidraw/excalidraw@<commit> packages/excalidraw/snapping.ts` + the MIT text "Copyright (c) 2020 Excalidraw";
  - Graphite: the MIT notice from `LICENSE-MIT`, quoted verbatim;
  - both are appended to `licences.json`.
- **Details:**
  - **Targets:** the corners, edge midpoints and centre of visible, non-selected objects (rotated corners per Excalidraw), the artboard edges and centre, guides, and equal gaps. The grid applies only when no object snap fired.
  - Candidates are collected once at gesture start (Excalidraw `SnapCache`), from `sceneIndex.search(viewport)` (1.9, 2.5).
  - **Feel:**
    - catch at 8 screen px, release at 12, a rival must be 2 px nearer to take over, ties within 0.5 px go to the more specific kind;
    - no object snapping while the smoothed pointer speed is above 0.5 px/ms.
  - **Port-time check:** 19 asks to confirm 8/12 against Graphite. `consts.rs` `SNAP_POINT_TOLERANCE = 5` is the **pen close and insert** tolerance (N §1.1), and object snapping lives in `libraries/snapping/src/tunables.rs`. Read both at the pinned commit. Use tunables.rs for objects and 5 px for the pen (Phase 3). If tunables.rs no longer says 8/12/2, raise it before porting.
  - **Two passes:** find the per-axis minimum offset (rounded to 1e-6), then re-run with threshold 0 at the snapped position to draw every exact guide.
  - **Keys:** Ctrl/Cmd inverts snapping while held; Shift axis-lock is applied first; Alt from-centre doubles the delta inside the resolver.
  - **Guides:** 1 device px, white at 60% (DESIGN §6.25), × end marks 2.5 px, gap ticks.
  - **Distance pills:** while dragging, the distance to the nearest neighbour on each side. Holding Alt with a selection shows the distances to the hovered object (Figma and Graphite).
  - A Snapping switch in the View menu (0.11, `view-store.ts`).
- **State page:** `states/snap-guides`: 0, 1 and 40 simultaneous guides; a pill with a 7-digit value; guides at 1% and 6,400%.
- **Tests:**
  - unit: hysteresis (engage at 8, hold to 12, a rival 1.5 px nearer doesn't take over); velocity gate; equal-gap detection;
  - browser: drag past an edge and the snap never flickers over 100 frames of ±1 px jitter at 9–11 px; Ctrl disables;
  - perf: the snap query is ≤ 1 ms per frame with 2,000 visible objects.
- **Done when:** S5 passes; shapes snap while drawn (2.14); snapping is off for rotated resizes.
- **Commit:** `feat: port Excalidraw snapping with Graphite hysteresis, guides and distance pills`

### Step 2.12 — Rulers, guides, grids and safe areas
- **Goal:** the X §3.5 rulers and guides, plus the View menu overlays.
- **Files:**
  - new `src/vendor-ports/graphite/ruler.ts` (tick maths from `frontend/.../RulerInput.svelte`, MIT);
  - `src/features/canvas/rulers.tsx` (a Pixi or canvas strip);
  - `overlays/guides.ts`, `overlays/pixel-grid.ts`, `overlays/layout-grid.ts`, `overlays/safe-areas.ts`;
  - `view-menu.tsx` rows (0.11), including the All overlays row (Alt+O) that 0.11 deferred to this phase;
  - `DocumentV2` gains `guides: Guide[]` and `layoutGrid: LayoutGrid | null` in `types.ts` and `schema.ts` with defaults (Phase 1 has neither). They sit on the document, not on `artboard`, because `artboard` can be `'auto'` (1.1).
- **Details:**
  - **Rulers:** 20 px, art-px units with 0 at the artboard's top-left; major spacing is the smallest {1,2,5}×10ⁿ giving ≥ 80 screen px; 5 minor and 2 micro ticks (16/6/3 px marks). They mark the cursor and shade the selection extent. Shift+R toggles them.
  - **Guides:** drag out of a ruler to create, drag back to remove, double-click to type a position. They snap to whole art px, feed snapping, and are undoable. Shift+; toggles them.
  - **Pixel grid:** only at ≥ 400% (where 0.10 switches to nearest-neighbour), 1 device px, white at 10%. Ctrl+' toggles it.
  - **Layout grid:** columns, rows, margin, gutter; rule of thirds; centre cross. Shift+G toggles it.
  - **Safe areas:** 90% and 80%; 4:5 and 1:1 crops inside 9:16.
  - Alt+O hides all overlays.
- **State page:** `states/rulers`: zoom 1%, 100%, 6,400%; a 1×1 and a 16384² artboard; 200 guides; negative coordinates.
- **Tests:** unit: tick spacing table; browser: create, move and remove a guide (each one undo); pixel-grid lines on device pixels (V4 read-back).
- **Done when:** V4 still passes with every overlay on.
- **Commit:** `feat: add rulers, guides, pixel and layout grids, safe areas`

### Step 2.13 — Live shape model and geometry
- **Goal:** Rectangle, Ellipse and Polygon/Star as live shapes.
- **Files:**
  - `src/features/document/types.ts` (1.1): `ShapeObject.source` gains the primitive kinds `rect`, `ellipse`, `polygon` and `star`, each `{kind, params: Record<string, Param>}` (CONSISTENCY §1.2);
  - `meta-registry.ts` (1.7): the metadata for those Params;
  - new `src/features/geometry/primitives.ts` (Params → `PathData`, 1.8, with stable generated ids);
  - `schema.ts` (new source kinds; old files need no upgrade rule, since only `path` existed).
- **Details:**
  - **Rect:** `w`, `h`, four radius Params and four `cornerKind` Params (round | inverted | chamfer; one value per Param, since a Param holds one value), `radiusLinked`. Adjacent radii are scaled down together when their sum passes the side length (Figma).
  - **Ellipse:** `w`, `h`, `start`, `end` (degrees; arcs and pies), `inner` (0–1, a donut).
  - **Polygon** and **Star** (one tool, Y; the Shape section's Star switch swaps the source kind and keeps the shared Params): `sides` (3–60), `inner` (0.05–1, star only), `radius` and `cornerKind` for all corners.
  - **DECISION NEEDED (D-2d): polygon corners.** *Recommendation:* one radius and kind for all corners of a polygon or star, and per-corner values only on rectangles. Figma does the same, and 19's "each corner" fits the rectangle.
  - **Param metadata:**
    - core: Rect: Radius, Corner kind, W, H; Ellipse: Start, End, Inner; Polygon: Sides, Star, Inner, Radius;
    - More: the 4 separate radii and kinds.
  - Generated paths reuse deterministic ids (`PathData.id` = `${objId}:${index}`, point ids 0…n−1 in order, `nextId` = n), so references stay stable while the Params stay the same.
- **Tests:**
  - unit (fast-check): the generated path's bounds equal w×h for any radii; radius clamping; inverted and chamfer corners have the right area (analytic);
  - awkward set: a radius larger than the side, w = 0, sides = 60, inner = 1.
- **Done when:** the evaluator draws all four kinds identically in the worker (`settled.ts`) and in Pixi (`live-layer.ts`) (pixel test).
- **Commit:** `feat: add live rectangle, ellipse and polygon/star shapes`

### Step 2.14 — Shape tools and canvas handles for live settings
- **Goal:** 16 §3.5.
- **Files:** `src/features/tools/shapes/draw-shape.ts` (one machine, three kinds), `shapes/handles.ts` (live-setting handles), `src/features/canvas/overlays/shape-handles.ts`.
- **Details:**
  - **Drawing:** drag corner to corner; Shift for a square, circle or regular shape; Alt from the centre; Space mid-drag moves the shape being drawn.
  - **Click without a drag** places a default 100×100 shape at the point (S4 threshold). The tool returns to Select after one shape; holding Shift on release keeps it (Figma habit).
  - **S1:** the corner shown under the cursor is the saved corner, the snapped point is computed once per frame and reused at commit, and a pointermove that arrives before the press is handled doesn't turn a click into a drag.
  - **Defaults** (AD §8):
    - a palette fill (the first unused colour of the document palette) and a 2 px stroke in the palette's contrast colour, never black on black;
    - corner radius 0;
    - polygon sides 5.
  - **Canvas handles** (dots, 8 px; S7):
    - rect radius: a dot inset along each corner's diagonal; Alt drags one corner only;
    - ellipse: start and end dots on the rim, and an inner dot;
    - polygon: a sides dot to the right of the top vertex, with the count following the drag angle around the centre;
    - star: an inner dot dragged along its radius.
  - Every handle drag is one undo step. A driven Param asks "Replace … with a fixed value?" first (19 §1).
  - Creating a shape registers an Adjust-last-action entry (2.17) with W, H, radius and sides.
- **State page:** `states/shape-handles`: a 4 px rect (handles hidden below 12 px), radius at maximum, a pie at 359°, a 60-sided star, rotated 45°.
- **Tests:** Playwright: S1 (0 px between the shown corner and the saved corner, over 50 random drags with snapping on); Shift and Alt pressed mid-drag apply in the same frame (S9); a click places a default shape; every handle changes its Param.
- **Done when:** the 16 §3.5 done-when holds: shapes snap while drawn, and every live setting has a handle.
- **Commit:** `feat: add rectangle, ellipse and polygon tools with live-setting handles`

### Step 2.15 — Style stack (basic) and the Style section
- **Goal:** S §4 Phase 2 scope.
- **Files:**
  - the types are 1.1's `StyleStack`, `StyleItem` (`FillItem | StrokeItem`) and `Paint` in `src/features/document/types.ts` (there is no `style/model.ts`); this step only adds the radial `aspect` field (`types.ts`, `schema.ts` with default 1);
  - new `src/features/style/paint.ts` (solid, linear, radial);
  - `src/features/style/compile.ts` (1.13 already turns dashes into outlines through `kernel.outline`; this step adds even-odd → non-zero for Pixi);
  - new `src/features/style/blend.ts`;
  - renderers in the evaluator's Canvas 2D drawer (`src/features/evaluator/settled.ts`, 1.14) and the Pixi live drawer (`src/features/canvas/live-layer.ts`, 1.15);
  - `src/components/inspector/style-section.tsx`.
- **Details:**
  - **Items** (1.1 names): `type` (`'fill' | 'stroke'`), `paint`, `opacity`, `blend`, `on`, plus the stroke's `width`, `cap`, `join`, `miterLimit`, `dash {array, offset, alignToCorners}`. `clip`, `feather`, `offset`, `profile`, `align` and `paintAlong` exist in the schema but stay hidden until Phase 6 (per-point width, 3.8, is the first user of `profile`).
  - **Gradients** are stored in shape-local coordinates (`from`, `to` + `aspect`), with `spread` pad only and `space: 'srgb'`. Their canvas handles are 2 points and an aspect dot, shown while the paint popover is open.
  - **DECISION NEEDED (D-2e): which 12 blend modes.** S §1.5 lists 15 modes Pixi can do. *Recommendation:* normal, multiply, screen, overlay, darken, lighten, color-dodge, color-burn, hard-light, soft-light, difference, exclusion. Saturation, color and luminosity join hue and add in Phase 6, so the non-separable set ships together. Old projects' `add` keeps working as a legacy value with a "(legacy)" label.
  - **Advanced blends:** `import 'pixi.js/advanced-blend-modes'` and `useBackBuffer: true` in the live layer.
  - **Inspector:** the Style section lists paint items (one row each: swatch, kind, opacity, eye, remove; + adds a fill or stroke; drag to reorder). Stroke width is inline on a stroke row; caps, joins, miter and dash are in the item's popover. Fill rule is in More.
  - **DECISION NEEDED (D-2f): do paint items count toward the 5-row limit?** *Recommendation:* no. They are content, like layers, not settings. Keep the section's own settings (fill rule, object opacity) within the rule.
  - **Palette picker:** the document palette (the 0.17 palettes, through 0.18's palette strip) is shown at the top of every colour popover.
- **State page:** `states/style-section`: 0 items, 1 fill, 12 items, a disabled item, a gradient with 64 stops, a dash `[0, 4]`, stroke width 0 and 500.
- **Tests:**
  - unit: dash compile (total dash length and count on a known rect); even-odd conversion area;
  - pixel: each blend mode × {Canvas 2D worker, Pixi live, PNG export} within tolerance;
  - **preview equals export** for a style test sheet.
- **Done when:** a poster with several fills and strokes, gradients and blends renders the same in all three paths.
- **Commit:** `feat: add the basic style stack with gradients, dashes and 12 blend modes`

### Step 2.16 — Align and distribute
- **Goal:** 16 §3.9.
- **Files:** `src/features/tools/arrange/align.ts`, ops in `document/ops.ts`, a row of icon buttons at the top of the Transform section when 2 or more objects are selected.
- **Details:**
  - Left, centre, right, top, middle and bottom, relative to the selection bounds, or to the artboard when one object is selected.
  - Distribute horizontally and vertically, with equal gaps.
  - **Tidy** spaces the objects evenly in reading order.
  - Shortcuts Alt+A/D/W/S/V (Figma); all are in Ctrl+K. Figma's Alt+H (align horizontal centres) is **not** bound, because Alt+H is the HUD (0.12); that command is reached through its button and Ctrl+K.
  - Distribute registers Adjust last action with **Spacing**.
- **Tests:** unit for each op on rotated objects (by their visual AABB); one undo each.
- **Done when:** every op works, is searchable and is adjustable.
- **Commit:** `feat: align, distribute and tidy`

### Step 2.17 — Undo History panel and Adjust last action
- **Goal:** D7 and V §7.
- **Files:**
  - `src/features/document/history.ts` (1.3): entries already carry `label` (1.3); this step adds an optional `adjust` payload;
  - new `src/features/canvas/adjust-last.tsx` (bottom-left floating panel);
  - new `src/components/undo-history.tsx` (reads `store.getHistory()`, jumps with `store.jumpTo(index)`, 1.3).
- **Details:**
  - **Adjust last action:**
    - an op may register `{label, params: Param[], rerun(values)}`;
    - re-running is `store.undo()` then `store.apply(rerun(values), {label})`, so the replaced entry stays one entry and no new store API is needed;
    - the panel shows its title and ≤ 5 rows, collapsed to the title by default;
    - F9 opens it and focuses the first field;
    - editing a field undoes the op and re-runs it with the new inputs, **replacing** that history entry (still one entry);
    - any other edit, selection change or tool change dismisses it.
  - Phase 2 adjustables: Add shape, Distribute and Duplicate (offset).
  - **DECISION NEEDED (D-2g): where the Undo History panel lives.** *Recommendation:* the design-system `Popover` (0.7) from the project bar's undo button (long-press or the caret) and the command "Show undo history" (1.18). It is not a permanent region (4-region rule). It shows ≤ 500 entries (1.3's cap) with verb-first labels ("Move 3 objects"), the current one marked, and click to jump.
- **State page:** `states/history`: 0, 1 and 500 entries; very long labels; adjust panel with 1 and 5 rows; an invalid typed value.
- **Tests:** browser: draw a rect, F9, set W 300 gives one history entry with W = 300; undo removes the rect; jumping 20 entries ≤ 100 ms.
- **Done when:** both are reachable from Ctrl+K, and undo stays one step per gesture.
- **Commit:** `feat: add Adjust last action (F9) and the undo history popover`

### Step 2.18 — SVG document writer and export
- **Goal:** SVG export of drawn shapes that re-imports exactly (T §4).
- **Files:**
  - new `src/features/svg/write.ts`, `src/features/svg/gac-attrs.ts` (the shared `data-gac-*` names, used again by the Phase 3 importer);
  - `src/features/export/export-dialog.tsx`: the existing `svg` format (today `sketch-host/render-svg.ts`, sketch-recorded vectors only) now runs the document writer; `render-svg.ts`'s recorded vectors are kept as the sketch-layer input (D-2h).
- **Uses:** `d` is written from `PathData` (1.8) by our own small cubic serialiser that follows Paper `formatSVGPath`'s number formatting. Paper is worker-only (1.21), and the clipboard (3.14) needs the writer synchronously on the main thread.
- **Details:**
  - **Root:** the artboard is the `viewBox`, with a background `<rect>`.
  - **Objects:** each object is a `<g transform>`; transforms are never baked.
  - **Rect** with 4 equal round corners: `<rect rx>`. Otherwise `<path d>` with `data-gac-kind` (the `source.kind`: `rect`, `ellipse`, `polygon`, `star` or `path`), and `data-gac-params` holding the JSON Params.
  - **Paths:** `data-gac-points="id:mode,…"` in point order.
  - **Style:**
    - one SVG element per paint item, as stacked siblings sharing `data-gac-shape="<id>"`;
    - gradients in `<defs>` with `gradientUnits="userSpaceOnUse"` and an explicit `gradientTransform`;
    - dashed strokes are written as their **compiled outlines** (preview equals export), with the source stroke kept in `data-gac-stroke`;
    - `mix-blend-mode`, `opacity`, `fill-rule`.
  - **Names:** both `inkscape:label` and a sanitised `id`.
  - **Metadata:** the whole document JSON (`toProjectV2(doc, {inline: true})`, 1.6), zod-valid, in `<metadata id="gac-document">` (CDATA).
  - **DECISION NEEDED (D-2h): sketch layers in SVG.** *Recommendation:* if the sketch has recorded vectors (15 §6), write them as paths. Otherwise embed a PNG `<image>` at export DPI, with a report line "2 sketch layers exported as images".
- **Tests:**
  - pixel: the SVG drawn through `<img>` vs the PNG export, within tolerance (SwiftShader, fails if skipped);
  - unit: golden SVG strings for each shape kind;
  - the parse test: `DOMParser` gives no errors.
- **Done when:** the poster test document exports and its SVG pixel-matches the PNG.
- **Commit:** `feat: add the SVG document writer and SVG export`

### Step 2.19 — Start screen, empty canvas and discoverability
- **Goal:** blank-first start (decision 5; AD §7–8).
- **Files:** `src/app/app.tsx` (no demo project on first open, replacing 0.19's Flow lines starter document; an existing autosave (1.20) still opens), `src/features/canvas/empty-hint.tsx`, the preset picker (0.20) opened from "Start from an example", `src/features/input/commands.ts` (1.18; every Phase 2 command with its path and shortcut), the `?` shortcut sheet.
- **Details:**
  - The empty artboard shows one centred tertiary line, "Draw a shape with the tools on the left, or start from an example", and the button. It disappears with the first object.
  - Every tool and command has a tooltip with its shortcut, and can be found in Ctrl+K.
- **State page:** `states/empty-canvas`: 1×1 artboard, 320×200 viewport, zoom 1%.
- **Tests:** browser: a first open shows 4 regions and the hint; drawing hides it; every Phase 2 command is found by name in Ctrl+K (a generated test over the registry).
- **Done when:** the AD default-screen row for Phase 2 matches.
- **Commit:** `feat: open on an empty artboard with a hint and Start from an example`

### Step 2.20 — S-rule suite and perf scenarios
- **Goal:** automate S1–S12 where Phase 2 touches them, and add the perf scenarios.
- **Files:** `e2e/phase-2/s-rules.spec.ts`, `perf/select-drag.spec.ts`, `perf/hover.spec.ts`, `perf/scrub.spec.ts`, `perf/select-layer.spec.ts`, `perf/undo.spec.ts` (all on `perf/lib.ts` and `perf/compare.ts`, 0.5, with stored baselines), `tests/fixtures/projects/poster-phase2.json`.
- **Details:**

  | Rule | Automated as |
  |---|---|
  | S1 | Shape-tool corner and moved position equal the shown position (0 px) |
  | S2 | Drag among 2,000 shapes: ≤ 8 ms per frame, 1-frame follow |
  | S3 | Re-check: sharp ≤ 150 ms after zoom (Phase 1 test, with live shapes) |
  | S4 | 3 px wobble = click; 6 px on touch emulation |
  | S5 | Hysteresis and velocity gate (2.11) |
  | S6 | Drag, held arrow, handle drag, align: 1 entry each; Esc rollback |
  | S7 | Handle size 8 px and hit margin 4.5 px at 5 zoom levels |
  | S8 | Overlay read-back: no 50% grey edge pixels at DPR 1, 1.25, 1.5, 2 |
  | S9 | Shift/Alt/Ctrl mid-drag change the result in the same frame |
  | S10 | Coalesced events used during drags (instrumented count > pointermove count) |
  | S11 | Resizing a path keeps every point id |
  | S12 | Not touched (booleans are Phase 6) |

  - The 16 §3 per-tool lists (§3.1 select, §3.5 shapes, §3.9 align) are collected here as one checklist, each row pointing at the step test that covers it (added in consistency pass, for 19's "S1–S12 and the 16 §3 lists pass").
- **Done when:** all of these pass in `npm run gate`.
- **Commit:** `test: automate S1–S11 and add Phase 2 perf scenarios`

## Phase gate

1. All step tests pass, plus `npm run check` and `npm run gate`.
2. Preview equals export for PNG, video, GIF, **SVG** (now the document writer) and the web page, on SwiftShader.
3. `tests/fixtures/projects/` render pixel-identical. The `add` blend appears as "(legacy)" with an identical picture.
4. Budgets (19 §3.3), each measured and recorded:
   - drag ≤ 8 ms/frame;
   - hover ≤ 1 ms;
   - select a layer ≤ 100 ms;
   - scrub 60 fps;
   - undo ≤ 100 ms;
   - no task over 50 ms;
   - at 4× CPU slow-down for the interface rows.
5. Complexity: 4 regions with nothing selected; ≤ 5 rows + More per section.
6. Break-ui on the whole app (README §3.6), plus 2,000 shapes selected at once, a 1×1 rect at 6,400%, and a 100,000 px-away rect with snapping on.
7. Feel checklist, signed by hand: select, move, resize, rotate, snapping, nudge, shape tools, and "laying out a poster feels as fast as Figma".
8. Phase report appended here; sign-off; final commit `docs: Phase 2 report`.

## Risks

| Risk | Plan |
|---|---|
| Excalidraw `snapping.ts` is tied to its element types | Port only the target, gap and two-pass functions (≈600–800 lines, AA); keep the glue in `snap/session.ts` |
| Base UI ScrubArea feel differs from DESIGN §6.5 | Check `pixelSensitivity` 1 on day one; if it can't do 1:1, keep our scrub on Base UI's Input only |
| Non-uniform group resize of rotated children (D-2c) looks wrong | Approximate as tldraw does; offer "Flatten" when exactness matters |
| Sketch alpha masks cost memory | Quarter resolution, one per sketch layer, freed with the layer; skip when the layer is hidden |
| Pixi advanced blends need a back buffer | Only on the live layer; measure the frame cost in the S2 scenario |
| DESIGN.md disagrees on handle size and rotation | Update DESIGN.md §6.25 in step 2.10 |

## Decisions needed (summary)

- **D-2a (DECISIONS 2a):** core features (document, geometry, style, input) may be imported by other features; the engine layer (evaluator, canvas; CONSISTENCY C-1) is pending with it. Written into lint by step 2.0.
- **D-2b:** `%` in typed numbers means a share of the artboard for X/Y/W/H, otherwise of the soft-range maximum.
- **D-2c:** rotated children in non-uniform resizes follow tldraw's projected scale, with no skew.
- **D-2d:** one radius and corner kind per polygon/star; per-corner values on rectangles only.
- **D-2e:** the 12 blend modes are the separable set (listed in 2.15); the non-separable modes come in Phase 6.
- **D-2f:** paint items don't count toward the 5-row limit.
- **D-2g:** Undo History is a popover from the undo button and Ctrl+K.
- **D-2h:** sketch layers export as recorded vectors when present, otherwise as embedded PNG.

## Build log (filled in while building; the phase report is written from it)

- **2.0** done (00f5cb0). As written in the step's "As built" note: ranked core and engine layers, `canvas` shared, `test-shape.ts` moved to geometry. Checked with planted imports: tools → canvas and tools → document pass; canvas → evaluator passes; document → tools, geometry → canvas and evaluator → canvas fail.

- **2.1** done. Differences from the plan:
  - **Toolbar stays hand-written.** Base UI `Toolbar` only roves between its own `Toolbar.Button` items; ours holds the project menus, tooltip-wrapped buttons, the rename field and the timecode, so each would need nested `render` props. The 262bae0 version already passes `toolbar.browser.test` (one tab stop, arrows, Home, End, focus kept on return).
  - **Segmented, not ToggleGroup.** DESIGN §6.3 asks for a radiogroup where arrows move and choose; Base UI `ToggleGroup` makes toggle buttons whose arrows only move focus. `segmented.tsx` is Base UI `RadioGroup` + `Radio` rendered as buttons, on the existing `.segmented` CSS.
  - **Section stays on native details** (refresh note): closed bodies unmount, `content-visibility: auto` on open bodies, `remember` keys (`layer:parameters`, `layer:transform`, `layer:layer`, `document:artboard`) in `localStorage` under `gac.section.`.
  - **ContextMenu** is Base UI `ContextMenu` with our Menu items and CSS; `complete-composition` now requires `ContextMenu.Area` and `ContextMenu.Content`.
  - **react-colorful** moved to 2.3, where it is used.
  - **Break-ui** (`states/ds-floating`, worst data): the context menu stays in view at all four edges, 40 items scroll inside it, no items says so. Fixed: Segmented grew to 630 px in a 208 px column (now `max-width: 100%`, items shrink to 34 px with six options, labels truncate with a title); a section title ran 1.9 px under its Reset button (room beside the summary is now 72 px, leaving a 6 px gap).
  - **Tests:** `menu.browser.test` (context menu by right-click and Shift+F10, Escape returns focus, empty menu; Segmented radiogroup and arrow keys), `section.browser.test` (unmounts when closed, remembers under its key). DS and components browser suites 29/29. e2e artboard, palette, evaluator, snapshots, preset-picker, handles 25/25. `lazy-panels` "startup … idle prefetch" fails on this run with and without the step's changes (the node editor prefetch, last in line, is not reached within 3 s on the freshly restarted dev server under low memory); it passed earlier the same day, so it is environmental and is rechecked at the gate.

- **2.2** done. Differences from the plan:
  - **Our own input, not Base UI `NumberField`.** Its input drops any character that is not part of a number as you type (`*`, `/`, `(`, `)`), so sums cannot be typed, and it sets the value on every keystroke, which breaks commit-on-Enter. `ScrubArea` needs Base UI's input inside the same Root, so it was not used either. The endless drag comes from the Pointer Lock API instead: with a mouse the pointer is locked and hidden, the value follows `movementX`, and taking the lock releases pointer capture, so the drag ends on release or cancel only. Touch and pens keep the capture path.
  - **ParamSlider stays hand-written.** Base UI `Slider` focuses a separate thumb that holds a hidden range input; ours is one focusable bar with the value inside it, typed into with Enter or a double-click. It already passes its keyboard and typing tests. It gained typed maths. The gradient bar (2.3) is where Base UI `Slider` earns its place (several thumbs).
  - **Scrubbing:** one step per pixel, Shift ×10, Alt ×0.1 (the value shows one more decimal while it sits between steps); arrows take Alt too. The text is written straight to the input during a scrub; the value goes through `onChange` to `frames.schedule` as before.
  - **`evalExpression`** (number.ts): recursive descent, `+ - * / ( )`, unary minus, trailing `%`, decimal comma, `×`/`÷`/`−`. `isPartialExpression` keeps `12+` or `2*(3` from showing as an error while typing. `%` uses `percentOf` (D-2b), which defaults to the field's `max`; a field without either refuses `%`. `parseNumber` had no other caller and is gone.
  - **Moved to 2.4, where the param row is built:** the scrub as one `store.gesture` (today the store's merge window already folds a scrub into one undo step), and the greyed live value of a driven Param (it has no caller before the param row exists).
  - **Break-ui** (`states/number-field`, worst data, 320 px): `-0` showed as "-0" (fixed in `formatNumber`, with a unit test); a long value in half a VecField was cut with no way to read it (the input now has the full value as its title; focusing shows it too).
  - **Tests:** unit `number.test.ts` (25: the plan's table plus precedence, partial input and `-0`); browser `number-inputs` (sums commit, a half-typed sum is not an error, a 200 px scrub is 200 steps, Shift ×10, Escape restores, slider `50%` = half its max). DS and components browser suites 32/32; e2e slices, artboard, handles 10/10.
  - **Perf:** new `perf/slices.spec.ts` "X field scrub on M": one applied change a frame holds (9 changes over 13 frames). Main-thread time per change is recorded as a breach for 1.15 like the slider scrub above it: on this run the machine was short of memory and every number was about 5× its baseline (the slider scrub read 42 ms against 7.9), and moving X re-composites the display under SwiftShader. No baseline was saved from this run.

- **2.3** done. Differences from the plan:
  - **ColorField** moved to `color-field.tsx` (with `normalizeHex`, plus `toHex` and `toOklchText` from culori). The platform `<input type="color">` is gone: the swatch is the trigger of a Popover holding react-colorful's `HexAlphaColorPicker` (5.9.0, MIT, in `package.json` and `licences.json`), the OKLCH text box (any CSS colour culori reads, committed as hex) and a `palette` slot. The state page fills the slot with 0.18's `PaletteStrip`; wiring the document palette into the inspector's colour rows is 2.4's param row.
  - **react-colorful's styles** are injected unlayered at runtime, and an unlayered rule beats any layered one, so its overrides could not live in `components.css` (layer components). New `design-system/css/vendor.css`, imported unlayered after the layers in `src/index.css`; the DS check covers it like the others.
  - **GradientBar is hand-written, not Base UI `Slider`.** Base UI moves the nearest thumb when the track is pressed, where pressing here must add a stop, and it has no notion of a thumb dragged off the bar. Each stop is still an APG slider (in the tab order, arrows, Home/End) and Delete removes one. The strip is a 256×1 canvas painted with `colorAt` samples (sRGB), the same function that colours a new stop (`src/design-system/gradient.ts`).
  - **XY pad and angle dial** as planned. The dial is a square with a hand, not a circle (zero radius); its wheel listener is native and non-passive so it can stop the panel scrolling.
  - **Break-ui** (`states/widgets`, worst data, 320 px): a stop's hex was cut ("E8303") because the position field took too much of the row (now 64 px); react-colorful kept its round corners and 28 px round handles (the layer problem above). At 64 stops the squares overlap on a 180 px bar; every stop is still reachable by Tab, which is the honest limit of a bar that wide.
  - **Tests:** unit `gradient.test.ts` (stop insertion colour, ends, same-place stops, alpha); browser `widgets.browser.test` (click adds a stop with the mixed colour; drag-off removes, never one of the last two; arrows and Delete; dial follows the pointer past a full turn and Shift snaps to 15°; dial keys; XY pad follows, Shift locks an axis, arrows; picker opens and takes `oklch(1 0 0 / 0.5)` as `#ffffff80`). The XY pad ignores a drag on a zero-size area (it gave NaN). DS and components browser suites 39/39; unit 28/28; e2e licences, palette, evaluator pass (palette and evaluator failed once while Vite pre-bundled the new package, then passed).

- **2.4** done in part. Differences from the plan:
  - **Done:** the inspector moved to `src/components/inspector/` (`inspector.tsx`, `section-rows.ts` with `splitRows`, `filter.tsx`). Every section (Layer, Transform, Parameters, Group, Libraries) shows at most five core rows, then the changed or keyed More rows lifted above the fold, then the rest under one More fold, whose summary reads "More (n) · k changed above" when rows were lifted. The header has Search (once more than three sections are present) and a Changed only toggle (a pressed Button, not a ToggleGroup: it is one on/off choice). While a filter is on, sections hold open without changing what they remember, folds with matches open, sections with no row left hide, and "No settings match" (Clear search) or "No changes" (Show all) shows when nothing is left. Search reads labels and Param descriptions. X and Y take `%` of the artboard (D-2b, deferred from 2.2).
  - **Not done, and why:** Mixed values (`multi.tsx`) and tool options (`tool-options.tsx`) need multi-selection (2.8) and drawing tools with options (2.10 on); the store still holds one `selectedId`, so they land with those steps. `param-row.tsx` from `ParamMeta` waits for shapes (2.13), the first objects whose rows come from `ParamMeta` and not from sketch code; `visibleWhen` with it. Also still deferred from 2.2: the scrub as one `store.gesture` and the greyed live value for driven Params.
  - **Seed** never counts as changed (every layer has one and none is a default). Libraries count as changed when on.
  - **A slowdown caught by the e2e:** the filter context got a new object every render, so a scrub re-rendered every memoized section (9–11 pointer moves in 2 s instead of 32–56). Memoized; back to 31–36.
  - **Tests:** unit `section-rows.test.ts` (cap of five, lifting in order, nothing folded); browser `inspector.browser.test` (a closed section has only its summary in the DOM; search by description opens the fold and leaves only the match, and clearing it gives back the closed section; a changed More row is lifted and named; Changed only on an untouched layer leaves no rows and Show all brings them back). e2e artboard, page-overflow, slices, palette pass (the scrub check failed once at 9 moves, the slowdown above). Perf: selecting a layer on M, 19.1 ms on the real GPU (budget 100); 556 ms under SwiftShader, as before (432 ms then), judged on the GPU.
  - **Break-ui** (`states/inspector-v2`, 320 px): nothing overflows; every changed More row is lifted with no fold left; a search with no hits hides every section and shows the message in the panel.
