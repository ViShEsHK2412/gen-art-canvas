# P1 — Raster "Canvas layer" pipeline (persistent canvases, offscreen buffers, pixels, Canvas2D extras)

*Research date 2026-12-08. Context: `research/08-rendering-and-animation.md` (Pixi v8 WebGL2 compositor, sim checkpoints B5, RAM-preview ImageBitmap ring B7) and `research/09-export-and-code-runtime.md` (user JS in workers inside cross-site `<iframe sandbox="allow-scripts">`, WebCodecs export).*
*Tags: **[measured]** = my throwaway spike (files below); **[verified-doc]** = read in a spec / MDN / caniuse / bug tracker / project README on 2026-12-08; **[inference]** = my reasoning, not verified.*

**Spike:** `C:/Users/VISHES~1/AppData/Local/Temp/claude/s/953330320536/scratchpad/spikes/A-raster/`
- `server.js`: serves the folder on `http://localhost:8001` (app) and `http://127.0.0.1:8002` (sandbox), so the two are different sites.
- `app.html`, `sandbox.html`, `worker.js`, `run.js`: transfer-path benchmark. Raw Chrome output is in `results-chrome-1.jsonl`.
- `probe*.{html,js,json}`: feature, performance and size probes run in the sandbox worker. Results are in `probe-chrome.json` and `probe-firefox.json`.
- `det.html`, `det-run.js`: Canvas2D determinism test.
- `tc*.{html,js}`: minimal transferControlToOffscreen repro.

**Test machine:** Windows 11, NVIDIA RTX 4060 Laptop GPU (ANGLE D3D11).
- Chrome 158.0.8127.108, headless, GPU active (`UNMASKED_RENDERER` = RTX 4060).
- Edge 158, headless.
- Firefox 150, from Playwright build `firefox-1522` driven by playwright-core 1.60, headless. Firefox masks its renderer string, so its GPU or software path is not confirmed.
- **Safari/WebKit was not tested** because no WebKit binary was installed. All Safari statements come from docs.
- Timer resolution: Chrome 0.1 ms (the page is not cross-origin-isolated), Firefox 1 ms.

---

## 0. TL;DR

1. **Use one sandbox worker per Canvas layer, drawing into an OffscreenCanvas (`2d` or `webgl2`).** Each frame:
   - get an ImageBitmap with `createImageBitmap(canvas)` for persistent sketches, or `transferToImageBitmap()` for sketches that clear every frame;
   - transfer it over a MessagePort to the app;
   - upload it into one reused Pixi TextureSource;
   - composite it in Pixi.

   In Chrome with a GPU-backed canvas, a 1080p frame costs about 0.8–1.4 ms end to end, including the cross-site hop and a forced GPU sync. 4K costs about 1.1–1.4 ms. **[measured]**
2. **`transferToImageBitmap()` clears the canvas** to (0,0,0,0) in both Chrome and Firefox **[measured]**. Persistent "never clear" sketches must use `createImageBitmap(oc)`, which copies (0.8 ms at 1080p in Chrome, 1 ms in Firefox) **[measured]**.
3. **Two alternative transports fail:**
   - **VideoFrame does not cross the boundary.** Posting it gives `messageerror` in both Chrome and Firefox **[measured]**.
   - **`transferControlToOffscreen()` handed from the app to the sandbox worker crashed the app renderer in Chrome 158 and Edge 158** as soon as the sandboxed side drew. This reproduced on every run except one, and also with a same-site sandboxed iframe. Same-process, unsandboxed iframes work. Firefox does not crash **[measured]**. Even without the crash, this path gives a DOM-stacked canvas that cannot take part in Pixi blend modes or effects. **Rejected.**
4. **`willReadFrequently` is a determinism switch, not just a performance hint.**
   - In Chrome, the same drawing on a GPU canvas and on a `willReadFrequently` (CPU) canvas differs in 1.41 M of 1.92 M bytes, with a maximum delta of 83 **[measured]**.
   - With `--disable-gpu`, all canvases match the CPU hash, and Firefox differs from Chrome entirely **[measured]**.
   - The same path repeated in the same browser is bit-identical **[measured]**.
   - So export must use the same browser, the same canvas backing flags and the same GPU as preview to look identical.
