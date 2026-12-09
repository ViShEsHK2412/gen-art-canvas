# Consistency pass over the build plans

This file records the consistency pass made on 2026-12-09 over [README](README.md), [DECISIONS](DECISIONS.md) and phase-0 … phase-9. Phase 2 and Phases 4 to 9 were written before phase-1.md existed and used "assumed names". This pass gives every file the same names, checks the handoffs between phases, and checks each phase against [19 §4](../19-master-plan.md).

**Rule used.** The earliest phase that builds a thing names it. Where phase-1 and README §4 disagreed, phase-1 won, unless it broke a lint rule (noted in §1, "Why"). Where phase-0 and phase-1 disagreed, phase-0 won (it is built first and already obeys the lint layers through DN-1).

---

## 1. Canonical names

### 1.1 Folders and layering (pending approval: DECISIONS 0-1, 2a, and C-1 below)

| Thing | Canonical | Built in | Why / was |
|---|---|---|---|
| Perf marks, frame stats, WebGL context counter, owned-bitmap bytes | `src/lib/perf.ts`: `mark(name)`, `measure(name, start)`, `frameStats()`, `contexts.acquire(kind)/release(kind)/live()`, `owned` | 0.5 (budget check added 1.22) | README §4 had `src/features/perf/`; phase-1 had `src/features/perf/perf.ts` and `contexts.ts`. Lint blocks feature → feature imports (DN-1) |
| Canvas feature | `src/features/canvas/` (`git mv` of `src/features/viewport/`); `sketch-viewport.tsx` lives here | 0.8 | phase-1 1.15 still said `src/features/viewport/sketch-viewport.tsx` |
| Palette data and types | `src/lib/palettes/` (`Palette`, `index.ts` `loadLibrary(source)`, `defaults.ts`, `chromotome.json`, `wada.json`, `riso.json`, `LICENSES/`) | 0.17 | README §4 had `src/features/presets/palettes/` |
| Preset catalogue | `src/lib/presets.ts`, `src/lib/geo-presets.ts` (`Preset` gains `category`, `tags`, `shows`, `next`, `shelf?`) | 0.19 | — |
| Preset picker and thumbnails | `src/features/presets/preset-picker.tsx`, `thumbnails.ts` (`renderThumbnail` injected by `app.tsx`) | 0.20 | — |
| Core layer | `src/features/{document,geometry,style,input}` sit below every other feature; any feature may import them | lint rule: Phase 2 (2a) | DECISIONS 2a (pending) |
| Engine layer | `src/features/{evaluator,canvas}` may import core; canvas may import the evaluator's `client.ts`/`protocol.ts`; other features may import both | lint rule: Phase 2 (C-1) | New in this pass (pending): tools need `canvas` (overlay, camera) and the display needs the evaluator client, which 2a alone still forbids |
| Worker entries | `*.worker.ts` files are composition roots (like `src/app`): they may import any feature's pure modules (the evaluator worker registers modifiers, controllers, effects, text and particles) | lint rule: Phase 2 (C-1) | New in this pass (pending) |
| Falloff | `src/features/geometry/falloff.ts` | 3.7 | README §4 / phase-3 had `src/features/controllers/`; tools (proportional editing) cannot import `controllers` under 2a, and geometry is core |
| Ported code | `src/vendor-ports/<source>/` with licence header and `// Ported from <repo>@<commit> <path>` | every phase | — |
| Licence list | `src/lib/licences.json` → `public/licences.html` (`scripts/build-licences.mjs --check`) | 0.6 | — |

### 1.2 Document (Phase 1, `src/features/document/`)

