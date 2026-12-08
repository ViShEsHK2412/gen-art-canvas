# D — Animation systems research (2026-12-08)

Scope: the animation core of a JS-first 2D generative graphics app. It has a vector editor, a procedural node graph, user JS nodes and one shared document model. The things to animate are document objects, node params, JS params and shader uniforms.

Method: repos were cloned (`--depth 30 --filter=blob:none`) into `scratchpad/repos/<name>` and read with `git show HEAD:<path>` / `git ls-tree`. Several working trees were shared with other agents, so I avoided checkouts. Activity was checked with `git log` / `ls-remote`. npm `dist-tags`/`time` came from registry.npmjs.org. Licences were read from the LICENSE files and the per-package `package.json` files. Proprietary docs (Cavalry, the GSAP licence page) were read with WebFetch. Anything marked **(unverified)** came from memory or secondary sources and not from source code.

## 0. Vocabulary: six concerns that are often mixed up

| Concern | Question it answers | Examples |
|---|---|---|
| **Scheduling** | *When* does the next frame happen? Wall clock, rAF, a fixed-step virtual clock | Theatre `rafDrivers.ts`/`Ticker`, GSAP `_ticker`, CCapture `TimeWarp`, Motion Canvas `PlaybackManager` |
| **Timeline editing** | How does the user create and modify keys, curves, clips and ranges? | Theatre studio `SequenceEditorPanel`, Friction GUI, react-timeline-editor |
| **Value interpolation** | Given keys and *t*, what is the value? | Theatre `interpolationTripleAtPosition.ts`, Blender `fcurve_eval_keyframes`, Lottie `i`/`o` easing |
| **Frame evaluation** | Given *t*, compute all animated params, then the graph, then the scene | Theatre `SheetObject.getValues()`, RaveAnima `evaluate(doc,t)` |
| **Simulation update** | Step state(t-dt) → state(t). Path-dependent and not a pure function of *t* | Blender sim zones, Motion Canvas generator replay, Cavalry JS layers with globals |
| **Rendering / export** | Draw a frame, then encode it | Motion Canvas `Renderer.ts` + exporters, mediabunny, CCapture, Remotion |

**An animation *library* (GSAP, anime.js, Motion) mostly covers scheduling and interpolation of imperative tweens. An animation *editor* (Theatre studio, Friction, Cavalry) needs a serialisable, addressable data model for keys and curves, plus UI.** The user's app needs the editor-grade data model. It can borrow interpolation maths from anywhere.

---

## 1. Theatre.js — DEEP

- **URL:** https://github.com/theatre-js/theatre (TypeScript monorepo)
- **Licence (verified per package):**
  - Root `LICENSE` is Apache-2.0.
  - `packages/core/LICENSE` is Apache-2.0 (`"license": "Apache-2.0"`, `@theatre/core` 0.7.0 in repo).
  - `packages/dataverse` is Apache-2.0. So are `saaz`, `utils`, `r3f`, `react` and `theatric`.
  - **`packages/studio/LICENSE` is GNU AGPL v3** (`"license": "AGPL-3.0-only"`).
  - **`packages/app/LICENSE` is AGPL v3.** `sync-server` has no licence field.
  - npm: `@theatre/core` 0.7.2 (2024-05-19, Apache-2.0), `@theatre/studio` 0.7.2 (2024-05-19, AGPL-3.0-only).
- **Maintenance: stalled publicly.** The last commit on `main` is **2024-04-11, "Add the 1.0 notice"**. The README says: *"Theatre.js 1.0 is around the corner. We have temporarily moved development to a private repo… We'll push our work back… Terms and license will remain OSS."* After that there have been ~32 months with no public commits and no 1.0 release; the npm latest is still 0.7.2 from May 2024. The commits before the freeze (late 2023) built cloud features: teams and workspaces, auth, `saaz` (a CRDT-ish sync store with an IDB adapter), `sync-server` (Prisma + tRPC). Tags `before-removing-studio`, `last-timeflow` and `studio-works` show large restructures. Treat it as **dormant**.

### 1.1 Object model
- `Project` (`packages/core/src/projects/Project.ts`) → `Sheet` (`sheets/Sheet.ts`, `SheetTemplate.ts`) → `SheetObject` (`sheetObjects/SheetObject.ts`, `SheetObjectTemplate.ts`). Public wrappers are `TheatreProject`, `TheatreSheet` and `TheatreSheetObject`.
- Props are declared with prop-type configs (`packages/core/src/propTypes/index.ts`). The types are `compound`, `number`, `rgba`, `boolean`, `string`, `stringLiteral`, `file`, `image` and others. Each config carries `interpolate: Interpolator<T>` and `deserializeAndSanitize`. Notable details:
  - `_interpolateRgba` interpolates **in OKLab** (`linearSrgbToSrgb(oklabToLinearSrgb(interpolatedLab))`).
  - Booleans and strings default to `leftInterpolate`, which is a step.
- Persistent state (`packages/core/src/types/private/core.ts`):
  ```ts
  ProjectState_Historic { sheetsById: Record<SheetId, SheetState_Historic>; revisionHistory: string[]; definitionVersion }
  SheetState_Historic { staticOverrides: { byObject: Record<ObjectAddressKey, SerializableMap> }; sequence?: HistoricPositionalSequence }
  HistoricPositionalSequence { type:'PositionalSequence'; length?; subUnitsPerUnit?;   // fps snap grid
    tracksByObject: Record<ObjectAddressKey, { trackIdByPropPath: Record<PathToProp_Encoded, SequenceTrackId>;
                                               trackData: Record<SequenceTrackId, TrackData> }> }
  TrackData = BasicKeyframedTrack   // comment: future "MixedTrack [keyframes, expression, …]"
  BasicKeyframedTrack { type:'BasicKeyframedTrack'; keyframes: PointableSet<KeyframeId, BasicKeyframe> }
  ```
  `BasicKeyframe` (`types/public.ts` L496): `{id, value: SerializableValue, position: number, handles: [leftX,leftY,rightX,rightY], connectedRight: boolean, type?: 'bezier'|'hold'}`.
  - **Tracks bind to `(sheet, objectKey, encoded prop path)`.** This is the "parameter path binding" pattern the user needs. Only leaf (simple) props get tracks; compound props are sequenced through their leaves.
  - **One sequence per sheet.** There is no nesting or sequencing of sequences (no precomps), no NLA and no clips. `OnDiskState` is plain JSON (`studio.createContentOfSaveFile(projectId)` in `packages/studio/src/StudioStore/StudioStore.ts` L203).

