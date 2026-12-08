# P4 — GPU shaders, raw-GPU escape hatch, and GPU/CPU simulations

*Researched 2026-12-08. Builds on `research/08-rendering-and-animation.md` (Pixi v8 compositor, ISF-style effect nodes, B5 sim checkpoints, B9 determinism) and `research/notes/F-geometry-gpu-export.md` §3 (WebGPU status, twgl, ISF, naga, pixel sort).*

Tags:
- **[verified-doc]**: I opened the source this session, or the earlier note F opened it.
- **[measured]**: a spike in this session (`spikes/D-gpu/`). Test machine: i7-13620H, RTX 4060 Laptop on D3D11 through ANGLE, Chrome 158, Node 22.14.
- **[inference]**: my reasoning, or a source I could not open.

Single-machine numbers show orders of magnitude only. They are not targets for weak GPUs.

---

## 0. Headline findings

1. **Moving a shader into the sandbox iframe does not protect against GPU hangs.** All contexts on a machine share one GPU, one GPU process and one OS watchdog.
   - A runaway shader causes a TDR or watchdog event. That loses **every** WebGL/WebGPU context, including the app's Pixi context.
   - Chromium's policy, as summarised in crbug 40191737, blocks *the top-level domain* from creating new WebGL contexts after a GPU-process crash or device loss. That domain is the **app's** domain, even when the culprit runs in a cross-site iframe. [verified-doc: search snippet only; the issue page needs sign-in]
   - **Consequence:** iframe placement is a *JS-isolation* decision, not a GPU-isolation decision. GPU hang protection has to come from our own guards (§2.4).
2. **Running shader text alone (GLSL, ISF or WGSL with no JS) in the app-origin Pixi context is acceptable.**
   - Shader text cannot run JS, make network requests or read DOM. It can sample only the textures the host binds.
   - The browser validates and translates it: ANGLE for WebGL; Tint/Naga plus robustness transforms for WebGPU. The WebGL and WebGPU specs both require out-of-bounds access to be contained. [verified-doc]
   - **The risks are denial of service and reading host-bound textures.** It is not a code-execution risk in our origin, apart from browser bugs. [inference]
3. **Raw WebGL2 or WebGPU from user JS has to run in the sandbox worker on an OffscreenCanvas.**
   - The handoff is cheap in the same process. [measured] `transferToImageBitmap` at 1080p took ~0.005 ms, `new VideoFrame(offscreenCanvas)` took ~0.035 ms, and drawing an ImageBitmap into a bitmaprenderer took ~0.06 ms.
   - **Not measured:** cost across *processes*. A cross-site iframe sits in another renderer process, and the parent then uploads into Pixi's context. That is the #1 spike to run before committing (§2.3).
4. **Float render targets are effectively universal on WebGL2. Linear filtering of float32 is not.**
   - web3dsurvey, WebGL2 [verified-doc]:

     | Extension | Overall | Windows | macOS | Android | iOS | Linux |
     |---|---|---|---|---|---|---|
     | `EXT_color_buffer_float` | 99.96% | 99.99% | 99.99% | 99.88% | 100% | 99.62% |
     | `OES_texture_float_linear` | 90.79% | | 89% | 77% | **59%** | |
     | `EXT_float_blend` | 93.6% | | 89% | | **59%** | |

   - **Default sim buffers to RGBA16F with linear filtering** (core in WebGL2). Use RGBA32F with NEAREST filtering plus manual bilinear when 32-bit precision is needed.
5. **GPU sims are deterministic on the same device.**
   - [measured] A 1024² RGBA32F reaction-diffusion run, 200 steps done twice from the same state, gave **0 bitwise differences**.
   - Cross-device bit-equality is not promised, and the specs give no basis for it [inference]. Exports must be rendered on one machine, or baked.
6. **CPU in a worker is enough for the OpenProcessing particle class; the GPU is enough for everything bigger.** [measured]

   | Workload | Time per step |
   |---|---|
   | CPU O(n²), 1k particles | 2.7 ms |
   | CPU O(n²), 2k particles | 11.5 ms |
   | CPU O(n²), 3k particles | 25.5 ms (misses 60 fps → needs GPU or a grid) |
   | CPU uniform-grid hash, 10k | 2.7 ms |
   | CPU uniform-grid hash, 50k | 17 ms |
   | CPU uniform-grid hash, 100k | 33–41 ms |
   | WebGPU compute naive O(n²), 3k | 0.44 ms |
   | WebGPU compute naive O(n²), 10k | 1.6 ms |
   | WebGPU compute naive O(n²), 30k | 4.1 ms |
   | WebGPU flow-field integration, 1M | 0.16 ms |
   | WebGL2 reaction-diffusion step, 1024² RGBA32F | ~0.056 ms |

