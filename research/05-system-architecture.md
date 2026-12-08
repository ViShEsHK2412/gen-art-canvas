# 05 — System Architecture

*Research date: 2026-12-08. This is the proposed architecture (recommendation), derived from the evidence in `research/notes/*` and the detailed designs in documents 06–09.*

---

## 1. Architectural principles

1. **One document, many projections.** Layer panel, canvas, node editor, code editor, timeline and inspector are views of one registry; all edits are ops.
2. **Engine is UI-agnostic and runs off the main thread.** The same engine package powers the editor, the export pipeline, the CLI and the exported JS runtime.
3. **Evaluation is a pure function of (document, time)** except explicitly cached simulations.
4. **Untrusted code never runs in the app origin.**
5. **Renderers are replaceable consumers** of evaluated data; vector formats are serialisers, not renderers.
6. **Built-ins use the public API** (dogfooding guarantees code-first users have the same power).

## 2. Component diagram

```mermaid
flowchart TB
  subgraph Shell["1 · Application shell (main thread, React + TS + Vite)"]
    UI_CANVAS["Viewport & tools\n(traditional editor)"]
    UI_LAYERS["Layer panel"]
    UI_INSPECT["Inspector\n(param schema → widgets, driver badges)"]
    UI_GRAPH["Node editor\n(@xyflow/react, controlled)"]
    UI_CODE["Code editor\n(CodeMirror 6 + TS worker)"]
    UI_TIME["Timeline\n(dope sheet, graph editor, clips)"]
    UI_EXPORT["Export dialog + report"]
  end

  subgraph Core["2 · Document model (shared TS package)"]
    STORE["Registry store\n(immutable, structural sharing)"]
    OPS["Op/transaction layer\n(inverse ops, merge keys)"]
    HIST["History (undo/redo)"]
    SCHEMA["Schemas + migrations"]
  end

  subgraph Worker["Graph worker (trusted)"]
    REPLICA["Document replica\n(fed by op stream)"]
    ENGINE["5 · Graph execution engine\n(push-dirty / pull-eval, caches)"]
    ANIM["9 · Animation engine\n(tracks, curves, expressions tier 1, sim caches)"]
    GEO["8 · Geometry engine\n(Paper.js values/boolean/offset,\nClipper2, d3-delaunay, earcut, HarfBuzz text)"]
    BUILTIN["Built-in node library\n(written on public API)"]
    COMPILE["esbuild-wasm compile worker"]
  end

  subgraph Sandbox["6 · JavaScript runtime (separate site iframe)"]
    POOL["Code worker pool\n(prelude, SES lockdown, @app/api)"]
    QJS["QuickJS-wasm (safe mode / headless)"]
  end

  subgraph Render["7 · Rendering engine"]
    RECON["Reconciler\n(evaluated doc → Pixi scene)"]
    PIXI["PixiJS v8 (WebGL2 default, WebGPU opt-in)"]
    FX["Effect passes (ISF-style GLSL)"]
    OVER["Overlay layer (handles, guides)"]
    HIT["Hit-test index (rbush + exact curve tests)"]
  end

  subgraph Services["Services"]
    ASSETS["10 · Asset manager\n(content-addressed: images, fonts, audio, bakes)"]
    PLUGINS["11 · Plugin system\n(node packs, tools, exporters, panels)"]
    EXPORT["12 · Export system\n(planner, serialisers, encoders)"]
    PERSIST["13 · Persistence\n(OPFS/IndexedDB autosave, .gac zip, file system access)"]
  end

  UI_CANVAS & UI_LAYERS & UI_INSPECT & UI_GRAPH & UI_CODE & UI_TIME -->|ops| OPS
  OPS --> STORE --> HIST
  STORE -->|signals| UI_LAYERS & UI_INSPECT & UI_GRAPH & UI_TIME
  OPS -->|op stream| REPLICA
  REPLICA --> ENGINE
  ANIM --> ENGINE
  ENGINE --> GEO
  ENGINE --> BUILTIN
  ENGINE <-->|MessagePort, transferables| POOL
  UI_CODE -->|source| COMPILE --> POOL
  ENGINE -->|render plan + buffers| RECON --> PIXI --> FX
  PIXI --> UI_CANVAS
  OVER --> UI_CANVAS
  ENGINE -->|bounds, element ids| HIT --> UI_CANVAS
  ENGINE -->|statuses, previews, logs| UI_GRAPH
  ASSETS --- STORE
  ASSETS --- ENGINE
  PLUGINS --> BUILTIN & UI_CANVAS & EXPORT
  UI_EXPORT --> EXPORT
  EXPORT -->|strict frame eval| ENGINE
  EXPORT -->|offscreen render| PIXI
  STORE --> PERSIST
  STORE --> EXPORT
```

