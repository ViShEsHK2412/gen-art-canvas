# P6 — Universal Sketch Host (generic host for arbitrary 2D JS libraries)

*Research date 2026-12-08. Scope: the generic host that lets any creative-coding or rendering library run inside a "Sketch layer" while the app keeps layers, timeline, scrubbing and deterministic export. The per-library matrix and p5 specifics are covered by other tracks. This note builds on `research/09-export-and-code-runtime.md` §A2 and `08-rendering-and-animation.md` §B5/B9.*

**Evidence tags:** [measured] = run in the spike below · [verified-doc] = read in docs or specs · [verified-source] = read in source · [inference] = reasoning, not verified · [coord] = measured by the live-inputs track (P3), reused here and not re-measured.

**Spike:** `C:/Users/VISHES~1/AppData/Local/Temp/claude/s/953330320536/spikes/E-host/`. It contains `server.mjs` (one static server on two ports), `app.html` (the app origin, `http://127.0.0.1:8701` or `http://localhost:8701`), `host.html` (a generic RPC sandbox host), `tw.js` (the TimeWarp prelude) and `tw-host.html` (a "library" that knows nothing about the host). Sandbox frames were loaded from `http://<name>.localhost:8702` with `sandbox="allow-scripts"`, which gives them an opaque origin. Each `*.localhost` subdomain is its own site, so the setup models per-sketch subdomains on a usercontent domain listed on the Public Suffix List (PSL). Browser: Chrome 158 on Windows 11, 16 logical cores. Firefox and Safari were not available and are covered from docs only.

---

## 0. Executive summary

1. **The default context is the sandbox iframe main thread. Give each sketch instance its own iframe on a fresh random subdomain** (a distinct site, which needs a PSL-registered usercontent domain). This is the only context that runs every library unchanged, including DOM, SVG and CSS ones. Use a **classic worker with OffscreenCanvas inside the iframe** only as an opt-in or auto-selected fast path for canvas-only libraries, because it is the only context that can be killed cleanly.
2. **Killing a runaway main-thread sketch is the main risk.** [measured] In Chrome, a hung cross-site iframe leaves the app responsive, with 65 of 65 heartbeat ticks per second. However, removing the iframe **does not stop the spinning renderer process**. The process kept burning one core for more than a minute, until the top-level tab was reloaded. Any new frame on the **same site was placed into the hung process and never became ready**. Other same-site sandbox frames hang with it. A fresh site spawns in about 14 ms and is unaffected. The policy that follows is a loop-guard AST transform, plus a heartbeat watchdog, plus "burn the subdomain and respawn on a new one", plus a "reclaim leaked sandboxes" banner that offers a reload. Safari has no default site isolation, so there a hang freezes the app (see §9).
3. **Capture works the same way for Canvas2D, WebGL and WebGPU.** Capture synchronously at the end of the host-driven step with `createImageBitmap(canvas)` and transfer the result. [measured] Round trip at 1080p: about 1.4 ms median. The parent canvas is not tainted. WebGL without `preserveDrawingBuffer` is captured correctly in the same task, but reads back as blank after compositing. `readPixels` at 1080p took 26 ms and should be avoided.
4. **A universal TimeWarp prelude is feasible and deterministic for canvas output and for CSS/WAAPI.** It virtualises rAF, timers, `performance.now`, `Date` and `document.getAnimations()` (paused and seeked against a virtual creation time). [measured] Two fresh instances with random real start delays gave **bit-identical frame hashes at frames 0, 15, 45 and 299**, and identical CSS and WAAPI computed values. Real rAF is **completely stopped** (0 callbacks in 1.5 s) for an off-screen cross-origin iframe, so the host must drive every frame, including during preview.
5. **Scrubbing a black-box stateful sketch means replaying it.** Use deterministic replay from frame 0 with fast-forward (capture skipped), a frame cache, optional parked "checkpoint instances", and an optional `serialize/restore` contract for sketches that opt in. Detect non-determinism by running two instances and hashing frames.
6. **Randomness, inputs, size and DPR can all be overridden from the prelude** [measured]: `Math.random`, `Crypto.prototype.getRandomValues`, `devicePixelRatio`, `innerWidth` plus a synthetic `resize` event, and synthetic Pointer, Mouse and Keyboard events reaching library listeners (`isTrusted:false`). `matchMedia('(resolution…)')` is **not** affected by a DPR override, so it must be shimmed as well.
7. **An opaque-origin sandbox has no storage** [measured]: Cache API, IndexedDB, localStorage and service-worker registration all throw `SecurityError`. The app origin therefore owns the dependency cache (pinned CDN URLs plus SRI) and ships the source text, which becomes blob URLs inside the iframe. [coord] Module workers created from `blob:` URLs fail inside the sandbox, while classic workers that call `import()` on a blob work.
8. **Using the iframe itself as the visible layer composites visually** [measured]: `mix-blend-mode:difference` and a CSS `mask-image` on a cross-origin iframe blend with the parent DOM. However, it cannot sit between layers inside the Pixi canvas, cannot feed effects or masks, and cannot be exported. It could serve at most as an optional preview fast path. Not for v1.

