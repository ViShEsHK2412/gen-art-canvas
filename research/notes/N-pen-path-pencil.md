# N. Pen tool, point editing and freehand pencil: how the best editors do it

Researched 2026-12-09 from shallow clones (Graphite `258e4bc`, 2026-12-07; Penpot `d31e951`, 2026-12-07; tldraw, Excalidraw, perfect-freehand, fit-curve, bezier-js, kurbo, Paper.js `9b2be4f`) and Inkscape `master` files fetched from GitLab. "G:" means `GraphiteEditor/Graphite`, "P:" means `penpot/penpot`, "I:" means `inkscape/inkscape`. Anything marked **INFERENCE** is my own conclusion, not something the source says.

## Summary table

| Topic | Best reference | Licence (can we reuse code?) | What to take |
|---|---|---|---|
| Pen gestures and modifiers | Graphite `pen_tool.rs` | **MIT OR Apache-2.0** (G: `Cargo.toml:78`). Code reuse is allowed. | Click places a sharp point and drag places a smooth one. Alt sets equidistant/free handles, Shift snaps to 15°, Ctrl locks the angle, C toggles colinear, Tab swaps the dragged handle, Space moves the anchor. Undo works one segment at a time. |
| Point/handle model | Graphite `VectorModification` (handles belong to segments, colinear pairs are a set), Inkscape node types | Graphite: reusable. Inkscape: GPL, ideas only. | Stable UUID point and segment ids. Store "smooth" as a colinear flag. Corner, smooth, symmetric and auto are behaviours. |
| Insert point on segment | Graphite `adjusted_insert` | Reusable | Split with de Casteljau, mark the two new handles colinear and keep the outer colinear pairs. |
| Delete point keeping the shape | Penpot `segment.cljc` `restore-split-curve` + `fit/fit-cubic` | **MPL-2.0**: reusable at file level (changes to those files stay MPL) | First try to undo a split exactly. Otherwise sample 8 points per segment and fit one cubic with the end tangents fixed. |
| Join, merge, separate, close | Penpot `merge-nodes`, `join-nodes`, `separate-nodes` | MPL-2.0 | J joins, Ctrl+J merges, K separates (8 px offset). |
| Freehand to editable Bézier | Penpot `curve.cljs` (simplify-js, then a Schneider fit with corners), Inkscape pencil (zoom-scaled tolerance) | Penpot MPL; simplify-js BSD-2; Inkscape GPL | Run RDP on release, then split at corners above 60°, then do a Schneider fit with the tolerance in screen pixels divided by zoom. |
| Curve fitting code | Paper.js `src/values/fit.ts`; `fit-curve` npm | Both **MIT** | Paper.js does at most 4 reparameterisations and has a closed-path wrap. fit-curve is small and plain JS. |
| Variable width | perfect-freehand | **MIT** | Use it for preview and render only, because its output is a polygon. Keep the centreline Bézier plus a width profile. |
| Input sampling | tldraw `useCanvasEvents.ts`, `Drawing.ts` | **tldraw SDK licence: ideas only** | Use coalesced events (but not on iOS), detect stylus pressure, scale the close threshold with zoom, and use Shift for straight segments. |
| Bézier maths | bezier-js (MIT), kurbo (MIT/Apache) | Reusable | `split`, `project` (nearest point), `length`, `offset`/`outline`. Port kurbo's `simplify`/`fit` ideas if needed. |

---

## 1. Pen tool: interaction rules

### 1.1 Graphite (the most complete open-source reference)

Bindings live in G: `editor/src/messages/input_mapper/input_mappings.rs:276-289`. The pen's `PointerMove` reads `snap_angle: Shift, break_handle: Alt, lock_angle: Control, colinear: KeyC, move_anchor_with_handles: Space`. Hints are at G: `pen_tool.rs:2429-2487` and constants at G: `editor/src/consts.rs`.

