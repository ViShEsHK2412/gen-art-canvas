# P2: p5 compatibility and an immediate-mode drawing API (raster and vector recording)

*Research date 2026-12-08. Track B-p5. Labels: **[verified-source]** means I read it in source code. **[verified-spike]** means I ran it in Chrome via chrome-devtools. **[verified-doc]** means it comes from docs, a README or registry metadata. **[inference]** means my reasoning, not verified. Nothing here is legal advice. Every licence statement needs **legal review**.*

Sources and spikes:
- p5.js `processing/p5.js` HEAD `d9276fd` (2026-12-06, `v2.4.0-101`, package.json `"version": "2.4.0"`, `"license": "LGPL-2.1"`). The Windows checkout fails on test screenshot filenames that contain `&&`/`||`, so I extracted `src/` with `git show` into `scratchpad/repos/p5src/`.
- CDN builds `p5@2.4.0` (banner "November 11, 2026"), `p5@1.11.11` and `p5@0.5.7`, plus `q5@4.10.2`.
- Repos: `q5js/q5.js`, `zenozeng/svgcanvas`, `zenozeng/p5.js-svg`, `golanlevin/p5.plotSvg`, `acamposuribe/p5.brush`. All are under `C:/Users/VISHES~1/AppData/Local/Temp/claude/s/953330320536/scratchpad/repos/`.
- Spikes: `C:/Users/VISHES~1/AppData/Local/Temp/claude/s/953330320536/spikes/B-p5/`. Files: `dom-shim.js`, `worker.js` + `index.html` (does p5 run in a worker), `rec-worker.js` + `rec.html` (vector capture), `drive-worker.js` + `drive.html` (host-driven deterministic stepping, WEBGL). To run them, use `python -m http.server` in that folder and open the HTML in Chrome.

---

## 0. TL;DR

1. **Real p5 1.11 and 2.4 run inside a DedicatedWorker on an OffscreenCanvas** with a DOM shim of about 70 lines. Global mode, instance mode, `createGraphics`, `image`, `text`, `blendMode`, `loadPixels`/`pixels`, `WEBGL` (WebGL2) and `createFramebuffer` all worked. Without a shim, both versions fail at load time. [verified-spike]
2. **Seeded output is bit-identical across runs** when the host drives frames with `noLoop()` plus `await redraw()` and a host-controlled `performance.now`. p5 1.11 and 2.4 count `frameCount` and `millis` differently under the same driving: 31 frames and 500 ms against 29 frames and 467 ms after 30 `redraw()` calls. Each p5 version therefore needs its own adapter. [verified-spike]
3. `random()`/`randomSeed()` and `noise()`/`noiseSeed()` use the **same algorithms in 0.5.7, 1.11.11 and 2.4.0**: an LCG with m=2³², a=1664525, c=1013904223, and Perlin-ish value noise with a 4096-entry table. With seed 42, both 1.11 and 2.4 give `random()` = `0.2523451747838408` and `noise(.5,.5)` after `noiseSeed(7)` = `0.534791426587617`. [verified-source + verified-spike]
4. **p5 2.4.0 ships a beta vector recorder** (`createShape`/`buildShape`/`getSVG`/`saveSVG`, `src/shape/svg/*`). It hooks `renderer.drawShape`. Inside a worker it fails twice: `new DOMMatrix(matrix)` throws, which a shim fixes, and `getSVG` needs `XMLSerializer`/`createElementNS`. It records only fill, stroke, weight, cap and transform. **Text is not recorded, and neither is blend mode.** [verified-source + verified-spike]
5. Recommendation: **(a)** a "p5 Sketch" node runs **unmodified, pinned p5 from the CDN in a sandbox worker with our DOM shim**. A fallback runs the same thing on the sandbox iframe's main thread for sketches that need a real DOM, audio or a webcam. Vector capture uses a **context-level recorder**, meaning a recording 2D context plus a recording `Path2D`, so it works the same way for p5 1.x and 2.x. **(b)** Our own built-in immediate-mode API (`@app/draw`) is a **p5-flavoured subset written from scratch (MIT)**. It has one command stream and two backends: raster (OffscreenCanvas 2D) and recorder (Geometry2D display list). It reimplements the p5 RNG and noise *algorithms* from their published descriptions for seed parity. p5 itself is never bundled in the MIT exported runtime unless the user opts in. **Legal review.**

---

## 1. Can real p5 run in a Web Worker with OffscreenCanvas?

### 1.1 Source evidence for p5 2.x DOM dependencies [verified-source, `scratchpad/repos/p5src/src`]