### 1.2 Interpolation (traced)
`packages/core/src/sequences/interpolationTripleAtPosition.ts`:
1. `getSortedKeyframesCached(track.keyframes)`, then a linear scan to find the segment.
2. It caches a `{validFrom, validTo, der}` window, so the next frame only re-searches when *t* leaves the window.
3. A bezier segment uses `new UnitBezier(left.handles[2], left.handles[3], right.handles[0], right.handles[1])` from the `timing-function` package and calls `solver.solveSimple(localProgress)`.
4. The result is an `InterpolationTriple {left, right, progression}`. `SheetObject.getSequencedValues()` then calls `propConfig.interpolate(deserialize(left), deserialize(right), progression)`.

**Important design point:** Theatre handles are **normalised per segment** (0..1 time, 0..1 value progress), like CSS `cubic-bezier`. That is the same model Lottie uses (`i`/`o` easing handles, which the lottie-spec `easing-handle.json` defines as "0 means start time… 1 means time of next keyframe"). It is not the absolute-space tangent model of AE/Blender/Friction (`BezTriple.vec[3][3]`, `GraphKey::c0Clamped/c1Clamped`). The normalised model works for any interpolable type (colours, vectors) and maps 1:1 to Lottie. Its weakness is that tangents are not continuous across keys in value space, so "auto-smooth" handles need extra work in the editor.

### 1.3 Frame evaluation: dataverse
`packages/dataverse/src`: `Atom.ts`, `pointer.ts`, `prism/prism.ts`, `Ticker.ts`, `val.ts`, `pointerToPrism.ts`. It is a pull-based, lazily evaluated reactive graph. Prisms are memoised derivations that hot-update only while tapped (observed). `SheetObject.getValues()` (L62–) builds `defaults ⊕ initial ⊕ staticOverrides ⊕ sequenced` with `deepMergeWithCache`, ordered by how often each layer changes. Sequence position is `Sequence._positionD` (`sequences/Sequence.ts`). Setting `sequence.position = t` (setter L188) clamps to `[0,length]` and calls the playback controller's `gotoPosition`.

**Scheduling:** `rafDrivers.ts` `createRafDriver()` wraps a dataverse `Ticker`. The doc comment says manual ticking is supported *"for recording an animation, rendering to a file"*. So deterministic export works by setting `sequence.position` and then calling `rafDriver.tick()`. Playback controllers are `DefaultPlaybackController` and `AudioPlaybackController`.

**Trace:** `rafDriver.tick(t)` → `Ticker` flushes → `Sequence._positionD` changes → each tapped `interpolationTripleAtPosition` prism re-derives → `SheetObject.getValues()` deep-merge → `obj.onValuesChange(cb)` fires → the user's code writes into three.js/DOM → render.

### 1.4 Studio UI architecture (AGPL)
- `packages/studio/src/panels/SequenceEditorPanel/` has these parts:
  - `DopeSheet/Left` holds the tree rows (`SheetRow`, `SheetObjectRow`, `PropWithChildrenRow`, `PrimitivePropRow`).
  - `DopeSheet/Right` holds the keyframe rows (`BasicKeyframedTrack/KeyframeEditor/SingleKeyframeDot.tsx` and `BasicKeyframeConnector.tsx`), plus aggregate rows (`AggregatedKeyframeTrack/*`, `collectAggregateKeyframes.tsx`) that show compound/object-level keys.
  - `CurveEditorPopover/*` (`CurveSegmentEditor.tsx`, `EasingOption.tsx`) edits one segment's cubic-bezier with presets.
  - `GraphEditor/` (`GraphEditor.tsx`, `PrimitivePropGraph.tsx`, `KeyframeEditor/Curve.tsx`, `CurveHandle.tsx`, `GraphEditorDotScalar.tsx`, `GraphEditorDotNonScalar.tsx`) is the value-graph view. Non-scalar props are drawn as normalised 0..1 dashes.
  - `FrameGrid`, `FocusRangeCurtains`, `LengthIndicator`, `KeyframeSnapTarget`.
- The state store is `StudioStore.ts`: an Atom plus immer drafts with `historic` (undoable) / `ahistoric` / `ephemeral` partitions, backed by `@theatre/saaz`. It is React 18 with styled-components.
- **This UI is a good study reference.** It shows aggregate keyframes for compound props, multi-select drag with snap, per-segment curve popovers and a focus range. Copying its code would bring AGPL-3.0 obligations (network-use clause). Since 1.0 is not public, the licence of any future studio is unknown.

### 1.5 Strengths / weaknesses / verdict
- **Strengths:**
  - A clean addressable model (object key + prop path → track).
  - Typed prop schema with per-type interpolators (OKLab colour).
  - JSON on-disk state.
  - A lazy reactive evaluation that touches only observed props.
  - Explicit hooks for a manual rafDriver.
  - A mature UX for the dope sheet and the curve popover.
- **Weaknesses:**
  - The public repo is dormant (32 months).
  - Studio is AGPL.
  - Only `BasicKeyframedTrack`: no expressions, no clips or nesting, one sequence per sheet.
  - Values are pushed into Theatre-owned objects (`sheet.object(key, props)`), so Theatre wants to *own* the parameter store. That conflicts with "ONE shared document model".
  - No simulation concept, no time remapping, no per-track loop/cycle modifiers.
  - Prisms + deep-merge allocate per frame (the source comments admit GC pressure).
- **Reuse verdict: do not adopt it as the core. Study the studio UI. Optionally borrow ideas (or small Apache-2.0 snippets) from `interpolationTripleAtPosition.ts`, the prop-type interpolators and `dataverse` concepts.** Build your own track model that lives *inside* your document.

---

## 2. Motion Canvas (+ Revideo)

- **URL:** https://github.com/motion-canvas/motion-canvas (TypeScript)
- **Licence:** Root MIT. `packages/{core,2d,ui,player,vite-plugin,create}` are MIT. **`packages/ffmpeg` is declared `"GPLv3"` in its package.json** (it has no separate LICENSE file).
- **Maintenance:** **Dormant.** The last feature commits are from 2025-02-16. Since then there has been one commit, on 2026-07-02 ("refactor(docs): update domain"). The npm latest is `@motion-canvas/core` 3.17.2 (2024-12-14).
- **Architecture:**
  - **Scenes are generator functions.** `scenes/GeneratorScene.ts`: `reset()` re-creates `this.random = new Random(this.meta.seed.get())` and `this.runner = threads(() => this.runnerFactory(view))`. `next()` advances the generator one frame.
  - **Threads:** `threading/{threads,spawn,join,cancel}.ts` and `flow/{all,any,chain,delay,loop,sequence,every}.ts` handle concurrency.
  - **Tweens:** `tweening/tween.ts` is `function* tween(seconds, onProgress)`. It loops `while (endTime > thread.fixed) { onProgress((thread.fixed-start)/seconds); yield; }`. Time is the **thread's fixed frame time**, not the wall clock.
  - **Signals:** `signals/createSignal.ts`, `SignalContext.ts`, `createComputed.ts`, `DependencyContext.ts`. A signal holds a value *or* a function (lazy computed). `signal(value, duration, timingFn)` returns a tween generator via `SignalContext.tween/tweener`.
