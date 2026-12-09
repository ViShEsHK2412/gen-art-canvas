# X: The canvas (viewport): audit, research and redesign plan

Why this note exists: the canvas is the part of the app you look at most, and it feels weak. This note checks what the canvas does today, looks at how the best tools build theirs, and gives one plan. The plan fits [16](../16-drawing-tools-and-phases.md) (§2.3 three-layer display, §2.4 input, §3.7 hand and zoom, rules S1–S12), [15](../15-how-everything-connects.md) §5 (views) and [M](M-select-transform-snap.md) §5 (overlays). It follows the design system: dark, monochrome, Inter only, square corners, Lucide icons.

The rule for this note: for each topic, pick **one** option, and reuse mature work that has been in real use for years before building anything. The picks are in §5.

---

## 1. Audit: what the canvas is today

**What exists.** `src/features/viewport/sketch-viewport.tsx` is a Pixi v8 compositor:
- Each layer's worker sends `ImageBitmap` frames, which become one `Sprite` per layer (`:248-273`).
- The board is clipped to one fixed artboard by a `Graphics` mask (`:153`, `:180`), with a 1 px `line.subtle` outline (`:154`).
- The artboard is fitted to the panel with 48 px padding (`PAD`, `:72`, `:147`).
- Rendering happens on demand, at most once per display frame (`:183-189`).
- An HTML label reads "Artboard 1080 × 1080" (`:313-321`) and a zoom badge shows the fit percentage (`:338`).
- SVG transform handles move, scale and rotate the selected layer (`:389-484`).
- The artboard size is a toolbar `Select` with six presets (`src/app/app.tsx:40-46`, `:383-393`).

I checked it live at `localhost:5173` (window DPR 1.25): a 1080² artboard at 36%, black art on the `#070707` ground.

### Weaknesses, most important first

| # | Weakness | Where |
|---|---|---|
| W1 | **No pan or zoom at all.** The zoom is always "fit" (`Math.min(MAX_ZOOM, (W-2·PAD)/AW, …)`), so you can never see 100% or inspect detail. `MAX_ZOOM = 8` only limits the fit. The zoom badge looks like a control but is a passive `Badge`. | `sketch-viewport.tsx:147`, `:73`, `:338` |
| W2 | **The preview is never sharp above 1×.** Preview workers always run at density 1 (spares only exist for density 1, and p5 reads DPR when it loads). On a 1.25 or 2 DPR screen, 100% is already soft, and any future zoom is a blurry stretch. Nothing redraws sharp after zooming, which breaks S3. | `spares.ts:8`, `host.ts:43`, `sketch.worker.ts:716` (clamps density to at least 1, so a Draft quality is impossible too) |
| W3 | **Moiré and shimmer when shrunk.** Sprites use linear filtering with no mipmaps (`scaleMode = 'linear'`). At 36%, fine dot or line patterns (typical generative art) alias and crawl during playback. At high zoom there is no nearest-neighbour "pixel inspect" option. | `:138`, `:257` |
| W4 | **The artboard cannot be told apart from the ground.** Transparent areas show `canvas.ground`, so transparent and black look the same. There is no checkerboard and no artboard fill. The only edge is a 1 px `line.subtle` line, and the background colour is read once at init (`cssVar`). | `:154`, `:165` |
| W5 | **The selection box sits on top of the artboard edge.** A full-bleed layer's white selection box covers the artboard outline exactly (seen live). The rotate stem (24 px above the top edge) runs into the "Artboard 1080 × 1080" label. | `:313-321`, `:399-403` |
| W6 | **Overlays are not pixel-sharp and are the wrong size.** Handle and box coordinates are fractional and never snapped to device pixels, which breaks S8 (blurry at DPR 1.25). Corners are 7 px, against S7's 8 px. | `:396-403`, `:475` |
| W7 | **Every drag goes through React.** `TransformHandles` computes from React `layout` state. Each `pointermove` calls `onTransform`, which dispatches to the document, which re-renders the app. `relayout` also calls `setLayout` on every ResizeObserver tick. The pan and zoom planned on top of this would be janky (S2). | `:156`, `:432-439`, `app.tsx:424` |
| W8 | **A DPR change is ignored.** `resolution` is fixed when the app starts. Moving the window to another monitor, or browser zoom, leaves a soft or oversized backbuffer. | `:166` |
| W9 | **Anything outside the artboard is hard-clipped.** A layer moved partly off the artboard is simply cut. There is no "show outside, dimmed" mode (Figma's Clip content, AE's pasteboard). | `:180` |
| W10 | **You can only select from the Layers panel.** Clicking artwork does nothing, and there is no hover outline. Only the already-selected layer gets a hit area. | `:467` |
| W11 | **Space is taken.** Space toggles play on keydown, so the hand tool from 16 §3.7 (Space+drag) cannot be added as is. | `app.tsx:277-279` |
| W12 | **The canvas jumps.** The error banner docks above the canvas, so the artboard re-fits and jumps whenever a problem appears or clears. This only matters once the zoom is user-set; with a user camera it should overlay instead. | `:306-310` |
| W13 | **Nothing generative lives on the canvas.** No seed or variation browser, no compare or snapshot, no present or fullscreen mode, no fps or render-ms HUD (only a status-bar line below 55 fps), no quality toggle, no safe areas, rulers, guides or grids. | — |
| W14 | **The artboard presets are thin and in the wrong place.** There is no 4:5 (1080×1350), A4 or custom size, and the size is chosen from the global toolbar rather than from the artboard itself. | `app.tsx:40-46` |

