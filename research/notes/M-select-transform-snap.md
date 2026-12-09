# M: Selection, transform handles and snapping in open-source 2D editors

Sources were read from shallow clones made on 2026-12-09: tldraw (main), Excalidraw (master), Penpot (develop, sparse), Graphite (master) and Konva (master). Paths are relative to each repo root. Line numbers come from those snapshots and will drift. **INFERENCE** marks my own conclusions; everything else is in the cited code.

## Summary table

| Topic | tldraw | Excalidraw | Penpot | Graphite |
|---|---|---|---|---|
| **Licence** | Own SDK licence: production use needs a licence key (`LICENSE.md`). **Ideas only.** | MIT (`LICENSE`). Reusable. | MPL-2.0 (`LICENSE`). Reusable per file if the file stays MPL. | Workspace `license = "MIT OR Apache-2.0"` (`Cargo.toml:78`; `LICENSE-APACHE`, `LICENSE-MIT`). Reusable. |
| Snap distance | 8 screen px (`options.ts:359`), ÷ zoom (`SnapManager.ts:60-62`) | 8 / zoom (`snapping.ts:41-49`) | 10 / zoom for points, 20 / zoom for distances (`main/snap.cljs:25-27`) | reach 8 px, **release 12 px**, switch margin 2 px (`libraries/snapping/src/tunables.rs`) |
| What snaps | corners and centre of each shape's bounds (or custom points), plus equal gaps | rotated corners and centre; the four side midpoints for ellipses and diamonds; gaps | shape points and centre; frames add edge midpoints; guides; grid; distances | anchors, midpoints, curves, box corners, edges, centres, artboards, tangents, perpendiculars, alignment tracks, extensions, equal lengths, spacing |
| How candidates are found | viewport-visible, non-selected shapes; cached snap points per shape; O(points × targets) | visible, non-selected elements, cached once per drag (`SnapCache`) | range trees per frame and axis, in a **web worker** | bounding-volume tree, plus "awake" targets woken by resting the pointer on them |
| Turning snapping off | Ctrl/Cmd inverts snap mode | Ctrl/Cmd inverts snap mode | toolbar toggles | hold Q; master switch |
| Drag threshold | 4 px (6 px coarse), squared, screen space | (not measured) | (not measured) | 1 px (`consts.rs:47`); also 15 px before marquee direction is decided |
| Rotation step | Shift = 15° (24 segments) | Shift = 15° | Shift = 15°, Mod = 45° | angle candidates through the snapper |
| Nudge | 1 / Shift 10 (grid × 1 / × 5 in grid mode) | (not measured) | 1 / 10, set per user; repeats merged into one change | 1 / 10; Shift slows G/R/S moves by 10×; typed values |

## 1. State machines and what makes a drag feel good

### tldraw select tool
The select tool lives in `packages/tldraw/src/lib/tools/SelectTool/childStates/`. It has these states: `Idle`, `PointingCanvas`, `PointingShape`, `PointingSelection`, `PointingResizeHandle`, `PointingRotateHandle`, `PointingHandle`, `Translating`, `Resizing`, `Rotating`, `Brushing`, `ScribbleBrushing`, `DraggingHandle`, `EditingShape` and `Crop/*`.