- **Determinism and seeking (traced):** `app/PlaybackManager.ts::seek(frame)` works like this. If `frame <= this.frame` (seeking backwards), it does `findBestScene`, then `currentScene.reset()`, then `while (this.frame < frame) await this.next()`. **Seeking backwards replays the scene from its first frame.** That only works because everything (including `Random`) is a pure function of frames-since-scene-start. This is "checkpoint at scene boundary + re-simulate", and it is the simplest correct deterministic-scrub strategy. The cost is O(frames since scene start) per backward seek. Scene boundaries act as natural checkpoints. `recalculate()` pre-runs every scene to learn durations and time events.
- **Export:** `app/Renderer.ts::run()` seeks to `from`, calls `exporter.start()`, then loops `playback.progress()` → `exportFrame()` → `exporter.handleFrame(canvas, frame, …)` → `exporter.stop()`.
  - Exporters: `app/ImageExporter.ts` (PNG/JPEG/WebP sequence via the Vite dev server) and `packages/ffmpeg` (`client/FFmpegExporterClient.ts` sends frames, `server/FFmpegBridge.ts` + `ImageStream.ts` pipe them into a native ffmpeg process). There is no WebCodecs exporter in this repo.
- **Editor:** `packages/ui` is Preact (`Editor.tsx`, `signals/`). The timeline shows *time events* (`scenes/timeEvents`: named `waitUntil` markers you drag to retime code). It is not a keyframe editor; animation is authored in code.
- **Strengths:**
  - Truly deterministic frame-stepped export.
  - Elegant generator choreography.
  - A seeded RNG per scene.
  - The "retime code via draggable events" idea is clever.
- **Weaknesses:**
  - Code is the source of truth, with no keyframe document. Every change triggers a hot reload and re-run.
  - Backward-seek cost grows with scene length.
  - Imperative generators cannot be inspected or edited as data, and cannot round-trip to Lottie.
  - The project is dormant.
- **Verdict:** Study it. Adopt the *seeded, frame-indexed determinism* and the *scene-checkpoint replay* ideas. Possibly offer a "generator script node" in the user's app as one kind of JS node, but don't build the core on it.

**Revideo** — https://github.com/redotvideo/revideo. Package URLs now say `midrender/revideo`, and the README says it is "the engine behind Midrender". The licence is MIT (the LICENSE still reads "Copyright (c) 2022 motion-canvas"). It is **active**: v0.11.0 released 2026-07-09 and the last commit was 2026-07-15. It is a fork of Motion Canvas focused on headless rendering: `packages/renderer` (puppeteer ^25), `packages/cli`, `player-react` and `telemetry`. It decoupled editor plugin injection from core for headless renders (#392). It is useful as a reference for headless or server rendering of a generator-scene engine. The data model is the same code-first one, so the verdict is the same as for Motion Canvas.

---

## 3. GSAP

- **URL:** https://github.com/greensock/GSAP (JS). v3.15.1 (commit 2026-11-03, npm 2026-11-04). The repo is a release mirror (`src/`, `dist/`, `esm/`, `types/`); `src/gsap-core.js` is the core.
- **Licence:** `package.json` `"license": "Standard 'no charge' license: https://gsap.com/standard-license."` **This is not an OSI licence.** The repo has no LICENSE file. The Standard License (effective 2025-04-30, last modified 2025-05-30, fetched today) says:
  - Webflow grants a non-exclusive licence "solely for Permitted Uses".
  - **Prohibited Use:** *"any implementation and/or use of GSAP Products in tools that allow users to build visual animations without code"* that *"competes with Webflow's visual animation building capabilities."*
  - **Competitive Products:** *"any software, tool, or service that enables users to create, edit, or manage animations through a visual interface."*
  - No reverse engineering for competitive products.
  - Webflow may amend the terms; continued use counts as acceptance.
  - **The user's app is, by definition, a visual animation editor, so embedding GSAP as its animation engine is squarely in the prohibited zone without written consent.** (Users' *own exported code* using GSAP is a separate question. Even so, an export target that emits GSAP code is risky.)
- **Timeline model:** `Animation` → `Tween`/`Timeline` form a doubly linked child list (`_first/_last`, `_start`, `_ts` timeScale). `_globalTimeline` is the root and `_ticker` (L886) drives it. `lagSmoothing(threshold, adjustedLag)` (L949) adjusts the start time when frames lag. `autoSleep: 120`.
- **Deterministic driving:**
  - Yes, it can be stepped deterministically. Create the timeline `paused:true` (or `gsap.ticker.remove(gsap.updateRoot)` / `lagSmoothing(0)`), then call `tl.totalTime(t)` / `tl.seek(t)` / `tl.progress(p)` once per export frame. `totalTime(totalTime, suppressEvents)` is defined at L1188 (Animation) and L1779 (Tween).
  - Caveats: from-tweens and function-based values are resolved lazily on first render (`_initTween`, "lazy" rendering), so state depends on the render order the first time. `onUpdate` callbacks with side effects break purity. Nested timelines are fine.
- **Why it should not be the core:**
  1. The licence forbids it for this product category.
  2. Tweens target live JS objects and capture start values at init time. There is no serialisable, path-addressed keyframe document that an editor can own.
  3. There is no curve or graph data model; easing is a function name.
  4. Imperative overwrite logic (`overwrite`, `killTweensOf`, L2220/L2424) assumes a runtime, not authoring.
  5. It has no simulation, caching or expressions.
- **Verdict:** Do not use it in the product. Easing *formulas* are public maths, so reimplement them.

---

## 4. Lottie: lottie-web, dotlottie-web, spec