| Location | DOM use | Worker impact |
|---|---|---|
| `core/main.js` constructor | Global mode reads `window.hitCriticalError` with no guard and binds globals onto `window`. Focus/blur listeners and the `document.readyState` gate sit behind `typeof window !== 'undefined'`. | Instance mode is *partly* guarded. Global mode needs `window`. |
| `core/main.js #_setup` | Default `createCanvas(100,100)` only `if (typeof window !== 'undefined')`. Canvases get `style.touchAction` through `document.getElementsByTagName('canvas')`. | Guarded. |
| `core/main.js _draw` | `window.requestAnimationFrame(...)`, or `setImmediate` when there is no window | `setImmediate` does not exist in browser workers. That loop would throw, but we drive frames ourselves (§1.4). |
| `core/p5.Renderer2D.js:18-62` | `document.createElement('canvas')`, `elt.style.*`, `classList.add`, `document.getElementsByTagName('main')`, `document.body.appendChild` | **Hard dependency.** Needs a shim. |
| `core/p5.Renderer.js:75` | `window.devicePixelRatio`, guarded | OK |
| `core/environment.js` (30 refs), `dom/*`, `events/pointer.js` | Window size, DOM elements and pointer listeners | Inputs must be fed by the host. `createSlider` and similar need a real DOM. |
| `shape/svg/svg_export.js:259,270,853` | `document.createElementNS`, `XMLSerializer` | `getSVG` fails in a worker (spike). |
| `core/init.js _globalInit` | Returns early if there is no `window`. Otherwise it auto-instantiates when `window.setup`/`window.draw` exist. | Gives us control over when p5 starts. |
| `core/main.js:166 registerAddon(addon)` | `addon(p5, p5.prototype, lifecycles)` with hooks `presetup/postsetup/predraw/postdraw/remove` (`main.js:39-45`) | **Clean injection point** for our bridge in p5 2.x. 1.x uses `p5.prototype.registerMethod`. [inference for 1.x] |

### 1.2 Spike results (Chrome, `spikes/B-p5/index.html` → `worker.js`) [verified-spike]

| Build | No shim | With `dom-shim.js` |
|---|---|---|
| p5 2.4.0 `p5.js` | Load error `Cannot read properties of undefined (reading 'then')`, then `p5 is not a constructor` | Instance and global modes both work. The canvas is an `OffscreenCanvas`. `createGraphics`+`image`, `text`, `blendMode(ADD)`, `loadPixels` (160000 bytes for 200²) and `convertToBlob` all work. One non-fatal unhandled rejection comes from FES `fetchScript` (`reading 'src'`, it looks for `<script>` tags). |
| p5 2.4.0 `p5.min.js` | (not tried) | Same results with **no FES error**, because the min build strips FES. |
| p5 1.11.11 `p5.js` | `ReferenceError: window is not defined` at load | Instance and global modes both work with no errors. |
| p5 2.4 and 1.11, `WEBGL` | – | `createCanvas(64,64,WEBGL)` gives a `WebGL2RenderingContext`, and `createFramebuffer()` works (`drive-worker.js`). |
| q5 4.10.2 | `ReferenceError: global is not defined` (`q5.js:503`: `else global.window = 0`) | Still fails: `document.head.insertAdjacentHTML is not a function` (`Q5.modules.display`). q5 needs a bigger shim, and I did not pursue it. |

What the shim does (`dom-shim.js`): `self.window = self`. `document.createElement('canvas')` returns an `OffscreenCanvas` decorated with `style`, `dataset`, `classList`, `id`, `getBoundingClientRect` and no-op `appendChild`/`append`/`addEventListener`. Other elements are plain decorated objects. `document.getElementsByTagName('main')` returns a stub. The shim adds `HTML*Element` placeholder classes and `matchMedia`/`getComputedStyle` stubs, and patches `DOMMatrix` (§4.2).

### 1.3 Worker or the sandbox iframe's main thread? (**Design**)

| | Sandbox **worker** + DOM shim (default) | Sandbox **iframe main thread** (fallback mode) |
|---|---|---|
| Kill runaway code | `worker.terminate()`, a hard stop | Cannot terminate a thread. We remove the iframe. With a cross-site iframe, Chromium site isolation puts it in a separate process (OOPIF), so removing it frees the renderer. An infinite loop still blocks that iframe process until removal. [inference] We also add an AST loop guard (p5-editor style, see doc 09 §A1). |
| Parallelism | N sketches on N workers | One thread per iframe. Several sketches need several iframes. |
| DOM-dependent p5 API (`createSlider`, `createCapture`, `createDiv`, `select`, `windowResized`, real fonts via CSS) | Not available. We stub them or map them to our params (§6). | Works. |
| Web Audio (p5.sound) | **No `AudioContext` in workers** [inference, standard API surface]. Not feasible. | Works inside the iframe. Autoplay needs a user gesture, and cross-origin iframes need `allow="autoplay"` [verified-doc, MDN Autoplay guide]. |
| Webcam / ml5 | `getUserMedia` is window-only. ml5's MediaPipe/TF.js expect a window/DOM. [inference] | Feasible with `allow="camera"` on the iframe. Needs a permission prompt plus our own consent UI. [inference: check sandboxed opaque-origin behaviour in a spike] |
| Determinism and frame driving | Host-driven (§1.4) | Same, but rAF must be hijacked. |