- **Pointing states sit between a press and a drag.** `Idle.onPointerDown` routes on what was hit: canvas, shape, handle, or a selection corner, edge or rotate zone (`Idle.ts:61-233`). The Pointing* state only becomes Translating, Resizing or Rotating once the editor sets `isDragging`.
- **Drag threshold.** The pointer must travel more than `dragDistanceSquared` = 16 (4 px), or 36 (6 px) for a coarse pointer, measured in screen space (`Editor.ts:11494-11507`, `options.ts:312-313`).
- **Selection waits for pointer-up when the shape is already selected.** In `PointingShape.onEnter` (`PointingShape.ts:17-57`), pressing an already-selected shape, a focused group, or a member of a multi-selection does not change the selection. That decision waits for `onPointerUp` (`:61-200`), so you can drag a whole multi-selection by any one member. Group drill-down also happens on pointer-up: the first click selects the outermost group, and the next click goes one level deeper (`:113-196`).
- **Double-click is deferred to pointer-up.** Acting on the down phase "steals a press that is about to become a drag" (`selectHelpers.ts:105-118`, issue #9499).
- **Undo merging.** Each gesture calls `markHistoryStoppingPoint('translating' | 'starting resizing' | 'rotate start')` once on enter (`Translating.ts:85`, `Resizing.ts:95`, `Rotating.ts:42`). Every pointer-move write after that lands in the same undo step. Esc or cancel calls `bailToMark(markId)`, which rolls back to the start (`Translating.ts:198`).
- **Live preview, single commit.** The live preview writes to the store on every move, but resize collects updates per nesting level and commits "in a single batch" (`Resizing.ts:423-430`).
- **Modifiers take effect mid-drag.** `onKeyDown` and `onKeyUp` re-run `updateShapes()`, so pressing Shift or Alt during a drag applies at once. Alt-during-translate starts or stops cloning live (`Translating.ts:130-150`).
- **Edge scrolling** runs on `onTick` while dragging (`Translating.ts:122-125`).

### Graphite select tool
- `SelectToolFsmState` is `Ready | Drawing{selection_shape: Box|Lasso} | Dragging{axis, using_compass, has_dragged, deepest, remove} | ResizingBounds | SkewingBounds | RotatingBounds | DraggingPivot | DraggingFootprintCage` (`editor/src/messages/tool/tool_messages/select_tool.rs:488-510`).
- **Transactions.** `DocumentMessage::StartTransaction` runs on drag start. Drag stop runs `EndTransaction`, but if the pointer never moved it runs `AbortTransaction`, so a click leaves no undo entry (`select_tool.rs:1426`, `:1926`). Escape and right-click both abort (`input_mapper/input_mappings.rs:115-116`).
- **Key map** (`input_mappings.rs:110-111`):
  - During a move: Shift = axis-align and angle snap, Alt = from centre and duplicate.
  - On press: Shift = extend selection, Alt = remove, Accel = select deepest, Ctrl = lasso or skew.
- **Marquee direction.** After 15 px of travel (`consts.rs:60`), dragging right-to-left selects anything *touched* and left-to-right selects only what is *enclosed*. This is the AutoCAD convention (`select_tool.rs:721-736`). The marquee draws a temporary outline on the layers it would select (`:1338`).
- **A click is a 5 px box.** A plain click becomes a `SELECTION_TOLERANCE` = 5 px box around the press, which is then quad-intersected (`select_tool.rs:738-745`).
- **Deep and shallow select.** A user setting chooses which one a press uses, and double-click runs `EditLayer` to step into the group (`select_tool.rs:1367-1378`).

### Penpot
- **Preview without committing.** Drags push "modifiers", a transform tree applied for preview only, through `dwm/set-modifiers` and apply them at the end (`frontend/src/app/main/data/workspace/transforms.cljs`).
- **Fixed-rate streams.** Pointer streams are sampled at a fixed cadence: `rx/sample mconst/resize-sample-time` (`:383`, `:412`), with matching move and rotation sample times (`:496`, `:685`).
- **Nudges merge into one change.** Arrow-key repeats accumulate (`rx/scan`) into a single transform. It ends 1 s after the last nudge or 250 ms after key-up (`transforms.cljs:1165-1200`).

**INFERENCE: what to copy.**
- Use a screen-space drag threshold.
- Defer selection changes and double-click to pointer-up.
- Mark history once per gesture and roll back with Esc.
- Re-run the update on modifier keydown and keyup.
- Abort the transaction on a zero-length drag.
- Merge held-arrow nudges.

## 2. Snapping algorithms

### What gets snapped
- **tldraw.** Each shape contributes `getBoundsSnapGeometry().points`, or by default its bounds' `cornersAndCenter`, transformed to page space and cached per shape (`BoundsSnaps.ts:258-271`).
  - Translate snaps all selection points on both axes independently, plus **gaps** (`snapTranslateShapes`, `:306-346`).
  - Resize snaps only the dragged corner, or the two corners of the dragged edge (`getResizeSnapPointsForHandle`, `:412-425`).
  - Handles such as line endpoints go through `HandleSnaps.ts`.
- **Excalidraw.** `getElementsCorners` returns the 4 rotated corners plus the centre, or the 4 side midpoints for ellipses and diamonds (`packages/excalidraw/snapping.ts:198-310`). It also has gap snaps and pointer snap lines for drawing (`:1318`).
- **Penpot.** `rect->snap-points` gives 4 corners plus the centre. Frames add edge midpoints, and other shapes use their real `:points` plus the centre (`common/src/app/common/geom/snap.cljc`). Guides and layout grids are also snap targets (`worker/snap.cljs:58`). Separately, "distance snapping" (`main/snap.cljs:145-216`) matches the moving box's gap to existing gaps between neighbours on the left and right, and above and below.
- **Graphite.** `libraries/snapping` is a general constraint snapper. Its `Settings` (`settings.rs`) cover:
  - anchors, midpoints, curves
  - box corners, edge midpoints, centres, edges
  - artboards
  - tangents, perpendiculars
  - point and box alignment tracks
  - extensions, constructions (parallels and right angles), equal lengths
  - equal spacing (`spacing.rs`)

### Finding candidates quickly
- **tldraw** only considers non-selected, snappable shapes whose page bounds lie inside the viewport. It recurses into groups but never snaps to the group itself (`SnapManager.ts:65-110`).
  - Matching is a plain double loop over points × targets (`collectPointSnaps`, `BoundsSnaps.ts:427-437`). Visibility culling keeps the loop small.
  - Gaps are precomputed by sorting the visible boxes by x and by y (`getVisibleGaps`, `:293-304`). All of this is `@computed`, so it is cached until the document or camera changes.
  - **Velocity gate.** Snapping is skipped while the pointer moves fast: `getPointerVelocity().len() < 0.5` px/ms (`Translating.ts:610`). Velocity is an exponentially smoothed tick-based value (`InputsManager.ts:596-625`). Fast flicks therefore feel free, and snapping engages as the hand settles. **INFERENCE: this is a large part of why tldraw feels smooth.**
- **Excalidraw** computes reference points and visible gaps once per drag and caches them (`SnapCache`, `snapping.ts:121-156`). They are set on the first drag move and cleared on pointer-up (`components/App.tsx:8860-8895`, `:9450`). Reference elements are the visible, non-selected ones (`snapping.ts:315-326`). A gap cap has the comment "TODO increase or remove once we optimize" (`:43-45`).
- **Penpot** keeps one red-black range tree per axis per frame. `frontend/src/app/util/range_tree.js` is described as a "Balanced Binary Search Tree based on the red-black BST". The trees live in a **web worker** (`worker/snap.cljs:26-56`).
  - The main thread asks the worker with `mw/ask! {:cmd :index/query-snap-xy}` for a range of ±(10/zoom) around each point (`main/snap.cljs:96-125`).
  - Because the answer is asynchronous, moves `throttle 20` ms and `switch-map` the query. The pointer is never held back: `with-latest-from snap-delta`, and `correct-snap-point` re-applies the *previous* snap to the new position until the new answer arrives (`transforms.cljs:893-930`, `snap.cljs:380-392`).
  - Selection hit-testing uses a quadtree in the worker (`worker/selection.cljs`, `util/quadtree.js`).
- **Graphite** gathers candidates from a bounding-volume tree (`bounds_tree.rs`, leaf size 8) within `release × √2` (`tunables.rs`). It limits work in dense areas: at most 16 curves and 24 lines are checked for crossings (`solve.rs:12-15`).
  - **Awake targets.** Resting the pointer on a target for 250 ms during a gesture (500 ms before one), within 4 px of drift, wakes it so it offers extra tracks. At most 5 are awake at once, plus the 3 nearest sibling boxes (`snap_session.rs:24-33`). This is the "inference" model from CAD and SketchUp, which offers powerful snaps without clutter.

### Snap selection and hysteresis
- **Per-axis minimum.** tldraw and Excalidraw pick the minimum offset per axis independently. Ties are kept for drawing guides (`AxisSnaps.updateMinOffset`, `BoundsSnaps.ts:455-466`). Values are rounded to avoid floating-point glitches (`:99-103`).
- **Two passes.** Pass 1 finds the nudge. Pass 2 re-runs with threshold 0 at the snapped position, so every exactly-aligned guide shows (`BoundsSnaps.ts:329-346`; Excalidraw `snapping.ts:745-790`, comment "without any shifting").
- **Aspect-locked corner resize.** tldraw follows the nearer of the x and y snaps along the diagonal (`BoundsSnaps.ts:393-402`).
- **Graphite has true hysteresis.** A snap engages within `reach` = 8 px and lets go only beyond `release` = 12 px. A rival of the same tier must be `switch_margin` = 2 px nearer to take over (`tunables.rs`; `solve.rs:321-349` "unseats"). More specific kinds win ties within `tie` = 0.5 px. The other three editors have no hysteresis. **INFERENCE: add it to prevent flicker at the edge of the threshold.**

### How modifiers combine with snapping
- **Ctrl/Cmd inverts the snap setting.** tldraw: `isSnapping = isSnapMode ? !accelKey : accelKey` (`Translating.ts:609`, `Resizing.ts:339`). Excalidraw does the same and also suppresses it when grid mode is on (`snapping.ts:162-191`). Graphite: hold **Q** to silence (`snap_session.rs:212`).
- **Shift axis lock** is applied *before* snapping, and the locked axis gets no nudge (`Translating.ts:593-617`).
- **Grid snapping** applies only when no object snap fired: `snapIndicators.length === 0` (`Translating.ts:650-653`). Resize snaps the *handle* point to the grid, not the cursor, by subtracting `cursorHandleOffset` first (`Resizing.ts:286-331`).
- **Alt from-centre** doubles the delta inside the snap resolver, so snapped edges stay correct (`BoundsSnaps.ts:364-376`).
- **Rotated selections.** tldraw only bounds-snaps a resize when the selection rotation is a multiple of 90° (`Resizing.ts:341`). Excalidraw skips resize snapping for a single rotated element (`snapping.ts:1119-1124`).

### Drawing guides
- tldraw's `SnapIndicatorOverlayUtil.ts` draws point lines with small × end marks (2.5/zoom) and gap indicators with ticks (3.5/zoom). It uses `lineWidth = 1/zoom` (`:24`, `:61`, `:95`, `:123`) and batches all gap ticks into one path (`:160`).
- Excalidraw's `renderer/renderSnaps.ts:33-35` uses the same 1/zoom width.
- Penpot's `viewport/snap_distances.cljs` draws distance segments with a **pill label showing the number**. Every size is ÷ zoom: font 12, pill height 20 (`:46-100`).

## 3. Resizing

- **Rotated shapes (tldraw).** The scale origin is the opposite handle, or the centre with Alt, rotated into page space (`Resizing.ts:353-358`). The pointer delta is un-rotated by the selection rotation before dividing by the start distance (`:363-373`). Non-finite scales become 1, and edge handles lock the other axis (`:375-403`). Selection rotation is the *shared* rotation of all selected shapes (`Editor.ts:2683`). A shape not aligned with the selection is resized on its own path, because its change "can't be expressed as a single update" (`Resizing.ts:426-430`).
- **Aspect lock.** Shift, or a shape that cannot deform, locks the ratio. The dominant axis wins and the sign is kept, so flipping still works (`Resizing.ts:274-282`, `:381-395`). Penpot combines Shift with a stored per-shape `:proportion-lock`, and Mod switches images to bounds-only resize (`transforms.cljs:327-340`).
- **Flip by dragging past an edge.** A negative scale flips. tldraw switches the cursor between `nwse` and `nesw` when exactly one axis is flipped, and the cursor carries the selection rotation (`Resizing.ts:405-411`, `:538-575`). Excalidraw computes a flip factor and then takes `abs` of the size (`element/src/resizeElements.ts:796-799`, `:923`). Konva makes this optional (`flipEnabled`, `src/shapes/Transformer.ts:317`).
- **Minimum size.** tldraw's `resizeBox` defaults to `minWidth = minHeight = 1` (`editor/src/lib/editor/shapes/shared/resizeBox.ts`). Graphite treats anything under 1e-4 as zero size (`consts.rs:103`). It also caps Alt (pivot-centred) scaling at 25× so a pivot near the dragged edge cannot explode the scale (`consts.rs:96-100`, `transformation_cage.rs:133`).
- **Paths vs primitives (tldraw).** Each shape type picks its own approach:
  - Geo shapes change `w`/`h` (`resizeBox`).
  - Lines multiply their points (`shapes/line/LineShapeUtil.tsx:143-152`).
  - Freehand draw shapes store `scaleX`/`scaleY` props, which keeps the original points (`shapes/draw/DrawShapeUtil.tsx:223-231`).
  - Text and notes use `resizeScaled`.

  Excalidraw rescales the points of linear elements (`rescalePointsInElement`, `resizeElements.ts:289`). Konva always writes `scaleX`/`scaleY`, so strokes scale too (`Transformer.ts:290`). **INFERENCE:** for our vector document, write geometry parameters for primitives and transformed points for paths, and keep stroke width unscaled.
- **Multiple selections.** tldraw snaps the selection's page bounds. Resizing sends every shape `onResize` with the shared `scaleOrigin` and `scaleAxisRotation` (`Resizing.ts:430-450`). Excalidraw's `resizeMultipleElements` (`:1264`) decides flips per handle direction (`:1232-1251`).
- **Rotation.**
  - tldraw: Shift = `snapAngle(r, 24)`, which is 15°. Without Shift it rounds to 1°, and coarse pointers get an extra 5° pull toward right angles (`Rotating.ts:206-229`, `primitives/utils.ts:175-181`). The rotate handles are invisible zones just outside the corners (`SelectionForegroundOverlayUtil.ts:284-286`).
  - Excalidraw: 15° (`SHIFT_LOCKING_ANGLE`, `common/src/constants.ts:39`; `resizeElements.ts:243-245`).
  - Penpot: Shift 15°, Mod 45°, using *floor* (`transforms.cljs:659-670`).
- **Pivot (Graphite).** A draggable pivot or origin gizmo can be pinned, with a reference-point widget (`common_functionality/pivot.rs`; `select_tool.rs:310-330`). Alt scales about the pivot.

## 4. Hit testing

- **tldraw** (`Editor.getShapeAtPoint`, `Editor.ts:6096-6260`):
  - It gets candidates from an R-tree (`SpatialIndexManager/RBushIndex.ts`) and walks them top-down in z-order.
  - Each shape gets a bounds broad phase, then a signed `distanceToPoint` narrow phase.
  - Filled closed shapes hit inside. Hollow shapes hit only within the margin of their edge.
  - When several hollow shapes contain the point, the **smallest-area** one wins. Hollow shapes larger than the viewport are skipped.
  - Labels are tested first. Frames stop the search.
  - The margin is `hitTestMargin` 4.5 px (4 for coarse pointers) ÷ zoom (`Editor.ts:5915-5918`).
  - Very thin geometry under 1 px wide skips the broad phase (comment at `:6188-6191`).
  - Groups are never hit directly: `isShapeOfType(shape,'group') continue` (`:6117`). Selecting the outermost group is a selection-logic step, handled in `PointingShape.ts:25`.
- **Excalidraw.**
  - `getElementsAtPosition` is a linear filter over all elements, commented "Hot path" (`App.tsx:5948-5990`).
  - The threshold is `max(strokeWidth/2 + 0.1, 0.85 × DEFAULT_COLLISION_THRESHOLD / zoom)`, with the warning "do not go under 0.63" because of floating-point error at high zoom (`App.tsx:6014-6021`).
  - Only elements with a non-transparent background test their inside (`element/src/collision.ts:90-96`).
  - When overlapping, the topmost element is re-tested at half the threshold (`App.tsx:5913-5940`). A hit cache keeps the last result valid for compatible thresholds (`collision.ts:144-163`).
- **Penpot:** quadtree query in the worker, then geometry tests (`worker/selection.cljs:101-110`).
- **Konva:** an offscreen hit canvas with a unique colour key per shape and `hitStrokeWidth` (`src/Shape.ts:223-255`, `:461`; `src/Layer.ts:58`). **INFERENCE:** that is easy but it costs a second render; with PixiJS, use geometry plus an R-tree like tldraw.

## 5. Overlays

- **Constant screen size.** All four editors draw handles in document space with sizes divided by zoom. Examples:
  - tldraw: `handleSize = 8/zoom`, `hitTargetSize = 6/zoom × 1.75` on coarse pointers, `lineWidth = 1.5/zoom` (`SelectionForegroundOverlayUtil.ts:491-505`, `:316`).
  - Excalidraw: handle sizes are 8, 16 or 28 for mouse, pen or touch, ÷ zoom (`element/src/transformHandles.ts:48-54`, `:141-146`).
- **Small selections.**
  - tldraw hides alternate corners and edge targets below 2 or 4 handle sizes, and moves the rotate handle outside (`isTinyX`, `isSmallX`, `:492-496`).
  - Excalidraw drops edge handles below 5 × 8 / zoom (`transformHandles.ts:217-243`).
  - Penpot keeps the side handles at 25/zoom and pads the move area to at least 10/zoom, so thin lines can still be dragged (`viewport/selection.cljs:45-76`, `:95-180`).
  - Graphite hides midpoints below 20 px and corners below 12 px. Edges take priority over corners below 10 px, and below 40 px only the outside of the box resizes (`consts.rs:84-92`).
- **Crisp 1 px lines.** Graphite draws overlays in **viewport space** and snaps every line point to a physical-pixel centre: `snap_to_physical_pixel(p) - 0.5/dpr` (`portfolio/document/overlays/utility_types.rs:788-813`, `:1501-1507`). Dots are aligned to whole physical pixels (`:458`). **INFERENCE: this is the best model for PixiJS:**
  - Keep a separate overlay container that is not under the camera transform.
  - Project page points to screen.
  - Round to device pixels plus 0.5.
  - Use stroke width 1/dpr.
- **Hover feedback.** tldraw clears and hides the selection overlay while nudging (`isChangingStyle`, `Idle.ts:767`). Cursors rotate with the selection in tldraw. Graphite uses fixed CSS resize cursors (`transformation_cage.rs:769-794`).

## 6. Precise input

- **Arrows.** tldraw moves 1 unit, or 10 with Shift. In grid mode it moves one grid step, or grid × 5 with Shift. It reads the *physical* ShiftLeft key because the input Shift state has a release timeout. Key-repeat counts as "ephemeral", so a held arrow is one undo step (`Idle.ts:610-633`, `:738-788`). Penpot reads the step sizes from user settings, `{:big 10 :small 1}` (`transforms.cljs:1186`). Graphite uses 1 and 10 (`consts.rs:52-53`).
- **Typed values during a drag (Graphite).** G, R and S start grab, rotate or scale. Digits, minus and decimal point type an exact value, and X or Y constrain the axis (`input_mappings.rs:101-107`, `:407-413`). Shift slows the pointer 10× (`SLOWING_DIVISOR`, `transform_layer_message_handler.rs:601-610`). Ctrl steps scale by 0.1 (`transformation.rs:283`).
- **Measurements.** Penpot shows distance pills while dragging (`snap_distances.cljs`). Graphite shows quick measurements while Alt is held (`select_tool.rs:1023-1024`).
- **Figma.** I found no engineering post on interaction smoothness. Its "Smart Selection" post (figma.com/blog/introducing-smart-selection) covers handles for equal-spacing groups, with Shift using the big-nudge value.

## What to adopt (ranked)

1. **Snap thresholds in screen pixels (8 px ÷ zoom)**, with **hysteresis**: engage at 8, release at 12, and require a 2 px margin to switch. Sources: tldraw `SnapManager.ts:60`; Graphite `tunables.rs` (MIT/Apache).
2. **Velocity gate.** Skip object snapping while the pointer moves faster than about 0.5 px/ms (tldraw `Translating.ts:610`). Ideas only.
3. **Two-pass snapping**: find the nudge, then collect exact guides at the snapped position (Excalidraw `snapping.ts:692-800`, MIT).
4. **Snap candidates limited to visible, non-selected objects**, with per-object snap points cached and computed once per gesture (Excalidraw `SnapCache`; tldraw `getSnappableShapes`).
5. **Snap points = corners + centre**, plus custom points per object type (tldraw `getBoundsSnapGeometry`). Equal-gap snapping comes second (Excalidraw `getVisibleGaps`, MIT).
6. **Ctrl/Cmd inverts snapping**. Shift axis lock applies before snapping, and grid snapping only applies when no object snap fired (tldraw and Excalidraw).
7. **Gesture lifecycle**: a 4 px screen drag threshold, selection and double-click deferred to pointer-up, one history mark per gesture, Esc rolls back, and a zero-length drag aborts (tldraw `PointingShape.ts`, `selectHelpers.ts`; Graphite `select_tool.rs:1926`).
8. **Live preview without committing every move**: a modifier or preview layer that commits on pointer-up, like Penpot's modifiers. Re-run the update on modifier keydown and keyup (tldraw `Translating.ts:130-150`).
9. **Resize maths**: a scale origin at the opposite handle or the centre (Alt), un-rotate by the shared rotation, keep the sign for flips, clamp to a minimum size, and cap Alt scale (tldraw `Resizing.ts:353-403`; Graphite `consts.rs:96`).
10. **Paths scale their points; primitives change parameters**; stroke width is not scaled (tldraw line and geo shapes; Excalidraw `rescalePointsInElement`).
11. **Hit testing**: an R-tree broad phase, top-down z-order, signed distance with a 4.5 px ÷ zoom margin, fill-aware inside hits, smallest-area for hollow shapes, and groups selected outermost first (tldraw `Editor.ts:6096+`, ideas; Excalidraw thresholds, MIT).
12. **Pixel-snapped overlays in screen space** with handle hiding on small selections (Graphite `utility_types.rs:1501`; tldraw `isTinyX`).
13. **Nudge 1/10**, with repeats merged into one undo step and the steps user-configurable (tldraw `Idle.ts`; Penpot `transforms.cljs:1165`).
14. **Rotation**: Shift = 15° rounded (not floored), and show the angle (tldraw `snapAngle`).
15. **Later:** Graphite-style G/R/S with typed values and a draggable pivot, and Penpot-style distance pills.

## Pitfalls seen in these projects

- **Double-click on the down phase steals a drag.** tldraw #9499 (`selectHelpers.ts:113`).
- **A marquee with no history mark merges into the previous undo step.** tldraw #10412 (`Brushing.ts:210`).
- **A tool switch in the middle of a creation drag leaves an empty shape behind.** tldraw #10401 (`Resizing.ts:586`).
- **Space+arrow and Alt+arrow also nudged the selection.** tldraw #10397 (`Idle.ts:748`).
- **Shift release timing.** tldraw reads the physical ShiftLeft key for nudges because the logical Shift has a release timeout (`Idle.ts:750-753`).
- **Floating-point edge cases.** Snapping rounds offsets because "rounding errors" produced glitches (`BoundsSnaps.ts:99-103`). Excalidraw's hit threshold becomes unreliable below 0.63 at high zoom (`App.tsx:6017`). Straight lines of zero width failed the bounds broad phase (`Editor.ts:6188`).
- **Snapping rotated selections is unsolved.** Both tldraw and Excalidraw disable it (`Resizing.ts:341`, `snapping.ts:1122`).
- **Re-rendering on every pointer event.** Penpot had to throttle drag, resize and rotate to a fixed cadence (#10560, referenced at `transforms.cljs:1215`). It moved snap queries into a worker and needed stale-snap correction for the async gap.
- **Performance shortcuts left in place.** Excalidraw's gap computation still carries "TODO increase or remove once we optimize" (`snapping.ts:44`), and hit testing is a linear scan.
- **Floor instead of round for angle snaps** (Penpot `transforms.cljs:669`). **INFERENCE:** this biases the snap and makes it feel late in one direction.
- **Konva writes scaleX/scaleY to nodes**, which scales strokes, unless you normalise in `transformend` (`Transformer.ts:290`).
