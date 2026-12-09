# AE: Phase 0 code map

This is a read-only map (2026-12-09) of where each Phase 0 build item (19 §4) lands in the current code. All paths are relative to the repo root.

## 1. Test harness

**What exists:**
- **package.json scripts:**
  - `dev` (vite, after `predev` → `node scripts/vendor.mjs`);
  - `build`;
  - `typecheck` (`tsc -p tsconfig.json`, TS 7.0.2);
  - `lint` (oxlint);
  - `check` = `check:ds && typecheck && lint`.
- **Not present:** no `test` script, and no vitest, @playwright/test, pixelmatch, fast-check or idb-keyval in the dependencies. There are no test files (Y §7).
- **`vite.config.ts` is the only config:**
  - `worker: { format: 'iife' }` and `server: { port: 5173, strictPort: true }`;
  - `define` sets `__P5_VERSION__`, `__P5_V1_VERSION__`, `__PIXI_VERSION__`, `__Q5_VERSION__` and `__LIBRARY_VERSIONS__`, read from node_modules.

**Where the new setup goes:**
- **vitest:** a `test` block in `vite.config.ts` (via `vitest/config` or a reference line), so the `define` and `@` alias apply.
- **Playwright:** a new root `playwright.config.ts` with `webServer: { command: 'npm run dev', port: 5173 }`. `predev` copies the vendored p5, q5, Pixi and add-on libraries into `public/vendor`, and the workers and HTML export need those files.
- **`tsconfig.json`:** it has `include: ["src", "vite.config.ts"]` and `types: ["vite/client"]`. The test folders and the vitest and Playwright types need adding.

**Exports and their entry points (each one gets a first test):**
- `src/features/export/encode.ts`:
  - `:6` `ExportFormat` = `mp4 | webm | gif | png | png-sequence | svg | html`, with `FORMATS` at `:9-17`;
  - `runExport(renderFrames, doc, settings, dest, signal, onProgress)` at `:106`:

    | Format | Lines | Note |
    |---|---|---|
    | PNG | `:126-133` | |
    | PNG sequence | `:135-148` | `dest.kind === 'folder'`; tests can use an OPFS handle |
    | GIF | `:150-163` | |
    | MP4 / WebM | `:165-203` | through mediabunny |

  - pure helpers: `sampleFrames` `:35`, `isAnimated` and `isVideo` `:29-31`, `checkSupport` `:43`;
  - `Destination {kind:'download'}` (`:54`, `:93-100`) uses an `<a download>`, which Playwright catches with `page.waitForEvent('download')`.
- `src/features/sketch-host/render-frames.ts:32` `renderFrames(opts)` starts fresh `SketchHost` workers and composes them on an `OffscreenCanvas`. The types are in `src/lib/render-types.ts:27-48`.
- `src/features/sketch-host/render-svg.ts:55` `renderSvg` records `Path2D` calls (`RECORD` in `sketch.worker.ts:719`) and throws on Pixi layers (`:58-59`).
- `src/features/export/html-page.ts:242` `buildHtmlPage(doc, artboard, title)` fetches `/vendor/...` (`:34`), so it needs the dev server.
- **Call sites in `export-dialog.tsx`:** HTML `:181-190`, SVG `:192`, everything else through `runExport` `:219`.

**Other good first unit tests:**
- `formatZoom` (`sketch-viewport.tsx:87`);
- `paceNote` (`status-bar.tsx:37`);
- `src/lib/params.ts`;
- `applyMask`, `outputMatrix` and `compose` (`src/lib/compose.ts:32,41,61`);
- the project round trip `toProjectFile` and `fromProjectFile` (`project-file.ts:57,98`);
- the document reducer (`document.ts`, the `'artboard'` action at `:148`, `:320`).

**Determinism test:** render the same seed and frame twice, plus once via seek, and compare pixel hashes. This needs `@vitest/browser` with Playwright, because of real Workers and OffscreenCanvas.

**Driving the app in Playwright:**
- The dev server runs at `http://localhost:5173`.
- There are no `data-testid` attributes, so use roles and labels:
  - `'Play (Space)'` and `'Pause (Space)'` (`app.tsx:380`);
  - the `'Artboard size'` Select (`:384`);
  - the Export button (`:368`), or Ctrl+Shift+E (`:265`);
  - the zoom Badge text (`sketch-viewport.tsx:338`);
  - the handles, `svg[role=application]` (`:456-466`).