**Decision:** the default is the worker. The node switches to "iframe mode" automatically when the importer detects p5.sound, ml5, `createCapture`, p5 DOM functions or lil-gui, or when the user asks for it. Iframe-mode sketches are marked "live/interactive: not deterministic for export" unless they pass the determinism check (§5.3).

### 1.4 Driving the sketch from the host (deterministic frames) [verified-spike, `drive-worker.js`]

The worker overrides `performance.now = () => T`, where T is document time set by the host, before it loads p5. Its `setup` calls `noLoop()`. For each host frame it does `T += dt; await inst.redraw()`. Two runs gave the same pixel hash (2.4: `42ef907a`; 1.11: `7e024275`). **Version differences:** after 30 `redraw()` calls, p5 2.4 reports `frameCount` 29 and `millis` 467, while 1.11 reports 31 and 500. 2.x resets `_millisStart` at the end of setup (`main.js` "so that millis() starts at 0 when the draw loop begins"). So the adapter must not assume that `frameCount` equals our frame index. It reads p5's own counters and has a golden test per p5 version (§5.3).

---

## 2. p5 add-ons in the sandbox

| Add-on | How it works | Worker? | Licence |
|---|---|---|---|
| **p5.brush** 3.3.2 (`acamposuribe/p5.brush`, pushed 2026-11-30) | The p5 build *requires p5 2.x and a `WEBGL` canvas* (README lines 22-50). Its GL compositor lives in `src/adapters/p5/compositor.js`, `src/core/gl/*`, `src/fill/gl_fill.js`. A **standalone build** (`p5.brush/standalone`) needs no p5 and "WebGL2 browser only". | p5 WEBGL works in a worker (spike), so the p5 build is likely to work [inference]. The standalone docs show `OffscreenCanvas` "in a Web Worker" (`docs/standalone.md:265`) [verified-doc]. | **MIT** [verified-source LICENSE.md, npm] |
| **p5.sound** (classic `processing/p5.js-sound`, served at `p5@1.11.11/lib/addons/p5.sound.js` v1.0.1) | Web Audio, bundles parts of Tone.js | No (no AudioContext). Iframe mode only. | **MIT** (file header, GitHub API) |
| **p5.sound.js** (new, `processing/p5.sound.js`, npm `p5.sound` 0.4.2, "minimal wrapper for Tone.js") | Tone.js | Iframe mode only | **LGPL-2.1** (npm + GitHub API) |
| **ml5** 1.5.1 | Depends on `@tensorflow/tfjs`, `tfjs-backend-webgpu`, `@mediapipe/*`, `@huggingface/transformers` (npm deps) | Iframe mode (webcam/DOM). Heavy downloads. | npm says **MIT**; GitHub reports `NOASSERTION`. Check the LICENSE file. TF.js and MediaPipe are Apache-2.0. |
| **p5play** 3.35.5 | Requires a global `planck` (`p5play.js:11-14`: "You need to load planck.js before p5play!"). planck is **MIT**. | Probably works in a worker with the shim [inference, untested] | **"p5play Creator License"**, not OSI. Clause 1d forbids use for teaching CS. Clause 1b allows redistribution only "as part of their own applications". **We may load it from the CDN on the user's behalf, but never bundle or redistribute it. Legal review.** |
| **p5.pattern** (`SYM380/p5.pattern`) | Fills patterns through `drawingContext` | Likely works [inference] | **MIT** (GitHub API) |
| **p5.plotSvg** 0.3.0 | Overrides about 40 p5 API functions while recording (`lib/p5.plotSvg.js:652 overrideP5Functions`) and stores `session.commands`. Saving uses `document.createElement('a')`. "compatible with p5.js 1.4.2 through 1.11.13; … 2.3.4 … most 2D geometry" (README:45) | Recording should work. Saving must be redirected. [inference] | **MIT** |
| **p5.js-svg** 1.6.0 | A `p5.RendererSVG` replaces the canvas with **svgcanvas** (`src/p5.RendererSVG.ts`). "v1.6.x is compatible with p5.js v1.11.x" | No: svgcanvas builds a real SVG DOM (`createElementNS`, `context.js:268`) | **MIT** |
| **p5.collide2d** 0.7.3 | Pure maths | Yes | **CC-BY-NC-SA-4.0** (npm). Non-commercial, so warn the user. |
| **lil-gui** 0.21.0 | DOM | Iframe mode, or map to our params | MIT |
| **p5.js-compatibility** (`processing/p5.js-compatibility`: `preload.js`, `shapes.js`, `data.js`) | Adds 1.x features to 2.x | Yes | LGPL-2.1 |
| q5.js 4.10.2 | p5-compatible, c2d + WebGPU (`src/q5-webgpu.js`) | No, even with our shim (§1.2) | **LGPL-3.0-only** (header `@license LGPL-3.0`, npm, LICENSE.md) |
| Processing.js 1.6.6 | Java-mode transpiler | – | npm says MIT. GitHub `NOASSERTION`. **Archived**, last push 2018-12-04. |

