# P5. Compatibility matrix for 2D creative-coding and rendering libraries in a Sketch layer (2026-12-08)

**Scope.** Which 2D libraries a user can load inside a "Sketch layer". User code runs in a cross-site sandboxed iframe that has its own DOM main thread, with module Web Workers inside it. For each library the questions are:

- (a) Does it run in a worker with OffscreenCanvas?
- (b) Can a virtual clock drive it frame by frame?
- (c) Where does its randomness come from?
- (d) Can it give us vectors?
- (e) Does it attach its own DOM listeners?
- (f) Are there any blockers?

p5.js and q5.js are covered elsewhere and are excluded here. 3D libraries are excluded.

**Method.**

- **Versions, dates and licences**: npm registry JSON (`registry.npmjs.org/<pkg>`) for the latest version, publish date and licence field.
- **Last commit**: `git clone --depth 1 --filter=blob:none --no-checkout` plus `git log -1` for the date of the last commit on the default branch.
- **Source checks**: `npm pack` tarballs of the **shipped bundles**, grepped for `document.`, `window.`, `requestAnimationFrame`, `performance.now`, `Date`, `Math.random`, `addEventListener` and `OffscreenCanvas`, then the relevant lines read.
- **Repos and scripts**: under `scratchpad/repos/compat/{meta,npm}`. The scan script is `scratchpad/compat/scan.mjs`.

**Evidence tags.**

- **[S]** verified in source. File and line refer to the npm bundle unless noted.
- **[D]** verified in docs, a README or a licence file.
- **[N]** npm registry data.
- **[I]** inference, not run or tested.

**I did not run any library in a worker.** Every "worker OK" verdict is a source reading, so each Tier-1 entry needs a 10-line smoke test (see §6).

The prelude assumed throughout is the one from `09-export-and-code-runtime.md`: seeded `Math.random`, frozen `Date` and `performance.now`. Its shims are in §5.

---

## 1. Summary matrix

Columns:

- **Wk** = runs in a module worker with OffscreenCanvas: ✅ yes, 🟡 with a shim or by bypassing part of the library, ❌ no.
- **Clock** = can be driven from a virtual clock: M = manual tick or seek API exists, P = only by patching rAF and time, ✗ = not practical.
- **RNG** = randomness: own seeded RNG, Math.random (patchable), or none.
- **Vec** = vector capture: SVG export, a scene graph we can walk, path strings, or pixels only.
- **Tier** is defined in §4.

### 1.1 Creative-coding libraries