### 2.1 Additions from creative-coding parity research (doc 13)
- **Universal Sketch Host:** sandbox workers for canvas and GPU libraries, plus per-sketch iframes on their own subdomains for libraries that need a DOM. It applies time/random/input virtualisation and streams ImageBitmaps into one Pixi texture per sketch layer.
- **Live Input service:** runs in the app origin. It captures pointer, keyboard, mic, camera, MIDI and ML tracking, analyses them in app workers, sends data-only `InputFrame`s to sketches, and records performances as tracks.
- **GPU crash-guard:** shared across contexts; it disables a shader by hash after a context loss.

## 3. Component responsibilities

| # | Component | Responsibilities | Key decisions / dependencies |
|---|---|---|---|
| 1 | **Application shell** | Panels/docking, commands & shortcuts, tool state, selection, menus, preferences | React 19 + TS + Vite (see 04 for justification); state via signals/zustand slices; virtualised lists for layers/timeline |
| 2 | **Document model** | Registry, ops, transactions, undo/redo, validation, migrations, copy/paste closure, id remapping | Custom (06); Immer or persistent maps; zod/valibot schemas |
| 3 | **Traditional editor** | Selection, transform handles, pen/Bézier, direct selection, shape tools, text tool, snapping, guides, artboards, booleans UI | Custom; Fabric `controls/Control.ts` as handle-design reference; geometry from kernel |
| 4 | **Node editor** | Graph view/editing, group navigation, port widgets, previews, statuses, search palette | @xyflow/react controlled; derived from `GraphDef` |
| 5 | **Graph engine** | Compile tree+graphs → DAG, versions, invalidation, scheduling, caches, async, errors, zones | Custom (07) — TiXL/ComfyUI/Observable/Blender ideas |
| 6 | **JavaScript runtime** | Compile (esbuild-wasm), load, execute user modules safely, param schema extraction, logs, source maps, timeouts | Cross-site sandboxed iframe + worker pool + SES; QuickJS for hard limits (09) |
| 7 | **Rendering engine** | Evaluated doc → GPU scene; tessellation buckets; effects; masks/blends; overlays; offscreen render; hit-test index | PixiJS v8 + own kernel adapters (08) |
| 8 | **Geometry engine** | Path model, booleans, offsets/outlines, flattening, tessellation prep, text shaping & glyph outlines, Voronoi/Delaunay, noise, sampling, spatial indices | Paper.js 1.x item-free (pinned) + Clipper2 + d3-delaunay + earcut + harfbuzzjs + flatbush/rbush |
| 9 | **Animation engine** | Tracks, keyframe interpolation, extrapolation, curve modifiers, expressions (tier 1), clip/time remap, sim caches, playback clock | Custom (08 Part B) |
| 10 | **Asset manager** | Import, hash, dedupe, font parsing (axes, fsType, licence), image decode, audio analysis, lazy loading | Custom; OPFS/IndexedDB blob store |
| 11 | **Plugin system** | Node packs, tools, exporters, panels; manifest, permissions, versioning | Custom (§6) |
| 12 | **Export system** | Planner/report, raster & video pipelines, SVG/PDF/Lottie serialisers, source exporter | Mediabunny + WebCodecs, gifenc, jSquash, ThorVG/resvg in tests (09) |
| 13 | **Persistence** | Autosave op log, snapshots, `.gac` zip read/write, file system access, recovery | OPFS + IndexedDB; File System Access API where available |

## 4. Data flows

