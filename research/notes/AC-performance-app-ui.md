# AC: App and UI performance as documents grow

A research report, not app code. It covers how the editor's React interface stays fast as documents grow: the layers panel, inspector, timeline and node graph, and the store, undo, startup, saving and memory. Canvas rendering itself is covered in B, X and P6. Each topic compares the options, then picks **one**.

- **Checked on 2026-12-09:**
  - npm weekly downloads from `api.npmjs.org/downloads/point/last-week/<pkg>`;
  - first-release dates from `registry.npmjs.org`;
  - the React Flow performance guide (reactflow.dev/learn/advanced-use/performance);
  - react.dev's React Compiler page and the `@vitejs/plugin-react` README.
- **Repo state used:**
  - `package.json`: React 19.3.1, TypeScript 7, Vite 8.4 (Rolldown), @xyflow/react 13.0.3, CodeMirror 6, Pixi 8.23, mediabunny.
  - `src/lib/document.ts`: a hand-written store with `useSyncExternalStore` that holds **whole-state snapshots** for undo (`MAX_HISTORY = 200`, merge window 600 ms).
  - `app.tsx`: `Editor` subscribes to the **whole document**, so every dispatch, including each scrub pixel, re-renders the editor root.
  - The timeline playhead already updates with a direct style write each frame (`timeline.tsx`), which is the right pattern.
  - The layer list renders every row, and `NumberField` dispatches on every pointer move.
  - Autosave writes JSON to OPFS 800 ms after each revision.
  - **Current build (`dist/`, 2026-12-09):**
    - the main chunk `index-*.js` is **1.66 MB raw / 523 KB gzip** and holds Pixi, CodeMirror, xyflow, clipper and the geo library;
    - mediabunny (`src-*.js`, 763 KB) and gifenc are already lazy;
    - both Inter files (352 KB + 388 KB woff2) ship.

---

## Best pick per topic