| Library | Version / date / licence [N] | Last commit | Target | Wk | Clock | RNG | Vec | Tier |
|---|---|---|---|---|---|---|---|---|
| **canvas-sketch** | 0.7.8 / 2026-05-26 / MIT | 2026-05-26 | Canvas2D, WebGL (user ctx) | ✅ with `{canvas: offscreen}` | M (props `time/frame/playhead`; `manager.render()`, `tick()`) | none in core (Math.random=0 hits); `canvas-sketch-util/random` is seeded (1.10.0, 2019) | pixels; sketch fn could target an SVG ctx | 1 |
| **Pts** | 1.0.3 / 2026-10-16 / Apache-2.0 | 2026-10-21 | Canvas2D, SVG, HTML | 🟡 `CanvasForm(ctx)` works; `CanvasSpace` needs DOM | P (CanvasSpace loop is rAF); or drive `form` from our loop | Math.random (2 hits) | SVGSpace/SVGForm need DOM; Pt/Group geometry can be walked | 1 (form only) / 2 (space) |
| **toxiclibs.js** | 0.3.3 / 2017-07-24 / npm licence field empty; repo README says **LGPL-2.1-or-later** [D] | 2017-07-24 | geometry and math only | ✅ (DOM only in `processing/ToxiclibsSupport.js`) | n/a (no loop) | Math.random (`math/mathUtils.js`) | geometry objects | 1 (stale) |
| **Rune.js** | 1.1.8 / 2020-01-23 / MIT | 2020-01-23 | SVG via virtual-dom | 🟡 vtree builds without DOM; `draw()` creates DOM | P (`play()` uses rAF) | Math.random via its noise and random | **virtual-dom tree** can be serialised | 3 (dead) |
| **Zdog** (pseudo-3D) | 1.1.3 / 2022-01-22 / MIT | 2022-01-22 | Canvas2D, SVG | ✅ use `Anchor.renderGraphCanvas(ctx)` [S zdog.dist.js:551]; `Illustration` uses window and document [S :661-855] | M (you call `updateRenderGraph()` and render) | none | `renderGraphSvg(svg)` needs a DOM `<svg>` (fake DOM OK [I]) | 1 (flat-shaded 3D-ish; dormant) |
| **Rough.js** | 4.6.6 / 2023-11-20 / MIT | 2023-11-19 | Canvas2D, SVG | ✅ `rough.generator()` is pure; `rough.canvas(offscreen)` [I] | n/a (stateless) | **seeded** with `options.seed` (LCG `Math.imul(48271,…)`). Seed `0` (the default) falls back to Math.random. The dots hachure filler calls `Math.random()` directly even when seeded [S rough.cjs.js] | **`generator.toPaths(drawable)` gives path strings**; `rough.svg` uses `svg.ownerDocument` | 1 |
| **p5.brush** 3.x | 3.3.2 / 2026-11-30 / MIT | 2026-11-30 | WebGL2 (needs `EXT_color_buffer_float`) | ✅ **standalone build** `p5.brush/standalone`: `brush.load(OffscreenCanvas)` [S brush.cjs; D README]. Only `brush.createCanvas()` needs document | M (immediate mode, you call `brush.render()`; one rAF call is only a "forgot to render" warning) | **own seeded PRNG**, `brush.seed(x)`, `brush.noiseSeed`. Seeded from Math.random at load, so patching gives determinism | pixels | 1 (standalone) |
| **Hydra** (hydra-synth) | 1.4.0 / 2025-09-14 / **AGPL** (LICENSE = AGPL-3.0) | 2026-07-16 | WebGL via regl | 🟡 module top level calls `MouseTools()`, which binds `window` [S src/hydra-synth.js:17, lib/mouse.js]. The constructor reads `navigator.platform`/`window.MSStream` unless `precision` is passed [S :83-86] | **M**: `autoLoop:false` then `hydra.tick(dtMs)` [S :28, :424] | none (Math.random unused in src) | pixels | 3 (worker needs `self.window=self`) / 2 in iframe |
| **glslCanvas** | 0.2.6 / 2022-11-23 / MIT | 2022-11-23 | WebGL | ❌ reads canvas `data-*` attributes and uses window and document (doc=5, win=7 hits) | P | n/a | pixels | 4 (replace with our ISF/Shadertoy runner) |
| **Shadertoy-style runners** (shader-doodle 0.0.5/2019; glsl-canvas-js 0.2.9/2022) | MIT | stale | WebGL | ❌ web components and DOM | P | n/a | pixels | 4: use the built-in shader node (`iTime`=document time) |
| **Processing.js** | 1.6.6 / 2017-03-05 / MIT, npm **DEPRECATED** | 2018-12-04 | Canvas2D | ❌ (41 `document.` hits) | P | Math.random | pixels | 4 (legacy; survey found 1 sketch); maybe iframe-only "legacy mode" |
| **cables.gl** patch export | core repo MIT (package.json) [S]; `@cables/cables` npm = CLI 0.29.0 / 2026-12-02 | 2026-12-08 | WebGL | ❌ `glCanvasId` DOM element, `document.location` [S src/core/core_patch.js:23,370] | **M**: `doRequestAnimation:false` then call `exec()` yourself; `pause()/resume()`, `setVariable()` [S :29,306,1500] | per-op | pixels | 2 (iframe main thread; embed exported patch) |
| **textmode.js** | 0.19.0 / 2026-11-28 / MIT | 2026-11-29 | WebGL2 (ASCII/text-mode) | ❌ creates canvas with `document.createElement`, `document.body`, window resize, pointer lock [S textmode.esm.js] | P (own rAF loop + frameRate) | Math.random (1) | pixels (grid data in memory) | 2/3 |
| **Strudel** (@strudel/web) | 1.4.0 / 2026-12-04 / **AGPL-3.0-or-later**, now on codeberg | — | audio (+ pattern visuals) | ❌ Web Audio exists only on Window | own scheduler | own | n/a | audio side; AGPL note in §3 |
| **Tone.js** | 15.1.22 / 2025-04-27 / MIT (next=15.5.79) | 2026-12-05 | audio | ❌ (AudioContext is Window-only) | `Tone.Offline` renders audio offline | — | n/a | audio side (iframe main thread) |
| **Observable Plot** | 0.6.19 / 2026-11-05 / ISC | 2026-12-03 | SVG (+canvas raster mark) | 🟡 has a `document` option: `const {document = window.document}` [S plot.umd.js:1866], so linkedom works in a worker [I] | n/a (static) | n/a (data-driven) | **SVG string** | 1 with fake DOM |
| **D3** | 7.9.2 / 2026-11-03 / ISC | 2026-11-24 | SVG DOM or Canvas | 🟡 d3-shape/path/geo with `.context(ctx)` and d3-delaunay/force are DOM-free; d3-selection needs a document (fake DOM OK) | d3-timer: `performance.now` and `window.requestAnimationFrame`, else setTimeout [S d3.js:4054]. P, or step `simulation.tick()` by hand (M) | `d3.randomLcg(seed)` seeded [S :20682]; d3-force jiggle uses an LCG | **`d3.path()` gives SVG path strings** | 1 (non-selection modules) |
| **Vega** | 6.4.0 / 2026-08-14 / BSD-3 | 2026-12-08 | SVG/Canvas | 🟡 `view.toSVG()` goes through the headless SVG string renderer [S vega.js:37679]; canvas output needs `document` (`domCanvas` [S :12437]), so no PNG in a worker | n/a (static/dataflow) | own | **SVG string** | 1 (SVG) |

### 1.2 Vector and scene-graph libraries

