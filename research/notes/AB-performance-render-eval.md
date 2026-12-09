# AB. Performance: rendering and evaluation at scale

**Question.** How should the app stay fast when a document gets heavy: thousands of objects, 100,000 copies, deep modifier stacks, heavy effects, long animations and 4K export? This note picks **one method per topic**. Each pick names the plan phase that adopts it and the rule or number that goes with it.

**Read against:**
- the plan: 19 §1–3;
- the three-layer display: 16 §2.3;
- the canvas and crisp replay: X §3.3;
- the engine: Y §1 and 07 §2–4, §7.

**Code read:**
- `src/nodes/nodes.js` `runner()`, lines 478–603;
- `src/features/viewport/sketch-viewport.tsx`;
- `src/features/sketch-host/*`;
- `src/features/export/encode.ts`.

**Already in the plan, and kept:**
- version caching only;
- the three display layers;
- crisp replay 150 ms after zooming stops, capped at 16 MP;
- Draft quality at density 0.5;
- a HUD with fps and the slowest layer;
- copies drawn on the GPU (D3);
- one cached shader per feature set;
- a performance trace in every phase;
- "tiled settled art and flatbush only if measured slow".

What this note adds is the missing rules: demand, budgets, cancellation, memory caps, culling granularity, context limits and measurement.

---

## Best pick per topic

| # | Topic | Pick | Proven in | Phase |
|---|---|---|---|---|
| 1 | Lazy evaluation | **Pull from demanded sinks only.** Sinks are drawn objects in view, plus what they reference, open previews and the export job. Off-screen objects get geometry only, with no style, raster or effects. | Houdini display flag, TouchDesigner cook-on-view, our `runner()` | 1 (demand), 7 (eye/check) |
| 2 | Caching | **One version-keyed result per node, with no LRU on node results** (the cut stands). The one exception is a **byte-capped raster cache** for layer bitmaps and frames, with LRU by bytes. | preact/alien-signals versions; Excalidraw identity-keyed `WeakMap` canvas cache; AE RAM preview | 1 (node cache, raster cache), 5 (frame cache) |
| 3 | Time-slicing | **A latest-wins mailbox with generation ids,** plus cooperative checkpoints every 8 ms in long work, plus draft-then-refine | Excalidraw `throttleRAF`; tldraw debounced zoom; Observable stale-version drop | 1 |
| 4 | Level of detail | **Footprint LOD:** flattening tolerance follows zoom in power-of-two buckets. LOD never changes copy counts. Effects drop to Draft only while interacting. | Graphite `Footprint`; tldraw `getEfficientZoomLevel` and `steppedScreenScale`; Blender Simplify; AE Adaptive Resolution | 1 (tolerance), 4 (copies), 6 (effects) |
| 5 | Culling and spatial index | **One rbush per document, updated only when bounds change.** It serves both hit testing and settled-art culling. Cull whole objects and whole copy sets, never single copies. | tldraw 4.4–5.3 R-tree culling; Excalidraw `isElementInViewport` | 1–2 |
| 6 | GPU | **Pixi v8 on WebGL2:** instanced `Mesh` (attributes with `instance: true`), render groups for the camera, a shader warm-up at idle, and a budget of at most 4 WebGL contexts. **No WebGPU now.** | Godot MultiMesh; Unity GPU instancing; Figma's WebGL fallback; Godot 4.4 pipeline precompilation | 0 (contexts), 4 (instancing, warm-up) |
| 7 | Workers | **Fixed roles:** the main thread composites only; one **evaluator + settled-art** worker; one **export** worker, cold, encoding there too; one worker per sketch layer (as today). Transfer only `ImageBitmap` and typed arrays. | Figma's single-pipeline renderer; our sketch-host protocol | 1 (roles), 1 (export moves off main) |
| 8 | Playback and export | **Frame dropping against the document clock** by default, with "Play every frame" as an option. Scrubbing uses a **frame cache** inside the raster byte cap. Export uses **mediabunny in the export worker with `await add()`**, and at most 2 frames in flight. | Blender Sync modes; AE RAM preview; mediabunny backpressure docs | 5 (playback, cache), 1 (export worker) |
| 9 | Memory | **Budgets, not hopes:** raster cache 256 MB, undo 200 steps or 64 MB, images decoded to their shown size, every `ImageBitmap` closed. A leak test runs in CI. | Blender undo memory limit; tldraw image LOD; Excalidraw canvas-area cap | 1, 9 (images) |
| 10 | Measuring | **A budget table checked by Playwright + CDP traces** on fixed reference documents, with Long Animation Frames counted. Inside the app: the HUD, plus **per-node and per-object cook time** in the node graph and the layers panel. | Figma benchmarks on every commit; Houdini Performance Monitor; TouchDesigner cook time; AE Composition Profiler; tldraw `PerformanceManager` | 0 (harness, HUD), 7 (node timings) |