---

## 1. Execution contexts

### 1.1 Measured behaviour (Chrome 158)

| Experiment | Result |
|---|---|
| Sandboxed cross-site iframe ready time (host page, empty) | 12–70 ms; usually 13–20 ms [measured] |
| Parent heartbeat (10 ms `setInterval`) while the iframe runs `while(true){}` | 65 ticks/s vs. 65 baseline, so the **app is not blocked** [measured] |
| Second sandbox iframe on the **same site** (also opaque origin) while the first hangs | RPC timed out, so it **shares the hung process** [measured] |
| Same as above, but the second iframe is on a **different site** (`sb.localhost` vs `sa.localhost`) | Answered in 1.4 ms, so it runs in a **separate process** [measured] |
| `iframe.remove()` on the hung frame | Returns at once (0.1 ms). Same-site sibling still hung after 0.2, 1 and 3 s. **The process keeps spinning one core** (Windows per-process CPU about 3 s per 3 s) [measured] |
| New iframe on the same site as the hung one, after all frames of that site were removed | **Never became ready** (5 s timeout, still hung more than 60 s later), because the process was reused [measured] |
| New iframe on a fresh site after the hang | Ready in 13.6 ms [measured] |
| When the spinning process died | Only when the top-level tab was reloaded or closed [measured] |
| Classic worker (blob URL) inside the sandbox, `while(true)` after posting a frame; `worker.terminate()` | Took 0 ms; a new worker spawned and replied normally [measured] |
| 8 sandbox iframes on 8 distinct sites | +8 Chrome processes and about +330 MB working set in total, roughly 40 MB working set or 16 MB private each. These figures are noisy because other tabs were open [measured] |
| Real `requestAnimationFrame` inside an **off-screen** cross-origin iframe (left −20000 px, 3840×2160) | **0 callbacks in 1.5 s**, while `document.visibilityState` reported `"visible"` [measured] |

Cross-browser documentation:
- Firefox Fission "was released to desktop Firefox in version 95". "Pages and frames are executed in processes dedicated to their origin" (in practice, per site) [verified-doc, wiki.mozilla.org/Project_Fission]. The kill and process-reuse behaviour above has **not been verified in Firefox** [inference: likely similar, so measure before relying on it].
- WebKit: the site-isolation work is "on step 2" as of Jan 2025 (docs.webkit.org Deep Dive/SiteIsolation), and the 2026 bug tracker still has open site-isolation bugs such as 324904 and 307121 [verified-doc]. I found **no evidence that it is on by default in shipping Safari**. [inference] So in Safari a sandboxed cross-site iframe most likely shares the app's WebContent process and main thread, and a hung sketch freezes the whole app.

### 1.2 The three contexts compared

| | **W: classic worker + OffscreenCanvas** (inside sandbox iframe) | **F: sandbox iframe main thread** (one per sketch instance, own site) | **N: one shared iframe, many sketches** |
|---|---|---|---|
| Library reach | Canvas2D, WebGL and WebGPU libraries that accept an OffscreenCanvas or run headless: raw APIs, regl, twgl, three, Pixi (via its worker DOM adapter), and some p5/q5 modes (other track). No DOM, SVG-DOM, CSS or `document`-based input | **Everything**: p5 0.x–2.x, Processing.js, Paper, Two (svg/canvas/webgl), Konva, D3 SVG, Hydra, canvas-sketch, game engines, plain DOM/CSS | Same as F |
| Kill | `terminate()` is immediate [measured] | Cooperative loop guard only. A hard kill leaks a spinning process until tab reload, and the site must be retired [measured] | One hang kills every sketch in it [measured] |
| Isolation between sketches | Per worker | Per process if the site differs (Chrome measured; Firefox doc) | None (shared globals, prototype patches, CSS) |
| Cost | Cheapest | About 16–40 MB and 1 process per instance [measured, noisy] | Cheapest |
| Determinism shims | Prelude in the worker global scope | Prelude in the window, also injected into workers the sketch spawns | Conflicts between sketches |

### 1.3 Recommended hybrid policy

- **F is the default for every Sketch layer.** Each layer instance gets its own iframe on `https://<random128>.s.<usercontent-domain>/host/<hostVersion>/`. The usercontent domain is listed in the PSL private section, so each subdomain is its own site. That gives a separate process in Chrome and Firefox, and the site can be retired after a hang. [inference] The PSL listing and wildcard TLS have lead time, so start early. Until the listing lands, a few dozen separately registered domains could be used as a fallback.
- **W is auto-selected** when the sketch manifest or the import analysis shows only canvas-capable libraries (a known allow-list from the per-library matrix), with no `document`/`window` DOM use found by AST scan, and the user has not forced F. Either way the **iframe is still the boundary**; W is a worker inside it. Benefits: hard kill, the iframe main thread stays free for the protocol, and fewer processes. One iframe "worker hub" per project can host many W sketches, because terminate gives isolation for hangs.
- **N is never used for untrusted or multiple sketches.** It is acceptable only for identical stateless instances of one trusted sketch (an optimisation, not v1).
- **Warm pool**: keep 1–2 pre-spawned F frames on fresh sites (13–50 ms spawn, measured) so adding a layer or respawning after a kill is instant.
- **Visibility**: F frames are off-screen (or `opacity:0`, `pointer-events:none`, sized to the render resolution). Real rAF does not run there [measured], which is fine because the host drives time (§3).