| Library | Version / date / licence [N] | Last commit | Target | Wk | Clock | RNG | Vec | Tier |
|---|---|---|---|---|---|---|---|---|
| **Paper.js** | 0.17.0 / 2026-11-03 / MIT; **`next` = 1.0.0-rc.1** | 2026-12-05 | Canvas2D + SVG import/export | 🟡 **new worker path**: `CanvasProvider` uses `self.OffscreenCanvas` "in workers" [S paper-core.js:23788]. `View.create` picks the non-drawing `View` when `window` is absent [S :21196-21202]. `CanvasView` checks `canvas instanceof window.HTMLCanvasElement` and throws in a worker [S :21835] | M (`view.autoUpdate=false`, `view.update()`/`draw()`; `onFrame` uses rAF [S :19895]) | Math.random (5 hits; e.g. `Point.random()`) | **full scene graph** (`project.exportJSON`, item `pathData`); `exportSVG` uses `document.createElementNS` [S :23965], so it needs a fake DOM | 1 for geometry and scene graph / 3 for drawing in a worker |
| **Two.js** | 0.8.24 / 2026-08-29 / MIT | 2026-12-07 | SVG, Canvas2D, WebGL | ✅ canvas renderer: `domElement = params.domElement \|\| document.createElement` [S two.js:13288]; style is only touched `if (this.domElement.style)` [S :13317]. Pass `{type: canvas, domElement: offscreen}` [I]. WebGL renderer accepts `offscreenElement` [S :15572] | **M**: `autostart:false`, `two.update()` (timeDelta from `_.performance.now()` [S :16103]), `two.render()` | none | **scene graph** (Path vertices); SVGRenderer needs DOM | 1 |
| **SVG.js** | 3.2.8 / 2026-08-04 / MIT | 2026-08-04 | SVG DOM | 🟡 needs a window; `registerWindow()` with **svgdom** (0.1.29/2026-09, MIT) or linkedom [D] | P (Runner/Timeline uses rAF) | — | **SVG DOM, `svg()` gives a string** | 2 (or 1 with svgdom) |
| **Snap.svg** | 0.5.1 / 2017-02-06 / Apache-2.0 | 2022-03-13 | SVG DOM | ❌ | P | — | SVG | 4 (dead; SVG.js instead) |
| **Konva** | 10.13.0 / 2026-12-04 / MIT | 2026-12-04 | Canvas2D | ✅ **built-in**: "a Web Worker has no document, but it has OffscreenCanvas", which selects backend `offscreen-canvas` [S konva.js:1479-1487]. Stage without container in non-browser [S :7182]. Images must be `ImageBitmap` | M (draw with `layer.draw()`; `Konva.Animation` uses rAF [S :647]; Tween is time-based) | Math.random only for hit-colour keys and ids | scene graph (`stage.toJSON()`, nodes); **no SVG export** | 1 |
| **Fabric.js** | 7.4.0 / 2026-05-18 / MIT | 2026-12-08 | Canvas2D (+WebGL filters) | 🟡 env abstraction `setEnv({window, document})` [S index.js:330-342]. `StaticCanvas` needs element APIs (`hasAttribute`, `style`, `classList`) [S :1856-1860], so it needs a shim. Objects' `render(ctx)` work without a canvas [I] | P (`requestAnimFrame` goes through the env window [S :1265]) | Math.random (noise filter, `getRandomInt`) | **`toSVG()` is string-based** (`markup.push`) [S :2537], plus `toObject` JSON | 3 (worker with env shim) / 2 |
| **Pixi.js** (as user lib) | 8.23.0 / 2026-11-11 / MIT | 2026-11-30 | WebGL/WebGPU/Canvas | ✅ ships **`dist/webworker.js`** with `WebWorkerAdapter` [S :5818] | **M**: `Ticker.autoStart=false`, `ticker.update(time)` [S :17151], or `renderer.render(stage)` | Math.random (few, internal) | Graphics/GraphicsContext instructions can be walked; SVG import only | 1 |
| **ZRender** | 6.1.0 / 2026-05-04 / BSD-3 | 2026-12-04 | Canvas/SVG | ✅ `env.worker` detection; `setPlatformAPI` for createCanvas [S zrender.js:159, 7272] | M (SSR mode has no loop; `zr.flush()`; animation uses rAF [S :3047]) | Math.random (color/id) | **SVG SSR string** (`ssr:true`, `painter.renderToString()`) [S :7269,17647] | 1 (thin English docs) |
| **Phaser 4** | 4.2.1 / 2026-07-09 / MIT | 2026-12-07 | WebGL/Canvas | ❌ boots on `DOMContentLoaded` [S phaser.esm.js:17899]; 77 `document.` hits | **M-ish**: public `game.step(time, delta)` and `headlessStep` [S :18016, 18085]; `loop.stop()` then step manually | `config.seed` (RND seeded) **but** internals call Math.random (camera shake, `getRandomPoint`, random colours) [S :14435, 20456, 30216], so it must be patched | pixels | 2 (+clock shim) |
| **KAPLAY** | 3001.0.19 / 2025-06-15 / MIT (next 4000 alpha) | 2026-12-05 | WebGL | ❌ (`document.createElement`, `"ontouchstart" in window`, a rAF loop that checks `document.visibilityState`) [S kaplay.js] | P (`debug.stepFrame()`, `debug.timeScale` exist) | `randSeed()` + some Math.random | pixels | 2/3 |
| **Excalibur** | 1.0.1 / 2026-11-13 / BSD-2 | 2026-12-02 | WebGL/Canvas | ❌ (74 `document.` hits) | **M**: `engine.debug.useTestClock()` then `TestClock` stepping [S excalibur.development.js:33160, 33691] | `ex.Random(seed)` + some Math.random | pixels | 2 |
| **Rive** runtime | @rive-app/canvas 2.58.0 / 2026-12-07 / MIT | 2026-12-08 | Canvas2D/WebGL2 (wasm) | 🟡 high-level `Rive` class is DOM-bound. The `canvas-advanced` low-level API still references `document`/`window` (FPS overlay, WebGL2 probe canvas, miniaudio) [S canvas_advanced.mjs]. Untested in a worker [I] | **M**: low level `artboard.advance(sec)`, `stateMachine.advance(sec)`, `renderer.flush()` | — | pixels | 2 (3 if worker shim proves OK) |
| **lottie-web** | 5.13.0 / 2025-05-21 / MIT | 2024-11-19 (slowing) | SVG/Canvas/HTML | 🟡 official `lottie_canvas_worker.js` ships its **own fake `document`** (`createElementNS`, `createElement`, `body`) [S :280-293]. Plain builds register only `if typeof document !== "undefined"` | **M**: `autoplay:false`, `goToAndStop(frame, true)` | Math.random in expressions (13 hits) | **SVG renderer gives SVG DOM** (iframe), canvas in worker | 2 (SVG) / 3 (worker canvas) |
| **dotLottie-web** | 0.83.2 / 2026-11-12 / MIT | 2026-12-07 | Canvas2D/WebGL/WebGPU (ThorVG wasm) | ✅ `DotLottieWorker` + OffscreenCanvas (dist/dotlottie.worker.js) [S] | **M**: `setFrame(n)`, `autoplay:false` | — | pixels | 1 |
| **Anime.js** | **5.0.0** / 2026-12-01 / MIT | 2026-12-01 | DOM/JS objects | ✅ for JS-object targets (`isBrowser = typeof window` → setTimeout loop) [S anime.umd.js:705, 2800] | **M**: `engine.useDefaultMainLoop=false` + `engine.update(time)` [S :2808, 2824]; `.seek()` | `utils.random`; **seeded** `createSeededRandom(seed)` [S :8870] | n/a (animates values) | 1 |
| **Motion** | 15.0.2 / 2026-12-08 / MIT | 2026-12-08 | DOM/JS values | 🟡 frameloop uses `requestAnimationFrame` if defined, else **noop** [S motion.dev.js:1235], so it needs a rAF shim in a worker | M: `MotionGlobalConfig.useManualTiming` [S :445, 1193]; controls `.time` seek [D] | — | n/a | 3 |
| **GSAP** | 3.15.1 / 2026-11-04 / **"Standard 'no charge' license"** (4.0.0-beta.5 exists) | 2026-11-03 | DOM/JS objects | ✅ core tweens plain objects; ticker falls back without rAF [I] | **M**: `gsap.ticker.remove(gsap.updateRoot)` + `gsap.updateRoot(t)`; timeline `.seek()/.progress()` [D] | `gsap.utils.random` = Math.random | n/a | 1 technically; **licence risk, see §3** |
| **jsxgraph** | 1.14.4 / 2026-12-04 / MIT OR LGPL-3 | 2026-12-04 | SVG/Canvas DOM | ❌ | P | Math.random (54) | SVG | 2 (math diagrams) |
| **EaselJS** | 1.0.2 / 2017 (@createjs 2.0.0-beta.4/2018) / MIT | 2022 | Canvas | ❌ | P | — | display list | 4 (dead) |
| **LittleJS** | 1.31.4 / 2026-12-03 / MIT | 2026-12-05 | WebGL/Canvas | ❌ (56 `document.` hits) | P | own seeded `RandomGenerator` + Math.random | pixels | 2 |
| **melonJS** | 20.19.0 / 2026-12-07 / MIT | 2026-12-07 | WebGL/Canvas | ❌ | P | Math.random | pixels | 2 (game engine; low relevance) |

