# 10 — Licensing and Dependency Audit

*Research date: 2026-12-08. Licences were read from LICENSE files and `package.json`/`Cargo.toml` fields in cloned repositories, or from npm registry metadata (noted). **This is engineering due diligence, not legal advice.** Items marked ⚖️ need review by a lawyer before shipping. "Commercial use" here means shipping a closed-source or commercial web app.*

## 1. Licence families (quick reference)

| Family | Licences seen | Obligations when distributing (incl. serving JS to browsers) |
|---|---|---|
| Permissive | MIT, ISC, BSD-2/3, Apache-2.0, Zlib, BSL-1.0 | Keep copyright and licence notices. Apache-2.0 adds NOTICE propagation and a patent grant. BSL-1.0 needs no notice in binary distributions. |
| Weak copyleft (file-level) | MPL-2.0 | Modified MPL files must stay MPL and their source must be offered. Combining with proprietary code is fine. |
| Weak copyleft (library) | LGPL-2.1/3.0 | Users must be able to replace or relink the library. Modified library source must be provided. Bundling and minifying into one JS bundle is murky ⚖️ |
| Strong copyleft | GPL-2.0/3.0 | Derivative works must be GPL. **Incompatible with a closed-source app.** |
| Network copyleft | AGPL-3.0 | Like GPL, plus source must be offered to network users. **Avoid all code.** |
| Source-available / custom | GSAP Standard License, Remotion License | Use restrictions. Read each one. |
| No licence | (none) | All rights reserved. **Cannot reuse.** |

## 2. Audit table

