# Research — JavaScript-first 2D generative graphics application

Research started 2026-12-08. **Build from [19 — Master plan](19-master-plan.md).** It overrides 01–18 where they conflict; 15–18 hold its detail.

| # | Document | Purpose |
|---|---|---|
| 01 | [Product vision](01-product-vision.md) | The product in our own words: workflows, philosophy, non-goals |
| 02 | [Repository research](02-repository-research.md) | Every listed repository: licence, status, architecture, traced paths, verdict |
| 03 | [Additional repositories](03-additional-repositories.md) | Projects discovered beyond the brief, prioritised |
| 04 | [Technology comparison](04-technology-comparison.md) | Head-to-head comparisons and a challenge to the initial stack |
| 05 | [System architecture](05-system-architecture.md) | Component diagram, responsibilities, data flows, plugins |
| 06 | [Document & graph model](06-document-and-graph-model.md) | TypeScript interfaces, ops, undo, serialisation |
| 07 | [Node engine design](07-node-engine-design.md) | Evaluation, invalidation, caching, zones, errors |
| 08 | [Rendering & animation](08-rendering-and-animation.md) | Pixi + kernel pipeline, timeline, deterministic simulations |
| 09 | [Export & code runtime](09-export-and-code-runtime.md) | Sandbox, editor, export formats, source export |
| 10 | [Licensing & dependencies](10-licensing-and-dependencies.md) | Licence audit table and policy |
| 11 | [Development roadmap](11-development-roadmap.md) | Phases 0–10, the M1 vertical slice, gates |
| 12 | [Final recommendation](12-final-recommendation.md) | Executive decisions |
| 13 | [Creative-coding parity](13-creative-coding-parity.md) | Universal Sketch Host, Canvas layer, real p5, p5-style API, live inputs, GPU. **Overrides 05–09 where they conflict** |
| 14 | [Catch-up plan](14-catch-up-plan.md) | Audit of the build against 11 and 13; chunks A–G. **Chunks C–G replaced by 19** |
| 15 | [How everything connects](15-how-everything-connects.md) | One document, objects as pipelines, Params with drivers, references, views; what a node contains |
| 16 | [Drawing tools and phases](16-drawing-tools-and-phases.md) | 9 tools, 8 shape operations, rules S1–S12, foundations, gaps and cuts |
| 17 | [Modifiers, presets, style](17-modifiers-presets-style.md) | Core modifiers, preset library, style stack, effect blocks, SVG import |
| 18 | [Best picks and reuse audit](18-best-picks-and-reuse-audit.md) | One mature pick per topic; model changes D1–D8 |
| 19 | [**Master plan**](19-master-plan.md) | **The plan to build from:** parts, libraries, phases 0–9, decisions |
| 20 | [**Build plans**](20-build-plans/README.md) | Every phase, step by step: files, tests, done-when, commits; [DECISIONS](20-build-plans/DECISIONS.md), [CONSISTENCY](20-build-plans/CONSISTENCY.md) |

`notes/` holds the raw evidence (source file paths, symbols, traced code paths, URLs):
- **Architecture passes (A–H):**
  - A: documents & editors
  - B: rendering
  - C: node graphs
  - D: animation
  - E: code runtime
  - F: geometry, GPU & export
  - G: Cavalry
  - H: storytold ArtCraft
- **I:** OpenProcessing 2D survey
- **Creative-coding parity (P1–P6, with measured browser spikes):**
  - P1: raster canvas layer
  - P2: p5 compatibility & drawing API
  - P3: live inputs
  - P4: GPU, shaders & simulations
  - P5: library compatibility matrix
  - P6: universal sketch host
- **Connecting it all (J–L):** J Cavalry/Rive connections, K Graphite/NodeBox/Houdini, L Cuttle/Apparatus/hybrids
- **Drawing tools (M–O):** M select/transform/snap, N pen/path/pencil, O geometry/text/rendering
- **Content (P–T):** P modifier catalogue (286 items), Q modifier code sources, R presets, S style and effects, T SVG import and paste
- **Cross-checks (U–X):** U storytold vs plan, V Blender vs plan, W Unity/Godot/Unreal, X canvas and viewport
- **Speed and complexity (AB–AD):** AB rendering and computing speed, AC interface speed, AD when to show what
- **Reuse audit (Y–AA):** Y engine/code view/exports, Z effects/text/interface, **AA library register** (every library: licence, age, usage, verdict)
