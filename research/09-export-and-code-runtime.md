# 09 — Export System and JavaScript Code Runtime

*Research date: 2026-12-08. Evidence: `research/notes/E-code-runtime.md` (sandboxing, QuickJS, SES, ShadowRealm, Figma, esbuild, Monaco vs CodeMirror, Tweakpane/Leva/lil-gui), `F-geometry-gpu-export.md` (WebCodecs, Mediabunny, ffmpeg.wasm, gifenc, jSquash, SVG/PDF), `D-animation.md` (Lottie, CCapture, Remotion), `B-rendering.md` (p5 editor sandbox, canvas-sketch export). **Design** = recommendation.*

---

# Part A — JavaScript runtime

## A1. Verified facts

| Option | Verified facts | Consequence |
|---|---|---|
| Same-origin Worker | Has `fetch` (sends the user's cookies), IndexedDB, WebSocket, BroadcastChannel (MDN worker API list) | **Not a sandbox** for shared code |
| Cross-site sandboxed iframe | Used by Observable (`observableusercontent.com`), CodePen (`cdpn.io`), CodeSandbox (`*.csb.app`), p5 editor (`PREVIEW_URL` origin + blob URLs + acorn loop guard `LOOP_TIMEOUT_MS = 100` in `jsPreprocess.js`) | Industry-standard boundary |
| QuickJS-wasm (`quickjs-emscripten` v0.32.0, MIT; quickjs-ng variants) | `setMemoryLimit`, `setMaxStackSize`, interrupt handler deadlines, sync + asyncify variants; no DevTools | Hard limits, slow (estimated 20–100× vs V8 on hot loops — *estimate, not measured*) |
| `github.com/evanw/quickjs` | **404 / repository not found** (checked 2026-12-08) | Use bellard/quickjs or quickjs-ng |
| SES/Endo (Apache-2.0, ses 2.4.0) | In compartments `Math.random()`, `Date.now()`, `new Date()` throw (`tame-math-object.js`, `tame-date-constructor.js`); no CPU/memory limits | Integrity + determinism layer, not a boundary |
| ShadowRealm | TC39 Stage 2.7 (2025-02-10), not shipped by default | Ignore for v1 |
| Figma (blog) | iframe → Duktape-wasm → Realms shim → (after disclosed shim vulnerability) C JS VM compiled to wasm; ~0.1 ms per postMessage round trip; 14 s to serialise a large doc | Language-level sandboxes have had escapes; avoid serialising the whole document |
| Hydra editor | `window.eval` of `?code=` URL param in the app origin (`src/stores/repl-v2.js`) | Anti-pattern |

## A2. Architecture — **Design**

```
┌──────── app origin ────────────────────────────────────────────┐
│ Main thread: UI, CodeMirror, inspector, viewport               │
│ Graph worker (trusted): doc replica, engine, caches,           │
│   built-in nodes, param resolution, esbuild-wasm compile worker │
└───────┬────────────────────────────────────────────────────────┘
        │ MessagePort (transferred), Transferable ArrayBuffers
┌───────▼──── separate registrable domain (e.g. *.<app>-usercontent.net) ──────┐
│ <iframe sandbox="allow-scripts"> strict CSP, no network except pinned CDNs  │
│  bootstrap: worker pool, heartbeat, watchdog                                 │
│  code worker N: prelude (seeded Math.random, frozen Date/performance.now,   │
│                 no timers, console capture, @app/api) → SES lockdown →      │
│                 user module via blob: import()                              │
│  (optional) QuickJS-wasm worker: "safe mode" / server thumbnails            │
└─────────────────────────────────────────────────────────────────────────────┘
```

> **Corrections from measured spikes (see `13-creative-coding-parity.md`):**
> - Inside the sandbox, a *module* worker from a `blob:` URL fails. Use a **classic worker that `import()`s the blob**.
> - The sandbox has **no storage** (IndexedDB, Cache API, OPFS, localStorage), so caches live in the app and code is sent in.
> - Each sketch should get its **own random subdomain** (on a Public-Suffix-listed usercontent domain), because removing a hung iframe doesn't stop it in Chrome.
> - Devices (mic, camera, MIDI) cannot be opened in the sandbox. They are captured in the app origin and only data is sent in.
> - Arbitrary libraries and real p5 run in the **Universal Sketch Host** (doc 13).

Trust tiers: built-in nodes run in the graph worker; **all user code (own or shared) runs in the sandbox** (one code path — avoids "works locally, breaks when shared"); shared projects ask "Run code from <author>?" on first open; server/headless or auto-play of untrusted projects uses QuickJS with hard limits.

### A2.1 Execution contract
```ts
// user module (TypeScript, compiled by esbuild-wasm)
import { defineNode, param, geo } from '@app/api';
export const params = {
  count:    param.int(2000, { min: 0, max: 100000 }),
  speed:    param.float(1, { min: 0, max: 10 }),
  spread:   param.float(4, { min: 0, max: 50 }),
  strength: param.float(0.5, { min: 0, max: 2 }),
};
export default defineNode({
  inputs: { emitter: 'geometry' }, outputs: { particles: 'geometry' },
  simulation: {                                  // stateful → engine places it in a simulation zone
    init({ inputs, params, ctx }) { return geo.particles.emitAlong(inputs.emitter, params.count, ctx.rng()); },
    step(state, { params, ctx }) {               // fixed dt, deterministic rng
      for (const p of state) { const f = geo.noise.curl2(p.x * 0.01, p.y * 0.01, ctx.time);
        p.vx += f[0] * params.strength; p.vy += f[1] * params.strength; p.x += p.vx * params.speed * ctx.dt; p.y += p.vy * params.speed * ctx.dt; }
      return state;
    },
  },
});
```
- **Params are resolved by the host per frame** (keyframes/expressions/links) before `evaluate`/`step`; user code only sees plain values → deterministic and cacheable.
- **Hot reload**: new source → new content hash → `load` in workers; params reconciled by key (same kind keeps value+animation; changed kind resets with a warning; removed keys stashed for undo); sim cache invalidated.
- **Timeouts**: watchdog per eval (e.g. 250 ms interactive, 5 s export) → `worker.terminate()` → respawn from warm pool → node shows `timeout`. Optional AST loop-guard transform (p5-editor style) as defence in depth.
- **Memory**: protocol-level output caps (max vertices/bytes); cross-site iframe crash isolation (Chromium OOPIF); QuickJS `setMemoryLimit` where hard caps are mandatory.
- **Data**: struct-of-arrays Transferable buffers; never arrays of objects; no `SharedArrayBuffer` across the trust boundary.
- **Debugging**: esbuild inline source maps + `//# sourceURL=nodes/<name>.ts` → DevTools breakpoints work in sandbox workers; errors mapped back to the node's editor line; console capture with rate limits.
- **Dependencies**: bare imports rewritten to pinned CDN URLs (esm.sh/jsDelivr) with SRI hashes stored in `Project.dependencies`; CSP allow-lists only those CDNs; SES compatibility of popular libs to be tested (spike).

Message protocol (verbatim proposal): see `research/notes/E-code-runtime.md` §8.1 (`hello/load/eval/cancel/unload` ↔ `ready/loaded/result/error/log/heartbeat`).

### A2.2 Code editor & parameter UI — **Design**
- **CodeMirror 6 + `@valtown/codemirror-ts`** (TS language service in a shared worker, our `@app/api` `.d.ts` in the VFS). Monaco only if a desktop-only, single big IDE pane is preferred (heavier, mobile-unfriendly, breaking namespace move to `monaco.typescript` in 0.55). Note: CodeMirror's canonical repo moved to code.haverbeke.berlin (npm unaffected).
- Inspector UI generated from the **code-declared param schema**; Tweakpane 4 (MIT, vanilla, plugin API) as a v1 renderer for quick panels; app-native inspector components for keyframe buttons, driver badges and undo integration. Leva is React-only and slow-moving — avoid as a foundation.

### A2.3 Shaders
- **ISF-compatible GLSL nodes** (JSON header: `INPUTS`, `PASSES`, `PERSISTENT` buffers; uniforms `TIME`, `RENDERSIZE`, `FRAMEINDEX`), with ShaderToy aliases (`iTime`, `iResolution`, `mainImage`). `TIME` = document time, never wall clock.
- Shaders are text compiled by the GPU driver, not JS — they don't need the JS sandbox, but they need **GPU robustness**: compile in a try/catch with error mapping, timeouts via frame budget, and a per-node kill switch (GPU hangs can lose the context; restore with `webglcontextlost` handling).
- Optional later: JS-authored shaders (study p5.strands: acorn → IR → GLSL/WGSL; LGPL → ideas only) or TypeGPU on the WebGPU path.

---

# Part B — Export system

## B1. Two export concepts

| | **Visual export** | **Source export** |
|---|---|---|
| Output | Pixels / vectors / animation data | Code + data that recreate the artwork |
| Formats | PNG, JPEG, WebP, AVIF, GIF, MP4, WebM, image sequence, SVG, PDF, Lottie, dotLottie | Standalone JS project (Vite or zero-build ESM) |
| Preserves | Appearance (and, for SVG/Lottie, some editability) | Algorithms, params, animation, seeds |
| Engine | Renderer offscreen / serialisers | Exporter + `@app/runtime` package |

## B2. Capability model — **Design**
Every node type and scene feature declares exportability (07 doc `NodeDef.exportability`). Before export the **Export Planner** walks the evaluated document and produces a report:

```ts
type ExportDecision = 'native' | 'outline' | 'bake-keyframes' | 'rasterize' | 'drop';
interface ExportIssue { entity: Id; feature: string; decision: ExportDecision; reason: string; fixHint?: string }
interface ExportPlan { format: ExportFormat; issues: ExportIssue[]; estSizeBytes?: number; estTimeSec?: number }
```
The user sees a checklist ("12 features native, 3 baked to keyframes (expression on layer X), 1 rasterised (Halftone shader)") and can change per-item decisions. Nothing is silently dropped.

## B3. Format matrix

| Feature | SVG | PDF | Lottie (spec 1.0) | dotLottie/ThorVG ext. | PNG/JPEG/WebP | GIF | MP4/WebM | JS source |
|---|---|---|---|---|---|---|---|---|
| Paths, fills, strokes, linear/radial gradients | native | native | native | native | ✓ | ✓ | ✓ | ✓ |
| Conic/mesh gradients | rasterize | rasterize | rasterize | rasterize | ✓ | ✓ | ✓ | ✓ |
| Dashes, variable-width strokes | native dash / outline profiles | outline | native dash / outline | same | ✓ | ✓ | ✓ | ✓ |
| Text | outline (default) or embedded font (fsType-gated) | embed/outline | outline (text not in spec) | text layer possible | ✓ | ✓ | ✓ | font asset bundled (licence-gated) |
| Masks, clipping | native | native | masks / mattes | ✓ | ✓ | ✓ | ✓ | ✓ |
| Blend modes | CSS mix-blend-mode (tool support varies) | partial | constants (renderer support varies) | ✓ | ✓ | ✓ | ✓ | ✓ |
| Keyframe animation | ✗ (static) or SMIL/CSS (not planned) | ✗ | native (per-segment easing 1:1) | ✓ | n/a | ✓ | ✓ | ✓ |
| Expressions | ✗ | ✗ | **bake to keyframes** | bake | ✓ | ✓ | ✓ | code |
| Procedural graph output | current frame as vectors | same | **bake per-frame shape keys** or image layer | same | ✓ | ✓ | ✓ | ✓ (if all nodes portable) |
| Particles/sims | current frame | same | bake (heavy) / raster | same | ✓ | ✓ | ✓ | ✓ (deterministic re-sim) |
| Shader effects | rasterize to `<image>` | rasterize | raster image layer | raster | ✓ | ✓ | ✓ | ✓ (GLSL shipped) |
| Noise effects | rasterize (feTurbulence ≠ our simplex) | rasterize | raster | raster | ✓ | ✓ | ✓ | ✓ |
| Pixel sort / error-diffusion dither | rasterize | rasterize | raster | raster | ✓ | ✓ (also dither for palette) | ✓ | ✓ |
| Audio | ✗ | ✗ | ✗ | ✗ | n/a | ✗ | ✓ (Opus/AAC where supported) | ✓ |
| Editability preserved | high (vectors) | medium | medium (AE/Lottie editors) | medium | none | none | none | **full algorithmic** |

## B4. Visual export pipelines — **Design**

**Raster stills** — offscreen render of the same Pixi pipeline at target size (tiling for very large prints) → `OffscreenCanvas.convertToBlob` (PNG/JPEG/WebP) with **jSquash** fallback (WebP/AVIF encode consistency, Apache-2.0). Optional CanvasKit high-fidelity path (lazy, ~3 MB gz) for print vectors.

**Video** — deterministic loop (canvas-sketch `record()` pattern, Motion Canvas `Renderer.run`):
```
for f in range: evaluateFrame(doc, f, strict=true) → render offscreen → new VideoFrame(canvas,{timestamp:f*1e6/fps})
  → WebCodecs VideoEncoder (probe isConfigSupported: avc → vp9 → av1) → Mediabunny muxer (MP4/WebM)
  back-pressure via encodeQueueSize; optional sub-frame accumulation for motion blur
```
- **Mediabunny** (MPL-2.0, v1.66.5, active; supersedes deprecated mp4-muxer/webm-muxer). Audio: Opus in WebM; AAC not encodable in Firefox / desktop Linux (MDN).
- **Avoid stock ffmpeg.wasm** core (GPL-2.0-or-later via x264/x265, ~31 MB, repo idle since 2025-09). Never MediaRecorder (real-time, non-deterministic — My Motion Studio counter-example).
- Fallback (no WebCodecs): PNG sequence zip, or headless/CLI render.

**GIF** — gifenc (MIT) + our own dithering (Floyd–Steinberg/ordered) + global-palette option.

**Image sequence** — PNG/WebP frames streamed into a zip (or File System Access API directory handle).

**SVG** — our own serialiser over the evaluated document (Paper `svgExport.ts` as study reference): groups, transforms, paths with fill-rule, gradients, clip/mask, opacity, blend; text as outlines by default; rasterised `<image>` islands for non-vector features. Golden-tested via resvg-wasm (MPL-2.0, unmodified use).

**PDF** — browser: jsPDF (maintained, MIT) with our paths + fsType-gated font embedding; CLI: skia-canvas PDF.

**Lottie/dotLottie** — our own serialiser: shapes, transforms, parenting, trim paths, masks/mattes, precomps, keyframes with `i/o` easing (1:1 with our model); expressions and procedural output baked to keyframes (per-frame shape keys, optionally curve-fitted); raster islands as image assets; **lint panel** (Glaxnimate `validation.cpp` concept); validate by rendering with ThorVG (`@thorvg/webcanvas`, MIT) / dotlottie-web and diffing against our render.

**Headless/CLI** — Playwright running the same app bundle (exact parity); Node + skia-canvas + `@mediabunny/server` for a fast vector-only path.

## B5. Source export — **Design**

Goal: a standalone project that reproduces the artwork for all **portable** features.

```
my-artwork/
  package.json           # deps: @app/runtime (MIT, published by us), pixi.js, pinned user deps
  index.html
  src/main.ts            # boots runtime, loads project.json, plays or renders frames
  src/nodes/*.ts         # user JS nodes (verbatim, with params)
  src/shaders/*.fs       # ISF shaders
  project.json           # document subset: compositions, graphs, tracks, params, seeds
  assets/                # images, fonts (licence-checked), bakes
  README.md, LICENSES.md # attribution for every bundled dependency/font
```
- `@app/runtime` = the **same** engine/evaluator/renderer/curves/sim code used by the app (one codebase, published as a package) + built-in node library + `@app/api`. This guarantees parity; it is the reason built-ins must be written against the public API.
- Two flavours: **"player"** (data-driven: runtime + project.json) — exact, lowest effort; **"readable"** (code-gen: graph compiled to straight-line TS calling node functions, keyframes as data tables) — more educational, best-effort, later phase.
- Non-portable items (e.g., plugin nodes without redistribution rights, licence-restricted fonts) are listed in the export report; fallbacks: baked asset, outline geometry, or stub.
- Determinism: seeds, fixed-step sims and pinned dependency versions are included; trig differences across engines noted (optional fdlibm).
- **Licence implication**: the runtime package must be under a permissive licence the user can redistribute (decide in Phase 0) and must not include copyleft dependencies (no p5, Hydra, GPL ffmpeg).

## B6. Unsupported features and fallbacks

| Situation | Fallback options offered |
|---|---|
| Shader / raster effect in SVG, PDF, Lottie | Rasterise layer at N× resolution; drop effect; keep vector without effect |
| Expression / JS driver in Lottie | Bake to per-frame keys; curve-fit to reduce keys |
| Simulation / particles in Lottie | Bake shape keys (size warning), image sequence layer, or exclude |
| Text in Lottie/SVG | Outline (default); embed font only if fsType permits |
| Mesh/conic gradient in SVG/Lottie | Rasterise gradient fill as image pattern |
| Audio in GIF/Lottie | Dropped with notice |
| Non-redistributable font in source export | Substitute + warning, or outline text as path data |
| Missing WebCodecs | PNG sequence or CLI render |