| Repository | Licence (verified source) | Component reuse risks | Suitable for commercial use? | Notes |
|---|---|---|---|---|
| Graphite | MIT OR Apache-2.0 (`LICENSE-*`, Cargo workspace) | Vello fork and third-party crates have their own licences (`about.toml`, `deny.toml`) | **Yes** | Ideas/RFCs only in practice |
| Penpot | MPL-2.0 (`LICENSE`, file headers) | File-level copyleft on any copied files | Yes (file-level obligations) | Language mismatch; patterns only |
| PixiEditor | LGPL-3.0 (`LICENSE`); submodules separate (unverified) | Copying code → LGPL | Study only | — |
| Blender | GPL-2.0-or-later (`COPYING`, SPDX headers) | Any code copy → GPL | **No** (ideas only) | — |
| NodeBox | GPL-2.0 (`LICENSE.txt`) | GPL | **No** (ideas only) | — |
| Theatre.js core/dataverse/utils/react/r3f/saaz | Apache-2.0 (per-package LICENSE) | NOTICE/attribution | Yes | Repo dormant |
| **Theatre.js studio / app** | **AGPL-3.0-only** (per-package LICENSE) | Network copyleft | **No** | Study the UX only; don't copy code |
| Motion Canvas | MIT; **`packages/ffmpeg` GPLv3** (package.json) | Avoid the ffmpeg package | Yes (minus ffmpeg) | Dormant |
| Revideo | MIT | — | Yes | — |
| RaveAnima | MIT | Young, likely AI-generated; provenance unclear | Yes (low value) | — |
| My Motion Studio | MIT | — | Yes (low value) | — |
| NodePainter | **No LICENSE file** | All rights reserved | **No** | — |
| Cavalry | Proprietary | No source | **No** (docs reference only) | — |
| PixiJS | MIT | — | **Yes** | Core dependency |
| pixi-filters | MIT | Attribution when porting shaders | Yes | — |
| Paper.js | MIT (`LICENSE.txt`) | Single maintainer (not a licence risk) | **Yes** | Core dependency (item-free) |
| Fabric.js | MIT | — | Yes | Study |
| Konva | MIT | — | Yes | Study |
| Two.js | MIT | — | Yes | Study |
| SVG.js | MIT | — | Yes | Not needed |
| **p5.js** | **LGPL-2.1** (`license.txt`) | Bundling/modification obligations ⚖️ | Only as a separate unmodified module ⚖️ | Not in core. **Never in source-export runtime** |
| **p5.js web editor** | **LGPL-2.1** | Same | Study only | — |
| canvas-sketch | MIT | — | Yes | Pattern only |
| Pts.js | Apache-2.0 (npm) | — | Yes | Study |
| Rough.js | MIT (npm) | — | Yes | Optional node |
| Rune.js | MIT | Dead | Avoid | — |
| D3 / d3-delaunay / delaunator / earcut | ISC | Notices | **Yes** | — |
| p5.brush | **Unverified** ⚖️ | Check before porting | Unknown | — |
| **Hydra** | **AGPL-3.0** (`LICENSE`, npm "AGPL") | Network copyleft | **No** | Study only |
| CanvasKit (Skia) | BSD-3-Clause | Notices | Yes | Optional |
| Vello / kurbo / lyon | Apache-2.0 OR MIT | — | Yes | Reference |
| ThorVG / @thorvg/webcanvas | MIT | — | **Yes** | Lottie validation |
| resvg-js | **MPL-2.0** | File-level; unmodified use fine | Yes | Tests/tools |
| Rete.js / retejs/engine | MIT | — | Yes | Not chosen |
| **@xyflow/react** (React Flow) | MIT | Pro examples are a paid subscription (separate) | **Yes** | Core dependency |
| LiteGraph (jagenjo) | MIT | Dead | Avoid | — |
| Comfy litegraph | MIT subdir inside **GPL-3.0** ComfyUI_frontend | Provenance of post-merge edits ⚖️ | Avoid vendoring | Study |
| BaklavaJS | MIT | — | Yes | Study |
| Flume | MIT | — | Yes | Not chosen |
| cables.gl | `package.json` MIT; **no root LICENSE file found** ⚖️ | Unclear | Verify before any reuse | Study |
| TiXL | MIT (`LICENSE.txt`) | — | Yes | Design reference |
| **ComfyUI** | **GPL-3.0** | GPL | **No** (ideas only) | — |
| Observable runtime | ISC | — | Yes | Design reference |
| alien-signals | MIT | — | Yes | Optional |
| **GSAP** | **GSAP Standard 'no charge' License (Webflow)**, not OSI | **Prohibits use in visual no-code animation tools competing with Webflow**; terms amendable | **No** for this product | Don't depend on it; don't emit GSAP in exports by default ⚖️ |
| lottie-web | MIT | Expression `eval` is a security concern | Yes | Reference |
| dotlottie-web | MIT | Bundles ThorVG (MIT) WASM | Yes | Validation/preview |
| Lottie spec | Spec (lottie/lottie-spec) — licence not separately verified ⚖️ | — | Spec implementation generally fine | — |
| CCapture.js | MIT | — | Yes | Pattern |
| **Remotion** | **Remotion License** (source-available; paid company licence above 3 employees; no derivative selling) | Use restriction | **No** | Concept only |
| Mediabunny | **MPL-2.0** | File-level; keep modifications open | **Yes** | Core export dependency |
| mp4-muxer / webm-muxer | MIT (deprecated) | — | Superseded | — |
| **ffmpeg.wasm core** | **GPL-2.0-or-later** (`--enable-gpl` x264/x265); wrapper MIT | GPL obligations | **No** (stock build) | A custom LGPL build is possible ⚖️ |
| gifenc | MIT | — | Yes | — |
| gif.js | MIT | Dead | Avoid | — |
| jSquash | Apache-2.0 | Codec licences (libwebp BSD, libavif BSD, mozjpeg BSD-ish) ⚖️ | Yes | — |
| jsPDF | MIT | — | Yes | — |
| pdf-lib | MIT | Dead | Fallback | — |
| skia-canvas / @napi-rs/canvas | MIT | Native binaries (Skia BSD) | Yes | CLI |
| Playwright / Puppeteer | Apache-2.0 | Bundled Chromium licences | Yes | CLI/tests |
| Monaco | MIT | Bundled TS (Apache-2.0) | Yes | Alternative |
| CodeMirror 6 | MIT | — | **Yes** | Core |
| @valtown/codemirror-ts | (verify) ⚖️ | — | Likely yes | — |
| TypeScript (language service) | Apache-2.0 | NOTICE | Yes | — |
| esbuild / esbuild-wasm | MIT | — | **Yes** | Core |
| quickjs-emscripten | MIT | QuickJS MIT | Yes | Safe tier |
| quickjs-ng | MIT | — | Yes | — |
| Endo / SES | Apache-2.0 | NOTICE | **Yes** | Core |
| Tweakpane | MIT | — | Yes | — |
| lil-gui | MIT | — | Yes | — |
| Leva | MIT | React-only | Yes | Not chosen |
| Book of Shaders | **"All rights reserved"** | Copying shader text infringes | **No** | Learn only |
| glsl-canvas | MIT | Dead | — | — |
| regl | MIT | Dormant | Avoid | — |
| twgl.js | MIT | — | Yes | — |
| pmndrs/postprocessing | Zlib | three.js peer | Not suitable (architecture) | — |
| glfx.js | MIT | Attribution when porting | Yes | Reference |
| ISF spec | MIT | — | Yes | Format standard |
| TypeGPU | MIT | Pre-1.0 | Yes | Optional |
| opentype.js | MIT | — | Yes | Inspection |
| fontkit (foliojs) | MIT | — | Yes | Fallback |
| harfbuzzjs | MIT (HarfBuzz "Old MIT") | — | **Yes** | Core |
| linebreak / bidi-js | MIT | — | Yes | — |
| Clipper2 / clipper2-ts / clipper2-wasm | BSL-1.0 | — | **Yes** | Core |
| polyclip-ts / martinez | MIT | — | Yes | Alternatives |
| bezier-js | MIT | Dormant | Yes | Helper |
| simplex-noise | MIT | — | Yes | — |
| flatbush / kdbush / rbush | ISC / ISC / MIT | — | Yes | — |
| Rapier 2D | Apache-2.0 | ~2.3 MB WASM | Yes | Optional |
| planck.js | MIT | — | Yes | Optional |
| Matter.js | MIT | Stale releases | Avoid | — |
| ArtCraft suite (storytold: vectorcraft, figcraft, photocraft, effectcraft, craft-libs) | MIT OR Apache-2.0 on every repo checked (root LICENSE files + workspace field); the ArtCraft name and logos are trademarked and excluded; `cargo-deny` allow-lists are permissive; acadrust (MPL-2.0) is used only for DWG | The code is AI-generated, and close mimicry of Adobe/Figma commands and formats raises provenance and trademark questions ⚖️. The reusable crates (`craft-pathops`, `craft-geom`) depend only on kurbo, linesweeper (MIT/Apache), thiserror and serde | Licence yes; provenance needs review ⚖️ | Prefer depending on upstream `linesweeper` + `kurbo` and re-implementing the thin refit layer if the review is negative |