| Gesture | Result | Source |
|---|---|---|
| Click on empty canvas | Places a **sharp** anchor (no handles) | hint "Add Sharp Point", `pen_tool.rs:2446` |
| Press and drag | Places a **smooth** anchor. The drag pulls out the *outgoing* handle, and the incoming handle mirrors it through the anchor | "Add Smooth Point", `pen_tool.rs:2446`; `adjust_handle_length` `:1221` (`next_point*2 - handle`) |
| Drag + **Alt** | Default handle mode is `ColinearLocked`, where the opposite handle mirrors. Holding Alt keeps the direction colinear but leaves the opposite length as it is. Within `ColinearEquidistant`, Alt toggles equidistance, and releasing Alt **restores** the opposite handle's previous position | `enum HandleMode` `:385-393`; `adjust_handle_length` `:1221-1256` |
| Drag + **C** | Toggles colinearity (breaks the handle into a cusp, or re-joins it) | hints `:2464-2467` |
| Drag + **Shift** | Snaps the handle or segment angle to the document's angle step (15° by default) | `compute_snapped_angle` `:1312-1355` uses `angle_step_radians()` |
| Drag + **Ctrl** | Locks the angle to the current direction, so the user changes only the length. Near the anchor (<20 px) it adopts the previous segment's tangent | `drag_handle` `:1185-1210`; `set_lock_angle` `:1550` |
| Drag + **Space** (hold) | Moves the anchor and both its handles together (the Illustrator-style reposition) | `move_anchor_with_handles` `:1145-1170` |
| **Tab** while dragging | Swaps which handle is being dragged (outgoing or incoming) | `SwapHandles`, `TargetHandle` docs `:399-432` |
| Click or drag on the **last placed anchor** | "Bend Prev. Point": the handle of the previous anchor is re-dragged, so a smooth point becomes a cusp | `bend_from_previous_point` `:795-854`; hint `:2449` |
| Click within **5 px** of the first anchor (or any anchor in the layer) | Closes the path on it. A drag at that moment shapes the closing segment's handle | `close_path_on_point` `:856-878`; `SNAP_POINT_TOLERANCE = 5.` (`consts.rs:45`) |
| Click on another path's endpoint | The paths **join** (layers merge) | tests `ending_a_path_on_the_end_of_another_joins_the_two` `:3249` |
| Click within 5 px of a segment | Inserts an anchor on the segment (`adjusted_insert`) and closes onto it | `bend_from_previous_point` `:830-852` |
| Shift + first click | Appends the new subpath to the selected layer | `DragStart { append_to_selected: Shift }` |
| Press on an existing endpoint | Continues that path (`extend_existing_path` `:1479`). From an anchor with exactly one segment, the new handle starts colinear | tests `:3750`, `:3783` |
| Backspace / Delete | `RemovePreviousHandle` | `input_mappings.rs:284-285` |
| Enter / Esc / right-click | Enter ends the path. Esc or right-click mid-drag cancels **only the current segment**; a lone first anchor leaves no layer | tests `:2851`, `:3574`, `:3596` |
| Ctrl+Z while drawing | Rewinds one segment and **keeps drawing** from the previous anchor. Undo is refused while a segment is mid-placement | tests `:2896-3011` |
| G / R / S while dragging | Grab, rotate or scale the handle (Blender style) | `PenToolMessage::GRS` |

Details worth copying:

- The drag threshold is `DRAG_THRESHOLD = 1.` px (`consts.rs:47`). Below it, the press counts as a click.
- A modifier key that is still held from the undo shortcut is ignored until it is released (`suppress_lock_angle`, `suppress_snap_angle` `:472-476`).
- Each segment and the closing click are **separate history steps** (test `:2896`).
- A new segment's G1 flag is set only if the handles are *almost* colinear (`is_almost_colinear`, `:948-952`, `:968-973`). The data stays honest because no colinearity is forced when the geometry has none.

### 1.2 Penpot (MPL-2.0)

The path editor has two modes, **draw (P)** and **move (M)** (P: `frontend/src/app/main/data/workspace/path/shortcuts.cljs:45-58`).

