# H — storytold / "ArtCraft" Crafting-apps suite: source research notes

Researched 2026-12-08. Shallow blob-less clones (`--depth 20 --filter=blob:none`, HEAD checked out) under
`C:/Users/VISHES~1/AppData/Local/Temp/claude/s/953330320536/scratchpad/repos/storytold/`:
`vectorcraft, figcraft, photocraft, effectcraft, anicraft, craft-libs, filmcraft, lightcraft, craft-anything, artcraft`.
No Rust toolchain on this machine: **nothing was compiled**; WASM claims below are from manifests and source, not builds.
LOC = lines in tracked `*.rs` (tests included; many crates are 30–50 % test files).

## 0. Inventory (what exists)

`git ls-remote` confirmed these public repos: vectorcraft (Illustrator-like; `drawcraft` resolves to the same HEAD, so it is the old
name/redirect), figcraft, photocraft, effectcraft (After Effects-like), anicraft (Adobe Animate-like), filmcraft (Premiere-like
NLE), lightcraft (Lightroom-like), wordcraft, cadcraft, autocraft, craft-anything, craft-libs, craft-i18n, artcraft,
artcraft-services, plus designcraft, deckcraft, stencilcraft, soundcraft, texturecraft, gridcraft. `motioncraft`/`animcraft`: not found.

| Repo | What it is | Size (rs files / LOC hot spots) | Render stack |
|---|---|---|---|
| **vectorcraft** | "Illustrator" in Rust, native + web | 2,889 .rs; engine 593k, ui-egui 413k, tools 101k, js 75k, doc 67k, effects 66k, render 53k, text 54k, pathops 26k | `vello_cpu` CPU raster (multithreaded); wgpu only composites |
| **figcraft** | "Figma" in Rust | 1,724 .rs; engine 182k, ui 138k, format 55k, doc 21k, render 20k, collab 15k+net 12k | `tiny-skia` |
| **photocraft** | "Photoshop" in Rust | 3,960 .rs; ui 404k, engine-core 232k, algo 97k, io 76k, compose 35k, gpu 20k | CPU reference compositor + wgpu compositor (must match ±1/255) |
| **effectcraft** | "After Effects" in Rust | 1,788 files; ui 148k, engine 111k, effects 68k, aep 37k, render 34k, gpu 28k | CPU renderer reference + wgpu **compute** compositor (33 WGSL files) |
| **anicraft** | "Adobe Animate" in Rust (timeline, classic/shape tweens, onion skin) | crates: actions audio cli doc engine fla flamedia geom gpu lottie plugins render svg text xfl xml | analytic-AA CPU renderer |
| **craft-libs** | shared library monorepo, **258 crates**, 7,919 .rs | geom 8.6k, pathops 25.7k, ease 4.2k, lottie 2.6k, svg 13.9k, text 26k, trace 25.5k, material-graph 30.6k, psd, pdf, media, video… | — |
| filmcraft | NLE with own H.264/HEVC/ProRes/AAC codecs | 974 .rs | wgpu |
| lightcraft | raw developer / DAM | 1,251 .rs | wgpu |
| craft-anything | "coding agent rebuilds a project/app and checks it against the original" (reverse-engineering/parity harness) | 1,162 .rs | — |
| artcraft | the AI image/video generation "IDE" (the umbrella brand). **Tauri + React 18 + Konva 9 + three.js 0.171 + zustand**, 1,668 TS/TSX files, Rust `crates/desktop` backend | — |

## 1. Provenance, licence, maturity — read this first

- **Licence:** every repo checked is `MIT OR Apache-2.0` (root `LICENSE-MIT`, `LICENSE-APACHE`, `NOTICE`; workspace `license = "MIT OR Apache-2.0"`).
  ArtCraft name/logos are trademarked and excluded (`vectorcraft/NOTICE` → `docs/brand/LICENSE-brand.txt`).
