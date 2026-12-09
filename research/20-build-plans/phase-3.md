# Phase 3: Pen and point editing, SVG import

**Goal** (19 §4): draw any outline by hand, reshape many points softly, and paste or drop SVGs from other apps as editable shapes.

**Sources:** 19 §4 Phase 3, §2 (ports, licence duties), §6 D4; 16 §1, §2.1, §3.2–3.3, §3.8; notes N (all), T (all), V §2.1 and §2.3, 17 §5, AC §2, AD default screen, AA §2.

## Entry conditions

- Phase 2 is signed off.
- The SVG writer (2.18) and `src/features/svg/gac-attrs.ts` exist, so the importer reads the same attribute names.
- The user has said go.

## Uses from earlier phases

Names follow [CONSISTENCY §1](CONSISTENCY.md). Each line: the canonical name — the step that builds it.

| Name | Built in |
|---|---|
| `src/lib/licences.json` → `public/licences.html` | 0.6 |
| `menu.tsx` (Shift+O falloff menu), `popover.tsx` (import report), `tooltip.tsx` | 0.7 |
| Camera (`toWorld`, `toScreen`, wheel handling in `use-camera-input.ts`), Space hold pan | 0.8, 0.9 |
| `view-store.ts`, View menu, All overlays (Alt+O) | 0.11, 2.12 |
| `perf/lib.ts`, `perf/compare.ts`, reference docs S/M/L | 0.5 |
| `types.ts` (`DocumentV2`, `ShapeObject` with `source.kind: 'path'`, `GroupObject`, `StyleStack`, `Paint.space`, `mask`), `schema.ts`, `migrate.ts` | 1.1, 1.2 |
| `session.ts` `selection: {ids: Id[]}` (this phase adds `point`) | 1.2, 2.8 |
| `store.apply(recipe, {mergeKey?, label?})`, `store.gesture(id, label)`, `undo` | 1.3 |
| `toProjectV2` / `fromProject` (the `<metadata>` JSON) | 1.6 |
| `path.ts` (`PathPoint`, `PathData {id, closed, nextId, chunks}`, `insertAfter`, `removePoint`, `setMode`), `flatten.ts` | 1.8 |
| `kernel.ts` (`nearest`, `contains`, `simplify`), `SceneIndex.load` (bulk), `awkward.ts`; bezier-js | 1.9 |
| `compileStyle` (profile → filled outline) | 1.13 |
| `display.setLive(ids)` / `setLive([])`, `overlay.ts`, `live-layer.ts`, `settled.ts` | 1.14, 1.15 |
| `GestureMachine` (S4 4 px / 6 touch), `modifiers-keys.ts`, coalesced events | 1.17 |
| `commands.ts`, `keymap.ts`, Ctrl+K | 1.18 |
| Autosave and assets as files (`putAsset`) | 1.6, 1.20 |
| `layer-list.tsx` on `useDoc` (`layerRowView`) | 1.5, 1.21 |
| Core and engine lint layers | 2.0 |
| `ContextMenu`, `toggle-group.tsx` (Point Mode), `section.tsx` | 2.1 |
| `number-field.tsx` with typed maths | 2.2 |
| `color-field.tsx` (per-point colour row) | 2.3 |
| Inspector shell, `param-row.tsx`, Mixed values | 2.4 |
| `SceneIndex.searchPoint`, culling | 2.5 |
| `geometry/hit.ts`, `tools/hit-test.ts` | 2.6 |
| Tool registry (`tools/registry.ts`), tool strip | 2.7 |
| Select machine with the double-click hook for paths; `overlays/` folder | 2.8 |
| Nudge (1 / Shift 10, merged entries) | 2.9 |
| `canvas/cursors.ts`; `overlays/handles.ts` | 2.10 |
| Snap session (`tools/snap/session.ts`, 8/12 px), snap guides | 2.11 |
| Primitive shapes (`rect`, `ellipse`, `polygon`, `star` sources) and `primitives.ts` (Convert to path) | 2.13 |
| Live-shape handles (`shapes/handles.ts`) | 2.14 |
| `style/paint.ts`, `blend.ts`, Style section | 2.15 |
| Adjust last action (`adjust-last.tsx`, history `adjust` payload) | 2.17 |
| SVG writer `svg/write.ts` and `svg/gac-attrs.ts` | 2.18 |

## Ports in this phase

| Port | Source (pinned) | Our file | Licence duty |
|---|---|---|---|
| Graphite pen behaviour | `GraphiteEditor/Graphite@258e4bc` `editor/src/messages/tool/tool_messages/pen_tool.rs`, `input_mapper/input_mappings.rs:276-289`, `editor/src/consts.rs` | `src/vendor-ports/graphite/pen-tool.ts` | MIT text from `LICENSE-MIT` + `// Ported from GraphiteEditor/Graphite@258e4bc <path>` |
| Graphite path-tool behaviour | same commit, `path_tool.rs`, `shape_editor.rs` (`adjusted_insert`, `move_selected_points_and_segments`, molding) | `src/vendor-ports/graphite/path-tool.ts` | same |
| Penpot shape-keeping delete | `penpot/penpot@d31e951` `common/src/app/common/types/path/segment.cljc` (`restore-split-curve` l.665–752, `approximate-chain`) and, if needed, `fit.cljc` `fit-cubic` | `src/vendor-ports/penpot/restore-split-curve.ts` **alone in its own file** | MPL-2.0 header kept verbatim ("This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0…", © Kaleidos); the file stays MPL; listed on the licence page |