| # | Topic | Pick | Rejected (why) | Phase | Rule / number |
|---|---|---|---|---|---|
| 1 | React rendering | **Selector subscriptions on our own store** (`useSyncExternalStoreWithSelector` from React's `use-sync-external-store`), with **rAF-coalesced dispatch**. During gestures, refs and direct DOM or canvas writes. **No React Compiler yet.** | Whole-doc subscription (today's cost). Signals in React (`@preact/signals-react` patches React internals). Zustand (adds nothing over our store plus one hook). React Compiler (needs the 0.x `@rolldown/plugin-babel` on Vite 8; revisit) | 1 | ≤ 1 store dispatch per animation frame. A scrub tick re-renders only the field and its row: **0 other commits** |
| 2a | Layer tree at 10k rows | **@tanstack/react-virtual** over a flattened tree array | react-window (list only, no tree), react-arborist (brings its own drag-and-drop, styling and react-window), react-virtuoso (heavier; we don't need its chat or grid features) | 3 (SVG import brings thousands of paths) | Fixed 24 px rows, overscan 10. Rendered rows ≤ visible + 20 |
| 2b | Timeline with many tracks and keys | **Canvas-drawn key lanes**, with DOM track headers that share the same virtualizer | All-DOM keys (one node per key: ~10k nodes at 200 tracks × 50 keys) | 5 (Controllers) | One `<canvas>` for the lane area. Redraw ≤ 2 ms for 10k keys. The playhead stays a CSS variable write |
| 3 | Node graph, 500–5000 nodes | **Stay on React Flow DOM**, with groups **collapsed by default**, a **zoom LOD** (simple boxes below zoom 0.4), `onlyRenderVisibleElements` above 300 nodes, and narrow selectors | A canvas renderer (litegraph, MIT, kept as the fallback idea). Rete (a smaller ecosystem) | 7 | Visible nodes ≤ 200 in the default view. Pan ≥ 50 fps with 1,000 nodes |
| 4 | Inspector, hundreds of Params | **Base UI Collapsible sections that unmount when closed** (`keepMounted={false}`), with `content-visibility: auto` on open sections. Scrub writes go through a ref, plus a once-per-frame dispatch | Virtualizing the inspector (breaks tab order, focus and variable heights) | 2 | Closed section = 0 DOM nodes. A scrub runs at 60 fps with ≤ 4 ms of React work per frame |
| 5 | Store and undo at scale | **Immer patches** (already planned), **one patch group per gesture**, a history cap by **count and by bytes**, and geometry stored in chunked arrays | Snapshot history (today's; fine at small sizes, but gives no diff for the evaluator). Mutative (faster, but the plan picked Immer; Immer is mature and fast enough at our sizes) | 1 | ≤ 500 steps **and** ≤ 64 MB of estimated patch size. `produce` ≤ 2 ms per gesture frame |
| 6 | Startup and bundle | **Route-free lazy panels**: `React.lazy(() => import())` for CodeMirror, xyflow, export, text (harfbuzz) and paper. **Idle prefetch** after first paint. Rolldown chunk groups only for stable vendor caching | One big chunk (today's). Splitting everything by hand into chunk groups only | 0 | First-load JS ≤ **250 KB gzip** (from 523). Cold interactive ≤ 1.5 s, warm ≤ 0.8 s. Preload only Inter Regular |
| 7 | Main-thread hygiene | **`scheduler.yield()`** (falling back to `setTimeout(0)`) inside any loop over 8 ms, `requestIdleCallback` for optional work, heavy work in workers, and **coalesced pointer events only for pencil** | `scheduler-polyfill` (not worth a dependency now that `yield` is broadly available). Doing nothing | 1 | No task over **50 ms**. Our INP target is **≤ 100 ms** (the web's "good" is 200) |
| 8 | Saving and loading big files | **Assets as separate files, never base64 in JSON**; JSON stringified in the **evaluator worker**; streamed OPFS writes; **debounce 1 s, flush at most every 10 s**; thumbnails from `OffscreenCanvas.convertToBlob` in the sketch worker; **fflate only for zip bundles** | Gzip every save (loses readability, saves little once assets are separate). IndexedDB for the document itself | 1 (save), 6 (zip) | Autosave main-thread cost ≤ 5 ms. Thumbnails 256 px WebP |
| 9 | Memory and leaks | **An ownership rule**: every `createObjectURL`, `ImageBitmap`, Pixi texture and Worker has an owner that frees it; checked by a **Playwright and CDP heap-growth test** | memlab (MIT, good, but a second toolchain; kept for deep dives) | 0 (test), 9 (images) | 20 open/close cycles leave < 2 MB of heap growth. `bitmap.close()` straight after use |
| 10 | Measuring | **Playwright perf tests reading the Long Animation Frames and Event Timing APIs**, with React `<Profiler>` in dev builds and a Chrome trace at each phase gate | Lighthouse only (load-time only). web-vitals in production (no users to measure) | 0 | The budgets table below, enforced in CI as pass/fail |

### Maturity evidence

Weekly downloads are for the week up to 2026-12-09.

| Package | Licence | First release | Weekly downloads | Status |
|---|---|---|---|---|
| @tanstack/react-virtual | MIT | 2022-02 (react-virtual 2020) | 49.8 M | **Pick** |
| use-sync-external-store | MIT | 2021-08 | 164.6 M | **Pick** (React team) |
| immer | MIT | 2016-10 | 101.4 M | **Pick** (already in plan) |
| fflate | MIT | 2020-09 | 178.6 M | **Pick** (already in plan) |
| idb-keyval | Apache-2.0 | 2016-08 | 17.6 M | **Pick** (already in plan) |
| comlink | Apache-2.0 | 2015-05 | 4.8 M | **Pick** (already in plan) |
| @playwright/test | Apache-2.0 | 2020-09 | 147.1 M | **Pick** (already in plan) |
| @xyflow/react | MIT | 2024-01 (as reactflow from 2019) | 24.8 M | Kept |
| react-window | MIT | 2014-11 | 9.0 M | Rejected |
| react-arborist | MIT | 2021-09 | 0.8 M | Rejected |
| react-virtuoso | MIT | 2019-05 | 5.7 M | Rejected |
| @headless-tree/core | MIT | 2023-05 | 0.9 M | Rejected (young) |
| zustand | MIT | 2019-04 | 100.7 M | Rejected (our store is enough) |
| mutative | MIT | 2022-03 | 2.0 M | Rejected (plan chose immer) |
| @preact/signals-react | MIT | 2022-09 | 0.8 M | Rejected |
| babel-plugin-react-compiler | MIT | 2024-03 | 32.6 M | Deferred (1.0, but see #1) |
| @rolldown/plugin-babel | MIT | **2026-02** | 11.4 M | Deferred (0.3.x, about 10 months old) |
| scheduler-polyfill | Apache-2.0 | 2021-11 | 0.2 M | Rejected |
| rollup-plugin-visualizer | MIT | 2016-10 | 12.7 M | **Dev tool pick** (bundle map) |
| size-limit | MIT | 2017-06 | 2.5 M | Optional (budget check; a 20-line script does the same) |
| memlab | MIT | 2022-06 | 0.5 M | Optional (leak deep dives) |

---

## UI performance budgets

Each row is measured in Playwright on the reference machine, with Chromium at **4× CPU throttle** for the "slow" column. The test document is "big": 2,000 objects, 300 Params on the selected object, 200 tracks × 50 keys, a 1,500-node graph and a 10,000-row layer tree.

| Interaction | Budget (normal) | Budget (4× slow) | How it is measured |
|---|---|---|---|
| Typing in the code editor | keypress → paint ≤ **16 ms** p95 | ≤ 50 ms | Event Timing `duration` on `keydown` |
| Scrubbing a number field or slider | **60 fps**, main thread ≤ 8 ms per frame, React commit ≤ 4 ms | ≥ 30 fps | LoAF entries during a 2 s scripted drag; `<Profiler>` commit count = frames, components ≤ 3 |
| Dragging an object on the canvas | 60 fps, 0 React commits outside the HUD and inspector row | ≥ 30 fps | LoAF + Profiler |
| Selecting a layer (all views update) | INP ≤ **100 ms** | ≤ 200 ms | Event Timing on `pointerup` |
| Opening a panel for the first time (lazy chunk cached) | ≤ **150 ms** to paint | ≤ 400 ms | `performance.mark` around the open |
| Opening the Nodes tab with 1,500 nodes | ≤ 300 ms | ≤ 800 ms | mark + LoAF |
| Scrolling the layer tree (10k rows) | 60 fps, ≤ 60 row nodes in the DOM | ≥ 30 fps | LoAF + `querySelectorAll` count |
| Timeline scrub and playback | 1 style write per frame, 0 React commits | same | Profiler commit count = 0 |
| Panning the node graph (1,000 nodes) | ≥ 50 fps | ≥ 25 fps | LoAF |
| Undo / redo | ≤ 50 ms to paint | ≤ 120 ms | Event Timing |
| Autosave | ≤ 5 ms of main-thread time per save | ≤ 15 ms | `performance.measure` |
| Cold start → first edit possible | ≤ 1.5 s | ≤ 3 s | `performance.mark('interactive')` |
| First-load JS | ≤ 250 KB gzip | — | build script on `dist/` |
| Any single task | ≤ **50 ms** (the long-task line) | ≤ 100 ms | LoAF `duration` and `blockingDuration` |
| Heap after 20 open/close cycles of any panel | growth < 2 MB | — | CDP `HeapProfiler.collectGarbage` + `Runtime.getHeapUsage` |

---

## 1. React rendering

**How others do it.**
- **Figma** draws the canvas in C++/WebAssembly (and moved to WebGPU in 2025). React only draws the panels, so a canvas drag never touches React.
- **tldraw** keeps all editor state in its own signals library (`@tldraw/state`) and reads it with `useValue`. Shapes re-render only when their own record changes, and off-screen shapes are culled. Its licence is proprietary, so this is an idea only.
- **Excalidraw** (MIT) draws the scene on canvas, split into a *static* and an *interactive* canvas, with redraws throttled to rAF.
- **Theatre.js** keeps values in "prisms" (its dataverse library, Apache-2.0) outside React, and the playhead updates without React renders. The studio is AGPL, so an idea only.
- **Linear** keeps a MobX object graph and re-renders only observers of the fields that changed.

All five share one rule: **per-frame values never go through React state, and components subscribe to narrow slices.**

**Options:**
- (a) Keep subscribing to the whole document. This is what we do today: each pointer move re-renders `Editor` and everything under it that isn't memoised.
- (b) Selectors on our store.
- (c) Signals.
- (d) Swap to zustand.
- (e) React Compiler.

**Pick: (b), plus two rules.**
1. `useDoc(store, selector, isEqual = Object.is)`, built on `useSyncExternalStoreWithSelector` (the same primitive zustand and Redux use). `Editor` stops calling `useDocument`, and each panel selects its own slice: the layer list selects `layers` and `groups`, a node body selects its node, and an inspector row selects its Param.
2. **Coalesced dispatch.** Gestures write the latest value into a ref and schedule a single `requestAnimationFrame` that dispatches once. That matches the plan's D8, "gestures re-applied from their starting state every frame". The visual feedback, such as the field's text and the canvas object, is written directly through refs in the same frame.

The rule is the same one the timeline playhead already follows: **during a gesture, React renders only the thing under the pointer.**

**React Compiler: not now.**
- The compiler itself is 1.0, and React Flow 13 already ships compiled with it (its guide says custom nodes can then skip manual memo).
- But on Vite 8 it now needs either `@rolldown/plugin-babel` (first published 2026-02, at 0.3.x) or the experimental oxc `compiler: true` option.
- It also cannot fix whole-document subscriptions; only selectors fix that.
- **Re-check at the Phase 7 plan.** Adopt it when the oxc path is marked stable.

**Memo strategy until then:** `memo()` only at the 5 hot boundaries:
- layer row;
- inspector section;
- inspector row;
- graph node and graph edge;
- the timeline lane canvas.

Callbacks go through the existing `use-stable-callback.ts`.

## 2. Large lists

**Layer tree.**
- **VS Code** uses its own virtual `ListView` under `AbstractTree`, over a flattened list of visible rows.
- **Figma's** layers panel is virtualized.
- **Excalidraw** has no tree.

The proven shape is: **flatten (expanded nodes only) → virtual list → fixed row height.**

- **react-arborist** does exactly this, but brings react-dnd, its own styling and react-window.
- **@headless-tree/core** is promising but only since 2023.
- **@tanstack/react-virtual** is headless, with no markup to fight Base UI or our tokens. It is the most used (49.8 M/week) and handles sticky items and keyboard scroll-into-view.

**Pick: @tanstack/react-virtual.**
- The tree is flattened by a memoised selector into `{id, depth, kind}[]`.
- Rows are 24 px with `estimateSize` constant and `overscan: 10`.
- Keyboard focus is a roving `aria-activedescendant` on the scroll container, so focus survives a focused row being unmounted (WAI-ARIA tree pattern).
- Drag-to-reorder uses @dnd-kit, only if the tree is reworked (already "only if needed" in the plan).
- **Adopted in Phase 3**, where SVG import first creates thousands of layers.

**Timeline.**
- **After Effects**, **Rive** (its editor UI is drawn entirely on canvas), **Cavalry** and **Theatre.js's graph editor** all draw curves and keys on a surface, not one DOM node per key.
- DOM keys cost about 3 nodes each (button, diamond, focus ring), so 10k keys means 30k nodes.

**Pick: one canvas for the lane area**, scrolled by the same virtualizer as the DOM track-header column.
- Hit testing is a per-lane sorted array plus binary search on frame.
- The selected key gets a real focusable DOM proxy, so keyboard and screen readers keep working, which is the current `timeline-key` behaviour.
- **Adopted in Phase 5**, when controllers and keys multiply.
- Until then the DOM timeline stays (it is fine under about 500 keys).

## 3. Node graph at 500–5000 nodes

**The React Flow guide's rules:**
- memo custom node and edge types, or declare them at module level;
- `useCallback` and `useMemo` for props;
- **never read the full `nodes` array inside a component**; keep derived state such as `selectedNodeIds` as its own store field;
- **collapse large trees** with `hidden`;
- simplify CSS (shadows, gradients, animated edges).

`onlyRenderVisibleElements` is a separate prop. It trades mount and unmount cost while panning for fewer DOM nodes, which pays off only for large graphs. Note C §1 already recorded the DOM/SVG cost ceiling at "a few thousand visible nodes".

- **Blender** and **Houdini** solve size by *structure*: frames, node groups and subnets that collapse.
- **ComfyUI** (litegraph, canvas) solves it by *renderer*.

Our graph is **generated from the document** (15 §13), so collapsing is free: each Group, Generator and packaged preset becomes one collapsed node until expanded.

**Pick: React Flow DOM, structured by collapsing, with a zoom LOD.**
1. Groups and generators collapse by default, so the default view has ≤ 200 visible nodes.
2. LOD: `useStore(s => s.transform[2] < 0.4)` returns a boolean. Below that zoom, nodes render as plain labelled boxes with no widgets or ports.
3. `onlyRenderVisibleElements` turns on when the node count is over 300.
4. Node bodies select their own slice (C §5 already says this).
5. No CSS shadows or animated edges.
6. The timings overlay reads evaluator stats through a ref, not React state.

**Switch to canvas only if** a real document profiles at under 30 fps with more than 2,000 *visible* nodes after steps 1–5. In that case, port litegraph's (MIT) drawing behind the same store. **Phase 7.**

## 4. Inspector with hundreds of Params

- **Blender**, **Houdini** and **Godot** handle long parameter lists with collapsible panels and remembered open state, not virtualization.
- **Figma** shows only the sections that apply.
- Virtualizing a form breaks tab order, find-in-page, focus restore and variable-height rows.

**Pick: sections built on Base UI `Collapsible`**, with the panel unmounted when closed (Base UI's default; `keepMounted` stays false).
- Open sections get CSS `content-visibility: auto; contain-intrinsic-size: auto 240px`, so the browser skips layout and paint off-screen with no JS.
- Open state is stored per object kind.

**Scrubbing at 60 fps:**
- `NumberField` keeps the scrub value in a ref and writes the text node directly (`textContent`) on each move.
- It sends the value through the coalesced dispatch (§1), so the store updates at most once per frame and only that row's selector fires.
- Setting React state per move, as `NumberField` does today, is removed.

**Driven values** (the greyed live value) subscribe to the transport `onTick` and write via ref, exactly like the timeline playhead. React never re-renders for playback. **Phase 2** (the Base UI inspector).

## 5. Store and undo at scale

**Today:**
- whole snapshots with structural sharing (cheap, because spreads keep untouched branches);
- capped at 200 entries;
- no diff for the evaluator.

**The plan's choice (Phase 1): Immer patches.**
- Immer's cost is proportional to the *touched path*, not the document size: drafts are lazy proxies, and only modified branches are copied and frozen (auto-freeze has only frozen new subtrees since Immer 7).
- The real risk is **large arrays**. Changing one point in a 20,000-point path copies the whole array.
- **Mutative** is faster in benchmarks, but Immer is 10 years old, and our edits touch a few objects per frame.

**Pick: Immer, with these rules:**
1. **One gesture = one patch group.** Patches from coalesced frames are composed (Godot's merge). On `pointerup` the inverse patches are kept and the per-frame ones dropped.
2. **Path points are stored in chunks of 256.** An edit copies one chunk, not 20k points.
3. **History cap:** 500 steps **or** about 64 MB of estimated patch size (`JSON.stringify(patch).length × 2`, summed incrementally), whichever comes first. The oldest steps drop.
4. `setAutoFreeze(import.meta.env.DEV)`. Freezing costs time in production and catches bugs in dev.
5. **Multi-action commands** (paste, import, align) run inside one `produce`, as one dispatch and one emit.
6. **Selection, hover and transport time** live outside the undoable document (today `select` is already excluded).
7. The **evaluator** receives the forward patches, not the document. That is one batched comlink call per frame, as the plan says.

## 6. Startup and bundle

- **VS Code** splits startup into lifecycle phases (Ready → Restored → Eventually) and loads contributions at idle, using `runWhenIdle` (built on `requestIdleCallback`).
- **Figma** streams its WASM.
- **Linear** prefetches routes after first paint.

**Pick: lazy panels with idle prefetch.**
- `React.lazy(() => import(...))` around:
  - the CodeMirror editor;
  - the node editor (xyflow);
  - the export dialog (mediabunny and gifenc are already lazy);
  - text (harfbuzzjs, which the plan already loads on first Text use);
  - paper and clipper2 (loaded by the evaluator worker, never the main thread);
  - pixi-filters (workers only).
- After `interactive`, a `requestIdleCallback` (or `setTimeout` 1 s on Safari) calls those `import()`s in order of likelihood. Hovering a tab prefetches immediately.
- p5, q5 and libraries stay as vendored files loaded inside workers. That is correct today.

**Chunk groups:**
- Vite 8 builds with Rolldown, whose chunk-grouping option replaces Rollup's `manualChunks`.
- Use it only to group `react`, `react-dom` and `@base-ui/react` into one long-cached vendor chunk.
- Dynamic imports do the real splitting.

**Fonts:**
- preload only `InterVariable.woff2` (352 KB);
- the italic (388 KB) loads on first use with `font-display: swap`.

**Budget:**
- first-load JS ≤ 250 KB gzip (today 523 KB);
- `rollup-plugin-visualizer` for the map;
- a small Node check script on `dist/` fails `npm run check` past the budget.

**Phase 0**, since it is a quick win with no model changes.

## 7. Main-thread hygiene

**Facts:**
- Tasks over 50 ms are "long tasks".
- INP "good" is ≤ 200 ms.
- `scheduler.yield()` continues ahead of other queued tasks. It is in Chromium (from 129) and Firefox, and falls back to `setTimeout(0)`.
- `requestIdleCallback` is missing in Safari's stable channel, so it needs a timeout fallback.
- `getCoalescedEvents()` returns the sub-frame pointer samples.

**Pick:**
- Anything heavy is in a worker: evaluator, sketches, export, thumbnails, JSON for big saves.
- Main-thread loops (import walking the SVG DOM, which must happen on the main thread; layer flattening; search indexing) call `await yieldToMain()` every 8 ms of work.
- `requestIdleCallback` only for optional work: prefetch, thumbnail requests, caches.

**Pointer:**
- Drags read only the latest event per frame.
- **Pencil** (Phase 6) uses `getCoalescedEvents()`, and optionally `getPredictedEvents()` to cut ink lag.
- Pointer capture everywhere (already in Phase 1).

**Our INP target is ≤ 100 ms**, half the web threshold, because this is a creative tool.

## 8. Saving and loading big files

**Today:** `JSON.stringify` of the whole document on the main thread, 800 ms after each change, written to OPFS. That is fine at kilobytes. It breaks when images or long recordings are inlined.

**Pick:**
1. **Binary assets** (images, fonts, audio) are separate files in the project folder or OPFS, referenced by content hash. They are never base64 inside JSON. This is the single biggest win.
2. **Autosave**:
   - debounce 1 s, but flush at least every 10 s during continuous editing;
   - the document is posted to the evaluator worker, which already holds a copy via patches, so it serialises with no main-thread cost;
   - the worker writes with OPFS `createSyncAccessHandle`.
3. **Folder saves** stream with `FileSystemWritableFileStream`.
4. **Loading** parses in the worker, and zod validates there. The main thread receives the validated object (structured clone) and renders the shell first, then the panels.
5. **Thumbnails:** the sketch worker renders 256 px to `OffscreenCanvas`, calls `convertToBlob({type: 'image/webp'})`, and stores the blob in idb-keyval.
6. **Compression:**
   - plain JSON stays readable and diffable, so it is not compressed;
   - **fflate** (async, worker-backed `zip`) only for project bundles and PNG-sequence zips (Phase 6), as planned.

**Phase 1**, with the zip in Phase 6.

## 9. Memory and leaks

The leak sources in this app are:
- object URLs (`storage.ts` revokes after 1 s, which is good);
- `ImageBitmap`s from sketch frames;
- Pixi textures and RenderTextures;
- WebGL contexts (about a 16-per-page limit);
- workers in `spares.ts`;
- CodeMirror views;
- `onTick` listeners.

**Pick: an ownership rule plus one automated test.**
- Every resource is created through a helper that returns a `dispose`, owned by an effect or a host. For example, `bitmap.close()` straight after `drawImage`/transfer, and `texture.destroy(true)` when a layer is removed.
- The worker pool caps spares at 2 per library and terminates hosts when their layer is deleted.
- In dev, a `FinalizationRegistry` counter logs live workers, bitmaps and textures in the HUD.

**The test (Playwright + CDP):**
1. Load the big document.
2. Open and close each panel, the export dialog and the Nodes tab 20 times, and add and delete 20 sketch layers.
3. Force GC, then compare heap use.
4. Fail if the heap grew 2 MB or more, or if the live worker count is not back to its start.

memlab stays an optional deep-dive tool. **Phase 0** (the test), extended in Phase 9 (images).

## 10. Measuring

**Tools:**
- **Long Animation Frames** (LoAF, Chromium 123+) reports every frame over 50 ms, with script attribution: which function, and which source URL.
- **Event Timing** gives per-interaction latency, which is the basis of INP.
- React's `<Profiler onRender>` gives commit counts and durations per subtree.

**Pick: Playwright perf specs.**
- One spec per row of the budgets table. Each scripts the interaction (`page.mouse` drags with `steps`), collects `PerformanceObserver` entries for `long-animation-frame` and `event`, and asserts the budget.
- They run on Chromium with and without `cpuThrottlingRate: 4` (via CDP).
- They use a fixed "big document" fixture, generated by a seeded script so it is reproducible.
- Dev builds wrap each panel in `<Profiler>` and expose commit counts on `window.__perf` for the "0 commits" assertions.
- The phase gate's "performance trace" (plan §3, step 3) becomes:
  - these specs pass;
  - one saved Chrome trace of a 10 s editing session is attached to the phase commit.

**Phase 0** sets up the harness and the startup and bundle checks. Each later phase adds the rows for what it builds.

---

## Summary of changes to the master plan

| Phase | Add |
|---|---|
| 0 | Lazy panels and idle prefetch; Inter italic on demand; JS budget check; Playwright perf harness (LoAF, Event Timing, CDP heap); leak test |
| 1 | `useDoc` selectors (`use-sync-external-store`); coalesced once-per-frame dispatch; Immer rules 1–7; worker-side autosave and load; assets as files; `yieldToMain` helper |
| 2 | Inspector: collapsible unmounted sections, `content-visibility`, ref-based scrub and live values |
| 3 | Layer tree on @tanstack/react-virtual |
| 5 | Timeline key lanes on canvas |
| 6 | Pencil coalesced and predicted events; fflate zip |
| 7 | Node graph collapse-by-default, zoom LOD, `onlyRenderVisibleElements` > 300; React Compiler re-check |
| 9 | Image memory rules extended to the leak test |

**New dependencies:**
- `@tanstack/react-virtual` (runtime);
- `use-sync-external-store` (runtime, about 1 KB; React's own);
- `rollup-plugin-visualizer` (dev).

Everything else is already in the plan or is a platform API.