- **Third-party/copyleft:** `cargo-deny` allowlists are permissive only (`craft-anything/deny.toml`, `anicraft/deny.toml`); MPL-2.0 allowed
  per-crate only. Notable exceptions: **acadrust 0.6.6 (MPL-2.0, unmodified)** for DWG (`craft-libs/licenses/dwg/`), and acadrust
  itself contains code **ported from ACadSharp (MIT)** (`licenses/dwg/acadrust-THIRD_PARTY_NOTICES.md`). jpeg-encoder carries the IJG notice.
  `linesweeper 0.5` is vendored unmodified in `craft-libs/vendor/linesweeper` and `[patch]`ed in. Fonts: OFL (Inter, Source Sans/Serif, JetBrains Mono).
  None of this touches the crates we might reuse (geom/pathops/ease/lottie) except linesweeper (MIT/Apache).
- **Clean-room policy** is written down: shared `AGENTS.md` ("Rules for agents in Craft repositories", sourced from
  `storytold/craft-contrib/standards/app-agents.md`) rules 23–26: no copying other products' code/assets/wording, **MUST NOT read
  GPL/LGPL/AGPL source**, agents operating a proprietary app may only write a behaviour spec, every asset needs recorded provenance,
  new deps must be on the licence list. `lightcraft/clean-room/` exists. craft-libs' trace crate states "clean-room… from the potrace paper… not from any existing implementation".