---

## Performance budgets

Measured on the user's machine at DPR 1.25, in Chromium. CI checks the CPU-side rows; GPU rows are checked by hand, because SwiftShader is not representative.

**Reference documents:**
- **S:** 50 objects.
- **M:** 1,000 objects, 20 with modifiers, 5 effects.
- **L:** 10,000 objects plus one Repeat of 100,000 copies, 3-deep modifier stacks and 10 effects.

| Interaction | Budget | Measured as | Doc |
|---|---|---|---|
| Main-thread work per frame during any drag, pan or zoom | **≤ 8 ms** (of 16.7) | rAF-to-rAF script time | L |
| Pointer to pixel for the dragged object (live layer) | **1 frame**; live-layer rebuild **≤ 4 ms** | `pointermove` timestamp → next present | L |
| Long Animation Frames over 50 ms during a 5 s interaction | **0** | LoAF observer | M (CI), L (local) |
| Frame time p95 during pan and zoom | **≤ 16.7 ms** | rAF deltas | L |
| Hit test (hover) | **≤ 1 ms** | `performance.measure` | L |
| Slider drag on a modifier: first visible update | **≤ 50 ms** (draft) | value change → new settled bitmap | M |
| Slider release: refined picture | **≤ 250 ms** | release → crisp bitmap | M |
| Crisp replay after zoom stops | starts at **150 ms**, done **≤ 400 ms** at 1080² × d3 | idle → swap | M |
| Playback | **60 fps** with 5,000 animated CPU copies (plan Phase 4); **60 fps** with 100,000 GPU copies driven by GPU controllers | dropped frames / s | L |
| Effect stack while interacting (Draft) | **≤ 8 ms** GPU per frame | `EXT_disjoint_timer_query` where present | M |
| Open project | **≤ 1 s** to first settled picture | open → first frame | M |
| Undo / redo | **≤ 100 ms** to settled picture | keypress → frame | M |
| PNG export 4K (3840 × 2160) | **≤ 3 s** | click → file | M |
| Video export 1080p60 | **≥ 1× real time** (60 frames rendered and encoded per second) | frames / s | M |
| Main-thread long tasks during export | **0 over 50 ms** | LoAF | M |
| JS heap after opening and closing M ten times | **≤ +10 %** against after the first open | CDP heap usage after GC | M |
| Raster cache (CPU + GPU bitmaps we own) | **≤ 256 MB** (setting 128 MB–1 GB) | our own byte counter | L |
| Live WebGL contexts | **≤ 4** | our own counter | any |

---

## 1. Lazy evaluation