- **State pages:** `?__page=states/<name>&__state=<id>&data=demo|worst&w=<px>` (`main.tsx:6-7`, `switcher.tsx:15-26`).
- **Startup state:** the app reads the autosave on start (`app.tsx:59-61`, `storage.ts:23`). Clear IndexedDB first, or use the starter document (`PRESETS[0]`, seed 4127, `app.tsx:51-53`).

## 2. Canvas: `src/features/viewport/sketch-viewport.tsx` (537 lines)

- **Renderer:** one Pixi `Application` on the main thread (`:160-172`):
  - `resolution: window.devicePixelRatio`, `autoDensity`, `autoStart: false`, `antialias: false`;
  - `useBackBuffer: true`, for the advanced blend modes imported at `:1`;
  - `preference: 'webgl'`;
  - rendering is on demand, at most once per frame (`requestRender` `:182-189`).
- **Layer bitmaps:** each worker posts an `ImageBitmap`, which becomes one `Sprite(Texture(ImageSource{resource: bitmap}))` per layer (`:248-273`). When the size is unchanged: `src.resource = bitmap; src.update(); old.close()` (`:266-271`).
- **Placement:** `fit()` builds a Matrix from `placement()` × zoom + offset (`:129-139`).
  - `:138` forces `scaleMode = 'linear'` on every fit. Nearest-neighbour above 400% goes here.
  - Mipmaps go on `ImageSource` (`autoGenerateMipmaps`) at `:257`, and after `src.update()` at `:269`. They apply to the viewport only.
- **Sizing:** `relayout()` (`:141-158`) always fits, with `zoom = min(MAX_ZOOM=8, (W-2·PAD)/AW, (H-2·PAD)/AH)` and `PAD = 48` (`:72-73`).
  - It redraws the mask (`:153`) and the outline (`:154`).
  - It calls `setLayout()`, a React state update on every ResizeObserver tick (`:156`, `:191-195`).
  - **Change:** the d3-zoom camera `{x,y,k}` replaces this. Keep it in a ref and apply it to a camera Container.
- **DPR:** fixed when the app starts (`:166`), with no `matchMedia` listener. The ResizeObserver only calls `renderer.resize(w,h)` (`:192`), and the plan needs `resize(w,h,newDpr)`.
- **Ground:** `cssVar('--color-canvas-ground')` is read once (`:165`; `cssVar` `:76-84`). The View menu's Ground setting would set `app.renderer.background.color`.
- **Clip, checkerboard and dim:** `board.mask = mask` (`:180`).
  - The checkerboard is a TilingSprite under `board`, masked to the artboard.
  - Dim is a scrim outside the artboard.
- **Overlay:** the SVG `TransformHandles` (`:389-484`) use React `layout` (`:392-397`). They need the camera transform instead.
- **Error banner:** a grid row (`:304-310`), so the canvas jumps. Make it an absolute overlay in `hostRef` (`:311`).
- **Artboard label:** `:312-322`, sitting above the top-left with `-translate-y-full`. It collides with the rotate stem.
- **Zoom badge:** a passive `<Badge>` (`:331-340`), next to the "Refining" badge. The View menu trigger goes here.
- **Empty, hidden and booting states:** `:342-374`.
- **Size presets today:** the toolbar Select.
  - `ARTBOARD_PRESETS` is at `app.tsx:40-47` (auto, 1080², 1920×1080, 1080×1920, 3840×2160, 800²); the Select is at `:383-394`.
  - The type is `Artboard = 'auto' | {width,height}` (`document.ts:66`), with the action at `:148` and `:320`.
  - It is saved and loaded at `project-file.ts:63,166-167`.
  - The inspector's empty state "Nothing selected" (`inspector.tsx:60-61`) is where the artboard section goes.
- **Keys:** one global `keydown` in `app.tsx:254-285` handles Ctrl+S, Ctrl+Shift+E, Ctrl+O and undo/redo.
  - Space is at `:278-281`: play/pause on keydown, with `!e.repeat`, skipping inputs, buttons and dialogs.
  - The new keys go here or in a viewport handler: Space tap/hold, Shift+0/1/2, Ctrl+=/−, F, R, Alt+H, Ctrl+\, F5/Shift+F5.
  - Ctrl+= needs `preventDefault`.
  - The handles have their own arrow keys (`:445-453`).
- **d3-zoom:** v3.0.1 is in node_modules only through `@xyflow/system`, so add `d3-zoom` and `d3-selection` to `dependencies`.
  - Its default wheel zooms (with ctrlKey×10). X §3.2 wants wheel to pan and Ctrl+wheel to zoom, which needs a custom `.filter` plus our own wheel-pan.
  - Space-hold-to-pan needs a `spaceHeld` ref in `.filter`.
  - Use `scaleExtent([0.01, 64])`.
  - d3-zoom is not in the oxlint `wrapped-libraries` list (`.oxlintrc.json:12`).