### lottie-web
- **URL:** https://github.com/airbnb/lottie-web (JS). Licence MIT (`LICENSE.md`, "Copyright (c) 2015 Bodymovin").
- **Maintenance:** The last commit is **2024-11-19** ("version 5.13.0"). npm `lottie-web` 5.13.0 is dated 2025-05-21. **Effectively in maintenance limbo** (about two years without commits). I did not verify whether the repo is formally archived.
- **What it implements (from source tree):**
  - Renderers: SVG, Canvas, HTML.
  - Text elements: `player/js/elements/TextElement.js` plus SVG/CV/H variants.
  - Shape modifiers: `utils/shapes/{TrimModifier, RepeaterModifier, RoundCornersModifier, PuckerAndBloatModifier, ZigZagModifier, OffsetPathModifier, MouseModifier}.js`.
  - SVG effects: `elements/svgElements/effects/{SVGDropShadowEffect, SVGGaussianBlurEffect, SVGTintEffect, SVGTritoneFilter, SVGProLevelsFilter, SVGFillFilter, SVGStrokeEffect, SVGMatte3Effect, SVGTransformEffect}.js`.
  - **Expressions:** `utils/expressions/ExpressionManager.js` L440 runs `eval('[function _expression_function(){' + val + ';scoped_bm_rt=$bm_rt}]')`, with `seedrandom(BMMath)` (L12/26), and provides `wiggle`, `loopOut` and `valueAtTime`. This means **arbitrary JS execution**, a security concern.

### dotlottie-web
- **URL:** https://github.com/LottieFiles/dotlottie-web (TS wrapper + WASM). MIT ("Copyright (c) 2023 LottieFiles.com"). `@lottiefiles/dotlottie-web` 0.83.2 (npm 2026-11-12). **Very active** (commits 2026-12-07).
- **How it works:** `.gitmodules` points to `deps/dotlottie-rs` (Rust). `packages/web/src/{core,webgl,webgpu}/dotlottie-player.wasm` ships three builds: software, WebGL2 and WebGPU. `BUILD_SYSTEM.md` documents `make wasm`, `wasm-webgl` and `wasm-webgpu`. It ticks with `_dotLottieCore.tick(dt)` / `sm_tick(dt)` (state machines) and also exposes set-frame.
- **ThorVG link:** The renderer inside dotlottie-rs is **ThorVG**. That comes from dotlottie-rs's documentation and is **(unverified in this clone; dotlottie-rs was not cloned)**. The local ThorVG clone (last commit 2026-12-07) has `src/modules/lottie/` with `tvgLottieModel.h` structs. These include `LottieTrimpath`, `LottieRepeater`, `LottieOffsetPath`, `LottiePuckerBloat`, `LottieZigZag`, `LottieRoundedCorner`, `LottieText`/`LottieTextRange`/`LottieTextFollowPath`, `LottieMask`, `LottieFx{Fill, Stroke, Tint, Tritone, DropShadow, GaussianBlur, Custom}`, `LottieSlot` and `LottieAudio`. `tvgLottieExpressions.cpp` uses a vendored **JerryScript** (`src/modules/lottie/jerryscript/`), so expressions run in a sandboxed engine and not through `eval`.

### Lottie spec (Lottie Animation Community)
- **URL:** https://github.com/lottie/lottie-spec. Tag `1.0`. Commits are active (2026-05-29 "Add rounded corners modifier"; 2026-05-21 metadata and `op` exclusive semantics).
- **Schema content** (`docs/schema/...`):
  - Layers: precomposition, shape, solid, image, null.
  - Shapes: rectangle, ellipse, polystar, path, group, fill, stroke, gradient-fill, gradient-stroke, transform, **trim-path**, **pucker-bloat**, **rounded-corners** (newly added), stroke-dash.
  - Helpers: mask and matte (`tt`/`tp`), slots, markers, metadata.
  - Properties: bezier / position (spatial tangents) / color / gradient / vector keyframes with `i`/`o` easing handles and hold.