**Library policy (Design):** use a curated allow-list of library ids mapped to `{CDN URL pinned to an exact version, SRI hash, mode: worker|iframe, licence, warning}`. Unknown script tags are loaded only after the user confirms, and only from allow-listed CDNs, as the CSP in doc 09 §A2 requires.

---

## 3. Alternatives and licensing

- **Run real p5 (LGPL-2.1), unmodified and loaded separately from a CDN, inside the sandbox.** This is the strongest compatibility story. LGPL obligations look easy to meet: we do not modify p5, it is a separately loaded and replaceable file, and we show licence and source links. The shim and adapter are *our* code, loaded next to p5, and do not patch p5's files. The `DOMMatrix` and `Path2D` replacements are global shims, not modifications to p5. [inference] **Legal review**, especially on whether runtime monkey-patching of `renderer.drawShape` or `drawingContext` counts as a "modification".
- **Exported standalone runtime (MIT):** never include p5. If a user exports a project that contains a p5 Sketch node, the export (a) bakes the node to geometry or raster, which is the default, or (b) on explicit opt-in, adds `<script src=…p5@x.y.z…>` with an LGPL notice. That keeps our runtime MIT. **Legal review.**
- **q5.js:** LGPL-3.0-only, which is stricter than p5's LGPL-2.1 (installation-information and anti-tivoisation terms). It does not load in a worker, and global-mode auto-detection is tied to `window`. Its only real advantages are speed and WebGPU. **Do not adopt.** Users can still pick it as a "library" in iframe mode.
- **Processing.js:** archived. Java-mode sketches are about 1% of the survey. Show "unsupported, convert manually", or load it unmodified in iframe mode at best effort.
- **Our own p5-compatible API**, the "p5-lite" subset that powers the built-in API in §7. From the survey's feature counts (`research/notes/I-openprocessing-survey.md`, about 99 sketches), a subset that covers most 2D sketches is:
  - shapes: `background/clear/fill/noFill/stroke/noStroke/strokeWeight/strokeCap/strokeJoin`, `point/line/rect/square/ellipse/circle/arc/triangle/quad`, `beginShape/vertex/bezierVertex/quadraticVertex/curveVertex|splineVertex/beginContour/endShape(CLOSE)` (27/99)
  - transforms: `push/pop/translate/rotate/scale/shearX/Y/applyMatrix/resetMatrix`
  - colour: `colorMode(RGB/HSB/HSL)` (20/99), `color/lerpColor/red…alpha`, alpha (30/99), `blendMode` (12)
  - maths: `random/randomSeed/randomGaussian/noise/noiseSeed/noiseDetail` (35/99), `map/lerp/constrain/dist/…`, `p5.Vector`
  - time and inputs: `frameCount/millis/deltaTime` (58/99), `mouse*/key*` (47/28)
  - type: `text/textSize/textAlign/textFont` (19)
  - buffers and pixels: `createGraphics` + `image` (13), `get/set/copy` (17/18), `loadPixels/pixels` (6), `clip` (8), `filter` (9, raster only), `drawingContext` passthrough (15)

  Rough size: 150–200 functions. That is feasible, but matching p5 *pixel for pixel* is not a goal. Exact compatibility comes from running real p5 (§5). **Write the code from scratch. Do not copy p5 source into MIT code.** (Algorithms are not copyrightable. Expression is. **Legal review.**)

---

## 4. Vector recording of immediate-mode drawing

### 4.1 Prior art