- **Trademark / clean-room risk (real):** READMEs say "clean-room reimplementation of Adobe Animate" etc., and code mirrors Adobe/Figma
  vocabulary and semantics *very* closely despite AGENTS.md rule 22 ("Feature names MUST NOT use another company's trademarked product
  or feature names"): vectorcraft command ids "follow Illustrator's menu structure" (`crates/engine/src/cmd.rs`), Pathfinder, Live Paint,
  Appearance panel, Knockout Group; `effectcraft-script` runs AE scripts with `ADBE Transform Group`/`ADBE Gaussian Blur 2` match names;
  `effectcraft-expr` is "After Effects-compatible expressions"; vectorcraft's `crates/engine/src/script/` emulates **ExtendScript**
  (`$`, `#target`, `#includepath`, ScriptUI, E4X); file readers for .aep, .fla/.xfl, .fig, .psd, .ai, .afdesign, .cdr, .sketch, .prproj, .sbs;
  `craft-material-graph` reproduces Substance-Designer-like semantics (`fx_map`, `pixel_processor`, `*_compiled` quantisation modes).
  Interop with file formats is generally lawful, but this is an aggressive compatibility posture; borrowing *ideas* is fine, borrowing
  *their Adobe-compat layers or naming* would import that risk. Copying MIT/Apache code with attribution is legally clean as far as
  visible licences go; I can't verify the clean-room claims.
- **AI-generated:** overwhelmingly yes. Every repo has `AGENTS.md` + `CLAUDE.md` (`CLAUDE.md` is just `@AGENTS.md`). Commit trailers in
  the shallow window: craft-libs 253× `Co-Authored-By: Claude Opus 5.5`, 85× `Claude Sonnet 5.5`, 86× `autocraft-bot[bot]`; effectcraft 96+11×
  Claude. Scale confirms it: vectorcraft engine alone ~593k LOC, photocraft PR numbers > 21,800, vectorcraft > 11,290, effectcraft > 4,590,
  figcraft > 3,300, all in 2026. Prose style of doc comments is uniform machine-written.
- **Maturity:** "early alpha / in active development", but extremely test-heavy and defensively coded: workspace lints deny
  `unwrap/expect/panic/todo/unreachable`, `unsafe_code = deny/forbid`, proptest everywhere, hostile-input sweeps, explicit budgets
  (`MAX_SEGMENTS`, fuel, heap caps). Contributors: a handful of humans (dotCooCoo, David Mann, FredApps, arnav-hiwarkar, Tanish Manku,
  Dylan M. Taylor…) steering agents. Toolchain is bleeding edge (vectorcraft `rust-toolchain.toml` channel `1.100.0`, edition 2024;
  craft-libs `rust-version = "1.95"`). APIs churn daily; git deps pinned by `rev`. Treat as **high-churn, high-coverage, unproven-in-production**.
- **Policy note:** AGENTS.md rule 11 "Apps SHOULD be Rust only: no handwritten JavaScript or TypeScript" — the suite is explicitly anti-JS
  for apps (UI is egui everywhere; web = eframe→WASM on WebGPU/WebGL2 canvas). Only `artcraft` (older, AI-gen app) is TS/React.

## 2. Document model

### vectorcraft (`crates/doc`, 67k LOC) — closest to our domain
- `crates/doc/src/lib.rs`: "Documents are **persistent trees**: children are `Arc<Node>`, and edits go through `Document::node_mut`, which
  clones only the nodes on the path from the root to the edited node. Keeping the previous `Document` value around is therefore a cheap undo snapshot."
- `crates/doc/src/node.rs` `struct Node { id: NodeId, name, visible, locked, opacity, blend: BlendMode, isolate, knockout, knockout_shape,
  appearance: Shared<Appearance>, kind: NodeKind, bbox_angle, extras: Extras }` — rare fields moved to heap-allocated `NodeExtras` so each
  undo step copies small nodes; serialized flat via `NodeWire` (`#[serde(from = "NodeWire")]`).
- `crates/doc/src/node/ids.rs`: `NodeId(pub u64)` — "Stable per-document object id. Never reused."
- `crates/doc/src/node/kind.rs` `NodeKind`: `Layer{..clip..}`, `Group{clip}`, `Path{..live shape, clip, guide}`, `Compound`, `Text(Box<TextObject>)`,
  `Image(Box<ImageObject>)`, `SymbolInstance`, `Blend` (live blend: key objects + spine, steps evaluated on demand `live::blend_expand`), …
  "Live" objects (blend, envelope, gradient mesh, repeat/pattern `RepeatSpec`, live paint) = **parametric nodes evaluated lazily** — the
  same idea as procedural nodes in our app.
- `crates/doc/src/appearance.rs` `Appearance { items: Vec<AppearanceItem /* Fill | Stroke */>, effects: Vec<Effect>, contents_index }` —
  Illustrator-style multi-fill/multi-stroke stack with per-item effects; effects are `{id, params(JSON), visible}` records interpreted by
  `crates/effects`. This is a good, data-only "effect stack on a node" model.
- Files: `crates/format/src/lib.rs` `.vectorcraft` = UTF-8 JSON envelope `{format, version, generator, preview, profiles, pdf, document, images}`,
  optional gzip, v4 appends large blobs after the JSON (`BLOB_MAGIC`, `"blob": [offset, len]`); keeps unknown keys (`document.unknown`, `Document::extra`)
  for forward compat; explicit version migrations v1→v4.

### figcraft (`crates/doc`, 21k LOC)
- `crates/doc/src/lib.rs` `struct Document { name, kind, pages: Vec<NodeId>, nodes: imbl::OrdMap<NodeId, NodeArc>, dirty: Dirty, next_id: IdAlloc,
  styles, variables, images (by content hash, serialized separately), … }` — **flat id→Arc map in a persistent `imbl` map** (vs. vectorcraft's
  Arc tree); `take_dirty()` gives changed node set for render invalidation.
- IDs for collaboration (`crates/doc/src/ids.rs`): new ids are `client_id << 32 | counter`; server accepts a new object only in its creator's
  id space → no id collisions without UUIDs. Styles/variables have prefixed string ids (`S:`, `VariableID:`, `VariableCollectionId:`).
- **Vector networks** (`crates/doc/src/vector.rs`): `VectorNetwork { vertices: Vec<Vertex{x,y,radius,mirror,cap..}>, segments: Vec<Segment{a,b,ta,tb}>,
  regions: Vec<Region{loops: Vec<Vec<usize>>, winding, fills, paint_space}> }` — Figma-style graph (not path list).
- **Animation** (`crates/doc/src/anim/motion/`): `TimelineSettings{duration_ms, fps, loop}` per page; `NodeMotion` = `Track` per `AnimProperty`
  + `Clip`s; `Ease` = hold/linear/bezier/**spring**; times in integer ms; `eval::evaluate_frame` — UI-free keyframe model.
- Auto layout (`crates/layout`, 3.9k LOC): horizontal/vertical/wrap/**grid** with fixed/hug/fill/`fr`, min/max, constraints; text measurement injected
  via a `Measure` trait so layout has no font dependency. Small, self-contained, good reference.
- Format (`crates/format`): `.figcraft` = zip(document.json + images); imports Figma REST JSON and `.fig` (best effort); exports Penpot.

### photocraft (`crates/doc`, `ops`, `engine-core`)
- `photocraft-doc`: layer tree, `children[0]` = bottom (PSD order); adjustment/fill/text/shape/smart-object kinds in the model "from day one".
- `photocraft-ops/src/lib.rs`: undo = whole-document snapshots per transaction; pixel tiles are `Arc` copy-on-write 256² tiles, so a snapshot
  is O(layers+tiles) pointers; memory bounded by `max_states` + byte budget.
- `.pcraft` (`crates/format`): manifest + **content-addressed zstd tiles**.

### effectcraft (`crates/project`, `keyframe`, `time`)
- `Project → items → Comp → Layer → property tree`, comps and layers behind `Arc` for snapshot undo.
- `effectcraft-keyframe/src/lib.rs`: AE semantics — `Interp {Linear, Bezier, Hold}`, `Ease {speed, influence}` per dimension, **spatial** Bezier motion
  paths with arc-length tables, auto/continuous Bezier; time is integer `Tick` (`TICKS_PER_SECOND`; FilmCraft uses 254,016,000,000 ticks/s
  so every common frame & sample rate is exact).

### Common architecture across ALL apps (the most borrowable idea)
- **Everything is a command**: `crates/engine/src/lib.rs` (vectorcraft): "Every user-visible action is a command with a stable id
  (`object.group`, `shape.rectangle`…) and JSON parameters. The egui UI, the CLI, the control channel and the MCP server all go through
  `Session::execute`. Tools (pointer gestures) … reduce to commands, so every gesture is journaled and replayable." (~710 commands in
  vectorcraft, 157 files in `cmd/`). Same in photocraft (`engine-core`), figcraft, effectcraft.
- **Undo = persistent snapshots**, not inverse commands: `crates/engine/src/history.rs` `HistoryEntry { label, doc: Arc<Document>, selection: Arc<Selection>,
  bytes, next_bytes, serial, … }` with memory accounting per step.
- **Journal** (`crates/engine/src/journal.rs`) of commands for replay/crash recovery; `cmd/params.rs` `check_params`/`check_keys` JSON-schema-ish validation;
  `crates/apischema` publishes command schemas.

## 3. Collaboration — figcraft `crates/collab` (15k LOC, pure lib, no network) + `collab-net` (WebSocket)
`crates/collab/src/lib.rs`: **not a CRDT** — Figma-style server-authoritative model:
`Replica` = document + fractional position keys per node (`frac`); `diff(before, after)` → property-granularity `Change` batch; `Server` assigns a
sequence number per batch, validates, rebroadcasts; `Client` applies optimistically and reconciles; conflicts = **last-writer-wins per property in server
order**; per-user undo (`Client::undo` writes back only where nobody else wrote since); offline queue + reconnect catch-up/snapshot; `merge` = three-way
merge for branches; `sim` = deterministic simulation with random delays/drops + undo checker. Design doc: `figcraft/docs/collab-protocol.md`.
This is exactly the architecture worth copying conceptually (diff-from-snapshots → property changes) — very compatible with an immutable-snapshot TS store.

## 4. Vector engine

- **Booleans are NOT a Skia PathOps port**: they build on **`linesweeper` 0.5** (jneem's robust sweep-line on cubic Béziers, MIT/Apache) + own refitting.
  - `vectorcraft/crates/pathops/src/boolean.rs`: "Curve-preserving boolean operations built on linesweeper's robust sweep-line topology… `tidy_segments`
    re-joins pieces that came from the same smooth curve by refitting"; `BoolOp {Union, Intersect, Difference, Xor}`, `boolean`, `boolean_n`,
    `unite_all`, `normalize`, `area`; `DEFAULT_PRECISION = 0.01`.
  - Also exports `offset_path`, `outline_stroke`, `stroke_region` (`offset.rs`), `pathfinder` (divide/trim/merge/crop/outline regions, `pathfinder.rs`),
    `shape_builder`, `live_paint` planar map (`planar/`), `simplify`/`smooth`/`join`/`average`, `fit_cubics` (`fit.rs`), `trap_band`; errors
    `PathOpsError {NonFinite, OpenPath, Degenerate, TooComplex}`; work budgets (`budget.rs`).
  - The same crate has been **carved out into `craft-libs/crates/pathops` (`craft-pathops`, 25.7k LOC)** on top of **`craft-geom`** (8.6k LOC).
    Dependencies: craft-pathops → `craft-geom`, `kurbo`, `thiserror`, `linesweeper` only; craft-geom → `kurbo`, `serde` only. Both `forbid(unsafe_code)`,
    no threads, no I/O → **prime WASM candidates** (unverified build).
  - `craft-geom` (`craft-libs/crates/geom/src/lib.rs`): anchor-based editable path model `PathData` → `SubPath` → `Anchor` (absolute in/out handles),
    shape generators, hit testing, live corners, shape recognition; converts to `kurbo::BezPath`; units = points, y-down.
  - figcraft has its own smaller `crates/pathops` (6k LOC, also linesweeper): n-ary union/subtract/intersect/exclude (even-odd output), Figma stroke
    alignment inside/center/outside, dashes, caps, joins, arrowheads, **variable width profiles** (`width`), brushes, `round_corners` with smoothing.
- **Text**: vectorcraft `crates/text` (54k) and figcraft `crates/text` (11k) and effectcraft `text` = **`harfrust` (Rust HarfBuzz port) + `skrifa`** (outlines,
  font tables), `unicode-bidi`, `icu_segmenter`, `unicode-segmentation`; vectorcraft adds hyphenation (TeX patterns), justification, kashida,
  COLR, subsetting (`subsetter`, `write-fonts`). photocraft text uses **`parley` 0.11**. `craft-libs/crates/text` = line breaking (UAX#14 + kinsoku),
  bidi, Knuth-Plass-style box/glue/penalty `linebreak`. No cosmic-text/swash.
- **Live effects as geometry**: `vectorcraft/crates/effects/src/lib.rs` — geometry effects (Distort & Transform, Roughen-like, Round Corners, Scribble, Warp…)
  rewrite paths in stack order via `apply_geometry`; raster effects (shadow/glow/blur/halftone/SVG filters) described then painted by renderer; `outset`
  computes reach for bounds/caching; `effect_catalog` lists params+defaults. Plugin effects are geometry effects run in WASM.
- Image trace: `craft-libs/crates/trace` (potrace-inspired, clean-room).

## 5. Rendering

| App | Backend | Notes |
|---|---|---|
| vectorcraft | `vello_cpu` 0.2 (sparse strips, SIMD; `multithreading` off on wasm32) | `crates/render/src/lib.rs`: document → premultiplied RGBA with a view transform; culls by bounds; evaluates appearance stacks, blend modes (peniko `Mix/Compose`), clip groups, gradients, images, text outlines; per-object and per-effect caches (`lru.rs`, `changed.rs`); raster effects rendered offscreen per object. `docs/architecture.md`: CPU raster on worker threads; **wgpu only composites**. |
| figcraft | `tiny-skia` | fills, gradients, images, aligned strokes, shadows, blurs, masks, blend modes, text. |
| photocraft | CPU reference `compose` + `gpu` (wgpu 30, WGSL) | `crates/compose/src/lib.rs`: Photoshop layer semantics in one place (blend modes, opacity×fill, masks w/ density, clipping groups, pass-through vs isolated groups, adjustment layers, Dissolve). `crates/gpu/src/lib.rs`: tile residency in GPU "pages", only changed `Arc` tiles re-uploaded, **planner** linearises the layer tree into passes over 1024² RGBA32F chunk accumulators, layer-effect maps cached per layer state; must match CPU ±1/255. |
| effectcraft | CPU renderer reference + `gpu` (wgpu **compute** shaders, 33 WGSL files) | `crates/gpu/src/lib.rs`: layer transforms, mattes, 38 blend modes, motion blur, bit-depth quantisation; GPU effects as compute kernels per family (`fx_color`, `fx_distort`, `fx_noise`, `fx_particles`, `fx_warp`…) that fall back to CPU when a setting can't be matched (`catalog::gpu_supported`); advanced 3D via render pipeline (`advanced3d.wgsl`). |
| anicraft | own analytic-AA CPU renderer, band-parallel | |

Web: each app has `apps/<app>-web` = **eframe web runner, WebGPU with WebGL2 fallback** (e.g. `vectorcraft/apps/vectorcraft-web/Cargo.toml`, built with
Trunk); whole egui UI runs in a `<canvas>`; `craft-web-api` installs `window.<app>.request/execute/commands/docInspect/uiInspect/screenshot` (JSON control
protocol identical to desktop control server) — `craft-libs/crates/web-api/src/lib.rs`. `craft-web-host` = postMessage contract for embedding pages.

Pattern worth borrowing: **CPU reference renderer + GPU accelerator that must match it within tolerance**, with per-effect GPU kernels that fall back to CPU.
`craft-libs/crates/render-parity` exists purely to compare two renders (CIEDE2000).

## 6. Scripting, plugins, agents/MCP

- **Plugins = sandboxed WASM in `wasmi` (pure-Rust interpreter)**, fuel-metered, memory-capped, fresh instance per run, no WASI, permissioned host imports.
  - vectorcraft `crates/plugins/src/lib.rs`: plugin kinds = **object filter**, **live effect** (rewrites one object's geometry each draw, from the appearance
    stack; API 2 may paint), **exporter**, **importer**, **generator** ("draws art from its parameters alone, which the document keeps with them so the
    art can be drawn again" — i.e. a persisted procedural node!), **panel** (returns new panel contents + host commands), event hooks; plugins see the
    document as JSON (`objects`) and return keep/change/add edits applied as one undo step; manifest params carry UI hints (labels, units, groups,
    conditions); permissions approved at install; `docs/plugins.md` (1,775 lines) documents ABI v1.
  - figcraft `crates/plugin`: manifest `figcraft-plugin.json`, metered wasm sandbox, widget trees (`WidgetNode`) returned by plugin; Rust `plugins/sdk` + examples.
  - photocraft/effectcraft: wasmi filter plug-ins; effectcraft also `helper-host` (external helper processes over pipe protocol).
- **JavaScript**:
  - vectorcraft `crates/js` (75k LOC): **its own ECMAScript 5.1 interpreter** (+ parts of ES2015/2020, E4X, Annex B) — arena AST, bytecode compiler +
    verifier, own frame stack (no native recursion), mark-and-sweep GC, `Limits` (fuel, heap bytes, frames, host calls, `Interrupt`), deterministic clock
    injection. Used for ExtendScript-compatible scripts (`crates/engine/src/script/` — runs on a *working copy* of the docs in fuel slices, holding a
    "mutation lease", commit = one undo step per doc, rollback drops it). Also "JavaScript object filters" in plugins.
  - effectcraft `crates/expr` + `crates/script`: **boa** JS engine; AE expressions (`time`, `value`, `thisLayer`, `wiggle`, `loopOut`, `valueAtTime`…),
    array-math via source rewriting of `+ - * /` (`rewrite`), per-thread `Context` with compiled-script cache, deterministic seeded `wiggle/random`,
    depth/run/time caps; expressions read the project via memoized host requests (nothing borrowed enters the JS heap).
- **Agents**: every app ships an **MCP server** (stdio JSON-RPC) over the same command registry (`vectorcraft/crates/mcp`, `figcraft/crates/mcp`,
  `photocraft/crates/automation` (rmcp), `effectcraft/crates/automation`; shared `craft-libs/crates/mcp-server`, `jsonrpc`, `control-protocol`);
  `docs/mcp.md` in vectorcraft is 20k lines. AGENTS rule 18: MCP must refuse to start without read/write root sandboxes. figcraft `crates/agent`: in-app LLM agent
  (provider adapters, tool-call loop). vectorcraft `concept_vector.rs`: provider registry for AI "image → vector variations" with strict result validation.

## 7. Import/export (relevant subset)
- SVG: `craft-svg` (sniff, SVGZ, pre-parse guards against entity/nesting bombs, writer, usvg-based full tree behind `tree` feature); vectorcraft `crates/svg` (31k), figcraft `crates/svg` (export with effects as filters, import via usvg).
- PDF: `krilla` writer (patched fork in craft-libs), `hayro` reader/interpreter (patched); vectorcraft `crates/pdf`, figcraft `crates/pdf`.
- PSD: `craft-psd` ("faithful, lossless reader and writer"), photocraft `crates/io` (76k), effectcraft `psd`.
- **Lottie**: `craft-libs/crates/lottie` (2.6k LOC; lottie-spec 1.0 model, bounded reader/writer, keeps unknown keys, `read_prop/write_prop` for `{a,k,x}`, `Tangents` speed/influence ↔ normalized i/o, `Bezier {c,v,i,o}`, gradients, dotLottie ZIP via craft-zip); `effectcraft/crates/lottie` maps comps→Lottie (precomps, shape/solid/null/image/text layers, parenting, temporal+spatial easing, masks, mattes, time remap) and returns `ExportResult::warnings` for unsupported features — good model for our Lottie exporter. anicraft also has `crates/lottie`.
- Video: `craft-media` (clean-room MP4/MOV/MKV/WebM/MXF mux/demux), `craft-video` (own H.264/HEVC/VP8/VP9/AV1/ProRes codecs), `gpu-yuv` (RGBA→NV12 on GPU); effectcraft `export` render queue. In a browser we'd use WebCodecs + mp4-muxer instead.
- Others: .aep, .fla/.xfl, .fig, Figma REST, .sketch, Affinity, CDR, EPS/PS interpreter, DXF/DWG, EMF/WMF, Android VectorDrawable, ORA, KRA, XCF, PDN.

## 8. Node graph / procedural / animation
- **No general visual node-graph editor** found in vectorcraft/figcraft/photocraft. Procedural-ness lives in: "live" parametric nodes (blend, repeat,
  envelope, live paint), appearance effect stacks, WASM "generator" plugins with persisted params, and expressions (effectcraft).
- `craft-libs/crates/material-graph` (30.6k LOC): **text-format node graph** (`.tcgraph`, `docs/format.md`): `node <id> <kind> key=@<id>.<output> …`,
  `output`, `subgraph`, `expose` (user params with range), `link` (graph from another file), `resource` (base64), editor `_x/_y` positions & comments;
  deterministic CPU reference evaluator (fixed math impl, fixed parallel splits → same bits on every platform), optional GPU `Accelerator`, caller-owned
  `NodeCache`, cancel flag, hard limits (8192², nesting 8, FX-map 500k markers). Node kinds: noise (perlin…), levels, blend (22 modes), pixel/value
  processors (function graphs), fx_map, pattern programs. → Strong reference design for a **serializable procedural texture graph**.
- `craft-libs/crates/ease` (4.2k LOC, **zero non-optional deps**): `Easing` (hold, classic, 9 Penner families in/out/inout, cubic Bezier incl.
  speed/influence `TemporalEase`, `CustomEase`, `SampledEase`, `SpringEase`; pure, alloc-free, exact 0/1 endpoints), `Track<T: Animatable>` (binary
  search sampling), `MotionPath` (arc-length tables).
- Keyframe models: effectcraft-keyframe (AE-grade), figcraft anim/motion (Figma-Motion-like, spring easing), anicraft (classic/shape tweens).

## 9. Reuse assessment for a JS/TS browser app

### Directly reusable via WASM (port effort: write a thin `wasm-bindgen` facade; unverified compile)
1. **`craft-pathops` + `craft-geom`** (craft-libs) — curve-preserving booleans (n-ary), offset path, outline stroke, pathfinder ops, shape builder,
   live-paint planar map, simplify/smooth/fit. Deps only kurbo + linesweeper + thiserror (+ serde). This is the single most valuable asset; quality
   alternatives in JS (paper.js booleans) are weaker. Caveats: edition 2024 + recent rustc; rev-pinned git deps; patched linesweeper (vendored unchanged
   per NOTICE); API churn. Alternative: depend directly on upstream `linesweeper` + `kurbo` and port only the refit layer.
2. **`craft-ease`** — trivially compiles anywhere; but it's also small enough to **re-implement in TS** from its design (likely better than WASM call overhead per-sample).
3. **`craft-lottie`** — model + reader/writer; easier to port to TS (2.6k LOC of mostly serde mapping) or use for validation; use effectcraft-lottie's mapping & warnings approach.
4. **`craft-material-graph`** — could run as a WASM procedural-texture evaluator (has rayon dep; needs single-thread feature check) — consider only if we want Substance-like texture nodes; otherwise study the format.
5. Text (`vectorcraft-text`/figcraft-text) — **don't**; pulls font store/craft facade; in browser use harfbuzzjs/rustybuzz-wasm or parley directly if needed.
6. Renderers (vello_cpu/tiny-skia based) — not reusable as-is (tied to their doc models); for GPU in browser prefer upstream `vello` (WebGPU) or our own WebGL/WebGPU pipeline.

### Architectural ideas to borrow (high value)
- **Command registry as the single mutation API** (stable string ids + JSON params + schema validation) used by UI, CLI, scripts, plugins, MCP/agents,
  with a journal for replay/crash recovery. For us: user JS nodes and the AI agent should mutate only through commands.
- **Persistent/immutable document + snapshot undo** (Arc tree / `imbl::OrdMap` ↔ Immer/structural sharing in TS), per-step byte accounting, small hot
  node struct with rare fields in an "extras" box. Dirty-set (`take_dirty`) for render invalidation.
- **Collab without CRDT**: diff snapshots → property-level changes; server sequence order; LWW per property; fractional indices for child order;
  client-space ids (`client_id<<32|counter`); per-user undo; simulation tests (figcraft `crates/collab/src/sim`).
- **Script runs on a working copy in fuel slices with a mutation lease**, commit = one undo step, rollback on error (vectorcraft `engine/src/script/mod.rs`) —
  maps directly to running user JS nodes in a Worker/QuickJS-wasm sandbox.
- **Plugin taxonomy** (filter / live effect / generator with persisted params / importer / exporter / panel) and declarative parameter manifests with UI hints.
- **Appearance/effect stack on nodes** (data-only `{id, params, visible}`) + effect catalog with defaults + `outset` (effect reach for bounds & tile invalidation).
- **CPU reference + GPU accelerator parity tests** with per-effect fallback; deterministic seeded randomness for expressions/procedurals (seed by layer/property id).
- Integer time base (ticks divisible by all frame/sample rates); AE-style speed/influence ease ↔ Lottie tangent conversion.
- Exporters that return **warnings for unsupported features** instead of silently dropping (effectcraft-lottie).
- Hostile-input budgets everywhere (segment caps, fuel, nesting limits) — important once user JS and imported files feed the geometry kernel.

### Reuse verdict per repo
| Repo | Verdict | Why |
|---|---|---|
| **craft-libs** | **Reuse via WASM** (`craft-pathops`, `craft-geom`; maybe `material-graph`) + **adapt/port to TS** (`ease`, `lottie`) + study (`mcp-server`, `web-api`, `svg` guards, `trace`) | Self-contained, permissive, pure-Rust crates |
| **vectorcraft** | **Study (high value)** + adapt ideas; pathops already carved into craft-libs | Best match for our vector editor: doc model, appearance stacks, live effects, plugins (generator kind), script sandbox, command/history architecture. Too big/egui-bound to embed. |
| **figcraft** | **Study (high)**: collab, vector networks, auto layout, motion model; adapt `layout` algorithm | Small focused crates; collab design is the standout |
| **effectcraft** | **Study (high)** for animation/expressions/Lottie/GPU effects | Keyframe semantics, boa expressions sandboxing, Lottie mapping, compute-shader effect catalog with CPU fallback |
| **photocraft** | **Study (medium)**: compositor semantics, tiled COW raster, GPU planner | Raster-centric; relevant to our GPU effects/compositing layer |
| **anicraft** | Study (low–medium) for tweens/onion-skin/Lottie | Not inspected deeply |
| filmcraft | Irrelevant (study tick time base only) | NLE + codecs; browser has WebCodecs |
| lightcraft | Irrelevant | Photo development |
| craft-anything | Irrelevant (and raises provenance questions: an agent harness to rebuild existing apps/sites and score similarity) | |
| artcraft | Study-only (only TS app: React + Konva + three.js + Tauri) | AI generation UI; not a vector/graph engine |
| cadcraft, wordcraft, autocraft, artcraft-services, craft-i18n | Not cloned; out of scope | |

### Risks if we take code
- Fast-moving AI-written code; pin a rev, vendor, and run their proptests in our CI.
- Adobe/Figma-compat naming/semantics are pervasive — rename in anything we adopt; don't adopt ExtendScript/AE-expression compat layers.
- Requires very recent Rust (edition 2024, rustc ≥1.95; vectorcraft pins 1.100).
- WASM build of craft-pathops not verified here (no toolchain). First spike: `cargo build -p craft-pathops --target wasm32-unknown-unknown` from craft-libs, then a `wasm-bindgen` wrapper exposing `boolean(pathsA, pathsB, op)` over SVG-path-string or flat Float64Array.