## 3. Policy recommendations

1. **Allow-list:** MIT, ISC, BSD-2/3, Apache-2.0, Zlib, BSL-1.0, 0BSD. **Conditional:** MPL-2.0 (unmodified, or keep modified files public). **Deny** in the shipped app and the exported runtime: GPL, AGPL, LGPL (unless isolated and approved ⚖️), no-licence, GSAP, Remotion.
2. **Automate:** run a licence scanner in CI (e.g. `license-checker`/`licensee` for npm; `cargo-deny` if any Rust/WASM is added) with the allow-list. Fail the build on violations.
3. **Attribution:** generate `THIRD_PARTY_NOTICES` for the app, and per export for source projects (Apache NOTICE propagation).
4. **Ported code** (shaders from pixi-filters or glfx, snippets from Theatre core): keep header attribution plus a licence file in `third_party/`.
5. **"Study only" projects** (Blender, ComfyUI, Hydra, Theatre studio, NodeBox, PixiEditor, Friction, Glaxnimate): engineers may read them, but must not copy code. Write design notes in your own words (as in `research/notes`).
6. **User-facing licensing:**
   - **Fonts:** read `OS/2.fsType`. Default export converts text to outlines; embedding is opt-in and gated. Show the font licence (name IDs 13/14). Under OFL, outlined artwork is not covered (OFL-FAQ 1.13); web subsetting counts as modification (Q2.6, Reserved Font Name renaming).
   - **Plugins and node packs** declare an SPDX licence; the source exporter refuses to bundle non-redistributable packs, or warns.
   - **CDN dependencies** of user code are recorded with their licence in `Project.dependencies` and included in the exported `LICENSES.md`.
7. **Our own licensing decision (Phase 0 ⚖️):** `@app/api` and `@app/runtime` must be permissively licensed (MIT/Apache-2.0) so exported projects are freely redistributable by users. The editor itself can be proprietary or open (e.g. MPL-2.0 or Apache-2.0); decide before accepting outside contributions (CLA/DCO).
