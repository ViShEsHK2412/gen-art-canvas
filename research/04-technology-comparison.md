# 04 — Technology Comparison and Recommendations

*Research date: 2026-12-08. Facts are drawn from `research/notes/A–H` (source clones, LICENSE files, npm registry, official docs). "Verdict" lines are recommendations for **this** application.*

Legend: **Reuse** = depend on it · **Adapt** = depend on a subset / wrap heavily · **Study** = read for ideas, don't depend · **Avoid**.

---

## 1. Rendering: PixiJS vs Canvas 2D vs SVG vs custom WebGL/WebGPU (+ CanvasKit, ThorVG, Vello)

| | **PixiJS v8.23** | **Canvas 2D** | **SVG DOM** | **Custom WebGL2/WebGPU** | **CanvasKit 0.42** | **ThorVG webcanvas 1.1.4** | **Vello** |
|---|---|---|---|---|---|---|---|
| Licence | MIT | platform | platform | own | BSD-3 | MIT | Apache-2.0/MIT |
| Maturity / maintenance | very active (monthly releases) | — | — | — | active, Google | very active | very active, **no JS package** |
| Vector quality | good with caveats: zoom-independent flattening (`scale = 1 // TODO`), earcut fills, no core dashes, MSAA/HHAA | excellent | excellent | whatever we build | excellent (Skia) | good | excellent (research-grade) |
| Large counts / particles | excellent (cached instruction sets, batching, ParticleContainer) | poor | very poor | excellent | medium | medium | excellent |
| Shaders/filters | GLSL + WGSL filters | none (CSS filters) | SVG filters | full | SkSL | limited | — |
| Blend modes | native subset; advanced via back-buffer filter pass | all 16 native | CSS | DIY | all | yes | yes |
| Text | raster / MSDF / HTML | fillText | native | DIY | SkParagraph | sfnt module | glifo |
| Hit testing | tree walk + analytic, no index | isPointInPath | DOM | DIY | Path.contains | — | — |
| Size | ~282 KB gz | 0 | 0 | own | ~3 MB gz (wasm 7.3 MB) | ~376 KB gz | n/a |
| Integration cost | medium (fill vector gaps) | low but too slow | low but too slow | **very high** | high (separate GPU context) | low (for Lottie/SVG raster) | very high (own wasm binding) |
| **Verdict** | **Reuse** as GPU compositor/display | Study (fallback via Pixi's CanvasRenderer) | Avoid as renderer (export format only) | Avoid for v1 (revisit for vector AA shader) | Optional lazy export path | **Reuse** for Lottie validation | Study / watch |

**Recommendation:** PixiJS v8 for display, effects, particles and raster export, fed by our own geometry kernel. Address four gaps ourselves: zoom-bucket re-tessellation, fill rules and dashes in the kernel, analytic AA, scene-level SVG exporter. Keep the evaluator renderer-agnostic so a future custom WebGPU vector renderer (or Vello wasm) can replace Pixi's Graphics path.

---

## 2. Vector geometry: Paper.js vs Fabric.js vs custom vs others

| | **Paper.js 1.0.0-rc.1** | **Fabric.js 7.x** | **Custom** | **Clipper2 (ts/wasm)** | **CanvasKit PathOps** | **kurbo/lyon (Rust)** |
|---|---|---|---|---|---|---|
| Licence | MIT | MIT | own | BSL-1.0 | BSD-3 | MIT/Apache |
| Status | TS rewrite; 0.13→0.17 Oct–Nov 2026, rc 2026-12-04; **bus factor 1** | active (7.5 beta) | — | upstream moved to PolyClipping (C++ only); clipper2-ts 3.0.0 (2026-12-02) | active | very active |
| Curves preserved | **yes** (Bézier in/out) | n/a | — | no (polygons) | yes | yes |
| Booleans | new planar-graph engine (`src/boolean/graph.ts`) | none | very hard | industry-robust (polygons) | robust | lyon offset only |
| Offset / outline / dashes / profiles | yes (`paper/offset`, `StrokeProfile`) | no | hard | polygon offset | stroke() | stroke.rs, offset.rs |
| Headless/worker | yes for item-free entries | Canvas2D object model | — | yes | yes (heavy) | needs wasm binding |
| Object model fit | Items = second scene graph (avoid); `paper/hosted` hook (new) | object-per-shape Canvas2D (avoid) | ideal | — | — | — |
| **Verdict** | **Adapt**: item-free kernel behind an adapter, pinned, fuzz-tested | **Study** (`controls/Control.ts`, `ClassRegistry`) | **Build** the path *model*, not the algorithms | **Reuse** for graph polygon ops | Optional robust fallback | **Study** as algorithm reference |

**Contender found late: storytold `craft-pathops` + `craft-geom`** (Rust, MIT OR Apache-2.0). It does curve-preserving booleans on `linesweeper` and kurbo, and depends only on kurbo, linesweeper, thiserror and serde, which makes it a WASM candidate (the build is unverified). Its code is AI-generated and has provenance questions ⚖️. It gets a Phase 0 bake-off against Paper.js; the winner becomes the primary kernel and the other the fallback.

**Recommendation:** our own `PathData` model; Paper.js item-free functions for curve booleans/offset/outline/smoothing/hit-testing; Clipper2 for high-volume polygon work; d3-delaunay/delaunator, earcut, flatbush/rbush/kdbush, simplex-noise + vendored seeded PRNG. **Risk mitigation:** keep Paper behind `GeometryKernel` interface; maintain a fuzz/golden corpus; CanvasKit PathOps as an oracle in tests.

---

## 3. Node graph UI: Rete.js vs React Flow vs LiteGraph vs BaklavaJS vs custom

| | **@xyflow/react 13** | **Rete.js v2** | **LiteGraph (jagenjo)** | **Comfy litegraph** | **BaklavaJS v2** | **Custom canvas UI** |
|---|---|---|---|---|---|---|
| Licence | MIT | MIT | MIT | subdir MIT inside **GPL-3.0** repo | MIT | own |
| Status | very active (2026-12-07) | slow (core 2.0.6, 2025-06) | dormant (2024-01) | very active, archived standalone fork | active | — |
| Rendering | DOM/SVG (real widgets) | DOM via React/Vue/Angular/Lit plugins | single canvas | canvas (+ Vue nodes mode) | Vue DOM | canvas/WebGL |
| Scale | needs culling past ~2–5k nodes (unmeasured) | O(n) array store | thousands | thousands | moderate | best |
| Nested graphs | visual sub-flows only; drill-in = DIY | scopes plugin = visual | Subgraph node | **first-class subgraph defs** | GraphTemplate | DIY |
| Execution engine included | none (correct) | naive engine (manual reset, no cycle guard) | tick-everything | backend executes | no caching | — |
| **Verdict** | **Reuse** (controlled mode) | Study / fallback for non-React | Avoid | Study (subgraph/promoted widgets) | Study (types, templates, conversions) | Fallback if >5k visible nodes required |

**Recommendation:** @xyflow/react as a pure view over our document; custom execution engine (07). Profile in Phase 3.

## 3b. Graph execution engine: custom vs existing
| Option | Verdict |
|---|---|
| Rete engine | Avoid (manual invalidation, O(E) scans, no cycle guard) |
| Baklava DependencyEngine | Avoid (no caching) |
| LiteGraph runStep | Avoid (runs every node every step) |
| Observable runtime (ISC) | Study semantics (could host expression cells, but lacks typed ports/multi-outputs) |
| alien-signals (MIT) | Reuse for **UI** reactivity; not as evaluator |
| **Custom (TiXL + ComfyUI + Observable + Blender ideas)** | **Build** — core IP, ~1.5–3k LOC core |

---

## 4. Animation: GSAP vs Theatre.js vs Motion Canvas vs custom

| | **GSAP 3.15** | **Theatre.js 0.7.2** | **Motion Canvas 3.17** | **Revideo 0.11** | **anime.js v5 / Motion** | **Custom** |
|---|---|---|---|---|---|---|
| Licence | **Standard 'no charge' licence — prohibits visual no-code animation tools competing with Webflow** | core Apache-2.0; **studio AGPL-3.0** | MIT (ffmpeg pkg GPLv3) | MIT | MIT | own |
| Status | active | **public repo dormant since 2024-04** (1.0 private) | dormant since 2025-02 | active | active | — |
| Data model | imperative tweens on live objects | path-bound keyframe tracks (good) | code (generators) | code | tweens | document-native |
| Expressions / sims | no | no | code | code | no | yes |
| Deterministic export | possible (`totalTime`) | manual rafDriver | yes (replay) | yes (headless) | possible | yes by design |
| **Verdict** | **Avoid** (licence + no document model) | **Study** UI (dope sheet, curve popover); Apache-2.0 interpolation snippets usable with attribution | Study (determinism, seeded RNG, replay) | Study (headless render) | Borrow easing/spring maths (MIT) | **Build** |

**Recommendation:** custom track/curve/expression/simulation engine inside the document (08 Part B). Timeline UI built in-house; `@xzdarcy/react-timeline-editor` (MIT) only for clip lanes if useful.

---

## 5. Code editor: Monaco vs CodeMirror 6

| | **Monaco 0.58** | **CodeMirror 6** |
|---|---|---|
| Licence | MIT | MIT |
| Status | very active; breaking changes 0.55 (`monaco.typescript` namespace), 0.56 (ESM entries) | active; canonical repo moved to code.haverbeke.berlin (npm unchanged); single lead maintainer |
| Size | heavy (Replit measured ~5 MB parsed+gz incl. related libs) | modular, ~100–300 kB gz typical (+ TS worker either way) |
| TS IntelliSense | built-in TS worker, `addExtraLib` | `@valtown/codemirror-ts` (TS in worker), or LSP client |
| Many small editors (inline in nodes) | heavy per instance | cheap, idiomatic |
| Mobile/touch | not supported | first-class |
| Vite integration | worker wiring + CSS; recent breaking import changes | plain ESM |
| **Verdict** | Choose only for a single desktop IDE pane with VS Code parity | **Reuse** (recommended) |

---

## 6. JavaScript runtime: Workers/sandboxed browser execution vs embedded runtimes

| | Same-origin Worker | **Cross-site sandboxed iframe + workers** | **QuickJS-wasm** | SES Compartment | ShadowRealm |
|---|---|---|---|---|---|
| Isolation | weak (cookies via fetch, IndexedDB) | strong (separate site, CSP, OOPIF on Chromium/Firefox) | strongest (capability-only) | integrity only (same thread) | not a boundary; Stage 2.7 |
| Kill runaway | terminate | terminate | interrupt handler (exact) | no | no |
| Memory cap | no | process-level | yes | no | no |
| Speed | JIT | JIT | interpreter (est. 20–100× slower hot loops) | JIT | JIT |
| Debugging | DevTools | DevTools (frame/worker) | console only | DevTools | DevTools |
| **Verdict** | Avoid for user code | **Reuse pattern (primary)** | Reuse for safe-mode/headless tier | Reuse inside workers (determinism + integrity) | Ignore |

Bundling: **esbuild-wasm** (MIT) in a compile worker; npm via pinned CDN URLs + SRI. Param UI: own inspector from param schema; Tweakpane 4 (MIT) for quick panels; Leva avoid (React-only, slow cadence).

---

## 7. Document model: scene graph vs document tree vs graph-based vs hybrid

| | Scene graph (renderer-owned) | Document tree (Penpot) | Graph-based (Graphite/PixiEditor) | ECS | **Hybrid** |
|---|---|---|---|---|---|
| Layer-panel fidelity | n/a | exact | lossy projection (`load_structure` heuristics) | poor | exact |
| Procedural power | none | none | full | partial | full (graphs referenced by layers; compiled DAG) |
| Undo/collab | hard | proven (inverse change lists, revn) | proven but complex (CRDT deltas) | hard | proven pattern (Penpot ops + Graphite delta ideas) |
| Complexity | — | low | very high | medium | medium |
| **Verdict** | Derived only | Base structure | Use as *compiled* form only | Internal for particles only | **Recommended** |

---

## 8. Frontend framework (challenging the React + TS + Vite hypothesis)

| Option | For | Against | Verdict |
|---|---|---|---|
| **React 19 + TS + Vite** | xyflow/react is the most mature binding; huge ecosystem (timeline, docking, a11y); hiring | Re-render discipline needed for big panels; canvas must be outside React's render loop | **Keep** — with signals/zustand slices and canvas outside React |
| Svelte 5 + @xyflow/svelte | Fine-grained reactivity, less overhead (Graphite uses Svelte 5) | Smaller ecosystem; xyflow Svelte binding slightly behind | Viable alternative |
| SolidJS | Best fine-grained perf | No xyflow binding; small ecosystem | Avoid |
| Vue 3 + @xyflow/vue / Baklava | Good | Less creative-tool precedent | Viable |

The engine, document model, renderer adapters and runtime are framework-free TS packages; only the shell depends on React — this keeps the decision reversible.

---

## 9. Challenging the original stack hypothesis

| Hypothesis item | Finding | Change |
|---|---|---|
| PixiJS for graphics | Good compositor, weak precise vectors | Keep, but **own the vector kernel/tessellation**; Pixi is display only |
| Paper.js or alternative for geometry | Paper 1.0 is now TS, worker-safe, has booleans/offset — but Items duplicate the scene graph | Use **only item-free functions**; never Paper Items/Project |
| PixiJS + Paper coexisting | Feasible only as kernel+display; using both object models = two competing scene graphs | Adapter boundary: `PathData` ↔ Paper `PathValues` ↔ Pixi `GraphicsPath` |
| Rete.js or another graph UI | Rete slow-moving with naive engine | **@xyflow/react** |
| Custom graph execution | Confirmed necessary | Keep |
| Monaco or CodeMirror | CodeMirror lighter, better for many inline editors | **CodeMirror 6** |
| Isolated JS / workers | Workers alone are not a sandbox | **Cross-site iframe + workers + SES**, QuickJS tier |
| Custom timeline + **GSAP for execution** | GSAP licence forbids this product category; no document model | **Drop GSAP entirely** |
| Theatre.js as editor reference | Studio AGPL, repo dormant | Study UX only |
| Lottie export | Spec 1.0 lacks text/effects/expressions | Own serialiser + bake + lint; ThorVG validation |
| Video export (implicit ffmpeg) | ffmpeg.wasm core GPL & 31 MB | **WebCodecs + Mediabunny** |
| WebGPU where appropriate | Not universal (Firefox Linux, Chrome Linux partial) | WebGL2 baseline, WebGPU optional per node |
| p5.js-style coding | LGPL, immediate mode | Own `@app/api`; optional p5-compat nodes in sandbox only |

**Unnecessary dependencies removed:** GSAP, Theatre.js runtime, Rete engine, Fabric/Konva, ffmpeg.wasm, regl, glsl-canvas, pmndrs/postprocessing, Leva, Matter.js (prefer Rapier/planck when physics is needed).