- **Shift** snaps to **15°** (`common/src/app/common/types/path/helpers.cljc:74-86`, `closest-angle` = `round angle 15`).
- Dragging a handle mirrors the opposite one **unless Alt** is held (`drawing.cljs:159`: `match-opposite? (not alt?)`).
- In draw mode, clicking a node:
  - Alt+click deletes it.
  - Mod+click toggles curve or corner, and Mod+drag reshapes it.
  - Mod+Alt+click deletes the node with its segments.
  - Clicking the last point resets its handle.
  - Clicking any other node closes the path onto it (`on-draw-node-pointer-down` `drawing.cljs:586-630`).
- Clicking a segment in draw mode:
  - Plain click inserts a node within **16 screen px** (`draw-insert-threshold` `:74-76`).
  - Alt+click removes the segment.
  - Mod+drag **bends the segment** (`:632-676`).
- The drag threshold is `5 / zoom` (`streams.cljs:22,28-30`).
- Node-merge snapping uses **10 screen px** and builds a grid index once per gesture (`streams.cljs:89-169`).
- Pixel snapping steps by 0.5 when zoom > 3 and by 1 otherwise (`streams.cljs:24-47`).

### 1.3 Inkscape (GPL, ideas only)

The pen has five modes (I: `src/ui/tools/pen-tool.cpp:136-140`): `0` regular Bézier, `1` **Spiro**, `2` **BSpline**, `3` polyline only, `4` paraxial polyline. Spiro and BSpline hide the handles and generate curves from the anchors through a live path effect (`:803-836`).

- **Ctrl** snaps the angle (`mod_freehand_angle_snapping`, `:190,219`).
- **Shift** while dragging moves "this handle only", which breaks symmetry (`:1731-1732`).
- **Alt** moves the previous node (`:1385`).
- Shift+L and Shift+U turn the last segment into a line or a curve (`_lastpointToLine/_lastpointToCurve`, `:988-993`).
- Arrow keys nudge the last point (`:1000-1080`).
- Enter or Shift+Enter finishes.
- The status bar shows the live **angle and distance** (`_setAngleDistanceStatusMessage` `:1168`).

### 1.4 How they differ

| Behaviour | Graphite | Penpot | Inkscape |
|---|---|---|---|
| Break symmetry | Alt (length) / C (direction) | Alt | Shift |
| Angle snap | Shift, using the document step (15°) | Shift, 15° | Ctrl, `rotationsnapsperpi` |
| Lock angle, change length | Ctrl | none | none |
| Reposition anchor mid-drag | Space | none | none (Alt moves the previous node) |
| Smooth-curve modes | none (separate Spline tool) | none | Spiro, BSpline |
| Insert while drawing | Click on segment (5 px) | Click on segment (16 px) | none |

**INFERENCE:** Graphite's set is the richest and it is the closest to Illustrator and Figma muscle memory. Our modifiers should be Shift=15°, Alt=break symmetry, Space=move anchor, Ctrl/Cmd=lock angle, Tab=swap handle. Graphite's C toggle is optional.

---

## 2. Point/handle model and stable ids

**Graphite storage.** Points (`PointId`) and segments (`SegmentId`) are both UUIDs (`PointId::generate()` → `generate_uuid()`, G: `node-graph/libraries/vector-types/src/vector/vector_attributes.rs:28-30`).

- Handles belong to **segments**, not to points: `primary` is at the start and `end` is at the end, stored relative to their anchor.
- Smoothness is a **set of colinear handle pairs** `add_g1_continuous: HashSet<[HandleId;2]>`.
- Edits are an append-only, serialisable diff, `VectorModificationType`: `InsertSegment{id,points,handles}`, `InsertPoint`, `RemoveSegment`, `RemovePoint`, `SetG1Continuous`, `SetHandles`, `SetHandlePosition`, `SetEndpoint`, `SetPathBreak`, `ApplyPointDelta` (`vector_modification.rs:526-622`).
- Removing a point remaps the segment endpoints (`PointModification::apply` `:30`).

The Graphite model has **no "symmetric" or "auto" point type**. Equidistance applies only while the user drags.