### 4.1 Traditional edit (move an anchor point)
```mermaid
sequenceDiagram
  participant Tool as Direct Selection tool
  participant Ops as Op layer
  participant Store as Registry
  participant GW as Graph worker
  participant R as Renderer
  Tool->>Ops: applyTemporarily(patchPath) on pointermove
  Ops->>Store: provisional state (not in history)
  Store-->>GW: provisional op
  GW->>GW: bump version(vector node) → dependents (sceneRef users!) dirty
  GW->>R: updated geometry for changed ids
  Tool->>Ops: commit on pointerup → Transaction{patchPath + inverse}
  Ops->>Store: commit; History.push
```

### 4.2 Graph edit (connect text outline to particle emitter)
UI drag edge → `add Edge` op → cycle check → GW topology recompute → emitter instance dirty → sim zone cache invalidated from startFrame → pull → sandbox eval (JS behaviour) → buffers → renderer → statuses back to node editor.

### 4.3 Timeline scrub
Clock sets `t` → GW `timeVersion++` → only time-dependent instances invalidated → tracks evaluated → expressions → graph pull → sim zone reads cache / steps from checkpoint → render plan → frame.

### 4.4 Code change
Keystroke (debounced) → esbuild-wasm transform (compile errors → diagnostics) → new content hash → `load` in sandbox → manifest (params/ports) → doc op updates node ports/params (reconciled by key) → dependents dirty → re-eval.

### 4.5 Export
Planner builds report → user confirms → for each frame `evaluateFrame(strict)` → offscreen render → encoder/muxer, or serialiser walks evaluated document → file(s) + report.

## 5. Threading & process model

| Context | Runs | Must never |
|---|---|---|
| Main thread | UI, input, overlay drawing, Pixi presentation (or presentation of an OffscreenCanvas) | evaluate graphs, run user code, encode video |
| Graph worker | engine, animation, geometry kernel, built-ins, compile | touch DOM |
| Sandbox iframe workers (separate site) | user JS | access app origin, network beyond pinned CDNs |
| Render worker (optional, Phase 10) | Pixi on OffscreenCanvas | — |
| Export worker | encoders (WebCodecs is available in workers) | — |

Trusted threads may use SharedArrayBuffer later if cross-origin isolation is enabled; the sandbox boundary always uses Transferables.

## 6. Plugin architecture & versioning — **Design**

```ts
interface PluginManifest {
  id: string;                       // reverse-dns, e.g. "com.example.halftone-pack"
  version: string;                  // semver
  apiVersion: string;               // semver range of @app/api it targets, e.g. "^1.2"
  kind: ('nodes' | 'tool' | 'exporter' | 'panel' | 'importer')[];
  nodes?: { type: string; module: string; version: number }[];   // node type versions for migrations
  permissions?: ('network:<origin>' | 'clipboard' | 'fs:export')[];
  license: string;                  // SPDX; checked by source exporter for redistribution
  integrity?: string;               // SRI of bundle
}
```
- **Node packs** run in the sandbox like user code (same `NodeDef` contract) — "plugins are just signed/packaged user nodes".
- **Tools/panels** run in sandboxed iframes with a postMessage API (Figma plugin-UI model) — they never get direct DOM access to the app.
- **Exporters** receive the evaluated document via a read-only API in the sandbox.
- Versioning: semver for `@app/api`; each node type carries an integer `version` and optional `migrate(oldParams, fromVersion)`; documents pin plugin versions + integrity; graph defs and user code pinned by content hash.
- Presets = saved param sets (`{nodeType, version, params}`), reusable graph groups published to a local/remote library as `GraphDef` JSON.

## 7. How the architecture satisfies the core requirement (one shared document)

| Requirement | Mechanism |
|---|---|
| Traditional editing changes graph inputs | `sceneRef` nodes subscribe to entity versions (06 §5.2) |
| Graph editing changes visual artwork | Procedural objects render graph output as layers |
| Code editing changes procedural behaviour | Code modules = node implementations, hot-reloaded by hash |
| Animation modifies parameters across time | Every param has a driver; tracks target `ParamPath`s anywhere (objects, node params, JS params, uniforms) |
| Procedural object remains an object | `ProceduralObject` is a `SceneNode` with transform/opacity/blend/mask/visibility |
| Undo/save/copy/collab across all of it | One op vocabulary over one registry |