**How the best tools do it:**
- **Houdini** cooks a node only when something downstream asks for it. That is the display or render flag, a viewer, or an export. Nodes away from the displayed chain do not cook ([Houdini cooking](https://www.sidefx.com/docs/houdini/network/flags.html)).
- **TouchDesigner** cooks an operator only when its output is viewed or requested by something that is viewed. That is the basis of its "only cook what's needed" performance advice ([Cook](https://docs.derivative.ca/Cook)).
- **Blender's depsgraph** evaluates only what the visible view layer needs. Hidden collections excluded from the view layer are skipped, and it works on evaluated copies, leaving the originals untouched ([depsgraph docs](https://docs.blender.org/api/current/bpy.types.Depsgraph.html)).
- **Rive's runtime** walks only components marked dirty (`ComponentDirt`) in dependency order on `advance()`.
- **Our `runner()`** already pulls only the Output, the Viewer and nodes with preview on (`nodes.js:586-599`).

**Options:**
- push everything every frame;
- pull from sinks (Houdini, TouchDesigner, ours);
- signals with automatic tracking (rejected in Y §1).

**Pick: pull from a demand set, computed once per frame in the evaluator.**
- **Demand** is the union of:
  - every object that is *drawn* (eye on) and whose last known bounds intersect the viewport expanded by 25%;
  - everything those objects reference, transitively (Phase 7);
  - every open node preview;
  - the export job, which overrides everything and demands every drawn object.
- **Two levels of work.** An object outside the view is **not dropped**, because an animated object can move into view. Its *geometry stage* still runs when it is time-dependent, which is cheap and gives honest bounds. Its **style compile, rasterising and effects** are skipped. These are the expensive stages, and this is the main lever for heavy documents.
- **Hidden but referenced** objects (check on, eye off) compute geometry only.
- **Unused branches:**
  - a style item that is off, a modifier with Affect at 0, a bypassed node, and the unused input of a Switch are all never pulled;
  - this is the 07 `lazyInputs` idea, limited to these cases.
- **Time-dependency stays static** (`timeful`, `nodes.js:494-504`): time-free subgraphs stay cached during playback. This is the main playback lever in Houdini and TiXL.

**What the engine must add (Phase 1):**
- a `demand(frame, viewport)` step before `run`;
- per-object stage results: geometry → styled → raster, each with its own version, so a viewport change only re-runs the stages it affects;
- bounds stored with every geometry result.

---

## 2. Caching

**How the best tools do it:**
- **Excalidraw** caches one canvas per element in a `WeakMap` keyed by the immutable element object (`elementWithCanvasCache`, `packages/element/src/renderElement.ts:717-748`):
  - an edit creates a new object, so the old entry is simply collected;
  - there is no eviction code at all;
  - it regenerates on a zoom change except while a gesture is running (`shouldCacheIgnoreZoom`);
  - it caps each canvas at `AREA_LIMIT = 16777216` px, the Safari limit.
- **tldraw** caches `getShapeGeometry` and invalidates it only when the shape's props change.
- **After Effects** keeps a RAM preview cache of rendered frames, shown as a green bar.
- **Blender** keeps evaluated copies per depsgraph, with no LRU.
- **07 §4** proposed a cold LRU keyed by signature hashes; the plan cut it (19 §4).

**Re-check of the LRU cut.**
- **Node results:** the cut stands.
  - Each node holds exactly one result, keyed by version. Node results are referenced, not copied, so memory is bounded by the size of the document's current state.
  - An LRU of *past* results helps only instant undo and A/B toggles. At our budgets, undo re-evaluation is under 100 ms for M documents, so the hashing and the memory are not worth it.
  - Revisit if undo of a boolean-heavy object misses the 100 ms budget. Then add a **2-entry "previous result" slot** for expensive node types (booleans, text shaping, image filters), not a general LRU.
- **Rasters:** these do need a cap. A 1080² bitmap is 4.7 MB, the same at crisp d = 2 is 18.7 MB, and a 4K frame is 33 MB. One `RasterCache` per app:
  - keyed by `(object or frame, version, scaleBucket)`;
  - LRU **by bytes**, using `Map` insertion order (about 30 lines, our own);
  - **256 MB** by default;
  - it holds settled per-object bitmaps (Phase 1) and playback frames (Phase 5).
- **Change keys from strings to a version counter.** `runner()` builds string keys with `JSON.stringify(values)` per node per run (`nodes.js:489`, `:571`). Use the global version counter from Y §1 when Params land (Phase 1). A recomputed value that is equal to the old one keeps its version, so downstream nodes stay cached.
- **GPU textures:**
  - Pixi 8.23 already has `GCSystem` (`gcActive` true, `gcMaxUnusedTime` 60 s, `gcFrequency` 30 s). Keep the defaults.
  - Destroy our own replaced textures immediately, as `closeSprite` already does (`sketch-viewport.tsx:95-97`).
  - Count every texture we create in the raster byte counter.

---

## 3. Time-slicing and progressive rendering

**How the best tools do it:**
- **Excalidraw** throttles static-scene renders to one per animation frame (`throttleRAF`, `staticScene.ts:630`), separately from the interactive canvas.
- **tldraw** keeps a debounced zoom level during camera moves once a page has over 500 shapes (`debouncedZoomThreshold`), and updates it when the camera stops.
- **Observable** drops results from stale versions.
- **The Chrome guidance** keeps main-thread tasks under 50 ms and breaks long ones up with `scheduler.yield()` ([web.dev: optimize long tasks](https://web.dev/articles/optimize-long-tasks)). RAIL gives about 10 ms of script per frame ([RAIL](https://web.dev/articles/rail)).
- **AE's Adaptive Resolution** renders draft while you scrub and full when you stop.

**Options:**
- an AbortController per request;
- SharedArrayBuffer abort flags (ruled out: needs COOP/COEP, Y §6);
- terminating workers (as sketch hosts already do with spares);
- a latest-wins mailbox.

**Pick: latest-wins mailbox + generation ids + cooperative checkpoints + draft-then-refine.**
1. **One request in flight.** The main thread sends `evaluate(gen, frame, quality)` only when the previous answer has arrived. Newer requests overwrite the single pending slot. Answers with `gen` older than the latest request are dropped. This alone stops queues building up during a slider drag.
2. **Checkpoints in long work.**
   - Modifiers and the raster stage call `ctx.checkpoint()`. Every **8 ms** it yields to the worker's event loop, using `scheduler.yield()` where present and otherwise a `MessageChannel` post.
   - If a newer `gen` has arrived meanwhile, it throws `Superseded`. The engine keeps all completed node results, since they are still valid by version, so the next run resumes cheaply.
   - This is the `ctx.signal` idea from 07 §7, made cooperative because the engine is synchronous.
3. **Draft, then refine.**
   - During a gesture or slider drag, requests carry `quality: 'draft'`: flattening tolerance × 4, effects at half resolution, density 0.5 (Draft).
   - **150 ms** after the last change, one `quality: 'final'` request follows. This matches the crisp-replay timer in X §3.3, so there is one idle timer, not two.
4. **Export is strict:** no drafts, no superseding, and every frame waits (07 §7).
5. **Sketch workers keep their own mechanism:** restart on a warm spare, plus background replay (`host-pool.ts`).

---

## 4. Level of detail

**How the best tools do it:**
- **Graphite** passes a `Footprint` (transform, resolution, quality) down the graph, so nodes render for the current view.
- **tldraw** uses `getEfficientZoomLevel` to simplify shapes under about 50 px, and picks image sizes by `steppedScreenScale` (a power of two).
- **Blender's Simplify** caps subdivision levels, child particles and Grease Pencil fills, modifiers, effects and antialiasing in the viewport ([Simplify](https://docs.blender.org/manual/en/latest/render/cycles/render_settings/simplify.html)). Modifiers also have separate viewport and render toggles.
- **Cavalry** offers Viewport Quality: Full, No AA, or no shaders or filters (X §2).

**Pick: footprint LOD with one rule set:**
- **Curve flattening:**
  - tolerance = **0.25 device px**, converted to document units as `0.25 / (zoom × DPR)`;
  - rounded down to a **power-of-two bucket**, so a small zoom change does not invalidate every object (the tldraw stepped idea);
  - only nodes that declare `contextDeps: ['viewport']` re-run on a bucket change (07 §3);
  - export uses a fixed **0.1 px** at the export scale;
  - adaptive-bezier-curve is already in the plan.
- **Counts never change with LOD.** In generative art, tiny copies make up the texture in aggregate, so dropping them changes the picture. Copies under 1 device px still draw; on the GPU they cost almost nothing.
- **Effects:**
  - Draft (while interacting) renders effect passes at half resolution with the same radii in document units;
  - settled and export use full resolution.
  - This keeps the plan's rule "blur quality fixed per effect, never tied to zoom" for every picture you actually keep.
- **Images:** decode at `steppedScreenScale × DPR` with `createImageBitmap(..., { resizeWidth })`, re-decoding when the bucket changes (Phase 9).
- **A per-object "Viewport off" toggle** on heavy modifiers and effects, like Blender's viewport/render toggle. It is the manual escape hatch for one huge object (Phase 4).

---

## 5. Culling and spatial indexing

**How the best tools do it:**
- **tldraw** added an RBush R-tree in 4.4 (February 2026) for brushing, selection, erasing and culling ([v4.4.0](https://tldraw.dev/releases/v4.4.0), [culling](https://tldraw.dev/sdk-features/culling)). In 5.1 it skips re-indexing when only non-geometric props change, and in 5.3 it re-checks only affected shapes ([v5.3.0](https://tldraw.dev/releases/v5.3.0)). Culled shapes get `display: none`; selected and edited shapes are never culled.
- **Excalidraw** filters `visibleElements` before drawing.
- **Pixi v8** has `cullable`, `cullArea` and `CullerPlugin`, which skip off-screen containers.

**Pick: one rbush index in the evaluator worker, keyed by object id:**
- It is `bulkLoad`ed when a document opens.
- An entry is updated **only when an object's geometry version changes and its bounds actually moved**.
- It serves both hit-test narrowing (16 §2.5) and the demand set (§1).
- **Granularity:**
  - index objects and copy *sets* (the bounds of the whole Repeat), never single copies;
  - for 100k copies, CPU culling per copy costs more than letting the GPU clip them;
  - single-copy hit tests (Phase 9) compute the candidate copies' transforms on demand at click time, using the copy set's grid or radius structure where it has one.
- **Pixi culling:**
  - turn on `cullable` only for live-layer containers with many children;
  - the settled art is one sprite per layer and needs none.
- **Rule:** if index maintenance exceeds **2 ms** for an edit in L, switch to flatbush (already listed under "only if measured slow").

---

## 6. GPU

**How the best tools do it:**
- **Godot MultiMesh** and **Unity GPU instancing** draw one mesh with one per-instance buffer.
- **Unity's VFX Graph** computes per-instance attributes on the GPU (W §1b).
- **Figma** moved to WebGPU in 2025 but kept a **runtime fallback to WebGL**, and blocklists devices whose fallback rate is high, because "falling back from WebGPU to WebGL can cause a hitch". It reported gains on some devices and neutral results on others ([Figma blog](https://www.figma.com/blog/figma-rendering-powered-by-webgpu/)). Its wins came from batching uniforms into one buffer and reusing bind groups.
- **Godot 4.4** added ubershaders and pipeline precompilation to stop first-use compile stutter ([pipeline compilations](https://docs.godotengine.org/en/stable/tutorials/performance/pipeline_compilations.html)).

**Pick: Pixi 8.23 on WebGL2, as already installed:**
- **Instancing (Phase 4):**
  - one Pixi `Mesh` per copy set, with a `Geometry` whose per-copy attributes use `instance: true` (`Geometry.d.ts:30`) and `instanceCount`;
  - the instance buffer is allocated once and doubles when it grows (plan);
  - per-copy controllers become shader code (D3), so playback does no per-copy CPU work;
  - colour, transform and seed are attributes; time and Params are uniforms.
- **Render groups:**
  - the camera container in the main Pixi app gets `isRenderGroup: true`, so pan and zoom only change one group transform on the GPU;
  - the overlay is a second render group, so a handle redraw does not rebuild the art's instruction set (`RenderGroup.ts`).
- **`cacheAsTexture`:** only for static overlay pieces such as rulers and grids at the current zoom. The settled art is already a texture. Never use it on anything that changes every frame.
- **Shader warm-up:**
  - every shader variant (each instanced feature set and each filter) is compiled once at idle after load, by drawing to a 1 × 1 render texture;
  - the same happens the first time a new feature set appears in the document;
  - Params are uniforms, so dragging never recompiles (plan).
- **WebGL contexts:**
  - Browsers cap live contexts (16 in WebKit and Chrome, per the WebKit patch notes, and one report of 4 on OffscreenCanvas in Chrome), and the oldest context is lost silently.
  - **Budget 4:**
    - the main Pixi app;
    - the settled-art/evaluator worker;
    - the export worker (only while exporting);
    - **one shared slot for Pixi/WebGL sketch layers**.
  - Sketch layers on p5 2D or Canvas use no context.
  - Beyond the budget, extra WebGL sketch layers render through the shared host in turns.
  - Listen to `webglcontextlost` everywhere, and rebuild from the document.
- **WebGPU: no, for now.**
  - Pixi 8.23 still defaults to WebGL.
  - Firefox and Linux coverage is partial (F §3.1).
  - Figma needed a whole fallback and blocklist system to ship it.
  - Revisit for GPU simulation presets (Phase 9), behind feature detection with a WebGL fallback.

---

## 7. Workers

**Options:**
- a pool of stateless workers (workerpool);
- one worker per stage;
- fixed roles.

Figma runs its whole document and renderer in one wasm pipeline to avoid copying between stages. Transfers are zero-copy only for `ImageBitmap`, `ArrayBuffer` and `OffscreenCanvas`; structured clone of large objects costs about 1 ms per few MB.

**Pick: fixed roles.** At most `hardwareConcurrency − 1` busy workers at once.

| Thread | Runs | Never runs |
|---|---|---|
| Main | React UI, input, Pixi compositor: settled sprites, live layer, overlay | Graph code, geometry, encoding |
| **Evaluator + settled art** (1 worker) | Document replica (Immer patches in), engine, rbush, style compile, Canvas 2D + Pixi effects on an `OffscreenCanvas`; returns one `ImageBitmap` per layer plus the live object's geometry as a `Float32Array` | DOM |
| **Export** (1 cold worker, only while exporting) | The same engine and renderer at export scale, **plus mediabunny encoding** | Anything interactive |
| Sketch hosts (1 per sketch layer, as today) | p5, q5, Canvas, Pixi guests; warm spares | — |

**Why evaluator and settled art share one worker:**
- the art needs the evaluator's geometry, so keeping them together avoids a geometry transfer between stages, as Figma does;
- they run in order anyway (§3), so neither blocks the other in a way that matters.

**Rules:**
- Transfer `transferToImageBitmap()` results; never `getImageData` on the main thread.
- Geometry crosses as transferred typed arrays in **one batched comlink call per frame** (Y §6).
- **Move video and GIF encoding off the main thread.** Today `encode.ts:180-187` composes and runs `CanvasSource.add` on the main thread. mediabunny works on an `OffscreenCanvas` in a worker. Phase 1 moves it, so the 0-long-tasks export budget holds.

---

## 8. Animation playback and export

**How the best tools do it:**
- **Blender** offers three sync modes: Play Every Frame, Frame Dropping, and Sync to Audio ([Timeline playback](https://docs.blender.org/manual/en/latest/editors/timeline.html)).
- **After Effects** caches frames in RAM and plays from the cache.
- **TouchDesigner** drops frames to keep real time.

**Pick:**
- **Clock:** document time = wall-clock time since play started. If a frame is late, the next frame shown is the one due now (**frame dropping**, the default). Values are always exact for the frame shown, because time is an input (19 §1).
- **"Play every frame"** is a View menu option for checking simulations. The HUD shows dropped frames per second.
- **Frame cache for scrubbing:**
  - composited settled frames are stored as `ImageBitmap`s in the raster cache (§2), keyed by `(docVersion, viewKey, frame)`;
  - a green band on the timeline shows cached frames (AE);
  - any document edit clears it, since the version changes;
  - 256 MB holds about 54 frames at 1080² or 218 at Draft (540²). Draft frames are cached while playing; settled frames are cached when paused.
  - Particles and simulations use the plan's checkpoints instead (Phase 8).
- **Export pipeline (Phase 1, export worker):**
  1. render frame *i*;
  2. `await source.add(t, dt)`, which is mediabunny's documented backpressure ([media sources guide](https://mediabunny.dev/guide/media-sources)), already used in `encode.ts:187`;
  3. at most **2 frames in flight**;
  4. stream to the file handle (as today).
- **4K** (8.3 MP) fits under the 16 MP per-layer cap. Above 16 MP (print sizes), render in **horizontal bands**, and only then.

---

## 9. Memory

**How the best tools do it:**
- **Blender** caps undo by step count (default 32) and by an optional memory limit.
- **tldraw** caps a page at 4,000 shapes (`maxShapesPerPage`) and loads images at their shown size.
- **Excalidraw** caps cached canvases at 16.7 MP.

**Pick: explicit budgets with our own byte counters.**

| Resource | Cap | Rule |
|---|---|---|
| Raster cache (bitmaps + textures we own) | 256 MB default | LRU by bytes; HUD shows usage |
| Undo | 200 steps **or** 64 MB of patches | Drop the oldest; image and asset data are referenced by hash, never copied into patches |
| Images | Decoded size = shown size bucket | Originals stay as `Blob`s in idb-keyval; `ImageBitmap.close()` on replace |
| Per-layer settled bitmap | 16 MP (plan) | Crisp density is clamped to fit |
| Instance buffers | Grow by doubling; shrink when under ¼ used for 10 s | Avoids repeated reallocation |
| Document size | No hard cap. Warn at 20,000 objects or 1,000,000 total copies | Points the user at "Viewport off" and Draft |

**Leaks.** The usual leaks:
- unclosed `ImageBitmap`s;
- listeners left on unmounted views;
- workers never terminated;
- Pixi textures not destroyed.

The CI leak test opens and closes document M ten times, forces GC through CDP (`HeapProfiler.collectGarbage`), and asserts heap growth stays within 10% and that our worker and texture counters return to their baseline. `performance.measureUserAgentSpecificMemory()` needs cross-origin isolation, which Y §6 rules out, so we use CDP in tests and our own counters in the app.

---

## 10. Measuring

**How the best tools do it:**
- **Figma** runs benchmarks on every commit and emails on regressions ([Figma, faster](https://www.figma.com/blog/figma-faster/)).
- **tldraw** has `editor.performance` events with `fps` and `p95FrameTime` per interaction, forwarded to `performance.mark/measure` ([performance](https://tldraw.dev/sdk-features/performance)).
- **Houdini's** Performance Monitor records cook time per node ([perfmon](https://www.sidefx.com/docs/houdini/ref/panes/perfmon.html)).
- **TouchDesigner** shows cook time per operator ([Performance Monitor](https://docs.derivative.ca/Performance_Monitor)).
- **AE's Composition Profiler** shows render time per layer and effect ([docs](https://helpx.adobe.com/after-effects/using/composition-profiler.html)).
- **Long Animation Frames** (Chromium 123+) report frames over 50 ms together with the scripts that caused them ([LoAF](https://developer.chrome.com/docs/web-platform/long-animation-frames)).

**Pick: a budget table checked by scripted Playwright scenarios, plus cook times inside the app.**

- **Instrumentation (Phase 0):**
  - one `perf.ts` with `mark`/`measure` wrappers;
  - the evaluator returns `{nodeId → ms}` and `{objectId → ms}` with every answer, costing one `performance.now()` pair per node that runs;
  - names show in the DevTools timeline.
- **HUD (Phase 0, already planned):** fps, dropped frames, slowest layer in ms, plus **raster-cache MB, live contexts, and evaluator ms for the last run**.
- **Cook times (Phase 7):**
  - the node graph's planned "timings overlay" shows ms per node, coloured against the frame budget (TouchDesigner style);
  - the layers panel shows ms per object (AE profiler style).
- **CI (Phase 0 harness; a scenario added per phase):**
  - reference documents S, M and L are generated by a seeded script and kept in `tests/perf/`;
  - Playwright on Chromium starts CDP tracing, runs a scenario and collects:
    - rAF frame times (p95);
    - LoAF entries over 50 ms;
    - evaluator ms;
    - heap after GC.
  - **Scenarios:**
    - drag one object in L;
    - scrub a modifier slider in M;
    - wheel-zoom burst in L;
    - 10 s of playback in M;
    - 120-frame video export of M;
    - open and close M ×10.
  - **Pass rule:** CPU budgets × 1.5 headroom, because CI machines are noisy. Each run also compares against the stored baseline and **fails on a regression over 20%**. GPU-bound budgets are run locally before sign-off, because SwiftShader is not representative.
  - The trace is attached as an artifact. This is the "performance trace" step of every phase (19 §3).

---

## Changes this note asks of the plan

| Plan item | Change |
|---|---|
| Phase 0 | Add `perf.ts`, the reference docs S/M/L, LoAF-based Playwright perf scenarios, the WebGL context counter, and cache/context lines in the HUD |
| Phase 1 | Add the demand set (§1); per-object stages with versions; the raster cache with a 256 MB cap; the latest-wins mailbox with `gen` and `checkpoint()`; the zoom-bucketed flattening tolerance; video and GIF encoding moved into the export worker; undo cap 200 steps / 64 MB |
| Phase 2 | rbush also drives settled-art culling; render groups for the camera and the overlay |
| Phase 4 | Instanced `Mesh` (`instance: true`); shader warm-up at idle; a per-modifier "Viewport off"; copy sets indexed as one entry |
| Phase 5 | Frame dropping by default, "Play every frame" option, and a frame cache with a timeline band |
| Phase 6 | Draft effects at half resolution while interacting only |
| Phase 7 | Node and object cook times (already "timings overlay") wired to the evaluator's ms map |
| §4 Cut | **LRU stays cut for node results.** Revisit trigger: undo of an expensive node over 100 ms → add a 2-entry previous-result slot. The byte-capped raster cache is not that LRU; it is required |
| §4 Only if measured | Unchanged: tiled settled art (now defined as horizontal bands above 16 MP) and flatbush (trigger: index update over 2 ms) |