5. **The opaque-origin sandbox has no OPFS and no IndexedDB** (Chrome and Firefox) **[measured]**. Checkpoints and the RAM-preview cache must live in the app origin, which receives ImageBitmaps anyway.
6. **Scrubbing a persistent canvas needs both pixels and the sketch's JS state.** Pixel checkpoints alone are not enough: a sketch's hidden closure state cannot be snapshotted.
   - Sketches that follow the `setup/draw(state)` contract get checkpoints every K frames.
   - Free-form sketches get replay-from-frame-0 plus an output-frame cache.
7. **Safari risks:**
   - `ctx.filter` is still disabled by default through Safari 27.x **[verified-doc]**. A polyfill or GPU fallback is needed.
   - WebGL in workers needs Safari 17, with OS caveats **[verified-doc]**.
   - Web fonts in workers are reported broken in practice **[verified-doc, forum]**.
   - Advanced Fingerprinting Protection adds noise to canvas readback and is reported default-on in Safari 26 **[verified-doc, press]**.

---

## 1. OffscreenCanvas in workers: support and parity

### 1.1 Context support per browser

| | Chrome | Firefox | Safari |
|---|---|---|---|
| OffscreenCanvas (caniuse) | 69+ | 105+ | 16.2–16.7 partial; 17.0+ full [verified-doc] https://caniuse.com/offscreencanvas |
| 2D in worker | yes [measured] | yes [measured] | 16.4 shipped "2D-only OffscreenCanvas" [verified-doc] https://bugs.webkit.org/show_bug.cgi?id=253431 |
| WebGL2 in worker | yes [measured] | yes [measured] | Safari 17. Reported missing on macOS 13 Ventura with 17.1 and inside nested workers [verified-doc, WebKit bugzilla comments via search: 253431, 183720] |
| `EXT_color_buffer_float` in worker GL | yes [measured] | yes [measured] | about 100% of Safari reports [verified-doc] https://web3dsurvey.com/webgl2/extensions/EXT_color_buffer_float (99.96% overall) |
| FontFace / `self.fonts` in worker | yes; `fonts.status = "loaded"` [measured] | yes [measured]; integrated in Fx104 [verified-doc] https://bugzilla.mozilla.org/show_bug.cgi?id=1777287 | Implemented upstream (WebKit 224178 RESOLVED FIXED; shipping version not found). An Apple forum thread reports web fonts **not loading** in Safari workers because of same-origin fetch mode [verified-doc] https://developer.apple.com/forums/thread/744099 |

### 1.2 Feature parity in the worker 2D context

Probed in the opaque-origin sandbox worker, Chrome 158 and Firefox 150 **[measured]** (`probe-chrome.json`, `probe-firefox.json`).

- **Present in both:** `filter` (blur applied to pixels), `shadowBlur` (applied), `setLineDash`, `createConicGradient`, `createPattern`, `roundRect`, `reset`, `isContextLost`, `letterSpacing`, `wordSpacing`, `fontKerning`, `textRendering`, `direction`, `measureText` with system fonts.
- **Firefox lacks** `imageSmoothingQuality` and `lang` on OffscreenCanvasRenderingContext2D.
- **`globalCompositeOperation`:** all 26 Canvas operations are accepted (Porter-Duff, `lighter`, `xor`, `copy`, and all 16 separable and non-separable blend modes) in both browsers. Only `plus-lighter` is rejected, and it is a CSS keyword, not a Canvas operation.
- **Safari, from docs only:**
  - `ctx.filter` is "disabled by default" from 18.0 through 27.3 and on iOS through 27.2 [verified-doc] https://caniuse.com/mdn-api_canvasrenderingcontext2d_filter.
  - `letterSpacing` needs Safari 18.4+ [verified-doc] https://caniuse.com/mdn-api_canvasrenderingcontext2d_letterspacing.
  - Safari bug 225304 reported `transferToImageBitmap` losing the transform, and Mozilla fixed the equivalent in 1794956 [verified-doc via search]. We should re-apply state after every transfer anyway [inference].

### 1.3 `willReadFrequently` and `getImageData` performance (1920×1080, median of 20) [measured]

| | Chrome, GPU canvas (default) | Chrome, `willReadFrequently` | Firefox default | Firefox `wRF` |
|---|---|---|---|---|
| `getImageData` full frame | 10.8 ms (max 51) | 5.1 ms | 4 ms | 4 ms |
| `putImageData` + 1-px sync | 6.6 ms (max 32) | 0.7 ms | 3 ms | 3 ms |
| `getImageData` after 2000 alpha arcs (persistent scene) | 33.1 ms | — | 4 ms | — |
| ImageBitmap → app WebGL upload, synced (see §2) | 0.8 ms | **7.4 ms** (4K: 17.75 ms, unsynced) | about 14 ms | about 16 ms |