---

## 2. How the best tools do it

| Feature | Figma | Penpot | Graphite | After Effects | Cavalry | Others |
|---|---|---|---|---|---|---|
| Workspace | Infinite, many frames | Infinite, many boards | Infinite or artboards | One comp, pasteboard around it | One composition per tab; extra viewports | Rive: artboards on an infinite stage. p5 editor / OpenProcessing / Hydra: canvas only |
| Fit / 100% / selection | Shift+1 / Shift+0 / Shift+2 | Shift+1 / Shift+0 / Shift+2 | Ctrl+0 / Ctrl+1 / `.` | Shift+/ fit, `/` 100% | F fits (comp or selection) | Excalidraw: Shift+1 / Shift+2 |
| Zoom in/out | Shift+= / Shift+-, Ctrl+wheel, pinch | Ctrl+wheel, hold Z+click | Ctrl+= / Ctrl+-, Ctrl+wheel, Ctrl+MMB drag | `.` / `,`, wheel | Ctrl + / − doubles or halves | Excalidraw 10%–3000%, step 0.1 |
| Zoom range | about 1%–25 600% | — | 1e-7 to 1e10, 74 preset levels | 0.8%–6400% | typed | — |
| Pan | Space+drag, wheel, Shift+wheel horizontal | Space+drag | Space+drag, MMB, wheel | Hold Space = hand, **tap Space = preview** | — | — |
| Rulers and guides | Shift+R; drag guides from rulers | Ctrl+Shift+R; drag from ruler, drag back to delete | Alt+R; ruler 16 px thick | Ctrl+R, guides | Rulers and Guides, snapping to them | — |
| Grids | Layout grids (columns, rows), Ctrl+Shift+4 | Board grids | Alt+G grid | Grid, proportional grid, title/action safe | 2D Regular or **Swiss** grid (margins, gutter, subdivisions), **Pixel Grid** | Blender: an overlays popover with a toggle for each |
| Pixel grid / preview | Grid at ≥ 400% (Ctrl+'); Pixel preview 1×/2× | Pixel grid, snap to pixel | — | — | Pixel grid, pixel snapping | — |
| Transparency | Checkerboard | Checkerboard | — | Transparency grid toggle | "Use Checkerboard" | — |
| Quality | — | — | — | Resolution Full/Half/Third/Quarter/Auto; Region of interest | Viewport Quality: Full / No AA / No shaders or filters | TouchDesigner: Perform mode |
| Compare | — | — | — | **Snapshot** (Shift+F5 take, F5 show) | Save / remove snapshots | — |
| HUD | — | — | — | Render time in Info | **Show FPS in playback** | stats.js in many sketches |
| Overlays toggle | Ctrl+\ hides UI | — | Alt+O all overlays | — | Show Drawables: Always / except playback / never | Blender per-overlay toggles; Hydra Ctrl+Shift+H hides code |
| Present | Presentation view | View mode | — | Full-screen preview | — | p5 editor `/full/`, OpenProcessing fullscreen, TouchDesigner Perform mode |

Sources:
- Figma zoom and view options: https://help.figma.com/hc/en-us/articles/360041065034. Its pixel grid appears at 400% and above.
- Penpot workspace basics: https://help.penpot.app/user-guide/designing/workspace-basics/
- Graphite constants and bindings, read from source (MIT/Apache):
  - `editor/src/consts.rs`: `VIEWPORT_ZOOM_WHEEL_RATE = 3/600`, `VIEWPORT_ZOOM_MOUSE_RATE = 1/400`, `VIEWPORT_ZOOM_TO_FIT_PADDING_SCALE_FACTOR = 0.95`, 74 zoom levels.
  - `editor/src/messages/input_mapper/input_mappings.rs`.
  - `frontend/src/components/widgets/inputs/RulerInput.svelte`: `RULER_THICKNESS = 16`, major/minor/micro marks 16/6/3 px, 5 minor divisions.
- Excalidraw `packages/common/src/constants.ts` (MIT): `MIN_ZOOM 0.1`, `MAX_ZOOM 30`, `ZOOM_STEP 0.1`.
- Cavalry viewport: https://cavalry.studio/docs/user-interface/menus/window-menu/viewport/
- After Effects views, resolution, region of interest and transparency grid: https://helpx.adobe.com/after-effects/using/modifying-using-views.html
- Blender overlays: https://docs.blender.org/manual/en/latest/editors/3dview/display/overlays.html
- TouchDesigner Perform mode: https://docs.derivative.ca/Perform_Mode
- fxhash variety collections, such as Bremer's 256-output "Explore Variety": https://visualcinnamon.com/art/twistings-explore

**What the comparison says:**
- Motion tools (AE, Cavalry) keep **one composition** and spend their canvas features on quality, safe areas, snapshots and fps.
- Design tools (Figma, Penpot) spend them on many frames, rulers, guides and grids.
- A generative-art tool needs the motion-tool core plus one design-tool idea: **several frames side by side, used for seeds and variations** rather than for separate designs.

---

## 3. Recommended canvas design

### 3.1 Layout: one artboard on an infinite workspace

- **One document, one artboard.** Export, the timeline, determinism and the whole export pipeline (`render-frames.ts`) already assume one artboard. Several artboards would multiply all of them, which is not worth it for a personal tool.
- **The workspace around the artboard is infinite and pannable,** as in AE's pasteboard. Art outside the artboard is not exported.
- **Variations are temporary frames** placed on the same workspace (§3.6). They are not extra documents.
- **The artboard itself:**
  - Drawn with its document background colour, or a checkerboard when the background is transparent: 8 screen-px squares, gray.2 and gray.3.
  - A 1 px `line.subtle` edge outside it, snapped to device pixels.
  - Its label goes on the **top-left, above the edge, outside it**: name, then W × H in tabular numbers. Clicking the label selects the artboard; the inspector then shows size presets, background and clip mode.
- **Fix W5:**
  - Drop the rotate stem. Rotate from 16 px zones just outside each corner, with a rotate cursor, as Figma and Penpot do.
  - Make the artboard edge grey and the selection white, and draw the selection 1 px *inside* when it is exactly the artboard's bounds, so both stay visible.
- **Size presets** (in the artboard inspector and the label menu; removed from the toolbar):
  - Match bottom layer
  - 1080×1080 (Square)
  - 1080×1350 (Portrait 4:5)
  - 1080×1920 (Story 9:16)
  - 1920×1080 (HD)
  - 3840×2160 (4K)
  - 2560×1440 (Wallpaper)
  - 2480×3508 (A4 at 300 dpi)
  - 3508×4961 (A3 at 300 dpi)
  - 1500×500 (Banner)
  - Custom (W and H fields, plus a swap-orientation button)
- **Clip mode** (Figma "clip content", AE pasteboard). It is a view setting and is not exported:
  - **Clip** (default) hides anything outside the artboard.
  - **Dim** shows it under a 70% `canvas.ground` scrim.

### 3.2 Camera: zoom and pan spec

The camera is one transform `{x, y, k}`. It lives in a ref or small store, **never in React state per frame**. It drives three things together:
- the Pixi board container's matrix;
- the overlay layer (screen space, M §5);
- the rulers.

The camera is view state:
- It is not in undo history, as in Figma.
- It is saved per project in localStorage.

| Input | Action | Numbers |
|---|---|---|
| Trackpad pinch (wheel with `ctrlKey`, pixel deltas) | Zoom around the cursor | `k *= 2^(-deltaY · 0.01)`, applied the same frame, no animation |
| Ctrl+mouse wheel (line deltas or \|deltaY\| ≥ 50) | Zoom around the cursor to the next preset level | 120 ms ease-out between levels |
| Wheel / two-finger scroll | Pan (Shift: horizontal) | 1:1 pixel deltas; line mode × 40 px |
| Space held + drag, middle-drag, H tool | Pan | No synthetic inertia: the OS supplies trackpad momentum, and Figma adds none on desktop |
| **Space tap** (released within 200 ms with no pointer movement) | Play / pause, as today | AE's rule: hold for the hand, tap for preview. Fixes W11 |
| Shift+1 | Fit artboard | 48 px padding, the current PAD |
| Shift+2 | Fit selection | 64 px padding; at most 800% |
| Shift+0 | 100%, centred on the viewport | — |
| Ctrl+= / Ctrl+- (also Shift+= / Shift+-) | Next or previous preset, around the viewport centre | `preventDefault` stops browser zoom |
| Z+click / Alt+Z+click | Zoom in or out at the point | — |
| Double-click the zoom badge | Fit | — |
| Zoom badge click | Opens the **View menu** (§3.4) | — |
| Range | **1% – 6400%** | Matches S3 |
| Preset levels | 1, 2, 3, 5, 6.25, 8.33, 12.5, 16.7, 25, 33.3, 50, 66.7, 100, 150, 200, 300, 400, 600, 800, 1200, 1600, 2400, 3200, 4800, 6400 % | — |
| Panel resize | Keeps the artboard point at the panel centre fixed | No re-fit after the first fit. Fixes W12 |

The banner (W12) becomes an overlay docked to the canvas's top edge, so it never moves the camera.

### 3.3 Display quality (ties to 16 §2.3 and S3)

- **While zooming:** stretch the existing bitmaps (instant).
- **150 ms after the last zoom step, while paused:** if `k × DPR > 1.25`, replay the layers at density `d = clamp(ceil(k × DPR), 1, 4)`. Cap it at **16 MP per layer** (for example a 1080² artboard tops out at d = 3.7, rounded down to 3), so memory and worker time stay bounded. Show the existing Refining badge while it runs.
  - This needs preview workers at density > 1, which the spares rule forbids (`spares.ts:8`). Use a cold worker for "crisp" replays only.
- **During playback,** density stays at 1 (or Draft).
- **Quality setting (AE Resolution, Cavalry Viewport Quality):**
  - **Draft** = density 0.5. This means lifting the `max(1, …)` clamp in `sketch.worker.ts:716`.
  - **Full** = 1 (default).
  - **Crisp** = as above, automatic when paused.
  - Exports are unaffected.
- **Minification:** turn on mipmaps (`autoGenerateMipmaps`) on layer textures when `k < 0.75` and paused. During playback, only when one layer's upload plus mipmap takes under 2 ms; otherwise linear. This fixes the moiré (W3).
- **Magnification:** at screen-px-per-art-px ≥ 4 (400%), switch to nearest-neighbour sampling, and show the pixel grid if it is on. This is Figma's 400% threshold.
- **DPR changes:** listen to `matchMedia('(resolution: Xdppx)')`. On change, `renderer.resize(w, h, newDpr)` and re-subscribe (W8).

### 3.4 Overlays and toggles: the View menu

One popover from the zoom badge, bottom right. It is modelled on Blender's overlays popover. Each row is a switch with its shortcut. The settings are saved per project.

| Overlay | Default | Key | Notes |
|---|---|---|---|
| All overlays | on | Alt+O | Graphite's key. Hides handles, guides, grids and HUD at once |
| Rulers | off | Shift+R | Figma's key |
| Guides | on (when any exist) | Shift+; | — |
| Layout grid | off | Shift+G | Columns and rows with margin and gutter (Cavalry's Swiss grid); rule of thirds; centre cross |
| Safe areas | off | — | Action safe 90% and title safe 80% (AE); a 4:5 crop and a 1:1 crop shown inside a 9:16 artboard |
| Pixel grid | on | Ctrl+' | Only at ≥ 400%. 1 device px, white at 10% |
| Checkerboard | on | — | Only visible where the background is transparent |
| Outside artboard | Clip | — | Clip / Dim |
| Canvas ground | Dark | — | Dark (gray.0) / Grey (18%) / Light (gray.12). For judging colour |
| HUD | off | Alt+H | §3.6 |
| Hover outline | on | — | A 1 px white outline on layer hover; click to select (W10) |

**Overlay rendering (M §5 and Graphite):**
- Overlays are drawn in a Pixi overlay container that is **not under the camera**.
- Every line point is rounded to `round(p × dpr)/dpr + 0.5/dpr`, with stroke width `1/dpr`.
- Handles are 8 px squares.
- SVG transform handles are replaced by this container, with DOM hit areas kept only for accessibility focus.

### 3.5 Rulers and guides

- **Rulers:** 20 px thick (Graphite uses 16; ours uses the 11 px micro type), along the top and left, on `surface.base`.
- **Units:** artboard pixels, with 0 at the artboard's top-left.
- **Tick spacing:** the smallest value in {1, 2, 5}×10ⁿ art-px such that major ticks are ≥ 80 screen px apart. 5 minor ticks per major, 2 micro below that, with 16/6/3 px marks as in Graphite.
- **On the ruler:** the cursor position is marked with a 1 px line, and the selection's extent is shaded with `overlay.hover`.
- **Guides:**
  - Made by dragging out of a ruler and removed by dragging back (Penpot).
  - Double-click a guide to type its position.
  - They snap to whole art pixels and feed snapping (16 §2.6).
  - Stored in the document per artboard (undoable), drawn with the existing `.guide` style.

### 3.6 Generative features

**Variations grid** (Shift+V, or a toolbar button):
- The workspace shows a **3×3** grid (2×2 and 4×4 also offered) of temporary frames around the real artboard. The centre is the current state.
- Two kinds of variation:
  - **Seeds:** each cell gets a new random seed.
  - **Mutate:** each unlocked param is jittered ±10% in a seeded way.
- Each cell renders the frame at the playhead through the **export renderer** (`render-frames.ts`), so a cell is exactly what export would give.
  - At most 2 workers at once, filled in progressively.
  - Each cell is rendered at its own on-screen size × DPR, which needs the Draft density change.
- Controls:
  - Click a cell to adopt it (one undo step).
  - Shift+click pins a cell.
  - R rerolls the unpinned cells.
  - Arrows and Enter work from the keyboard.
  - Esc closes the grid.
- Cells play only while the sum of the layers' per-frame times × cells stays under 16 ms. Otherwise they stay still.

**Compare (snapshots):**
- Shift+F5 takes a snapshot of the composite (AE's keys).
- Hold F5 to show it in place of the live picture.
- The menu's "Split" shows the snapshot and the live picture side by side with a draggable vertical wipe line (1 px white, 24 px hit area).
- Up to 8 snapshots are kept in memory with their seed and params, so a snapshot can be restored.

**Present mode:**
- F, or the toolbar's maximize icon: Fullscreen API on the viewport, artboard fitted, chosen canvas ground, every overlay hidden.
- The cursor hides after 2 s still. A minimal transport appears when the pointer moves.
- Space plays and pauses, R gives a new seed (as on OpenProcessing and fxhash), Esc exits.
- Ctrl+\ hides the panels without going fullscreen (Figma's key).

**HUD** (Alt+H), on the top left, micro type, tabular numbers:
- fps
- the slowest layer's ms per frame (from the existing pace data)
- composite ms
- quality / density
- the cursor position in art px
- the RGBA under the cursor, read with `readPixels` on a 1×1 area when the pointer moves

### 3.7 What goes in which phase

**Quick win, before or alongside chunk C of the [14](../14-catch-up-plan.md) catch-up plan.** It is all viewport-local and needs no document v2:
- d3-zoom camera and the shortcuts in §3.2, including the Space tap/hold split.
- Zoom badge → View menu, with Checkerboard, Canvas ground, Clip/Dim and HUD.
- DPR listener, mipmaps when shrunk, nearest-neighbour above 400%.
- The artboard label fix, presets in the artboard inspector, and the 4:5, A4 and Custom sizes.
- Present mode and Ctrl+\.
- Snapshot compare (Shift+F5 / F5).

**Phase 1 (Foundations):**
- The screen-space, pixel-snapped overlay container (replacing the SVG handles).
- The "crisp after 150 ms" replay at density > 1, and Draft density 0.5.
- The camera moves onto the three-layer display.

**Phase 2 (Select and basic shapes):**
- Hover outline and click-to-select on the canvas.
- Hand tool (H) and Zoom tool (Z), Shift+2 fit selection.
- Rulers, guides, pixel grid, layout grid and safe areas.
- These feed 16 §2.6 snapping, and Phase 2 is where 16 §3.7 already sits.

**Phase 4 (Modifiers):** the Variations grid with Seeds. **Phase 5 (Drivers):** Mutate, because jitter needs driven Params to land well.

**Not planned:**
- A minimap: with one artboard, Shift+1 does the job, and Figma has none.
- Multiple real artboards.
- Rotating the canvas (view tilt).
- Pan inertia.

---

## 4. Done when (rules V1–V12, in the style of 16 §1)

| # | Rule | Number | How we test it |
|---|---|---|---|
| V1 | Pan and zoom never drop frames | 60 fps (≤ 16.7 ms per frame) with 4 layers at 3840×2160, at DPR 2 | Chrome performance trace; no React commit during a gesture |
| V2 | Zoom keeps the point under the cursor fixed | ≤ 0.5 screen px drift over 20 wheel steps | Playwright: wheel at (x, y), then check `toWorld(x, y)` |
| V3 | Sharp after zooming | Crisp replay starts ≤ 150 ms after the last step and finishes ≤ 1 s for a 1080² p5 layer | Trace plus pixel diff against an export at the same density |
| V4 | Overlays are pin-sharp | Every overlay line sits on a device-pixel boundary at DPR 1, 1.25, 1.5 and 2 | Read back the overlay canvas: no 50% grey edge pixels |
| V5 | Handles are constant size | 8 px handles, 1 device-px lines from 1% to 6400% | Screenshot measurements at 5 zoom levels |
| V6 | No moiré when shrunk | A 1-px-line test pattern at 33% has flicker energy ≤ 10% of the linear-no-mip baseline | Frame-to-frame diff over a 2 s pan |
| V7 | A DPR change is handled | The backbuffer matches the new DPR within 1 frame | Emulated DPR switch in DevTools |
| V8 | Space tap and Space hold never conflict | A tap < 200 ms toggles play; a hold-drag pans and never toggles | Playwright key and mouse timing |
| V9 | Camera is view state | Zoom and pan never create undo entries; restored on reload | Unit test on the store |
| V10 | Variations are honest | Each cell is byte-identical to exporting that seed at that frame | Compare against `render-frames.ts` output |
| V11 | Variations stay responsive | First cell ≤ 300 ms, all 9 ≤ 3 s for a 1080² p5 sketch; editor input stays ≤ 50 ms | Trace |
| V12 | Present mode is clean | Zero UI pixels other than the artwork and ground; Esc restores the exact previous camera and panels | Screenshot diff |

Every chunk also gets the break-ui pass: a 1×1 artboard, a 16384×16384 artboard, 50 layers, a layer moved 100 000 px off the artboard, DPR 3, and a panel squeezed to 320×200.

---

## 5. Best pick per topic

The rule here: one pick per topic, and mature reused work over our own.

| Topic | Pick | Why it's best | Maturity evidence | Reuse type |
|---|---|---|---|---|
| Pan/zoom camera (wheel, pinch, drag, zoom-to-cursor, animated transitions) | **d3-zoom** | Not tied to any renderer: one `{x, y, k}` transform drives Pixi, the overlays and the rulers alike. It handles pinch-as-ctrl-wheel and touch. **It is already in the dependency tree** through `@xyflow/system`, and already drives our node graph, so both canvases feel the same. Plain-wheel pan is a small filter plus `translateBy`, as xyflow does it (MIT, port the pattern). | ISC; since May 2016 (10 years); about 60 M downloads a week; Mike Bostock / d3; a dependency of xyflow, which already runs in this app | Dependency (already installed) |
| Runner-up rejected: pixi-viewport | — | A good fit for Pixi (decelerate, clamp, snap, culling), but it owns the scene graph, its events are Pixi-only, and overlays, rulers and the HUD need the camera outside Pixi. It also adds a dependency where d3-zoom adds none. | MIT; since 2017; v7.1 for Pixi ≥ 8; about 174 k a week; essentially one maintainer | Not used |
| Gestures (handles, tools) | **Native Pointer Events plus our 16 §2.4 state machine** | @use-gesture is mature (MIT, 2021+, about 10 M a week), but its last release was March 2024, and 16 §2.4 already requires pointer capture, coalesced events and a per-tool state machine. A library would sit in the way. | — | Idea only (tldraw state machine, Excalidraw thresholds) |
| Rulers | **Port Graphite's `RulerInput.svelte` mark logic** to a Canvas 2D React component | It is short, proven in a shipping editor, and has the right mark hierarchy (16/6/3 px, 5 minor divisions). | Graphite: MIT/Apache-2.0, active since 2021 | Port code |
| Runner-up rejected: @scena/ruler, @scena/guides | — | Their style does not match our design system, and they are near-abandoned. | MIT, 2019; last publish mid-2023; about 1–2 k a week | Not used |
| Guides | **Penpot's interaction model** (drag from ruler, drag back to delete) on our own snapping (16 §2.6) | Guides must feed our snap engine; no library does that. | Penpot MPL-2.0, since 2020 | Idea only |
| Overlay sharpness | **Graphite's `snap_to_physical_pixel` rule** in a Pixi screen-space container | It is the one documented method that gives 1 device-px lines at any DPR. | Graphite source (M §5) | Port code (a few lines) |
| Minify quality | **Pixi's built-in mipmaps** (`autoGenerateMipmaps`) | Already in Pixi 8.23, and WebGL2 handles textures of any size. | PixiJS: MIT, since 2013 | Dependency (have it) |
| Checkerboard, pixel grid, layout grid | **Pixi `TilingSprite` and `Graphics`**, drawn in screen space | Built in; there is nothing to add. | PixiJS | Dependency (have it) |
| DPR changes | **The `matchMedia('(resolution: …dppx)')` change pattern** (documented on MDN) | The standard way to detect a DPR change. | Web platform | Idea only |
| Present mode | **The Fullscreen API** on the viewport element | Native; this is how the p5 editor and OpenProcessing do it. | Web platform | Idea only |
| Snapshot / compare | **After Effects' Snapshot** (Shift+F5 / F5) plus a split wipe | Familiar keys, and it costs only a few bitmaps. | AE, 20+ years | Idea only |
| Variations grid | **Our own export renderer (`render-frames.ts`)**, laid out like fxhash's variety grids | It guarantees preview = export (V10), and it is already proven in the app. No library exists for this. | In-app, tested | Our own code |
| HUD | **Our own pace data** (worker ms) | stats.js (MIT, since 2010) only measures the main thread. Our cost is in the workers. | — | Idea only (stats.js layout) |
| Minimap | **None** | One artboard; Shift+1 covers it, and Figma has no minimap either. | — | — |