### 1.3 Low-level GPU libraries

| Library | Version / date / licence [N] | Last commit | Wk | Clock | Notes | Tier |
|---|---|---|---|---|---|---|
| **raw WebGL2** | platform | — | ✅ `offscreen.getContext('webgl2')` | user-driven | survey: about 20% of trending 2D work is shader-first; transform feedback and VAOs are used | 1 |
| **raw WebGPU** | platform | — | ✅ `navigator.gpu` exists in workers; `offscreen.getContext('webgpu')` | user-driven | browser coverage still uneven [I] | 1 |
| **regl** | 2.1.1 / 2024-11-12 / MIT | 2026-06-21 | ✅ if given `{gl}` or `{canvas}`: "must manually specify webgl context outside of DOM environments" [S regl.js:~985] | `regl.frame` uses rAF; call commands manually (M) | WebGL1 API (WebGL2 via context); dormant releases | 1 |
| **twgl.js** | 7.0.5 / 2026-12-01 / MIT | 2026-11-30 | ✅ helpers, guarded `typeof document` [S twgl-full.js:4518, 7125] | user | `resizeCanvasToDisplaySize` needs `clientWidth` (skip in worker) | 1 |
| **OGL** | 1.0.11 / 2025-01-27 / **Unlicense** | 2025-04-13 | ✅ `canvas = document.createElement` is only a default param [S src/core/Renderer.js:18]; `setSize` skips `style` when absent [S :122]; `extras/Orbit` uses window | user | used for 2D too | 1 |
| **luma.gl** | `@luma.gl/core` 10.0.2 / 2026-12-07 / MIT (bare `luma.gl` npm = 7.3.2/2019, **stale name**) | 2026-12-07 | ✅ `isOffscreenCanvas` support [S dist.dev.js] | `AnimationLoop` uses rAF; render manually | heavy for sketches | 1 |
| **TypeGPU** | 0.12.12 / 2026-11-26 / MIT | 2026-12-07 | ✅ WebGPU-only, no DOM in core [I] | user | TS-first (needs our TS compile path) | 1 |
| **gpu.js** | 2.24.1 / 2026-09-24 / MIT | 2026-11-03 | ✅ README "Offscreen Canvas … New in V2.13", worker example [D] | n/a | GPGPU kernels; CPU fallback; Math.random 14 hits (in CPU/random kernels) | 1 |
| **CanvasKit (Skia wasm)** | canvaskit-wasm 0.42.0 / 2026-08-18 / BSD-3 | — | ✅ accepts OffscreenCanvas (8 hits) [S] | user (`requestAnimationFrame` helper) | about 3 MB gzipped (09 doc); `SkPicture` recording; high-fidelity paths/text | 1 (heavy) |

### 1.4 Physics and simulation libraries