| Thing | Canonical | Built in | Was (assumed in later phases) |
|---|---|---|---|
| Types file | `types.ts` | 1.1 | `model.ts` (2, 3, 7, 8) |
| Document type | `DocumentV2 {format, version: 2, name, artboard, duration, loop, root: Id[], objects: Record<Id, DocObject>, assets: Record<hash, AssetRef>, markers}` | 1.1 | `Doc` |
| Object types | `DocObject` = `SketchObject \| GeneratorObject \| ShapeObject \| GroupObject` (+ `ImageObject` 3.10/9.4, `TextObject` 8.4, `ParticlesObject` 8.10); base `ObjectBase {id, name, kind, visible, computed, locked, opacity, blend, transform, mask, seed, modifiers, ui?}` | 1.1 | `Obj`, kind `'path'` |
| Object kinds | `'sketch' \| 'generator' \| 'shape' \| 'group'`; then `'image'` (minimal in 3.10 for the SVG fallback, full in 9.4), `'text'` (8.4), `'particles'` (8.10) | 1.1 | `'path'` is not a kind: a path is a `ShapeObject` with `source.kind: 'path'`; primitives join `source` in 2.13 |
| Shape source | `ShapeObject.source: {kind: 'path'; paths: PathData[]}` (+ primitive kinds `rect`, `ellipse`, `polygon`, `star` from 2.13) | 1.1, 2.13 | — |
| Generator | `GeneratorObject {graph: GraphDef, noise: 1 \| 2, libraries, params}` | 1.1 | `source: {type: 'graph', graph}` (7) |
| Transform | `{x, y, scale, rotation: Param<number>; scaleX, scaleY: Param<number> (default 1, multiplied with scale; negative = flip); anchorX, anchorY: number}`; the anchor is the pivot | 1.1 (scaleX/Y added in consistency pass) | `Transform {x, y, rotation, scaleX, scaleY, pivotX, pivotY}` (2) |
| Param | `Param<V> {value: V; main: Controller; keys?: Key<V>[]; extras: Extra[] (≤ 3)}` | 1.1 | `{value, controller?, extras?[], keys?}` (7); `{…, meta}` (4, 5): metadata is never stored on the Param |
| Controller | `{kind:'fixed'} \| {kind:'keys'} \| {kind:'link'; from: ParamPath; map?: {in: [n,n]; out: [n,n]}; curve?: CurveRef; fallback?: number} \| {kind:'behaviour'; type; settings} \| {kind:'formula'; source} \| {kind:'code'; source}` | 1.1 (`map?` added in consistency pass for 4.17) | link `{source, map}` (4) |
| Extra | `Extra {id, kind: 'noise' \| 'loop' \| 'steps' \| 'limit', on, settings}` | 1.1 | `extras: Controller[]` (4) |
| Key | `Key<V> {id, frame, value, ease: 'linear' \| 'smooth' \| 'hold'}`, stored on the Param; tracks are derived by `selectTracks(doc)` | 1.1 (DECISION 1-D) | — |
| Param metadata | `meta.ts`: `ParamMeta {key, label, type, default, unit?, range?, softRange?, step?, exponential?, options?, group?, description?, varyPerCopy?, tier: 'core' \| 'more', visibleWhen?, animatable}`; built-in fields in `meta-registry.ts` | 1.1, 1.7 | `core`, `perCopy` (4) |
| Style stack | `StyleStack {items: StyleItem[], fillRule, opacity, blend, effects}`; `StyleItem = FillItem \| StrokeItem`; `Paint` | 1.1 (in `types.ts`) | `Style {…}` in `src/features/style/model.ts` (2, 6) |
| Modifier | `Modifier {id, kind, on, params: Record<string, Param>, inputs: Record<string, ObjectRef \| null>}`; 4.1 adds `viewportOff`, `affect?`, `inline`; `ModifierDef` in `src/features/modifiers/types.ts`, files in `modifiers/library/` | 1.1, 4.1 | `type`, `viewOff`, flat `modifiers/<name>.ts` (6, 7, 9) |
| Reference | `ObjectRef {ref: Id}`; `ParamPath` strings `'o1/params/count'` (`paths.ts`) | 1.1 | — |
| Assets | `AssetRef {hash, name, mime, bytes}`; files via `src/features/project-io/assets.ts` `putAsset(blob) → hash`, `getAsset(hash)` | 1.1, 1.6 | — |
| Schema, ids | `schema.ts` (zod/mini, caps), `ids.ts` | 1.1 | — |
| Migration | `migrate.ts` `migrateV1(raw, readCode)`; later field additions go in `schema.ts` with defaults, and any upgrade rule in `migrate.ts` | 1.2 | `migrations.ts` (6) |
| Session (not undoable) | `session.ts`: selection, drafts, runnable, specs, problems, run counters. Selection becomes `selection: {ids: Id[]}` in 2.8; `point` (3.5), `node`/`param` focus (7.8) and `copy` (9.1) are added by those steps | 1.2, 2.8 | `selection.ts` (2, 3, 7, 9) |
| Store | `store.ts`: `getState()`, `subscribe(fn)`, `apply(recipe, {mergeKey?, history?, label?})`, `gesture(id, label?) → {update(recipe), commit(), cancel()}`, `undo()`, `redo()`, `jumpTo(index)`, `onPatches(fn)`, `getHistory()` | 1.3 (`label`, `jumpTo` added in consistency pass for 2.17) | `begin(label)/update/commit/cancel`, `entries()`, `jumpTo(i)` (2); `dispatch(op)` (7) |
| History | `history.ts`: Immer patches, Godot merge, 500 entries or 64 MB | 1.3 | — |
| Ops | `ops.ts`: Immer recipes (`setParamValue`, `setKey`, `moveObject`, …) | 1.3 | "pure op functions returning patches" (7) |
| Slice hook | `use-doc.ts` `useDoc(store, selector, isEqual)` | 1.5 | `useDocSlice(selector)` (2) |
| Per-frame dispatch | `frame-dispatch.ts` `schedule(key, recipe)` (≤ 1 per key per frame) | 1.5 | `dispatchCoalesced` (2) |
| Project files | `project-v2.ts` `toProjectV2(doc, {inline})`, `fromProject(raw, readCode)` | 1.6 | — |
| Resolver | `resolve.ts` `resolveParam(param, meta, ctx)`, `resolveObjectParams`, `resolveTransform`; runs in the worker and on the main thread (1-I) | 1.7 | — |
| References order | `src/features/document/order.ts` `canReference(doc, from, to)`; `usedBy` and loop paths added in 7.1 | 1.12 | `evaluator/order.ts` (moved to core in this pass: `ops.ts` calls it); `ref-graph` (7, 9) |

### 1.3 Geometry (Phase 1, `src/features/geometry/`)