The trade-off is that pixel-heavy sketches (`pixels[]`, `get()`) want `willReadFrequently`, while display wants a GPU canvas. Chrome without the flag uses a heuristic that drops acceleration after a readback [verified-doc] https://groups.google.com/a/chromium.org/g/graphics-dev/c/Q_29VVa-Vfc and https://chromium.googlesource.com/chromium/src/+/69f0ef63b068cf49abe69bf65ed5a19e29a012e3.

**Design:** the user, or a static detector (AST scan for `loadPixels`, `get(`, `getImageData`), sets an explicit per-layer `readback: 'frequent' | 'rare'`. It must be **frozen per layer and identical in preview and export** (§3.3).

---

## 2. Getting frames from the sandbox into Pixi

### 2.1 Sandbox bootstrap findings [measured]
- `new Worker('worker.js')` in a `sandbox="allow-scripts"` iframe (origin `null`):
  - Chrome throws a synchronous `SecurityError` ("cannot be accessed from origin 'null'").
  - Firefox fires an async error ("may not load data from …").
- `fetch` of the worker source from the iframe's own host needs `Access-Control-Allow-Origin: *`, because the request comes from origin `null`.
- A classic worker from a `blob:` URL works in both browsers. The P3 track reports that a module worker from a `blob:` URL fails in Chrome while a classic worker that `import()`s a blob works (`notes-parity/P3-live-inputs.md`). Use classic bootstrap + dynamic import.

### 2.2 Transport benchmark

The app (`localhost:8001`) hosts a sandboxed iframe (`127.0.0.1:8002`). A worker draws each frame and transfers it over a MessageChannel port that the app created and passed through the iframe. The app runs `texSubImage2D` into an RGBA8 `texStorage2D` texture, draws a full-screen quad, and calls `readPixels(1×1)` to force GPU completion ("synced").

Flow control is credit-based with 2 frames in flight, and frames are not vsync-paced, so these numbers are per-frame cost and throughput, not display fps. Each run is 240 frames, the first 10 discarded. Scene: a 1080p persistent fade plus 300 arcs. **[measured]**

| Path (Chrome 158, RTX 4060) | Resolution | Throughput | App upload+draw+sync p50 / p95 | Worker→app latency p50 / p95 |
|---|---|---|---|---|
| 2D `transferToImageBitmap` | 1080p | 936 fps | 0.8 / 1.4 ms | 0.7 / 1.6 ms |
| 2D `createImageBitmap` (persistent-safe) | 1080p | 604 fps | 1.3 / 2.3 ms | 1.3 / 2.3 ms |
| 2D `transferToImageBitmap` | 4K | 628 fps | 1.1 / 2.2 ms | 1.1 / 2.1 ms |
| 2D `createImageBitmap` | 4K | 708 fps | 1.0 / 1.8 ms | 0.7 / 1.6 ms |
| 2D, `willReadFrequently` (CPU canvas) | 1080p | 58 fps | 7.5 / 11.2 ms | 23.7 / 27.7 ms |
| 2D, `willReadFrequently` (unsynced run) | 4K | 17 fps | 17.4 / 21.5 ms | 88.7 / 108 ms |
| WebGL2 worker `transferToImageBitmap` | 1080p | 690 fps | 0.6 / 5.5 ms | 0.8 / 6.1 ms |
| `VideoFrame` transfer | 1080p | **fails**: `messageerror` on the receiving port | — | — |

| Path (Firefox 150 headless) | Resolution | Throughput | Upload p50 / p95 | Latency p50 / p95 |
|---|---|---|---|---|
| 2D `transferToImageBitmap` | 1080p | 68 fps | 14 / 19 ms | 6 / 11 ms |
| 2D `createImageBitmap` | 1080p | 63 fps | 15 / 19 ms | 12 / 15 ms |
| 2D `willReadFrequently` | 1080p | 59 fps | 16 / 21 ms | 9 / 13 ms |
| WebGL2 worker | 1080p | 43 fps | 23 / 28 ms | 5 / 8 ms |
| 2D `createImageBitmap` | 4K | 17.6 fps | 57 / 66 ms | 43 / 51 ms |
| VideoFrame | 1080p | **fails**: `messageerror` | | |