| Library | Version / date / licence [N] | Wk | Clock | RNG | Notes | Tier |
|---|---|---|---|---|---|---|
| **Matter.js** | 0.20.0 / 2024-06-23 / MIT (last commit 2026-09-30, no release since 2024) | ✅ `Engine` is pure; `Render`/`Mouse` need DOM [S matter.js:10190]; `Runner.run` uses rAF [S :10677] | **M**: `Engine.update(engine, 1000/60)` with fixed delta | **own seeded LCG** `Common._seed` [S :142, 413-422] | debug Render is DOM; draw bodies ourselves (vertices = vectors) | 1 |
| **planck.js** | 1.5.1 / 2026-10-12 / MIT | ✅ `planck.mjs` core; testbed is DOM | M `world.step(dt)` | — | Box2D v2 port; p5play depends on it | 1 |
| **Rapier 2D** | @dimforge/rapier2d(-compat) 0.21.0 / 2026-09-25 / Apache-2.0 | ✅ wasm (`-compat` inlines the wasm) | M `world.step()` | — | the README says the default build is "**not** … cross-platform determinis[tic]"; use **`@dimforge/rapier2d-deterministic`** for export parity [D] | 1 |
| **Box2D v3 wasm** | box2d3-wasm 6.0.0 / 2026-10-26 / MIT | ✅ use the **`box2d3-wasm/compat`** import. The default picks `deluxe` (threads) only when cross-origin isolated [D README] | M | — | our sandbox is unlikely to be COOP/COEP isolated, so use compat | 1 |
| **box2d-wasm** (v2.4) | 7.0.0 / 2021-11-28 / Zlib | ✅ | M | — | superseded by box2d3-wasm | 4 (stale) |
| **@box2d/core** (TS port) | 0.11.0 / 2024-08-17 / MIT | ✅ pure TS | M | — | fine, low activity | 1 |
| **p5play** | 3.35.5 / 2026-05-14 / **"p5play Creator License"** | needs p5 | p5 loop | — | licence **forbids use "for the purpose of teaching computer science…"** without a paid licence; derivative-share terms [D LICENSE.md §1b-1d] | 2 (p5 path) + licence warning |
| **verlet-js** | not on npm (404) [N]; GitHub last commit 2014-05-01 | — | — | — | **dead**; users hand-roll verlet (survey: 2 cloth sketches) | 4 |
| **toxiclibs physics2d** | see toxiclibs | ✅ | M | — | stale | 1 (stale) |

### 1.5 Utilities

Each row gives the licence, worker-safety, and RNG or notes.

| Library | Version / date [N] | Licence | Worker-safe | Notes |
|---|---|---|---|---|
| chroma-js | 3.3.0 / 2026-11-09 | **BSD-3-Clause AND Apache-2.0** | ✅ (0 DOM hits) | `chroma.random()` uses Math.random |
| culori | 4.0.2 / 2025-06-27 | MIT | ✅ | `random()` uses Math.random |
| colorjs.io | 0.7.1 / 2026-07-24 | MIT | ✅ [I] | CSS Color 4 spaces |
| spectral.js | 3.0.0 / 2025-04-30 | MIT | ✅ (0 hits) | Kubelka-Munk pigment mixing, a good open alternative to mixbox |
| mixbox | 2.0.0 / 2022 | **CC-BY-NC-4.0** | ✅ | **non-commercial**, so warn users |
| simplex-noise | 4.0.3 / 2024-07-26 | MIT | ✅ | `createNoise2D(random)` takes an RNG; it defaults to Math.random (3 hits) |
| open-simplex-noise | 3.0.0 / 2026-08-23 | Unlicense | ✅ | seed argument |
| fastnoise-lite (Auburn) | 1.1.1 / 2024-03-05 (repo 2026-06-21) | MIT | ✅ (0 hits) | `SetSeed()` |
| tumult | 3.0.14 / 2019 | MIT | ✅ core | **stale** |
| d3-delaunay | 6.0.6 / 2026-11-03 | ISC | ✅ (0 hits) | `render(ctx)` or path strings |
| d3-random | 3.0.2 / 2026-11-03 | ISC | ✅ | `randomLcg(seed)` |
| seedrandom | 3.0.5 / 2019 | MIT | ✅ | can replace Math.random globally (we do that already) |
| @thi.ng/geom, hiccup-svg, hiccup-canvas, random | 8.3.39 / 2026-12-07 | Apache-2.0 | ✅ (pure) | strong generative-art toolkit (Karsten Schmidt): shapes as data, which give **SVG strings** and canvas; seeded RNGs |
| svgpath | 2.7.0 / 2026-12-05 | MIT | ✅ | pure string transforms |
| svg-path-commander | 2.4.3 / 2026-12-06 | MIT | ✅ mostly (1 `document.` hit, in a DOM helper) | |
| svg-path-properties | 2.2.0 / 2026-10-16 | ISC | ✅ | path length and sampling |
| bezier-js | 6.1.4 / 2023 | MIT | ✅ | |
| polygon-clipping | 0.15.7 / 2023 | MIT | ✅ | |
| @flatten-js/core | 1.7.1 / 2026-12-05 | MIT | ✅ | |
| clipper2-js | 1.2.4 / 2024 | Boost (BSL-1.0) | ✅ | clipper-lib 6.4.2/2019 is stale |
| poly-decomp (decomp.js, seen in survey) | 0.3.0 / 2018 | MIT | ✅ | stale but tiny |
| flubber | 0.4.2 / 2018 | MIT | ✅ | shape morphing; stale |
| perfect-freehand | 1.2.3 / 2026-02-01 | MIT | ✅ (0 hits) | pressure strokes as **polygon outlines (vectors)**; good for brush-like vector work |
| opentype.js | 2.0.0 / 2026-05-06 | MIT | ✅ parsing (5 `document.` hits in optional DOM helpers) | glyphs to **path commands** for vector type, text-to-points |
| @tweenjs/tween.js | 25.0.0 / 2024-07-26 | MIT | ✅ | **`group.update(time)`** is manual |
| popmotion | 11.0.5 / 2022 | MIT | ✅ | stale (folded into Motion) |
| @mojs/core | 1.7.1 / 2023 | MIT | ❌ DOM | stale |
| @theatre/core | 0.7.2 / 2024 | Apache-2.0 (studio AGPL [I]) | 🟡 | stale; it is a timeline tool, so it overlaps ours |
| lil-gui / tweakpane | 0.21.0 (2025) / 4.0.5 (2024) | MIT | ❌ DOM | runs in iframe main thread only. Better: map onto our param API |
| ml5 | 1.5.1 / 2026-12-03 | MIT | ❌ (webcam/TF.js on main thread) [I] | live-input only; not deterministic |
| rita | 4.1.0 / 2026-10-24 | **GPL-3.0** | ✅ [I] | copyleft warning |
| lygia (GLSL lib) | 1.4.1 / 2026-02-07 | **Prosperity + Patron licence** (non-commercial unless patron) | n/a | licence warning for commercial exports |
| nice-color-palettes / chromotome | 4.0.0 (2024) / 1.21.4 (2023) | MIT | ✅ | data only |
| linkedom / svgdom / happy-dom | 0.18.15 (2026-11) / 0.1.29 (2026-09) / 21.0.4 (2026-10) | ISC / MIT / MIT | ✅ | **fake-DOM shims** that let DOM-SVG libs run in a worker (§5) |

