# 13 — Creative-Coding Parity: Universal Sketch Layer, p5, Canvas, Inputs, GPU

*Research date: 2026-12-08. This document sits **above** documents 05–09 where they conflict. Evidence lives in `research/notes/`:*
- *`I-openprocessing-survey.md`*
- *`P1-raster-canvas-layer.md`*
- *`P2-p5-compat-and-drawing-api.md`*
- *`P3-live-inputs.md`*
- *`P4-gpu-shaders-sims.md`*
- *`P5-library-compat-matrix.md`*
- *`P6-universal-sketch-host.md`*

*Tags: **[measured]** = run in throwaway spikes (Chrome 158 on Windows/RTX 4060 unless stated; Firefox 150 headless in P1); **[source]**/**[doc]** = read; **[inference]** = reasoning. Firefox and Safari behaviour is mostly unmeasured.*

---

## 0. The principle (restating the original brief)

> **Code is never limited to what the app understands.**
> If the app understands a sketch's output (shapes, params), the user gets extra powers: hand editing, vector export, Lottie, node wiring.
> If it doesn't, the sketch still runs exactly as written, as a layer the user can move, mask, blend, keyframe, scrub, and export to video or the web.

The first architecture (05–09) treated code as "nodes that return geometry". The OpenProcessing survey of ~99 distinct 2D sketches showed what that misses:
- About **40% of animated work uses a persistent canvas**.
- Almost all of it is **p5-style immediate-mode code**.
- Much of it relies on **arbitrary libraries, shaders and live inputs**.

This document adds the missing layer without changing the core: one document, Params with drivers, the engine, the sandbox, the timeline, and export.

---

## 1. What OpenProcessing 2D work requires (survey summary)

| Capability | Share of the sample | Status after this design |
|---|---|---|
| Persistent / accumulating canvas (never clear, or fade) | ~40% of animated sketches | ✅ Canvas layer (§3) |
| Immediate-mode p5 API | nearly all | ✅ real p5 in sandbox (§4) + our p5-style API (§5) |
| Offscreen buffers, `get`/`copy`/`pixels[]` | common | ✅ raster backend (§3) |
| Canvas2D extras (glow, dashes, gradients, CSS filter, clip, blend) | common | ✅ native in raster layers; approximate on vector layers (§3.6) |
| GLSL shaders, multi-file, feedback; raw WebGL | ~20% | ✅ Shader Graph node + raw GPU in sandbox (§7) |
| 1–3k particles O(n²) at 60 fps; up to 1M on GPU | ~20% | ✅ [measured] CPU 25 ms for 3k all-pairs; WebGPU 0.44 ms for 3k, 0.16 ms per step for 1M (flow field) |
| Mouse/keyboard/touch, mic FFT, webcam + ML, MIDI, GUI | ~13% | ✅ Live Inputs (§6) |
| Seeded randomness, regenerate | most | ✅ p5-identical RNG/noise (§5.3) |
| High-res & SVG/plotter export | some | ✅ (§3.5, §5.2) |
| Third-party libs (p5.brush, p5.sound, ml5, Pixi, Paper, D3, Tone…) | many | ✅ Universal Sketch Host (§2) with licence gating |

---

## 2. Universal Sketch Host (any 2D library)

### 2.1 Execution contexts [measured: P6]

| Context | Can run | Stopping a runaway sketch | Speed |
|---|---|---|---|
| **Sandbox worker** (OffscreenCanvas, no DOM) | Canvas/WebGL/WebGPU libraries; p5 1.x/2.x with a ~70-line DOM shim; Pixi webworker build, Paper, Two, Konva, Rough, D3 non-DOM parts, regl/twgl/OGL, physics | `worker.terminate()` stops it **instantly** | fastest |
| **Per-sketch sandbox iframe main thread** (DOM available) | **everything**: SVG-DOM libraries, lottie-web SVG, Phaser, Tone/Strudel audio, ml5, lil-gui, q5 (does not run in a worker) | `iframe.remove()` **does NOT stop a hung script in Chrome**: the process kept a full CPU core busy until reload. New frames on the same site join the hung process. | good |

**Policy:**
- Choose the context automatically from the library manifest (P5 tiers).
- Run each sketch on its **own random subdomain** of a dedicated usercontent domain that is listed on the Public Suffix List, so each sketch gets its own process. A fresh site loads in ~14 ms [measured].
- If a sketch hangs, retire its subdomain, show a "reload sandboxes" banner, and rely on loop guards plus per-step deadlines.
- **Safari likely has no default site isolation**, so a hung iframe there may freeze the app [inference]. Prefer the worker context there and test early.

### 2.2 Universal virtualisation prelude (runs before any user or library code) [measured: P6]
- **Time:** a ~40-line prelude overrides `requestAnimationFrame`, timers, `performance.now`, `Date`, CSS animations and Web Animations, all driven by the document clock. Two fresh runs with random real delays produced **identical frames** at 0/15/45/299. Offscreen cross-origin iframes get no real rAF anyway, so the host drives every frame.
- **Randomness:** `Math.random` and `crypto.getRandomValues` are seeded per (sketch, seed). Most libraries seed their own RNG from `Math.random`, so this makes them deterministic too.
- **Environment:** `devicePixelRatio`, `innerWidth`/`innerHeight` plus a synthetic `resize`, and a `matchMedia` shim (overriding DPR alone doesn't affect `matchMedia`). Synthetic pointer, mouse and keyboard events reach library listeners.
- **Storage:** none in the sandbox (Cache API, IndexedDB, localStorage, OPFS and service workers all fail). The app caches library sources and **sends code in**.
- **Workers:** inside the sandbox a module worker from a `blob:` URL fails. Use a **classic worker** that `import()`s the blob [measured: P3/P1]. *This corrects doc 09 §A2.*

### 2.3 Capturing output [measured: P1, P6]

| Source | Method | Cost |
|---|---|---|
| Canvas2D/WebGL in worker | `createImageBitmap(canvas)`, or `transferToImageBitmap()` (the latter **clears the canvas**, so persistent layers must use `createImageBitmap`) | Chrome ~0.8–1.4 ms at 1080p, ~1 ms at 4K, cross-site included. Firefox ~14–15 ms at 1080p, ~57 ms at 4K |
| WebGL | capture **in the same task as the draw** (otherwise the drawing buffer is cleared); avoid `readPixels` (26 ms) | — |
| WebGPU canvas | `createImageBitmap` works | — |
| SVG DOM | serialise and import as **vectors**; or rasterise via a `data:` URL (stays readable; `blob:` taints) | — |
| VideoFrame | **cannot cross** the cross-site boundary; build it app-side from the ImageBitmap | — |
| Visible transferred canvas (`transferControlToOffscreen` into the sandbox) | **crashed the app tab in Chrome/Edge 158** and can't join Pixi blending | rejected |
| Sandbox iframe as a visible DOM layer | CSS blending works, but it can't sit between Pixi layers or be exported | rejected |

**Data flow:** sandbox draws → ImageBitmap over MessagePort (1–2 frames in flight; newest wins while scrubbing) → app uploads into **one reused Pixi texture per layer** → composited like any other layer.

### 2.4 Bridge between sketch and document
- **Params:**
  - an explicit `params` object (our API);
  - auto-detected `lil-gui`/Tweakpane controls (intercepted and turned into document params);
  - optional top-level `let`/`const` literals promoted on request.
- **Inputs to a sketch:** time, params, live inputs (§6), geometry/images from other layers (as JSON paths or ImageBitmaps).
- **Outputs from a sketch:** pixels (always); vectors (recorder or library adapter, §5.2); data values (as graph outputs).

---

## 3. Canvas layer (persistent raster)

### 3.1 Model
A new scene node kind, **`sketch`**, which is a procedural layer backed by a sandbox context:

```ts
interface SketchLayer extends SceneNodeBase {
  kind: 'sketch';
  runtime: { kind: 'app-api' | 'p5' | 'library'; version?: string; libraries: PinnedDependency[] };
  context: 'auto' | 'worker' | 'iframe';
  surface: { size: Vec2; pixelDensity: number; renderer: '2d' | 'webgl2' | 'webgpu'; willReadFrequently: boolean;   // fixed per layer (determinism)
             persistent: boolean; colorSpace: 'srgb' | 'display-p3' };
  codeModuleId: Id; params: Record<string, Param>; inputs: SketchInputBinding[];
  output: { pixels: true; vectors?: 'off' | 'record' | 'adapter'; data?: PortDecl[] };
  state?: { mode: 'free' | 'serializable'; checkpointEvery: number };   // scrubbing strategy (§3.3)
}
```
It is still a normal layer: transform, opacity, blend mode, mask, effects, keyframes, and use as a graph input (`sceneRef read:'image'`).

### 3.2 Browser facts that shape it [measured/doc: P1]
- OffscreenCanvas 2D and WebGL2 work in workers in Chrome and Firefox.
- In **Safari**:
  - `ctx.filter` is off by default through Safari 27.x, so it needs a polyfill.
  - WebGL in workers needs Safari 17+, with OS caveats.
  - Web fonts in workers are reported broken, so text needs a fallback through the vector text pipeline.
- `shadowBlur` ignores the transform, so the wrapper scales it by pixel density.
- Max sizes: Chrome 2D is ~268 M pixels (16384² OK, 16385² fails); the WebGL max texture is 16384.

### 3.3 Scrubbing persistent canvases
- A 1080p RGBA frame is **8.3 MB**, so caching every frame is infeasible.
- **Serialisable sketches** (state in a cloneable object, or our API's `state`) get checkpoints of canvas + buffers + state every K frames, then re-run forward from the nearest checkpoint.
- **Free-form sketches** (arbitrary closures): output frames are cached in an LRU (RAM preview), and backward scrubbing beyond the cache **replays from frame 0** in a fresh instance. Parked instances at checkpoint frames speed this up. An opt-in `save()`/`restore()` hook upgrades a sketch to serialisable.
- **Checkpoint encoding:** raw RGBA + deflate is exact (1080p ≈ 1.65 MB, 87 ms) [measured]. PNG was exact in Chrome but **not Firefox**; WebP "quality 1" is **not lossless**. Store checkpoints in the **app origin** (OPFS/IndexedDB), because the sandbox has no storage.

### 3.4 Determinism caveats [measured: P1]
- In Chrome, the same drawing differs between a GPU-accelerated canvas and a `willReadFrequently` canvas (max channel delta 83). Firefox differs from Chrome; repeat runs are bit-identical.
- **Rule:** export uses the same browser, GPU path and canvas flags as preview, and `willReadFrequently` is fixed per layer.
- **Privacy noise:** Safari, Firefox private windows and Brave add noise to canvas readback, so `pixels[]`-driven sketches may be non-deterministic there. Detect this (hash a probe canvas) and warn.

### 3.5 Export
- Video/PNG: frame-stepped through the host at export resolution (DPR faked; `pixelDensity` honoured).
- **Persistent layers can't be tiled** without replaying the sketch once per tile, so they are capped at the maximum canvas size, with a notice.
- SVG/Lottie: vectors if available (§5.2); otherwise a raster image with a notice in the export report.

### 3.6 Vector layers vs raster layers
- Hand-drawn and graph vector layers stay on the Pixi/kernel path:
  - glow and drop shadow come approximately from pixi-filters v6;
  - dashes come from the kernel;
  - conic gradients need a custom shader.
- User drawing code, persistent drawing, pixel reads, Porter-Duff composites and SVG/CSS filters go to the raster Canvas layer.

---

## 4. Real p5.js support ("p5 Sketch" runtime) [measured: P2]
- **p5 1.11.11 and 2.4.0 both run in a Web Worker** on an OffscreenCanvas with a ~70-line DOM shim. Global and instance modes, `createGraphics`, `text`, `blendMode`, `pixels`, WEBGL (WebGL2) and `createFramebuffer` all work. Use the `.min` build to avoid a Friendly Errors System issue.
- **Iframe mode** is needed for p5.sound, webcam/ml5 and DOM widgets.
- **Deterministic driving:** the host controls the clock and calls `noLoop()` + `await redraw()` per frame, which gives identical pixel hashes across runs. p5 1.x and 2.x differ in `frameCount`/`millis` semantics, so there is **one adapter per major version**.
- **Importer** (OpenProcessing / p5 editor):
  - detect the p5 version and libraries;
  - concatenate tabs;
  - load pinned CDN versions;
  - map setup→init, draw→step, `frameCount`/`millis`→document time, mouse/key variables→live inputs, `noLoop`/`redraw`→host-controlled, `saveCanvas`→export hooks;
  - assets go into the document asset store.
- The OpenProcessing API rate-limits unauthenticated use, so import uses pasted code or a URL with the user's own token.
- **q5.js 4.10.2 does not run in a worker** even with the shim, so it runs in iframe mode. Its licence is **LGPL-3.0-only**.
- **Licensing:** p5 is LGPL-2.1. It is loaded **unmodified and separately** in the sandbox, and **never bundled into our MIT export runtime** unless the user opts in (the export report states the LGPL obligations) ⚖️.

## 5. Our own p5-style API (MIT)

### 5.1 Shape
- About **150–200 functions**: the subset that covers the surveyed sketches (shapes, paths, colour/HSB, transforms, text, images, `createGraphics`, `pixels`, `blendMode`, `noise`/`random`, vectors, easing).
- Plus our extras: `params`, `state`, `input`, `geo` (kernel), `rng(stream)`.
- Code feels like p5 (`setup`/`draw`, global-style helpers) but is ESM and sandbox-safe.

### 5.2 One command buffer, two backends
- **Raster backend:** OffscreenCanvas 2D/WebGL2. Gives full p5 behaviour, including persistence.
- **Vector recorder:** commands go into our `Geometry2D` display list, which is editable, SVG/Lottie-exportable and usable as graph input.
  - It works at the **2D-context level**, so it also records raw `drawingContext` calls and real p5 1.x/2.x.
  - p5 2.x draws through `Path2D` objects that can't be read back, so those must be wrapped.
  - Persistent recordings grow without limit, so there are caps plus truncation/flattening (old strokes merged into a raster underlay).
  - p5 2.4's beta SVG recorder (`buildShape`/`saveSVG`) is **not** used: it crashes in workers on `DOMMatrix`, needs a DOM, and misses text and blend modes.

### 5.3 RNG and noise parity [measured: P2]
- p5 0.5.7, 1.11.11 and 2.4.0 use the **same** random generator and Perlin noise (seed 42 → `0.2523451747838408`).
- We reimplement both algorithms **clean-room** in MIT code so pasted sketches with `randomSeed`/`noiseSeed` match OpenProcessing output ⚖️ (algorithms aren't copyrightable; code is).
- Caveats:
  - `p5.Vector.random2D/3D` ignore `randomSeed` in p5 itself; we match that behaviour in compatibility mode and offer a seeded fix.
  - Noise state is global per p5 instance, so each sketch gets its own worker.

## 6. Live Inputs [measured: P3]

**Hard constraint:** inside `sandbox="allow-scripts"` (no `allow-same-origin`):
- `getUserMedia` fails (`SecurityError`).
- MIDI waits on a prompt or is refused.
- `VideoFrame`, `AudioData` and transferred streams **cannot cross** into it.
- `ImageBitmap` can (720p round trip ~1.6 ms median, 6.6 ms p95).
- `postMessage` round trip is ~0.4–0.5 ms.
- There is no Web Audio in workers.

**Architecture:**
- **Capture in the app origin:** pointer (coalesced events, capture), keyboard (only in interactive mode and only when the canvas has focus; Esc exits), MIDI, gamepad, mic, camera.
- **Analysis in app-origin workers:** our own FFT; MediaPipe Tasks Vision (Apache-2.0, ~14.9 MB WASM, self-hosted) for hand/face/pose.
- **The sandbox receives data only:** a per-frame `InputFrame` of typed arrays, plus camera `ImageBitmap`s on request. The sandbox `allow` list stays **empty**.
- **Live is a Param driver kind:** `{kind:'live', source:'pointer.x' | 'audio.fft[12]' | 'midi.cc[7]' | 'pose.leftWrist.x' …}`. User code sees `input.*`; p5 globals (`mouseX`, `mouseIsPressed`, `keyCode`…) are fed from it.
- **Sound output:** one app-origin `AudioContext` (the sandbox's stays suspended without `allow="autoplay"`). Export renders audio offline and muxes it with Mediabunny `AudioBufferSource`.
- **Record and replay:** "performance capture" saves inputs as document-timed tracks:
  - pointer/key/MIDI as events;
  - mic as an audio clip, re-analysed at export;
  - camera as a video asset;
  - tracking as a quantised track.
  Export **never reads live devices**.
- **Exported web pieces:** HTTPS, a click-to-start screen, a generated embed snippet with the right `allow` list. If permission is denied, fall back to the recorded performance, then artist-defined idle input, then default values.
- **Gaps:**
  - Safari has no Web MIDI; Firefox needs a site-permission add-on.
  - Firefox lacks `OfflineAudioContext.suspend`, hence our own FFT.
  - ml5 licence: npm says MIT, but GitHub shows no licence ⚖️.
  - p5.sound is LGPL ⚖️.

## 7. GPU: shaders, raw WebGL/WebGPU, simulations [measured: P4]

- **The sandbox does not isolate the GPU.** All contexts share one GPU and one GPU process, so a hung shader loses every context, Pixi's included. Chromium may then block WebGL for the *top-level* site, which is ours [doc snippet].
- **GPU defences (our own):**
  - a **crash-guard**: record the shader hash before its first draw; auto-disable it after a crash or context loss;
  - caps on passes and iterations;
  - tiled export rendering;
  - context-loss recovery.
- **Tiers:**
  - Shader **text** only (ISF, ShaderToy, our format) runs in the app's Pixi context. It is validated by the browser, so it can only hang the GPU or read textures we bind.
  - **User JS with raw WebGL2/WebGPU** runs on a sandbox-worker OffscreenCanvas and returns ImageBitmaps (Chrome ~1 ms at 1080p, measured in P1).
  - A **JS-to-shader** mode (TypeGPU-style; p5.strands ideas, LGPL so ideas only) traces in the sandbox and sends only shader text out.
- **Unified Shader Graph node:**
  - an ISF superset with buffers, passes and channels (including **previous-frame** feedback);
  - imports ShaderToy (Buffers A–D become persistent buffers; cubemap and Sound passes are refused) and ISF;
  - time, date and mouse come from the document clock and live inputs.
  - **Licence:** ShaderToy shaders default to CC BY-NC-SA 3.0 [doc snippet], so provenance and licence are stored per node, with a warning on commercial export.
- **Float support** (web3dsurvey):
  - float render targets ~99.96%;
  - float32 linear filtering and blending only ~59% on iOS;
  - so simulation buffers default to **RGBA16F**.
- **Simulation performance [measured]:**
  - CPU all-pairs 1k/2k/3k: 2.7/11.5/25.5 ms.
  - CPU grid hash 10k: 2.7 ms; 100k: 33–41 ms.
  - WebGPU all-pairs 3k/10k/30k: 0.44/1.6/4.1 ms.
  - WebGPU flow field 1M particles: 0.16 ms.
  - Reaction-diffusion 1024² float32: ~0.056 ms per step.
- **Determinism:**
  - Same-GPU runs were bit-identical over 200 steps.
  - Nothing guarantees this across devices, so simulation state is **baked**, recording which device baked it.
  - A 1024² float32 readback costs 19.8 ms and re-upload 6.3 ms, so checkpoints stay on the GPU and spill to the CPU asynchronously.
- **Pixel sort:** CPU first, with GPU as an accelerator. **Datamosh:** a simulated deterministic shader; real WebCodecs frame-dropping is experimental, for video input only.

## 8. Library compatibility summary [source-read: P5; not yet run in a worker]

| Tier | Libraries | Context |
|---|---|---|
| **1 — worker + virtual clock, with vectors** | Rough.js, Two.js, Paper.js, D3 (non-selection modules), Observable Plot, Vega (SVG strings), ZRender, thi.ng geometry, opentype.js, perfect-freehand | worker |
| **1 — worker, pixels only** | canvas-sketch (call the user's sketch function), Pts (bypass `CanvasSpace`), Konva, Pixi v8 (webworker build), p5.brush 3.x (standalone build), dotLottie, Anime.js 5, raw WebGL2/WebGPU, OGL, twgl, regl, luma.gl 10, TypeGPU, gpu.js, Matter engine, planck, Rapier (deterministic build), box2d3-wasm | worker |
| **2 — needs DOM** | SVG.js, lottie-web SVG, Rive, cables exports, Phaser 4, Excalibur, textmode.js, Tone.js, Strudel, ml5, lil-gui, Tweakpane, q5 | per-sketch iframe |
| **3 — needs shims** | Hydra (`self.window = self`; `tick(dt)`), Fabric (env shim; `toSVG` is DOM-free), Motion (needs rAF), lottie-web canvas (fake `document`), KAPLAY, Rune.js | worker + shim, or iframe |
| **4 — dropped** | Processing.js (deprecated), glslCanvas and ShaderToy runners (our shader node replaces them), Snap.svg, EaselJS, verlet-js, box2d-wasm v2, canvas2svg, kaboom, old `luma.gl` | — |

**Licence gating in the library picker** ⚖️:
- **Never offered or bundled:** GSAP (Standard License bars visual no-code animation tools).
- **Warn:**
  - AGPL: Hydra, Strudel.
  - GPL-3: RiTa.
  - Non-commercial: mixbox, p5.collide2d (CC-BY-NC-SA).
  - Paid for commercial use: lygia.
  - Custom: p5play (Creator Licence).
  - LGPL: p5, q5, p5.sound.
- All pinned with SRI and listed in exported `LICENSES.md`.

---

## 9. Changes to earlier documents

| Doc | Change |
|---|---|
| 05 architecture | Add **Universal Sketch Host** (per-sketch site isolation; worker/iframe auto-selection) and **Live Input service** (app origin) as components |
| 06 data model | Add `SketchLayer` (`kind:'sketch'`); add the `live` Driver kind; add `InputTrack` (recorded performances); add licence and provenance fields on code modules and shaders |
| 07 engine | Sketch layers are stateful sinks with frame caches and checkpoints. Graph nodes can read sketch outputs (image, vectors, data) |
| 08 rendering | One reused Pixi texture per raster layer; ImageBitmap ingest; GPU crash-guard; RGBA16F simulation default |
| 09 runtime | Classic worker + `import()` of blob (not module worker from blob); per-sketch subdomains; storage lives in the app; inputs captured in the app origin |
| 11 roadmap | Canvas layer + p5-style API + real-p5 runtime move into **Phase 4 / M1**; Live Inputs into Phase 6; Shader Graph + raw GPU into Phase 7 |
| 12 decisions | Principle "code is never limited" added; GPU isolation risk added |

## 10. Spikes still required (Phase 0 additions)
1. Firefox and Safari: hang behaviour of cross-site iframes, worker DOM shim for p5, ImageBitmap ingest timings (desktop Firefox and Safari).
2. Import maps inside the sandbox iframe.
3. The context-level vector recorder against ~30 real OpenProcessing sketches.
4. p5.brush 3.x and p5play in a worker; fonts and images in the worker shim.
5. Smoke-test every Tier-1 library in a worker.
6. Cross-process ImageBitmap cost with many simultaneous raster layers (e.g. 10 × 1080p).
7. Long-recording clock drift and mic-analysis alignment in export.