### 1.4 Watchdog and kill protocol (F)

1. **Loop guard** (defence in depth, as in the p5 editor `jsPreprocess.js` with `LOOP_TIMEOUT_MS = 100` and CodePen loop protection): rewrite user source and **user-supplied** modules with an AST transform that inserts a time check into `for`, `while` and `do`, and into recursion entry points if needed. The check reads the **real** clock captured by the prelude, since the virtual clock is frozen. Pinned third-party libraries are not transformed (cost and risk); they are assumed not to hang by themselves. [inference]
2. **Per-step budget**: each `step` has a deadline (interactive about 250 ms; export configurable, e.g. 10 s). The heartbeat comes from the iframe's real `setInterval` captured before virtualisation.
3. **On a missed deadline**, the guard throws a `SketchTimeout` inside the loop, the frame reports `error`, and the layer shows "timed out at frame N". If even the heartbeat stops (code not guarded, e.g. a library or native loop): remove the iframe, **blacklist that subdomain**, respawn on a fresh one, and count leaked processes. When the leak count is above 0, show the banner "A sketch is still using CPU in the background. Reload the sandbox to reclaim it." The reload re-opens the app from its persisted state. [measured that only a top-level reload reclaims the process]
4. **W**: `worker.terminate()` → respawn from the pool [measured].
5. **Crash or OOM**: if the renderer process dies, the heartbeat stops (the frame shows a sad-frame) and the same respawn path applies. There is no hard memory cap per iframe: `performance.measureUserAgentSpecificMemory()` needs cross-origin isolation, which is not planned here [inference]. Protocol-level output caps still apply.

---

## 2. Universal output capture

### 2.1 Measured

| Source | Method | Result |
|---|---|---|
| Canvas2D 1920×1080 in iframe → parent | `createImageBitmap(canvas)` + transfer via `postMessage` + `drawImage` in parent | Round trip **1.4 ms median** (30 frames). `createImageBitmap` reported about 0 ms on the call side. Parent `getImageData` **not tainted**, pixels correct [measured] |
| WebGL2, `preserveDrawingBuffer:false` | `createImageBitmap` in the same task as the draw | Correct pixel (255,0,0,255) [measured] |
| Same, after `rAF → setTimeout` (after composite) | `createImageBitmap` | **Transparent black (0,0,0,0)**, buffer cleared [measured] |
| WebGL2 1080p | `gl.readPixels` RGBA | **26.4 ms** sync stall [measured]; `createImageBitmap` took 1.8 ms |
| WebGL2 3840×2160 in an off-screen iframe | `createImageBitmap` | 2.2 ms, correct size [measured] |
| WebGPU canvas | `createImageBitmap` in the same task, and after composite | Correct both times (0,255,0,255) [measured]. Still capture in the same task, because WebGPU textures expire after presentation per spec [inference] |
| OffscreenCanvas on iframe main thread | `transferToImageBitmap` | about 0 ms [measured] |
| SVG image with `<foreignObject>` (HTML) drawn into a canvas | `data:` URL | **Not tainted**, pixel correct [measured, Chrome 158] |
| Same, from a `blob:` URL | | **Tainted**: `getImageData` SecurityError [measured] |
| [coord] 720p ImageBitmap round trip | | about 1.6 ms median; postMessage RTT 0.4–0.5 ms. `VideoFrame` and streams of frames **cannot** cross into the cross-site sandbox |

### 2.2 Capture design