- **Density:** preview workers run at density 1 (`spares.ts:8`), and the worker clamps density to at least 1 (`sketch.worker.ts:716`). The sharp replay after zooming is Phase 1.

## 3. Present, focus, snapshot compare, HUD

- **Fullscreen:** none (no `requestFullscreen` anywhere).
  - The target is the viewport root div (`sketch-viewport.tsx:304`).
  - R for a new seed needs an `onReseed` prop: `randomSeed` is at `document.ts:91`, and the inspector's `onNewSeed` is wired at `app.tsx:443`.
- **Panels:** `src/app/use-layout.ts`:
  - `DEFAULT_SIZES {left:248,right:280,bottom:240}` (`:9`);
  - saved under localStorage `gen-art-canvas.layout.v1` (`:16`);
  - `toggle(k)` restores the last size (`:56-59`);
  - the fit logic is at `:62-83`.
- **Bottom panel closed by default:** `DEFAULT_SIZES.bottom = 0` (an existing saved layout overrides it).
- **Focus mode:** a new `focus` boolean that sets all three panels to 0 without overwriting `last`.
- **Toolbar toggles:** `app.tsx:396-398`. The grid uses `--left`, `--right` and `--bottom` (`:335`, `:365`, `:403`).
- **Timing data available now:**
  - `transport.fps` (`transport.ts:24`, `:156`; `app.tsx:180`);
  - per-layer `drawMs` (`snapshot.hosts.get(id).drawMs`, `app.tsx:327`);
  - the pace note (`status-bar.tsx:15-41`; `app.tsx:323-331`).
- **HUD:**
  - Composite time isn't measured yet; wrap `app.render()` (`:187`, `:157`, `:246`).
  - RGBA under the cursor is read back right after a forced render (`app.renderer.extract`); the drawing buffer isn't preserved.
- **WebGL context counter:** one context for the viewport, plus one per Pixi-runtime layer worker. Count these in `host-pool.ts` from `layer.runtime === 'pixi'`.
- **Snapshot:** capture with `app.renderer.extract.texture(board)`, or via `compose.ts`. Show it as a Sprite above `board` with a masked split.

## 4. Presets

- **Shape:** `Preset {id, name, runtime: 'p5'|'canvas'|'pixi', p5?, libraries?, description, code}` (`src/lib/presets.ts:13-24`).
  - A preset is a full code string.
  - Its settings come from `export const params = {...}`, parsed by `src/lib/params.ts`.
- **Setting kinds:** `number | boolean | color | select | text` (`params.ts:5-9`). **There is no palette kind.** A palette needs:
  - a new kind;
  - an inspector control (`inspector.tsx:164-179`);
  - a value type passed to the sketch.
- **`PRESETS` (`presets.ts:26-562`):**

  | id | Name | Line | Notes |
  |---|---|---|---|
  | `flow-field` | Flow field | 28 | p5 |
  | `orbits` | Orbits | 68 | |
  | `falling-bodies` | Falling bodies | 102 | matter |
  | `swinging-chains` | Swinging chains | 160 | planck |
  | `voronoi-drift` | Voronoi drift | 238 | d3-delaunay |
  | `colour-bands` | Colour bands | 300 | chroma |
  | `oklch-rings` | OKLCH rings | 342 | culori |
  | `pencil-study` | Pencil study | 383 | p5-brush; `base = floor(random(1e9))` |
  | `noise-grid` | Noise grid | 434 | |
  | `pixi-swarm` | Swarm (Pixi) | 472 | `Math.random` in setup |
  | `canvas-waves` | Waves (canvas) | 528 | |

  These are followed by `...GEO_PRESETS` (`:561`), `pastedPreset` (`:568`) and the `BLANK` set (`:577-640`).
- **`GEO_PRESETS` (`src/lib/geo-presets.ts`, all Canvas 2D with `geo`):**

  | id | Name | Line |
  |---|---|---|
  | `geo-stipple` | Stipple | 11 |
  | `geo-flow-lines` | Flow lines | 50 |
  | `geo-voronoi-cells` | Voronoi cells | 97 |
  | `geo-offset-rings` | Offset rings | 158 |
  | `geo-lsystem` | L-system plant | 211 |
  | `geo-subdivision` | Subdivided grid | 261 |
  | `geo-contours` | Contour map | 316 |
  | `geo-dashed-rings` | Dashed rings | 352 |
  | `geo-sketchy` | Sketchy shapes | 394 |
  | `geo-boids` | Boids | 446; module-level `flock` |
  | `geo-life` | Game of Life | 524 |