How to read these numbers:
- **Chrome GPU canvas:** the ImageBitmap is a GPU resource, so the upload is a GPU-side copy and costs about 1 ms even at 4K. Without `readPixels`, the CPU-side `texSubImage2D` call measures about 0.02 ms because the work is deferred. Unsynced numbers are therefore meaningless; use synced. [measured; mechanism inference]
- **Firefox:** about 14–15 ms per 1080p upload suggests a CPU-backed canvas plus a CPU→GPU upload in this headless build. Firefox would sustain only about 60 fps at 1080p and about 17 fps at 4K for one raster layer. This needs re-measuring in a desktop Firefox with WebRender on the GPU before drawing conclusions [measured, caveat].
- **VideoFrame:** it is serializable only within one agent cluster, so the cross-site sandbox boundary kills it. Our measurement matches the P3 finding. If WebCodecs needs a VideoFrame, build it **in the app origin from the received ImageBitmap** (`new VideoFrame(bitmap, {timestamp})`) [measured failure; remedy is inference].

### 2.3 `transferControlToOffscreen()` across the boundary [measured]
Minimal repro: `tc.html` and `tc-sb.html`, run with `tc-run.js`.

| Placeholder canvas in app → OffscreenCanvas posted to | draw=0 | draw=1 (2D `fillRect`) |
|---|---|---|
| Cross-site sandboxed iframe document | OK | **app page crashed** (Chrome 158, Edge 158) |
| Worker inside the cross-site sandboxed iframe | OK | **crash** |
| Same-site iframe with `sandbox` (opaque origin, separate process) | — | **crash** |
| Same-origin iframe, not sandboxed (same process) | — | OK |
| Firefox 150, every variant | OK | OK |

- Transfer itself is allowed cross-origin: the OffscreenCanvas arrives.
- The Chrome crash appears whenever the placeholder canvas and the drawing context live in **different renderer processes**. One early cross-site run with 60 frames succeeded; every later attempt crashed. This looks like a Chromium bug worth filing with this repro [measured; bug classification is inference].
- **Rejected even without the crash:** the result is a separate DOM canvas, so layering would be CSS z-order and `mix-blend-mode`. It cannot take Pixi filters, masks or isolated-group blending, and it cannot be the export source. Reading it back into WebGL (`texImage2D(placeholderCanvas)`) could not be tested because of the crash.

### 2.4 Is there a GPU→GPU path across contexts?
- There is no shared-texture API between WebGL contexts. WebGPU has no cross-device texture sharing in shipping browsers either [inference, consistent with spec surface].
- A transferred ImageBitmap from an accelerated canvas is the closest thing in practice: Chrome keeps it GPU-resident, which explains about 1 ms at 4K.
- The only zero-copy alternative is to **move the user's drawing into the app's GL context**. That breaks the sandbox model, so it is rejected for user JS. ISF/GLSL shader nodes, which are not JS, can run in the app's Pixi context (09 §A2.3).

### 2.5 Pixi integration [inference — check against Pixi v8 source in Phase 0]
- One `TextureSource` per Canvas layer, created once at layer resolution.
- On each frame: set `source.resource = bitmap`, call `source.update()`, render, then `bitmap.close()` on the **previous** bitmap.
- Do not create a `Texture` per frame.
- If Pixi re-allocates on every resource swap, fall back to a custom `TextureSource` subclass that calls `texSubImage2D`.
- **Latest-wins:** while scrubbing, the app drops stale frames, and the worker's credit window of 1–2 bounds memory to about 2 × 8.3 MB at 1080p.
- **Taint:** a bitmap from a canvas tainted by a non-CORS cross-origin image would make the app's `texImage2D` throw. All sandbox image loads must go through CORS `fetch` → `createImageBitmap(blob)`, and the API wrapper should enforce this [inference from the origin-clean rules].

---

## 3. Persistent canvases: semantics, scrubbing, determinism

### 3.1 Semantics
- p5 or plain-canvas "never clear" sketches: the canvas pixels **are** simulation state. The frame at time t depends on every frame before it.
- `transferToImageBitmap` must never be used on such canvases, because it clears them [measured]. Use `createImageBitmap(oc)` [measured: 0.8 ms Chrome, 1 ms Firefox, 1080p].
- Each layer declares a **clear policy**:
  - `clear: 'each-frame'`: the host clears; the layer is stateless and can be cached per frame or tiled.
  - `clear: 'never'`: persistent; sequential.
- If the sketch calls `background()` every frame, the host can flag it as stateless after a lint pass [inference].