- **Not in the spec:** text layers, repeater, zig-zag, offset path, effects, expressions. `docs/specs/format.md` L30: *"A commonly used extension to the format outside of the spec is 'expressions'… Support… dependent on the renderer."*
- **lottie-docs** (https://lottiefiles.github.io/lottie-docs/) documents the wider de-facto format, including text, effects and expressions. I did not fetch it in this pass; the knowledge here comes from prior familiarity **(unverified)**.

### Lottie feature-support matrix (for export planning)

| Feature | Lottie spec 1.0 (lottie/lottie-spec) | lottie-web 5.13 | ThorVG / dotlottie-web | Skottie (Skia) | Export-feasibility note for the user's app |
|---|---|---|---|---|---|
| Shape layers: rect/ellipse/star/path/group | ✅ | ✅ | ✅ | ✅ | Map vector-editor primitives directly |
| Fill / stroke / dash / gradients (linear, radial) | ✅ | ✅ | ✅ | ✅ | Mesh, conic and freeform gradients ✗, so bake or rasterise |
| Transform + parenting (`parent`) | ✅ | ✅ | ✅ | ✅ | Parenting maps well; the separate-dimension `p` is supported |
| Keyframes: per-segment bezier `i`/`o`, hold, spatial tangents | ✅ | ✅ | ✅ | ✅ | **Use the same normalised-per-segment easing model internally for 1:1 export** |
| Trim paths | ✅ | ✅ | ✅ | ✅ | |
| Rounded corners, pucker/bloat | ✅ (recent) | ✅ | ✅ | ✅ | |
| Repeater | ✗ (not in spec) | ✅ | ✅ | ✅ | De-facto support; or bake into copies |
| Zig-zag, offset path | ✗ | ✅ | ✅ | ✅ (mostly) **(unverified)** | Or bake into a path |
| Masks (add/sub/intersect, feather) | ✅ (mask helper) | ✅ (feather partial) | ✅ | ✅ | Feather support differs |
| Track mattes (alpha/luma, inverted) | ✅ (`tt`/`tp`) | ✅ | ✅ | ✅ | |
| Precomps + time remap | ✅ precomp; `tm` **(unverified in spec)** | ✅ | ✅ | ✅ | Nested sequences map to precomps |
| Image layers | ✅ | ✅ | ✅ | ✅ | Use for rasterised node-graph output |
| Text layers / animators / text on path | ✗ | ✅ (glyphs or fonts) | ✅ (`LottieText`, `TextRange`, `TextFollowPath`) | ✅ | Convert text to outlines for safety |
| Layer effects (blur, drop shadow, tint, tritone, fill, stroke, levels) | ✗ | partial (SVG renderer) | partial (`LottieFx*`) | partial | No shader uniforms; GLSL effects must be baked |
| Blend modes | ✅ (constants) | partial (SVG/canvas) | ✅ **(unverified)** | ✅ | |
| Expressions (AE JS) | ✗ (renderer-dependent) | ✅ via `eval` (security risk) | ✅ via JerryScript | partial **(unverified)** | **Do not export expressions: bake them to keyframes per frame** |
| Slots / theming | ✅ (`slot.json`) | ✗/partial **(unverified)** | ✅ (`LottieSlot`) | partial | Map "exposed params" to slots |
| State machines / interactivity | ✗ | ✗ | ✅ (dotLottie `sm_tick`) | ✗ | dotLottie-specific |
| Procedural / generative geometry, particles, sims, custom JS nodes, shaders | ✗ | ✗ | ✗ | ✗ | **Must bake** to per-frame path keyframes (shape `ks` keyframes) or image sequences. This is expensive, so plan a "Lottie-safe subset" lint |

**Export conclusion:** Export the vector-editor subset natively (shapes, transforms, trim, masks, mattes, precomps, per-segment bezier easing). Anything procedural (graph output, JS nodes, noise, sims, shaders) gets **baked** into per-frame shape keyframes or an image layer, with a warning panel. Glaxnimate's `src/core/glaxnimate/io/lottie/validation.cpp` (e.g. the "Images are not supported" Discord-sticker validator) is a model for a capability linter.

---

## 5. Frame capture and encoding

### CCapture.js
- **URL:** https://github.com/spite/ccapture.js. MIT ("2012-2026 Jaume Sanchez Elias"). **Revived:** v2.0.0 was released 2026-07-27 ("v2: ground-up rewrite (ES modules, WebCodecs, GPU motion blur)"), after a gap from 2020 to 2026.
- **How it hijacks time:** `src/TimeWarp.js` replaces `requestAnimationFrame`/`cancelAnimationFrame`, `setTimeout`/`clearTimeout`, `performance.now` (via `defineProperty`), `Date.now`/`getTime` (gated by `hookDate`) and `HTMLMediaElement.prototype.currentTime`/`play`, all with a virtual clock (`Date.now = () => tw.dateStart + tw.frameTime`).
- **Encoders:** `src/encoders/{WebCodecsEncoder, WebMEncoder, GIFEncoder, GifskiEncoder, PNG/JPG/WebP, Tar, Batch}.js`. It vendors `third_party/mp4-muxer.mjs` and `webm-muxer.mjs`. It also offers `MotionBlur.js`/`GPUMotionBlur.js` (sub-frame accumulation).
- **Verdict:** Useful *only* for capturing third-party or user code that reads wall-clock time. Your own engine should never need it, because it should be driven by explicit `t`. **Provide a `TimeWarp`-like shim inside the JS-node sandbox** so user code calling `performance.now()` or rAF stays deterministic. Its motion-blur sub-frame accumulation idea is worth copying.

### mediabunny
- **URL:** https://github.com/Vanilagy/mediabunny (TS). **MPL-2.0** (file-level copyleft: modified mediabunny files must stay MPL; your code is unaffected). v1.66.5 (npm 2026-11-26), very active (2026-12-04). It succeeds mp4-muxer and webm-muxer by the same author.
- **API:** `src/media-source.ts` provides `CanvasSource`, `VideoSampleSource`, `EncodedVideoPacketSource`, `AudioBufferSource` and `MediaStreamVideoTrackSource`, plus `output.ts`/`muxer.ts`/`encode.ts`. Subpackages include `aac-encoder`, `mp3-encoder`, `flac-encoder`, `prores` and `server`.
- **Verdict:** **Recommended export backend.** Use WebCodecs `VideoEncoder` through mediabunny `CanvasSource`, with frames pushed at explicit timestamps (`add(timestampSec, durationSec)`) after deterministic evaluation. Fall back to a PNG sequence/ZIP or ffmpeg.wasm only for codecs WebCodecs lacks.

### Remotion
- **URL:** https://github.com/remotion-dev/remotion. **Not OSS:** `LICENSE.md` is the "Remotion License". It is free for individuals, for-profits with **≤3 employees** and non-profits; a paid Company License is needed otherwise. Disallowed: *"copy or modify Remotion code for the purpose of selling… your own derivate of Remotion."* The npm licence field is `SEE LICENSE IN LICENSE.md`. It mentions a licence change coming in Remotion 5.0 (PR #3750). It is very active (v4.0.549, 2026-12-07; commits today on a `web-renderer`).
- **Model:** React components are a pure function of `useCurrentFrame()`. Rendering runs headless Chrome per frame (and now an in-browser web-renderer). Concept to adopt: **frame → pure render function**. Do not take its code.

### timecut / puppeteer capture
timecut (and timesnap) inject a virtual-time script similar to CCapture into a puppeteer page and screenshot each frame **(not cloned; unverified current status, likely unmaintained)**. Revideo's `packages/renderer` (puppeteer ^25) is the maintained modern example of headless per-frame capture. Use this route only for server or CLI batch export.

---

## 6. RaveAnima and My Motion Studio (small projects, inspected honestly)

### RaveAnima
- **URL:** https://github.com/vibecoderkz/raveanima. It exists. MIT ("Copyright (c) 2026 Dias Zhumagaliyev"). **4 commits (2026-10-19 → 10-20), 120 files.** `CLAUDE.md` and `.claude/launch.json` suggest it was built with heavy AI assistance. It describes itself as a "clean-room alternative to Rive".
- **Contents:** `packages/core/src/{types, animation, easing, props, lottie, statemachine, render, commands, editor, svg-import}.ts`, `packages/headless` (CLI + **MCP server** `mcp.ts`, `@napi-rs/canvas` render, ffmpeg) and `apps/desktop` (Tauri + React).
- **Model** (`types.ts` L163-): `Keyframe {time; value: unknown; ease: EasePreset | {cubic:[x1,y1,x2,y2]}}`, `Track {nodeId; prop: "transform.x"|"fill.color"|"points"…; keys}` and `Animation {id; name; duration; loop: none|loop|pingpong; tracks}`. There is also a Rive-like `StateMachine`.
- **Evaluation:** `animation.ts` (66 lines). `evaluate(doc, t)` → `clone(doc)` → for each track `setProp(node, track.prop, interpolate(a,b,applyEase(ease,p)))`. Its comment says: *"The source document is never mutated, so the editor keeps the authored 'rest pose'."* `lottie.ts` (382 lines) exports to Lottie.
- **Assessment:** It is a tiny but *architecturally correct* illustration of path-bound tracks over a JSON document, a non-destructive evaluate-into-copy step and Lottie export. Its weaknesses: a full document clone per frame, a linear key search, no graph editor maths, no expressions or sims, and it is very young. **Usefulness: a reference sketch only.** The idea of exposing "every edit as a typed command (zod) usable by UI, CLI and MCP" is worth noting for agent-drivability.

### My Motion Studio
- **URL:** https://github.com/rodolphe37/my-motion-studio. It exists. MIT ("Copyright (c) 2026 rodolphe37"). 36 commits (2026-07 to 2026-08-29), v0.4.1, React 19 + three.js PWA, 86 files, French/English.
- **Animation:** `src/lib/animation.ts` (117 lines) has `ease(t, EasingType)`, `lerp/lerpVec2/lerpVec3/lerpColor`, `findKeyframePair` and `getAnimatedProperty(layer, prop, time)`. Keyframes are stored per layer (`types.ts` `Keyframe {…easing: EasingType}`).
- **Export:** `ExportModal.tsx` records video with `canvas.captureStream(fps)` + **`MediaRecorder` (real time, non-deterministic)** and encodes GIF frame by frame with `gifenc`.
- **Assessment:** A hobby or demo-grade app. It has no bezier graph editing and no deterministic video export. **Usefulness: low.** It is a counter-example for export, since MediaRecorder drops and jitters frames.

---

## 7. Additional systems (brief)

### Friction
- **URL:** https://github.com/friction2d/friction. C++/Qt, a fork of enve. **GPL-3.0** (`LICENSE.md`). Active: last commit 2026-11-13, tags up to `v1.0.0-rc.3`.
- **Animators:** `src/core/Animators/{animator, graphanimator, qrealanimator, qrealkey, graphkey, qcubicsegment1danimator}.*`. `GraphKey` stores absolute-space control points (`c0Clamped()`/`c1Clamped()`, `CtrlsMode` smooth/symmetric/corner), which is the AE/Blender style.
- **Value pipeline:** `QrealAnimator::getBaseValue(relFrame)` gives keys; `getEffectiveValue(relFrame)` gives keys plus the expression.
- **Expressions:** `src/core/Expressions/expression.h` stores `Expression(definitionsStr, scriptStr, PropertyBindingMap bindings, unique_ptr<QJSEngine>, QJSValue eEvaluate)`. That is three parts: **bindings** (named references to other properties, plus a `FrameBinding` for time), **definitions** (helper JS) and **script**. Presets ship as `.fexpr` (`easeInBack`, `clamp`, `copyX`…).
- **Takeaway:** This is the right shape for expressions: an explicit declared-dependency binding map, which gives an analysable DAG, plus a JS body evaluated in an isolated engine. It is GPL, so study only.

### Glaxnimate
- **URL:** https://invent.kde.org/graphics/glaxnimate. The GitLab repo is archived and says "developed at invent.kde.org". C++/Qt, **GPL-3.0**. Active: real commits 2026-11-14 and translation syncs 2026-12-07.
- **Lottie I/O:** `src/core/glaxnimate/io/lottie/{lottie_exporter.hpp, lottie_importer.hpp, lottie_format.cpp, lottie_html_format.cpp, validation.cpp, cbor_write_json.cpp}`. It is the best open reference for mapping an editor model to and from Lottie, including the validation and lint pass. Study only (GPL).

### Synfig
- **URL:** https://github.com/synfig/synfig. C++, GPL (LICENSE header "GNU GENERAL PUBLIC LICENSE"). Active (2026-12-07).
- **Concept:** "ValueNodes". Any parameter can be *converted* into a node (linear, add, scale, random, reference, exported/linked value), and animated params are `ValueNode_Animated` waypoints. This is a historical precedent for "**every parameter is either constant, animated or driven by a node**", which is exactly what the user's unified model needs. Internal file paths were not inspected **(unverified)**.

### Blender (F-curves, drivers, sim zones)
Local clone, HEAD 2026-12-08.
- **Keys:** `DNA_anim_types.h` `struct FCurve`, `ChannelDriver`, `DriverVar` and `FModifier` (noise, cycles…). `DNA_curve_types.h` `struct BezTriple { float vec[3][3]; … }` stores absolute-space handles.
- **Evaluation:** `blenkernel/intern/fcurve.cc` `evaluate_fcurve()` (L2444) → `fcurve_eval_keyframes()` (L2350). `BKE_fcurve_correct_bezpart()` (L1434) clamps handles so the curve stays a function of time.
- **Animation layers:** The new layered Action system lives in `animrig/` (`ANIM_action.hh`, `ANIM_evaluation.hh`, `ANIM_nla.hh`) and binds via RNA paths. That is the same "parameter path" idea as Theatre's prop path.
- **Drivers:** `fcurve_driver.cc` uses a **fast "simple expression" evaluator** `BLI_expr_pylike_eval` (`driver_evaluate_simple_expr`, L1135) and falls back to full Python (slow, sandbox-sensitive). **Lesson: ship a tiny safe expression subset with a fast path, and run full JS only when needed.**
- **Simulation zones:** `BKE_bake_geometry_nodes_modifier.hh` defines `enum class CacheStatus { Valid, Invalid, Baked }`, `FrameCache {SubFrame frame; BakeValues values}`, `PrevCache` (prev-step only), `NodeBakeCache { Vector<unique_ptr<FrameCache>> frames; … }` and `SimulationNodeCache`.
- **Sim-zone frame logic** (`modifiers/intern/MOD_nodes.cc` `NodesModifierSimulationParams`, ~L1200-1400):
  - Baked: `read_from_cache` (exact frame → `read_single`; between cached frames → `read_interpolated`).
  - Not baked, frame cache empty and *t* is outside the range: pass-through. At the start frame, initialise.
  - If only an earlier frame exists and *t* is after it, step from the previous cached state with `delta_time = min(max_delta_frames, real_delta)/fps`. **If `real_delta_frames != 1`, mark the cache `Invalid`.** So jumping ahead simulates one big step, and the result is flagged as not-ground-truth.
  - Scrubbing backwards reads the nearest cached frame and never re-simulates. Edits invalidate the cache, and baking freezes it.
- **This is the model to copy for the user's stateful sims.**

### Cavalry
Proprietary; docs at https://cavalry.studio/docs/. Read by WebFetch.
- **Connections:** *"An attribute can have several outputs but can only have one input."* *"An animation curve (keyframes) is considered an input."* Connecting another input to a keyframed attribute *"will replace the animation curve meaning any keyframe data will be lost."*
- **Behaviours:** These are layers that output values (Value, Oscillator, Noise, Stagger, Behaviour Mixer, Mesh Solver…) and are wired through connections.
- **JavaScript layers:** JavaScript Utility, JavaScript Shape, JavaScript Deformer, JavaScript Emitter and JavaScript Modifier. *"JavaScript Layers run every frame."* Inputs are dynamic attributes (`n0`, `n1`…) typed Double, Int, Bool, String, Color, Point Data, Asset, Layer…; `ctx.index`, `ctx.count`, `ctx.layerId` and `ctx.attributeId` identify the requester. The docs advise using `var` for globals because the script is re-run and globals persist, which is **a determinism hazard on scrubbing**. The deformer has a `def.` module; Utility has a `cavalry.` module. Docs pages: `/docs/nodes/general/javascript-layers/`, `/docs/nodes/behaviours/javascript-deformer/`, `/docs/tech-info/scripting/deformer-module/`, `/docs/getting-started/key-concepts/connections/`.
- **Takeaway:** Cavalry is the closest commercial analogue to the user's vision: every attribute is a port, and keyframes are just one kind of input. I could not confirm in the docs how Cavalry handles stateful JS when scrubbing **(unverified)**.

### anime.js
https://github.com/juliangarnier/anime. MIT. **v5.0.0 was released 2026-12-01**, so v4 is superseded. `src/{timeline, timer, engine, animatable, easings, waapi, svg, text, draggable, layout, scope}`. It is a runtime tween library: good easing and spring code (MIT, so liftable), but it has no editor data model. Verdict: cherry-pick easing and spring maths only.

### Motion (motion.dev)
https://github.com/motiondivision/motion. MIT. `motion` 15.0.1 (2026-12-04). It offers a hybrid WAAPI/JS engine, `MotionValue`s and springs, and is UI-animation oriented. It is not an authoring timeline. Verdict: not for the core. Its spring and inertia maths are a reference.

### Timeline UI components
- **@xzdarcy/react-timeline-editor** (https://github.com/xzdarcy/react-timeline-editor): MIT. 1.0.0 (2026-01-25), and a stability fix commit on 2026-12-06. A clip/action-row timeline (`editorData: rows → actions {start, end, effectId}`) in React. Good for **clip/sequence lanes**, but it has no curves or graph editor.
- **animation-timeline-js** (https://github.com/ievgennaida/animation-timeline-control; the npm name is `animation-timeline-js`, and the `…-js` GitHub URL 404s): MIT. Last commit 2024-07-22 (v2.3.5). A canvas keyframe-row dope sheet with no curves. Quiet.
- **Verdict:** Neither offers a graph/curve editor. **Build the dope sheet and graph editor in-house**, using Theatre's studio as the UX study. react-timeline-editor is acceptable for a clip/sequence lane if you use React.

---

## 8. Cross-cutting lessons

1. **Path-bound tracks over the document** (Theatre `trackIdByPropPath`, Blender RNA paths, RaveAnima `prop: "transform.x"`) is the universal pattern. It lets one track system animate anything addressable, including node params, JS params and shader uniforms, *if* they live in the same document.
2. **Evaluate non-destructively.** Authored "rest" values stay in the document, and animated values are computed into a per-frame *evaluated layer* (Theatre's deep-merge layers, RaveAnima's clone, Blender's evaluated depsgraph copy).
3. **Easing representation:** use normalised per-segment beziers (Theatre/Lottie/CSS) for interop and non-scalar types. Optionally add absolute-tangent mode for scalars, which gives a better graph editor and auto-smooth (Blender/Friction/AE). Lottie needs the normalised form, which can be derived from absolute tangents per segment.
4. **Determinism needs:** an explicit time argument, a seeded RNG keyed by (node id, frame, seed), no wall-clock access in user code (a TimeWarp shim), and fixed-step sims with caches.
5. **Expressions:** declared bindings (Friction), a safe fast subset (Blender pylike), and full JS in a sandbox (ThorVG chose JerryScript over lottie-web's `eval`).

---

## Animation recommendation

### A. Ownership: build your own core
- **Do not adopt Theatre.js as the core.** It wants to own the prop store, has no expressions, clips or sims, and its public repo has been dormant since April 2024. The studio is AGPL.
- **Study** Theatre's studio UX (dope sheet aggregate rows, curve popover, graph editor) and its `interpolationTripleAtPosition` segment-window cache. Small Apache-2.0 pieces may be reused with attribution, e.g. prop-type interpolators and OKLab colour lerp.
- **Do not use GSAP**: the licence prohibits visual animation builders, and it has no document model.
- Use **mediabunny** (MPL-2.0) + WebCodecs for export, **ThorVG/dotlottie-web** or lottie-web for Lottie *preview and validation*, and lift MIT easing and spring maths (anime.js, Motion) as needed.

### B. Data model (inside the ONE shared document)
```ts
type ParamPath = string  // e.g. "node:42/params/radius", "shape:7/transform/position", "node:9/uniforms/uTint", "jsnode:3/params/speed"
type Driver =
  | { kind:'const' }                                     // value lives in the doc (rest value)
  | { kind:'keys';  trackId: TrackId }
  | { kind:'expr';  exprId: ExprId }                     // optional base track it can read as `value`
  | { kind:'link';  from: ParamPath; map?: CurveId }     // Cavalry-style connection / Blender driver var
  | { kind:'graph'; nodeId; port }                       // driven by procedural graph output
interface Track { id; target: ParamPath; valueType: 'number'|'vec2'|'color'|'path'|'bool'|'enum'|…;
  keys: Keyframe[] /* sorted, ids stable */; pre/postInfinity: 'hold'|'cycle'|'cycleOffset'|'pingpong'|'linear';
  modifiers?: CurveModifier[] /* noise, stepped, cycles — Blender FModifier analogue */ ; muted?; locked? }
interface Keyframe { id; t: Frames|Seconds (rational recommended: frame + subframe); value;
  interp: 'bezier'|'linear'|'hold'; outEase:[x,y]; inEase:[x,y];   // normalized per-segment (Lottie/Theatre/CSS)
  tangentMode?: 'auto'|'aligned'|'free'|'flat'; spatialIn?/spatialOut? /* position paths, Lottie ti/to */ }
interface Clip /* sequencing */ { id; source: SequenceId; start; in; out; speed; timeRemap?: TrackId; loop }
interface Sequence { id; fps; duration; tracks: TrackId[]; clips: Clip[]; markers }  // nestable = Lottie precomps
interface SimNode { id; stateSchema; seed; stepHz /*fixed*/; startFrame; cache: SimCachePolicy }
```
- Every animatable parameter, whether it belongs to a vector object, a node, a JS node or a shader uniform, is declared with a **typed schema**. That schema carries `interpolate`, `lottieMapping?` and `uniformPacking?`. A single registry resolves `ParamPath → (getter, setter, type)`.
- Rule (from Cavalry): **one input per param** (const | keys | expr | link | graph). An expression can read its own base keys, AE-style `value`.
- Undo/redo and collaboration act on this document, including keys. The evaluated values are never persisted.

### C. Per-frame evaluation order (pure function of `(doc, t)` except sims)
1. **Time.** Resolve global frame *t* → per-sequence local time (clips, speed, time remap, loops). Use rational or integer frame + subframe to avoid float drift (RaveAnima's modulo-drift comment shows the problem).
2. **Animated values.** For each Track bound to an active param, evaluate the keys (segment-window cache as in Theatre, binary search on cache miss) → curve modifiers (noise and cycles, seeded by track id).
3. **Expressions / links.** Topologically sort the declared bindings (Friction-style binding map). Evaluate the fast-subset expressions inline and full-JS expressions in the sandbox, with the inputs `t`, `frame`, `value`, the bound params and `seededRandom(id, frame)`. Detect cycles at edit time.
4. **Procedural graph.** Recompute only the nodes whose inputs changed (dirty propagation or memoisation keyed by input hashes). JS nodes receive `{t, frame, dt, params}` and may not read wall-clock time; `performance.now`/`Date`/rAF are shimmed as in CCapture's TimeWarp.
5. **Simulations** (particles, physics, stateful JS nodes). Read the cached state for frame *t*, or step from the nearest valid checkpoint (see D). Sim outputs feed downstream graph nodes, so steps 4 and 5 interleave in topological order: the sim node is a graph node with a cache.
6. **Scene assembly → render.** Build the render list from evaluated values, set shader uniforms from evaluated params, draw (Canvas2D/WebGL/WebGPU), then composite.
7. **Export.** For each frame *f*: `evaluate(doc, f)` → render → `await` GPU readback → mediabunny `CanvasSource.add(f/fps, 1/fps)`. Optionally render N sub-frames per frame and accumulate them for motion blur (the CCapture v2 idea). Preview playback uses the same function with *t* from the audio or rAF clock and may drop frames. Export never does.

### D. Deterministic scrubbing for stateful sims (the Blender sim-zone model plus checkpoints)
- **Contract:** a sim node is `step(state, inputs(t), dt_fixed, rng(seed, frame)) → state`, with a fixed step (e.g. 1/fps or substeps) and `startFrame`. There is no global mutable state; for JS sims, the state must be serialisable or structured-cloneable.
- **Cache** (per sim node): `Map<frame, State>` plus a status `Valid | Invalid | Baked`, mirroring `bke::bake::CacheStatus`.
  - Playing forward with frame = last+1: step and store.
  - **Seeking forward past the cache:** do *not* take one giant step (Blender does that and flags the cache Invalid). Instead, **step from the nearest cached frame up to t**, optionally time-sliced across idle callbacks or a worker with a progress bar. This keeps results identical to linear playback.
  - **Seeking backward:** read the cached frame. If it has been evicted, restore the nearest **checkpoint** ≤ t and re-step (the Motion Canvas "reset scene + replay" idea, made bounded).
  - **Checkpoint policy:** keep every frame while within the memory budget, then thin out to every K frames (e.g. K = 10 or 30), plus an LRU of recent full frames. Large sims can store deltas or quantised state.
  - **Invalidation:** any upstream param, keys or code change after frame *s* invalidates cached frames ≥ the first frame where the inputs differ. If that cannot be determined, invalidate from `startFrame`. Hash the inputs per step to detect divergence cheaply.
  - **Bake:** "freeze" writes the cache to the project (IndexedDB/OPFS or a sidecar file), sets status Baked and ignores upstream edits until re-bake. Baked caches are also what a Lottie or video export can consume without re-simulating.
  - **Determinism hygiene:** seeded PRNG per (node, frame, particle index); avoid `Math.random`; fixed iteration order; avoid floating-point non-associativity between worker and main thread. Run the same code in both, or always simulate in the worker.
- **Stateless "sims"** (noise fields, closed-form springs or oscillators, Lottie `wiggle`-like expressions) should be written as **pure functions of t** and need no cache. Prefer this wherever possible; cache only truly path-dependent systems.

### E. Expressions
- **Tier 1:** a safe, fast math-expression language (a parser to an AST or compiled closure) with `t`, `frame`, `value`, `wiggle(freq, amp, seed)`, `noise()`, `clamp`, `lerp`, `ease` and references to other params by path. This mirrors Blender's `BLI_expr_pylike_eval` fast path and covers about 90% of cases. Dependencies are explicit.
- **Tier 2:** full user JS (the same sandbox as JS nodes, e.g. a worker or QuickJS/SES realm, per other research tracks) with a **declared binding map** (Friction `PropertyBindingMap`). That keeps the DAG analysable and enables caching or memoisation keyed by `(t, bound inputs)`.
- **Export:** expressions are **always baked** to keyframes (per frame, or curve-fitted) for Lottie. Do not emit AE expressions; renderer support varies and lottie-web uses `eval`.

### F. Editor UI
- Build in-house:
  - A dope sheet with aggregate rows per object/node (Theatre `collectAggregateKeyframes` UX).
  - A graph editor offering both a normalised-segment view (for non-scalars) and an absolute value view with tangent modes (scalars).
  - A clip/sequence lane (react-timeline-editor, MIT, if you use React).
  - Auto-key mode (RaveAnima's `editProp` = edit rest value vs. set key).
  - Per-param "driver" badges (keys, expr, link, graph) in the inspector and on node ports.
- **Lottie-safe lint panel** (Glaxnimate `validation.cpp` approach). It marks which layers or params will export natively and which will be baked.

### G. Bottom line
**Write a small, explicit, document-native track/curve/expression/sim engine**, with roughly the evaluation complexity of RaveAnima's `evaluate` plus Theatre's caching plus Blender's sim cache semantics. **Use Theatre.js only as a UI and UX reference**; the studio is AGPL and the project is dormant. **Use Motion Canvas only as a determinism reference** (seeded, frame-stepped replay). Use **mediabunny/WebCodecs** for export. Use **ThorVG (dotlottie-web)** to validate Lottie output. **Never use GSAP**, for licence reasons.