- **R and 17 decisions mapped to ids:**
  - **Merge:**
    - `flow-field` → `geo-flow-lines`;
    - `voronoi-drift` → `geo-voronoi-cells`;
    - `geo-sketchy` → `pencil-study`;
    - `colour-bands` + `canvas-waves` → a new Joy-division lines preset.
  - **Drop:** `orbits`, `geo-dashed-rings`, `oklch-rings`.
  - **Library examples shelf:** `falling-bodies`, `swinging-chains`, `pixi-swarm`.
  - **Keep:** `geo-flow-lines`, `geo-contours`, `geo-lsystem`, `geo-subdivision`, `geo-offset-rings`, `geo-life`, `geo-boids`, `geo-stipple`, `geo-voronoi-cells`, `pencil-study`.
  - **Replace later:** `noise-grid` (Phase 4, Breathing grid).
  - **New "Now" presets:** Attractor dust and Joy-division lines are new. Recursive grid is likely the `geo-subdivision` rewrite.
- **Seed and randomness:**
  - The worker replaces `Math.random` with mulberry32 seeded from `layer.seed` (`sketch.worker.ts:26-34`, `:712`). `geo` is seeded too (`:726`).
  - The clock is virtual (`:20-25`), and the RNG state is saved and restored per step (`:479`, `:818`).
  - Host-pool replays exactly from frame 0 when paused (`host-pool.ts:41-73`), and a seed change restarts the worker (`:48`).
  - **So the "unseeded" claims are out of date.** Write the seek-against-export repeat test first. Any remaining mismatch is likely module state that survives settings changes (Boids' `flock`).
- **Seed dice:** the inspector already has a seed field and a "New seed" button (`inspector.tsx:117-120`; `app.tsx:443`). The dice belongs in the preset picker or next to the palette.
- **Picker:** `src/components/layer-dialogs.tsx`.
  - Groups (`:15-21`) are drawn as text `List`/`ListRow` items inside Tabs (`:84`, `:98-108`).
  - There are no thumbnails, and no idb-keyval. The autosave storage is in `storage.ts:15-34`.
- **Palette data:** none yet. It will be new vendored JSON.

## 5. GIF

- **The flicker:** `encode.ts:150-163` runs `quantize(data, 256)` on **every frame** (`:156`) and writes each frame with its own palette (`:157`).
- **The fix (Y §5):**
  1. Quantise once, on a strided sample of frames.
  2. Run `applyPalette` on every frame.
  3. Write the palette only in the first frame.
- **Constraint:** frames stream in, so either buffer the RGBA frames or render twice.
- **Main-thread encoding:** `getImageData` (`:155`), and the video `CanvasSource` / `source.add` (`:180-187`). Moving it to a worker is Phase 1.
- **Frame rates:** GIF fps is 20 or 10 (`:20`). The dialog note "256 colours per frame" (`export-dialog.tsx:366`) needs new wording.

## 6. Bundle

- **Config:** no `build` options, no chunking setup and no visualizer.
- **Already lazy:** mediabunny (`encode.ts:23`), gifenc (`:151`), the state pages (`main.tsx:6`).
- **Static imports in `app.tsx`:**
  - `CodePanel` (`:10`) and `NodeCodePanel` (`:12`): CodeMirror, via `code-editor.tsx` and `completions.ts`;
  - `NodeEditor` (`:24`): xyflow, via `graph.tsx`;
  - `ExportDialog` (`:33`), always mounted (`:518-528`);
  - `Timeline` (`:18`), `renderFrames` and `renderSvg` (`:31-32`).
- **Pixi** is needed for the first paint. **Risk:** React plus Pixi core may not fit in 250 KB gzip.
- **Old build:** `dist/assets/index-*.js` is 1.66 MB raw; `src-*.js` is 764 KB (probably mediabunny).
- **Fonts:** `design-system/css/base.css:5-18` loads regular and italic (`swap`; 352 KB and 388 KB) from `design-system/fonts/`.
  - The italic is used by `.tok-str` (`components.css:905`), so browsers already fetch it on demand.
  - **What's left:** a `<link rel=preload>` for the regular weight.
- **Vite 8 uses Rolldown:** chunk grouping is `build.rolldownOptions.output.advancedChunks`. Check the exact name.

## 7. DESIGN.md and naming

- **§10 wrapped-libraries line** `:729`: "Base UI, CodeMirror, @xyflow/react and dockview" (already fixed).
- **`.oxlintrc.json:12`** still lists `tweakpane`, and the old `@base-ui-components/react`. Update both to `@base-ui/react`.
- **"Driver" wording to rename in Phase 5:**
  - **DESIGN.md:** `:352`, `:396`, `:483`, `:497-509` (§6.7), `:527`, `:645`, `:685` (glossary);
  - **design-system:**
    - `design-system/css/components.css:380-410` (`.driver`, `data-driver`);
    - `design-system/scripts/check.mjs:127`;
    - `design-system/showcase/index.html` (11 hits);
  - **src:**
    - `src/design-system/components/driver-mark.tsx`, `src/design-system/INDEX.md:8`;
    - `src/components/inspector.tsx:2,79-83,164-179,209-245`;
    - `src/design-system/components/section.tsx:32`;
    - `src/states/phase2-pages.tsx` (`DriverPage`), `src/states/index.tsx:6,21`.

## 8. State workflow pages

- **Registration:** in `src/states/index.tsx`, import the page and add `'states/<name>': () => <Page/>` to `PAGES` (`:12-30`).
- **Two patterns:**
  - generic: `WorkbenchPage({states:(data)=>WorkbenchState[], widths, height})` (`states/workbench.tsx:15`; example `status-bar-pages.tsx:10-25`);
  - bespoke: `states/sketch-viewport/page.tsx` with `fixtures.ts`, where `mockFrames(w,h)` fakes a `FrameSource`.
- **Key clash:** `switcher.tsx` handles Arrows and H (`:56-73`), which clashes with viewport keys. Make it skip events with `defaultPrevented`.
- **Lint:** `src/states/**` is excluded from lint (`.oxlintrc.json:5`).
- **Pages to add in Phase 0:**
  - viewport camera, View menu, HUD;
  - present and focus, snapshot compare;
  - artboard inspector, preset picker with thumbnails, palette field.
- **Extend the existing `states/sketch-viewport`** (it only passes 1080², one layer, `page.tsx:35`) with 1×1, 16384², 50 layers and an off-artboard layer.

## 9. Where the new UI mounts

- **Mount points:**
  - **View menu:** at the zoom badge, `sketch-viewport.tsx:331-340` (bottom right);
  - **HUD:** top left in `hostRef` (`:311`);
  - **error banner overlay:** top of `hostRef`;
  - **Present:** the viewport root, with a toolbar icon at `app.tsx:395-400`;
  - **artboard section:** `inspector.tsx:60-61`.
- **Available design-system components:**
  - Button/IconButton, Dialog (native);
  - Feedback: Badge, Status, Progress, Spinner, Message, EmptyState, Kbd;
  - Fields: Switch, ColorField, TextField;
  - List, NumberField, Panel, ParamSlider, Section/PropertyRow, Select (native), Splitter, Tabs, Toolbar.
- **Missing:** Menu, Popover and Tooltip, though DESIGN §6.15-6.17 specify them. Base UI isn't installed yet, so the View menu needs Base UI Popover and Menu wrapped in `src/design-system` first.

## Risks and unknowns

- **d3-zoom fit:** its defaults fight X §3.2 (wheel pans, Ctrl+wheel zooms in steps, Space tap vs hold). Keep d3 out of React state. `TransformHandles` still re-render through React on each move.
- **Camera per project:** projects have no stable id, only a name and a folder handle.
- **Pixi:**
  - mipmaps on an `ImageSource` updated every frame (check `autoGenerateMipmaps` and `updateMipmaps` in v8.23, and the upload cost);
  - readback for the HUD and snapshot after an on-demand render.
- **GIF memory:** one global palette needs all frames buffered, or a second pass.
- **Versions:** check vitest and `@vitest/browser` against Vite 8.4 and TS 7 (tsgo).
- **Test setup:** tests need the vendored libraries (`predev`), and WebGL in CI needs SwiftShader.
- **Bundle:** 250 KB gzip may not hold with Pixi on the main thread.
- **Determinism:** verify before rewriting Boids, Flow field and Swarm.
- **Keys:** F, R and Z collide with typing and the timeline's J/K/L. Reuse the `typing()` guard (`app.tsx:255`).

**Critical files:**
- `src/features/viewport/sketch-viewport.tsx`
- `src/app/app.tsx`
- `src/features/export/encode.ts`
- `src/lib/presets.ts`, `src/lib/geo-presets.ts`, `src/lib/params.ts`
- `src/components/layer-dialogs.tsx`
- `vite.config.ts`, `package.json`
- `src/app/use-layout.ts`, `src/states/index.tsx`