### 3.2 Making it scrubbable
State is (canvas pixels) + (offscreen buffers) + (the sketch's JS variables).

| Sketch style | What we checkpoint | Seek backward | Seek forward past cache |
|---|---|---|---|
| **Contract sketch**: `setup(ctx) → state`, `draw(ctx, state, frame)`; state is structured-cloneable; every `createGraphics` buffer is registered with the host | Every K frames: ImageBitmaps of the main canvas and all registered buffers, plus `structuredClone(state)` | Restore the nearest checkpoint ≤ t (send bitmaps back, `drawImage`), re-step ≤ K−1 frames | Step sequentially (08 §B5) |
| **Free-form sketch**: hidden closure state, e.g. pasted OpenProcessing code | Output frames only (RAM preview) | From the frame cache; on a miss, **replay from frame 0** (seeded RNG and frozen time make this deterministic) | Sequential |

**Memory for 1920×1080 RGBA8:** 8,294,400 B per frame [measured `rawBytes`]. At 4K: 33.2 MB. RGBA16F: 16.6 MB at 1080p.
- 10 s × 60 fps, all frames: 600 × 8.3 MB = 4.98 GB → infeasible.
- Checkpoint every K = 30: 20 × 8.3 MB = 166 MB raw. Worst-case seek is 29 re-steps.
- On disk (persistent arc scene, 1080p, measured in the Chrome worker):

  | Format | Size | Encode time | Exact round-trip? |
  |---|---|---|---|
  | PNG | 2.11 MB | 63 ms | Chrome: yes (0 bytes differ). Firefox: **no** in my test (3.18 M bytes differ; cause not isolated, likely premultiply or colour conversion on decode) |
  | WebP q=1 | 1.87 MB | 139 ms | **Not lossless** (3.3 M bytes differ) |
  | WebP q=0.9 | 0.95 MB | 457 ms | Lossy |
  | Raw RGBA + `CompressionStream('deflate-raw')` | 1.65 MB | 87 ms | Exact by construction |

  Firefox: PNG 74 ms / 2.16 MB; deflate 94 ms / 1.80 MB.

  **Use raw RGBA + deflate for checkpoints** (exact in every browser). PNG is acceptable only in Chrome.

**Where checkpoints live:** the sandbox has no OPFS or IndexedDB (`TypeError` / `SecurityError` in Chrome; `SecurityError` in Firefox) [measured]. So:
- Hot checkpoints: GPU-resident ImageBitmaps held by the app, which restore in about 1 ms.
- Cold tier: OPFS in the app origin, as deflated RGBA.
- The RAM-preview ring of 08 §B7 holds display frames; checkpoints are separate and must be lossless.

**Restore exactness:** `drawImage(bitmap)` onto a cleared canvas is exact for opaque pixels. Translucent pixels go through premultiplied storage, so the round trip may lose precision [inference]. Recommend persistent canvases start with an opaque background, and test this in Phase 0.

**Re-simulate cost:** ≤ (K−1) × draw cost per seek. Pick K so that K × p95 draw time stays under about 250 ms, and adapt K per layer from measured draw times [inference].

### 3.3 Determinism and "export equals preview"
Measured on `det.html`: an 800×600 scene with fade, dashes, gradient, `shadowBlur` text, `screen` composite and `filter: blur`.

| Run | Hash | vs GPU path |
|---|---|---|
| Chrome GPU canvas | 6e7da9d1… (repeat run identical) | — |
| Chrome `willReadFrequently` | 9baf86bf… | 1,410,316 of 1,920,000 bytes differ, max Δ 83 |
| Chrome `--disable-gpu` (GPU, repeat and wRF all) | 9baf86bf… | equals the Chrome CPU path |
| Firefox (all variants) | 26a243c7… | differs from Chrome |

Consequences:
- **Export must use the same browser, the same GPU/driver and the same canvas flags as preview.**
  - Export renders through the identical sandbox worker path, the same `readback` flag and the same layer resolution × density.
  - Never use a "faster" CPU or headless path for final export. Headless Playwright on another machine is a *different* renderer: it may fall back to SwiftShader, which equals the CPU path above.
- **Store the renderer fingerprint** (UA plus `UNMASKED_RENDERER`) with cached frames and checkpoints, and invalidate when it changes [inference]. Canvas output differing across GPUs and OSes is the whole basis of canvas fingerprinting (Mowery & Shacham, "Pixel Perfect", W2SP 2012 — known literature, not re-fetched).
- **Privacy noise breaks pixel-reading sketches:**
  - Safari 17 Private Browsing introduced Advanced Fingerprinting Protection, which adds noise to canvas readback [verified-doc] https://webkit.org/?p=15697 and https://github.com/google/security-research/security/advisories/GHSA-24cm-69m9-fpw3.
  - It is reported to be on for all browsing in Safari 26 / iOS 26 [verified-doc, press] https://9to5mac.com/2025/07/29/with-ios-26-safari-will-counter-one-of-the-webs-most-invasive-tracking-methods/.
  - Firefox private windows randomise canvas readback [verified-doc] https://bugzilla.mozilla.org/show_bug.cgi?id=1887161 and https://groups.google.com/a/mozilla.org/g/dev-platform/c/hPspMnBssEE.
  - Brave "farbling" randomises canvas output [verified-doc] https://brave.com/privacy-updates/3-fingerprint-randomization/.
  - Effect: `pixels[]`-driven simulations become non-deterministic on those browsers, and app-side `readPixels` or `convertToBlob` for export may also carry noise.
  - Mitigation:
    - Detect noise with a self-test: draw a known pattern, read it back, compare.
    - Warn the user.
    - Prefer exporting via the ImageBitmap → WebGL → VideoFrame path. Whether that path is noised in Safari is **unverified**.

---

## 4. Offscreen buffers, pixels, copy/get, feedback

- **`createGraphics(w, h)`:** a new `OffscreenCanvas(w×d, h×d)` 2D context in the same worker, where d = pixel density, registered with the host so it is checkpointed (§3.2). `image(g, …)` maps to `drawImage(g.canvas, …)`, which stays on the GPU in Chrome [inference].
- **`get` / `copy` / `pixels`:**
  - `get()` returns a sub-canvas via `drawImage`, avoiding a readback.
  - `copy()` uses `drawImage` with source and destination rectangles.
  - `loadPixels()` uses `getImageData`; `updatePixels()` uses `putImageData`.
  - Costs on Chrome's GPU canvas: 10.8 ms and 6.6 ms per 1080p frame, versus 5.1 ms and 0.7 ms with `willReadFrequently` [measured]. This drives the per-layer `readback` flag (§1.3).
- **`createFramebuffer` / WebGL feedback:** a layer of kind `webgl2` owns its OffscreenCanvas GL context in the worker.
  - Ping-pong uses two textures and FBOs (RGBA8, or RGBA16F/32F when `EXT_color_buffer_float` is present: yes in Chrome and Firefox [measured]; 99.96% of web3dsurvey reports [verified-doc]).
  - `OES_texture_float_linear` is present in both browsers [measured]. `EXT_color_buffer_half_float` is false in Firefox but not needed in WebGL2 [measured].
  - Persistent GL state equals the feedback textures: checkpoint them via `createImageBitmap(oc)` of a blit, or via `readPixels` into a Float32Array for float buffers.
  - **Float buffers cannot be checkpointed as ImageBitmap without precision loss** [inference]. Use `readPixels` + deflate.
  - `preserveDrawingBuffer` is irrelevant: always render to our own FBO and blit to the default framebuffer only for `transferToImageBitmap`.
- **Shader-only feedback effects** (ISF `PERSISTENT` buffers, Shadertoy-style) should run in the **app's Pixi context** as RenderTexture ping-pong, not in the sandbox. Shaders need no JS sandbox (09 §A2.3), and this avoids any per-frame transfer [inference].
- **Mixed sketches** that use 2D and WebGL buffers: both contexts live in one worker, and `drawImage(glCanvas)` into 2D works on OffscreenCanvas [inference; standard API].

---

## 5. Canvas2D extras in the Pixi vector path, and when to fall back to raster

| Feature | Pixi v8 equivalent | Parity notes |
|---|---|---|
| `shadowBlur` / glow | `DropShadowFilter`, `GlowFilter` (pixi-filters **v6.x ↔ Pixi v8.x**) [verified-doc] https://github.com/pixijs/filters | Approximation. Canvas shadow is a Gaussian with σ = shadowBlur/2 per the HTML spec [verified-doc, spec text known]. Pixi filters use different kernels and quality knobs, so they are not pixel-identical. Filters also break batching (08 §A1) |
| `setLineDash` | None in core (08 §A1); the kernel expands dashes (Paper `outline`) | Geometry-equal if the dash phase and caps match the Canvas spec |
| Linear and radial gradients | `FillGradient`, linear and radial (texture-based; `textureSpace: local/global`) [verified-doc] https://pixijs.download/release/docs/scene.FillGradient.html | **Conic is not listed** → custom shader. Gradient interpolation: Canvas uses premultiplied sRGB, so verify Pixi matches |
| `ctx.filter` CSS functions | `BlurFilter`, built-in `ColorMatrixFilter` (brightness, contrast, saturate, hue-rotate, grayscale, sepia, invert), `AdjustmentFilter`, `DropShadowFilter` | `url(#svg-filter)` → raster only |
| `clip()` | Stencil mask (`Graphics` as mask) | Antialiased clip edges differ (stencil is binary unless alpha mask) |
| `globalCompositeOperation` blend modes | Native subset; advanced modes are extra passes (08 §A1) | Porter-Duff `source-in/out/atop`, `destination-*`, `xor`, `copy` → need a custom pass or raster |

**Fall back to the raster Canvas layer when** any of these apply:
1. The layer is user immediate-mode JS drawing through a ctx-like API. This always uses raster, keeping p5/Canvas semantics with zero translation risk.
2. Persistent or accumulation drawing (`clear: never`).
3. Pixel readback (`pixels`, `get`) or feedback.
4. Porter-Duff composites other than over/erase, or SVG `url()` filters.
5. Canvas-exact `shadowBlur` or `filter` look is required. The vector path is "close", not identical.
6. Path count × effects exceeds a budget at which tessellation or filters cost more than rasterising [inference; benchmark in Phase 0].

Vector layers stay vector for SVG, PDF and Lottie export. Raster layers export to SVG, PDF and Lottie as `<image>` islands (09 §B4).

**Safari `ctx.filter` gap:** the raster layer cannot rely on `ctx.filter` in Safari, where it is off by default [verified-doc]. Feature-detect: set `filter` and check that pixels change; property presence alone is not enough [inference]. Then emulate the common functions:
- blur: separable blur over `getImageData`, or a WebGL pass;
- colour functions: a matrix over the pixels;
- drop-shadow: via `shadow*`.

Mark sketches that use `url()` filters as Safari-unsupported.

---

## 6. Pixel density, high-resolution export, size limits

**Density model (p5 `pixelDensity`):**
- The canvas is (w×d, h×d) and the host applies `setTransform(d, 0, 0, d, 0, 0)` before `draw`.
- **`shadowBlur` and `shadowOffset` are not affected by the CTM** (HTML spec) [verified-doc, spec], so the wrapper must multiply them by d. Otherwise export at 2× glows half as much as preview.
- Scale `ctx.filter` lengths the same way [inference; verify in Phase 0].
- `lineWidth`, paths and fonts scale with the CTM.
- `pixels[]` has (w·d)·(h·d)·4 entries, as in p5.

**Export at scale:** a persistent canvas cannot be re-rendered at a higher scale after the fact. The export run **replays from frame 0 at export density**; the sim is deterministic with seeded RNG and frozen time. Memory per frame: 4K = 33 MB; 8K = 133 MB; 16384² = 1.07 GB.

**Size limits:**

| | Largest square that works | Larger shapes |
|---|---|---|
| Chrome 158 (2D OffscreenCanvas probe) | 16384² works; 16385² fails | 32767×8192 works (268 M px) → consistent with an **area cap of 2²⁸ = 268,435,456 px** [measured + inference] |
| Firefox 150 | 16385² works; 23170² fails | 32767×8192 and 65535×1024 work [measured] |
| WebGL `MAX_TEXTURE_SIZE` / `MAX_RENDERBUFFER_SIZE` (both browsers, this GPU) | 16384 | `MAX_VIEWPORT_DIMS` 32767 [measured] |
| iOS | MDN says 4096×4096 [verified-doc] https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/canvas | (old figure, area about 16.7 MP). Probe at runtime with binary search, as the canvas-size library does |

Anything above about 16k for Pixi compositing must be **tiled**.

**Tiling strategy:**
- Stateless raster layers (`clear: each-frame`) and vector layers: render tile by tile with a translated CTM.
- Persistent layers: tiling requires **replaying the whole sketch once per tile**, with a host-imposed translate + clip.
  - This is only valid if the sketch never reads pixels at absolute coordinates, and filters/shadows near tile edges need an overlap margin of at least 3σ.
  - Cost = tiles × full replay.
  - Simpler default: refuse persistent export above the browser cap, or cap at 8K. Offer a "print" mode via headless or CLI on a big-GPU machine, with a determinism warning (§3.3).
- Final assembly: stream tiles into a PNG encoder (jSquash or row-streaming PNG) instead of one giant canvas [inference].

---

## 7. Recommended architecture for the Canvas layer

```
 sandbox origin (opaque, cross-site iframe)                  app origin
 ┌────────────────────────────────────────────┐   MessagePort   ┌──────────────────────────────────────────┐
 │ classic bootstrap worker (blob) → import() │ <── renderFrame(f, params, inputs, density, credits)
 │  user sketch  (2d | webgl2 OffscreenCanvas,│                 │ Graph worker: schedule, credits,          │
 │   frozen per-layer flags: readback, clear, │ ──> {f, bitmap} │  checkpoint index, invalidation           │
 │   density; registered createGraphics bufs) │   (ImageBitmap,  │ Main/Pixi: TextureSource per layer,       │
 │  host prelude: seeded RNG, frozen time,     │    transferred)  │  swap+update, close old bitmap,           │
 │   CTM/shadow/filter density scaling,        │ ──> checkpoint   │  blend/effects/masks in Pixi              │
 │   Safari filter polyfill, CORS-only images  │   {f, bitmaps[], │ Checkpoint store: hot GPU ImageBitmaps    │
 │                                             │    state clone}  │  (LRU, VRAM budget) → cold OPFS deflated  │
 └────────────────────────────────────────────┘                 │  RGBA; RAM preview ring (display frames)  │
                                                                 │ Export: same path at export density →     │
                                                                 │  new VideoFrame(bitmap) → WebCodecs       │
                                                                 └──────────────────────────────────────────┘
```

**Contexts:**
- One worker per raster layer (pooled), owning that layer's OffscreenCanvas.
- `2d` by default; `webgl2` on request.
- Pure-shader layers run in the app's Pixi context instead.

**Per-frame data flow:**
- Persistent layers use `createImageBitmap`; cleared layers use `transferToImageBitmap`.
- Frames are transferred over a port connected **directly to whichever thread owns Pixi**.
- 1–2 credits in flight; latest-wins while scrubbing.

**Budget:**
- Chrome GPU path: about 1–1.5 ms per layer per frame at 1080p or 4K, so several raster layers fit at 60 fps [measured, single layer].
- Firefox headless: about 15 ms per 1080p layer, so roughly one layer at 60 fps. Desktop Firefox still needs measuring.
- Budget reduced-resolution preview (e.g. 0.5× density while scrubbing) for Firefox and Safari [inference].

**Scrubbing:**
- Contract sketches: checkpoints (pixels + buffers + state) every adaptive K frames.
- Free-form sketches: output cache + replay from 0.
- Invalidate on code, param or seed change, or on renderer-fingerprint change.

**Export:**
- Same browser, same machine, same flags, replay from frame 0 at export density, sequential.
- VideoFrames are constructed app-side.
- Stills: tile only if the layer is stateless.

### Risks (ranked)
1. **Cross-browser and cross-GPU pixel differences.** Shared projects will look different on other machines. "Export equals preview" holds only on the same machine and browser path [measured].
2. **Firefox and Safari raster throughput** may cap you at about one 1080p persistent layer at 60 fps (Firefox headless measured 14–15 ms per upload; Safari not measured).
3. **Safari gaps:**
   - `ctx.filter` off by default (polyfill cost and fidelity);
   - worker web fonts;
   - WebGL-in-worker OS caveats;
   - Advanced Fingerprinting Protection noise on readback, which makes `pixels[]` sketches non-deterministic.
4. **Free-form persistent sketches** have O(t) seek cost (replay from 0). Users must be pushed to the state contract for long timelines.
5. **Memory:** hot checkpoints at 4K are 33 MB each in VRAM. Strict LRU plus the OPFS tier is needed.
6. **Chromium crash** with cross-process placeholder OffscreenCanvas: avoid that API entirely, and file a bug with the `tc.html` repro.
7. **`willReadFrequently` mismatch** between preview and export changes output. The flag must be part of the layer's persisted settings.
8. **Pixi TextureSource resource-swap behaviour** is unverified (§2.5).

### Not verified / Phase-0 to-do
- Safari: every number.
- Desktop (non-headless) Firefox GPU path.
- Pixi v8 resource-swap upload cost.
- Exactness of the checkpoint restore round trip with translucency.
- `ctx.filter` scaling under the CTM.
- Whether Safari Advanced Fingerprinting Protection noise applies to WebGL `readPixels` and `VideoFrame` from ImageBitmap.
- Vsync-paced multi-layer frame timing.
- Android and iOS canvas area limits.