---

## 2. Per-library notes on (a) to (f) where the matrix is too terse

**canvas-sketch.**

- (a) `isBrowser()` is `typeof document !== "undefined"` [S umd:102-104], so in a worker it takes its Node path. `createCanvas` returns null without document unless `opts.canvas` is given [S :2492-2496]. Pass `settings.canvas = offscreen`.
- (b) A sketch is a pure function `({context, width, height, time, frame, playhead}) => render`. **Best integration: our host calls the user's sketch function directly with our own props and skips the canvas-sketch runtime.** Its own loop uses `window.requestAnimationFrame` [S :2716].
- (e) It binds a keydown listener on window (Cmd+S export) [S :2121]. That is irrelevant in a worker.

**Pts.**

- (a) `CanvasSpace` evaluates `elem instanceof Element`, which throws a ReferenceError in a worker [S pts.js:6258]. It also uses `document.querySelector` and a `MutationObserver`.
- `new CanvasForm(ctx)` accepts a raw context (`else _setup(space)`) [S :6759-6765]. So in a worker the user writes Pts geometry and `form.*` calls in our frame callback. Pts' `animate(time, ftime)` contract is easy to emulate.
- (e) `CanvasSpace.bindMouse/bindTouch` attach DOM listeners. In a worker, feed pointer data from our input channel instead.

**Paper.js 0.17 / 1.0-rc.** Paper recently gained explicit worker support:

- `CanvasProvider` uses OffscreenCanvas when there is no window [S :23788].
- Text measurement is commented as working in workers [S :20443].
- In a worker, `View.create` returns a plain non-drawing `View` [S :21201].

So the full scene graph, boolean operations, hit-testing math and `exportJSON` run in a worker. What does not: drawing to a visible canvas (`paper.setup(offscreen)` throws at `window.HTMLCanvasElement` [S :21835]) and `exportSVG` (needs `document`). Workarounds:

- (i) Draw the project to our OffscreenCanvas through the internal `project.draw(ctx, matrix, pixelRatio)` [I, check the 0.17 signature].
- (ii) Set `self.document = linkedom document` **before** importing paper, because paper captures `self.document` at load [S :38-39]. That makes `exportSVG({asString:true})` work [I].

The 1.0.0-rc.1 dist-tag exists on npm [N], but its changes are not reviewed here.

**Two.js.** This is the cleanest vector-plus-worker option:

- The canvas renderer works with an OffscreenCanvas `domElement`.
- `two.update()` can be driven by hand.
- Its `timeDelta` comes from `performance.now`, so with the frozen clock `timeDelta` = our dt.
- Vectors: walk `two.scene.children` (Path `vertices`, `Group` transforms) and emit SVG ourselves. Or run a second Two instance of type `svg` on the iframe main thread, or in a worker with linkedom [I].

**Konva.**

- In a worker, Konva switches itself to an OffscreenCanvas backend. Images need `createImageBitmap` (the error text says so [S :1484]).
- There is no SVG output. Use `node.toObject()` and our own serialiser, or the third-party canvas2svg approach (canvas2svg 1.0.16 is from 2015 and dead; `svgcanvas` 2.6.0/2025, MIT, is the live fork [N]).
- (e) Stage pointer events need a container, so in a worker there are none. We route input ourselves.

**Fabric 7.** In a worker, `setEnv({window: fakeWin, document: linkedomDoc})` plus a canvas element shim that wraps OffscreenCanvas (with `hasAttribute`, `setAttribute`, `style`, `classList`) is plausible but untested [I]. `toSVG()` builds strings and needs no DOM [S]. It is the best vector export among the canvas scene graphs.

**Pixi v8 as a user library.**

- (a) Import `pixi.js/dist/webworker.mjs` (it bundles `WebWorkerAdapter`).
- (b) `new Application()` with `autoStart:false, sharedTicker:false`, then on each virtual frame call `ticker.update(tVirtualMs)` or `app.renderer.render(app.stage)`.

Our app's own renderer is also Pixi (09 doc), but **user Pixi must be a separate instance in the sandbox**. We share no GL context across the security boundary; transfer an `ImageBitmap` instead.

**Hydra (AGPL).**