7. **Licensing of imported content.**
   - **ShaderToy:** user shaders default to **CC BY-NC-SA 3.0 Unported** unless the author states otherwise. Shadertoy's terms page says "protected by our default license". I quoted it via a search snippet; the site returned 403 to direct fetches. [verified-doc: snippet]
   - **p5.js (and so p5.strands) is LGPL-2.1.** [verified-doc: npm `p5@2.4.0`]
   - **TypeGPU and unplugin-typegpu are MIT.** [verified-doc: npm 0.12.x]

---

## 1. Unified "Shader Graph node" format (imports ISF, ShaderToy, OpenProcessing GLSL)

### 1.1 Source models

**ISF** [verified-doc via F §3.3]:
- A JSON header with `INPUTS` (typed: float, bool, long, point2D, color, image, audio, audioFFT, event).
- `PASSES[]`, each with `TARGET`, `PERSISTENT`, `FLOAT`, and `WIDTH`/`HEIGHT` expressions.
- Automatic uniforms `TIME`, `TIMEDELTA`, `FRAMEINDEX`, `RENDERSIZE`, `PASSINDEX`, `DATE`, and the `IMG_*` sampling helpers.
- `PERSISTENT: true` makes a target survive between frames, which gives feedback.
- One shader file runs all passes, branching on `PASSINDEX`.