All three get entries in `src/lib/licences.json` and on `public/licences.html`. Penpot's join, merge and separate are **ideas only** (written fresh in our own files), so the MPL file stays as small as possible.

## Steps

### Step 3.1 — Path operations library
- **Goal:** every point operation as a pure, tested function on our `PathData` (1.8).
- **Files:**
  - new `src/features/geometry/path-ops.ts`: `insertAt(path, segIndex, t)`, `projectToPath(path, p)`, `reverse`, `breakAt(pointId)`, `deleteSegment`, `joinEnds(a, b)` (straight segment), `mergeEnds(ids)` (one point at the mean), `separate(pointId, offset)`, `closePath`. They build on 1.8's `insertAfter`, `removePoint` and `points`, never on a second copy;
  - new `src/features/geometry/point-modes.ts`: `autoHandles(prev, p, next)`, `applyHandleDrag(point, which, delta, mode, alt)`, `convert(point, mode)`, `inferMode(point, eps)`. It extends 1.8's `setMode` rules (smooth, symmetric, auto, and auto → smooth on a handle drag), which stay the one place that applies a mode.
- **Uses:** `bezier-js` (`split`, `project`), installed in 1.9.
- **Details:**
  - **Insert:** a de Casteljau split. bezier-js `project` (through `kernel.nearest`, 1.9) gives a coarse `t`; 3 Newton steps refine it to sub-pixel. Both inner handles are marked colinear (`smooth`), and the outer colinear pairs are kept (Graphite `adjusted_insert`).
  - **Ids:** only the new point gets a new id, from `PathData.nextId` through `insertAfter` (1.8). A split keeps both old ids, a delete never renumbers, and reverse keeps ids and swaps `in` and `out` on each point (S11).
  - **Auto handles** (Inkscape idea, written fresh; 1.8 describes auto as "Catmull-Rom tangents / 3", so 1.8's `setMode` must use this same formula, not a second one):
    - direction `unit((lenPrev/lenNext)·vNext − vPrev)`;
    - each handle 1/3 of the distance to its neighbour;
    - recomputed whenever a neighbour moves.
  - **Conversion rules** (V §2.1, Inkscape):
    - dragging a handle of an `auto` point makes it `smooth` (a computed type becomes manual when touched);
    - retracting one handle onto the anchor makes `auto` or `symmetric` into `smooth`;
    - retracting both makes `corner`;
    - a smooth point next to a straight segment keeps its handle on that line.
  - `inferMode` (used by import):
    - colinear within 1e-3 rad → `smooth`;
    - also equal length within 1e-6 → `symmetric`;
    - otherwise `corner`;
    - never `auto`.
- **Tests:**
  - unit (fast-check over random cubics):
    - `insertAt` keeps the curve (Hausdorff ≤ 1e-9);
    - ids are stable across 1,000 random ops;
    - `reverse(reverse(p))` equals `p`;
    - auto handles match the formula;
    - every conversion rule has its own test;
  - the awkward-shapes set gains a cusp, a zero-length segment and a closed 2-point path.
- **Done when:** 100% branch coverage on `path-ops.ts` and `point-modes.ts`.
- **Commit:** `feat: add path operations and point-mode rules with stable ids`

### Step 3.2 — Delete a point and keep the shape (Penpot port)
- **Goal:** deleting a just-added point gives back **exactly** the original curve (19 done-when).
- **Files:** new `src/vendor-ports/penpot/restore-split-curve.ts` (MPL-2.0); `src/features/geometry/path-ops.ts` gains `dissolve(pointId)`, which calls it.
- **Details:**
  1. **Exact step.** If the neighbour cubics are an untouched de Casteljau split, recover `t = |h2L − s| / (|h2L − s| + |h1R − s|)`, scale the outer handles by `1/t` and `1/(1−t)`, re-split at `t`, and accept if every control point matches within 1e-9.
  2. **Fallback.** Sample 8 points per segment. If every sample is within 0.01 of the chord, make a line. Otherwise fit one cubic with the inward end tangents fixed.
- **DECISION NEEDED (D-3a): which fitter for the fallback.** 19 says "plus Paper fit". Paper's public `fitCurves` may not accept fixed end tangents.
  - *Recommendation:* check at port time.
  - If Paper rc.1 exposes a tangent-constrained single-cubic fit, use it, keeping the MPL file to the ~40 lines of `restore-split-curve`.
  - Otherwise port Penpot's `fit-cubic` into **the same MPL file** (about 60 lines).
  - Either way, `dissolve` runs on the main thread inside a point-edit gesture, and paper is kept to worker chunks (1.21). A Paper fit must therefore be loaded lazily on the first fallback (and the bundle check, 0.26, must stay green), or the Penpot fit is used.
- Ctrl+Delete removes without dissolving (Graphite's reconnect with the existing outer handles); Shift+Delete breaks the path (`breakAt`).
- **Tests:**
  - unit: for 10,000 random cubics and `t` ∈ (0.02, 0.98), `insertAt` then `dissolve` returns control points equal within 1e-9 and the **same ids**;
  - after a dragged edit, the fallback stays within 0.5 px Hausdorff of the original chain on the awkward set.
- **Done when:** the exact round-trip test passes.
- **Commit:** `feat: port Penpot restore-split-curve for shape-keeping delete`

### Step 3.3 — Pen tool: placing points
- **Goal:** Graphite's pen (16 §3.3, N §1).
- **Files:**
  - new `src/vendor-ports/graphite/pen-tool.ts` (the pure behaviour: `HandleMode`, `adjustHandleLength`, `computeSnappedAngle`, `dragHandle`, `moveAnchorWithHandles`, `swapHandles`, `isAlmostColinear`, the constants);
  - new `src/features/tools/pen/machine.ts` (states `Ready`, `PlacingAnchor`, `DraggingHandle`, `Idle`; on 1.17's `GestureMachine`), `pen/overlay.ts` (on 1.15's `overlay.ts`), `pen/readout.ts`;
  - `src/features/tools/registry.ts` (2.7) adds P.
- **Details (controls):**

  | Input | Result |
  |---|---|
  | Click | Sharp point. Below the 4 px threshold (6 on touch; 1.17) it is a click (S4); Graphite's 1 px threshold is not used |
  | Press and drag | Smooth point: the out-handle follows the pointer, the in-handle mirrors it |
  | Shift (held) | Snap the handle or segment angle to 15° |
  | Alt (held) | Break the mirror: only this handle moves. Releasing Alt restores the opposite handle (Graphite) |
  | Ctrl (held) | Lock the angle, change only the length. Within 20 px of the anchor it takes the previous tangent |
  | Space (held, while dragging) | Move the anchor with both handles. The camera ignores Space during a pen gesture |
  | Tab (while dragging) | Swap the dragged handle (captured only during the gesture, so focus order is untouched) |
  | Click the last point | Turns the next segment's start into a corner ("Bend previous point") |
  | Enter | Finish |
  | Esc / right-click | Cancel only the segment in progress. A lone first anchor leaves nothing |
  | Ctrl+Z | Remove the last segment and **keep drawing**. Refused mid-placement |
  | Backspace | Remove the previous handle |
  | Double-click an anchor of the path being drawn | Cycles its point type (V §2.1) |

  - **Suppression:** a modifier still held from Ctrl+Z is ignored until released (Graphite `suppress_lock_angle`/`suppress_snap_angle`). This is a done-when.
  - **History:** each segment, and the closing click, is its own history step (one `store.gesture(id, 'Add segment')` each, 1.3; Graphite test `:2896`). The whole path, a `ShapeObject` with `source.kind: 'path'`, is created in the first step. The path is drawn live through `display.setLive([id])` (1.15) while drawing.
  - **S1:** the press position is computed once, snapped, and reused at commit. A pointermove arriving before the press is handled can't turn a click into a drag (Graphite #4741/#4743).
  - **Pen maths in layer-local space**, converted only for hit testing (Graphite #4213). Drawing inside a rotated group works.
  - **G1 flag:** set only when the handles are already almost colinear.
  - **Overlay** (N §5):
    - the next segment is previewed as the real final cubic;
    - only the frontier handles are shown (Graphite `FrontierHandles`), with an "All handles" option in tool options;
    - handles within 3 px of their anchor are hidden;
    - a dashed 4/4 guide while the angle is locked;
    - an angle and length readout by the cursor (micro tag);
    - markers 6 px.
  - **Snapping:** the anchor snaps through the Phase 2 snap session (`tools/snap/session.ts`, 2.11; 8/12), and to points of other paths.
- **DECISION NEEDED (D-3b): "move the adjacent handle" (V §2.1).** Blender uses Ctrl-drag on a handle, but our Ctrl locks the angle mid-drag.
  - *Recommendation:* a **plain press on a visible frontier handle** of the previous anchor drags that handle, re-shaping the previous segment. Pressing a handle has no other meaning in the pen, so no modifier is needed, and Ctrl stays angle lock.
- **DECISION NEEDED (D-3c): the double-click cycle order.** *Recommendation:* corner → smooth → symmetric → auto → corner, in the pen and as Shift+double-click in Edit points. A plain double-click in Edit points toggles corner ↔ smooth (16 §3.2).
- **State page:** `states/pen-overlay`: the first point only; a 200-point path; handles near zero length; angle lock on; readout at 1% and 6,400%; inside a group rotated 30°.
- **Tests (Playwright, ported from Graphite's tests as behaviour specs):**
  - **shown = lands:** 0 px over 100 random clicks and drags, with snapping on and off;
  - a fast click never becomes a drag;
  - Ctrl+Z rewinds one segment and drawing continues from the previous anchor;
  - Ctrl still held from Ctrl+Z doesn't lock the next segment;
  - Esc cancels only the segment;
  - Space moves the anchor;
  - Tab swaps the handle;
  - Shift gives 15° multiples;
  - drawing in a rotated group puts points under the cursor.
- **Done when:** every 16 §3.3 row except close, join and continue (3.4) passes.
- **Commit:** `feat: port Graphite pen tool behaviour for placing points`

### Step 3.4 — Pen: close, join, continue
- **Goal:** proximity rules for ends (N §1.1).
- **Files:** `src/features/tools/pen/ends.ts`, `pen/machine.ts`, `src/features/canvas/cursors.ts` (2.10; adds close and join cursors).
- **Details:**
  - **Close:** within **5 screen px** of the first anchor (Graphite `SNAP_POINT_TOLERANCE`), the cursor shows "close". **Close on press**: dragging at that moment shapes the closing segment's handle (V: On Press).
  - **Join:** over another open path's end, the cursor shows "join". Clicking it joins the two paths into one object; the lower object's style wins, and the other is removed in the same history step.
  - **Continue:** pressing on an existing open end, with the Pen active, continues that path. From an anchor with one segment, the new handle starts colinear.
  - **Insert while drawing:** clicking within 5 px of a segment of the path being drawn inserts an anchor there (`insertAt`).
  - Shift on the first click appends a new subpath to the selected path.
- **Tests:** Playwright: close at 4 px but not at 6 px; a close-and-drag shapes the closing curve; join merges two objects in one undo step; continue keeps the ids of the old points.
- **Done when:** the full 16 §3.3 table passes.
- **Commit:** `feat: close, join and continue paths with the pen`

### Step 3.5 — Edit points tool: selection and dragging
- **Goal:** 16 §3.2 selection and drag rows.
- **Files:**
  - new `src/features/tools/points/machine.ts` (states `Idle`, `PointingPoint`, `PointingHandle`, `PointingSegment`, `DraggingPoints`, `DraggingHandle`, `Bending`, `Boxing`, `Lassoing`);
  - `src/features/document/session.ts`: `selection` gains `point: {objectId, pointIds} | null` (view state, not undoable; CONSISTENCY §1.2); `points/selection.ts` holds only the helpers that read and change it;
  - `src/features/tools/registry.ts` (2.7) adds A;
  - `src/vendor-ports/graphite/path-tool.ts` (molding maths and the colinear-partner rotation);
  - `points/overlay.ts` (on 1.15's `overlay.ts`).
- **Details:**
  - **Entering:** A, or double-click a path in Select (the hook 2.8 left). A live shape (2.13) asks "Convert to path to edit points?" (one undo step; `primitives.ts` gives the path), with the live-shape handles (2.14) as the alternative.
  - **Selecting:**
    - click a point or handle; Shift adds;
    - a drag on empty space boxes, **Ctrl+drag lassos**;
    - Shift+= and Shift+− grow and shrink the selection along the topology. These two keys are bound with `when: points tool active and a point selected` (1.18), which takes them over from 0.9's zoom aliases there; Ctrl+= / Ctrl+− still zoom.
  - **Dragging points:**
    - all selected points move with their handles, using the pen's modifiers (Shift 15° from the start, Ctrl lock angle);
    - one undo per drag (`store.gesture`, 1.3), with the object in the live layer (`display.setLive`, 1.15);
    - if only one handle of a colinear pair is selected, its partner rotates to stay colinear.
  - **Dragging a handle:** the other handle follows the mode (`applyHandleDrag`). Alt breaks the pair for this drag (the point becomes corner). Auto becomes smooth.
  - **Segments:** Ctrl+drag bends the segment (Graphite mold); Ctrl+click inserts a point without changing the shape (within 5 px).
  - **Nudge:** arrows 1 / Shift 10, merged as in 2.9.
  - **Point snapping:** catch within **10 screen px** to points of other paths (16 §3.2 done-when; Penpot's merge distance), plus the Phase 2 targets at 8/12 (2.11). The point index (a separate rbush of points, from the objects `SceneIndex.search` returns in view, 2.5) is built once per gesture and excludes the selected points.
  - All maths is in the object's local space, so points in rotated groups edit correctly (Graphite #4213).
  - **Inspector:** a **Point** section (on the 2.4 shell) with Mode (`toggle-group.tsx`, 2.1: corner, smooth, symmetric, auto), X, Y and the handle lengths (NumberFields, 2.2). With several points selected, the shared values or "Mixed" (2.4).
- **State page:** `states/points-overlay`: 1 point, 2,000 points (handles shown only for selected points and their neighbours), coincident points, a selection in a rotated and flipped group, a lasso across 500 points.
- **Tests:**
  - Playwright: every 16 §3.2 selection and drag row; snapping within 10 px but not 11; a drag in a group rotated 37° lands under the cursor (S1);
  - perf: dragging 500 selected points keeps ≤ 8 ms per frame.
- **Done when:** these rows pass, including in rotated groups.
- **Commit:** `feat: add Edit points selection, dragging, bending and point snapping`

### Step 3.6 — Point commands
- **Goal:** the remaining 16 §3.2 rows and 19's join, merge, separate, cut and reverse.
- **Files:** `src/features/tools/points/commands.ts`, registered in `src/features/input/commands.ts` and `keymap.ts` (1.18). Every key below has `when: Edit points active`, so J and K take over from the timeline's J/K/L (kept in 0.9) only inside this tool.
- **Details:**

  | Key | Command |
  |---|---|
  | Delete | Delete points, keeping the shape (3.2) |
  | Ctrl+Delete | Delete points; the shape changes |
  | Shift+Delete | Break the path at the points |
  | Alt+click segment | Cut: remove that segment, opening the path (Penpot) |
  | J / Ctrl+J | Join two ends with a line / merge two ends into one point |
  | K | Separate a point into two open ends, offset 8 screen px |
  | X / C | Make corner / make curve (C sets smooth with auto-length handles) |
  | (Ctrl+K) Reverse path | Reverse the direction, keeping ids |
  | Double-click point | Corner ↔ smooth; Shift+double-click cycles all four (D-3c) |

  - Every command is one undo step, verb-first in Ctrl+K ("Join ends"), with a tooltip.
  - Deleting the last 2 points of an open path deletes the object, with the label "Delete path".
- **Tests:** unit for each command's result and id stability; browser: one undo each; delete-then-undo restores the ids.
- **Done when:** every row works and can be found in Ctrl+K.
- **Commit:** `feat: point commands: delete, break, cut, join, merge, separate, reverse`

### Step 3.7 — Falloff and proportional editing
- **Goal:** D4's one shared falloff, used first by proportional editing (V §2.3).
- **Files:**
  - new `src/features/geometry/falloff.ts` (`Falloff {shape, radius, curve?}`, `weight(d, falloff, seedFor(id))`); it lives in geometry (core) so tools, modifiers and controllers may all import it (CONSISTENCY §1.1);
  - `src/features/tools/points/proportional.ts`;
  - `src/features/canvas/overlays/falloff-ring.ts`.
- **Uses:** `d3-ease` for the smooth and sine shapes (BSD-3; keep the Penner notice).
- **Details:**
  - **8 shapes**, each a formula on `x = d/radius` ∈ [0,1]:

    | Shape | Weight |
    |---|---|
    | Constant | 1 |
    | Random | seeded by point id (stable) |
    | Linear | 1−x |
    | Sharp | (1−x)² |
    | Root | √(1−x) |
    | Sphere | √(1−x²) |
    | Smooth | 3(1−x)² − 2(1−x)³ |
    | Inverse square | 1−x² (Blender's `f(2−f)` with f = 1−x) |

    These follow Blender's proportional-editing formulas; check them against the manual when writing. A custom curve is stored (as a `Curve`, `src/lib/curve.ts`; the type is defined here, the maths in 4.4) and edited with `CurveField` from 4.4 (DECISIONS 4a; consistency pass).
  - **Keys:**
    - **O** toggles proportional editing (the state shows in tool options);
    - the **mouse wheel during a drag** changes the radius ×1.1 per notch (the camera ignores the wheel while a point drag is active);
    - **Shift+O** opens the design-system `Menu` (0.7) of the 8 shapes.
  - **"Connected only"** measures distance along the path (arc length through the topology), not straight-line. It is a switch in tool options with no shortcut.
  - **DECISION NEEDED (D-3d): a shortcut for Connected only.** Blender's Alt+O is our "All overlays" (X §3.4, 2.12). *Recommendation:* no shortcut; tool options and Ctrl+K only.
  - **The ring** (1 device px, white at 60%) shows only while editing points with proportional editing on (19 Phase 3).
  - Unselected points move by `delta × weight`. Their handles move with them; auto points recompute.
- **State page:** `states/falloff`: radius 1 px and 100,000 px; all 8 shapes as small graphs; the ring at 1% zoom.
- **Tests:** unit: each shape at x = 0, 0.5, 1; Random is stable across reloads; connected-only distance along a U-shaped path; browser: the wheel changes the radius without zooming.
- **Done when:** the falloff module is used by proportional editing and exported for Phases 4–5.
- **Commit:** `feat: add the shared falloff and proportional point editing`

### Step 3.8 — Optional per-point values
- **Goal:** width, opacity, colour and time per point (V top-15 #11).
- **Files:** `src/features/geometry/path.ts` (1.8; optional `width?`, `opacity?`, `colour?`, `time?` on `PathPoint`, CONSISTENCY §1.3), `src/features/document/schema.ts` (absent = default, so old files need no upgrade rule), `points/` inspector rows, `src/features/svg/write.ts` (2.18; `data-gac-channels`).
- **DECISION NEEDED (D-3e): what renders in Phase 3.** The style compile step's variable-width outline exists from Phase 1 (1.13, the stroke `profile`), but gradients along strokes are Phase 6.
  - *Recommendation:* in Phase 3, **width** renders through `compileStyle` (1.13: centreline + width profile → filled outline), so preview equals export.
  - Opacity and colour are stored, edited and exported, and render from Phase 6.
  - Time is stored for Phase 5's draw-on.
  - Inspector rows for opacity, colour and time sit in the Point section's More with the note "Shown from Phase 6".
- **Details:** the channels sit on the points, so they move with the ids. Insert interpolates them, and dissolve drops them.
- **Tests:** unit: interpolation on insert; pixel: a width profile renders the same in preview and PNG.
- **Done when:** width works end to end; the other channels survive save, SVG round trip and undo.
- **Commit:** `feat: optional per-point width, opacity, colour and time`

### Step 3.9 — Virtualised layer tree
- **Goal:** ≤ 60 rows in the page with 10,000 layers (AC §2).
- **Files:**
  - `package.json` adds `@tanstack/react-virtual` (MIT; it is in 19's "add with their phase" list);
  - `src/components/layer-list.tsx` → `src/components/layer-tree/` (`flatten.ts` memoised `useDoc` selector `{id, depth, kind}[]`, 1.5; rows keep 1.21's `layerRowView(id)` and 1.22's cost badge; `layer-tree.tsx`);
  - `licences.json`.
- **Details:**
  - Fixed 24 px rows, `overscan: 10`.
  - Focus is a roving `aria-activedescendant` on the scroll container (the WAI-ARIA tree pattern), so it survives unmounting.
  - Selecting on the canvas (`session.selection.ids`, 2.8) scrolls the row into view. The existing drag-to-reorder, rename, fold (`ui.collapsed`, not undoable, 1-H), visibility and lock keep their behaviour.
- **State page:** `states/layer-tree`: 0, 1, 50 and 10,000 layers; depth 20; 200-character names; a 320×200 panel.
- **Tests:** perf: 10,000 rows scroll at 60 fps with ≤ 60 row nodes in the DOM; browser: keyboard navigation across unmounted rows.
- **Done when:** the 19 §3.3 layer-tree budget passes.
- **Commit:** `perf: virtualise the layer tree with @tanstack/react-virtual`

### Step 3.10 — Document additions for import
- **Goal:** the model pieces SVG import needs; Phase 1 lacks them.
- **Files:** `src/features/document/types.ts`, `schema.ts` (new fields with defaults), `migrate.ts` (only if an upgrade rule is needed); renderers `src/features/evaluator/settled.ts`, `src/features/canvas/live-layer.ts`, `src/features/svg/write.ts`.
- **Details:**
  - **Clip:** `GroupObject` gains `clip: ObjectRef | null` (`{ref: childId}`, 1.1's reference form), naming one child as a vector clip; that child is not drawn (the Figma and Graphite model).
  - **Mask:** 1.1's `mask` field (`'off' | 'mask' | 'inverted'`, masking the object below) is reused for SVG `mask`. It has no luminance/alpha choice yet, so this step adds `maskMode: 'alpha' | 'luminance'` (default `'alpha'`, which is v1's behaviour).
  - **Image object:** Phase 1 has none (kinds are sketch, generator, shape, group). Add a minimal `ImageObject {kind: 'image', asset: hash, w, h, sourceSvg?}`, with the bytes stored through `putAsset` (1.6) as separate files. Phase 9 (9.4) extends this kind rather than adding a second one.
  - **Other fields:** `svgData?: Record<string,string>` on `ObjectBase` keeps `data-*` attributes; a stroke item flag `nonScaling`; gradient `Paint.space` (1.1: `'srgb' | 'oklab'`) gains `'linear-rgb'`.
- **DECISION NEEDED (D-3f): linearRGB gradients.** Canvas 2D can't interpolate in linear RGB.
  - *Recommendation:* the style compile step adds 8 intermediate stops per segment, computed in linear RGB with culori. That renders the same in Canvas, Pixi and SVG; the SVG writer keeps `color-interpolation="linearRGB"`.
- **Tests:** migration from a Phase 2 project; clip rendering in all three paths (pixel); a linearRGB gradient within tolerance of Chrome's own SVG rendering.
- **Done when:** old projects open unchanged.
- **Commit:** `feat: add group clips, image objects and SVG-kept fields to the document`

### Step 3.11 — SVG import: detect, clean, pre-pass, mount
- **Goal:** T §2's front half.
- **Files:** new `src/features/svg/import/` with `detect.ts`, `sanitize.ts`, `prepass.ts`, `mount.ts`, `limits.ts`.
- **Uses:** `svgpath` (MIT; 19 §2 lists it, and this is its first use, so it is installed here and added to `licences.json`).
- **Details:**
  - **Detect:** an `image/svg+xml` blob, or text matching `/^\s*(<\?xml[^>]*\?>)?\s*(<!--[\s\S]*?-->\s*)*(<!DOCTYPE[^>]*>\s*)?<svg[\s>]/i`.
  - **Cap at 16 MB** (Penpot): larger input is refused with a message.
  - **Sanitise** (DOMParser `image/svg+xml`; a parser error gives a report and no import):
    - remove `<script>`, `<foreignObject>` (noted for the image fallback), every `on*` attribute, `javascript:` URLs;
    - remove external `href`s, keeping `#` and `data:` only;
    - remove `<animate*>` and `<set>`, and `<style>` `@import`.
  - **Pre-pass:**
    - expand `<use>` and `<symbol>` into `<g transform>` clones (a symbol's viewBox is mapped to the use's size);
    - cycle guard; depth ≤ 32; **expansion budget 20,000 cloned elements**, after which the rest are left out and reported;
    - resolve gradient `href` chains, concatenating `gradientTransform`s.
  - **Mount** in a hidden, sized, off-screen `<svg>` in a closed shadow root, so CSS applies inside and doesn't leak out.
- **DECISION NEEDED (D-3g): the limits.** T gives 16 MB but no depth or `<use>` budget. *Recommendation:* depth 32, 20,000 clones, 200,000 elements in total.
- **Tests:**
  - unit: a sanitiser corpus (script, `onload`, `xlink:href="http…"`, a billion-laughs `<use>` bomb, a cyclic `<use>`, 17 MB input);
  - every hostile file imports safely or is refused, and none runs script (checked with a CSP report listener in Playwright).
- **Done when:** the hostile corpus passes.
- **Commit:** `feat: SVG import front end: detect, sanitise, expand use, mount`

### Step 3.12 — SVG import: walk, geometry, style, structure
- **Goal:** turn the mounted DOM into our objects (T §2–3).
- **Files:** `src/features/svg/import/walk.ts`, `geometry.ts`, `style.ts`, `structure.ts`, `names.ts`, `gac.ts` (reads our own `data-gac-*` and `<metadata>`).
- **Details:**
  - **Our own files first.** If `<metadata id="gac-document">` holds JSON that passes `fromProject` (1.6: zod schema, migration), import that document's objects and **skip the walk**. The JSON is applied only through our recipes (`ops.ts`, 1.3), never as raw patches (19 Phase 1). Without valid metadata, the `data-gac-*` attributes rebuild live shapes, point ids and modes, and stacked paint siblings (same `data-gac-shape`).
  - **The walk:**
    - per element: `getComputedStyle` (only the needed properties, cached by `(parent key, class, style attr)`), `getCTM()` relative to the root, and the `baseVal.value` lengths;
    - every 500 elements, yield (`scheduler.yield()` or `setTimeout`) and update the progress toast.
  - **Geometry:**
    - `rect` (with rx = ry) → live Rect (`source.kind: 'rect'`, 2.13); `circle`/`ellipse` → live Ellipse — **only if the CTM is a similarity** (otherwise a path);
    - `line`, `polyline`, `polygon`, `path` → `svgpath(d).abs().unarc().unshort()` → a `ShapeObject` with `source.kind: 'path'` and `PathData` (quadratics raised to cubics exactly);
    - point modes from `inferMode`; fresh stable ids from `PathData.nextId`.
  - **Transforms:** similarity CTMs become the object's transform; skew or non-uniform scale is baked into the points, and the stroke is marked approximate in the report.
  - **Style:**
    - fill and stroke → paint items; `url(#…)` gradients baked to shape-local coordinates (objectBoundingBox resolved);
    - stop-opacity × fill-opacity;
    - the full stroke set, including dashes;
    - `paint-order: stroke` → stroke item first;
    - fill-rule; opacity; `mix-blend-mode` (whitelisted; others → normal + report);
    - `vector-effect: non-scaling-stroke` → the `nonScaling` flag;
    - `color-interpolation: linearRGB` kept as `Paint.space: 'linear-rgb'` (3.10, D-3f);
    - `data-*` → `svgData`;
    - `display: none` skipped (except in defs); `visibility: hidden` → a hidden object.
    - Consecutive siblings with the same `d` and transform collapse into one object with several items (T §3.1).
  - **Structure:**
    - `<g>`, nested `<svg>`, `<a>` → Group;
    - `<switch>` → its first passing child;
    - the root wrapper is dropped when it adds nothing;
    - Inkscape layers become top-level groups.
  - **Names:** `inkscape:label` → `sodipodi:label` → `data-name` → `id` (de-slugified) → `<title>` → tag.
- **Tests:**
  - unit per mapping row;
  - an oracle test against Paper `importSVG` (dev-only import) comparing bounds and areas per path within 0.5 px;
  - round trip: `import(export(doc))` deep-equals `doc` (geometry within 1e-6, ids and modes identical) for `tests/fixtures/svg/roundtrip/*`.
- **Done when:** the round trip is exact, and the basic corpus imports with correct bounds.
- **Commit:** `feat: SVG import walker for shapes, paths, style and groups`

### Step 3.13 — SVG import: clips, masks, fallbacks, report and entry points
- **Goal:** the rest of 19's import list, and one undo step per import.
- **Files:** `src/features/svg/import/clip-mask.ts`, `fallback.ts`, `report.ts`, `index.ts` (`importSvg(text, at)`); `src/app/app.tsx` and `src/features/input/` (drop on the canvas, File › Import, paste routing; added in consistency pass: routing is a small registry by MIME type, so fonts (8.6), images (9.4), audio (9.11), PDF (9.13) and Lottie (9.14) plug in later); new `src/components/import-report.tsx`.
- **Details:**
  - **Clips and masks:**
    - `clipPath` → a group with `clip` (3.10), honouring `clipPathUnits`, its own transform, `clip-rule` and nested clips;
    - `mask` → a layer mask (`mask` + `maskMode`, 3.10), with the mask content rendered at document resolution.
  - **Image fallback:**
    - filters, patterns, `<foreignObject>`, unsupported masks and **text (until Phase 8)** become an Image object;
    - the subtree is serialised to a Blob and drawn with `createImageBitmap` at 2× document scale; the PNG is stored with `putAsset` (1.6);
    - the original fragment is kept in `sourceSvg` for a later re-import;
    - `<image>` with a data URI becomes an Image; an external URL is dropped and reported.
  - **Big files:**
    - layers are created in **one transaction**: one `store.apply(recipe, {label: 'Import SVG'})` (1.3), so one undo step, with a bulk `SceneIndex.load()` (1.9) and the thumbnail deferred;
    - above 2,000 paths, a choice is offered: "Import as groups" or "One path per colour".
  - **Adjust last action** (2.17): Scale, Flatten groups, Keep text as image.
  - **Report:** a toast with counts ("142 shapes, 3 images (filters), 1 clip, 2 items left out"), opening a small `Popover` (0.7) with the list. It is shown only when something was converted or dropped.
  - **Entry points:** paste (3.14), drop of `.svg` files on the canvas (placed at the drop point), and File › Import.
- **State page:** `states/import-report`: nothing to report (no toast), 1 item, 400 items, very long element ids.
- **Tests:** the corpus (resvg `structure/`, `painting/`, `masking/` subsets, W3C `struct-use-*`, `coords-*`, `pservers-grad-*`, `masking-*`, `styling-css-*`, plus our own Figma, Illustrator, Inkscape, Penpot and Excalidraw exports and a 10,000-path plotter file):
  - pixel-diff against the browser's own rendering of the original;
  - one undo removes the whole import;
  - the 10,000-path file runs with no task over 50 ms (yields) and imports in ≤ 5 s.
- **Done when:** the corpus passes at the agreed tolerance; failures are listed in the phase report.
- **Commit:** `feat: SVG clips, masks, image fallbacks, import report and drop/open`

### Step 3.14 — Clipboard: our shapes and SVG paste
- **Goal:** copy and paste of our own shapes, plus SVG paste (T §1.2).
- **Files:** new `src/features/svg/clipboard.ts`; `keymap.ts` and `commands.ts` (1.18: Ctrl+C, Ctrl+X, Ctrl+V, Ctrl+Shift+V paste in place).
- **Details:**
  - **Write:**
    - `web application/x-gac+json` (the objects' JSON with ids remapped on paste, but point ids kept within each path);
    - `text/html` holding the same JSON in a `data-gac` attribute (tldraw's pattern);
    - `text/plain` holding our SVG (2.18's `write.ts`, which runs synchronously on the main thread);
    - `image/svg+xml` only where `ClipboardItem.supports('image/svg+xml')` (not Firefox).
  - **Read** on the `paste` event through `event.clipboardData` first (sync, works everywhere). Priority: ours → SVG → PNG image → text.
  - **Chrome 147:** a custom-format blob of 0 bytes is skipped and the next flavour is tried (tldraw's workaround, crbug 505045934).
  - A menu "Paste" uses `navigator.clipboard.read()`.
  - Figma's private clipboard is not read; if its HTML markers are found, a hint says "Use Copy as SVG in Figma".
  - A paste lands at the same position if that spot is visible, otherwise centred in view, and is one undo step.
- **Tests:** Playwright in Chromium and Firefox: copy and paste round trip; paste of SVG text; a Figma-marker HTML gives the hint; a 0-byte custom blob falls back.
- **Done when:** paste works in Chromium and Firefox (Safari is noted as best effort).
- **Commit:** `feat: clipboard copy and paste with a custom format and SVG fallback`

### Step 3.15 — S-rule suite and perf for Phase 3
- **Goal:** automate the S rules for pen and points, and add the perf scenarios.
- **Files:** `e2e/phase-3/s-rules.spec.ts`, `perf/pen.spec.ts`, `perf/points-drag.spec.ts`, `perf/svg-import.spec.ts`, `perf/layer-tree.spec.ts` (on `perf/lib.ts` and `perf/compare.ts`, 0.5), `tests/fixtures/projects/logo-phase3.json`, `tests/fixtures/svg/` (the import corpus and `roundtrip/`, CONSISTENCY §1.8).
- **Details:**

  | Rule | Automated as |
  |---|---|
  | S1 | Pen anchors and handles, and point drags, land where shown (0 px), including in rotated groups |
  | S2 | Point drag of 500 points ≤ 8 ms/frame with 2,000 shapes on screen |
  | S4 | Pen click vs drag at 3 px and 5 px |
  | S5 | Point snapping catches at 10 px, objects at 8/12 |
  | S6 | One pen segment = one entry; Ctrl+Z keeps drawing; each point command = one entry |
  | S7–S8 | Pen and point markers 6/8 px, pixel-snapped |
  | S9 | Shift/Alt/Ctrl/Space mid-drag apply in the same frame |
  | S10 | Coalesced events used for point drags |
  | S11 | Ids survive insert, delete, join, reverse, import round trip |
  | S12 | Not touched (Phase 6) |

  - The 16 §3.2 (edit points) and §3.3 (pen) lists are collected here as one checklist, each row pointing at the step test that covers it (added in consistency pass, for 19 §4's "per-tool lists").
- **Done when:** all of these pass in `npm run gate`.
- **Commit:** `test: automate S rules for pen and points; add Phase 3 perf scenarios`

## Phase gate

1. All step tests pass, plus `npm run check` and `npm run gate`.
2. Preview equals export for PNG, video, GIF, SVG and the web page, including width profiles and clips.
3. `tests/fixtures/projects/` (now including `poster-phase2.json`) render pixel-identical.
4. Budgets:
   - drag ≤ 8 ms/frame;
   - hover ≤ 1 ms;
   - layer tree with 10,000 rows at 60 fps and ≤ 60 rows;
   - no task over 50 ms during a 10,000-path import;
   - undo of that import ≤ 100 ms to the settled picture.
5. Complexity: 4 regions; the falloff ring only while editing points; the Point section ≤ 5 rows + More.
6. Break-ui on the whole app, plus a 10,000-point path, a path with 2 coincident points, a 16 MB SVG, an SVG with a 200-character `id` on every element, and points edited at 6,400% and 1%.
7. **19 done-when:**
   - deleting a just-added point gives back the exact curve;
   - every pen gesture lands where shown;
   - the SVG collection imports correctly;
   - our own SVGs re-import exactly.
8. Feel checklist, signed by hand: pen versus Figma/Illustrator habits, point editing, proportional editing, pasting from Figma's "Copy as SVG" and from Illustrator.
9. Phase report appended; sign-off; final commit `docs: Phase 3 report`.

## Risks

| Risk | Plan |
|---|---|
| The Graphite pen is 3,800 lines of Rust tied to its message system | Port only the behaviour functions and constants (≈800–1,200 TS, AA); write the state machine on our `GestureMachine`; use Graphite's tests as the spec |
| MPL leaking into other files | The Penpot code lives only in `restore-split-curve.ts`; join, merge and separate are written from the idea; review the imports at the gate |
| Paper fit can't fix end tangents (D-3a) | Penpot's `fit-cubic` goes in the same MPL file |
| Real-world SVGs vary endlessly | Best effort plus the report; the image fallback keeps the original fragment for a later re-import |
| `getComputedStyle` is slow on 10,000 elements | Property subset, signature cache, batched yields; geometry conversion in the worker |
| Space, Tab and the wheel clash with camera and focus | Tools own those keys only during an active gesture; tested in 3.3, 3.7 |
| Clipboard differences across browsers | Sync `clipboardData` first, feature detection, empty-blob fallback, Firefox in CI |

## Decisions needed (summary)

- **D-3a:** use a Paper fit with fixed end tangents if it exists; otherwise Penpot's `fit-cubic` in the same MPL file.
- **D-3b:** in the pen, a plain press on a visible frontier handle moves that adjacent handle; Ctrl stays angle lock.
- **D-3c:** the pen's double-click cycles corner → smooth → symmetric → auto; in Edit points, double-click toggles corner ↔ smooth and Shift+double-click cycles.
- **D-3d:** Connected only gets no shortcut (Alt+O is All overlays).
- **D-3e:** per-point width renders now through the compile step; opacity and colour render in Phase 6; time is used in Phase 5.
- **D-3f:** linearRGB gradients are approximated with 8 extra stops per segment by the compile step.
- **D-3g:** import limits: depth 32, 20,000 `<use>` clones, 200,000 elements, 16 MB.