| Approach | Examples | Pros | Cons |
|---|---|---|---|
| **API-level override** (wrap `rect`, `vertex`, …) | p5.plotSvg (`overrideP5Functions`, about 40 functions), p5 2.4 `ShapeRecorder._interceptTransforms` | Semantic shapes (circle stays a circle) | Depends on the p5 version (plotSvg needs separate 1.x/2.x paths). Misses `drawingContext.*` raw calls and anything the library draws internally. |
| **Renderer-level hook** (`renderer.drawShape(p5.Shape)`) | p5 2.4 beta `svg_export.js:120 _svgCaptureAdapters` (drawShape, background, clear, image) | Gets p5 2.x's unified `p5.Shape` (contours of Anchor/LineSegment/BezierSegment/SplineSegment/Arc/Ellipse/Rect primitives, `custom_shapes.js:23-687`). Exact curves. | **2.x only.** Private internals (`renderer.states.fillColor`, …). Text bypasses it (`Renderer2D._renderText` → `fillText`, `p5.Renderer2D.js:905-925`). Blend, clip, dash and shadow are not captured (`_svgCaptureState` keeps only `transform, fill, stroke, strokeWeight, strokeCap`, `svg_export.js:232-243`). |
| **Context-level recorder** (a mock `CanvasRenderingContext2D`) | canvas2svg → **svgcanvas** 2.6.0 (MIT, `context.js`), which p5.js-svg uses | Library- and version-independent. Sees transforms (CTM), clip, `drawImage`, `fillText`, gradients and patterns. | svgcanvas needs a DOM (`document.createElementNS`). `getImageData` rasterises the SVG. `putImageData`, `createImageData` and `globalCompositeOperation` are no-ops (`context.js:1407-1410`). Semantics drop to paths (a circle becomes an arc path). |
| **Command-list / display list** | Pixi `GraphicsContext`, Paper.js path items, our Geometry2D | Native to our document | Needs a front end (one of the three above) |

### 4.2 Spike: capturing p5 2.4 drawing in a worker (`rec-worker.js`) [verified-spike]