**Penpot storage.** Content is an SVG-style command vector (`:move-to`, `:line-to`, `:curve-to` with `c1`/`c2`), and nodes are addressed by **index or position** (e.g. `on-draw-node-pointer-down [index position …]`). **INFERENCE:** this has no stable ids, which is why so many Penpot bugs are about "node splitting" and "stroke caps misplaced when adding a node" (issues/PRs #11553, #9987/#9989). Our `{id, x, y, in, out}` points model is better.

**Inkscape node types** (I: `src/ui/tool/node.cpp`). Dragging one handle has these effects:

| Type | Effect on the other handle | Code |
|---|---|---|
| Cusp | None | `node.cpp:264-280` |
| Smooth | Rotated colinear, **keeping its own length** (`other->setDirection`) | `:270-274` |
| Symmetric | Mirrored, same length (`setRelativePos(-delta)`) | `:275-277` |
| Auto | Becomes **smooth** as soon as the user drags a handle | `:267-269` |

The auto handles are computed by `_updateAutoHandles` (`:951-981`):

- The direction is `unit((len_prev/len_next)*vec_next - vec_prev)`.
- Each handle's length is **1/3 of the distance to that neighbour**.
- Auto handles are recomputed whenever a neighbour moves (`:915-921`).

The other conversion rules:

- Retracting one handle onto the anchor downgrades auto or symmetric to smooth. Retracting both makes the node a cusp (`:210-227`).
- A smooth node next to a straight segment constrains its handle to that line (`:245-262`).

Auto-smooth in the other editors:

- **Penpot** (`segment.cljc:385-418` `smooth-tangent`) uses the tangent `unit(u_next - u_prev)` (unit vectors) and a length of `min(d_prev, d_next)/3`.
- **Graphite** (`shape_editor.rs:1021-1120`) uses a handle perpendicular to the average segment angle, with the length set by `HANDLE_LENGTH_FACTOR = 0.5` × projection (`consts.rs:114`).

**Recommendation (INFERENCE):**

- Store `mode: 'corner' | 'smooth' | 'symmetric' | 'auto'` on each point, next to the existing `in`/`out` handles and the stable `id`. That gives Inkscape's semantics with our ids.
- Treat `auto` as derived: recompute it on neighbour moves and degrade it to `smooth` on a manual handle drag.
- Store handles relative to the anchor, so moving an anchor carries its handles with it for free. Graphite and Inkscape both do this.
- Generate new ids only for new points. A split keeps both original ids, and a delete never renumbers anything.

---

## 3. Point editing operations

**Path-tool bindings (Graphite, `input_mappings.rs:221-273`, hints `path_tool.rs:3579-3780`):**

- Selection and dragging:
  - Click selects a point or segment, and Shift extends the selection.
  - A drag on empty space draws a box selection: Ctrl turns it into a lasso, Shift adds and Alt subtracts.
  - **Ctrl+click on a segment inserts a point**, and Ctrl+drag *molds* the segment.
  - Dragging a point or handle uses the pen's modifier set (Shift 15°, Ctrl lock angle, Alt equidistant, Space drag anchor, Tab swap).
- Converting points:
  - Double-click flips smooth and sharp.
  - Alt+click converts to sharp and Alt+drag converts to smooth.
- Deleting and breaking:
  - Delete *dissolves* a point.
  - Ctrl+Delete deletes it without dissolving.
  - Shift+Delete breaks the path at the point.
- Other commands:
  - Ctrl+J closes the path.
  - Shift+= and Shift+- grow and shrink the selection along the topology.
  - G/R/S grab, rotate or scale the selection, and pressing G twice slides it.
  - Arrow keys nudge, and Shift×10 nudges further.

**Add a point on a segment (shape-preserving).** In Graphite `ClosestSegment::adjusted_insert` (`shape_editor.rs:264-320`):

1. Split with `bezier.subsegment(0..t)` and `(t..1)` (de Casteljau).
2. Insert a new `PointId` and two new `SegmentId`s, then remove the old segment.
3. Mark the two inner handles **colinear** when the original was a cubic.
4. Re-apply the outer colinear pairs.

The nearest-`t` comes from `closest_segment` within `SEGMENT_INSERTION_DISTANCE = 5.` px (`consts.rs:111`). In bezier-js, `project(point)` does a coarse look-up table search followed by fine stepping (`src/bezier.js:274-303`), and `split(t)` does the cut (`:435`).

**INFERENCE:** a Newton refinement on top of the look-up table gives sub-pixel `t` cheaply. kurbo's `ParamCurveNearest` solves it analytically if we port it.

**Delete a point while keeping the shape.**

- **Graphite** dissolves the anchor and joins its neighbours with **their existing outer handles** (`dissolve_anchor` + reconnect, `shape_editor.rs:1417-1560`). The result is cheap, but the shape changes visibly.
- **Penpot does it properly** (`common/src/app/common/types/path/segment.cljc:665-752`):
  1. `restore-split-curve`. If the two neighbouring cubics are an untouched de Casteljau split, it recovers `t = |h2_left - split| / (|h2_left - split| + |h1_right - split|)`, scales the outer handles by `1/t` and `1/(1-t)`, re-splits and checks that the result matches. If it does, the original curve comes back **exactly**.
  2. Otherwise `approximate-chain` samples **8 points per segment** (`chain-samples-per-segment`), takes the inward end tangents, and either makes a line (when every sample is within 0.01 of the chord) or runs `fit/fit-cubic` (a least-squares Schneider single cubic with fixed tangents, `fit.cljc:26`).

  **Adopt both steps.**

**Join, merge, separate, close and reverse (Penpot `segment.cljc`):**

- `join-nodes` (J, `:897`) adds straight segments between the selected endpoints that are not already connected.
- `merge-nodes` (Ctrl+J, `:1260`) moves the selected nodes to a computed merge point and collapses them (`merge-coincident-nodes` `:1232` also closes the loops it creates).
- `separate-nodes` (K, `:1015`) splits a node into two open ends offset by `(8,8)`.
- `make-corner` (X) and `make-curve` (C) convert points.
- Closing in Graphite is `close_selected_path` (`shape_editor.rs:491`).
- **INFERENCE:** reversing is trivial with our model. Reverse the order of the points and swap `in` and `out` on each one, keeping the ids.

**Multi-select transform.** Graphite moves the selected anchors and handles together (`move_selected_points_and_segments` `shape_editor.rs:1248`). If only one handle of a colinear pair is selected, the opposite handle is rotated to stay colinear. G/R/S apply to the selection's bounding box. For snapping, Penpot builds `snap/create-ranges` over the *unselected* points once per gesture and scales the snap distance by `1/zoom` (`streams.cljs:140-169`).

---

## 4. Freehand / pencil

### 4.1 What each project does

| Project | Live input | Output | Editable Bézier? |
|---|---|---|---|
| **Graphite** freehand | One `InsertPoint` plus a **straight** segment per pointer move (`freehand_tool.rs:406-440`) | Polyline | Technically yes, but with hundreds of points and no fit |
| **Penpot** curve | Raw points | On release: `simplify-js` with tolerance 0.3, then `smooth-points->content` (Schneider `fit-curve` with tolerance 1 board unit, splitting at corners >60°) (P: `frontend/.../drawing/curve.cljs:27-30,80-100`; `fit.cljc:172-215`) | **Yes, with few points** |
| **Inkscape** pencil | Live incremental fit: `_fitAndSplit` fits one cubic to the growing buffer, and when the fit fails it freezes that cubic and starts a new one with a **tangent constraint** for G1 (`pencil-tool.cpp:1053-1100`). Release runs a full `bezier_fit_cubic_r` (`:886-950`) | Cubics | Yes. Tolerance `0.02·(w2d·tol)²·e^(0.2·tol−2)`, i.e. **scaled by zoom** (`:905`). "BSpline" mode places handles at 1/3 positions (`:921-927`). Pressure goes to the PowerStroke live path effect (`addPowerStrokePencil` `:637-720`) |
| **tldraw** draw | Coalesced events (`useCanvasEvents.ts:275-291`), points stored with z=pressure; Shift switches between straight and free segments | perfect-freehand outline at render time (`getPath.ts:16-41`) | No |
| **Excalidraw** freedraw | One point and one pressure per `pointermove` (no coalesced events) (`App.tsx:9655-9685`) | perfect-freehand `getStroke` (`shape.ts:1314-1337`: thinning 0.6, smoothing 0.5, streamline 0.5, easeOutSine) | No |
| **perfect-freehand** | Input `[x,y,pressure]` | Outline **polygon**. Streamline is a lerp toward the input (`getStrokePoints.ts:40-46`). `simulatePressure` derives pressure from speed (`simulatePressure.ts`, `RATE_OF_PRESSURE_CHANGE = 0.275`) | No (it is a polygon) |

**Answer: Penpot's pipeline (and Inkscape's) produces clean, editable Béziers with few points.** perfect-freehand is for the *look* of a variable-width stroke, not for geometry.