- **Discovery**: the prelude hooks `HTMLCanvasElement.prototype.getContext` and `OffscreenCanvas.prototype.getContext` to record `(canvas, contextType, attributes)`. A MutationObserver tracks which canvases are in the document, with their z-order and CSS size and position. Default output is the **single largest visible canvas**. The sketch or user can choose "composite all visible canvases in DOM order" (the host draws them into one bitmap using their CSS rects) or "expose each canvas as a separate output port".
- **When**: capture **inside `step()` after the rAF callbacks and a microtask flush, in the same task**. This is the only way that works for WebGL without `preserveDrawingBuffer` [measured]. Do not force `preserveDrawingBuffer:true` by default, because it changes performance characteristics for some libraries [inference]. Offer it as a per-sketch compatibility toggle for libraries that draw outside rAF (e.g. in event handlers).
- **Transport**: `createImageBitmap` → transfer to the graph worker over a `MessagePort` (graph worker ↔ sketch frame directly, never via app UI thread) → Pixi texture (`Texture.from(ImageBitmap)`, upload cost on the compositor side). Never use `readPixels` or `getImageData` on the hot path.
- **Transparency**: keep premultiplied alpha as delivered. The layer's background (sketch `background()` vs. transparent) is a sketch-level setting.
- **SVG-DOM output** (D3, Two svg, Paper's `exportSVG`, raw SVG): output kind `vector`. The host `XMLSerializer`s the root `<svg>` (after inlining computed styles that matter: fill, stroke, opacity, transform, font) and the app's SVG importer turns it into **document geometry**, so the layer participates in vector export, boolean operations and other vector features. Raster preview of the same SVG uses the `data:` URL path (untainted, measured) or app-side rendering of the imported geometry.
- **DOM/CSS output** (HTML/CSS art, text, Konva's DOM bits): rasterise via SVG `<foreignObject>` in a **`data:` URL** (untainted in Chrome 158 [measured]). Limits [inference]: external images and fonts must be inlined; it is slow (serialize + decode per frame); fidelity is incomplete (some CSS, iframes, video and canvases inside must be swapped for snapshots); behaviour in Firefox and Safari is unverified. Mark these layers "DOM raster (approximate)". The exact fallback for export is the headless CLI (Playwright screenshots of the sandbox frame, same bundle).
- **Iframe-as-visible-layer** [measured, Chrome]: a cross-origin iframe with `mix-blend-mode:difference` and `mask-image` blended correctly over a parent DOM gradient. It does **not** work for our model [inference]: the Pixi viewport is one WebGL canvas, so DOM stacking can only place the iframe above or below that whole canvas, not between layers. Effects, masks, adjustment layers and node inputs need pixels; export needs pixels anyway; zoom/pan transforms would need CSS transforms that break DPR. At most, a "live preview" fast path when the sketch is the top-most layer with a CSS-expressible blend and no effects. Not for v1.

---

## 3. Universal time virtualisation

### 3.1 Prior art [verified-source / verified-doc]
- **CCapture.js (current master, `src/TimeWarp.js`)** overrides `requestAnimationFrame`/`cancelAnimationFrame`, `setTimeout`/`clearTimeout`, `setInterval`/`clearInterval` (with a catch-up loop `while (now >= iv.triggerTime && guard++ < 10000)`), `performance.now` (via `Object.defineProperty(target.performance,"now",…)`), optionally `Date.now`, `Date.prototype.getTime`, and `Date.prototype.valueOf` (`hookDate`, `hookValueOf`). With `hookMedia` it hooks `HTMLMediaElement.prototype.currentTime` and `play`. `stepAsync` awaits `seeked` per media element, with a 2000 ms safety timeout. **No WAAPI or `getAnimations` handling.**
- **timeweb** (used by timecut/timesnap) virtualises `performance.now`, `Date.now`, `new Date()`, `Date()`, timers, rAF, CSS transitions and animations (`transitionstart`/`animationrun` listeners plus `document.getAnimations` plus an `Element.prototype.animate` override; "pauses the animations and seeks when needed"), SVG `<animate>` (MutationObserver plus `createElement` override), videos, and `CustomEvent().timeStamp`. Documented limitations: **iframes with time-related content are known not to work**, `event.timeStamp` does not work, audio analyser nodes do not work, and `goTo` only moves forward.
- **Remotion**: "All animations in Remotion must be driven by the value returned by the useCurrentFrame() hook". Third-party libraries need "an integration"; CSS animations are supported via `animation-play-state`/`animation-delay`. Async work uses `delayRender`/`continueRender` with a **30 s default timeout**. Remotion is a cooperative model, not a black-box one.
- **Implication**: a black-box host must combine the CCapture and timeweb approaches, and must add the "fresh iframe per replay" trick because rewinding is impossible (timeweb's `goTo` is forward-only).

### 3.2 Spike result [measured]
`tw.js` (about 40 lines) virtualises rAF, `setTimeout`/`setInterval`/`clear*`, `performance.now`, and `Date` (constructor, `now`, `Date()`). It also syncs every `document.getAnimations()` entry by pausing it and setting `currentTime = vt − virtualCreationTime`. The unmodified "library" page (`tw-host.html`) draws in an rAF loop from `performance.now()`, a `setInterval` counter and `new Date().toISOString()`, and also has a CSS `@keyframes` animation and a WAAPI `animate()`.
- Run in two fresh frames with random real delays (100–800 ms) before stepping 300 frames at 30 fps: **frame hashes identical** (`4cc25e0a`, `183805fa`, `c81d5428`, `f94c53f7`). CSS transform at frame 15 was exactly `translateX(25px)` (0.5 s of a 2 s 100 px animation), and WAAPI opacity was exactly 0.5.
- The first version used `Animation.startTime` (real timeline) as the origin and **leaked wall-clock time** (frame 15 gave 20.96 px in one run and 23.83 px in the other). Fix: stamp each animation with the virtual time at which it is first seen. **Lesson: never derive anything from `document.timeline`.** (`AnimationTimeline.prototype.currentTime` is configurable [measured], so shadow it to the virtual time for libraries that read it.)
- Stepping cost for a trivial sketch: 0.1–0.3 ms per frame [measured]. Real cost is dominated by the sketch's own drawing.

### 3.3 Prelude coverage checklist (design)

| API | Treatment |
|---|---|
| rAF/cAF, `setTimeout`/`setInterval`/`clear*`, `queueMicrotask` (untouched) | Virtual queues; timers fire in (time, id) order up to the target time; rAF fires once per step with `vt` [measured] |
| `performance.now`, `performance.timeOrigin`, `Date`, `Date.now`, `Date()` | Virtual. Epoch is a project constant (e.g. the document's "creation date" param) [measured] |
| `document.getAnimations`, `Element.prototype.animate`, CSS transitions/animations, `document.timeline.currentTime` | Pause and seek on every step; shadow the timeline getter [measured for the first three] |
| SVG SMIL (`<animate>`) | `svg.pauseAnimations()` + `setCurrentTime(t)` per root `<svg>` [inference, as in timeweb] |
| `HTMLMediaElement` (video textures) | CCapture-style hook: `currentTime` and `play` hooked; `await seeked` per step with a timeout [verified-source] |
| `requestVideoFrameCallback` | Virtual queue; called after the media seek with synthetic metadata (`mediaTime` = seek target) [inference] |
| Workers created by the sketch | Wrap `Worker` so the same prelude is prepended. Classic workers only from blob [coord]; `OffscreenCanvas` transfers pass through |
| `AudioContext.currentTime`, analysers | **Not virtualisable** (timeweb limitation [verified-doc]). The app provides pre-analysed audio features as inputs (P3 / 08 §B8). Flag use |
| `event.timeStamp` | Not virtualisable [verified-doc, timeweb]. Synthetic events carry the virtual time in a custom field; flag use |
| Network and async assets (`fetch`, `Image`, `FontFace`, dynamic `import`) | Not time; a **readiness barrier**. The prelude counts pending loads, and `step()` resolves only once they settle (Remotion `delayRender` analogue with a timeout, plus an explicit `host.hold()`/`host.release()` for sketches) |

### 3.4 Scrubbing, rewind and checkpoints
A JS heap cannot be snapshotted or forked from page script [inference: no web API exists], so the design uses tiers:
1. **Stateless sketches** (declared via `host.mode = 'pure'`, or detected because two frames rendered out of order hash the same as in order): random access, `step(f)` directly.
2. **Stateful black box (default)**: **deterministic replay**. A backward seek, or a forward seek beyond the instance's current frame, works as follows. If the target is before the current frame, destroy the instance and spawn a fresh one (warm pool, about 15 ms), then fast-forward with **capture disabled** (`step` without `createImageBitmap`) up to the target, time-sliced with progress. Linear playback equals scrubbed output by construction.
3. **Frame cache**: every captured frame goes into the app's RAM/disk frame cache (ImageBitmap ring plus compressed store, 08 §B7). Scrubbing within cached ranges never touches the sketch.
4. **Checkpoint instances** (optional, memory-bounded): keep K parked instances at staggered frames (e.g. every 300 frames) so a backward seek fast-forwards from the nearest checkpoint below the target. Each costs a process (about 16–40 MB measured, plus the sketch's own memory). Use for long timelines only.
5. **Opt-in serializable state**: `host.checkpoint = { save(): Transferable, restore(s) }`. The host stores snapshots per K frames, with the same semantics as 08 §B5.
6. **Invalidation**: a code edit, a param change on a param the sketch reads in `setup`, or a seed change invalidates the cache from frame 0. Per-frame params (read in draw) invalidate from the change frame onward only when the sketch is pure; otherwise from 0 [inference].

### 3.5 Non-determinism detection
On first load and on demand, run **two fresh instances** with different real delays, step both to sample frames (0, 1, a middle frame, the end), and compare FNV/xxhash of the bitmaps (the measured method). Mismatch gives the layer a "non-deterministic" badge, and the export dialog warns. The prelude also records **escape-hatch API usage** (AudioContext, `event.timeStamp`, `crypto.randomUUID` if not shimmed, live `fetch` of changing URLs, `getUserMedia`, `Math.random` captured before the prelude via iframes the sketch creates) and shows the reason. Bitmaps from GPU paths can differ across machines, so frame hashes are a same-machine test only (08 §B9).

---

## 4. Universal randomness
[measured] `Math.random = seededPRNG` works. `Crypto.prototype.getRandomValues` can be replaced (returned the injected sequence). `crypto.randomUUID` is a separate function and must be shimmed too.
- Seed is `hash(projectSeed, layerId, instanceGeneration)`, the same in preview and export. Replay re-seeds because it starts a fresh instance.
- Libraries with internal RNGs: those seeded from `Math.random` at load (e.g. p5's LCG when `randomSeed` is not called, `d3.randomLcg` defaults) become deterministic automatically because the prelude runs first [inference; per-library confirmation is the matrix track's job]. Libraries using `crypto` are covered by the prototype shim. WGSL/GLSL hash noise is deterministic per GPU.
- The prelude also patches the same functions in **sketch-created workers and iframes** (wrap `Worker`, and create same-origin `iframe`s through a hook on `HTMLIFrameElement.contentWindow`). Use a PRNG with good statistics (e.g. sfc32 or xoshiro128**). The spike's toy LCG produced negatives, which is a reminder to test the generator.

---

## 5. Universal inputs, size and DPR
[measured] Inside the sandbox, dispatched `PointerEvent('pointermove')` reached a `window` listener (clientX 42), `MouseEvent('mousedown')` reached a canvas listener (offsetX 10, buttons 1), `KeyboardEvent('keydown')` reached a `document` listener (key 'a', keyCode 65), and overriding `innerWidth` plus dispatching `resize` reached the resize listener (777). All events have `isTrusted:false`. [inference] Few creative libraries check `isTrusted`; the matrix track should confirm for game engines.
- **Mapping**: the app converts viewport pointer events into the sketch's own coordinate space (layer transform⁻¹ × sketch resolution) and dispatches `pointer*`, `mouse*` and `touch*` (when the library listens for touch) at the element under the point (`document.elementFromPoint`), so DOM-based hit-testing (Konva, Paper, D3) works.
- **Input as timeline data**: live input is recorded as tracks (pointer x/y/buttons and keys per frame). Export and replay dispatch from the track at each step, so interactive sketches become deterministic.
- **Size**: the simplest honest method is to **resize the iframe element itself** to the render resolution, which also fixes `clientWidth` and media queries. A 3840×2160 off-screen iframe rendered and captured fine [measured]. Then dispatch `resize`.
- **DPR**: `Object.defineProperty(window,'devicePixelRatio',{get})` works [measured]. `matchMedia('(resolution: 3dppx)')` stayed **false** [measured], so `matchMedia` must be wrapped too. Export at N× is "iframe CSS size = logical size, DPR override = N". Libraries that honour DPR (p5 `pixelDensity`, Pixi `resolution`, three) then render natively at export resolution. Libraries with hard-coded pixel sizes get upscaled, with a warning.
- **Focus and keyboard**: real keyboard events go to the app; the host forwards them only when the layer is in "interact" mode.

---

## 6. Dependency loading
- **Storage in the opaque-origin sandbox**: Cache API, IndexedDB, localStorage and `serviceWorker.register` all throw **SecurityError** [measured]. **Design**: the **app origin owns the dependency cache**. It resolves bare specifiers through a CDN allow-list (jsDelivr, unpkg, esm.sh, cdnjs) with **pinned versions plus SRI**, stores the bytes in Cache Storage or OPFS (offline), and sends `{url, integrity, text}` in `load`. The frame creates `blob:` URLs and uses them in an **import map** (ESM) or an ordered list of `<script src=blob:…>` (legacy globals such as p5 0.x or Processing.js, which need classic scripts and sometimes `window` globals). Import maps in a sandboxed opaque-origin document are an [inference: standard HTML feature, not measured here; confirm with a spike].
- **Workers**: module workers from `blob:` fail inside the sandbox; classic workers plus `import()` of the blob work [coord]. The prelude rewrites `new Worker(url,{type:'module'})` into the classic bootstrap.
- **Network policy**: CSP on the sandbox document is `script-src blob: 'unsafe-eval' <allow-listed CDNs>`. `connect-src` and `img-src` allow the CDNs plus `blob:` and `data:`. Project assets are served by the app as blobs via a **virtual FS**: the prelude maps `fetch('assets/x.png')`, `new Image().src`, `loadImage` and `FontFace` URLs to blob URLs (p5-editor-style), so sketches keep their relative paths.
- **Multiple versions**: each sketch instance has its own frame and import map, so p5 1.x in one layer and p5 2.x in another is free. Within one sketch, import-map `scopes` handle nested version conflicts.
- **Option rejected for v1**: `sandbox="allow-scripts allow-same-origin"` on a per-sketch random subdomain would give real storage (partitioned under our top-level site). But it is lost when the subdomain rotates, and it weakens the "opaque origin" story [inference]. Parent-owned caching is simpler.

---

## 7. Bidirectional bridge (params, inputs, outputs)
- **Explicit params (primary)**: `export const params = {...}` (ESM) or `host.params({...})` (scripts), using the same schema as 09 §A2.1. The host resolves keyframes and links per frame and pushes `{params}` in each `step`. Sketches read `host.param('speed')` or the live object.
- **GUI interception (compatibility)**: the import map redirects `lil-gui`, `dat.gui`, `tweakpane` and `controlkit` to **adapter modules** that implement the same API. Each `add(obj, 'prop', min, max)` reports a param descriptor to the host, renders nothing (or optionally a local GUI), and writes host-resolved values into `obj[prop]` at the start of each step. Existing GUI-driven sketches thereby gain keyframable document params. Legacy global builds (`window.lil`/`dat`) get the same adapter injected as the global.
- **Global auto-detection (assist only)**: after `setup`, diff `Object.keys(window)` against the prelude baseline and list numeric, boolean and colour-string globals as *suggested* params. The user promotes them. The host writes them before each step. Not automatic, because writes to arbitrary globals can break sketches [inference].
- **Inputs from the document**: time and frame (implicit), params, other layers' **raster** (ImageBitmap transferred, exposed as a canvas or `ImageBitmap` via `host.input('bg')`) and **geometry** (struct-of-arrays Float32Array paths; helpers to turn them into Path2D, p5 vertices or SVG `d`).
- **Outputs**: `pixels` (auto-captured canvases), `vector` (auto-serialised `<svg>`, or explicit `host.emit('paths', soa)`), `data` (JSON or typed arrays, e.g. particle positions for downstream nodes). Every output is a node port.

---

## 8. Export
- **Video, image sequence and stills**: the export loop drives the **same** host: `for f: step(f, strict) → capture → compositor → VideoFrame → WebCodecs` (09 §B4). Throughput is the sketch's own draw cost, plus about 1.5 ms transfer at 1080p [measured], plus encode. Strict mode waits for the readiness barrier, enforces the export step deadline and refuses non-deterministic layers unless the user accepts. Optional sub-frame accumulation (motion blur) is simply extra virtual steps at fractional times. High resolution comes from the iframe size plus the DPR override (§5). The headless CLI (Playwright) runs the identical bundle for DOM-raster layers.
- **Standalone web export**: package `index.html`, the host runtime (prelude, bridge and player; MIT, ours), the user sketch, the **pinned library files with their LICENSE texts** in a `LICENSES/` folder plus `THIRD_PARTY.md`, project assets, and `project.json` (params, keyframes, seeds, input tracks). Two run modes: **native** (sketch runs with real time and real input, as authored) and **timeline** (prelude active, params animated, deterministic). LGPL libraries (p5) ship as unmodified separate files with notice. GPL or unknown licences block or warn (10-licensing). Cross-site sandboxing is not needed in the export, because the user publishes their own code. The export keeps the iframe-per-layer structure only when layers composite with app-rendered layers; a single-sketch export can be flat.

---

## 9. Architecture: Universal Sketch Host

```
┌───────────── app origin (app.example) ───────────────────────────────────────┐
│ UI thread: viewport (Pixi), timeline, inspector, input capture               │
│ Graph worker: document, evaluation, frame cache, dependency cache (OPFS)     │
│        │ MessagePort per sketch instance (transferred at spawn)              │
└────────┼─────────────────────────────────────────────────────────────────────┘
         ▼   <iframe sandbox="allow-scripts" allow="" src="https://<rand>.s.<ucd>/host/v7/">
┌──── per-instance site <rand>.s.<ucd> (PSL-listed ⇒ own process in Chrome/Firefox) ──┐
│ host.js: protocol, heartbeat (real clock), watchdog, capture, virtual FS          │
│ prelude.js: TimeWarp, PRNG/crypto shims, DPR/size/matchMedia, event injector,      │
│             getContext/Worker/iframe hooks, GUI adapters, determinism probes       │
│ Context F: user sketch + libs on this main thread (DOM/SVG/CSS ok)                 │
│ Context W: classic worker(s) + OffscreenCanvas (canvas-only libs; hard kill)       │
└────────────────────────────────────────────────────────────────────────────────────┘
```

### 9.1 Protocol (MessagePort; all payloads structured-clone; bitmaps and typed arrays transferred)
App → host:
- `hello {hostVersion, contextKind:'F'|'W', caps}` 
- `load {deps:[{name, url, integrity, kind:'esm'|'classic', text}], importMap, files:[{path, blob}], source, sourceMap, loopGuard:boolean}`
- `init {seed, epochMs, fps, size:{w,h}, dpr, params, mode:'interactive'|'export', outputs:{select:'auto'|'all'|ids}, preserveDrawingBuffer?:boolean}`
- `step {frame, timeMs, params?, inputs?:{rasters, geometry, data}, events?:[SyntheticEvent], capture:boolean, deadlineMs, subframes?}`
- `resize {w, h, dpr}` · `event {SyntheticEvent}` (interactive mode) · `probe {kind:'determinism'|'globals'}` · `unload`

Host → app:
- `ready {libs, detectedParams, guiParams, canvases:[{id, type, w, h}], svgRoots}`
- `frame {frame, outputs:{pixels:[{id, bitmap}], vectors:[{id, svg|soa}], data}, hash?, timing:{stepMs, captureMs}, pendingLoads}`
- `params {schema}` (GUI adapter or explicit) · `log {level, args, frame}` · `error {kind:'exception'|'timeout'|'load', message, stack(mapped)}` · `heartbeat {realMs}` · `warn {kind:'nondeterministic-api', api}`

### 9.2 Lifecycle
`spawn (warm pool, fresh site)` → `hello` → `load` → `init` (sketch `setup` runs at virtual t=0 with seeded RNG) → `ready` → `step*` → (rewind ⇒ `unload` + spawn new + fast-forward) → `unload`. Hang ⇒ retire site, respawn, leaked-process counter. Code edit ⇒ new instance (hot reload preserves param values by key; 09 §A2.1).

### 9.3 Security
Separate registrable domain, listed on the PSL, with per-instance random subdomains. `sandbox="allow-scripts"` only (no `allow-same-origin`, popups, top-navigation, forms or modals), and `allow=""`. Camera and microphone are provided by the app as ImageBitmaps [coord: `getUserMedia` fails in this sandbox]. Strict CSP. Pinned and SRI-checked dependencies. No `SharedArrayBuffer` across the boundary. Shared projects ask before running (09 §A2). `allow="autoplay"` is granted only to layers that declare audio [coord: AudioContext stays suspended without it].

### 9.4 Browser table

| Capability | Chrome (158, measured unless noted) | Firefox | Safari |
|---|---|---|---|
| Cross-site iframe in its own process | Yes; per **site** (same-site sandbox frames share a process) [measured] | Yes, Fission since 95, per site [verified-doc] | **Not by default** (site isolation in progress) [verified-doc + inference] |
| Runaway sketch blocks app | No [measured] | Expected no [inference] | **Yes** [inference] ⇒ prefer W, require loop guard, lower step deadlines |
| Removing hung iframe frees CPU | **No**, until top-level reload; same-site respawn reuses the hung process [measured] | Unknown, must measure | N/A (whole tab is hung) |
| Worker `terminate()` kills runaway | Yes, 0 ms [measured] | Yes (spec) [verified-doc, HTML spec] | Yes (spec) |
| Real rAF in off-screen cross-origin iframe | Stopped (0 in 1.5 s) [measured] | Throttled [inference] | Unknown |
| `createImageBitmap` of WebGL in same task | Correct; blank after composite [measured] | Expected same (spec "drawing buffer" semantics) [inference] | Same [inference] |
| WebGPU canvas capture | Works [measured] | WebGPU availability varies by OS/version [inference, check matrix] | WebGPU shipped recently [inference, verify] |
| ImageBitmap transfer across the boundary, parent stays untainted | Yes [measured] | Expected yes [inference] | Expected yes [inference] |
| `foreignObject` SVG via `data:` URL untainted | Yes; `blob:` tainted [measured] | Unknown, must measure | Historically tainted [inference] ⇒ CLI fallback |
| Storage in opaque-origin sandbox | None (SecurityError ×4) [measured] | None (opaque origin) [inference] | None [inference] |
| Module worker from blob in sandbox | Fails [coord] | Unknown | Unknown |
| `devicePixelRatio`/`innerWidth` overridable | Yes; `matchMedia` not affected [measured] | Expected yes [inference] | Expected yes [inference] |
| Synthetic events reach library listeners | Yes (`isTrusted:false`) [measured] | Yes (DOM spec) [inference] | Yes [inference] |
| `mix-blend-mode`/mask on a cross-origin iframe | Composites with parent DOM [measured, visual] | Unknown | Unknown |

---

## 10. Risks and open items

| Risk | Severity | Mitigation |
|---|---|---|
| Hung main-thread sketch leaks a CPU-spinning process until tab reload (Chrome); whole app freezes (Safari) | **High** | Loop guard, step deadlines, W context whenever possible, site rotation, "reload sandboxes" banner, Safari-specific stricter policy. Measure Firefox |
| PSL listing and wildcard DNS/TLS for per-instance sites take time | Medium | Start the PSL request early; interim pool of separately registered domains |
| Process and memory cost of one iframe per layer (about 16–40 MB each, measured, noisy) | Medium | W hub for canvas-only libraries; cap live instances; suspend (unload) off-timeline layers and replay on demand |
| Stateful sketches make backward scrubbing cost O(frame) | Medium | Frame cache, checkpoint instances, opt-in `serialize/restore`, progress UI |
| Libraries that read time from un-virtualisable sources (AudioContext, `event.timeStamp`) or draw outside rAF | Medium | Probes, badges, `preserveDrawingBuffer` toggle, pre-analysed audio inputs |
| DOM/CSS raster fidelity and tainting differ by browser | Medium | Vector path for SVG; `data:` foreignObject in Chrome; headless CLI for export |
| WebGL context limits per process / GPU memory with many layers | Medium | [inference: Chromium caps active WebGL contexts per renderer, about 16; verify in source] Each per-site process has its own cap, but the GPU process is shared; release contexts on suspend |
| Shims break a library's feature detection (e.g. `Date` subclassing, frozen `performance`) | Low–Medium | Per-library compatibility tests (matrix track); prelude switches per sketch |

**Unverified and worth a next spike**: Firefox kill and reuse behaviour; Safari hang behaviour; import maps inside an opaque-origin sandbox; `foreignObject` tainting in Firefox and Safari; Chromium's active WebGL context cap; whether Chrome reclaims a leaked hung process when other frames of that site never return (observed more than 60 s).

## Sources
- Spike files and measurements: `C:/Users/VISHES~1/AppData/Local/Temp/claude/s/953330320536/spikes/E-host/`
- CCapture.js `src/TimeWarp.js` and `src/CCapture.js`: https://github.com/spite/ccapture.js (master, read 2026-12-08)
- timeweb README: https://github.com/tungs/timeweb
- Remotion: https://www.remotion.dev/docs/third-party · https://www.remotion.dev/docs/delay-render
- Firefox Fission: https://wiki.mozilla.org/Project_Fission
- WebKit site isolation: https://docs.webkit.org/Deep%20Dive/SiteIsolation.html · bugs.webkit.org 324904, 307121, 313458 (2026)
- p5 editor loop guard and Observable/CodePen usercontent domains: `research/09-export-and-code-runtime.md` §A1, `research/notes/E-code-runtime.md`
- Live-inputs findings: `notes-parity/P3-live-inputs.md` (coordinator)