- The constructor options `makeGlobal:false, autoLoop:false, detectAudio:false, enableStreamCapture:false, precision:'mediump', canvas: offscreen` avoid most DOM use.
- The import itself still touches `window` at module top level (`const Mouse = MouseTools()`, which defaults `element = window` and later calls `window.addEventListener`). A `self.window = self` shim before import should fix it [I], because `DedicatedWorkerGlobalScope` has `addEventListener`.
- Cameras and video sources (`initCam`, `initVideo`, `initScreen`) need DOM media elements, so they work in the iframe only.
- `tick(dt)` takes dt in ms and advances `synth.time` [S :424-429], so it is deterministic under a virtual clock.

**lottie-web vs dotLottie.**

- lottie-web: `goToAndStop(frame, true)` gives exact frames.
  - The SVG renderer produces a real SVG DOM, which we can serialise for vector export in the iframe main thread.
  - In a worker, copy the approach of `lottie_canvas_worker.js` (a fake document plus a proxy element).
  - Releases have slowed: last commit 2024-11, last publish 2025-05.
- dotLottie-web: `DotLottieWorker` and `setFrame` give pixels only, and it is actively maintained.

**Rive.**

- The low-level `canvas-advanced` API gives exact stepping (`advance(seconds)`).
- The wasm glue references `document.body` (FPS overlay), `document.createElement("canvas")` (WebGL2 probe) and `window.miniaudio` (audio) [S]. Worker use is therefore unproven [I], so start in the iframe main thread.
- `.riv` files come from Rive's proprietary editor. The runtime is MIT.

**Phaser / KAPLAY / Excalibur / LittleJS / melonJS.** These game engines all need a DOM, so they run in the iframe main thread. Determinism:

| Engine | Deterministic stepping |
|---|---|
| Phaser | `game.loop.stop()` + `game.step(t, dt)`; still needs Math.random patching |
| Excalibur | `useTestClock()` |
| KAPLAY | `debug.stepFrame()` + rAF and time shims |
| Others | rAF and time shims |

Input is their own DOM listeners on their canvas, which works in the iframe. Our event-forwarding layer must dispatch synthetic events on the iframe document for these. Feasible, but they are "games", not layers. Recommend **supported-but-unoptimised (Tier 2)**.

**Anime.js 5 / Motion / GSAP / Tween.js inside sketches.** All four can be driven by hand:

| Library | Manual drive | Worker |
|---|---|---|
| Anime.js 5 | `engine.useDefaultMainLoop=false; engine.update(t)` | works for JS objects |
| Motion | `useManualTiming` or seek `.time` | its frameloop is a **noop without rAF**, so our worker prelude must define rAF |
| GSAP | `ticker.remove(updateRoot)` + `updateRoot(t)` | — |
| Tween.js | `group.update(t)` | — |

Recommend documenting a **"drive your tween lib from `ctx.time`"** recipe.

---

## 3. Licence risks

**GSAP ("Standard 'no charge' license", Webflow; effective 2025-04-30, modified 2025-05-30)** [D gsap.com/standard-license]:

- Permitted Uses: "the implementation and/or use of GSAP Products on any website, web application, or digital interface".
- **Prohibited Uses**: "any implementation and/or use of GSAP Products in tools that allow users to build visual animations without code", or use that "encourages, induces, or materially assists in creating a solution that competes with Webflow".
- "Competitive Products": "any software, tool, or service that enables users to create, edit, or manage animations".

Our app is an animation tool with a timeline. If **our app ships, bundles, auto-injects or offers GSAP in a library picker**, that plausibly falls under Prohibited or Competitive use, so **don't**.

An end user importing GSAP from a CDN into their own code is the user's own licensed "use on a website/web application" (the survey found 1 sketch using GSAP). The risk is lower but not zero: the standalone web export would then embed GSAP in an artefact made with an animation tool [I, not legal advice].

Policy:

- Never bundle GSAP or list it in curated imports.
- Allow arbitrary URL imports, but show a licence notice for known-restricted packages (GSAP, p5play, mixbox, lygia, AGPL/GPL packages).
- Recommend Anime.js 5 (MIT) or Motion (MIT) as the default tween libraries.

**Copyleft and non-commercial packages:**

| Package | Licence | Implication |
|---|---|---|
| hydra-synth | AGPL | a user's web export that embeds Hydra must offer source. Our app is fine as long as we don't ship Hydra; if we ever offered a built-in "Hydra node", our runtime would become AGPL-entangled |
| Strudel | AGPL-3.0-or-later | same as Hydra |
| rita | GPL-3.0 | copyleft |
| jsxgraph | MIT/LGPL dual | fine |
| p5play | Creator License | bans CS-teaching use without a paid licence |
| mixbox | CC-BY-NC | non-commercial only |
| lygia | Prosperity/Patron | commercial use needs a patron licence |
| chroma-js | BSD-3 AND Apache-2.0 | fine; keep the notices |

---

## 4. Tiers

**Tier 1: runs in the code worker, has a virtual clock, and ideally captures vectors.**

- Vector-capable:
  - Rough.js (`toPaths`; always pass a non-zero seed)
  - Two.js (walk the scene graph)
  - Paper.js (scene graph, `exportJSON`; SVG with a fake DOM)
  - Zdog (canvas in worker; SVG with a fake DOM)
  - d3 non-selection modules (`d3.path`)
  - Observable Plot and Vega (SVG strings; Plot with a linkedom `document`)
  - ZRender (SSR SVG)
  - @thi.ng/geom + hiccup-svg
  - perfect-freehand, opentype.js, d3-delaunay, polygon and path utilities