- **p5's own `buildShape`** first failed with `TypeError: DOMMatrix can't be constructed with strings on workers`. The cause is `TransformStack.push` → `new DOMMatrix(this.current)`, which stringifies the matrix argument in a worker. After a 3-line `DOMMatrix` subclass shim (copy a/b/c/d/e/f), the AST came out as `scope, background, scope, shape(rect fill=#ff0000), shape(bezier), shape(circle), scope, shape(line)`. **`text('hello')` was absent.** `getSVG` then failed: `XMLSerializer is not defined`.
- **Our own `drawShape` interceptor** reads `drawingContext.getTransform()` (the full CTM, so the push/pop/translate/rotate stack comes free), the renderer fill/stroke/weight, and `ctx.globalCompositeOperation` (`blendMode(ADD)` showed up as `lighter`, matching `constants.js:865 ADD = 'lighter'`), and visits primitives. Output example: `{m:[0.955,0.296,-0.296,0.955,100,100], fill:'#ff0000', stroke:'#000000', sw:2, cmds:[['rect',-20,-20]]}` and `{cmds:[['M',0,0],['C',30,-40,60,40,90,0]]}`. Caveats: style reading through private `states` behaved oddly after `pop` (stroke showed as `#00000000`). This is fragile private API.
- **p5 1.x → 2.x API break, found by accident:** a 1.x-style `bezierVertex(x2,y2,x3,y3,x4,y4)` call crashed p5 2.4's own `visitBezierSegment` (`reading 'position'`). In 2.x, `bezierVertex(x,y)` adds one control point (`shape/custom_shapes.js`, `bezierOrder`). `curveVertex` is gone in favour of `splineVertex` (`custom_shapes.js:2502`), and `preload` is gone. The official LGPL **p5.js-compatibility** add-on (`preload.js`, `shapes.js`, `data.js`) restores them. The importer must pick p5 1.x for 1.x code, or add the compat add-on (§6).
- **p5 2.x fills opaque `Path2D` objects** (`Renderer2D.drawShape` → `drawingContext.fill(visitor.path)`, `p5.Renderer2D.js:280-300`). `Path2D` cannot be read back, so a context-level recorder must **also replace the global `Path2D`** with a recording class. That class keeps the commands and forwards to a real Path2D, and the recording context unwraps it. [inference, not spiked]

### 4.3 Recommended capture design for the p5 Sketch node (Design)

A **context-level `RecordingContext2D`** sits in front of the real OffscreenCanvas context, plus a **`RecordingPath2D`**:
- It wraps the context rather than using a JS `Proxy` over the host object. Proxies break `this` on host methods and need per-property binding. [inference] We install the wrapper in the shim's `createElement('canvas')`: our `getContext('2d')` returns the recording wrapper that forwards to the real context. That covers p5 1.x, 2.x, `createGraphics` buffers, add-ons that use `drawingContext`, and raw `drawingContext.*` code.
- It records: path commands (`moveTo/lineTo/bezierCurveTo/quadraticCurveTo/arc/arcTo/ellipse/rect/roundRect/closePath`) with the **CTM captured at each `fill`/`stroke` call**. Coordinates are stored in local space plus the matrix, so transforms stay editable. It also records fill/stroke style (colour, `CanvasGradient`, through a recording `createLinearGradient`/`createRadialGradient`), `lineWidth/lineCap/lineJoin/miterLimit/setLineDash/lineDashOffset`, `globalAlpha`, `globalCompositeOperation` (mapped to our blend modes; unsupported modes are flagged), `clip()` (as a clip group around later items until `restore`), `fillText/strokeText` (text item with font string, align and baseline), `drawImage` (image item that references the source bitmap or buffer id), and `shadowBlur/shadowColor` (effect attribute, or flagged).
- **Not vectorisable:** `getImageData/putImageData/pixels`, `filter()`, `ctx.filter`, WEBGL drawing and shaders. When any of these happen, the frame is marked **"raster-tainted"**. The vector output then keeps the shapes recorded so far plus a *raster layer item* (an image snapshot of the tainted buffer), and the UI shows what was lost.
- Each `createGraphics` buffer gets its own recording stream. `image(buffer, …)` becomes a **group instance** that references the buffer's display list (with its transform), as long as the buffer is untainted. Otherwise it becomes an image item.

**Accumulation** (54 of 99 survey sketches never clear, and about 26 really accumulate): a recorder that keeps every frame grows without bound. Policy:
1. `background()` or `clearRect` over the whole canvas with an opaque fill and an identity CTM **truncates** the display list, because everything underneath is occluded.
2. Hard caps per node: max items (e.g. 200k), max path vertices (e.g. 2M) and max bytes. When a cap is hit, **flatten**: rasterise the oldest N items into a "baked underlay" image item and keep recording on top. Or stop recording with a warning ("vector capture limited to first K frames").
3. Capture modes: `off` (raster only, the default for animated sketches), `frame` (record only the frame being exported), `accumulate(range)` (record frames a..b for plotter or SVG export), `on-demand` (snapshot the current frame to vectors through "Capture as vectors").
4. Optional post-passes in our geometry engine: merge consecutive same-style paths into one compound path, drop items fully covered by an opaque translucent-`background` overlay (`background(c, alpha)` trails cannot be represented exactly; record them as a semi-transparent rect item, which is visually correct but heavy, so cap them), and simplify or quantise near-duplicate segments.

---

## 5. Seeded randomness parity

### 5.1 Algorithms [verified-source]

- `src/math/random.js:9-34`: `m=4294967296, a=1664525, c=1013904223` (Numerical Recipes LCG). `state = (a*state + c) % m; return state/m`. Seed: `(val == null ? Math.random()*m : val) >>> 0`. `random()` uses the LCG only after `randomSeed()`; otherwise it calls **`Math.random()`** (`random.js:274-281`). The array, min and max overloads are `rand*len`, `rand*min` and `rand*(max-min)+min` after swapping min and max. `a*state < 2^53`, so the arithmetic is exact in float64.
- `src/math/noise.js`: `PERLIN_SIZE=4095`, YWRAPB=4, ZWRAPB=8, `perlin_octaves=4`, `amp_falloff=0.5`, `scaled_cosine(i)=0.5*(1-cos(iπ))`. The table is 4096 values. Without `noiseSeed`, it is filled **lazily from `Math.random()`** on the first `noise()` call (`noise.js:269-271`). `noiseSeed` fills it from an LCG with the same constants. Negative coordinates are mirrored (`x = -x`).
- **Unseeded paths:** `p5.Vector.random2D/random3D` call `Math.random()` directly (`math/p5.Vector.js:3150-3171`), so `randomSeed` does not affect them. `randomGaussian` keeps a module-level `y2` cache, and `perlin` is a module-level variable. Both are **shared by all p5 instances in the same realm**, so we need one worker per sketch (or per `createGraphics` that runs a separate instance). [verified-source + inference]
- The same constants appear in p5 0.5.7 (`p5_0.5.7.js:24349`, `:24591`), 1.11.11 (`:106820`, `:107236`) and 2.4.0 (`:92129`, `:92542`). [verified-source, CDN builds]

### 5.2 Parity consequences

- Sketches that call `randomSeed(k)`/`noiseSeed(k)` will match OpenProcessing **when they run on real p5** (the p5 Sketch node), provided the call sequence is the same. That includes the number of `random()` calls per frame, which depends on our frame driving and on `frameCount` semantics (§1.4).
- Unseeded sketches use `Math.random`. Our sandbox prelude seeds `Math.random` per node (doc 09 §A2), so they become **deterministic in our app but different from OpenProcessing**. They were never reproducible there anyway.
- `Math.cos` in `scaled_cosine` is not guaranteed to be correctly rounded across engines. Chrome, Firefox and Safari may differ in the last ulp, so noise can differ by about 1e-16 between browsers [inference]. Golden tests run per engine, and export runs on a pinned engine.
- **Built-in API (§7):** reimplement LCG plus value-Perlin from the *algorithm description* above, in clean-room MIT code, and expose `rng.p5Compat(seed)` and `noise.p5Compat(seed)` alongside our default better generators (e.g. PCG/sfc32 and simplex). These are algorithm facts (constants from Numerical Recipes, the Perlin structure), not copied code. Write a test vector suite: seed 42 → `0.2523451747838408`, and `noiseSeed(7); noise(.5,.5)` → `0.534791426587617` [verified-spike]. **Legal review** of clean-room provenance: the person who writes it should work from this spec, not the LGPL file.

### 5.3 Determinism check

The node runs the first K frames twice in fresh workers and compares pixel hashes. This is cheap and reuses the spike pattern. A sketch that matches is marked "deterministic (export-safe)". Otherwise it is "live only": render export captures real-time frames, with a warning.

---

## 6. Import path for OpenProcessing and the p5 editor (Design)

**Inputs:**
- OpenProcessing sketch id. The API (`/api/sketch/{id}`, `/code`, `/libraries`) exists but is rate-limited without a user token [verified: the response text is "API rate limit exceeded… create an API token…"]. Let the user paste a token, or import from a downloaded zip.
- p5-editor zip/URL: `index.html` + `sketch.js` + assets.
- Pasted code.

**Pipeline:**
1. **Parse `index.html` script tags** for CDN URLs and turn them into `{lib, version}`: `p5@x.y.z`, `p5.sound`, `ml5`, `p5.brush`, and so on. If no tag is present (OpenProcessing stores p5 version and mode as metadata), use the API metadata, or fall back to heuristics:
   - `async function setup`, `await load*`, `splineVertex`, `bezierOrder`, `clip(`, `createFramebuffer`, `p5.strands` mean **2.x**.
   - `preload(`, `curveVertex`, 6-argument `bezierVertex`, `textWidth`-era APIs mean **1.x**.
   - Otherwise use the newest 1.11.x, which is the most tolerant of old code. [inference]
2. **Pin versions:** map 0.5–0.10 to that exact version when it is available on the CDN, and record the SRI hash in `Project.dependencies`. Unknown libraries need confirmation (§2).
3. **Concatenate tabs** in the original order into one classic script. OpenProcessing tabs are loaded as separate `<script>`s in global scope, so concatenation must keep sloppy-mode global semantics. Use a classic worker with `importScripts(blobURL)` per tab, not ES modules. Global-mode p5 needs `window === self`, which the shim provides. HTML-mode sketches go to iframe mode.
4. **Assets:** upload them to project storage, rewrite relative `load*()` paths to blob or asset URLs, and route `loadImage`/`loadFont` through the shim's `fetch`, which is allow-listed. Fonts in workers need `self.fonts` (FontFace in workers): spike needed.
5. **Lifecycle mapping:**
   - `preload`/async `setup` → node `init` (awaited, with a long timeout).
   - `draw` → per-frame `step`, driven by `await redraw()` under document time (§1.4).
   - The canvas is persistent across frames, which is the default p5 accumulation semantics.
   - `frameCount`/`millis`/`deltaTime` come from p5, which is fed by the host clock.
   - `frameRate(n)` becomes a hint for the node's step rate.
   - `noLoop()` marks the node static: evaluate once and cache. `redraw()`/`loop()` from input handlers trigger re-evaluation.
6. **Inputs:**
   - The host forwards viewport pointer and keyboard events in canvas space to the worker. The adapter sets `mouseX/Y`, `pmouseX/Y`, `mouseIsPressed`, `key`/`keyCode` and calls `mousePressed()` and the other handlers.
   - In export or render mode, inputs come from a recorded input track or are frozen, so export stays deterministic.
   - `windowWidth/Height` = node canvas size.
7. **Side effects:**
   - `save()`/`saveCanvas()`/`saveGif()`/`saveSVG()`/plotSvg `exportSVG` are redirected to "add to export queue / download from host" through the bridge. The shim never creates `<a download>`.
   - `createSlider` and lil-gui are mapped to node params where possible (`createSlider(min,max,val,step)` → param.float), otherwise iframe mode.
   - `createCapture`/p5.sound/ml5 force iframe mode and permission UI.
8. **Output:** the node outputs `raster` (an `ImageBitmap` transferred per frame, shown as a Pixi Sprite texture) and optionally `vectors` (the Geometry2D display list from §4.3).

---

## 7. Recommended design

### (a) "p5 Sketch" compatibility node

```
graph worker ──MessagePort──► sandbox iframe (cross-site, sandbox=allow-scripts)
                               └─ p5 worker (one per sketch instance)
                                    prelude: seeded Math.random, host clock → performance.now/Date,
                                             dom-shim (window=self, canvas→OffscreenCanvas, DOMMatrix fix,
                                             Recording getContext('2d') + RecordingPath2D when capture≠off)
                                    importScripts(p5@pinned.min.js [+compat addon] [+allow-listed libs])
                                    importScripts(tab1..tabN as blob URLs)   // global mode
                                    bridge: new p5() (global) | new p5(fn) (instance); noLoop; await redraw() per host step
                               └─ (iframe mode) same bridge on iframe main thread for audio/webcam/DOM
```
- Message API (fits doc 09 protocol): `load{code, libs, version, size, pixelDensity, captureMode}` → `loaded{p5Version}`; `step{t, dt, inputs}` → `frame{bitmap, vectors?, taint?, frameCount}`; `event{type,...}`; `reset{seed}`.
- Timeouts: the watchdog terminates the worker. In iframe mode it removes the iframe. Both respawn from a warm pool.
- `pixelDensity(n)`: honoured, with a cap set by the export resolution. Export at high resolution re-runs from setup with a scaled `pixelDensity`, so the sketch is not upscaled.
- Testing: golden-image corpus from the survey sketches (2989365 seeded recursion, 2959304 flow-field accumulation, 3035379 createGraphics, 2985636 clip, 3019066 p5.brush), per p5 version.

### (b) Built-in immediate-mode API `@app/draw` (MIT, our code)

- **One command stream, two backends.** The user calls `const d = ctx.draw(canvasSpec)` in a node, or uses a p5-flavoured facade (`d.fill(…); d.circle(…)`). Every call becomes a compact command in a typed-array **command buffer** (op codes plus a float32 argument pool plus a style table). Backends consume the buffer:
  - **Raster:** replays onto `OffscreenCanvas` 2D. WebGL comes later.
  - **Recorder:** builds a Geometry2D display list. Paths keep local coordinates plus an affine transform. Items carry style refs, clip groups, text items and image items, as in §4.3.
  - Both backends can run on the same buffer. That gives free "capture as vectors", exact parity between the raster preview and the SVG/Lottie export, and a serialisable trace that we can transfer to the graph worker and cache.
- **Semantics kept from p5** for familiarity: `push/pop` style+transform stack, `colorMode(HSB…)`, `rectMode/ellipseMode`, `beginShape` with `vertex/bezierVertex/quadraticVertex/splineVertex`, contours, `blendMode` (only modes we can export: normal, add, multiply, screen, …; others are raster-only and flagged), `clip(fn)`, `text`, `image`, `createGraphics` → nested buffers, `random/noise` with `p5Compat` variants (§5.2).
- **Kept out of the vector path:** pixels, filters and shaders are raster-only ops. They taint, as described in §4.3.
- **Accumulation** works the same way as §4.3 (opaque background truncation, caps, flatten-to-underlay). Because these are our own commands, we know about opaque full-canvas fills exactly and need no heuristics.
- **Ergonomics:** offer a `p5`-like global facade inside user nodes (`import { setup, draw } from '@app/p5lite'`), so that pasted simple sketches run without real p5. When the importer sees calls outside the subset, it offers "Upgrade to p5 Sketch node".

---

## 8. Risks

| Risk | Severity | Mitigation |
|---|---|---|
| The DOM shim breaks on new p5 releases (private paths like FES `fetchScript`, `Renderer2D` DOM calls) | Medium | Pin versions. Run a CI matrix over the p5 versions we support. Use min builds (no FES). |
| p5 2.x `frameCount`/`millis` semantics differ from 1.x under host driving | Medium | Per-version adapter tests (§1.4) |
| Vector capture is incomplete (text metrics, shadows, composite modes, image smoothing) | Medium | Taint flags plus a "what was lost" report. Raster fallback layer. |
| Display list grows without bound on accumulating sketches | High | Caps, truncation and flattening (§4.3). Capture is off by default for animated sketches. |
| Audio, webcam and ml5 need the iframe main thread: no hard kill, permission prompts | Medium | Iframe mode with removal-based kill, a loop guard and explicit consent |
| Cross-browser `Math.cos` differences in noise | Low | Pin the export engine. Golden tests per engine. |
| Licensing: LGPL p5 and add-ons in the sandbox; p5play proprietary licence; collide2d NC; q5 LGPL-3 | Medium–High | Load from CDN unmodified, show notices, keep them out of the MIT runtime, add opt-in export with notices. **Legal review** before launch. |
| Iframe-mode `allow="autoplay; camera"` with an opaque-origin sandbox | Unknown | Spike before committing (not done here) |

## 9. Unverified / next spikes

- `loadFont`/`textFont` and `loadImage` in the worker shim (FontFace in workers, `createImageBitmap` path), and `pixelDensity(4)` memory.
- `RecordingContext2D` plus `RecordingPath2D` against p5 1.11 and 2.4 on 10 survey sketches. Measure overhead and fidelity against p5's 2.4 recorder.
- p5.brush p5 build inside a worker (WEBGL works, but the brush shaders are untested). p5play with planck in a worker.
- The ml5/p5.sound iframe-mode permission flow in a cross-site sandbox.
- q5 with a larger shim (low priority).
- ml5 licence text (npm says MIT, GitHub `NOASSERTION`).