| Thing | Canonical | Built in | Was |
|---|---|---|---|
| Path model | `path.ts`: `PathPoint {id, x, y, in, out, mode: 'corner' \| 'smooth' \| 'symmetric' \| 'auto'}`, `PathData {id, closed, nextId, chunks: PathPoint[][]}`; helpers `points`, `insertAfter`, `removePoint`, `setMode`; converters to cubic, Paper, `Path2D`, SmoothGraphics, polylines | 1.8 | `Path`, `newPointId()` (2): new ids come from `PathData.nextId` via `insertAfter` |
| Per-point values | optional `width`, `opacity`, `colour`, `time` on `PathPoint` | 3.8 | — |
| Flattener | `flatten.ts` (tolerance `0.25/(zoom×dpr)` as power-of-two bucket; export 0.1 px) | 1.8 | — |
| Packed geometry | `pack.ts` `Packed {cmd, xy, pathStart, objectIndex}` | 1.8 | — |
| Kernel | `kernel.ts` `GeometryKernel`: `boolean`, `offset`, `outline`, `simplify`, `polyBoolean`, `polyOffset`, `area`, `bounds`, `nearest`, `contains`; results `{paths, approximated}` with the S12 guard | 1.9 | — |
| Scene index | `scene-index.ts` `SceneIndex {load, update, remove, search(rect)}` (+ `searchPoint(p, margin)` and bounds-version updates in 2.5) | 1.9 (file renamed from `index.ts` in consistency pass, so `index.ts` stays free for a barrel) | 2.5 built a second `src/features/canvas/scene-index.ts` |
| Awkward shapes | `tests/fixtures/shapes/awkward.ts` | 1.9 | — |
| Noise | `noise.ts` `createNoise(seed)` → `{noise2, noise3, fractal, cellular, warp}`; `loopNoise(x, y, t, period)`; sketches: frozen `geo.noise` and new `geo.fnl(seed)` | 1.11 | — |
| Falloff | `falloff.ts` (8 shapes + custom curve, radius, "connected only") | 3.7 | `src/features/controllers/falloff.ts` |

### 1.4 Evaluator (Phase 1, `src/features/evaluator/`)

| Thing | Canonical | Built in | Was |
|---|---|---|---|
| Files | `core.ts`, `replica.ts`, `versions.ts`, `demand.ts`, `checkpoint.ts`, `order.ts`, `evaluator.worker.ts`, `client.ts` (mailbox), `protocol.ts`, `settled.ts` | 1.12, 1.14 | — |
| Version channels | per object: `source`, `modifiers`, `style`, `transform`, `meta` (global version counter; no bump on equal results) | 1.12 | — |
| Stage results | `geometry` (source → modifiers), `styled` (style compile), `placed` (transform); rasterising is `settled.ts` | 1.12 | `shape → modifiers → style → raster` (4, 6) |
| Copy context | `ctx = {frame, t, seed, i, n, copyId}`; `copySeed = hash32(docSeed, objectId, copyId, frame)`; identity `copyId ?? i` | 1.12 | `{index, id, count}` (5); `id ?? index` (9) |
| Cancellation | `ctx.checkpoint()` every 8 ms, throws `Superseded` | 1.12 | — |
| Protocol | `EvaluatorApi {open, patch, supersede, evaluate(r: EvalRequest), autosave, load}`; `EvalRequest {gen, docVersion, frame, quality: 'draft' \| 'final', view, live, previews}`; `EvalResult {runs, live, bounds, timings, errors}` | 1.14, 1.20 | `evaluate(frame, demand)`, `stats` (7); `quality: 'draft' \| 'sharp'` (6) |
| Per-object time | `EvalResult.timings[id] = {geometry, style, raster}` (ms) | 1.14 | `stats` map (7) |
| Mailbox | `client.ts`: one in flight + one pending; draft during gestures; final 150 ms after the last change | 1.14 | — |
| Order shuffle | `evaluate({…, shuffle: seed})` | 1.12 | — |
| Sim clock | `src/features/evaluator/sim-clock.ts` (fixed step, checkpoints) | 8.11 | `particles/sim-clock.ts` |

### 1.5 Canvas and display (Phases 0–1, `src/features/canvas/`)