- Pixels only:
  - canvas-sketch (call the sketch fn directly)
  - Pts (`CanvasForm(ctx)`)
  - Konva (has a scene graph but no SVG export)
  - Pixi v8 webworker build
  - p5.brush **standalone** (WebGL2)
  - dotLottie-web worker, Anime.js 5, Tween.js
  - raw WebGL2/WebGPU, OGL, twgl, regl, luma.gl 10, TypeGPU, gpu.js, CanvasKit
- Physics and utilities:
  - Matter.js Engine, planck, Rapier (deterministic build), box2d3-wasm/compat, @box2d/core
  - all noise and colour utilities

**Tier 2: needs a DOM, so it runs on the sandbox iframe's main thread.**

- SVG.js (or Tier 1 with svgdom), jsxgraph
- lottie-web SVG renderer (vector capture through the DOM)
- Rive (until proven in a worker)
- cables.gl exports (`doRequestAnimation:false` + `exec()`)
- Excalibur (TestClock), Phaser 4 (`game.step`), LittleJS, melonJS
- textmode.js
- lil-gui and tweakpane UIs
- ml5 and webcam
- Tone.js and Strudel (Web Audio is Window-only)
- p5play (via p5)

**Tier 3: works only with shims (rAF/time patching, `window`/`document` fakes).**

- Hydra (`self.window=self`, or Tier 2 with `autoLoop:false` + `tick`)
- Fabric (env shim + element wrapper; `toSVG` strings)
- Motion (rAF shim or `useManualTiming`)
- lottie-web canvas in a worker (fake document as in the official worker build)
- KAPLAY (rAF/visibility shims)
- Paper drawing in a worker
- Rune.js (virtual-dom serialise; dead)

**Tier 4: incompatible or not worth it.**

| Library | Reason |
|---|---|
| Processing.js | deprecated npm, repo inactive since 2018 |
| glslCanvas, shader-doodle, glsl-canvas-js | DOM-bound, stale. Our shader node with Shadertoy/ISF aliases supersedes them |
| Snap.svg | dead. Use SVG.js |
| EaselJS/CreateJS | dead |
| verlet-js | dead, not on npm |
| box2d-wasm v2 | superseded |
| canvas2svg | 2015. Use svgcanvas |
| kaboom | deprecated, use KAPLAY |
| bare `luma.gl` npm package | 7.3.2 from 2019. Use `@luma.gl/*` |
| Nannou, openFrameworks | not JS. No browser-usable WASM runtime for user sketches checked; out of scope |

---

## 5. What our runtime must provide for maximum compatibility

1. **Worker prelude (code worker).** All of these are driven by our frame call:
   - `performance.now`, `Date.now` and `new Date()` return virtual time.
   - `requestAnimationFrame`/`cancelAnimationFrame` are **defined even if the browser has them**. Callbacks get the virtual timestamp and run once per virtual frame. This makes Pts, Konva.Animation, Two.js `play()`, regl.frame, Motion and d3-timer deterministic.
   - `setTimeout` and `setInterval` run on a virtual queue during export. Anime.js falls back to setTimeout in a worker, and so do d3-timer and GSAP.
   - `Math.random` is seeded. Note that libraries with their own seeded RNG (p5.brush, Matter, rough with a seed, d3.randomLcg, Phaser RND) are seeded *from* Math.random at load, so a seeded Math.random fixes them too.
2. **Opt-in shim packs** (injected by import-map flags or auto-detected by package name):
   - `window-alias` (`self.window = self`; for Hydra and libraries that only touch `window.addEventListener` or `devicePixelRatio`)
   - `fake-dom` (linkedom ISC or svgdom MIT, installed as `self.document` *before* the library import; for Plot, SVG.js, paper `exportSVG`, Zdog SVG and rough.svg)
   - `img-to-bitmap` (Konva and Pixi in workers need `ImageBitmap` assets; provide `loadImage()` returning an `ImageBitmap`)
3. **Iframe main-thread mode** for Tier-2 libraries, with the same clock prelude installed on the iframe window: rAF override, time freeze, synthetic input events dispatched on the iframe document, and `canvas.transferToImageBitmap` or `createImageBitmap(canvas)` back to the host per frame.
4. **Vector capture contract**: a sketch may return `{svg: string}` or `{paths: [...]}` per frame. Adapters:

   | Library | Adapter |
   |---|---|
   | Rough | `toPaths` |
   | Two.js | scene walk |
   | Paper | `exportSVG`/`exportJSON` |
   | Fabric | `toSVG` |
   | Plot / Vega | SVG string |
   | ZRender | `renderToString` |
   | d3 | `d3.path` |
   | thi.ng | `hiccup-svg` |
   | lottie-web | SVG DOM serialise |

   Everything else is pixels. This matches the survey's plotter/SVG use (p5.plotSvg).
5. **Library picker and licence lint**: curated Tier-1 import map (pinned versions above); warnings for GSAP, AGPL/GPL, CC-NC, Prosperity and p5play.

## 6. Open items and checks to run (not done here)

- Smoke-test each Tier-1 "✅" in a real module worker with OffscreenCanvas on Chrome, Firefox and Safari:
  - Two.js canvas with an OffscreenCanvas `domElement`
  - Konva auto-backend
  - Pixi webworker build
  - p5.brush standalone (`EXT_color_buffer_float` availability on Safari)
  - paper `project.draw` in a worker
  - Hydra with the `window` alias
  - dotLottie worker
- Confirm Safari exposes `requestAnimationFrame` in dedicated workers. Our prelude overrides it anyway.
- Read the paper.js 1.0.0-rc.1 changelog and the GSAP 4.0 beta licence (same Standard License? [unknown]).
- Rive `canvas-advanced` in a worker: test whether module init touches `document`.