### 4.2 Recommended pipeline (INFERENCE, assembled from the cited parts)

1. **Sampling.**
   - Call `setPointerCapture` on `pointerdown`.
   - On `pointermove`, iterate `e.getCoalescedEvents()`, but skip it on iOS as tldraw does (`useCanvasEvents.ts:277-284`, where it misbehaves outside https).
   - Store `{x, y, pressure, t}` in **document** space.
   - `pointerrawupdate` and `getPredictedEvents()` are only for the *preview* (lower latency). Never commit predicted points.
   - Drop samples less than 0.5 screen px apart (Penpot drops <0.01 (`fit.cljc:188-193`), Paper.js drops exact duplicates (`fit.ts:48-55`)).
2. **Pressure.**
   - Detect a real stylus the way tldraw does: a mouse reports a constant 0/0.5/1, while a pen reports `pointerType === 'pen'` and an in-between value (`Drawing.ts:210-233`).
   - Clamp pressure to [0,1]. Excalidraw strokes disappeared when pressure was above 1 (excalidraw#12875, PR #12876).
   - Without a stylus, either use constant width or use perfect-freehand's `simulatePressure`.
3. **Live preview.**
   - Draw the raw polyline, or a perfect-freehand outline with `streamline ≈ 0.5`, on an overlay canvas once per `requestAnimationFrame`.
   - Build the outline incrementally (Excalidraw PR #12621) and do not re-render the static scene (PR #12448).
   - Optionally do Inkscape-style incremental freezing so the preview already looks like the final curve.
4. **Shift for straight runs** (tldraw `segmentMode` `'free' | 'straight'`, `Drawing.ts:49,235,360-470`). Shift starts a straight segment from the last point, and the angle snaps to 24 steps (15°) (`snapAngle(currentAngle, 24)`, `:596`). The mode changes only after the pointer has moved past `dragDistanceSquared` in **screen** units (`:360-363`).
5. **On release, simplify and fit.**
   1. Run RDP with simplify-js (BSD-2, already vendored by Penpot as `path_impl_simplify.js`) at a tolerance of about `0.5 px / zoom`.
   2. Detect corners where the turn exceeds 60° (Penpot `corner-index?`) and fit each span separately. That keeps intentional sharp corners as cusps.
   3. Fit with a Schneider fit: Paper.js `fitCurves(points, closed, tolerance)` (MIT; default tolerance 2.5; at most 4 reparameterisations; handles closed paths by duplicating the endpoints, `fit.ts:41-87`) or `fit-curve` (MIT, `src/fit-curve.js:19`, note that `maxError` is *squared*).
   4. **Set the tolerance in screen px and divide by zoom**, as Inkscape does with `w2d().descrim()`. Penpot's fixed 1-unit tolerance gives too many nodes when the user is zoomed out and too few when zoomed in.
   5. Set `mode` to `smooth` on the interior joins of each fitted span (they share a tangent) and to `corner` at the detected corners.
6. **Closed shapes.**
   - Close the stroke if the end is within a threshold of the start **and** the length is greater than `4 × strokeWidth` (tldraw `getIsClosed` `Drawing.ts:163-194`).
   - Make the threshold zoom-aware: tldraw uses `6 + 2√(0.8·w) + 100/(1+(zoom/0.18)³)`.
   - Then fit with `closed = true` so the seam is smooth.
7. **Variable width (optional).**
   - Fit pressure separately, as a 1-D profile over the arc-length of the fitted path: one width per anchor, or a small width curve. Inkscape's PowerStroke does the same thing with width "knots".
   - Render it either by sampling the centreline and feeding perfect-freehand with `simulatePressure: false`, or with bezier-js `outline(d1,d2,d3,d4)` (`bezier.js:723`) for a vector outline.
   - The geometry stays an ordinary editable path.

---

## 5. Rendering the in-progress path so it feels instant

- **Draw on an overlay, not into the document.** Graphite draws everything through `OverlaysMessage::Draw` → `overlay_context` in viewport pixels:
  - handle lines to the previous out-handle and the current in-handle (`pen_tool.rs:1862-1868`);
  - a **dashed line** (4/4) from the last anchor to the cursor while Shift or Ctrl constrain the angle (`:1870-1878`);
  - no handle drawn when it lies within `HIDE_HANDLE_DISTANCE = 3` px of its anchor (`:1811`, `consts.rs:110`).
- **Preview segment.** The segment from the last anchor to the cursor is drawn as a real cubic using the last out-handle and a mirrored in-handle, so the user sees the final curve before releasing (`TargetHandle::PreviewInHandle` docs `:412-416`). While the angle is snapped, the cursor anchor snaps too, so the preview matches what the commit will produce. Graphite's tests check "where the press was shown is where the anchor lands" (`:3129`).
- **Overlay modes.** Graphite defaults to `FrontierHandles`, which shows only the handles next to the working end, and offers `AllHandles` as an option (`pen_tool.rs:45,124-127`). The default keeps busy paths readable.
- **Constant screen size.** Handle squares and circles (`MANIPULATOR_GROUP_MARKER_SIZE = 6` px) and line widths are in screen px. Every hit tolerance is in screen px: Graphite uses 5, Penpot uses 16 for inserting and 10 for merging, and both divide by zoom.
- **INFERENCE:**
  - Coalesce redraws into one `requestAnimationFrame`.
  - Keep the committed path as a cached `Path2D` and redraw only the overlay layer.
  - Show the angle and length readout next to the cursor, as Inkscape does in its status message.
  - Change the cursor to a "close" glyph when the pointer is over the first anchor, and to a "join" glyph over an endpoint.

---

## 6. What to adopt (ranked)

1. **Point model:** stable UUID per point, handles relative to the anchor, and `mode` set to corner, smooth, symmetric or auto. *Graphite `vector_attributes.rs` ids + Inkscape `node.cpp` semantics.*
2. **Pen gestures:** click for sharp, drag for smooth, Alt to break, Shift for 15°, Ctrl to lock angle, Space to move the anchor, Tab to swap, Enter to finish, Esc to cancel only the segment. *Graphite `pen_tool.rs`, `input_mappings.rs:276-289`.*
3. **Close and join by proximity** (5 screen px) to the first anchor or another endpoint, with the closing drag shaping the handle. *Graphite `close_path_on_point`.*
4. **Per-segment undo while drawing**, which keeps the tool live. *Graphite tests `:2896-3011`.*
5. **Insert on segment by de Casteljau split** with the new handles marked colinear. *Graphite `adjusted_insert`; bezier-js `split`/`project` (MIT).*
6. **Delete that keeps the shape**: exact un-split first, then a Schneider single-cubic fit with fixed end tangents. *Penpot `restore-split-curve` + `fit-cubic` (MPL).*
7. **Pencil pipeline**: coalesced events, then RDP, then corner split (60°), then a Schneider fit with **zoom-scaled tolerance**. *Penpot `curve.cljs`, Inkscape `pencil-tool.cpp:905`, Paper.js `fit.ts` (MIT).*
8. **Auto-smooth handles** at 1/3 of the neighbour distance, perpendicular to the bisector. *Inkscape `_updateAutoHandles`; Penpot `smooth-tangent`.*
9. **Shift for straight runs inside freehand**, switching only after the drag distance. *tldraw `Drawing.ts` (ideas only).*
10. **Zoom-aware closed-stroke detection** with a minimum length. *tldraw `getIsClosed`.*
11. **Variable width as a separate profile** over a normal path, rendered with perfect-freehand or bezier-js `outline`. *perfect-freehand (MIT), Inkscape PowerStroke idea.*
12. **Overlay rendering**: frontier handles only, handles under 3 px hidden, dashed preview when constrained, constant screen-size markers. *Graphite overlays.*
13. **Point-editing shortcuts**: J join, Ctrl+J merge, K separate, X corner, C curve, double-click to flip smooth/sharp, box or lasso select, and grow/shrink selection. *Penpot `shortcuts.cljs`, Graphite path tool.*
14. **Snapping during point drags**: build the snap index once per gesture, exclude the selected points, and merge-snap nodes within 10 screen px. *Penpot `streams.cljs`.*
15. **Real-pressure detection and clamping** (constant 0.5 means a mouse; clamp to ≤1). *tldraw `Drawing.ts:210-233`; Excalidraw #12875.*

## 7. Pitfalls seen in issue trackers and code

- **The press position is not the anchor position.** Graphite #4741 ("pen tool can add point not on pointer location") and #4743 ("starts as if it has been dragged"), fixed by PR #4830, plus a large set of tests about "where it was shown is where it lands". *Lesson:* compute the snapped position once on press and reuse it, and do not let a pointermove that arrives before the press is handled turn the click into a drag.
- **Offsets when paths live in transformed layers or groups.** Graphite #4213 and the PR #4616 / #4823 test suites. *Lesson:* do all pen maths in layer-local space and convert only for hit-testing.
- **Colinear constraints that modify the wrong handle.** Graphite PR #3863. Graphite sets G1 only when the handles are *already* almost colinear.
- **Index-based node addressing breaks after inserts and deletes.** Penpot #11553 (node splitting), #9987 (stroke caps misplaced after adding a node), and #11112/#11174 (Delete removed the whole path). Stable ids avoid this whole class of bug.
- **Too many nodes from "stroke to path" or freehand without simplification.** Penpot #10002 / PR #10047. Graphite's freehand also commits a raw polyline.
- **Pressure out of range** (Excalidraw #12875), **hairline artefacts** at high zoom (#12268), and **one-point strokes** (#11972, #4007). Render a dot for a single-point stroke and do not allow it to be resized.
- **Coalesced events on iOS** behave differently on http (tldraw comment `useCanvasEvents.ts:277-280`). perfect-freehand #83 ("Skipping input points") is the same symptom when coalesced events are not used.
- **Sharp consecutive corners** come out mangled by perfect-freehand's smoothing (perfect-freehand #112). One more reason to keep the geometry as fitted Béziers with corner detection, and to use perfect-freehand only for the look.
- **A modifier still held from a shortcut** (Ctrl from Ctrl+Z) unexpectedly constrains the next move. Graphite handles this with `suppress_lock_angle`.

## Licence notes

| Project | Licence | Status for us |
|---|---|---|
| Graphite | MIT OR Apache-2.0 (G: `Cargo.toml:78`; `LICENSE-MIT`, `LICENSE-APACHE`) | Reusable |
| Penpot | MPL-2.0 (P: `LICENSE`) | File-level copyleft: reusable, but modified files stay MPL |
| simplify-js | BSD-2 (header of P: `frontend/src/app/util/path/path_impl_simplify.js`) | Reusable |
| perfect-freehand | MIT (`LICENSE`, © 2021 Stephen Ruiz Ltd) | Reusable |
| fit-curve | MIT (`package.json`, © 2014 Volker Poplawski) | Reusable |
| Paper.js | MIT (`LICENSE.txt`; `src/values/fit.ts` header) | Reusable |
| bezier-js | MIT (`LICENSE.md`) | Reusable |
| kurbo | MIT/Apache-2.0 | Reusable |
| Excalidraw | MIT | Reusable |
| tldraw | Proprietary "tldraw license" (`LICENSE.md`, production use needs a licence key) | **Ideas only** |
| Inkscape | GPL | **Ideas only** |
