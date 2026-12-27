# Phase 2 checklist: S-rules and the tool lists

Each row names the test that covers it. "By hand" rows are on the feel checklist signed at the phase gate.

## The S-rules

| Rule | What | Covered by |
|---|---|---|
| S1 | What you see is what is saved: drawn box and moved position equal the shown ones (0 px) | `e2e/shape-tools.spec.ts` "S1: the box a drag draws…", `e2e/phase-2/s-rules.spec.ts` "S1" |
| S2 | Drag among 2,000 shapes ≤ 8 ms a frame, 1-frame follow | `perf/select-drag.spec.ts` (over budget at 2.20: recorded as a gate breach) |
| S3 | Sharp ≤ 150 ms after zoom, with live shapes | `e2e/sharpness.spec.ts` |
| S4 | 3 px wobble = click; 6 px on touch | `e2e/select.spec.ts` "…a 3 px wobble selects without moving", `e2e/gestures.spec.ts`, `e2e/phase-2/s-rules.spec.ts` "S4 on touch", `src/features/input/gesture.test.ts` |
| S5 | Snap hysteresis and velocity gate | `src/features/tools/snap/session.test.ts` (catch 8 / hold 12 / ±1 px jitter / fast pointer), `e2e/select.spec.ts` "…holds under jitter" |
| S6 | Drag, held arrow, handle drag, align: one undo entry each; Esc rolls back | `e2e/select.spec.ts`, `e2e/gestures.spec.ts`, `e2e/arrange.spec.ts`, `e2e/phase-2/s-rules.spec.ts` "S6" |
| S7 | Handles 8 px, hit margin 4.5 px, at 5 zoom levels | `e2e/phase-2/s-rules.spec.ts` "S7" (25%–800%), `src/features/tools/select/handles.test.ts`, `e2e/camera.spec.ts` "handles stay 8 px…" |
| S8 | No 50 % grey edge pixels at DPR 1, 1.25, 1.5, 2 | `src/features/canvas/overlays/selection.browser.test.ts`, `src/features/canvas/overlay.browser.test.ts` (V4) |
| S9 | Shift/Alt/Ctrl mid-drag change the result in the same frame | `e2e/phase-2/s-rules.spec.ts` "S9", `e2e/select.spec.ts` "Alt pressed mid-drag…", `e2e/gestures.spec.ts`, `e2e/shape-tools.spec.ts`, `src/features/input/gesture.test.ts` |
| S10 | Coalesced pointer events used during drags | `e2e/phase-2/s-rules.spec.ts` "S10" (`window.__gac.pointerStats`) |
| S11 | Resizing a path keeps every point id | `e2e/phase-2/s-rules.spec.ts` "S11", `src/features/tools/select/transform.test.ts` |
| S12 | Booleans | Phase 6 |

## §3.1 Select

| Action | Covered by |
|---|---|
| Click selects the top object; a group as a whole | `e2e/select.spec.ts`, `src/features/tools/select/select.test.ts` |
| Shift+click adds and removes | `e2e/select.spec.ts` |
| Double-click goes into a group | `e2e/select.spec.ts` "groups: …" |
| Box left to right encloses, right to left touches | `e2e/select.spec.ts` "marquee: …", `select.test.ts` |
| Drag moves the selection | `e2e/select.spec.ts`, `src/features/tools/select/move.test.ts` |
| Alt+drag duplicates | `e2e/select.spec.ts`, `move.test.ts` |
| Shift locks to 0°, 45°, 90° | `move.test.ts`, `e2e/phase-2/s-rules.spec.ts` "S9" |
| Corner handle: Shift keeps proportions, Alt from the centre, flips past the edge | `e2e/select.spec.ts`, `transform.test.ts` |
| Side handle resizes one way | `transform.test.ts` "a stretch along its sides…" |
| Rotate outside a corner; Shift 15°, angle shown | `e2e/select.spec.ts`, `transform.test.ts` |
| Arrows nudge 1 / 10; one step per hold | `e2e/select.spec.ts`, `move.test.ts` |
| Esc cancels the drag or clears | `e2e/select.spec.ts`, `e2e/phase-2/s-rules.spec.ts` "S6" |
| Works on rotated and grouped objects | `transform.test.ts` "a turned frame…", `move.test.ts` "a group moves what it holds" |
| Handles thin out on tiny objects | `handles.test.ts` "thins out on tiny selections" |
| The cursor turns with the object | `e2e/select.spec.ts` "…the cursor turns over it" |

## §3.5 Rectangle, Ellipse, Polygon, Star

| Action | Covered by |
|---|---|
| Drag draws corner to corner | `e2e/shape-tools.spec.ts` "S1: …" |
| Shift regular, Alt from the centre | `e2e/shape-tools.spec.ts` "Shift mid-drag keeps a square; Alt draws out from the centre" |
| Space while dragging moves the shape | By hand |
| Click places a default shape | `e2e/shape-tools.spec.ts` "a click places a default 100 × 100 shape…" |
| Live settings as canvas handles | `e2e/shape-tools.spec.ts` "each dot sets its Param in one undo step", `e2e/primitives.spec.ts` |

## §3.7 Hand and zoom

| Action | Covered by |
|---|---|
| Space+drag pans; Ctrl+scroll zooms at the cursor | `e2e/canvas-keys.spec.ts`, `e2e/camera.spec.ts` |
| Shift+1 fits, Shift+2 fits the selection | `e2e/canvas-keys.spec.ts` "Shift+0, Shift+1 and Shift+2…" |
| Sharp 150 ms after zooming stops | `e2e/sharpness.spec.ts` |
| Pan and zoom at 60 fps | `perf/pan-zoom.spec.ts` |

## §3.9 Precision helpers

| Helper | Covered by |
|---|---|
| Snapping | `src/features/tools/snap/session.test.ts`, `e2e/select.spec.ts` |
| Typed numbers (`120+40`, `50%`) | `src/design-system/number.test.ts`, `src/design-system/components/number-inputs.browser.test.tsx` |
| Align, distribute, tidy | `e2e/arrange.spec.ts`, `src/features/tools/arrange/*.test.ts` |
| Distance labels while dragging | `e2e/select.spec.ts` "…shows the distances…", "Alt with a selection shows the distance…" |