**ShaderToy** [inference: shadertoy.com returned 403. The fields below come from consistent third-party reimplementations: Maxon Autograph, Synthclipse, Natron and ShaderLens docs, all found via search]:
- Tabs: `Common` (prepended to every pass), Buffer A–D, `Image`, optional `Sound` and `Cube A`.
- Each pass has four `iChannel0..3` inputs. A channel can point at a texture, a buffer (including the pass's *own* buffer, which reads the previous frame and gives feedback), keyboard, webcam, video, music or a cubemap.
- Each channel has per-channel sampler settings: filter (nearest / linear / mipmap) and wrap (clamp / repeat), plus vflip.
- Uniforms:
  - `iResolution` (vec3)
  - `iTime`, `iTimeDelta`, `iFrameRate`
  - `iFrame` (int)
  - `iMouse` (vec4): xy is the position while the button is down, zw is the click position, and the sign carries button state
  - `iDate` (year, month, day, seconds)
  - `iChannelTime[4]`, `iChannelResolution[4]`, `iSampleRate`
- Entry point is `mainImage(out vec4 fragColor, in vec2 fragCoord)`.
- Buffers are float render targets.

**OpenProcessing / generic GLSL sketches:**
- `u_time`, `u_resolution` and `u_mouse` conventions (glsl-canvas / Book-of-Shaders style).
- p5 `createShader` / `createFilterShader` with `tex0`.
- Raw WebGL2 "HTML mode" sketches. These are **not** shader text; they go to the raw-GPU node (§3).

### 1.2 Proposed canonical format: `ShaderGraph v1` (JSON, ISF-superset) [design]

```jsonc
{
  "format": "gac.shader/1",
  "lang": "glsl300es" | "wgsl",          // WGSL only on WebGPU path; GLSL→WGSL via naga optional
  "common": "…glsl prepended to all passes…",
  "inputs": [ { "name":"amount","type":"float","default":0.5,"min":0,"max":1 },
              { "name":"inputImage","type":"image" } ],      // ISF INPUTS 1:1
  "buffers": [ { "id":"A","format":"rgba16f"|"rgba32f"|"rgba8","size":["$W","$H"]|[512,512],
                 "persistent":true, "filter":"linear", "wrap":"repeat",
                 "init":"clear"|"image:inputImage"|"seeded-noise" } ],
  "passes": [ { "id":"A","source":"…","target":"A",
                "channels":[ {"from":"A","prev":true}, {"from":"input:inputImage"} ],
                "iterations":1 } ,                        // >1 = sub-steps per frame (RD/CA)
              { "id":"out","source":"…","target":"$output","channels":[{"from":"A"}] } ],
  "clock": { "time":"document", "mouse":"param:point2D" },   // never wall-clock
  "provenance": { "origin":"shadertoy|isf|openprocessing|native","url":"…","author":"…","license":"CC-BY-NC-SA-3.0" }
}
```

**Runtime prelude**, injected per pass:
- ISF names: `TIME`, `TIMEDELTA`, `FRAMEINDEX`, `RENDERSIZE`, `PASSINDEX`, `DATE`, `IMG_PIXEL` / `IMG_NORM_PIXEL` / `IMG_SIZE`.
- ShaderToy aliases: `iTime`, `iTimeDelta`, `iFrame`, `iFrameRate`, `iResolution`, `iMouse`, `iDate`, `iChannelN`, `iChannelResolution`, `iChannelTime`, plus a generated `main()` that calls `mainImage`.
- Generic aliases: `u_time`, `u_resolution`, `u_mouse`.

**All time-like uniforms come from the document clock.**
- `iDate` and `DATE` are synthesised from a project "virtual date" parameter, as B9 requires.
- `iMouse` is bound to a point2D parameter that can be animated, so exports stay deterministic.

**Importers:**

| Source | How it imports |
|---|---|
| **ISF** | 1:1. `PASSES[i]` becomes `passes[i]`. The single-source/`PASSINDEX` model is kept by giving every pass the same source and defining `PASSINDEX`. |
| **ShaderToy** (JSON from the "export"/API form, or pasted tabs) | Common goes to `common`. Buffer A–D become buffers with `persistent: true` (a self-reference becomes `prev: true`; a reference to a buffer earlier in pass order reads the current frame, a later one reads the previous frame). Image becomes the `$output` pass. Keyboard becomes a key-state texture input. Webcam, video and music become image/audio inputs. **Cubemap passes and `Sound` are not supported**; flag them on import, which is out of scope for 2D. `texture()` on a cube sampler fails import. |
| **OpenProcessing GLSL / p5 filter shaders** | Single pass. Detect `u_*` / `tex0` names and map them to inputs. |

**Validation pipeline:**
1. Parse the header.
2. Pre-compile with `KHR_parallel_shader_compile` off-frame.
3. Show compile errors mapped back to the user's line numbers (prelude offset).
4. Static checks: reject `while(true)`, warn on loops whose bounds are uniforms [design].

### 1.3 Execution in Pixi v8 [design]
- One shader node becomes a `ShaderGraphRunner`. It owns `RenderTexture` pairs for persistent buffers (ping-pong) and draws full-screen quads via Pixi `Filter` / `Shader` + `Mesh`, all inside the app context.
- The output `RenderTexture` becomes a `Sprite` in the layer's container, and normal compositing and blend modes apply.
- Filter-type nodes (those with `inputImage`) attach as Pixi `filters` on the layer. Generator nodes are sprites.

---

## 2. Where untrusted GPU code runs

### 2.1 Evidence

**WebGL spec §4** [verified-doc]:
- Resources must be initialised.
- "Shaders must not be allowed to read or write array elements that lie outside of the application's own data". Out-of-range accesses return defined values or are discarded.
- On denial of service, the spec does not limit shader structure. It recommends that user agents use watchdogs, split draw calls and isolate rendering in a separate process.

**WebGPU spec, Security considerations** [verified-doc]:
- "the WebGPU implementation has to validate it before doing any translation"; "robust buffer access … guarantees that the access is limited to buffer bounds".
- Watchdog: "an application doesn't cause GPU unresponsiveness for more than a few seconds"; "the device should be lost".
- Timing: writable storage buffers can be used to build high-precision timers, and timestamp queries have reduced precision.
- "Workload identification … WebGPU does not provide any additional mitigations".

**Chrome:**
- The ANGLE maintainers say a long-running shader crashing the GPU process is "working as intended": the separate GPU process protects the browser, and the WebGL context is lost. [verified-doc: angleproject-review thread, 2021]
- Chrome falls back to SwiftShader (software) after repeated GPU-process crashes. [verified-doc: Project Zero 2018; may be dated]
- Chrome blocks WebGL for the top-level domain after a GPU crash or device loss, until the user reloads. [verified-doc: snippet of crbug 40191737 and the GPU integration test `ContextLost_WebGLUnblockedAfterUserInitiatedReload`]

**Firefox / Safari:**
- Both run WebGL and WebGPU out of process: Firefox's GPU process and Safari's GPU Process. [inference: widely documented, but not opened this session]
- WebKit's policy has long been "a guilty context … should not be restored". [verified-doc: WebKit bug 64497 snippet]

### 2.2 Threat comparison

| Risk | (a) Shader text in the app-origin Pixi context | (b) User JS + GL/GPU in the sandbox worker |
|---|---|---|
| Memory-safety exploit | Browser validator and robustness (same in both) | Same validator; plus the iframe's renderer sandbox and site isolation if a JS-side bug is chained |
| JS execution in app origin | **None**: shader text has no JS | None (separate origin) |
| GPU hang / TDR | Kills all contexts including Pixi; domain may be blocked | **Same**: shared GPU and process; blocks the *top-level* domain |
| Data exposure | Shader sees only textures the host binds. Output pixels can be exfiltrated only if a JS node can read them back, which our graph controls | Sees only what we send it |
| Timing side channels | No timer in GLSL. In WebGPU, timer construction needs JS to read results, which user JS cannot reach in (a) | User JS has `performance.now`, which the sandbox shims, and WebGPU storage-buffer timers. Contained to the sandbox origin [inference] |
| Fingerprinting | n/a | GPU adapter info is readable by user code. Bucketed by spec (≤32 configurations); acceptable [inference] |
| Perf | Zero-copy compositing | One copy per frame across contexts (§2.3) |

### 2.3 Data flow from the sandbox to Pixi [measured + to-measure]

**Same process, worker to main** [measured], with a 1024² frame:
- `OffscreenCanvas.transferToImageBitmap()` plus `postMessage` (transfer) plus `bitmaprenderer` draw: ~0.06 ms on the main thread.
- About 0.29 ms per full round trip, not vsync-paced.
- `new VideoFrame(offscreenCanvas)`: ~0.035 ms at 1080p.

**Cross-process (cross-site iframe to parent) — not measured.**
- Chrome can share GPU-backed bitmaps across processes through shared images. A readback fallback, though, would cost about readPixels-level time: [measured] RGBA8 1080p readPixels took **13.9 ms**.
- Spike: a sandboxed cross-site iframe posts a transferred ImageBitmap/VideoFrame to the parent, and the parent calls Pixi `Texture.from(bitmap)` and uploads each frame. Measure on Chrome, Firefox and Safari.
- If it is slow, fall back to running raw-GPU code at reduced resolution, or accept a 1-frame latency pipeline.

### 2.4 Recommendation per trust tier [design]

| Tier | What | Runs where | Guards |
|---|---|---|---|
| T0 built-in | Our filters/sims | App Pixi context | — |
| T1 declarative shader text (own, imported ISF/ShaderToy, community) | GLSL/WGSL + JSON, **no JS** | **App Pixi context** (fast path) | See list below |
| T2 user JS with full GPU | Raw WebGL2/WebGPU, transform feedback, compute | **Sandbox worker OffscreenCanvas** → ImageBitmap/VideoFrame → Pixi texture | Same crash guard keyed on node id; resource caps (texture count/size); frame-time watchdog that pauses the node; `webglcontextlost` / `device.lost` handlers that stop resubmission |
| T3 untrusted community *JS* in a shared gallery | Same as T2 | Sandbox, with GPU **off by default** until the user clicks "enable GPU" | As T2 |

T1 guards:
- **Crash guard.** Before a node's first draw, write `pendingShader=<hash>` to IndexedDB/localStorage, and clear it after `fenceSync` / `onSubmittedWorkDone` succeeds. On reload, or on `webglcontextlost`, a node whose hash is still pending is **auto-disabled**, with a banner. This is how we attribute the "guilty context".
- **Tiled rendering** for large exports, so each draw call stays far below the OS watchdog. Windows TDR defaults to about 2 s [inference: Microsoft TDR docs, not reopened].
- Compile asynchronously.
- Cap passes, iterations and buffer sizes.
- Reject obviously unbounded loops.
- Show a first preview at low resolution.

Why not put T1 in the sandbox as well:
- No security gain against the real risk, which is hangs.
- It costs a copy per frame and complicates feedback that involves document layers. For example, a ShaderToy buffer sampling a Pixi layer would need a cross-process texture send.

---

## 3. Raw-GPU escape hatch (T2) [design + evidence]

- **API given to user code:** `ctx = gpu.webgl2(width, height, opts)` or `gpu.webgpu()`, which returns the context of a sandbox-owned OffscreenCanvas. User code renders. The runtime calls `transferToImageBitmap()` at the end of `draw(frame)` and posts it.
  - The node's output port is a **raster layer** (`ImageTexture`, with an optional float side-channel as a transferred `Float32Array` for data outputs).
- **Inputs:** document layers rendered by Pixi can be sent *to* the sandbox as ImageBitmaps. This costs a copy, so it is opt-in per input.
- **WebGL2 capabilities:**
  - Transform feedback, instancing, MRT, integer textures, 3D textures and UBOs are core in WebGL2.
  - Float render targets need `EXT_color_buffer_float` (99.96%).
  - Float32 linear filtering needs `OES_texture_float_linear` (90.8%; iOS 59%).
  - Float blending needs `EXT_float_blend` (93.6%; iOS 59%). [verified-doc: web3dsurvey]
  - [measured] All three were present in a worker OffscreenCanvas on Chrome/D3D11. `MAX_TEXTURE_SIZE` was 16384.
- **WebGPU** (status per F §3.1, gpuweb wiki 2026-10) [verified-doc]:

  | Browser | Status |
  |---|---|
  | Chrome | Windows, macOS, ChromeOS, Android 12+. Linux only Intel Gen12+ and NVIDIA/Wayland. |
  | Firefox | Windows 141+, macOS (Apple Silicon 145+, all 147+). Linux and Intel Mac are Nightly only. |
  | Safari 26+ | All Apple platforms. |

  - [measured] `navigator.gpu` is available in a dedicated worker, with features `float32-filterable`, `float32-blendable`, `shader-f16`, `timestamp-query` and `subgroups` on the test machine.
  - **Fallbacks:** every built-in sim node has a WebGL2 ping-pong version (compute becomes fragment-shader passes over state textures), and a CPU-worker version where feasible.
  - User T2 code that requests WebGPU gets `null` and must handle it. The template shows the pattern.
- **OpenProcessing "HTML mode" raw-WebGL sketches:**
  - Import as T2 by wrapping `document.createElement('canvas')` / `getContext` in the sandbox prelude, which returns the OffscreenCanvas.
  - Shim rAF to the document clock.
  - Code that touches DOM beyond the canvas fails, with a clear message.

---

## 4. Simulation nodes

### 4.1 Libraries
- **twgl.js** 7.0.5, MIT [verified-doc]. Provides `createFramebufferInfo`, `bindFramebufferInfo` and `createBufferInfoFromArrays`, plus transform-feedback helpers in WebGL2. Use it as the helper inside both our own WebGL2 sims and the T2 template. Ping-pong is about 20 lines on top.
- **TypeGPU** 0.12.12, MIT, pre-1.0 [verified-doc]. Typed buffers, TS-authored WGSL, and particle/boids examples in the repo. Use it for WebGPU compute sims and the "JS shaders" WebGPU path (§5).
- **Pixi v8 itself.** `ParticleContainer` handles CPU-driven positions. GPU-resident particle positions need a custom `Mesh` whose vertex shader samples a position texture (WebGL2) or a storage buffer (WebGPU). [inference: Pixi has no built-in GPU particle sim]

### 4.2 Algorithms (patterns, not code)

**Reaction-diffusion (Gray-Scott):**
- State lives in RG of a float texture: A, B.
- Each step: 3×3 Laplacian (weights 0.2 orthogonal, 0.05 diagonal, −1 centre); `A' = A + Da·∇²A − AB² + f(1−A)`, `B' = B + Db·∇²B + AB² − (k+f)B`.
- Run 8–20 sub-steps per frame. Wrap REPEAT gives a torus.
- Needs ≥16-bit float; RGBA16F is sufficient [inference].
- [measured] ~0.056 ms per step at 1024² on RTX 4060.

**Game of Life / cellular automata:**
- State lives in an R8 texture with NEAREST filtering. Count the 8 neighbours with `texelFetch` and apply the rule table, passed as a uniform bitmask so it works for any Life-like B/S rule.
- Variants:
  - Generations and multi-state rules: more channels.
  - Lenia: continuous kernel. Use separable or FFT for large radii.
  - Margolus block CA (falling sand): alternate the block offset each frame. Deterministic, because each 2×2 block is updated atomically.

**GPGPU particles:**
- WebGL2 option (a), state textures: position and velocity in RGBA32F textures, a ping-pong update pass, and drawing reads them in the vertex shader via `gl_VertexID`.
- WebGL2 option (b), transform feedback: vertex-shader update with interleaved buffers and `RASTERIZER_DISCARD`.
- WebGPU: compute shader over a storage buffer, then an instanced draw.

**Neighbour interactions on GPU:**
- n ≤ ~10k: brute force O(n²). [measured] 1.6 ms at 10k on WebGPU, but a fast GPU is assumed.
- Above that: a **counting-sort spatial hash** (compute cell id → atomic count → prefix sum → scatter), then a 3×3 cell search. In WebGL2 do it with a bitonic sort of (cell, index) pairs in fragment passes. That is slower but workable [inference].

**Feedback / trails:**
- A persistent buffer: `out = mix(prev * decay, current, …)` with optional displacement of `prev` (zoom, rotate or noise warp gives "video feedback").
- Use RGBA16F to avoid 8-bit decay banding and stalls: with 8 bits, 0.99× decay gets stuck at small values [inference: standard quantisation argument].

### 4.3 CPU-side (worker, typed arrays) [measured, Node 22 on i7-13620H; a browser worker should be similar, inference]

| Case | ms/step |
|---|---|
| O(n²) inverse-square, Float32Array SoA, n=1000 | 2.66 |
| n=2000 | 11.5 |
| n=3000 | 25.5 |
| Uniform grid hash (counting sort), n=3000, R=40 | 0.99 |
| n=10 000, R=20 | 2.68 |
| n=50 000, R=10 | 17.1 |
| n=100 000, R=6–8 | 33–41 |

**Verdict:**
- The OpenProcessing 1–3k O(n²) class runs on the CPU at 60 fps up to about 2k. For 3k, add the grid (when interaction is range-limited) or the WebGPU/WebGL2 sim.
- 100k on the CPU runs at about 25–30 Hz. Use the GPU for 100k+.
- `kdbush`/`flatbush` (F §1.6) suit irregular queries. For uniform particle radii the flat grid with counting sort is simpler and faster [inference].
- Same-machine CPU runs were bit-identical [measured].

---

## 5. "Write shaders in JS"

**p5.strands** (p5.js 2.x; **LGPL-2.1**, so take ideas only, no code) [verified-doc: p5js.org/contribute/p5.strands]:
- The user writes restricted JS inside a callback, e.g. `baseMaterialShader().modify(() => { getFinalColor(c => …) })`.
- The source is transpiled into JS. Array literals become vector constructors, and operators become method calls (`a + b` → `a.add(b)`). Swizzles use a Proxy. `if` and `for` become `strandsIf` / `strandsFor` calls.
- That code is *executed* once to record a DAG of value versions, plus a CFG for control flow with phi nodes for branch merges.
- GLSL is emitted from the DAG through a backend. Only a GLSL backend exists now; WGSL is planned.
- Uniforms are declared with JS callbacks, e.g. `uniformFloat(() => millis())`.
- Hooks are fixed insertion points in p5's built-in shaders.

**TypeGPU TGSL** (MIT) [verified-doc: TypeGPU docs]:
- Functions marked `'use gpu'` are rewritten at build time by `unplugin-typegpu` (Vite, webpack, Rollup, esbuild, Babel) into a compact AST ("tinyest"). At runtime that AST is emitted as WGSL.
- The same function remains callable on the CPU, which is useful for CPU fallback and tests. It requires typed data schemas (`d.vec2f`, etc.).
- WebGPU only.

**Our approach** [design]:
- Offer a **"JS shader" authoring mode** using a strands-like record-and-emit tracer we write ourselves (DAG → GLSL ES 3.00 and WGSL backends). It runs **in the sandbox** because it executes user JS. Its *output* is plain shader text plus a JSON header, which then runs as T1 in the app context.
  - This is the cleanest trust split: JS never leaves the sandbox; only validated shader text crosses.
- No build step is available in the browser, so do not depend on unplugin-typegpu.
  - We can parse with acorn in the sandbox and apply the same rewrites.
  - Alternatively, embed TypeGPU's runtime with its runtime-only `tgpu.fn` string-WGSL path [inference: check whether TGSL works without the plugin].

---

## 6. Feedback and accumulation with deterministic scrubbing

- **Model:** the same as B5 (fixed step, frame-indexed). State = the set of persistent textures (and buffers) of a node.

**Checkpoint costs** [measured, 1024² RGBA32F]:

| Operation | Cost |
|---|---|
| `readPixels` (4 MB × 4 = 16 MB) | 19.8 ms |
| `texSubImage2D` re-upload | 6.3 ms |
| RGBA8 1080p readPixels | 13.9 ms |

**Strategy:**
- **(i) Keep checkpoints on the GPU** as copies into a texture ring (`blitFramebuffer` or `copyTextureToTexture`, ~free). Use a budget, for example 1024² RGBA16F = 8 MB per checkpoint, so ~32 checkpoints in 256 MB.
- **(ii) Spill to CPU asynchronously.**
  - WebGL2: PBO plus `fenceSync` / `clientWaitSync` polling (`getBufferSubData` after the fence), so it doesn't stall.
  - WebGPU: `mapAsync` on a staging buffer.
- **(iii)** On context loss, GPU checkpoints are gone. Re-simulate from the CPU-spilled checkpoint, or from frame 0.
- **Scrubbing:**
  - Backward: restore the nearest checkpoint ≤ t and re-step. GPU steps are cheap (0.06 ms per RD step at 1024²), so even 1000 frames × 10 sub-steps re-simulates in about 0.6 s [measured on this GPU; inference elsewhere].
  - Forward past the cache: step frame by frame (never one big dt).
- **Precision:**
  - Use RGBA32F for state that integrates (positions, RD). RGBA16F is fine for trails and colour feedback.
  - Checkpoints must be stored at the **same format** as live state; otherwise resumed runs diverge.
- **Determinism:**
  - Same device and driver: [measured] bitwise-identical over 200 RD steps.
  - Cross-device: no guarantee. Different GPUs, ANGLE backends (D3D11/Metal/Vulkan), fused multiply-add, `sin`/`exp` precision and denormal handling all differ [inference; WebGL/WebGPU only specify precision ranges].
  - **Policy:** export runs on the device that renders it. "Bake" stores checkpoint textures (PNG16 / EXR-like float blobs) in the project, so another machine reproduces the same frames by loading baked state rather than re-simulating. Chaotic sims (RD, feedback) diverge visibly across devices after many frames; show a "simulated on: <adapter bucket>" badge.
- **Things that break determinism (avoid or ban in built-ins):**
  - Float atomics, and order-dependent atomic accumulation in compute (scatter-add of forces) — use gather formulations.
  - Unsynchronised in-place read/write (my spike O(n²) kernel did this, so it was for timing only).
  - `EXT_float_blend` accumulation order.
  - Wall-clock uniforms.

---

## 7. Pixel sorting, glitch, slicing, datamosh

- **Pixel sort:** agrees with F §3.4.
  - The CPU worker is the reference and gives exact span sorting.
  - GPU options:
    - WebGL2 odd-even transposition: N passes; animated "sorting" look; deterministic.
    - WebGPU compute: per-row segmented bitonic sort in workgroup memory, with rows ≤ 2048 fitting shared memory at 8 bytes per key, [inference].
- **Glitch and slicing:** all single-pass fragment shaders.
  - Row/column offset by hashed random per band, seeded by frame.
  - RGB split, block displacement, scanline jitter, quantise/posterise, bit-crush (`floor(c * 2^k) / 2^k`), and "data bend" (reinterpret channels or bytes via `floatBitsToUint` / `uintBitsToFloat` in GLSL ES 3.00).
  - pixi-filters already ships `glitch`, `rgb-split`, `crt` and `pixelate` (MIT) [verified-doc via F §3.2].
- **Datamosh:**
  - The authentic method needs codec control. Drop I-frames so P-frame motion vectors apply to the wrong reference. Browser WebCodecs exposes encoded chunks (`EncodedVideoChunk` with `type: 'key' | 'delta'`), so dropping or duplicating delta chunks before `VideoDecoder.decode()` *can* produce real datamosh [inference: decoders may error or resync after a missing reference; behaviour varies by browser and codec, so spike it]. That depends on decoder error handling and is not deterministic across browsers.
  - **Recommended:** a *simulated* datamosh shader node. Estimate block motion between frames (block-matching optical flow in a fragment pass, or the previous frame's flow), then repeatedly advect a persistent "smear" buffer with that flow and stop refreshing it from the source except at keyframes the user chooses. This is deterministic, GPU-only, and works on generative input with no video.
  - Offer WebCodecs chunk-dropping as an "experimental, video input only" T2 recipe.

---

## 8. Recommended architecture additions [design]

```
Graph worker (eval)                       App origin (Pixi v8)                         Sandbox iframe/worker (user JS)
───────────────────                       ────────────────────                         ───────────────────────────────
ShaderGraph node (T1) ──JSON+GLSL────────▶ ShaderGraphRunner: RenderTexture ping-pong ─▶ layer Sprite / Filter
Sim node (built-in)   ──params──────────▶ GpuSimRunner (WebGL2 | WebGPU) + GPU ckpt ring ─▶ Mesh(vertex-pull) / Sprite
CPU sim node          ──Float32Array────▶ ParticleContainer / Mesh buffers
JS-shader node        ─────────────────────────────────────────────────────────────────▶ tracer → GLSL/WGSL text ──▶ T1
Raw-GPU node (T2)     ◀──ImageBitmap/VideoFrame (transfer)───────────────────────────── OffscreenCanvas webgl2/webgpu
```

**Node types:**
1. **`ShaderGraph`** (§1). Generator or filter, single or multi-pass, persistent buffers, ISF/ShaderToy/OP import with provenance and licence.
2. **`GpuSim`** built-ins:
   - ReactionDiffusion
   - CellularAutomaton (rule bitmask)
   - ParticlesGPU (forces: flow field, attractors, n-body brute ≤10k, grid-hash)
   - Feedback/Trails
   - PixelSort
   - Datamosh-sim

   Each declares `{state formats, step(), checkpoint(), restore()}` plus WebGL2 and WebGPU backends, with a CPU fallback where feasible.
3. **`CpuSim`** (worker, typed arrays): particles with a grid hash, plus Verlet/boids. Output buffers go to Pixi by transferable.
4. **`RawGpu`** (T2). Sandbox OffscreenCanvas with full WebGL2/WebGPU; outputs a raster layer.
5. **`JsShader`** (sandbox tracer). Emits T1 shader text.

**Data flow to Pixi:**
- T1 and built-ins: zero-copy (same context).
- T2: one transferred bitmap per frame, uploaded into a Pixi texture.
- Data outputs (particle positions) go GPU→CPU only on demand, through an async PBO / mapAsync path.

**Export:**
- Same runners on the export path.
- Simulations step at a fixed dt from the frame index.
- **Strict mode waits on fences.**
- Large exports are rendered in tiles for shaders without neighbour dependencies.
  - For neighbour-dependent passes (RD, blur), tile with an overlap = kernel radius × steps, or render at full size if under the watchdog budget.

---

## 9. Risks

| Risk | Severity | Mitigation |
|---|---|---|
| User shader hangs the GPU → all contexts lost, domain WebGL-blocked until reload | High | Crash-guard auto-disable, tiling, iteration caps, low-res first preview. Recover Pixi on `webglcontextrestored` by rebuilding from the document (the document is the source of truth) |
| Cross-process ImageBitmap transfer is slow (readback) | High for T2 | Spike first (§2.3). Fallbacks: lower resolution, or let T2 output geometry/data instead of pixels |
| Cross-device sim divergence | Medium | Bake, device badge, honest docs (B9.6) |
| iOS lacks float32 linear filtering and float blending (~59%) | Medium | RGBA16F default; manual bilinear for 32F |
| WebGPU gaps on Linux, Firefox Linux and Intel Mac | Medium | WebGL2 backend for every built-in. T2 WebGPU code must feature-detect |
| ShaderToy licence (NC-SA default) contaminates commercial exports | Medium/legal | Store provenance and licence per node, warn on commercial export, block "publish as template" for NC content unless the author relicensed. Never bulk-scrape. ShaderToy's own API terms are unverified (site 403); check before building an importer that calls their API |
| Book of Shaders text (all rights reserved) | Low | No copying (F §0.7) |
| p5.strands (LGPL) code copied into our tracer | Low | Clean-room implementation from the public design description only |
| TypeGPU pre-1.0 churn | Low/Med | Pin the version; keep WGSL text as the stored artifact, not TGSL |

---

## 10. Browser table (Dec 2026)

| Capability | Chrome / Edge | Firefox | Safari | Source |
|---|---|---|---|---|
| WebGL2 | Yes | Yes | 15+ | [verified-doc F §3.1] |
| `EXT_color_buffer_float` (WebGL2) | ~100% | ~100% | iOS 100%, macOS ~100% | web3dsurvey [verified-doc] |
| `OES_texture_float_linear` | Windows 99.99% | Linux 97.9% | macOS 89%, **iOS 59%** | web3dsurvey [verified-doc] |
| `EXT_float_blend` | Windows 100% | Linux 99.6% | macOS 89%, **iOS 59%** | web3dsurvey [verified-doc] |
| OffscreenCanvas WebGL2 in worker | Yes [measured 158] | Yes [inference] | Yes, Safari 17+ [inference] | |
| WebGPU | Windows, macOS, ChromeOS, Android 12+; Linux partial | Windows 141+, macOS 145/147+; Linux Nightly only | 26+ all Apple | gpuweb wiki [verified-doc F §3.1] |
| WebGPU in a dedicated worker | Yes [measured] | [inference: yes where shipped] | [inference: yes] | |
| VideoFrame from OffscreenCanvas | Yes [measured] | WebCodecs yes [inference] | WebCodecs 16.4+/26 [inference] | |
| GPU process isolation | Yes (GPU process) | Yes (GPU process) [inference] | Yes (GPU Process) [inference] | |
| Behaviour after a GPU crash | Context lost; top-level domain WebGL-blocked until reload; SwiftShader fallback after repeated crashes | Context lost [inference] | Guilty context not restored [verified-doc, old] | |

---

## 11. Sources

- WebGPU spec, Security considerations: https://gpuweb.github.io/gpuweb/#security-considerations
- WebGL 1.0 spec §4 Security (also applies to WebGL2): https://registry.khronos.org/webgl/specs/latest/1.0/#4
- ANGLE review thread on long-running shader and GPU process: https://groups.google.com/g/angleproject-review/c/1alWXxELtZw
- Project Zero, "Heap Feng Shader" (SwiftShader fallback, validation layers): https://projectzero.google/2018/10/heap-feng-shader-exploiting-swiftshader.html
- Chromium issue (domain blocking; sign-in required, read via snippet): https://issues.chromium.org/issues/40191737
- Mozilla WebGL security review (old): https://wiki.mozilla.org/Security/Reviews/Firefox4/WebGL_Security_Review
- WebKit bug 64497 (guilty context): https://www2.webkit.org/show_bug.cgi?id=64497
- web3dsurvey:
  - https://web3dsurvey.com/webgl2/extensions/EXT_color_buffer_float
  - https://web3dsurvey.com/webgl2/extensions/OES_texture_float_linear
  - https://web3dsurvey.com/webgl2/extensions/EXT_float_blend
- Shadertoy terms, default licence (via search snippet; direct fetch 403): https://www.shadertoy.com/terms
- Godot Shaders licence page (secondary confirmation): https://godotshaders.com/license/
- ShaderToy uniform semantics (reimplementations):
  - https://synthclipse.sourceforge.net/user_guide/fragx/build_in_uniforms.html
  - https://help.maxon.net/ag/en-us/Content/html/Generator_shadertoy.html
  - https://natron.readthedocs.io/en/rb-2.5/plugins/net.sf.openfx.Shadertoy.html
- p5.strands internals: https://p5js.org/contribute/p5.strands/
- TypeGPU TGSL and plugin:
  - https://docs.swmansion.com/TypeGPU/fundamentals/tgsl
  - https://www.npmjs.com/package/unplugin-typegpu
- npm (checked 2026-12-08): p5 2.4.0 LGPL-2.1; typegpu 0.12.12 MIT; unplugin-typegpu 0.12.9 MIT; twgl.js 7.0.5 MIT; naga-wasm 30.2.0 MIT/Apache-2.0; interactive-shader-format 2.8.1 ISC.
- Spikes: `C:/Users/VISHES~1/AppData/Local/Temp/claude/s/953330320536/spikes/D-gpu/`
  - `cpu-particles.mjs`: CPU O(n²) and grid hash
  - `index.html` + `worker.js`: worker OffscreenCanvas WebGL2 RD ping-pong, float extensions, readPixels and upload cost, same-device determinism, ImageBitmap transfer
  - WebGPU compute timings were run inline via DevTools; the code is the same as the kernels described in §4.3/§0

**Open items to spike next:**
1. Cross-process (cross-site iframe → parent) ImageBitmap/VideoFrame transfer plus Pixi upload cost, on all three browsers.
2. Pixi v8 custom `Mesh` vertex-pulling from a float texture (100k–1M particles).
3. Whether `webglcontextlost` / domain-blocking is triggered app-wide by a hang inside a cross-site iframe's context. Test this in a VM, because it resets the GPU.
4. WebCodecs delta-chunk dropping behaviour per browser.