| Thing | Canonical | Built in |
|---|---|---|
| Camera | `camera.ts` `createCamera()` `{get, set, subscribe}`; `zoomAt`, `fit`, `nextPreset`, `toWorld`, `toScreen`, `PRESETS_PCT`; `use-camera-input.ts` | 0.8 |
| View settings | `view-store.ts` (localStorage `gen-art-canvas.view.v1`), `view-menu.tsx` | 0.8, 0.11 |
| Keys | `use-canvas-keys.ts` (moved into the command registry in 1.18) | 0.9 |
| HUD | `hud.tsx` (fps, slowest layer, composite ms, density, cursor, RGBA, contexts, bitmaps/cache MB) | 0.12 (cache line fed by 1.14) |
| Present, snapshots | `present.ts`, `snapshots.ts` | 0.13, 0.14 |
| Picture cache | `picture-cache.ts` (keys `run:<key>:<version>:<scaleBucket>`, `crisp:<id>:<frame>:<density>`, 256 MB LRU, 128 MB–1 GB) | 1.14 |
| Display | `display.ts` (three layers; `setLive(ids)` lifts objects into the live layer and the request's `live` list, `setLive([])` settles them), `settled-layer.ts`, `live-layer.ts`, `overlay.ts`, `handles.ts` | 1.15 (`setLive` named in consistency pass) |
| Overlays added later | `src/features/canvas/overlays/*.ts` (selection, snapping, guides…); `handles.ts` moves to `overlays/handles.ts` in 2.10 | 2.8+ |
| Crisp replay | `crisp.ts`; Draft / Full quality in the View menu | 1.16 |

### 1.6 Input, commands, style compile, export, project I/O

| Thing | Canonical | Built in | Was |
|---|---|---|---|
| Pointer | `src/features/input/pointer.ts` | 1.17 | — |
| Gesture machine | `src/features/input/gesture.ts` `GestureMachine` (Idle → Pointing → Dragging → Done \| Cancelled; re-applies from start, D8; uses `store.gesture`) | 1.17 | — |
| Modifier keys | `src/features/input/modifiers-keys.ts` (Shift/Alt/Ctrl state; not the Phase 4 modifiers) | 1.17 | — |
| Command registry | `src/features/input/commands.ts` `{id, label, keywords, keys?, when?, run}` | 1.18 | — |
| Keymap | `src/features/input/keymap.ts` (tinykeys) | 1.18 | — |
| Command search | `src/features/input/command-search.tsx` (cmdk `Command` in the design-system `Dialog`) | 1.18 | — |
| Style compile | `src/features/style/compile.ts` `compileStyle(geometry, style, ctx) → CompiledItem[]` (`{kind, paths: Packed, paint: ResolvedPaint, opacity, blend, fillRule}`) | 1.13 | `src/features/style/model.ts` for types (2, 6): types are in `document/types.ts` |
| Export worker | `src/features/export/export.worker.ts`, `export-client.ts`, `encode-core.ts`; `encode.ts` keeps a thin `runExport` | 1.19 | — |
| Autosave | `src/features/project-io/autosave-worker.ts`; `autosave/project.json` in OPFS | 1.20 | — |
| Test hook | `window.__gac` (dev only): `readComposite`, `camera`, `layoutState`, `perf` | 0.2 | — |

### 1.7 Design system (Phase 0)

| Thing | Canonical | Built in |
|---|---|---|
| Menu | `src/design-system/components/menu.tsx` (`Menu`, `.Trigger`, `.Content`, `.Item`, `.CheckboxItem`, `.RadioGroup/.RadioItem`, `.Separator`, `.GroupLabel`, `.Submenu`) | 0.7 |
| Popover | `popover.tsx` (`Popover`, `.Trigger`, `.Content`); `PortalContainerContext` | 0.7 |
| Tooltip | `tooltip.tsx` (`TooltipProvider`, `Tooltip`; `IconButton` `shortcut`) | 0.7 |
| Later parts | ContextMenu, `toggle-group.tsx`, Collapsible `section.tsx`, NumberField / ParamSlider rebuild, colour, gradient bar, XY pad, angle dial | 2.1–2.3 |
| Controller mark | `controller-mark.tsx` (renamed from `driver-mark.tsx`) | 5.1 |

### 1.8 Tests, fixtures, scripts

| Thing | Canonical | Built in |
|---|---|---|
| Unit tests | `*.test.ts` next to code (vitest project `unit`); browser `*.browser.test.ts` (project `browser`) | 0.1 |
| Helpers | `src/test/helpers.ts` (`hashPixels`), `src/test/repeat.ts` (`repeatCheck`) | 0.1, 0.4 |
| Playwright projects | `e2e` (`e2e/`), `pixel` (`e2e/pixel/`), `perf` (`perf/`) | 0.1 |
| Preview = export | `e2e/pixel/preview-equals-export.spec.ts` + `e2e/pixel/swiftshader-guard.ts` | 0.2 |
| Old projects | `tests/fixtures/projects/*.json`, `golden/*.png`, `approved-differences.json`, `README.md`; spec `e2e/pixel/old-projects.spec.ts` | 0.3 (extended in 1.0) |
| Reference docs | `tests/fixtures/reference-docs/{s,m,l}.json` from `scripts/make-reference-docs.mjs` (Phase 1 regenerates them as object documents) | 0.5 |
| Awkward shapes | `tests/fixtures/shapes/awkward.ts` | 1.9 |
| Other fixtures | `tests/fixtures/svg/` (Phase 3), `tests/fixtures/presets/` (preset goldens, 0.21) | 3.x, 0.21 |
| Repeat report | `tests/reports/repeat-baseline.md` | 0.4 |
| Perf | `perf/lib.ts`, `perf/compare.ts`, `perf/baselines.json`, `perf/bundle-budget.json`, `perf/*.spec.ts` (never `*.perf.ts`), results in `perf/results/` | 0.5, 0.26 |
| npm scripts | `check` (= `check:ds` + `typecheck` + `lint` + `test`), `test`, `test:watch`, `e2e`, `perf` (`-- --update-baseline`), `gate` (= `check` + `build` + all Playwright), `check:bundle`, `fixtures:update`, `icons` | 0.1, 0.3, 0.26 |
| State pages | `src/states/<name>/`. Phase 0: `menu`, `popover`, `tooltip`, `sketch-viewport`, `view-menu`, `hud`, `present`, `snapshots`, `artboard-settings`, `palette-field`, `preset-picker`. Phase 1: `canvas-overlay`, `command-search` | 0.x, 1.15, 1.18 |
| Commit / gate | `npm run check` on every commit; `npm run gate` for steps touching pixels, e2e or perf, and in full at the phase gate | 0.1 (DN-5) | phase-1 1.0 used `npm run check:e2e` |

---

### 1.9 Names fixed by Phases 2–9 (the earliest phase that builds each)

| Thing | Canonical | Built in |
|---|---|---|
| Lint layers (core, engine, roots) | `.oxlintrc.json`, DESIGN §10 | 2.0 (added in this pass) |
| Document additions | `DocumentV2.guides`, `layoutGrid` (2.12); `GroupObject.clip: ObjectRef \| null`, `maskMode`, `Paint.space 'linear-rgb'` (3.10); `exposed` (4.17, `document/exposed.ts`); `sharedAssets` (5.13, `document/shared-assets.ts`, separate from file `assets`); `signals`, `Marker` (5.16, `document/signals.ts`); `view` (7.6); `SketchObject.inputs` (7.16); `fonts: Record<hash, FontInfo>` (8.1); `ObjectBase.overrides?` (9.2); `audio?` (9.11) | as listed |
| Hit testing, tool registry | `src/features/tools/hit-test.ts`, tool registry | 2.6, 2.7 |
| Snap session | `src/features/tools/snap/session.ts` | 2.11 |
| Adjust last action, Undo History | `adjust-last.tsx`; `store.getHistory`/`jumpTo` | 2.17 |
| Paint and blend | `src/features/style/paint.ts`, `blend.ts` (12 modes; 17 in 6.17) | 2.15 |
| SVG writer | `src/features/svg/write.ts`, `gac-attrs.ts` | 2.18 |
| SVG import | `src/features/svg/import/` (`importSvg`) | 3.11–3.13 |
| Layer tree | `src/components/layer-tree/` (@tanstack/react-virtual) | 3.9 |
| Inspector | `src/components/inspector/` (`param-row.tsx`) | 2.4 |
| Curve | `src/lib/curve.ts` (`Curve`), `CurveField` | 4.4 (type first used in 3.7) |
| Modifier runtime | `src/features/modifiers/{types,registry,context,geometry-set}.ts`, `GeometrySet`, `library/` | 4.1 |
| GPU copies | `src/features/canvas/gpu/{instance-buffer,instanced-mesh,shader-cache}.ts` | 4.5, 4.6 |
| Curve2D | `arclength.ts` (Godot port) | 4.7 |
| Variations grid | `src/features/variations/` | 4.19 |
| Catalogs, Add menus | `src/features/presets/{catalog.ts,library-store.ts,add-menu.tsx}` | 4.20 |
| Controllers | `src/features/controllers/` (`registry.ts`, `gpu/emit-glsl.ts`, `gpu/lut-texture.ts`); dispatch registered into `resolve.ts` | 5.2, 5.11 |
| Controller mark | `controller-mark.tsx` | 5.1 |
| Timeline, curve editor | `src/features/timeline/` (`lanes-canvas.ts`, `curve-editor.ts`) | 5.14, 5.15 |
| Playback clock | `src/features/sketch-host/transport.ts` (`Transport`) | 5.17 (existing code) |
| Effects | `src/features/effects/` (`hosts/`, `blocks/`, `shaders/`, `looks/`) | 6.12, 6.19 |
| Node graph, code view | `src/features/node-graph/`, `src/features/code-view/` | 7.5, 7.15 |
| Text, particles | `src/features/text/`, `src/features/particles/`; `TextObject`, `ParticlesObject` | 8.x |
| Images, import | `src/features/images/`, `src/features/import/`; `vendor-wasm/` | 9.x |

---

## 2. Handoff map (what each phase provides → which later steps use it)

| Phase | Provides (step) | Used by |
|---|---|---|
| 0 | `src/lib/perf.ts`, reference docs, leak and perf specs (0.5) | 1.14, 1.20–1.22, 2.5, 2.20, 4.5, 4.23, 8.1, 8.11, 9.4, 9.17 |
| 0 | Base UI Menu / Popover / Tooltip (0.7) | 1.18, 2.1 (extends), 2.4, 4.3, 5.3 |
| 0 | Camera, View menu, HUD, Present (0.8–0.13) | 1.14–1.16, 2.5, 2.7, 2.12, 5.17, 8.11 |
| 0 | Palettes, palette field, dice (0.17–0.18); catalogue, picker, thumbnails (0.19–0.20) | 2.3, 2.15, 4.19–4.21, 5.13 |
| 0 | Fixtures and goldens, pixel specs, `npm run gate` (0.1–0.3) | every phase gate; 1.0 extends |
| 1 | Types, schema, migration, session (1.1–1.2) | every later phase (additions listed in §1.9) |
| 1 | Store, history, gestures (1.3, 1.17) | 2.8–2.17, 3.3–3.7, 4.3, 5.3, 6.2, 7.5, 8.5, 9.7 |
| 1 | `useDoc`, frame dispatch, `yieldToMain` (1.5) | 2.2, 2.4, 3.9, 5.14, 7.7 |
| 1 | Project v2, assets (1.6) | 3.11, 6.24–6.25, 8.1, 8.6, 9.4, 9.11 |
| 1 | Resolver and metadata (1.7) | 2.4, 4.17, 5.2–5.10, 8.4, 9.2 |
| 1 | Path model, flattener, pack (1.8) | 2.13, 3.1–3.8, 4.x, 6.3, 8.2, 9.6 |
| 1 | Kernel, S12 guard, scene index (1.9) | 2.5, 2.6, 3.2, 4.11, 6.9–6.11, 9.6 |
| 1 | Noise (1.11) | 4.10, 4.13, 5.6, 8.10 |
| 1 | Evaluator core, copy context, `order.ts` (1.12) | 4.1–4.2, 5.4, 7.1–7.2, 8.11, 9.1–9.3 |
| 1 | Style compile (1.13) | 2.15, 3.8, 4.9, 6.13–6.16 |
| 1 | Worker, mailbox, picture cache (1.14) | 2.5, 4.2, 5.17, 6.12, 7.11, 9.4 |
| 1 | Display, `setLive`, overlay, handles (1.15) | 2.8–2.14, 3.3–3.7, 6.2, 8.5 |
| 1 | Commands, keymap, command search (1.18) | 2.7, 2.16, 3.6, 4.19, 4.20, 5.14, 9.8 |
| 1 | Export worker (1.19) | 2.18, 4.5, 6.26 (verifies), 8.13 |
| 2 | Lint layers (2.0); design-system parts (2.1–2.3); inspector (2.4) | 3.x, 4.3–4.4, 5.3, 6.13 |
| 2 | Hit test, tool registry, select, snap, handles (2.6–2.11) | 3.3–3.7, 6.2, 8.5, 9.1, 9.6–9.7 |
| 2 | Primitives (2.13); paint and blend (2.15); Adjust last (2.17); SVG writer (2.18) | 3.10–3.14, 4.9, 6.5, 6.17, 6.20, 6.23, 7.12 |
| 3 | Path ops, point modes (3.1); falloff (3.7); per-point values (3.8); layer tree (3.9); SVG import, MIME routing (3.10–3.13) | 4.4, 4.9, 5.8, 6.7, 6.20, 7.2, 8.6, 8.9, 9.4, 9.13–9.14 |
| 4 | Registry, `GeometrySet` (4.1); pipeline (4.2); Affect, `curve.ts` (4.4); instance sets, shader cache (4.5–4.6); Curve2D (4.7); exposed (4.17); variations (4.19); catalogs (4.20); preset docs (4.21) | 5.2–5.19, 6.10, 6.22, 7.1–7.3, 7.13, 8.2, 8.12–8.14, 9.1–9.3, 9.11 |
| 5 | Controllers (5.2–5.10); GPU controllers, LUTs (5.11); shared assets (5.13); timeline (5.14–5.15); signals (5.16); transport (5.17); Mutate (5.18) | 6.7, 7.5, 7.13, 8.10–8.15, 9.11 |
| 6 | Kernel booleans (6.9–6.11); effects runtime and blocks (6.12, 6.19); paints (6.14); style presets (6.18); looks (6.21); plotter `hatch.ts` (6.23) | 7.3, 7.13, 9.5, 9.9–9.10 |
| 7 | References (7.1–7.3); graph mapping (7.5); Apply once (7.12); packages and override mark (7.13); code context and view (7.14–7.15) | 8.4, 9.2, 9.3 |
| 8 | Text object (8.4); `sim-clock` (8.11); GPU runner, CPU twin (8.12–8.13) | 9.9, 9.16 |

**Gaps found and how they were closed.** Each one was added as a sub-bullet in the earlier step, marked "(added in consistency pass)":
- 0.12: the HUD cache line (19 Phase 0), which 1.14 needed.
- 1.1: `transform.scaleX/scaleY` (2.10 resize, flip, 2c); link `map?` (4.17); notes for `CurveRef`, `WidthProfile`, `Marker`, the `exposed/<id>` ParamPath and the widening of behaviour settings (5.2).
- 1.2: the migration sets `scaleX`/`scaleY` to 1.
- 1.3: history `label`, `getHistory` shape, `jumpTo` (2.17), and `mergeWindowMs` (2.9 nudge).
- 1.5: `yieldToMain` (19 §3.2).
- 1.7: the resolver context is the 1.12 copy context; the D1 order; a registrable dispatch table.
- 1.8: the auto-handle formula is shared with 3.1.
- 1.9: Paper's curve fitter is imported too (3.2, 6.3); `index.ts` is renamed `scene-index.ts`.
- 1.12: `order.ts` moves to `document/` (core).
- 1.14: the reference docs are regenerated as v2 (0.5 had promised it).
- 1.15: `display.setLive(ids)`; the rotate stem is temporary (2.10).
- 1.16: the 400 ms "sharp again" budget.
- 1.17: the `GestureMachine` name.
- 2.11: the snap session takes the moving point set (9.7).
- 3.7: the falloff curve is a `Curve`, edited with `CurveField` (4.4).
- 3.13: import routing is a registry by MIME type (8.6, 9.4, 9.11, 9.13, 9.14).
- 4.1: `GeometrySet.attrs` is open (8.2).
- 5.17: stateful objects step through skipped frames (8.11).
- 7.13: the override mark is one shared component (9.2).
- 6.0 and 7.0 install the 19 "add now" packages that no earlier step installed: pixi-filters, lazy-brush, fflate, png-chunks-*, d3-force and d3-hierarchy.

---

## 3. Coverage against 19 §4 (bullet → step ids)

The ★ steps were added in this pass.

| Phase | 19 bullet → steps |
|---|---|
| 0 | test harness 0.1–0.2 · pan/zoom 0.8 · zoom keys, Z, Shift+0/1/2, Space 0.9 · DPR, mipmaps, nearest, checkerboard 0.10 · View menu 0.11 · banner, label, artboard sizes 0.15 · Present, Ctrl+\ 0.13 · snapshots 0.14 · HUD 0.12 (★ cache line) · palettes, Generate, shuffle 0.17–0.18 · dice 0.18 · Boids/Flow field repeat 0.4, 0.16 · margins, 2 px, first frames 0.21–0.23 · merges, drops, shelf 0.19 · picker and thumbnails 0.20 · 10 presets 0.21–0.23 · GIF palette 0.24 · Base UI and Tweakpane in lint 0.7 · perf harness 0.5 · lazy panels, italic 0.25 · 250 KB 0.26 · Done when: V-rules 0.8–0.13, exports 0.2, preset rules 0.16–0.23 |
| 1 | objects, Params, references, tracks 1.1 · metadata 1.1, 1.7 · style stack shape 1.1 · undo 1.3 · zod and upgrade 1.1–1.2 · browser-fs-access 1.6 · node engine, versions 1.12 · copy context 1.12 · comlink, transfers 1.14 · sketch-host protocol kept 1.7 (1-C) · style compile 1.13 · noise 1.11 · shuffle 1.12 · path model 1.8 · kernel 1.9 · clipper2 1.10 · awkward shapes 1.9 · three layers 1.15 · visible area in one piece 1.14 · overlay 1.15 · crisp, Draft 1.16 · input 1.17 · tinykeys, cmdk 1.18 · demand, latest wins, checkpoints 1.12, 1.14 · zoom-stepped smoothness 1.8 · picture cache 1.14 · fixed workers, ≤ 4 contexts 1.14, 1.19, 1.22 · compute times 1.14, 1.22 · slices, one dispatch per frame 1.5 · ★ `yieldToMain` 1.5 · undo caps 1.3 · worker autosave 1.20 · assets as files 1.6 · tiers 1.7 |
| 2 | tools 2.7, 2.8, 2.14 · live handles 2.14 · corners 2.13 · resize rules 2.10 · hit testing 2.5–2.6 · hover, click, marquee, inset 2.8 · rotate zones, Individual Origins 2.10 · snapping, distance labels 2.11 · rulers, guides, grids, safe areas 2.12 · nudge 2.9 · typed maths 2.2 · align and distribute 2.16 · style stack 2.15 · palette picker 2.15 (via 0.18) · NumberField, colour, gradient bar, XY pad, angle dial 2.2–2.3 · Adjust last, Undo History 2.17 · SVG export 2.18 · start screen, hints 2.19 · culling 2.5 · render groups 1.15 (checked in 2.5) · inspector rules, Changed only, search 2.1, 2.4 · S1–S12 2.20 (★ the 16 §3 checklist) · ★ lint layers 2.0 |
| 3 | pen 3.3–3.4 · insert point 3.1, 3.5 · keep-shape delete 3.2 · point commands 3.6 · point modes, bend, rotated groups, box, lasso, grow/shrink, point snapping 3.1, 3.5 · proportional editing, falloff ring 3.7 · per-point values 3.8 · SVG import 3.10–3.13 · clipboard 3.14 · layer tree 3.9 · Done when 3.2, 3.3, 3.12, 3.13 · ★ 16 §3.2–3.3 checklist 3.15 |
| 4 | chips and sections 4.3 · Affect 4.4 · Repeat and Mirror 4.8 · path modifiers 4.9 · deform 4.10 · Clip, Blend, Spiral 4.11 · old nodes 4.12 · scatter, packing 4.13 · phyllotaxis 4.8 · Voronoi, contours 4.14 · smoothing 4.15 · Build, Time offset, Multiple strokes 4.16 · Curve2D 4.7 · GPU instancing, realise 4.2, 4.5 · shader cache 4.6 · exposed 4.17 · catalogs 4.20 · variations 4.19 · wave 1 4.21 · examples 4.22 · Viewport off 4.2–4.3 · next-step bar, badge 4.18, 1.22 · ★ 20,000-copy warning with Draft one click away 4.18 · Done when 4.19, 4.23 |
| 5 | Drive menu 5.3 · per copy 5.4 · time controllers, eases, spring 5.5 · Noise 5.6 · extras 5.6–5.7 · Falloff, Link, handles 5.8 · Formula 5.9 · Code 5.10 · GPU 5.11 (★ matrix test on GPU copies) · shape keys, flubber 5.12 · shared assets 5.13 · timeline 5.14 · curve editor 5.15 · markers, signals 5.16 · playback, scrub cache 5.17 · Mutate 5.18 · wave 2, examples 5.19 · 100k copies, loops 5.11, 5.20 |
| 6 | pencil 6.2–6.8 · checked booleans 6.9 (★ Paper re-check at 1.0 final) · live booleans 6.10 · outline, offset, flatten 6.11 · full style 6.13–6.18 · effects 6.12, 6.19 · SVG filters 6.20 · looks 6.21 · wave modifiers 6.22 · plotter 6.23 · PNG metadata, zip 6.24–6.25 · ≤ 2 frames 6.26 · suites 6.27 · ★ dependencies 6.0 |
| 7 | references 7.1–7.3 · flower hill 7.4 · graph mapping, value outputs 7.5 · dagre, Tidy 7.6 · graph panel 7.7 · node anatomy, shared selection 7.8 · Blender usability 7.9–7.10 · cook times 7.11 · Apply once 7.12 · packages, linked styles 7.13 · code modifiers 7.14 · code view 7.15 · p5 reads shapes 7.16 · relax and pack 7.17 · wave 3 7.18 · React Compiler 7.19 · ★ phase suites and budgets 7.20 |
| 8 | text tool 8.5 · HarfBuzz, linebreak, troika 8.1–8.3 · spacing 8.3 · axes 8.7 · fonts 8.0, 8.6 · on path 8.8 · letters as shapes 8.9 · three stacks, fixed capacity 8.10, 8.15 · emit from shapes 8.14 · CPU twin 8.13 · fixed step 8.11 · shader cache 8.12 (reuses 4.6) · presets 8.16 |
| 9 | select a copy 9.1 · overrides 9.2 · bake 9.3 · images, pica 9.4 · stipple, hatch 9.5 · shape builder, region fill 9.6 · G/R/S, B, A 9.7 · Q 9.8 · Feedback, backdrop 9.9 (★ the 3 deferred looks and true Glass, from 6-9) · convolve, Lighting 9.10 · motion presets, audio 9.11 · later modifiers 9.12 · PDF 9.13 · Lottie 9.14 · tracing 9.15 · simulations 9.16 · memory, leak 9.17 (extends 0.5) |

**Bullet with no step:** 19 Phase 4 "Uses" lists vpype, roughjs and concaveman, but no Phase 4 step uses them (vpype is a Phase 6 port). This was left for you to decide (U-6).

---

## 4. Changes made in this pass

- **All phases 2–9:** the "assumed names" blocks are replaced by "Uses from earlier phases" lists that cite step ids. Every reference now uses the §1 names.
- **phase-0:** the HUD cache line was added, and a note says the rotate stem disappears in 2.10.
- **phase-1:**
  - The perf paths moved to `src/lib/perf.ts`, and `features/viewport` became `features/canvas`.
  - `check:e2e` became `npm run gate`. 1.0 now extends 0.3's `old-projects.spec.ts` instead of adding a second fixture spec.
  - 1.18 uses the existing design-system `Dialog`.
  - It also received the gap sub-bullets listed in §2.
- **Built twice, now extended instead:**
  - 2.1 (0.7's Base UI parts); 2.5 (1.9's scene index); 2.7 (0.9's Z-click zoom);
  - 2.3 (0.18's palette field); 2.4 (0.15's artboard settings);
  - 6.9 (1.9's guard); 6.11 (1.10's clipper removal); 6.26 (1.19's 2-frame export);
  - 5.2 (1.7's dispatch table); 5.6 (1.11's `loopNoise`); 7.1 (1.1/1.12 references);
  - 8.12 (4.6's shader cache); 9.17 (0.5's leak test); 4.18 (1.22's badge).
- **Contradictions fixed:**
  - Key clashes: Alt+H for align vs the HUD; Shift+=/− and J/K are now scoped to Edit points.
  - Paper is kept out of the main bundle.
  - The 4.23 buffer size is 40 bytes (it said 24); the preset counts are 14 and 24.
  - The formula identifiers now match 19.
  - `sharp` became `final`.
  - `controllers/curve-editor` became `timeline/curve-editor.ts`; `modifiers/gpu` became `canvas/gpu`; `canvas/clock.ts` became `sketch-host/transport.ts`; `timeline/signals.ts` became `document/signals.ts`.
  - `doc.assets` for palettes became `sharedAssets`, and fonts are stored as hashed assets.
  - Particles became a `ParticlesObject`; `sim-clock` moved to `evaluator/`.
  - The 6.12 effects rule was reworded: new WebGL contexts open only in the workers.
  - The vtracer wasm moved out of the git-ignored `public/vendor/`.
- **README:** §4 is rewritten with the layering (pending) and every folder; it now links here.

---

## 5. Unresolved (needs your decision; DECISIONS.md was not edited)

| # | Item | Recommendation |
|---|---|---|
| C-1 | The core layer (2a) alone still forbids tools → canvas and canvas → evaluator; the worker must register modifiers, controllers, effects and particles | Add the engine layer (`evaluator`, `canvas`) and treat `*.worker.ts` as composition roots (README §4). Add it to DECISIONS next to 0-1 and 2a |
| U-1 | 7a: the package name, `@dagrejs/dagre` or `dagre` (19 §2 says "dagre") | `@dagrejs/dagre`; the plans use it, marked pending |
| U-2 | 4.5 draws GPU copies with Pixi in the evaluator worker, but `settled.ts` (1.14) is Canvas 2D, so a worker WebGL context counts against the ≤ 4 budget (1-E) | Decide at 4.5: share one worker context for copies and effects (6.12), and count it in 1.22 |
| U-3 | 9f (new): R is the Rectangle tool (2.7), but Blender uses R for rotate | G and S start directly; R rotates only during a G/S transform, or from Ctrl+K |
| U-4 | `paintAlong` (1.1) vs `paintMapping: 'within' \| 'across' \| 'along'` (6.1, which adds an upgrade rule) | Optional: use `paintMapping` in 1.1 now and drop 6.1's rule |
| U-5 | The 600 ms merge window (1.3) vs Penpot's nudge timing (2.9) | `mergeWindowMs` was added; pick the nudge value at 2.9 |
| U-6 | 19 Phase 4 "Uses" lists vpype, roughjs and concaveman, which no Phase 4 step uses | Move them to Phase 6 in 19 (or drop roughjs) |
| U-7 | The formula identifier list (5.9) drops `id` and `loop` to match 19's "only" list | Confirm, or widen 19 |
| U-8 | DECISIONS 3a should note that Paper is worker-only (a main-thread fallback needs a lazy load or the Penpot fit) | Add the note when 3a is decided |
| U-9 | `src/features/sketch-host/transport.ts` is the playback clock, but it sits in a plain feature that particles (8.11) and audio (9.11) read | Inject it from `app.tsx`, or move the clock into `canvas` (engine) at 5.17 |
| U-10 | `controllers/gpu/lut-texture.ts` (5.11) is used by particles (8.12) | Inject it through the worker entry (as written), or move it to `canvas/gpu/` |
